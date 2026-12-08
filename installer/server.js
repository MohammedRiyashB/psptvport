'use strict';

const express = require('express');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const crypto = require('node:crypto');
const { X509Certificate } = require('node:crypto');
const AdmZip = require('adm-zip');

const execFileAsync = promisify(execFile);
const app = express();
const PORT = Number(process.env.PORT || 8795);
const SDB = process.env.SDB_PATH || 'sdb';
const TMP = path.join(os.tmpdir(), 'psp-tv-installer');
const MAX_WGT = 300 * 1024 * 1024;
const SDB_PORT = 26101;
const RELEASE_API = 'https://api.github.com/repos/MohammedRiyashB/psptvport/releases/latest';
const PACKAGE_ASSET = 'PSP-TV-Port-0.2.5-SIGNED.wgt';
const CHECKSUM_ASSET = PACKAGE_ASSET + '.sha256';
const TARGET_MODEL = 'Samsung UA32T4310BKXXL';
const TARGET_TIZEN = 'Tizen 5.5';

app.disable('x-powered-by');
app.use(express.json({ limit: '16kb' }));
app.use(express.static(path.join(__dirname, 'ui'), { index: false, etag: true, maxAge: '1h' }));

const state = {
  discovery: 'starting',
  discoveryMessage: 'Looking for your Samsung TV on the local network…',
  device: null,
  duid: null,
  deviceCheckedAt: 0,
  release: null,
  releaseCheckedAt: 0,
  releaseMessage: '',
  install: { running: false, done: false, percent: 0, stage: 'idle', message: 'Ready when your TV is found.' },
};
let discoveryPromise = null;
let releasePromise = null;

function ipToInt(ip) {
  return ip.split('.').reduce((n, octet) => ((n << 8) | Number(octet)) >>> 0, 0);
}

function intToIp(value) {
  return [24, 16, 8, 0].map(shift => (value >>> shift) & 255).join('.');
}

function isPrivateIPv4(ip) {
  const [a, b] = ip.split('.').map(Number);
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

function localSubnets(interfaces = os.networkInterfaces()) {
  const found = new Set();
  for (const items of Object.values(interfaces)) {
    for (const item of items || []) {
      if (item.internal || (item.family !== 'IPv4' && item.family !== 4) || !isPrivateIPv4(item.address)) continue;
      const mask = ipToInt(item.netmask);
      let prefix = 0;
      for (let bit = 31; bit >= 0; bit--) {
        if ((mask >>> bit) & 1) prefix++;
        else break;
      }
      if (prefix < 16 || prefix > 30) continue;
      const scanPrefix = Math.min(prefix, 24);
      const scanMask = (0xffffffff << (32 - scanPrefix)) >>> 0;
      const network = (ipToInt(item.address) & scanMask) >>> 0;
      const broadcast = (network | (~scanMask >>> 0)) >>> 0;
      const hosts = [];
      for (let addr = network + 1; addr < broadcast; addr++) {
        const candidate = intToIp(addr >>> 0);
        if (candidate !== item.address) hosts.push(candidate);
      }
      if (hosts.length) found.add(hosts.join(','));
    }
  }
  return [...found].map(value => value.split(','));
}

function parseDevices(output) {
  return String(output || '').split(/\r?\n/).map(line => line.trim()).filter(Boolean)
    .map(line => {
      const parts = line.split(/\s+/);
      return { serial: parts[0], status: parts[1] || 'unknown' };
    })
    .filter(item => item.serial && item.status === 'device' && /^[a-zA-Z0-9._:-]+$/.test(item.serial));
}

function parseDuid(output) {
  const text = String(output || '');
  const canonical = text.match(/2\.0#[A-Z0-9]{8,}/i);
  if (canonical) return canonical[0].toUpperCase();
  const bare = text.match(/\b[A-Z0-9]{12,20}\b/i);
  return bare ? bare[0].toUpperCase() : null;
}

function extractAppId(xml) {
  const match = String(xml || '').match(/<tizen:application\b[^>]*\bid\s*=\s*["']([^"']+)["']/i);
  return match ? match[1] : null;
}

function probeTcp(host, port = SDB_PORT, timeoutMs = 350) {
  return new Promise(resolve => {
    const socket = net.createConnection({ host, port });
    let settled = false;
    const finish = open => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(open);
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
  });
}

async function mapLimit(items, limit, worker) {
  const results = new Array(items.length);
  let next = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const index = next++;
      if (index >= items.length) return;
      results[index] = await worker(items[index]);
    }
  });
  await Promise.all(runners);
  return results;
}

async function runSdb(args, timeout = 30000) {
  try {
    const result = await execFileAsync(SDB, args, { timeout, maxBuffer: 8 * 1024 * 1024, windowsHide: true });
    return (result.stdout || '') + (result.stderr || '');
  } catch (error) {
    if (error.code === 'ENOENT') {
      throw new Error('SDB CLI not found. A real Samsung SDB executable must be available in Termux PATH or SDB_PATH.');
    }
    const output = ((error.stderr || '') + (error.stdout || '')).trim();
    throw new Error(output || error.message || 'SDB command failed.');
  }
}

async function getDeviceDuid(serial) {
  const output = await runSdb(['-s', serial, 'shell', '0', 'getduid'], 15000);
  const duid = parseDuid(output);
  if (!duid) throw new Error('TV connected, but its DUID could not be read. Check Developer Mode and the TV authorization prompt.');
  return duid;
}

async function discoverTv(force = false) {
  if (!force && state.device && Date.now() - state.deviceCheckedAt < 45000) return state.device;
  if (discoveryPromise) return discoveryPromise;

  discoveryPromise = (async () => {
    state.discovery = 'scanning';
    state.discoveryMessage = 'Checking connected SDB devices…';
    try {
      const current = parseDevices(await runSdb(['devices']));
      let serial = current[0]?.serial || null;

      if (!serial) {
        state.discoveryMessage = 'Scanning the phone’s local Wi-Fi subnet for Samsung TV Developer Mode…';
        const subnets = localSubnets();
        const groups = await Promise.all(subnets.map(hosts => mapLimit(hosts, 48, async host => await probeTcp(host) ? host : null)));
        const candidates = [...new Set(groups.flat().filter(Boolean))];
        for (const host of candidates) {
          try {
            await runSdb(['connect', host + ':' + SDB_PORT], 12000);
            const connected = parseDevices(await runSdb(['devices']));
            const match = connected.find(item => item.serial.startsWith(host + ':')) || connected[0];
            if (match) { serial = match.serial; break; }
          } catch (_) {
            // Try the next responding SDB endpoint.
          }
        }
      }

      if (!serial) {
        state.device = null;
        state.duid = null;
        state.discovery = 'not-found';
        state.discoveryMessage = 'No Samsung TV found. Keep the TV and phone on the same Wi-Fi, enable Developer Mode, set the phone as Host PC, then restart the TV.';
        state.deviceCheckedAt = Date.now();
        return null;
      }

      state.discoveryMessage = 'TV detected. Reading its device identity…';
      const duid = await getDeviceDuid(serial);
      state.device = { serial, model: TARGET_MODEL, platform: TARGET_TIZEN };
      state.duid = duid;
      state.discovery = 'ready';
      state.discoveryMessage = 'Samsung TV connected and device identity verified.';
      state.deviceCheckedAt = Date.now();
      return state.device;
    } catch (error) {
      state.device = null;
      state.duid = null;
      state.discovery = 'error';
      state.discoveryMessage = error.message;
      state.deviceCheckedAt = Date.now();
      return null;
    }
  })();

  try {
    return await discoveryPromise;
  } finally {
    discoveryPromise = null;
  }
}

async function fetchRelease(force = false) {
  if (!force && state.release && Date.now() - state.releaseCheckedAt < 120000) return state.release;
  if (releasePromise) return releasePromise;
  releasePromise = (async () => {
    const response = await fetch(RELEASE_API, {
      headers: { 'Accept': 'application/vnd.github+json', 'User-Agent': 'PSP-TV-Installer/1.0' },
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new Error(response.status === 404 ? 'The first signed TV build has not been published yet.' : 'Could not check the signed TV build (GitHub HTTP ' + response.status + ').');
    const release = await response.json();
    const packageAsset = (release.assets || []).find(asset => asset.name === PACKAGE_ASSET);
    const checksumAsset = (release.assets || []).find(asset => asset.name === CHECKSUM_ASSET);
    if (!packageAsset || !checksumAsset) throw new Error('Latest release does not contain the signed WGT and SHA-256 checksum.');
    state.release = {
      tag: release.tag_name,
      version: release.name || release.tag_name,
      packageUrl: packageAsset.browser_download_url,
      checksumUrl: checksumAsset.browser_download_url,
    };
    state.releaseCheckedAt = Date.now();
    state.releaseMessage = '';
    return state.release;
  })();

  try {
    return await releasePromise;
  } catch (error) {
    state.release = null;
    state.releaseCheckedAt = Date.now();
    state.releaseMessage = error.message;
    throw error;
  } finally {
    releasePromise = null;
  }
}

async function downloadBuffer(url, limit = MAX_WGT) {
  const response = await fetch(url, {
    headers: { 'User-Agent': 'PSP-TV-Installer/1.0', 'Accept': 'application/octet-stream' },
    redirect: 'follow',
    signal: AbortSignal.timeout(120000),
  });
  if (!response.ok) throw new Error('Package download failed (HTTP ' + response.status + ').');
  const declaredSize = Number(response.headers.get('content-length') || 0);
  if (declaredSize > limit) throw new Error('Signed WGT exceeds the 300 MB safety limit.');
  const buffer = Buffer.from(await response.arrayBuffer());
  if (!buffer.length || buffer.length > limit) throw new Error('Downloaded WGT is empty or exceeds the 300 MB safety limit.');
  return buffer;
}

function verifySignedWgt(buffer, expectedDuid) {
  const zip = new AdmZip(buffer);
  const configEntry = zip.getEntry('config.xml');
  const authorSignature = zip.getEntry('author-signature.xml');
  const distributorSignature = zip.getEntry('signature1.xml');
  if (!configEntry) throw new Error('Downloaded package is missing config.xml.');
  if (!authorSignature || !distributorSignature) throw new Error('Package is missing a Samsung author or distributor signature.');

  const xml = configEntry.getData().toString('utf8');
  const appId = extractAppId(xml);
  if (!appId) throw new Error('Could not read the Tizen application ID from config.xml.');

  const signatureXml = distributorSignature.getData().toString('utf8');
  const certMatches = [...signatureXml.matchAll(/<X509Certificate\b[^>]*>([\s\S]*?)<\/X509Certificate>/gi)];
  if (!certMatches.length) throw new Error('Distributor signature has no X.509 certificate.');
  const embeddedDuids = new Set();
  for (const match of certMatches) {
    try {
      const cert = new X509Certificate(Buffer.from(match[1].replace(/\s+/g, ''), 'base64'));
      const sans = cert.subjectAltName || '';
      for (const duid of sans.match(/2\.0#[A-Z0-9]{8,}/gi) || []) embeddedDuids.add(duid.toUpperCase());
    } catch (_) {
      // Ignore unrelated chain entries that cannot be parsed as a leaf certificate.
    }
  }
  if (!embeddedDuids.size) throw new Error('The distributor certificate has no readable Samsung TV DUID.');
  if (!embeddedDuids.has(expectedDuid.toUpperCase())) {
    throw new Error('This signed WGT is not authorized for the detected TV DUID. The Samsung distributor certificate must include this TV before signing.');
  }

  const version = xml.match(/<widget\b[^>]*\bversion\s*=\s*["']([^"']+)["']/i)?.[1] || 'unknown';
  return { appId, version, certificateDuids: [...embeddedDuids] };
}

function setInstall(percent, stage, message) {
  state.install = { running: true, done: false, percent, stage, message };
}

async function performInstall() {
  if (state.install.running) throw new Error('Installation is already running.');
  state.install = { running: true, done: false, percent: 2, stage: 'device', message: 'Rechecking the Samsung TV connection…' };
  try {
    const device = await discoverTv(true);
    if (!device || !state.duid) throw new Error(state.discoveryMessage || 'Samsung TV not found.');
    setInstall(12, 'release', 'Checking the latest signed PSP TV Port build…');
    const release = await fetchRelease(true);

    setInstall(24, 'download', 'Downloading the signed WGT from the project release…');
    const [wgt, checksumText] = await Promise.all([
      downloadBuffer(release.packageUrl),
      downloadBuffer(release.checksumUrl, 4096).then(buffer => buffer.toString('utf8')),
    ]);

    setInstall(38, 'verify', 'Verifying package checksum, Tizen metadata and TV certificate…');
    const checksumMatch = checksumText.match(/\b([a-f0-9]{64})\b/i);
    if (!checksumMatch) throw new Error('The release checksum file is invalid.');
    const actualHash = crypto.createHash('sha256').update(wgt).digest('hex');
    if (actualHash.toLowerCase() !== checksumMatch[1].toLowerCase()) throw new Error('SHA-256 check failed. The package was not installed.');

    const validated = verifySignedWgt(wgt, state.duid);
    await fs.mkdir(TMP, { recursive: true });
    const localPath = path.join(TMP, 'PSP-TV-Port-' + crypto.randomUUID() + '.wgt');
    const remotePath = '/home/owner/share/tmp/sdk_tools/psptvport-' + crypto.randomBytes(5).toString('hex') + '.wgt';
    try {
      await fs.writeFile(localPath, wgt, { mode: 0o600 });
      setInstall(54, 'transfer', 'Sending the verified WGT to your TV…');
      await runSdb(['-s', device.serial, 'shell', '0', 'mkdir', '-p', '/home/owner/share/tmp/sdk_tools'], 15000);
      await runSdb(['-s', device.serial, 'push', localPath, remotePath], 180000);
      setInstall(76, 'install', 'TV accepted the package transfer. Running the Tizen installer…');
      const output = await runSdb(['-s', device.serial, 'shell', '0', 'vd_appinstall', validated.appId, remotePath], 180000);
      if (!/spend time|success(?:fully)?|install(?:ation)? completed|installed/i.test(output) || /install failed|error\s*\[/i.test(output)) {
        throw new Error('The TV did not confirm installation. ' + output.trim());
      }
      state.install = {
        running: false, done: true, success: true, percent: 100, stage: 'complete',
        message: 'PSP TV Port ' + validated.version + ' was installed. Open it from the TV Apps screen.',
        appId: validated.appId,
        version: validated.version,
        output: output.trim(),
      };
      return state.install;
    } finally {
      await fs.rm(localPath, { force: true }).catch(() => {});
    }
  } catch (error) {
    state.install = { running: false, done: true, success: false, percent: 0, stage: 'error', message: error.message };
    throw error;
  }
}

function publicStatus() {
  return {
    target: { model: TARGET_MODEL, platform: TARGET_TIZEN },
    discovery: state.discovery,
    discoveryMessage: state.discoveryMessage,
    device: state.device,
    duid: state.duid,
    release: state.release ? { tag: state.release.tag, version: state.release.version } : null,
    releaseReady: Boolean(state.release),
    releaseMessage: state.releaseMessage,
    install: state.install,
  };
}

app.get('/', (_req, res) => res.redirect('/psp-installer'));
app.get('/psp-installer', (_req, res) => res.sendFile(path.join(__dirname, 'ui', 'index.html')));

app.get('/api/status', async (_req, res) => {
  await Promise.all([
    discoverTv(false),
    fetchRelease(false).catch(() => null),
  ]);
  res.json({ ok: true, ...publicStatus() });
});

app.post('/api/install', async (_req, res) => {
  if (state.install.running) return res.status(409).json({ ok: false, error: 'Installation is already running.' });
  try {
    const result = await performInstall();
    res.json({ ok: true, install: result });
  } catch (error) {
    res.status(500).json({ ok: false, error: error.message, install: state.install });
  }
});

app.get('/api/health', (_req, res) => res.json({ ok: true, service: 'psp-tv-installer', version: '1.0.0' }));

if (require.main === module) {
  app.listen(PORT, '127.0.0.1', () => {
    console.log('');
    console.log('  PSP TV INSTALLER');
    console.log('  Local URL: http://127.0.0.1:' + PORT + '/psp-installer');
    console.log('  Target: ' + TARGET_MODEL + ' · ' + TARGET_TIZEN);
    console.log('  SDB: ' + SDB);
    console.log('');
  });
}

module.exports = { parseDevices, parseDuid, extractAppId, localSubnets, verifySignedWgt };

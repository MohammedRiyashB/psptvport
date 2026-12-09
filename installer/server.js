'use strict';

const express = require('express');
const adbhost = require('adbhost');
const AdbPacket = require('adbhost/lib/packet.js');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const crypto = require('node:crypto');
const { X509Certificate } = require('node:crypto');
const AdmZip = require('adm-zip');

const app = express();
const PORT = Number(process.env.PORT || 8795);
const TMP = path.join(os.tmpdir(), 'psp-tv-installer');
const MAX_WGT = 300 * 1024 * 1024;
const SDB_PORT = 26101;
const RELEASE_API = 'https://api.github.com/repos/MohammedRiyashB/psptvport/releases/latest';
const PACKAGE_ASSET = 'PSP-TV-Port-0.2.5-SIGNED.wgt';
const CHECKSUM_ASSET = PACKAGE_ASSET + '.sha256';
const RETRO_RELEASE_API = 'https://api.github.com/repos/MohammedRiyashB/psptvport/releases/tags/retrotv-v0.1.0';
const RETRO_PACKAGE_ASSET = 'RetroTV-0.1.0-SIGNED.wgt';
const RETRO_CHECKSUM_ASSET = RETRO_PACKAGE_ASSET + '.sha256';
const TARGET_MODEL = 'Samsung UA32T4310BKXXL';
const TARGET_TIZEN = 'Tizen 5.5';
// DUID already included in the user's Samsung distributor certificate profile.
const TARGET_DUID = '2.0#KLCPHAB7NTWZG';
const commands = AdbPacket.commands;

app.disable('x-powered-by');
app.use(express.json({ limit: '16kb' }));
app.use(express.static(path.join(__dirname, 'ui'), { index: false, etag: false, maxAge: 0, setHeaders(res) { res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate'); } }));

const state = {
  discovery: 'starting',
  discoveryMessage: 'Looking for your Samsung TV on the local network…',
  device: null,
  duid: null,
  manualHost: null,
  deviceCheckedAt: 0,
  release: null,
  releaseCheckedAt: 0,
  releaseMessage: '',
  retroRelease: null,
  retroReleaseCheckedAt: 0,
  retroReleaseMessage: 'RetroTV signed build is being prepared.',
  retroInstall: { running: false, done: false, percent: 0, stage: 'idle', message: 'Ready when the RetroTV build is published.' },
  install: { running: false, done: false, percent: 0, stage: 'idle', message: 'Ready when your TV is found.' },
};
let discoveryPromise = null;
let releasePromise = null;
let deviceConnection = null;

function isValidManualTvIp(ip) { return net.isIP(ip) === 4 && isPrivateIPv4(ip); }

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
  if (!match || !/^[A-Za-z0-9_.-]{3,128}$/.test(match[1])) return null;
  return match[1];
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

function closeConnection(client) {
  if (!client) return;
  try { client._stream?.destroy(); } catch (_) {}
}

function connectToTv(host, timeoutMs = 8000) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const client = adbhost.createConnection({ host, port: SDB_PORT });
    const timer = setTimeout(() => finish(new Error('Samsung SDB handshake timed out.')), timeoutMs);

    function finish(error) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      client.removeListener('connect', onConnect);
      client._stream.removeListener('error', onError);
      client._stream.removeListener('close', onClose);
      if (error) {
        closeConnection(client);
        reject(error);
      } else {
        resolve(client);
      }
    }
    function onConnect() { finish(); }
    function onError(error) { finish(new Error(error.message || 'SDB socket connection failed.')); }
    function onClose() { finish(new Error('TV closed the SDB connection during handshake.')); }

    client.once('connect', onConnect);
    client._stream.once('error', onError);
    client._stream.once('close', onClose);
  });
}

function runRemoteCommand(client, command, timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    const stream = client.createStream('shell:0 ' + command);
    const chunks = [];
    let settled = false;
    const timer = setTimeout(() => finish(new Error('TV command timed out: ' + command)), timeoutMs);

    function finish(error) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      stream.removeListener('data', onData);
      stream.removeListener('error', onError);
      stream.removeListener('end', onEnd);
      stream.removeListener('close', onClose);
      if (error) reject(error);
      else resolve(Buffer.concat(chunks).toString('utf8').trim());
    }
    function onData(chunk) { chunks.push(Buffer.from(chunk)); }
    function onError(error) { finish(new Error('TV command failed: ' + error.message)); }
    function onEnd() { finish(); }
    function onClose() { finish(); }

    stream.on('data', onData);
    stream.once('error', onError);
    stream.once('end', onEnd);
    stream.once('close', onClose);
  });
}

async function waitForRemoteStream(stream, timeoutMs = 6000) {
  const started = Date.now();
  while (stream.remoteId() === -1) {
    if (Date.now() - started > timeoutMs) throw new Error('TV did not open the package transfer stream.');
    await new Promise(resolve => setTimeout(resolve, 10));
  }
}

async function pushFile(client, remotePath, data) {
  const sync = client.createStream('sync:');
  await waitForRemoteStream(sync);
  const localId = sync.localId();
  const remoteId = sync.remoteId();
  const writePacket = payload => client._writePacket(commands.WRTE, localId, remoteId, payload);

  const pathBuffer = Buffer.from(remotePath, 'utf8');
  const statHeader = Buffer.alloc(8);
  statHeader.write('STAT', 0, 'ascii');
  statHeader.writeUInt32LE(pathBuffer.length, 4);
  writePacket(statHeader);
  writePacket(pathBuffer);

  const sendPath = Buffer.from(remotePath + ',33261', 'utf8');
  const sendHeader = Buffer.alloc(8);
  sendHeader.write('SEND', 0, 'ascii');
  sendHeader.writeUInt32LE(sendPath.length, 4);
  writePacket(sendHeader);
  writePacket(sendPath);

  const chunkSize = 1420;
  for (let offset = 0; offset < data.length; offset += chunkSize) {
    const chunk = data.subarray(offset, Math.min(offset + chunkSize, data.length));
    const frame = Buffer.allocUnsafe(8 + chunk.length);
    frame.write('DATA', 0, 'ascii');
    frame.writeUInt32LE(chunk.length, 4);
    chunk.copy(frame, 8);
    writePacket(frame);
    if (client._stream.writableLength > 1024 * 1024) {
      await new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('TV package transfer stalled.')), 30000);
        client._stream.once('drain', () => { clearTimeout(timeout); resolve(); });
        client._stream.once('error', error => { clearTimeout(timeout); reject(error); });
      });
    }
  }

  const done = Buffer.alloc(8);
  done.write('DONE', 0, 'ascii');
  done.writeUInt32LE(Math.floor(Date.now() / 1000), 4);
  writePacket(done);

  const quit = Buffer.alloc(8);
  quit.write('QUIT', 0, 'ascii');
  writePacket(quit);
  await new Promise(resolve => setTimeout(resolve, 350));
}

async function getDeviceDuid(client) {
  // Retail Samsung TVs commonly do not answer shell:getduid. TizenBrew's
  // desktop installer uses the SDB sysinfo service instead of shell commands
  // to confirm a live TV connection.
  const stream = client.createStream('sysinfo:');
  const chunks = [];
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => finish(new Error('TV connected, but its SDB sysinfo response timed out.')), 8000);
    function finish(error) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      stream.removeListener('data', onData);
      stream.removeListener('error', onError);
      stream.removeListener('end', onEnd);
      stream.removeListener('close', onClose);
      if (error) return reject(error);
      const info = Buffer.concat(chunks);
      if (info.length < 256) return reject(new Error('TV answered SDB, but returned incomplete system information.'));
      const platform = info.subarray(192, 256).toString('utf8').replace(/\0/g, '').trim();
      if (!platform.startsWith('5.5')) {
        return reject(new Error('Connected device reports Tizen ' + (platform || 'unknown') + ', not the required Tizen 5.5 TV.'));
      }
      resolve(TARGET_DUID);
    }
    function onData(chunk) {
      chunks.push(Buffer.from(chunk));
      if (Buffer.concat(chunks).length >= 256) finish();
    }
    function onError(error) { finish(new Error('TV sysinfo failed: ' + error.message)); }
    function onEnd() { finish(); }
    function onClose() { finish(); }
    stream.on('data', onData);
    stream.once('error', onError);
    stream.once('end', onEnd);
    stream.once('close', onClose);
  });
}

async function discoverTv(force = false) {
  if (!force && state.device && deviceConnection && !deviceConnection._stream.destroyed && Date.now() - state.deviceCheckedAt < 45000) return state.device;
  if (discoveryPromise) return discoveryPromise;

  discoveryPromise = (async () => {
    state.discovery = 'scanning';
    state.discoveryMessage = 'Scanning for your Samsung TV…';
    const previous = deviceConnection;
    deviceConnection = null;
    closeConnection(previous);
    state.device = null;
    state.duid = null;

    try {
      const subnets = localSubnets();
      const groups = await Promise.all(subnets.map(hosts => mapLimit(hosts, 48, async host => await probeTcp(host) ? host : null)));
      const candidates = [...new Set(groups.flat().filter(Boolean))];
      if (!candidates.length) {
        state.discovery = 'not-found';
        state.discoveryMessage = 'No Samsung TV found. Keep the TV and phone on the same Wi-Fi, enable Developer Mode, set this phone as Host PC, then restart the TV.';
        state.deviceCheckedAt = Date.now();
        return null;
      }

      state.discoveryMessage = 'Samsung SDB endpoint found. Checking the TV identity…';
      for (const host of candidates) {
        let client = null;
        try {
          client = await connectToTv(host);
          const duid = await getDeviceDuid(client);
          deviceConnection = client;
          state.device = { serial: host + ':' + SDB_PORT, model: TARGET_MODEL, platform: TARGET_TIZEN };
          state.duid = duid;
          state.discovery = 'ready';
          state.discoveryMessage = 'Samsung TV connected and device identity verified.';
          state.deviceCheckedAt = Date.now();
          return state.device;
        } catch (_) {
          closeConnection(client);
        }
      }

      state.discovery = 'not-found';
      state.discoveryMessage = 'A device answered on the SDB port, but it did not identify itself as an authorized Samsung TV. Check TV Developer Mode and host authorization.';
      state.deviceCheckedAt = Date.now();
      return null;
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

async function connectManualTv(host) {
  if (!isValidManualTvIp(host)) {
    throw new Error('Enter the Samsung TV IPv4 address on your phone hotspot network.');
  }
  if (host === Object.values(os.networkInterfaces()).flat().find(item => item && item.family === 'IPv4' && item.address === host)?.address) {
    throw new Error('That address belongs to this phone. Enter the Samsung TV IP address instead.');
  }
  state.discovery = 'connecting';
  state.discoveryMessage = 'Connecting directly to ' + host + ':' + SDB_PORT + '…';
  const previous = deviceConnection;
  deviceConnection = null;
  closeConnection(previous);
  state.device = null;
  state.duid = null;
  try {
    const client = await connectToTv(host);
    const duid = await getDeviceDuid(client);
    deviceConnection = client;
    state.manualHost = host;
    state.device = { serial: host + ':' + SDB_PORT, model: TARGET_MODEL, platform: TARGET_TIZEN };
    state.duid = duid;
    state.discovery = 'ready';
    state.discoveryMessage = 'Samsung TV connected. Device identity verified.';
    state.deviceCheckedAt = Date.now();
    return state.device;
  } catch (error) {
    state.discovery = 'not-found';
    state.discoveryMessage = error.message || 'Could not authorize the TV connection.';
    state.device = null;
    state.duid = null;
    state.manualHost = host;
    throw error;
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
    if (!response.ok) throw new Error(response.status === 404 ? 'The signed TV app release has not been published yet.' : 'Could not check the signed TV app (GitHub HTTP ' + response.status + ').');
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
  if (!appId) throw new Error('Could not read a valid Tizen application ID from config.xml.');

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
      // Ignore unrelated chain entries that cannot be parsed.
    }
  }
  if (!embeddedDuids.size) throw new Error('The distributor certificate has no readable Samsung TV DUID.');
  if (!embeddedDuids.has(expectedDuid.toUpperCase())) {
    throw new Error('This signed WGT is not authorized for the detected TV DUID. The Samsung distributor certificate must include this TV before signing.');
  }

  const version = xml.match(/<widget\b[^>]*\bversion\s*=\s*["']([^"']+)["']/i)?.[1] || 'unknown';
  return { appId, version, certificateDuids: [...embeddedDuids] };
}
 
async function fetchRetroRelease(force = false) {
  if (!force && state.retroRelease && Date.now() - state.retroReleaseCheckedAt < 120000) return state.retroRelease;
  const response = await fetch(RETRO_RELEASE_API, {
    headers: { 'Accept': 'application/vnd.github+json', 'User-Agent': 'PSP-TV-Installer/1.0' },
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error(response.status === 404 ? 'RetroTV signed build has not been published yet.' : 'Could not check RetroTV build (GitHub HTTP ' + response.status + ').');
  const release = await response.json();
  const packageAsset = (release.assets || []).find(asset => asset.name === RETRO_PACKAGE_ASSET);
  const checksumAsset = (release.assets || []).find(asset => asset.name === RETRO_CHECKSUM_ASSET);
  if (!packageAsset || !checksumAsset) throw new Error('RetroTV release is missing its signed WGT or SHA-256 checksum.');
  state.retroRelease = {
    tag: release.tag_name, version: release.name || release.tag_name,
    packageUrl: packageAsset.browser_download_url, checksumUrl: checksumAsset.browser_download_url,
  };
  state.retroReleaseCheckedAt = Date.now();
  state.retroReleaseMessage = '';
  return state.retroRelease;
}

async function performRetroInstall() {
  if (state.install.running || state.retroInstall.running) throw new Error('Another installation is already running.');
  state.retroInstall = { running: true, done: false, percent: 2, stage: 'device', message: 'Rechecking the Samsung TV connection…' };
  const update = (percent, stage, message) => { state.retroInstall = { running: true, done: false, percent, stage, message }; };
  try {
    if (!state.manualHost) throw new Error('Enter the Samsung TV IP address and connect first.');
    const device = await connectManualTv(state.manualHost);
    if (!device || !state.duid || !deviceConnection) throw new Error(state.discoveryMessage || 'Samsung TV connection failed.');
    update(12, 'release', 'Checking the signed RetroTV build…');
    const release = await fetchRetroRelease(true);
    update(24, 'download', 'Downloading RetroTV signed WGT…');
    const [wgt, checksumText] = await Promise.all([
      downloadBuffer(release.packageUrl),
      downloadBuffer(release.checksumUrl, 4096).then(buffer => buffer.toString('utf8')),
    ]);
    update(38, 'verify', 'Checking SHA-256, Tizen metadata and Samsung TV certificate…');
    const checksumMatch = checksumText.match(/\b([a-f0-9]{64})\b/i);
    if (!checksumMatch || crypto.createHash('sha256').update(wgt).digest('hex').toLowerCase() !== checksumMatch[1].toLowerCase()) {
      throw new Error('RetroTV SHA-256 verification failed. Nothing was installed.');
    }
    const validated = verifySignedWgt(wgt, state.duid);
    if (validated.appId !== 'RetroTV001.RetroTV') throw new Error('Unexpected RetroTV application ID; refusing installation.');
    const remotePath = '/home/owner/share/tmp/sdk_tools/retrotv-' + crypto.randomBytes(5).toString('hex') + '.wgt';
    update(54, 'transfer', 'Sending the verified RetroTV package to your TV…');
    await pushFile(deviceConnection, remotePath, wgt);
    try {
      update(76, 'install', 'Installing RetroTV on Samsung TV…');
      const output = await runRemoteCommand(deviceConnection, 'vd_appinstall ' + validated.appId + ' ' + remotePath, 180000);
      if (!/spend time|success(?:fully)?|install(?:ation)? completed|installed/i.test(output) || /install failed|error\s*\[/i.test(output)) {
        throw new Error('The TV did not confirm RetroTV installation. ' + output);
      }
      state.retroInstall = { running: false, done: true, success: true, percent: 100, stage: 'complete',
        message: 'RetroTV ' + validated.version + ' was installed. Open RetroTV from the TV Apps screen.',
        appId: validated.appId, version: validated.version, output };
      return state.retroInstall;
    } finally {
      if (deviceConnection && !deviceConnection._stream.destroyed) await runRemoteCommand(deviceConnection, 'rm -f ' + remotePath, 10000).catch(() => {});
    }
  } catch (error) {
    state.retroInstall = { running: false, done: true, success: false, percent: 0, stage: 'error', message: error.message };
    throw error;
  }
}

function setInstall(percent, stage, message) {
  state.install = { running: true, done: false, percent, stage, message };
}

async function performInstall() {
  if (state.install.running || state.retroInstall.running) throw new Error('Another installation is already running.');
  state.install = { running: true, done: false, percent: 2, stage: 'device', message: 'Rechecking the Samsung TV connection…' };
  try {
    if (!state.manualHost) throw new Error('Enter the Samsung TV IP address and connect first.');
    const device = await connectManualTv(state.manualHost);
    if (!device || !state.duid || !deviceConnection) throw new Error(state.discoveryMessage || 'Samsung TV connection failed.');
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
      await pushFile(deviceConnection, remotePath, wgt);
      setInstall(76, 'install', 'TV received the package. Running its Tizen installer…');
      const output = await runRemoteCommand(deviceConnection, 'vd_appinstall ' + validated.appId + ' ' + remotePath, 180000);
      if (!/spend time|success(?:fully)?|install(?:ation)? completed|installed/i.test(output) || /install failed|error\s*\[/i.test(output)) {
        throw new Error('The TV did not confirm installation. ' + output);
      }
      state.install = {
        running: false, done: true, success: true, percent: 100, stage: 'complete',
        message: 'PSP TV Port ' + validated.version + ' was installed. Open it from the TV Apps screen.',
        appId: validated.appId, version: validated.version, output,
      };
      return state.install;
    } finally {
      await fs.rm(localPath, { force: true }).catch(() => {});
      if (deviceConnection && !deviceConnection._stream.destroyed) {
        await runRemoteCommand(deviceConnection, 'rm -f ' + remotePath, 10000).catch(() => {});
      }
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
    tvIp: state.manualHost,
    release: state.release ? { tag: state.release.tag, version: state.release.version } : null,
    releaseReady: Boolean(state.release),
    releaseMessage: state.releaseMessage,
    retroRelease: state.retroRelease ? { tag: state.retroRelease.tag, version: state.retroRelease.version } : null,
    retroReleaseReady: Boolean(state.retroRelease),
    retroReleaseMessage: state.retroReleaseMessage,
    retroInstall: state.retroInstall,
    install: state.install,
  };
}

app.get('/', (_req, res) => res.redirect('/psp-installer'));
app.get('/psp-installer', (_req, res) => res.sendFile(path.join(__dirname, 'ui', 'index.html')));
app.get('/api/status', async (_req, res) => {
  await Promise.all([fetchRelease(false).catch(() => null), fetchRetroRelease(false).catch(error => { state.retroReleaseMessage = error.message; })]);
  res.json({ ok: true, ...publicStatus() });
});
app.post('/api/connect', async (req, res) => {
  const host = String(req.body?.ip || '').trim();
  try {
    await connectManualTv(host);
    res.json({ ok: true, ...publicStatus() });
  } catch (error) {
    res.status(400).json({ ok: false, error: error.message, ...publicStatus() });
  }
});
app.post('/api/install', async (_req, res) => {
  if (state.install.running || state.retroInstall.running) return res.status(409).json({ ok: false, error: 'Another installation is already running.' });
  try {
    const result = await performInstall();
    res.json({ ok: true, install: result });
  } catch (error) {
    res.status(500).json({ ok: false, error: error.message, install: state.install });
  }
});
app.post('/api/install/retrotv', async (_req, res) => {
  if (state.install.running || state.retroInstall.running) return res.status(409).json({ ok: false, error: 'Another installation is already running.' });
  try {
    const result = await performRetroInstall();
    res.json({ ok: true, install: result });
  } catch (error) {
    res.status(500).json({ ok: false, error: error.message, install: state.retroInstall });
  }
});
app.get('/api/health', (_req, res) => res.json({ ok: true, service: 'psp-tv-installer', version: '1.0.0' }));

if (require.main === module) {
  app.listen(PORT, '127.0.0.1', () => {
    console.log('');
    console.log('  PSP TV INSTALLER');
    console.log('  Local URL: http://127.0.0.1:' + PORT + '/psp-installer');
    console.log('  Target: ' + TARGET_MODEL + ' · ' + TARGET_TIZEN);
    console.log('  Transport: direct SDB over TCP ' + SDB_PORT + ' via adbhost');
    console.log('');
  });
}
module.exports = { parseDevices, parseDuid, extractAppId, localSubnets, isValidManualTvIp, verifySignedWgt };

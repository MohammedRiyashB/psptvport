'use strict';

const express = require('express');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const AdmZip = require('adm-zip');

const run = promisify(execFile);
const app = express();
const PORT = Number(process.env.PORT || 8787);
const SDB = process.env.SDB_PATH || 'sdb';
const TMP = path.join(os.tmpdir(), 'psp-tv-port-installer');
const MAX_WGT = 300 * 1024 * 1024;

app.use(express.json({ limit: '400mb' }));
app.use(express.static(path.join(__dirname, 'ui')));

async function sdb(args, timeout = 30000) {
  try {
    const { stdout, stderr } = await run(SDB, args, { timeout, maxBuffer: 8 * 1024 * 1024 });
    return (stdout || '') + (stderr || '');
  } catch (e) {
    throw new Error((e.stderr || e.stdout || e.message || 'SDB command failed').toString().trim());
  }
}

function parseDevices(output) {
  return output.split(/\r?\n/).slice(1).map(line => line.trim()).filter(Boolean)
    .map(line => {
      const parts = line.split(/\s+/);
      return { serial: parts[0], state: parts[1] || 'unknown' };
    }).filter(d => d.serial && d.state === 'device');
}

app.get('/api/status', async (_req, res) => {
  try {
    const output = await sdb(['devices']);
    res.json({ ok: true, devices: parseDevices(output), raw: output.trim() });
  } catch (e) { res.status(503).json({ ok: false, error: e.message }); }
});

app.post('/api/connect', async (req, res) => {
  const serial = String(req.body.serial || '').trim();
  if (!serial || !/^[a-zA-Z0-9._:-]+$/.test(serial)) return res.status(400).json({ error: 'Invalid SDB device serial.' });
  try {
    const output = await sdb(['-s', serial, 'shell', '0', 'getduid']);
    const match = output.match(/(?:2\.0#)?[A-Z0-9]{8,}/i);
    res.json({ ok: true, serial, duid: match ? (output.match(/2\.0#[A-Z0-9]+/i)?.[0] || match[0]) : null, raw: output.trim() });
  } catch (e) { res.status(502).json({ error: e.message }); }
});

app.post('/api/install', async (req, res) => {
  const serial = String(req.body.serial || '').trim();
  const name = String(req.body.filename || 'PSP-TV-Port.wgt').replace(/[^a-zA-Z0-9._-]/g, '_');
  const encoded = String(req.body.data || '');
  if (!serial || !/^[a-zA-Z0-9._:-]+$/.test(serial)) return res.status(400).json({ error: 'Connect to a TV first.' });
  if (!encoded || encoded.length > Math.ceil(MAX_WGT * 4 / 3) + 16) return res.status(413).json({ error: 'WGT missing or larger than 300 MB.' });

  const temp = path.join(TMP, crypto.randomUUID() + '-' + name);
  try {
    const buffer = Buffer.from(encoded, 'base64');
    if (!buffer.length || buffer.length > MAX_WGT) throw new Error('Invalid or oversized WGT.');
    const zip = new AdmZip(buffer);
    const entry = zip.getEntry('config.xml');
    if (!entry) throw new Error('This file is not a valid Tizen WGT: config.xml is missing.');
    const xml = entry.getData().toString('utf8');
    const idMatch = xml.match(/<tizen:application[^>]*\bid=["']([^"']+)["']/i);
    if (!idMatch) throw new Error('Could not read the Tizen application ID from config.xml.');
    const appId = idMatch[1];
    await fs.mkdir(TMP, { recursive: true });
    await fs.writeFile(temp, buffer, { mode: 0o600 });
    const remote = '/home/owner/share/tmp/sdk_tools/psp-tv-port-installer.wgt';
    await sdb(['-s', serial, 'shell', '0', 'mkdir', '-p', '/home/owner/share/tmp/sdk_tools']);
    await sdb(['-s', serial, 'push', temp, remote], 120000);
    const output = await sdb(['-s', serial, 'shell', '0', 'vd_appinstall', appId, remote], 180000);
    if (!/spend time|success|installed/i.test(output)) {
      throw new Error('TV did not report a confirmed installation. SDB output: ' + output.trim());
    }
    res.json({ ok: true, appId, output: output.trim() });
  } catch (e) {
    res.status(500).json({ error: e.message });
  } finally {
    await fs.rm(temp, { force: true }).catch(() => {});
  }
});

app.listen(PORT, '127.0.0.1', () => {
  console.log('PSP-TV-Port Installer: http://127.0.0.1:' + PORT);
  console.log('Make sure SDB is installed and the TV Developer Mode is enabled.');
});

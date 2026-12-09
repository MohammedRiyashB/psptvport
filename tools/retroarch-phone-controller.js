'use strict';

const http = require('http');
const path = require('path');
const fs = require('fs');
const dgram = require('dgram');
const WebSocket = require('ws');

const HOST = '127.0.0.1';
const PORT = Number(process.env.PORT || 8788);
const DEFAULT_TV_IP = process.env.TV_IP || '10.73.17.198';
const RETROPAD_PORT = Number(process.env.RETROPAD_PORT || 55400);
const NETWORK_COMMAND_PORT = Number(process.env.NETWORK_COMMAND_PORT || 55355);

// Libretro joypad IDs (libretro.h): B=0, Y=1, Select=2, Start=3,
// Up=4, Down=5, Left=6, Right=7, A=8, X=9, L=10, R=11.
const BUTTON_IDS = Object.freeze({
  KEY_GREEN: 0, KEY_YELLOW: 1, KEY_2: 2, KEY_ENTER: 3,
  KEY_UP: 4, KEY_DOWN: 5, KEY_LEFT: 6, KEY_RIGHT: 7,
  KEY_RED: 8, KEY_BLUE: 9, KEY_1: 10, KEY_3: 11
});
const COMMAND_KEYS = new Set(['KEY_PLAYPAUSE']);
const COMMANDS = new Set(['click', 'press', 'release']);

let tvIp = DEFAULT_TV_IP;
let state = 'ready';
let detail = 'Ready to send RetroPad UDP input. Open the page and tap Connect.';
const udp = dgram.createSocket('udp4');
const inputWss = new WebSocket.Server({ noServer: true, perMessageDeflate: false, maxPayload: 2048 });
const page = fs.readFileSync(path.join(__dirname, 'retroarch-phone-controller.html'), 'utf8');

function getStatus() {
  return { state, detail, tvIp, port: RETROPAD_PORT, connected: !!tvIp };
}
function broadcastStatus() {
  const packet = JSON.stringify(Object.assign({ type: 'status' }, getStatus()));
  for (const client of inputWss.clients) {
    if (client.readyState === WebSocket.OPEN) {
      try { client.send(packet); } catch (_) {}
    }
  }
}
function setState(next, message) {
  state = next;
  detail = message || next;
  console.log('[RetroPad] ' + state + ': ' + detail);
  broadcastStatus();
}
function validIPv4(ip) {
  if (!/^(\d{1,3}\.){3}\d{1,3}$/.test(ip)) return false;
  return ip.split('.').every(part => Number(part) >= 0 && Number(part) <= 255);
}

// Remote RetroPad receives the native libretro remote_joypad_message:
// int32 port, int32 device, int32 index, int32 id, uint16 state.
// Tizen/ARM and Android/ARM are little-endian.
function sendRetroPad(id, pressed) {
  const packet = Buffer.alloc(20);
  packet.writeInt32LE(0, 0);       // RetroArch player port 0 = User 1
  packet.writeInt32LE(1, 4);       // RETRO_DEVICE_JOYPAD
  packet.writeInt32LE(0, 8);       // joypad index
  packet.writeInt32LE(id, 12);     // RETRO_DEVICE_ID_JOYPAD_*
  packet.writeUInt16LE(pressed ? 1 : 0, 16);
  udp.send(packet, RETROPAD_PORT, tvIp, error => {
    if (error) console.error('[RetroPad] UDP send error:', error.message);
  });
}
function sendNetworkCommand(command) {
  const message = Buffer.from(command, 'utf8');
  udp.send(message, NETWORK_COMMAND_PORT, tvIp, error => {
    if (error) console.error('[Network Commands] UDP send error:', error.message);
  });
}
function sendInput(key, action) {
  action = action || 'click';
  if (!COMMANDS.has(action)) throw new Error('Unsupported action: ' + action);
  if (COMMAND_KEYS.has(key)) {
    if (action === 'click') sendNetworkCommand('MENU_TOGGLE');
    return true;
  }
  const id = BUTTON_IDS[key];
  if (id === undefined) throw new Error('Unsupported RetroPad control: ' + key);
  if (action === 'click') {
    sendRetroPad(id, true);
    setTimeout(() => sendRetroPad(id, false), 45);
  } else {
    sendRetroPad(id, action === 'press');
  }
  return true;
}
function json(res, code, body) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}
function readJson(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', chunk => {
      raw += chunk;
      if (raw.length > 4096) { reject(new Error('Request too large.')); req.destroy(); }
    });
    req.on('end', () => {
      try { resolve(raw ? JSON.parse(raw) : {}); } catch (_) { reject(new Error('Invalid JSON.')); }
    });
    req.on('error', reject);
  });
}
const server = http.createServer(async (req, res) => {
  const pathname = new URL(req.url, 'http://127.0.0.1').pathname;
  if (req.method === 'GET' && pathname === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end(page);
  }
  if (req.method === 'GET' && pathname === '/api/status') return json(res, 200, getStatus());
  if (req.method === 'POST' && pathname === '/api/connect') {
    try {
      const body = await readJson(req);
      const ip = String(body.ip || '').trim();
      if (!validIPv4(ip)) throw new Error('Enter a valid TV IPv4 address.');
      tvIp = ip;
      setState('ready', 'TV target set to ' + tvIp + ':' + RETROPAD_PORT + '. UDP has no handshake; test a button in RetroArch.');
      return json(res, 200, getStatus());
    } catch (error) {
      return json(res, 400, Object.assign({ error: error.message }, getStatus()));
    }
  }
  if (req.method === 'POST' && pathname === '/api/key') {
    try {
      const body = await readJson(req);
      sendInput(String(body.key || ''), String(body.action || 'click'));
      return json(res, 200, { ok: true });
    } catch (error) { return json(res, 400, { error: error.message }); }
  }
  return json(res, 404, { error: 'Not found.' });
});
server.on('upgrade', (req, networkSocket, head) => {
  const pathname = new URL(req.url, 'http://127.0.0.1').pathname;
  if (pathname !== '/input') { networkSocket.destroy(); return; }
  inputWss.handleUpgrade(req, networkSocket, head, client => inputWss.emit('connection', client, req));
});
inputWss.on('connection', client => {
  const held = new Set();
  client.send(JSON.stringify(Object.assign({ type: 'status' }, getStatus())));
  client.on('message', raw => {
    let packet;
    try { packet = JSON.parse(String(raw)); } catch (_) { return; }
    if (!packet || packet.type !== 'key') return;
    const key = String(packet.key || '');
    const action = String(packet.action || 'click');
    try {
      sendInput(key, action);
      if (action === 'press' && BUTTON_IDS[key] !== undefined) held.add(key);
      if (action === 'release') held.delete(key);
    } catch (error) {
      try { client.send(JSON.stringify({ type: 'input-error', error: error.message })); } catch (_) {}
    }
  });
  client.on('close', () => {
    for (const key of held) {
      const id = BUTTON_IDS[key];
      if (id !== undefined) sendRetroPad(id, false);
    }
    held.clear();
  });
  client.on('error', () => {});
});
server.listen(PORT, HOST, () => {
  console.log('');
  console.log('RetroArch Network RetroPad Controller is ready.');
  console.log('Open on this phone: http://localhost:' + PORT);
  console.log('TV target: ' + tvIp);
  console.log('RetroPad UDP port: ' + RETROPAD_PORT + ' (User 1 / Port 1)');
  console.log('Network Commands UDP port: ' + NETWORK_COMMAND_PORT);
  console.log('Keep this Termux session running while playing.');
  console.log('');
});
process.on('SIGINT', () => {
  for (const client of inputWss.clients) { try { client.close(); } catch (_) {} }
  udp.close();
  server.close(() => process.exit(0));
});

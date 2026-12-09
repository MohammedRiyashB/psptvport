'use strict';

const http = require('http');
const path = require('path');
const fs = require('fs');
const os = require('os');
const dgram = require('dgram');
const WebSocket = require('ws');

const HOST = '127.0.0.1';
const HTTP_PORT = Number(process.env.PORT || 8788);
const DEFAULT_TV_IP = process.env.TV_IP || '10.73.17.198';
const DEFAULT_RETROPAD_BASE_PORT = Number(process.env.RETROPAD_PORT || 55400);
const DEFAULT_COMMAND_PORT = Number(process.env.NETWORK_COMMAND_PORT || 55355);
const USER_INDEX = 0;
const CLIENT_NAME = 'DSLinkRetroArchController';
const TOKEN_FILE = path.join(os.homedir(), '.retroarch-phone-controller-token.json');

const BUTTON_IDS = Object.freeze({
  KEY_GREEN: 0, KEY_YELLOW: 1, KEY_2: 2, KEY_ENTER: 3,
  KEY_UP: 4, KEY_DOWN: 5, KEY_LEFT: 6, KEY_RIGHT: 7,
  KEY_RED: 8, KEY_BLUE: 9, KEY_1: 10, KEY_3: 11
});
const VALID_ACTIONS = new Set(['click', 'press', 'release']);
const udp = dgram.createSocket('udp4');
const inputWss = new WebSocket.Server({ noServer: true, perMessageDeflate: false, maxPayload: 2048 });
const page = fs.readFileSync(path.join(__dirname, 'retroarch-phone-controller.html'), 'utf8');

let tvIp = DEFAULT_TV_IP;
let retropadBasePort = DEFAULT_RETROPAD_BASE_PORT;
let networkCommandPort = DEFAULT_COMMAND_PORT;
let targetSet = false;
let state = 'ready';
let detail = 'Ready. Connect to the Samsung TV to authorize the controller.';
let remoteSocket = null;
let remoteConnected = false;
let remoteConnecting = false;
let remoteGeneration = 0;
let remoteToken = '';
let shuttingDown = false;
const activeButtons = new Set();
const clickTimers = new Map();

try {
  const saved = JSON.parse(fs.readFileSync(TOKEN_FILE, 'utf8'));
  if (saved && saved.ip === tvIp && saved.token) remoteToken = String(saved.token);
} catch (_) {}

function getStatus() {
  return {
    state, detail, tvIp, retropadBasePort,
    retropadPort: retropadBasePort + USER_INDEX,
    networkCommandPort, user: USER_INDEX + 1,
    targetConfigured: targetSet, connected: remoteConnected
  };
}
function broadcastStatus() {
  const packet = JSON.stringify(Object.assign({ type: 'status' }, getStatus()));
  for (const client of inputWss.clients) if (client.readyState === WebSocket.OPEN) {
    try { client.send(packet); } catch (_) {}
  }
}
function setState(next, message) {
  state = next; detail = message || next;
  console.log('[Controller] ' + state + ': ' + detail);
  broadcastStatus();
}
function validIPv4(ip) {
  if (!/^(\d{1,3}\.){3}\d{1,3}$/.test(ip)) return false;
  return ip.split('.').every(part => Number(part) >= 0 && Number(part) <= 255);
}
function validPort(value) {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1024 && n <= 65535;
}
function buildRetroPadPacket(id, pressed) {
  const packet = Buffer.alloc(20);
  packet.writeInt32LE(USER_INDEX, 0);
  packet.writeInt32LE(1, 4);
  packet.writeInt32LE(0, 8);
  packet.writeInt32LE(id, 12);
  packet.writeUInt16LE(pressed ? 1 : 0, 16);
  return packet;
}
function sendRetroPad(id, pressed) {
  if (!targetSet) throw new Error('Connect to the Samsung TV first.');
  udp.send(buildRetroPadPacket(id, pressed), retropadBasePort + USER_INDEX, tvIp,
    error => { if (error) console.error('[RetroPad] ' + error.message); });
  if (pressed) activeButtons.add(id); else activeButtons.delete(id);
}
function sendNetworkCommand(command) {
  if (!targetSet) throw new Error('Connect to the Samsung TV first.');
  udp.send(Buffer.from(command, 'utf8'), networkCommandPort, tvIp,
    error => { if (error) console.error('[Network Commands] ' + error.message); });
}
function samsungMessage(key, action) {
  if (!remoteSocket || remoteSocket.readyState !== WebSocket.OPEN || !remoteConnected) return false;
  const msg = {
    method: 'ms.remote.control',
    params: {
      Cmd: action === 'release' ? 'Release' : 'Press',
      DataOfCmd: key,
      Option: 'false',
      TypeOfRemote: 'SendRemoteKey'
    }
  };
  try { remoteSocket.send(JSON.stringify(msg)); return true; } catch (_) { return false; }
}
function samsungClick(key) {
  if (!samsungMessage(key, 'press')) return;
  setTimeout(() => samsungMessage(key, 'release'), 90);
}
function releaseAllButtons() {
  for (const timer of clickTimers.values()) clearTimeout(timer);
  clickTimers.clear();
  for (const id of Array.from(activeButtons)) {
    try { sendRetroPad(id, false); } catch (_) {}
  }
  activeButtons.clear();
}
function releaseRemote() {
  if (remoteSocket && remoteSocket.readyState === WebSocket.OPEN) {
    for (const key of Object.keys(BUTTON_IDS)) samsungMessage(key, 'release');
  }
}
function sendInput(key, action) {
  action = action || 'click';
  if (!VALID_ACTIONS.has(action)) throw new Error('Unsupported action: ' + action);

  if (key === 'KEY_PLAYPAUSE') {
    if (action === 'click') {
      sendNetworkCommand('MENU_TOGGLE');
      samsungClick('KEY_PLAYPAUSE');
    }
    return true;
  }
  const id = BUTTON_IDS[key];
  if (id === undefined) throw new Error('Unsupported controller button: ' + key);

  if (action === 'click') {
    const old = clickTimers.get(id);
    if (old) clearTimeout(old);
    sendRetroPad(id, true);
    samsungClick(key);
    clickTimers.set(id, setTimeout(() => {
      clickTimers.delete(id);
      try { sendRetroPad(id, false); } catch (_) {}
    }, 70));
  } else {
    const old = clickTimers.get(id);
    if (old) { clearTimeout(old); clickTimers.delete(id); }
    sendRetroPad(id, action === 'press');
    samsungMessage(key, action);
  }
  return true;
}
function saveToken(token) {
  remoteToken = String(token || '');
  try { fs.writeFileSync(TOKEN_FILE, JSON.stringify({ ip: tvIp, token: remoteToken }), { mode: 0o600 }); }
  catch (error) { console.error('[TV] Could not save authorization token:', error.message); }
}
function closeRemote() {
  remoteConnected = false;
  remoteConnecting = false;
  const old = remoteSocket;
  remoteSocket = null;
  if (old) {
    try { old.removeAllListeners(); old.close(); } catch (_) {}
  }
}
function connectToTv(ip) {
  return new Promise((resolve, reject) => {
    if (remoteConnected && remoteSocket && remoteSocket.readyState === WebSocket.OPEN && tvIp === ip) return resolve(true);
    closeRemote();
    tvIp = ip;
    const generation = ++remoteGeneration;
    remoteConnecting = true;
    setState('connecting', 'Connecting to Samsung TV and waiting for its Allow Access permission…');
    let settled = false;
    let lastError = null;
    let attempt = 0;
    const finishError = error => {
      if (settled) return;
      settled = true; remoteConnecting = false; remoteConnected = false;
      setState('error', error.message || 'Samsung TV connection failed.');
      reject(error);
    };
    const tryPort = () => {
      if (generation !== remoteGeneration || shuttingDown) return;
      attempt++;
      const port = attempt === 1 ? 8001 : 8002;
      const protocol = port === 8001 ? 'ws' : 'wss';
      const name = Buffer.from(CLIENT_NAME).toString('base64');
      const tokenPart = remoteToken ? '&token=' + encodeURIComponent(remoteToken) : '';
      const url = protocol + '://' + ip + ':' + port +
        '/api/v2/channels/samsung.remote.control?name=' + encodeURIComponent(name) + tokenPart;
      let ws;
      try {
        ws = new WebSocket(url, { rejectUnauthorized: false, handshakeTimeout: 7000 });
      } catch (error) {
        lastError = error;
        if (attempt < 2) tryPort(); else finishError(lastError);
        return;
      }
      remoteSocket = ws;
      let opened = false;
      const timeout = setTimeout(() => {
        if (settled || generation !== remoteGeneration) return;
        try { ws.terminate(); } catch (_) {}
        lastError = new Error('Samsung TV did not respond on port ' + port + '.');
        if (attempt < 2) tryPort(); else finishError(lastError);
      }, 9000);
      ws.on('open', () => { opened = true; });
      ws.on('message', raw => {
        let message;
        try { message = JSON.parse(String(raw)); } catch (_) { return; }
        if (message.event === 'ms.channel.connect') {
          clearTimeout(timeout);
          if (message.data && message.data.token) saveToken(message.data.token);
          settled = true; remoteConnecting = false; remoteConnected = true;
          setState('connected', 'Samsung TV authorized. RetroPad UDP ' + (retropadBasePort + USER_INDEX) + ' is ready for game input.');
          resolve(true);
        } else if (message.event === 'ms.channel.unauthorized') {
          clearTimeout(timeout);
          lastError = new Error('TV denied access. Select Allow on the Samsung TV, then connect again.');
          try { ws.close(); } catch (_) {}
          if (attempt < 2) {
            // The secure channel may still succeed; otherwise surface the permission message.
            setTimeout(() => { if (!settled && generation === remoteGeneration) tryPort(); }, 350);
          } else finishError(lastError);
        }
      });
      ws.on('error', error => {
        lastError = error;
        if (!opened && !settled) {
          clearTimeout(timeout);
          if (attempt < 2) tryPort(); else finishError(error);
        }
      });
      ws.on('close', () => {
        clearTimeout(timeout);
        if (generation !== remoteGeneration) return;
        if (remoteSocket === ws) {
          remoteConnected = false;
          if (!settled) {
            lastError = lastError || new Error('Samsung TV closed the connection. Check the TV Allow Access prompt.');
            if (attempt < 2) tryPort(); else finishError(lastError);
          } else setState('disconnected', 'Samsung TV connection closed. Reconnect before playing.');
        }
      });
    };
    tryPort();
  });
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
  if (req.method === 'GET' && (pathname === '/' || pathname === '/psp-installer')) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end(page);
  }
  if (req.method === 'GET' && pathname === '/api/status') return json(res, 200, getStatus());

  if (req.method === 'POST' && pathname === '/api/connect') {
    try {
      const body = await readJson(req);
      const ip = String(body.ip || '').trim();
      const nextRetro = body.retropadBasePort === undefined ? retropadBasePort : Number(body.retropadBasePort);
      const nextCommand = body.networkCommandPort === undefined ? networkCommandPort : Number(body.networkCommandPort);
      if (!validIPv4(ip)) throw new Error('Enter a valid TV IPv4 address.');
      if (!validPort(nextRetro)) throw new Error('RetroPad base port must be 1024–65535.');
      if (!validPort(nextCommand)) throw new Error('Network Commands port must be 1024–65535.');
      releaseAllButtons();
      retropadBasePort = nextRetro;
      networkCommandPort = nextCommand;
      if (remoteToken && tvIp !== ip) remoteToken = '';
      await connectToTv(ip);
      targetSet = true;
      setState('connected', 'Samsung TV authorized. RetroArch User 1 input uses UDP ' +
        (retropadBasePort + USER_INDEX) + '; Network Commands uses UDP ' + networkCommandPort + '.');
      return json(res, 200, getStatus());
    } catch (error) {
      targetSet = false;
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
  if (req.method === 'POST' && pathname === '/api/disconnect') {
    releaseAllButtons(); releaseRemote(); targetSet = false; closeRemote();
    setState('ready', 'Disconnected from Samsung TV.');
    return json(res, 200, getStatus());
  }
  return json(res, 404, { error: 'Not found.' });
});

server.on('upgrade', (req, socket, head) => {
  if (new URL(req.url, 'http://127.0.0.1').pathname !== '/input') { socket.destroy(); return; }
  inputWss.handleUpgrade(req, socket, head, client => inputWss.emit('connection', client, req));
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
      if (id !== undefined) {
        try { sendRetroPad(id, false); } catch (_) {}
        samsungMessage(key, 'release');
      }
    }
    held.clear();
  });
  client.on('error', () => {});
});
udp.on('error', error => console.error('[UDP] ' + error.message));
server.listen(HTTP_PORT, HOST, () => {
  console.log('');
  console.log('Samsung TV + RetroArch Network RetroPad Controller is ready.');
  console.log('Open on this phone: http://localhost:' + HTTP_PORT);
  console.log('Default Samsung TV: ' + tvIp);
  console.log('Samsung Remote authorization: WebSocket 8001 / 8002');
  console.log('RetroArch User 1 RetroPad: UDP ' + (retropadBasePort + USER_INDEX));
  console.log('Network Commands: UDP ' + networkCommandPort);
  console.log('Keep this Termux session running while playing.');
  console.log('');
});
function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  releaseAllButtons(); releaseRemote(); closeRemote();
  for (const client of inputWss.clients) try { client.close(); } catch (_) {}
  setTimeout(() => {
    try { udp.close(); } catch (_) {}
    server.close(() => process.exit(0));
  }, 50);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

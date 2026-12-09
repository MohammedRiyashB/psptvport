'use strict';

const http = require('http');
const path = require('path');
const fs = require('fs');
const dgram = require('dgram');
const WebSocket = require('ws');

const HOST = '127.0.0.1';
const HTTP_PORT = Number(process.env.PORT || 8788);
const DEFAULT_TV_IP = process.env.TV_IP || '10.73.17.198';
const DEFAULT_RETROPAD_BASE_PORT = Number(process.env.RETROPAD_PORT || 55400);
const DEFAULT_COMMAND_PORT = Number(process.env.NETWORK_COMMAND_PORT || 55355);
const USER_INDEX = 0; // User 1 is zero-based index 0; its UDP port is base + 0.

// libretro.h: RETRO_DEVICE_ID_JOYPAD_*
// B=0, Y=1, Select=2, Start=3, Up=4, Down=5, Left=6, Right=7,
// A=8, X=9, L=10, R=11.
const BUTTON_IDS = Object.freeze({
  KEY_GREEN: 0, KEY_YELLOW: 1, KEY_2: 2, KEY_ENTER: 3,
  KEY_UP: 4, KEY_DOWN: 5, KEY_LEFT: 6, KEY_RIGHT: 7,
  KEY_RED: 8, KEY_BLUE: 9, KEY_1: 10, KEY_3: 11
});
const COMMAND_KEYS = new Set(['KEY_PLAYPAUSE']);
const VALID_ACTIONS = new Set(['click', 'press', 'release']);

let tvIp = DEFAULT_TV_IP;
let retropadBasePort = DEFAULT_RETROPAD_BASE_PORT;
let networkCommandPort = DEFAULT_COMMAND_PORT;
let targetSet = false;
let state = 'ready';
let detail = 'Local controller is ready. Set the TV target before sending buttons.';
const activeButtons = new Set();
const clickTimers = new Map();
const udp = dgram.createSocket('udp4');
const inputWss = new WebSocket.Server({
  noServer: true,
  perMessageDeflate: false,
  maxPayload: 2048
});
const page = fs.readFileSync(path.join(__dirname, 'retroarch-phone-controller.html'), 'utf8');

function getStatus() {
  return {
    state,
    detail,
    tvIp,
    retropadBasePort,
    retropadPort: retropadBasePort + USER_INDEX,
    networkCommandPort,
    user: USER_INDEX + 1,
    targetConfigured: targetSet,
    connected: false // UDP has no handshake; never claim a confirmed connection.
  };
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
  if (!/^(\\d{1,3}\\.){3}\\d{1,3}$/.test(ip)) return false;
  return ip.split('.').every(part => Number(part) >= 0 && Number(part) <= 255);
}

function validPort(value) {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1024 && n <= 65535;
}

// RetroArch's remote_message is 20 bytes on little-endian targets:
// int32 port, int32 device, int32 index, int32 id, uint16 state,
// followed by 2 bytes of structure padding.
// User 1 listens on Network RetroPad Base Port + 0 (normally UDP 55400).
function buildRetroPadPacket(id, pressed) {
  const packet = Buffer.alloc(20);
  packet.writeInt32LE(USER_INDEX, 0);
  packet.writeInt32LE(1, 4);       // RETRO_DEVICE_JOYPAD
  packet.writeInt32LE(0, 8);       // joypad index
  packet.writeInt32LE(id, 12);     // RETRO_DEVICE_ID_JOYPAD_*
  packet.writeUInt16LE(pressed ? 1 : 0, 16);
  return packet;
}

function sendRetroPad(id, pressed) {
  if (!targetSet) throw new Error('Set the TV target first.');
  const packet = buildRetroPadPacket(id, pressed);
  const destinationPort = retropadBasePort + USER_INDEX;
  udp.send(packet, destinationPort, tvIp, error => {
    if (error) console.error('[RetroPad] UDP send error:', error.message);
  });
  if (pressed) activeButtons.add(id);
  else activeButtons.delete(id);
}

function sendNetworkCommand(command) {
  if (!targetSet) throw new Error('Set the TV target first.');
  // Network Commands is a separate UDP interface (default port 55355).
  udp.send(Buffer.from(command, 'utf8'), networkCommandPort, tvIp, error => {
    if (error) console.error('[Network Commands] UDP send error:', error.message);
  });
}

function releaseAllButtons() {
  for (const timer of clickTimers.values()) clearTimeout(timer);
  clickTimers.clear();
  for (const id of Array.from(activeButtons)) {
    try { sendRetroPad(id, false); } catch (_) {}
  }
  activeButtons.clear();
}

function sendInput(key, action) {
  action = action || 'click';
  if (!VALID_ACTIONS.has(action)) throw new Error('Unsupported action: ' + action);

  if (COMMAND_KEYS.has(key)) {
    if (action === 'click') sendNetworkCommand('MENU_TOGGLE');
    return true;
  }

  const id = BUTTON_IDS[key];
  if (id === undefined) throw new Error('Unsupported RetroPad control: ' + key);

  if (action === 'click') {
    const oldTimer = clickTimers.get(id);
    if (oldTimer) clearTimeout(oldTimer);
    sendRetroPad(id, true);
    const timer = setTimeout(() => {
      clickTimers.delete(id);
      try { sendRetroPad(id, false); } catch (_) {}
    }, 60);
    clickTimers.set(id, timer);
  } else {
    const oldTimer = clickTimers.get(id);
    if (oldTimer) {
      clearTimeout(oldTimer);
      clickTimers.delete(id);
    }
    sendRetroPad(id, action === 'press');
  }
  return true;
}

function json(res, code, body) {
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(JSON.stringify(body));
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', chunk => {
      raw += chunk;
      if (raw.length > 4096) {
        reject(new Error('Request too large.'));
        req.destroy();
      }
    });
    req.on('end', () => {
      try { resolve(raw ? JSON.parse(raw) : {}); }
      catch (_) { reject(new Error('Invalid JSON.')); }
    });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const pathname = new URL(req.url, 'http://127.0.0.1').pathname;

  if (req.method === 'GET' && pathname === '/') {
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store'
    });
    return res.end(page);
  }

  if (req.method === 'GET' && pathname === '/api/status')
    return json(res, 200, getStatus());

  if (req.method === 'POST' && pathname === '/api/connect') {
    try {
      const body = await readJson(req);
      const nextIp = String(body.ip || '').trim();
      const nextRetroPadPort = body.retropadBasePort === undefined
        ? retropadBasePort : Number(body.retropadBasePort);
      const nextCommandPort = body.networkCommandPort === undefined
        ? networkCommandPort : Number(body.networkCommandPort);

      if (!validIPv4(nextIp)) throw new Error('Enter a valid TV IPv4 address.');
      if (!validPort(nextRetroPadPort)) throw new Error('RetroPad base port must be 1024–65535.');
      if (!validPort(nextCommandPort)) throw new Error('Network Commands port must be 1024–65535.');

      // Release any held controls to the previous target before changing it.
      releaseAllButtons();
      tvIp = nextIp;
      retropadBasePort = nextRetroPadPort;
      networkCommandPort = nextCommandPort;
      targetSet = true;

      setState(
        'target-set',
        'Target set: ' + tvIp +
        ' · User 1 RetroPad UDP ' + (retropadBasePort + USER_INDEX) +
        ' · Commands UDP ' + networkCommandPort +
        '. UDP has no acknowledgement; test a button in RetroArch.'
      );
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
    } catch (error) {
      return json(res, 400, { error: error.message });
    }
  }

  if (req.method === 'POST' && pathname === '/api/disconnect') {
    releaseAllButtons();
    targetSet = false;
    setState('ready', 'TV target cleared.');
    return json(res, 200, getStatus());
  }

  return json(res, 404, { error: 'Not found.' });
});

server.on('upgrade', (req, networkSocket, head) => {
  const pathname = new URL(req.url, 'http://127.0.0.1').pathname;
  if (pathname !== '/input') {
    networkSocket.destroy();
    return;
  }
  inputWss.handleUpgrade(req, networkSocket, head, client => {
    inputWss.emit('connection', client, req);
  });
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
      try {
        client.send(JSON.stringify({ type: 'input-error', error: error.message }));
      } catch (_) {}
    }
  });

  client.on('close', () => {
    for (const key of held) {
      const id = BUTTON_IDS[key];
      if (id !== undefined) {
        try { sendRetroPad(id, false); } catch (_) {}
      }
    }
    held.clear();
  });

  client.on('error', () => {});
});

udp.on('error', error => {
  console.error('[UDP] Socket error:', error.message);
});

server.listen(HTTP_PORT, HOST, () => {
  console.log('');
  console.log('RetroArch Network RetroPad Controller is ready.');
  console.log('Open on this phone: http://localhost:' + HTTP_PORT);
  console.log('Default TV target: ' + tvIp);
  console.log('User 1 RetroPad UDP base port: ' + retropadBasePort);
  console.log('Network Commands UDP port: ' + networkCommandPort);
  console.log('Set the target on the page; no Samsung remote pairing is used.');
  console.log('Keep this Termux session running while playing.');
  console.log('');
});

let shuttingDown = false;
function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  releaseAllButtons();
  for (const client of inputWss.clients) {
    try { client.close(); } catch (_) {}
  }
  // Give release datagrams a moment to leave before closing the UDP socket.
  setTimeout(() => {
    try { udp.close(); } catch (_) {}
    server.close(() => process.exit(0));
  }, 40);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

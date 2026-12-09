'use strict';

const http = require('http');
const os = require('os');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');

const HOST = '127.0.0.1';
const PORT = Number(process.env.PORT || 8788);
const CLIENT_NAME = 'DSLinkRetroArchController';
const TOKEN_FILE = path.join(os.homedir(), '.retroarch-phone-controller-token.json');
const ALLOWED = new Set([
  'KEY_UP','KEY_DOWN','KEY_LEFT','KEY_RIGHT','KEY_ENTER','KEY_RETURN',
  'KEY_RED','KEY_GREEN','KEY_YELLOW','KEY_BLUE',
  'KEY_0','KEY_1','KEY_2','KEY_3','KEY_4','KEY_5','KEY_6','KEY_7','KEY_8','KEY_9',
  'KEY_PLAY','KEY_PAUSE','KEY_PLAYPAUSE','KEY_CHUP','KEY_CHDOWN'
]);
const COMMANDS = new Set(['click','press','release']);

let socket = null;
let tvIp = '';
let activePort = 0;
let state = 'disconnected';
let detail = 'Enter the TV IP and connect.';
let tokenStore = {};
try { tokenStore = JSON.parse(fs.readFileSync(TOKEN_FILE, 'utf8')); } catch (_) {}

const inputWss = new WebSocket.Server({ noServer:true, perMessageDeflate:false, maxPayload:2048 });

function getStatus() {
  return {
    state,
    detail,
    tvIp,
    port:activePort,
    connected:!!(socket && socket.readyState === WebSocket.OPEN && state === 'connected')
  };
}
function broadcastStatus() {
  const packet = JSON.stringify(Object.assign({type:'status'}, getStatus()));
  for (const client of inputWss.clients) {
    if (client.readyState === WebSocket.OPEN) {
      try { client.send(packet); } catch (_) {}
    }
  }
}
function setState(next, message) {
  state = next; detail = message || next;
  console.log('[controller] ' + state + ': ' + detail);
  broadcastStatus();
}
function saveToken(ip, token) {
  tokenStore[ip] = token;
  try { fs.writeFileSync(TOKEN_FILE, JSON.stringify(tokenStore, null, 2), {mode:0o600}); } catch (_) {}
}
function closeSocket() {
  if (socket) {
    const old = socket; socket = null;
    try { old.removeAllListeners(); old.close(); } catch (_) {}
  }
  activePort = 0;
}
function sendKey(key, action) {
  action = action || 'click';
  if (!ALLOWED.has(key)) throw new Error('Unsupported TV key: ' + key);
  if (!COMMANDS.has(action)) throw new Error('Unsupported key action: ' + action);
  if (!socket || socket.readyState !== WebSocket.OPEN || state !== 'connected') {
    if (action === 'release') return false;
    throw new Error('TV is not connected. Tap CONNECT TV and approve the TV request.');
  }
  const cmd = action === 'press' ? 'Press' : action === 'release' ? 'Release' : 'Click';
  socket.send(JSON.stringify({
    method:'ms.remote.control',
    params:{Cmd:cmd,DataOfCmd:key,Option:'false',TypeOfRemote:'SendRemoteKey'}
  }));
  return true;
}

function connectToTv(ip) {
  return new Promise(function(resolve, reject) {
    if (!/^(\d{1,3}\.){3}\d{1,3}$/.test(ip)) {
      reject(new Error('Enter a valid TV IPv4 address.')); return;
    }
    if (tvIp === ip && socket && socket.readyState === WebSocket.OPEN && state === 'connected') {
      resolve(getStatus()); return;
    }
    closeSocket(); tvIp = ip;
    setState('connecting','Trying the Samsung TV remote service…');
    const ports=[8001,8002];
    let portIndex=0,settled=false,lastError='No response from the TV remote service.';

    function attempt() {
      if(settled)return;
      if(portIndex>=ports.length){
        settled=true;
        setState('error',lastError+' Check same-hotspot connection and TV remote access.');
        reject(new Error(detail));return;
      }
      const port=ports[portIndex++];
      const scheme=port===8001?'ws':'wss';
      const name=Buffer.from(CLIENT_NAME).toString('base64');
      const token=tokenStore[ip]?'&token='+encodeURIComponent(tokenStore[ip]):'';
      const address=scheme+'://'+ip+':'+port+'/api/v2/channels/samsung.remote.control?name='+encodeURIComponent(name)+token;
      let accepted=false,opened=false,timer=null,client;
      try {
        client=new WebSocket(address,{rejectUnauthorized:false,handshakeTimeout:8000,perMessageDeflate:false});
      } catch(error) { lastError=error.message;attempt();return; }
      socket=client;activePort=port;
      setState('connecting','Connecting to TV on port '+port+'…');
      client.on('open',function(){
        opened=true;
        if(!accepted)setState('waiting','Connection opened. Accept the remote-control permission popup on the TV.');
      });
      client.on('message',function(raw){
        let message;try{message=JSON.parse(String(raw));}catch(_){return;}
        if(message.event==='ms.channel.connect'){
          accepted=true;
          if(message.data&&message.data.token)saveToken(ip,String(message.data.token));
          if(timer)clearTimeout(timer);
          setState('connected','TV connected. Buttons now use one persistent Wi‑Fi input channel.');
          if(!settled){settled=true;resolve(getStatus());}
        } else if(message.event==='ms.channel.unauthorized') {
          setState('waiting','Approve the remote-control request on the TV screen.');
        } else if(message.event==='ms.channel.timeout') {
          lastError='TV remote authorization timed out.';
        }
      });
      client.on('error',function(error){
        lastError='Port '+port+': '+(error&&error.message?error.message:'connection error');
      });
      client.on('close',function(){
        if(socket!==client)return;
        socket=null;if(timer)clearTimeout(timer);
        if(accepted)setState('disconnected','TV remote connection closed. Tap CONNECT TV to retry.');
        else if(!settled)setTimeout(attempt,250);
      });
      timer=setTimeout(function(){
        if(accepted||settled)return;
        lastError=opened?'No TV approval response on port '+port+'.':'Port '+port+' did not open.';
        try{client.terminate();}catch(_){}
        if(socket===client)socket=null;
        attempt();
      },15000);
    }
    attempt();
  });
}

function json(res,code,body) {
  res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
  res.end(JSON.stringify(body));
}
function readJson(req) {
  return new Promise(function(resolve,reject){
    let raw='';
    req.on('data',function(chunk){
      raw+=chunk;
      if(raw.length>4096){reject(new Error('Request too large.'));req.destroy();}
    });
    req.on('end',function(){
      try{resolve(raw?JSON.parse(raw):{});}catch(_){reject(new Error('Invalid JSON.'));}
    });
    req.on('error',reject);
  });
}

const page=fs.readFileSync(path.join(__dirname,'retroarch-phone-controller.html'),'utf8');
const server=http.createServer(async function(req,res){
  const pathname=new URL(req.url,'http://127.0.0.1').pathname;
  if(req.method==='GET'&&pathname==='/'){
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});
    return res.end(page);
  }
  if(req.method==='GET'&&pathname==='/api/status')return json(res,200,getStatus());
  if(req.method==='POST'&&pathname==='/api/connect'){
    try{
      const body=await readJson(req);
      return json(res,200,await connectToTv(String(body.ip||'').trim()));
    }catch(error){return json(res,400,Object.assign({error:error.message},getStatus()));}
  }
  // Kept for older/manual tests. The page sends live input through /input.
  if(req.method==='POST'&&pathname==='/api/key'){
    try{
      const body=await readJson(req);
      sendKey(String(body.key||''),String(body.action||'click'));
      return json(res,200,{ok:true});
    }catch(error){return json(res,400,{error:error.message});}
  }
  if(req.method==='POST'&&pathname==='/api/disconnect'){
    closeSocket();setState('disconnected','Disconnected by user.');
    return json(res,200,getStatus());
  }
  return json(res,404,{error:'Not found.'});
});

server.on('upgrade',function(req,networkSocket,head){
  const pathname=new URL(req.url,'http://127.0.0.1').pathname;
  if(pathname!=='/input'){networkSocket.destroy();return;}
  inputWss.handleUpgrade(req,networkSocket,head,function(client){
    inputWss.emit('connection',client,req);
  });
});

inputWss.on('connection',function(client){
  const held=new Set();
  client.send(JSON.stringify(Object.assign({type:'status'},getStatus())));
  client.on('message',function(raw){
    let packet;try{packet=JSON.parse(String(raw));}catch(_){return;}
    if(!packet||packet.type!=='key')return;
    const key=String(packet.key||''),action=String(packet.action||'click');
    try{
      sendKey(key,action);
      if(action==='press')held.add(key);
      if(action==='release')held.delete(key);
    }catch(error){
      try{client.send(JSON.stringify({type:'input-error',error:error.message}));}catch(_){}
    }
  });
  client.on('close',function(){
    for(const key of held){try{sendKey(key,'release');}catch(_){}}
    held.clear();
  });
  client.on('error',function(){});
});

server.listen(PORT,HOST,function(){
  console.log('');
  console.log('DS Link Controller is ready.');
  console.log('Open on this phone: http://localhost:'+PORT);
  console.log('Default Samsung TV IP: 10.73.17.198');
  console.log('Input path: persistent WebSocket /input (no per-button HTTP polling).');
  console.log('Keep this Termux session running while playing.');
  console.log('');
});
process.on('SIGINT',function(){
  closeSocket();
  for(const client of inputWss.clients){try{client.close();}catch(_){}}
  server.close(function(){process.exit(0);});
});

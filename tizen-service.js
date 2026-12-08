/*
 * PSP TV Port — TizenBrew TV-side bridge.
 * Runs as a TizenBrew service module, not in the browser page.
 * Provides USB metadata/range reads and a local Wi-Fi controller relay.
 */
(function () {
  "use strict";

  // TizenBrew runs service files in a VM sandbox that intentionally omits Node's global alias.
  // TizenBrew tracks service instances itself, so this script must not reference global.

  var http = require("http");
  var os = require("os");
  var url = require("url");
  var WebSocket = process.version === "v4.4.3" ? require("ws-old") : require("ws-new");
  var PORT = 8765;
  var MAX_DEPTH = 8;
  var MAX_DIRECTORIES = 1200;
  var MAX_GAMES = 300;
  var MAX_RANGE_BYTES = 1024 * 1024;
  var games = [];
  var sockets = [];
  var tvSockets = [];
  var pairingPin = String(Math.floor(100000 + Math.random() * 900000));
  var tvToken = String(Math.random().toString(36).slice(2)) + String(Math.random().toString(36).slice(2));

  function log(message) {
    try { console.log("[PSPTV] " + message); } catch (e) {}
  }

  function sendJson(res, status, body) {
    var data = new Buffer(JSON.stringify(body), "utf8");
    res.writeHead(status, {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Length": data.length,
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
      "Access-Control-Allow-Headers": "Range, Content-Type",
      "Cache-Control": "no-store"
    });
    res.end(data);
  }

  function privateIPv4Addresses() {
    var interfaces = os.networkInterfaces();
    var addresses = [];
    Object.keys(interfaces).forEach(function (name) {
      (interfaces[name] || []).forEach(function (item) {
        var family = item.family;
        if ((family === "IPv4" || family === 4) && !item.internal &&
            item.address && item.address.indexOf("127.") !== 0) {
          addresses.push({ name: name, address: item.address });
        }
      });
    });
    addresses.sort(function (a, b) {
      function score(item) {
        var name = String(item.name || "").toLowerCase();
        return /wlan|wifi|wi-fi|wireless/.test(name) ? 0 : 1;
      }
      return score(a) - score(b);
    });
    return addresses;
  }

  function gameFile(name) {
    var lower = String(name || "").toLowerCase();
    return lower.slice(-4) === ".iso" || lower.slice(-4) === ".cso" ||
      lower.slice(-4) === ".pbp";
  }

  function skipFolder(name) {
    var value = String(name || "").toLowerCase();
    return value.charAt(0) === "." || value === "$recycle.bin" ||
      value === "system volume information" || value === "lost.dir";
  }

  function scanUSB(done) {
    var api = typeof tizen !== "undefined" && tizen && tizen.filesystem;
    if (!api || typeof api.listStorages !== "function") {
      done(new Error("Tizen filesystem API is unavailable in the TizenBrew service."));
      return;
    }

    try { api.listStorages(function (storages) {
      var mounted = [];
      (storages || []).forEach(function (storage) {
        if (storage && storage.label &&
            (String(storage.type).toUpperCase() === "EXTERNAL" ||
             String(storage.label).toLowerCase().indexOf("removable_") === 0) &&
            String(storage.state).toUpperCase() === "MOUNTED") {
          mounted.push(storage);
        }
      });

      var result = [];
      var storageIndex = 0;

      function nextStorage() {
        if (storageIndex >= mounted.length || result.length >= MAX_GAMES) {
          games = result;
          done(null, {
            storages: mounted.map(function (item) { return item.label; }),
            games: result.map(function (item) {
              return { id: item.id, name: item.name, size: item.size, storage: item.storage };
            })
          });
          return;
        }

        var storage = mounted[storageIndex++];
        var rootPath = storage.label;
        try {
          api.resolve(storage.label, function (root) {
            if (root && root.fullPath) rootPath = root.fullPath;
            var queue = [{ path: rootPath, depth: 0 }];
            var checked = 0;

            function nextDirectory() {
              if (!queue.length || checked >= MAX_DIRECTORIES || result.length >= MAX_GAMES) {
                nextStorage();
                return;
              }
              var folder = queue.shift();
              checked += 1;
              try {
                api.listDirectory(folder.path, function (entries) {
                  (entries || []).forEach(function (entry) {
                    if (!entry || !entry.name || !entry.fullPath) return;
                    if (entry.isDirectory) {
                      if (folder.depth < MAX_DEPTH && !skipFolder(entry.name)) {
                        queue.push({ path: entry.fullPath, depth: folder.depth + 1 });
                      }
                    } else if (gameFile(entry.name) && result.length < MAX_GAMES) {
                      result.push({
                        id: String(result.length),
                        name: entry.name,
                        path: entry.fullPath,
                        size: Number(entry.fileSize || entry.size || 0),
                        storage: storage.label
                      });
                    }
                  });
                  nextDirectory();
                }, function () {
                  nextDirectory();
                });
              } catch (error) {
                nextDirectory();
              }
            }
            nextDirectory();
          }, function () {
            nextStorage();
          }, "r");
        } catch (error) {
          nextStorage();
        }
      }

      nextStorage();
    }, function (error) {
      done(error || new Error("Unable to list Tizen storage."));
    }); } catch (error) {
      done(error);
    }
  }

  function findGame(id) {
    for (var i = 0; i < games.length; i += 1) {
      if (games[i].id === String(id)) return games[i];
    }
    return null;
  }

  function handleFile(req, res, id, headOnly) {
    var game = findGame(id);
    if (!game) {
      sendJson(res, 404, { error: "Game not found. Rescan USB storage." });
      return;
    }

    var size = Number(game.size || 0);
    if (!size) {
      sendJson(res, 500, { error: "File size unavailable from Tizen." });
      return;
    }

    var range = req.headers.range || "";
    var match = /^bytes=(\d+)-(\d*)$/i.exec(range);
    var start = match ? Number(match[1]) : 0;
    var end = match && match[2] ? Number(match[2]) : Math.min(size - 1, start + MAX_RANGE_BYTES - 1);
    if (!match && size > MAX_RANGE_BYTES) {
      sendJson(res, 416, { error: "Use a byte-range request to read large game files." });
      return;
    }
    if (start < 0 || start >= size || end < start || end >= size || end - start + 1 > MAX_RANGE_BYTES) {
      sendJson(res, 416, { error: "Requested byte range is invalid or too large." });
      return;
    }

    var headers = {
      "Content-Type": "application/octet-stream",
      "Accept-Ranges": "bytes",
      "Content-Length": end - start + 1,
      "Content-Range": "bytes " + start + "-" + end + "/" + size,
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Expose-Headers": "Accept-Ranges, Content-Range, Content-Length",
      "Cache-Control": "no-store"
    };
    if (headOnly) {
      res.writeHead(206, headers);
      res.end();
      return;
    }

    try {
      var handle = tizen.filesystem.openFile(game.path, "r");
      handle.seek(start, "BEGIN");
      var bytes = handle.readData(end - start + 1);
      handle.close();
      var buffer = new Buffer(Array.prototype.slice.call(bytes || []));
      headers["Content-Length"] = buffer.length;
      res.writeHead(206, headers);
      res.end(buffer);
    } catch (error) {
      sendJson(res, 500, { error: "USB read failed: " + (error.message || String(error)) });
    }
  }

  var controllerPage = [
    "<!doctype html><html lang='en'><head><meta charset='utf-8'>",
    "<meta name='viewport' content='width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no'>",
    "<meta name='theme-color' content='#0b1020'><title>PSP TV Controller</title>",
    "<style>",
    "*{box-sizing:border-box}body{margin:0;background:#0b1020;color:#f2f5fa;font-family:Arial,sans-serif;touch-action:none}",
    ".wrap{max-width:760px;margin:auto;padding:18px}.head{display:flex;justify-content:space-between;align-items:center;gap:12px}",
    "h1{font-size:20px;margin:0}.status{font-size:12px;color:#8ee8cf}.pin{display:flex;gap:8px;margin:16px 0}",
    "input{width:130px;padding:12px;border:1px solid #39445a;border-radius:10px;background:#141e31;color:white;font-size:20px;letter-spacing:4px}",
    "button{border:0;color:#f6f8fc;background:#22324b;font-weight:800;touch-action:none;user-select:none;-webkit-user-select:none}",
    ".connect{padding:12px 16px;border-radius:10px;background:#79e0c4;color:#081b18}",
    ".pad{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:24px}",
    ".dpad{display:grid;grid-template-columns:repeat(3,58px);grid-template-rows:repeat(3,58px);gap:5px}",
    ".key{border-radius:14px;background:#1b2a40;font-size:20px}.key:active,.key.down{background:#75d9bd;color:#081b18}",
    ".up{grid-column:2}.left{grid-column:1;grid-row:2}.center{grid-column:2;grid-row:2;background:#111b2c}.right{grid-column:3;grid-row:2}.down{grid-column:2;grid-row:3}",
    ".face{display:grid;grid-template-columns:repeat(2,58px);grid-template-rows:repeat(2,58px);gap:7px;transform:rotate(12deg)}",
    ".face .key{border-radius:50%;font-size:18px}.meta{display:flex;justify-content:space-between;margin-top:22px;gap:8px}",
    ".meta .key{height:44px;min-width:74px;border-radius:12px;font-size:12px}.hint{margin-top:20px;color:#9baac0;font-size:12px;line-height:1.5}",
    "@media(max-width:420px){.dpad{grid-template-columns:repeat(3,52px);grid-template-rows:repeat(3,52px)}.face{grid-template-columns:repeat(2,52px);grid-template-rows:repeat(2,52px)}.pad{gap:4px}}",
    "</style></head><body><main class='wrap'><header class='head'><h1>PSP TV Controller</h1><span id='status' class='status'>Not connected</span></header>",
    "<div class='pin'><input id='pin' inputmode='numeric' maxlength='6' placeholder='PIN'><button id='connect' class='connect'>CONNECT</button></div>",
    "<section class='pad'><div class='dpad'>",
    "<button class='key up' data-key='up'>▲</button><button class='key left' data-key='left'>◀</button>",
    "<button class='key center' data-key='select'>SEL</button><button class='key right' data-key='right'>▶</button>",
    "<button class='key down' data-key='down'>▼</button></div>",
    "<div class='face'><button class='key' data-key='triangle'>△</button><button class='key' data-key='circle'>○</button>",
    "<button class='key' data-key='square'>□</button><button class='key' data-key='cross'>✕</button></div></section>",
    "<div class='meta'><button class='key' data-key='l'>L</button><button class='key' data-key='start'>START</button><button class='key' data-key='r'>R</button></div>",
    "<p class='hint'>Keep your phone connected to the TV's hotspot Wi-Fi. No Bluetooth and no internet data are needed for local controller input. Keep this page open while playing.</p>",
    "</main><script>",
    "(function(){var ws=null,connected=false,pressed={};var status=document.getElementById('status');",
    "function setStatus(t){status.textContent=t;}",
    "function send(){if(ws&&ws.readyState===1&&connected){ws.send(JSON.stringify({type:'input',buttons:pressed}));}}",
    "function connect(){var pin=document.getElementById('pin').value.trim();if(!/^\\d{6}$/.test(pin)){setStatus('Enter the 6-digit PIN');return;}",
    "if(ws){try{ws.close();}catch(e){}}ws=new WebSocket('ws://'+location.host);",
    "ws.onopen=function(){ws.send(JSON.stringify({type:'hello',role:'phone',pin:pin}));setStatus('Pairing…');};",
    "ws.onmessage=function(e){var m;try{m=JSON.parse(e.data);}catch(x){return;}if(m.type==='ready'){connected=true;setStatus('Connected • Wi-Fi');}if(m.type==='error'){connected=false;setStatus(m.message||'Pairing failed');}};",
    "ws.onclose=function(){connected=false;setStatus('Disconnected');};ws.onerror=function(){connected=false;setStatus('Connection error');};}",
    "document.getElementById('connect').addEventListener('click',connect);",
    "function press(el,on){var key=el.getAttribute('data-key');if(on){pressed[key]=true;el.classList.add('down');}else{delete pressed[key];el.classList.remove('down');}send();}",
    "var buttons=document.querySelectorAll('[data-key]');for(var i=0;i<buttons.length;i++){(function(el){",
    "el.addEventListener('touchstart',function(e){e.preventDefault();press(el,true);},{passive:false});",
    "el.addEventListener('touchend',function(e){e.preventDefault();press(el,false);},{passive:false});",
    "el.addEventListener('touchcancel',function(){press(el,false);});",
    "el.addEventListener('mousedown',function(e){e.preventDefault();press(el,true);});",
    "el.addEventListener('mouseup',function(){press(el,false);});el.addEventListener('mouseleave',function(){press(el,false);});",
    "})(buttons[i]);}window.addEventListener('blur',function(){pressed={};for(var j=0;j<buttons.length;j++)buttons[j].classList.remove('down');send();});",
    "})();</script></body></html>"
  ].join("");

  var server = http.createServer(function (req, res) {
    var parsed = url.parse(req.url, true);
    var pathname = parsed.pathname || "/";
    if (req.method === "OPTIONS") {
      res.writeHead(204, {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
        "Access-Control-Allow-Headers": "Range, Content-Type"
      });
      res.end();
      return;
    }

    if (pathname === "/controller" || pathname === "/") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Content-Length": Buffer.byteLength(controllerPage), "Cache-Control": "no-store" });
      res.end(controllerPage);
      return;
    }

    if (pathname === "/api/health") {
      var fsApi = typeof tizen !== "undefined" && tizen && tizen.filesystem;
      sendJson(res, 200, { ok: true, service: "running", port: PORT, filesystemApiAvailable: !!(fsApi && typeof fsApi.listStorages === "function") });
      return;
    }

    if (pathname === "/api/info") {
      var fsApi = typeof tizen !== "undefined" && tizen && tizen.filesystem;
      var info = { port: PORT, addresses: privateIPv4Addresses(), controllerPath: "/controller", paired: tvSockets.length > 0, filesystemApiAvailable: !!(fsApi && typeof fsApi.listStorages === "function") };
      if (parsed.query.role === "tv") {
        info.tvToken = tvToken;
        info.pin = pairingPin;
      } else {
        info.pinRequired = true;
      }
      sendJson(res, 200, info);
      return;
    }

    if (pathname === "/api/games") {
      scanUSB(function (error, result) {
        if (error) sendJson(res, 500, { error: error.message || String(error) });
        else sendJson(res, 200, result);
      });
      return;
    }

    if (pathname.indexOf("/api/game/") === 0) {
      handleFile(req, res, decodeURIComponent(pathname.slice("/api/game/".length)), req.method === "HEAD");
      return;
    }

    sendJson(res, 404, { error: "Not found" });
  });

  var wsServer = new WebSocket.Server({ server: server });
  wsServer.on("connection", function (socket) {
    sockets.push(socket);
    var role = null;
    socket.on("message", function (raw) {
      var message;
      try { message = JSON.parse(raw); } catch (error) { return; }

      if (!role && message.type === "hello") {
        if (message.role === "tv" && message.token === tvToken) {
          role = "tv";
          tvSockets.push(socket);
          socket.send(JSON.stringify({ type: "ready", role: "tv" }));
          return;
        }
        if (message.role === "phone" && message.pin === pairingPin) {
          role = "phone";
          socket.send(JSON.stringify({ type: "ready", role: "phone" }));
          return;
        }
        socket.send(JSON.stringify({ type: "error", message: "Wrong PIN or invalid client." }));
        try { socket.close(); } catch (e) {}
        return;
      }

      if (role === "phone" && message.type === "input") {
        var clean = {};
        var source = message.buttons || {};
        ["up", "down", "left", "right", "cross", "circle", "square", "triangle", "l", "r", "start", "select"].forEach(function (key) {
          clean[key] = source[key] === true;
        });
        var packet = JSON.stringify({ type: "input", buttons: clean });
        tvSockets.slice().forEach(function (client) {
          try {
            if (client.readyState === WebSocket.OPEN) client.send(packet);
          } catch (e) {}
        });
      }
    });

    socket.on("close", function () {
      sockets = sockets.filter(function (item) { return item !== socket; });
      tvSockets = tvSockets.filter(function (item) { return item !== socket; });
    });
    socket.on("error", function () {});
  });

  server.on("error", function (error) {
    log("Local bridge error: " + (error.message || String(error)));
  });
  server.listen(PORT, "0.0.0.0", function () {
    log("Local bridge listening on port " + PORT + ". Pair PIN: " + pairingPin);
    log("Controller addresses: " + privateIPv4Addresses().join(", "));
  });
})();
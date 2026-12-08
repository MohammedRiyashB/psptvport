/*
 * PSP TV Port — Tizen service bridge.
 * ES5-only; uses Node built-ins only (no ws package, no external modules).
 * Tizen 5.5 / Chromium M69 compatible HTTP polling controller.
 */
(function () {
  "use strict";

  var http = require("http");
  var url = require("url");
  var os = null;
  try { os = require("os"); } catch (e) {}

  var PORT = 8765;
  var MAX_DEPTH = 8;
  var MAX_DIRECTORIES = 1200;
  var MAX_GAMES = 300;
  var MAX_RANGE_BYTES = 1024 * 1024;
  var games = [];
  var pin = String(Math.floor(100000 + Math.random() * 900000));
  var tvToken = String(Math.random().toString(36).slice(2)) + String(Math.random().toString(36).slice(2));
  var phonePaired = false;
  var seq = 0;
  var inputEvents = [];

  function log(message) {
    try { console.log("[PSPTV] " + message); } catch (e) {}
  }

  function json(res, status, body) {
    res.writeHead(status, {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
      "Access-Control-Allow-Headers": "Range, Content-Type",
      "Access-Control-Expose-Headers": "Accept-Ranges, Content-Range, Content-Length",
      "Cache-Control": "no-store"
    });
    res.end(JSON.stringify(body));
  }

  function isLoopback(req) {
    var address = req && req.socket ? String(req.socket.remoteAddress || "") : "";
    return address === "127.0.0.1" || address === "::1" ||
      address.indexOf("::ffff:127.0.0.1") === 0;
  }

  function fileSystem() {
    try {
      if (typeof tizen !== "undefined" && tizen && tizen.filesystem &&
          typeof tizen.filesystem.listStorages === "function") return tizen.filesystem;
    } catch (e) {}
    return null;
  }

  function networkAddresses() {
    var list = [];
    if (!os || typeof os.networkInterfaces !== "function") return list;
    try {
      var interfaces = os.networkInterfaces();
      Object.keys(interfaces || {}).forEach(function (name) {
        (interfaces[name] || []).forEach(function (item) {
          var family = item.family;
          if ((family === "IPv4" || family === 4) && !item.internal &&
              item.address && item.address.indexOf("127.") !== 0) {
            list.push({ name: name, address: item.address });
          }
        });
      });
      list.sort(function (a, b) {
        function rank(item) {
          return /wlan|wifi|wi-fi|wireless/i.test(String(item.name || "")) ? 0 : 1;
        }
        return rank(a) - rank(b);
      });
    } catch (e) {
      log("Network address lookup failed: " + (e.message || String(e)));
    }
    return list;
  }

  function gameExtension(name) {
    var value = String(name || "").toLowerCase();
    return value.slice(-4) === ".iso" || value.slice(-4) === ".cso" ||
      value.slice(-4) === ".pbp";
  }

  function skipFolder(name) {
    var value = String(name || "").toLowerCase();
    return value.charAt(0) === "." || value === "$recycle.bin" ||
      value === "system volume information" || value === "lost.dir";
  }

  function scanUSB(done) {
    var fs = fileSystem();
    if (!fs) {
      done(new Error("USB access is unavailable. Install the standalone PSP TV Port WGT with filesystem.read and externalstorage privileges; a TizenBrew web module cannot add host privileges."));
      return;
    }

    try {
      fs.listStorages(function (storages) {
        var mounted = [];
        (storages || []).forEach(function (storage) {
          if (!storage || !storage.label) return;
          var isExternal = String(storage.type || "").toUpperCase() === "EXTERNAL" ||
            String(storage.label).toLowerCase().indexOf("removable_") === 0;
          if (isExternal && String(storage.state || "").toUpperCase() === "MOUNTED") {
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
          try {
            fs.resolve(storage.label, function (root) {
              var rootPath = root && root.fullPath ? root.fullPath : storage.label;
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
                  fs.listDirectory(folder.path, function (entries) {
                    (entries || []).forEach(function (entry) {
                      if (!entry || !entry.name || !entry.fullPath) return;
                      if (entry.isDirectory) {
                        if (folder.depth < MAX_DEPTH && !skipFolder(entry.name)) {
                          queue.push({ path: entry.fullPath, depth: folder.depth + 1 });
                        }
                      } else if (gameExtension(entry.name) && result.length < MAX_GAMES) {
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
                  }, function (error) {
                    log("USB folder skipped: " + (error && error.message ? error.message : "unknown"));
                    nextDirectory();
                  });
                } catch (error) {
                  log("USB folder exception: " + (error.message || String(error)));
                  nextDirectory();
                }
              }
              nextDirectory();
            }, function (error) {
              log("USB root resolve failed: " + (error && error.message ? error.message : "unknown"));
              nextStorage();
            }, "r");
          } catch (error) {
            log("USB root resolve exception: " + (error.message || String(error)));
            nextStorage();
          }
        }
        nextStorage();
      }, function (error) {
        done(error || new Error("Tizen could not list removable storage."));
      });
    } catch (error) {
      done(error);
    }
  }

  function findGame(id) {
    var i;
    for (i = 0; i < games.length; i += 1) {
      if (games[i].id === String(id)) return games[i];
    }
    return null;
  }

  function sendGameFile(req, res, id, headOnly, query) {
    if (String(query.token || "") !== tvToken || !isLoopback(req)) {
      json(res, 403, { error: "Game-file access is restricted to the TV app." });
      return;
    }
    var game = findGame(id);
    if (!game) {
      json(res, 404, { error: "Game not found. Scan USB storage again." });
      return;
    }
    var size = Number(game.size || 0);
    if (!size) {
      json(res, 500, { error: "The TV did not report this game's file size." });
      return;
    }
    var match = /^bytes=(\d+)-(\d*)$/i.exec(req.headers.range || "");
    var start = match ? Number(match[1]) : 0;
    var end = match && match[2] ? Number(match[2]) :
      Math.min(size - 1, start + MAX_RANGE_BYTES - 1);
    if (!match && size > MAX_RANGE_BYTES) {
      json(res, 416, { error: "A byte-range request is required for large game files." });
      return;
    }
    if (start < 0 || start >= size || end < start || end >= size ||
        end - start + 1 > MAX_RANGE_BYTES) {
      json(res, 416, { error: "Invalid or oversized byte range." });
      return;
    }

    var headers = {
      "Content-Type": "application/octet-stream",
      "Accept-Ranges": "bytes",
      "Content-Length": end - start + 1,
      "Content-Range": "bytes " + start + "-" + end + "/" + size,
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
      var buffer = new Buffer(bytes || []);
      headers["Content-Length"] = buffer.length;
      res.writeHead(206, headers);
      res.end(buffer);
    } catch (error) {
      json(res, 500, { error: "USB read failed: " + (error.message || String(error)) });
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
    "<p class='hint'>Keep your phone and TV on the same Wi-Fi hotspot. This controller uses local HTTP polling, not Bluetooth. No mobile data is needed after this page opens.</p>",
    "</main><script>",
    "(function(){var paired=false,pin='',pressed={},status=document.getElementById('status');",
    "function setStatus(value){status.textContent=value;}",
    "function request(path){return fetch(path,{cache:'no-store'}).then(function(r){return r.json().then(function(data){if(!r.ok)throw new Error(data.error||'Request failed');return data;});});}",
    "function connect(){pin=document.getElementById('pin').value.trim();if(!/^\\d{6}$/.test(pin)){setStatus('Enter the 6-digit PIN');return;}",
    "request('/api/pair?pin='+encodeURIComponent(pin)).then(function(){paired=true;setStatus('Connected • Wi-Fi');send();}).catch(function(e){paired=false;setStatus(e.message||'Pairing failed');});}",
    "function send(){if(!paired)return;var value=encodeURIComponent(JSON.stringify(pressed));request('/api/input?pin='+encodeURIComponent(pin)+'&buttons='+value).catch(function(){paired=false;setStatus('Connection lost');});}",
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
    var path = parsed.pathname || "/";
    var query = parsed.query || {};

    if (req.method === "OPTIONS") {
      res.writeHead(204, {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
        "Access-Control-Allow-Headers": "Range, Content-Type"
      });
      res.end();
      return;
    }
    if (path === "/" || path === "/controller") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
      res.end(controllerPage);
      return;
    }
    if (path === "/api/health") {
      if (!isLoopback(req)) {
        json(res, 403, { error: "Health diagnostics are local to the TV." });
        return;
      }
      var fs = fileSystem();
      json(res, 200, {
        ok: true,
        service: "running",
        port: PORT,
        filesystemApiAvailable: !!fs,
        usbAccessNote: fs ? "Filesystem API present; external storage scan will test access." :
          "This app process has no filesystem API. Use the signed standalone WGT with the externalstorage privilege."
      });
      return;
    }
    if (path === "/api/info") {
      if (query.role === "tv" && !isLoopback(req)) {
        json(res, 403, { error: "TV app information is local only." });
        return;
      }
      var info = {
        ok: true,
        port: PORT,
        addresses: networkAddresses(),
        controllerPath: "/controller",
        paired: phonePaired,
        filesystemApiAvailable: !!fileSystem()
      };
      if (query.role === "tv") {
        info.tvToken = tvToken;
        info.pin = pin;
      } else info.pinRequired = true;
      json(res, 200, info);
      return;
    }
    if (path === "/api/pair") {
      if (String(query.pin || "") !== pin) {
        json(res, 403, { error: "Wrong PIN. Check the code shown on the TV." });
        return;
      }
      phonePaired = true;
      json(res, 200, { ok: true, paired: true });
      log("Phone controller paired over Wi-Fi.");
      return;
    }
    if (path === "/api/input") {
      if (!phonePaired || String(query.pin || "") !== pin) {
        json(res, 403, { error: "Phone is not paired. Enter the TV PIN first." });
        return;
      }
      var buttons;
      try { buttons = JSON.parse(String(query.buttons || "{}")); } catch (e) { buttons = {}; }
      var clean = {};
      ["up", "down", "left", "right", "cross", "circle", "square", "triangle",
        "l", "r", "start", "select"].forEach(function (key) {
        clean[key] = !!(buttons && buttons[key] === true);
      });
      seq += 1;
      inputEvents.push({ seq: seq, buttons: clean });
      if (inputEvents.length > 80) inputEvents.splice(0, inputEvents.length - 80);
      json(res, 200, { ok: true, seq: seq });
      return;
    }
    if (path === "/api/poll") {
      if (!isLoopback(req) || String(query.token || "") !== tvToken) {
        json(res, 403, { error: "Invalid TV polling token." });
        return;
      }
      var after = Number(query.after || 0);
      json(res, 200, {
        ok: true,
        latest: seq,
        events: inputEvents.filter(function (item) { return item.seq > after; })
      });
      return;
    }
    if (path === "/api/games") {
      if (!isLoopback(req) || String(query.token || "") !== tvToken) {
        json(res, 403, { error: "USB library is available only to the TV app." });
        return;
      }
      scanUSB(function (error, result) {
        if (error) json(res, 503, { error: error.message || String(error) });
        else json(res, 200, result);
      });
      return;
    }
    if (path.indexOf("/api/game/") === 0) {
      sendGameFile(req, res, decodeURIComponent(path.slice("/api/game/".length)),
        req.method === "HEAD", query);
      return;
    }
    json(res, 404, { error: "Endpoint not found." });
  });

  server.on("error", function (error) {
    log("HTTP bridge error: " + (error && error.stack ? error.stack : String(error)));
  });

  function startHttpBridge() {
    if (server.listening) {
      log("HTTP bridge is already running.");
      return;
    }
    log("Launching PSP TV Port HTTP service.");
    server.listen(PORT, "0.0.0.0", function () {
      log("PSP TV Port HTTP service ready on port " + PORT + ". Phone PIN: " + pin);
    });
  }

  function stopHttpBridge() {
    if (!server.listening) return;
    server.close(function () {
      log("PSP TV Port HTTP service stopped.");
    });
  }

  // Tizen Web Service lifecycle hooks. TizenBrew's Node service entry still
  // starts immediately; the hooks make the same file valid as a packaged
  // standalone Tizen Web Service.
  try {
    if (typeof module !== "undefined" && module) {
      module.exports = server;
      module.exports.onStart = function () {
        log("Tizen service onStart callback.");
        startHttpBridge();
      };
      module.exports.onStop = function () {
        log("Tizen service onStop callback.");
        stopHttpBridge();
      };
    }
  } catch (e) {}

  // Keep direct Node/TizenBrew module startup compatible.
  startHttpBridge();
}());

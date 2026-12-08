
(function () {
  "use strict";

  var BRIDGE = "http://127.0.0.1:8765";
  var MAX_DIRECTORIES = 1200;
  var MAX_DEPTH = 8;
  var EXTENSIONS = [".iso", ".cso", ".pbp"];
  var games = [];
  var usbLabels = [];
  var toastTimer = null;
  var controllerPollTimer = null;
  var controllerPollBusy = false;
  var controllerSequence = 0;
  var controllerToken = "";
  var directScanStarted = false;
  var gameRunning = false;
  var lastPadState = "";
  var bridgeRetryTimer = null;
  var bridgeReady = false;
  var serviceLaunchAttempted = false;

  var scanBtn = document.getElementById("scanBtn");
  var refreshBtn = document.getElementById("refreshBtn");
  var gameGrid = document.getElementById("gameGrid");
  var usbName = document.getElementById("usbName");
  var gameCount = document.getElementById("gameCount");
  var statusText = document.getElementById("statusText");
  var statusDot = document.getElementById("statusDot");
  var toast = document.getElementById("toast");
  var phoneUrl = document.getElementById("phoneUrl");
  var phonePin = document.getElementById("phonePin");
  var coreStatus = document.getElementById("coreStatus");

  function setStatus(message, mood) {
    statusText.textContent = message;
    statusDot.className = "status-dot" + (mood ? " " + mood : "");
  }

  function showToast(message) {
    toast.textContent = message;
    toast.className = "toast visible";
    if (toastTimer) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      toast.className = "toast";
    }, 3200);
  }

  function fireInput(buttons, source) {
    var event;
    try {
      event = document.createEvent("CustomEvent");
      event.initCustomEvent("psptv-input", false, false, {
        buttons: buttons || {},
        source: source || "unknown"
      });
      window.dispatchEvent(event);
    } catch (error) {}
  }

  function pollControllerBridge() {
    if (!window.fetch || !controllerToken || controllerPollBusy) return;
    controllerPollBusy = true;
    window.fetch(BRIDGE + "/api/poll?token=" + encodeURIComponent(controllerToken) +
      "&after=" + controllerSequence, { cache: "no-store" })
      .then(function (response) {
        if (!response.ok) throw new Error("Controller poll failed");
        return response.json();
      })
      .then(function (result) {
        var events = result.events || [];
        for (var i = 0; i < events.length; i += 1) {
          if (Number(events[i].seq) > controllerSequence) {
            controllerSequence = Number(events[i].seq);
            fireInput(events[i].buttons || {}, "phone-hotspot");
          }
        }
      })
      .catch(function () {})
      .then(function () { controllerPollBusy = false; });
  }

  function connectControllerBridge(info) {
    if (!info || !info.tvToken) return;
    controllerToken = info.tvToken;
    controllerSequence = 0;
    if (controllerPollTimer) window.clearInterval(controllerPollTimer);
    pollControllerBridge();
    controllerPollTimer = window.setInterval(pollControllerBridge, 100);
  }

  function startStandaloneService() {
    if (serviceLaunchAttempted) return;
    serviceLaunchAttempted = true;
    if (!window.tizen || !window.tizen.application ||
        typeof window.tizen.application.launchAppControl !== "function" ||
        typeof window.tizen.ApplicationControl !== "function" ||
        typeof window.tizen.ApplicationControlData !== "function") {
      return;
    }
    try {
      var request = new window.tizen.ApplicationControl(
        "http://tizen.org/appcontrol/operation/pick",
        null,
        "image/jpeg",
        null,
        [new window.tizen.ApplicationControlData("caller", ["PSPTVPort"])]
      );
      window.tizen.application.launchAppControl(
        request,
        "psptvprt01.PSPTVService",
        function () {
          setStatus("TV service launch requested…", "warning");
        },
        function (error) {
          serviceLaunchAttempted = false;
          var message = error && error.message ? error.message : String(error || "Unknown error");
          setStatus("TV service launch failed", "warning");
          showToast("TV service launch failed: " + message);
        },
        null
      );
    } catch (error) {
      serviceLaunchAttempted = false;
      setStatus("TV service launch failed", "warning");
      showToast("TV service launch failed: " + (error.message || String(error)));
    }
  }

  function connectBridge() {
    if (!window.fetch) {
      phoneUrl.textContent = "This TV browser lacks Fetch";
      phonePin.textContent = "N/A";
      return;
    }
    window.fetch(BRIDGE + "/api/info?role=tv", { cache: "no-store" })
      .then(function (response) {
        if (!response.ok) throw new Error("TV service unavailable");
        return response.json();
      })
      .then(function (info) {
        var addresses = info.addresses || [];
        var address = addresses.length ? addresses[0].address : "";
        phoneUrl.textContent = address
          ? "http://" + address + ":" + info.port + "/controller"
          : "No hotspot IP found";
        phonePin.textContent = info.pin || "Unavailable";
        bridgeReady = true;
        if (bridgeRetryTimer) {
          window.clearTimeout(bridgeRetryTimer);
          bridgeRetryTimer = null;
        }
        connectControllerBridge(info);
        // TizenBrew starts module services asynchronously. Once the bridge appears,
        // retry the USB scan that may have run before the service was ready.
        scanUSB();
      })
      .catch(function () {
        bridgeReady = false;
        phoneUrl.textContent = "Starting TV service…";
        phonePin.textContent = "------";
        setStatus("Waiting for TV service…", "warning");
        // Standalone WGT has its own filesystem privilege. It can scan USB
        // directly while the companion HTTP service is still starting.
        if (!directScanStarted && fileSystem()) {
          directScanStarted = true;
          scanUSBDirect();
        }
        if (!bridgeRetryTimer) {
          bridgeRetryTimer = window.setTimeout(function () {
            bridgeRetryTimer = null;
            connectBridge();
          }, 2500);
        }
      });
  }

  function fileSystem() {
    if (window.tizen && window.tizen.filesystem &&
        typeof window.tizen.filesystem.listStorages === "function") {
      return window.tizen.filesystem;
    }
    return null;
  }

  function hasGameExtension(name) {
    var lower = String(name || "").toLowerCase();
    for (var i = 0; i < EXTENSIONS.length; i += 1) {
      if (lower.slice(-EXTENSIONS[i].length) === EXTENSIONS[i]) return true;
    }
    return false;
  }

  function formatSize(value) {
    var size = Number(value);
    if (!isFinite(size) || size <= 0) return "Size unavailable";
    var units = ["B", "KB", "MB", "GB"];
    var unit = 0;
    while (size >= 1024 && unit < units.length - 1) {
      size /= 1024;
      unit += 1;
    }
    return size.toFixed(unit ? 1 : 0) + " " + units[unit];
  }

  function showEmpty(title, message) {
    while (gameGrid.firstChild) gameGrid.removeChild(gameGrid.firstChild);
    var panel = document.createElement("div");
    panel.className = "empty-state";
    var icon = document.createElement("div");
    icon.className = "empty-icon";
    icon.textContent = "▣";
    var heading = document.createElement("h3");
    heading.textContent = title;
    var paragraph = document.createElement("p");
    paragraph.textContent = message;
    panel.appendChild(icon);
    panel.appendChild(heading);
    panel.appendChild(paragraph);
    gameGrid.appendChild(panel);
  }

  function loadGame(game) {
    if (window.PSPTVRuntime && typeof window.PSPTVRuntime.loadGame === "function") {
      gameRunning = true;
      coreStatus.textContent = "Starting PPSSPP";
      window.PSPTVRuntime.loadGame(
        game.id,
        game.name,
        BRIDGE + "/api/game/" + encodeURIComponent(game.id) + "?token=" + encodeURIComponent(controllerToken)
      );
      return;
    }
    gameRunning = false;
    coreStatus.textContent = "PPSSPP runtime pending";
    showToast("USB game found. PPSSPP has not been built for this TV yet, so it cannot start.");
    setStatus("USB library ready • emulator port pending", "warning");
  }

  function renderGames() {
    while (gameGrid.firstChild) gameGrid.removeChild(gameGrid.firstChild);
    gameCount.textContent = String(games.length);
    if (!games.length) {
      showEmpty(
        usbLabels.length ? "No PSP games found" : "Connect your USB drive",
        usbLabels.length
          ? "USB is mounted, but no .ISO, .CSO or .PBP files were found."
          : "Connect the USB drive, then choose Scan USB."
      );
      return;
    }

    games.sort(function (a, b) {
      return a.name.toLowerCase().localeCompare(b.name.toLowerCase());
    });

    for (var i = 0; i < games.length; i += 1) {
      (function (game) {
        var card = document.createElement("button");
        card.type = "button";
        card.className = "game-card focusable";
        card.title = game.name + " — " + game.path;

        var icon = document.createElement("span");
        icon.className = "game-symbol";
        icon.textContent = "PSP";
        var title = document.createElement("span");
        title.className = "game-title";
        title.textContent = game.name;
        var size = document.createElement("span");
        size.className = "game-size";
        size.textContent = formatSize(game.size);

        card.appendChild(icon);
        card.appendChild(title);
        card.appendChild(size);
        card.addEventListener("click", function () {
          loadGame(game);
        });
        gameGrid.appendChild(card);
      }(games[i]));
    }
  }

  function scanUSBDirect() {
    var fs = fileSystem();
    if (!fs) {
      scanBtn.disabled = false;
      refreshBtn.disabled = false;
      usbName.textContent = "Bridge unavailable";
      showEmpty(
        "TV filesystem API unavailable",
        "The TizenBrew host app must expose filesystem.read access for USB scanning. A module cannot add that Tizen privilege."
      );
      setStatus("USB filesystem permission unavailable", "warning");
      return;
    }

    var found = [];
    var labels = [];

    function skipFolder(name) {
      var value = String(name || "").toLowerCase();
      return value.charAt(0) === "." ||
        value === "$recycle.bin" ||
        value === "system volume information" ||
        value === "lost.dir";
    }

    function scanStorage(storage, finished) {
      fs.resolve(storage.label, function (root) {
        var base = root && root.fullPath ? root.fullPath : storage.label;
        var queue = [{ path: base, depth: 0 }];
        var checked = 0;

        function next() {
          if (!queue.length || checked >= MAX_DIRECTORIES) {
            finished();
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
                } else if (hasGameExtension(entry.name)) {
                  found.push({
                    id: String(found.length),
                    name: entry.name,
                    path: entry.fullPath,
                    size: entry.fileSize || entry.size || 0,
                    storage: storage.label
                  });
                }
              });
              next();
            }, function () { next(); });
          } catch (error) {
            next();
          }
        }
        next();
      }, function () { finished(); }, "r");
    }

    fs.listStorages(function (storages) {
      var removable = (storages || []).filter(function (item) {
        return item && item.label &&
          String(item.label).indexOf("removable_") === 0 &&
          String(item.state).toUpperCase() === "MOUNTED";
      });

      function nextStorage(index) {
        if (index >= removable.length) {
          games = found;
          usbLabels = labels;
          scanBtn.disabled = false;
          refreshBtn.disabled = false;
          usbName.textContent = labels.length ? labels.join(", ") : "No USB detected";
          renderGames();
          setStatus(labels.length ? "USB scan complete" : "No USB detected", labels.length ? "online" : "warning");
          return;
        }
        labels.push(removable[index].label);
        scanStorage(removable[index], function () {
          nextStorage(index + 1);
        });
      }
      nextStorage(0);
    }, function (error) {
      scanBtn.disabled = false;
      refreshBtn.disabled = false;
      setStatus("USB scan error", "warning");
      showToast(error && error.message ? error.message : "Tizen could not list USB storage.");
    });
  }

  function scanUSB() {
    scanBtn.disabled = true;
    refreshBtn.disabled = true;
    games = [];
    usbLabels = [];
    gameCount.textContent = "…";
    usbName.textContent = "Scanning…";
    showEmpty("Scanning USB storage", "Looking for PSP ISO, CSO and PBP files.");
    setStatus("Scanning connected USB storage…", "");

    if (!window.fetch || !bridgeReady || !controllerToken) {
      scanUSBDirect();
      return;
    }

    window.fetch(BRIDGE + "/api/games?token=" + encodeURIComponent(controllerToken), { cache: "no-store" })
      .then(function (response) {
        return response.json().then(function (result) {
          if (!response.ok) {
            var error = new Error(result.error || "TV USB scan failed");
            error.serviceResponded = true;
            throw error;
          }
          return result;
        });
      })
      .then(function (result) {
        games = (result.games || []).map(function (item) {
          return {
            id: String(item.id),
            name: item.name,
            path: item.storage || "USB",
            size: item.size || 0,
            storage: item.storage || "USB"
          };
        });
        usbLabels = result.storages || [];
        scanBtn.disabled = false;
        refreshBtn.disabled = false;
        usbName.textContent = usbLabels.length ? usbLabels.join(", ") : "No USB detected";
        renderGames();
        setStatus(usbLabels.length ? "USB scan complete • local bridge" : "No USB detected",
          usbLabels.length ? "online" : "warning");
      })
      .catch(function (error) {
        if (fileSystem()) {
          // A standalone WGT has its own declared filesystem privileges.
          // Prefer its direct Filesystem API if the companion service cannot scan.
          scanUSBDirect();
          return;
        }
        scanBtn.disabled = false;
        refreshBtn.disabled = false;
        usbName.textContent = "USB access unavailable";
        gameCount.textContent = "0";
        showEmpty("USB access blocked", error && error.message
          ? error.message
          : "This TizenBrew module cannot grant filesystem.read and externalstorage privileges to its host app.");
        setStatus("USB filesystem permission unavailable", "warning");
        showToast(error && error.message ? error.message : "Use the standalone signed WGT for USB access.");
      });
  }

  function moveFocus(direction) {
    var items = document.querySelectorAll(".focusable:not([disabled])");
    var current = document.activeElement;
    if (!items.length) return;
    if (!current || !current.classList || !current.classList.contains("focusable")) {
      items[0].focus();
      return;
    }

    var currentRect = current.getBoundingClientRect();
    var cx = currentRect.left + currentRect.width / 2;
    var cy = currentRect.top + currentRect.height / 2;
    var best = null;
    var bestScore = Infinity;

    for (var i = 0; i < items.length; i += 1) {
      var candidate = items[i];
      if (candidate === current) continue;
      var rect = candidate.getBoundingClientRect();
      var dx = rect.left + rect.width / 2 - cx;
      var dy = rect.top + rect.height / 2 - cy;
      var primary = direction === "left" ? -dx :
        direction === "right" ? dx :
        direction === "up" ? -dy : dy;
      if (primary <= 1) continue;
      var cross = direction === "left" || direction === "right" ? Math.abs(dy) : Math.abs(dx);
      var score = primary + cross * 2.2;
      if (score < bestScore) {
        bestScore = score;
        best = candidate;
      }
    }
    if (best) best.focus();
  }

  function remoteButton(key, down) {
    var map = {
      ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right",
      Enter: "cross", Escape: "circle", Backspace: "circle"
    };
    var name = map[key];
    if (!name) return false;
    var state = {};
    state[name] = !!down;
    fireInput(state, "tv-remote");
    return true;
  }

  function onRemoteKey(event) {
    var key = event.key;
    var code = event.keyCode || event.which;

    if (gameRunning) {
      if (remoteButton(key, true)) event.preventDefault();
      else if (code === 13) {
        remoteButton("Enter", true);
        event.preventDefault();
      }
      return;
    }

    var direction = null;
    if (key === "ArrowLeft" || code === 37) direction = "left";
    else if (key === "ArrowRight" || code === 39) direction = "right";
    else if (key === "ArrowUp" || code === 38) direction = "up";
    else if (key === "ArrowDown" || code === 40) direction = "down";

    if (direction) {
      event.preventDefault();
      moveFocus(direction);
    }
  }

  function onRemoteKeyUp(event) {
    if (!gameRunning) return;
    remoteButton(event.key, false);
  }

  function pollUSBGamepad() {
    if (!navigator.getGamepads) return;
    var list;
    try { list = navigator.getGamepads(); } catch (error) { return; }
    if (!list) return;

    var pad = null;
    for (var i = 0; i < list.length; i += 1) {
      if (list[i] && list[i].connected) {
        pad = list[i];
        break;
      }
    }

    if (!pad) {
      if (lastPadState) {
        lastPadState = "";
        fireInput({}, "usb-gamepad");
      }
      return;
    }

    var axes = pad.axes || [];
    var buttons = pad.buttons || [];
    function isPressed(index) {
      return !!(buttons[index] && (buttons[index].pressed || buttons[index].value > 0.5));
    }
    var state = {
      up: isPressed(12) || Number(axes[1]) < -0.55,
      down: isPressed(13) || Number(axes[1]) > 0.55,
      left: isPressed(14) || Number(axes[0]) < -0.55,
      right: isPressed(15) || Number(axes[0]) > 0.55,
      cross: isPressed(0),
      circle: isPressed(1),
      square: isPressed(2),
      triangle: isPressed(3),
      l: isPressed(4) || isPressed(6),
      r: isPressed(5) || isPressed(7),
      select: isPressed(8),
      start: isPressed(9)
    };
    var encoded = JSON.stringify(state);
    if (encoded !== lastPadState) {
      lastPadState = encoded;
      fireInput(state, "usb-gamepad");
    }
  }

  scanBtn.addEventListener("click", scanUSB);
  refreshBtn.addEventListener("click", scanUSB);
  document.addEventListener("keydown", onRemoteKey);
  document.addEventListener("keyup", onRemoteKeyUp);

  window.addEventListener("load", function () {
    window.setTimeout(function () {
      scanBtn.focus();
      startStandaloneService();
      connectBridge();
      window.setInterval(pollUSBGamepad, 40);
    }, 250);
  });
}());

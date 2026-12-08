(function () {
  "use strict";

  var MAX_DIRECTORIES = 1200;
  var MAX_DEPTH = 8;
  var EXTENSIONS = [".iso", ".cso", ".pbp"];
  var games = [];
  var usbLabels = [];
  var toastTimer = null;

  var scanBtn = document.getElementById("scanBtn");
  var refreshBtn = document.getElementById("refreshBtn");
  var gameGrid = document.getElementById("gameGrid");
  var usbName = document.getElementById("usbName");
  var gameCount = document.getElementById("gameCount");
  var statusText = document.getElementById("statusText");
  var statusDot = document.getElementById("statusDot");
  var toast = document.getElementById("toast");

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

  function renderGames() {
    while (gameGrid.firstChild) gameGrid.removeChild(gameGrid.firstChild);
    gameCount.textContent = String(games.length);

    if (!games.length) {
      showEmpty(
        usbLabels.length ? "No PSP games found" : "Connect your USB drive",
        usbLabels.length
          ? "USB storage is visible, but no .ISO, .CSO or .PBP files were found. Put a game in the USB root or a subfolder."
          : "Connect the USB drive to the TV, then choose Scan USB."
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
        card.title = game.path;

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
          showToast("File found on USB. The PPSSPP emulator core is not included in this build yet.");
          setStatus("USB library ready • emulator core pending", "online");
        });
        gameGrid.appendChild(card);
      }(games[i]));
    }
  }

  function withSlash(path) {
    var value = String(path || "");
    return value.charAt(value.length - 1) === "/" ? value : value + "/";
  }

  function skipFolder(name) {
    var value = String(name || "").toLowerCase();
    return value.charAt(0) === "." ||
      value === "$recycle.bin" ||
      value === "system volume information" ||
      value === "lost.dir";
  }

  function scanOneUSB(fs, storage, done) {
    var found = [];
    fs.resolve(storage.label, function (root) {
      var rootPath = root && root.fullPath ? root.fullPath : storage.label;
      var queue = [{ path: withSlash(rootPath), depth: 0 }];
      var checked = 0;

      function next() {
        if (!queue.length || checked >= MAX_DIRECTORIES) {
          done(found);
          return;
        }

        var folder = queue.shift();
        checked += 1;
        try {
          fs.listDirectory(folder.path, function (entries) {
            for (var i = 0; i < entries.length; i += 1) {
              var entry = entries[i];
              var name = entry && entry.name ? entry.name : "";
              var path = entry && entry.fullPath ? entry.fullPath : "";
              if (entry && entry.isDirectory) {
                if (folder.depth < MAX_DEPTH && path && !skipFolder(name)) {
                  queue.push({ path: withSlash(path), depth: folder.depth + 1 });
                }
              } else if (name && path && hasGameExtension(name)) {
                found.push({
                  name: name,
                  path: path,
                  size: entry.fileSize || 0,
                  storage: storage.label
                });
              }
            }
            next();
          }, function () {
            next();
          });
        } catch (error) {
          next();
        }
      }

      next();
    }, function () {
      done(found);
    }, "r");
  }

  function scanUSBs(fs, storages, index) {
    if (index >= storages.length) {
      scanBtn.disabled = false;
      refreshBtn.disabled = false;
      usbName.textContent = usbLabels.length ? usbLabels.join(", ") : "No USB detected";
      renderGames();
      if (usbLabels.length) {
        setStatus("USB scan complete • works offline", "online");
        showToast("USB scan complete. Found " + games.length + " PSP game file(s).");
      } else {
        setStatus("No USB storage detected", "warning");
      }
      return;
    }

    scanOneUSB(fs, storages[index], function (found) {
      games = games.concat(found);
      scanUSBs(fs, storages, index + 1);
    });
  }

  function scanUSB() {
    var fs = fileSystem();
    if (!fs) {
      setStatus("Tizen TV required for USB scanning", "warning");
      showToast("The USB scanner works in the installed Tizen TV app, not in a normal browser preview.");
      return;
    }

    scanBtn.disabled = true;
    refreshBtn.disabled = true;
    games = [];
    usbLabels = [];
    gameCount.textContent = "…";
    usbName.textContent = "Scanning…";
    showEmpty("Scanning USB storage", "Looking for PSP ISO, CSO and PBP files.");
    setStatus("Scanning connected USB storage…", "");

    try {
      fs.listStorages(function (storages) {
        var removable = [];
        for (var i = 0; i < storages.length; i += 1) {
          var item = storages[i];
          if (item && item.label &&
              String(item.label).indexOf("removable_") === 0 &&
              String(item.state).toUpperCase() === "MOUNTED") {
            removable.push(item);
            usbLabels.push(item.label);
          }
        }

        if (!removable.length) {
          scanBtn.disabled = false;
          refreshBtn.disabled = false;
          usbName.textContent = "No USB detected";
          gameCount.textContent = "0";
          showEmpty("USB drive not found", "Connect the HP USB drive, wait for it to mount, then choose Scan USB.");
          setStatus("No mounted USB storage found", "warning");
          return;
        }
        scanUSBs(fs, removable, 0);
      }, function (error) {
        scanBtn.disabled = false;
        refreshBtn.disabled = false;
        usbName.textContent = "Access unavailable";
        setStatus("USB access error", "warning");
        showToast(error && error.message ? error.message : "Tizen could not list USB storage.");
      });
    } catch (error) {
      scanBtn.disabled = false;
      refreshBtn.disabled = false;
      usbName.textContent = "Access unavailable";
      setStatus("USB scan failed", "warning");
      showToast(error && error.message ? error.message : "Unable to start USB scan.");
    }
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

  function onRemoteKey(event) {
    var key = event.key;
    var code = event.keyCode || event.which;
    var direction = null;
    if (key === "ArrowLeft" || code === 37) direction = "left";
    else if (key === "ArrowRight" || code === 39) direction = "right";
    else if (key === "ArrowUp" || code === 38) direction = "up";
    else if (key === "ArrowDown" || code === 40) direction = "down";

    if (direction) {
      event.preventDefault();
      moveFocus(direction);
      return;
    }
    if (key === "Escape" || key === "Backspace" || code === 10009 || code === 8) {
      event.preventDefault();
      showToast("Use Scan USB to refresh your game library.");
    }
  }

  scanBtn.addEventListener("click", scanUSB);
  refreshBtn.addEventListener("click", scanUSB);
  document.addEventListener("keydown", onRemoteKey);

  window.addEventListener("load", function () {
    window.setTimeout(function () {
      scanBtn.focus();
      if (fileSystem()) scanUSB();
      else setStatus("Offline interface ready • Tizen TV needed for USB", "warning");
    }, 250);
  });
}());

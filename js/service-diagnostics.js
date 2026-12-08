(function () {
  "use strict";

  var moduleId = "MohammedRiyashB/psptvport@main";
  var match = /\/module\/([^/]+)\//.exec(window.location.pathname || "");
  if (match && match[1]) {
    try { moduleId = decodeURIComponent(match[1]); } catch (error) {}
  }
  var MODULE = { fullName: moduleId, serviceFile: "tizen-service.js" };
  var socket = null;
  var timer = null;
  var restartAttempted = false;
  var missingChecks = 0;
  var healthChecks = 0;
  var finished = false;
  var panel = null;

  function show(message, mood) {
    if (!panel) {
      panel = document.createElement("div");
      panel.style.cssText = "margin:14px 0;padding:14px;border:1px solid #34435b;border-radius:12px;background:#111b2b;color:#dce7f5;font:13px/1.5 Arial,sans-serif;white-space:normal;overflow-wrap:anywhere;";
      var target = document.getElementById("gameGrid") || document.body;
      target.appendChild(panel);
    }
    panel.textContent = "TV SERVICE CHECK • 0.2.4: " + message;
    panel.style.borderColor = mood === "ok" ? "#27866b" : mood === "bad" ? "#b65b5b" : "#9c8546";
  }

  function send(type, payload) {
    if (!socket || socket.readyState !== 1) return;
    var message = { type: type };
    if (typeof payload !== "undefined") message.payload = payload;
    socket.send(JSON.stringify(message));
  }

  function checkHealth() {
    if (!window.fetch) {
      show("TV browser has no Fetch API; local service health cannot be checked.", "bad");
      finished = true;
      return;
    }
    healthChecks += 1;
    window.fetch("http://127.0.0.1:8765/api/health", { cache: "no-store" })
      .then(function (response) {
        if (!response.ok) throw new Error("HTTP " + response.status);
        return response.json();
      })
      .then(function (result) {
        if (!result.filesystemApiAvailable) {
          show("TV service is RUNNING, but Tizen filesystem API is NOT exposed to it. USB scan is blocked by the TizenBrew host app permissions.", "bad");
        } else {
          show("TV service is RUNNING and filesystem API is exposed. Press Scan USB again.", "ok");
        }
        finished = true;
      })
      .catch(function () {
        if (healthChecks < 4) {
          show("Service is registered. Waiting for its HTTP bridge to finish starting…", "pending");
          timer = window.setTimeout(checkHealth, 1500);
        } else {
          show("Service is registered but port 8765 never responded. The service failed to bind its local HTTP bridge.", "bad");
          finished = true;
        }
      });
  }

  function requestStatuses() {
    send(7);
  }

  function onStatuses(list) {
    var found = null;
    var i;
    list = Array.isArray(list) ? list : [];
    for (i = 0; i < list.length; i += 1) {
      if (String(list[i].name || "").toLowerCase().indexOf("psptvport") !== -1) {
        found = list[i];
        break;
      }
    }

    if (found && !found.hasCrashed) {
      show("TizenBrew registered the PSP TV Port service. Checking its local bridge…", "pending");
      checkHealth();
      return;
    }

    if (!found && missingChecks < 1) {
      missingChecks += 1;
      show("Waiting for TizenBrew's original service launch to register…", "pending");
      timer = window.setTimeout(requestStatuses, 2500);
      return;
    }

    if (!restartAttempted) {
      restartAttempted = true;
      show(found ? "TizenBrew reports that the service crashed. Trying one restart…" : "No service entry appeared after waiting. Sending one start request…", "pending");
      send(6, MODULE);
      timer = window.setTimeout(requestStatuses, 3500);
      return;
    }

    if (found && found.hasCrashed) {
      show("Service still crashes after one restart. TizenBrew does not provide a readable exception in its status response.", "bad");
    } else {
      show("TizenBrew did not register the service after the start request. Confirm this module is installed from the displayed commit reference.", "bad");
    }
    finished = true;
  }

  function start() {
    if (!window.WebSocket) {
      show("This TV browser does not support WebSocket; TizenBrew service status cannot be queried.", "bad");
      return;
    }
    try {
      socket = new WebSocket("ws://127.0.0.1:8081");
      socket.onopen = function () { requestStatuses(); };
      socket.onmessage = function (event) {
        var message;
        try { message = JSON.parse(event.data); } catch (error) { return; }
        if (message && message.type === 7) {
          if (timer) {
            window.clearTimeout(timer);
            timer = null;
          }
          onStatuses(message.payload);
        }
      };
      socket.onerror = function () {
        if (!finished) show("Cannot connect to TizenBrew's service manager at 127.0.0.1:8081.", "bad");
      };
      socket.onclose = function () {
        if (!finished && !panel) show("TizenBrew service-manager connection closed before a status was received.", "bad");
      };
    } catch (error) {
      show("Could not open the TizenBrew service-manager connection.", "bad");
    }
  }

  window.addEventListener("load", function () {
    window.setTimeout(start, 1200);
  });
}());

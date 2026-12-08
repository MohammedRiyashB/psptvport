(function () {
  "use strict";

  // TizenBrew's local service-manager protocol:
  // GetServiceStatuses = 7, StartService = 6.
  var MODULE = {
    fullName: "MohammedRiyashB/psptvport@main",
    serviceFile: "tizen-service.js"
  };
  var socket = null;
  var retryTimer = null;
  var restartAttempted = false;
  var finished = false;
  var panel = null;

  function show(message, mood) {
    if (!panel) {
      panel = document.createElement("div");
      panel.style.cssText = "margin:14px 0;padding:14px;border:1px solid #34435b;border-radius:12px;background:#111b2b;color:#dce7f5;font:13px/1.5 Arial,sans-serif;white-space:normal;overflow-wrap:anywhere;";
      var target = document.getElementById("gameGrid") || document.body;
      target.appendChild(panel);
    }
    panel.textContent = "TV SERVICE CHECK: " + message;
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
      show("Service-manager check completed, but this TV browser has no Fetch API.", "bad");
      return;
    }
    window.fetch("http://127.0.0.1:8765/api/health", { cache: "no-store" })
      .then(function (response) {
        if (!response.ok) throw new Error("HTTP " + response.status);
        return response.json();
      })
      .then(function (result) {
        if (!result.filesystemApiAvailable) {
          show("TV service is RUNNING. But Tizen filesystem API is NOT exposed to this service, so USB scanning is blocked by the TizenBrew host permissions.", "bad");
        } else {
          show("TV service is RUNNING and filesystem API is exposed. Press Scan USB again.", "ok");
        }
        finished = true;
      })
      .catch(function () {
        show("TizenBrew knows about the service, but its local HTTP bridge on port 8765 is not responding. Service startup failed before the bridge became available.", "bad");
        finished = true;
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
      show("TizenBrew registered PSP TV Port service. Checking its local bridge…", "pending");
      checkHealth();
      return;
    }

    if (!restartAttempted) {
      restartAttempted = true;
      show(found ? "TizenBrew reports that the service crashed. Trying one automatic restart…" : "TizenBrew has no running PSP TV Port service entry. Sending one start request…", "pending");
      send(6, MODULE);
      retryTimer = window.setTimeout(requestStatuses, 2500);
      return;
    }

    if (found && found.hasCrashed) {
      show("Service still crashes after one restart. TizenBrew's status response does not include a readable error message.", "bad");
    } else {
      show("TizenBrew did not register PSP TV Port after the start request. Check that the installed module ID is MohammedRiyashB/psptvport@main.", "bad");
    }
    finished = true;
  }

  function start() {
    if (!window.WebSocket) {
      show("This TV browser does not support WebSocket, so TizenBrew service status cannot be queried.", "bad");
      return;
    }
    try {
      socket = new WebSocket("ws://127.0.0.1:8081");
      socket.onopen = function () {
        requestStatuses();
      };
      socket.onmessage = function (event) {
        var message;
        try { message = JSON.parse(event.data); } catch (error) { return; }
        if (message && message.type === 7) {
          if (retryTimer) {
            window.clearTimeout(retryTimer);
            retryTimer = null;
          }
          onStatuses(message.payload);
        }
      };
      socket.onerror = function () {
        if (!finished) show("Cannot connect to TizenBrew's local service manager at 127.0.0.1:8081.", "bad");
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

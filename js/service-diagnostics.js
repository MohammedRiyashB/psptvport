(function () {
  "use strict";

  var panel = null;
  var attempts = 0;
  var maxAttempts = 15;
  var timer = null;

  function display(message, state) {
    if (!panel) {
      panel = document.createElement("div");
      panel.style.cssText = "margin:14px 0;padding:14px;border:1px solid #34435b;border-radius:12px;background:#111b2b;color:#dce7f5;font:13px/1.5 Arial,sans-serif;white-space:normal;overflow-wrap:anywhere;";
      var target = document.getElementById("gameGrid") || document.body;
      target.appendChild(panel);
    }
    panel.textContent = "TV SERVICE CHECK • 0.2.5: " + message;
    panel.style.borderColor = state === "ok" ? "#27866b" : state === "bad" ? "#b65b5b" : "#9c8546";
  }

  function check() {
    attempts += 1;
    if (!window.fetch) {
      display("This TV browser does not support Fetch. The local TV service cannot be checked.", "bad");
      return;
    }
    window.fetch("http://127.0.0.1:8765/api/health", { cache: "no-store" })
      .then(function (response) {
        if (!response.ok) throw new Error("HTTP " + response.status);
        return response.json();
      })
      .then(function (data) {
        var pageFilesystem = !!(window.tizen && window.tizen.filesystem &&
          typeof window.tizen.filesystem.listStorages === "function");
        if (pageFilesystem) {
          display("HTTP service is RUNNING and this standalone app page has Tizen filesystem access. USB scan can test your drive.", "ok");
        } else if (data.filesystemApiAvailable) {
          display("HTTP service and service-side Tizen filesystem API are RUNNING. USB scan can test your drive.", "ok");
        } else {
          display("HTTP service is RUNNING, but this TizenBrew module has no filesystem privileges. Use the standalone signed WGT for USB access.", "bad");
        }
      })
      .catch(function () {
        if (attempts < maxAttempts) {
          display("Waiting for the app's Tizen service to start (" + attempts + "/" + maxAttempts + ")…", "pending");
          timer = window.setTimeout(check, 1000);
        } else {
          display("The app's local service did not start. The standalone WGT must contain tizen-service.js as a Tizen service in config.xml. In TizenBrew-only mode, check the service launcher separately.", "bad");
        }
      });
  }

  window.addEventListener("load", function () {
    timer = window.setTimeout(check, 800);
  });
}());

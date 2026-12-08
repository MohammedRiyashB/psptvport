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
        if (!data.filesystemApiAvailable) {
          display("HTTP service is RUNNING. USB API is NOT available in this TizenBrew module. Open the standalone signed WGT build to give this app its own filesystem.read + externalstorage privileges.", "bad");
        } else {
          display("HTTP service is RUNNING and Tizen filesystem API is available. USB scan can now test your drive.", "ok");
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

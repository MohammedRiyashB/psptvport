const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const vm = require("node:vm");

const gameBytes = Buffer.from([11, 22, 33, 44, 55, 66]);
const fakeFileSystem = {
  listStorages(success) {
    success([{ label: "removable_sda1", type: "EXTERNAL", state: "MOUNTED" }]);
  },
  resolve(label, success) {
    success({ fullPath: "usb-root" });
  },
  listDirectory(path, success) {
    success([{
      name: "TEST-GAME.ISO",
      fullPath: "usb-root/TEST-GAME.ISO",
      isDirectory: false,
      fileSize: gameBytes.length
    }]);
  },
  openFile(path, mode) {
    assert.equal(path, "usb-root/TEST-GAME.ISO");
    assert.equal(mode, "r");
    let offset = 0;
    return {
      seek(position) { offset = position; },
      readData(length) { return Uint8Array.from(gameBytes.slice(offset, offset + length)); },
      close() {}
    };
  }
};

const sandbox = {
  Buffer,
  console,
  module: { exports: {} },
  tizen: { filesystem: fakeFileSystem },
  require
};
const source = fs.readFileSync("tizen-service.js", "utf8");
assert.ok(source.includes("module.exports.onStart"), "Tizen service must export onStart");
assert.ok(source.includes("module.exports.onStop"), "Tizen service must export onStop");
const appSource = fs.readFileSync("js/app.js", "utf8");
assert.ok(appSource.includes("launchAppControl"), "TV app must launch the service");
assert.ok(appSource.includes("psptvprt01.PSPTVService"), "TV app must target the declared service ID");
const configSource = fs.readFileSync("config.xml", "utf8");
assert.ok(configSource.includes("application.launch"), "config must grant application.launch");
assert.ok(configSource.includes("web.service"), "config must declare web.service");
vm.runInNewContext(source, sandbox, { timeout: 5000 });
const server = sandbox.module.exports;
assert.ok(server && typeof server.close === "function", "service must export its HTTP server in CI");

function get(path, headers) {
  return new Promise((resolve, reject) => {
    const req = http.get({ host: "127.0.0.1", port: 8765, path, headers: headers || {} }, res => {
      const chunks = [];
      res.on("data", chunk => chunks.push(chunk));
      res.on("end", () => resolve({
        status: res.statusCode,
        headers: res.headers,
        body: Buffer.concat(chunks)
      }));
    });
    req.on("error", reject);
  });
}

(async () => {
  try {
    await new Promise((resolve, reject) => {
      if (server.listening) return resolve();
      server.once("listening", resolve);
      server.once("error", reject);
    });

    const health = await get("/api/health");
    assert.equal(health.status, 200);
    assert.equal(JSON.parse(health.body.toString()).filesystemApiAvailable, true);

    const infoResponse = await get("/api/info?role=tv");
    assert.equal(infoResponse.status, 200);
    const info = JSON.parse(infoResponse.body.toString());
    assert.ok(info.tvToken);
    assert.match(info.pin, /^\d{6}$/);

    const denied = await get("/api/games");
    assert.equal(denied.status, 403);

    const libraryResponse = await get("/api/games?token=" + encodeURIComponent(info.tvToken));
    assert.equal(libraryResponse.status, 200);
    const library = JSON.parse(libraryResponse.body.toString());
    assert.deepEqual(library.storages, ["removable_sda1"]);
    assert.equal(library.games[0].name, "TEST-GAME.ISO");

    const page = await get("/controller");
    assert.equal(page.status, 200);
    assert.match(page.body.toString(), /PSP TV Controller/);
    assert.match(page.body.toString(), /api\/input/);

    const pair = await get("/api/pair?pin=" + info.pin);
    assert.equal(pair.status, 200);

    const buttons = encodeURIComponent(JSON.stringify({ cross: true, up: true }));
    const input = await get("/api/input?pin=" + info.pin + "&buttons=" + buttons);
    assert.equal(input.status, 200);

    const pollResponse = await get("/api/poll?token=" + encodeURIComponent(info.tvToken) + "&after=0");
    assert.equal(pollResponse.status, 200);
    const poll = JSON.parse(pollResponse.body.toString());
    assert.equal(poll.events.length, 1);
    assert.equal(poll.events[0].buttons.cross, true);
    assert.equal(poll.events[0].buttons.up, true);

    const file = await get("/api/game/0?token=" + encodeURIComponent(info.tvToken), {
      Range: "bytes=0-3"
    });
    assert.equal(file.status, 206);
    assert.deepEqual([...file.body], [11, 22, 33, 44]);

    console.log("PASS: health, protected USB list, controller page, PIN pairing, HTTP input polling, and ISO byte-range reads.");
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});

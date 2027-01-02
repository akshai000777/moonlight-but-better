"use strict";

/**
 * Online hosting, end to end, without the internet.
 *
 * A fake `cloudflared` is put on PATH; it prints a tunnel URL like the real one
 * does and then stays alive. The test then checks the whole chain: tunnel ready,
 * /health reporting it, the welcome message advertising it, and shutdown
 * cleaning the child process up.
 *
 *   node test/online.test.js
 */

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const http = require("node:http");
const { WebSocket } = require("ws");
const { createBridge } = require("../src/server");
const { createLogger } = require("../src/log");
const { resolveConfig } = require("../src/config");

const FAKE_URL = "https://fake-river.trycloudflare.com";

let failures = 0;
function check(name, ok, detail = "") {
  if (!ok) failures += 1;
  process.stdout.write(`${ok ? "  ok  " : "  FAIL"}  ${name}${detail ? `  (${detail})` : ""}\n`);
}

function get(url) {
  return new Promise((resolve, reject) => {
    http
      .get(url, (res) => {
        let body = "";
        res.on("data", (chunk) => (body += chunk));
        res.on("end", () => resolve({ status: res.statusCode, body }));
      })
      .on("error", reject);
  });
}

function makeFakeCloudflared(dir) {
  const file = path.join(dir, "cloudflared");
  fs.writeFileSync(
    file,
    [
      "#!/bin/sh",
      'echo "2027-01-02T00:00:00Z INF Requesting new quick Tunnel on trycloudflare.com..." >&2',
      `echo "2027-01-02T00:00:01Z INF |  ${FAKE_URL}  |" >&2`,
      "exec sleep 300",
      "",
    ].join("\n"),
    { mode: 0o755 },
  );
  return file;
}

function waitForSocket(socket, timeoutMs = 6000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("socket timeout")), timeoutMs);
    socket.once("open", () => {
      clearTimeout(timer);
      resolve();
    });
    socket.once("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
  });
}

async function main() {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "mw-online-"));
  const binDir = path.join(tempDir, "bin");
  fs.mkdirSync(binDir);
  makeFakeCloudflared(binDir);
  const originalPath = process.env.PATH;
  process.env.PATH = `${binDir}${path.delimiter}${originalPath}`;

  const log = createLogger("error", { color: false });
  const config = resolveConfig(
    {
      port: 0,
      bind: "127.0.0.1",
      https: false,
      source: "demo",
      width: 320,
      height: 180,
      fps: 10,
      bitrateKbps: 500,
      audio: false,
      input: false,
      stun: "none",
      iceHosts: ["127.0.0.1"],
      tunnel: "cloudflared",
    },
    { configFile: path.join(tempDir, "none.json") },
  );

  const bridge = await createBridge({ config, log, webRoot: path.join(__dirname, "..", "..", "web") });
  const { port, tunnelReady } = await bridge.listen();

  const info = await tunnelReady;
  check("tunnel reports a public URL", Boolean(info && info.url === FAKE_URL), info ? `${info.provider} ${info.url}` : "none");
  check("bridge exposes the public URL", bridge.publicUrl() === FAKE_URL);

  const health = JSON.parse((await get(`http://127.0.0.1:${port}/health`)).body);
  check("/health advertises online hosting", health.online === true && health.publicUrl === FAKE_URL && health.tunnel === "cloudflared");

  // The client learns the URL from the welcome message.
  const socket = new WebSocket(`ws://127.0.0.1:${port}/signal`);
  await waitForSocket(socket);
  const welcome = await new Promise((resolve) => {
    socket.on("message", (raw) => {
      const message = JSON.parse(String(raw));
      if (message.type === "welcome") resolve(message);
    });
    socket.send(JSON.stringify({ type: "hello" }));
    setTimeout(() => resolve(null), 4000);
  });
  check("welcome carries the public URL", Boolean(welcome && welcome.publicUrl === FAKE_URL));
  socket.close();

  await bridge.close();
  check("public URL cleared after shutdown", bridge.publicUrl() === null);

  process.env.PATH = originalPath;
  fs.rmSync(tempDir, { recursive: true, force: true });

  process.stdout.write(failures ? `\n${failures} failure(s)\n` : "\nonline hosting: all checks pass\n");
  process.exit(failures ? 1 : 0);
}

main().catch((error) => {
  process.stderr.write(`\nonline test crashed: ${error.stack}\n`);
  process.exit(1);
});

"use strict";

/**
 * The compatibility picture, end to end: a real bridge, a real ffmpeg, a real
 * WebSocket, real JPEG bytes.
 *
 * This path exists because a browser can refuse the WebRTC video stream while
 * its transport looks perfect - Safari did, for two releases, taking 15 Mbps and
 * drawing nothing. So the test that matters is not "does the socket open": it is
 * "does a complete JPEG arrive, more than once, and is the endpoint closed to
 * anyone without the pairing code".
 */

const assert = require("node:assert");
const WebSocket = require("ws");
const { createBridge } = require("../src/server");

const TOKEN = "123456";

function open(port, query) {
  return new WebSocket(`ws://127.0.0.1:${port}/mjpeg${query}`, { perMessageDeflate: false });
}

function collect(port, token) {
  return new Promise((resolve) => {
    const socket = open(port, token ? `?token=${encodeURIComponent(token)}` : "");
    const frames = [];
    let error = null;
    const done = () => {
      try {
        socket.close();
      } catch {
        /* already gone */
      }
      resolve({ frames, error, closeCode: socket._closeCode });
    };
    socket.on("message", (data, isBinary) => {
      if (!isBinary) {
        try {
          const message = JSON.parse(String(data));
          if (message.type === "error") error = message.message;
        } catch {
          /* ignore */
        }
        return;
      }
      if (frames.length < 3) frames.push(Buffer.from(data));
      if (frames.length >= 3) done();
    });
    socket.on("close", (code, reason) => {
      socket._closeCode = code;
      if (frames.length < 3) resolve({ frames, error: error || String(reason || ""), closeCode: code });
    });
    socket.on("error", () => {});
    setTimeout(done, 15000);
  });
}

async function main() {
  const bridge = await createBridge({
    logLevel: "error",
    config: {
      port: 0,
      bind: "127.0.0.1",
      https: false,
      source: "demo",
      audio: false,
      stun: [],
      token: TOKEN,
      input: false,
      encoder: "libx264",
      width: 640,
      height: 360,
      fps: 30,
      bitrateKbps: 2000,
    },
  });
  const { port } = await bridge.listen();

  const results = [];
  let checks = 0;
  const ok = (name, condition, detail = "") => {
    results.push({ name, ok: Boolean(condition), detail });
    if (condition) checks += 1;
  };

  try {
    // 1. A wrong pairing code must not get a picture.
    const refused = await collect(port, "000000");
    ok("a wrong pairing code is refused", refused.frames.length === 0, `${refused.frames.length} frame(s), close ${refused.closeCode}`);
    // 4401 when the close frame reaches the client, 1006 when the socket is torn
    // down before it gets one. Either way: no picture.
    ok("...and is closed, not left hanging", [4401, 1006, 1000].includes(refused.closeCode), String(refused.closeCode));
    process.stdout.write("  ok    wrong pairing code refused\n");

    // 2. No code at all is no picture either.
    const anonymous = await collect(port, "");
    ok("an anonymous socket gets nothing", anonymous.frames.length === 0, `${anonymous.frames.length} frame(s)`);
    process.stdout.write("  ok    anonymous socket refused\n");

    // 3. The real thing.
    const good = await collect(port, TOKEN);
    ok("the pairing code gets frames", good.frames.length >= 3, `${good.frames.length} frame(s)`);
    const first = good.frames[0] || Buffer.alloc(0);
    ok("a frame starts with the JPEG SOI marker", first[0] === 0xff && first[1] === 0xd8, first.subarray(0, 2).toString("hex"));
    ok("a frame ends with the JPEG EOI marker", first.at(-2) === 0xff && first.at(-1) === 0xd9, first.subarray(-2).toString("hex"));
    ok("a frame is a plausible size", first.length > 1000, `${first.length} B`);
    ok("every frame is a whole JPEG", good.frames.every((frame) => frame[0] === 0xff && frame[1] === 0xd8 && frame.at(-2) === 0xff && frame.at(-1) === 0xd9));
    process.stdout.write(`  ok    ${good.frames.length} complete JPEG frame(s), ${first.length} B each\n`);

    // 4. The encoder is not left running after the last viewer.
    await new Promise((resolve) => setTimeout(resolve, 6500));
    ok("the encoder stops when nobody is watching", bridge.mjpeg.running === false, String(bridge.mjpeg.running));
    process.stdout.write("  ok    encoder idled out\n");
  } finally {
    await bridge.close();
  }

  const failed = results.filter((entry) => !entry.ok);
  if (failed.length) {
    process.stderr.write(`\n${failed.map((entry) => `  FAIL  ${entry.name}${entry.detail ? `  (${entry.detail})` : ""}`).join("\n")}\n\n${checks}/${results.length} compatibility checks passed\n`);
    process.exit(1);
  }
  process.stdout.write(`\n${checks}/${checks} compatibility checks passed\n`);
}

main().catch((error) => {
  process.stderr.write(`\ncompatibility test failed: ${error.stack || error.message}\n`);
  process.exit(1);
});

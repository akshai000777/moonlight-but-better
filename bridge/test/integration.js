"use strict";

/**
 * End-to-end check that needs no browser: it boots the bridge, plays the
 * browser's part with werift (answer the offer, receive video/audio, use the
 * input data channel), and asserts that real H.264 RTP arrives.
 *
 *   node test/integration.js          # quiet
 *   MW_TEST_LOG=debug node test/integration.js
 *
 * Requires ffmpeg (bundled through the optional @ffmpeg-installer dependency).
 */

const path = require("node:path");
const http = require("node:http");
const { WebSocket } = require("ws");
const { RTCPeerConnection, useH264, useOPUS } = require("werift");
const { createBridge } = require("../src/server");
const { createLogger } = require("../src/log");
const { resolveConfig } = require("../src/config");

const results = [];
function check(name, ok, detail = "") {
  results.push({ name, ok, detail });
  process.stdout.write(`${ok ? "  PASS" : "  FAIL"}  ${name}${detail ? `  (${detail})` : ""}\n`);
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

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

function connect(url) {
  const socket = new WebSocket(url);
  const inbox = [];
  const waiters = [];
  socket.on("message", (raw) => {
    const message = JSON.parse(String(raw));
    inbox.push(message);
    for (const waiter of [...waiters]) {
      if (waiter.match(message)) {
        waiters.splice(waiters.indexOf(waiter), 1);
        waiter.resolve(message);
      }
    }
  });
  const api = {
    socket,
    open: () => new Promise((resolve, reject) => {
      socket.once("open", resolve);
      socket.once("error", reject);
    }),
    send: (payload) => socket.send(JSON.stringify(payload)),
    /** Resolve with the first message matching `type`, including ones already received. */
    next: (type, timeoutMs = 25000) => {
      const seen = inbox.find((m) => m.type === type);
      if (seen) return Promise.resolve(seen);
      return new Promise((resolve) => {
        const waiter = { match: (m) => m.type === type, resolve };
        waiters.push(waiter);
        setTimeout(() => {
          if (waiters.includes(waiter)) {
            waiters.splice(waiters.indexOf(waiter), 1);
            resolve(null);
          }
        }, timeoutMs);
      });
    },
    close: () => socket.close(),
  };
  return api;
}

async function main() {
  const log = createLogger(process.env.MW_TEST_LOG || "error", { color: false });
  const config = resolveConfig(
    {
      port: 0,
      bind: "127.0.0.1",
      https: false,
      source: "demo",
      width: 640,
      height: 360,
      fps: 30,
      bitrateKbps: 1500,
      audio: true,
      input: false,
      stun: "none",
      iceHosts: ["127.0.0.1"],
      // An unusable provider must degrade to LAN-only, never crash the server.
      tunnel: "bogus",
    },
    { configFile: path.join(__dirname, "no-such-config.json") },
  );

  const bridge = await createBridge({ config, log, webRoot: path.join(__dirname, "..", "..", "web") });
  const { port, tunnelReady } = await bridge.listen();
  process.stdout.write(`\nBridge on 127.0.0.1:${port} (code ${bridge.token})\n\n`);

  const index = await get(`http://127.0.0.1:${port}/`);
  check("serves the client shell", index.status === 200 && /<html/i.test(index.body), `${index.body.length} bytes`);
  const health = await get(`http://127.0.0.1:${port}/health`);
  const healthBody = JSON.parse(health.body);
  check("health endpoint", health.status === 200 && healthBody.ok === true);
  check("health reports LAN-only hosting", healthBody.online === false && healthBody.publicUrl === null, `stun servers: ${healthBody.stun}`);

  // --- signalling ----------------------------------------------------------
  const client = connect(`ws://127.0.0.1:${port}/signal`);
  await client.open();
  client.send({ type: "hello" });
  const welcome = await client.next("welcome", 5000);
  check("hello/welcome handshake", Boolean(welcome && welcome.protocol === 1), welcome ? `bridge v${welcome.version} on ${welcome.hostname}` : "no welcome");

  // --- media ---------------------------------------------------------------
  const pc = new RTCPeerConnection({
    codecs: { video: [useH264()], audio: [useOPUS()] },
    iceServers: [],
    iceAdditionalHostAddresses: ["127.0.0.1"],
  });

  let packets = 0;
  let payloadBytes = 0;
  let lastPayloadType = null;
  let pong = null;

  pc.onTrack.subscribe((track) => {
    if (track.kind !== "video") return;
    track.onReceiveRtp.subscribe((packet) => {
      packets += 1;
      payloadBytes += packet.payload ? packet.payload.length : 0;
      lastPayloadType = packet.header.payloadType;
    });
  });

  let inputChannel = null;
  pc.onDataChannel.subscribe((channel) => {
    if (channel.label !== "input") return;
    inputChannel = channel;
    channel.onMessage.subscribe((raw) => {
      const message = JSON.parse(String(raw));
      if (message.t === "pong") pong = message;
    });
  });

  client.send({ type: "start", token: bridge.token, config: { width: 640, height: 360, fps: 30, bitrateKbps: 1500 } });
  const offer = await client.next("offer", 30000);
  check("bridge produces an offer", Boolean(offer && offer.sdp), offer?.info ? `${offer.info.encoder} ${offer.info.codec} ${offer.info.width}x${offer.info.height}` : JSON.stringify(offer));

  if (offer) {
    await pc.setRemoteDescription({ type: "offer", sdp: offer.sdp });
    await pc.setLocalDescription(await pc.createAnswer());
    client.send({ type: "answer", sdp: pc.localDescription.sdp });
    const streaming = await client.next("streaming", 15000);
    check("bridge applies the answer", Boolean(streaming));

    await wait(4000);
    check("receives H.264 RTP", packets > 30, `${packets} packets, ${(payloadBytes / 1024).toFixed(0)} KiB, pt ${lastPayloadType}, ${pc.connectionState}`);
    check("media runs at a sane rate", packets > 30 && payloadBytes > 20000);

    if (inputChannel && inputChannel.readyState === "open") {
      inputChannel.send(JSON.stringify({ t: "ping", ts: 4242 }));
      await wait(700);
    }
    check("input data channel round trip", Boolean(pong && pong.ts === 4242), pong ? "pong received" : "no pong");
  }

  // --- auth ----------------------------------------------------------------
  const intruder = connect(`ws://127.0.0.1:${port}/signal`);
  await intruder.open();
  intruder.send({ type: "start", token: "000000000" });
  const refusal = await intruder.next("error", 5000);
  const tunnelResult = await tunnelReady;
  check("a broken tunnel request degrades to LAN-only", tunnelResult === null);

  check("rejects a wrong pairing code", Boolean(refusal), refusal ? refusal.message : "no reply");
  intruder.close();

  client.close();
  pc.close();
  await bridge.close();

  const failed = results.filter((result) => !result.ok);
  process.stdout.write(`\n${results.length - failed.length}/${results.length} checks passed\n\n`);
  process.exit(failed.length ? 1 : 0);
}

main().catch((error) => {
  process.stderr.write(`\nintegration test crashed: ${error.stack}\n`);
  process.exit(1);
});

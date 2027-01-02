"use strict";

/**
 * End-to-end media path: the real bridge, the real ffmpeg, a real peer
 * connection.
 *
 * Every other test in this repo stops at the signalling layer, which is exactly
 * how a session could reach `peer state: connected` on the bridge while the
 * browser sat on "Negotiating video..." forever. This one answers the bridge's
 * offer with a second WebRTC stack and insists that ICE completes, DTLS comes
 * up and H.264 RTP actually arrives at the receiving track.
 *
 * The peer is werift rather than a browser, so it proves the bridge half
 * (candidates, ICE-lite, DTLS role, RTP forwarding) without a headless Chrome.
 * Browser-specific quirks - Safari substituting mDNS names for host candidates,
 * for one - are why ICE-lite is the default; `--no-ice-lite` is covered too.
 */

const assert = require("node:assert");
const path = require("node:path");
const { RTCPeerConnection, useH264 } = require("werift");
const { H264_FMTP } = require("../src/capture");
const { createBridge } = require("../src/server");

const TIMEOUT_MS = 25000;

function waitFor(check, { timeout = TIMEOUT_MS, interval = 50, label = "condition" } = {}) {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const tick = () => {
      let value;
      try {
        value = check();
      } catch (error) {
        reject(error);
        return;
      }
      if (value) {
        resolve(value);
        return;
      }
      if (Date.now() - started > timeout) {
        reject(new Error(`timed out waiting for ${label}`));
        return;
      }
      setTimeout(tick, interval);
    };
    tick();
  });
}

/** One signalling conversation with the bridge, mirroring web/assets/js/api.js. */
function openSocket(port) {
  const WebSocket = require("ws");
  const socket = new WebSocket(`ws://127.0.0.1:${port}/signal`);
  const queue = [];
  const waiters = [];
  socket.on("message", (raw) => {
    let message;
    try {
      message = JSON.parse(String(raw));
    } catch {
      return;
    }
    const index = waiters.findIndex((waiter) => waiter.match(message));
    if (index >= 0) {
      const [waiter] = waiters.splice(index, 1);
      waiter.resolve(message);
      return;
    }
    queue.push(message);
  });
  const next = (match, label) => {
    const index = queue.findIndex(match);
    if (index >= 0) return Promise.resolve(queue.splice(index, 1)[0]);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const at = waiters.findIndex((waiter) => waiter.timer === timer);
        if (at >= 0) waiters.splice(at, 1);
        reject(new Error(`timed out waiting for ${label}`));
      }, TIMEOUT_MS);
      waiters.push({ match, resolve, timer });
    });
  };
  return {
    socket,
    ready: new Promise((resolve, reject) => {
      socket.once("open", resolve);
      socket.once("error", reject);
    }),
    send: (payload) => socket.send(JSON.stringify(payload)),
    next,
    close: () => socket.close(),
  };
}

/** Run one full session and return what the receiving side observed. */
async function runSession({ iceLite }) {
  const bridge = await createBridge({
    logLevel: "error",
    config: {
      port: 0,
      bind: "127.0.0.1",
      https: false,
      source: "demo",
      audio: false,
      stun: [],
      token: "123456",
      input: false,
      encoder: "libx264",
      width: 640,
      height: 360,
      fps: 15,
      bitrateKbps: 2000,
      iceLite,
      // A container usually has nothing but loopback, and ICE gathers no
      // candidate for it unless asked. On a real machine the LAN / Tailscale
      // address is enumerated without help.
      iceHosts: ["127.0.0.1"],
    },
  });
  const listening = await bridge.listen();
  const port = listening.port;

  const client = openSocket(port);
  let pc = null;
  try {
    await client.ready;
    client.send({ type: "hello" });
    await client.next((m) => m.type === "welcome", "welcome");

    client.send({ type: "start", token: "123456", config: { fps: 15, width: 640, height: 360, bitrateKbps: 2000, audio: false } });
    const offer = await client.next((m) => m.type === "offer", "offer");

    const candidateLines = offer.sdp.match(/^a=candidate:/gm) || [];
    assert.ok(candidateLines.length > 0, "the offer must carry ICE candidates, or the browser has nowhere to send checks");
    assert.strictEqual(/a=ice-lite/.test(offer.sdp), Boolean(iceLite), `a=ice-lite should be ${iceLite ? "present" : "absent"}`);

    // The receiving peer. Plain browser settings: no STUN, one video track.
    // Same loopback caveat as the bridge side: a browser always has a LAN
    // address to send from, this container does not.
    //
    // The codec matters too. A peer that does not accept H.264 answers the
    // m-line inactive, werift stops the sender, and the session looks connected
    // while nothing is ever transmitted - a useful reminder that "connected" is
    // not "streaming".
    pc = new RTCPeerConnection({
      iceServers: [],
      iceAdditionalHostAddresses: ["127.0.0.1"],
      codecs: { video: [useH264({ payloadType: 96, parameters: H264_FMTP })] },
    });
    let packets = 0;
    let bytes = 0;
    let firstTrackAt = 0;
    // `onTrack` hands over an event whose `track` carries the media; the
    // payload counters hang off the track, not the event.
    pc.onTrack.subscribe((event) => {
      firstTrackAt = Date.now();
      const track = event?.track || event;
      track?.onReceiveRtp?.subscribe?.((packet) => {
        packets += 1;
        bytes += packet?.payload?.length || 0;
      });
    });

    await pc.setRemoteDescription({ type: "offer", sdp: offer.sdp });
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    client.send({ type: "answer", sdp: pc.localDescription.sdp });
    await client.next((m) => m.type === "streaming", "streaming");

    await waitFor(() => pc.connectionState === "connected", { label: `peer connection (ice-lite=${iceLite})` });
    await waitFor(() => packets > 0, { label: "H.264 RTP from ffmpeg", timeout: 20000 });

    return {
      state: pc.connectionState,
      candidates: candidateLines.length,
      packets,
      bytes,
      firstTrackAt,
      offersWithIceLite: /a=ice-lite/.test(offer.sdp),
    };
  } finally {
    try {
      pc?.close();
    } catch {
      /* already gone */
    }
    client.close();
    await bridge.close();
  }
}

(async () => {
  const results = [];
  // The default: bridge is ICE-lite, the browser drives connectivity.
  results.push(await runSession({ iceLite: true }));
  // The escape hatch, so `--no-ice-lite` is not an untested code path.
  results.push(await runSession({ iceLite: false }));

  for (const [index, result] of results.entries()) {
    const mode = index === 0 ? "ice-lite" : "full ice";
    assert.strictEqual(result.state, "connected", `${mode}: peer should connect`);
    assert.ok(result.packets > 0, `${mode}: RTP should arrive (got ${result.packets})`);
    assert.ok(result.firstTrackAt > 0, `${mode}: a video track should be delivered`);
    process.stdout.write(
      `  ok    ${mode}: connected, ${result.candidates} candidate(s), ${result.packets} RTP packet(s)\n`,
    );
  }
  process.stdout.write("\n2/2 stream checks passed\n");
})().catch((error) => {
  process.stderr.write(`\nstream test failed: ${error.stack || error.message}\n`);
  process.exit(1);
});

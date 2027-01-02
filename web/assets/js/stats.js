// Live stream statistics: frame rate from the decoder, bitrate from WebRTC,
// latency from the bridge's own clock over the input channel.

import { readInboundStats } from "./rtc.js";

export class StatsMonitor {
  constructor({ video, getPc, getChannel, onUpdate, intervalMs = 1000 }) {
    this.video = video;
    this.getPc = getPc;
    this.getChannel = getChannel;
    this.onUpdate = onUpdate;
    this.intervalMs = intervalMs;
    this.timer = null;
    this.pingTimer = null;
    this.frames = 0;
    this.lastBytes = 0;
    this.lastSampleAt = 0;
    this.rtt = null;
    this.pendingPing = null;
    this.frameCallback = null;
    this.msgListener = null;
  }

  start() {
    this.stop();
    this.frames = 0;
    this.lastBytes = 0;
    this.lastSampleAt = performance.now();

    const countFrame = () => {
      this.frames += 1;
      if (this.video?.requestVideoFrameCallback) this.frameCallback = this.video.requestVideoFrameCallback(countFrame);
    };
    if (this.video?.requestVideoFrameCallback) this.frameCallback = this.video.requestVideoFrameCallback(countFrame);

    this.timer = setInterval(() => this.sample(), this.intervalMs);
    this.pingTimer = setInterval(() => this.ping(), 1000);
    this.listenForPong();
    this.sample();
  }

  listenForPong() {
    const channel = this.getChannel?.();
    if (!channel) return;
    this.msgListener = (event) => {
      let message;
      try {
        message = JSON.parse(String(event.data));
      } catch {
        return;
      }
      if (message.t === "pong" && this.pendingPing) {
        this.rtt = Math.round(performance.now() - this.pendingPing);
        this.pendingPing = null;
      }
    };
    channel.addEventListener("message", this.msgListener);
  }

  ping() {
    const channel = this.getChannel?.();
    if (!channel || channel.readyState !== "open") return;
    this.pendingPing = performance.now();
    try {
      channel.send(JSON.stringify({ t: "ping", ts: this.pendingPing }));
    } catch {
      this.pendingPing = null;
    }
  }

  async sample() {
    // The data channel may not exist yet when the session starts.
    if (!this.msgListener) this.listenForPong();
    const now = performance.now();
    const elapsed = (now - this.lastSampleAt) / 1000 || 1;
    const fps = Math.round(this.frames / elapsed);
    this.frames = 0;
    this.lastSampleAt = now;

    const inbound = await readInboundStats(this.getPc?.());
    let kbps = null;
    let dropped = null;
    if (inbound) {
      const delta = Math.max(0, inbound.bytes - this.lastBytes);
      this.lastBytes = inbound.bytes;
      kbps = Math.round((delta * 8) / elapsed / 1000);
      dropped = inbound.framesDropped;
    }

    const video = this.video;
    this.onUpdate?.({
      fps,
      kbps,
      rtt: this.rtt,
      dropped,
      width: video?.videoWidth || 0,
      height: video?.videoHeight || 0,
    });
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.timer = null;
    this.pingTimer = null;
    if (this.frameCallback && this.video?.cancelVideoFrameCallback) {
      this.video.cancelVideoFrameCallback(this.frameCallback);
    }
    this.frameCallback = null;
    const channel = this.getChannel?.();
    if (this.msgListener && channel) channel.removeEventListener("message", this.msgListener);
    this.msgListener = null;
  }
}

// Live stream statistics: frame rate from the decoder, bitrate from WebRTC,
// latency from the bridge's own clock over the input channel.

import { readInboundStats } from "./rtc.js";

/**
 * One word for the HUD describing the <video> element, because "black stage"
 * has three different causes and the numbers alone cannot tell them apart:
 *
 *  - `no-source`  the element never got a MediaStream: `ontrack` did not fire.
 *  - `paused`     it has a stream and playback was refused (iOS blocks autoplay
 *                 outside a gesture), so nothing is ever drawn.
 *  - `waiting`    it is playing but the decoder has produced no frame yet.
 *  - `playing`    frames are being drawn.
 */
export function describePlayer(video) {
  if (!video) return "no-video";
  if (!video.srcObject) return "no-source";
  if (video.paused) return "paused";
  if (video.readyState < 2) return "waiting";
  if (!video.videoWidth) return "no-frames";
  return "playing";
}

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
    this.lastTotalFrames = undefined;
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
    const fps = this.frameRate(elapsed);
    this.lastSampleAt = now;

    const inbound = await readInboundStats(this.getPc?.());
    let kbps = null;
    let dropped = null;
    let bytes = null;
    // The decoder's own count. Bytes prove the transport; this proves the
    // picture, and nothing else does.
    let framesDecoded = null;
    if (inbound) {
      bytes = inbound.bytes;
      const delta = Math.max(0, inbound.bytes - this.lastBytes);
      this.lastBytes = inbound.bytes;
      kbps = Math.round((delta * 8) / elapsed / 1000);
      dropped = inbound.framesDropped;
      framesDecoded = inbound.framesDecoded;
    }

    const video = this.video;
    this.onUpdate?.({
      fps,
      kbps,
      player: describePlayer(video),
      // The page needs this to know whether media is really arriving, whatever
      // the connection-state fields say.
      bytes,
      rtt: this.rtt,
      dropped,
      framesDecoded,
      width: video?.videoWidth || 0,
      height: video?.videoHeight || 0,
    });
  }

  /**
   * Frames per second, from the best counter the browser has.
   *
   * `requestVideoFrameCallback` is the good one, but it only exists on iOS Safari
   * 15.4 and newer; below that the HUD reported 0 fps on a perfectly smooth
   * picture, which reads as "broken" and sent one user hunting through firewall
   * settings. WebKit exposes webkitDecodedFrameCount, Chromium
   * getVideoPlaybackQuality(), and both are monotonic totals.
   */
  frameRate(elapsed) {
    const video = this.video;
    if (video?.requestVideoFrameCallback) {
      const fps = Math.round(this.frames / elapsed);
      this.frames = 0;
      return fps;
    }
    const total = Number(
      video?.webkitDecodedFrameCount ??
        video?.getVideoPlaybackQuality?.()?.totalVideoFrames ??
        NaN,
    );
    if (!Number.isFinite(total)) return 0;
    const previous = this.lastTotalFrames ?? total;
    this.lastTotalFrames = total;
    return Math.max(0, Math.round((total - previous) / elapsed));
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

"use strict";

/**
 * MJPEG over a WebSocket: the picture of last resort.
 *
 * One ffmpeg process, one MJPEG stream on stdout, cut into complete JPEGs and
 * broadcast as binary WebSocket messages. It exists because "the browser is
 * receiving 15 Mbps and drawing nothing" has no client-side fix when the thing
 * refusing the stream is the browser's own H.264 depacketiser - but a JPEG on a
 * canvas does not ask that depacketiser anything.
 *
 * The encoder only runs while somebody is watching, and the whole thing is
 * capped: 720p, 30 fps, one process, frames dropped for a client that is behind
 * rather than queued forever. A compatibility path that starves the machine it
 * is meant to rescue is not a compatibility path.
 */

const { spawn } = require("node:child_process");
const { EventEmitter } = require("node:events");
const { buildMjpegArgs } = require("./capture");

const SOI = 0xffd8;
const EOI = 0xffd9;
/** Frames waiting on a slow client before we stop queueing for it. */
const MAX_BUFFERED_BYTES = 4 * 1024 * 1024;
/** How long the encoder idles after the last viewer leaves. */
const IDLE_STOP_MS = 5000;

class MjpegStream extends EventEmitter {
  constructor({ ffmpegPath, config, log }) {
    super();
    this.ffmpegPath = ffmpegPath;
    this.config = config;
    this.log = log;
    this.clients = new Set();
    this.process = null;
    this.buffer = Buffer.alloc(0);
    this.frames = 0;
    this.bytes = 0;
    this.idleTimer = null;
    this.stderr = "";
    this.lastError = null;
  }

  get running() {
    return Boolean(this.process);
  }

  /** Add a viewer. Starts ffmpeg if this is the first one. */
  attach(socket) {
    clearTimeout(this.idleTimer);
    this.idleTimer = null;
    this.clients.add(socket);
    socket.on("close", () => this.detach(socket));
    socket.on("error", () => this.detach(socket));
    if (!this.process) this.start();
    return this.stats();
  }

  detach(socket) {
    this.clients.delete(socket);
    if (this.clients.size === 0 && this.process) {
      // Give a reconnect a moment before killing ffmpeg; a phone that rotated
      // should not restart the whole capture.
      clearTimeout(this.idleTimer);
      this.idleTimer = setTimeout(() => this.stop(), IDLE_STOP_MS);
      this.idleTimer.unref?.();
    }
  }

  start() {
    const plan = buildMjpegArgs(this.config);
    this.log?.info(`compatibility picture: MJPEG ${plan.height}p${plan.fps} (${plan.sourceNote})`);
    let child;
    try {
      child = spawn(this.ffmpegPath, plan.args, { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    } catch (error) {
      this.fail(`could not start ffmpeg: ${error.message}`);
      return;
    }
    this.process = child;
    this.buffer = Buffer.alloc(0);
    this.frames = 0;
    this.bytes = 0;
    this.stderr = "";
    this.lastError = null;

    child.stdout.on("data", (chunk) => this.feed(chunk));
    child.stderr.on("data", (chunk) => {
      this.stderr = (this.stderr + String(chunk)).slice(-2000);
    });
    child.on("error", (error) => this.fail(`ffmpeg: ${error.message}`));
    child.on("exit", (code) => {
      const wasRunning = this.process === child;
      this.process = null;
      if (!wasRunning) return;
      if (this.clients.size > 0) {
        this.fail(`ffmpeg exited with code ${code}${this.stderr ? `: ${this.stderr.trim().split("\n").slice(-1)[0]}` : ""}`);
      }
    });
  }

  /** Cut the byte stream on JPEG markers and broadcast whole frames. */
  feed(chunk) {
    this.buffer = this.buffer.length ? Buffer.concat([this.buffer, chunk]) : chunk;
    for (;;) {
      const start = this.buffer.indexOf(Buffer.from([0xff, 0xd8]));
      if (start < 0) {
        // Nothing that could begin a frame: keep the tail, drop the rest.
        if (this.buffer.length > 1) this.buffer = this.buffer.subarray(this.buffer.length - 1);
        return;
      }
      const end = this.buffer.indexOf(Buffer.from([0xff, 0xd9]), start + 2);
      if (end < 0) {
        // A partial frame: keep from its start byte.
        if (start > 0) this.buffer = this.buffer.subarray(start);
        return;
      }
      const frame = this.buffer.subarray(start, end + 2);
      this.buffer = this.buffer.subarray(end + 2);
      this.broadcast(frame);
    }
  }

  broadcast(frame) {
    this.frames += 1;
    this.bytes += frame.length;
    for (const socket of this.clients) {
      if (socket.readyState !== 1) continue;
      // A client that is behind gets frames dropped, not a growing queue: the
      // point of this path is latency, and a JPEG three seconds old is worse
      // than no JPEG at all.
      if (socket.bufferedAmount > MAX_BUFFERED_BYTES) continue;
      try {
        socket.send(frame, { binary: true });
      } catch {
        /* the socket died between the check and the send */
      }
    }
    this.emit("frame", frame.length);
  }

  fail(message) {
    this.lastError = message;
    this.log?.warn(`compatibility picture failed: ${message}`);
    for (const socket of this.clients) {
      try {
        socket.send(JSON.stringify({ type: "error", message }));
      } catch {
        /* already gone */
      }
    }
    this.stop();
  }

  stats() {
    const plan = buildMjpegArgs(this.config);
    return { fps: plan.fps, height: plan.height, clients: this.clients.size, frames: this.frames, bytes: this.bytes, error: this.lastError };
  }

  stop() {
    clearTimeout(this.idleTimer);
    this.idleTimer = null;
    const child = this.process;
    this.process = null;
    this.buffer = Buffer.alloc(0);
    if (child && !child.killed) {
      try {
        child.kill("SIGKILL");
      } catch {
        /* already gone */
      }
    }
  }

  /** Close every viewer and the encoder - used when the bridge shuts down. */
  dispose() {
    for (const socket of this.clients) {
      try {
        socket.close(1001, "bridge shutting down");
      } catch {
        /* already gone */
      }
    }
    this.clients.clear();
    this.stop();
  }
}

module.exports = { MjpegStream, SOI, EOI, MAX_BUFFERED_BYTES, IDLE_STOP_MS };

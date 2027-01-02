"use strict";

const dgram = require("node:dgram");

/**
 * Receives RTP from ffmpeg on a loopback UDP port and hands the packets
 * straight to a werift MediaStreamTrack. werift rewrites SSRC / payload type /
 * timestamps on the way out, so no repacketising is needed here: the H.264 and
 * Opus payloads ffmpeg produces are already what WebRTC expects.
 */
class RtpSink {
  constructor({ track, log, label = "rtp" }) {
    this.track = track;
    this.log = log;
    this.label = label;
    this.socket = null;
    this.port = 0;
    this.packets = 0;
    this.bytes = 0;
    this.lastPacketAt = 0;
    this.startedAt = Date.now();
    this.closed = false;
    this._firstPacketResolve = null;
    this.firstPacket = new Promise((resolve) => {
      this._firstPacketResolve = resolve;
    });
  }

  listen(preferredPort = 0) {
    return new Promise((resolve, reject) => {
      const socket = dgram.createSocket({ type: "udp4", reuseAddr: true });
      this.socket = socket;

      socket.on("error", (error) => {
        this.log?.error(`${this.label} socket error: ${error.message}`);
        if (!this.port) reject(error);
      });

      socket.on("message", (message) => {
        if (this.closed) return;
        this.packets += 1;
        this.bytes += message.length;
        this.lastPacketAt = Date.now();
        if (!this.payloadType && message.length > 1) {
          this.payloadType = message[1] & 0x7f;
          this.log?.debug(`${this.label}: RTP payload type ${this.payloadType}`);
        }
        if (this._firstPacketResolve) {
          this._firstPacketResolve({ bytes: message.length, at: this.lastPacketAt });
          this._firstPacketResolve = null;
          this.log?.debug(`${this.label}: first RTP packet (${message.length} bytes)`);
        }
        try {
          this.track.writeRtp(message);
        } catch (error) {
          // A malformed packet must never take the whole session down.
          if (this.packets === 1) this.log?.error(`${this.label}: ${error.message}`);
        }
      });

      socket.bind(preferredPort, "127.0.0.1", () => {
        this.port = socket.address().port;
        this.log?.debug(`${this.label}: listening on udp/127.0.0.1:${this.port}`);
        resolve(this.port);
      });
    });
  }

  stats() {
    const seconds = Math.max(1, (Date.now() - this.startedAt) / 1000);
    return {
      packets: this.packets,
      bytes: this.bytes,
      kbps: Math.round(((this.bytes * 8) / seconds) / 1000),
      pps: Math.round(this.packets / seconds),
      lastPacketAgeMs: this.lastPacketAt ? Date.now() - this.lastPacketAt : null,
    };
  }

  close() {
    this.closed = true;
    if (this.socket) {
      try {
        this.socket.close();
      } catch {
        /* already closed */
      }
      this.socket = null;
    }
  }
}

module.exports = { RtpSink };

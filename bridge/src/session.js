"use strict";

const { spawn } = require("node:child_process");
const { RTCPeerConnection, MediaStreamTrack, useH264, useVP8, useOPUS } = require("werift");
const { RtpSink } = require("./rtp");
const { buildFfmpegArgs, describeSource, PAYLOAD_TYPES, H264_FMTP } = require("./capture");

const FIRST_PACKET_TIMEOUT_MS = 9000;
/** Media stream id advertised in the offer; the client groups both tracks under it. */
const STREAM_ID = "moonlight";
const MAX_FPS = 120;
const MAX_BITRATE_KBPS = 100000;

function clamp(value, min, max, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, number));
}

/**
 * One browser connection: its own peer connection, its own ffmpeg process and
 * its own RTP sinks. Per-session processes cost about a second of start-up but
 * give every client its own resolution / fps / bitrate and a guaranteed
 * keyframe.
 *
 * The bridge offers (it is the side that produces media, like a WHEP server);
 * the browser answers and picks up the input channel through ondatachannel.
 */
class Session {
  constructor({ config, log, ffmpeg, encoders, injector }) {
    this.baseConfig = { ...config };
    this.log = log;
    this.ffmpeg = ffmpeg;
    this.encoders = encoders;
    this.injector = injector;
    this.pc = null;
    this.videoTrack = null;
    this.audioTrack = null;
    this.videoSink = null;
    this.audioSink = null;
    this.ffmpegChild = null;
    this.ffmpegLog = [];
    this.closed = false;
    this.startedAt = 0;
    this.info = null;
    this.channel = null;
    this.ready = false;
    this.localCandidates = [];
    this.iceState = "new";
    this.iceLite = true;
  }

  /**
   * Wait for ICE gathering to finish (or give up), so the offer carries every
   * candidate it is going to have.
   *
   * There is no trickle in this protocol: the SDP goes out once and the browser
   * never receives another candidate. Reading `localDescription` while gathering
   * is still running therefore ships a half-empty offer, and the browser has
   * nothing to send its connectivity checks to - it sits in "connecting" until
   * the user gives up. Current ffmpeg/werift builds gather host candidates
   * synchronously, but STUN lookups do not, so this is not a race worth leaving
   * open.
   */
  async waitForGathering(timeoutMs = 2500) {
    if (!this.pc || this.pc.iceGatheringState === "complete") return true;
    return new Promise((resolve) => {
      let settled = false;
      const finish = (complete) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try {
          subscription?.unSubscribe?.();
        } catch {
          /* already gone */
        }
        resolve(complete);
      };
      const timer = setTimeout(() => finish(false), timeoutMs);
      let subscription = null;
      try {
        subscription = this.pc.iceGatheringStateChange.subscribe((state) => {
          if (state === "complete") finish(true);
        });
      } catch {
        finish(false);
        return;
      }
      // The state may have completed between the check above and subscribing.
      if (this.pc.iceGatheringState === "complete") finish(true);
    });
  }

  mergeConfig(overrides = {}) {
    const merged = { ...this.baseConfig };
    if (overrides && typeof overrides === "object") {
      if (overrides.fps !== undefined) merged.fps = clamp(overrides.fps, 5, MAX_FPS, merged.fps);
      if (overrides.bitrateKbps !== undefined) merged.bitrateKbps = clamp(overrides.bitrateKbps, 500, MAX_BITRATE_KBPS, merged.bitrateKbps);
      if (overrides.width !== undefined) merged.width = clamp(overrides.width, 320, 7680, merged.width);
      if (overrides.height !== undefined) merged.height = clamp(overrides.height, 200, 4320, merged.height);
      if (overrides.audio !== undefined) merged.audio = Boolean(overrides.audio);
      if (overrides.codec && ["h264", "vp8"].includes(String(overrides.codec))) merged.codec = String(overrides.codec);
      if (overrides.source && ["screen", "demo"].includes(String(overrides.source))) merged.source = String(overrides.source);
    }
    return merged;
  }

  codecConfig(config) {
    if (config.codec === "vp8") {
      return { video: useVP8({ payloadType: PAYLOAD_TYPES.video }), audio: useOPUS({ payloadType: PAYLOAD_TYPES.audio }), mime: "video/VP8" };
    }
    return {
      video: useH264({ payloadType: PAYLOAD_TYPES.video, parameters: H264_FMTP }),
      audio: useOPUS({ payloadType: PAYLOAD_TYPES.audio }),
      mime: "video/H264",
    };
  }

  /**
   * Spawn capture, build the peer connection and return the offer the browser
   * must answer.
   */
  async start(overrides = {}) {
    const config = this.mergeConfig(overrides);
    this.config = config;
    const codecs = this.codecConfig(config);

    const iceServers = (config.stun || []).map((urls) => ({ urls }));
    // ICE-lite by default: the bridge is a one-way media server, so it has no
    // reason to run connectivity checks of its own. Lite means the *browser*
    // drives ICE toward candidates the bridge publishes - real host addresses it
    // gathered itself. That is the whole point:
    //
    //  * Safari (and Chrome) replace host candidates with opaque mDNS names
    //    ("a1b2-....local") when the page has no camera/mic permission. A
    //    receiving-only client never asks for one, so a full-ICE bridge must
    //    resolve those names over multicast DNS - across Tailscale that cannot
    //    work at all, and on a LAN it is blocked by Windows Firewall on most
    //    machines. With lite, the bridge never needs to reach the phone first.
    //  * It also means the media path survives the phone being on a network the
    //    bridge cannot initiate into (mobile data, CGNAT, a different VLAN).
    //
    // The cost is that the *browser* must be able to reach the bridge, which is
    // why the installer and `doctor --fix` open UDP for node.exe as well as
    // TCP 8770. `--no-ice-lite` falls back to the full agent.
    this.iceLite = config.iceLite !== false;
    this.pc = new RTCPeerConnection({
      codecs: { video: [codecs.video], audio: config.audio ? [codecs.audio] : [] },
      // STUN lets a browser outside this LAN discover the public side of the
      // video path; without it, internet play only works with port forwarding.
      iceServers,
      iceAdditionalHostAddresses: config.iceHosts || undefined,
      iceLite: this.iceLite,
      // One transport for the video track and the input data channel, which is
      // what every browser offers and answers with. Without it werift builds a
      // separate ICE + DTLS session per m-line: two ufrags, two candidate sets,
      // two handshakes - for a client that sends `bundlePolicy: "max-bundle"`,
      // that is a second way for the media path to fail.
      bundlePolicy: "max-bundle",
    });

    // Every candidate the bridge offers, kept for `--verbose` output and the
    // client's diagnostics. Without these a failed media path is invisible.
    try {
      this.pc.onIceCandidate.subscribe((candidate) => {
        if (!candidate) return;
        const line = String(candidate.candidate || "").trim();
        if (!line) return;
        this.localCandidates.push(line);
        this.log?.debug(`candidate: ${line}`);
      });
    } catch (error) {
      this.log?.debug(`could not watch candidates: ${error.message}`);
    }

    this.pc.connectionStateChange.subscribe((state) => {
      this.log?.info(`peer state: ${state}`);
      if (state === "failed") this.stop("peer failed");
      if (state === "connected") this.startedAt = Date.now();
    });
    try {
      this.pc.iceConnectionStateChange.subscribe((state) => {
        this.iceState = state;
        if (state !== "connected" && state !== "completed") this.log?.debug(`ice state: ${state}`);
      });
    } catch {
      /* older builds expose connectionState only */
    }

    // The sender's stream id is what puts `a=msid:<stream> <track>` in the offer.
    // Without it the m-line advertises a bare SSRC, and Safari - unlike Chrome -
    // does not raise `ontrack` for a track that belongs to no stream: the
    // session looks connected with a black stage and nothing to go on.
    this.videoTrack = new MediaStreamTrack({ kind: "video" });
    this.videoTrack.codec = codecs.video;
    this.videoTransceiver = this.pc.addTransceiver(this.videoTrack, { direction: "sendonly" });
    this.videoTransceiver.sender.streamIds = [STREAM_ID];

    if (config.audio) {
      this.audioTrack = new MediaStreamTrack({ kind: "audio" });
      this.audioTrack.codec = codecs.audio;
      this.audioTransceiver = this.pc.addTransceiver(this.audioTrack, { direction: "sendonly" });
      this.audioTransceiver.sender.streamIds = [STREAM_ID];
    }

    this.channel = this.pc.createDataChannel("input", { ordered: true });
    this.attachChannel(this.channel);

    this.videoSink = new RtpSink({ track: this.videoTrack, log: this.log, label: "video" });
    await this.videoSink.listen(0);
    if (this.audioTrack) {
      this.audioSink = new RtpSink({ track: this.audioTrack, log: this.log, label: "audio" });
      await this.audioSink.listen(0);
    }

    const payloadTypes = { video: codecs.video.payloadType, audio: codecs.audio.payloadType };

    let plan = buildFfmpegArgs(config, {
      encoders: this.encoders,
      videoPort: this.videoSink.port,
      audioPort: this.audioSink ? this.audioSink.port : 0,
      log: this.log,
      payloadTypes,
    });

    this.info = {
      source: describeSource(config),
      codec: plan.codec,
      mime: codecs.mime,
      encoder: plan.encoder,
      sourceNote: plan.sourceNote,
      audioNote: plan.audioNote,
      width: config.width,
      height: config.height,
      fps: config.fps,
      bitrateKbps: config.bitrateKbps,
      audio: Boolean(this.audioSink),
    };

    let started = await this.tryStart(plan);
    if (!started.ok && !String(plan.encoder).startsWith("lib")) {
      // A hardware encoder that cannot open is the most common first-run
      // surprise (no NVENC, no /dev/dri). Fall back once to software rather
      // than failing the session.
      this.log?.warn(`${plan.encoder} did not start (${started.reason}); retrying with software encoding`);
      plan = buildFfmpegArgs(config, {
        encoders: this.encoders,
        videoPort: this.videoSink.port,
        audioPort: this.audioSink ? this.audioSink.port : 0,
        log: this.log,
        payloadTypes,
        forceEncoder: config.codec === "vp8" ? "libvpx" : "libx264",
      });
      this.info.encoder = plan.encoder;
      started = await this.tryStart(plan);
    }
    if (!started.ok) {
      throw new Error(`${started.reason}. ${this.ffmpegLog.slice(-2).join(" | ")}`);
    }
    if (started.timedOut) {
      this.log?.warn(`No video packets after ${FIRST_PACKET_TIMEOUT_MS} ms; answering anyway so the browser can report its own error`);
    }

    await this.pc.setLocalDescription(await this.pc.createOffer());
    const gathered = await this.waitForGathering();
    const sdp = this.pc.localDescription.sdp;
    const candidateLines = sdp.match(/^a=candidate:/gm) || [];
    this.log?.info(`Offer ready: ${this.info.encoder} ${config.width}x${config.height}@${config.fps} ${config.bitrateKbps} kbps (${plan.sourceNote})`);
    this.log?.info(`ICE: ${this.iceLite ? "lite (browser checks)" : "full"} · ${candidateLines.length} candidate(s)${gathered ? "" : " · gathering timed out"}`);
    if (!candidateLines.length) {
      this.log?.warn("the offer carries no ICE candidates - the browser has nowhere to send its checks");
    }
    for (const line of candidateLines.slice(0, 6)) this.log?.debug(line.trim());
    return { sdp, info: this.info };
  }

  async acceptAnswer(sdp) {
    if (!this.pc) throw new Error("Session has not started");
    await this.pc.setRemoteDescription({ type: "answer", sdp });
    this.ready = true;
    this.startedAt = Date.now();
    this.log?.info("Browser answered; streaming");
  }

  /** Spawn ffmpeg and wait until either media flows or the process dies. */
  async tryStart(plan) {
    this.startFfmpeg(plan.args);
    const outcome = await Promise.race([
      this.videoSink.firstPacket.then(() => ({ ok: true })),
      new Promise((resolve) => setTimeout(() => resolve({ ok: true, timedOut: true }), FIRST_PACKET_TIMEOUT_MS)),
      this.ffmpegExitPromise.then((code) => ({ ok: false, reason: `ffmpeg exited with code ${code}` })),
    ]);
    if (!outcome.ok && this.ffmpegChild) {
      try {
        this.ffmpegChild.kill("SIGKILL");
      } catch {
        /* already gone */
      }
      this.ffmpegChild = null;
    }
    return outcome;
  }

  startFfmpeg(args) {
    this.ffmpegLog = [];
    this.ffmpegExitPromise = new Promise((resolve) => {
      const child = spawn(this.ffmpeg, args, { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
      this.ffmpegChild = child;
      const collect = (chunk) => {
        for (const line of String(chunk).split("\n")) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          this.ffmpegLog.push(trimmed);
          if (this.ffmpegLog.length > 60) this.ffmpegLog.shift();
          this.log?.debug(`ffmpeg: ${trimmed}`);
        }
      };
      child.stdout.on("data", collect);
      child.stderr.on("data", collect);
      child.on("error", (error) => {
        this.log?.error(`ffmpeg failed to start: ${error.message}`);
        resolve(-1);
      });
      child.on("exit", (code, signal) => {
        if (!this.closed && this.ready) {
          this.log?.warn(`ffmpeg exited (${signal ? `signal ${signal}` : `code ${code}`})`);
        }
        resolve(code ?? -1);
      });
    });
    this.log?.debug(`ffmpeg ${args.join(" ")}`);
  }

  attachChannel(channel) {
    this.channel = channel;
    channel.onMessage.subscribe((message) => this.handleInput(message));
    channel.onClose?.subscribe?.(() => this.log?.debug("input channel closed"));
    channel.onOpen?.subscribe?.(() => this.log?.info("input channel open"));
  }

  handleInput(raw) {
    let message;
    try {
      message = JSON.parse(String(raw));
    } catch {
      return;
    }
    switch (message.t) {
      case "ping":
        this.send({ t: "pong", ts: message.ts });
        break;
      case "key":
        this.injector.key(message.code, Boolean(message.down));
        break;
      case "mouse":
        this.injector.mouseMove(message.dx, message.dy);
        break;
      case "btn":
        this.injector.mouseButton(message.button, Boolean(message.down));
        break;
      case "wheel":
        this.injector.wheel(message.dx || 0, message.dy || 0);
        break;
      case "pad":
        // Gamepad passthrough needs a virtual device (ViGEm on Windows,
        // uinput on Linux). Until then the client maps pad buttons to keys.
        break;
      default:
        break;
    }
  }

  send(payload) {
    try {
      if (this.channel && this.channel.readyState === "open") this.channel.send(JSON.stringify(payload));
    } catch (error) {
      this.log?.debug(`channel send failed: ${error.message}`);
    }
  }

  stats() {
    return {
      connection: this.pc ? this.pc.connectionState : "closed",
      ice: this.pc ? this.iceState : "closed",
      iceLite: this.iceLite,
      candidates: this.localCandidates.length,
      uptimeMs: this.startedAt ? Date.now() - this.startedAt : 0,
      video: this.videoSink ? this.videoSink.stats() : null,
      audio: this.audioSink ? this.audioSink.stats() : null,
    };
  }

  stop(reason) {
    if (this.closed) return;
    this.closed = true;
    this.log?.info(`Session closed${reason ? ` (${reason})` : ""}`);
    if (this.videoSink) this.videoSink.close();
    if (this.audioSink) this.audioSink.close();
    if (this.ffmpegChild) {
      try {
        this.ffmpegChild.kill("SIGKILL");
      } catch {
        /* already gone */
      }
      this.ffmpegChild = null;
    }
    if (this.pc) {
      try {
        this.pc.close();
      } catch {
        /* already closed */
      }
      this.pc = null;
    }
  }
}

module.exports = { Session };

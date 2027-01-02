"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

/** Payload types we advertise to the browser; ffmpeg is told to use the same. */
const PAYLOAD_TYPES = { video: 96, audio: 111 };

/** H.264 answer parameters. Level asymmetry lets the browser accept a level
 *  other than the one it offered, which is how we send 4.2 stream data to a
 *  client that proposed 3.1. Constrained baseline keeps every decoder happy. */
const H264_FMTP = "profile-level-id=42e02a;packetization-mode=1;level-asymmetry-allowed=1";

const HW_ENCODERS = {
  // vaapi is deliberately absent: it is advertised by nearly every Linux
  // ffmpeg build but needs a real /dev/dri device, so it is opt-in only.
  h264: ["h264_nvenc", "h264_qsv", "h264_amf", "h264_videotoolbox"],
  hevc: ["hevc_nvenc", "hevc_qsv", "hevc_amf", "hevc_videotoolbox"],
  vp8: [],
};

/** Per-encoder low latency flags. Anything missing falls back to the
 *  software encoder settings below, which are deliberately boring. */
/**
 * H.264 output profile, spelled the same way H264_FMTP spells it.
 *
 * The offer advertises `profile-level-id=42e02a` - Constrained Baseline, level
 * 4.2 - and libx264 was the only encoder told to produce that. NVENC defaults to
 * High, so on a machine where hardware encoding works the browser is handed a
 * bitstream that does not match the description it accepted the track on. Chrome
 * shrugs; WebKit is entitled not to, and a decoder that refuses the SPS leaves a
 * black stage with the bitrate still climbing in the HUD.
 */
const H264_PROFILE_ARGS = ["-profile:v", "baseline", "-level:v", "4.2"];

const ENCODER_FLAGS = {
  h264_nvenc: (b) => ["-preset", "p1", "-tune", "ull", "-rc", "cbr", "-zerolatency", "1", ...H264_PROFILE_ARGS, "-b:v", `${b}k`, "-maxrate", `${b}k`, "-bufsize", `${b}k`],
  h264_qsv: (b) => ["-preset", "veryfast", "-look_ahead", "0", ...H264_PROFILE_ARGS, "-b:v", `${b}k`, "-maxrate", `${b}k`, "-bufsize", `${b}k`],
  h264_amf: (b) => ["-quality", "speed", "-rc", "cbr", ...H264_PROFILE_ARGS, "-b:v", `${b}k`, "-maxrate", `${b}k`, "-bufsize", `${b}k`],
  h264_videotoolbox: (b) => ["-realtime", "1", ...H264_PROFILE_ARGS, "-b:v", `${b}k`, "-maxrate", `${b}k`, "-bufsize", `${b}k`],
  h264_vaapi: (b) => ["-vaapi_device", "/dev/dri/renderD128", ...H264_PROFILE_ARGS, "-b:v", `${b}k`, "-maxrate", `${b}k`, "-bufsize", `${b}k`],
  hevc_nvenc: (b) => ["-preset", "p1", "-tune", "ull", "-rc", "cbr", "-b:v", `${b}k`, "-maxrate", `${b}k`, "-bufsize", `${b}k`],
  hevc_qsv: (b) => ["-preset", "veryfast", "-b:v", `${b}k`, "-maxrate", `${b}k`, "-bufsize", `${b}k`],
  libx264: (b) => ["-preset", "ultrafast", "-tune", "zerolatency", "-profile:v", "baseline", "-level", "4.2", "-b:v", `${b}k`, "-maxrate", `${b}k`, "-bufsize", `${b}k`],
  libx265: (b) => ["-preset", "ultrafast", "-tune", "zerolatency", "-b:v", `${b}k`, "-maxrate", `${b}k`, "-bufsize", `${b}k`],
  libvpx: (b) => ["-deadline", "realtime", "-cpu-used", "8", "-lag-in-frames", "0", "-error-resilient", "1", "-b:v", `${b}k`],
};

/**
 * Plainest flags that still encode with this encoder.
 *
 * The tuned sets below are the ones worth having (low latency, CBR, no B-frames
 * for NVENC), but a driver or build can reject one option - "unsupported param
 * (12)", an unknown preset - and take the whole hardware path down with it. The
 * probe walks the tuned set first, then these.
 */
const SIMPLE_ENCODER_FLAGS = {
  h264_nvenc: (b) => ["-preset", "p4", ...H264_PROFILE_ARGS, "-b:v", `${b}k`],
  hevc_nvenc: (b) => ["-preset", "p4", "-b:v", `${b}k`],
  h264_qsv: (b) => [...H264_PROFILE_ARGS, "-b:v", `${b}k`],
  hevc_qsv: (b) => ["-b:v", `${b}k`],
  h264_amf: (b) => [...H264_PROFILE_ARGS, "-b:v", `${b}k`],
  hevc_amf: (b) => ["-b:v", `${b}k`],
  h264_videotoolbox: (b) => [...H264_PROFILE_ARGS, "-b:v", `${b}k`],
  h264_vaapi: (b) => ["-vaapi_device", "/dev/dri/renderD128", ...H264_PROFILE_ARGS, "-b:v", `${b}k`],
};

/** Flag sets to try for an encoder, best first. Software encoders have one. */
function encoderFlagLadder(encoder) {
  const tuned = ENCODER_FLAGS[encoder];
  const simple = SIMPLE_ENCODER_FLAGS[encoder];
  const ladder = [];
  if (tuned) ladder.push(tuned);
  if (simple) ladder.push(simple);
  if (!ladder.length) ladder.push(ENCODER_FLAGS.libx264);
  return ladder;
}

/** Resolve an ffmpeg binary: explicit flag, bundled npm build, then PATH. */
function resolveFfmpeg(config = {}, log) {
  const candidates = [];
  if (config.ffmpegPath) candidates.push(config.ffmpegPath);
  try {
    // Optional dependency: ships a static build per platform as an npm package.
    candidates.push(require("@ffmpeg-installer/ffmpeg").path);
  } catch {
    /* not installed - fine, fall through to PATH */
  }
  if (process.env.FFMPEG_PATH) candidates.push(process.env.FFMPEG_PATH);
  candidates.push("ffmpeg");

  for (const candidate of candidates) {
    if (!candidate) continue;
    if (candidate !== "ffmpeg" && !fs.existsSync(candidate)) continue;
    try {
      const version = execFileSync(candidate, ["-hide_banner", "-version"], { encoding: "utf8", timeout: 8000 });
      const match = /ffmpeg version (\S+)/.exec(version);
      log?.debug(`ffmpeg: ${candidate} (${match ? match[1] : "unknown version"})`);
      return { path: candidate, version: match ? match[1] : "unknown" };
    } catch {
      log?.debug(`ffmpeg candidate rejected: ${candidate}`);
    }
  }
  return null;
}

/** Which encoders does this ffmpeg actually have compiled in? */
/**
 * Names from `ffmpeg -encoders`.
 *
 * The capability column is not a fixed width and never was for long: it was six
 * characters for years (" V....D libx264") and is wider in current builds. A
 * fixed-width match missed every real row and captured the legend instead
 * (" A..... = Audio" -> "="), which is how a GTX 1660 Ti ended up on libx264:
 * `chooseEncoder` asked whether h264_nvenc was available, was told no, and
 * quietly picked software.
 */
function parseEncoderList(text) {
  const names = new Set();
  for (const line of String(text).split(/\r?\n/)) {
    const parts = line.trim().split(/\s+/);
    if (parts.length < 2) continue;
    // A capability token ("V....D", "V....D.", "A.....") - never an encoder name.
    if (!/^[VASDTXFBW.]{4,12}$/.test(parts[0])) continue;
    if (!/[VAS]/.test(parts[0])) continue;
    const name = parts[1];
    if (name && name !== "=" && !/^\.+$/.test(name)) names.add(name);
  }
  return names;
}

function probeEncoders(ffmpegPath) {
  try {
    const out = execFileSync(ffmpegPath, ["-hide_banner", "-encoders"], { encoding: "utf8", timeout: 10000 });
    return parseEncoderList(out);
  } catch {
    return new Set();
  }
}

const SCREEN_INPUTS = {
  win32: (config) => ({
    args: ["-f", "gdigrab", "-framerate", String(config.fps), "-draw_mouse", "1", "-i", config.windowTitle ? `title=${config.windowTitle}` : "desktop"],
    note: config.windowTitle ? `window "${config.windowTitle}"` : "desktop",
  }),
  darwin: (config) => ({
    args: ["-f", "avfoundation", "-framerate", String(config.fps), "-capture_cursor", "1", "-i", `${config.avIndex}:none`],
    note: `avfoundation screen ${config.avIndex}`,
  }),
  linux: (config) => ({
    args: [
      "-f",
      "x11grab",
      "-framerate",
      String(config.fps),
      "-draw_mouse",
      "1",
      "-video_size",
      `${config.width}x${config.height}`,
      "-i",
      config.display || process.env.DISPLAY || ":0.0",
    ],
    note: `X display ${config.display || process.env.DISPLAY || ":0.0"}`,
  }),
};

const AUDIO_INPUTS = {
  win32: () => ({ args: ["-f", "dshow", "-i", "audio=virtual-audio-capturer"], note: "virtual-audio-capturer" }),
  darwin: () => ({ args: ["-f", "avfoundation", "-i", `:${process.env.MW_AUDIO_INDEX || "0"}`], note: "default input" }),
  linux: () => ({ args: ["-f", "pulse", "-i", process.env.MW_AUDIO_DEVICE || "default"], note: "pulse default" }),
};

function videoInputArgs(config) {
  if (config.source === "demo") {
    return {
      args: ["-re", "-f", "lavfi", "-i", `testsrc2=size=${config.width}x${config.height}:rate=${config.fps}`],
      note: "test pattern",
    };
  }
  const builder = SCREEN_INPUTS[process.platform] || SCREEN_INPUTS.linux;
  return builder(config);
}

function audioInputArgs(config) {
  if (!config.audio) return null;
  if (config.source === "demo") {
    return { args: ["-re", "-f", "lavfi", "-i", "sine=frequency=320:sample_rate=48000"], note: "test tone" };
  }
  const builder = AUDIO_INPUTS[process.platform];
  return builder ? builder(config) : null;
}

function chooseEncoder(config, available) {
  const family = config.codec === "hevc" ? "hevc" : config.codec === "vp8" ? "vp8" : "h264";
  const explicit = config.encoder && config.encoder !== "auto" ? String(config.encoder) : null;
  if (explicit) {
    // An explicit name wins even when the compiled list is empty or unparsable:
    // it comes from the preflight, which proved the encoder by running it. If it
    // then fails to start, the session falls back to software once and logs why.
    const alias = { nvenc: "h264_nvenc", qsv: "h264_qsv", amf: "h264_amf", videotoolbox: "h264_videotoolbox", vaapi: "h264_vaapi", x264: "libx264", x265: "libx265" };
    const mapped = alias[explicit.toLowerCase()] || explicit;
    if (available.has(mapped) || !available.size) return mapped;
    if (ENCODER_FLAGS[mapped]) return mapped;
  }
  for (const encoder of HW_ENCODERS[family] || []) {
    if (available.has(encoder)) return encoder;
  }
  if (family === "hevc") return available.has("libx265") ? "libx265" : "libx264";
  if (family === "vp8") return "libvpx";
  return "libx264";
}

/**
 * Build the full ffmpeg command line: one video and (optionally) one audio
 * RTP output, each written to 127.0.0.1 so only this process can read them.
 */
function buildFfmpegArgs(config, { encoders, videoPort, audioPort, log, forceEncoder, payloadTypes }) {
  const pt = { ...PAYLOAD_TYPES, ...(payloadTypes || {}) };
  const encoder = forceEncoder || chooseEncoder(config, encoders);
  // A flag set that the preflight saw working beats one that merely exists:
  // some drivers accept the simple form and reject the tuned one.
  const proven = Array.isArray(config.encoderFlags) && !forceEncoder && encoder === config.encoder;
  const flags = proven ? () => config.encoderFlags : ENCODER_FLAGS[encoder] || ENCODER_FLAGS.libx264;
  const input = videoInputArgs(config);
  const audio = audioInputArgs(config);

  const args = ["-hide_banner", "-loglevel", "warning", "-nostdin", "-fflags", "nobuffer", "-flags", "low_delay"];
  args.push(...input.args);
  if (audio) args.push(...audio.args);

  if (encoder === "h264_vaapi") args.push("-vf", "format=nv12,hwupload");
  else if (encoder !== "libvpx") args.push("-pix_fmt", "yuv420p");

  args.push("-c:v", encoder, ...flags(config.bitrateKbps));
  args.push("-g", String(Math.max(1, config.fps)), "-bf", "0", "-force_key_frames", `expr:gte(t,n_forced*${Math.max(1, Math.round(config.fps))})`);
  if (config.codec === "hevc") args.push("-tag:v", "hev1");

  // The audio input must not be mapped into the video output as well.
  args.push("-an");
  // SPS/PPS in band on every keyframe. Without it the parameter sets go out once,
  // at the very start of the process: a decoder that attaches a moment later - or
  // one that discards the first packets while its transport settles - waits for a
  // keyframe it can actually parse, and never gets one. Safari is the strict one.
  if (config.codec !== "vp8" && encoder !== "libvpx") args.push("-bsf:v", "dump_extra=freq=keyframe");
  args.push("-f", "rtp", "-payload_type", String(pt.video), `rtp://127.0.0.1:${videoPort}?pkt_size=1200`);

  if (audio) {
    args.push(
      "-map",
      "1:a",
      "-vn",
      "-c:a",
      "libopus",
      "-b:a",
      "128k",
      "-application",
      "lowdelay",
      "-frame_duration",
      "10",
      "-ar",
      "48000",
      "-ac",
      "2",
      "-f",
      "rtp",
      "-payload_type",
      String(pt.audio),
      `rtp://127.0.0.1:${audioPort}?pkt_size=1200`,
    );
  }

  return {
    args,
    encoder,
    sourceNote: input.note,
    audioNote: audio ? audio.note : null,
    codec: config.codec === "hevc" ? "hevc" : config.codec === "vp8" ? "vp8" : "h264",
  };
}

/** What the client is told about a session before it renders anything. */
function describeSource(config) {
  if (config.source === "demo") return { id: "demo", label: "Test pattern", kind: "synthetic" };
  const hostname = require("node:os").hostname();
  return {
    id: "screen",
    label: config.windowTitle ? `${config.windowTitle} (window)` : `${hostname} — desktop`,
    kind: "screen",
  };
}

/**
 * The compatibility picture: MJPEG straight to a pipe.
 *
 * Every WebRTC video path in this project depends on the browser's H.264
 * depacketiser and decoder accepting what werift puts on the wire. When one
 * refuses - Safari did, for two releases, while happily taking 15 Mbps - there
 * is no error to read and no frame to show. MJPEG bypasses all of it: each
 * frame is a complete JPEG, drawn onto a canvas, and Safari's image decoder has
 * never refused a JPEG.
 *
 * Deliberately modest: 30 fps and at most 720p. This is the picture of last
 * resort, and a phone that could not decode H.264 is not a phone to hand 1080p
 * JPEGs to at full tilt.
 */
function buildMjpegArgs(config) {
  const input = videoInputArgs(config);
  const fps = Math.max(5, Math.min(30, Number(config.fps) || 30));
  const height = Math.max(240, Math.min(720, Number(config.height) || 720));
  return {
    args: [
      "-hide_banner",
      "-loglevel", "error",
      "-nostdin",
      ...input.args,
      "-an",
      "-pix_fmt", "yuv420p",
      "-vf", `scale=-2:${height}`,
      "-r", String(fps),
      "-c:v", "mjpeg",
      "-q:v", "7",
      "-f", "mjpeg",
      "pipe:1",
    ],
    sourceNote: input.note,
    fps,
    height,
  };
}

function ffmpegBinName() {
  return process.platform === "win32" ? "ffmpeg.exe" : "ffmpeg";
}

module.exports = {
  PAYLOAD_TYPES,
  H264_FMTP,
  HW_ENCODERS,
  ENCODER_FLAGS,
  SIMPLE_ENCODER_FLAGS,
  encoderFlagLadder,
  parseEncoderList,
  resolveFfmpeg,
  probeEncoders,
  buildFfmpegArgs,
  buildMjpegArgs,
  chooseEncoder,
  describeSource,
  ffmpegBinName,
  ffmpegDocsPath: () => path.join(__dirname, "..", "README.md"),
};

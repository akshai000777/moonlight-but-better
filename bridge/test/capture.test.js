"use strict";

/**
 * The ffmpeg command line, without running ffmpeg.
 *
 * `stream.test.js` can only exercise libx264 - the CI box has no GPU - so the
 * hardware encoders' flags are covered here instead. They are worth covering:
 * the SDP advertises `profile-level-id=42e02a` (Constrained Baseline, level 4.2)
 * and NVENC defaults to High, so a hardware session used to hand WebKit a
 * bitstream that did not match the description it accepted the track on.
 */

const assert = require("node:assert");
const { buildFfmpegArgs, ENCODER_FLAGS, encoderFlagLadder, parseEncoderList, chooseEncoder } = require("../src/capture");

const BASE = { width: 1920, height: 1080, fps: 60, bitrateKbps: 20000, source: "demo", audio: false, codec: "h264" };

function plan(encoder, overrides = {}) {
  return buildFfmpegArgs({ ...BASE, ...overrides }, {
    encoders: new Set(),
    videoPort: 5000,
    audioPort: 0,
    forceEncoder: encoder,
    payloadTypes: { video: 96, audio: 111 },
  }).args.join(" ");
}

const checks = [];
function check(name, condition, detail = "") {
  checks.push({ name, ok: Boolean(condition), detail });
}

// Every H.264 encoder must emit what the offer promised.
for (const encoder of ["h264_nvenc", "h264_qsv", "h264_amf", "h264_videotoolbox", "h264_vaapi", "libx264"]) {
  const args = plan(encoder);
  check(`${encoder}: constrained baseline`, /-profile:v baseline/.test(args), args.slice(0, 160));
  // libx264 spells it `-level 4.2`, the hardware encoders `-level:v 4.2`.
  check(`${encoder}: level 4.2`, /-level(:v)? 4\.2/.test(args), args.slice(0, 160));
}

// The plain fallback set keeps the profile too, or a probe ladder "fix" would
// silently reintroduce the mismatch.
for (const [encoder, ladder] of Object.entries({ h264_nvenc: encoderFlagLadder("h264_nvenc") })) {
  const simple = ladder[ladder.length - 1](20000).join(" ");
  check(`${encoder}: the fallback flags keep the profile`, /-profile:v baseline/.test(simple), simple);
}

// Parameter sets on every keyframe, so a viewer joining mid-GOP can decode.
check("SPS/PPS repeat with each keyframe", /-bsf:v dump_extra=freq=keyframe/.test(plan("libx264")));
check("...for hardware encoders too", /-bsf:v dump_extra=freq=keyframe/.test(plan("h264_nvenc")));
check("VP8 gets no H.264 bitstream filter", !/dump_extra/.test(plan("libvpx", { codec: "vp8" })));
check("keyframes at the frame rate", /-g 60/.test(plan("libx264")));
check("no B-frames", /-bf 0/.test(plan("libx264")));

// The parser that decides whether hardware is available at all.
{
  const listing = [
    "Encoders:",
    " V..... = Video",
    " A..... = Audio",
    " ------",
    " V....D. h264_nvenc   NVIDIA NVENC H.264 encoder (codec h264)",
    " V....D libx264       libx264 H.264 (codec h264)",
  ].join("\n");
  const names = parseEncoderList(listing);
  check("the legend is not an encoder", !names.has("=") && !names.has("Video"));
  check("a wide capability column still parses", names.has("h264_nvenc"), [...names].join(","));
  check("a six-character column still parses", names.has("libx264"));
}

// An explicit encoder survives an unhelpful `-encoders` listing: the preflight
// proved it by running it, which beats a list.
check("an explicit hardware encoder is honoured", chooseEncoder({ encoder: "h264_nvenc" }, new Set()) === "h264_nvenc");
check("the short alias still works", chooseEncoder({ encoder: "nvenc" }, new Set()) === "h264_nvenc");
check("auto with an empty list falls back to software", chooseEncoder({ encoder: "auto" }, new Set()) === "libx264");
check("auto prefers hardware when listed", chooseEncoder({ encoder: "auto" }, new Set(["h264_nvenc", "libx264"])) === "h264_nvenc");

const failed = checks.filter((entry) => !entry.ok);
if (failed.length) {
  process.stderr.write(`\n${failed.map((entry) => `  FAIL  ${entry.name}${entry.detail ? `  (${entry.detail})` : ""}`).join("\n")}\n\n${checks.length - failed.length}/${checks.length} capture checks passed\n`);
  process.exit(1);
}
process.stdout.write(`\n${checks.length}/${checks.length} capture checks passed\n`);

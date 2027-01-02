// The HUD's frame counter. Run: node web/test/stats.test.mjs
//
// `requestVideoFrameCallback` only exists on iOS Safari 15.4+, and the counter
// used to be built on it alone - so an older iPhone showed "FPS 0" under a
// perfectly smooth picture, which reads as "the stream is broken".
//
// No DOM here: StatsMonitor touches the video element through four members, so
// a plain object is enough.

import { StatsMonitor, describePlayer } from "../assets/js/stats.js";

let passed = 0;
const failures = [];
function check(name, condition, detail = "") {
  if (condition) {
    passed += 1;
    return;
  }
  failures.push(`${name}${detail ? ` (${detail})` : ""}`);
}

/** Sample twice, one simulated second apart, and return the reported fps. */
async function measure(video, firstFrames, secondFrames) {
  const updates = [];
  const monitor = new StatsMonitor({
    video,
    getPc: () => null,
    getChannel: () => null,
    onUpdate: (values) => updates.push(values),
  });
  video.webkitDecodedFrameCount = firstFrames;
  video.getVideoPlaybackQuality = () => ({ totalVideoFrames: firstFrames });
  await monitor.sample();
  // Pretend a second passed.
  monitor.lastSampleAt -= 1000;
  video.webkitDecodedFrameCount = secondFrames;
  video.getVideoPlaybackQuality = () => ({ totalVideoFrames: secondFrames });
  await monitor.sample();
  monitor.stop();
  return updates.at(-1)?.fps;
}

// WebKit without requestVideoFrameCallback: webkitDecodedFrameCount is the counter.
{
  const video = { videoWidth: 1920, videoHeight: 1080 };
  const fps = await measure(video, 1000, 1060);
  check("WebKit's decoded-frame counter is used when rVFC is missing", fps === 60, String(fps));
}

// Chromium's getVideoPlaybackQuality is the next fallback.
{
  const video = { videoWidth: 1280, videoHeight: 720 };
  const fps = await measure(video, 0, 30);
  check("getVideoPlaybackQuality is used when WebKit's counter is absent", fps === 30, String(fps));
}

// A stale counter (paused video) must read 0, not a negative or a spike.
{
  const video = {};
  const fps = await measure(video, 500, 500);
  check("a stalled counter reads 0", fps === 0, String(fps));
}

// No usable counter at all: report 0 rather than NaN in the HUD.
{
  const video = {};
  const updates = [];
  const monitor = new StatsMonitor({ video, getPc: () => null, getChannel: () => null, onUpdate: (v) => updates.push(v) });
  await monitor.sample();
  monitor.stop();
  check("a browser with no counter reports a number", Number.isFinite(updates.at(-1)?.fps), String(updates.at(-1)?.fps));
}

// With rVFC present the callback path is still the one used.
{
  let callbacks = 0;
  const video = {
    videoWidth: 640,
    videoHeight: 360,
    requestVideoFrameCallback: () => {
      callbacks += 1;
      return 1;
    },
    cancelVideoFrameCallback: () => {},
  };
  const updates = [];
  const monitor = new StatsMonitor({ video, getPc: () => null, getChannel: () => null, onUpdate: (v) => updates.push(v) });
  monitor.start();
  monitor.frames = 30;
  monitor.lastSampleAt -= 1000;
  await monitor.sample();
  monitor.stop();
  check("requestVideoFrameCallback is preferred when available", callbacks > 0);
  check("...and its frame count is reported", updates.at(-1)?.fps === 30, String(updates.at(-1)?.fps));
}

// The HUD's Player tile: "black stage" has three different causes and the
// bitrate tells them apart from none of them.
{
  check("no element", describePlayer(null) === "no-video");
  check("nothing was ever attached", describePlayer({ srcObject: null }) === "no-source");
  check("attached but refused", describePlayer({ srcObject: {}, paused: true }) === "paused");
  check("playing, decoder silent", describePlayer({ srcObject: {}, paused: false, readyState: 4, videoWidth: 0 }) === "no-frames");
  check("playing with a picture", describePlayer({ srcObject: {}, paused: false, readyState: 4, videoWidth: 1920 }) === "playing");
}

if (failures.length) {
  process.stderr.write(`\n${failures.map((line) => `  FAIL  ${line}`).join("\n")}\n\n${passed}/${passed + failures.length} stats checks passed\n`);
  process.exit(1);
}
process.stdout.write(`\n${passed}/${passed} stats checks passed\n`);

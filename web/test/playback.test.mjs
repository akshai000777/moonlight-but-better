// The autoplay contract. Run: node web/test/playback.test.mjs
//
// This is the bug that cost three releases: the <video> was `muted autoplay`,
// playback started, and then `startPlayback()` set `video.muted = false` inside
// the promise's `then`. WebKit had allowed the element to autoplay *because* it
// was muted, so unmuting paused it - black stage, 15 Mbps in the HUD, RTT 4 ms,
// and `videoWidth === 0`. Nothing about the network was wrong.
//
// The rules, which this file locks down:
//   1. playback always starts muted,
//   2. unmuting happens only inside a gesture (`toggleSound`, wired to a click
//      and to the M key),
//   3. "paused" is never treated as a codec problem, so the VP8 fallback cannot
//      fire at a policy pause again.
//
// There is no DOM here and no jsdom in this repo, so the assertions read the
// source. That is deliberate: the failure mode is *one line* reappearing.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const app = readFileSync(join(here, "..", "assets", "js", "app.js"), "utf8");
const html = readFileSync(join(here, "..", "index.html"), "utf8");

let passed = 0;
const failures = [];
function check(name, condition, detail = "") {
  if (condition) {
    passed += 1;
    return;
  }
  failures.push(`${name}${detail ? ` (${detail})` : ""}`);
}

/** The body of a top-level `function name(` ... `}`, brace-matched. */
function body(source, name) {
  const start = source.indexOf(`function ${name}(`);
  if (start < 0) return null;
  let depth = 0;
  let seen = false;
  for (let index = start; index < source.length; index += 1) {
    const character = source[index];
    if (character === "{") {
      depth += 1;
      seen = true;
    } else if (character === "}") {
      depth -= 1;
      if (seen && depth === 0) return source.slice(start, index + 1);
    }
  }
  return null;
}

/** The `el.stage.addEventListener("click", ...)` handler, brace-matched. */
function clickHandler(source) {
  const start = source.indexOf('el.stage.addEventListener("click"');
  if (start < 0) return null;
  return body(source.slice(start), "anon") ?? matchBraces(source, start);
}

function matchBraces(source, start) {
  let depth = 0;
  let seen = false;
  for (let index = start; index < source.length; index += 1) {
    if (source[index] === "{") {
      depth += 1;
      seen = true;
    } else if (source[index] === "}") {
      depth -= 1;
      if (seen && depth === 0) return source.slice(start, index + 1);
    }
  }
  return null;
}

const playback = body(app, "startPlayback");
const sound = body(app, "toggleSound");
const stall = body(app, "watchForStall");
const stageClick = clickHandler(app);

// 1. Playback starts muted.
check("startPlayback exists", Boolean(playback));
check("it mutes before it plays", /muted = true;[\s\S]*\.play\(/.test(playback || ""));
check(
  "it never unmutes on its own",
  playback ? !/muted = false/.test(playback) : false,
  playback?.match(/muted = false[^\n]*/)?.[0],
);

// 2. Unmuting lives in the gesture handler.
check("toggleSound exists", Boolean(sound));
check("toggleSound flips the mute", /muted = !video\.muted/.test(sound || ""));
check("...and resumes playback in the same gesture", /\.play\(\)/.test(sound || ""));
check("the speaker button is wired to it", /btnSound\?\.addEventListener\("click", toggleSound\)/.test(app));
check("the M key is wired to it", /key === "m"[\s\S]{0,40}toggleSound\(\)/.test(app));

// 3. A tap starts muted playback, never sound.
check("the stage tap handler exists", Boolean(stageClick));
check("a tap on a paused stage starts it muted", /paused[\s\S]{0,160}muted = true[\s\S]{0,120}\.play\(/.test(stageClick || ""));

// 4. The stall watcher cannot mistake a policy pause for a broken codec.
check("the stall watcher exists", Boolean(stall));
check("a pause is retried muted", /player === "paused"[\s\S]{0,200}muted = true/.test(stall || ""));
check(
  "the VP8 fallback needs a playing element that decodes nothing",
  /player !== "no-frames"\) return;[\s\S]*codecOverride = "vp8"/.test(stall || ""),
);
check("...and it fires once", /state\.stallFellBack = true;[\s\S]*stallFellBack === false|!state\.stallFellBack/.test(stall || ""));

// 5. The markup keeps the attributes iOS needs.
check("the video is inline", /<video[^>]*playsinline/.test(html));
check("the video starts muted", /<video[^>]*\bmuted\b/.test(html));
check("the video autoplays", /<video[^>]*\bautoplay\b/.test(html));
check("the speaker button exists and starts hidden", /id="btn-sound"[^>]*hidden/.test(html));

// 6. Input on a phone: pointer lock does not exist there, so the touch path has
//    to be on by default and must not be gated behind a setting.
const input = readFileSync(join(here, "..", "assets", "js", "input.js"), "utf8");
const ui = readFileSync(join(here, "..", "assets", "js", "ui.js"), "utf8");
check("touch input follows a coarse pointer", /coarse[\s\S]{0,120}setTouchEnabled/.test(app) || /matchMedia\("\(pointer: coarse\)"\)/.test(app));
check("a missing pointer lock is not an error", /typeof this\.video\.requestPointerLock !== "function"\) return/.test(input));
check("a drag moves the cursor by the picture's scale", /videoWidth[\s\S]{0,120}clientWidth/.test(input));
check("the hint mentions dragging and tapping", /Drag<\/kbd>/.test(ui) && /Tap<\/kbd>/.test(ui));

if (failures.length) {
  process.stderr.write(`\n${failures.map((line) => `  FAIL  ${line}`).join("\n")}\n\n${passed}/${passed + failures.length} playback checks passed\n`);
  process.exit(1);
}
process.stdout.write(`\n${passed}/${passed} playback checks passed\n`);

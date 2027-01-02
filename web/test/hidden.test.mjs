// The `hidden` attribute has to actually hide things. Run: node web/test/hidden.test.mjs
//
// This is a regression test for a bug that cost a user an evening: `.stage-veil`
// sets `display: grid`, which beats the UA sheet's `[hidden] { display: none }`,
// so setting `veil.hidden = true` did nothing. The "Negotiating video…" overlay
// sat on top of a session that was streaming at 15 Mbps, and every symptom
// pointed at the network instead of at the CSS.
//
// No CSS engine here on purpose: the failure mode is about which rules exist, and
// a static check is what a reviewer can read.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const css = readFileSync(join(here, "..", "assets", "styles.css"), "utf8");
const ui = readFileSync(join(here, "..", "assets", "js", "ui.js"), "utf8");
const app = readFileSync(join(here, "..", "assets", "js", "app.js"), "utf8");

let passed = 0;
const failures = [];
function check(name, condition, detail = "") {
  if (condition) {
    passed += 1;
    return;
  }
  failures.push(`${name}${detail ? ` (${detail})` : ""}`);
}

/** Rules as { selector, body } pairs, comments stripped. */
function rules(source) {
  const clean = source.replace(/\/\*[\s\S]*?\*\//g, "");
  const found = [];
  const pattern = /([^{}]+)\{([^{}]*)\}/g;
  let match;
  while ((match = pattern.exec(clean))) {
    found.push({ selector: match[1].trim(), body: match[2].trim() });
  }
  return found;
}

const all = rules(css);

// 1. A global [hidden] rule that nothing can outrank.
const hiddenRules = all.filter((rule) => /(^|,)\s*\[hidden\]\s*($|,)/.test(rule.selector));
check("there is a global [hidden] rule", hiddenRules.length > 0);
check(
  "it uses !important, so a class display: cannot beat it",
  hiddenRules.every((rule) => /display:\s*none\s*!important/.test(rule.body)),
  hiddenRules.map((rule) => rule.body).join(" | "),
);

// 2. Nothing else claims !important display, which could fight it.
const competing = all.filter(
  (rule) => /display:/.test(rule.body) && /!important/.test(rule.body) && !hiddenRules.includes(rule),
);
check("no other !important display rule can fight it", competing.length === 0, competing.map((r) => r.selector).join(", "));

// 3. Every element the UI hides by attribute is covered by that rule. The
//    classes with their own display: are the ones that broke.
const toggled = [...ui.matchAll(/el\.(\w+)\.hidden\s*=/g)].map((m) => m[1]);
check("ui.js hides elements by attribute", toggled.length > 4, `${toggled.length} sites`);

const risky = all.filter((rule) => {
  if (!/^\.\w[\w-]*$/.test(rule.selector)) return false;
  if (!/display:/.test(rule.body)) return false;
  return /stage-veil|hud|screen|device-hero/.test(rule.selector);
});
check("the overlays that hide themselves do have display rules", risky.length >= 2, `${risky.length} rules`);

// 4. The veil is no longer driven by connectionState alone.
check("the veil decision lives in diagnose.js", /shouldShowVeil/.test(app));
check("...and is re-run on ICE events", /iceconnectionstatechange/.test(app));
check("...and on a delivered track", /state\.trackReceived = true/.test(app));
check("...and on bytes from the stats monitor", /state\.bytesReceived = values\.bytes/.test(app));
check("no bare connectionState check gates the veil", !/if \(connectionState === "connected"\) \{\s*clearWatchdog\(\)/.test(app));
// A black stage needs a way in: iOS only starts media inside a gesture.
check("a tap on the stage starts a refused stream", /el\.remote\.paused/.test(app) && /el\.remote\.play\(\)/.test(app));

if (failures.length) {
  process.stderr.write(`\n${failures.map((line) => `  FAIL  ${line}`).join("\n")}\n\n${passed}/${passed + failures.length} hidden checks passed\n`);
  process.exit(1);
}
process.stdout.write(`\n${passed}/${passed} hidden checks passed\n`);

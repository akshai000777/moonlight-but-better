// The media-failure guidance. Run: node web/test/diagnose.test.mjs
//
// These strings are the only explanation a user gets when video does not
// appear, so they are pinned: the firewall hint in particular is the difference
// between "the bridge is broken" and "open UDP".

import { describeMediaFailure, describeMediaState, shouldShowVeil } from "../assets/js/diagnose.js";

let passed = 0;
const failures = [];

function check(name, condition, detail = "") {
  if (condition) {
    passed += 1;
    return;
  }
  failures.push(`${name}${detail ? ` (${detail})` : ""}`);
}

// ICE stuck: the classic blocked-UDP case.
{
  const advice = describeMediaFailure({ ice: "checking", connection: "connecting" });
  check("stuck ICE names the video path", /video path never opened/i.test(advice.title), advice.title);
  check("stuck ICE keeps the ICE state", advice.detail.includes("checking"), advice.detail);
  check("stuck ICE mentions UDP", /UDP/.test(advice.note));
  check("stuck ICE names the port", advice.note.includes("8770"));
  check("stuck ICE offers --fix", advice.note.includes("--fix"));
  check("stuck ICE has an actionable note", advice.note.length > 80);
}

// New/unknown ICE looks the same to a user.
{
  const advice = describeMediaFailure({ ice: "new", connection: "new" });
  check("new ICE gets the same firewall advice", /UDP/.test(advice.note));
}

// Hard failure is a different story from a slow one.
{
  const advice = describeMediaFailure({ ice: "failed", connection: "failed" });
  check("failed ICE says refused", /refused/i.test(advice.title), advice.title);
  check("failed ICE points at the console", /peer state/.test(advice.note));
  check("failed ICE does not blame the firewall alone", !advice.note.includes("--fix"));
}

// Connected but no frames: the Safari/missing-track case.
{
  const advice = describeMediaFailure({ ice: "connected", connection: "connected" });
  check("connected-with-no-picture is its own title", /no picture/i.test(advice.title), advice.title);
  const insecure = describeMediaFailure({ ice: "connected", connection: "connected", secure: false });
  check("insecure origins are called out", /https/.test(insecure.note), insecure.note);
  check("secure origins are not", !/needs an https page/.test(advice.note));
}

// Never a blank message, whatever the browser reports.
for (const facts of [undefined, {}, { ice: "closed" }, { connection: "weird" }, { ice: null, connection: null }]) {
  const advice = describeMediaFailure(facts);
  check(`always explains itself (${JSON.stringify(facts)})`, advice.title.length > 4 && advice.note.length > 20);
}

// The one-line state used by the HUD.
check("live needs both sides", describeMediaState({ ice: "connected", connection: "connected" }) === "live");
check("completed ICE counts as live", describeMediaState({ ice: "completed", connection: "connected" }) === "live");
check("checking is negotiating", describeMediaState({ ice: "checking", connection: "connecting" }) === "negotiating");
check("failed is failed", describeMediaState({ ice: "failed", connection: "failed" }) === "failed");
check("idle otherwise", describeMediaState({}) === "idle");
check("connected ICE alone is not live", describeMediaState({ ice: "connected", connection: "new" }) !== "live");

// The overlay hides the moment anything proves the path is up - the bug that
// left a live 15 Mbps stream behind "Negotiating video…".
check("nothing known means the veil stays", shouldShowVeil({}) === true);
check("negotiating keeps it", shouldShowVeil({ ice: "checking", connection: "connecting" }) === true);
check("ICE connected hides it", shouldShowVeil({ ice: "connected", connection: "connecting" }) === false);
check("ICE completed hides it", shouldShowVeil({ ice: "completed" }) === false);
check("a delivered track hides it", shouldShowVeil({ trackReceived: true }) === false);
check("bytes on the wire hide it", shouldShowVeil({ bytesReceived: 8192 }) === false);
check("bytes beat a state field that lags", shouldShowVeil({ ice: "checking", connection: "new", bytesReceived: 1 }) === false);
check("a connected peer hides it", shouldShowVeil({ connection: "connected" }) === false);
check("zero bytes is not evidence", shouldShowVeil({ bytesReceived: 0, ice: "checking" }) === true);

if (failures.length) {
  process.stderr.write(`\n${failures.map((line) => `  FAIL  ${line}`).join("\n")}\n\n${passed}/${passed + failures.length} diagnose checks passed\n`);
  process.exit(1);
}
process.stdout.write(`\n${passed}/${passed} diagnose checks passed\n`);

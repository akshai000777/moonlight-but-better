"use strict";

/**
 * The environment check, tested against a fake ffmpeg rather than a real one.
 *
 * The fake is deliberately as dishonest as the real thing: it advertises
 * encoders in `-encoders` that it cannot actually open. That is exactly the
 * trap that cost a user an evening - the bundled build lists h264_nvenc, then
 * fails with "unsupported param (12)" against a current driver - so the check
 * must be decided by the encode probe, never by what the binary claims.
 *
 *   node test/preflight.test.js
 */

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const {
  runPreflight,
  detectFfmpeg,
  probeEncoder,
  classifyAddress,
  classifyHost,
  detectAddresses,
  fixPlan,
  applyFixes,
  cacheSignature,
  readCache,
  writeCache,
  formatReport,
  firewallCommand,
  firewallMediaCommand,
  installerCommand,
} = require("../src/preflight");

let failures = 0;
let checks = 0;
function check(name, ok, detail = "") {
  checks += 1;
  if (!ok) failures += 1;
  process.stdout.write(`${ok ? "  ok  " : "  FAIL"}  ${name}${detail && !ok ? `  (${detail})` : ""}\n`);
}

/**
 * A fake process runner. `encode` maps an encoder name to either true (works)
 * or the stderr ffmpeg would print when it refuses.
 */
// A real ffmpeg lists dozens of encoders; the check ignores a listing that is
// suspiciously short, so the fake has to look like the real thing.
const FILLERS = ["a64multi", "a64multi5", "amv", "asv1", "asv2", "avrp", "avui", "bmp", "cinepak", "cljr", "dnxhd", "dvvideo"];

function fakeRun({ version = "FAKE-1.0", compiled = ["h264_nvenc", "libx264"], encode = {}, devices = "", firewall = "present", media = "present", tailscale = null, caps = "V.....", rawEncoders = null } = {}) {
  const calls = [];
  const run = (cmd, args) => {
    calls.push({ cmd, args: [...args], line: `${cmd} ${args.join(" ")}` });
    if (cmd === "powershell") {
      // Both rules are queried in one call, the way probeFirewall does it.
      const tcp = firewall === "present" ? "True" : "False";
      const udp = media === "present" ? "True" : "False";
      return `tcp=${tcp};udp=${udp}\n`;
    }
    if (cmd === "tailscale") {
      if (!tailscale) throw Object.assign(new Error("not on PATH"), { stderr: "" });
      return typeof tailscale === "string" ? tailscale : JSON.stringify(tailscale);
    }
    if (args.includes("-version")) {
      if (!version) throw Object.assign(new Error("cannot run"), { stderr: "not executable" });
      return `ffmpeg version ${version} Copyright (c) the FFmpeg developers\n`;
    }
    if (args.includes("-encoders")) {
      if (rawEncoders !== null) return rawEncoders;
      const legend = [
        "Encoders:",
        ` ${caps} = Video`,
        " A..... = Audio",
        " S..... = Subtitle",
        " .F.... = Frame-level multithreading",
        " ..S... = Slice-level multithreading",
        " ------",
      ].join("\n");
      const rows = [...compiled, ...FILLERS].map((name) => ` ${caps} ${name}              fake h264 encoder (codec h264)`);
      return `${legend}\n${rows.join("\n")}`;
    }
    if (args.includes("-list_devices")) {
      throw Object.assign(new Error("list devices"), { stdout: "", stderr: devices });
    }
    const index = args.indexOf("-c:v");
    const encoder = index >= 0 ? args[index + 1] : null;
    const outcome = encode[encoder] === undefined ? true : encode[encoder];
    if (outcome === true) return "";
    throw Object.assign(new Error("exited with code 1"), { stderr: `[${encoder} @ 0000] ${outcome}\n` });
  };
  run.calls = calls;
  return run;
}

/** Fast, deterministic port probe: never touches a real socket. */
const portFree = async () => ({ free: true });
const portBusy = async () => ({ free: false, reason: "EADDRINUSE" });

async function report(overrides = {}) {
  return runPreflight({
    config: { codec: "h264", source: "screen", port: 8770, audio: true, ...(overrides.config || {}) },
    run: overrides.run || fakeRun(),
    platform: overrides.platform || "win32",
    cache: false,
    probePortFn: overrides.probePortFn || portFree,
    interfaces: overrides.interfaces || (() => ["192.168.29.232", "100.91.203.101"]),
    candidates: overrides.candidates || [{ path: "/fake/ffmpeg", source: "bundled" }],
  });
}

async function main() {
  /* --------------------------------------------------- picks what works */
  {
    const run = fakeRun({ encode: { h264_nvenc: true }, devices: '[dshow @ 0] "virtual-audio-capturer" (audio)' });
    const result = await report({ run });
    check("working NVENC is chosen", result.encoder.chosen === "h264_nvenc", result.encoder.chosen);
    check("hardware is reported as hardware", result.encoder.hardware === true);
    check("a healthy PC is ok", result.ok === true);
    check(
      "nothing is proposed for a healthy PC (skip-if-present)",
      result.fixes.length === 0,
      JSON.stringify(result.fixes.map((fix) => fix.id)),
    );
    check("the probe used the session's own flags", run.calls.some((call) => call.line.includes("-c:v h264_nvenc") && call.line.includes("-preset p1")));
  }

  /* --------------------------------- the real-world old-ffmpeg failure */
  {
    const run = fakeRun({
      version: "N-92722-gf22fcd4483",
      compiled: ["h264_nvenc", "h264_qsv", "libx264"],
      encode: {
        h264_nvenc: "Cannot get the preset configuration: unsupported param (12)",
        h264_qsv: "Error while opening encoder - maybe incorrect parameters such as bit_rate",
        libx264: true,
      },
    });
    const result = await report({ run });
    check("a broken NVENC falls back to libx264", result.encoder.chosen === "libx264", result.encoder.chosen);
    check("software is not called hardware", result.encoder.hardware === false);
    check("the old build is detected", result.ffmpeg.needsNewerBuild === true);
    check(
      "the driver's own words are kept",
      result.ffmpeg.hardwareFailures.some((failure) => /unsupported param/.test(failure.detail)),
      JSON.stringify(result.ffmpeg.hardwareFailures),
    );
    check(
      "the fix is 'install a current ffmpeg'",
      result.fixes.some((fix) => fix.id === "ffmpeg-newer" && fix.automatic === true),
      JSON.stringify(result.fixes.map((fix) => fix.id)),
    );
    check("a software fallback still counts as usable", result.ok === true);
  }

  /* ----------------------------------- newer ffmpeg on PATH beats bundled */
  {
    const run = fakeRun({ encode: { h264_nvenc: true } });
    // The fake runner answers for every path; mark which path was asked.
    const candidates = [
      { path: "/old/bundled/ffmpeg", source: "bundled" },
      { path: "/new/ffmpeg", source: "PATH" },
    ];
    run.matchPath = true;
    const seen = [];
    const wrapped = (cmd, args, options) => {
      seen.push(cmd);
      if (cmd === "/old/bundled/ffmpeg" && args.includes("-c:v") === false) {
        // the bundled build is fine everywhere except encoding
      }
      if (cmd === "/old/bundled/ffmpeg" && args.indexOf("-c:v") >= 0) {
        throw Object.assign(new Error("exit 1"), { stderr: "[h264_nvenc @ 0] unsupported param (12)\n" });
      }
      return run(cmd, args, options);
    };
    const result = await runPreflight({
      config: { codec: "h264", source: "screen", port: 8770 },
      run: wrapped,
      platform: "win32",
      cache: false,
      probePortFn: portFree,
      interfaces: () => [],
      candidates,
    });
    check("the candidate that actually works wins", result.ffmpeg.chosen === "/new/ffmpeg", String(result.ffmpeg.chosen));
    check("its source is reported", result.ffmpeg.source === "PATH", String(result.ffmpeg.source));
    check("the broken candidate is still listed", result.ffmpeg.candidates.length === 2);
  }

  /* --------------------------------------------------- nothing runnable */
  {
    const run = fakeRun({ version: null });
    const result = await report({ run });
    check("no ffmpeg -> no encoder", result.encoder.chosen === null);
    check("no ffmpeg -> not ok", result.ok === false);
    check("no ffmpeg -> install fix", result.fixes.some((fix) => fix.id === "ffmpeg"));

    // "not found" must say *why* each candidate was rejected, or a mistyped
    // FFMPEG_PATH looks exactly like ffmpeg being absent.
    const lines = formatReport(result).join("\n");
    check("the report names the rejected candidate", lines.includes("/fake/ffmpeg"));
    check("...and its source", /\(bundled\)/.test(lines));
    check("...and the reason", /not executable/.test(lines), lines.split("\n").slice(0, 6).join(" | "));
  }

  /* ------------------------------------------------ the -encoders listing */
  {
    // Current ffmpeg builds use a wider capability column than the six
    // characters the parser used to assume. Getting this wrong made every
    // encoder look absent, which silently disabled hardware encoding.
    const run = fakeRun({ caps: "V....D.", encode: { h264_nvenc: true } });
    const result = await report({ run });
    check("a wider capability column still parses", result.encoder.chosen === "h264_nvenc", String(result.encoder.chosen));
    check("...and does not claim NVENC is missing", !/not compiled in/.test(JSON.stringify(result.ffmpeg.hardwareFailures)));

    // Legend lines must never be mistaken for encoders.
    const legendOnly = fakeRun({
      rawEncoders: ["Encoders:", " V..... = Video", " A..... = Audio", " S..... = Subtitle"].join("\n"),
      encode: { libx264: true },
    });
    const second = await report({ run: legendOnly });
    check("legend-only output does not stop the probe", second.encoder.chosen === "h264_nvenc", String(second.encoder.chosen));

    // And a listing that parses to almost nothing must be ignored, not trusted.
    const junk = fakeRun({
      rawEncoders: "nonsense",
      encode: {
        h264_nvenc: "Cannot load nvcuda.dll",
        h264_qsv: "Error initializing output stream",
        h264_amf: "No compatible hardware",
        h264_videotoolbox: "not compiled in",
        libx264: true,
      },
    });
    const third = await report({ run: junk });
    check("an untrustworthy listing is ignored", third.encoder.chosen === "libx264", String(third.encoder.chosen));
  }

  /* ------------------------------------------------------- windows audio */
  {
    const withDevice = await report({ run: fakeRun({ devices: "[dshow @ 0] \"virtual-audio-capturer\" (audio)" }) });
    check("a present capture device keeps audio on", withDevice.audio.available === true);
    check("...and proposes no audio fix", !withDevice.fixes.some((fix) => fix.id === "audio"));

    const without = await report({ run: fakeRun({ devices: "[dshow @ 0] \"Microphone\" (audio)" }) });
    check("a missing capture device turns audio off", without.audio.available === false);
    check(
      "the audio fix explains what to install",
      without.fixes.some((fix) => fix.id === "audio" && /screen-capture-recorder/.test(fix.hint || "")),
    );
    check("the audio fix is never automatic", without.fixes.find((fix) => fix.id === "audio").automatic === false);

    const demo = await report({ config: { source: "demo" }, run: fakeRun({ devices: "" }) });
    check("the demo source does not need a capture device", demo.audio.available === true);
  }

  /* --------------------------------------------------------- port and firewall */
  {
    const busy = await report({ run: fakeRun(), probePortFn: portBusy });
    check("a busy port makes the check fail", busy.ok === false);
    const text = formatReport(busy).join("\n");
    check("and the report suggests the next port", /--port 8771/.test(text), text);

    const missing = await report({ run: fakeRun({ firewall: "missing" }) });
    check("a missing firewall rule is a fix", missing.fixes.some((fix) => fix.id === "firewall"));
    check("the fix command is netsh", /netsh advfirewall firewall add rule/.test(missing.fixes.find((fix) => fix.id === "firewall").command.hint));

    const present = await report({ run: fakeRun({ firewall: "present" }) });
    check("a present rule is not touched", !present.fixes.some((fix) => fix.id === "firewall"));
    check("non-Windows platforms need no firewall work", (await report({ platform: "linux", run: fakeRun() })).firewall.status === "not-needed");

    // The video path is UDP, per program: TCP 8770 alone gets a page that loads
    // and never shows a picture.
    const noMedia = await report({ run: fakeRun({ firewall: "present", media: "missing" }) });
    const mediaFix = noMedia.fixes.find((fix) => fix.id === "firewall-media");
    check("a missing video rule is a fix", Boolean(mediaFix));
    check("the video rule allows UDP", /protocol=UDP/.test(mediaFix.command.hint), mediaFix.command?.hint);
    check("the video rule is per program", /program=/.test(mediaFix.command.hint), mediaFix.command?.hint);
    check("the video rule needs admin", mediaFix.needsAdmin === true);
    check("a closed video path fails the check", noMedia.ok === false);
    check("the media rule is reported in the text", /video missing/.test(formatReport(noMedia).join("\n")));
    check("a present video rule is left alone", (await report({ run: fakeRun({ media: "present" }) })).fixes.every((fix) => fix.id !== "firewall-media"));
    check("everything open means ok", (await report({ run: fakeRun({ firewall: "present", media: "present" }) })).ok === true);
  }

  /* --------------------------------------------------------------- addresses */
  {
    check("LAN addresses are labelled", classifyAddress("192.168.29.232").kind === "lan");
    check("Tailscale's range is recognised", classifyAddress("100.91.203.101").kind === "tailscale");
    check("100.64.0.1 is Tailscale too", classifyAddress("100.64.0.1").kind === "tailscale");
    check("100.128.0.1 is not Tailscale", classifyAddress("100.128.0.1").kind === "lan");
    check("localhost is labelled as this PC", classifyHost("localhost").label === "this PC only");
    check("a MagicDNS name is not mistaken for an IP", classifyHost("desktop-1.tail1a2b.ts.net").kind === "name");

    const listed = detectAddresses({ interfaces: () => ["100.91.203.101", "169.254.43.25", "192.168.29.232"] });
    check("link-local addresses are dropped", !listed.some((entry) => entry.address === "169.254.43.25"));
    check("LAN sorts before Tailscale", listed[0].address === "192.168.29.232", JSON.stringify(listed));

    const both = await report({ run: fakeRun({ tailscale: { Self: { DNSName: "desktop-11rek5n-1.tail9f2c.ts.net." } } }) });
    check("the Tailscale name is picked up", both.tailscale.dnsName === "desktop-11rek5n-1.tail9f2c.ts.net", String(both.tailscale.dnsName));
    check("the report shows it", /desktop-11rek5n-1\.tail9f2c\.ts\.net/.test(formatReport(both).join("\n")));
  }

  /* ------------------------------------------------------------------ cache */
  {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mw-preflight-"));
    const file = path.join(dir, "preflight.json");
    const signature = cacheSignature({ platform: "win32", codec: "h264" }, [{ path: "/fake", source: "bundled" }]);
    const sample = { ok: true, encoder: { chosen: "libx264" }, fixes: [] };

    check("an empty cache reads as a miss", readCache(file, { signature }) === null);
    writeCache(sample, file, { signature });
    check("a written report is read back", readCache(file, { signature })?.encoder?.chosen === "libx264");
    check("a different signature misses", readCache(file, { signature: `${signature}x` }) === null);
    check("an expired entry misses", readCache(file, { signature, now: Date.now() + 13 * 60 * 60 * 1000 }) === null);

    const cached = await runPreflight({
      config: { codec: "h264", source: "screen", port: 8770 },
      run: fakeRun(),
      platform: "win32",
      cacheFile: file,
      probePortFn: portFree,
      interfaces: () => [],
      candidates: [{ path: "/fake", source: "bundled" }],
    });
    check("the second run comes from the cache", cached.cached === true);
    fs.rmSync(dir, { recursive: true, force: true });
  }

  /* ------------------------------------------------------------------ fixes */
  {
    const run = fakeRun();
    const applied = applyFixes([{ id: "ffmpeg", title: "install", automatic: true, command: { cmd: "winget", args: ["install", "x"], hint: "winget install x" } }], { run });
    check("an automatic fix is executed", applied[0].applied === true);
    check("...through the injected runner", run.calls.some((call) => call.cmd === "winget"));

    const skipped = applyFixes([{ id: "audio", title: "device", automatic: false }], { run: fakeRun() });
    check("a manual fix is not executed", skipped[0].applied === false && skipped[0].reason === "needs a human");

    const empty = fakeRun();
    check("no fixes means no commands", applyFixes([], { run: empty }).length === 0 && empty.calls.length === 0);

    check("winget is the Windows installer", installerCommand("win32").cmd === "winget");
    check("brew is the macOS installer", installerCommand("darwin").cmd === "brew");
    check("netsh needs admin", firewallCommand(8770, "win32").needsAdmin === true);
    check("no firewall command off Windows", firewallCommand(8770, "linux") === null);
    const media = firewallMediaCommand("C:\\Program Files\\Moonlight Web Bridge\\node.exe", "win32");
    check("the media command targets node", /program=C:\\Program Files/.test(media.args.join(" ")), media.args.join(" "));
    check("the media command covers every profile", media.args.includes("profile=any"));
    check("the media command is UDP only", media.args.includes("protocol=UDP") && !media.args.includes("protocol=TCP"));
    check("no media command off Windows", firewallMediaCommand("/usr/bin/node", "linux") === null);
  }

  /* --------------------------------------------------------------- wording */
  {
    const healthy = await report({ run: fakeRun({ encode: { h264_nvenc: true }, devices: '"virtual-audio-capturer" (audio)' }) });
    const lines = formatReport(healthy).join("\n");
    check("the report is headed Preflight", /Preflight/.test(lines));
    check("it names the hardware encoder", /h264_nvenc \(hardware\)/.test(lines));
    check("it says there is nothing to do", /nothing to install/.test(lines));

    const broken = await report({ run: fakeRun({ encode: { h264_nvenc: "unsupported param (12)" } }) });
    check("software is flagged as software", /libx264 \(software\)/.test(formatReport(broken).join("\n")));
  }

  /* ------------------------------------------- against a real ffmpeg binary */
  {
    let real = null;
    try {
      real = require("@ffmpeg-installer/ffmpeg").path;
    } catch {
      /* optional dependency absent: the rest of the suite still runs */
    }
    if (real && fs.existsSync(real)) {
      const probed = detectFfmpeg({}, { candidates: [{ path: real, source: "bundled" }] });
      check("a real ffmpeg yields a working encoder", Boolean(probed.chosen && probed.encoder), JSON.stringify(probed.candidates?.[0]?.failures));
      check("the real probe agrees with ENCODER_FLAGS", probeEncoder(real, probed.encoder).ok === true);
      if (process.platform !== "win32") {
        check("no NVENC on this platform's build (expected)", probed.hardware === false, probed.encoder);
      }
    } else {
      process.stdout.write("  skip  real ffmpeg is not installed here\n");
    }
  }

  process.stdout.write(`\n${checks - failures}/${checks} preflight checks passed\n`);
  process.exit(failures ? 1 : 0);
}

main().catch((error) => {
  process.stderr.write(`\n  preflight test crashed: ${error.stack}\n`);
  process.exit(1);
});

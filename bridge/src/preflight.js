"use strict";

/**
 * First-run environment check.
 *
 * Every decision here is made by *trying*, never by reading a version string.
 * The ffmpeg this repository ships is old enough that `-encoders` advertises
 * h264_nvenc while the encoder itself cannot open at all (`-preset p1` is
 * unknown to it, and even the legacy `llhq` preset is rejected by current
 * drivers with "unsupported param (12)"). So the only honest test is a
 * one-frame encode with exactly the flags a real session would use - the same
 * ENCODER_FLAGS that capture.js passes.
 *
 * The check is idempotent by design: anything already present is reported as
 * "ok" and never reinstalled. Only a probe that genuinely fails produces a fix.
 */

const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const { DATA_DIR, localAddresses } = require("./config");
const { ENCODER_FLAGS, HW_ENCODERS, encoderFlagLadder, parseEncoderList } = require("./capture");

const CACHE_FILE = path.join(DATA_DIR, "preflight.json");
const CACHE_TTL_MS = 12 * 60 * 60 * 1000;
const FIREWALL_RULE = "Moonlight Web Bridge";
/**
 * The signalling port is TCP; the *video* is UDP on whatever ports ICE picked,
 * which is not a range worth guessing. Per-program is the only rule that fits,
 * and without it the browser's connectivity checks are dropped: the page loads,
 * the pairing code works, the bridge even logs "peer state: connected", and the
 * user stares at a spinner. That was the first iOS bug report.
 */
const FIREWALL_MEDIA_RULE = "Moonlight Web Bridge (media)";

/** Tailscale hands out addresses from 100.64.0.0/10. */
const TAILSCALE_RANGE = /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./;
/** Windows APIPA: an interface that never got a DHCP lease. */
const APIPA_RANGE = /^169\.254\./;

/* ------------------------------------------------------------------ process */

/**
 * Same contract as execFileSync (returns stdout, throws with stdout/stderr on a
 * non-zero exit) but via spawnSync so a failed probe still yields ffmpeg's
 * stderr - which is the whole point, since ffmpeg's complaint is the diagnosis.
 */
function defaultRun(cmd, args, options = {}) {
  const result = spawnSync(cmd, args, {
    encoding: "utf8",
    timeout: options.timeout || 15000,
    windowsHide: true,
  });
  if (result.error) {
    const error = new Error(result.error.message);
    error.stdout = result.stdout || "";
    error.stderr = "";
    error.code = result.error.code;
    throw error;
  }
  if (result.status !== 0) {
    const error = new Error(`${path.basename(cmd)} exited with code ${result.status}`);
    error.status = result.status;
    error.stdout = result.stdout || "";
    error.stderr = result.stderr || "";
    throw error;
  }
  return result.stdout || "";
}

function safeRun(run, cmd, args, options = {}) {
  try {
    return { ok: true, stdout: String(run(cmd, args, options) || ""), stderr: "" };
  } catch (error) {
    return {
      ok: false,
      stdout: String(error.stdout || ""),
      stderr: String(error.stderr || error.message || ""),
      error: String(error.message || ""),
      status: error.status,
    };
  }
}

function lastLine(text) {
  const lines = String(text || "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  return lines.length ? lines[lines.length - 1] : "";
}

/* ---------------------------------------------------------------- addresses */

function classifyAddress(ip) {
  if (TAILSCALE_RANGE.test(ip)) return { kind: "tailscale", label: "Tailscale (works anywhere)" };
  if (APIPA_RANGE.test(ip)) return { kind: "apipa", label: "link-local (ignore)" };
  return { kind: "lan", label: "LAN (this network)" };
}

function classifyHost(host) {
  const clean = String(host || "").replace(/^\[|\]$/g, "");
  if (!clean || clean === "localhost" || clean === "127.0.0.1" || clean === "::1") {
    return { kind: "loopback", label: "this PC only" };
  }
  if (/\d+\.\d+\.\d+\.\d+/.test(clean)) return classifyAddress(clean);
  return { kind: "name", label: "name / tunnel" };
}

function detectAddresses({ interfaces = localAddresses } = {}) {
  const seen = new Set();
  const out = [];
  for (const ip of interfaces()) {
    if (!ip || seen.has(ip)) continue;
    seen.add(ip);
    const info = classifyAddress(ip);
    if (info.kind === "apipa") continue;
    out.push({ address: ip, ...info });
  }
  // LAN first: it is the address people use at their desk.
  return out.sort((a, b) => (a.kind === "lan" ? -1 : b.kind === "lan" ? 1 : 0));
}

/* ------------------------------------------------------------------- ffmpeg */

function ffmpegCandidates(config = {}, { platform = process.platform, env = process.env, exists = fs.existsSync } = {}) {
  const list = [];
  const push = (candidate, source) => {
    if (!candidate) return;
    const resolved = String(candidate);
    if (list.some((entry) => entry.path === resolved)) return;
    list.push({ path: resolved, source });
  };

  push(config.ffmpegPath, "--ffmpeg");
  try {
    push(require("@ffmpeg-installer/ffmpeg").path, "bundled");
  } catch {
    /* optional dependency not installed - fine */
  }
  push(env.FFMPEG_PATH, "FFMPEG_PATH");

  const binary = platform === "win32" ? "ffmpeg.exe" : "ffmpeg";
  for (const dir of String(env.PATH || "").split(path.delimiter)) {
    if (!dir) continue;
    const candidate = path.join(dir.replace(/^"|"$/g, ""), binary);
    try {
      if (exists(candidate)) push(candidate, "PATH");
    } catch {
      /* unreadable directory - ignore */
    }
  }
  // Last resort: let the OS resolve the name.
  push(binary, "PATH");
  return list;
}

function encoderCandidates(codec = "h264") {
  if (codec === "vp8") return ["libvpx"];
  const family = codec === "hevc" ? "hevc" : "h264";
  const list = [...(HW_ENCODERS[family] || [])];
  list.push(family === "hevc" ? "libx265" : "libx264");
  return list;
}

function probeVersion(ffmpegPath, run) {
  const result = safeRun(run, ffmpegPath, ["-hide_banner", "-version"], { timeout: 8000 });
  if (!result.ok) return null;
  const match = /ffmpeg version (\S+)/.exec(result.stdout);
  return match ? match[1] : "unknown";
}

/**
 * Same probe, but keeps the reason on failure. "ffmpeg not found" is useless
 * when the binary is there and simply would not run - ENOENT for a mistyped
 * FFMPEG_PATH, a permission error, a truncated download.
 */
function inspectVersion(ffmpegPath, run) {
  const result = safeRun(run, ffmpegPath, ["-hide_banner", "-version"], { timeout: 8000 });
  if (!result.ok) {
    const detail = lastLine(result.stderr) || String(result.error || "").trim() || "did not run";
    return { version: null, detail };
  }
  const match = /ffmpeg version (\S+)/.exec(result.stdout);
  return { version: match ? match[1] : "unknown", detail: "" };
}

/**
 * Parse `ffmpeg -encoders` into a set of names.
 *
 * The capability column is not a fixed width: it was six characters for years
 * (`" V....D libx264"`) and is wider in current builds. Matching a fixed width
 * made every real row invisible while the legend lines (`" A..... = Audio"`)
 * still parsed - which produced a set full of junk, made the check skip
 * encoders that were present, and reported "not compiled in" for h264_nvenc on
 * a build that had it. So: any leading capability token, then the name.
 */
function probeAvailableEncoders(ffmpegPath, run) {
  const result = safeRun(run, ffmpegPath, ["-hide_banner", "-encoders"], { timeout: 10000 });
  if (!result.ok) return new Set();
  // Same parser the session uses, so "the check says NVENC is there" and "the
  // stream uses NVENC" can never disagree.
  return parseEncoderList(result.stdout);
}

/** A real ffmpeg lists dozens of encoders; fewer means the parse is untrustworthy
 *  and must not be used to skip probes. */
const MIN_TRUSTED_ENCODER_LIST = 10;

/**
 * Encode a fraction of a second of a synthetic pattern with the given encoder
 * and exactly the flags a session would use. Returns { ok, detail } where
 * detail is ffmpeg's own last line - "unsupported param (12)", "Unknown preset"
 * and friends, which is all a user needs to know why hardware encoding is off.
 */
function probeEncoder(ffmpegPath, encoder, { run = defaultRun, bitrateKbps = 8000, fps = 30 } = {}) {
  // The tuned flags first, then a plain set. A driver that rejects one option
  // ("unsupported param (12)", an unknown preset) would otherwise take the whole
  // hardware path down and hand a 1080p60 stream to libx264 without saying so.
  const ladder = encoderFlagLadder(encoder);
  const reasons = [];
  for (const [index, flagsFor] of ladder.entries()) {
    const flags = flagsFor(bitrateKbps);
    const args = [
      "-hide_banner",
      "-loglevel",
      "error",
      "-nostdin",
      "-f",
      "lavfi",
      "-i",
      `testsrc2=size=640x360:rate=${fps}`,
      "-t",
      "0.3",
      "-pix_fmt",
      "yuv420p",
      "-c:v",
      encoder,
      ...flags,
      "-an",
      "-f",
      "null",
      "-",
    ];
    const result = safeRun(run, ffmpegPath, args, { timeout: 15000 });
    if (result.ok) return { ok: true, detail: "", flags, ladderIndex: index };
    const reason = lastLine(result.stderr) || lastLine(result.stdout) || "did not encode";
    reasons.push(ladder.length > 1 ? `[${index === 0 ? "tuned" : "simple"}] ${reason}` : reason);
  }
  return { ok: false, detail: reasons.join(" | "), flags: null };
}

/**
 * Walk the candidates, probe the encoders each one can actually run, and keep
 * the best result. A candidate with working hardware encoding wins outright; a
 * software-only candidate is remembered in case nothing better turns up.
 */
function detectFfmpeg(config = {}, { run = defaultRun, codec = "h264", candidates, exists = fs.existsSync } = {}) {
  const list = candidates || ffmpegCandidates(config, { exists });
  const wanted = encoderCandidates(codec);
  const probed = [];
  let best = null;
  let hardwareCompiled = false;
  const hardwareFailures = [];

  for (const candidate of list) {
    const inspected = inspectVersion(candidate.path, run);
    const version = inspected.version;
    if (!version) {
      probed.push({ ...candidate, version: null, encoder: null, failures: [{ encoder: "-", detail: inspected.detail }], hardware: false });
      continue;
    }
    const compiled = probeAvailableEncoders(candidate.path, run);
    const trustCompiled = compiled.size >= MIN_TRUSTED_ENCODER_LIST;
    const failures = [];
    let encoder = null;
    let encoderFlags = null;

    for (const name of wanted) {
      if (trustCompiled && !compiled.has(name)) {
        failures.push({ encoder: name, detail: "not compiled in" });
        continue;
      }
      if (!name.startsWith("lib")) hardwareCompiled = true;
      const attempt = probeEncoder(candidate.path, name, { run });
      if (attempt.ok) {
        encoder = name;
        encoderFlags = attempt.flags;
        break;
      }
      failures.push({ encoder: name, detail: attempt.detail });
      if (!name.startsWith("lib")) hardwareFailures.push({ encoder: name, detail: attempt.detail, ffmpeg: candidate.path });
    }

    const entry = {
      ...candidate,
      version,
      encoders: [...compiled],
      failures,
      encoder,
      encoderFlags,
      hardware: Boolean(encoder && !encoder.startsWith("lib")),
    };
    probed.push(entry);

    if (entry.hardware) {
      best = entry;
      break; // hardware wins; no reason to keep probing
    }
    if (!best && entry.encoder) best = entry;
  }

  return {
    chosen: best ? best.path : null,
    version: best ? best.version : null,
    source: best ? best.source : null,
    encoder: best ? best.encoder : null,
    // The exact flags that survived the probe; the session reuses them so the
    // stream does not fail with the flags the probe had to give up on.
    encoderFlags: best ? best.encoderFlags : null,
    hardware: Boolean(best && best.hardware),
    candidates: probed,
    // ffmpeg advertises a hardware encoder that will not open: that is the
    // signature of a build too old for this driver, and the one case where
    // "install a current ffmpeg" is the actual fix.
    needsNewerBuild: Boolean(hardwareCompiled && !best?.hardware && hardwareFailures.length),
    hardwareFailures,
  };
}

/* -------------------------------------------------------------------- audio */

function probeAudioDevice(ffmpegPath, { run = defaultRun, platform = process.platform, source = "screen" } = {}) {
  if (source === "demo") {
    return { available: true, device: "sine (synthetic)", note: "demo source has its own tone", probed: false };
  }
  if (platform !== "win32") {
    const device = platform === "darwin" ? "default input" : "pulse default";
    return { available: true, device, note: "not probed on this platform", probed: false };
  }
  if (!ffmpegPath) {
    return { available: false, device: "virtual-audio-capturer", note: "no ffmpeg to probe", probed: false };
  }
  const result = safeRun(run, ffmpegPath, ["-hide_banner", "-list_devices", "true", "-f", "dshow", "-i", "dummy"], { timeout: 15000 });
  const text = `${result.stdout}\n${result.stderr}`;
  const available = /virtual-audio-capturer/i.test(text);
  return {
    available,
    device: "virtual-audio-capturer",
    note: available
      ? "found"
      : "missing - Windows has no virtual-audio-capturer (install screen-capture-recorder, or run with --no-audio)",
    probed: true,
  };
}

/* ------------------------------------------------------- port and firewall */

function probePort(port, host = "0.0.0.0", { createServer = net.createServer } = {}) {
  return new Promise((resolve) => {
    const server = createServer();
    let settled = false;
    const done = (value) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    server.once("error", (error) => done({ free: false, reason: error.code || error.message }));
    try {
      server.listen(port, host, () => {
        server.close(() => done({ free: true }));
      });
    } catch (error) {
      done({ free: false, reason: error.message });
    }
  });
}

function probeFirewall({ port = 8770, run = defaultRun, platform = process.platform, program = process.execPath } = {}) {
  if (platform !== "win32") {
    return { status: "not-needed", media: "not-needed", note: "the Windows firewall is the only one this check knows about" };
  }
  // One PowerShell call for both rules: this runs on every start-up.
  const script = [
    `$tcp = Get-NetFirewallRule -DisplayName '${FIREWALL_RULE}' -ErrorAction SilentlyContinue;`,
    `$udp = Get-NetFirewallRule -DisplayName '${FIREWALL_MEDIA_RULE}' -ErrorAction SilentlyContinue;`,
    "'tcp=' + [bool]$tcp + ';udp=' + [bool]$udp",
  ].join(" ");
  const result = safeRun(run, "powershell", ["-NoProfile", "-NonInteractive", "-Command", script], { timeout: 15000 });
  const text = `${result.stdout}`;
  const tcp = /tcp=(True|False)/i.exec(text);
  const udp = /udp=(True|False)/i.exec(text);
  if (!tcp || !udp) {
    return { status: "unknown", media: "unknown", port, program, note: lastLine(result.stderr) || "could not query the firewall" };
  }
  return {
    status: tcp[1].toLowerCase() === "true" ? "present" : "missing",
    media: udp[1].toLowerCase() === "true" ? "present" : "missing",
    port,
    program,
  };
}

function probeTailscale({ run = defaultRun, addresses = [] } = {}) {
  const onTailnet = addresses.some((entry) => entry.kind === "tailscale");
  if (!onTailnet) return { present: false, dnsName: null, note: "no Tailscale interface" };
  const result = safeRun(run, "tailscale", ["status", "--json"], { timeout: 8000 });
  if (!result.ok) return { present: true, dnsName: null, note: "tailscale CLI did not answer" };
  try {
    const parsed = JSON.parse(result.stdout);
    const dnsName = parsed && parsed.Self && parsed.Self.DNSName ? String(parsed.Self.DNSName).replace(/\.$/, "") : null;
    return { present: true, dnsName, note: dnsName ? "MagicDNS name available" : "no MagicDNS name" };
  } catch {
    return { present: true, dnsName: null, note: "could not read tailscale status" };
  }
}

/* -------------------------------------------------------------------- fixes */

function installerCommand(platform = process.platform) {
  if (platform === "win32") {
    return {
      cmd: "winget",
      args: ["install", "--id", "Gyan.FFmpeg", "-e", "--accept-package-agreements", "--accept-source-agreements"],
      hint: "winget install --id Gyan.FFmpeg -e",
    };
  }
  if (platform === "darwin") return { cmd: "brew", args: ["install", "ffmpeg"], hint: "brew install ffmpeg" };
  return { cmd: "sudo", args: ["apt", "install", "-y", "ffmpeg"], hint: "sudo apt install -y ffmpeg" };
}

function firewallCommand(port, platform = process.platform) {
  if (platform !== "win32") return null;
  return {
    cmd: "netsh",
    args: ["advfirewall", "firewall", "add", "rule", `name=${FIREWALL_RULE}`, "dir=in", "action=allow", "protocol=TCP", `localport=${port}`],
    hint: `netsh advfirewall firewall add rule name="${FIREWALL_RULE}" dir=in action=allow protocol=TCP localport=${port}`,
    needsAdmin: true,
  };
}

/** Allow every UDP port this process binds - i.e. the WebRTC media path. */
function firewallMediaCommand(program = process.execPath, platform = process.platform) {
  if (platform !== "win32") return null;
  return {
    cmd: "netsh",
    args: ["advfirewall", "firewall", "add", "rule", `name=${FIREWALL_MEDIA_RULE}`, "dir=in", "action=allow", "protocol=UDP", `program=${program}`, "profile=any"],
    hint: `netsh advfirewall firewall add rule name="${FIREWALL_MEDIA_RULE}" dir=in action=allow protocol=UDP program="${program}" profile=any`,
    needsAdmin: true,
  };
}

/** What would be installed or created, given a report. Empty means "nothing to do". */
function fixPlan(report, { platform = process.platform } = {}) {
  const fixes = [];
  const install = installerCommand(platform);

  if (!report.ffmpeg.chosen) {
    fixes.push({
      id: "ffmpeg",
      title: "Install ffmpeg",
      reason: "no usable ffmpeg found",
      command: install,
      automatic: true,
    });
  } else if (report.ffmpeg.needsNewerBuild) {
    const failure = report.ffmpeg.hardwareFailures[0];
    fixes.push({
      id: "ffmpeg-newer",
      title: "Install a current ffmpeg",
      reason: `${failure.encoder} is compiled in but cannot open (${failure.detail}) - the build is too old for this driver`,
      command: install,
      automatic: true,
    });
  }

  if (!report.audio.available) {
    fixes.push({
      id: "audio",
      title: "Windows audio capture device",
      reason: "no virtual-audio-capturer; the stream will run without sound",
      hint: "install screen-capture-recorder (github.com/rdp/screen-capture-recorder-to-video-windows-free) or add --no-audio",
      automatic: false,
    });
  }

  if (report.firewall.status === "missing") {
    fixes.push({
      id: "firewall",
      title: "Open the port in Windows Firewall",
      reason: `no inbound rule for TCP ${report.firewall.port}`,
      command: firewallCommand(report.firewall.port, platform),
      automatic: true,
      needsAdmin: true,
    });
  }

  if (report.firewall.media === "missing") {
    fixes.push({
      id: "firewall-media",
      title: "Open the video path in Windows Firewall",
      reason: "no inbound UDP rule for the bridge - browsers cannot send their connectivity checks, so the stream never starts",
      command: firewallMediaCommand(report.firewall.program, platform),
      automatic: true,
      needsAdmin: true,
    });
  }

  return fixes;
}

/** Run the automatic fixes. Anything already present never reaches this. */
function applyFixes(fixes, { run = defaultRun, log } = {}) {
  const results = [];
  for (const fix of fixes) {
    if (!fix.automatic || !fix.command) {
      results.push({ id: fix.id, applied: false, reason: "needs a human" });
      continue;
    }
    const result = safeRun(run, fix.command.cmd, fix.command.args, { timeout: 300000 });
    if (result.ok) {
      log?.info?.(`preflight fix applied: ${fix.title}`);
      results.push({ id: fix.id, applied: true });
    } else {
      const detail = lastLine(result.stderr) || lastLine(result.stdout) || "command failed";
      log?.warn?.(`preflight fix failed: ${fix.title} (${detail})`);
      results.push({ id: fix.id, applied: false, reason: detail });
    }
  }
  return results;
}

/* -------------------------------------------------------------------- cache */

function cacheSignature({ platform = process.platform, codec = "h264", source = "screen", port = 8770 }, candidates = []) {
  return JSON.stringify({ platform, codec, source, port, candidates: candidates.map((entry) => `${entry.source}:${entry.path}`) });
}

function readCache(file = CACHE_FILE, { signature, now = Date.now(), ttlMs = CACHE_TTL_MS } = {}) {
  try {
    const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
    if (!parsed || parsed.signature !== signature) return null;
    if (now - Number(parsed.at || 0) > ttlMs) return null;
    return parsed.report || null;
  } catch {
    return null;
  }
}

function writeCache(report, file = CACHE_FILE, { signature, now = Date.now() } = {}) {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `${JSON.stringify({ at: now, signature, report }, null, 2)}\n`);
    return true;
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------- report */

function formatReport(report, { colour = false } = {}) {
  const paint = (code, text) => (colour ? `\u001b[${code}m${text}\u001b[0m` : text);
  const ok = (text) => paint(32, text);
  const warn = (text) => paint(33, text);
  const lines = [];
  const pad = (text, width) => String(text).padEnd(width, " ");

  lines.push(`  ${paint(36, "Preflight")}  ${report.platform} · node ${report.node.version}`);

  if (report.ffmpeg.chosen) {
    lines.push(`  ${pad("ffmpeg", 10)}${report.ffmpeg.chosen} (${report.ffmpeg.version || "unknown"}, ${report.ffmpeg.source})`);
    const encoderLabel = report.ffmpeg.hardware ? `${report.encoder.chosen} ${ok("(hardware)")}` : `${report.encoder.chosen} ${warn("(software)")}`;
    lines.push(`  ${pad("Encoder", 10)}${encoderLabel}`);
    for (const failure of report.ffmpeg.hardwareFailures.slice(0, 3)) {
      lines.push(`  ${pad("", 10)}${warn(`${failure.encoder} unavailable`)}: ${failure.detail}`);
    }
  } else {
    lines.push(`  ${pad("ffmpeg", 10)}${warn("not found - run with --fix, or install ffmpeg yourself")}`);
    for (const candidate of report.ffmpeg.candidates.slice(0, 5)) {
      const why = (candidate.failures && candidate.failures[0] && candidate.failures[0].detail) || "did not run";
      lines.push(`  ${pad("", 10)}${candidate.path} (${candidate.source})`);
      lines.push(`  ${pad("", 12)}${why}`);
    }
  }

  lines.push(`  ${pad("Audio", 10)}${report.audio.available ? ok(report.audio.device) : warn(`off - ${report.audio.note}`)}`);
  lines.push(`  ${pad("Port", 10)}${report.port.free ? ok(`${report.port.port} free`) : warn(`${report.port.port} in use (${report.port.reason}) - try --port ${report.port.port + 1}`)}`);
  const firewallBits = [`tcp ${report.firewall.status}`];
  if (report.firewall.media !== "not-needed") firewallBits.push(`video ${report.firewall.media}`);
  const firewallOpen = report.firewall.status !== "missing" && report.firewall.media !== "missing";
  lines.push(`  ${pad("Firewall", 10)}${firewallOpen ? report.firewall.status === "not-needed" ? "not-needed" : firewallBits.join(" · ") : warn(`${firewallBits.join(" · ")} - run with --fix`)}`);

  const addresses = report.addresses.map((entry) => `${entry.address} (${entry.label})`);
  lines.push(`  ${pad("Addresses", 10)}${addresses.length ? addresses.join(" · ") : "none found (no LAN or Tailscale interface up)"}`);
  if (report.tailscale.present && report.tailscale.dnsName) {
    lines.push(`  ${pad("Tailscale", 10)}${report.tailscale.dnsName}`);
  }

  if (report.fixes.length) {
    lines.push("");
    lines.push(`  ${warn(`${report.fixes.length} thing(s) to fix`)} - run "npm run doctor -- --fix" or:`);
    for (const fix of report.fixes) {
      lines.push(`    · ${fix.title}: ${fix.reason}`);
      const hint = fix.command ? fix.command.hint : fix.hint;
      if (hint) lines.push(`      ${hint}`);
    }
  } else {
    lines.push("");
    lines.push(`  ${ok("everything needed is present - nothing to install")}`);
  }
  return lines;
}

/* ------------------------------------------------------------------ entry */

async function runPreflight({
  config = {},
  log,
  run = defaultRun,
  platform = process.platform,
  codec = config.codec || "h264",
  source = config.source || "screen",
  port = config.port || 8770,
  cacheFile = CACHE_FILE,
  cache = true,
  now = Date.now(),
  interfaces = localAddresses,
  probePortFn = probePort,
  candidates: givenCandidates,
} = {}) {
  const candidates = givenCandidates || ffmpegCandidates(config);
  const signature = cacheSignature({ platform, codec, source, port }, candidates);
  if (cache && cacheFile) {
    const cached = readCache(cacheFile, { signature, now });
    if (cached) return { ...cached, cached: true };
  }

  const ffmpeg = detectFfmpeg(config, { run, codec, candidates });
  const audio = probeAudioDevice(ffmpeg.chosen, { run, platform, source });
  const portResult = await probePortFn(port, config.bind || "0.0.0.0");
  const firewall = probeFirewall({ port, run, platform });
  const addresses = detectAddresses({ interfaces });
  const tailscale = probeTailscale({ run, addresses });

  const report = {
    platform,
    node: { version: process.version, major: Number(String(process.versions.node).split(".")[0]) },
    ffmpeg,
    encoder: { chosen: ffmpeg.encoder, hardware: ffmpeg.hardware },
    audio,
    port: { port, ...portResult },
    firewall,
    addresses,
    tailscale,
    cached: false,
  };
  report.fixes = fixPlan(report, { platform });
  // A closed firewall is a real failure, not a warning: the stream cannot start
  // with it, and the message that used to reach the user ("Negotiating video…"
  // forever) named nothing.
  const firewallBlocking = report.firewall.status === "missing" || report.firewall.media === "missing";
  report.ok = Boolean(ffmpeg.encoder) && report.port.free && !firewallBlocking;

  if (cache && cacheFile) writeCache(report, cacheFile, { signature, now });
  log?.debug?.(`preflight: ${report.ok ? "ok" : "problems found"} (${report.fixes.length} fix(es))`);
  return report;
}

module.exports = {
  CACHE_FILE,
  FIREWALL_RULE,
  FIREWALL_MEDIA_RULE,
  TAILSCALE_RANGE,
  defaultRun,
  safeRun,
  classifyAddress,
  classifyHost,
  detectAddresses,
  ffmpegCandidates,
  encoderCandidates,
  probeVersion,
  inspectVersion,
  probeAvailableEncoders,
  MIN_TRUSTED_ENCODER_LIST,
  probeEncoder,
  detectFfmpeg,
  probeAudioDevice,
  probePort,
  probeFirewall,
  probeTailscale,
  installerCommand,
  firewallCommand,
  firewallMediaCommand,
  fixPlan,
  applyFixes,
  cacheSignature,
  readCache,
  writeCache,
  formatReport,
  runPreflight,
};

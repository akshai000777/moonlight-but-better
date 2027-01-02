#!/usr/bin/env node
"use strict";

const os = require("node:os");
const { resolveConfig, saveConfigFile, saveToken, newToken, DATA_DIR } = require("../src/config");
const { createLogger } = require("../src/log");
const { runPreflight, formatReport, applyFixes, classifyHost } = require("../src/preflight");

const HELP = `
Moonlight Web bridge ${require("../package.json").version}
Streams this PC's screen to a browser over WebRTC.

Usage
  moonlight-web [options]

Capture
  --source <demo|screen>   demo shows a test pattern (no capture permissions)  [screen]
  --width <px>             capture width                                        [1920]
  --height <px>            capture height                                       [1080]
  --fps <n>                frames per second (5-120)                             [60]
  --bitrate <kbps>         video bitrate                                        [20000]
  --codec <h264|vp8>       video codec                                          [h264]
  --encoder <name|auto>    nvenc, qsv, amf, videotoolbox, vaapi, x264 ...        [auto]
  --no-audio               disable audio
  --display <display>      X11 display, Linux only                              [:0.0]
  --window <title>         capture one window instead of the desktop (Windows)
  --av-index <n>           avfoundation screen index, macOS only                  [1]
  --ffmpeg <path>          use a specific ffmpeg binary

Server
  --port <n>               HTTPS/WSS port                                       [8770]
  --bind <address>         listen address                                       [0.0.0.0]
  --http                   serve plain HTTP (no gamepad / keyboard lock)
  --token <digits>         fixed pairing code
  --reset-token            generate a new pairing code and exit
  --ice-host <address>     add a host candidate (repeatable, unusual networks)
  --online                 host the GUI publicly through a tunnel
  --tunnel <provider>      cloudflared | localtunnel | ngrok | auto          [auto]
  --no-stun                do not use STUN (LAN only)
  --no-ice-lite            let the bridge run ICE checks itself (default: the
                           browser checks, which survives Safari's hidden IPs)
  --stun <url>             STUN server to use (repeatable)   [stun:stun.l.google.com:19302]
  --no-input               view-only stream, no mouse or keyboard injection
  --log-level <level>      silent | error | warn | info | debug                 [info]
  --save                   persist the current settings to ~/.moonlight-web/config.json

Environment (checked on every start, installs nothing unless asked)
  --doctor                 check this PC and exit; exit code 1 if a stream would fail
  --fix                    with --doctor, install/create whatever is reported missing
  --no-preflight           skip the startup check entirely
  --help
`;

function parseArgs(argv) {
  const overrides = {};
  const flags = { save: false, resetToken: false, help: false, doctor: false, fix: false, noPreflight: false };
  const iceHosts = [];
  let stunServers = [];

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = () => argv[++i];
    switch (arg) {
      case "--help":
      case "-h":
        flags.help = true;
        break;
      case "--source": overrides.source = next(); break;
      case "--width": overrides.width = Number(next()); break;
      case "--height": overrides.height = Number(next()); break;
      case "--fps": overrides.fps = Number(next()); break;
      case "--bitrate": overrides.bitrateKbps = Number(next()); break;
      case "--codec": overrides.codec = String(next() || "").toLowerCase(); break;
      case "--encoder": overrides.encoder = next(); break;
      case "--audio": overrides.audio = true; break;
      case "--no-audio": overrides.audio = false; break;
      case "--display": overrides.display = next(); break;
      case "--window": overrides.windowTitle = next(); break;
      case "--av-index": overrides.avIndex = next(); break;
      case "--ffmpeg": overrides.ffmpegPath = next(); break;
      case "--port": overrides.port = Number(next()); break;
      case "--bind": overrides.bind = next(); break;
      case "--http": overrides.https = false; break;
      case "--token": overrides.token = next(); break;
      case "--reset-token": flags.resetToken = true; break;
      case "--ice-host": iceHosts.push(next()); break;
      case "--online": overrides.tunnel = overrides.tunnel || "auto"; break;
      case "--tunnel": overrides.tunnel = next() || "auto"; break;
      case "--no-stun": overrides.stun = "none"; break;
      case "--no-ice-lite": overrides.iceLite = false; break;
      case "--stun": (stunServers.length ? stunServers : (stunServers = [])).push(next()); break;
      case "--no-input": overrides.input = false; break;
      case "--log-level": overrides.logLevel = next(); break;
      case "--save": flags.save = true; break;
      case "--doctor": flags.doctor = true; break;
      case "--fix": flags.fix = true; break;
      case "--no-preflight": flags.noPreflight = true; break;
      default:
        if (arg.startsWith("--")) {
          process.stderr.write(`Unknown option: ${arg}\n`);
          process.exit(2);
        }
    }
  }
  if (iceHosts.length) overrides.iceHosts = iceHosts;
  if (stunServers.length) overrides.stun = stunServers;
  return { overrides, flags };
}

const pad = (text, width) => String(text).padEnd(width, " ");

/**
 * Each URL gets a label, because "100.91.203.101" means nothing to anyone:
 * it is the Tailscale address and it only works from another device on the
 * same tailnet, while the LAN one needs the same Wi-Fi and localhost only ever
 * works on this PC.
 */
function labelledUrls(urls) {
  return urls.map((url) => {
    const host = url.replace(/^[a-z]+:\/\//i, "").replace(/:\d+$/, "");
    return { url, label: classifyHost(host).label };
  });
}

function banner({ scheme, urls, token, source, input, hosting = "LAN only (pass --online to host it publicly)", preflight }) {
  const labelled = labelledUrls(urls);
  const lines = [
    "",
    `  Moonlight Web bridge  ·  ${os.hostname()}`,
    `  ${"-".repeat(66)}`,
    `  Open      ${pad(labelled[0].url, 36)}${labelled[0].label}`,
    ...labelled.slice(1).map((entry) => `            ${pad(entry.url, 36)}${entry.label}`),
    `  Code      ${token}`,
    `  Source    ${source}`,
    `  Input     ${input.name === "none" ? "disabled (view only)" : input.name}`,
    `  Hosting   ${hosting}`,
  ];
  if (preflight) {
    lines.push(
      `  Encoder   ${preflight.encoder.hardware ? `${preflight.encoder.chosen} (hardware)` : `${preflight.encoder.chosen || "unknown"} (software)`}`,
      `  Audio     ${preflight.audio.available ? `on (${preflight.audio.device})` : "off (no capture device - pass --audio to force)"}`,
    );
    if (preflight.fixes.length) {
      lines.push(`  Fixes     ${preflight.fixes.length} thing(s) missing - run "npm run doctor" for details`);
    }
  }
  lines.push(
    `  ${"-".repeat(66)}`,
    scheme === "https"
      ? `  The certificate is self-signed: accept the browser warning once.`
      : `  Plain HTTP: gamepads and keyboard lock stay disabled. Use HTTPS for the full experience.`,
    `  Keep this window open while you play. Ctrl+C stops the bridge.`,
    "",
  );
  process.stdout.write(`${lines.join("\n")}\n`);
}

/**
 * Use what the environment check found, but never override a flag the user
 * typed. This is the part that makes `npm start` work on a PC whose bundled
 * ffmpeg cannot open NVENC: the check finds the ffmpeg that can, and the
 * encoder it actually proved.
 */
function applyPreflight(report, { config, overrides, log }) {
  if (report.ffmpeg.chosen && !overrides.ffmpegPath && report.ffmpeg.chosen !== config.ffmpegPath) {
    config.ffmpegPath = report.ffmpeg.chosen;
    log.debug(`using ffmpeg at ${report.ffmpeg.chosen}`);
  }
  if (report.encoder.chosen && String(config.encoder) === "auto") {
    config.encoder = report.encoder.chosen;
    // Reuse the flag set that passed the probe. Some drivers take the plain
    // flags and reject the tuned ones, and the session used to find that out by
    // failing.
    if (Array.isArray(report.encoder.encoderFlags)) config.encoderFlags = report.encoder.encoderFlags;
  }
  // A Windows PC with no virtual-audio-capturer used to kill the session before
  // a single frame was encoded. Stream video-only instead, and say why.
  if (!report.audio.available && overrides.audio === undefined && config.audio) {
    config.audio = false;
    log.warn(`audio disabled: ${report.audio.note}`);
  }
  return report;
}

async function main() {
  const { overrides, flags } = parseArgs(process.argv.slice(2));
  if (flags.help) {
    process.stdout.write(`${HELP}\n`);
    return;
  }

  if (flags.resetToken) {
    const token = newToken();
    saveToken(token);
    process.stdout.write(`New pairing code: ${token}\n`);
    return;
  }

  const log = createLogger(process.argv.includes("--log-level") ? overrides.logLevel : "info");
  const config = resolveConfig(overrides);

  if (flags.doctor) {
    const report = await runPreflight({ config, log, cache: false });
    process.stdout.write(`\n${formatReport(report, { colour: Boolean(process.stdout.isTTY) }).join("\n")}\n\n`);
    if (flags.fix) {
      if (!report.fixes.length) {
        process.stdout.write("  Nothing to install - everything the bridge needs is already present.\n\n");
      } else {
        const results = applyFixes(report.fixes, { log });
        for (const result of results) {
          const state = result.applied ? "done  " : "manual";
          process.stdout.write(`  ${state}  ${result.id}${result.reason ? `  (${result.reason})` : ""}\n`);
        }
        process.stdout.write('\n  Run "npm run doctor" again to confirm.\n\n');
      }
    }
    process.exit(report.ok ? 0 : 1);
  }

  if (flags.save) {
    saveConfigFile(config);
    log.info(`settings saved to ${DATA_DIR}/config.json`);
  }

  // Cheap (cached for 12h) and it decides which ffmpeg and encoder to use.
  let preflight = null;
  if (!flags.noPreflight) {
    try {
      preflight = await runPreflight({ config, log });
      applyPreflight(preflight, { config, overrides, log });
      const blocking = preflight.fixes.filter((fix) => fix.id !== "audio");
      if (blocking.length) {
        log.warn(`${blocking.length} environment problem(s) - run "npm run doctor", or "npm run doctor -- --fix" to install what is missing`);
      }
    } catch (error) {
      preflight = null;
      log.debug(`environment check skipped: ${error.message}`);
    }
  }

  // Required lazily so --help and --reset-token work before `npm install`.
  const { createBridge } = require("../src/server");
  const bridge = await createBridge({ config, log });
  let listening;
  try {
    listening = await bridge.listen();
  } catch (error) {
    if (error && (error.code === "EADDRINUSE" || /EADDRINUSE/.test(String(error.message)))) {
      process.stderr.write(
        `\n  Port ${config.port} is already in use - another bridge may still be running.\n` +
          `  Stop it, or start this one on a free port:  npm start -- --port ${config.port + 1}\n\n`,
      );
      await bridge.close().catch(() => {});
      process.exit(1);
    }
    throw error;
  }
  const { urls, tunnelReady } = listening;
  banner({
    scheme: urls[0].split(":")[0],
    urls,
    token: bridge.token,
    source: config.source,
    input: bridge.injector,
    hosting: config.tunnel ? "opening a public tunnel…" : undefined,
    preflight,
  });

  if (config.tunnel) {
    tunnelReady.then((info) => {
      if (!info) {
        process.stdout.write("  The public tunnel could not be opened; the LAN address above still works.\n\n");
        return;
      }
      const lines = [
        `  ${"-".repeat(52)}`,
        `  Public    ${info.url}`,
        `  Provider  ${info.provider}`,
        `  Open that URL on any device, anywhere, and use the same code.`,
        `  Only the page and signalling travel through the tunnel; video needs`,
        `  STUN or a forwarded UDP port to connect from outside your network.`,
        `  ${"-".repeat(52)}`,
        "",
      ];
      process.stdout.write(`${lines.join("\n")}\n`);
    });
  }

  const shutdown = async () => {
    process.stdout.write("\n  Stopping...\n");
    await bridge.close();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((error) => {
  process.stderr.write(`\n  ${error.message}\n\n`);
  process.exit(1);
});

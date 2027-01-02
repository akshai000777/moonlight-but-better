#!/usr/bin/env node
"use strict";

const os = require("node:os");
const { resolveConfig, saveConfigFile, saveToken, newToken, DATA_DIR } = require("../src/config");
const { createLogger } = require("../src/log");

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
  --stun <url>             STUN server to use (repeatable)   [stun:stun.l.google.com:19302]
  --no-input               view-only stream, no mouse or keyboard injection
  --log-level <level>      silent | error | warn | info | debug                 [info]
  --save                   persist the current settings to ~/.moonlight-web/config.json
  --help
`;

function parseArgs(argv) {
  const overrides = {};
  const flags = { save: false, resetToken: false, help: false };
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
      case "--stun": (stunServers.length ? stunServers : (stunServers = [])).push(next()); break;
      case "--no-input": overrides.input = false; break;
      case "--log-level": overrides.logLevel = next(); break;
      case "--save": flags.save = true; break;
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

function banner({ scheme, urls, token, source, input, hosting = "LAN only (pass --online to host it publicly)" }) {
  const lines = [
    "",
    `  Moonlight Web bridge  ·  ${os.hostname()}`,
    `  ${"-".repeat(52)}`,
    `  Open      ${urls[0]}`,
    ...urls.slice(1).map((url) => `            ${url}`),
    `  Code      ${token}`,
    `  Source    ${source}`,
    `  Input     ${input.name === "none" ? "disabled (view only)" : input.name}`,
    `  Hosting   ${hosting}`,
    `  ${"-".repeat(52)}`,
    scheme === "https"
      ? `  The certificate is self-signed: accept the browser warning once.`
      : `  Plain HTTP: gamepads and keyboard lock stay disabled. Use HTTPS for the full experience.`,
    `  Keep this window open while you play. Ctrl+C stops the bridge.`,
    "",
  ];
  process.stdout.write(`${lines.join("\n")}\n`);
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

  if (flags.save) {
    saveConfigFile(config);
    log.info(`settings saved to ${DATA_DIR}/config.json`);
  }

  // Required lazily so --help and --reset-token work before `npm install`.
  const { createBridge } = require("../src/server");
  const bridge = await createBridge({ config, log });
  const { urls, tunnelReady } = await bridge.listen();
  banner({
    scheme: urls[0].split(":")[0],
    urls,
    token: bridge.token,
    source: config.source,
    input: bridge.injector,
    hosting: config.tunnel ? "opening a public tunnel…" : undefined,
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

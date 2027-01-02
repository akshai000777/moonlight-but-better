"use strict";

const { spawn, execFileSync } = require("node:child_process");

/**
 * Public hosting for the GUI.
 *
 * The bridge serves the page on the LAN; a tunnel gives it a public HTTPS URL so
 * any phone, anywhere, can open it. Three providers are supported, in the order
 * they are tried: cloudflared (quick tunnel, no account), localtunnel (npm), and
 * ngrok (account required).
 *
 * Only the page and the signalling socket go through the tunnel. The video is a
 * direct WebRTC peer connection, so STUN has to find a path between the browser
 * and this machine - see the "over the internet" notes in the README.
 */

const PROVIDERS = ["cloudflared", "localtunnel", "ngrok"];
const TUNNEL_TIMEOUT_MS = 30000;

const URL_PATTERNS = {
  cloudflared: /(https:\/\/[a-z0-9-]+\.trycloudflare\.com)/i,
  localtunnel: /your url is:\s*(https:\/\/\S+)/i,
  // ngrok reports either JSON ({"url":"https://…"}) or logfmt (url=https://…).
  ngrok: /url\s*[:=]\s*"?\s*(https:\/\/[^\s"]+)/i,
};

/** Pull a public URL out of one line of provider output. */
function parseTunnelUrl(provider, chunk) {
  const pattern = URL_PATTERNS[provider];
  if (!pattern) return null;
  const match = pattern.exec(String(chunk || ""));
  if (!match) return null;
  return match[1].replace(/\/+$/, "");
}

/** Is the provider's CLI on PATH? */
function hasBinary(binary) {
  const finder = process.platform === "win32" ? "where" : "which";
  try {
    execFileSync(finder, [binary], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

function npxBinary() {
  return process.platform === "win32" ? "npx.cmd" : "npx";
}

/** The command each provider needs, as { binary, args }. */
function buildTunnelCommand(provider, { port, secure = true }) {
  const origin = `${secure ? "https" : "http"}://localhost:${port}`;
  switch (provider) {
    case "cloudflared": {
      const args = ["tunnel", "--no-autoupdate", "--url", origin];
      // The origin certificate is self-signed; cloudflared must not verify it.
      if (secure) args.push("--no-tls-verify");
      return { binary: "cloudflared", args };
    }
    case "localtunnel":
      return { binary: npxBinary(), args: ["--yes", "localtunnel", "--port", String(port)] };
    case "ngrok":
      return { binary: "ngrok", args: ["http", String(port), "--log", "stdout", "--log-format", "logfmt"] };
    default:
      return null;
  }
}

/** First provider that is actually usable on this machine. */
function pickProvider(requested, log) {
  if (requested && requested !== "auto") return requested;
  for (const provider of PROVIDERS) {
    if (provider === "localtunnel") {
      // Shipped through npx, so it only needs npm - always a candidate.
      return provider;
    }
    if (hasBinary(provider)) return provider;
  }
  log?.warn("No tunnel provider found (install cloudflared or ngrok, or allow npx)");
  return "localtunnel";
}

class Tunnel {
  constructor({ provider = "auto", port, secure = true, log }) {
    this.requested = provider;
    this.port = port;
    this.secure = secure;
    this.log = log;
    this.provider = null;
    this.url = null;
    this.child = null;
    this.stopped = false;
  }

  /** Start the tunnel and resolve with the public URL (or reject on timeout). */
  async start() {
    const provider = pickProvider(this.requested, this.log);
    this.provider = provider;
    const command = buildTunnelCommand(provider, { port: this.port, secure: this.secure });
    if (!command) throw new Error(`Unknown tunnel provider: ${provider}`);

    this.log?.info(`Opening a public tunnel with ${provider}…`);

    return new Promise((resolve, reject) => {
      let settled = false;
      const child = spawn(command.binary, command.args, {
        stdio: ["ignore", "pipe", "pipe"],
        windowsHide: true,
        env: { ...process.env, NO_COLOR: "1" },
      });
      this.child = child;

      const finish = (error, url) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (error) {
          this.stop();
          reject(error);
        } else {
          this.url = url;
          resolve({ url, provider });
        }
      };

      const timer = setTimeout(() => {
        finish(new Error(`The ${provider} tunnel did not report a URL in ${TUNNEL_TIMEOUT_MS / 1000}s`));
      }, TUNNEL_TIMEOUT_MS);

      const onOutput = (chunk) => {
        const text = String(chunk);
        for (const line of text.split("\n")) {
          if (line.trim()) this.log?.debug(`${provider}: ${line.trim()}`);
        }
        const url = parseTunnelUrl(provider, text);
        if (url) {
          this.log?.info(`Public URL: ${url}`);
          finish(null, url);
        }
      };

      child.stdout.on("data", onOutput);
      child.stderr.on("data", onOutput);

      child.on("error", (error) => {
        finish(new Error(`${provider} could not start: ${error.message}`));
      });

      child.on("exit", (code) => {
        if (this.stopped) return;
        finish(new Error(`${provider} exited (code ${code}) before publishing a URL`));
      });
    });
  }

  stop() {
    this.stopped = true;
    if (!this.child) return;
    try {
      this.child.kill("SIGTERM");
    } catch {
      /* already gone */
    }
    this.child = null;
    this.url = null;
  }

  status() {
    return this.url ? { url: this.url, provider: this.provider } : null;
  }
}

module.exports = { Tunnel, parseTunnelUrl, buildTunnelCommand, pickProvider, PROVIDERS, URL_PATTERNS };

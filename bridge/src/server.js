"use strict";

const fs = require("node:fs");
const http = require("node:http");
const https = require("node:https");
const os = require("node:os");
const path = require("node:path");
const { WebSocketServer } = require("ws");
const { MjpegStream } = require("./mjpeg");
const { Session } = require("./session");
const { createInjector } = require("./inject");
const { resolveFfmpeg, probeEncoders } = require("./capture");
const { ensureCertificate } = require("./cert");
const { createLogger } = require("./log");
const { getOrCreateToken, localAddresses } = require("./config");
const { Tunnel } = require("./tunnel");
const { PairingLimiter } = require("./ratelimit");

const VERSION = "18.3.5";
const PROTOCOL = 1;
const MAX_MESSAGE_BYTES = 512 * 1024;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
};

function safeJoin(root, urlPath) {
  const decoded = decodeURIComponent(urlPath.split("?")[0]);
  const candidate = path.normalize(path.join(root, decoded));
  if (!candidate.startsWith(path.normalize(root))) return null;
  return candidate;
}

function serveStatic(webRoot) {
  return (req, res) => {
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405, { Allow: "GET, HEAD" });
      res.end();
      return;
    }
    const urlPath = req.url === "/" ? "/index.html" : req.url;
    let file = safeJoin(webRoot, urlPath);
    if (!file) {
      res.writeHead(400).end("Bad request");
      return;
    }
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      // Single page app: unknown paths fall back to the shell.
      file = path.join(webRoot, "index.html");
    }
    fs.readFile(file, (error, data) => {
      if (error) {
        res.writeHead(404, { "Content-Type": "text/plain" }).end("Not found");
        return;
      }
      const extension = path.extname(file).toLowerCase();
      const headers = {
        "Content-Type": MIME[extension] || "application/octet-stream",
        "Content-Length": data.length,
        "Cache-Control": extension === ".html" ? "no-cache" : "public, max-age=300",
      };
      if (extension === ".js" || extension === ".css" || extension === ".html") headers["Service-Worker-Allowed"] = "/";
      res.writeHead(200, headers);
      if (req.method === "HEAD") res.end();
      else res.end(data);
    });
  };
}

/**
 * The bridge: serves the client bundle, upgrades /signal to WebSocket, and
 * turns an offer into a live stream from this machine.
 */
async function createBridge(options = {}) {
  const log = options.log || createLogger(options.logLevel || "info");
  const config = options.config || {};
  const webRoot = options.webRoot || path.join(__dirname, "..", "..", "web");

  const ffmpeg = resolveFfmpeg(config, log);
  if (!ffmpeg) {
    throw new Error("ffmpeg not found. Install ffmpeg, or run `npm install` inside bridge/ to use the bundled build.");
  }
  const encoders = probeEncoders(ffmpeg.path);
  log.info(`ffmpeg ${ffmpeg.version} at ${ffmpeg.path}`);

  const injector = createInjector(config, log);
  const { token, created } = getOrCreateToken(config);
  if (created) log.info(`Pairing code generated: ${token}`);

  const handler = serveStatic(webRoot);
  const limiter = new PairingLimiter();
  let tunnel = null;

  const requestHandler = (req, res) => {
    if (req.url === "/health") {
      const publicStatus = tunnel ? tunnel.status() : null;
      res
        .writeHead(200, { "Content-Type": "application/json" })
        .end(
          JSON.stringify({
            ok: true,
            version: VERSION,
            protocol: PROTOCOL,
            online: Boolean(publicStatus),
            publicUrl: publicStatus ? publicStatus.url : null,
            tunnel: publicStatus ? publicStatus.provider : null,
            stun: (config.stun || []).length,
          }),
        );
      return;
    }
    handler(req, res);
  };

  let server;
  let scheme = "http";
  if (config.https) {
    try {
      const { cert, key } = ensureCertificate(log);
      server = https.createServer({ cert, key }, requestHandler);
      scheme = "https";
      log.debug("TLS enabled with a self-signed certificate");
    } catch (error) {
      log.warn(`Could not enable HTTPS (${error.message}); falling back to HTTP. Browsers will not expose gamepads on plain HTTP.`);
    }
  }
  if (!server) server = http.createServer(requestHandler);

  // Two sockets now (signalling and the compatibility picture), so the upgrade is
  // routed by hand: with two `path`-scoped servers on one HTTP server, whichever
  // listener runs first aborts a request that is not its own.
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE_BYTES });

  // The compatibility picture. Same pairing code, different socket, and no
  // WebRTC anywhere near it: a browser that will not decode the H.264 stream
  // can still draw a JPEG, and that is the difference between a black stage and
  // a usable one.
  const mjpeg = new MjpegStream({ ffmpegPath: ffmpeg.path, config, log });
  const mjpegWss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });
  server.on("upgrade", (request, socket, head) => {
    const pathname = new URL(String(request.url || "/"), "http://bridge.invalid").pathname;
    if (pathname === "/signal") {
      wss.handleUpgrade(request, socket, head, (ws) => wss.emit("connection", ws, request));
    } else if (pathname === "/mjpeg") {
      mjpegWss.handleUpgrade(request, socket, head, (ws) => mjpegWss.emit("connection", ws, request));
    } else {
      socket.destroy();
    }
  });
  mjpegWss.on("error", (error) => log.warn(`compatibility picture socket: ${error.message}`));
  mjpegWss.on("connection", (socket, request) => {
    const url = new URL(String(request.url || "/mjpeg"), "http://bridge.invalid");
    const supplied = url.searchParams.get("token") || "";
    if (String(supplied) !== String(token)) {
      log.warn("refused: compatibility picture with the wrong pairing code");
      socket.close(4401, "pairing code");
      return;
    }
    // The config is read at attach time so a viewer that connects after the
    // session started still gets the session's source, not the defaults.
    mjpeg.config = { ...config, ...(currentConfig || {}) };
    mjpeg.attach(socket);
  });
  let currentConfig = null;
  // ws re-emits the HTTP server's errors (a busy port, for one) on its own
  // emitter. Without a listener that becomes an uncaught exception, which
  // used to dump a stack trace before listen() could reject with EADDRINUSE.
  wss.on("error", (error) => log.warn(`signalling server error: ${error.message}`));
  const sessions = new Set();

  wss.on("connection", (socket, request) => {
    // Behind a tunnel every connection appears to come from localhost, so the
    // forwarded address is what the pairing limiter must count.
    const forwarded = String(request.headers["cf-connecting-ip"] || request.headers["x-forwarded-for"] || "").split(",")[0].trim();
    const remote = forwarded || request.socket.remoteAddress;
    log.info(`client connected from ${remote}`);
    let session = null;

    const reply = (payload) => {
      if (socket.readyState === 1) socket.send(JSON.stringify(payload));
    };

    const fail = (message, detail) => {
      log.warn(`refused: ${message}`);
      reply({ type: "error", message, detail });
      socket.close();
    };

    socket.on("message", async (raw) => {
      let message;
      try {
        message = JSON.parse(String(raw));
      } catch {
        reply({ type: "error", message: "Malformed message" });
        return;
      }

      if (message.type === "hello") {
        reply({
          type: "welcome",
          protocol: PROTOCOL,
          version: VERSION,
          hostname: os.hostname(),
          platform: process.platform,
          requiresToken: true,
          input: { available: injector.name !== "none", backend: injector.name },
          publicUrl: tunnel ? tunnel.status()?.url || null : null,
          source: config.source,
          defaults: {
            fps: config.fps,
            bitrateKbps: config.bitrateKbps,
            width: config.width,
            height: config.height,
            audio: config.audio,
            codec: config.codec === "vp8" ? "vp8" : "h264",
          },
        });
        return;
      }

      if (message.type === "start") {
        currentConfig = message.config || null;
        if (session) {
          reply({ type: "error", message: "This connection already has a session" });
          return;
        }
        const lockedMs = limiter.lockedFor(remote);
        if (lockedMs > 0) {
          fail("Too many wrong codes", `Try again in ${Math.ceil(lockedMs / 60000)} minute(s)`);
          return;
        }
        if (String(message.token || "") !== String(token)) {
          const justLocked = limiter.fail(remote);
          if (justLocked) {
            log.warn(`Locked out ${remote} after too many wrong pairing codes`);
            fail("Too many wrong codes", "Try again in 5 minutes");
            return;
          }
          fail("Wrong pairing code", "The code is printed in the bridge terminal and stored in ~/.moonlight-web/token");
          return;
        }
        limiter.succeed(remote);
        session = new Session({ config, log, ffmpeg: ffmpeg.path, encoders, injector });
        sessions.add(session);
        try {
          const { sdp, info } = await session.start(message.config || {});
          reply({ type: "offer", sdp, info });
        } catch (error) {
          log.error(`could not start the stream: ${error.message}`);
          session.stop("start failed");
          sessions.delete(session);
          session = null;
          fail("The stream could not start", error.message);
        }
        return;
      }

      if (message.type === "answer") {
        if (!session) {
          reply({ type: "error", message: "Send start before answer" });
          return;
        }
        try {
          await session.acceptAnswer(message.sdp);
          reply({ type: "streaming" });
        } catch (error) {
          log.error(`failed to apply the answer: ${error.message}`);
          reply({ type: "error", message: "The browser answer was rejected", detail: error.message });
        }
        return;
      }

      if (message.type === "stats") {
        reply({ type: "stats", ...(session ? session.stats() : { connection: "none" }) });
        return;
      }

      if (message.type === "stop") {
        if (session) {
          session.stop("client request");
          sessions.delete(session);
          session = null;
        }
        reply({ type: "stopped" });
        return;
      }
    });

    socket.on("close", () => {
      if (session) {
        session.stop("client disconnected");
        sessions.delete(session);
        session = null;
      }
      log.info("client disconnected");
    });

    socket.on("error", (error) => log.debug(`socket error: ${error.message}`));
  });

  /**
   * Publish the GUI through a tunnel so it can be opened from any network.
   * Resolves with { url, provider } or null when no tunnel was requested, and
   * never rejects: a failed tunnel must not stop the LAN server.
   */
  async function startTunnel() {
    if (!config.tunnel) return null;
    const port = server.address()?.port;
    if (!port) return null;
    tunnel = new Tunnel({ provider: config.tunnel, port, secure: scheme === "https", log });
    try {
      const { url, provider } = await tunnel.start();
      log.info(`Hosted online: ${url} (${provider})`);
      return { url, provider };
    } catch (error) {
      log.warn(`Could not host online: ${error.message}`);
      tunnel = null;
      return null;
    }
  }

  function listen() {
    return new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(config.port, config.bind, () => {
        const address = server.address();
        const urls = [`${scheme}://localhost:${address.port}`];
        for (const ip of localAddresses()) urls.push(`${scheme}://${ip}:${address.port}`);
        // Opened in the background so the banner appears immediately.
        const tunnelReady = config.tunnel ? startTunnel() : Promise.resolve(null);
        resolve({ port: address.port, scheme, urls, token, tunnelReady });
      });
    });
  }

  async function close() {
    if (tunnel) tunnel.stop();
    mjpeg.dispose();
    for (const session of sessions) session.stop("server shutdown");
    sessions.clear();
    injector.close();
    await new Promise((resolve) => wss.close(resolve));
    await new Promise((resolve) => mjpegWss.close(resolve));
    await new Promise((resolve) => server.close(resolve));
  }

  return {
    server,
    listen,
    close,
    config,
    token,
    log,
    version: VERSION,
    protocol: PROTOCOL,
    ffmpeg: ffmpeg.path,
    injector,
    startTunnel,
    mjpeg,
    publicUrl: () => (tunnel ? tunnel.status()?.url || null : null),
    stun: config.stun || [],
  };
}

module.exports = { createBridge, serveStatic, safeJoin, VERSION, PROTOCOL };

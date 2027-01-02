// Signalling client for the Moonlight Web bridge (protocol v1).

const SIGNAL_PATH = "/signal";
const DEFAULT_PORT = 8770;

/**
 * Turn whatever the user typed into absolute URLs.
 * Accepts "192.168.1.20:8770", "my-pc", "https://192.168.1.20:8770".
 */
export function parseTarget(raw, pageProtocol, pageLocation) {
  // Defaults are evaluated lazily so the module also loads outside a browser
  // (unit tests, prerendering).
  const protocol = pageProtocol || (typeof location !== "undefined" ? location.protocol : "https:");
  const page = pageLocation || (typeof location !== "undefined" ? location : { protocol, hostname: "", port: "" });
  const input = String(raw || "").trim().replace(/\/+$/, "");
  if (!input) return null;

  let explicit = null;
  let rest = input;
  const match = /^(https?):\/\/(.*)$/i.exec(input);
  if (match) {
    explicit = match[1].toLowerCase();
    rest = match[2];
  }
  rest = rest.split("/")[0];

  let host = rest;
  let port = String(DEFAULT_PORT);
  const portMatch = /^(.*):(\d{2,5})$/.exec(rest);
  if (portMatch) {
    host = portMatch[1];
    port = portMatch[2];
  } else if (explicit || (host === page.hostname && !page.port)) {
    // No port typed: either the user wrote a full URL ("https://quiet-river-1234
    // .trycloudflare.com", what --online prints) or this page is read through a
    // reverse proxy. Both already serve the GUI on the scheme's default port, so
    // do not invent :8770 - a tunnel never listens there.
    port = "";
  }
  if (!host) return null;

  const hostPort = port ? `${host}:${port}` : host;

  const securePage = protocol === "https:";
  // A bridge defaults to HTTPS, so guess that; on a plain-HTTP page try HTTP
  // first because ws:// from http:// is always allowed.
  const preferred = explicit || (securePage ? "https" : "http");
  const alternate = preferred === "https" ? "http" : "https";

  const build = (scheme) => ({
    scheme,
    origin: `${scheme}://${hostPort}`,
    signal: `${scheme === "https" ? "wss" : "ws"}://${hostPort}${SIGNAL_PATH}`,
  });

  return {
    host,
    port,
    primary: build(preferred),
    alternate: build(alternate),
  };
}

/**
 * The address of the bridge's own GUI for whatever the user typed. This is what
 * the "open on this device" launcher navigates to, so it is kept pure and
 * unit tested.
 */
export function guiUrl(raw, pageProtocol, pageLocation) {
  const target = parseTarget(raw, pageProtocol, pageLocation);
  return target ? `${target.primary.origin}/` : null;
}

export class BridgeError extends Error {
  constructor(message, detail) {
    super(message);
    this.name = "BridgeError";
    this.detail = detail;
  }
}

/**
 * One WebSocket to the bridge. `request()` correlates replies by message type
 * and surfaces the bridge's `error` messages as rejected promises.
 */
export class BridgeClient {
  constructor() {
    this.socket = null;
    this.waiters = [];
    this.inbox = [];
    this.closed = false;
    this.welcome = null;
  }

  async connect(urls, timeoutMs = 6000) {
    let lastError = new Error("Could not reach the bridge");
    for (const url of urls) {
      try {
        await this.open(url, timeoutMs);
        // Remembered so the compatibility picture can open its socket on the
        // same origin and scheme that actually worked, not the one we guessed.
        this.signalUrl = url;
        return url;
      } catch (error) {
        lastError = error;
      }
    }
    throw lastError;
  }

  open(url, timeoutMs) {
    return new Promise((resolve, reject) => {
      let settled = false;
      let socket;
      try {
        socket = new WebSocket(url);
      } catch (error) {
        reject(new BridgeError("That address is not valid", error.message));
        return;
      }
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        try {
          socket.close();
        } catch {
          /* ignore */
        }
        reject(new BridgeError("The bridge did not answer", `${url} timed out after ${timeoutMs} ms`));
      }, timeoutMs);

      socket.onopen = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        this.socket = socket;
        this.closed = false;
        resolve();
      };

      socket.onerror = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(new BridgeError("Could not reach the bridge", `No response from ${url}`));
      };

      socket.onclose = (event) => {
        this.closed = true;
        for (const waiter of this.waiters.splice(0)) {
          clearTimeout(waiter.timer);
          waiter.reject(new BridgeError("The connection closed", event.reason || "bridge went away"));
        }
        if (this.onClose) this.onClose(event);
      };

      socket.onmessage = (event) => this.handleMessage(event.data);
    });
  }

  handleMessage(raw) {
    let message;
    try {
      message = JSON.parse(String(raw));
    } catch {
      return;
    }

    if (message.type === "error") {
      const error = new BridgeError(message.message || "The bridge refused the request", message.detail);
      const waiter = this.waiters.shift();
      if (waiter) {
        clearTimeout(waiter.timer);
        waiter.reject(error);
      }
      if (this.onError) this.onError(error);
      return;
    }

    if (message.type === "welcome") this.welcome = message;

    const index = this.waiters.findIndex((waiter) => waiter.type === message.type);
    if (index !== -1) {
      const [waiter] = this.waiters.splice(index, 1);
      clearTimeout(waiter.timer);
      waiter.resolve(message);
      return;
    }
    this.inbox.push(message);
    if (this.onMessage) this.onMessage(message);
  }

  waitFor(type, timeoutMs = 10000) {
    const seen = this.inbox.findIndex((message) => message.type === type);
    if (seen !== -1) return Promise.resolve(this.inbox.splice(seen, 1)[0]);
    return new Promise((resolve, reject) => {
      const waiter = { type, resolve, reject, timer: null };
      waiter.timer = setTimeout(() => {
        const index = this.waiters.indexOf(waiter);
        if (index !== -1) this.waiters.splice(index, 1);
        reject(new BridgeError(`Timed out waiting for ${type}`, "the bridge stopped responding"));
      }, timeoutMs);
      this.waiters.push(waiter);
    });
  }

  send(payload) {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
      throw new BridgeError("Not connected", "the signalling socket is closed");
    }
    this.socket.send(JSON.stringify(payload));
  }

  async hello() {
    this.send({ type: "hello" });
    return this.waitFor("welcome", 6000);
  }

  async start({ token, config }) {
    this.send({ type: "start", token, config });
    return this.waitFor("offer", 45000);
  }

  async answer(sdp) {
    this.send({ type: "answer", sdp });
    return this.waitFor("streaming", 20000);
  }

  stop() {
    try {
      if (this.socket && this.socket.readyState === WebSocket.OPEN) this.send({ type: "stop" });
    } catch {
      /* already gone */
    }
    this.close();
  }

  close() {
    if (this.socket) {
      try {
        this.socket.close();
      } catch {
        /* ignore */
      }
      this.socket = null;
    }
  }
}

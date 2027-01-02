// The compatibility picture: MJPEG frames over a WebSocket, drawn to a canvas.
//
// This is what gets a phone its picture when its own H.264 decoder refuses the
// WebRTC stream - which is exactly what an iPhone did for two releases while
// the HUD cheerfully reported 15 Mbps. A JPEG cannot be refused the same way:
// createImageBitmap plus drawImage is the oldest, least opinionated path a
// browser has.

/** `wss://host/signal` -> `wss://host/mjpeg?token=…`, keeping the scheme. */
export function mjpegUrl(signalUrl, token) {
  const base = String(signalUrl || "").replace(/\/signal(\?.*)?$/, "");
  if (!base) return null;
  const query = token ? `?token=${encodeURIComponent(token)}` : "";
  return `${base}/mjpeg${query}`;
}

/**
 * Split a JPEG byte stream on its markers.
 *
 * The bridge already sends one whole JPEG per message, so this normally returns
 * a single frame - but it is the same parser the bridge runs, and a proxy that
 * coalesces two messages must not corrupt the picture.
 */
export function splitJpegFrames(bytes) {
  const frames = [];
  const input = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || 0);
  let start = -1;
  for (let index = 0; index < input.length - 1; index += 1) {
    if (input[index] === 0xff && input[index + 1] === 0xd8) start = index;
    else if (input[index] === 0xff && input[index + 1] === 0xd9 && start >= 0) {
      frames.push(input.subarray(start, index + 2));
      start = -1;
      index += 1;
    }
  }
  return frames;
}

export class MjpegViewer {
  constructor({ url, canvas, onFrame, onError, onOpen }) {
    this.url = url;
    this.canvas = canvas;
    this.onFrame = onFrame;
    this.onError = onError;
    this.onOpen = onOpen;
    this.socket = null;
    this.context = canvas?.getContext?.("2d") || null;
    this.busy = false;
    this.frames = 0;
    this.width = 0;
    this.height = 0;
    this.closed = false;
  }

  open() {
    if (this.socket || !this.url) return;
    let socket;
    try {
      socket = new WebSocket(this.url);
    } catch (error) {
      this.onError?.(error.message);
      return;
    }
    socket.binaryType = "blob";
    this.socket = socket;
    socket.onopen = () => this.onOpen?.();
    socket.onerror = () => this.onError?.("the compatibility stream could not be reached");
    socket.onclose = (event) => {
      this.socket = null;
      if (!this.closed && event.code !== 1000) {
        this.onError?.(event.reason || `compatibility stream closed (${event.code})`);
      }
    };
    socket.onmessage = (event) => {
      if (typeof event.data === "string") {
        // The bridge reports encoder failures as JSON on the same socket.
        try {
          const message = JSON.parse(event.data);
          if (message.type === "error") this.onError?.(message.message);
        } catch {
          /* not for us */
        }
        return;
      }
      this.receive(event.data);
    };
  }

  async receive(data) {
    // One draw at a time: a phone that cannot keep up should see the newest
    // frame, not a queue of stale ones.
    if (this.busy || !this.context) return;
    this.busy = true;
    try {
      const bitmap = await this.decode(data);
      if (!bitmap) return;
      if (this.canvas.width !== bitmap.width || this.canvas.height !== bitmap.height) {
        this.canvas.width = bitmap.width;
        this.canvas.height = bitmap.height;
        this.width = bitmap.width;
        this.height = bitmap.height;
      }
      this.context.drawImage(bitmap, 0, 0);
      this.frames += 1;
      this.onFrame?.({ frames: this.frames, width: bitmap.width, height: bitmap.height });
      bitmap.close?.();
    } catch (error) {
      this.onError?.(`could not draw a frame: ${error.message}`);
    } finally {
      this.busy = false;
    }
  }

  /**
   * Blob -> drawable. createImageBitmap is the fast path; the object-URL path
   * is the one that still works on an older WebKit.
   */
  decode(data) {
    if (typeof createImageBitmap === "function") {
      return createImageBitmap(data).catch(() => this.decodeWithImage(data));
    }
    return this.decodeWithImage(data);
  }

  decodeWithImage(data) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(data);
      const image = new Image();
      image.onload = () => {
        URL.revokeObjectURL(url);
        resolve(image);
      };
      image.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error("the frame was not a decodable JPEG"));
      };
      image.src = url;
    });
  }

  close() {
    this.closed = true;
    const socket = this.socket;
    this.socket = null;
    if (socket) {
      try {
        socket.close(1000, "bye");
      } catch {
        /* already gone */
      }
    }
  }
}

// Tiny localStorage-backed settings store. Everything here is client-side only.

const KEY = "moonlight-web.settings.v1";

export const DEFAULTS = {
  host: "",
  token: "",
  width: 1920,
  height: 1080,
  fps: 60,
  bitrateKbps: 20000,
  codec: "h264",
  audio: true,
  showStats: true,
  touch: false,
  // Off by default: the WebRTC path is the good one, and the compatibility
  // picture is for the browsers that refuse it (and is switched on by itself
  // when one does).
  compat: false,
};

let cache = null;

export function loadSettings() {
  if (cache) return cache;
  let stored = {};
  try {
    stored = JSON.parse(localStorage.getItem(KEY) || "{}") || {};
  } catch {
    stored = {};
  }
  cache = { ...DEFAULTS, ...stored };
  return cache;
}

export function saveSettings(patch) {
  cache = { ...loadSettings(), ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(cache));
  } catch {
    /* private mode: settings simply do not persist */
  }
  return cache;
}

/** Remember the last successful host/code so the next visit is one click. */
export function rememberTarget(host, token) {
  saveSettings({ host, token });
}

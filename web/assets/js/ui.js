// DOM helpers: element lookup, screen switching, status pill, toasts, settings UI.

export const $ = (id) => document.getElementById(id);

export const el = {
  screenConnect: $("screen-connect"),
  screenSession: $("screen-session"),
  statusPill: $("status-pill"),
  statusText: $("status-text"),
  connectForm: $("connect-form"),
  inputHost: $("input-host"),
  inputToken: $("input-token"),
  hostHelp: $("host-help"),
  btnConnect: $("btn-connect"),
  connectError: $("connect-error"),
  connectNote: $("connect-note"),
  remote: $("remote"),
  stage: $("stage"),
  stageVeil: $("stage-veil"),
  veilText: $("veil-text"),
  inputHint: $("input-hint"),
  hud: $("hud"),
  hudFps: $("hud-fps"),
  hudKbps: $("hud-kbps"),
  hudRtt: $("hud-rtt"),
  hudMode: $("hud-mode"),
  hudPlayer: $("hud-player"),
  hudDrop: $("hud-drop"),
  stageBar: $("stage-bar"),
  stageTitle: $("stage-title"),
  stageBadge: $("stage-badge"),
  btnInput: $("btn-input"),
  btnHud: $("btn-hud"),
  btnSound: $("btn-sound"),
  btnFullscreen: $("btn-fullscreen"),
  btnFullscreenConnect: $("btn-fullscreen-connect"),
  deviceCta: $("device-cta"),
  linkOpenDevice: $("link-open-device"),
  linkOpenDeviceLabel: document.querySelector("#link-open-device .btn-label"),
  deviceHelp: $("device-help"),
  btnDisconnect: $("btn-disconnect"),
  btnSettings: $("btn-settings"),
  settings: $("settings"),
  toasts: $("toasts"),
  segResolution: $("seg-resolution"),
  segFps: $("seg-fps"),
  segCodec: $("seg-codec"),
  inputBitrate: $("input-bitrate"),
  outBitrate: $("out-bitrate"),
  switchAudio: $("switch-audio"),
  switchHud: $("switch-hud"),
  switchTouch: $("switch-touch"),
};

export function setStatus(state, text) {
  el.statusPill.dataset.state = state;
  el.statusText.textContent = text;
}

export function showScreen(name) {
  const session = name === "session";
  el.screenConnect.hidden = session;
  el.screenSession.hidden = !session;
  document.body.classList.toggle("streaming", session);
}

export function toast(message, kind = "info", timeout = 4200) {
  const node = document.createElement("div");
  node.className = "toast";
  node.dataset.kind = kind;
  node.textContent = message;
  el.toasts.append(node);
  setTimeout(() => {
    node.style.opacity = "0";
    node.style.transform = "translateY(6px)";
    setTimeout(() => node.remove(), 260);
  }, timeout);
}

export function showError(message, detail) {
  el.connectError.hidden = false;
  el.connectError.textContent = detail ? `${message} — ${detail}` : message;
}

export function clearError() {
  el.connectError.hidden = true;
  el.connectError.textContent = "";
}

export function showNote(text) {
  el.connectNote.hidden = !text;
  el.connectNote.textContent = text || "";
}

export function busy(on) {
  el.btnConnect.disabled = on;
  el.btnConnect.querySelector(".btn-label").textContent = on ? "Connecting" : "Connect";
}

export function veil(on, text) {
  el.stageVeil.hidden = !on;
  if (text) el.veilText.textContent = text;
}

export function hint(on) {
  el.inputHint.hidden = !on;
}

export function setHudVisible(on) {
  el.hud.hidden = !on;
  el.btnHud.setAttribute("aria-pressed", String(on));
}

export function setHudValues({ fps, kbps, rtt, width, height, codec, dropped, player }) {
  if (player !== undefined) el.hudPlayer.textContent = player;
  if (fps !== undefined) el.hudFps.textContent = `${fps}`;
  if (kbps !== undefined) el.hudKbps.textContent = kbps === null ? "–" : `${(kbps / 1000).toFixed(1)} Mbps`;
  if (rtt !== undefined) el.hudRtt.textContent = rtt === null ? "–" : `${rtt} ms`;
  if (width && height) el.hudMode.textContent = `${width}×${height}${codec ? ` ${codec.toUpperCase()}` : ""}`;
  if (dropped !== undefined && dropped !== null) el.hudDrop.textContent = `${dropped}`;
}

export function setSegmented(group, isActive) {
  for (const button of group.querySelectorAll("button")) {
    button.setAttribute("aria-pressed", String(isActive(button)));
  }
}

export function copyToClipboard(text) {
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text);
  const area = document.createElement("textarea");
  area.value = text;
  document.body.append(area);
  area.select();
  document.execCommand("copy");
  area.remove();
  return Promise.resolve();
}

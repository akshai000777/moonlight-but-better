"use strict";

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");

const DEFAULTS = {
  port: 8770,
  bind: "0.0.0.0",
  https: true,
  token: null,
  // "screen" captures this PC's desktop, "demo" renders a test pattern.
  source: process.platform === "linux" ? "screen" : "screen",
  width: 1920,
  height: 1080,
  fps: 60,
  bitrateKbps: 20000,
  codec: "h264",
  audio: true,
  encoder: "auto",
  display: process.env.DISPLAY || ":0.0",
  avIndex: "1",
  windowTitle: null,
  ffmpegPath: null,
  input: true,
  tokenTtlMinutes: 0,
  // Public hosting: null = LAN only, "auto" or a provider name = open a tunnel.
  tunnel: null,
  // STUN is what lets a browser outside your LAN find this machine's video
  // ports. Google's is free and needs no account.
  stun: ["stun:stun.l.google.com:19302"],
  // ICE-lite: the browser runs the connectivity checks and the bridge answers
  // them. Default on, because a receiving-only page never asks for the camera,
  // so browsers hand out opaque mDNS names instead of their real addresses -
  // which a full-ICE bridge cannot dial back. `--no-ice-lite` opts out.
  iceLite: true,
};

const DATA_DIR = path.join(os.homedir(), ".moonlight-web");
const CONFIG_FILE = path.join(DATA_DIR, "config.json");
const CERT_FILE = path.join(DATA_DIR, "cert.pem");
const KEY_FILE = path.join(DATA_DIR, "key.pem");

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function loadConfigFile(file = CONFIG_FILE) {
  try {
    const raw = fs.readFileSync(file, "utf8");
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function saveConfigFile(config, file = CONFIG_FILE) {
  ensureDir(path.dirname(file));
  const { token: _token, ...persistable } = config;
  fs.writeFileSync(file, `${JSON.stringify(persistable, null, 2)}\n`);
}

/** Six digit pairing code, similar in spirit to the PIN Moonlight shows. */
function newToken() {
  return String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
}

/**
 * Merge defaults <- config file <- CLI arguments.
 * Only keys that are actually present in `overrides` win, so `--fps 30`
 * does not clobber an unrelated saved value.
 */
function resolveConfig(overrides = {}, { configFile = CONFIG_FILE } = {}) {
  const fileConfig = loadConfigFile(configFile);
  const config = { ...DEFAULTS, ...fileConfig };
  for (const [key, value] of Object.entries(overrides)) {
    if (value !== undefined && value !== null) config[key] = value;
  }
  config.port = Number.isFinite(Number(config.port)) ? Number(config.port) : DEFAULTS.port;
  config.width = Number(config.width) || DEFAULTS.width;
  config.height = Number(config.height) || DEFAULTS.height;
  config.fps = Number(config.fps) || DEFAULTS.fps;
  config.bitrateKbps = Number(config.bitrateKbps) || DEFAULTS.bitrateKbps;
  config.audio = Boolean(config.audio);
  config.https = Boolean(config.https);
  config.input = Boolean(config.input);
  if (config.stun === "none" || config.stun === false) config.stun = [];
  else if (typeof config.stun === "string") config.stun = [config.stun];
  else if (!Array.isArray(config.stun)) config.stun = DEFAULTS.stun;
  if (config.tunnel === "") config.tunnel = "auto";
  return config;
}

/** Token lives in its own file so it is never written into config.json. */
function loadToken(file = path.join(DATA_DIR, "token")) {
  try {
    const token = fs.readFileSync(file, "utf8").trim();
    return /^\d{4,12}$/.test(token) ? token : null;
  } catch {
    return null;
  }
}

function saveToken(token, file = path.join(DATA_DIR, "token")) {
  ensureDir(path.dirname(file));
  fs.writeFileSync(file, token, { mode: 0o600 });
}

function getOrCreateToken(config) {
  // An explicit --token always wins, then the remembered one, then a new code.
  if (config.token && /^\d{4,12}$/.test(String(config.token))) {
    const requested = String(config.token);
    saveToken(requested);
    return { token: requested, created: false };
  }
  const existing = loadToken();
  if (existing) return { token: existing, created: false };
  const token = newToken();
  saveToken(token);
  return { token, created: true };
}

function localAddresses() {
  const out = [];
  for (const [, list] of Object.entries(os.networkInterfaces())) {
    for (const address of list || []) {
      if (address.family === "IPv4" && !address.internal) out.push(address.address);
    }
  }
  return out;
}

module.exports = {
  DEFAULTS,
  DATA_DIR,
  CERT_FILE,
  KEY_FILE,
  CONFIG_FILE,
  ensureDir,
  loadConfigFile,
  saveConfigFile,
  resolveConfig,
  getOrCreateToken,
  loadToken,
  saveToken,
  newToken,
  localAddresses,
};

// Moonlight Web — page orchestration.

import { BridgeClient, parseTarget, guiUrl } from "./api.js";
import { answerOffer } from "./rtc.js";
import { describeMediaFailure, describeMediaState, shouldShowVeil } from "./diagnose.js";
import { InputRouter } from "./input.js";
import { StatsMonitor } from "./stats.js";
import { loadSettings, saveSettings, rememberTarget } from "./store.js";
import { MjpegViewer, mjpegUrl } from "./mjpeg.js";
import { fullscreen } from "./fullscreen.js";
import {
  el,
  setStatus,
  showScreen,
  toast,
  showError,
  clearError,
  showNote,
  busy,
  veil,
  hint,
  setHudVisible,
  setHudValues,
  setSegmented,
  copyToClipboard,
} from "./ui.js";

const state = {
  client: null,
  rtc: null,
  input: null,
  stats: null,
  stream: null,
  channel: null,
  info: null,
  settings: loadSettings(),
  barTimer: null,
  publicUrl: null,
  bundledHost: null,
  watchdog: null,
  trackReceived: false,
  bytesReceived: 0,
  settleVeil: null,
  adoptTracks: null,
  codecOverride: null,
  stallTimer: null,
  stallRetried: false,
  stallFellBack: false,
  playbackPrompted: false,
  soundHinted: false,
  compat: null,
  compatFrames: 0,
  compatTried: false,
};

/* --------------------------------------------------------------- settings */

function applySettingsToForm() {
  const s = state.settings;
  el.inputHost.value = s.host || "";
  el.inputToken.value = s.token || "";
  el.inputBitrate.value = String(Math.round(s.bitrateKbps / 1000));
  el.outBitrate.textContent = String(Math.round(s.bitrateKbps / 1000));
  el.switchAudio.checked = Boolean(s.audio);
  el.switchHud.checked = Boolean(s.showStats);
  el.switchTouch.checked = Boolean(s.touch);
  refreshSegments();
  setHudVisible(Boolean(s.showStats));
}

function refreshSegments() {
  const s = state.settings;
  setSegmented(el.segResolution, (b) => Number(b.dataset.w) === s.width && Number(b.dataset.h) === s.height);
  setSegmented(el.segFps, (b) => Number(b.dataset.v) === s.fps);
  setSegmented(el.segCodec, (b) => b.dataset.v === s.codec);
}

function update(patch) {
  state.settings = saveSettings(patch);
  refreshSegments();
}

function wireSettings() {
  el.segResolution.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-w]");
    if (!button) return;
    update({ width: Number(button.dataset.w), height: Number(button.dataset.h) });
  });

  el.segFps.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-v]");
    if (!button) return;
    update({ fps: Number(button.dataset.v) });
  });

  el.segCodec.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-v]");
    if (!button) return;
    update({ codec: button.dataset.v });
  });

  el.inputBitrate.addEventListener("input", () => {
    const mbps = Number(el.inputBitrate.value);
    el.outBitrate.textContent = String(mbps);
    update({ bitrateKbps: mbps * 1000 });
  });

  el.switchAudio.addEventListener("change", () => update({ audio: el.switchAudio.checked }));
  el.switchTouch.addEventListener("change", () => {
    update({ touch: el.switchTouch.checked });
    state.input?.setTouchEnabled(el.switchTouch.checked);
    document.body.classList.toggle("touch-stage", el.switchTouch.checked);
  });
  el.switchHud.addEventListener("change", () => {
    update({ showStats: el.switchHud.checked });
    setHudVisible(el.switchHud.checked);
  });

  el.btnSettings.addEventListener("click", () => el.settings.showModal());
}

/* ----------------------------------------------------------------- connect */

// Static hosts that only ever serve these files; a bridge is never there.
const HOSTED_SUFFIXES = /\.github\.io$|\.pages\.dev$|netlify\.app$|\.vercel\.app$/;

/** Cheap synchronous guess: an explicit port means it is very likely the bridge. */
function bundledCandidate() {
  const { protocol, hostname, port } = location;
  if (!/^https?:$/.test(protocol)) return null;
  if (HOSTED_SUFFIXES.test(hostname)) return null;
  return port ? location.host : null;
}

/**
 * Definitive answer: ask the origin for /health. This is what makes a tunnel or
 * reverse-proxied page (no explicit port) recognise that it *is* the GUI.
 */
async function probeBridgeOnThisOrigin() {
  if (state.bundledHost) return state.bundledHost;
  if (!/^https?:$/.test(location.protocol)) return null;
  if (HOSTED_SUFFIXES.test(location.hostname)) return null;
  try {
    const response = await fetch("./health", { cache: "no-store" });
    if (!response.ok) return null;
    const body = await response.json();
    if (!body || body.ok !== true) return null;
    state.bundledHost = location.host;
    return state.bundledHost;
  } catch {
    return null;
  }
}

/** Page served by the bridge itself (LAN, tunnel or proxy)? */
function detectBundledBridge() {
  return state.bundledHost || bundledCandidate();
}

async function connect(event) {
  event?.preventDefault();
  if (state.client) return;

  clearError();
  showNote("");

  const rawHost = el.inputHost.value.trim() || detectBundledBridge() || "";
  const token = el.inputToken.value.trim();
  if (!rawHost) {
    showError("Enter the bridge address", "It looks like 192.168.1.20:8770");
    return;
  }
  if (!token) {
    showError("Enter the pairing code", "The bridge prints it when it starts");
    return;
  }

  const target = parseTarget(rawHost);
  if (!target) {
    showError("That address does not look right", rawHost);
    return;
  }

  busy(true);
  setStatus("connecting", "Connecting");
  veil(true, "Reaching the bridge…");
  showScreen("session");
  el.stageTitle.textContent = target.port ? `${target.host}:${target.port}` : target.host;

  const client = new BridgeClient();
  state.client = client;
  state.token = token;
  state.sessionStartedAt = Date.now();
  state.compatTried = false;
  state.stallRetried = false;
  state.stallFellBack = false;
  state.playbackPrompted = false;
  state.soundHinted = false;
  client.onClose = (event) => {
    if (state.client !== client) return;
    endSession(event.reason || "The bridge closed the connection");
  };

  try {
    await client.connect([target.primary.signal, target.alternate.signal]);
    state.signalUrl = client.signalUrl || target.primary.signal;
    const welcome = await client.hello();
    el.stageBadge.hidden = false;
    el.stageBadge.textContent = `${welcome.hostname} · ${welcome.platform}`;

    if (welcome.publicUrl) {
      state.publicUrl = welcome.publicUrl;
      toast(`Public link: ${welcome.publicUrl}`, "success", 7000);
    }

    if (welcome.input && welcome.input.available === false) {
      toast("The bridge runs without input injection: the stream is view-only", "info", 6000);
    }

    veil(true, "Starting capture on the PC…");
    const settings = state.settings;
    const offer = await client.start({
      token,
      config: {
        width: settings.width,
        height: settings.height,
        fps: settings.fps,
        bitrateKbps: settings.bitrateKbps,
        codec: state.codecOverride || settings.codec,
        audio: settings.audio,
      },
    });
    state.info = offer.info;

    veil(true, "Negotiating video…");
    const stream = new MediaStream();
    state.stream = stream;

    // The media path is the part that can fail silently: signalling is over
    // HTTP on 8770, but the video arrives over UDP, on a port nothing opened.
    // Without this watchdog a blocked UDP path looks like an endless spinner
    // that never explains itself - which is exactly how it presented on an
    // iPhone the first time.
    let watchdog = null;
    const clearWatchdog = () => {
      clearTimeout(watchdog);
      watchdog = null;
    };

    // One place decides whether the overlay is up, and it re-decides on every
    // piece of evidence: a peer-connection event, an ICE event, a delivered
    // track, or a stats sample showing bytes. Depending on any single one of
    // them is how a live stream ended up behind a spinner.
    state.trackReceived = false;
    state.bytesReceived = 0;
    const settleVeil = () => {
      const visible = shouldShowVeil({
        ice: state.rtc?.iceConnectionState,
        connection: state.rtc?.connectionState,
        bytesReceived: state.bytesReceived,
        trackReceived: state.trackReceived,
      });
      if (!visible) {
        clearWatchdog();
        veil(false);
        setStatus("live", "Live");
      } else if (!el.screenSession.hidden) {
        veil(true, "Negotiating video…");
      }
      return !visible;
    };
    // The stats tick is the only thing that sees arriving bytes, and bytes are
    // what prove the stream is up when every state field lags.
    state.settleVeil = settleVeil;
    const failNegotiation = () => {
      clearWatchdog();
      const advice = describeMediaFailure({
        ice: state.rtc?.iceConnectionState,
        connection: state.rtc?.connectionState,
        secure: window.isSecureContext !== false,
      });
      endSession("");
      showScreen("connect");
      showError(advice.title, advice.detail);
      showNote(advice.note);
    };

    const { pc, sdp } = await answerOffer(offer.sdp, {
      onTrack: (track) => {
        stream.addTrack(track);
        if (el.remote.srcObject !== stream) el.remote.srcObject = stream;
        state.trackReceived = true;
        startPlayback();
        settleVeil();
      },
      onDataChannel: (channel) => {
        state.channel = channel;
        channel.binaryType = "arraybuffer";
        channel.addEventListener("open", () => attachInput());
      },
      onConnectionState: (connectionState) => {
        if (connectionState === "disconnected") setStatus("connecting", "Reconnecting");
        if (connectionState === "failed") {
          failNegotiation();
          return;
        }
        settleVeil();
      },
    });
    state.rtc = pc;
    // `ontrack` is the documented path, and a peer that never fires it leaves a
    // black stage with the bitrate climbing in the HUD. The receiving track
    // exists regardless - it is on the transceiver - so fall back to it.
    const adoptReceivers = () => {
      if (state.trackReceived) return;
      const receivers = pc.getReceivers?.() || [];
      const tracks = receivers.map((receiver) => receiver.track).filter(Boolean);
      if (!tracks.length) return;
      for (const track of tracks) stream.addTrack(track);
      if (el.remote.srcObject !== stream) el.remote.srcObject = stream;
      state.trackReceived = true;
      startPlayback();
      settleVeil();
    };
    state.adoptTracks = adoptReceivers;
    setTimeout(adoptReceivers, 2500);
    // Safari can leave `connectionState` behind while ICE is already up, so both
    // events re-run the same decision.
    pc.addEventListener?.("iceconnectionstatechange", settleVeil);
    pc.oniceconnectionstatechange = settleVeil;
    settleVeil();
    watchdog = setTimeout(() => {
      // Evidence wins over the timeout: a session receiving media is not stuck,
      // whatever the state fields claim.
      if (!shouldShowVeil({
        ice: state.rtc?.iceConnectionState,
        connection: state.rtc?.connectionState,
        bytesReceived: state.bytesReceived,
        trackReceived: state.trackReceived,
      })) return;
      failNegotiation();
    }, 15000);
    state.watchdog = watchdog;

    await client.answer(sdp);
    // The watchdog may have given up while the answer was in flight; the session
    // is already torn down in that case and must not be revived here.
    if (!state.rtc) return;

    el.stageTitle.textContent = `${offer.info.source?.label || target.host}`;
    // "Live" is earned by the peer connection, not by a successful POST: the
    // signalling socket being open says nothing about whether video is flowing.
    setStatus("connecting", "Connecting");
    showScreen("session");
    rememberTarget(rawHost, token);

    if (offer.info.encoder) {
      toast(`${offer.info.encoder} · ${offer.info.width}×${offer.info.height} @ ${offer.info.fps} fps`, "success", 3200);
    }
    updateSoundButton();
    if (state.settings.compat) enableCompat("saved");
    startStats();
    startStageIdleTimer();
    watchForStall();
    // The override did its job once this session started; a later reconnect goes
    // back to the saved preference.
    setTimeout(() => {
      state.codecOverride = null;
    }, 1000);
  } catch (error) {
    state.client = null;
    client.close();
    try {
      state.rtc?.close();
    } catch {
      /* nothing was built */
    }
    state.rtc = null;
    state.channel = null;
    state.stream = null;
    el.remote.srcObject = null;
    busy(false);
    setStatus("error", "Offline");
    showScreen("connect");
    veil(false);
    if (error.detail) {
      showError(error.message, error.detail);
    } else {
      showError(error.message || "Could not connect");
    }
    const message = String(error.detail || error.message || "");
    if (/certificate|ERR_CERT|self.signed/i.test(message)) {
      showNote(`Open ${target.primary.origin} in a new tab and accept the certificate once, then try again.`);
    } else if (/mixed content|ws:/i.test(message)) {
      showNote(`Your browser blocked the insecure connection. Open ${target.primary.origin} directly instead.`);
    }
  } finally {
    busy(false);
  }
}

/**
 * "Black stage, healthy bitrate" is the one failure the HUD cannot explain on
 * its own. Watch for it, retry playback inside a real tap, and - if that does
 * nothing - reconnect once asking for VP8 instead of H.264, which some WebKit
 * builds decode when they refuse the H.264 stream they were offered.
 */
function watchForStall() {
  clearInterval(state.stallTimer);
  const started = Date.now();
  state.stallTimer = setInterval(() => {
    if (!state.rtc) return clearInterval(state.stallTimer);
    const player = el.remote.srcObject ? (el.remote.paused ? "paused" : el.remote.videoWidth ? "playing" : "waiting") : "no-source";
    if (player === "playing") {
      clearInterval(state.stallTimer);
      state.stallRetried = false;
      return;
    }
    // Give the stream a few seconds before calling it a stall.
    if (Date.now() - started < 4000) return;
    if (state.bytesReceived < 50000 && player !== "paused") return;

    if (player === "no-source") {
      state.adoptTracks?.();
      return;
    }

    // A paused element is not a codec problem: it is the autoplay policy, and
    // the cure is a gesture, not a different bitstream. Retry muted, quietly.
    if (player === "paused") {
      el.remote.muted = true;
      el.remote.play?.().catch(() => {});
      updateSoundButton();
      return;
    }

    // Playing but decoding nothing is the only case where the bitstream itself
    // is suspect - and even then, only once.
    if (player !== "no-frames") return;

    if (!state.stallRetried) {
      state.stallRetried = true;
      toast("Video is arriving but not decoding — retrying once", "info", 6000);
      el.remote.play?.().catch(() => {});
      return;
    }

    // Still nothing. Ask for VP8 once.
    if (!state.stallFellBack && state.settings.codec !== "vp8") {
      state.stallFellBack = true;
      // One retry, on VP8, without touching the saved preference.
      state.codecOverride = "vp8";
      toast("H.264 is not decoding here — reconnecting with VP8", "error", 7000);
      endSession("");
      setTimeout(() => connect(), 600);
    }
  }, 1500);
}

/**
 * Start the picture, muted.
 *
 * WebKit allows a muted video to autoplay and then *pauses it* as soon as it
 * stops being muted - the audio track was never the thing it refused, the
 * autoplay gesture was. The old code played, unmuted inside the promise's
 * `then`, and watched the element pause itself a frame later: a black stage,
 * a healthy bitrate in the HUD, and `videoWidth === 0`. So the sound is never
 * turned on from here. It is turned on from a tap, which is also the only
 * gesture iOS accepts for audio.
 */
function startPlayback() {
  const video = el.remote;
  video.muted = true;
  const attempt = video.play();
  if (!attempt || typeof attempt.catch !== "function") return;
  attempt
    .then(() => {
      updateSoundButton();
      // Muted autoplay was allowed, so the picture is up and only sound is
      // missing: say so once, next to the button that fixes it.
      if (state.settings.audio && !state.soundHinted) {
        state.soundHinted = true;
        toast("Tap the speaker for sound", "info", 6000);
      }
    })
    .catch(() => {
      // Even muted autoplay was refused, which needs a real gesture.
      if (!state.playbackPrompted) {
        state.playbackPrompted = true;
        toast("Tap the picture to start playback", "info", 8000);
      }
    });
}

/**
 * Turn on the compatibility picture.
 *
 * This is the answer to "the browser is receiving 15 Mbps and drawing nothing":
 * a JPEG on a canvas needs nothing from the browser's H.264 depacketiser, which
 * is the component that was refusing the stream. It is used automatically when
 * the decoder reports zero frames while the transport reports real traffic, and
 * it is available by hand in the settings sheet.
 */
function enableCompat(reason) {
  if (state.compat) return true;
  const url = mjpegUrl(state.signalUrl || state.client?.signalUrl, state.token);
  if (!url || !el.compat) {
    toast("Compatibility picture is not available on this bridge", "error", 6000);
    return false;
  }
  const viewer = new MjpegViewer({
    url,
    canvas: el.compat,
    onOpen: () => {
      el.compat.hidden = false;
      veil(false);
    },
    onFrame: ({ width, height }) => {
      state.compatFrames += 1;
      if (state.compatFrames === 1) {
        el.compat.hidden = false;
        toast(`Compatibility picture: ${width}×${height} JPEG`, "success", 5000);
      }
    },
    onError: (message) => {
      toast(`Compatibility picture: ${message}`, "error", 7000);
      // A failed fallback must not leave a black canvas covering a working video.
      if (!state.compatFrames) disableCompat();
    },
  });
  state.compat = viewer;
  state.compatFrames = 0;
  el.compat.hidden = false;
  if (el.switchCompat) el.switchCompat.checked = true;
  viewer.open();
  if (reason === "manual") toast("Starting the compatibility picture…", "info", 4000);
  return true;
}

function disableCompat() {
  const viewer = state.compat;
  state.compat = null;
  state.compatFrames = 0;
  viewer?.close?.();
  if (el.compat) {
    el.compat.hidden = true;
    const context = el.compat.getContext?.("2d");
    context?.clearRect?.(0, 0, el.compat.width || 0, el.compat.height || 0);
  }
  if (el.switchCompat) el.switchCompat.checked = false;
}

/**
 * The decision: is this browser drawing the stream it is receiving?
 *
 * `framesDecoded` is the honest number - it comes from the decoder, not from
 * the transport - so zero frames with real traffic means nothing else will
 * help, and it is time to stop debugging the bitstream and show a picture the
 * browser cannot refuse.
 */
function considerCompat({ player, framesDecoded, bytes }) {
  if (state.compat || state.compatTried) return;
  if (!state.rtc || state.compatFrames) return;
  const age = Date.now() - (state.sessionStartedAt || Date.now());
  if (age < 5000) return;
  if (!(bytes > 100000)) return;
  if (player === "playing") return;
  if (Number(framesDecoded) > 0) return;
  state.compatTried = true;
  toast("The browser is receiving video but not decoding it — switching to JPEG", "info", 8000);
  enableCompat("automatic");
}

/** Keep the speaker button honest: it is only shown when there is audio. */
function updateSoundButton() {
  const button = el.btnSound;
  if (!button) return;
  const hasAudio = Boolean(state.settings.audio);
  button.hidden = !hasAudio;
  const muted = el.remote.muted;
  button.setAttribute("aria-pressed", String(!muted));
  button.classList.toggle("off", muted);
  button.title = muted ? "Sound off (M)" : "Sound on (M)";
}

/**
 * Toggle sound inside a user gesture. On iOS the unmute has to be followed by
 * `play()` in the same task or the element stays paused with its audio on.
 */
function toggleSound() {
  const video = el.remote;
  video.muted = !video.muted;
  if (!video.muted) video.play().catch(() => {});
  updateSoundButton();
  toast(video.muted ? "Sound off" : "Sound on", "info", 2200);
}

function attachInput() {
  if (state.input) return;
  const input = new InputRouter({
    send: (message) => {
      const channel = state.channel;
      if (!channel || channel.readyState !== "open") return;
      try {
        channel.send(JSON.stringify(message));
      } catch {
        /* channel closed mid-send */
      }
    },
    onPointerLockChange: (locked) => {
      el.btnInput.setAttribute("aria-pressed", String(locked));
      hint(!locked, { touch: state.touchInput });
    },
    onGamepadChange: (pad) => {
      el.stageBadge.hidden = false;
      el.stageBadge.textContent = `🎮 ${pad.id.slice(0, 26)}`;
    },
  });
  input.attach(el.remote);
  // Pointer lock does not exist on iOS, so the touch path is the only way a
  // phone can move the mouse at all - it must not be behind a setting nobody
  // knows about.
  const coarse = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
  input.setTouchEnabled(coarse || Boolean(state.settings.touch));
  state.input = input;
  state.touchInput = coarse || Boolean(state.settings.touch);
  hint(true, { touch: state.touchInput });
}

function startStats() {
  state.stats?.stop();
  state.stats = new StatsMonitor({
    video: el.remote,
    getPc: () => state.rtc,
    getChannel: () => state.channel,
    onUpdate: (values) => {
      setHudValues({
        ...values,
        codec: state.info?.codec,
        compatWidth: state.compat ? state.compat.width || "…" : 0,
        compatHeight: state.compat?.height,
      });
      state.bytesReceived = values.bytes || state.bytesReceived;
      state.framesDecoded = values.framesDecoded ?? state.framesDecoded;
      state.settleVeil?.();
      // The decoder's own count decides whether the picture is ever going to
      // appear; the transport's bytes only decide whether it should have.
      considerCompat({ player: values.player, framesDecoded: values.framesDecoded, bytes: values.bytes });
      // A live session can decay into a stalled one without any event firing on
      // older iOS. Reflect the media state rather than leaving a "Live" pill on
      // a frozen picture.
      const health = describeMediaState({ ice: state.rtc?.iceConnectionState, connection: state.rtc?.connectionState });
      if (health === "failed") setStatus("error", "Stalled");
      else if (health === "negotiating") setStatus("connecting", "Reconnecting");
      else if (health === "live") setStatus("live", "Live");
    },
  });
  state.stats.start();
}

let idleListenerBound = false;

function startStageIdleTimer() {
  const wake = () => {
    clearTimeout(state.barTimer);
    el.stageBar.classList.remove("idle");
    state.barTimer = setTimeout(() => {
      if (document.pointerLockElement) el.stageBar.classList.add("idle");
    }, 2600);
  };
  if (!idleListenerBound) {
    document.addEventListener("mousemove", wake);
    idleListenerBound = true;
  }
  wake();
}

/* -------------------------------------------------------------- teardown */

function endSession(reason) {
  disableCompat();
  clearTimeout(state.watchdog);
  state.watchdog = null;
  state.trackReceived = false;
  state.bytesReceived = 0;
  state.settleVeil = null;
  state.adoptTracks = null;
  clearInterval(state.stallTimer);
  state.stallTimer = null;
  state.stats?.stop();
  state.stats = null;
  state.input?.dispose();
  state.input = null;
  const client = state.client;
  state.client = null;
  client?.stop();
  try {
    state.rtc?.close();
  } catch {
    /* already closed */
  }
  state.rtc = null;
  state.channel = null;
  state.stream = null;
  el.remote.srcObject = null;
  el.stageBadge.hidden = true;
  veil(false);
  hint(false);
  showScreen("connect");
  setStatus("idle", "Offline");
  busy(false);
  if (reason) toast(reason, "info");
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  if (document.pointerLockElement) document.exitPointerLock();
}

/* --------------------------------------------------------------- actions */

/* ------------------------------------------------------------ fullscreen */

/** Fullscreen the stage while playing, the whole page before that. */
function fullscreenTarget() {
  return el.screenSession.hidden ? document.documentElement : el.stage;
}

/**
 * One source of truth for both fullscreen buttons (connect screen + player
 * bar) and for the browser's own Esc exit.
 */
function syncFullscreenUi() {
  const active = fullscreen.isActive();
  document.body.classList.toggle("is-fullscreen", active);
  for (const button of [el.btnFullscreen, el.btnFullscreenConnect]) {
    if (!button) continue;
    button.setAttribute("aria-pressed", String(active));
    button.setAttribute("aria-label", active ? "Exit fullscreen" : "Enter fullscreen");
    button.title = active ? "Exit fullscreen (F)" : "Fullscreen (F)";
    const label = button.querySelector(".btn-label-fs");
    if (label) label.textContent = active ? "Exit fullscreen" : "Fullscreen";
  }
}

async function toggleFullscreen() {
  if (!fullscreen.isSupported()) {
    toast("This browser does not allow fullscreen", "error");
    return;
  }
  try {
    const changed = await fullscreen.toggle(fullscreenTarget());
    if (!changed) {
      toast("Fullscreen was blocked — tap the page first, then try again", "error");
      return;
    }
    // Keyboard lock keeps Esc/Alt+Tab on the host while playing (Chrome only).
    if (fullscreen.isActive() && fullscreen.mode() === "native") {
      navigator.keyboard?.lock?.(["Escape"]).catch(() => {});
    }
  } catch {
    toast("Fullscreen was blocked by the browser", "error");
  }
  syncFullscreenUi();
}

/* ------------------------------------------------------- device launcher */

/**
 * The GitHub Pages copy cannot open a ws:// socket from an https:// page, so it
 * doubles as a launcher: one tap sends the device to the bridge's own page,
 * which can.
 */
function updateDeviceLauncher() {
  if (!el.deviceCta || !el.linkOpenDevice) return;
  if (detectBundledBridge()) {
    el.deviceCta.hidden = true;
    return;
  }
  el.deviceCta.hidden = false;
  const raw = el.inputHost.value.trim() || state.settings.host || "";
  const url = raw ? guiUrl(raw) : null;
  if (el.linkOpenDeviceLabel) {
    el.linkOpenDeviceLabel.textContent = url ? "Click here to open your PC" : "Click here to open the GUI";
  }
  if (url) {
    el.linkOpenDevice.href = url;
    el.deviceHelp.textContent = `This opens ${url} — the bridge's own page, which is allowed to reach your PC. Bookmark it.`;
  } else {
    el.linkOpenDevice.href = "#";
    el.deviceHelp.textContent =
      "Paste the address the bridge printed into the form below, then click here to jump to the bridge's own page.";
  }
}

function openOnDevice(event) {
  const raw = el.inputHost.value.trim() || state.settings.host || "";
  const url = raw ? guiUrl(raw) : null;
  if (!url) {
    event.preventDefault();
    // Nothing to open yet: send them down to the address field instead of failing.
    el.deviceHelp.textContent =
      "Paste the address the bridge printed into the form below, then click here to jump to the bridge's own page.";
    el.inputHost.scrollIntoView({ behavior: "smooth", block: "center" });
    el.inputHost.focus({ preventScroll: true });
    showError("Enter the bridge address first", "It looks like 192.168.1.20:8770");
    return;
  }
  rememberTarget(raw, el.inputToken.value.trim() || state.settings.token || "");
  // Keep the anchor's href current, then let the browser follow it.
  el.linkOpenDevice.href = url;
  toast(`Opening ${url}`, "info", 2000);
}

/** `?host=192.168.1.20:8770` turns any link into a one-tap launcher. */
function handleHostParam() {
  const params = new URLSearchParams(location.search);
  const fromQuery = params.get("host") || params.get("bridge");
  const fromHash = location.hash.startsWith("#host=") ? decodeURIComponent(location.hash.slice(6)) : "";
  const raw = (fromQuery || fromHash || "").trim();
  if (!raw) return false;
  const target = parseTarget(raw);
  if (!target) return false;
  el.inputHost.value = raw;
  if (detectBundledBridge()) return false;
  updateDeviceLauncher();
  toast(`Opening the GUI at ${target.primary.origin}`, "info", 2600);
  setTimeout(() => location.assign(`${target.primary.origin}/`), 800);
  return true;
}

function wireSessionControls() {
  el.connectForm.addEventListener("submit", connect);

  el.stage.addEventListener("click", (event) => {
    if (event.target.closest("button")) return;
    // iOS will only start media from inside a gesture, and `ontrack` is not one:
    // if playback was refused the stage is black with a live bitrate in the HUD
    // and no way in. A tap is the gesture, and it must not also grab the pointer.
    if (el.remote.paused) {
      // Muted: iOS refuses sound from anything but a deliberate gesture, and
      // starting unmuted here is what paused the element in the first place.
      el.remote.muted = true;
      el.remote.play().catch(() => {});
      updateSoundButton();
      return;
    }
    state.input?.capture();
  });

  el.btnInput.addEventListener("click", () => {
    if (document.pointerLockElement) state.input?.release();
    else state.input?.capture();
  });

  el.btnSound?.addEventListener("click", toggleSound);

  el.switchCompat?.addEventListener("change", () => {
    const on = Boolean(el.switchCompat.checked);
    update({ compat: on });
    if (on) enableCompat("manual");
    else disableCompat();
  });

  el.btnHud.addEventListener("click", () => {
    const next = el.hud.hidden;
    el.switchHud.checked = next;
    update({ showStats: next });
    setHudVisible(next);
  });

  el.btnFullscreen.addEventListener("click", toggleFullscreen);
  el.btnFullscreenConnect?.addEventListener("click", toggleFullscreen);
  fullscreen.onChange(syncFullscreenUi);
  syncFullscreenUi();

  el.inputHost.addEventListener("input", updateDeviceLauncher);
  el.inputToken.addEventListener("input", updateDeviceLauncher);
  el.linkOpenDevice?.addEventListener("click", openOnDevice);
  el.btnDisconnect.addEventListener("click", () => endSession("Disconnected"));
  el.btnVeilCancel = document.getElementById("btn-veil-cancel");
  el.btnVeilCancel?.addEventListener("click", () => endSession("Cancelled"));

  window.addEventListener("keydown", (event) => {
    if (event.target.matches("input, textarea")) return;
    if (event.key === "f" || event.key === "F") toggleFullscreen();
    if (event.key === "m" || event.key === "M") toggleSound();
    if (event.key === "i" || event.key === "I") {
      const next = el.hud.hidden;
      el.switchHud.checked = next;
      update({ showStats: next });
      setHudVisible(next);
    }
  });

  for (const button of document.querySelectorAll("[data-copy]")) {
    button.addEventListener("click", async () => {
      await copyToClipboard(button.dataset.copy);
      button.textContent = "copied";
      setTimeout(() => {
        button.textContent = "copy";
      }, 1500);
    });
  }
}

/* ------------------------------------------------------------------ boot */

function boot() {
  wireSettings();
  wireSessionControls();
  applySettingsToForm();

  const bundled = bundledCandidate();
  if (bundled) state.bundledHost = bundled;
  if (bundled && !state.settings.host) {
    el.inputHost.value = bundled;
    el.hostHelp.textContent = "Prefilled: this page is being served by the bridge.";
  } else if (state.settings.host) {
    el.inputHost.value = state.settings.host;
  }

  updateDeviceLauncher();

  // A tunnel or proxy has no port in the URL, so ask /health instead.
  probeBridgeOnThisOrigin().then((host) => {
    if (!host) return;
    if (!el.inputHost.value || el.inputHost.value === state.settings.host) el.inputHost.value = host;
    el.hostHelp.textContent = "Prefilled: this page is being served by the bridge.";
    updateDeviceLauncher();
  });
  handleHostParam();
  document.body.classList.toggle("touch-stage", Boolean(state.settings.touch));

  if (!window.isSecureContext) {
    showNote("This page is not a secure context: the browser will block gamepads and keyboard lock. Open the bridge's own HTTPS address for the full experience.");
  }
  setStatus("idle", "Offline");

  if ("serviceWorker" in navigator && location.protocol === "https:") {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }
}

boot();

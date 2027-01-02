// Fullscreen that actually works on phones, tablets and desktops.
//
// iPad and iPhone Safari ship no Element.requestFullscreen, so there we fall
// back to a CSS "pseudo fullscreen": the app becomes the viewport, the page
// chrome is hidden, and scrolling is locked. Everything else uses the real API
// (with the webkit prefix for older Safari).

const FALLBACK_CLASS = "pseudo-fullscreen";
const CHANGE_EVENT = "mwfullscreenchange";

const root = () => document.documentElement;

function nativeElement() {
  return document.fullscreenElement || document.webkitFullscreenElement || null;
}

function nativeAvailable() {
  const node = root();
  return Boolean(node.requestFullscreen || node.webkitRequestFullscreen);
}

function isAppleMobile() {
  const ua = navigator.userAgent || "";
  if (/iPhone|iPod|iPad/.test(ua)) return true;
  // iPadOS 13+ reports itself as a Mac with touch points.
  return navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1 && !nativeAvailable();
}

function announce() {
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

async function lockOrientation() {
  try {
    await screen.orientation?.lock?.("landscape");
  } catch {
    /* desktop browsers and iOS both refuse; landscape is a preference, not a requirement */
  }
}

export const fullscreen = {
  /** "native" | "fallback" | "none" */
  mode() {
    if (nativeAvailable()) return "native";
    if (isAppleMobile()) return "fallback";
    return "none";
  },

  isSupported() {
    return this.mode() !== "none";
  },

  isActive() {
    return Boolean(nativeElement()) || root().classList.contains(FALLBACK_CLASS);
  },

  async enter(element = root()) {
    if (this.isActive()) return true;

    if (nativeAvailable()) {
      try {
        const request = element.requestFullscreen
          ? element.requestFullscreen({ navigationUI: "hide" })
          : element.webkitRequestFullscreen();
        if (request && typeof request.then === "function") await request;
        if (request && typeof request.catch === "function") request.catch(() => {});
        await lockOrientation();
        announce();
        return true;
      } catch {
        /* fall through to the CSS path */
      }
    }

    if (isAppleMobile()) {
      root().classList.add(FALLBACK_CLASS);
      await lockOrientation();
      announce();
      return true;
    }

    return false;
  },

  async exit() {
    if (nativeElement()) {
      try {
        const request = document.exitFullscreen ? document.exitFullscreen() : document.webkitExitFullscreen();
        if (request && typeof request.then === "function") await request;
      } catch {
        /* already out */
      }
    }
    root().classList.remove(FALLBACK_CLASS);
    try {
      screen.orientation?.unlock?.();
    } catch {
      /* ignore */
    }
    announce();
    return true;
  },

  async toggle(element = root()) {
    return this.isActive() ? this.exit() : this.enter(element);
  },

  /** Subscribe to every way fullscreen can change (ours, the browser's, Esc). */
  onChange(handler) {
    const events = ["fullscreenchange", "webkitfullscreenchange", CHANGE_EVENT];
    for (const name of events) window.addEventListener(name, handler);
    return () => {
      for (const name of events) window.removeEventListener(name, handler);
    };
  },
};

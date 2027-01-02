// Fullscreen helper, exercised without a browser by stubbing the few globals it
// touches. Run: node web/test/fullscreen.test.mjs

function makeClassList() {
  const set = new Set();
  return {
    add: (name) => set.add(name),
    remove: (name) => set.delete(name),
    contains: (name) => set.has(name),
    get size() {
      return set.size;
    },
  };
}

const listeners = new Map();
const documentElement = { classList: makeClassList() };

globalThis.document = {
  documentElement,
  fullscreenElement: null,
  addEventListener: () => {},
  removeEventListener: () => {},
  exitFullscreen: async () => {
    globalThis.document.fullscreenElement = null;
  },
};

globalThis.window = {
  addEventListener: (name, handler) => {
    if (!listeners.has(name)) listeners.set(name, new Set());
    listeners.get(name).add(handler);
  },
  removeEventListener: (name, handler) => {
    listeners.get(name)?.delete(handler);
  },
  dispatchEvent: (event) => {
    for (const handler of listeners.get(event.type) || []) handler(event);
    return true;
  },
};

globalThis.Event = class Event {
  constructor(type) {
    this.type = type;
  }
};

// Node 22 ships a read-only navigator, so replace the property itself.
function setNavigator(value) {
  Object.defineProperty(globalThis, "navigator", { value, writable: true, configurable: true });
}

setNavigator({ userAgent: "Mozilla/5.0 (X11; Linux x86_64)", platform: "Linux x86_64", maxTouchPoints: 0 });
globalThis.screen = { orientation: {} };

const { fullscreen } = await import("../assets/js/fullscreen.js");

let failures = 0;
const check = (name, ok, detail = "") => {
  if (!ok) failures += 1;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? `  (${detail})` : ""}`);
};

// --- desktop without the API ------------------------------------------------
check("no API -> mode none", fullscreen.mode() === "none", fullscreen.mode());
check("no API -> unsupported", fullscreen.isSupported() === false);
check("enter() reports failure instead of throwing", (await fullscreen.enter()) === false);
check("nothing left behind", documentElement.classList.size === 0 && !fullscreen.isActive());

// --- iPhone Safari: CSS fallback -------------------------------------------
setNavigator({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)", platform: "iPhone", maxTouchPoints: 5 });
check("iPhone -> fallback mode", fullscreen.mode() === "fallback", fullscreen.mode());

let changes = 0;
const unsubscribe = fullscreen.onChange(() => {
  changes += 1;
});
check("enter() activates the fallback", (await fullscreen.enter()) === true);
check("isActive() true", fullscreen.isActive() === true);
check("documentElement got the class", documentElement.classList.contains("pseudo-fullscreen"));
check("change event fired", changes === 1, `changes=${changes}`);
check("entering twice is a no-op", (await fullscreen.enter()) === true && changes === 1);

check("toggle() exits", (await fullscreen.toggle()) === true && !fullscreen.isActive());
check("class removed on exit", !documentElement.classList.contains("pseudo-fullscreen"));
check("exit fired a change event", changes === 2, `changes=${changes}`);

unsubscribe();
await fullscreen.enter();
check("unsubscribe stops notifications", changes === 2, `changes=${changes}`);
await fullscreen.exit();

// --- browser with the real API --------------------------------------------
let requested = null;
documentElement.requestFullscreen = async () => {
  requested = "called";
  globalThis.document.fullscreenElement = documentElement;
};
globalThis.document.exitFullscreen = async () => {
  globalThis.document.fullscreenElement = null;
};
check("native mode detected", fullscreen.mode() === "native");
check("enter() uses the real API", (await fullscreen.enter()) === true && requested === "called");
check("native isActive follows fullscreenElement", fullscreen.isActive() === true);
await fullscreen.exit();
check("native exit clears the element", fullscreen.isActive() === false);

console.log(failures ? `\n${failures} failure(s)` : "\nfullscreen helper: all checks pass");
process.exit(failures ? 1 : 0);

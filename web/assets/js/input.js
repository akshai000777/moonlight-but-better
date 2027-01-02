// Mouse, keyboard, wheel, gamepad and touch -> input messages over the data channel.

const MOUSE_BUTTONS = { 0: "left", 1: "middle", 2: "right", 3: "back", 4: "forward" };

export class InputRouter {
  constructor({ send, onPointerLockChange, onGamepadChange }) {
    this.send = send;
    this.onPointerLockChange = onPointerLockChange;
    this.onGamepadChange = onGamepadChange;
    this.video = null;
    this.enabled = false;
    this.touchEnabled = false;
    this.heldKeys = new Set();
    this.heldButtons = new Set();
    this.gamepadLoop = null;
    this.lastPadSignature = new Map();
    this.touchState = null;
    this.bound = {};
  }

  attach(video) {
    this.video = video;

    this.bound.pointerLock = () => {
      const locked = document.pointerLockElement === video;
      this.enabled = locked;
      if (!locked) this.releaseAll();
      this.onPointerLockChange?.(locked);
    };
    document.addEventListener("pointerlockchange", this.bound.pointerLock);

    this.bound.mouseMove = (event) => {
      if (!this.enabled) return;
      const dx = event.movementX || 0;
      const dy = event.movementY || 0;
      if (dx || dy) this.send({ t: "mouse", dx, dy });
    };
    document.addEventListener("mousemove", this.bound.mouseMove, { passive: true });

    this.bound.mouseDown = (event) => {
      if (!this.enabled) return;
      const button = MOUSE_BUTTONS[event.button];
      if (!button) return;
      event.preventDefault();
      this.heldButtons.add(button);
      this.send({ t: "btn", button, down: true });
    };
    this.bound.mouseUp = (event) => {
      if (!this.enabled) return;
      const button = MOUSE_BUTTONS[event.button];
      if (!button) return;
      this.heldButtons.delete(button);
      this.send({ t: "btn", button, down: false });
    };
    document.addEventListener("mousedown", this.bound.mouseDown);
    document.addEventListener("mouseup", this.bound.mouseUp);

    this.bound.wheel = (event) => {
      if (!this.enabled) return;
      event.preventDefault();
      this.send({ t: "wheel", dx: -event.deltaX || 0, dy: -event.deltaY || 0 });
    };
    document.addEventListener("wheel", this.bound.wheel, { passive: false });

    this.bound.keyDown = (event) => {
      if (!this.enabled) return;
      // Let the browser keep its own shortcuts while the page has focus
      // unless the pointer is captured, which is when the user is playing.
      if (event.code === "F5" || event.code === "F12") return;
      this.heldKeys.add(event.code);
      this.send({ t: "key", code: event.code, down: true });
      if (this.shouldSwallow(event.code)) event.preventDefault();
    };
    this.bound.keyUp = (event) => {
      if (!this.enabled) return;
      if (this.heldKeys.delete(event.code)) this.send({ t: "key", code: event.code, down: false });
      if (this.shouldSwallow(event.code)) event.preventDefault();
    };
    window.addEventListener("keydown", this.bound.keyDown);
    window.addEventListener("keyup", this.bound.keyUp);

    this.bound.blur = () => this.releaseAll();
    window.addEventListener("blur", this.bound.blur);
    document.addEventListener("visibilitychange", this.bound.blur);

    this.startGamepadLoop();

    this.bound.touchStart = (event) => this.handleTouchStart(event);
    this.bound.touchMove = (event) => this.handleTouchMove(event);
    this.bound.touchEnd = (event) => this.handleTouchEnd(event);
    video.addEventListener("pointerdown", this.bound.touchStart);
    video.addEventListener("pointermove", this.bound.touchMove);
    video.addEventListener("pointerup", this.bound.touchEnd);
    video.addEventListener("pointercancel", this.bound.touchEnd);
  }

  shouldSwallow(code) {
    return (
      code === "Tab" ||
      code === "Space" ||
      code === "ArrowUp" ||
      code === "ArrowDown" ||
      code === "ArrowLeft" ||
      code === "ArrowRight" ||
      code === "Backspace" ||
      code === "Quote" ||
      code === "Slash"
    );
  }

  capture() {
    if (!this.video) return;
    // iOS Safari has no pointer lock at all. Touch drags are the input path
    // there, and they must not depend on this succeeding.
    if (typeof this.video.requestPointerLock !== "function") return;
    const request = this.video.requestPointerLock({ unadjustedMovement: true });
    if (request && typeof request.catch === "function") {
      // Some browsers reject unadjustedMovement; retry without it.
      request.catch(() => this.video.requestPointerLock());
    }
  }

  release() {
    if (document.pointerLockElement) document.exitPointerLock();
  }

  releaseAll() {
    for (const code of this.heldKeys) this.send({ t: "key", code, down: false });
    for (const button of this.heldButtons) this.send({ t: "btn", button, down: false });
    this.heldKeys.clear();
    this.heldButtons.clear();
    this.enabled = false;
    this.onPointerLockChange?.(false);
  }

  /* ----------------------------------------------------------- gamepads */
  startGamepadLoop() {
    if (this.gamepadLoop) return;
    const poll = () => {
      this.pollGamepads();
      this.gamepadLoop = requestAnimationFrame(poll);
    };
    this.gamepadLoop = requestAnimationFrame(poll);
  }

  pollGamepads() {
    if (!navigator.getGamepads) return;
    for (const pad of navigator.getGamepads()) {
      if (!pad) continue;
      const buttons = pad.buttons.map((button) => Number(button.value.toFixed(2)));
      const axes = pad.axes.map((axis) => Number(axis.toFixed(3)));
      const signature = `${axes.join(",")}|${buttons.join(",")}`;
      if (this.lastPadSignature.get(pad.index) === signature) continue;
      this.lastPadSignature.set(pad.index, signature);
      this.send({ t: "pad", index: pad.index, axes, buttons, id: pad.id.slice(0, 48) });
      this.onGamepadChange?.(pad);
    }
  }

  /* -------------------------------------------------------------- touch */
  handleTouchStart(event) {
    if (event.pointerType === "mouse") {
      // Desktop click: capture the pointer, which is the whole interaction.
      return;
    }
    if (!this.touchEnabled) return;
    event.preventDefault();
    this.touchState = { id: event.pointerId, x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY, moved: 0, at: performance.now() };
  }

  handleTouchMove(event) {
    if (!this.touchEnabled || !this.touchState || event.pointerId !== this.touchState.id) return;
    event.preventDefault();
    const dx = event.clientX - this.touchState.x;
    const dy = event.clientY - this.touchState.y;
    this.touchState.x = event.clientX;
    this.touchState.y = event.clientY;
    this.touchState.moved += Math.abs(dx) + Math.abs(dy);
    // A phone shows a 1920-wide desktop on a ~390-pixel stage: dragging across
    // it should cross the desktop, so scale by the ratio between the decoded
    // picture and the element showing it.
    if (dx || dy) {
      const scale = this.video && this.video.videoWidth ? Math.min(6, Math.max(1, this.video.videoWidth / (this.video.clientWidth || 1))) : 2;
      this.send({ t: "mouse", dx: Math.round(dx * scale), dy: Math.round(dy * scale) });
    }
  }

  handleTouchEnd(event) {
    if (!this.touchEnabled || !this.touchState || event.pointerId !== this.touchState.id) return;
    const { moved, at } = this.touchState;
    this.touchState = null;
    if (moved < 12 && performance.now() - at < 300) {
      this.send({ t: "btn", button: "left", down: true });
      setTimeout(() => this.send({ t: "btn", button: "left", down: false }), 45);
    }
  }

  setTouchEnabled(enabled) {
    this.touchEnabled = Boolean(enabled);
  }

  dispose() {
    if (this.gamepadLoop) cancelAnimationFrame(this.gamepadLoop);
    this.gamepadLoop = null;
    document.removeEventListener("pointerlockchange", this.bound.pointerLock);
    document.removeEventListener("mousemove", this.bound.mouseMove);
    document.removeEventListener("mousedown", this.bound.mouseDown);
    document.removeEventListener("mouseup", this.bound.mouseUp);
    document.removeEventListener("wheel", this.bound.wheel);
    window.removeEventListener("keydown", this.bound.keyDown);
    window.removeEventListener("keyup", this.bound.keyUp);
    window.removeEventListener("blur", this.bound.blur);
    document.removeEventListener("visibilitychange", this.bound.blur);
    if (this.video) {
      this.video.removeEventListener("pointerdown", this.bound.touchStart);
      this.video.removeEventListener("pointermove", this.bound.touchMove);
      this.video.removeEventListener("pointerup", this.bound.touchEnd);
      this.video.removeEventListener("pointercancel", this.bound.touchEnd);
    }
    this.video = null;
  }
}

"use strict";

const { spawn, execFileSync } = require("node:child_process");
const { lookup } = require("./keymap");

function has(binary) {
  try {
    execFileSync(process.platform === "win32" ? "where" : "which", [binary], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

/**
 * X11 injector. A single long-lived `xdotool -` child reads commands from
 * stdin, so a mouse move costs one line write instead of a process spawn.
 * Wayland sessions are not supported by xdotool; use XWayland or the
 * `ydotool` setup described in the README.
 */
class LinuxInjector {
  constructor({ log }) {
    this.log = log;
    this.name = "xdotool";
    this.child = null;
    this.available = has("xdotool");
  }

  start() {
    if (!this.available || this.child) return this.available;
    this.child = spawn("xdotool", ["-"], { stdio: ["pipe", "ignore", "pipe"] });
    this.child.stderr.on("data", (chunk) => this.log?.debug(`xdotool: ${String(chunk).trim()}`));
    this.child.on("error", (error) => this.log?.warn(`xdotool failed: ${error.message}`));
    this.child.on("exit", () => {
      this.child = null;
    });
    return true;
  }

  write(line) {
    if (!this.child) return;
    try {
      this.child.stdin.write(`${line}\n`);
    } catch (error) {
      this.log?.debug(`xdotool write failed: ${error.message}`);
    }
  }

  key(code, down) {
    const mapped = lookup(code);
    if (!mapped) return;
    this.write(`${down ? "keydown" : "keyup"} ${mapped.x}`);
  }

  mouseMove(dx, dy) {
    if (!dx && !dy) return;
    this.write(`mousemove_relative -- ${Math.round(dx)} ${Math.round(dy)}`);
  }

  mouseButton(button, down) {
    const index = { left: 1, middle: 2, right: 3, back: 8, forward: 9 }[button];
    if (!index) return;
    this.write(`${down ? "mousedown" : "mouseup"} ${index}`);
  }

  wheel(dx, dy) {
    if (dy) this.write(`click --repeat ${Math.max(1, Math.round(Math.abs(dy) / 100))} ${dy < 0 ? 4 : 5}`);
    if (dx) this.write(`click --repeat ${Math.max(1, Math.round(Math.abs(dx) / 100))} ${dx < 0 ? 6 : 7}`);
  }

  close() {
    if (this.child) {
      try {
        this.child.stdin.end();
        this.child.kill();
      } catch {
        /* already gone */
      }
      this.child = null;
    }
  }
}

module.exports = { LinuxInjector, has };

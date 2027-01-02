"use strict";

const { spawn } = require("node:child_process");
const { lookup } = require("./keymap");

/**
 * SendInput helper compiled inside a long-lived PowerShell process. Starting
 * PowerShell costs a few hundred milliseconds once; after that each injected
 * event is a single line written to stdin, which keeps input latency low.
 *
 * `mouse_event` is used for relative motion (dx/dy) so the host applies its
 * own pointer acceleration, exactly like a physical mouse.
 */
const SCRIPT = `
$ErrorActionPreference = "Stop"
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class MWInject {
  [DllImport("user32.dll")] static extern void mouse_event(uint dwFlags, int dx, int dy, uint dwData, IntPtr extra);
  [DllImport("user32.dll")] static extern void keybd_event(byte vk, byte scan, uint flags, IntPtr extra);
  public static void Move(int dx, int dy) { mouse_event(0x0001, dx, dy, 0, IntPtr.Zero); }
  public static void Down(uint flag) { mouse_event(flag, 0, 0, 0, IntPtr.Zero); }
  public static void Wheel(int delta) { mouse_event(0x0800, 0, 0, (uint)delta, IntPtr.Zero); }
  public static void HWheel(int delta) { mouse_event(0x01000, 0, 0, (uint)delta, IntPtr.Zero); }
  public static void Key(byte vk, bool down) { keybd_event(vk, 0, (uint)(down ? 0 : 2), IntPtr.Zero); }
}
"@
[Console]::Out.WriteLine("READY")
while ($true) {
  $line = [Console]::In.ReadLine()
  if ($line -eq $null) { break }
  $p = $line.Split(" ")
  try {
    switch ($p[0]) {
      "m" { [MWInject]::Move([int]$p[1], [int]$p[2]) }
      "d" { switch ($p[1]) { "left" { [MWInject]::Down(0x0002) } "right" { [MWInject]::Down(0x0008) } "middle" { [MWInject]::Down(0x0020) } } }
      "u" { switch ($p[1]) { "left" { [MWInject]::Down(0x0004) } "right" { [MWInject]::Down(0x0010) } "middle" { [MWInject]::Down(0x0040) } } }
      "w" { [MWInject]::Wheel([int]$p[1]) }
      "hw" { [MWInject]::HWheel([int]$p[1]) }
      "k" { [MWInject]::Key([byte]$p[1], [bool]::Parse($p[2])) }
    }
  } catch { }
}
`;

class WindowsInjector {
  constructor({ log }) {
    this.log = log;
    this.name = "SendInput";
    this.child = null;
    this.ready = false;
    this.available = process.platform === "win32";
  }

  start() {
    if (!this.available || this.child) return this.available;
    this.child = spawn("powershell.exe", ["-NoLogo", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", "-"], {
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
    });
    this.child.stdout.on("data", (chunk) => {
      const text = String(chunk);
      if (text.includes("READY")) this.ready = true;
      else this.log?.debug(`powershell: ${text.trim()}`);
    });
    this.child.stderr.on("data", (chunk) => this.log?.debug(`powershell: ${String(chunk).trim()}`));
    this.child.on("error", (error) => this.log?.warn(`PowerShell injector failed: ${error.message}`));
    this.child.on("exit", () => {
      this.child = null;
      this.ready = false;
    });
    this.child.stdin.write(`${SCRIPT}\n`);
    return true;
  }

  write(line) {
    if (!this.child || !this.ready) return;
    try {
      this.child.stdin.write(`${line}\n`);
    } catch (error) {
      this.log?.debug(`injector write failed: ${error.message}`);
    }
  }

  key(code, down) {
    const mapped = lookup(code);
    if (!mapped) return;
    this.write(`k ${mapped.vk} ${down ? "true" : "false"}`);
  }

  mouseMove(dx, dy) {
    if (!dx && !dy) return;
    this.write(`m ${Math.round(dx)} ${Math.round(dy)}`);
  }

  mouseButton(button, down) {
    const action = down ? "d" : "u";
    if (["left", "right", "middle"].includes(button)) this.write(`${action} ${button}`);
  }

  wheel(dx, dy) {
    if (dy) this.write(`w ${Math.round(-dy)}`);
    if (dx) this.write(`hw ${Math.round(dx)}`);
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
      this.ready = false;
    }
  }
}

module.exports = { WindowsInjector };

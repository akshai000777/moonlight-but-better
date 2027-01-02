"use strict";

const { LinuxInjector } = require("./linux");
const { WindowsInjector } = require("./windows");
const { MacInjector } = require("./macos");

class NoopInjector {
  constructor({ log }) {
    this.log = log;
    this.name = "none";
    this.available = true;
  }

  start() {
    this.log?.warn("Input injection is disabled (--no-input): the stream is view-only");
    return true;
  }

  key() {}
  mouseMove() {}
  mouseButton() {}
  wheel() {}
  close() {}
}

/**
 * Pick the platform injector. Input is best effort by design: a missing
 * xdotool must never stop the video from flowing.
 */
function createInjector(config, log) {
  if (!config.input) return new NoopInjector({ log });

  let injector;
  if (process.platform === "win32") injector = new WindowsInjector({ log });
  else if (process.platform === "darwin") injector = new MacInjector({ log });
  else injector = new LinuxInjector({ log });

  if (injector.available === false) {
    log.warn(`No input backend found for ${process.platform}; the stream will be view-only. See bridge/README.md`);
    return new NoopInjector({ log });
  }

  try {
    injector.start();
  } catch (error) {
    log.warn(`Input backend failed to start: ${error.message}`);
    return new NoopInjector({ log });
  }

  log.info(`Input injection: ${injector.name}`);
  return injector;
}

module.exports = { createInjector, NoopInjector };

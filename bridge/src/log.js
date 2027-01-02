"use strict";

const LEVELS = { silent: 0, error: 1, warn: 2, info: 3, debug: 4 };

const COLORS = {
  error: "\u001b[31m",
  warn: "\u001b[33m",
  info: "\u001b[36m",
  debug: "\u001b[90m",
  reset: "\u001b[0m",
};

/**
 * Small dependency-free logger. Keeps the last N lines in memory so the
 * "what went wrong" trail can be shown in the terminal summary even when the
 * ffmpeg child process is chatty.
 */
function createLogger(level = "info", { color } = {}) {
  const threshold = LEVELS[level] === undefined ? LEVELS.info : LEVELS[level];
  const useColor = color === undefined ? Boolean(process.stdout.isTTY) : color;
  const history = [];

  function emit(kind, args) {
    if (LEVELS[kind] > threshold) return;
    const text = args
      .map((a) => (a instanceof Error ? `${a.message}${a.stack ? `\n${a.stack}` : ""}` : typeof a === "string" ? a : JSON.stringify(a)))
      .join(" ");
    const line = `${new Date().toISOString().slice(11, 23)} ${kind.padEnd(5)} ${text}`;
    history.push(line);
    if (history.length > 400) history.shift();
    const stream = kind === "error" || kind === "warn" ? process.stderr : process.stdout;
    stream.write(useColor ? `${COLORS[kind] || ""}${line}${COLORS.reset}\n` : `${line}\n`);
  }

  return {
    level,
    error: (...a) => emit("error", a),
    warn: (...a) => emit("warn", a),
    info: (...a) => emit("info", a),
    debug: (...a) => emit("debug", a),
    history: () => history.slice(),
  };
}

module.exports = { createLogger, LEVELS };

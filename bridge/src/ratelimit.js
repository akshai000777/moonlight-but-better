"use strict";

/**
 * Pairing-code brute force guard.
 *
 * A 6-digit code is only ~20 bits, which is plenty on a LAN but not once the
 * bridge is exposed through a public tunnel. Ten wrong codes from one address
 * lock that address out for five minutes.
 */

const MAX_FAILURES = 10;
const LOCKOUT_MS = 5 * 60 * 1000;

class PairingLimiter {
  constructor({ maxFailures = MAX_FAILURES, lockoutMs = LOCKOUT_MS } = {}) {
    this.maxFailures = maxFailures;
    this.lockoutMs = lockoutMs;
    this.entries = new Map();
  }

  /** Milliseconds left on the lockout, or 0 when the address may try again. */
  lockedFor(address, now = Date.now()) {
    const entry = this.entries.get(address);
    if (!entry || !entry.lockedUntil) return 0;
    const remaining = entry.lockedUntil - now;
    if (remaining <= 0) {
      this.entries.delete(address);
      return 0;
    }
    return remaining;
  }

  /** Record a wrong code. Returns the lockout length once it triggers, else 0. */
  fail(address, now = Date.now()) {
    const entry = this.entries.get(address) || { failures: 0, lockedUntil: 0 };
    entry.failures += 1;
    let locked = 0;
    if (entry.failures >= this.maxFailures) {
      entry.lockedUntil = now + this.lockoutMs;
      entry.failures = 0;
      locked = this.lockoutMs;
    }
    this.entries.set(address, entry);
    return locked;
  }

  succeed(address) {
    this.entries.delete(address);
  }

  reset() {
    this.entries.clear();
  }
}

module.exports = { PairingLimiter, MAX_FAILURES, LOCKOUT_MS };

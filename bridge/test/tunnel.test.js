"use strict";

/**
 * Pure-logic tests for online hosting (no tunnel is actually opened).
 *
 *   node test/tunnel.test.js
 */

const { parseTunnelUrl, buildTunnelCommand, pickProvider, PROVIDERS } = require("../src/tunnel");
const { PairingLimiter } = require("../src/ratelimit");

let failures = 0;
function check(name, ok, detail = "") {
  if (!ok) failures += 1;
  process.stdout.write(`${ok ? "  ok  " : "  FAIL"}  ${name}${detail ? `  (${detail})` : ""}\n`);
}

/* ------------------------------------------------------------- url parsing */

const cloudflaredSample = `
2027-01-02T04:31:11Z INF Requesting new quick Tunnel on trycloudflare.com...
2027-01-02T04:31:12Z INF |  https://quiet-river-1234.trycloudflare.com  |
2027-01-02T04:31:12Z INF +--------------------------------------------------------------------------------------------+
`;
check("cloudflared quick tunnel URL", parseTunnelUrl("cloudflared", cloudflaredSample) === "https://quiet-river-1234.trycloudflare.com");

const localtunnelSample = "your url is: https://spicy-donkey-42.loca.lt";
check("localtunnel URL", parseTunnelUrl("localtunnel", localtunnelSample) === "https://spicy-donkey-42.loca.lt");

const ngrokSample = 't=2027-01-02T04:31:12+0000 lvl=info msg="started tunnel" obj=tunnels name=command_line addr=http://localhost:8770 url=https://abcd-1234.ngrok-free.app';
check("ngrok URL", parseTunnelUrl("ngrok", ngrokSample) === "https://abcd-1234.ngrok-free.app");

check("no URL in noise", parseTunnelUrl("cloudflared", "INF starting metrics server") === null);
check("unknown provider is ignored", parseTunnelUrl("nope", "https://x.trycloudflare.com") === null);
check("trailing slash trimmed", parseTunnelUrl("localtunnel", "your url is: https://a.loca.lt/") === "https://a.loca.lt");
check("empty input is safe", parseTunnelUrl("cloudflared", "") === null);

/* ---------------------------------------------------------- command lines */

const cf = buildTunnelCommand("cloudflared", { port: 8770, secure: true });
check("cloudflared targets the local https origin", cf.args.includes("https://localhost:8770"));
check("cloudflared skips TLS verification for the self-signed cert", cf.args.includes("--no-tls-verify") && cf.args.includes("--no-autoupdate"));
check("cloudflared does not use --no-tls-verify over plain http", !buildTunnelCommand("cloudflared", { port: 8770, secure: false }).args.includes("--no-tls-verify"));

const lt = buildTunnelCommand("localtunnel", { port: 8770 });
check("localtunnel runs through npx with the port", lt.args.includes("localtunnel") && lt.args.includes("8770"));

const ng = buildTunnelCommand("ngrok", { port: 8770 });
check("ngrok forwards http to the port", ng.args[0] === "http" && ng.args.includes("8770"));

check("unknown provider builds nothing", buildTunnelCommand("nope", { port: 1 }) === null);

/* ------------------------------------------------------------- selection */

check("explicit provider wins", pickProvider("ngrok") === "ngrok");
check("auto falls back to something usable", PROVIDERS.includes(pickProvider("auto")));

/* ------------------------------------------------------- pairing limiter */

const limiter = new PairingLimiter({ maxFailures: 3, lockoutMs: 1000 });
const now = 1_000_000;
check("fresh address is not locked", limiter.lockedFor("1.2.3.4", now) === 0);
limiter.fail("1.2.3.4", now);
limiter.fail("1.2.3.4", now);
check("still unlocked after two bad codes", limiter.lockedFor("1.2.3.4", now) === 0);
const locked = limiter.fail("1.2.3.4", now);
check("third bad code triggers a lockout", locked === 1000);
check("address reports the lockout", limiter.lockedFor("1.2.3.4", now + 200) === 800);
check("other addresses are unaffected", limiter.lockedFor("5.6.7.8", now) === 0);
check("lockout expires", limiter.lockedFor("1.2.3.4", now + 1500) === 0);

limiter.fail("9.9.9.9", now);
limiter.succeed("9.9.9.9");
check("a correct code clears the counter", limiter.fail("9.9.9.9", now) === 0);

process.stdout.write(failures ? `\n${failures} failure(s)\n` : "\nonline hosting: all checks pass\n");
process.exit(failures ? 1 : 0);

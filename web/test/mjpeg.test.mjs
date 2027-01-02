// The compatibility picture's client half. Run: node web/test/mjpeg.test.mjs
//
// Two things here are worth locking down. The URL has to be derived from the
// signalling URL that actually connected - a page served from GitHub Pages
// talks to a bridge on another origin, over `ws://` or `wss://` depending on
// what worked - and the JPEG splitter has to survive a proxy that coalesces two
// frames into one message, because that turns a picture into garbage.

import { mjpegUrl, splitJpegFrames } from "../assets/js/mjpeg.js";

let passed = 0;
const failures = [];
function check(name, condition, detail = "") {
  if (condition) {
    passed += 1;
    return;
  }
  failures.push(`${name}${detail ? ` (${detail})` : ""}`);
}

// --------------------------------------------------------------- the URL ---
check("ws stays ws", mjpegUrl("ws://192.168.1.20:8770/signal", "123456") === "ws://192.168.1.20:8770/mjpeg?token=123456");
check("wss stays wss", mjpegUrl("wss://quiet-river.trycloudflare.com/signal", "abc") === "wss://quiet-river.trycloudflare.com/mjpeg?token=abc");
check("a port survives", mjpegUrl("wss://192.168.1.20:8770/signal", "1").includes(":8770/mjpeg"));
check("the token is encoded", mjpegUrl("ws://host/signal", "a b&c").endsWith("token=a%20b%26c"));
check("no token, no query", mjpegUrl("ws://host/signal", "") === "ws://host/mjpeg");
check("no signalling url, no url", mjpegUrl("", "1") === null);

// ------------------------------------------------------------ the splitter --
/** A fake JPEG: SOI, a payload, EOI. */
const jpeg = (marker = 0x11, size = 8) => Uint8Array.from([0xff, 0xd8, marker, ...new Array(size).fill(0x42), 0xff, 0xd9]);

const one = splitJpegFrames(jpeg());
check("one frame in, one frame out", one.length === 1, String(one.length));
check("the frame keeps its markers", one[0][0] === 0xff && one[0][1] === 0xd8 && one[0].at(-2) === 0xff && one[0].at(-1) === 0xd9);

const two = new Uint8Array([...jpeg(0x21), ...jpeg(0x22)]);
check("two coalesced frames are both recovered", splitJpegFrames(two).length === 2);

const padded = new Uint8Array([0x00, 0x01, ...jpeg(0x31), 0x07]);
check("leading garbage is skipped", splitJpegFrames(padded).length === 1);
check("...and the frame starts at the SOI", splitJpegFrames(padded)[0][2] === 0x31);

check("a truncated frame yields nothing", splitJpegFrames(Uint8Array.from([0xff, 0xd8, 1, 2, 3])).length === 0);
check("empty input yields nothing", splitJpegFrames(new Uint8Array()).length === 0);
check("no markers, no frames", splitJpegFrames(Uint8Array.from([1, 2, 3, 4])).length === 0);

// A JPEG is allowed to contain 0xFF bytes inside its payload; only 0xD8/0xD9
// after 0xFF are markers.
const withFf = Uint8Array.from([0xff, 0xd8, 0xff, 0x00, 0xff, 0xd9]);
check("an escaped 0xFF00 inside a frame does not end it", splitJpegFrames(withFf).length === 1);

if (failures.length) {
  process.stderr.write(`\n${failures.map((line) => `  FAIL  ${line}`).join("\n")}\n\n${passed}/${passed + failures.length} compat checks passed\n`);
  process.exit(1);
}
process.stdout.write(`\n${passed}/${passed} compat checks passed\n`);

// Address parsing is the one piece of client logic that can be unit tested
// without a browser. Run: node web/test/address.test.mjs
import { parseTarget } from "../assets/js/api.js";

const pagesOrigin = { protocol: "https:", hostname: "akshai000777.github.io", port: "" };
const servedByBridge = { protocol: "https:", hostname: "192.168.1.20", port: "8770" };
const behindProxy = { protocol: "https:", hostname: "8770-abc.e2b.app", port: "" };

const cases = [
  ["192.168.1.20:8770", pagesOrigin, "https://192.168.1.20:8770", "wss://192.168.1.20:8770/signal"],
  ["my-pc", pagesOrigin, "https://my-pc:8770", "wss://my-pc:8770/signal"],
  ["http://my-pc:9000", pagesOrigin, "http://my-pc:9000", "ws://my-pc:9000/signal"],
  ["192.168.1.20", servedByBridge, "https://192.168.1.20:8770", "wss://192.168.1.20:8770/signal"],
  ["8770-abc.e2b.app", behindProxy, "https://8770-abc.e2b.app", "wss://8770-abc.e2b.app/signal"],
  ["  https://pc:8770/  ", pagesOrigin, "https://pc:8770", "wss://pc:8770/signal"],
];

let failures = 0;
for (const [input, page, origin, signal] of cases) {
  const result = parseTarget(input, page.protocol, page);
  const ok = Boolean(result) && result.primary.origin === origin && result.primary.signal === signal;
  if (!ok) failures += 1;
  console.log(`${ok ? "ok  " : "FAIL"} ${JSON.stringify(input)} -> ${result?.primary.signal || "<none>"}`);
}

if (parseTarget("", pagesOrigin) !== null) {
  failures += 1;
  console.log("FAIL empty input should return null");
}

console.log(failures ? `\n${failures} failure(s)` : `\nall ${cases.length} address cases pass`);
process.exit(failures ? 1 : 0);

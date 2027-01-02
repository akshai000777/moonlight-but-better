// The way in, checked as files rather than in a browser: the "click here" entry
// point on the GitHub side (README button) and in the landing page itself.
// Run: node web/test/launcher.test.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { guiUrl, parseTarget } from "../assets/js/api.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "../..");
const read = (rel) => fs.readFileSync(path.join(repo, rel), "utf8");

const PAGES = "https://akshai000777.github.io/moonlight-but-better/";

let failures = 0;
let checks = 0;
function check(name, condition, detail = "") {
  checks += 1;
  if (!condition) failures += 1;
  console.log(`${condition ? "ok  " : "FAIL"} ${name}${detail && !condition ? ` — ${detail}` : ""}`);
}

/* ------------------------------------------------------------------ landing */

const html = read("web/index.html");

check("landing has the launcher panel", /id="device-cta"/.test(html));
check("landing defines the launcher exactly once", (html.match(/id="device-cta"/g) || []).length === 1);
check(
  "launcher sits above the connect form",
  html.indexOf('id="device-cta"') > 0 &&
    html.indexOf('id="device-cta"') < html.indexOf('id="connect-form"'),
  "the entry point has to be the first thing on the connect screen",
);
check("launcher starts hidden until JS decides", /id="device-cta"[^>]*hidden/.test(html));

const cta = html.slice(html.indexOf('id="device-cta"'), html.indexOf('id="connect-form"'));
check("launcher button is labelled 'Click here'", /Click here/i.test(cta), "the user asked for an unmistakable click-here");
check("launcher button is the big variant", /class="btn btn-launch btn-xl"/.test(cta));
check("launcher button has a live label element", /<span class="btn-label">/.test(cta));
check("launcher keeps its help line", /id="device-help"/.test(cta));
check("launcher button is a link, not a script call", /<a id="link-open-device"[^>]*href=/.test(cta));

/* ------------------------------------------------------------------- styles */

const css = read("web/assets/styles.css");
check("big button style exists", /\.btn-xl\s*\{/.test(css));
check("big button is a real target size", /\.btn-xl\s*\{[^}]*min-height:\s*6[0-9]px/.test(css), "64px or more, thumb-sized");
check("launcher panel style exists", /\.device-hero\s*\{/.test(css));
check(
  "hidden beats the flex layout",
  /\.device-hero\[hidden\]\s*\{[^}]*display:\s*none/.test(css),
  "[hidden] loses to display:flex without this rule",
);
check("launcher panel stacks on a phone", /@media \(max-width: 640px\)[\s\S]{0,400}\.device-hero\s*\{[^}]*flex-direction: column/.test(css));
check("dead .device-cta rules were removed", !/\.device-cta\s*\{/.test(css));

/* ----------------------------------------------------------------------- js */

const app = read("web/assets/js/app.js");
check("launcher is hidden when the bridge serves the page", /if \(detectBundledBridge\(\)\) \{\s*\n\s*el\.deviceCta\.hidden = true/.test(app));
check("label follows the typed address", /linkOpenDeviceLabel\.textContent = url \? "Click here to open your PC" : "Click here to open the GUI"/.test(app));
check("clicking with no address scrolls to the field", /scrollIntoView/.test(app));

const ui = read("web/assets/js/ui.js");
check("ui exposes the live label", /linkOpenDeviceLabel: document\.querySelector\("#link-open-device \.btn-label"\)/.test(ui));

/* ------------------------------------------------------------------- readme */

const readme = read("README.md");
check("README opens with the button", readme.indexOf("docs/images/click-here.svg") < readme.indexOf("An unofficial Android client fork"));
check("README button links to the Pages site", new RegExp(`<a href="${PAGES}"`).test(readme));
check("README repeats the link as text", readme.includes(`▶ Click here to open the web GUI`));
check("README documents the one-tap ?host= link", readme.includes(`${PAGES}?host=192.168.1.20:8770`));

const svgRel = "docs/images/click-here.svg";
check("button image is committed", fs.existsSync(path.join(repo, svgRel)));
const svg = read(svgRel);
check("button image is an svg with a size", /^<svg[\s\S]*viewBox="0 0 500 64"/.test(svg));
check("button image says click here", /CLICK HERE/.test(svg));
check("button image is not part of the published bundle", !fs.existsSync(path.join(repo, "web", svgRel)));

/* --------------------------------------------------- hand-off URL it opens */

const pagesOrigin = { protocol: "https:", hostname: "akshai000777.github.io", port: "" };
for (const [raw, expected] of [
  ["192.168.1.20:8770", "https://192.168.1.20:8770/"],
  ["192.168.1.20", "https://192.168.1.20:8770/"],
  ["https://quiet-river-1234.trycloudflare.com", "https://quiet-river-1234.trycloudflare.com/"],
]) {
  const got = guiUrl(raw, pagesOrigin.protocol, pagesOrigin);
  check(`click here opens ${expected}`, got === expected, `got ${got}`);
}
check("no address opens nothing", guiUrl("", pagesOrigin.protocol, pagesOrigin) === null);
check("whitespace opens nothing", guiUrl("   ", pagesOrigin.protocol, pagesOrigin) === null);

console.log(`\n${checks - failures}/${checks} launcher checks passed`);
process.exit(failures ? 1 : 0);

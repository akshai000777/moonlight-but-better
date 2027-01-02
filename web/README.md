# Moonlight Web — client

A browser client that plays a PC stream over WebRTC. Plain ES modules, no build
step, no dependencies, no bundler: what you see here is what is served.

It is the front half of Moonlight Web — the half that runs on the gaming PC is
[`../bridge`](../bridge).

## Run it

**Option A — the bridge serves this folder (recommended).** Start the bridge and
open `https://<pc-ip>:8770`. Same origin, `wss://`, secure context, gamepads and
keyboard lock all work.

**Option B — GitHub Pages.** The same bundle is published at
`https://<user>.github.io/moonlight-but-better/`. This is fine for trying the UI
and for connecting to a bridge that is reachable over `wss://`. A page served
from `https://` cannot open a `ws://` socket to a LAN address (mixed content), so
if connecting fails, open the bridge's own address instead — that page *is* this
page.

**Option C — any static host.** Copy the folder, serve it, done.

## Files

```
index.html              shell: connect screen, stage, settings sheet
assets/styles.css       AetherStream design tokens and components
assets/js/app.js        orchestration: connect -> offer -> answer -> play
assets/js/api.js        signalling client (protocol v1) + address parsing
assets/js/rtc.js        RTCPeerConnection setup, ICE, RTP statistics
assets/js/input.js      pointer lock, keyboard, wheel, gamepad, touch
assets/js/stats.js      fps / bitrate / RTT sampling
assets/js/ui.js         DOM helpers, toasts, segmented controls
assets/js/store.js      localStorage settings
sw.js, manifest.webmanifest, icons/   installable PWA shell
```

## Controls

| Input | Action |
| --- | --- |
| Click the picture | capture the mouse (pointer lock) |
| `Esc` | release the mouse |
| `F` | fullscreen |
| `I` | toggle the stats overlay |
| Gamepad | press any button once so the browser exposes it |

Relative mouse motion is forwarded as-is, so the PC applies its own pointer
acceleration — the same feel as a native Moonlight client. Held keys and buttons
are released automatically when the tab loses focus, so nothing gets stuck on
the host.

## Settings

Stored in `localStorage` (`moonlight-web.settings.v1`): resolution, frame rate,
bitrate, codec, audio, stats overlay, touch input, and the last address/code.
They apply on the next connection, which keeps negotiation — and its failure
modes — in one predictable place.

## Deployment

`.github/workflows/pages.yml` syntax-checks every module, validates the
manifest, fails if `index.html` references a file that does not exist, and then
publishes `web/` to GitHub Pages on every push to `main`.

## Known limits

- Chrome/Edge give the best result; Safari lacks keyboard lock and some codecs.
- Audio autoplay may need one click (the browser's policy, not ours).
- The hosted copy cannot reach a `ws://` bridge from an HTTPS page (mixed
  content) — use the bridge-served copy in that case.

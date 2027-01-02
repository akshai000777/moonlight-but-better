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

## Opening the GUI on a phone or tablet

The hosted copy is a launcher as well as a client. Two ways to get a device
straight into the GUI:

1. **From the page** - type the bridge address and tap the big **Click here to
   open your PC** button at the top. It navigates to `https://<pc-ip>:8770/`, the
   bridge's own page, which *is* allowed to reach your PC (a page served over
   HTTPS cannot open a `ws://` socket to a LAN address). The button stands first
   on the page precisely because that hand-off is the point of the hosted copy.
2. **From a link** - `?host=` turns any URL into a one-tap launcher, so you can
   bookmark it or turn it into a QR code:

   ```
   https://<user>.github.io/moonlight-but-better/?host=192.168.1.20:8770
   ```

   The bridge's own address works too: `https://192.168.1.20:8770/?host=192.168.1.20:8770`
   (it detects that it is already the GUI and stays put).

## Sharing a public link

If the bridge was started with `--online` it prints a public HTTPS URL (for
example `https://quiet-river-1234.trycloudflare.com`). That URL serves this same
page, recognises itself through `/health`, and prefills the address - so you only
type the pairing code. Any `?host=` link from the hosted copy is an alternative
way in.

The page and signalling go through the tunnel; the video is a direct WebRTC
connection, so it needs STUN (on by default) or a forwarded UDP port to work from
outside the LAN.

## Fullscreen

A real fullscreen button, on both screens:

* **Connect screen** - the **Fullscreen** button next to Connect.
* **Player** - the expand icon in the bottom bar, or press `F`.

State is shared: the button reports `aria-pressed`, and it follows the browser's
own `Esc` exit. iPhone and iPad Safari ship no `Element.requestFullscreen`, so
there the app falls back to a CSS fullscreen that fills the viewport and hides
the page chrome instead of showing a dead button.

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
assets/js/fullscreen.js portable fullscreen (native API, webkit prefix, iOS fallback)
sw.js, manifest.webmanifest, icons/   installable PWA shell
```

## Controls

| Input | Action |
| --- | --- |
| Click the picture | capture the mouse (pointer lock) |
| `Esc` | release the mouse |
| `F` | fullscreen (or the button on screen) |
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

## Tests

```bash
node web/test/address.test.mjs     # address parsing + launcher URL (13 cases)
node web/test/fullscreen.test.mjs  # native API, iPhone fallback, events (18 cases)
node web/test/launcher.test.mjs    # the click-here entry point, HTML + README
```

Both run in CI before anything is published.

## Known limits

- Chrome/Edge give the best result; Safari lacks keyboard lock and some codecs.
- Audio autoplay may need one click (the browser's policy, not ours).
- The hosted copy cannot reach a `ws://` bridge from an HTTPS page (mixed
  content) — use the bridge-served copy in that case.

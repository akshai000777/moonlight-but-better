# Moonlight Web — bridge

The bridge is the half of Moonlight Web that runs on your gaming PC. It captures
the screen, encodes it with ffmpeg, and hands the result to a browser over
WebRTC. The browser half lives in [`../web`](../web).

```
  gaming PC                                   your browser
 ┌──────────────────────────────┐            ┌───────────────────────────┐
 │ ffmpeg  ──RTP──▶  werift     │◀── WebRTC ─│  Moonlight Web client     │
 │ capture+encode    peer       │  video     │  <video> + WebCodecs      │
 │      ▲                       │  audio     │                           │
 │      │ spawn per session     │◀─datachan──│  mouse / keys / gamepad   │
 │  Session (one per client)    │   input    │                           │
 └──────────────────────────────┘            └───────────────────────────┘
```

## Requirements

| Thing | Notes |
| --- | --- |
| Node.js 18+ | Tested on 22. |
| ffmpeg | With `libx264`, ideally a hardware encoder too (`h264_nvenc`, `h264_qsv`, `h264_amf`, `h264_videotoolbox`). `npm install` pulls a static build automatically. |
| Node 18 + a browser with WebRTC | Chrome or Edge recommended. |

`npm install` installs an optional `@ffmpeg-installer/ffmpeg` package that ships
a static ffmpeg per platform. That build is old, though: on a current NVIDIA
driver its `h264_nvenc` is advertised and then refuses to open ("unsupported
param (12)"), and it does not know the modern `-preset p1` name. The startup
check below finds that out and picks the ffmpeg that actually works.

## Quick start

```bash
cd bridge
npm install
npm start
```

It prints something like:

```
  Moonlight Web bridge  ·  DESKTOP-7
  ----------------------------------------------------
  Open      https://localhost:8770
            https://192.168.1.20:8770
  Code      408112
  Source    screen
  Input     xdotool
```

Open one of those URLs **on the machine you want to play on**, accept the
self-signed certificate once, enter the code, and press Connect.

Want to check the pipeline before fighting with capture permissions?

```bash
npm run demo            # streams a synthetic test pattern + tone
```

## Options

```
Capture
  --source <demo|screen>   demo needs no permissions at all            [screen]
  --width / --height       capture size                                [1920x1080]
  --fps <n>                frames per second (5-120)                    [60]
  --bitrate <kbps>         video bitrate                               [20000]
  --codec <h264|vp8>       VP8 is for browsers without H.264            [h264]
  --encoder <name|auto>    nvenc, qsv, amf, videotoolbox, x264, x265…   [auto]
  --no-audio               don't send audio
  --display <display>      X11 display to grab, Linux                  [$DISPLAY]
  --window <title>         capture one window instead of the desktop    (Windows)
  --av-index <n>           avfoundation screen device index             (macOS)
  --ffmpeg <path>          use a specific ffmpeg binary

Server
  --port <n>               HTTPS/WSS port                               [8770]
  --bind <address>         listen address                              [0.0.0.0]
  --http                   plain HTTP (no gamepad, no keyboard lock)
  --token <digits>         fixed pairing code
  --reset-token            print a new pairing code and exit
  --ice-host <address>     extra host candidate for odd networks (repeatable)
  --online                 host the GUI publicly through a tunnel
  --tunnel <provider>      cloudflared | localtunnel | ngrok | auto        [auto]
  --no-stun                disable STUN (LAN only)
  --stun <url>             STUN server to use (repeatable)
  --no-ice-lite            run ICE checks from the bridge as well (default: the
                           browser does, which is what survives Safari)
  --no-input               view-only stream
  --log-level <level>      silent | error | warn | info | debug           [info]
  --save                   persist the current settings

Environment (checked on every start, installs nothing unless asked)
  --doctor                 check this PC and exit; 1 if a stream would fail
  --fix                    with --doctor, install/create what is missing
  --no-preflight           skip the startup check
```

Settings persist in `~/.moonlight-web/config.json`; the pairing code lives in
`~/.moonlight-web/token` and the self-signed certificate in
`~/.moonlight-web/{cert,key}.pem`.

## First run: the environment check

Every start begins with a probe of the machine, printed in the banner:

```
  Encoder   h264_nvenc (hardware)
  Audio     on (virtual-audio-capturer)
```

Run it on its own, without starting a server:

```bash
npm run doctor            # what is missing, and what to do about it
npm run doctor -- --fix   # install/create whatever is reported missing
```

`--doctor` exits non-zero when a stream would fail, so it is usable in CI.

**It decides by trying, not by trusting version strings.** For each ffmpeg
candidate (`--ffmpeg`, the bundled build, `$FFMPEG_PATH`, anything on `PATH`) it
encodes 0.3 s of a test pattern with the *same flags a session uses* and keeps
the one that works, preferring hardware. That is the only way to catch the two
failures that actually happen:

| Symptom | Cause | What the check does |
| --- | --- | --- |
| `Unknown preset p1` | ffmpeg older than 4.4 | falls back, then offers to install a current build |
| `unsupported param (12)` | NVENC too old for the installed driver | same: hardware is skipped, the reason is printed verbatim |
| session dies on start | Windows has no `virtual-audio-capturer` | runs video-only and says so, instead of failing |
| `EADDRINUSE` stack trace | another bridge already running | one line, with `--port <n+1>` suggested |

**Nothing is ever installed twice.** Each check is a probe: if a rule exists, a
device is present, or an encoder opens, it is reported `ok` and left alone.
`--fix` only acts on what failed, and only for the automatic fixes (ffmpeg via
`winget` / `brew` / `apt`, and the Windows firewall rule via `netsh`, which needs
an Administrator shell). Installing the audio device stays manual on purpose -
it is a DirectShow driver, so the check prints the screen-capture-recorder link
instead of running an installer silently.

Results are cached in `~/.moonlight-web/preflight.json` for 12 hours, keyed by
platform, codec, source, port and the ffmpeg candidate paths, so a normal start
adds no measurable delay. `--doctor` always re-probes; `--no-preflight` skips it.

### Windows first run, in full

```powershell
cd bridge
npm install
npm run doctor            # see what is missing
npm run doctor -- --fix   # ffmpeg, firewall rule (run as Administrator)
npm start                 # banner shows the encoder, audio state and labelled URLs
```

The banner labels every address for what it is, because a bare `100.91.203.101`
tells nobody anything:

```
  Open      https://192.168.29.232:8770      LAN (this network)
            https://100.91.203.101:8770      Tailscale (works anywhere)
            https://localhost:8770           this PC only
```

## Host it online

By default the GUI is reachable on your LAN only. `--online` puts it on a public
HTTPS URL so a phone on mobile data, or a friend in another city, can open the
page:

```bash
npm start -- --online
```

```
  ----------------------------------------------------
  Public    https://quiet-river-1234.trycloudflare.com
  Provider  cloudflared
  Open that URL on any device, anywhere, and use the same code.
```

| Provider | Install | Notes |
| --- | --- | --- |
| `cloudflared` (default) | [cloudflared releases](https://github.com/cloudflare/cloudflared/releases), `brew install cloudflared`, `winget install Cloudflare.cloudflared` | Free quick tunnels, no account, random URL each start. |
| `localtunnel` | nothing — runs through `npx` | Needs npm at runtime; loca.lt may ask for a "tunnel password" (your public IP). |
| `ngrok` | `ngrok` + a free auth token | Stable-ish URLs, needs `ngrok config add-authtoken`. |

Force one with `--tunnel cloudflared`, or disable STUN with `--no-stun`.

The page recognises itself through a tunnel: it probes `/health` on its own
origin, so the address field is prefilled and the "open on this device" launcher
hides. Everything travels over `wss://` on port 443, so no mixed content and no
certificate warning.

### What the tunnel does *not* do

The tunnel carries the **page and the signalling socket**. The video is a direct
WebRTC peer connection between the browser and this machine, so from outside your
LAN it still has to find a path:

* **Same Wi-Fi** — always works.
* **Different network** — STUN (on by default, `stun:stun.l.google.com:19302`)
  lets both sides discover their public addresses. This works when at least one
  side is not behind a symmetric NAT.
* **Symmetric NAT on both ends** — needs a relay: forward a UDP port range to
  this machine and add `--ice-host <your-public-ip>`, or put a TURN server in
  front (not wired up yet).

So: the page opens anywhere, the stream works on the LAN immediately and over
the internet when NAT cooperates.

### Security

* The pairing code is still required — a tunnel does not make the stream public.
* Ten wrong codes from one address lock that address out for five minutes
  (`src/ratelimit.js`); the forwarded address is read from `CF-Connecting-IP` /
  `X-Forwarded-For`, so it works through a tunnel.
* The tunnel URL is unguessable but not secret; stop the bridge (`Ctrl+C`) when
  you are done, or run without `--online`.

## Input injection

The bridge turns browser events into native ones. What it can do depends on the
PC:

| OS | Backend | Notes |
| --- | --- | --- |
| Windows | PowerShell + `SendInput` | Works out of the box. One long-lived PowerShell child; every event is a line on its stdin. |
| Linux (X11) | `xdotool` | `sudo apt install xdotool` / `sudo pacman -S xdotool`. |
| Linux (Wayland) | — | Not supported yet; run an X11 session, or add a `ydotool` backend. |
| macOS | `osascript`, `cliclick` for the pointer | Needs Accessibility permission for the app running the bridge. |

Without a backend the stream still works — it is simply view-only, and the
client says so.

**Gamepads are not injected yet.** The browser reports them and the client
forwards their state, but turning that into a virtual Xbox controller needs a
kernel driver (ViGEm on Windows, `uinput` on Linux). That is the next piece of
work; until then, map pad buttons onto keyboard keys in the game itself.

## How it works

1. The browser opens `/signal`, says `hello`, gets a `welcome`.
2. It sends `start` with the pairing code and the desired quality.
3. The bridge spawns **one ffmpeg per session**:

   ```
   ffmpeg -re -f lavfi -i testsrc2=…            (or gdigrab / x11grab / avfoundation)
          -c:v libx264 -preset ultrafast -tune zerolatency -bf 0 -g <fps>
          -f rtp rtp://127.0.0.1:<video port>?pkt_size=1200
          -c:a libopus -application lowdelay …
          -f rtp rtp://127.0.0.1:<audio port>?pkt_size=1200
   ```

4. Two `dgram` sockets read those RTP streams on loopback and write the packets
   straight into werift `MediaStreamTrack`s; werift owns SSRC, payload type and
   timestamp rewriting.
5. The bridge creates the offer (it is the media producer, like a WHEP server),
   the browser answers, and the input data channel is created by the bridge too.
   The offer is held until ICE gathering finishes, so it carries every candidate
   it will ever have - there is no trickle, so a half-empty offer means the
   browser has nowhere to send its checks. Both m-lines are bundled onto one
   transport, and the tracks advertise `a=msid` (Safari will not raise `ontrack`
   without it).
6. **ICE-lite.** The browser runs the connectivity checks; the bridge only
   answers them. This is not an optimisation, it is the fix for phones: a page
   that never asks for the camera is given opaque mDNS names instead of its real
   addresses, and those names do not resolve across Tailscale, or past a Windows
   firewall. `--no-ice-lite` runs the full agent instead.
7. Hardware encoders are tried first and fall back to `libx264` automatically if
   they cannot open. Each encoder is probed with the tuned flags and then with a
   plain set, because a driver can reject one option and take the whole hardware
   path with it.

## Tests

```bash
npm test              # preflight + tunnel + online hosting + integration + media
npm run test:unit     # the three that need no capture
```

`test/stream.test.js` is the one that would have caught the "Negotiating
video…" bug: it answers the bridge's real offer with a second WebRTC stack and
insists that the offer carries ICE candidates, that the peer reaches
`connected`, and that H.264 RTP actually arrives at the receiving track - once
with ICE-lite and once without. A session that is merely "connected" is not a
stream.

`test/preflight.test.js` runs the environment check against a fake ffmpeg that
advertises encoders it cannot open - the same lie the bundled build tells - and
asserts that a broken NVENC falls back to `libx264`, that a healthy PC produces
no fixes at all, and that a newer ffmpeg on `PATH` wins over the bundled one.

`test/integration.js` boots a real bridge on a random port with the demo source, answers as a browser
(werift), and asserts: the shell is served, the handshake works, an offer is
produced, RTP actually arrives, the data channel round-trips, and a wrong
pairing code is refused.

## When the picture never appears

Three things have to be true, and they fail in ways that look identical from the
phone (a spinner that says *Negotiating video…*):

1. **The page loads.** TCP 8770, or the tunnel. If the GUI opens, this is fine.
2. **The media ports are reachable.** UDP, on ports ICE picked. Windows Firewall
   does not allow these by default - the TCP rule is not enough - so the
   installer adds one named *Moonlight Web Bridge (media)*, and
   `npm run doctor -- --fix` adds the same rule. Without it the bridge's own log
   can still say `peer state: connected` while the browser never completes.
3. **The browser accepts the track.** Needs `a=msid` in the offer (see above)
   and H.264 in the answer.

```bash
npm run doctor            # "Firewall  tcp present · video present" is what you want
```

The client no longer spins forever: after 15 s it returns to the connect screen
and says what it saw (`ICE stayed "checking"`) plus the command to fix it.

## Limitations

- **LAN only.** No TURN server is configured, so a session will not cross a NAT.
  ICE-lite additionally requires the *browser* to be able to reach the bridge,
  which is why the firewall rule exists.
- Browser-side PLI is ignored: a keyframe is sent every second (`-g fps`), not on
  demand.
- HEVC and AV1 are not negotiable yet (werift has no H.265 SDP helper).
- One stream per connection, no session resume.

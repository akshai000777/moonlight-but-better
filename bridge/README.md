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
a static ffmpeg per platform. If that fails, install ffmpeg yourself and pass
`--ffmpeg /path/to/ffmpeg`, or just have `ffmpeg` on `PATH`.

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
  --no-input               view-only stream
  --log-level <level>      silent | error | warn | info | debug           [info]
  --save                   persist the current settings
```

Settings persist in `~/.moonlight-web/config.json`; the pairing code lives in
`~/.moonlight-web/token` and the self-signed certificate in
`~/.moonlight-web/{cert,key}.pem`.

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
6. Hardware encoders are tried first and fall back to `libx264` automatically if
   they cannot open.

## Tests

```bash
npm test
```

Boots a real bridge on a random port with the demo source, answers as a browser
(werift), and asserts: the shell is served, the handshake works, an offer is
produced, RTP actually arrives, the data channel round-trips, and a wrong
pairing code is refused.

## Limitations

- **LAN only.** No TURN server is configured, so a session will not cross a NAT.
- Browser-side PLI is ignored: a keyframe is sent every second (`-g fps`), not on
  demand.
- HEVC and AV1 are not negotiable yet (werift has no H.265 SDP helper).
- One stream per connection, no session resume.

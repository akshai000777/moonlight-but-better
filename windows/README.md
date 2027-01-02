# Windows 11 installer

One `.exe` that installs a working bridge on a clean Windows 11 machine: no
Node, no ffmpeg, no npm, no build tools. Everything is bundled.

```
moonlight-web-bridge-18.3.1-win11-setup.exe
├── Moonlight Web Bridge         (Start Menu, Start-up, optional desktop)
├── Open Moonlight Web           (opens https://localhost:8770)
└── Uninstall                    (removes files, the firewall rule and the start-up entry)
```

## What is inside

| Piece | Why it is bundled |
| --- | --- |
| `node.exe` | the runtime the bridge needs; the official win-x64 standalone binary, copied from the runner so no download is involved |
| `ffmpeg.exe`, `ffprobe.exe` | current GPL build (BtbN), so `h264_nvenc` actually opens on a modern NVIDIA driver — the npm-bundled 2019 build cannot, it fails with `unsupported param (12)` |
| `bridge\` | the server, with its production `node_modules` only |
| `web\` | the client the bridge serves (`server.js` resolves `../web`) |
| `start-bridge.cmd` | sets `FFMPEG_PATH` to the bundled ffmpeg, then runs the bridge and keeps the window open |

The installed size is roughly 150 MB, almost all of it Node and ffmpeg.

## Startup behaviour

`start-bridge.cmd` exports `FFMPEG_PATH` before starting the bridge, so the
environment check prefers the bundled, current ffmpeg over anything older that
happens to be on the machine. That is what turns `libx264` into `h264_nvenc` on
hardware the npm build rejects.

The check runs on every start and the banner reports what it found:

```
  Encoder   h264_nvenc (hardware)
  Audio     off (no capture device - pass --audio to force)
  Open      https://192.168.29.232:8770    LAN (this network)
            https://100.91.203.101:8770    Tailscale (works anywhere)
```

Windows has no audio loopback by default. Without the `virtual-audio-capturer`
device (from *screen-capture-recorder*) the bridge streams **video only** and
says so instead of failing — that is deliberate. Sound needs that DirectShow
device; a driver is not something an installer should add silently.

## Tasks offered by the installer

| Task | Default | Effect |
| --- | --- | --- |
| Start the bridge automatically when I sign in | on | shortcut in the **All Users** Start-up folder, runs minimised |
| Open the video path in Windows Firewall | on | TCP 8770 **and** a UDP rule per program for `node.exe` (both removed on uninstall). The UDP one is the video: without it the phone shows *Negotiating video…* forever even though the page loads. |
| Create a desktop shortcut | on | same as the Start Menu entry |

Both the firewall rule and the All Users start-up shortcut need elevation, so
the installer requires Administrator. A post-install page offers to open the GUI
or start the bridge immediately.

If something already listens on 8770 the installer says so at the end, with the
`--port 8771` hint, rather than letting the user wonder later.

## Uninstall

Settings → Apps → Installed apps → **Moonlight Web Bridge**. That stops a running
bridge (console window titled *Moonlight Web Bridge*), deletes the firewall rule,
the start-up entry and the program files.

`%USERPROFILE%\.moonlight-web` is **kept** — it holds the pairing code, the
self-signed certificate and saved settings. Delete it to start completely fresh.

## Building it

CI builds it; nothing is produced locally by accident.

```bash
gh workflow run "Windows 11 installer"          # build only, downloads as an artifact
git tag v18.3.1 && git push origin v18.3.1      # build + attach to the release
```

`.github/workflows/windows-release.yml` stages `out/stage`, then compiles
`windows/installer.iss` with Inno Setup 6 (preinstalled on the Windows runners,
`choco install innosetup` as a fallback). Before compiling, two checks run
against the *staged* bundle rather than the repository:

1. `node.exe bridge\bin\moonlight-web.js --doctor` with `FFMPEG_PATH` set — proves
   the bundled ffmpeg is usable with the encoder flags the bridge passes.
2. The staged bridge serves `/health` and the GUI shell on a spare port with the
   demo source, then is stopped.

If either fails the installer is never produced, so a release asset has always
been through a real start.

Building locally on Windows, after staging `out/stage` yourself:

```powershell
& "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe" windows\installer.iss
```

## Files here

```
installer.iss        Inno Setup script (tasks, icons, firewall, uninstall)
start-bridge.cmd     what the shortcuts run
open-gui.cmd         opens the GUI in the default browser
README-first.txt     shown after install (isreadme)
moonlight-web.ico    generated from web/icons/icon-192.png
```

## Licensing

The bundled ffmpeg is a **GPL** build (BtbN `win64-gpl`), which is compatible
with this repository's GPL-3.0 licence; `LICENSE.txt` is installed alongside it.
Redistributing the installer means redistributing those sources too, which the
BtbN release pages and `nodejs.org/dist` provide.

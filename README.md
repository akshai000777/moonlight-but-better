# Moonlight But Better

<p align="center">
  <a href="https://akshai000777.github.io/moonlight-but-better/" title="Open Moonlight Web in your browser">
    <img src="docs/images/click-here.svg" alt="Click here to open Moonlight Web" width="500" height="64">
  </a>
</p>

<p align="center">
  <strong><a href="https://akshai000777.github.io/moonlight-but-better/">▶ Click here to open the web GUI</a></strong>
  &nbsp;·&nbsp;
  <a href="https://github.com/akshai000777/moonlight-but-better/releases/latest">Download the APK</a>
</p>

An unofficial Android client fork of [Moonlight](https://github.com/moonlight-stream/moonlight-android)
(GameStream / NVIDIA GameStream client), based on Moonlight Android **12.2**, now shipping the
**AetherStream overlay UI** as version **18.0**.

This repository contains the full Android project extracted from `src.rar`, wired up with the
Gradle build files it needs, plus a CI pipeline that builds the APKs and publishes them as a
GitHub release.

## What this fork adds on top of upstream Moonlight 12.2

### AetherStream overlay (18.0)

* **Glass mode dock** - frosted thumb-arc dock with Control / Keyboard / 3D Pad modes
  (`AetherOverlay`, `AetherDock`, `GlassPodDrawable`, `AetherTheme`)
* **Restyled Control Mode** - the on-screen controller redrawn with glass wells, convex keycaps,
  cyan rim lights, per-button colours and haptic press feedback (`DigitalButton`, `AnalogStick`,
  `DigitalPad`)
* **Keyboard Mode** - skeuomorphic hardware keyboard deck: brushed deck plate, sculpted 44dp
  keycaps with a 2dp press sink and cyan underglow, sticky Ctrl/Shift/Alt/Win latching, F-row,
  arrows, Full 75% vs Game-keys layouts, 60/75/full deck sizes and Graphite / Cream / Aluminium /
  Midnight finishes (`KeyboardDeckView`, `AetherKeyboardOverlay`). Keys are translated through
  Moonlight's `KeyboardTranslator`, so they type on the host PC
* **3D Controller Mode** - photoreal interactive gamepad with a **Full Controller** layout
  (sticks, d-pad, ABXY diamond, bumpers/triggers, centre pods) and a **Driving** rig (245dp
  steering wheel with degree readout, throttle/brake pedals with travel fill, gear paddles,
  handbrake, look-around swipe zone), switchable with a 240ms morph, four body finishes and a
  size scale (`Controller3DPadView`, `Controller3DOverlay`)
* **New settings** - "Aether overlay" category in Stream Settings: glass overlay toggle, haptics,
  Keyboard Mode toggle, deck size/finish, sticky modifiers, 3D controller enable, layout, finish
  and size

### Earlier fork features

* On-screen keyboard overlay (`KeyboardOverlayHelper`, `KeyboardButton`)
* Editable on-screen controller layout (`OscEditActivity`, `activity_osc_edit.xml`)
* Touchpad toggle button and a settings gear button for the virtual controller
* Extra virtual-controller preferences wired into `preferences.xml`

## Moonlight Web (browser client)

The same PC, streamed into a browser tab instead of the phone. Two halves:

* [`web/`](web) - a dependency-free PWA client: connect screen, WebRTC player, pointer-lock
  mouse, keyboard, wheel, gamepad, touch trackpad, live fps / bitrate / RTT overlay, installable,
  styled with the same AetherStream tokens as the Android overlay.
* [`bridge/`](bridge) - a Node agent for the gaming PC. Captures the desktop with ffmpeg
  (NVENC / Quick Sync / AMF / VideoToolbox, falling back to `libx264`), encodes H.264 + Opus, and
  serves it over WebRTC through `werift`, with an input data channel wired to native injection
  (SendInput on Windows, `xdotool` on X11, osascript on macOS).

```bash
cd bridge
npm install
npm run doctor     # checks this PC: ffmpeg, encoders, audio device, port, firewall
npm start          # prints https://<pc-ip>:8770 and a 6-digit pairing code
npm run demo       # no capture permissions needed: streams a test pattern
```

`npm run doctor` is the first thing to run on a new machine. It probes by
*encoding a test frame*, so it catches the failures version strings hide - a
bundled ffmpeg whose `h264_nvenc` cannot talk to a current NVIDIA driver, a
Windows install with no `virtual-audio-capturer`, a port already in use. Add
`-- --fix` to install what is missing (ffmpeg via winget/brew/apt, the Windows
firewall rule); anything already present is left alone.

**Hosting.** `.github/workflows/pages.yml` publishes `web/` to GitHub Pages at
<https://akshai000777.github.io/moonlight-but-better/> (switch Pages on under Settings -> Pages ->
Source: GitHub Actions). The button at the top of this README goes straight there. That hosted copy
cannot open a `ws://` socket to a LAN address, so it doubles as a launcher: paste the bridge address
and tap **Click here to open your PC**, which lands on the bridge's own page - the same bundle - where
the connection works.

**Windows 11, one .exe.** [`windows/`](windows) packages the bridge into a
self-contained installer - `node.exe`, a current ffmpeg, the bridge and the web
client - so a clean Windows 11 machine needs no Node, no ffmpeg and no npm. It
offers to open TCP 8770 in the firewall, to start the bridge at sign-in, and to
drop a desktop shortcut; uninstalling removes all three. Sound needs the
virtual-audio-capturer device (from *screen-capture-recorder*); without it the
bridge streams video only and says so instead of failing.

**One-tap link.** Append the address and the landing page redirects by itself, which is the quickest
route from a phone or a bookmark:

```
https://akshai000777.github.io/moonlight-but-better/?host=192.168.1.20:8770
```

`?bridge=` and `#host=` are accepted too. The address is remembered, so the launcher fills itself in
next time.

**Online, from anywhere.** `npm start -- --online` puts the GUI on a public HTTPS URL through
cloudflared, localtunnel or ngrok. The page recognises itself on that origin through `/health`, STUN
is on by default so the video can find a path outside the LAN, and pairing codes are rate limited so
an exposed bridge is not an open door.

**Fullscreen** is a button on both the connect screen and the player (iOS gets a CSS fallback, since
Safari exposes no fullscreen API there).

**If the screen says “Negotiating video…” and never moves**, the page reached the bridge (so the port
and the pairing code are fine) but the video ports did not. Video is UDP, on ports ICE picks, and
Windows Firewall leaves those closed by default - a TCP rule for 8770 is not enough. The Windows
installer opens them; from a checkout run `npm start -- --doctor --fix`, or allow the bridge under
Windows Security → Firewall → Allow an app. The client gives up after 15 s and prints what it saw
instead of spinning forever.

| Works today | Not yet |
| --- | --- |
| H.264 60 fps screen capture, hardware encode, Opus audio | HEVC / AV1 (no SDP helper in werift yet) |
| Relative mouse, keyboard, wheel, touch, up to 16 gamepads detected | Gamepad *injection* (needs ViGEm / `uinput`) |
| Linux X11 and Windows input backends, macOS best-effort | Wayland sessions, TURN relay for strict NATs |
| Pairing code + lockout, self-signed TLS, public tunnel, view-only mode | Multiple simultaneous viewers of one machine |
| Startup environment check with `--fix` (encoder probe, audio device, port, firewall, labelled LAN/Tailscale URLs) | Automatic TURN relay for strict NATs |
| Self-contained Windows 11 installer (bundled Node + current ffmpeg, firewall + start-up entries) | Signed installer, auto-update |
| ICE-lite media path + UDP firewall rule: works on iPhone Safari, over LAN and Tailscale | TURN relay for strict NATs |

## Downloads

Every push to `main` builds the app and publishes it under
[Releases](../../releases):

| File | What it is |
| --- | --- |
| `MoonlightButBetter-18.0-nonRoot-release.apk` | Minified release build, signed with the CI key, package `com.limelight.unofficial` |
| `MoonlightButBetter-18.0-nonRoot-debug.apk` | Debug build (only published when the release build fails), package `com.limelight.debug` |
| `SHA256SUMS.txt` / `APK-VERIFY.txt` | Checksums and the `apksigner` / `aapt2` verification report for the uploaded APKs |

Sideload with:

```bash
adb install -r MoonlightButBetter-18.0-nonRoot-release.apk
```

Minimum Android 5.0 (API 21). The app installs side by side with the official Moonlight app.

## Building locally

Requirements: JDK 17+, Android SDK with platform 37, build-tools 37, and NDK `29.0.14206865`.

```bash
echo "sdk.dir=$ANDROID_HOME" > local.properties
./gradlew assembleNonRootRelease     # app/build/outputs/apk/nonRoot/release/
./gradlew assembleNonRootDebug       # app/build/outputs/apk/nonRoot/debug/
```

The native libraries (`app/src/main/jni`) are built with `ndkBuild`; OpenSSL and Opus are
vendored as prebuilt static libraries, and `moonlight-common-c` is vendored as source, so no
submodules need to be fetched.

### Signing

Release builds are signed with the CI keystore stored at `signing/release-keystore.b64`
(a base64 encoded JKS, generated on the first CI run). To sign with your own key, set:

```bash
export MB_RELEASE_KEYSTORE=/path/to/your.jks
export MB_RELEASE_KEYSTORE_PASSWORD=...
export MB_RELEASE_KEY_ALIAS=...
export MB_RELEASE_KEY_PASSWORD=...
./gradlew assembleNonRootRelease
```

> The CI key is a shared, public build key - it is only meant for sideloading builds, never for
> anything published on Google Play.

## CI

`.github/workflows/android.yml` runs on every push to `main` (and on manual dispatch):

1. Installs JDK 21, Android SDK platform 37, build-tools 37 and NDK 29.0.14206865
2. Restores (or creates once, and commits back) the release signing key
3. Builds `assembleNonRootRelease`, falling back to `assembleNonRootDebug`
4. Uploads the APKs as workflow artifacts and attaches them to a `v18.0-build.N` release

## License

Moonlight is licensed under the GNU General Public License v3.0 - see [LICENSE.txt](LICENSE.txt).
This fork is distributed under the same license, with no warranty.

Moonlight Web Bridge - Windows 11
===============================

What this is
  A small program that streams this PC's screen to a browser (phone, tablet,
  another computer) over WebRTC. No account, no cloud, nothing installed on the
  device you watch it on.

Start it
  Start Menu -> Moonlight Web -> Moonlight Web Bridge
  ...or double-click the "Moonlight Web Bridge" shortcut.
  The window stays open while you stream - that window is the server.

Watch it
  On this PC:        https://localhost:8770
  On your phone:     use the address the window prints, and the 6-digit code.
                     192.168.x.x  = same Wi-Fi
                     100.x.x.x    = Tailscale, works from anywhere

  The certificate is self-signed, so each device warns once: "Show details" ->
  "visit this website". The pairing code is printed as "Code" and also stored
  in %USERPROFILE%\.moonlight-web\token

Environment check
  The program checks itself on every start and prints what it found: which
  ffmpeg it is using, whether that ffmpeg can open NVENC, whether a Windows
  audio capture device exists, whether port 8770 is free, and which addresses
  this PC can be reached on.

  To inspect it from a command prompt without starting a server:
      cd /d "%ProgramFiles%\Moonlight Web Bridge"
      node.exe bridge\bin\moonlight-web.js --doctor

Sound
  Windows exposes no audio loopback by default. Without the virtual-audio-capturer
  device (from "screen-capture-recorder") the bridge streams video only and says
  so - it will not fail. Install that device if you want sound.

Autostart
  If you left "Start the bridge automatically when I sign in" ticked, a shortcut
  lives in the All Users Startup folder. Remove it there, or untick the option by
  re-running the installer, to stop that.

Uninstall
  Settings -> Apps -> Installed apps -> Moonlight Web Bridge -> Uninstall.
  Your settings, certificate and pairing code live in %USERPROFILE%\.moonlight-web
  and are left alone; delete that folder to start completely fresh.

Ports
  TCP 8770, opened in Windows Firewall by the installer. Nothing else is opened.

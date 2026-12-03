<h1 align="center">Movemote</h1>

<p align="center">Remote mouse control for PC and Mac. Drive another computer's real cursor by ID + password, from anywhere.</p>

<p align="center">
  <a href="https://github.com/0xblaize/Movemote/releases/latest"><img src="https://img.shields.io/github/v/release/0xblaize/Movemote?label=version&color=2563eb" alt="version"></a>
  <a href="https://github.com/0xblaize/Movemote/releases"><img src="https://img.shields.io/github/downloads/0xblaize/Movemote/total?color=2563eb" alt="downloads"></a>
  <img src="https://img.shields.io/badge/platforms-Windows%20%7C%20macOS%20%7C%20Linux-555" alt="platforms">
  <a href="LICENSE"><img src="https://img.shields.io/github/license/0xblaize/Movemote?color=555" alt="license"></a>
</p>

## Download

<p align="center">
  <a href="https://github.com/0xblaize/Movemote/releases/latest/download/Movemote-Setup.exe"><img src="https://img.shields.io/badge/Download-Windows-2563eb?style=for-the-badge&logo=windows&logoColor=white" alt="Download for Windows"></a>
  <a href="https://github.com/0xblaize/Movemote/releases/latest/download/Movemote-arm64.dmg"><img src="https://img.shields.io/badge/macOS-Apple%20Silicon-000000?style=for-the-badge&logo=apple&logoColor=white" alt="Download for macOS Apple Silicon"></a>
  <a href="https://github.com/0xblaize/Movemote/releases/latest/download/Movemote-x64.dmg"><img src="https://img.shields.io/badge/macOS-Intel-333333?style=for-the-badge&logo=apple&logoColor=white" alt="Download for macOS Intel"></a>
</p>
<p align="center">
  <a href="https://github.com/0xblaize/Movemote/releases/latest/download/Movemote-x64.AppImage"><img src="https://img.shields.io/badge/Linux-AppImage-f84e29?style=for-the-badge&logo=linux&logoColor=white" alt="Download Linux AppImage"></a>
  <a href="https://github.com/0xblaize/Movemote/releases/latest/download/Movemote-x64.deb"><img src="https://img.shields.io/badge/Linux-.deb-a81d33?style=for-the-badge&logo=debian&logoColor=white" alt="Download Linux deb"></a>
</p>

> These links serve the newest release. They 404 until the first release is
> built — see [Releasing](#releasing). The builds are **unsigned**: on Windows,
> SmartScreen → "More info" → "Run anyway"; on macOS, right-click the app →
> "Open" the first time (or `xattr -dr com.apple.quarantine /Applications/Movemote.app`).

---

Remote mouse control for PC and Mac. The host runs an Electron app; a phone or
another computer on the same network opens a page and drives the host's **real
system cursor**.

## How cursor control works

Input is injected through the OS APIs (`nut-js` → `SendInput` on Windows,
`CGEvent` on macOS). That moves the one real cursor — it does **not** create a
second virtual pointer. The host's physical mouse and the remote share the same
cursor, so they stay in sync.

## Consent

Control is **off** until the host clicks **Allow control**. While a session is
active the host window shows a green `SESSION ACTIVE` banner and the tray tooltip
changes. There is no hidden/background mode.

## Connect from anywhere (ID + password)

Two PCs in different places connect by **ID + password**, like TeamViewer. Both
dial out to a small relay server you host (see [`relay/`](relay/README.md)) — no
port forwarding, no VPN.

1. Deploy the relay once (one command, see `relay/README.md`). You get an
   `https://your-relay…` URL.
2. On the PC to control: `MOVEMOTE_RELAY=wss://your-relay… npm start`. The window
   shows **This PC's ID** and a **Password**.
3. From any other computer, open `https://your-relay…` in a browser, type that
   ID and password, and control the PC.

The password is checked on the host, not the relay. A fresh password is
generated each launch; edit the field to set your own.

## Run (dev / same network)

```bash
npm install
npm start
```

The host window also shows a QR code and a URL like
`http://192.168.x.x:8787/?token=…` under "Same network?". On the same WiFi you
can open that directly, no relay needed.

- drag on the pad → move cursor
- tap → left click
- two fingers → scroll
- buttons → left / right click

## macOS permissions

Grant both under **System Settings → Privacy & Security** (to Movemote, or to
your terminal/Electron during dev), or the OS silently blocks them:

- **Accessibility** — to move the cursor and send keystrokes.
- **Screen Recording** — to stream the screen to the controller.

## Test the protocol without a display

```bash
npm run server:test   # MOCK cursor, no real movement
```

## Layout

```
src/main/index.js    Electron main: window, tray, screen size, consent gate
src/main/server.js   HTTP (controller page) + WebSocket (commands) + pos sync
src/main/input.js    Real cursor control via nut-js (MOVEMOTE_MOCK=1 to stub)
src/renderer/        Host window UI
src/controller/      Trackpad page served to phone / second computer
```

## Running quietly

The app lives in the tray / menu bar, not a big window. First launch shows the
window once so you can read the ID and password; after that, closing it hides it
to the tray (it keeps running — quit from the tray menu). Start hidden every time
with `MOVEMOTE_START_HIDDEN=1`.

Where the icon sits per OS (all present and one click away, never concealed):

- **Windows** — the notification area. Windows tucks new tray icons into the
  overflow flyout (the `^` "show hidden icons" chevron), same as network,
  volume, OneDrive. Drag it onto the taskbar if you want it always visible.
- **macOS** — a normal menu-bar icon (monochrome, adapts to light/dark).
- **Linux** — a normal tray / status-notifier icon.

While **idle** it's just a small tray icon, out of your way. While a session is
**active**, a red "remote control active" bar shows on screen on every OS
(Windows, macOS, Linux) and the tray tooltip changes. That indicator is
intentional and not configurable — anyone whose cursor is being driven should be
able to see it. This is a remote-control tool with consent, not a hidden one.

## Releasing

Installers are built by GitHub Actions on real Windows + macOS runners (you
can't build a macOS `.dmg` on Linux). To cut a release:

```bash
npm version patch       # 0.1.0 -> 0.1.1, commits and tags
git push --follow-tags  # pushes the tag
```

The tag triggers `.github/workflows/release.yml`, which builds on both OSes and
uploads `Movemote-Setup.exe`, `Movemote-arm64.dmg`, `Movemote-x64.dmg`,
`Movemote-x64.AppImage` and `Movemote-x64.deb` to the GitHub Release for that tag. The download buttons above always point at the
latest. You can also run the workflow manually from the **Actions** tab to test.

No secrets needed for unsigned builds — the workflow uses the default
`GITHUB_TOKEN`. For signed builds later, add Apple/Windows cert secrets and drop
`CSC_IDENTITY_AUTO_DISCOVERY=false`.

> Heads up: the host app needs the native `@nut-tree-fork/nut-js` addon rebuilt
> for Electron. electron-builder does this in CI; if a runner fails on the
> native step, that's the thing to fix (usually an `electron-rebuild` step).

## Screen view & keyboard

The controller shows the host's live screen over WebRTC and you control by
pointing at it (absolute "Point" mode) or dragging ("Trackpad" mode) — toggle in
the bottom bar. Keyboard is relayed too: type normally, use the ⌨︎ Keys button to
raise the soft keyboard on mobile. Right-click via the button or a two-button
mouse.

> WebRTC uses a public STUN server for NAT traversal. Most networks connect
> directly; strict/symmetric NATs (some mobile carriers, locked-down corporate
> nets) need a **TURN** server too — add one to the `ICE` list in the host
> (`capture.html`) and controller (`relay/public/index.html`). Not bundled yet.

## Roadmap

- File transfer and clipboard sync.
- Multi-monitor select (currently streams the primary screen).
- In-session chat.
- End-to-end encryption of the stream (beyond the relay's TLS).
- Signed/notarized installers.

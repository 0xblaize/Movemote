const { app, BrowserWindow, Tray, Menu, ipcMain, screen, nativeImage, desktopCapturer, session } = require('electron');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const qrcode = require('qrcode');
const input = require('./input');
const config = require('./config');
const { createServer } = require('./server');
const { createRelayClient } = require('./relayClient');

// Public relay this host dials out to. Point this at YOUR deployed relay.
const RELAY_URL = process.env.MOVEMOTE_RELAY || 'ws://localhost:9000';

const LAN_PORT = 8787;
const LAN_TOKEN = crypto.randomBytes(8).toString('hex');
const ICON = path.join(__dirname, '..', '..', 'build', 'icon.png');

let win = null;
let tray = null;
let overlay = null;
let captureWin = null;
let lanServer = null;
let relay = null;
let cfg = null;

function lanAddress() {
  const ifaces = os.networkInterfaces();
  for (const name of Object.keys(ifaces)) {
    for (const i of ifaces[name]) if (i.family === 'IPv4' && !i.internal) return i.address;
  }
  return '127.0.0.1';
}
function lanUrl() { return `http://${lanAddress()}:${LAN_PORT}/?token=${LAN_TOKEN}`; }
function sessionCount() { return (relay ? relay.count : 0) + (lanServer ? lanServer.clientCount : 0); }

// The visible "being controlled" indicator. Shown on every OS whenever a
// session is active. This is deliberate and not configurable — the person at
// the machine must be able to tell when their cursor is being driven.
function createOverlay() {
  const d = screen.getPrimaryDisplay();
  overlay = new BrowserWindow({
    width: 320, height: 46,
    x: Math.round(d.workArea.x + d.workArea.width / 2 - 160),
    y: d.workArea.y + 8,
    frame: false, transparent: true, resizable: false, movable: false,
    skipTaskbar: true, focusable: false, show: false, alwaysOnTop: true,
    hasShadow: false, webPreferences: { contextIsolation: true },
  });
  overlay.setAlwaysOnTop(true, 'screen-saver');
  overlay.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  overlay.setIgnoreMouseEvents(true); // never blocks the cursor it reports on
  overlay.loadFile(path.join(__dirname, '..', 'renderer', 'overlay.html'));
}
function showOverlay(on) {
  if (!overlay) return;
  if (on) overlay.showInactive();
  else overlay.hide();
}

// Hidden renderer that owns the screen MediaStream and WebRTC peers.
function createCaptureWindow() {
  captureWin = new BrowserWindow({
    show: false,
    webPreferences: { preload: path.join(__dirname, 'capturePreload.js'), contextIsolation: true },
  });
  captureWin.loadFile(path.join(__dirname, '..', 'renderer', 'capture.html'));
}
function captureSend(channel, payload) {
  if (captureWin && !captureWin.isDestroyed()) captureWin.webContents.send(channel, payload);
}

function pushStatus() {
  const n = sessionCount();
  if (win && !win.isDestroyed()) win.webContents.send('status', { clients: n });
  if (tray) tray.setToolTip(n > 0 ? 'Movemote — remote control ACTIVE' : 'Movemote — idle');
  showOverlay(n > 0);
}

function createWindow(showNow) {
  win = new BrowserWindow({
    width: 480, height: 720, resizable: false, title: 'Movemote',
    show: !!showNow, icon: ICON,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false },
  });
  win.loadFile(path.join(__dirname, '..', 'renderer', 'host.html'));
  win.webContents.once('did-finish-load', async () => {
    const url = lanUrl();
    const qr = await qrcode.toDataURL(url, { margin: 1, width: 200 });
    win.webContents.send('boot', { id: cfg.idPretty(), password: cfg.getPassword(), relay: RELAY_URL, lanUrl: url, lanQr: qr });
    pushStatus();
  });
  // Close hides to tray instead of quitting.
  win.on('close', (e) => {
    if (!app.isQuiting) { e.preventDefault(); win.hide(); }
  });
}

function toggleWindow() {
  if (!win || win.isDestroyed()) { createWindow(true); return; }
  win.isVisible() ? win.hide() : (win.show(), win.focus());
}

function trayImage() {
  const dir = path.join(__dirname, '..', '..', 'build');
  if (process.platform === 'darwin') {
    const t = nativeImage.createFromPath(path.join(dir, 'trayTemplate.png'));
    if (!t.isEmpty()) { t.setTemplateImage(true); return t; }
  }
  const c = nativeImage.createFromPath(path.join(dir, 'tray.png'));
  if (!c.isEmpty()) return process.platform === 'win32' ? c.resize({ width: 16, height: 16 }) : c.resize({ width: 22, height: 22 });
  const fallback = nativeImage.createFromPath(ICON);
  return fallback.isEmpty() ? nativeImage.createEmpty() : fallback.resize({ width: 18, height: 18 });
}

function createTray() {
  tray = new Tray(trayImage());
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Movemote', enabled: false },
    { type: 'separator' },
    { label: 'Show / hide window', click: toggleWindow },
    { type: 'separator' },
    { label: 'Quit', click: () => { app.isQuiting = true; app.quit(); } },
  ]));
  tray.on('click', toggleWindow);
  tray.setToolTip('Movemote — idle');
}

app.whenReady().then(async () => {
  cfg = config.load(app.getPath('userData'));
  const size = screen.getPrimaryDisplay().size;
  input.setBounds(size.width, size.height);

  // Grant screen capture to the hidden capture window (primary screen).
  session.defaultSession.setDisplayMediaRequestHandler((request, callback) => {
    desktopCapturer.getSources({ types: ['screen'] }).then((sources) => {
      callback(sources.length ? { video: sources[0] } : {});
    }).catch(() => callback({}));
  });

  const onSession = (e) => {
    if (win && !win.isDestroyed()) win.webContents.send('event', e);
    if (e.cid) {
      if (e.type === 'join') captureSend('peer-start', e.cid);
      else if (e.type === 'leave') captureSend('peer-stop', e.cid);
    }
    pushStatus();
  };

  relay = createRelayClient({
    relayUrl: RELAY_URL, id: cfg.id, getPassword: cfg.getPassword,
    getScreen: () => ({ w: size.width, h: size.height }),
    onSession, onStatus: (s) => { if (win && !win.isDestroyed()) win.webContents.send('relay', s); },
    onSignal: (cid, data) => captureSend('peer-signal', { cid, data }),
  });

  lanServer = createServer({
    port: LAN_PORT, token: LAN_TOKEN,
    onEvent: (e) => { onSession(e); },
  });
  await lanServer.listen();
  lanServer.setAllowControl(true);

  createOverlay();
  createCaptureWindow();
  createTray();
  // First launch shows the window so you can read the ID + password; after that
  // it lives in the tray. Set MOVEMOTE_START_HIDDEN=1 to always start hidden.
  createWindow(process.env.MOVEMOTE_START_HIDDEN !== '1');

  app.on('activate', () => { if (!win || win.isDestroyed()) createWindow(true); else win.show(); });
});

ipcMain.handle('set-password', (_e, p) => { if (p && cfg) cfg.setPassword(p); return cfg ? cfg.getPassword() : ''; });

// Host-side WebRTC signaling out -> relay -> controller.
ipcMain.on('peer-signal-out', (_e, { cid, data }) => { relay?.sendSignal(cid, data); });

app.on('window-all-closed', () => { /* stay in tray; quit from the tray menu */ });
app.on('before-quit', () => { app.isQuiting = true; });

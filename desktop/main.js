const { app, BrowserWindow, protocol, net, shell, session } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { best, update } = require('./update');

const FEED = process.env.KAMARKOS_FEED || 'https://raw.githubusercontent.com/kitsunexe/kamarkos-adventure/main/game/';
const SMOKE = process.env.KAMARKOS_SMOKE; // test run: play for some seconds, write a picture and a report, quit
const HOME = 'app://kamarkos/'; // never change it: the saves belong to this address
let win = null, game = null;
const errors = [];

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });
  app.whenReady().then(main);
}
if (SMOKE)
  for (const k of ['uncaughtException', 'unhandledRejection'])
    process.on(k, (e) => {
      console.log(k, e);
      app.exit(1);
    });
app.on('window-all-closed', () => app.quit());

function open() {
  win = new BrowserWindow({
    width: 1280,
    height: 720,
    minWidth: 640,
    minHeight: 360,
    useContentSize: true,
    backgroundColor: '#0d0a1a',
    title: "Kamarkos' Adventure",
    icon: process.platform == 'linux' ? path.join(__dirname, 'build/icon.png') : undefined,
    autoHideMenuBar: true,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false },
  });
  win.removeMenu();
  if (!SMOKE) win.maximize();
  const wc = win.webContents;
  wc.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) shell.openExternal(url);
    return { action: 'deny' };
  });
  wc.on('will-navigate', (e) => {
    if (!e.url.startsWith(HOME)) e.preventDefault();
  });
  wc.on('before-input-event', (e, k) => {
    if (k.type != 'keyDown' || k.isAutoRepeat) return;
    if (k.key == 'F11' || (k.alt && k.key == 'Enter')) {
      win.setFullScreen(!win.isFullScreen());
      e.preventDefault();
    }
  });
  wc.on('console-message', (e) => {
    if (e.level == 'error') errors.push(e.message);
  });
  wc.on('render-process-gone', (e, d) => errors.push('renderer gone: ' + d.reason));
}

async function main() {
  const saved = path.join(app.getPath('userData'), 'game');
  protocol.handle('app', (req) => {
    const p = new URL(req.url).pathname;
    const type = { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' };
    if (p == '/start') return new Response(fs.readFileSync(path.join(__dirname, 'start.html')), { headers: type });
    if (p == '/' && game) return new Response(game.html, { headers: type });
    return new Response('', { status: 404 });
  });
  session.defaultSession.setPermissionRequestHandler((wc, what, done) => done(['fullscreen', 'keyboardLock', 'clipboard-sanitized-write', 'pointerLock'].includes(what)));

  game = best(path.join(__dirname, 'game'), saved);
  open();
  await win.loadURL(HOME + 'start');
  const say = (t, k) => win && !win.isDestroyed() && win.webContents.executeJavaScript(`say(${JSON.stringify(t)}, ${k})`).catch(() => {});
  try {
    let shown = -1;
    const got = await update({
      feed: FEED,
      saved,
      have: game ? game.version : '0.0',
      fetch: (u, o) => net.fetch(u, o),
      onProgress: (v, k) => {
        const n = Math.floor(k * 50);
        if (n != shown) say(v, (shown = n) / 50);
      },
    });
    if (got) game = got;
  } catch (e) {
    console.log('no update: ' + e.message); // offline: the version on this computer starts
  }
  if (!win || win.isDestroyed()) return;
  await win.loadURL(HOME);
  win.webContents.navigationHistory.clear();
  if (SMOKE) return smoke();
  // the app around the game changes rarely; it installs its own update when the player quits
  if (app.isPackaged && process.platform == 'win32') {
    const { autoUpdater } = require('electron-updater');
    autoUpdater.on('error', (e) => console.log('app update: ' + e.message));
    autoUpdater.checkForUpdates().catch(() => {});
  }
}

async function smoke() {
  const js = (c) => win.webContents.executeJavaScript(c);
  await new Promise((r) => setTimeout(r, 6000));
  const seen = await js('({ title: document.title, state: typeof st == "undefined" ? null : st, runs: (localStorage.testRuns = (+localStorage.testRuns || 0) + 1), pads: !!navigator.getGamepads(), secure: isSecureContext })');
  const report = () => fs.writeFileSync(SMOKE + '.json', JSON.stringify({ app: app.getVersion(), game: game.version, ...seen, errors }));
  report();
  fs.writeFileSync(SMOKE + '.jpg', (await win.webContents.capturePage()).resize({ width: 800 }).toJPEG(60));
  await session.defaultSession.flushStorageData();
  app.quit();
}

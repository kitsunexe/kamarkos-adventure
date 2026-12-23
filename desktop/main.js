const { app, protocol, net, shell, session } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { best, update } = require('./update');
const frame = require('./window');

const FEED = process.env.KAMARKOS_FEED || 'https://raw.githubusercontent.com/kitsunexe/kamarkos-adventure/main/game/';
const SMOKE = process.env.KAMARKOS_SMOKE; // test run: play for some seconds, write a picture and a report, quit
const HOME = 'app://kamarkos/'; // never change it: the saves belong to this address
let page = null, game = null;
const errors = [];

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => page && frame.front());
  app.whenReady().then(main).catch((e) => {
    if (!page || !page.isDestroyed()) throw e; // closed while it was still loading
  });
}
if (SMOKE)
  for (const k of ['uncaughtException', 'unhandledRejection'])
    process.on(k, (e) => {
      console.log(k, e);
      app.exit(1);
    });
app.on('window-all-closed', () => app.quit());

function open() {
  page = frame.open(HOME);
  const wc = page;
  wc.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) shell.openExternal(url);
    return { action: 'deny' };
  });
  wc.on('will-navigate', (e) => {
    if (!e.url.startsWith(HOME)) e.preventDefault();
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
  await page.loadURL(HOME + 'start');
  const say = (t, k) => !page.isDestroyed() && page.executeJavaScript(`say(${JSON.stringify(t)}, ${k})`).catch(() => {});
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
  if (page.isDestroyed()) return;
  await page.loadURL(HOME);
  page.navigationHistory.clear();
  if (SMOKE) return require('./smoke')({ page, frame, game, errors, out: SMOKE });
  // the app around the game changes rarely; it installs its own update when the player quits
  if (app.isPackaged && process.platform == 'win32') {
    const { autoUpdater } = require('electron-updater');
    autoUpdater.on('error', (e) => console.log('app update: ' + e.message));
    autoUpdater.checkForUpdates().catch(() => {});
  }
}

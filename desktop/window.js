// The window of the game in three kinds: a normal one, one without title bar and border that covers its screen, and full screen.
// Windows cannot take the border off a window that is already open. So the page lives in a view that moves
// from one window to the next, and the game goes on without noticing.
const { app, BaseWindow, WebContentsView, screen, ipcMain } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const MODES = ['window', 'borderless', 'full'];
const FILE = () => path.join(app.getPath('userData'), 'window.json');
let win = null, view = null, wc = null, mode = 'window', last = 'window', normal = null, busy = false;

function read() {
  try {
    const m = JSON.parse(fs.readFileSync(FILE(), 'utf8')).mode;
    return MODES.includes(m) ? m : 'window';
  } catch {
    return 'window';
  }
}

function build(kind, display) {
  const look = {
    show: false,
    backgroundColor: '#0d0a1a',
    title: "Kamarkos' Adventure",
    icon: process.platform == 'linux' ? path.join(__dirname, 'build/icon.png') : undefined,
  };
  if (kind == 'borderless')
    return new BaseWindow({ ...look, ...display.bounds, frame: false, thickFrame: false, roundedCorners: false, hasShadow: false, resizable: false, movable: false, maximizable: false, fullscreenable: false });
  const size = { width: 1280, height: 720 };
  const at = kind == 'window' && normal ? normal.bounds : {
    x: Math.round(display.workArea.x + (display.workArea.width - size.width) / 2),
    y: Math.round(display.workArea.y + Math.max(0, display.workArea.height - size.height) / 2),
    ...size,
  };
  const w = new BaseWindow({ ...look, ...at, minWidth: 640, minHeight: 360, autoHideMenuBar: true });
  w.removeMenu();
  return w;
}

function fill() {
  if (!win || win.isDestroyed()) return;
  const [width, height] = win.getContentSize();
  view.setBounds({ x: 0, y: 0, width, height });
}

function cover() {
  if (mode == 'borderless' && win && !win.isDestroyed()) win.setBounds(screen.getDisplayMatching(win.getBounds()).bounds);
}

// The page has to hear of it first: it writes the running game down when it goes.
let leaving = false;
async function leave() {
  if (leaving) return;
  leaving = true;
  const told = wc.executeJavaScript("dispatchEvent(new Event('pagehide')); 0").then(() => new Promise((r) => setTimeout(r, 150)));
  await Promise.race([told, new Promise((r) => setTimeout(r, 1500))]).catch(() => {});
  if (wc.isDestroyed()) return;
  wc.session.flushStorageData();
  wc.close();
}

function set(kind) {
  if (!MODES.includes(kind) || busy || leaving || (win && kind == mode)) return;
  busy = true;
  const old = win;
  const display = old ? screen.getDisplayMatching(old.getBounds()) : screen.getPrimaryDisplay();
  if (old && mode == 'window') normal = { bounds: old.getNormalBounds(), max: old.isMaximized() };
  // between a normal window and full screen the same one can stay
  if (old && mode != 'borderless' && kind != 'borderless') {
    old.setFullScreen(kind == 'full');
    // it may have been built for full screen and never been a normal window before
    if (kind == 'window') !normal || normal.max ? old.maximize() : old.setBounds(normal.bounds);
  } else {
    if (old) {
      old.removeAllListeners('close');
      old.contentView.removeChildView(view);
    }
    win = build(kind, display);
    win.contentView.addChildView(view);
    for (const ev of ['resize', 'maximize', 'unmaximize', 'restore', 'show', 'enter-full-screen', 'leave-full-screen']) win.on(ev, fill);
    win.on('close', (e) => {
      if (wc.isDestroyed()) return;
      e.preventDefault();
      leave();
    });
    win.on('focus', () => !wc.isDestroyed() && wc.focus());
    if (kind == 'window' && (!normal || normal.max)) win.maximize();
    win.show();
    if (kind == 'full') win.setFullScreen(true);
    mode = kind;
    cover();
    fill();
    win.focus();
    wc.focus();
    if (old) old.destroy();
  }
  mode = kind;
  if (kind != 'full') last = kind;
  busy = false;
  fill();
  try {
    fs.writeFileSync(FILE(), JSON.stringify({ mode }));
  } catch (e) {
    console.log('window.json: ' + e.message);
  }
  wc.send('window-mode', mode);
}

/** Opens the window and returns the page in it. `home` is the only address that may change the window. */
function open(home) {
  view = new WebContentsView({
    webPreferences: { preload: path.join(__dirname, 'preload.js'), sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false },
  });
  view.setBackgroundColor('#0d0a1a');
  wc = view.webContents; // kept, because the view forgets it once the page is closed
  wc.on('before-input-event', (e, k) => {
    if (k.type != 'keyDown' || k.isAutoRepeat) return;
    if (k.key == 'F11' || (k.alt && k.key == 'Enter')) {
      e.preventDefault();
      set(mode == 'full' ? last : 'full');
    }
  });
  wc.on('destroyed', () => app.quit());
  const ours = (e) => e.sender == wc && e.senderFrame == wc.mainFrame && e.senderFrame.url.startsWith(home);
  ipcMain.on('window-mode', (e) => (e.returnValue = mode));
  ipcMain.on('window-set', (e, m) => ours(e) && set(m));
  ipcMain.on('app-quit', (e) => ours(e) && win.close());
  for (const ev of ['display-metrics-changed', 'display-removed']) screen.on(ev, cover);
  set(read());
  return wc;
}

function front() {
  if (!win || win.isDestroyed()) return;
  if (win.isMinimized()) win.restore();
  win.focus();
}

module.exports = { open, front, set, state: () => ({ mode, bounds: win.getBounds(), content: win.getContentSize(), full: win.isFullScreen(), max: win.isMaximized(), screen: screen.getDisplayMatching(win.getBounds()).bounds }) };

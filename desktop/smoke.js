// The test run (tests/windows.mjs): goes through the three kinds of window and writes down what it sees.
const { app, session } = require('electron');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');

module.exports = async ({ page, frame, game, errors, out }) => {
  const js = (c) => page.executeJavaScript(c, true);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const windows = process.platform == 'win32';
  const ps = (c) => windows && execFileSync('powershell', ['-NoProfile', '-Command', c], { stdio: 'pipe' }).toString().trim();
  await wait(6000);
  const seen = await js(`({ title: document.title, state: typeof st == 'undefined' ? null : st, pads: !!navigator.getGamepads(), secure: isSecureContext,
    bye: localStorage.testBye || null, runs: (localStorage.testRuns = (+localStorage.testRuns || 0) + 1) })`);
  await js(`window.testKeys = []; window.testMark = 1; addEventListener('keydown', (e) => testKeys.push(e.key), true);
    addEventListener('pagehide', () => (localStorage.testBye = 'saved')); 0`);
  const views = { start: frame.state() };
  for (const m of process.env.KAMARKOS_SMOKE_MODES ? process.env.KAMARKOS_SMOKE_MODES.split(',') : []) {
    await js(`kamarkosApp.setMode('${m}')`);
    await wait(1800);
    await js('testKeys.length = 0');
    ps("Add-Type -AssemblyName System.Windows.Forms; [Windows.Forms.SendKeys]::SendWait('{ESC}')");
    await wait(500);
    views[m] = { ...frame.state(), page: await js('({ w: innerWidth, h: innerHeight, mode: kamarkosApp.mode(), mark: window.testMark, keys: testKeys, focus: document.hasFocus() })') };
    ps(`Add-Type -AssemblyName System.Windows.Forms, System.Drawing; $b = [Windows.Forms.Screen]::PrimaryScreen.Bounds; $i = New-Object Drawing.Bitmap $b.Width, $b.Height;
      [Drawing.Graphics]::FromImage($i).CopyFromScreen(0, 0, 0, 0, $i.Size); $i.Save('${out}-${m}.jpg', [Drawing.Imaging.ImageFormat]::Jpeg)`);
  }
  fs.writeFileSync(out + '.json', JSON.stringify({ app: app.getVersion(), game: game.version, ...seen, views, errors }, null, 1));
  fs.writeFileSync(out + '.jpg', (await page.capturePage()).resize({ width: 800 }).toJPEG(60));
  await session.defaultSession.flushStorageData();
  await js('kamarkosApp.quit()');
};

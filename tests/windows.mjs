// Installs the finished setup, starts the app offline and with a newer game on a local server.
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync, mkdirSync, existsSync, readdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
mkdirSync('test-out', { recursive: true });
execFileSync('desktop/dist/KamarkosAdventure-Setup.exe', ['/S'], { stdio: 'inherit' });
const exe = [join(process.env.LOCALAPPDATA, 'Programs', 'kamarkos-adventure', 'Kamarkos Adventure.exe'), join(process.env.LOCALAPPDATA, 'Programs', 'Kamarkos Adventure', 'Kamarkos Adventure.exe')].find(existsSync);
if (!exe) throw new Error('not installed');
const now = JSON.parse(readFileSync('game/version.json', 'utf8'));
const page = Buffer.from(readFileSync('game/' + now.file, 'utf8').replace(/(<title>[^<]*?)[\d.]+<\/title>/, '$1999.1</title>'));
const next = { version: '999.1', file: 'next.html', size: page.length, sha256: createHash('sha256').update(page).digest('hex') };
const srv = createServer((q, r) => r.end(q.url.endsWith('.json') ? JSON.stringify(next) : page)).listen(8099);
async function run(name, feed, want, modes = '') {
  const out = join(process.cwd(), 'test-out', name);
  const p = spawn(exe, [], { stdio: 'inherit', env: { ...process.env, KAMARKOS_SMOKE: out, KAMARKOS_FEED: feed, KAMARKOS_SMOKE_MODES: modes } });
  const t = setTimeout(() => p.kill(), 90000);
  await new Promise((r) => p.on('exit', r));
  clearTimeout(t);
  for (const f of readdirSync('test-out')) console.log(f, statSync('test-out/' + f).size);
  const s = JSON.parse(readFileSync(out + '.json', 'utf8'));
  console.log(name, JSON.stringify(s, null, 1));
  if (s.game != want || !s.title.endsWith(want) || !['start', 'title'].includes(s.state) || s.errors.length) throw new Error(name + ' failed');
  return s;
}
await run('offline', 'http://127.0.0.1:8098/', now.version);
await run('update', 'http://127.0.0.1:8099/', '999.1');
console.log('PICTURE', readFileSync('test-out/update.jpg').toString('base64'));
const seen = await run('offline-again', 'http://127.0.0.1:8098/', '999.1', 'borderless,full,window,full,borderless');
for (const m of ['borderless', 'full', 'window']) console.log('PICTURE-' + m, readFileSync(`test-out/offline-again-${m}.jpg`).toString('base64'));
const bad = [];
const check = (ok, what) => ok || bad.push(what);
for (const [m, v] of Object.entries(seen.views)) {
  if (m == 'start') continue;
  check(v.mode == m && v.page.mode == m, m + ': wrong kind of window');
  check(v.page.mark === 1, m + ': the page was loaded again');
  check(v.page.w == v.content[0] && v.page.h == v.content[1], m + ': the page does not fill the window');
  check(v.page.keys.includes('Escape') && v.page.focus, m + ': Escape does not reach the game');
  if (m != 'window') check(v.content[0] == v.screen.width && v.content[1] == v.screen.height, m + ': does not cover the screen');
  check(v.full == (m == 'full'), m + ': full screen is ' + v.full);
}
check(seen.views.window.max, 'window: no longer as large as before');
const again = await run('restart', 'http://127.0.0.1:8098/', '999.1');
check(again.views.start.mode == 'borderless', 'the choice is forgotten');
check(again.bye == 'saved', 'the page is not told that the app closes');
if (bad.length) throw new Error(bad.join('\n'));
srv.close();
process.exit(0);

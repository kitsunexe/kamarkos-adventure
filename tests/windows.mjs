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
async function run(name, feed, want) {
  const out = join(process.cwd(), 'test-out', name);
  const p = spawn(exe, [], { stdio: 'inherit', env: { ...process.env, KAMARKOS_SMOKE: out, KAMARKOS_FEED: feed } });
  const t = setTimeout(() => p.kill(), 90000);
  await new Promise((r) => p.on('exit', r));
  clearTimeout(t);
  for (const f of readdirSync('test-out')) console.log(f, statSync('test-out/' + f).size);
  const s = JSON.parse(readFileSync(out + '.json', 'utf8'));
  console.log(name, s);
  if (s.game != want || !s.title.endsWith(want) || s.state != 'title' || s.errors.length) throw new Error(name + ' failed');
}
await run('offline', 'http://127.0.0.1:8098/', now.version);
await run('update', 'http://127.0.0.1:8099/', '999.1');
console.log('PICTURE', readFileSync('test-out/update.jpg').toString('base64'));
await run('offline-again', 'http://127.0.0.1:8098/', '999.1');
srv.close();
process.exit(0);

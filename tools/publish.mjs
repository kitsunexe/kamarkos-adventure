// Puts a new version of the game into game/, the folder that every installed app checks at its start.
//   node tools/publish.mjs "path/to/Kamarkos' Adventure.html"
import { readFileSync, writeFileSync, readdirSync, rmSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { parse } from 'acorn';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dir = join(root, 'game');
const src = process.argv[2];
if (!src) throw new Error('usage: node tools/publish.mjs <game.html>');

const newer = (a, b) => {
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) != (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
};

let html = readFileSync(src, 'utf8');
const version = (html.match(/<title>[^<]*?(\d+(?:\.\d+)+)<\/title>/) || [])[1];
if (!version) throw new Error('no version number in <title>');

// Working notes in the code stay private: the comments are cut out, the code itself is not touched.
const open = html.indexOf('<script>'), start = open + 8, end = html.lastIndexOf('</script>');
if (open < 0 || html.indexOf('<script', start) >= 0) throw new Error('expected exactly one <script>');
const js = html.slice(start, end);
let code = '', at = 0;
parse(js, {
  ecmaVersion: 'latest',
  onComment(block, text, from, to) {
    code += js.slice(at, from).replace(/[ \t]+$/, '') + (text.includes('\n') ? '\n' : ' ');
    at = to;
  },
});
code += js.slice(at);
new vm.Script(code);
html = html.slice(0, start) + code + html.slice(end);
const leak = html.match(/.{0,40}(?:\bkami\b|maikm|[A-Z]:\\Users|\/mnt\/|cmsg_).{0,40}/);
if (leak) throw new Error('private note left in the page: ' + leak[0]);

mkdirSync(dir, { recursive: true });
let old = null;
try { old = JSON.parse(readFileSync(join(dir, 'version.json'), 'utf8')); } catch {}
const buf = Buffer.from(html, 'utf8');
const sha256 = createHash('sha256').update(buf).digest('hex');
if (old && old.sha256 == sha256) { console.log('unchanged ' + version); process.exit(0); }
if (old && !newer(version, old.version)) throw new Error(`version ${version} is not newer than ${old.version}, installed apps would ignore it`);

const file = `kamarkos-${version}.html`;
writeFileSync(join(dir, file), buf);
writeFileSync(join(dir, 'version.json'), JSON.stringify({ version, file, sha256, size: buf.length }, null, 1) + '\n');
// The previous version stays one round longer: version.json may be cached for some minutes.
for (const f of readdirSync(dir)) if (/^kamarkos-.*\.html$/.test(f) && f != file && !(old && f == old.file)) rmSync(join(dir, f));
console.log('ready ' + version);

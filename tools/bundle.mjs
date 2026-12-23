// Copies the current game into an app before it is built: node tools/bundle.mjs <target folder>
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = process.argv[2];
const v = JSON.parse(readFileSync(join(root, 'game/version.json'), 'utf8'));
const page = readFileSync(join(root, 'game', v.file));
if (createHash('sha256').update(page).digest('hex') != v.sha256) throw new Error('checksum of ' + v.file + ' does not match');
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'game.html'), page);
writeFileSync(join(out, 'version.json'), JSON.stringify(v));
console.log('bundled ' + v.version);

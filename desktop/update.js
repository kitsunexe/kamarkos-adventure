// Keeps the game itself up to date: the newest version is taken from GitHub before the game starts.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

const newer = (a, b) => {
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) != (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
};
const sha = (buf) => createHash('sha256').update(buf).digest('hex');

// a folder with game.html and version.json, or null if it is missing or damaged
function read(dir) {
  try {
    const v = JSON.parse(fs.readFileSync(path.join(dir, 'version.json'), 'utf8'));
    const html = fs.readFileSync(path.join(dir, 'game.html'));
    return sha(html) == v.sha256 ? { version: v.version, html } : null;
  } catch {
    return null;
  }
}

function best(bundled, saved) {
  const a = read(bundled), b = read(saved);
  return a && b ? (newer(b.version, a.version) ? b : a) : b || a;
}

async function update({ feed, saved, have, fetch, onProgress }) {
  const res = await fetch(feed + 'version.json', { cache: 'no-store', signal: AbortSignal.timeout(5000) });
  if (!res.ok) throw new Error('version.json: ' + res.status);
  const v = await res.json();
  if (!/^\d+(\.\d+)+$/.test(v.version) || !/^[\w.-]+\.html$/.test(v.file) || !newer(v.version, have)) return null;
  const page = await fetch(feed + v.file, { signal: AbortSignal.timeout(60000) });
  if (!page.ok) throw new Error(v.file + ': ' + page.status);
  const parts = [];
  let got = 0;
  for await (const c of page.body) {
    parts.push(c);
    got += c.length;
    onProgress(v.version, Math.min(1, got / v.size));
  }
  const html = Buffer.concat(parts);
  if (sha(html) != v.sha256) throw new Error('checksum of ' + v.file + ' does not match');
  // a crash in between leaves a checksum that does not match, then the version inside the app is used
  fs.mkdirSync(saved, { recursive: true });
  const put = (name, data) => {
    fs.writeFileSync(path.join(saved, name + '.new'), data);
    fs.renameSync(path.join(saved, name + '.new'), path.join(saved, name));
  };
  put('game.html', html);
  put('version.json', JSON.stringify(v));
  return { version: v.version, html };
}

module.exports = { best, update };

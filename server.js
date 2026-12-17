'use strict';
/*
 * Altik's Memory Hall — tiny zero-dependency server.
 *  - serves the site from /public
 *  - serves your media from /content (just drop files into the folders)
 *  - GET  /api/manifest  -> everything the page needs (built from the folders on every request)
 *  - POST /api/upload    -> Altik's "memory of today" uploads (stored in UPLOAD_DIR)
 */
const http = require('http');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;
const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
const CONTENT_DIR = path.resolve(process.env.CONTENT_DIR || path.join(ROOT, 'content'));
const UPLOAD_DIR = path.resolve(process.env.UPLOAD_DIR || path.join(CONTENT_DIR, 'uploads'));
const MAX_UPLOAD_BYTES = (parseInt(process.env.MAX_UPLOAD_MB, 10) || 500) * 1024 * 1024;

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif', '.avif': 'image/avif', '.heic': 'image/heic',
  '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime',
  '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.ogg': 'audio/ogg', '.wav': 'audio/wav',
  '.woff2': 'font/woff2',
};
const IMAGE_EXT = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.avif', '.heic']);
const VIDEO_EXT = new Set(['.mp4', '.m4v', '.webm', '.mov']);
const AUDIO_EXT = new Set(['.mp3', '.m4a', '.aac', '.ogg', '.wav']);
const TEXT_EXT = new Set(['.txt', '.md']);

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
const kindOf = (f) => {
  const e = path.extname(f).toLowerCase();
  if (IMAGE_EXT.has(e)) return 'image';
  if (VIDEO_EXT.has(e)) return 'video';
  if (AUDIO_EXT.has(e)) return 'audio';
  if (TEXT_EXT.has(e)) return 'text';
  return null;
};
// "03 - Dana_K.mp4" -> "Dana K"
const prettyName = (f) => path.parse(f).name.replace(/^\d+\s*[-_.)]\s*/, '').replace(/_+/g, ' ').trim();
const urlOf = (prefix, parts) => prefix + parts.map(encodeURIComponent).join('/');

async function listFiles(dir) {
  try {
    const ents = await fsp.readdir(dir, { withFileTypes: true });
    return ents.filter((d) => d.isFile() && !d.name.startsWith('.')).map((d) => d.name).sort(collator.compare);
  } catch { return []; }
}
async function listDirs(dir) {
  try {
    const ents = await fsp.readdir(dir, { withFileTypes: true });
    return ents.filter((d) => d.isDirectory() && !d.name.startsWith('.')).map((d) => d.name).sort(collator.compare);
  } catch { return []; }
}
async function readText(file) {
  try { return (await fsp.readFile(file, 'utf8')).replace(/^﻿/, '').trim(); } catch { return null; }
}
async function exists(file) { try { await fsp.access(file); return true; } catch { return false; } }

// thumbs are produced by tools/optimize.py into content/.thumbs/<folder>/<stem>.jpg
async function thumbFor(relDirParts, file) {
  const stem = path.parse(file).name + '.jpg';
  const p = path.join(CONTENT_DIR, '.thumbs', ...relDirParts, stem);
  return (await exists(p)) ? urlOf('/content/', ['.thumbs', ...relDirParts, stem]) : null;
}

// captions.txt lines:  "photo1.jpg: our first match"  or  "photo1 | our first match"
function parseCaptions(text) {
  const map = {};
  if (!text) return map;
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*([^:|#][^:|]*?)\s*[:|]\s*(.+)$/);
    if (m) map[path.parse(m[1].trim()).name.toLowerCase()] = m[2].trim();
  }
  return map;
}

let metaLock = Promise.resolve();
const META_FILE = () => path.join(UPLOAD_DIR, 'meta.json');
async function readMeta() {
  try { return JSON.parse(await fsp.readFile(META_FILE(), 'utf8')); } catch { return []; }
}

async function buildManifest() {
  let cfg = {};
  try { cfg = JSON.parse((await readText(path.join(CONTENT_DIR, 'config.json'))) || '{}'); } catch (e) { console.error('config.json is not valid JSON:', e.message); }

  // memory shelves
  const memRoot = path.join(CONTENT_DIR, 'memories');
  const folders = await listDirs(memRoot);
  const cfgShelves = Array.isArray(cfg.shelves) ? cfg.shelves : [];
  const ordered = [
    ...cfgShelves.map((s) => s.folder).filter((f) => folders.includes(f)),
    ...folders.filter((f) => !cfgShelves.some((s) => s.folder === f)),
  ];
  const shelves = [];
  for (const folder of ordered) {
    const sc = cfgShelves.find((s) => s.folder === folder) || {};
    const dir = path.join(memRoot, folder);
    const captions = parseCaptions(await readText(path.join(dir, 'captions.txt')));
    const items = [];
    for (const f of await listFiles(dir)) {
      const k = kindOf(f);
      if (k !== 'image' && k !== 'video') continue;
      items.push({
        type: k,
        src: urlOf('/content/', ['memories', folder, f]),
        thumb: await thumbFor(['memories', folder], f),
        caption: captions[path.parse(f).name.toLowerCase()] || '',
      });
    }
    shelves.push({
      id: folder,
      // "title": "" in config.json hides the shelf label
      title: typeof sc.title === 'string' ? sc.title : prettyName(folder).replace(/-/g, ' '),
      subtitle: sc.subtitle || '',
      color: sc.color || '#b48cff',
      icon: sc.icon || 'star',
      rainbow: !!sc.rainbow, // every sphere gets its own colour
      items,
    });
  }

  // text wishes: content/wishes/<Name>.txt
  const wishes = [];
  const wDir = path.join(CONTENT_DIR, 'wishes');
  for (const f of await listFiles(wDir)) {
    if (kindOf(f) !== 'text' || /^readme/i.test(f)) continue;
    const text = await readText(path.join(wDir, f));
    if (text) wishes.push({ from: prettyName(f), text });
  }

  // friends' video wishes: content/videos/<Name>.mp4
  const videos = [];
  const vDir = path.join(CONTENT_DIR, 'videos');
  for (const f of await listFiles(vDir)) {
    if (kindOf(f) !== 'video') continue;
    videos.push({ name: prettyName(f), src: urlOf('/content/', ['videos', f]), thumb: await thumbFor(['videos'], f) });
  }

  // music: content/music/*  (a file with "finale" in its name plays during the finale)
  const music = (await listFiles(path.join(CONTENT_DIR, 'music')))
    .filter((f) => kindOf(f) === 'audio')
    .map((f) => ({ src: urlOf('/content/', ['music', f]), finale: /finale/i.test(f) }));

  const letter = await readText(path.join(CONTENT_DIR, 'letter.txt'));
  const uploads = (await readMeta()).map((m) => ({
    type: m.type, src: urlOf('/uploads/', [m.file]), caption: m.caption || '', time: m.time,
  }));

  return {
    name: cfg.name || 'Altik',
    age: cfg.age || 23,
    birthday: cfg.birthday || '2026-12-18',
    from: cfg.from || '',
    dedication: cfg.dedication || '',
    traits: cfg.traits || [],
    wishesShelf: cfg.wishesShelf || {},
    vault: cfg.vault || {},
    shelves, wishes, videos, music, letter, uploads,
  };
}

// ---------- static files with Range support (needed for video on iOS) ----------
async function serveFile(req, res, baseDir, rel, cache) {
  let decoded;
  try { decoded = decodeURIComponent(rel); } catch { return send(res, 400, 'Bad path'); }
  const file = path.join(baseDir, decoded);
  if (file !== baseDir && !file.startsWith(baseDir + path.sep)) return send(res, 403, 'Forbidden');
  let st;
  try { st = await fsp.stat(file); } catch { return false; }
  if (st.isDirectory()) return serveFile(req, res, baseDir, path.join(rel, 'index.html'), cache);
  const type = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
  const headers = {
    'Content-Type': type, 'Accept-Ranges': 'bytes', 'Cache-Control': cache,
    'Last-Modified': st.mtime.toUTCString(),
  };
  const range = req.headers.range;
  if (range) {
    const m = range.match(/bytes=(\d*)-(\d*)/);
    let start = m && m[1] ? parseInt(m[1], 10) : NaN;
    let end = m && m[2] ? parseInt(m[2], 10) : NaN;
    if (isNaN(start)) { start = st.size - (isNaN(end) ? 0 : end); end = st.size - 1; }
    if (isNaN(end) || end >= st.size) end = st.size - 1;
    if (!m || start > end || start < 0) {
      res.writeHead(416, { 'Content-Range': `bytes */${st.size}` }); res.end(); return true;
    }
    res.writeHead(206, { ...headers, 'Content-Range': `bytes ${start}-${end}/${st.size}`, 'Content-Length': end - start + 1 });
    if (req.method === 'HEAD') { res.end(); return true; }
    fs.createReadStream(file, { start, end }).on('error', () => res.destroy()).pipe(res);
    return true;
  }
  res.writeHead(200, { ...headers, 'Content-Length': st.size });
  if (req.method === 'HEAD') { res.end(); return true; }
  fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
  return true;
}

function send(res, code, body, type = 'text/plain; charset=utf-8') {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(body);
  return true;
}

// ---------- upload: raw body (no multipart parsing needed) ----------
async function handleUpload(req, res, url) {
  const ct = (req.headers['content-type'] || '').toLowerCase();
  const orig = url.searchParams.get('name') || 'memory';
  let ext = path.extname(orig).toLowerCase();
  let type = ct.startsWith('image/') ? 'image' : ct.startsWith('video/') ? 'video' : kindOf(orig);
  if (type !== 'image' && type !== 'video') return send(res, 415, 'Only photos and videos, please ✨');
  if (!(IMAGE_EXT.has(ext) || VIDEO_EXT.has(ext))) ext = type === 'image' ? '.jpg' : '.mp4';
  const declared = parseInt(req.headers['content-length'] || '0', 10);
  if (declared > MAX_UPLOAD_BYTES) return send(res, 413, 'That file is too big');

  let caption = '';
  try { caption = decodeURIComponent(req.headers['x-caption'] || '').slice(0, 500); } catch { /* ignore */ }

  await fsp.mkdir(UPLOAD_DIR, { recursive: true });
  const file = `${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}${ext}`;
  const tmp = path.join(UPLOAD_DIR, file + '.part');
  const out = fs.createWriteStream(tmp);
  let bytes = 0, failed = false;
  req.on('data', (chunk) => {
    bytes += chunk.length;
    if (bytes > MAX_UPLOAD_BYTES && !failed) {
      failed = true; req.unpipe(out); out.destroy(); fsp.unlink(tmp).catch(() => {});
      send(res, 413, 'That file is too big'); req.destroy();
    }
  });
  req.pipe(out);
  out.on('finish', async () => {
    if (failed) return;
    if (bytes === 0) { await fsp.unlink(tmp).catch(() => {}); return send(res, 400, 'Empty file'); }
    await fsp.rename(tmp, path.join(UPLOAD_DIR, file));
    metaLock = metaLock.then(async () => {
      const meta = await readMeta();
      meta.push({ file, type, caption, time: new Date().toISOString(), original: orig.slice(0, 200), bytes });
      await fsp.writeFile(META_FILE(), JSON.stringify(meta, null, 2));
    }).catch((e) => console.error('meta write failed', e));
    await metaLock;
    console.log(`[upload] ${file} (${type}, ${(bytes / 1e6).toFixed(1)} MB)`);
    send(res, 200, JSON.stringify({ ok: true, src: urlOf('/uploads/', [file]), type, caption }), 'application/json');
  });
  out.on('error', (e) => { if (!failed) { failed = true; console.error(e); send(res, 500, 'Could not save'); } });
  req.on('aborted', () => { failed = true; out.destroy(); fsp.unlink(tmp).catch(() => {}); });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    const p = url.pathname;
    if (p === '/api/manifest' && req.method === 'GET') {
      return send(res, 200, JSON.stringify(await buildManifest()), 'application/json; charset=utf-8');
    }
    if (p === '/api/upload' && req.method === 'POST') return handleUpload(req, res, url);
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed');
    if (p === '/healthz') return send(res, 200, 'ok');
    if (p.startsWith('/uploads/')) {
      if (p.endsWith('meta.json') || p.endsWith('.part')) return send(res, 404, 'Not found');
      return (await serveFile(req, res, UPLOAD_DIR, p.slice('/uploads/'.length), 'public, max-age=86400')) || send(res, 404, 'Not found');
    }
    if (p.startsWith('/content/')) {
      return (await serveFile(req, res, CONTENT_DIR, p.slice('/content/'.length), 'public, max-age=3600')) || send(res, 404, 'Not found');
    }
    if (p !== '/' && p !== '/index.html' && await serveFile(req, res, PUBLIC_DIR, p.slice(1), 'no-cache')) return;
    // index.html: make the link-preview image absolute (messengers need a full URL)
    const html = await fsp.readFile(path.join(PUBLIC_DIR, 'index.html'), 'utf8');
    const proto = (req.headers['x-forwarded-proto'] || 'http').split(',')[0];
    const origin = `${proto}://${req.headers['x-forwarded-host'] || req.headers.host}`;
    return send(res, 200, html.replace('content="/og.jpg"', `content="${origin}/og.jpg"`), 'text/html; charset=utf-8');
  } catch (e) {
    console.error(e);
    if (!res.headersSent) send(res, 500, 'Something went wrong');
  }
});

server.listen(PORT, () => {
  console.log(`✨ Altik's Memory Hall is open on http://localhost:${PORT}`);
  console.log(`   uploads -> ${UPLOAD_DIR}`);
});

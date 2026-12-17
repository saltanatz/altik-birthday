/* Altik's Memory Hall — main app
 * page 1: the memory wall (endless circular shelves of icy spheres)
 * page 2: friends' wishes inside golden vases (tap a few times to break one open)
 * page 3: the finale (a new core memory forms; Altik can upload photos from the day)
 */
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const cssUrl = (u) => `url("${String(u).replace(/"/g, '%22')}")`;
  const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const GOLD = '#ffc93c';
  // icy, slightly pastel memory colours
  const ICE = ['#7fd6ff', '#c3a2ff', '#ff9fd0', '#7eeccb', '#ffd36e', '#93a8ff', '#ffaf8a', '#9ff3ff'];
  const GOLDS = ['#ffc93c', '#ffe08a', '#fff3c4', '#e8a220'];
  const TAPS = 4; // taps needed to break a vase

  if (/[?&]reset\b/.test(location.search)) {
    ['altik.seen', 'altik.allSeen', 'altik.opened'].forEach((k) => localStorage.removeItem(k));
    history.replaceState(null, '', location.pathname);
  }
  const store = (k) => new Set(JSON.parse(localStorage.getItem(k) || '[]'));
  const state = {
    m: null, items: {}, groups: {}, busy: false, current: null, view: 'intro', lastBtn: null,
    seen: store('altik.seen'), opened: store('altik.opened'),
    allSeenToasted: localStorage.getItem('altik.allSeen') === '1',
  };

  /* ---------------- colours ---------------- */
  function hexRgb(h) {
    h = h.replace('#', ''); if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    const n = parseInt(h, 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
  const rgb = (c, a = 1) => (a === 1 ? `rgb(${c.join(',')})` : `rgba(${c.join(',')},${a})`);
  function palette(hex, vary = 0) {
    let c = hexRgb(hex);
    if (vary) c = c.map((v) => clamp(Math.round(v + rand(-vary, vary)), 0, 255));
    return { c: rgb(c), cl: rgb(mix(c, [255, 255, 255], 0.68)), cd: rgb(mix(c, [28, 14, 84], 0.55)), cg: rgb(c, 0.55) };
  }
  function paint(el, p) { for (const k in p) el.style.setProperty('--' + k, p[k]); }

  // deterministic shuffle: looks random, but stays the same between visits
  function seededShuffle(arr, seedStr) {
    let h = 1779033703 ^ seedStr.length;
    for (let i = 0; i < seedStr.length; i++) { h = Math.imul(h ^ seedStr.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
    let a = h >>> 0;
    const rnd = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const out = arr.slice();
    for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
    return out;
  }

  /* ---------------- data ---------------- */
  async function loadManifest() {
    const r = await fetch('manifest.json', { cache: 'no-cache' });
    if (!r.ok) throw new Error('manifest ' + r.status);
    state.m = await r.json();
    try { state.m.uploads = await Today.list(); } catch (e) { console.warn('saved uploads unavailable', e); state.m.uploads = []; }
  }

  /* Altik's "memory of today" uploads. GitHub Pages has no server, so they live in this browser (IndexedDB). */
  const Today = (() => {
    let dbp = null, urls = [];
    const db = () => dbp || (dbp = new Promise((res, rej) => {
      const q = indexedDB.open('altik-today', 1);
      q.onupgradeneeded = () => q.result.createObjectStore('m', { keyPath: 'id' });
      q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error);
    }));
    const tx = async (mode, fn) => { const d = await db(); return new Promise((res, rej) => { const t = d.transaction('m', mode); const r = fn(t.objectStore('m')); t.oncomplete = () => res(r && r.result); t.onerror = () => rej(t.error); }); };
    return {
      async list() {
        const rows = (await tx('readonly', (s) => s.getAll())) || [];
        urls.forEach((u) => URL.revokeObjectURL(u)); urls = [];
        return rows.sort((a, b) => a.time - b.time).map((m) => { const u = URL.createObjectURL(m.blob); urls.push(u); return { type: m.type, src: u, caption: m.caption || '', time: m.time }; });
      },
      add(file, caption) {
        const type = (file.type || '').startsWith('video') || /\.(mp4|mov|m4v|webm)$/i.test(file.name || '') ? 'video' : 'image';
        return tx('readwrite', (s) => s.put({ id: Date.now() + '-' + Math.random().toString(36).slice(2, 8), type, caption, time: Date.now(), blob: file }));
      },
    };
  })();
  function addGroup(g) { state.groups[g.id] = { ...g, ids: [] }; return state.groups[g.id]; }
  function addItem(g, it) {
    it.id = `${g.id}:${g.ids.length}`;
    it.gid = g.id;
    it.pal = it.pal || palette(it.color || g.color || ICE[0], g.vary ?? 14);
    state.items[it.id] = it; g.ids.push(it.id);
    return it;
  }

  function buildData() {
    const m = state.m;
    state.items = {}; state.groups = {};
    // Altik's own uploads from today (gold)
    const today = addGroup({ id: 'today', kind: 'today', title: 'Today', color: GOLD, vary: 0 });
    m.uploads.forEach((u) => addItem(today, { type: u.type, src: u.src, thumb: u.type === 'image' ? u.src : null, caption: u.caption, key: u.src, heading: 'A new core memory' }));
    // every memory from every folder, mixed together
    const all = [];
    (m.shelves || []).forEach((s) => s.items.forEach((it) => all.push(it)));
    const mixed = seededShuffle(all, all.map((x) => x.src).join('|'));
    const mem = addGroup({ id: 'mem', kind: 'mem', title: 'A memory' });
    mixed.forEach((it, i) => addItem(mem, {
      type: it.type, src: it.src, thumb: it.thumb || (it.type === 'image' ? it.src : null), caption: it.caption, key: it.src, color: ICE[i % ICE.length],
    }));
    // friends: one vase per name (a video and a .txt with the same name share a vase)
    const vault = addGroup({ id: 'vault', kind: 'vault', title: '', color: GOLD, vary: 0 });
    const byName = new Map();
    (m.videos || []).forEach((v) => byName.set(v.name.toLowerCase(), { type: 'video', src: v.src, thumb: v.thumb, from: v.name, heading: 'From ' + v.name, key: v.src }));
    (m.wishes || []).forEach((w) => {
      const k = w.from.toLowerCase(), cur = byName.get(k);
      if (cur) cur.caption = w.text;
      else byName.set(k, { type: 'wish', text: w.text, from: w.from, heading: '', key: 'wish:' + w.from });
    });
    [...byName.values()].sort((a, b) => a.from.localeCompare(b.from, undefined, { sensitivity: 'base' })).forEach((it) => addItem(vault, it));
    // letter
    if (m.letter) {
      const lg = addGroup({ id: 'letter', kind: 'letter', title: 'A letter for you', color: '#ff9ad5', vary: 0 });
      addItem(lg, { type: 'wish', text: m.letter, from: m.from || '', key: 'letter' });
    }
  }
  const countable = () => Object.values(state.items).filter((it) => ['mem', 'vault'].includes(state.groups[it.gid].kind));
  const hasVault = () => state.groups.vault && state.groups.vault.ids.length > 0;

  /* ---------------- sphere markup ---------------- */
  function visualHTML(it, lazy) {
    let inner = '';
    if (it.thumb) inner += lazy ? `<span class="orb-photo" data-bg="${esc(it.thumb)}"></span>` : `<span class="orb-photo" style="background-image:${esc(cssUrl(it.thumb))}"></span>`;
    else if (it.type === 'video' && it.src) inner += `<span class="orb-photo" data-vid="${esc(it.src)}"></span>`;
    else if (it.type === 'wish') inner += '<span class="orb-glyph"><svg class="i"><use href="#i-heart"/></svg></span>';
    if (it.type === 'video') inner += '<span class="orb-play"><svg class="i"><use href="#i-play"/></svg></span>';
    return `<span class="orb-visual">${inner}<span class="orb-tint"></span><span class="orb-frost"></span><span class="orb-swirl"></span><span class="orb-shine"></span><span class="orb-glint"></span></span>`;
  }
  function orbEl(it, { lazy = true } = {}) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'orb' + (state.seen.has(it.key) ? ' seen' : '');
    b.dataset.id = it.id;
    b.setAttribute('aria-label', 'Open this memory');
    paint(b, it.pal);
    b.style.setProperty('--d', (-Math.random() * 8).toFixed(2) + 's');
    b.style.setProperty('--g', (Math.random() * 9).toFixed(2) + 's');
    b.innerHTML = `<span class="orb-body">${visualHTML(it, lazy)}</span>`;
    return b;
  }
  function loadMedia(root) {
    $$('.orb-photo[data-bg]', root).forEach((el) => {
      const src = el.dataset.bg; el.removeAttribute('data-bg'); el.classList.add('loading');
      const img = new Image();
      img.onload = () => { el.style.backgroundImage = cssUrl(src); el.classList.remove('loading'); };
      img.onerror = () => el.remove();
      img.src = src;
    });
    // videos without a thumbnail: show a frame of the video itself
    $$('.orb-photo[data-vid]', root).forEach((el) => {
      const v = document.createElement('video');
      v.className = 'orb-photo'; v.muted = true; v.playsInline = true; v.preload = 'metadata';
      v.setAttribute('playsinline', ''); v.setAttribute('muted', '');
      v.src = el.dataset.vid + '#t=0.6';
      el.replaceWith(v);
    });
  }

  /* ==========================================================================
     THE MEMORY WALL — rows of spheres on an endless, curved, circular shelf
     ========================================================================== */
  const Wall = (() => {
    const el = $('#wall'), orbsEl = $('#wallOrbs'), ledges = $('#wallLedges');
    const EDGE = (Math.PI / 2) * 0.9; // angle at the visible edge of the cylinder
    let ids = [], nodes = [], rows = 0, S = 80, P = 120, L = 1, A = 1, Rv = 1, H = 0, vw = 0, rowGap = 0;
    let pos = 0, vel = 0, tween = null, lastInteract = 0, raf = 0, last = 0, active = false, onScreen = true, dirty = true, firstShow = true;
    let down = null, moved = false, suppressClick = false, lastPop = 0, popN = 0;

    const yRow = (r) => (r - (rows - 1) / 2) * rowGap;
    const k0 = () => (Rv * EDGE) / A; // screen px per scroll unit at the centre

    function measure() {
      const N = ids.length;
      vw = document.documentElement.clientWidth;
      rows = clamp(Math.round(N / 5), 1, 6);
      // as big as the width allows, but small enough that all rows fit on one screen
      const byHeight = (innerHeight - 270) / (rows * 1.36 + 0.75);
      S = Math.round(clamp(Math.min(vw * 0.115, byHeight), 56, 100));
      P = S * 1.5;
      A = vw / 2 + P * 0.6;
      const minPer = Math.ceil((2 * A + P) / P);
      const perRow = Math.max(Math.ceil(N / rows), minPer);
      L = perRow * P;
      Rv = (vw / 2 - S * 0.2) / Math.sin(EDGE);
      rowGap = S * 1.36;
      H = Math.round(rows * rowGap + S * 0.75);
      el.style.height = H + 'px';
      el.style.setProperty('--S', S + 'px');
      return perRow;
    }

    function build(newIds) {
      ids = newIds;
      orbsEl.innerHTML = ''; nodes = [];
      if (!ids.length) { el.style.height = '0px'; ledges.innerHTML = ''; return; }
      const perRow = measure();
      const T = rows * perRow;
      for (let k = 0; k < T; k++) {
        const id = ids[k % ids.length];
        const r = k % rows, c = Math.floor(k / rows);
        const slot = document.createElement('div'); slot.className = 'wslot';
        slot.style.visibility = 'hidden';
        slot.append(orbEl(state.items[id]));
        orbsEl.append(slot);
        nodes.push({ el: slot, r, base: c * P + (r % 2) * P * 0.5 + r * P * 0.17, vis: false, x: 0 });
      }
      drawLedges();
      dirty = true; render(false);
    }

    function drawLedges() {
      ledges.setAttribute('viewBox', `0 0 ${vw} ${H}`);
      const cx = vw / 2, cy = H / 2;
      let out = `<defs><linearGradient id="ledgeG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b693f5"/><stop offset=".3" stop-color="#7446c9"/><stop offset="1" stop-color="#2c1263"/></linearGradient>
        <linearGradient id="ledgeFade" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".12" stop-color="#fff" stop-opacity="1"/><stop offset=".88" stop-color="#fff" stop-opacity="1"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
        <mask id="ledgeMask"><rect width="${vw}" height="${H}" fill="url(#ledgeFade)"/></mask></defs><g mask="url(#ledgeMask)">`;
      for (let r = 0; r < rows; r++) {
        const top = [], bot = [];
        const lim = EDGE * 1.1;
        for (let i = 0; i <= 48; i++) {
          const th = -lim + (2 * lim * i) / 48, c = Math.cos(th);
          const x = cx + Rv * Math.sin(th);
          const y = cy + yRow(r) * (0.8 + 0.2 * c) + S / 2 + 1;
          const t = S * 0.17 * (0.55 + 0.45 * c);
          top.push(`${x.toFixed(1)},${y.toFixed(1)}`); bot.unshift(`${x.toFixed(1)},${(y + t).toFixed(1)}`);
        }
        out += `<polygon points="${top.join(' ')} ${bot.join(' ')}" fill="url(#ledgeG)"/>`;
        out += `<polyline points="${top.join(' ')}" fill="none" stroke="#efe4ff" stroke-opacity=".75" stroke-width="1.3"/>`;
        out += `<polyline points="${bot.join(' ')}" fill="none" stroke="#c9a7ff" stroke-opacity=".2" stroke-width="1"/>`;
      }
      ledges.innerHTML = out + '</g>';
    }

    function pop(n, delay = 0) {
      const orb = n.el.firstChild;
      orb.style.setProperty('--delay', delay.toFixed(2) + 's');
      orb.classList.remove('pop'); void orb.offsetWidth; orb.classList.add('pop');
      const now = performance.now();
      if (delay === 0 && now - lastPop > 110) { lastPop = now; SFX.pop(popN++); }
    }

    function render(allowPop = true) {
      if (!nodes.length) return;
      const cx = vw / 2, cy = H / 2;
      for (const n of nodes) {
        let u = (((n.base + pos) % L) + L) % L; if (u > L / 2) u -= L;
        if (Math.abs(u) >= A) { if (n.vis) { n.vis = false; n.el.style.visibility = 'hidden'; } continue; }
        const th = (u / A) * EDGE, c = Math.cos(th);
        const sc = 0.56 + 0.44 * c;
        const x = Rv * Math.sin(th);
        const y = yRow(n.r) * (0.8 + 0.2 * c) + (S / 2) * (1 - sc);
        n.x = x;
        n.el.style.transform = `translate3d(${(cx + x - S / 2).toFixed(1)}px,${(cy + y - S / 2).toFixed(1)}px,0) scale(${sc.toFixed(3)})`;
        n.el.style.opacity = clamp(c / 0.2, 0, 1).toFixed(2);
        n.el.style.zIndex = Math.round(c * 50);
        if (!n.vis) {
          n.vis = true; n.el.style.visibility = '';
          loadMedia(n.el);
          if (allowPop && !REDUCED) pop(n);
        }
      }
      dirty = false;
    }

    function frame(t) {
      raf = 0;
      if (!active) return;
      const dt = Math.min(3, last ? (t - last) / 16.67 : 1); last = t;
      if (tween) {
        const k = Math.min(1, (t - tween.t0) / tween.dur), e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
        pos = tween.from + (tween.to - tween.from) * e; dirty = true;
        if (k >= 1) tween = null;
      } else if (!down || !moved) {
        if (Math.abs(vel) > 0.02) { pos += vel * dt; vel *= Math.pow(0.94, dt); dirty = true; }
        else if (!REDUCED && onScreen && stage.hidden && !document.hidden && t - lastInteract > 4500) { pos += 0.22 * dt; dirty = true; }
      }
      if (dirty && onScreen) render();
      raf = requestAnimationFrame(frame);
    }
    const wake = () => { if (active && !raf) { last = 0; raf = requestAnimationFrame(frame); } };

    function show() {
      active = true; dirty = true;
      lastInteract = performance.now();
      if (firstShow && nodes.length) {
        firstShow = false;
        render(false);
        // grand entrance: every visible sphere pops in, sweeping out from the centre
        nodes.filter((n) => n.vis).forEach((n) => pop(n, 0.25 + n.r * 0.07 + (Math.abs(n.x) / vw) * 0.9));
        const vis = nodes.filter((n) => n.vis).length;
        for (let i = 0; i < Math.min(14, vis); i++) setTimeout(() => SFX.appear(i), 350 + i * 85);
      }
      wake();
    }
    function hide() { active = false; }

    // input: drag (mouse + touch), horizontal wheel, arrows, keys
    el.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      down = { x: e.clientX, y: e.clientY, pos, lx: e.clientX, lt: performance.now() };
      moved = false; vel = 0; tween = null; lastInteract = performance.now();
    });
    addEventListener('pointermove', (e) => {
      if (!down) return;
      const dx = e.clientX - down.x, dy = e.clientY - down.y;
      if (!moved) {
        if (Math.abs(dx) > 7 && Math.abs(dx) > Math.abs(dy)) { moved = true; el.classList.add('dragging'); }
        else if (Math.abs(dy) > 12) { down = null; return; }
        else return;
      }
      const now = performance.now(), np = down.pos + dx / k0();
      const fdt = Math.max(1, (now - down.lt) / 16.67);
      vel = vel * 0.4 + (((e.clientX - down.lx) / k0()) / fdt) * 0.6;
      down.lx = e.clientX; down.lt = now;
      pos = np; dirty = true; lastInteract = now; wake();
    });
    const up = () => {
      if (!down) return;
      if (moved) { suppressClick = true; setTimeout(() => { suppressClick = false; }, 0); el.classList.remove('dragging'); if (performance.now() - down.lt > 90) vel = 0; }
      down = null; moved = false; lastInteract = performance.now(); wake();
    };
    addEventListener('pointerup', up); addEventListener('pointercancel', up);
    el.addEventListener('click', (e) => { if (suppressClick) { e.stopPropagation(); e.preventDefault(); } }, true);
    el.addEventListener('wheel', (e) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
      e.preventDefault();
      tween = null; vel = 0; pos -= e.deltaX / k0(); dirty = true; lastInteract = performance.now(); wake();
    }, { passive: false });
    function turn(dir) {
      lastInteract = performance.now(); vel = 0;
      const from = pos, to = (tween ? tween.to : pos) + (dir * (vw * 0.55)) / k0();
      tween = { from, to, t0: performance.now(), dur: 750 };
      SFX.page(); wake();
    }
    $('#wallLeft').addEventListener('click', () => turn(1));
    $('#wallRight').addEventListener('click', () => turn(-1));

    new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; if (onScreen) { dirty = true; wake(); } }).observe(el);
    let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { if (ids.length) { const f = pos / L; build(ids); pos = f * L; dirty = true; render(false); } }, 180); });

    // put a memory at the front (used when a sphere flies back to its place)
    function focus(id, prefer) {
      let n = prefer && nodes.find((x) => x.el.contains(prefer));
      if (!n) n = nodes.filter((x) => x.el.firstChild.dataset.id === id).sort((a, b) => Math.abs(a.x) - Math.abs(b.x))[0];
      if (!n) return null;
      let u = (((n.base + pos) % L) + L) % L; if (u > L / 2) u -= L;
      if (Math.abs(u) > A * 0.6) { pos -= u; vel = 0; tween = null; render(false); }
      return n.el.firstChild;
    }

    // every 30 s: a glimpse of what's inside every sphere
    function peek() {
      if (!active || !onScreen || !stage.hidden || document.hidden || !nodes.length) return false;
      for (const n of nodes) if (n.vis) n.el.firstChild.style.setProperty('--pd', (((n.x + vw / 2) / vw) * 0.9 + n.r * 0.05).toFixed(2) + 's');
      el.classList.remove('peek'); void el.offsetWidth; el.classList.add('peek');
      SFX.preview();
      setTimeout(() => el.classList.remove('peek'), 5600);
      return true;
    }
    return { build, show, hide, focus, turn, peek, get active() { return active; } };
  })();

  function wallIds() { return [...state.groups.today.ids, ...state.groups.mem.ids]; }

  let lastPeek = 0;
  setInterval(() => {
    if (state.view !== 'hall' || !Wall.active) return;
    if (performance.now() - lastPeek > 30000 && Wall.peek()) lastPeek = performance.now();
  }, 1000);

  /* ---------------- seen / progress ---------------- */
  function saveSet(k, set) { localStorage.setItem(k, JSON.stringify([...set])); }
  function markSeen(it) {
    if (state.seen.has(it.key)) return;
    state.seen.add(it.key); saveSet('altik.seen', state.seen);
    $$(`.orb[data-id="${CSS.escape(it.id)}"]`).forEach((o) => o.classList.add('seen'));
    updateProgress(true);
  }
  function updateProgress(bump) {
    const all = countable();
    const n = all.filter((it) => state.seen.has(it.key)).length;
    $('#progressNum').textContent = n; $('#progressTotal').textContent = all.length;
    $('#progress').hidden = !all.length;
    if (bump) { const p = $('#progress'); p.classList.remove('bump'); void p.offsetWidth; p.classList.add('bump'); }
    if (bump && all.length && n === all.length && !state.allSeenToasted) {
      state.allSeenToasted = true; localStorage.setItem('altik.allSeen', '1');
      setTimeout(() => toast('✨ You opened every single memory. The finale is waiting for you.'), 1600);
    }
  }
  let toastT;
  function toast(msg, ms = 4800) {
    const t = $('#toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), ms);
  }

  /* ==========================================================================
     SPHERE OPENING: fly to centre, shake ×3 with cracks, shatter, reveal
     ========================================================================== */
  const stage = $('#stage'), backdrop = $('#stageBackdrop'), viewer = $('#viewer'), card = $('#viewerCard');
  let speed = 1;
  const running = new Set();
  function A(el, kf, opt) {
    const a = el.animate(kf, { fill: 'forwards', ...opt });
    a.playbackRate = speed; running.add(a);
    a.finished.catch(() => {}).finally(() => running.delete(a));
    return a;
  }
  const wait = (ms) => sleep(ms / speed);
  function fastForward() { if (speed > 1) return; speed = 5; running.forEach((a) => { try { a.playbackRate = 5; } catch (e) { /* */ } }); }
  const done = (a) => a.finished.catch(() => {});

  function stageSize() { return Math.round(Math.min(innerWidth * 0.6, innerHeight * 0.42, 320)); }
  function makeFly(it, S) {
    const f = document.createElement('div');
    f.className = 'fly';
    f.style.width = f.style.height = S + 'px';
    paint(f, it.pal);
    f.innerHTML = `<div class="fly-shaker"><div class="fly-halo"></div>${visualHTML(it, false)}<div class="leak"></div><svg class="cracks" viewBox="0 0 100 100"></svg></div>`;
    stage.append(f);
    return f;
  }
  const centerT = (S) => `translate(${(innerWidth - S) / 2}px,${(innerHeight - S) / 2}px) scale(1)`;
  const rectT = (r, S) => `translate(${r.left}px,${r.top}px) scale(${r.width / S})`;

  function shakeFrames(amp, rot) {
    const f = [], n = 12;
    for (let k = 0; k <= n; k++) {
      const env = k === n ? 0 : Math.sin((k / n) * Math.PI) ** 0.6;
      const s = k % 2 ? 1 : -1;
      f.push({ transform: `translate(${(s * amp * env * rand(0.6, 1)).toFixed(2)}%, ${(rand(-0.5, 0.5) * amp * env).toFixed(2)}%) rotate(${(s * rot * env * rand(0.6, 1)).toFixed(2)}deg)` });
    }
    return f;
  }

  const NS = 'http://www.w3.org/2000/svg';
  function crackPath(x, y, ang, len, inside) {
    let d = `M${x.toFixed(1)} ${y.toFixed(1)}`, l = 0; const pts = [];
    while (l < len) {
      const st = rand(3.5, 8); ang += rand(-0.6, 0.6);
      x += Math.cos(ang) * st; y += Math.sin(ang) * st; l += st;
      d += ` L${x.toFixed(1)} ${y.toFixed(1)}`; pts.push([x, y, ang]);
      if (!inside(x, y)) break;
    }
    return { d, pts };
  }
  // grows a few more cracks on an SVG group; new ones branch off old ones or start at (sx, sy)
  function growCracks(host, n, [lo, hi], sx, sy, inside, spread = 12) {
    host._pts = host._pts || [];
    for (let k = 0; k < n; k++) {
      let x, y, ang;
      if (host._pts.length && Math.random() < 0.55) { const p = host._pts[(Math.random() * host._pts.length) | 0]; [x, y] = p; ang = p[2] + rand(-1.2, 1.2); }
      else { x = sx + rand(-spread, spread) * 0.4; y = sy + rand(-spread, spread) * 0.4; ang = rand(0, Math.PI * 2); }
      const segs = [crackPath(x, y, ang, rand(lo, hi), inside)];
      if (Math.random() < 0.6) { const p = segs[0].pts[(segs[0].pts.length / 2) | 0]; if (p) segs.push(crackPath(p[0], p[1], p[2] + rand(0.6, 1.1) * (Math.random() < 0.5 ? -1 : 1), rand(lo, hi) * 0.5, inside)); }
      for (const s of segs) {
        host._pts.push(...s.pts);
        for (const cls of ['edge', 'glow', 'core']) {
          const p = document.createElementNS(NS, 'path');
          p.setAttribute('d', s.d); p.setAttribute('class', cls); p.setAttribute('pathLength', '1');
          p.style.strokeDasharray = '1'; p.style.strokeDashoffset = '1';
          host.append(p);
          A(p, [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 200 + rand(0, 120), easing: 'cubic-bezier(.2,.8,.3,1)' });
        }
      }
    }
  }
  const inOrb = (x, y) => Math.hypot(x - 50, y - 50) <= 50;

  function shatter(fly, S, it) {
    const x0 = (innerWidth - S) / 2, y0 = (innerHeight - S) / 2;
    const holder = document.createElement('div');
    holder.className = 'shards';
    holder.style.cssText = `left:${x0}px;top:${y0}px;width:${S}px;height:${S}px`;
    paint(holder, it.pal);
    const vis = $('.orb-visual', fly), cracks = $('.cracks', fly);
    const K = 11, cx = 50 + rand(-6, 6), cy = 50 + rand(-6, 6);
    const w = Array.from({ length: K }, () => rand(0.7, 1.3)); const tot = w.reduce((a, b) => a + b);
    let a0 = rand(0, Math.PI * 2);
    const P = (a, r) => `${(cx + Math.cos(a) * r).toFixed(1)}% ${(cy + Math.sin(a) * r).toFixed(1)}%`;
    w.forEach((wi) => {
      const a1 = a0 + (wi / tot) * Math.PI * 2, am = (a0 + a1) / 2;
      const sh = document.createElement('div'); sh.className = 'shard';
      sh.append(vis.cloneNode(true), cracks.cloneNode(true));
      sh.style.clipPath = `polygon(${cx.toFixed(1)}% ${cy.toFixed(1)}%, ${P(a0, 80)}, ${P(a0 + (am - a0) * rand(0.3, 0.7), rand(55, 80))}, ${P(am, 80)}, ${P(am + (a1 - am) * rand(0.3, 0.7), rand(55, 80))}, ${P(a1, 80)})`;
      holder.append(sh);
      const dist = S * rand(0.55, 1.15), dx = Math.cos(am) * dist, dy = Math.sin(am) * dist + S * rand(0.15, 0.4);
      A(sh, [
        { transform: 'translate(0,0) rotate(0) scale(1)', opacity: 1, filter: 'brightness(1.6)' },
        { transform: `translate(${dx * 0.55}px,${dy * 0.35}px) rotate(${rand(-40, 40)}deg) scale(.95)`, opacity: 0.95, filter: 'brightness(1.2)', offset: 0.35 },
        { transform: `translate(${dx}px,${dy}px) rotate(${rand(-110, 110)}deg) scale(.55)`, opacity: 0, filter: 'brightness(1)' },
      ], { duration: rand(850, 1200), easing: 'cubic-bezier(.12,.75,.3,1)' });
      a0 = a1;
    });
    stage.append(holder);
    fly.style.visibility = 'hidden';
    setTimeout(() => holder.remove(), 1400);
  }
  function flash(pal, host = stage) {
    const f = document.createElement('div'); f.className = 'flash'; paint(f, pal);
    host.append(f);
    A(f, [{ opacity: 0, transform: 'scale(.5)' }, { opacity: 1, transform: 'scale(1)', offset: 0.18 }, { opacity: 0, transform: 'scale(1.3)' }], { duration: 900, easing: 'ease-out' });
    setTimeout(() => f.remove(), 1000);
  }

  function lockScroll(v) { document.body.classList.toggle('locked', v || !$('#finale').hidden); }
  function openStage() {
    stage.hidden = false; viewer.hidden = true; lockScroll(true);
    backdrop.getAnimations().forEach((a) => a.cancel());
    A(backdrop, [{ opacity: 0 }, { opacity: 1 }], { duration: 600, easing: 'ease-out' });
  }

  async function openOrb(btn) {
    if (state.busy) return;
    const it = state.items[btn.dataset.id]; if (!it) return;
    state.busy = true; speed = REDUCED ? 3 : 1; state.lastBtn = btn;
    SFX.init();
    const vis = $('.orb-visual', btn), r = vis.getBoundingClientRect();
    const S = stageSize();
    openStage();
    const fly = makeFly(it, S);
    fly.style.transform = rectT(r, S);
    btn.classList.add('lifted');
    const pal = [it.pal.c, it.pal.cl, '#ffffff'];

    // 1. lift & fly to centre along an arc
    SFX.lift();
    const cx = (innerWidth - S) / 2, cy = (innerHeight - S) / 2, s0 = r.width / S;
    const mid = `translate(${(r.left + cx) / 2}px,${Math.min(r.top, cy) - innerHeight * 0.08}px) scale(${(s0 + 1) / 2})`;
    await done(A(fly, [{ transform: rectT(r, S) }, { transform: mid, offset: 0.5 }, { transform: centerT(S) }], { duration: 850, easing: 'cubic-bezier(.45,.05,.2,1)' }));
    fly.classList.add('charged'); SFX.charge();
    await wait(220);

    // 2. three shakes, each one cracking it a bit more
    const sh = $('.fly-shaker', fly), svg = $('.cracks', fly), leak = $('.leak', fly);
    const Lv = [{ amp: 2.4, rot: 3, dur: 430, n: 2, len: [16, 26] }, { amp: 4, rot: 6, dur: 460, n: 3, len: [24, 38] }, { amp: 6.5, rot: 10, dur: 540, n: 4, len: [32, 56] }];
    for (let i = 0; i < 3; i++) {
      SFX.shake(i);
      await done(A(sh, shakeFrames(Lv[i].amp, Lv[i].rot), { duration: Lv[i].dur, easing: 'linear', fill: 'none' }));
      SFX.crack(i);
      growCracks(svg, Lv[i].n, Lv[i].len, 50, 50, inOrb, 24);
      A(leak, [{ opacity: i * 0.22 }, { opacity: 0.25 + i * 0.25 }], { duration: 250 });
      A(sh, [{ transform: 'scale(1)' }, { transform: `scale(${1.03 + i * 0.015})` }, { transform: 'scale(1)' }], { duration: 220, fill: 'none' });
      FX.burst(innerWidth / 2, innerHeight / 2, pal, 6 + i * 8, 0.5 + i * 0.2);
      await wait(i < 2 ? 340 : 160);
    }

    // 3. burst open
    SFX.shatter(); SFX.reveal();
    flash(it.pal);
    shatter(fly, S, it);
    FX.burst(innerWidth / 2, innerHeight / 2, pal, 110, 1.25);
    FX.ring(innerWidth / 2, innerHeight / 2, pal, 40, 9);
    await wait(140);
    showViewer(it);
    setTimeout(() => fly.remove(), 1500);
    state.busy = false; speed = 1;
  }

  /* ---------------- viewer ---------------- */
  let typer = null;
  function stopMedia() {
    $$('video', viewer).forEach((v) => { v.pause(); v.removeAttribute('src'); v.load(); });
    clearInterval(typer); typer = null;
    SFX.music.duck(false);
  }
  function renderViewer(it) {
    stopMedia();
    state.current = it;
    const g = state.groups[it.gid];
    paint(card, it.pal);
    card.classList.toggle('golden', g.kind === 'vault' || g.kind === 'today');
    const media = $('#viewerMedia'); media.innerHTML = '';
    $('#viewerHead').textContent = it.heading || '';
    $('#viewerCaption').textContent = it.caption || '';
    if (it.type === 'image') {
      const img = new Image(); img.alt = it.caption || 'A memory'; img.decoding = 'async'; img.src = it.src;
      media.append(img);
    } else if (it.type === 'video') {
      const v = document.createElement('video');
      v.controls = true; v.playsInline = true; v.preload = 'auto'; v.autoplay = true;
      v.setAttribute('playsinline', ''); if (it.thumb) v.poster = it.thumb;
      v.src = it.src;
      v.addEventListener('play', () => SFX.music.duck(true));
      v.addEventListener('pause', () => SFX.music.duck(false));
      v.addEventListener('ended', () => SFX.music.duck(false));
      media.append(v);
      v.play().catch(() => {});
    } else if (it.type === 'wish') {
      const p = document.createElement('div'); p.className = 'wish-paper';
      const body = document.createElement('div'); const caret = document.createElement('span'); caret.className = 'caret';
      p.append(body, caret);
      if (it.from) p.insertAdjacentHTML('beforeend', `<div class="wish-from">— ${esc(it.from)}</div>`);
      media.append(p);
      const text = it.text; let i = 0;
      const finish = () => { clearInterval(typer); typer = null; body.textContent = text; caret.remove(); };
      if (REDUCED) finish();
      else typer = setInterval(() => { i += 2; body.textContent = text.slice(0, i); if (i >= text.length) finish(); }, 22);
      p.addEventListener('click', finish);
    }
    const browse = (g.kind === 'mem' || g.kind === 'today') && g.ids.length > 1;
    const idx = g.ids.indexOf(it.id);
    $('#viewerMeta').textContent = browse ? `${g.title} · ${idx + 1} of ${g.ids.length}` : (g.kind === 'vault' ? '' : g.title);
    $('#vPrev').hidden = $('#vNext').hidden = !browse;
    markSeen(it);
  }
  // the card grows out of the centre, or out of a vase (from = its rect)
  function showViewer(it, from) {
    viewer.hidden = false;
    renderViewer(it);
    card.getAnimations().forEach((a) => a.cancel());
    let t0 = 'scale(.12)';
    if (from) {
      const cr = card.getBoundingClientRect();
      t0 = `translate(${from.left + from.width / 2 - (cr.left + cr.width / 2)}px,${from.top + from.height / 3 - (cr.top + cr.height / 2)}px) scale(.08)`;
    }
    A(card, [
      { transform: t0, opacity: 0, filter: 'blur(14px) brightness(2.2)' },
      { transform: 'scale(1.04)', opacity: 1, filter: 'blur(0px) brightness(1.15)', offset: 0.65 },
      { transform: 'scale(1)', opacity: 1, filter: 'blur(0px) brightness(1)' },
    ], { duration: from ? 950 : 800, easing: 'cubic-bezier(.2,.9,.3,1)', fill: 'none' });
    $('#vClose').focus({ preventScroll: true });
  }
  async function step(dir) {
    if (state.busy || !state.current) return;
    const g = state.groups[state.current.gid];
    if (g.ids.length < 2 || g.kind === 'vault') return;
    const i = (g.ids.indexOf(state.current.id) + dir + g.ids.length) % g.ids.length;
    state.busy = true;
    SFX.page();
    await done(A(card, [{ transform: 'none', opacity: 1 }, { transform: `translateX(${-dir * 40}px) scale(.96)`, opacity: 0 }], { duration: 200, easing: 'ease-in' }));
    renderViewer(state.items[g.ids[i]]);
    state.lastBtn = null;
    card.getAnimations().forEach((a) => a.cancel());
    await done(A(card, [{ transform: `translateX(${dir * 40}px) scale(.96)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 320, easing: 'cubic-bezier(.2,.9,.3,1)', fill: 'none' }));
    state.busy = false;
  }

  function visibleOrbFor(it) {
    if (state.groups[it.gid].kind !== 'letter' && $('#finale').hidden) {
      const o = Wall.focus(it.id, state.lastBtn);
      if (o) { const r = $('.orb-visual', o).getBoundingClientRect(); if (r.bottom > 0 && r.top < innerHeight) return o; }
    }
    for (const o of $$(`.orb[data-id="${CSS.escape(it.id)}"]`)) {
      if (o.offsetParent === null) continue;
      const r = $('.orb-visual', o).getBoundingClientRect();
      if (r.width && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth) return o;
    }
    return null;
  }

  function finishClose() {
    viewer.hidden = true;
    card.getAnimations().forEach((a) => a.cancel());
    state.current = null;
    $$('.orb.lifted').forEach((o) => o.classList.remove('lifted'));
    stage.hidden = true; lockScroll(false);
    state.busy = false;
  }

  async function closeViewer() {
    if (state.busy || viewer.hidden) return;
    state.busy = true; speed = 1;
    stopMedia();
    const it = state.current;
    if (state.groups[it.gid].kind === 'vault') return closeToVase(it);
    const S = stageSize();
    const fly = makeFly(it, S);
    fly.style.transform = centerT(S);
    const sh = $('.fly-shaker', fly);
    SFX.seal();
    A(card, [{ transform: 'scale(1)', opacity: 1, filter: 'blur(0px)' }, { transform: 'scale(.3)', opacity: 0, filter: 'blur(10px)' }], { duration: 430, easing: 'cubic-bezier(.5,0,.75,0)' });
    FX.converge(innerWidth / 2, innerHeight / 2, [it.pal.c, it.pal.cl, '#fff'], 40, 0.3);
    await wait(180);
    await done(A(sh, [{ transform: 'scale(.2)', opacity: 0 }, { transform: 'scale(1.08)', opacity: 1, offset: 0.7 }, { transform: 'scale(1)', opacity: 1 }], { duration: 480, easing: 'cubic-bezier(.2,.9,.3,1)' }));
    viewer.hidden = true;
    const target = visibleOrbFor(it);
    A(backdrop, [{ opacity: 1 }, { opacity: 0 }], { duration: 650, easing: 'ease-in' });
    if (target) {
      const r = $('.orb-visual', target).getBoundingClientRect();
      const mid = `translate(${((innerWidth - S) / 2 + r.left) / 2}px,${Math.min(r.top, (innerHeight - S) / 2) - innerHeight * 0.06}px) scale(${(1 + r.width / S) / 2})`;
      await done(A(fly, [{ transform: centerT(S) }, { transform: mid, offset: 0.45 }, { transform: rectT(r, S) }], { duration: 700, easing: 'cubic-bezier(.5,0,.2,1)' }));
    } else {
      await done(A(sh, [{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(.3)', opacity: 0 }], { duration: 450, easing: 'ease-in' }));
    }
    fly.remove();
    finishClose();
    if (target) {
      target.classList.remove('settle'); void target.offsetWidth; target.classList.add('settle');
      setTimeout(() => target.classList.remove('settle'), 950);
      const r = target.getBoundingClientRect();
      FX.burst(r.left + r.width / 2, r.top + r.height / 2, [it.pal.c, '#fff'], 14, 0.45);
      SFX.settle();
    }
  }

  /* ==========================================================================
     GOLDEN VASES (friends' wishes)
     ========================================================================== */
  const VASE = 'M36 7 Q50 4 64 7 L63.5 13 Q58 15 58.5 22 Q59 31 72 40 Q90 54 86 84 Q82 108 63 118 Q58.5 122 60.5 128 L67 133 Q50 139 33 133 L39.5 128 Q41.5 122 37 118 Q18 108 14 84 Q10 54 28 40 Q41 31 41.5 22 Q42 15 36.5 13 Z';
  const inVase = (x, y) => x > 9 && x < 91 && y > 8 && y < 134;
  function vaseSVG(it) {
    const dots = [24, 37, 63, 76].map((x) => { const y = 79 + Math.abs(x - 50) * 0.04; return `<path class="orn" d="M${x} ${y - 3.6} L${x + 2.6} ${y} L${x} ${y + 3.6} L${x - 2.6} ${y} Z"/>`; }).join('');
    const motif = it.type === 'video'
      ? '<path class="orn big" d="M50 70 C51.4 75.5 54.5 78.6 60 80 C54.5 81.4 51.4 84.5 50 90 C48.6 84.5 45.5 81.4 40 80 C45.5 78.6 48.6 75.5 50 70 Z"/>'
      : '<path class="orn big" d="M50 89 C50 89 41 83.5 41 77.2 C41 74 43.4 72 46 72 C47.8 72 49.2 73 50 74.6 C50.8 73 52.2 72 54 72 C56.6 72 59 74 59 77.2 C59 83.5 50 89 50 89 Z"/>';
    return `<svg class="vase-svg" viewBox="0 0 100 140" aria-hidden="true">
      <g class="vase-body">
        <path d="${VASE}" fill="url(#vaseGold)"/>
        <g clip-path="url(#vaseClip)">
          <path d="${VASE}" fill="url(#vaseShade)"/>
          <path class="band" d="M8 45 Q50 58 92 45"/><path class="band thin" d="M8 49.5 Q50 62.5 92 49.5"/>
          <path class="band" d="M8 103 Q50 116 92 103"/><path class="band thin" d="M8 107.5 Q50 120.5 92 107.5"/>
          <path class="band thin" d="M30 22 Q50 25 70 22"/>
          ${dots}${motif}
          <ellipse class="hl" cx="31" cy="76" rx="5.5" ry="24"/>
          <ellipse class="hl soft" cx="68" cy="70" rx="3" ry="14"/>
          <rect class="vase-light" x="0" y="0" width="100" height="140" fill="url(#vaseLight)"/>
          <g class="vase-cracks"></g>
        </g>
        <ellipse cx="50" cy="8.4" rx="13.4" ry="2.5" fill="url(#vaseRimIn)"/>
        <path d="${VASE}" fill="none" stroke="#fff4c8" stroke-opacity=".55" stroke-width=".7"/>
      </g>
    </svg>`;
  }

  function renderVases() {
    const m = state.m, g = state.groups.vault;
    if (m.vault && m.vault.title) $('#vaultTitle').textContent = m.vault.title;
    if (m.vault && m.vault.subtitle) $('#vaultLead').textContent = m.vault.subtitle;
    const host = $('#vases'); host.innerHTML = '';
    g.ids.forEach((id, i) => {
      const it = state.items[id];
      const cell = document.createElement('div'); cell.className = 'vase-cell';
      cell.style.setProperty('--delay', (0.15 + i * 0.12).toFixed(2) + 's');
      cell.style.setProperty('--sway', (-Math.random() * 4).toFixed(2) + 's');
      const opened = state.opened.has(it.key);
      cell.innerHTML = `<button type="button" class="vase${opened ? ' opened' : ''}" data-vid="${esc(id)}" aria-label="${opened ? 'Open' : 'Break open'} the wish from ${esc(it.from)}">
          <span class="vase-floor"></span><span class="vase-beam"></span>
          <span class="vase-shaker">${vaseSVG(it)}</span>
        </button>
        <div class="vase-name">${esc(it.from)}</div>
        <div class="vase-taps">${'<i></i>'.repeat(TAPS)}</div>`;
      host.append(cell);
    });
    $('#tabFriends').hidden = !g.ids.length;
    $('#hallNextLabel').textContent = g.ids.length ? 'Next: wishes from your people' : 'Go to the finale';
  }

  function vasePoint(btn, e) {
    const r = $('.vase-svg', btn).getBoundingClientRect();
    let x = 50, y = 80;
    if (e && e.clientX) { x = ((e.clientX - r.left) / r.width) * 100; y = ((e.clientY - r.top) / r.height) * 140; }
    x = clamp(x, 24, 76); y = clamp(y, 32, 116);
    return { x, y, cx: r.left + (x / 100) * r.width, cy: r.top + (y / 140) * r.height, r };
  }

  function tapVase(btn, e) {
    if (state.busy) return;
    const it = state.items[btn.dataset.vid]; if (!it) return;
    SFX.init();
    if (btn.classList.contains('opened')) return reopenVase(btn, it);
    const taps = (btn._taps = (btn._taps || 0) + 1);
    const p = vasePoint(btn, e);
    SFX.vaseTap(taps - 1);
    const sh = $('.vase-shaker', btn);
    const amp = 2 + taps * 1.6;
    sh.getAnimations().forEach((a) => a.cancel());
    sh.animate([0, -1, 0.8, -0.6, 0.35, -0.15, 0].map((k) => ({ transform: `rotate(${(k * amp).toFixed(2)}deg) translateX(${(k * amp * 0.5).toFixed(2)}px)` })), { duration: 380 + taps * 40, easing: 'ease-out' });
    growCracks($('.vase-cracks', btn), 1 + taps, [12 + taps * 7, 22 + taps * 12], p.x, p.y, inVase, 6);
    $('.vase-light', btn).style.opacity = String(Math.min(0.7, taps * 0.14));
    btn.style.setProperty('--heat', (taps / TAPS).toFixed(2));
    $$('.vase-taps i', btn.parentNode).forEach((d, k) => d.classList.toggle('on', k < taps));
    FX.chips(p.cx, p.cy, GOLDS, 5 + taps * 4, 0.8 + taps * 0.15);
    FX.burst(p.cx, p.cy, ['#fff3c4', '#ffd35c', '#fff'], 4 + taps * 3, 0.35 + taps * 0.08);
    if (taps >= TAPS) breakVase(btn, it, p);
  }

  function fallFrames(vx, vy, vr, T, grav) {
    const f = [], n = 16;
    for (let i = 0; i <= n; i++) {
      const k = i / n, t = T * k;
      f.push({ transform: `translate(${(vx * t).toFixed(1)}px,${(vy * t + 0.5 * grav * t * t).toFixed(1)}px) rotate(${(vr * t).toFixed(1)}deg)`, opacity: k < 0.6 ? 1 : Math.max(0, 1 - (k - 0.6) / 0.4) });
    }
    return f;
  }

  async function breakVase(btn, it, p) {
    state.busy = true;
    const sh = $('.vase-shaker', btn), svg = $('.vase-svg', btn);
    // one last, violent shake while light floods the cracks
    SFX.shake(2);
    $('.vase-light', btn).animate([{ opacity: 0.6 }, { opacity: 1 }], { duration: 420, fill: 'forwards' });
    await sh.animate(shakeFrames(3.5, 5), { duration: 420, easing: 'linear' }).finished.catch(() => {});
    const r = svg.getBoundingClientRect();
    SFX.vaseBreak();
    // shatter into ~20 golden pieces that fly up and fall with gravity
    const holder = document.createElement('div');
    holder.className = 'vshards';
    holder.style.cssText = `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px`;
    const cx = p.x, cy = (p.y / 140) * 100;
    const K = 10, w = Array.from({ length: K }, () => rand(0.7, 1.3)), tot = w.reduce((a, b) => a + b);
    const a = [rand(0, Math.PI * 2)]; w.forEach((wi, i) => a.push(a[i] + (wi / tot) * Math.PI * 2));
    const rIn = a.map(() => rand(20, 34)); rIn[K] = rIn[0];
    const P = (ang, rad) => [cx + Math.cos(ang) * rad, cy + Math.sin(ang) * rad * 1.1];
    const fmt = (pt) => `${pt[0].toFixed(1)}% ${pt[1].toFixed(1)}%`;
    const pieces = [];
    for (let i = 0; i < K; i++) {
      const a0 = a[i], a1 = a[i + 1], am = (a0 + a1) / 2, rm = rand(20, 34);
      pieces.push({ poly: [[cx, cy], P(a0, rIn[i]), P(am, rm), P(a1, rIn[i + 1])], am, rr: 14 });
      pieces.push({ poly: [P(a0, rIn[i]), P(a0, 150), P(am, 150), P(a1, 150), P(a1, rIn[i + 1]), P(am, rm)], am, rr: 48 });
    }
    const sx = r.width / 100, sy = r.height / 100;
    for (const pc of pieces) {
      const d = document.createElement('div'); d.className = 'vshard';
      d.append(svg.cloneNode(true));
      d.style.clipPath = `polygon(${pc.poly.map(fmt).join(', ')})`;
      const [ox, oy] = P(pc.am, pc.rr);
      d.style.transformOrigin = `${clamp(ox, 0, 100).toFixed(1)}% ${clamp(oy, 0, 100).toFixed(1)}%`;
      holder.append(d);
      const sp = rand(90, 300) * (pc.rr > 20 ? 1.25 : 0.8);
      const vx = Math.cos(pc.am) * sp * sx * 0.9, vy = Math.sin(pc.am) * sp * sy * 0.9 - rand(160, 340);
      d.animate(fallFrames(vx, vy, rand(-420, 420), rand(1.1, 1.6), 1500), { duration: rand(1100, 1600), easing: 'linear', fill: 'forwards' });
    }
    document.body.append(holder);
    setTimeout(() => holder.remove(), 1800);
    btn.classList.add('broken');
    // light
    const ccx = r.left + r.width / 2, ccy = r.top + r.height * 0.55;
    const fl = document.createElement('div'); fl.className = 'vflash';
    fl.style.left = ccx + 'px'; fl.style.top = ccy + 'px';
    document.body.append(fl);
    fl.animate([{ transform: 'translate(-50%,-50%) scale(.2)', opacity: 1 }, { transform: 'translate(-50%,-50%) scale(2.6)', opacity: 0 }], { duration: 900, easing: 'cubic-bezier(.2,.8,.3,1)' }).finished.then(() => fl.remove());
    FX.burst(ccx, ccy, ['#fff3c4', '#ffd35c', '#ffb347', '#fff'], 120, 1.3);
    FX.chips(ccx, ccy, GOLDS, 40, 1.6);
    FX.ring(ccx, ccy, ['#ffe08a', '#fff'], 36, 8);
    state.opened.add(it.key); saveSet('altik.opened', state.opened);
    setTimeout(() => { btn.classList.remove('broken'); btn.classList.add('opened'); btn.setAttribute('aria-label', 'Open the wish from ' + it.from); }, 650);
    await sleep(420);
    openStage();
    showViewer(it, r);
    await sleep(300);
    state.busy = false;
  }

  async function reopenVase(btn, it) {
    state.busy = true;
    const r = $('.vase-svg', btn).getBoundingClientRect();
    SFX.reveal();
    FX.burst(r.left + r.width / 2, r.top + r.height * 0.5, ['#fff3c4', '#ffd35c', '#fff'], 50, 0.9);
    openStage();
    showViewer(it, r);
    await sleep(500);
    state.busy = false;
  }

  async function closeToVase(it) {
    const btn = $(`.vase[data-vid="${CSS.escape(it.id)}"]`);
    SFX.seal();
    const anims = [A(backdrop, [{ opacity: 1 }, { opacity: 0 }], { duration: 650, easing: 'ease-in' })];
    if (btn) {
      const r = $('.vase-svg', btn).getBoundingClientRect(), cr = card.getBoundingClientRect();
      const dx = r.left + r.width / 2 - (cr.left + cr.width / 2), dy = r.top + r.height * 0.4 - (cr.top + cr.height / 2);
      anims.push(A(card, [{ transform: 'none', opacity: 1, filter: 'blur(0px)' }, { transform: `translate(${dx}px,${dy}px) scale(.06)`, opacity: 0, filter: 'blur(8px) brightness(2)' }], { duration: 650, easing: 'cubic-bezier(.5,0,.3,1)' }));
      setTimeout(() => FX.converge(r.left + r.width / 2, r.top + r.height * 0.45, GOLDS, 30, 0.12), 350);
    } else {
      anims.push(A(card, [{ opacity: 1 }, { opacity: 0, transform: 'scale(.9)' }], { duration: 400 }));
    }
    await Promise.all(anims.map(done));
    finishClose();
    if (btn) { btn.classList.remove('settle'); void btn.offsetWidth; btn.classList.add('settle'); SFX.settle(); }
  }

  /* ---------------- global input ---------------- */
  document.addEventListener('click', (e) => {
    const vase = e.target.closest('.vase');
    if (vase) { e.preventDefault(); tapVase(vase, e); return; }
    const orb = e.target.closest('.orb');
    if (orb && orb.dataset.id && !orb.closest('.stage')) { e.preventDefault(); openOrb(orb); }
  });
  let lastMove = 0, lastHover = 0;
  addEventListener('mousemove', () => { lastMove = performance.now(); }, { passive: true });
  document.addEventListener('pointerover', (e) => {
    if (e.pointerType !== 'mouse') return;
    const now = performance.now();
    if (now - lastMove > 80 || now - lastHover < 120) return;
    const orb = e.target.closest('.orb');
    if (orb && !orb.contains(e.relatedTarget) && !state.busy && stage.hidden) { lastHover = now; SFX.hover((Math.random() * 6) | 0); }
  });
  stage.addEventListener('click', (e) => {
    if (state.busy) { fastForward(); return; }
    if (!viewer.hidden && (e.target === viewer || e.target === backdrop)) closeViewer();
  });
  $('#vClose').addEventListener('click', (e) => { e.stopPropagation(); closeViewer(); });
  $('#vPrev').addEventListener('click', (e) => { e.stopPropagation(); step(-1); });
  $('#vNext').addEventListener('click', (e) => { e.stopPropagation(); step(1); });
  addEventListener('keydown', (e) => {
    if (!stage.hidden && !viewer.hidden) {
      if (e.key === 'Escape') closeViewer();
      else if (e.key === 'ArrowRight') step(1);
      else if (e.key === 'ArrowLeft') step(-1);
    } else if (stage.hidden && state.view === 'hall' && (e.key === 'ArrowRight' || e.key === 'ArrowLeft') && !e.target.closest('input')) {
      Wall.turn(e.key === 'ArrowRight' ? -1 : 1);
    } else if (e.key === 'Escape' && state.view === 'finale' && finale.classList.contains('revealed')) history.back();
  });
  // swipe in viewer
  let tx = null, ty = 0;
  viewer.addEventListener('touchstart', (e) => { if (e.target.closest('video')) { tx = null; return; } tx = e.touches[0].clientX; ty = e.touches[0].clientY; }, { passive: true });
  viewer.addEventListener('touchend', (e) => {
    if (tx == null) return;
    const dx = e.changedTouches[0].clientX - tx, dy = e.changedTouches[0].clientY - ty; tx = null;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.3) step(dx < 0 ? 1 : -1);
  });

  /* ---------------- sound toggle ---------------- */
  function syncSoundBtn() { $('#soundBtn use').setAttribute('href', SFX.on ? '#i-sound' : '#i-mute'); }
  $('#soundBtn').addEventListener('click', () => { SFX.init(); SFX.setOn(!SFX.on); syncSoundBtn(); if (SFX.on) { SFX.music.start(); SFX.click(); } });

  /* ==========================================================================
     PAGES: hall → friends → finale (with browser back support)
     ========================================================================== */
  const finale = $('#finale');
  let pageBusy = false;
  async function go(view, { push = true } = {}) {
    if (view === state.view || pageBusy || state.busy) return;
    if (view === 'friends' && !hasVault()) view = 'finale';
    if (push) history.pushState({ v: view }, '', view === 'hall' ? location.pathname : '#' + view);
    if (view === 'finale') { state.view = 'finale'; Wall.hide(); runFinale(); return; }
    pageBusy = true;
    const prev = state.view;
    if (prev === 'finale') await closeFinale();
    const cur = $('#hall').hidden ? $('#friends') : $('#hall');
    const next = $('#' + view);
    if (cur !== next && !cur.hidden && prev !== 'intro') {
      SFX.swell(0.9);
      await cur.animate([{ opacity: 1, transform: 'none', filter: 'blur(0px)' }, { opacity: 0, transform: 'translateY(-18px) scale(.985)', filter: 'blur(8px)' }], { duration: 420, easing: 'ease-in' }).finished.catch(() => {});
      cur.hidden = true;
    }
    $('#hall').hidden = view !== 'hall'; $('#friends').hidden = view !== 'friends';
    scrollTo(0, 0);
    state.view = view;
    $$('[data-go]').forEach((b) => b.classList.toggle('active', b.dataset.go === view));
    next.animate([{ opacity: 0, transform: 'translateY(22px)', filter: 'blur(8px)' }, { opacity: 1, transform: 'none', filter: 'blur(0px)' }], { duration: 750, easing: 'cubic-bezier(.2,.8,.2,1)' });
    if (view === 'hall') Wall.show(); else Wall.hide();
    if (view === 'friends') {
      next.classList.remove('in'); void next.offsetWidth; next.classList.add('in');
      $$('.vase-cell', next).forEach((_, i) => setTimeout(() => SFX.appear(i + 2), 350 + i * 120));
    }
    pageBusy = false;
  }
  addEventListener('popstate', (e) => {
    if (state.view === 'intro') return;
    if (!stage.hidden && !state.busy) closeViewer();
    const v = (e.state && e.state.v) || (location.hash.slice(1) || 'hall');
    go(['hall', 'friends', 'finale'].includes(v) ? v : 'hall', { push: false });
  });
  $$('[data-go]').forEach((b) => b.addEventListener('click', () => { SFX.click(); go(b.dataset.go); }));
  $('#hallNext').addEventListener('click', () => { SFX.click(); go('friends'); });
  $$('[data-finale]').forEach((b) => b.addEventListener('click', () => { SFX.click(); go('finale'); }));

  /* ==========================================================================
     INTRO
     ========================================================================== */
  async function enter() {
    SFX.init(); SFX.music.start(); SFX.enter();
    const b = $('#enterBtn').getBoundingClientRect();
    FX.burst(b.left + b.width / 2, b.top + b.height / 2, ['#ffc93c', '#ff9fd0', '#c3a2ff', '#7fd6ff', '#fff'], 90, 1.1);
    Helix.whirl(1000);
    $('#intro').classList.add('leaving');
    await sleep(850);
    $('#intro').hidden = true;
    document.body.classList.add('entered');
    history.replaceState({ v: 'hall' }, '', location.pathname);
    lastPeek = performance.now() - 23000; // first glimpse ~7 s after arriving
    await go('hall', { push: false });
    if (!countable().length) toast('The shelves are still empty: add photos to content/memories ✨', 8000);
  }

  /* ==========================================================================
     FINALE — a new core memory is created
     ========================================================================== */
  let run = null, finaleFrom = 'friends';
  function buildFinaleStatic() {
    const name = state.m.name || 'Altik', age = state.m.age || 23;
    $('#finaleTitle').innerHTML = `<span class="ft-line" style="--d:0s">Happy Birthday,</span><span class="ft-line name" style="--d:.9s">${esc(name)}</span>`;
    $('#finaleSub').textContent = `${age} · a new core memory, made today`;
    $('#dedication').textContent = state.m.dedication || '';
    $('#letterBtn').hidden = !state.groups.letter;
  }

  function renderCore() {
    const g = state.groups.today;
    const slot = $('#coreSlot'); slot.innerHTML = '';
    const latest = g.ids.length ? state.items[g.ids[g.ids.length - 1]] : null;
    const it = latest || { id: '', pal: palette(GOLD), type: 'core' };
    const b = orbEl(it, { lazy: false });
    b.id = 'coreOrb';
    if (!latest) { b.removeAttribute('data-id'); b.setAttribute('aria-label', 'Fill this memory with a moment from today'); }
    slot.append(b);
    $('#coreNote').innerHTML = latest
      ? 'Your new core memory is glowing. ✨<br>Add more moments from today whenever you like, and tap the sphere to see them.'
      : 'This sphere is still empty, because today is still being lived.<br>Whenever a moment feels worth keeping, put it inside. ✨';
    const host = $('#todayOrbs'); host.innerHTML = '';
    if (g.ids.length > 1) g.ids.forEach((id) => { const s = document.createElement('div'); s.className = 't-slot'; s.append(orbEl(state.items[id], { lazy: false })); host.append(s); });
  }
  $('#coreSlot').addEventListener('click', (e) => { if (!e.target.closest('.orb[data-id]') && finale.classList.contains('revealed')) $('#fileInput').click(); });

  function say(text, show = true) { const w = $('#whisper'); if (show) w.textContent = text; w.classList.toggle('show', show); }

  async function runFinale() {
    SFX.init();
    finaleFrom = $('#hall').hidden ? 'friends' : 'hall';
    const token = (run = { skip: false });
    const fwait = (ms) => new Promise((r) => { const t = setTimeout(r, ms); token.wake = () => { clearTimeout(t); r(); }; });
    const alive = () => run === token && !token.skip;

    renderCore();
    finale.hidden = false; finale.scrollTop = 0;
    finale.classList.remove('lit', 'revealed', 'forming');
    document.body.classList.add('in-finale'); lockScroll(true);
    $$('#finale *').forEach((el) => el.getAnimations && el.getAnimations().forEach((a) => a.cancel()));
    const wrap = $('#coreWrap'), orb = $('#coreOrb');
    wrap.style.opacity = '0';
    SFX.music.toFinale();
    finale.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 1000 });
    SFX.rumble(2.2);

    await fwait(900); if (!alive()) return;
    say('Twenty-three years of memories…');
    await fwait(2600); if (!alive()) return;

    // memories stream in from everywhere and gather into a tiny spark
    say('…and today, a new one is being made.');
    const box = () => wrap.getBoundingClientRect();
    wrap.style.opacity = '1';
    finale.classList.add('forming');
    SFX.form(3.4);
    const grow = wrap.animate([
      { transform: 'scale(.03)', filter: 'brightness(3) blur(2px)' },
      { transform: 'scale(.32)', filter: 'brightness(1.8) blur(0px)' },
    ], { duration: 3400, easing: 'cubic-bezier(.4,0,.6,1)', fill: 'forwards' });
    for (let k = 0; k < 9 && alive(); k++) {
      const r = box();
      FX.converge(r.left + r.width / 2, r.top + r.height / 2, [...ICE, GOLD, '#fff'], 44, 0.7);
      await fwait(380);
    }
    await grow.finished.catch(() => {}); if (!alive()) return;
    say('', false);

    // it takes shape
    finale.classList.add('lit');
    SFX.swell(1.6); SFX.sparkle(6);
    $('.orb-swirl', orb).animate([{ transform: 'rotate(0)' }, { transform: 'rotate(900deg)' }], { duration: 1800, easing: 'cubic-bezier(.3,0,.2,1)' });
    await wrap.animate([
      { transform: 'scale(.32)', filter: 'brightness(1.8)' },
      { transform: 'scale(1.12)', filter: 'brightness(1.4)', offset: 0.6 },
      { transform: 'scale(.97)', filter: 'brightness(1.1)', offset: 0.8 },
      { transform: 'scale(1)', filter: 'brightness(1)' },
    ], { duration: 1500, easing: 'cubic-bezier(.3,.8,.3,1)', fill: 'forwards' }).finished.catch(() => {});
    if (!alive()) return;
    { const r = box(); FX.ring(r.left + r.width / 2, r.top + r.height / 2, ['#ffc93c', '#fff1b8'], 36, 6); }
    await fwait(500); if (!alive()) return;

    // heartbeat ×3
    for (let k = 0; k < 3; k++) {
      SFX.heartbeat(k);
      orb.animate([{ transform: 'scale(1)', filter: 'brightness(1)' }, { transform: `scale(${1.07 + k * 0.03})`, filter: `brightness(${1.3 + k * 0.25})` }, { transform: 'scale(1)', filter: 'brightness(1)' }], { duration: 420, easing: 'ease-out' });
      const r = orb.getBoundingClientRect();
      FX.ring(r.left + r.width / 2, r.top + r.height / 2, ['#ffc93c', '#fff1b8'], 24 + k * 10, 4 + k * 2);
      await fwait(720); if (!alive()) return;
    }
    reveal(true);
  }

  function reveal(celebrate) {
    if (run) run.skip = true;
    const wrap = $('#coreWrap');
    wrap.getAnimations().forEach((a) => a.cancel());
    wrap.style.opacity = '1';
    say('', false);
    finale.classList.remove('forming');
    finale.classList.add('lit', 'revealed');
    if (celebrate) {
      const r = $('#coreOrb').getBoundingClientRect();
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      SFX.fanfare();
      const f = document.createElement('div'); f.className = 'flash'; paint(f, palette(GOLD)); finale.append(f);
      f.animate([{ opacity: 0 }, { opacity: 1, offset: 0.15 }, { opacity: 0 }], { duration: 1300 }).finished.then(() => f.remove());
      FX.burst(x, y, ['#ffc93c', '#fff1b8', '#fff'], 120, 1.5);
      FX.confetti(x, y, 150);
      setTimeout(() => { FX.confetti(innerWidth * 0.15, innerHeight, 70); FX.confetti(innerWidth * 0.85, innerHeight, 70); }, 500);
      $('#coreOrb').animate([{ transform: 'scale(1.3)', filter: 'brightness(2.5)' }, { transform: 'scale(1)', filter: 'brightness(1)' }], { duration: 1200, easing: 'cubic-bezier(.2,1.4,.4,1)' });
    }
  }

  function skipFinale() {
    if (!run || finale.classList.contains('revealed')) return;
    run.skip = true; if (run.wake) run.wake();
    $$('#finale *').forEach((el) => el.getAnimations && el.getAnimations().forEach((a) => a.cancel()));
    reveal(true);
  }
  async function closeFinale() {
    if (run) { run.skip = true; if (run.wake) run.wake(); }
    run = null;
    SFX.music.toHall();
    await finale.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 600, easing: 'ease-in' }).finished.catch(() => {});
    finale.hidden = true;
    document.body.classList.remove('in-finale'); lockScroll(false);
  }

  $('#skipBtn').addEventListener('click', skipFinale);
  $('#backBtn').addEventListener('click', () => { SFX.click(); go('hall'); });
  $('#replayBtn').addEventListener('click', () => { SFX.click(); runFinale(); });
  $('#letterBtn').addEventListener('click', () => {
    const g = state.groups.letter; if (!g) return;
    const fake = $('#letterBtn');
    // the letter opens like a sphere, cracking open from the button
    const tmp = orbEl(state.items[g.ids[0]], { lazy: false });
    const r = fake.getBoundingClientRect();
    tmp.style.cssText = `position:fixed;left:${r.left + r.width / 2 - 30}px;top:${r.top - 10}px;width:60px;height:60px;visibility:hidden;z-index:1`;
    document.body.append(tmp);
    openOrb(tmp).then(() => tmp.remove());
  });

  /* ---------------- uploads (Altik's memories of today) ---------------- */
  async function uploadOne(file, caption, onProgress) {
    onProgress(0.3);
    await Today.add(file, caption);
    onProgress(1);
  }
  function setRing(p) { $('#coreRing').style.strokeDashoffset = String(1 - p); }
  $('#fileInput').addEventListener('change', async (e) => {
    const files = [...e.target.files]; e.target.value = '';
    if (!files.length) return;
    const st = $('#uploadStatus'), btn = $('.upload-btn');
    const caption = $('#capInput').value.trim();
    btn.classList.add('busy'); st.classList.remove('err');
    let okCount = 0;
    for (let i = 0; i < files.length; i++) {
      try {
        await uploadOne(files[i], caption, (p) => {
          setRing((i + p) / files.length);
          st.textContent = `Placing memory ${files.length > 1 ? `${i + 1} of ${files.length} ` : ''}inside the sphere… ${Math.round(p * 100)}%`;
        });
        okCount++;
      } catch (err) {
        st.classList.add('err'); st.textContent = `Couldn't save "${files[i].name}": ${(err && err.message) || 'not enough space on this device'}`;
      }
    }
    setRing(0); btn.classList.remove('busy');
    if (!okCount) return;
    $('#capInput').value = '';
    await loadManifest(); buildData();
    renderCore(); Wall.build(wallIds()); renderVases(); updateProgress(false);
    const r = $('#coreOrb').getBoundingClientRect();
    FX.burst(r.left + r.width / 2, r.top + r.height / 2, ['#ffc93c', '#fff1b8', '#fff'], 90, 1.1);
    FX.ring(r.left + r.width / 2, r.top + r.height / 2, ['#ffc93c', '#fff'], 40, 7);
    SFX.success(); SFX.sparkle(8);
    $('#coreOrb').classList.add('settle'); setTimeout(() => $('#coreOrb') && $('#coreOrb').classList.remove('settle'), 950);
    if (!st.classList.contains('err')) st.textContent = okCount > 1 ? `✨ ${okCount} moments are now part of your core memory, and on the memory wall.` : '✨ Saved in your core memory, and on the memory wall.';
  });

  /* ==========================================================================
     BOOT
     ========================================================================== */
  async function boot() {
    Sky.start(); FX.init(); Helix.start(); syncSoundBtn();
    try {
      await loadManifest();
    } catch (e) {
      console.error(e);
      state.m = { name: 'Altik', age: 23, shelves: [], wishes: [], videos: [], music: [], uploads: [] };
    }
    buildData();
    SFX.music.setTracks(state.m.music || []);
    $('#hall').hidden = false; // measure while hidden behind the intro
    Wall.build(wallIds());
    $('#hall').hidden = true;
    renderVases();
    buildFinaleStatic();
    updateProgress(false);
    $('#enterBtn').addEventListener('click', enter, { once: true });
  }
  boot();
})();

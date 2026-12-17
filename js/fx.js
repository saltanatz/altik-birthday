/* Canvas effects: starry sky, particle bursts / confetti, and the DNA helix of memory orbs. */
(() => {
  'use strict';
  const rand = (a, b) => a + Math.random() * (b - a);
  const DPR = Math.min(window.devicePixelRatio || 1, 2);
  const MOBILE = Math.min(innerWidth, innerHeight) < 600;
  const PALETTE = ['#ffc93c', '#b48cff', '#ff7eb6', '#5aa9ff', '#ff6b4a', '#3ddc84', '#2fe0d0'];

  function hexRgb(h) {
    const m = /rgba?\(([^)]+)\)/.exec(h);
    if (m) return m[1].split(',').slice(0, 3).map((v) => parseInt(v, 10));
    h = h.replace('#', '');
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    const n = parseInt(h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const spriteCache = {};
  // soft glowing dot sprite
  function glow(color, core = true) {
    const key = color + core;
    if (spriteCache[key]) return spriteCache[key];
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d');
    const [r, gg, b] = hexRgb(color);
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    if (core) grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(core ? 0.18 : 0, `rgba(${r},${gg},${b},0.9)`);
    grd.addColorStop(0.45, `rgba(${r},${gg},${b},0.28)`);
    grd.addColorStop(1, `rgba(${r},${gg},${b},0)`);
    g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
    return (spriteCache[key] = c);
  }
  // little glass memory-sphere sprite (for confetti + helix)
  function sphere(color) {
    const key = 'sph' + color;
    if (spriteCache[key]) return spriteCache[key];
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d');
    const [r, gg, b] = hexRgb(color);
    const light = `rgb(${Math.min(255, r + 110)},${Math.min(255, gg + 110)},${Math.min(255, b + 110)})`;
    let grd = g.createRadialGradient(32, 36, 2, 32, 32, 30);
    grd.addColorStop(0, light); grd.addColorStop(0.55, color); grd.addColorStop(1, `rgb(${r * 0.45 | 0},${gg * 0.35 | 0},${b * 0.55 | 0})`);
    g.fillStyle = grd; g.beginPath(); g.arc(32, 32, 28, 0, Math.PI * 2); g.fill();
    grd = g.createRadialGradient(23, 20, 0, 23, 20, 12);
    grd.addColorStop(0, 'rgba(255,255,255,.95)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.beginPath(); g.arc(32, 32, 28, 0, Math.PI * 2); g.fill();
    return (spriteCache[key] = c);
  }

  function fitCanvas(cv) {
    const w = cv.clientWidth, h = cv.clientHeight;
    cv.width = Math.round(w * DPR); cv.height = Math.round(h * DPR);
    cv.getContext('2d').setTransform(DPR, 0, 0, DPR, 0, 0);
    return [w, h];
  }

  /* ---------------- Sky: twinkling sparkles + drifting bokeh ---------------- */
  const Sky = {
    start() {
      const cv = document.getElementById('sky');
      const g = cv.getContext('2d');
      let W, H, stars = [], bokeh = [];
      const build = () => {
        [W, H] = fitCanvas(cv);
        const n = MOBILE ? 70 : 150;
        stars = Array.from({ length: n }, () => ({
          x: Math.random() * W, y: Math.random() * H, r: rand(0.4, 1.7), p: Math.random() * 6.28, s: rand(0.6, 2.2),
          vy: rand(-0.12, -0.02), c: Math.random() < 0.25 ? PALETTE[(Math.random() * PALETTE.length) | 0] : '#fff6e0',
          cross: Math.random() < 0.12,
        }));
        bokeh = Array.from({ length: MOBILE ? 9 : 16 }, () => ({
          x: Math.random() * W, y: Math.random() * H, r: rand(40, 140), a: rand(0.05, 0.13),
          vx: rand(-0.08, 0.08), vy: rand(-0.1, 0.03), c: PALETTE[(Math.random() * PALETTE.length) | 0], p: Math.random() * 6.28,
        }));
      };
      build();
      let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(build, 200); });
      const loop = (t) => {
        requestAnimationFrame(loop);
        if (document.hidden) return;
        g.clearRect(0, 0, W, H);
        g.globalCompositeOperation = 'lighter';
        for (const b of bokeh) {
          b.x += b.vx; b.y += b.vy;
          if (b.y < -b.r) b.y = H + b.r; if (b.x < -b.r) b.x = W + b.r; if (b.x > W + b.r) b.x = -b.r;
          g.globalAlpha = b.a * (0.75 + 0.25 * Math.sin(t / 2400 + b.p));
          g.drawImage(glow(b.c, false), b.x - b.r, b.y - b.r, b.r * 2, b.r * 2);
        }
        for (const s of stars) {
          s.y += s.vy; if (s.y < -4) { s.y = H + 4; s.x = Math.random() * W; }
          const a = 0.35 + 0.65 * Math.pow(Math.max(0, Math.sin(t / 1000 * s.s + s.p)), 3);
          g.globalAlpha = a;
          const R = s.r * 5;
          g.drawImage(glow(s.c), s.x - R, s.y - R, R * 2, R * 2);
          if (s.cross && a > 0.6) {
            g.strokeStyle = 'rgba(255,255,255,' + (a - 0.5) + ')'; g.lineWidth = 0.7;
            g.beginPath(); g.moveTo(s.x - R * 1.6, s.y); g.lineTo(s.x + R * 1.6, s.y); g.moveTo(s.x, s.y - R * 1.6); g.lineTo(s.x, s.y + R * 1.6); g.stroke();
          }
        }
        g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
      };
      requestAnimationFrame(loop);
    },
  };

  /* ---------------- FX: particle bursts, confetti, converge ---------------- */
  const FX = (() => {
    let cv, g, W, H, parts = [], running = false;
    const init = () => {
      cv = document.getElementById('fx'); g = cv.getContext('2d');
      [W, H] = fitCanvas(cv);
      addEventListener('resize', () => { [W, H] = fitCanvas(cv); });
    };
    const kick = () => { if (!running) { running = true; requestAnimationFrame(step); } };
    let last = 0;
    function step(t) {
      const dt = Math.min(2.5, last ? (t - last) / 16.67 : 1); last = t;
      g.clearRect(0, 0, W, H);
      for (let i = parts.length - 1; i >= 0; i--) {
        const p = parts[i];
        p.life -= dt;
        if (p.life <= 0) { parts.splice(i, 1); continue; }
        if (p.tx != null) { // converge toward target
          const dx = p.tx - p.x, dy = p.ty - p.y, d = Math.hypot(dx, dy) || 1;
          p.vx += (dx / d) * p.acc * dt; p.vy += (dy / d) * p.acc * dt;
          p.vx *= 0.94; p.vy *= 0.94;
          if (d < 8) p.life = 0;
        } else {
          p.vy += p.grav * dt; p.vx *= Math.pow(p.drag, dt); p.vy *= Math.pow(p.drag, dt);
        }
        p.x += p.vx * dt; p.y += p.vy * dt;
        const k = p.life / p.max;
        const a = Math.min(1, k * 1.6) * (p.twinkle ? 0.55 + 0.45 * Math.sin(t / 60 + p.ph) : 1);
        g.globalAlpha = a;
        if (p.kind === 'chip') { // golden flake from a breaking vase
          g.globalCompositeOperation = 'source-over';
          p.rot += p.vr * dt;
          g.save(); g.translate(p.x, p.y); g.rotate(p.rot); g.scale(1, Math.cos(p.rot * 1.7));
          g.fillStyle = p.c; g.beginPath();
          g.moveTo(-p.size, -p.size * 0.6); g.lineTo(p.size * 0.9, -p.size * 0.8); g.lineTo(p.size * 0.6, p.size * 0.7); g.lineTo(-p.size * 0.7, p.size * 0.5);
          g.fill(); g.restore();
        } else if (p.kind === 'orb') {
          g.globalCompositeOperation = 'source-over';
          const s = p.size;
          g.drawImage(sphere(p.c), p.x - s, p.y - s, s * 2, s * 2);
        } else if (p.kind === 'star') {
          g.globalCompositeOperation = 'lighter';
          const s = p.size * (0.6 + 0.4 * k);
          g.fillStyle = '#fff';
          g.beginPath();
          g.moveTo(p.x, p.y - s * 2.2); g.quadraticCurveTo(p.x, p.y, p.x + s * 2.2, p.y);
          g.quadraticCurveTo(p.x, p.y, p.x, p.y + s * 2.2); g.quadraticCurveTo(p.x, p.y, p.x - s * 2.2, p.y);
          g.quadraticCurveTo(p.x, p.y, p.x, p.y - s * 2.2); g.fill();
          g.drawImage(glow(p.c), p.x - s * 2, p.y - s * 2, s * 4, s * 4);
        } else {
          g.globalCompositeOperation = 'lighter';
          const s = p.size * (0.4 + 0.6 * k) * 3;
          g.drawImage(glow(p.c), p.x - s, p.y - s, s * 2, s * 2);
        }
      }
      g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
      if (parts.length) requestAnimationFrame(step); else { running = false; last = 0; }
    }
    const col = (cs) => (Array.isArray(cs) ? cs[(Math.random() * cs.length) | 0] : cs);
    const cap = () => parts.length > (MOBILE ? 700 : 1400);

    return {
      init,
      burst(x, y, colors, n = 60, power = 1) {
        for (let i = 0; i < n && !cap(); i++) {
          const a = Math.random() * Math.PI * 2, sp = rand(1.5, 9) * power;
          const life = rand(35, 80);
          parts.push({ kind: Math.random() < 0.18 ? 'star' : 'spark', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 1, grav: 0.06, drag: 0.95, size: rand(1.5, 4), c: col(colors), life, max: life, twinkle: Math.random() < 0.5, ph: Math.random() * 6 });
        }
        kick();
      },
      ring(x, y, colors, n = 36, radius = 6) {
        for (let i = 0; i < n && !cap(); i++) {
          const a = (i / n) * Math.PI * 2, life = rand(30, 45);
          parts.push({ kind: 'spark', x, y, vx: Math.cos(a) * radius, vy: Math.sin(a) * radius, grav: 0, drag: 0.92, size: rand(2, 3.2), c: col(colors), life, max: life });
        }
        kick();
      },
      confetti(x, y, n = 140, colors = PALETTE) {
        for (let i = 0; i < n && !cap(); i++) {
          const a = rand(-Math.PI * 0.95, -Math.PI * 0.05), sp = rand(5, 17);
          const life = rand(110, 200);
          const isOrb = Math.random() < 0.55;
          parts.push({ kind: isOrb ? 'orb' : (Math.random() < 0.3 ? 'star' : 'spark'), x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, grav: 0.18, drag: 0.975, size: isOrb ? rand(4, 10) : rand(2, 4), c: col(colors), life, max: life, twinkle: !isOrb, ph: Math.random() * 6 });
        }
        kick();
      },
      converge(x, y, colors, n = 120, spread = 0.55) {
        const R = Math.max(W, H) * spread;
        for (let i = 0; i < n && !cap(); i++) {
          const a = Math.random() * Math.PI * 2, r = rand(R * 0.4, R), life = rand(60, 120);
          parts.push({ kind: Math.random() < 0.15 ? 'star' : 'spark', x: x + Math.cos(a) * r, y: y + Math.sin(a) * r, vx: Math.cos(a + 1.4) * rand(1, 3), vy: Math.sin(a + 1.4) * rand(1, 3), tx: x, ty: y, acc: rand(0.25, 0.55), size: rand(1.5, 3.5), c: col(colors), life, max: life });
        }
        kick();
      },
      chips(x, y, colors, n = 14, power = 1) {
        for (let i = 0; i < n && !cap(); i++) {
          const a = rand(-Math.PI * 0.95, -Math.PI * 0.05), sp = rand(1.5, 6.5) * power, life = rand(45, 85);
          parts.push({ kind: 'chip', x: x + rand(-4, 4), y: y + rand(-4, 4), vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, grav: 0.32, drag: 0.985, size: rand(1.6, 4) * Math.min(1.6, power), c: col(colors), life, max: life, rot: rand(0, 6.28), vr: rand(-0.35, 0.35) });
        }
        kick();
      },
      trail(x, y, colors, n = 3) {
        for (let i = 0; i < n && !cap(); i++) {
          const life = rand(25, 50);
          parts.push({ kind: 'spark', x: x + rand(-6, 6), y: y + rand(-6, 6), vx: rand(-0.6, 0.6), vy: rand(-1.4, -0.2), grav: 0.02, drag: 0.97, size: rand(1.5, 3), c: col(colors), life, max: life, twinkle: true, ph: Math.random() * 6 });
        }
        kick();
      },
    };
  })();

  /* ---------------- Helix: DNA double helix made of memory orbs (intro) ---------------- */
  const Helix = (() => {
    let cv, g, W, H, raf, t0 = performance.now(), speed = 1, angle = 0, alive = false, fade = 1;
    const N = 26;
    function frame(t) {
      if (!alive) return;
      raf = requestAnimationFrame(frame);
      const dt = Math.min(50, t - t0); t0 = t;
      angle += dt * 0.0006 * speed;
      g.clearRect(0, 0, W, H);
      const cx = W / 2, top = H * 0.06, span = H * 0.88;
      const R = Math.min(W * 0.32, 190);
      const pts = [];
      for (let i = 0; i < N; i++) {
        const y = top + (i / (N - 1)) * span;
        const a = i * 0.42 + angle;
        for (let s = 0; s < 2; s++) {
          const aa = a + s * Math.PI;
          pts.push({ i, s, x: cx + Math.cos(aa) * R, y, z: Math.sin(aa), c: PALETTE[(i + s * 3) % PALETTE.length] });
        }
      }
      // rungs
      g.globalCompositeOperation = 'lighter';
      for (let i = 0; i < N; i++) {
        const a = pts[i * 2], b = pts[i * 2 + 1];
        g.globalAlpha = 0.13 * fade;
        g.strokeStyle = '#c9a7ff'; g.lineWidth = 1.2;
        g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
      }
      pts.sort((p, q) => p.z - q.z);
      for (const p of pts) {
        const depth = (p.z + 1) / 2;
        const r = (MOBILE ? 7 : 9) * (0.55 + 0.75 * depth);
        g.globalAlpha = (0.25 + 0.75 * depth) * fade;
        g.globalCompositeOperation = 'lighter';
        g.drawImage(glow(p.c, false), p.x - r * 3, p.y - r * 3, r * 6, r * 6);
        g.globalCompositeOperation = 'source-over';
        g.drawImage(sphere(p.c), p.x - r, p.y - r, r * 2, r * 2);
      }
      g.globalAlpha = 1;
    }
    return {
      start() {
        cv = document.getElementById('helix'); g = cv.getContext('2d');
        [W, H] = fitCanvas(cv);
        addEventListener('resize', () => { if (alive) [W, H] = fitCanvas(cv); });
        alive = true; raf = requestAnimationFrame(frame);
      },
      async whirl(ms = 1100) {
        const s0 = performance.now();
        await new Promise((res) => {
          const tick = (t) => {
            const k = Math.min(1, (t - s0) / ms);
            speed = 1 + 22 * k * k; fade = 1 - k;
            if (k < 1) requestAnimationFrame(tick); else res();
          };
          requestAnimationFrame(tick);
        });
        alive = false; cancelAnimationFrame(raf);
      },
    };
  })();

  window.Sky = Sky; window.FX = FX; window.Helix = Helix;
})();

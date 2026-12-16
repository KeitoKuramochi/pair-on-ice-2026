// bc.js - 放送グラフィックの小道具（紙吹雪・回る数字・ワイプ）。DOM だけで動く。
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const sgn = (n) => (n > 0 ? '+' + n : n < 0 ? '−' + Math.abs(n) : '±0');
export const sgnf = (n) => { const v = Math.round(n * 10) / 10; return v > 0 ? '+' + v.toFixed(1) : v < 0 ? '−' + Math.abs(v).toFixed(1) : '±0.0'; };
export const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

let cv = null, parts = [], raf = 0;
export function confetti(n = 140, power = 1) {
  if (reduced()) return;
  if (!cv) { cv = document.createElement('canvas'); cv.id = 'confetti'; cv.setAttribute('aria-hidden', 'true'); document.body.append(cv); }
  const dpr = Math.min(2, devicePixelRatio || 1); cv.width = innerWidth * dpr; cv.height = innerHeight * dpr;
  const x = cv.getContext('2d'), cols = ['#f5c242', '#fff3c4', '#ffffff', '#bfe6ff', '#7fc4ff'];
  for (let i = 0; i < n; i++) parts.push({ x: innerWidth * (0.2 + Math.random() * 0.6) * dpr, y: -20 * dpr, vx: (Math.random() - 0.5) * 9 * dpr * power, vy: (2 + Math.random() * 6) * dpr, w: (5 + Math.random() * 8) * dpr, h: (3 + Math.random() * 5) * dpr, r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4, c: cols[i % cols.length], life: 0 });
  cancelAnimationFrame(raf);
  const step = () => {
    x.clearRect(0, 0, cv.width, cv.height);
    parts = parts.filter((p) => p.y < cv.height + 30 && p.life < 260);
    for (const p of parts) { p.life++; p.vy += 0.12 * dpr; p.vx *= 0.995; p.x += p.vx; p.y += p.vy; p.r += p.vr; x.save(); x.translate(p.x, p.y); x.rotate(p.r); x.fillStyle = p.c; x.globalAlpha = Math.max(0, 1 - p.life / 260); x.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.r * 2)) + 1); x.restore(); }
    if (parts.length) raf = requestAnimationFrame(step); else x.clearRect(0, 0, cv.width, cv.height);
  };
  raf = requestAnimationFrame(step);
}

// 数字が回って、左の桁から順に止まる（得点発表）。tick(i) は桁が止まるたびに呼ぶ。
export async function rollNumber(el, value, { decimals = 2, ms = 1800, tick, instant = false, signed = false } = {}) {
  const fin = (signed && value > 0 ? '+' : '') + value.toFixed(decimals);
  if (instant || reduced()) { el.textContent = fin; return; }
  el.classList.add('rolling'); const n = fin.length, t0 = performance.now(); let locked = 0;
  await new Promise((res) => {
    const f = (t) => {
      const p = (t - t0) / ms, lock = Math.min(n, Math.floor(p * n * 1.15));
      if (lock > locked) { for (let i = locked; i < lock; i++) tick?.(i); locked = lock; }
      let s = ''; for (let i = 0; i < n; i++) { const c = fin[i]; s += i < locked || !/\d/.test(c) ? c : String((Math.random() * 10) | 0); }
      el.textContent = s;
      if (locked >= n) { el.classList.remove('rolling'); el.textContent = fin; res(); } else requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
  });
}

// リプレイのワイプ（斜めに氷の白がさっと走る）
export async function wipe(label = 'REPLAY') {
  const w = document.getElementById('wipe'); if (!w || reduced()) return;
  w.querySelector('b').textContent = label; w.classList.remove('go'); void w.offsetWidth; w.classList.add('go');
  await sleep(700);
}

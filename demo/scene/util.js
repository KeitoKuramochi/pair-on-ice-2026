// 共通の小物: 補間・イージング・キーフレームトラック・乱数
export const D2R = Math.PI / 180;
export const R2D = 180 / Math.PI;
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
export const smoother = (t) => { t = clamp(t, 0, 1); return t * t * t * (t * (t * 6 - 15) + 10); };
export const easeOut = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
export const easeIn = (t) => { t = clamp(t, 0, 1); return t * t * t; };
export const easeOut5 = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 5);
export const step = (t, a, b) => clamp((t - a) / (b - a), 0, 1);
export const wrapPi = (a) => { a = (a + Math.PI) % (Math.PI * 2); if (a < 0) a += Math.PI * 2; return a - Math.PI; };
export const wrap180 = (d) => { d = (d + 180) % 360; if (d < 0) d += 360; return d - 180; };
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const EASES = {
  lin: (u) => u,
  smooth, smoother,
  in: (u) => u * u,
  in3: easeIn,
  out: (u) => 1 - (1 - u) * (1 - u),
  out3: easeOut,
  out5: easeOut5,
};

// キーフレーム列。keys = [ [t, Float32Array|Array, ease?], ... ]
// ease 省略: Catmull-Rom 風のなめらかな補間（速度が連続）。指定: そのセグメントだけイージング付き線形補間
export class Track {
  constructor(keys) {
    this.k = keys.map((a) => ({ t: a[0], v: a[1], e: a[2] })).sort((a, b) => a.t - b.t);
    this.n = this.k[0].v.length;
    this.out = new Float32Array(this.n);
    const K = this.k;
    for (let i = 0; i < K.length; i++) {
      const p = K[Math.max(0, i - 1)], q = K[Math.min(K.length - 1, i + 1)];
      const dt = q.t - p.t;
      K[i].m = new Float32Array(this.n);
      if (dt > 1e-6 && i > 0 && i < K.length - 1) {
        for (let j = 0; j < this.n; j++) K[i].m[j] = (q.v[j] - p.v[j]) / dt * 0.85;
      }
    }
  }
  sample(t, out = this.out) {
    const K = this.k, n = this.n;
    if (t <= K[0].t) { for (let j = 0; j < n; j++) out[j] = K[0].v[j]; return out; }
    const last = K[K.length - 1];
    if (t >= last.t) { for (let j = 0; j < n; j++) out[j] = last.v[j]; return out; }
    let i = 0;
    while (i < K.length - 2 && t > K[i + 1].t) i++;
    const a = K[i], b = K[i + 1];
    const dt = b.t - a.t;
    const u = (t - a.t) / dt;
    if (a.e) {
      const f = EASES[a.e] || EASES.smooth;
      const w = f(u);
      for (let j = 0; j < n; j++) out[j] = a.v[j] + (b.v[j] - a.v[j]) * w;
    } else {
      const u2 = u * u, u3 = u2 * u;
      const h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
      for (let j = 0; j < n; j++) {
        out[j] = h00 * a.v[j] + h10 * dt * a.m[j] + h01 * b.v[j] + h11 * dt * b.m[j];
      }
    }
    return out;
  }
}

// 周期スプライン（ストローク用）: vals は等間隔の値。u は 0..1 で周回
export function loopSpline(vals, u) {
  const n = vals.length;
  u = ((u % 1) + 1) % 1;
  const x = u * n;
  const i = Math.floor(x), f = x - i;
  const p0 = vals[(i - 1 + n) % n], p1 = vals[i % n], p2 = vals[(i + 1) % n], p3 = vals[(i + 2) % n];
  return 0.5 * ((2 * p1) + (-p0 + p2) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (-p0 + 3 * p1 - 3 * p2 + p3) * f * f * f);
}

// 速度関数を積分して距離テーブルを作る
export function integrate(vfn, dur, dt = 1 / 120) {
  const n = Math.ceil(dur / dt) + 2;
  const tab = new Float32Array(n);
  let s = 0;
  for (let i = 1; i < n; i++) { s += vfn((i - 0.5) * dt) * dt; tab[i] = s; }
  return (t) => {
    const x = clamp(t / dt, 0, n - 1.001);
    const i = Math.floor(x), f = x - i;
    return tab[i] * (1 - f) + tab[i + 1] * f;
  };
}

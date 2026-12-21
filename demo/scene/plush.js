// 演技のあと、客席からリンクに投げ込まれるぬいぐるみと花束
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { perimeter } from './world.js';
import { mulberry32, clamp } from './util.js';

const MAX = 110;
const COLORS = [0xf6b8c8, 0xf9e1a8, 0xbfe3f5, 0xd6c3f0, 0xffffff, 0xc9a27e, 0xa8e6c1, 0xf5a7a0];

// くま: 胴・頭・耳 2・手足 4（1 つの形にまとめる。色はインスタンスごと）
function bearGeo() {
  const s = (r, x, y, z, sx = 1, sy = 1, sz = 1) => { const g = new THREE.SphereGeometry(r, 12, 9); g.scale(sx, sy, sz); g.translate(x, y, z); return g; };
  const parts = [
    s(0.1, 0, 0.1, 0, 1, 1.1, 0.9),          // 胴
    s(0.082, 0, 0.25, 0.01),                 // 頭
    s(0.032, -0.06, 0.32, 0), s(0.032, 0.06, 0.32, 0),   // 耳
    s(0.03, 0, 0.235, 0.075, 1.1, 0.85, 0.8), // 鼻先
    s(0.035, -0.09, 0.13, 0.02, 0.9, 1.3, 0.9), s(0.035, 0.09, 0.13, 0.02, 0.9, 1.3, 0.9),   // 手
    s(0.04, -0.055, 0.03, 0.06, 1, 0.8, 1.3), s(0.04, 0.055, 0.03, 0.06, 1, 0.8, 1.3),       // 足
  ];
  const g = mergeGeometries(parts.map(p => { p.deleteAttribute('uv'); return p; }));
  parts.forEach(p => p.dispose());
  return g;
}
// 花束: 白い包み紙（円すい）＋花（小さな球）。頂点色で塗る
function bouquetGeo() {
  const col = (g, c) => { const n = g.attributes.position.count, a = new Float32Array(n * 3), cc = new THREE.Color(c); for (let i = 0; i < n; i++) { a[i * 3] = cc.r; a[i * 3 + 1] = cc.g; a[i * 3 + 2] = cc.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g; };
  const wrap = new THREE.ConeGeometry(0.09, 0.32, 10, 1, true); wrap.rotateX(Math.PI); wrap.translate(0, 0.16, 0);
  const parts = [col(wrap, 0xf4f1ea)];
  const fl = [0xe8475f, 0xff8fb1, 0xffd166, 0xe8475f, 0xffffff, 0xff8fb1, 0xe8475f];
  fl.forEach((c, i) => { const a = (i / fl.length) * Math.PI * 2, r = i === 0 ? 0 : 0.055; const g = new THREE.SphereGeometry(0.042, 8, 6); g.translate(Math.cos(a) * r, 0.34 + (i === 0 ? 0.02 : 0), Math.sin(a) * r); parts.push(col(g, c)); });
  const g = mergeGeometries(parts); parts.forEach(p => p.dispose());
  g.rotateX(Math.PI / 2); g.translate(0, 0.05, -0.17);   // 氷の上では横に寝かせる
  return g;
}

export function createPlush(scene) {
  const bear = new THREE.InstancedMesh(bearGeo(), new THREE.MeshStandardMaterial({ roughness: 0.95 }), MAX);
  const flower = new THREE.InstancedMesh(bouquetGeo(), new THREE.MeshStandardMaterial({ roughness: 0.7, vertexColors: true }), MAX);
  for (const m of [bear, flower]) { m.count = 0; m.castShadow = true; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(m); }
  bear.setColorAt(0, new THREE.Color(1, 1, 1));
  const items = [];
  const rng = mulberry32(7);
  const q = new THREE.Quaternion(), qs = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(1, 1, 1), m4 = new THREE.Matrix4(), ax = new THREE.Vector3();
  let plan = [], t = 0;

  // 客席の上から、リンクの縁の近くへ放物線で投げる
  function throwOne(kind) {
    const o = 3.2 + rng() * 4, ps = perimeter(o), pi = perimeter(-(1 + rng() * 5.5));
    const s = rng() * ps.len, a = ps.at(s), b = pi.at(s / ps.len * pi.len + (rng() - 0.5) * 3);
    const y0 = 0.7 + (o - 2.7) * 0.62 + 1.3 + rng() * 0.6, T = 1.1 + rng() * 0.5, g = 9.8;
    const it = {
      kind, x: a.x, y: y0, z: a.z, vx: (b.x - a.x) / T, vz: (b.z - a.z) / T, vy: (0 - y0 + 0.5 * g * T * T) / T,
      rot: new THREE.Quaternion().setFromEuler(new THREE.Euler(rng() * 6, rng() * 6, rng() * 6)),
      spin: new THREE.Vector3(rng() - 0.5, rng() - 0.5, rng() - 0.5).normalize(), w: 6 + rng() * 6,
      yaw: rng() * Math.PI * 2, landed: false, s: 1.7 + rng() * 0.6,
    };
    if (kind === 'bear') it.color = new THREE.Color(COLORS[Math.floor(rng() * COLORS.length)]);
    items.push(it);
  }

  return {
    // sec 秒かけて n 個（くま 7 割・花束 3 割）
    toss(n = 36, sec = 4) {
      for (let i = 0; i < n; i++) plan.push({ at: t + Math.pow(i / n, 0.8) * sec + rng() * 0.25, kind: rng() < 0.7 ? 'bear' : 'flower' });
    },
    clear() { items.length = 0; plan = []; bear.count = flower.count = 0; },
    get count() { return items.length; },
    update(dt, cam) {
      t += dt;
      if (plan.length) { plan = plan.filter(p => { if (p.at <= t && items.length < MAX * 2 - 1) { if (items.filter(x => x.kind === p.kind).length < MAX) throwOne(p.kind); return false; } return true; }); }
      if (!items.length) { bear.count = flower.count = 0; return; }
      let nb = 0, nf = 0;
      for (const it of items) {
        if (!it.landed) {
          it.vy -= 9.8 * dt; it.x += it.vx * dt; it.y += it.vy * dt; it.z += it.vz * dt;
          qs.setFromAxisAngle(it.spin, it.w * dt); it.rot.premultiply(qs);
          if (it.y <= 0) {
            it.y = 0;
            if (it.vy < -3) { it.vy *= -0.22; it.vx *= 0.6; it.vz *= 0.6; it.w *= 0.5; }
            else { it.landed = true; it.vy = 0; it.settle = 0; it.from = it.rot.clone(); }
          }
        } else {
          // 氷の上をすべって止まる。向きは「座る」姿勢へゆっくり戻す
          const k = Math.exp(-dt * 2.2); it.vx *= k; it.vz *= k; it.x += it.vx * dt; it.z += it.vz * dt;
          it.settle = Math.min(1, it.settle + dt * 3);
          e.set(0, it.yaw, 0); q.setFromEuler(e); it.rot.copy(it.from).slerp(q, it.settle);
        }
        it.x = clamp(it.x, -SLX, SLX);
        const m = it.kind === 'bear' ? bear : flower, i = it.kind === 'bear' ? nb++ : nf++;
        // カメラの目の前を横切るものは描かない（画面を大きくふさぐ）
        const near = cam ? Math.hypot(it.x - cam.position.x, it.y - cam.position.y, it.z - cam.position.z) : 9;
        sc.setScalar(it.s * clamp((near - 1.6) / 1.2, 0, 1)); m4.compose(ax.set(it.x, it.y, it.z), it.rot, sc); m.setMatrixAt(i, m4);
        if (it.kind === 'bear') m.setColorAt(i, it.color);
      }
      bear.count = nb; flower.count = nf;
      bear.instanceMatrix.needsUpdate = true; flower.instanceMatrix.needsUpdate = true;
      if (bear.instanceColor) bear.instanceColor.needsUpdate = true;
    },
    dispose() { for (const m of [bear, flower]) { scene.remove(m); m.geometry.dispose(); m.material.dispose(); m.dispose(); } },
  };
}
const SLX = 23.5;

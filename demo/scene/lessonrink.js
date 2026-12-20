// レッスン用の練習リンク: 観客のいない、明るい照明の貸し切りリンク。
// 大会のアリーナ（world.js）と同じ形・同じ寸法の氷を使い、スケーターの滑走路（scene.js の makeLoop）もそのまま使える。
// 見せるときは、アリーナの観客席・ライト・演出を隠し、氷のしぶきとブレード跡（world.js のもの）だけを残す。
import * as THREE from 'three';
import { SL, RR } from './world.js';

const BG = 0xe4e9ef;

// 外周に沿った点（u: 0〜4。0-1 手前の直線、1-2 右の弧、2-3 奥の直線、3-4 左の弧）。o は氷の端からの外向きの距離
function ringAt(o, u) {
  const r = RR + o, k = Math.floor(u) % 4, f = u - Math.floor(u);
  if (k === 0) return { x: -SL + 2 * SL * f, z: r };
  if (k === 1) { const a = Math.PI * f; return { x: SL + r * Math.sin(a), z: r * Math.cos(a) }; }
  if (k === 2) return { x: SL - 2 * SL * f, z: -r };
  const a = Math.PI * f; return { x: -SL - r * Math.sin(a), z: -r * Math.cos(a) };
}
const ringUs = (() => { const us = []; for (let k = 0; k < 4; k++) { const n = k % 2 ? 28 : 6; for (let i = 0; i < n; i++) us.push(k + i / n); } us.push(4); return us; })();
// 外周に沿った帯（oA,yA から oB,yB まで）
function strip(oA, yA, oB, yB) {
  const pos = [], uv = [], idx = [];
  ringUs.forEach((u, i) => {
    const a = ringAt(oA, u), b = ringAt(oB, u);
    pos.push(a.x, yA, a.z, b.x, yB, b.z); uv.push(u * 10, 0, u * 10, 1);
    if (i < ringUs.length - 1) { const j = i * 2; idx.push(j, j + 1, j + 2, j + 1, j + 3, j + 2); }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
// 氷の模様（48m x 22m を 1 枚に。線は練習リンクらしく薄めに）
function iceTex() {
  return canvasTex(2048, 940, (g, w, h) => {
    const sx = w / 48, sy = h / 22, X = (x) => (x + 24) * sx, Y = (z) => (z + 11) * sy;
    g.fillStyle = '#f3f7fb'; g.fillRect(0, 0, w, h);
    // 削られた跡（うすい弧）
    let s = 7; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    g.lineWidth = 1.2;
    for (let i = 0; i < 520; i++) {
      g.strokeStyle = `rgba(150,170,195,${0.05 + rnd() * 0.08})`;
      const cx = rnd() * w, cy = rnd() * h, r = 60 + rnd() * 380, a = rnd() * Math.PI * 2;
      g.beginPath(); g.arc(cx, cy, r, a, a + 0.3 + rnd() * 0.9); g.stroke();
    }
    // 線（中央の赤、両側の青、円）
    g.globalAlpha = 0.55;
    g.fillStyle = '#d23b48'; g.fillRect(X(-0.15), 0, 0.3 * sx, h);
    g.fillStyle = '#2f62b8'; g.fillRect(X(-7.6), 0, 0.3 * sx, h); g.fillRect(X(7.3), 0, 0.3 * sx, h);
    g.strokeStyle = '#2f62b8'; g.lineWidth = 0.08 * sx;
    g.beginPath(); g.arc(X(0), Y(0), 4.5 * sx, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = '#d23b48';
    for (const x of [-17, 17]) for (const z of [-6.5, 6.5]) { g.beginPath(); g.arc(X(x), Y(z), 4.5 * sx, 0, Math.PI * 2); g.stroke(); }
    g.fillStyle = '#d23b48'; g.fillRect(X(-21.5), 0, 0.08 * sx, h); g.fillRect(X(21.4), 0, 0.08 * sx, h);
    g.globalAlpha = 1;
  });
}

export function createLessonRink(scene, { world, renderer, bloom, arenaLights }) {
  const L = { group: new THREE.Group(), on: false };
  L.group.visible = false; scene.add(L.group);
  const add = (m) => { L.group.add(m); return m; };
  const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, metalness: 0, side: THREE.DoubleSide, ...o });

  // ---- 氷 ----
  const pts = []; for (let i = 0; i < 260; i++) { const p = ringAt(-0.04, (i / 260) * 4); pts.push(new THREE.Vector2(p.x, -p.z)); }
  const iceGeo = new THREE.ShapeGeometry(new THREE.Shape(pts));
  { const p = iceGeo.attributes.position, uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) { uv[i * 2] = (p.getX(i) + 24) / 48; uv[i * 2 + 1] = (p.getY(i) + 11) / 22; }
    iceGeo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); }
  const ice = add(new THREE.Mesh(iceGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, map: iceTex(), roughness: 0.32, metalness: 0, envMapIntensity: 0.6 })));
  ice.rotation.x = -Math.PI / 2; ice.position.y = -0.002; ice.receiveShadow = true;

  // ---- フェンス（白い板・黄色の蹴り板・青い縁・ガラス）----
  add(new THREE.Mesh(strip(0, 0, 0, 1.07), std(0xf7f8fa, { roughness: 0.5 }))).receiveShadow = true;
  add(new THREE.Mesh(strip(-0.006, 0, -0.006, 0.2), std(0xf0c040, { roughness: 0.6 })));
  add(new THREE.Mesh(strip(0, 1.07, 0.2, 1.07), std(0x2f62b8, { roughness: 0.5 })));
  add(new THREE.Mesh(strip(0.2, 1.07, 0.2, 0), std(0xdfe3e8)));
  add(new THREE.Mesh(strip(0.05, 1.07, 0.05, 2.5), new THREE.MeshPhysicalMaterial({ color: 0xdcecff, transparent: true, opacity: 0.12, roughness: 0.05, side: THREE.DoubleSide, depthWrite: false })));
  // ---- 通路・空いた観客席・壁 ----
  add(new THREE.Mesh(strip(0.2, 0, 2.4, 0), std(0x6c7684, { roughness: 0.9 })));
  const step = std(0xcfd5dc), riser = std(0xb9c0c9), seat = std(0x7f9bd0, { roughness: 0.7 });
  for (let k = 0; k < 6; k++) {
    const o = 2.4 + k * 1.0, h = 0.5 + k * 0.45;
    add(new THREE.Mesh(strip(o, h - 0.45, o, h), riser)); add(new THREE.Mesh(strip(o, h, o + 1.0, h), step));
    add(new THREE.Mesh(strip(o + 0.55, h + 0.42, o + 0.9, h + 0.42), seat)); add(new THREE.Mesh(strip(o + 0.9, h + 0.42, o + 0.9, h + 0.85), seat));
  }
  add(new THREE.Mesh(strip(2.4, 0, 2.4, 0.05), riser));
  add(new THREE.Mesh(strip(8.4, 0, 8.4, 15), std(0xeef1f4, { roughness: 0.95 })));
  add(new THREE.Mesh(strip(8.4, 2.95, 8.42, 3.35), std(0x2f62b8)));
  // 天井と照明パネル
  const ceil = add(new THREE.Mesh(new THREE.PlaneGeometry(80, 50), std(0xf5f7f9, { roughness: 1 }))); ceil.rotation.x = Math.PI / 2; ceil.position.y = 15;
  const panelM = new THREE.MeshBasicMaterial({ color: 0xffffff }); panelM.color.setScalar(1.6);
  const panelG = new THREE.BoxGeometry(3.6, 0.12, 1.2);
  for (let i = -3; i <= 3; i++) for (let j = -2; j <= 2; j++) { const p = add(new THREE.Mesh(panelG, panelM)); p.position.set(i * 6.2, 14.85, j * 5.2); }

  // ---- 照明（明るく、影は真上から薄く）----
  const hemi = add(new THREE.HemisphereLight(0xffffff, 0xb4c0d0, 0.95));
  const amb = add(new THREE.AmbientLight(0xffffff, 0.15));
  const sun = add(new THREE.DirectionalLight(0xfff8ee, 2.8));
  sun.position.set(6, 22, 12); sun.target.position.set(0, 0, 0); L.group.add(sun.target);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
  Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 16, bottom: -16, near: 5, far: 50 }); sun.shadow.camera.updateProjectionMatrix();
  const fill = add(new THREE.DirectionalLight(0xe8f0ff, 0.9)); fill.position.set(-8, 10, -14);
  L.lights = { hemi, amb, sun, fill };

  // ---- コーチの立ち位置とカメラ（画面の右寄りにコーチを大きく、奥にリンク）----
  // カメラはやや右を向き、コーチが画面の右 3/4 あたりに来る。選手の滑走路（手前の直線 z = 6.5）はコーチの 2m ほど奥を通る
  L.coach = { x: 2.05, z: 8.55, yaw: -30 };
  L.cam = { pos: new THREE.Vector3(0.45, 1.6, 10.85), look: new THREE.Vector3(2.2, 1.45, 5.1), fov: 40 };

  // ---- 切り替え ----
  const fog = new THREE.Fog(BG, 40, 120), bg = new THREE.Color(BG);
  // アリーナのうち、レッスンでも残すもの（ブレード跡・しぶき）
  const keep = new Set([world.trails?.mesh, world.spray?.points, world.sparks?.points, world.chips?.points].filter(Boolean));
  let saved = null;
  L.show = (on) => {
    on = !!on; if (on === L.on) return; L.on = on; L.group.visible = on;
    if (on) {
      saved = { bg: scene.background, fog: scene.fog, bloom: bloom.strength, exp: renderer.toneMappingExposure, kids: world.group.children.map((c) => c.visible), lights: arenaLights.map((l) => l.visible) };
      world.group.visible = true;
      world.group.children.forEach((c) => { if (!keep.has(c)) c.visible = false; });
      arenaLights.forEach((l) => { l.visible = false; });
      scene.background = bg; scene.fog = fog; bloom.strength = 0.04; renderer.toneMappingExposure = 0.92;
    } else if (saved) {
      world.group.children.forEach((c, i) => { if (i < saved.kids.length) c.visible = saved.kids[i]; });
      arenaLights.forEach((l, i) => { l.visible = saved.lights[i]; });
      scene.background = saved.bg; scene.fog = saved.fog; bloom.strength = saved.bloom; renderer.toneMappingExposure = saved.exp;
      saved = null;
    }
  };
  return L;
}

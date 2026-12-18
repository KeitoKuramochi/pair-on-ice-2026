// スケーターの骨格・見た目・ポーズ適用・接地・腕 IK
import * as THREE from 'three';
import { D2R, clamp, lerp, mulberry32 } from './util.js';

// ---------- ポーズのキー（度）。符号は「正 = 前/外/曲げ」で左右対称 ----------
export const KEYS = ['pelvisPitch', 'pelvisYaw', 'pelvisRoll', 'pelvisX', 'pelvisZ',
  'spinePitch', 'spineYaw', 'spineRoll', 'headPitch', 'headYaw', 'headRoll'];
const SIDE_KEYS = ['HipFlex', 'HipAbd', 'HipRot', 'Knee', 'Ankle', 'Level', 'ShFlex', 'ShAbd', 'ShRot', 'Elbow'];
for (const s of ['l', 'r']) for (const k of SIDE_KEYS) KEYS.push(s + k);
export const IDX = {};
KEYS.forEach((k, i) => { IDX[k] = i; });
export const NK = KEYS.length;
export const DEF = new Float32Array(NK);
const setDef = (k, v) => { DEF[IDX[k]] = v; };
for (const s of ['l', 'r']) {
  setDef(s + 'Knee', 9); setDef(s + 'HipFlex', 4); setDef(s + 'Level', 1);
  setDef(s + 'ShAbd', 16); setDef(s + 'Elbow', 14); setDef(s + 'ShFlex', 6);
}
setDef('spinePitch', 3);
export function P(o) {
  const a = DEF.slice();
  for (const k in o) { if (!(k in IDX)) throw new Error('bad pose key ' + k); a[IDX[k]] = o[k]; }
  return a;
}
export function both(o) { const r = {}; for (const k in o) { r['l' + k] = o[k]; r['r' + k] = o[k]; } return r; }
const L0 = IDX.lHipFlex, R0 = IDX.rHipFlex;
export function mirrorPose(a) {
  const b = a.slice();
  for (let i = 0; i < 10; i++) { b[L0 + i] = a[R0 + i]; b[R0 + i] = a[L0 + i]; }
  for (const k of ['pelvisYaw', 'pelvisRoll', 'pelvisX', 'spineYaw', 'spineRoll', 'headYaw', 'headRoll']) b[IDX[k]] = -a[IDX[k]];
  return b;
}
export function mixPose(a, b, w, out = new Float32Array(NK)) {
  for (let i = 0; i < NK; i++) out[i] = a[i] + (b[i] - a[i]) * w;
  return out;
}

// ---------- 寸法（スケール 1.0 で身長 約 1.77 m）----------
const D = {
  thigh: 0.42, shin: 0.40, ankleToBlade: 0.172,
  s1: 0.15, s2: 0.16, chest: 0.20, neck: 0.075, headR: 0.105,
  upper: 0.30, fore: 0.26, hand: 0.085,
};
export const ARM_REACH = D.upper + D.fore + 0.05;
export const DIMS = D;

// ---------- 質感・テクスチャ ----------
function glitterTexture(seed, base = '#000', density = 900, hue = null) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  const h0 = hue ?? 220;
  // 縦のグラデーション（上: 基調色 → 下: 少し明るい同系色）
  const gr = g.createLinearGradient(0, 0, 0, 256);
  if (base) { gr.addColorStop(0, base); gr.addColorStop(1, `hsl(${h0},55%,20%)`); } else { gr.addColorStop(0, `hsl(${h0},22%,74%)`); gr.addColorStop(1, `hsl(${h0},34%,50%)`); }
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  const r = mulberry32(seed);
  // 刺しゅうのうず（細い明るい弧）
  g.lineCap = 'round';
  for (let i = 0; i < 9; i++) {
    g.strokeStyle = `hsla(${h0 + r() * 30 - 15},70%,${60 + r() * 25}%,${0.25 + r() * 0.3})`; g.lineWidth = 0.8 + r() * 1.4;
    g.beginPath(); const x = r() * 256, y = r() * 256, rad = 20 + r() * 70; g.arc(x, y, rad, r() * 6, r() * 6 + 1.2 + r()); g.stroke();
  }
  // ラインストーン
  for (let i = 0; i < density; i++) {
    const x = r() * 256, y = r() * 256, s0 = 0.6 + r() * 1.8;
    const l = 70 + r() * 30;
    g.fillStyle = hue === null ? `hsl(${r() * 360},70%,${l}%)` : `hsl(${hue + r() * 40 - 20},60%,${l}%)`;
    g.fillRect(x, y, s0, s0);
  }
  // きらり（十字の星）
  g.strokeStyle = 'rgba(255,255,255,0.95)'; g.lineWidth = 1;
  for (let i = 0; i < 46; i++) { const x = r() * 256, y = r() * 256, l = 2.2 + r() * 3.2; g.beginPath(); g.moveTo(x - l, y); g.lineTo(x + l, y); g.moveTo(x, y - l); g.lineTo(x, y + l); g.stroke(); }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
// 刃のきらり（星のフレア）
let _flareTex = null;
function flareTexture() {
  if (_flareTex) return _flareTex;
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.12, 'rgba(255,255,255,0.7)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  g.fillStyle = 'rgba(255,255,255,0.9)';
  for (const [w, h] of [[120, 3], [3, 120], [70, 2], [2, 70]]) g.fillRect(64 - w / 2, 64 - h / 2, w, h);
  _flareTex = new THREE.CanvasTexture(c); return _flareTex;
}
function mat(color, o = {}) {
  return new THREE.MeshPhysicalMaterial(Object.assign({ color, roughness: 0.55, metalness: 0.0 }, o));
}

// ---------- ジオメトリ ----------
// 回転体。pts = [[y, r], ...] を y 昇順で。両端は丸く閉じる
function tube(pts, xs = 1, zs = 1, seg = 22) {
  const v = [];
  const [y0, r0] = pts[0], [y1, r1] = pts[pts.length - 1];
  const cap = 5;
  for (let i = 0; i <= cap; i++) { const a = (i / cap) * Math.PI / 2; v.push(new THREE.Vector2(Math.sin(a) * r0, y0 - Math.cos(a) * r0 * 0.7 + r0 * 0.0)); }
  for (const [y, r] of pts) v.push(new THREE.Vector2(r, y));
  for (let i = cap; i >= 0; i--) { const a = (i / cap) * Math.PI / 2; v.push(new THREE.Vector2(Math.sin(a) * r1, y1 + Math.cos(a) * r1 * 0.7)); }
  const g = new THREE.LatheGeometry(v, seg);
  g.scale(xs, 1, zs);
  g.computeVertexNormals();
  return g;
}
// 下に垂れる手足: 上端 y=0 → 下端 y=-len
function limb(len, r0, r1, rm = null, zs = 1, xs = 1) {
  const mid = rm ?? (r0 + r1) / 2;
  return tube([[-len, r1], [-len * 0.55, mid], [0, r0]], xs, zs, 16);
}
function bladeGeometry() {
  const s = new THREE.Shape();
  const z0 = -0.15, z1 = 0.19;
  s.moveTo(z0, 0);
  s.lineTo(z1, 0);
  s.lineTo(z1 + 0.012, -0.03);
  const n = 10;
  for (let i = 0; i <= n; i++) { const z = z1 - (i / n) * (z1 - z0); s.lineTo(z, -0.046 + z * z * 0.2); }
  s.lineTo(z0 - 0.006, -0.012);
  s.lineTo(z0, 0);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.007, bevelEnabled: false });
  g.translate(0, 0, -0.0035);
  g.rotateY(-Math.PI / 2); // shape x -> +z
  return g;
}

// ---------- 顔 ----------
export function makeFaceCanvas(img, skinHex = '#f3cdb0', variant = 0) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 256, 256);
  const cx = 128, cy = 128;
  g.save();
  g.translate(cx, cy); g.scale(1, 1.05);
  g.beginPath(); g.arc(0, 0, 118, 0, Math.PI * 2); g.clip();
  if (img && (img.width || img.videoWidth)) {
    const iw = img.videoWidth || img.width, ih = img.videoHeight || img.height;
    const s = Math.max(236 / iw, 236 / ih);
    g.fillStyle = skinHex; g.fillRect(-130, -130, 260, 260);
    g.drawImage(img, -iw * s / 2, -ih * s / 2, iw * s, ih * s);
  } else {
    g.fillStyle = skinHex; g.fillRect(-110, -110, 220, 220);
    // 頬
    g.fillStyle = 'rgba(255,120,130,0.35)';
    g.beginPath(); g.ellipse(-52, 26, 20, 12, 0, 0, 7); g.fill();
    g.beginPath(); g.ellipse(52, 26, 20, 12, 0, 0, 7); g.fill();
    // 眉
    g.strokeStyle = ['#2b1d16', '#3b2418', '#1a1a22', '#5a4020'][variant] || '#2b1d16'; g.lineWidth = 6; g.lineCap = 'round';
    g.beginPath(); g.moveTo(-60, -30); g.quadraticCurveTo(-42, -42, -22, -32); g.stroke();
    g.beginPath(); g.moveTo(60, -30); g.quadraticCurveTo(42, -42, 22, -32); g.stroke();
    // 目
    for (const sx of [-1, 1]) {
      g.fillStyle = '#fff'; g.beginPath(); g.ellipse(sx * 40, -6, 17, 13, 0, 0, 7); g.fill();
      g.fillStyle = ['#4a3226', '#3a7a62', '#2d5f9a', '#6a3b1d'][variant] || '#4a3226'; g.beginPath(); g.ellipse(sx * 40, -5, 9.5, 10.5, 0, 0, 7); g.fill();
      g.fillStyle = '#111'; g.beginPath(); g.arc(sx * 40, -5, 5, 0, 7); g.fill();
      g.fillStyle = '#fff'; g.beginPath(); g.arc(sx * 40 + 3.5, -9, 3, 0, 7); g.fill();
      g.strokeStyle = '#2a1a14'; g.lineWidth = 3.5;
      g.beginPath(); g.ellipse(sx * 40, -6, 17, 13, 0, Math.PI * 1.08, Math.PI * 1.92); g.stroke();
    }
    // 鼻・口
    g.strokeStyle = 'rgba(160,90,70,0.6)'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(-5, 22); g.quadraticCurveTo(0, 28, 6, 22); g.stroke();
    g.strokeStyle = ['#c4545a', '#d9546a', '#b03a60', '#a8504a'][variant] || '#c4545a'; g.lineWidth = 5;
    g.beginPath(); g.moveTo(-24, 54); g.quadraticCurveTo(0, 74, 24, 54); g.stroke();
  }
  g.restore();
  // 周囲をなじませる
  g.globalCompositeOperation = 'destination-in';
  const gr = g.createRadialGradient(cx, cy, 70, cx, cy, 118);
  gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.62, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  g.globalCompositeOperation = 'source-over';
  return c;
}

// ---------- スケーター本体 ----------
export function createSkater(cfg) {
  const isMan = cfg.build === 'man';
  const scale = cfg.scale;
  const sk = { isMan, scale, name: cfg.name };
  const root = new THREE.Group();
  const pelvis = new THREE.Group();
  root.add(pelvis);
  root.scale.setScalar(scale);
  sk.root = root; sk.pelvis = pelvis;
  root.rotation.order = 'YXZ';

  const skin = mat(cfg.skin ?? 0xf0c4a4, { roughness: 0.6 });
  const palette = cfg.palette;
  const hueOf = (c) => { const o = {}; new THREE.Color(c).getHSL(o); return o.h * 360; };
  const glit = glitterTexture(cfg.seed, null, 1100, hueOf(palette.suit));
  const glit2 = (palette.suit2 != null && palette.suit2 !== palette.suit) ? glitterTexture(cfg.seed + 5, null, 1100, hueOf(palette.suit2)) : glit;
  const suit = mat(palette.suit, { roughness: 0.38, metalness: 0.35, emissive: palette.emissive ?? 0x000000, emissiveMap: glit, emissiveIntensity: 0.55, map: glit, sheen: 1, sheenColor: new THREE.Color(palette.sheen) });
  const suit2 = mat(palette.suit2 ?? palette.suit, { roughness: 0.4, metalness: 0.35, emissive: 0x000000, sheen: 1, sheenColor: new THREE.Color(palette.sheen2 ?? palette.sheen), emissiveMap: glit2, emissiveIntensity: 0.5, map: glit2 });
  const pants = mat(palette.pants, { roughness: 0.5, metalness: 0.15 });
  const trim = mat(palette.trim, { roughness: 0.25, metalness: 0.9, emissive: palette.trim, emissiveIntensity: 0.18 });
  const accent = mat(palette.accent ?? palette.trim, { roughness: 0.3, metalness: 0.5, emissive: palette.accent ?? palette.trim, emissiveIntensity: 0.3 });
  const hairM = mat(palette.hair, { roughness: 0.35, metalness: 0.0, sheen: 1, sheenColor: new THREE.Color(0xffffff), sheenRoughness: 0.4 });
  const bootM = mat(0xf4f0ea, { roughness: 0.35, clearcoat: 0.6 });
  const bladeM = mat(0xeaf0f8, { roughness: 0.06, metalness: 1.0, envMapIntensity: 3.4, emissive: 0x2a3550, emissiveIntensity: 0.6 });
  sk.mats = { skin, suit, trim, hairM };
  const shadow = (m) => { m.castShadow = true; m.receiveShadow = false; return m; };
  const mesh = (g, m) => shadow(new THREE.Mesh(g, m));
  const ball = (r, m, xs = 1, ys = 1, zs = 1) => { const s = mesh(new THREE.SphereGeometry(r, 16, 12), m); s.scale.set(xs, ys, zs); return s; };

  // 幅（男: 広い / 女: 細い）
  const W = isMan ? { sh: 0.205, chest: 1.38, waist: 1.12, hip: 0.088, pelvisXs: 1.35 } : { sh: 0.168, chest: 1.12, waist: 0.9, hip: 0.083, pelvisXs: 1.25 };

  // 骨盤
  pelvis.add(mesh(tube([[-0.06, 0.115], [0.02, 0.125], [0.07, 0.115]], W.pelvisXs, 0.82), isMan ? pants : suit2));
  // 胴
  const spine1 = new THREE.Group(); spine1.position.y = 0.04; pelvis.add(spine1);
  const spine2 = new THREE.Group(); spine2.position.y = D.s1; spine1.add(spine2);
  const chest = new THREE.Group(); chest.position.y = D.s2; spine2.add(chest);
  spine1.add(mesh(tube([[0, 0.105], [0.07, 0.098], [D.s1, 0.108]], W.waist * 1.25, 0.78), suit));
  spine2.add(mesh(tube([[0, 0.108], [0.08, 0.112], [D.s2, 0.125]], W.waist * 1.3, 0.8), suit));
  chest.add(mesh(tube([[0, 0.125], [0.1, 0.142], [D.chest - 0.02, 0.13]], W.chest, 0.82), suit));
  // 腰のベルト・襟の飾り
  const belt = mesh(new THREE.TorusGeometry(0.118, 0.012, 8, 28), trim);
  belt.rotation.x = Math.PI / 2; belt.scale.set(W.waist * 1.28, 0.8, 1); belt.position.y = 0.0; spine1.add(belt);
  // 2 人のそろい: 男性は襟元と帯に差し色、胸にひし形の飾り
  if (isMan && palette.accent) {
    const sash = mesh(new THREE.TorusGeometry(0.118, 0.016, 8, 28), accent); sash.rotation.x = Math.PI / 2; sash.scale.set(W.waist * 1.3, 0.82, 1); sash.position.y = 0.025; spine1.add(sash);
    const gem = mesh(new THREE.OctahedronGeometry(0.026, 0), accent); gem.scale.set(0.8, 1.4, 0.5); gem.position.set(0, D.chest - 0.055, 0.135); chest.add(gem);
    const gem2 = mesh(new THREE.OctahedronGeometry(0.015, 0), trim); gem2.scale.set(0.8, 1.4, 0.5); gem2.position.set(0, D.chest - 0.1, 0.145); chest.add(gem2);
  }
  // 首・頭
  const neck = new THREE.Group(); neck.position.y = D.chest; chest.add(neck);
  neck.add(mesh(tube([[-0.02, 0.047], [0.04, 0.042], [0.09, 0.04]], 1, 1, 14), skin));
  const collar = mesh(new THREE.TorusGeometry(0.058, 0.013, 8, 20), trim); collar.rotation.x = Math.PI / 2; collar.position.y = 0.0; neck.add(collar);
  const head = new THREE.Group(); head.position.y = D.neck + 0.075; neck.add(head);
  const headMesh = ball(D.headR, skin, 0.93, 1.08, 1.0); head.add(headMesh);
  const nose = ball(0.014, skin); nose.position.set(0, -0.012, D.headR * 1.0); head.add(nose);
  for (const sx of [-1, 1]) { const ear = ball(0.022, skin, 0.5, 1, 0.8); ear.position.set(sx * 0.095, -0.005, -0.005); head.add(ear); }
  // 顔パッチ
  const faceTex = new THREE.CanvasTexture(makeFaceCanvas(null, cfg.skinHex ?? '#f3cdb0', cfg.faceVariant ?? (isMan ? 0 : 1)));
  faceTex.colorSpace = THREE.SRGBColorSpace; faceTex.anisotropy = 4;
  const faceMat = new THREE.MeshStandardMaterial({ map: faceTex, transparent: true, roughness: 0.7, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, emissive: 0xffffff, emissiveMap: faceTex, emissiveIntensity: 0.22 });
  const fw = 2.3, fh = 1.95;
  const face = new THREE.Mesh(new THREE.SphereGeometry(D.headR * 1.078, 32, 24, Math.PI / 2 - fw / 2, fw, 0.72, fh), faceMat);
  face.scale.set(0.93, 1.08, 1.0); head.add(face);
  sk.faceMat = faceMat; sk.faceTex = faceTex; sk.faceSkin = cfg.skinHex ?? '#f3cdb0';
  // 髪
  const hr = D.headR * 1.055;
  const hairBack = mesh(new THREE.SphereGeometry(hr, 26, 20, Math.PI / 2 + 0.95, Math.PI * 2 - 1.9), hairM);
  hairBack.scale.set(0.95, 1.1, 1.04); hairBack.material.side = THREE.DoubleSide; head.add(hairBack);
  const hairTop = mesh(new THREE.SphereGeometry(hr * 1.002, 26, 16, 0, Math.PI * 2, 0, isMan ? 0.98 : 1.05), hairM);
  hairTop.scale.set(0.95, 1.1, 1.04); head.add(hairTop);
  if (isMan) {
    const f = mesh(new THREE.SphereGeometry(0.05, 12, 10), hairM); f.scale.set(1.6, 0.6, 0.8); f.position.set(0.03, 0.08, 0.07); head.add(f);
  } else {
    if (!cfg.noBun) {
    const bun = ball(0.052, hairM); bun.position.set(0, 0.118, -0.05); head.add(bun);
    const bunRing = mesh(new THREE.TorusGeometry(0.056, 0.008, 6, 18), trim); bunRing.position.copy(bun.position); bunRing.rotation.x = Math.PI / 2.6; head.add(bunRing);
    }
    const tiara = mesh(new THREE.TorusGeometry(D.headR * 1.02, 0.006, 6, 24, Math.PI * 0.9), trim); tiara.rotation.set(0.1, 0, Math.PI * 0.05); tiara.position.set(0, 0.015, 0); tiara.rotation.z = Math.PI * 0.05; head.add(tiara);
  }
  // 前髪・もみあげ
  { const hr2 = D.headR * 1.09;
    const fringe = mesh(new THREE.SphereGeometry(hr2, 22, 8, Math.PI / 2 - (isMan ? 0.95 : 1.15), isMan ? 1.9 : 2.3, 0.5, isMan ? 0.3 : 0.4), hairM);
    fringe.scale.set(0.93, 1.08, 1.0); fringe.material.side = THREE.DoubleSide; head.add(fringe);
    for (const sx of [-1, 1]) {
      const lock = ball(0.034, hairM, 0.55, isMan ? 1.2 : 2.0, 0.9); lock.position.set(sx * 0.094, isMan ? 0.0 : -0.025, 0.012); head.add(lock);
    }
    if (isMan) { const back = ball(0.07, hairM, 1.25, 0.9, 1.0); back.position.set(0, 0.07, -0.045); head.add(back); }
  }
  sk.head = head; sk.neck = neck;
  sk.joints = { pelvis, spine1, spine2, chest, neck, head };
  sk.cfg = cfg; sk.W = W;

  // 脚
  const legs = {};
  for (const [side, sx] of [['l', 1], ['r', -1]]) {
    const thigh = new THREE.Group(); thigh.position.set(sx * W.hip, 0, 0); pelvis.add(thigh);
    thigh.add(ball(0.082, isMan ? pants : mat(palette.tights ?? 0xe8b9a0, { roughness: 0.5 })));
    const legMat = isMan ? pants : mat(palette.tights ?? 0xe8b9a0, { roughness: 0.45, sheen: 1, sheenColor: new THREE.Color(0xffffff) });
    thigh.add(mesh(limb(D.thigh, 0.082, 0.058, 0.075, 1.05), legMat));
    const shin = new THREE.Group(); shin.position.y = -D.thigh; thigh.add(shin);
    shin.add(ball(0.06, legMat));
    shin.add(mesh(limb(D.shin, 0.058, 0.04, 0.054, 1.0), legMat));
    const foot = new THREE.Group(); foot.position.y = -D.shin; shin.add(foot);
    // ブーツ
    const shaft = mesh(tube([[-0.02, 0.046], [0.07, 0.05], [0.13, 0.056]], 1, 1.0, 14), bootM); foot.add(shaft);
    const cuff = mesh(new THREE.TorusGeometry(0.056, 0.008, 6, 16), trim); cuff.rotation.x = Math.PI / 2; cuff.position.y = 0.125; foot.add(cuff);
    const bootBody = ball(0.052, bootM, 0.92, 0.95, 2.7); bootBody.position.set(0, -0.05, 0.075); foot.add(bootBody);
    const heel = mesh(new THREE.BoxGeometry(0.075, 0.07, 0.07), bootM); heel.position.set(0, -0.085, -0.03); foot.add(heel);
    const holder1 = mesh(new THREE.BoxGeometry(0.018, 0.03, 0.04), bladeM); holder1.position.set(0, -0.113, -0.045); foot.add(holder1);
    const holder2 = mesh(new THREE.BoxGeometry(0.018, 0.03, 0.04), bladeM); holder2.position.set(0, -0.113, 0.13); foot.add(holder2);
    const blade = mesh(bladeGeometry(), bladeM); blade.position.set(0, -0.126, 0.02); foot.add(blade);
    const glint = new THREE.Sprite(new THREE.SpriteMaterial({ map: flareTexture(), color: 0xffffff, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0, fog: false, toneMapped: false }));
    glint.position.set(0, -0.14, 0.17); glint.scale.setScalar(0.01); foot.add(glint);
    legs[side] = { sx, thigh, shin, foot, blade, glint, prev: new THREE.Vector3(), sp: 0, ph: sx * 1.3 };
  }
  sk.legs = legs;

  // 腕
  const arms = {};
  for (const [side, sx] of [['l', 1], ['r', -1]]) {
    const arm = new THREE.Group(); arm.position.set(sx * W.sh, D.chest - 0.05, 0); chest.add(arm);
    arm.add(ball(0.056, isMan ? suit : suit2, 1, 1, 1));
    if (isMan) { const ep = mesh(new THREE.SphereGeometry(0.06, 12, 8, 0, Math.PI * 2, 0, 1.2), trim); ep.scale.set(1, 0.5, 1); ep.position.y = 0.025; arm.add(ep); }
    const sleeveM = isMan ? suit : mat(palette.sleeve ?? 0xf2d8e0, { roughness: 0.35, transparent: true, opacity: 0.88, emissiveMap: glit2, emissive: 0x222222, emissiveIntensity: 0.4 });
    arm.add(mesh(limb(D.upper, 0.05, 0.039, 0.045), isMan ? suit : sleeveM));
    const fore = new THREE.Group(); fore.position.y = -D.upper; arm.add(fore);
    fore.add(ball(0.04, isMan ? suit : skin));
    fore.add(mesh(limb(D.fore, 0.039, 0.031, 0.036), isMan ? suit : skin));
    if (isMan) { const cf = mesh(new THREE.TorusGeometry(0.034, 0.008, 6, 14), trim); cf.rotation.x = Math.PI / 2; cf.position.y = -D.fore + 0.02; fore.add(cf); }
    const hand = new THREE.Group(); hand.position.y = -D.fore; fore.add(hand);
    const palm = ball(0.036, skin, 0.7, 1.25, 0.95); palm.position.y = -0.04; hand.add(palm);
    const thumb = ball(0.014, skin, 0.7, 1.4, 0.7); thumb.position.set(-sx * 0.028, -0.03, 0.012); thumb.rotation.z = sx * 0.5; hand.add(thumb);
    arms[side] = { sx, arm, fore, hand };
  }
  sk.arms = arms;

  // スカート（女性）: 2 層（内側のサテン＋外側のシフォン）。毎フレーム頂点を更新して揺らす
  if (!isMan) {
    const RS = 40, RN = 8;
    const idx = [];
    for (let i = 0; i < RN - 1; i++) for (let j = 0; j < RS; j++) {
      const a = i * RS + j, b = i * RS + (j + 1) % RS, c = (i + 1) * RS + j, d = (i + 1) * RS + (j + 1) % RS;
      idx.push(a, c, b, b, c, d);
    }
    const mkLayer = (material, order) => {
      const pos = new Float32Array(RS * RN * 3), uv = new Float32Array(RS * RN * 2);
      for (let i = 0; i < RN; i++) for (let j = 0; j < RS; j++) { uv[(i * RS + j) * 2] = j / RS * 4; uv[(i * RS + j) * 2 + 1] = i / (RN - 1) * 2; }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.setIndex(idx);
      const m = new THREE.Mesh(geo, material); m.castShadow = order === 0; m.frustumCulled = false; m.renderOrder = order;
      pelvis.add(m);
      return { geo, pos, mesh: m };
    };
    const skirtM = mat(palette.suit2 ?? palette.suit, { roughness: 0.28, metalness: 0.3, side: THREE.DoubleSide, map: glit2, emissiveMap: glit2, emissive: palette.emissive2 ?? palette.emissive ?? 0x331122, emissiveIntensity: 0.75, sheen: 1, sheenColor: new THREE.Color(palette.sheen2 ?? palette.sheen) });
    const chiffonM = mat(new THREE.Color(palette.suit2 ?? palette.suit).lerp(new THREE.Color(0xffffff), 0.45), { roughness: 0.4, metalness: 0.1, side: THREE.DoubleSide, transparent: true, opacity: 0.5, depthWrite: false, map: glit2, emissiveMap: glit2, emissive: palette.emissive ?? 0x331122, emissiveIntensity: 0.55, sheen: 1, sheenColor: new THREE.Color(0xffffff) });
    chiffonM.emissive.set(palette.emissive2 ?? palette.emissive ?? 0x331122);
    const inner = mkLayer(skirtM, 0), outer = mkLayer(chiffonM, 1);
    // 縁取りの飾り: 裾の金のリング
    const hemRing = mesh(new THREE.TorusGeometry(1, 0.012, 6, RS), trim); hemRing.rotation.x = Math.PI / 2; hemRing.castShadow = false;
    pelvis.add(hemRing);
    sk.skirt = { layers: [inner, outer], RS, RN, spin: 0, t: 0, hemRing };
    sk.skirt.bodice = mesh(tube([[-0.05, 0.12], [0.0, 0.118]], W.pelvisXs, 0.85), suit2);
  }

  // ポニーテール（女性）: ワールド空間のチェーン
  if (!isMan) {
    const g = new THREE.Group();
    const segs = [];
    for (let i = 0; i < 4; i++) { const m = mesh(new THREE.CapsuleGeometry((cfg.tailR ?? 0.036) - i * 0.0065, 0.1, 4, 8), hairM); g.add(m); segs.push(m); }
    const scr = mesh(new THREE.TorusGeometry(0.036, 0.012, 6, 14), accent); scr.name = 'scrunchie'; g.add(scr);
    sk.tail = { group: g, segs, p: [0, 1, 2, 3, 4].map(() => new THREE.Vector3()), q: [0, 1, 2, 3, 4].map(() => new THREE.Vector3()), init: false };
  }

  // ---------- 接地用のプローブ ----------
  const V = THREE.Vector3;
  sk.probes = [
    { o: pelvis, l: new V(0, 0, 0), r: 0.12 }, { o: chest, l: new V(0, 0.1, 0), r: 0.14 }, { o: head, l: new V(0, 0, 0), r: 0.11 },
  ];
  for (const s of ['l', 'r']) {
    sk.probes.push({ o: legs[s].shin, l: new V(0, 0, 0.02), r: 0.065 });
    sk.probes.push({ o: arms[s].hand, l: new V(0, -0.04, 0), r: 0.04 });
    sk.probes.push({ o: arms[s].fore, l: new V(0, 0, 0), r: 0.04 });
    for (const z of [-0.1, 0.0, 0.1, 0.17]) sk.probes.push({ o: legs[s].foot, l: new V(0, -0.172 + z * z * 0.2, z + 0.02), r: 0, blade: true });
  }
  sk.bladeTips = (side, out) => legs[side].foot.localToWorld(out.set(0, -0.172, 0.02));

  sk.ik = { l: { w: 0, t: new V(), pole: new V() }, r: { w: 0, t: new V(), pole: new V() } };
  sk.look = { w: 0, t: new V() };
  sk.pose = new Float32Array(NK);
  sk.spinRate = 0;
  sk.bladePoints = { l: new V(), r: new V() };
  sk.tipPoints = { l: new V(), r: new V() };

  // ---------- ポーズ適用 ----------
  const _e = new THREE.Euler();
  sk.applyPose = function (p) {
    sk.pose.set(p);
    const g = (k) => p[IDX[k]];
    pelvis.rotation.set(g('pelvisPitch') * D2R, g('pelvisYaw') * D2R, g('pelvisRoll') * D2R, 'YXZ');
    pelvis.position.set(g('pelvisX'), 0, g('pelvisZ'));
    const sp = g('spinePitch') * D2R, sy = g('spineYaw') * D2R, sr = g('spineRoll') * D2R;
    spine1.rotation.set(sp * 0.3, sy * 0.3, sr * 0.3, 'YXZ');
    spine2.rotation.set(sp * 0.3, sy * 0.3, sr * 0.3, 'YXZ');
    chest.rotation.set(sp * 0.4, sy * 0.4, sr * 0.4, 'YXZ');
    neck.rotation.set(g('headPitch') * D2R * 0.4, g('headYaw') * D2R * 0.4, g('headRoll') * D2R * 0.4, 'YXZ');
    head.rotation.set(g('headPitch') * D2R * 0.6, g('headYaw') * D2R * 0.6, g('headRoll') * D2R * 0.6, 'YXZ');
    for (const s of ['l', 'r']) {
      const L = legs[s], A = arms[s], sx = L.sx;
      const hf = g(s + 'HipFlex'), kn = g(s + 'Knee');
      L.thigh.rotation.set(-hf * D2R, sx * g(s + 'HipRot') * D2R, sx * g(s + 'HipAbd') * D2R, 'XZY');
      L.shin.rotation.set(kn * D2R, 0, 0);
      const ank = g(s + 'Ankle') + g(s + 'Level') * (hf - kn - g('pelvisPitch'));
      L.foot.rotation.set(ank * D2R, 0, 0);
      A.arm.rotation.set(-g(s + 'ShFlex') * D2R, sx * g(s + 'ShRot') * D2R, sx * g(s + 'ShAbd') * D2R, 'XZY');
      A.fore.rotation.set(-g(s + 'Elbow') * D2R, 0, 0);
    }
  };

  // ---------- 接地: 刃・体のプローブが氷より下に行かないよう root.y を決める ----------
  const _v = new THREE.Vector3();
  sk.ground = function (lift = 0) {
    root.position.y = 0;
    root.updateMatrixWorld(true);
    let need = -1e9;
    for (const pr of sk.probes) {
      _v.copy(pr.l); pr.o.localToWorld(_v);
      const n = pr.r * scale - _v.y;
      if (n > need) need = n;
    }
    root.position.y = need + lift;
    return need;
  };

  // ---------- 腕 IK ----------
  const _S = new THREE.Vector3(), _T = new THREE.Vector3(), _E = new THREE.Vector3(), _d = new THREE.Vector3(), _u = new THREE.Vector3();
  const _perp = new THREE.Vector3(), _pole = new THREE.Vector3(), _b = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
  const _eul = new THREE.Euler(0, 0, 0, 'XZY');
  const L1 = D.upper, L2 = D.fore + 0.05;
  function solveArm(s) {
    const ik = sk.ik[s]; if (ik.w <= 0.001) return;
    const A = arms[s]; const sx = A.sx;
    chest.updateMatrixWorld(true);
    _S.copy(A.arm.position);
    _T.copy(ik.t); chest.worldToLocal(_T);
    // 肘の向き（胸ローカル）: 既定は外側・下
    if (ik.pole.lengthSq() > 0) { _pole.copy(ik.pole); } else { _pole.set(sx * 0.7, -0.8, -0.2); }
    chest.getWorldQuaternion(_q); _q.invert();
    if (ik.pole.lengthSq() > 0) _pole.applyQuaternion(_q);
    _d.subVectors(_T, _S);
    let dist = _d.length(); if (dist < 1e-4) return;
    const dir = _d.clone().divideScalar(dist);
    dist = clamp(dist, Math.abs(L1 - L2) + 0.02, L1 + L2 - 0.004);
    const a = (L1 * L1 - L2 * L2 + dist * dist) / (2 * dist);
    const h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
    _perp.copy(_pole).addScaledVector(dir, -_pole.dot(dir));
    if (_perp.lengthSq() < 1e-6) _perp.set(0, -1, 0).addScaledVector(dir, dir.y);
    _perp.normalize();
    _E.copy(_S).addScaledVector(dir, a).addScaledVector(_perp, h);
    _u.subVectors(_E, _S).normalize();
    const cosInt = (L1 * L1 + L2 * L2 - dist * dist) / (2 * L1 * L2);
    const elbow = Math.PI - Math.acos(clamp(cosInt, -1, 1));
    // 上腕の向き u = (sinφ, -cosφ cosθ, -cosφ sinθ)
    const phi = Math.asin(clamp(_u.x, -1, 1));
    const cphi = Math.cos(phi);
    const theta = cphi > 1e-3 ? Math.atan2(-_u.z, -_u.y) : 0;
    // 前腕の曲がる向き（上腕に垂直な成分）
    _b.subVectors(_T, _E);
    _b.addScaledVector(_u, -_b.dot(_u));
    let psi = 0;
    if (_b.lengthSq() > 1e-8) {
      _b.normalize();
      _eul.set(theta, 0, phi, 'XZY'); _q2.setFromEuler(_eul).invert();
      _b.applyQuaternion(_q2);
      psi = Math.atan2(_b.x, _b.z);
    }
    const w = ik.w;
    const cur = { fl: -A.arm.rotation.x, ab: sx * A.arm.rotation.z, ro: sx * A.arm.rotation.y, el: -A.fore.rotation.x };
    const tgt = { fl: -theta, ab: sx * phi, ro: sx * psi, el: elbow };
    // 角度の巻き戻りを避けて補間
    const wrapTo = (a, b) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return a + d; };
    const fl = lerp(cur.fl, wrapTo(cur.fl, tgt.fl), w), ab = lerp(cur.ab, tgt.ab, w), ro = lerp(cur.ro, wrapTo(cur.ro, tgt.ro), w), el = lerp(cur.el, tgt.el, w);
    A.arm.rotation.set(-fl, sx * ro, sx * ab, 'XZY');
    A.fore.rotation.set(-el, 0, 0);
  }
  sk.solveIK = function () { solveArm('l'); solveArm('r'); };
  sk.clearIK = function () { sk.ik.l.w = 0; sk.ik.r.w = 0; sk.look.w = 0; };

  // 頭の向きを目標に
  const _h = new THREE.Vector3();
  sk.applyLook = function () {
    if (sk.look.w <= 0.001) return;
    chest.updateMatrixWorld(true);
    head.getWorldPosition(_h);
    _T.copy(sk.look.t).sub(_h);
    chest.getWorldQuaternion(_q); _q.invert(); _T.applyQuaternion(_q);
    const yaw = clamp(Math.atan2(_T.x, _T.z), -1.25, 1.25);
    const pit = clamp(Math.atan2(-_T.y, Math.hypot(_T.x, _T.z)), -0.7, 0.8);
    const w = sk.look.w;
    const cy = head.rotation.y / 0.6, cp = head.rotation.x / 0.6;
    const ny = lerp(cy, yaw, w), np = lerp(cp, pit, w);
    neck.rotation.y = ny * 0.4; neck.rotation.x = np * 0.4;
    head.rotation.y = ny * 0.6; head.rotation.x = np * 0.6;
  };

  // ---------- 顔の差し替え ----------
  sk.setFace = function (img) {
    const c = makeFaceCanvas(img, sk.faceSkin, cfg.faceVariant ?? (isMan ? 0 : 1));
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    faceMat.map = t; faceMat.emissiveMap = t; faceMat.emissiveIntensity = img ? 0.5 : 0.22; faceMat.needsUpdate = true;
    sk.faceTex.dispose(); sk.faceTex = t;
  };

  // ---------- スカート・ポニーテールの更新 ----------
  const _w = new THREE.Vector3();
  sk.updateSecondary = function (dt, time) {
    if (sk.skirt) {
      const k = sk.skirt;
      k.t = time;
      const cen = clamp(Math.abs(sk.spinRate) / 2600, 0, 1.0);
      k.spin += (cen - k.spin) * Math.min(1, dt * 8);
      const c = k.spin;
      const p = sk.pose;
      // 脚の挙げ具合（骨盤ローカルの向き）
      const legDir = [];
      for (const s of ['l', 'r']) {
        const hf = p[IDX[s + 'HipFlex']] * D2R, ab = p[IDX[s + 'HipAbd']] * D2R * legs[s].sx;
        const dx = Math.sin(ab), dy = -Math.cos(ab) * Math.cos(hf), dz = Math.cos(ab) * Math.sin(hf);
        const elev = Math.acos(clamp(-dy, -1, 1));
        legDir.push({ dx, dz, e: clamp((elev - 0.45) / 0.9, 0, 1.2) });
      }
      const pp = p[IDX.pelvisPitch] * D2R;
      const { RS, RN } = k;
      const layerParams = [
        { r0: 0.125, r1: 0.285, drop: 0.255, flare: 0.35, wave: 0.025, scal: 0.02, ph: 0 },
        { r0: 0.13, r1: 0.335, drop: 0.285, flare: 0.5, wave: 0.055, scal: 0.045, ph: 1.7 },
      ];
      k.layers.forEach((Ly, li) => {
        const LP = layerParams[li], pos = Ly.pos;
        for (let i = 0; i < RN; i++) {
          const f = i / (RN - 1);
          const baseR = lerp(LP.r0, LP.r1, Math.pow(f, 0.85));
          const y = 0.045 - f * LP.drop;
          for (let j = 0; j < RS; j++) {
            const a = (j / RS) * Math.PI * 2;
            const sx = Math.sin(a), cz = Math.cos(a);
            let r = baseR * (1 + c * LP.flare * f * f) * (1 + LP.wave * f * Math.sin(a * 5 + time * (3.1 - li * 0.7) + c * 4 + LP.ph));
            r *= 1 + LP.scal * f * f * Math.sin(a * 14 + LP.ph);   // 裾のスカラップ
            let yy = y + c * 0.06 * f * f - (li ? 0.012 * f * Math.sin(a * 9 + time * 2.4) : 0);
            for (const L of legDir) {
              const dot = Math.max(0, sx * L.dx + cz * L.dz) / (Math.hypot(L.dx, L.dz) + 1e-3);
              yy += Math.pow(dot, 1.5) * L.e * 0.2 * f * f * Math.min(1, Math.hypot(L.dx, L.dz) * 2.2);
              r += Math.pow(dot, 1.5) * L.e * 0.05 * f;
            }
            const o = (i * RS + j) * 3;
            pos[o] = sx * r * 1.12; pos[o + 1] = yy; pos[o + 2] = cz * r;
          }
        }
        Ly.geo.attributes.position.needsUpdate = true;
        Ly.geo.computeVertexNormals();
        Ly.geo.computeBoundingSphere();
      });
      // 裾のリング
      const f = 1;
      const hemR = baseHem(c);
      k.hemRing.position.set(0, 0.045 - 0.255 + c * 0.06, 0);
      k.hemRing.scale.set(hemR * 1.12, hemR, 1);
      k.hemRing.visible = !sk.body;
    }
    if (sk.tail) {
      const t = sk.tail;
      head.updateMatrixWorld(true);
      const anchor = _w.set(0, 0.095, -0.075); head.localToWorld(anchor);
      const segLen = 0.085 * scale;
      if (!t.init) { for (let i = 0; i < 5; i++) { t.p[i].copy(anchor).y -= i * segLen; t.q[i].copy(t.p[i]); } t.init = true; }
      // verlet
      for (let i = 1; i < 5; i++) {
        const p = t.p[i], q = t.q[i];
        const vx = (p.x - q.x) * 0.9, vy = (p.y - q.y) * 0.9, vz = (p.z - q.z) * 0.9;
        q.copy(p);
        p.x += vx; p.y += vy - 9.8 * dt * dt * 0.8; p.z += vz;
      }
      t.p[0].copy(anchor);
      for (let it = 0; it < 4; it++) {
        t.p[0].copy(anchor);
        for (let i = 1; i < 5; i++) {
          const a = t.p[i - 1], b = t.p[i];
          const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
          const d = Math.hypot(dx, dy, dz) || 1e-6;
          const k = (d - segLen) / d;
          if (i === 1) { b.x -= dx * k; b.y -= dy * k; b.z -= dz * k; } else { a.x += dx * k * 0.5; a.y += dy * k * 0.5; a.z += dz * k * 0.5; b.x -= dx * k * 0.5; b.y -= dy * k * 0.5; b.z -= dz * k * 0.5; }
        }
      }
      const up = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3();
      for (let i = 0; i < 4; i++) {
        dir.subVectors(t.p[i + 1], t.p[i]);
        const m = t.segs[i];
        m.position.copy(t.p[i]).addScaledVector(dir, 0.5);
        m.quaternion.setFromUnitVectors(up, dir.normalize());
        m.scale.setScalar(scale);
      }
      { const scr = t.group.getObjectByName('scrunchie'); if (scr) { scr.position.copy(t.p[0]).addScaledVector(dir.subVectors(t.p[1], t.p[0]), 0.35); scr.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir.normalize()); scr.scale.setScalar(scale); } }
    }
  };
  function baseHem() { return 0.285 * (1 + sk.skirt.spin * 0.35); }

  // ---------- 位置決め ----------
  // yaw 等は度。free=true のとき y は pelvis の高さを直接指定
  sk.place = function (x, z, o = {}) {
    root.position.x = x; root.position.z = z;
    root.rotation.set((o.pitch ?? 0) * D2R, (o.yaw ?? 0) * D2R, (o.roll ?? 0) * D2R, 'YXZ');
    if (o.free) { root.position.y = o.y; root.updateMatrixWorld(true); }
    else sk.ground(o.lift ?? 0);
  };
  sk.finish = function () {
    sk.solveIK(); sk.applyLook();
    root.updateMatrixWorld(true);
    for (const s of ['l', 'r']) {
      legs[s].foot.localToWorld(sk.bladePoints[s].set(0, -0.172, 0.02));
      legs[s].foot.localToWorld(sk.tipPoints[s].set(0, -0.15, 0.19));
    }
    if (sk.syncBody) sk.syncBody();
  };
  // 刃のきらり: 速く動くほど光る
  sk.updateGlint = function (dt, time) {
    for (const s of ['l', 'r']) {
      const L = legs[s], tp = sk.tipPoints[s];
      if (dt > 1e-4) { const v = L.prev.distanceTo(tp) / dt; L.sp += (Math.min(v, 14) - L.sp) * Math.min(1, dt * 10); }
      L.prev.copy(tp);
      const k = clamp((L.sp - 1.2) / 5, 0, 1) * (0.55 + 0.45 * Math.sin(time * 21 + L.ph * 3));
      L.glint.material.opacity = k; L.glint.scale.setScalar((0.06 + 0.4 * k) / scale);
    }
  };
  sk.wrist = (s, out) => arms[s].fore.localToWorld(out.set(0, -D.fore - 0.03, 0));
  sk.pelvisWorld = (out) => pelvis.getWorldPosition(out);
  sk.dispose = function () {
    root.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) { const m = Array.isArray(o.material) ? o.material : [o.material]; m.forEach((x) => { for (const k in x) if (x[k] && x[k].isTexture) x[k].dispose(); x.dispose(); }); } });
  };
  return sk;
}

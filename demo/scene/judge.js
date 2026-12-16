// 判定の可視化: リプレイ中に「回転は足りたか・着氷の向き・高さ・腕・同時性」を 3D 空間の線・弧・数字で出す
import * as THREE from 'three';
import { D2R, R2D, clamp, smooth, wrap180 } from './util.js';
import { IDX } from './rig.js';

const GOOD = 0x59ffb0, WARN = 0xffc857, BAD = 0xff5470, INFO = 0x6fd8ff, WHITE = 0xffffff;
const FONT = '"Hiragino Sans","Noto Sans JP","Helvetica Neue",Arial,sans-serif';
const fwd = (yawRad) => [Math.sin(yawRad), Math.cos(yawRad)];

// 技の名前（playElement の type）→ 判定の種類
export const EYE_ALIAS = { jump: 'jump', throw: 'throw', twist: 'twist', lift: 'lift', spin: 'spin', deathspiral: 'deathspiral', ds: 'deathspiral', step: 'step' };

// 回転不足の読み方（ISU の基準）
export function underRotVerdict(deg) {
  if (deg <= 0.5) return { code: 'full', text: '回転は足りた', sub: 'ぴったり着氷', color: GOOD, css: '#59ffb0' };
  if (deg <= 90) return { code: 'quarter', text: '1/4 回転の線の内側', sub: '回転不足にはならない', color: GOOD, css: '#59ffb0' };
  if (deg <= 180) return { code: 'under', text: '回転不足 ＜', sub: '1/4 回転の線を越えた', color: WARN, css: '#ffc857' };
  return { code: 'down', text: 'ダウングレード ＜＜', sub: '半回転以上たりない', color: BAD, css: '#ff5470' };
}

// ---- 数字の札（Sprite）----
function makeLabel(scene, w = 512, h = 176) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false });
  const sp = new THREE.Sprite(mat); sp.layers.set(1); sp.renderOrder = 999; sp.visible = false; sp.frustumCulled = false;
  scene.add(sp);
  const L = { sp, c, tex, mat, key: '', aspect: w / h, k: 0.2 };
  L.set = (lines, accent = '#6fd8ff', key = null) => {
    const kk = key ?? JSON.stringify([lines, accent]);
    if (kk === L.key) return; L.key = kk;
    const g = c.getContext('2d'); g.clearRect(0, 0, w, h);
    g.fillStyle = 'rgba(6,10,34,0.78)'; g.beginPath(); g.roundRect(6, 6, w - 12, h - 12, 26); g.fill();
    g.strokeStyle = accent; g.lineWidth = 5; g.shadowColor = accent; g.shadowBlur = 14; g.beginPath(); g.roundRect(6, 6, w - 12, h - 12, 26); g.stroke(); g.shadowBlur = 0;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const n = lines.length; const hs = lines.map((l) => l.s);
    const tot = hs.reduce((a, b) => a + b * 1.15, 0); let y = (h - tot) / 2;
    for (const l of lines) {
      g.font = `900 ${l.s}px ${FONT}`; g.fillStyle = l.c || '#fff';
      y += l.s * 0.575; g.fillText(l.t, w / 2, y); y += l.s * 0.575;
    }
    tex.needsUpdate = true;
  };
  L.place = (v, cam, k = 0.14, a = 1) => {
    sp.visible = a > 0.01; if (!sp.visible) return;
    sp.position.copy(v);
    const d = cam.position.distanceTo(v);
    const hh = Math.max(0.25, d * k);
    sp.scale.set(hh * L.aspect, hh, 1);
    mat.opacity = a;
  };
  L.hide = () => { sp.visible = false; };
  return L;
}

export function createJudge(scene, getSkaters, camera) {
  const root = new THREE.Group(); root.renderOrder = 998; scene.add(root);
  const cylG = new THREE.CylinderGeometry(1, 1, 1, 6, 1, false);
  const mats = new Map();
  const mat = (color, top) => {
    const k = color + (top ? 't' : 'i');
    if (!mats.has(k)) mats.set(k, new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(1.25), transparent: true, depthTest: !top, depthWrite: false, toneMapped: false, fog: false }));
    return mats.get(k);
  };
  // 線（円柱）の使い回し
  const segs = []; let segN = 0;
  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
  function seg(ax, ay, az, bx, by, bz, r = 0.02, color = WHITE, alpha = 1, top = true) {
    let m = segs[segN];
    if (!m) { m = new THREE.Mesh(cylG, mat(color, top)); m.layers.set(1); m.renderOrder = 998; m.frustumCulled = false; root.add(m); segs.push(m); }
    segN++;
    m.visible = true; m.material = mat(color, top); m.material.opacity = alpha;
    _a.set(ax, ay, az); _b.set(bx, by, bz); _d.subVectors(_b, _a); const len = _d.length();
    if (len < 1e-5) { m.visible = false; return; }
    m.position.copy(_a).addScaledVector(_d, 0.5); m.scale.set(r, len, r);
    m.quaternion.setFromUnitVectors(_up, _d.multiplyScalar(1 / len));
  }
  // 氷上の弧（リング状の帯）と扇
  function sectorMesh(n = 48) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((n + 1) * 2 * 3), 3));
    const idx = []; for (let i = 0; i < n; i++) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 2, k + 1, k + 3); }
    g.setIndex(idx);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: WARN, transparent: true, opacity: 0.4, side: THREE.DoubleSide, depthTest: false, depthWrite: false, toneMapped: false, fog: false }));
    m.layers.set(1); m.renderOrder = 997; m.frustumCulled = false; m.visible = false; m.userData.n = n; root.add(m);
    return m;
  }
  function setSector(m, cx, cz, r0, r1, yaw0, yaw1, y, color, alpha) {
    const n = m.userData.n, p = m.geometry.attributes.position;
    for (let i = 0; i <= n; i++) {
      const a = yaw0 + (yaw1 - yaw0) * (i / n), s = Math.sin(a), c = Math.cos(a);
      p.setXYZ(i * 2, cx + s * r0, y, cz + c * r0); p.setXYZ(i * 2 + 1, cx + s * r1, y, cz + c * r1);
    }
    p.needsUpdate = true; m.material.color.setHex(color).multiplyScalar(1.2); m.material.opacity = alpha; m.visible = true;
  }
  const secFill = sectorMesh(), secRing = sectorMesh(), ringA = sectorMesh(96), ringB = sectorMesh(96);

  const L = {};
  const label = (id) => (L[id] ??= makeLabel(root));
  // 目盛りの数字（固定文字）
  const tickLabels = [1, 2, 3].map((m) => { const l = makeLabel(root, 160, 90); l.set([{ t: m + ' m', s: 46, c: '#cfe9ff' }], '#6fd8ff'); return l; });

  const S = { on: false, type: null, anchor: null, side: null, lastEl: null, maxH: 0, manY0: 0 };

  function reset() { S.anchor = null; S.side = null; S.maxH = 0; }
  function hideAll() {
    for (const m of segs) m.visible = false;
    for (const k in L) L[k].hide();
    for (const l of tickLabels) l.hide();
    secFill.visible = secRing.visible = ringA.visible = ringB.visible = false;
  }

  // 肘の角度（度）。IK 後の実際の姿勢から
  const elbowDeg = (sk, s) => clamp(-sk.arms[s].fore.rotation.x * R2D, 0, 180);

  const _p = new THREE.Vector3(), _q = new THREE.Vector3(), _h = new THREE.Vector3();
  const headPos = (sk, out, up = 0) => { sk.head.updateWorldMatrix(true, false); sk.head.getWorldPosition(out); out.y += up; return out; };

  // 1 フレームぶん。ctx = 実行中の技 {el,t,job}。判定を出さないとき ctx = null
  function update(ctx, dt) {
    segN = 0;
    const kind = ctx && ctx.el.judge ? ctx.el.judge.kind : null;
    const type = ctx ? ctx.job.type : null;
    const want = S.on && ctx && kind && (S.type == null || EYE_ALIAS[S.type] === type);
    if (!want) { hideAll(); S.lastEl = null; return; }
    const { man, woman } = getSkaters();
    const j = ctx.el.judge, t = ctx.t;
    if (S.lastEl !== ctx.el) { S.lastEl = ctx.el; reset(); }
    if (t < j.t1 - 0.02) S.anchor = null;
    const fade = smooth((t - (j.t0 - 0.7)) / 0.35) * (1 - smooth((t - (ctx.el.dur - 0.35)) / 0.35)) || 0;
    if (fade <= 0.01) { hideAll(); return; }
    for (const m of tickLabels) m.hide();
    secFill.visible = secRing.visible = ringA.visible = ringB.visible = false;
    const midx = (man.root.position.x + woman.root.position.x) / 2, midz = (man.root.position.z + woman.root.position.z) / 2;

    // ---- 回転の数字（ジャンプ・スロー・ツイスト）----
    if (kind === 'rot') {
      const rotating = j.who === 'both' ? [man, woman] : [j.who === 'man' ? man : woman];
      const deg = j.rot(t), shown = Math.abs(deg) / 360;
      const landed = t >= j.t1 - 0.02;
      const v = headPos(rotating[0], _p, 0.55);
      if (j.who === 'both') { headPos(rotating[1], _q, 0.55); v.add(_q).multiplyScalar(0.5); }
      const tgt = j.target / 360;
      const col = landed ? underRotVerdict(j.under).css : '#6fd8ff';
      label('rot').set([{ t: shown.toFixed(1) + ' / ' + tgt.toFixed(1) + ' 回転', s: 62, c: '#fff' }, { t: landed ? Math.round(deg) + '° まわった' : '空中で回転中', s: 34, c: col }], col, 'rot' + shown.toFixed(1) + landed + Math.round(deg));
      label('rot').place(v.clone().add(_h.set(0, 0.2, 0)), camera, 0.075, fade);
      // 空中の高さ
      if (!landed && t >= j.t0 && j.who !== 'man') {
        let y = 1e9; for (const sk of rotating) for (const s of ['l', 'r']) y = Math.min(y, sk.bladePoints[s].y);
        S.maxH = Math.max(S.maxH, y);
      }
      if (j.height) heightRuler(ctx, man, woman, j, fade);
      if (j.arms) armLines(man, fade, true);
      // 着氷の判定図
      if (landed && (j.under != null) && !j.height) landingDiagram(ctx, j, rotating[0], fade);
      else if (landed && j.height) caughtNote(woman, fade);
    } else if (kind === 'lift') {
      heightRuler(ctx, man, woman, j, fade);
      armLines(man, fade, true);
      const turns = j.turns(t);
      headPos(man, _p, 0.4);
      label('turn').set([{ t: '男性が ' + turns.toFixed(1) + ' 周', s: 52, c: '#fff' }, { t: '持ち上げたまま回る', s: 32, c: '#6fd8ff' }], '#6fd8ff', 'turn' + turns.toFixed(1));
      label('turn').place(_p.clone().add(_h.set(-0.9, -0.1, 0)), camera, 0.06, fade * smooth((t - j.t0) / 0.3));
    } else if (kind === 'ds') {
      deathSpiral(ctx, man, woman, j, fade);
    } else if (kind === 'spin') {
      spinSync(ctx, man, woman, j, fade);
    }
    // 上に載せる数字の札が複数ある場合は重ならないよう個別に place 済み
  }

  // 高さの定規
  function heightRuler(ctx, man, woman, j, fade) {
    const t = ctx.t;
    if (!S.side) {
      const cam = camera.position; const dx = midOf(man, woman, 'x') - cam.x, dz = midOf(man, woman, 'z') - cam.z; const d = Math.hypot(dx, dz) || 1;
      S.side = { x: -dz / d, z: dx / d };
      // 進行方向（技の途中は男性の向き）に対し、カメラ側ではなく手前の外側へ
    }
    const mx = man.root.position.x + S.side.x * 1.7, mz = man.root.position.z + S.side.z * 1.7;
    const top = 3.2;
    seg(mx, 0, mz, mx, top, mz, 0.012, INFO, 0.85 * fade, true);
    for (let i = 0; i <= 6; i++) { const y = i * 0.5; const w = i % 2 === 0 ? 0.2 : 0.1; seg(mx - w, y, mz, mx + w, y, mz, 0.008, INFO, 0.7 * fade, true); }
    tickLabels.forEach((l, i) => { l.place(_p.set(mx + 0.45, i + 1, mz), camera, 0.04, fade); });
    // 女性の高さ（骨盤）
    const hy = woman.root.position.y;
    S.maxH = Math.max(S.maxH, hy);
    const wp = woman.root.position;
    const col = hy > 1.6 ? WARN : INFO;
    seg(mx, hy, mz, wp.x, hy, wp.z, 0.012, col, 0.9 * fade, true);
    // 男性の頭の高さ
    man.head.updateWorldMatrix(true, false); man.head.getWorldPosition(_q);
    seg(mx - 0.25, _q.y, mz, _q.x, _q.y, _q.z, 0.007, 0x9bb7ff, 0.65 * fade, true);
    label('mh').set([{ t: '男性の頭', s: 40, c: '#cfe0ff' }], '#9bb7ff', 'mh');
    label('mh').place(_p.set(mx - 0.75, _q.y, mz), camera, 0.055, fade);
    label('h').set([{ t: '高さ ' + hy.toFixed(2) + ' m', s: 58, c: '#fff' }, { t: '最高 ' + S.maxH.toFixed(2) + ' m', s: 32, c: '#ffc857' }], '#ffc857', 'h' + hy.toFixed(2) + S.maxH.toFixed(2));
    label('h').place(_p.set(mx, hy + 0.4, mz), camera, 0.07, fade);
  }
  const midOf = (a, b, k) => (a.root.position[k] + b.root.position[k]) / 2;

  // 腕が伸びているか（男性の肩→手首）
  function armLines(man, fade, showLabel) {
    let sum = 0;
    for (const s of ['l', 'r']) {
      man.arms[s].arm.updateWorldMatrix(true, false); man.arms[s].arm.getWorldPosition(_p);
      man.wrist(s, _q);
      const e = elbowDeg(man, s); sum += e;
      seg(_p.x, _p.y, _p.z, _q.x, _q.y, _q.z, 0.018, e < 28 ? GOOD : WARN, 0.95 * fade, true);
    }
    const avg = sum / 2;
    if (showLabel) {
      man.wrist('l', _q); man.wrist('r', _p); _q.add(_p).multiplyScalar(0.5);
      const ok = avg < 28;
      label('arm').set([{ t: 'ひじ ' + Math.round(avg) + '°', s: 54, c: '#fff' }, { t: ok ? '腕がのびている' : 'まだ曲がっている', s: 32, c: ok ? '#59ffb0' : '#ffc857' }], ok ? '#59ffb0' : '#ffc857', 'arm' + Math.round(avg / 3));
      label('arm').place(_q.clone().add(_h.set(-0.0, 0.55, 0)), camera, 0.065, fade);
    }
  }
  function caughtNote(woman, fade) {
    headPos(woman, _p, 0.5);
    label('caught').set([{ t: '受け止めた', s: 54, c: '#fff' }, { t: '着氷の姿勢は男性の腕の中', s: 28, c: '#6fd8ff' }], '#6fd8ff', 'caught');
    label('caught').place(_p, camera, 0.065, fade);
  }

  // 着氷の判定図（氷の上に描く）
  function landingDiagram(ctx, j, sk, fade) {
    if (!S.anchor) {
      const bp = sk.bladePoints.l.y < sk.bladePoints.r.y ? sk.bladePoints.l : sk.bladePoints.r;
      S.anchor = { x: bp.x, z: bp.z, yaw: sk.root.rotation.y };
    }
    const an = S.anchor, def = j.under, v = underRotVerdict(def);
    const y = 0.035;
    const actual = an.yaw, ideal = an.yaw + def * D2R, quarter = ideal - Math.PI / 2;
    const Lr = 1.5;
    const line = (yaw, color, r, len = Lr, a = 1) => { const f = fwd(yaw); seg(an.x - f[0] * len * 0.35, y, an.z - f[1] * len * 0.35, an.x + f[0] * len, y, an.z + f[1] * len, r, color, a * fade, false); };
    line(ideal, WHITE, 0.012, Lr, 0.9);          // 理想の向き（進行方向）
    line(quarter, 0xff8fb0, 0.014, Lr * 0.85, 0.9); // 1/4 回転の線
    line(actual, v.color, 0.03, Lr * 1.05, 1);   // 実際の刃の向き
    // 扇（回転不足の度合い）
    if (def > 0.5) {
      setSector(secFill, an.x, an.z, 0.02, 0.95, actual, ideal, y - 0.002, v.color, 0.32 * fade);
      setSector(secRing, an.x, an.z, 0.93, 0.99, actual, ideal, y, v.color, 0.95 * fade);
    }
    setSector(ringA, an.x, an.z, 0.0, 0.0, 0, 0, y, WHITE, 0); ringA.visible = false;
    const lp = (yaw, r) => { const f = fwd(yaw); return _p.set(an.x + f[0] * r, 0.12, an.z + f[1] * r); };
    label('lq').set([{ t: '1/4 回転の線', s: 44, c: '#ffb3c9' }], '#ff8fb0', 'lq');
    label('lq').place(lp(quarter, Lr * 0.95).clone(), camera, 0.05, fade);
    label('li').set([{ t: '理想の向き', s: 44, c: '#fff' }], '#ffffff', 'li');
    label('li').place(lp(ideal, Lr * 1.08).clone(), camera, 0.065, fade);
    const mid = actual + (ideal - actual) * 0.5;
    label('ld').set([{ t: def <= 0.5 ? 'ぴったり 0°' : '回転不足 ' + Math.round(def) + '°', s: 62, c: '#fff' }, { t: v.text, s: 36, c: v.css }, { t: v.sub, s: 26, c: '#cfe0ff' }], v.css, 'ld' + Math.round(def));
    label('ld').place(lp(mid, 1.15).clone().add(_h.set(0, 0.55, 0)), camera, 0.075, fade);
  }

  // デススパイラル: 女性の頭の高さ・男性の軸
  function deathSpiral(ctx, man, woman, j, fade) {
    const t = ctx.t;
    const a = smooth((t - j.t0) / 0.3) * (1 - smooth((t - 3.1) / 0.3));
    if (a < 0.02) return;
    woman.head.updateWorldMatrix(true, false); woman.head.getWorldPosition(_p);
    const hy = _p.y;
    const mp = man.root.position;
    const col = hy < 0.45 ? GOOD : WARN;
    seg(_p.x, hy, _p.z, _p.x, 0.02, _p.z, 0.014, col, 0.95 * fade * a, true);
    seg(_p.x - 0.18, hy, _p.z, _p.x + 0.18, hy, _p.z, 0.014, col, 0.95 * fade * a, true);
    label('dsh').set([{ t: '頭の高さ ' + hy.toFixed(2) + ' m', s: 56, c: '#fff' }, { t: hy < 0.45 ? '氷にとても近い' : 'もっと低くできる', s: 30, c: hy < 0.45 ? '#59ffb0' : '#ffc857' }], hy < 0.45 ? '#59ffb0' : '#ffc857', 'dsh' + hy.toFixed(2));
    label('dsh').place(_p.clone().add(_h.set(0, 0.42, 0)), camera, 0.065, fade * a);
    // 男性の軸: 足元のリングと円軌道
    if (!S.anchor && t > 1.3) S.anchor = { x: mp.x, z: mp.z };
    const ax = S.anchor ? S.anchor.x : mp.x, az = S.anchor ? S.anchor.z : mp.z;
    const drift = S.anchor ? Math.hypot(mp.x - ax, mp.z - az) : 0;
    const R = Math.hypot(_p.x - mp.x, _p.z - mp.z);
    setSector(ringA, mp.x, mp.z, 0.19, 0.23, 0, Math.PI * 2, 0.04, 0xffd36a, 0.9 * fade * a);
    setSector(ringB, mp.x, mp.z, Math.max(0.1, R - 0.018), R + 0.018, 0, Math.PI * 2, 0.04, INFO, 0.55 * fade * a);
    label('dsp').set([{ t: '男性の軸', s: 50, c: '#fff' }, { t: 'ぶれ ' + (drift * 100).toFixed(0) + ' cm', s: 32, c: drift < 0.25 ? '#59ffb0' : '#ffc857' }], '#ffd36a', 'dsp' + Math.round(drift * 20));
    label('dsp').place(_q.set(mp.x - 0.3, 1.35, mp.z), camera, 0.065, fade * a);
  }

  // スピン: 回転数と 2 人の同時性
  function spinSync(ctx, man, woman, j, fade) {
    const t = ctx.t;
    const a = smooth((t - 0.9) / 0.3) * (1 - smooth((t - 3.3) / 0.3));
    if (a < 0.02) return;
    const revs = j.revs(t);
    headPos(man, _p, 0.45); headPos(woman, _q, 0.45);
    label('sr').set([{ t: revs.toFixed(1) + ' 回転', s: 66, c: '#fff' }, { t: '2 人合わせて回る', s: 30, c: '#6fd8ff' }], '#6fd8ff', 'sr' + revs.toFixed(1));
    label('sr').place(_p.clone().add(_q).multiplyScalar(0.5).add(_h.set(0, 0.4, 0)), camera, 0.075, fade * a);
    // 向きの矢印（頭の高さ）
    man.head.updateWorldMatrix(true, false); woman.head.updateWorldMatrix(true, false);
    man.head.getWorldPosition(_p); woman.head.getWorldPosition(_q);
    const ym = man.root.rotation.y, yw = woman.root.rotation.y;
    const fm = fwd(ym), fw = fwd(yw), len = 0.7;
    seg(_p.x, _p.y, _p.z, _p.x + fm[0] * len, _p.y, _p.z + fm[1] * len, 0.016, INFO, 0.95 * fade * a, true);
    seg(_q.x, _q.y, _q.z, _q.x + fw[0] * len, _q.y, _q.z + fw[1] * len, 0.016, 0xff8fd0, 0.95 * fade * a, true);
    seg(_p.x, _p.y, _p.z, _q.x, _q.y, _q.z, 0.008, 0xffffff, 0.4 * fade * a, true);
    const d = Math.abs(wrap180((yw - ym) * R2D));
    const rate = Math.max(1, Math.abs(j.rateDegS));
    const ms = (Math.min(d, 90) / rate) * 1000;
    const ok = d < 30;
    label('ss').set([{ t: 'そろい ずれ ' + Math.round(d) + '°', s: 50, c: '#fff' }, { t: '約 ' + Math.round(ms) + ' ミリ秒' + (ok ? '  ほぼ同時' : '  ずれている'), s: 30, c: ok ? '#59ffb0' : '#ffc857' }], ok ? '#59ffb0' : '#ffc857', 'ss' + Math.round(d));
    label('ss').place(_p.clone().add(_q).multiplyScalar(0.5).add(_h.set(0, -0.55, 0)), camera, 0.065, fade * a);
  }

  // 止めた瞬間の数値
  function measure(ctx, phase) {
    const out = { rotationDeg: 0, underRotDeg: 0, heightM: 0, syncMs: 0, kind: null, type: ctx.job.type, phase, verdict: null, elbowDeg: 0 };
    const j = ctx.el.judge; if (!j) return out;
    const { man, woman } = getSkaters();
    out.kind = j.kind;
    if (j.kind === 'rot') {
      out.rotationDeg = Math.round(j.rot(ctx.t));
      out.underRotDeg = Math.round(j.under || 0);
      out.verdict = underRotVerdict(out.underRotDeg).code;
      if (j.height) out.heightM = +woman.root.position.y.toFixed(2);
      else { let y = 1e9; const who = j.who === 'both' ? [man, woman] : [woman]; for (const sk of who) for (const s of ['l', 'r']) y = Math.min(y, sk.bladePoints[s].y); out.heightM = +Math.max(0, y).toFixed(2); }
      if (j.arms) out.elbowDeg = Math.round((elbowDeg(man, 'l') + elbowDeg(man, 'r')) / 2);
    } else if (j.kind === 'lift') {
      out.heightM = +woman.root.position.y.toFixed(2); out.rotationDeg = Math.round(j.turns(ctx.t) * 360);
      out.elbowDeg = Math.round((elbowDeg(man, 'l') + elbowDeg(man, 'r')) / 2);
    } else if (j.kind === 'ds') {
      woman.head.updateWorldMatrix(true, false); woman.head.getWorldPosition(_p); out.heightM = +_p.y.toFixed(2);
    } else if (j.kind === 'spin') {
      out.rotationDeg = Math.round(j.revs(ctx.t) * 360);
      const d = Math.abs(wrap180((woman.root.rotation.y - man.root.rotation.y) * R2D));
      out.syncMs = Math.round((Math.min(d, 90) / Math.max(1, Math.abs(j.rateDegS))) * 1000);
    }
    return out;
  }

  return {
    root, update, measure, reset,
    setOn(on, type = null) { S.on = !!on; S.type = type; if (!S.on) hideAll(); },
    get on() { return S.on; },
    dispose() { scene.remove(root); cylG.dispose(); for (const m of mats.values()) m.dispose(); for (const k in L) { L[k].tex.dispose(); L[k].mat.dispose(); scene.remove(L[k].sp); } for (const m of [secFill, secRing, ringA, ringB]) { m.geometry.dispose(); m.material.dispose(); } },
  };
}

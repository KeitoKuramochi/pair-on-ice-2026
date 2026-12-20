// 演技の振付: 実際のペア競技の技術に基づく関節ポーズのキーフレームとルートモーション
// 角度は度。正 = 前 / 外 / 曲げ（左右対称）。ルート座標: f = 進行方向、l = 左、yaw は進行方向からの相対（+ = 左回り）
import * as THREE from 'three';
import { D2R, clamp, lerp, smooth, smoother, step, Track, loopSpline, integrate, wrap180 } from './util.js';
import { P, IDX, NK, mixPose, mirrorPose } from './rig.js';

export class St {
  constructor() {
    this.pose = new Float32Array(NK);
    this.ik = { l: null, r: null };
    this.reset();
  }
  reset() {
    this.f = 0; this.l = 0; this.yaw = 0; this.lift = 0; this.pitch = 0; this.roll = 0;
    this.free = false; this.y = 0; this.spin = 0; this.look = null;
    this.ik.l = null; this.ik.r = null;
  }
}

// 判定の可視化用: 関数 f の区間 [a,b] での進み具合（0..1）
const frac = (f, a, b, t) => { const d = f(b) - f(a); return Math.abs(d) < 1e-6 ? 0 : clamp((f(clamp(t, a, b)) - f(a)) / d, 0, 1); };

// ---------------- ポーズ部品 ----------------
const arms = (la, lf, le, ra, rf, re, lr = 0, rr = 0) => ({ lShAbd: la, lShFlex: lf, lElbow: le, rShAbd: ra, rShFlex: rf, rElbow: re, lShRot: lr, rShRot: rr });
const leg = (s, flex, abd, knee, ankle = 0, level = 1, rot = 0) => ({ [s + 'HipFlex']: flex, [s + 'HipAbd']: abd, [s + 'Knee']: knee, [s + 'Ankle']: ankle, [s + 'Level']: level, [s + 'HipRot']: rot });
const pose = (...parts) => P(Object.assign({}, ...parts));
const armsBoth = (abd, flex, el) => arms(abd, flex, el, abd, flex, el);

// ---------------- ストローク（滑走） ----------------
const SC = {
  flex: [20, 21, 20, 17, 13, 6, -8, -16, -11, 8],
  abd: [1, 0, 1, 2, 5, 14, 28, 33, 20, 7],
  knee: [40, 44, 45, 43, 37, 26, 10, 4, 18, 36],
  ankle: [0, 0, 0, 0, 2, 8, 22, 32, 22, 8],
  level: [1, 1, 1, 1, 1, 0.85, 0.3, 0, 0.2, 0.7],
};
const _sp = new Float32Array(NK);
export function strokePose(phase, o = {}) {
  const amp = o.amp ?? 1, man = o.man ?? true, hold = o.hold ?? false;
  const a = _sp; a.set(P({}));
  const set = (k, v) => { a[IDX[k]] = v; };
  for (const [s, ph] of [['l', phase], ['r', phase + 0.5]]) {
    set(s + 'HipFlex', loopSpline(SC.flex, ph));
    set(s + 'HipAbd', Math.max(0, loopSpline(SC.abd, ph)) * amp);
    set(s + 'Knee', loopSpline(SC.knee, ph) * (0.7 + 0.3 * amp));
    set(s + 'Ankle', Math.max(0, loopSpline(SC.ankle, ph)));
    set(s + 'Level', clamp(loopSpline(SC.level, ph), 0, 1));
  }
  const c = Math.cos(Math.PI * 2 * (phase - 0.15)), sn = Math.sin(Math.PI * 2 * (phase - 0.15));
  set('pelvisX', 0.032 * c * amp); set('pelvisRoll', -2.5 * c); set('spineRoll', 2.5 * c);
  set('spineYaw', 6 * sn * amp); set('pelvisYaw', -3 * sn * amp);
  set('spinePitch', man ? 11 : 13); set('headPitch', -7); set('headYaw', -3 * sn);
  const asn = Math.sin(Math.PI * 2 * phase);
  set('lShFlex', 10 + 13 * asn * amp); set('rShFlex', 10 - 13 * asn * amp);
  set('lShAbd', 30 + 5 * c); set('rShAbd', 30 - 5 * c);
  set('lElbow', 20); set('rElbow', 20);
  if (hold === 'man') { set('lShAbd', 58); set('lShFlex', 16); set('lElbow', 14); set('rShAbd', 28); set('rShFlex', 34); set('rElbow', 40); }
  if (hold === 'woman') { set('rShAbd', 58); set('rShFlex', 16); set('rElbow', 14); set('lShAbd', 28); set('lShFlex', 34); set('lElbow', 40); }
  return a;
}

// ---------------- クロスオーバー（左回りのカーブ） ----------------
// 外側の右足で外へ押し、右足を左足の前へ交差させて内側に置く。左足は体の下をくぐるように外へ押す（クロスアンダー）
const XC = {
  r: { abd: [-12, -10, -8, -6, -4, 4, 14, 22, 10, -14], flex: [14, 14, 13, 12, 11, 8, -4, -10, 18, 26], knee: [34, 34, 33, 32, 30, 24, 14, 8, 30, 46], ankle: [0, 0, 0, 0, 2, 6, 18, 26, 14, 6], level: [1, 1, 1, 1, 1, 0.85, 0.5, 0.25, 0, 0.2] },
  l: { abd: [-4, -12, -20, -24, -10, 6, 8, 8, 7, 4], flex: [10, 4, -4, -10, 8, 14, 14, 14, 13, 12], knee: [30, 22, 12, 6, 26, 34, 34, 33, 32, 31], ankle: [4, 12, 22, 28, 12, 2, 0, 0, 0, 0], level: [1, 0.75, 0.45, 0.2, 0, 0.8, 1, 1, 1, 1] },
};
const _cp = new Float32Array(NK);
export function crossPose(phase, o = {}) {
  const man = o.man ?? true, hold = o.hold ?? false, right = o.dir === 'right';
  const a = _cp; a.set(P({}));
  const set = (k, v) => { a[IDX[k]] = v; };
  for (const s of ['l', 'r']) {
    const T = XC[s];
    set(s + 'HipAbd', loopSpline(T.abd, phase)); set(s + 'HipFlex', loopSpline(T.flex, phase));
    set(s + 'Knee', loopSpline(T.knee, phase)); set(s + 'Ankle', Math.max(0, loopSpline(T.ankle, phase)));
    set(s + 'Level', clamp(loopSpline(T.level, phase), 0, 1));
  }
  const c = Math.cos(Math.PI * 2 * phase);
  // 体重は内側の足に乗り続け、骨盤は押す足と逆へ少し流れる。上体は円の内側へひねる
  set('pelvisX', 0.02 * c); set('pelvisRoll', -2 * c); set('spineRoll', 2 * c);
  set('spineYaw', 7); set('pelvisYaw', -2); set('headYaw', 10);
  set('spinePitch', man ? 9 : 11); set('headPitch', -2);
  set('lShFlex', 14); set('rShFlex', 22); set('lShAbd', 46); set('rShAbd', 40); set('lElbow', 18); set('rElbow', 26);
  if (hold === 'man') { set('lShAbd', 58); set('lShFlex', 18); set('lElbow', 14); set('rShAbd', 28); set('rShFlex', 34); set('rElbow', 40); }
  if (hold === 'woman') { set('rShAbd', 58); set('rShFlex', 18); set('rElbow', 14); set('lShAbd', 28); set('lShFlex', 34); set('lElbow', 40); }
  if (!right) return a;
  return mirrorPose(a);
}

// ---------------- 共通ポーズ ----------------
// 空中: 腕を胸の前で交差させて締める（肩を内旋して前腕を胸に沿わせる）
const FREE_BACK = (s, hf = -50, abd = 10) => leg(s, hf, abd, 8, 40, 0);
const AIR = pose(leg('l', 4, -10, 10, 45, 0, 0), leg('r', 18, -14, 14, 45, 0, 0), arms(-6, 32, 98, -6, 28, 92, -40, -42), { spinePitch: 3, headPitch: 0 });
const AIR_END = pose(leg('l', -22, 6, 18, 40, 0), leg('r', 8, -2, 10, 35, 0), arms(44, 22, 60, 38, 26, 66), { spinePitch: 5 });
const LAND = pose(leg('r', 22, 2, 28), FREE_BACK('l', -52, 12), arms(88, 12, 6, 90, 8, 6), { spinePitch: 12, headPitch: 3 });
const LAND_ABS = pose(leg('r', 42, 2, 52), FREE_BACK('l', -60, 14), arms(84, 14, 8, 86, 12, 8), { spinePitch: 16, headPitch: 4 });
const EXIT = pose(leg('r', 18, 1, 24), FREE_BACK('l', -42, 14), arms(68, 24, 22, 74, -6, 16), { spinePitch: 8 });
const EXIT_END = pose(leg('r', 16, 1, 22), FREE_BACK('l', -30, 12), arms(56, 22, 20, 60, 10, 20), { spinePitch: 6 });

// 失敗・転倒の演出
const FALL = new Track([
  [0, pose(leg('l', 26, 8, 48), leg('r', 24, 12, 44), arms(70, 25, 12, 75, 20, 12), { spinePitch: 20 })],
  [0.18, pose(leg('l', 62, 6, 78), leg('r', 48, 14, 70), arms(48, 62, 40, 58, 34, 30), { spinePitch: 32, headPitch: 15 })],
  [0.5, pose(leg('l', 72, 12, 92), leg('r', 58, 16, 84), arms(40, 40, 50, 76, 50, 30), { spinePitch: 40, headPitch: 20, spineRoll: 10 })],
  [1.0, pose(leg('l', 66, 10, 88), leg('r', 54, 14, 78), arms(32, 28, 54, 60, 40, 38), { spinePitch: 30, headPitch: 8 })],
  [1.6, pose(leg('l', 30, 6, 40), leg('r', 24, 6, 36), arms(40, 20, 24, 40, 20, 24), { spinePitch: 14 })],
]);
const _wob = new Float32Array(NK);
function wobblePose(u) {
  const a = pose(leg('l', 24, 10, 38), leg('r', 28, 12, 42), arms(70, 20, 18, 76, 22, 20), { spinePitch: 18 });
  a[IDX.lShAbd] += 38 * Math.sin(u * 15); a[IDX.rShAbd] += 38 * Math.sin(u * 15 + 1.6);
  a[IDX.lShFlex] += 24 * Math.cos(u * 12); a[IDX.rShFlex] += 24 * Math.cos(u * 12 + 2);
  a[IDX.pelvisRoll] = 9 * Math.sin(u * 9); a[IDX.spineRoll] = 11 * Math.sin(u * 9 + 1);
  a[IDX.spinePitch] += 8 * Math.sin(u * 7);
  _wob.set(a); return _wob;
}
const _tmp = new Float32Array(NK);
export function applyFail(st, t, tLand, mode, active) {
  if (mode === 'ok' || !active || t <= tLand) return;
  const u = t - tLand;
  if (mode === 'wobble') {
    const w = smooth(u / 0.1) * (1 - smooth((u - 0.9) / 0.7));
    mixPose(st.pose, wobblePose(u), w, st.pose);
    st.roll += 6 * Math.sin(u * 10) * w;
  } else {
    const w = smooth(u / 0.14) * (1 - smooth((u - 1.15) / 0.45));
    mixPose(st.pose, FALL.sample(u, _tmp), w, st.pose);
    st.roll = 80 * smooth((u - 0.04) / 0.3) * (1 - smooth((u - 1.15) / 0.5));
    st.pitch = 10 * smooth((u - 0.04) / 0.3) * (1 - smooth((u - 1.15) / 0.5));
  }
}

// ---------------- ヘルパ ----------------
const pt = new THREE.Vector3();
export const bumpWin = (t, a, b, e = 0.12) => smooth((t - a) / e) * (1 - smooth((t - b) / e));
function pelvisSide(sk, from, out, x = 0.17, y = 0.03) {
  // 骨盤の左右どちらかで from に近い方
  const a = sk.pelvis.localToWorld(new THREE.Vector3(x, y, 0)), b = sk.pelvis.localToWorld(new THREE.Vector3(-x, y, 0));
  out.copy(a.distanceToSquared(from) < b.distanceToSquared(from) ? a : b);
}
const wristPos = (sk, s) => sk.wrist(s, new THREE.Vector3());
function ikWaist(who, other, side, w) {
  // 'who' の side の手を other の腰に
  return { w, fn: (env, out) => { const me = env[who]; pelvisSide(env[other], wristPos(me, side), out, 0.18, 0.04); } };
}
function ikMidHands(sa, a, sb, b, w) {
  return { w, fn: (env, out) => { out.copy(wristPos(env[a], sa)).add(wristPos(env[b], sb)).multiplyScalar(0.5); } };
}
export const hold = ikMidHands;

// ---------------- ジャンプ（並走・3 回転）----------------
function jump(o) {
  const T = { turn0: 0.3, turn1: 0.72, air0: 1.18, air1: 1.83 };
  const dur = 2.75 + (o.mode === 'fall' ? 0.85 : o.mode === 'wobble' ? 0.3 : 0);
  const def = o.mode === 'ok' ? 0 : o.mode === 'wobble' ? 85 : 150;
  const tk = (p0) => new Track([
    [0, strokePose(p0, { man: true })],
    [0.3, pose(leg('l', 16, 2, 30), leg('r', -4, 14, 14, 22, 0.3), arms(52, 16, 14, 64, 20, 14), { spinePitch: 6, spineYaw: -6 })],
    [0.52, pose(leg('l', 12, 0, 26), leg('r', 24, -4, 22, 25, 0), arms(62, 14, 10, 78, 22, 10), { spinePitch: 8, spineYaw: -26, headYaw: 14 })],
    [0.74, pose(leg('l', 18, 0, 36), leg('r', 28, 10, 6, 22, 0), arms(70, -4, 8, 56, 40, 10), { spinePitch: 10, spineYaw: -24, headYaw: 18 })],
    [0.96, pose(leg('l', 36, 0, 56), leg('r', 32, 12, 6, 24, 0), arms(72, -10, 8, 52, 38, 10), { spinePitch: 14, spineYaw: -30, headYaw: 20 })],
    [1.08, pose(leg('l', 54, 0, 78), leg('r', 40, 14, 5, 26, 0), arms(70, -18, 8, 50, 36, 10), { spinePitch: 20, spineYaw: -36, headYaw: 24 })],
    [1.18, pose(leg('l', 2, 0, 6, 42, 0), leg('r', 60, 0, 46, 25, 0), arms(20, 56, 70, 14, 60, 80), { spinePitch: 3, spineYaw: 4, headYaw: 0 })],
    [1.3, AIR],
    [1.7, AIR],
    [1.83, AIR_END, 'smooth'],
    [1.9, LAND], [2.02, LAND_ABS], [2.35, EXIT], [2.75, EXIT_END], [dur, EXIT_END],
  ]);
  const v = (t) => (t < T.air0 ? 4.0 : t < T.air1 ? 3.8 : lerp(3.8, 2.6, smooth((t - T.air1) / 0.9)));
  const fF = integrate(v, dur);
  const yawF = (t) => {
    if (t < T.turn0) return 0;
    if (t < T.turn1) return 180 * smooth((t - T.turn0) / (T.turn1 - T.turn0));
    if (t < T.air0) return 180;
    if (t < T.air1) { const u = (t - T.air0) / (T.air1 - T.air0); return 180 + (1080 - def) * (0.82 * u + 0.18 * smooth(u)); }
    const base = 180 + 1080;
    return base - def * (1 - smooth((t - T.air1) / 0.35)) * (o.mode === 'fall' ? 1 : 1) - (o.mode === 'fall' ? def * smooth((t - T.air1) / 0.35) : 0);
  };
  const tracks = { man: tk(o.phase), woman: tk(o.phase + 0.1) };
  return {
    dur, frame: 'path', slow: [T.air0 - 0.06, T.air1 + 0.12, 0.6], tLand: T.air1, endSpeed: 2.6,
    zoom: (t) => bumpWin(t, 0.9, 2.4, 0.3),
    eval(t, M, W) {
      for (const [key, st, lat] of [['man', M, 0.85], ['woman', W, -0.85]]) {
        tracks[key].sample(t, st.pose);
        st.f = fF(t); st.l = lat; st.yaw = yawF(t);
        st.lift = t > T.air0 && t < T.air1 ? 0.5 * 4 * ((t - T.air0) / (T.air1 - T.air0)) * (1 - (t - T.air0) / (T.air1 - T.air0)) : 0;
        st.roll = 6 * smooth((t - 0.72) / 0.3);
        st.spin = 0;
        applyFail(st, t, T.air1 + 0.06, o.mode, o.fail === 'both' || o.fail === key);
      }
    },
    events: [{ t: T.air0, who: 'both', spray: 14, power: 2 }, { t: T.air1 + 0.02, who: 'both', spray: 60, power: 3.2 }],
    judge: { kind: 'rot', who: 'both', t0: T.air0, tPeak: (T.air0 + T.air1) / 2, t1: T.air1 + 0.03, target: 1080, under: def, rot: (t) => (1080 - def) * frac(yawF, T.air0, T.air1, t) },
  };
}

// ---------------- スロージャンプ ----------------
function throwJump(o) {
  const T = { rel: 1.18, land: 2.08 };
  const dur = 3.3 + (o.mode === 'fall' ? 0.85 : o.mode === 'wobble' ? 0.3 : 0);
  const def = o.mode === 'ok' ? 0 : o.mode === 'wobble' ? 85 : 150;
  const vM = (t) => (t < 1.2 ? 4.0 : lerp(4.0, 2.0, smooth((t - 1.2) / 1.0)));
  const fM = integrate(vM, dur);
  const gapF = (t) => {
    if (t < T.rel) return 0.3;
    if (t < T.land) { const u = (t - T.rel) / (T.land - T.rel); return 0.3 + 3.0 * (0.85 * u + 0.15 * smooth(u)); }
    return 3.3;
  };
  const manT = new Track([
    [0, strokePose(o.phase, { man: true, hold: 'man' })],
    [0.5, pose(leg('l', 18, 0, 34), leg('r', 2, 18, 16, 20, 0.3), arms(40, 30, 40, 36, 30, 40), { spinePitch: 6 })],
    [0.95, pose(leg('l', 40, 0, 62), leg('r', 30, 14, 6, 22, 0), arms(72, 20, 12, 40, 36, 40), { spinePitch: 16, spineYaw: -30, headYaw: -10 })],
    [1.1, pose(leg('l', 46, 0, 70), leg('r', 30, 12, 6, 22, 0), arms(80, -20, 8, 40, 40, 40), { spinePitch: 20, spineYaw: -38 })],
    [1.22, pose(leg('l', 2, 0, 6, 40, 0), leg('r', -14, 12, 8, 30, 0), arms(78, -20, 10, 130, 20, 14), { spinePitch: 2, spineYaw: 24 })],
    [1.5, pose(leg('l', 20, 0, 28), leg('r', -18, 14, 12, 28, 0.2), arms(74, 20, 16, 148, 24, 10), { spinePitch: 6, spineYaw: 10, headYaw: 20 })],
    [2.1, pose(leg('l', 16, 0, 26), leg('r', -14, 12, 14, 26, 0.3), arms(72, 36, 18, 72, 46, 14), { spinePitch: 7, spineYaw: 4 })],
    [dur, pose(leg('l', 14, 0, 26), leg('r', -8, 8, 14, 20, 0.4), arms(64, 30, 20, 64, 30, 20), { spinePitch: 6 })],
  ]);
  const wT = new Track([
    [0, strokePose(o.phase, { man: false, hold: 'woman' })],
    [0.45, pose(leg('l', 16, 0, 32), leg('r', 0, 16, 18, 20, 0.4), arms(40, 30, 40, 36, 30, 40), { spinePitch: 8, spineYaw: -10 })],
    [0.8, pose(leg('l', 26, 0, 42), leg('r', 24, 10, 14, 20, 0.2), arms(36, 20, 30, 30, 24, 30), { spinePitch: 10, spineYaw: -14 })],
    [1.0, pose(leg('l', 52, 0, 70), leg('r', 30, 12, 20, 25, 0), arms(26, -34, 14, 34, -30, 14), { spinePitch: 18, spineYaw: -22 })],
    [1.14, pose(leg('l', 4, 0, 10, 38, 0), leg('r', 52, 0, 42, 25, 0), arms(34, 80, 24, 30, 84, 26), { spinePitch: 4, spineYaw: 6 })],
    [1.3, AIR], [1.9, AIR], [2.08, AIR_END, 'smooth'],
    [2.15, LAND], [2.3, LAND_ABS], [2.7, EXIT], [dur, EXIT_END],
  ]);
  const yawW = (t) => {
    if (t < 0.3) return 0;
    if (t < 0.75) return 180 * smooth((t - 0.3) / 0.45);
    if (t < T.rel) return 180 + 14 * smooth((t - 1.0) / 0.18);
    if (t < T.land) { const u = (t - T.rel) / (T.land - T.rel); return 194 + (1066 - def) * (0.85 * u + 0.15 * smooth(u)); }
    return 1260 - def * (o.mode === 'wobble' ? 1 - smooth((t - T.land) / 0.35) : 1);
  };
  return {
    dur, frame: 'path', slow: [T.rel - 0.05, T.land + 0.1, 0.6], tLand: T.land + 0.04, endSpeed: 2.2,
    zoom: (t) => bumpWin(t, 0.8, 2.5, 0.3),
    eval(t, M, W) {
      manT.sample(t, M.pose); wT.sample(t, W.pose);
      M.f = fM(t); M.l = 0.0; M.yaw = 0;
      M.roll = 0;
      M.look = t > 1.15 ? { w: smooth((t - 1.15) / 0.2), who: 'woman' } : null;
      const u = clamp((t - T.rel) / (T.land - T.rel), 0, 1);
      W.f = M.f + gapF(t) - 0.0; W.l = -0.62 - 0.3 * Math.sin(Math.PI * u) * (t > T.rel && t < T.land ? 1 : 0);
      W.yaw = yawW(t);
      const flying = t > T.rel && t < T.land;
      W.lift = flying ? 0.38 * (1 - u) + 3.4 * u * (1 - u) : (t <= T.rel ? 0.36 * smooth((t - 1.05) / 0.13) : 0);
      W.roll = 4 * smooth((t - 0.9) / 0.3);
      // 手: 投げるまで男性の右手が女性の腰
      const w = t < 0.25 ? smooth(t / 0.25) : t < T.rel ? 1 : 1 - smooth((t - T.rel) / 0.09);
      M.ik.r = w > 0.01 ? ikWaist('man', 'woman', 'r', w) : null;
      applyFail(W, t, T.land + 0.06, o.mode, o.fail !== 'man');
    },
    events: [{ t: T.rel, who: 'woman', spray: 10, power: 2 }, { t: T.land + 0.02, who: 'woman', spray: 70, power: 3.4 }],
    judge: { kind: 'rot', who: 'woman', t0: T.rel, tPeak: (T.rel + T.land) / 2, t1: T.land + 0.03, target: 1080, under: def, rot: (t) => (1080 - def) * frac(yawW, T.rel, T.land, t) },
  };
}

// ---------------- 共通: 持ち上げ系の男性 ----------------
function liftMan(arr) { return new Track(arr); }

// ---------------- ツイスト ----------------
function twist(o) {
  const T = { rise0: 0.5, rel: 1.22, catch: 2.12, down: 2.75 };
  const dur = 3.4 + (o.mode === 'fall' ? 0.85 : o.mode === 'wobble' ? 0.3 : 0);
  const def = o.mode === 'ok' ? 0 : o.mode === 'wobble' ? 85 : 150;
  const v = (t) => lerp(3.6, 2.2, smooth(t / 3.0));
  const fM = integrate(v, dur);
  const manT = new Track([
    [0, strokePose(o.phase, { man: true })],
    [0.35, pose(leg('l', 24, 0, 40), leg('r', 10, 10, 30, 12, 0.5), arms(40, 40, 40, 40, 40, 40), { spinePitch: 8 })],
    [0.6, pose(leg('l', 40, 0, 62), leg('r', 30, 8, 52, 12, 0.5), arms(30, 50, 40, 30, 50, 40), { spinePitch: 14, headPitch: -6 })],
    [1.0, pose(leg('l', 18, 0, 22, 14, 0.6), leg('r', 8, 6, 18, 14, 0.6), arms(22, 130, 12, 22, 130, 12), { spinePitch: -4, headPitch: -22 })],
    [1.22, pose(leg('l', 2, 0, 6, 40, 0), leg('r', 2, 4, 6, 40, 0), arms(16, 168, 4, 16, 168, 4), { spinePitch: -8, headPitch: -35 })],
    [1.6, pose(leg('l', 10, 0, 16, 20, 0.5), leg('r', 6, 5, 14, 20, 0.5), arms(18, 165, 6, 18, 165, 6), { spinePitch: -8, headPitch: -38 })],
    [2.0, pose(leg('l', 24, 0, 30), leg('r', 14, 6, 26, 12, 0.5), arms(26, 120, 14, 26, 120, 14), { spinePitch: -2, headPitch: -22 })],
    [2.3, pose(leg('l', 40, 0, 58), leg('r', 28, 6, 46, 12, 0.5), arms(34, 80, 40, 34, 80, 40), { spinePitch: 10, headPitch: -10 })],
    [2.8, pose(leg('l', 22, 0, 30), leg('r', -10, 12, 12, 26, 0.2), arms(46, 40, 30, 46, 40, 30), { spinePitch: 6 })],
    [dur, pose(leg('l', 16, 0, 26), leg('r', -8, 8, 16, 20, 0.4), arms(60, 28, 20, 60, 28, 20), { spinePitch: 6 })],
  ]);
  const wT = new Track([
    [0, strokePose(o.phase, { man: false })],
    [0.4, pose(leg('l', 20, 0, 36), leg('r', 14, 6, 30), arms(34, 26, 40, 34, 26, 40), { spinePitch: 8 })],
    [0.55, pose(leg('l', 34, 0, 56), leg('r', 24, 6, 44), arms(30, 40, 40, 30, 40, 40), { spinePitch: 10 })],
    [0.95, pose(leg('l', 4, -3, 6, 40, 0), leg('r', 4, -3, 6, 40, 0), arms(22, 150, 10, 22, 150, 10), { spinePitch: 0, headPitch: -6 })],
    [1.25, pose(leg('l', 2, -4, 4, 45, 0), leg('r', 2, -4, 4, 45, 0), arms(14, 170, 6, 14, 170, 6), { spinePitch: 0 })],
    [1.45, pose(leg('l', 2, -6, 8, 45, 0), leg('r', 6, -8, 8, 45, 0), arms(-6, 32, 98, -6, 28, 92, -40, -42), { spinePitch: 2 })],
    [1.9, pose(leg('l', 2, -6, 8, 45, 0), leg('r', 6, -8, 8, 45, 0), arms(-6, 32, 98, -6, 28, 92, -40, -42), { spinePitch: 2 })],
    [2.08, pose(leg('l', 2, 0, 6, 40, 0), leg('r', 8, 2, 6, 40, 0), arms(60, 20, 14, 60, 20, 14), { spinePitch: 6, headPitch: 10 })],
    [2.4, pose(leg('l', 6, 3, 20, 30, 0.3), leg('r', 6, 3, 20, 30, 0.3), arms(70, 25, 18, 70, 25, 18), { spinePitch: 8, headPitch: 8 })],
    [2.78, LAND], [2.95, LAND_ABS], [3.15, EXIT], [dur, EXIT_END],
  ]);
  const hY = (t) => {
    if (t < T.rise0) return null;
    if (t < T.rel) { const u = (t - T.rise0) / (T.rel - T.rise0); return 0.93 + 1.22 * u * u; }
    if (t < T.catch) { const d = t - T.rel; return 2.15 + 3.4 * d - 4.5 * d * d; }
    if (t < T.down) { const u = (t - T.catch) / (T.down - T.catch); return lerp(1.565, 0.95, smooth(u)); }
    return null;
  };
  const rotF = (t) => {
    if (t < 1.25) return 0;
    if (t > 2.05) return 1080 - def;
    const u = (t - 1.25) / 0.8;
    return (1080 - def) * (0.3 * u + 0.7 * smooth(u));
  };
  const yawBase = (t) => 180 * smooth(t / 0.5);
  return {
    dur, frame: 'path', slow: [1.2, 2.15, 0.62], tLand: T.down + 0.12, endSpeed: 2.0,
    zoom: (t) => bumpWin(t, 0.7, 2.7, 0.3),
    eval(t, M, W) {
      manT.sample(t, M.pose); wT.sample(t, W.pose);
      M.f = fM(t); M.l = 0; M.yaw = 0; M.roll = 0;
      W.f = M.f + (t < 0.4 ? lerp(0.9, 0.58, smooth(t / 0.4)) : 0.58); W.l = 0; W.yaw = yawBase(t) + rotF(t);
      const y = hY(t);
      if (y !== null) { W.free = true; W.y = y; } else { W.free = false; }
      M.look = t > 0.8 ? { w: smooth((t - 0.8) / 0.3), who: 'woman' } : null;
      // 手: 腰まで → 持ち上げ → 離す → 受ける
      const wi = t < T.rel ? smooth((t - 0.1) / 0.3) : t < T.rel + 0.12 ? 1 - smooth((t - T.rel) / 0.12) : t < T.catch - 0.2 ? 0 : smooth((t - (T.catch - 0.2)) / 0.2);
      M.ik.l = wi > 0.01 ? ikWaist('man', 'woman', 'l', wi) : null; M.ik.r = wi > 0.01 ? ikWaist('man', 'woman', 'r', wi) : null;
      if (M.ik.l) M.ik.l.fn = (env, out) => pelvisSide(env.woman, new THREE.Vector3().copy(wristPos(env.man, 'l')), out, 0.17, 0.04);
      if (M.ik.r) M.ik.r.fn = (env, out) => pelvisSide(env.woman, new THREE.Vector3().copy(wristPos(env.man, 'r')), out, 0.17, 0.04);
      const wiw = t < 0.5 ? smooth(t / 0.2) : 1 - smooth((t - 0.5) / 0.12);
      W.ik.l = wiw > 0.01 ? { w: wiw, fn: (env, out) => env.man.arms.l.fore.localToWorld(out.set(0.0, -0.1, 0.0)) } : null;
      W.ik.r = null;
      applyFail(W, t, T.down + 0.14, o.mode, o.fail !== 'man');
    },
    events: [{ t: T.rel, who: 'woman', spray: 24, power: 2.2 }, { t: T.down + 0.12, who: 'woman', spray: 60, power: 3.0 }],
    judge: { kind: 'rot', who: 'woman', t0: T.rel, tPeak: T.rel + 0.38, t1: T.catch, target: 1080, under: def, height: true, arms: 'man', rot: (t) => (1080 - def) * frac(rotF, 1.25, 2.05, t) },
  };
}

// ---------------- リフト ----------------
function liftEl(o) {
  const dur = 3.7 + (o.mode === 'fall' ? 0.85 : o.mode === 'wobble' ? 0.3 : 0);
  const v = (t) => lerp(3.6, 2.4, smooth(t / 3.0));
  const fM = integrate(v, dur);
  const manT = new Track([
    [0, strokePose(o.phase, { man: true })],
    [0.4, pose(leg('l', 26, 0, 42), leg('r', 10, 12, 30, 12, 0.5), arms(40, 40, 40, 40, 40, 40), { spinePitch: 8 })],
    [0.65, pose(leg('l', 40, 0, 62), leg('r', 30, 8, 50, 12, 0.5), arms(30, 70, 30, 30, 70, 30), { spinePitch: 12, headPitch: -8 })],
    [1.15, pose(leg('l', 20, 0, 24, 14, 0.6), leg('r', 10, 6, 16, 14, 0.6), arms(18, 150, 6, 18, 150, 6), { spinePitch: -6, headPitch: -30 })],
    [1.5, pose(leg('l', 22, 0, 28), leg('r', -6, 12, 16, 24, 0.3), arms(18, 160, 4, 18, 160, 4), { spinePitch: -8, headPitch: -36 })],
    [2.3, pose(leg('l', 26, 0, 34), leg('r', -10, 12, 18, 24, 0.3), arms(18, 160, 4, 18, 160, 4), { spinePitch: -8, headPitch: -36 })],
    [2.9, pose(leg('l', 30, 0, 42), leg('r', 0, 8, 22, 20, 0.4), arms(22, 150, 12, 22, 150, 12), { spinePitch: -2, headPitch: -26 })],
    [3.3, pose(leg('l', 34, 0, 50), leg('r', 10, 8, 30, 14, 0.5), arms(34, 80, 40, 34, 80, 40), { spinePitch: 6, headPitch: -10 })],
    [dur, pose(leg('l', 18, 0, 26), leg('r', -8, 8, 16, 20, 0.4), arms(60, 28, 20, 60, 28, 20), { spinePitch: 6 })],
  ]);
  const wT = new Track([
    [0, strokePose(o.phase, { man: false })],
    [0.45, pose(leg('l', 20, 0, 36), leg('r', 12, 6, 30), arms(34, 26, 40, 34, 26, 40), { spinePitch: 8 })],
    [0.65, pose(leg('l', 30, 0, 50), leg('r', 20, 6, 40), arms(32, 30, 40, 32, 30, 40), { spinePitch: 10 })],
    [1.1, pose(leg('l', -14, 24, 4, 45, 0), leg('r', -14, 24, 4, 45, 0), arms(112, -8, 6, 112, -8, 6), { spinePitch: -16, headPitch: -44, pelvisPitch: -4 })],
    [1.5, pose(leg('l', -22, 30, 3, 45, 0), leg('r', -22, 30, 3, 45, 0), arms(118, -12, 6, 118, -12, 6), { spinePitch: -22, headPitch: -50 })],
    [2.6, pose(leg('l', -24, 32, 3, 45, 0), leg('r', -24, 32, 3, 45, 0), arms(122, -14, 8, 122, -14, 8), { spinePitch: -24, headPitch: -50 })],
    [2.9, pose(leg('l', -10, 14, 4, 45, 0), leg('r', -10, 14, 4, 45, 0), arms(100, 0, 10, 100, 0, 10), { spinePitch: -8, headPitch: -20 })],
    [3.25, pose(leg('l', 4, 0, 14, 40, 0), leg('r', 6, 2, 12, 40, 0), arms(70, 20, 16, 70, 20, 16), { spinePitch: 4 })],
    [3.45, LAND], [3.6, LAND_ABS], [dur, EXIT_END],
  ]);
  const L = { up0: 0.55, up1: 1.15, dn0: 2.75, dn1: 3.35 };
  const yawM = (t) => 360 * smooth((t - 1.15) / 1.6);
  return {
    dur, frame: 'path', slow: [1.1, 1.4, 0.85], tLand: L.dn1 + 0.1, endSpeed: 2.0,
    zoom: (t) => bumpWin(t, 0.8, 3.0, 0.3),
    eval(t, M, W) {
      manT.sample(t, M.pose); wT.sample(t, W.pose);
      M.f = fM(t); M.l = 0; M.yaw = yawM(t); M.roll = 0;
      const upu = smooth((t - L.up0) / (L.up1 - L.up0)), dnu = smooth((t - L.dn0) / (L.dn1 - L.dn0));
      const HT = o.mode === 'ok' ? 2.14 : o.mode === 'wobble' ? 1.9 : 1.96;
      const hgt = t < L.dn0 ? lerp(0.93, HT, upu) : lerp(HT, 0.95, dnu);
      const pitchW = t < L.dn0 ? 88 * upu : 88 * (1 - dnu);
      // 向き: 立位は男性に向き合う(180)、水平では進行方向(0=360)
      const baseYaw = t < L.dn0 ? lerp(180, 360, upu) : lerp(360, 540, dnu);
      W.yaw = baseYaw + (t >= L.up1 && t < L.dn0 ? yawM(t) : t >= L.dn0 ? 360 : 0);
      W.pitch = pitchW; W.roll = 0;
      const horiz = t > 0.5 && t < L.dn1;
      if (horiz) { W.free = true; W.y = hgt; } else W.free = false;
      // 女性の位置: 男性の頭上 (f 方向のオフセットは回転に合わせて骨盤の向きを維持)
      const off = lerp(0.6, 0.06, upu) * (t < L.dn0 ? 1 : 1 - dnu) + (t >= L.dn0 ? lerp(0, 0.6, dnu) : 0);
      W.f = M.f + (t < L.dn0 ? off : off);
      W.l = 0;
      M.look = t > 0.9 ? { w: smooth((t - 0.9) / 0.3), who: 'woman' } : null;
      const wi = smooth((t - 0.15) / 0.35);
      const mk = (side) => ({ w: wi, fn: (env, out) => pelvisSide(env.woman, wristPos(env.man, side), out, 0.17, 0.0) });
      M.ik.l = mk('l'); M.ik.r = mk('r');
      W.ik.l = null; W.ik.r = null;
      applyFail(W, t, L.dn1 + 0.12, o.mode, o.fail !== 'man');
    },
    events: [{ t: L.up1, who: 'man', spray: 10, power: 1.5 }, { t: L.dn1 + 0.1, who: 'woman', spray: 40, power: 2.4 }],
    hint: { ySpan: 1.0 },
    judge: { kind: 'lift', who: 'woman', t0: L.up1, tPeak: (L.up1 + L.dn0) / 2, t1: L.dn1, height: true, arms: 'man', turnsOf: 'man', turns: (t) => 1 * frac(yawM, 1.15, 2.75, t) },
  };
}

// ---------------- スピン ----------------
function spinEl(o) {
  const dur = 3.45 + (o.mode === 'fall' ? 0.85 : o.mode === 'wobble' ? 0.3 : 0);
  const v = (t) => 3.4 * (1 - smooth(t / 1.05));
  const fF = integrate(v, dur);
  const rate = (t) => {
    if (t < 0.55) return 0;
    if (t < 1.25) return 1250 * smooth((t - 0.55) / 0.7);
    if (t < 1.8) return 1250;
    if (t < 2.25) return lerp(1250, 1500, smooth((t - 1.8) / 0.45));
    if (t < 2.95) return 1500;
    return 1500 * (1 - smooth((t - 2.95) / 0.45));
  };
  const yawTab = (() => { const dt = 1 / 120, n = Math.ceil(dur / dt) + 2, a = new Float32Array(n); let s = 0; for (let i = 1; i < n; i++) { s += rate(i * dt) * dt; a[i] = s; } return (t) => { const x = clamp(t / dt, 0, n - 1.01), i = Math.floor(x); return a[i] + (a[i + 1] - a[i]) * (x - i); }; })();
  const camel = (g) => pose(
    leg('l', 78, 0, 10), leg('r', -6, 6, 2, 32, 0),
    arms(24, 104, 12, 100, 36, 12), { pelvisPitch: 78, pelvisX: -0.088, spinePitch: 0, headPitch: -72, ...g });
  const sit = pose(
    leg('l', 108, 0, 118), leg('r', 102, 8, 2, 28, 0),
    arms(14, 74, 62, 14, 74, 62), { pelvisPitch: 22, pelvisX: -0.088, spinePitch: 18, headPitch: -22 });
  const tk = (p0, man) => new Track([
    [0, strokePose(p0, { man })],
    [0.35, pose(leg('l', 26, 0, 40), leg('r', -14, 16, 12, 28, 0.2), arms(62, 20, 12, 70, -6, 12), { spinePitch: 10, pelvisX: -0.03 })],
    [0.62, pose(leg('l', 36, 0, 54), leg('r', -22, 10, 8, 30, 0), arms(74, 30, 12, 52, 24, 12), { spinePitch: 14, pelvisX: -0.07, spineYaw: -20 })],
    [0.95, camel({ pelvisPitch: 48, lHipFlex: 50 })],
    [1.3, camel({})],
    [1.7, camel({ pelvisPitch: 82, lHipFlex: 82, rHipFlex: -12 })],
    [2.1, pose(leg('l', 90, 0, 80), leg('r', 78, 6, 20, 28, 0), arms(20, 90, 40, 20, 90, 40), { pelvisPitch: 40, pelvisX: -0.088, spinePitch: 14, headPitch: -40 })],
    [2.4, sit], [2.9, sit],
    [3.2, pose(leg('l', 40, 0, 44), leg('r', 18, 8, 22, 24, 0), arms(88, 18, 10, 90, 14, 10), { pelvisPitch: 10, pelvisX: -0.05, spinePitch: 10 })],
    [dur, pose(leg('l', 22, 0, 26), leg('r', -14, 10, 14, 22, 0.2), arms(74, 20, 14, 78, 8, 14), { pelvisX: -0.01, spinePitch: 6 })],
  ]);
  const tracks = { man: tk(o.phase, true), woman: tk(o.phase + 0.1, false) };
  return {
    dur, frame: 'straight', slow: [0, 0, 1], tLand: 3.2, endSpeed: 0.8,
    zoom: (t) => bumpWin(t, 0.8, 3.0, 0.3),
    eval(t, M, W) {
      for (const [key, st, lat] of [['man', M, 0.85], ['woman', W, -0.85]]) {
        tracks[key].sample(t, st.pose);
        st.f = fF(t); st.l = lat; st.yaw = yawTab(t) + (key === 'woman' ? 25 : 0);
        st.spin = rate(t);
        st.roll = 0;
        applyFail(st, t, 3.2, o.mode, o.fail === 'both' || o.fail === key);
      }
      M.pose[IDX.pelvisX] *= 1; W.pose[IDX.pelvisX] *= 1;
    },
    events: [{ t: 0.9, who: 'both', spray: 40, power: 2.4 }, { t: 3.3, who: 'both', spray: 14, power: 1.5 }],
    continuous: [{ from: 1.0, to: 3.0, who: 'both', rate: 40, power: 1.2 }],
    judge: { kind: 'spin', who: 'both', t0: 1.25, tPeak: 2.2, t1: 3.2, revs: (t) => Math.max(0, yawTab(Math.min(t, 3.2)) - yawTab(0.6)) / 360, phaseDeg: 25, rateDegS: 1500 },
  };
}

// ---------------- デススパイラル ----------------
function deathSpiral(o) {
  const dur = 3.5 + (o.mode === 'fall' ? 0.85 : o.mode === 'wobble' ? 0.3 : 0);
  const v = (t) => 3.6 * (1 - smooth(t / 1.1));
  const fM = integrate(v, dur);
  const omega = (t) => 2.1 * smooth((t - 0.6) / 0.55) * (1 - smooth((t - 2.95) / 0.5)); // rad/s（女性の周回）
  const aTab = (() => { const dt = 1 / 120, n = Math.ceil(dur / dt) + 2, a = new Float32Array(n); let s = 0; for (let i = 1; i < n; i++) { s += omega(i * dt) * dt; a[i] = s; } return (t) => { const x = clamp(t / dt, 0, n - 1.01), i = Math.floor(x); return a[i] + (a[i + 1] - a[i]) * (x - i); }; })();
  const manT = new Track([
    [0, strokePose(o.phase, { man: true, hold: 'man' })],
    [0.6, pose(leg('l', 30, 0, 44), leg('r', -6, 14, 14, 24, 0.2), arms(36, 40, 30, 50, 30, 30), { spinePitch: 12 })],
    [1.1, pose(leg('l', 56, 0, 82), leg('r', -30, 6, 4, 24, 0), arms(60, 26, 14, 56, 32, 20), { spinePitch: 22, headPitch: 10, pelvisX: 0.04, pelvisZ: 0.1 })],
    [1.5, pose(leg('l', 62, 0, 92), leg('r', -34, 6, 3, 26, 0), arms(76, 30, 12, 50, 44, 20), { spinePitch: 28, headPitch: 14, pelvisX: 0.06, pelvisZ: 0.16 })],
    [2.9, pose(leg('l', 62, 0, 92), leg('r', -34, 6, 3, 26, 0), arms(76, 30, 12, 50, 44, 20), { spinePitch: 28, headPitch: 14, pelvisX: 0.06, pelvisZ: 0.16 })],
    [3.3, pose(leg('l', 34, 0, 44), leg('r', -10, 8, 18, 24, 0.2), arms(60, 30, 20, 60, 30, 20), { spinePitch: 10 })],
    [dur, pose(leg('l', 20, 0, 26), leg('r', -10, 8, 16, 22, 0.3), arms(60, 26, 20, 60, 26, 20), { spinePitch: 6 })],
  ]);
  const wT = new Track([
    [0, strokePose(o.phase, { man: false, hold: 'woman' })],
    [0.6, pose(leg('l', 24, 0, 40), leg('r', 6, 10, 20, 20, 0.3), arms(42, 30, 40, 50, 30, 30), { spinePitch: 8 })],
    [1.2, pose(leg('r', 8, 0, 8, 30, 0, 78), leg('l', -26, 14, 8, 30, 0.0, 50), arms(24, 150, 12, 100, 10, 12), { spinePitch: -22, headPitch: -40, rAnkle: 0 })],
    [1.6, pose(leg('r', 6, 0, 6, 30, 0, 80), leg('l', -30, 16, 6, 30, 0.0, 50), arms(20, 160, 8, 96, 14, 12), { spinePitch: -28, headPitch: -46 })],
    [2.9, pose(leg('r', 6, 0, 6, 30, 0, 80), leg('l', -30, 16, 6, 30, 0.0, 50), arms(20, 160, 8, 96, 14, 12), { spinePitch: -28, headPitch: -46 })],
    [3.3, pose(leg('l', 10, 0, 20, 30, 0.3), leg('r', 14, 4, 26, 24, 0.4), arms(66, 24, 20, 66, 24, 20), { spinePitch: 8 })],
    [dur, pose(leg('l', 16, 0, 24), leg('r', -6, 8, 16, 22, 0.3), arms(60, 26, 20, 60, 26, 20), { spinePitch: 6 })],
  ]);
  const R = (t) => lerp(0.65, 1.12, smooth((t - 0.5) / 0.7));
  const pitchW = (t) => -82 * smooth((t - 0.7) / 0.6) * (1 - smooth((t - 3.0) / 0.4));
  return {
    dur, frame: 'straight', slow: [0, 0, 1], tLand: 3.3, endSpeed: 2.2,
    zoom: (t) => bumpWin(t, 0.9, 3.0, 0.3),
    eval(t, M, W) {
      manT.sample(t, M.pose); wT.sample(t, W.pose);
      M.f = fM(t); M.l = 0; M.roll = 0;
      const a = Math.PI - aTab(t);
      const r = R(t);
      // 女性: 男性の位置を中心に半径 r で周回 (l = cos a * r, f = sin a * r)
      W.f = M.f + Math.sin(a) * r; W.l = Math.cos(a) * r;
      const radialYaw = (90 - a / D2R);
      const wRad = smooth((t - 0.7) / 0.5) * (1 - smooth((t - 3.1) / 0.4));
      W.yaw = wRad * radialYaw; // 周回中は放射方向(足が外側)
      M.yaw = wRad * (radialYaw + 180 - 38) * 0 + (radialYaw + 180 - 40) * smooth((t - 0.8) / 0.4) * (1 - smooth((t - 3.1) / 0.4));
      W.pitch = pitchW(t); W.roll = 0;
      M.spin = 0;
      const wi = smooth((t - 0.2) / 0.3);
      M.ik.r = { w: wi, fn: (env, out) => out.copy(wristPos(env.man, 'r')).add(wristPos(env.woman, 'l')).multiplyScalar(0.5) };
      W.ik.l = { w: wi, fn: (env, out) => out.copy(wristPos(env.man, 'r')).add(wristPos(env.woman, 'l')).multiplyScalar(0.5) };
      M.look = t > 0.9 ? { w: smooth((t - 0.9) / 0.3) * (1 - smooth((t - 3.1) / 0.3)), who: 'woman' } : null;
      applyFail(W, t, 3.3, o.mode, o.fail !== 'man');
    },
    events: [{ t: 1.1, who: 'man', spray: 24, power: 1.6 }],
    continuous: [{ from: 1.2, to: 3.0, who: 'woman', rate: 30, power: 1.0 }],
    judge: { kind: 'ds', who: 'woman', t0: 1.2, tPeak: 2.0, t1: 3.3 },
  };
}

// ---------------- ステップ ----------------
function stepSeq(o) {
  const dur = 2.9 + (o.mode === 'fall' ? 0.85 : o.mode === 'wobble' ? 0.3 : 0);
  const v = (t) => 4.2 - 0.9 * smooth((t - 2.0) / 0.9);
  const fF = integrate(v, dur);
  const yawF = (t) => {
    let y = 0;
    y += 180 * smooth((t - 0.38) / 0.24);
    y += 180 * smooth((t - 0.98) / 0.24);
    y += 720 * smooth((t - 1.52) / 0.6);
    return y;
  };
  const sp = (t) => 8 * (Math.PI * 2) * 0; // 予約
  const turnPose = pose(leg('l', 14, 0, 32), leg('r', 24, -8, 28, 24, 0), arms(66, 18, 10, 80, 24, 12), { spinePitch: 8, spineYaw: -22, headYaw: 14 });
  const twizz = pose(leg('l', 14, 0, 24), leg('r', 26, -10, 70, 28, 0), arms(-10, 62, 104, -10, 62, 104), { spinePitch: 4 });
  const twizzStart = pose(leg('l', 20, 0, 44), leg('r', 24, -6, 60, 24, 0), arms(70, 24, 14, 76, 20, 14), { spinePitch: 10, spineYaw: -16 });
  const endPose = pose(leg('l', 66, 4, 76), leg('r', -34, 10, 4, 30, 0), arms(112, 20, 8, 70, 44, 14), { spinePitch: 14, headPitch: -12, pelvisRoll: 2 });
  const tk = (p0, man) => {
    const sf = (t) => strokePose(p0 + t * 0.78, { man, amp: 1.1 });
    return { sample(t, out) {
      out.set(sf(t));
      const w1 = bumpWin(t, 0.34, 0.66, 0.08), w2 = bumpWin(t, 0.94, 1.26, 0.08), w3 = bumpWin(t, 1.44, 2.16, 0.12), w4 = smooth((t - 2.2) / 0.3);
      mixPose(out, turnPose, Math.max(w1, w2), out);
      mixPose(out, t < 1.7 ? twizzStart : twizz, w3 * (t < 1.62 ? smooth((t - 1.44) / 0.15) : 1), out);
      if (t > 1.6 && t < 2.2) mixPose(out, twizz, w3 * smooth((t - 1.6) / 0.15), out);
      mixPose(out, endPose, w4, out);
      return out;
    } };
  };
  const tracks = { man: tk(o.phase, true), woman: tk(o.phase + 0.06, false) };
  return {
    dur, frame: 'path', slow: [0, 0, 1], tLand: 2.2, endSpeed: 3.2,
    zoom: (t) => bumpWin(t, 0.3, 2.3, 0.4) * 0.8,
    eval(t, M, W) {
      for (const [key, st, lat] of [['man', M, 0.55], ['woman', W, -0.55]]) {
        tracks[key].sample(t, st.pose);
        st.f = fF(t); st.l = lat; st.yaw = yawF(t) + (key === 'woman' ? 6 * Math.sin(t * 3) : 0);
        st.roll = 5 * Math.sin(t * 2.6 + (key === 'woman' ? 0.4 : 0));
        applyFail(st, t, 2.25, o.mode, o.fail === 'both' || o.fail === key);
      }
    },
    events: [{ t: 0.5, who: 'both', spray: 10, power: 1.6 }, { t: 1.1, who: 'both', spray: 10, power: 1.6 }, { t: 1.8, who: 'both', spray: 24, power: 2.0 }],
  };
}

export function makeElement(type, o) {
  switch (type) {
    case 'jump': return jump(o);
    case 'throw': return throwJump(o);
    case 'twist': return twist(o);
    case 'lift': return liftEl(o);
    case 'spin': return spinEl(o);
    case 'deathspiral': return deathSpiral(o);
    case 'step': return stepSeq(o);
    default: return jump(o);
  }
}

// ---------------- 静止系ポーズ（タイトル・選択・結果）----------------
const READY_M = pose(leg('l', 14, 0, 22), leg('r', -6, 12, 10, 16, 0.3), arms(60, 18, 14, 30, 44, 40), { spinePitch: 3, headYaw: 20, spineYaw: 6, pelvisX: 0.02 });
const READY_W = pose(leg('l', 6, 8, 12, 14, 0.4), leg('r', 14, 0, 22), arms(24, 44, 38, 72, 40, 36), { spinePitch: 6, headYaw: -20, headPitch: -2, spineYaw: -6 });
export function readyPose(who, t) {
  const a = who === 'man' ? READY_M.slice() : READY_W.slice();
  const s = Math.sin(t * 1.3 + (who === 'man' ? 0 : 1.4));
  a[IDX.spinePitch] += 0.8 * s; a[IDX.lKnee] += 1.5 * s; a[IDX.rKnee] += 1.5 * s;
  a[IDX.headPitch] += 0.8 * s;
  a[IDX.lShFlex] += 1.2 * s; a[IDX.rShFlex] -= 1.2 * s;
  return a;
}
const SIT_M = pose(leg('l', 88, 6, 92), leg('r', 88, 6, 92), arms(14, 22, 40, 14, 22, 40), { spinePitch: 3, headYaw: -10 });
const SIT_W = pose(leg('l', 86, 2, 92), leg('r', 86, 2, 92), arms(12, 20, 40, 12, 20, 40), { spinePitch: 3, headYaw: 10 });
export function sitPose(who, t, cheer) {
  const a = who === 'man' ? SIT_M.slice() : SIT_W.slice();
  const wave = Math.sin(t * 5 + (who === 'man' ? 0 : 1.5));
  if (cheer) {
    // 両手を上げて喜ぶ
    const k = who === 'man' ? 0 : 0.8;
    a[IDX.lShAbd] = 140 + 10 * wave; a[IDX.lShFlex] = 20; a[IDX.lElbow] = 20 + 10 * (wave > 0 ? 1 : 0);
    a[IDX.rShAbd] = 136 - 10 * wave; a[IDX.rShFlex] = 24; a[IDX.rElbow] = 20;
    a[IDX.spinePitch] = -4 + 2 * Math.sin(t * 4 + k); a[IDX.headPitch] = -8;
  } else {
    // 手を振る
    const side = who === 'man' ? 'r' : 'l';
    a[IDX[side + 'ShAbd']] = 90 + 12 * wave; a[IDX[side + 'ShFlex']] = 14; a[IDX[side + 'Elbow']] = 78 + 12 * wave; a[IDX[side + 'ShRot']] = 0;
  }
  return a;
}

// ---------- コーチ（靴で立つ・座る。スケートはしない）----------
const COACH_STAND = pose(leg('l', 2, 5, 4), leg('r', 2, 5, 4), arms(10, 4, 12, 10, 4, 12), { spinePitch: 2 });
const COACH_SIT = pose(leg('l', 88, 8, 90), leg('r', 88, 8, 90), arms(12, 30, 70, 12, 30, 70), { spinePitch: 8, headPitch: -4 });
const COACH_BOARDS = pose(leg('l', 4, 4, 6), leg('r', 2, 6, 4), arms(18, 62, 80, 18, 62, 80), { spinePitch: 12, headPitch: -6 });
// kind: 'stand' | 'sit' | 'boards'。talk: 0〜1（話している）。cheer: 喜ぶ（拍手）
export function coachPose(kind, t, { talk = 0, cheer = false, point = 0 } = {}) {
  const a = (kind === 'sit' ? COACH_SIT : kind === 'boards' ? COACH_BOARDS : COACH_STAND).slice();
  const br = Math.sin(t * 1.7);
  a[IDX.spinePitch] += 0.8 * br; a[IDX.headPitch] += 0.6 * br;
  if (cheer) {
    // 胸の前で拍手
    const c = Math.abs(Math.sin(t * 9));
    a[IDX.lShFlex] = a[IDX.rShFlex] = 58; a[IDX.lShAbd] = a[IDX.rShAbd] = 8 + 22 * c;
    a[IDX.lShRot] = a[IDX.rShRot] = -30; a[IDX.lElbow] = a[IDX.rElbow] = 70;
    a[IDX.headPitch] = -6;
  } else if (talk > 0) {
    // 右手で身ぶり、うなずき
    const g = Math.sin(t * 4.3), g2 = Math.sin(t * 2.1);
    a[IDX.rShFlex] = lerpN(a[IDX.rShFlex], 38 + 10 * g, talk); a[IDX.rShAbd] = lerpN(a[IDX.rShAbd], 18 + 8 * g2, talk);
    a[IDX.rElbow] = lerpN(a[IDX.rElbow], 85 + 15 * g, talk); a[IDX.rShRot] = lerpN(a[IDX.rShRot], -25, talk);
    a[IDX.headPitch] += 4 * Math.sin(t * 6.5) * talk; a[IDX.headYaw] += 6 * g2 * talk;
    // 両手を少し開いて話す（作戦室で正面を向いて説明するとき）
    a[IDX.lShFlex] = lerpN(a[IDX.lShFlex], 30 + 6 * g2, talk * 0.7); a[IDX.lElbow] = lerpN(a[IDX.lElbow], 70, talk * 0.7); a[IDX.lShRot] = lerpN(a[IDX.lShRot], -20, talk * 0.7);
  }
  if (point > 0) {
    // 右手でボードを指す
    const k = Math.min(1, point * 2);
    a[IDX.rShAbd] = lerpN(a[IDX.rShAbd], 78, k); a[IDX.rShFlex] = lerpN(a[IDX.rShFlex], 22, k); a[IDX.rElbow] = lerpN(a[IDX.rElbow], 12, k); a[IDX.rShRot] = lerpN(a[IDX.rShRot], 0, k);
    a[IDX.spineYaw] -= 10 * k;
  }
  return a;
}
const lerpN = (x, y, k) => x + (y - x) * k;

// ---------- 演技のあとのお辞儀 ----------
// u: お辞儀の深さ 0〜1。wave: 空いている手を振る 0〜1。男性は右手、女性は左手で相手と手をつなぐ
const STAND_M = pose(leg('l', 4, 7, 7), leg('r', 4, 7, 7), arms(20, 8, 16, 30, 30, 30), { spinePitch: 2 });
const STAND_W = pose(leg('l', 4, 5, 7), leg('r', 4, 5, 7), arms(30, 30, 30, 20, 8, 16), { spinePitch: 2 });
export function bowPose(who, t, u = 0, wave = 0) {
  const man = who === 'man', a = (man ? STAND_M : STAND_W).slice(), fr = man ? 'l' : 'r';
  const set = (k, v) => { a[IDX[k]] = v; };
  // お辞儀: 腰から前へ。女性は片足を後ろに引いて膝を曲げる
  set('pelvisPitch', 26 * u); set('spinePitch', 2 + 30 * u); set('headPitch', 14 * u);
  for (const s of ['l', 'r']) { set(s + 'HipFlex', 4 + 30 * u); set(s + 'Knee', 7 + 8 * u); }
  if (!man) { set('lHipFlex', 4 - 16 * u); set('lKnee', 7 + 26 * u); set('lAnkle', 18 * u); set('rKnee', 7 + 24 * u); }
  // 空いている手: 客席へ大きく広げる → お辞儀では胸の前へ → 手を振る
  const wv = Math.sin(t * 7 + (man ? 0 : 1.3));
  set(fr + 'ShAbd', 78 - 50 * u + 70 * wave + 10 * wave * wv); set(fr + 'ShFlex', 24 + 30 * u - 6 * wave);
  set(fr + 'Elbow', 12 + 50 * u + 20 * wave * (wv > 0 ? 1 : 0.4));
  return a;
}

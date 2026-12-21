// ペアスケート 3D シーン（three.js・外部アセットなし）
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { D2R, clamp, lerp, smooth, wrap180, wrapPi, mulberry32 } from './scene/util.js';
import { NK, mixPose, createSkater } from './scene/rig.js';
import { createWorld, RR } from './scene/world.js';
import { createRoom } from './scene/room.js';
import { createLessonRink } from './scene/lessonrink.js';
import { loadBodies, attachBody, AI_COACH, AI_SKATERS } from './scene/body.js';
// Tripo の選手（標準。?skaters=mpfb で前の選手）: 靴・刃・スカートはモデル自身のものを使う
const AI_SK_OPT = { man: { hideFeet: true, keepMaterials: true, noPhoto: true, matte: true, bright: 1.45, keepLen: true }, woman: { hideFeet: true, keepMaterials: true, noPhoto: true, hideSkirt: true, matte: true, bright: 1.15, keepLen: true } };
import { createJudge } from './scene/judge.js';
import { St, strokePose, crossPose, makeElement, readyPose, sitPose, bumpWin, hold, coachPose, bowPose } from './scene/choreo.js';
import { createPlush } from './scene/plush.js';
import { addAIFace } from './scene/aiface.js';

// ---- ループ状の滑走路 ----
function makeLoop(L0 = 11, r0 = 6.5) {
  const len = 4 * L0 + 2 * Math.PI * r0;
  const at = (s) => {
    s = ((s % len) + len) % len;
    if (s < 2 * L0) return { x: -L0 + s, z: r0, psi: 90 };
    s -= 2 * L0;
    if (s < Math.PI * r0) { const f = s / r0; return { x: L0 + r0 * Math.sin(f), z: r0 * Math.cos(f), psi: 90 + f / D2R }; }
    s -= Math.PI * r0;
    if (s < 2 * L0) return { x: L0 - s, z: -r0, psi: 270 };
    s -= 2 * L0;
    const f = s / r0; return { x: -L0 - r0 * Math.sin(f), z: -r0 * Math.cos(f), psi: 270 + f / D2R };
  };
  const N = 400, pts = []; for (let i = 0; i < N; i++) pts.push(at((i / N) * len));
  const nearest = (x, z) => { let b = 0, bd = 1e9; for (let i = 0; i < N; i++) { const d = (pts[i].x - x) ** 2 + (pts[i].z - z) ** 2; if (d < bd) { bd = d; b = i; } } return (b / N) * len; };
  return { len, at, nearest };
}
const leftOf = (psiDeg) => [Math.cos(psiDeg * D2R), -Math.sin(psiDeg * D2R)];
const LEAN_SIGN = -1; // 左回りのカーブ（psi が増える）で左（ローカル +X）へ傾ける
const fwdOf = (psiDeg) => [Math.sin(psiDeg * D2R), Math.cos(psiDeg * D2R)];

export function createScene(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false;
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5); // 2 だと Retina で重い
  renderer.setPixelRatio(dpr);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 200);
  const world = createWorld(scene, renderer);
  // 作戦室（演技をつくる画面）。入るときはリンク・リンクの照明・霧を外す
  const room = createRoom(scene);
  if (AI_COACH) { room.cam.pos.set(0.35, 1.74, 3.9); room.cam.look.set(-0.05, 1.64, 0); }   // Tripo のコーチは背が高いので、頭が吹き出しに隠れないように
  const arenaLights = scene.children.filter((o) => o.isLight);
  const arenaBg = scene.background, arenaFog = scene.fog;
  function showRoom(on) {
    world.group.visible = !on;   // 作戦室では会場（雪・電飾・観客のライト）を描かない。コーチの髪の前で白い粒がちらつくため
    room.group.visible = on; world.group.visible = !on;
    arenaLights.forEach((l) => { l.visible = !on; });
    scene.background = on ? new THREE.Color(0xd9dde6) : arenaBg; scene.fog = on ? null : arenaFog;
    if (on) { bloom._s ??= bloom.strength; bloom.strength = 0.05; } else if (bloom._s != null) bloom.strength = bloom._s;
  }
  const scrCam = new THREE.PerspectiveCamera(34, 16 / 9, 0.1, 200);

  const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: (window.devicePixelRatio || 1) > 1 ? 0 : 2 });
  const composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.35, 0.5, 0.9);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  // レッスン（観客のいない明るい練習リンク）。'talk' はコーチと話す画角、'demo' はお手本を追う画角
  const lesson = createLessonRink(scene, { world, renderer, bloom, arenaLights });
  let lessonView = 'talk';

  // ---- スケーター ----
  function makePair(kind) {
    const cpu = kind === 'cpu';
    const m = createSkater(cpu
      ? { name: 'cpuMan', build: 'man', scale: 0.98, seed: 21, skin: 0xc99572, skinHex: '#c99572', faceVariant: 3, palette: { suit: 0x0e5a63, suit2: 0x0e5a63, glitBase: '#03262b', hue: 175, sheen: 0x7ff0e0, pants: 0x10242b, trim: 0xd9dde6, accent: 0x8fe8ff, hair: 0xb89a62, emissive: 0x0a3a40 } }
      : { name: 'man', build: 'man', scale: 0.97, seed: 3, skinHex: '#f1c7a6', palette: { suit: 0x1a2766, suit2: 0x1a2766, glitBase: '#0a0f2c', hue: 225, sheen: 0x7f9cff, pants: 0x0d1330, trim: 0xf0c878, accent: 0xe0457d, hair: 0x2a1a12, emissive: 0x141f5a } });
    const w = createSkater(cpu
      ? { name: 'cpuWoman', build: 'woman', scale: 0.89, seed: 33, skin: 0xe9bf9f, skinHex: '#ecc3a4', faceVariant: 2, noBun: true, tailR: 0.04, palette: { suit: 0x0e5a63, suit2: 0xdff6ff, glitBase: '#03262b', hue: 185, sheen: 0xcfe0ff, pants: 0xe8b9a0, tights: 0xe6b99c, trim: 0xd9dde6, accent: 0x8fe8ff, hair: 0x14161f, emissive: 0x0a3a50, sleeve: 0xdff6ff } }
      : { name: 'woman', build: 'woman', scale: 0.88, seed: 9, skinHex: '#f5d2ba', skin: 0xf3cdb4, palette: { suit: 0x1a2766, suit2: 0xe0457d, glitBase: '#0a0f2c', hue: 335, sheen: 0x9fb4ff, sheen2: 0xffa0c8, pants: 0xe8b9a0, tights: 0xeec6ae, trim: 0xf0c878, accent: 0xe0457d, hair: 0x4a2a1c, emissive: 0x141f5a, emissive2: 0x3a0a2a, sleeve: 0xf4c8dc } });
    scene.add(m.root, w.root, w.tail.group);
    return { man: m, woman: w };
  }
  const pairs = { player: makePair('player'), cpu: makePair('cpu') };
  // 人体モデル（?body=prim で今までの体）
  const useBody = !(typeof location !== 'undefined' && /[?&]body=prim/.test(location.search));
  // コーチ（人体モデルが読めたときだけ出す）
  const coach = createSkater({ name: 'coach', build: 'man', scale: 0.92, seed: 7, skinHex: '#e0b896', palette: { suit: 0x3a4048, suit2: 0x3a4048, pants: 0x22283a, trim: 0x9aa0a8, accent: 0x9aa0a8, hair: 0x222222, sheen: 0x888888, hue: 210, glitBase: '#111111', emissive: 0x000000 } });
  coach.root.visible = false; scene.add(coach.root);
  const co = { ready: false, talk: 0, point: 0, turn: 0, x: 0, z: 0, yaw: 0, kind: '', shirt: [] };
  // コーチのシャツ: 作戦室は明るい水色。レッスンは白いリンクに溶け込まないよう、少し濃い青にする
  const COACH_SHIRT = { room: 0xb4cfec, lesson: 0x4f7fb8 };
  function setCoachShirt() { const c = mode === 'lesson' ? COACH_SHIRT.lesson : COACH_SHIRT.room; for (const m of co.shirt) m.color.setHex(c); }
  const bodiesReady = useBody ? loadBodies().then((t) => {
    for (const k of ['player', 'cpu']) { attachBody(pairs[k].man, t.man, scene, AI_SKATERS ? AI_SK_OPT.man : undefined); attachBody(pairs[k].woman, t.woman, scene, AI_SKATERS ? AI_SK_OPT.woman : undefined); }
    if (t.coach && attachBody(coach, t.coach, scene, AI_COACH ? { hideFeet: true, keepMaterials: true, noPhoto: true } : { hideFeet: true, keepMaterials: true, noPhoto: true, eyeTint: 0xd6d6de, anime: { smooth: 0.3, skin: '#e6bf9e', hideBrows: true, k: { by: -24, bw: 5, lw: 2.2, ey: -1 } }, recolor: { casualsuit: { color: COACH_SHIRT.room, map: false, rough: 0.75, normal: 0.6 }, short02: { color: 0x3a3a3a } } })) {
      co.ready = true;
      if (AI_COACH) aiFace = addAIFace(coach.root);
      coach.root.traverse((o) => { if (o.isMesh) for (const m of [].concat(o.material)) if (/casualsuit/.test(m.name || '')) co.shirt.push(m); });
      setCoachShirt();
    }
    return t;
  }).catch((e) => { console.warn('bodies', e); return null; }) : Promise.resolve(null);
  let which = 'player';
  let man = pairs.player.man, woman = pairs.player.woman;
  pairs.cpu.man.root.visible = pairs.cpu.woman.root.visible = pairs.cpu.woman.tail.group.visible = false;
  const S = { man, woman };
  const env = { man, woman };
  let role = 'lifter';
  const playerKey = () => (role === 'lifter' ? 'man' : 'woman');

  // ---- 状態 ----
  const loop = makeLoop();
  const pair = { sP: loop.len * 0.02, lc: 0, dpsi: 0, v: 4.2, phase: 0.1, off: { man: { f: 0, l: 0.6 }, woman: { f: 0, l: -0.6 } }, yawOff: { man: 0, woman: 0 }, tgtV: 4.2 };
  let mode = 'title', time = 0, frozen = false, camSnap = true, cheer = false, paused = false, timeScale = 1, camMode = 'broadcast', fovT = 42;
  const ff = { on: false, w: 0 }; const ffPrev = new THREE.Vector3(); let ffYaw = 0, ffInit = false, faceCams = false, faceCut = 0, faceCutN = 0, faceCutStart = false;
  const blend = { from: { man: new Float32Array(NK), woman: new Float32Array(NK) }, t: 99, dur: 0.4 };
  const startBlend = (d = 0.4) => { blend.from.man.set(man.pose); blend.from.woman.set(woman.pose); blend.t = 0; blend.dur = d; blend.roll = { man: sts.man.roll || 0, woman: sts.woman.roll || 0 }; };
  const queue = []; let running = null;
  const sts = { man: new St(), woman: new St() };
  const camState = { pos: new THREE.Vector3(0, 8, 30), look: new THREE.Vector3(0, 1, 0), side: 0 };
  const center = new THREE.Vector3(), tmp = new THREE.Vector3();
  const dbg = { cam: null };
  let quality = 'high', dprNow = dpr, screenTick = 0, snapPose = true, landBoost = -1, shake = 0, kcOn = false, lastJob = null;
  let heading = 0, headingInit = false; const prevMid = new THREE.Vector3();
  let cine = null; // { name, t, dur, sync, resolve }
  camera.layers.enable(1);
  const judge = createJudge(scene, () => S, camera);
  const plush = createPlush(scene);
  let aiFace = null;   // Tripo のコーチの まばたき・口
  { const rob = world.refl.onBeforeRender; // 氷の反射に判定の札・線を映さない
    world.refl.onBeforeRender = function (...a) { const v = judge.root.visible; judge.root.visible = false; rob.apply(this, a); judge.root.visible = v; }; }
  const scr = { yaw: 0, init: false };

  function initPair() {
    pair.sP = loop.len * 0.02; pair.lc = 0; pair.dpsi = 0; pair.v = 3.0; pair.tgtV = 4.2; pair.phase = 0.1;
    pair.off.man = { f: 0, l: 0.6 }; pair.off.woman = { f: 0, l: -0.6 };
    pair.yawOff.man = pair.yawOff.woman = 0;
    world.trails.clear(); world.spray.life.fill(0); world.sparks.life.fill(0);
    const p0 = loop.at(pair.sP); world.focus.set(p0.x, 0, p0.z);
    for (const pr of [pairs.player, pairs.cpu]) pr.woman.tail.init = false;
  }
  function pairCenter() { const p = loop.at(pair.sP), l = leftOf(p.psi); return { x: p.x + l[0] * pair.lc, z: p.z + l[1] * pair.lc, psi: p.psi + pair.dpsi }; }

  // ---- 滑走 ----
  function glideState(dt, M, W) {
    pair.v += (pair.tgtV - pair.v) * Math.min(1, dt * 1.5);
    // 一歩ごとに押した直後だけ少し速くなる（左右の押しで 1 周期に 2 回）
    pair.sP += pair.v * dt * (1 + 0.045 * Math.cos(Math.PI * 4 * (pair.phase - 0.72))); pair.phase += dt * 0.52;
    pair.lc *= Math.exp(-dt * 1.6); pair.dpsi *= Math.exp(-dt * 1.2);
    for (const k of ['man', 'woman']) {
      const tl = k === 'man' ? 0.6 : -0.6;
      pair.off[k].f *= Math.exp(-dt * 1.4); pair.off[k].l += (tl - pair.off[k].l) * Math.min(1, dt * 1.6);
      pair.yawOff[k] *= Math.exp(-dt * 4);
    }
    const c = pairCenter(), f = fwdOf(c.psi), l = leftOf(c.psi);
    // カーブでは遠心力に釣り合う角度だけ内側へ傾く（tanθ = v²κ/g）。直線との境目で急に変わらないよう遅らせる
    const kap = wrap180(loop.at(pair.sP + 0.5).psi - loop.at(pair.sP - 0.5).psi) * D2R;
    const leanT = Math.atan(pair.v * pair.v * kap / 9.8) / D2R;
    pair.lean = (pair.lean || 0) + (leanT - (pair.lean || 0)) * Math.min(1, dt * 2.2);
    for (const [k, st] of [['man', M], ['woman', W]]) {
      st.reset(); st.roll = LEAN_SIGN * pair.lean;
      const o = pair.off[k];
      st.x = c.x + f[0] * o.f + l[0] * o.l; st.z = c.z + f[1] * o.f + l[1] * o.l; st.wyaw = c.psi + pair.yawOff[k];
      const ph = pair.phase + (k === 'woman' ? 0.04 : 0);
      st.pose.set(strokePose(ph, { man: k === 'man', hold: k }));
      // カーブではクロスオーバーに切り替える（傾きが大きいほど強く）
      const xw = smooth((Math.abs(pair.lean) - 4) / 8);
      if (xw > 0.001) mixPose(st.pose, crossPose(ph, { man: k === 'man', hold: k, dir: pair.lean < 0 ? 'right' : 'left' }), xw, st.pose);
    }
    M.ik.r = hold('r', 'man', 'l', 'woman', 1); W.ik.l = hold('r', 'man', 'l', 'woman', 1);
  }

  // ---- 演技のあとのお辞儀 ----
  // 0〜1.6 秒: すべりながら止まって審判の方（+z）を向く → 1.9〜3.3 秒: お辞儀 → 3.5〜4.6 秒: 反対の客席へ向きを変える
  // → 4.8〜6.2 秒: もう一度お辞儀 → 手を振る。2.6 秒ごろから客席からぬいぐるみが投げ込まれる
  const BOW = { dur: 16, b1: [1.9, 3.3], turn: [3.5, 4.6], b2: [4.8, 6.2], toss: 2.6, toss2: 7.5, toss3: 11.5 };   // 6.2 秒からは余韻: 四方の客席へ手を振る
  const bowAmt = (t, [a, b]) => { const u = (t - a) / (b - a); return u <= 0 || u >= 1 ? 0 : Math.sin(Math.PI * Math.min(1, u * 1.25)) ** 1.5; };
  function bowState(dt, M, W) {
    const b = running; b.t += dt; const t = b.t;
    if (!b.init) {
      b.init = true; startBlend(0.9);
      const mx = (M.x + W.x) / 2, mz = (M.z + W.z) / 2, c = pairCenter(), f = fwdOf(c.psi);
      b.x = mx; b.z = mz; b.vx = f[0] * pair.v; b.vz = f[1] * pair.v; b.yaw0 = c.psi;
      // リンクの真ん中寄りで止まる（カメラが客席にめり込まないように）
      b.tx = clamp(mx + b.vx * 0.8, -14, 14); b.tz = clamp(mz + b.vz * 0.8, -4.5, 4.5);
    }
    // 位置: 目標の場所へなめらかに寄せる
    const k = 1 - Math.exp(-dt * 2.2); b.x += (b.tx - b.x) * k; b.z += (b.tz - b.z) * k;
    // 向き: 進行方向 → 0°（審判）→ 180°（反対側）
    const u1 = smooth(t / 1.5), u2 = smooth((t - BOW.turn[0]) / (BOW.turn[1] - BOW.turn[0]));
    const yawA = b.yaw0 + wrap180(0 - b.yaw0) * u1, yaw = lerp(yawA, 180, u2) + 75 * Math.sin(Math.max(0, t - 6.6) * 0.42) * smooth((t - 6.4) / 1.5);
    // 余韻: ゆっくりすべりながら向きを変える
    if (t > 6.6) { const a = (t - 6.6) * 0.18; b.tx = b.ox + Math.sin(a) * 1.6; b.tz = b.oz + (1 - Math.cos(a)) * 1.2; } else { b.ox = b.x; b.oz = b.z; }
    const u = Math.max(bowAmt(t, BOW.b1), bowAmt(t, BOW.b2)), wave = smooth((t - 6.3) / 0.5) + smooth((t - 1.2) / 0.4) * (1 - smooth((t - 1.8) / 0.2)) * 0.5;
    const l = leftOf(yaw);
    M.pose.set(bowPose('man', time, u, wave)); W.pose.set(bowPose('woman', time, u, wave));
    M.roll = W.roll = 0; M.pitch = W.pitch = 0;   // 滑走中のカーブの傾きを残さない（残るとお辞儀のあいだ傾いたままになる）
    M.x = b.x + l[0] * 0.5; M.z = b.z + l[1] * 0.5; M.wyaw = yaw;
    W.x = b.x - l[0] * 0.5; W.z = b.z - l[1] * 0.5; W.wyaw = yaw;
    M.ik.r = hold('r', 'man', 'l', 'woman', 1); W.ik.l = hold('r', 'man', 'l', 'woman', 1);
    if (!b.tossed && t >= BOW.toss) { b.tossed = true; plush.toss(60, 4.5); world.crowd.set(1, 7); world.pulse(0xffd166, 0.8); }
    if (!b.tossed2 && t >= BOW.toss2) { b.tossed2 = true; plush.toss(40, 4); world.crowd.set(1, 6); }
    if (!b.tossed3 && t >= BOW.toss3) { b.tossed3 = true; plush.toss(20, 3); world.crowd.set(0.9, 5); world.pulse(0xffa8d8, 0.6); }
    if (!b.done && t >= BOW.dur) { b.done = true; b.job.resolve(); }   // 終わっても次の場面まで、この姿勢で手を振り続ける
  }

  // 説明中の待機位置（奥の左。lessonrink.js の話す画角は右奥を向くので映らない）
  const PARK = { x: -9.5, z: -7.5, yaw: 35 }; // コーチのほうを向いて待つ
  function parkState(M, W) {
    M.reset(); W.reset();
    M.pose.set(readyPose('man', time)); W.pose.set(readyPose('woman', time));
    const l = leftOf(PARK.yaw);
    M.x = PARK.x + l[0] * 0.45; M.z = PARK.z + l[1] * 0.45; M.wyaw = PARK.yaw - 12;
    W.x = PARK.x - l[0] * 0.45; W.z = PARK.z - l[1] * 0.45; W.wyaw = PARK.yaw + 12;
    M.ik.r = hold('r', 'man', 'l', 'woman', 1); W.ik.l = hold('r', 'man', 'l', 'woman', 1);
  }

  // ---- 要素の実行 ----
  function beginElement(job) {
    if (job.seed != null) pair.phase = mulberry32(((job.seed | 0) * 2654435761 + job.type.length * 977 + job.type.charCodeAt(0)) >>> 0)();
    const el = makeElement(job.type, { phase: pair.phase, mode: job.mode, fail: job.fail });
    const c = pairCenter();
    const ctx = { el, t: 0, fired: new Set(), job, s0: pair.sP, lc0: pair.lc, dpsi0: pair.dpsi, A: c, zoom: 0, snap: { man: { f: pair.off.man.f, l: pair.off.man.l, yaw: pair.yawOff.man }, woman: { f: pair.off.woman.f, l: pair.off.woman.l, yaw: pair.yawOff.woman } } };
    ctx.psi0 = el.frame === 'path' ? loop.at(pair.sP).psi : c.psi;
    camState.side = 0;
    startBlend(0.35);
    return ctx;
  }
  function elemWorld(ctx, st, t) {
    const el = ctx.el;
    const bl = smooth(t / 0.35);
    const k = st === sts.man ? 'man' : 'woman';
    const f = lerp(ctx.snap[k].f, st.f, bl), l = lerp(ctx.snap[k].l, st.l, bl), yaw = lerp(ctx.snap[k].yaw, st.yaw, bl);
    if (el.frame === 'path') {
      const pa = loop.at(ctx.s0 + f), lf = leftOf(pa.psi);
      const lat = l + ctx.lc0 * (1 - smooth(t / 0.8));
      st.x = pa.x + lf[0] * lat; st.z = pa.z + lf[1] * lat; st.wyaw = pa.psi + yaw + ctx.dpsi0 * (1 - smooth(t / 0.5));
    } else {
      const fw = fwdOf(ctx.psi0), lf = leftOf(ctx.psi0);
      st.x = ctx.A.x + fw[0] * f + lf[0] * l; st.z = ctx.A.z + fw[1] * f + lf[1] * l; st.wyaw = ctx.psi0 + yaw;
    }
  }
  function finishElement(ctx) {
    const M = sts.man, W = sts.woman;
    elemWorld(ctx, M, ctx.el.dur); elemWorld(ctx, W, ctx.el.dur);
    const cx = (M.x + W.x) / 2, cz = (M.z + W.z) / 2;
    const ps = loop.nearest(cx, cz), pa = loop.at(ps), lf = leftOf(pa.psi);
    pair.sP = ps; pair.lc = (cx - pa.x) * lf[0] + (cz - pa.z) * lf[1];
    pair.dpsi = ctx.el.frame === 'path' ? 0 : wrap180(ctx.psi0 - pa.psi);
    const c = pairCenter(), f = fwdOf(c.psi), l = leftOf(c.psi);
    for (const [k, st] of [['man', M], ['woman', W]]) {
      const dx = st.x - c.x, dz = st.z - c.z;
      pair.off[k].f = dx * f[0] + dz * f[1]; pair.off[k].l = dx * l[0] + dz * l[1];
      pair.yawOff[k] = wrap180(st.wyaw - c.psi);
    }
    pair.v = ctx.el.endSpeed; pair.phase += 0.2;
    pair.lean = (M.roll || 0) / LEAN_SIGN; // 技の終わりの傾きから滑走の傾きへつなぐ
    startBlend(0.45);
  }
  function startNext() {
    const job = queue.shift(); if (!job) { running = null; return; }
    if (job.kind === 'bow') { running = { kind: 'bow', t: 0, job, init: false }; return; }
    if (job.kind === 'glide') { running = { kind: 'glide', t: 0, dur: job.sec, job }; pair.tgtV = 4.2; return; }
    lastJob = { kind: job.kind, type: job.type, mode: job.mode, fail: job.fail, seed: job.seed };
    running = { kind: 'el', ctx: beginElement(job), job };
  }

  function fireEvent(ev) {
    for (const k of (ev.who === 'both' ? ['man', 'woman'] : [ev.who])) {
      const sk = S[k]; const p = sk.root.position;
      const fw = fwdOf(sts[k].wyaw || 0);
      world.spraySpray(p.x, p.z, -fw[0], -fw[1], ev.spray, ev.power);
    }
    if (ev.spray >= 40) { landBoost = time + 0.8; if (!paused) shake = Math.max(shake, 0.02 + 0.01 * (ev.power || 1)); }
  }

  // ---- 1 フレームぶんの進行 ----
  function evalFrame(dt) {
    const M = sts.man, W = sts.woman;
    if ((mode === 'perform' || mode === 'lesson') && !kcOn) {
      if (!running && queue.length) startNext();
      if (running && running.kind === 'el') {
        const ctx = running.ctx, el = ctx.el;
        let rate = 1;
        if (el.slow && el.slow[2] !== 1) rate = 1 - (1 - el.slow[2]) * bumpWin(ctx.t, el.slow[0], el.slow[1], 0.12);
        const t0 = ctx.t; ctx.t = Math.min(el.dur, ctx.t + dt * rate);
        M.reset(); W.reset();
        el.eval(ctx.t, M, W);
        elemWorld(ctx, M, ctx.t); elemWorld(ctx, W, ctx.t);
        (el.events || []).forEach((ev, i) => { if (!ctx.fired.has(i) && ctx.t >= ev.t && t0 < ev.t + 1e-6) { ctx.fired.add(i); fireEvent(ev); } });
        if (el.continuous) for (const c of el.continuous) if (ctx.t > c.from && ctx.t < c.to) for (const k of (c.who === 'both' ? ['man', 'woman'] : [c.who])) { const p = S[k].root.position; world.spraySpray(p.x, p.z, 0, 0, Math.ceil(c.rate * dt), c.power); }
        ctx.zoom = el.zoom ? el.zoom(ctx.t) : 0;
        if (faceCams && !ctx.faceDone && ctx.job.mode === 'ok' && ctx.t >= el.tLand + 0.12) {
          ctx.faceDone = true; faceCutN++;
          const pick = ctx.job.seed != null ? (mulberry32((ctx.job.seed | 0) + 7)() < 0.6) : (faceCutN % 2 === 1);
          if (pick) { faceCut = 1.0; faceCutStart = true; }
        }
        if (ctx.t >= el.dur) { finishElement(ctx); const j = running.job; running = null; j.resolve(); }
        return;
      }
      if (running && running.kind === 'bow') { bowState(dt, M, W); return; }
      if (running && running.kind === 'glide') {
        running.t += dt; if (running.t >= running.dur) { const j = running.job; running = null; j.resolve(); }
      }
      // レッスンでコーチが説明している間は、選手をリンクの奥（話す画角の外）で待たせる。お手本の画角では今まで通り滑る
      if (mode === 'lesson' && lessonView === 'talk') { parkState(M, W); return; }
      glideState(dt, M, W);
      return;
    }
    // 静的モード
    M.reset(); W.reset();
    if (mode === 'result' || kcOn) {
      M.pose.set(sitPose('man', time, cheer)); W.pose.set(sitPose('woman', time, cheer));
      M.x = 0.55; M.z = -8.2; M.wyaw = 0; W.x = -0.55; W.z = -8.2; W.wyaw = 0;
      M.look = { w: 0.7, at: camera.position }; W.look = { w: 0.7, at: camera.position };
    } else {
      M.pose.set(readyPose('man', time)); W.pose.set(readyPose('woman', time));
      M.x = 0.45; M.z = 0; M.wyaw = -12; W.x = -0.45; W.z = 0; W.wyaw = 12;
      M.ik.r = hold('r', 'man', 'l', 'woman', 1); W.ik.l = hold('r', 'man', 'l', 'woman', 1);
    }
  }

  // ---- スケーターへ反映 ----
  const bl = new Float32Array(NK);
  function apply(dt) {
    blend.t += dt;
    const bw = smooth(blend.t / blend.dur);
    for (const k of ['man', 'woman']) {
      const st = sts[k], sk = S[k];
      const pose = bw < 1 ? mixPose(blend.from[k], st.pose, bw, bl) : st.pose;
      // カーブの傾きなど体全体の傾きも、技の切り替わりで急に戻さない
      const rd = Math.max(blend.dur, 0.6);
      if (blend.t < rd && blend.roll && !st.free) st.roll = blend.roll[k] + (st.roll - blend.roll[k]) * smooth(blend.t / rd);
      // 関節をなめらかに（約 20ms の追従フィルタ）
      const sm = sk._sm || (sk._sm = new Float32Array(NK));
      if (snapPose || dt > 0.2) sm.set(pose);
      else { const a = 1 - Math.exp(-dt * 45); for (let i = 0; i < NK; i++) sm[i] += (pose[i] - sm[i]) * a; }
      sk.applyPose(sm);
      sk.spinRate = st.spin;
      sk.place(st.x, st.z, { yaw: st.wyaw, pitch: st.pitch, roll: st.roll, lift: st.lift, free: st.free, y: st.y });
    }
    for (const k of ['man', 'woman']) {
      const st = sts[k], sk = S[k], other = S[k === 'man' ? 'woman' : 'man'];
      for (const s of ['l', 'r']) {
        const spec = st.ik[s];
        if (spec && spec.w > 0.001) { sk.ik[s].w = spec.w; spec.fn(env, sk.ik[s].t); } else sk.ik[s].w = 0;
      }
      if ((ff.on || faceCut > 0) && sk === S[playerKey()]) { sk.look.w = 0.85; sk.look.t.copy(camera.position); }
      else if (st.look && st.look.w > 0.001) {
        sk.look.w = st.look.w;
        if (st.look.at) sk.look.t.copy(st.look.at); else other.head.getWorldPosition(sk.look.t);
      } else sk.look.w = 0;
    }
    snapPose = false;
    man.finish(); woman.finish();
    updateCoach(dt);
    man.updateSecondary(dt, time); woman.updateSecondary(dt, time);
    man.updateGlint(dt, time); woman.updateGlint(dt, time);
    const land = time < landBoost;
    for (const k of ['man', 'woman']) for (const s of ['l', 'r']) {
      const p = S[k].bladePoints[s];
      world.trails.stamp(k + s, p.x, p.z, p.y < 0.035 && !sts[k].free, time, land ? 0.045 : 0.026, land ? 2.4 : 1);
    }
  }

  // ---- コーチ: キス＆クライでは隣に座る、組み立て画面では横に立つ、演技中はリンクの外から見守る ----
  const _cv = new THREE.Vector3();
  function updateCoach(dt) {
    // コーチは作戦室だけに出す（リンクの場面では出さない）
    if (!co.ready || (mode !== 'room' && mode !== 'lesson')) { coach.root.visible = false; return; }
    coach.root.visible = true;
    co.talk = Math.max(0, co.talk - dt);
    const talk = Math.min(1, co.talk * 2);
    let kind, x, z, yaw;
    if (mode === 'result' || kcOn) { kind = 'sit'; x = 1.6; z = -8.2; yaw = -8; }
    else if (mode === 'room') { kind = 'stand'; x = room.coach.x; z = room.coach.z; yaw = room.coach.yaw + co.turn; }
    else if (mode === 'lesson') { kind = 'stand'; x = lesson.coach.x; z = lesson.coach.z; yaw = lesson.coach.yaw + co.turn; }
    else if (mode === 'select') { kind = 'stand'; x = 1.55; z = 0.55; yaw = -35; }
    // 演技中: 奥の長辺のボード（氷の端 z=-RR、ボード厚 0.22）の外側に立ち、ボードに手をかけて見守る。
    // 正面の審判席カメラからは選手の奥に小さく映り、中継カメラにはときどき入る位置
    else { kind = 'boards'; x = -6.5; z = -(RR + 0.22 + 0.2); yaw = 0; }
    coach.applyPose(coachPose(kind, time, { talk, cheer: cheer && kind !== 'boards', point: mode === 'room' || mode === 'lesson' ? co.point : 0 }));
    coach.place(x, z, { yaw, lift: -0.085 });
    coach.look.w = 0.75;
    if (mode === 'perform' || kind === 'boards') coach.look.t.set((man.root.position.x + woman.root.position.x) / 2, 1.0, (man.root.position.z + woman.root.position.z) / 2);
    else if (mode === 'lesson') {
      // 説明中はカメラ（見ている人）を見る。指さすときとお手本の間は選手を見る
      co.point = Math.max(0, co.point - dt * 0.5); co.turn += ((co.point > 0 ? 25 : 0) - co.turn) * Math.min(1, dt * 3);
      if (co.point > 0.3 || lessonView === 'demo') coach.look.t.set((man.root.position.x + woman.root.position.x) / 2, 1.1, (man.root.position.z + woman.root.position.z) / 2);
      else coach.look.t.copy(camera.position);
    }
    else if (mode === 'room') { co.point = Math.max(0, co.point - dt * 0.5); co.turn += ((co.point > 0 ? -8 : 0) - co.turn) * Math.min(1, dt * 3); if (co.point > 0.9) coach.look.t.set(room.board.x + 0.4, room.board.y, 0.2); else coach.look.t.copy(camera.position); }
    else if (talk > 0 || kind === 'sit') coach.look.t.copy(camera.position);
    else coach.look.t.set(0, 1.4, 0);
    coach.talking = talk; coach.finish();
    if (aiFace) aiFace.update(time, talk > 0);
  }

  // ---- 映画のようなカメラ演出 ----
  const dirv = (th) => [Math.sin(th), Math.cos(th)];
  const CINE = { intro: { dur: 3.2 }, jump: { dur: 2.6, sync: true, pre: 0.75, post: 0.7 }, landing: { dur: 2.0, sync: true, pre: 0.95, post: 1.0 }, finish: { dur: 5.2 }, bow: { dur: 60 }, kisscry: { dur: Infinity } };
  function endCine() { if (!cine) return; const r = cine.resolve; cine = null; camSnap = false; if (r) r(); }
  function cineCam(dtR) {
    const c = cine; c.t += dtR;
    const inEl = running && running.kind === 'el' && running.ctx.el.judge;
    let u;
    if (c.sync && inEl) { const j = running.ctx.el.judge, t = running.ctx.t; u = (t - (j.t0 - c.pre)) / ((j.t1 + c.post) - (j.t0 - c.pre)); }
    else u = c.t / c.dur;
    if (c.name !== 'kisscry' && ((c.sync && inEl ? u >= 1 : c.t >= c.dur) || c.t > c.dur + 12)) { endCine(); return null; }
    const uu = clamp(u, 0, 1), su = smooth(uu);
    const mx = (man.root.position.x + woman.root.position.x) / 2, mz = (man.root.position.z + woman.root.position.z) / 2;
    const my = Math.max(man.root.position.y, woman.root.position.y);
    const cy = 1.05 + Math.min(1.3, Math.max(0, my - 1) * 0.5);
    const sd = camState.side || 1;
    const P = new THREE.Vector3(), Lk = new THREE.Vector3(mx, cy, mz); let fov = 36, kp = 8, kl = 12;
    if (c.name === 'intro') {
      const a = dirv(heading + sd * Math.PI / 2), b = dirv(heading), e = su;
      const R = lerp(17, 4.6, e), F = lerp(-5, 1.8, e);
      P.set(mx + a[0] * R + b[0] * F, lerp(10, 1.4, e), mz + a[1] * R + b[1] * F); Lk.y = lerp(3.0, 1.15, e); fov = lerp(52, 36, e); kp = 40; kl = 40;
    } else if (c.name === 'jump') {
      const th = heading + sd * lerp(1.45, 0.3, su), R = lerp(5.8, 3.9, su), d = dirv(th);
      P.set(mx + d[0] * R, 0.55 + 0.9 * Math.sin(Math.PI * uu) + 0.4 + my * 0.5, mz + d[1] * R); fov = lerp(40, 33, su); kp = 9; kl = 14;
    } else if (c.name === 'landing') {
      const f = dirv(heading), l = dirv(heading + sd * Math.PI / 2), R = lerp(5.2, 2.9, su);
      P.set(mx + f[0] * R + l[0] * 1.0, lerp(0.95, 0.3, su), mz + f[1] * R + l[1] * 1.0); Lk.y = lerp(0.8, 0.5, su); fov = lerp(36, 28, su); kp = 8; kl = 12;
    } else if (c.name === 'finish') {
      const e = su, d = dirv(heading + sd * lerp(0.7, 1.45, e)), R = lerp(3.4, 19, e);
      P.set(mx + d[0] * R, lerp(1.25, 8.5, e * e), mz + d[1] * R); Lk.y = lerp(1.1, 0.8, e); fov = lerp(34, 48, e); kp = 14; kl = 14;
    } else if (c.name === 'bow') {
      // 審判側（+z）の正面から寄りで撮り、2 回目のお辞儀で引いて、ぬいぐるみが降るリンク全体を見せる
      const e = smooth((c.t - 3.3) / 3.2), bx = running && running.kind === 'bow' ? running.x : mx, bz = running && running.kind === 'bow' ? running.z : mz;
      P.set(bx + Math.sin(c.t * 0.25) * lerp(0.6, 3, e), lerp(1.6, 6.5, e), Math.min(bz + lerp(7.2, 12, e), 13)); Lk.set(bx, lerp(0.55, 0.2, e), bz - lerp(0, 3, e)); fov = lerp(36, 50, e); kp = 3; kl = 4;
      // 余韻: 二人のまわりをゆっくり回りながら少しずつ寄る
      const g = smooth((c.t - 6.5) / 3), oa = 0.11 * Math.max(0, c.t - 6.5), R = lerp(9.5, 6.5, smooth((c.t - 9) / 6));
      if (g > 0) { P.lerp(new THREE.Vector3(bx + Math.sin(oa) * R, lerp(4.2, 2.4, smooth((c.t - 9) / 6)), Math.min(bz + Math.cos(oa) * R, 13)), g); Lk.lerp(new THREE.Vector3(bx, 1.0, bz), g); fov = lerp(fov, 40, g); }
    } else if (c.name === 'kisscry') {
      const e = smooth(c.t / 3.2);
      P.set(Math.sin(c.t * 0.35) * 0.6, 1.5 + 0.05 * Math.sin(c.t * 0.5), -8.2 + lerp(12.5, 10.0, e)); Lk.set(0, 2.55, -8.2); fov = lerp(54, 48, e); kp = 4; kl = 6;
    }
    return { pos: P, look: Lk, fov, kp, kl };
  }

  // ---- カメラ ----
  function updateCamera(dt) {
    const dtReal = dt;
    const want = new THREE.Vector3(), look = new THREE.Vector3();
    let kPos = 3, kLook = 6;
    if (dbg.cam) {
      const d = dbg.cam; center.set((man.root.position.x + woman.root.position.x) / 2, 0, (man.root.position.z + woman.root.position.z) / 2);
      if (d.who === 'woman') center.set(woman.root.position.x, 0, woman.root.position.z);
      look.set(center.x, d.ty ?? 1.0, center.z);
      if (d.bone) { const sk = d.who === 'woman' ? woman : man, b = sk.body && sk.body.bones[d.bone]; if (b) { b.getWorldPosition(look); center.set(look.x, 0, look.z); d.ty = look.y; } }
      const az = d.az + (d.rel ? man.root.rotation.y : 0); want.set(center.x + Math.sin(az) * d.dist, (d.ty ?? 1) + d.h, center.z + Math.cos(az) * d.dist);
      kPos = kLook = 60;
    } else if (mode === 'title') {
      const a = time * 0.14, r = 28 + 4 * Math.sin(time * 0.2);
      want.set(Math.sin(a) * r, 8.5 + 2.5 * Math.cos(time * 0.17), Math.cos(a) * r); look.set(0, 2.6, 0); kPos = 2; kLook = 3;
    } else if (mode === 'lesson' && lessonView === 'talk') {
      // ゆれは作戦室と同じくらい小さく（吹き出しの矢印をコーチの頭に固定しているので、大きく動かさない）
      want.copy(lesson.cam.pos); want.x += Math.sin(time * 0.19) * 0.012; want.y += Math.sin(time * 0.29) * 0.006; look.copy(lesson.cam.look); kPos = 3; kLook = 3;
    } else if (mode === 'room') {
      want.copy(room.cam.pos); want.x += Math.sin(time * 0.21) * 0.012; want.y += Math.sin(time * 0.33) * 0.006; look.copy(room.cam.look); kPos = 3; kLook = 3;
    } else if (mode === 'select') {
      const a = Math.sin(time * 0.35) * 0.35;
      want.set(Math.sin(a) * 4.3, 1.45 + 0.1 * Math.sin(time * 0.5), Math.cos(a) * 4.3); look.set(0, 1.1, 0); kPos = 2.5; kLook = 4;
    } else if (mode === 'result' || kcOn) {
      const a = Math.sin(time * 0.3) * 0.25;
      want.set(Math.sin(a) * 4.6, 1.35, -8.2 + Math.cos(a) * 4.6); look.set(0, 0.95, -8.2); kPos = 2.5; kLook = 4;
    } else {
      const mx = (man.root.position.x + woman.root.position.x) / 2, mz = (man.root.position.z + woman.root.position.z) / 2;
      const my = Math.max(man.root.position.y, woman.root.position.y);
      const c = pairCenter(), f = fwdOf(c.psi), l = leftOf(c.psi);
      const inEl = running && running.kind === 'el';
      const zoom = inEl ? (running.ctx.zoom || 0) : 0;
      if (camState.side === 0 || !inEl) { const toC = -(mx * l[0] + mz * l[1]); camState.side = toC >= 0 ? 1 : -1; }
      const yb = inEl ? Math.min(1.5, Math.max(0, my - 1) * 0.6) : 0;
      let dist = lerp(9.5, 5.8, zoom), h = lerp(2.5, 1.7, zoom) + yb, lead = 1.8, ang = 0.28; const sd = camState.side;
      fovT = 42;
      if (camMode === 'close') { dist = lerp(4.9, 3.5, zoom); h = lerp(1.5, 1.2, zoom) + yb * 0.7; lead = 1.0; ang = 0.5; fovT = 38; }
      if (camMode === 'judge') {
        want.set(clamp(mx * 0.85, -15, 15), 2.55, 12.2); look.set(mx, 1.05 + Math.min(1.4, Math.max(0, my - 1.0) * 0.6), mz); fovT = 30 - zoom * 4; kPos = 2.5;
      } else if (camMode === 'top') {
        want.set(mx, 14.5, mz + 3.2); look.set(mx, 0.4, mz); fovT = 46; kPos = 4; kLook = 8;
      } else {
        want.set(mx + f[0] * (lead + dist * Math.sin(ang)) + l[0] * sd * dist * Math.cos(ang), h, mz + f[1] * (lead + dist * Math.sin(ang)) + l[1] * sd * dist * Math.cos(ang));
        look.set(mx + f[0] * 0.8, (camMode === 'close' ? 1.15 : 1.05) + Math.min(1.2, Math.max(0, my - 1.0) * 0.5), mz + f[1] * 0.8);
        want.x = clamp(want.x, -22, 22); want.z = clamp(want.z, -9.8, 9.8);
      }
    }
    // 顔のクローズアップ（フォーカス or 着氷カット）
    const faceOn = ff.on || faceCut > 0;
    if (faceOn) {
      const sk = S[playerKey()], hp = new THREE.Vector3(); sk.head.getWorldPosition(hp);
      const tgtYaw = sk.root.rotation.y;
      if (faceCutStart || ffInit) { ffYaw = tgtYaw; ffInit = false; }
      else if (!(faceCut > 0)) ffYaw += wrapPi(tgtYaw - ffYaw) * Math.min(1, dtReal * 1.5);
      const a = ffYaw + Math.sin(time * 0.6) * 0.35;
      const dist = 1.55;
      want.set(hp.x + Math.sin(a) * dist, hp.y + 0.06, hp.z + Math.cos(a) * dist);
      const kp = ff.on ? 6 : 30, kl = ff.on ? 10 : 30;
      const vel = ffPrev.lengthSq() > 0 && dtReal > 0 ? hp.clone().sub(ffPrev).divideScalar(dtReal) : new THREE.Vector3();
      ffPrev.copy(hp); if (vel.length() > 12) vel.setLength(12);
      want.addScaledVector(vel, 1 / kp); look.set(hp.x, hp.y - 0.04, hp.z).addScaledVector(vel, 1 / kl);
      kPos = kp; kLook = kl; fovT = 28;
      if (faceCutStart) { camState.pos.copy(want); camState.look.copy(look); faceCutStart = false; }
    }
    let fovGoal = faceOn ? 28 : mode === 'room' ? room.cam.fov : mode === 'lesson' ? (lessonView === 'talk' ? lesson.cam.fov : fovT) : (mode === 'select' ? 36 : (mode === 'perform' ? fovT : 42));
    if (cine && !dbg.cam) {
      const r = cineCam(dtReal);
      if (r) { want.copy(r.pos); look.copy(r.look); kPos = r.kp; kLook = r.kl; fovGoal = r.fov; if (cine.snap) { camSnap = true; cine.snap = false; } }
    }
    if (faceCut > 0) { faceCut -= dtReal; if (faceCut <= 0) camSnap = true; }
    if (camSnap) { camState.pos.copy(want); camState.look.copy(look); camSnap = false; }
    else { camState.pos.lerp(want, 1 - Math.exp(-dt * kPos)); camState.look.lerp(look, 1 - Math.exp(-dt * kLook)); }
    camera.position.copy(camState.pos);
    if (shake > 0.0005) { camera.position.x += (Math.random() - 0.5) * shake; camera.position.y += (Math.random() - 0.5) * shake; shake *= Math.exp(-dtReal * 9); }
    camera.lookAt(camState.look);
    camera.fov = lerp(camera.fov, fovGoal, Math.min(1, (faceOn && faceCut > 0 ? 30 : cine ? 6 : 3) * dtReal)); camera.updateProjectionMatrix();
  }

  // ---- メインループ ----
  let raf = 0, last = performance.now(), W_ = 0, H_ = 0;
  function update(dt, dtReal = dt) {
    time += dt;
    evalFrame(dt); apply(dt);
    // 進行方向（カメラ演出用）
    { const mx = (man.root.position.x + woman.root.position.x) / 2, mz = (man.root.position.z + woman.root.position.z) / 2;
      if (!headingInit) { heading = pairCenter().psi * D2R; headingInit = true; prevMid.set(mx, 0, mz); }
      else if (dt > 1e-4) { const vx = (mx - prevMid.x) / dt, vz = (mz - prevMid.z) / dt; if (Math.hypot(vx, vz) > 0.8 && Math.hypot(vx, vz) < 12) heading += wrapPi(Math.atan2(vx, vz) - heading) * Math.min(1, dt * 4); prevMid.set(mx, 0, mz); }
      else prevMid.set(mx, 0, mz); }
    updateCamera(dtReal);
    judge.update((mode === 'perform' || mode === 'lesson') && running && running.kind === 'el' ? running.ctx : null, dt);
    if (world.screens.canvasSrc) world.screens.touch();
    tmp.set((man.root.position.x + woman.root.position.x) / 2, 0, (man.root.position.z + woman.root.position.z) / 2);
    const pxScale = (H_ * dprNow) / (2 * Math.tan(camera.fov * D2R / 2));
    world.update(dt, time, camera, tmp, pxScale);
    plush.update(dt, camera);
  }
  // 大型ビジョン用のカメラ（実況の寄り・顔・リプレイ）
  function placeScreenCam(dtR) {
    const mode_ = world.screens.mode;
    const mx = (man.root.position.x + woman.root.position.x) / 2, mz = (man.root.position.z + woman.root.position.z) / 2;
    const my = Math.max(man.root.position.y, woman.root.position.y), cy = 1.05 + Math.min(1.3, Math.max(0, my - 1) * 0.5);
    const f = dirv(heading), l = dirv(heading + Math.PI / 2);
    if (mode === 'title' || mode === 'select') { scrCam.position.set(Math.sin(time * 0.3) * 3, 1.5, 4.2); scrCam.lookAt(0, 1.1, 0); scrCam.fov = 36; }
    else if (mode_ === 'face') {
      const sk = S[playerKey()]; sk.head.updateWorldMatrix(true, false); const hp = new THREE.Vector3(); sk.head.getWorldPosition(hp);
      const tgt = sk.root.rotation.y; if (!scr.init) { scr.yaw = tgt; scr.init = true; }
      scr.yaw += clamp(wrapPi(tgt - scr.yaw), -4 * dtR, 4 * dtR) * 1;
      scrCam.position.set(hp.x + Math.sin(scr.yaw) * 1.15, hp.y + 0.05, hp.z + Math.cos(scr.yaw) * 1.15); scrCam.lookAt(hp.x, hp.y - 0.01, hp.z); scrCam.fov = 24;
    } else if (mode_ === 'replay') {
      scrCam.position.set(mx + l[0] * 5.4 + f[0] * 1.5, 0.45 + my * 0.3, mz + l[1] * 5.4 + f[1] * 1.5); scrCam.lookAt(mx, cy * 0.9, mz); scrCam.fov = 26;
    } else {
      scrCam.position.set(mx + f[0] * 4.6 - l[0] * 1.8, 1.25 + my * 0.25, mz + f[1] * 4.6 - l[1] * 1.8); scrCam.lookAt(mx, cy, mz); scrCam.fov = 34;
    }
    scrCam.updateProjectionMatrix();
  }
  let lastRealDt = 1 / 60;
  function renderScreen() {
    const sc = world.screens;
    if (quality === 'low' || sc.canvasSrc || mode === 'room' || mode === 'lesson') return;
    placeScreenCam(lastRealDt * 2);
    const rf = world.refl.visible; world.refl.visible = false; sc.group_vis = false;
    const vis = sc.screens.map((x) => x.g.visible);
    for (const x of sc.screens) x.g.visible = false;
    judge.root.visible = false;
    const prevT = renderer.getRenderTarget();
    renderer.setRenderTarget(sc.rt); renderer.render(scene, scrCam); renderer.setRenderTarget(prevT);
    judge.root.visible = true; sc.screens.forEach((x, i) => { x.g.visible = vis[i]; }); world.refl.visible = rf;
  }
  let shadowTick = 0;
  // 画面の一部（窓）だけに 3D を見せるとき、カメラの真ん中がその窓の真ん中に来るよう描画範囲をずらす
  let viewWin = null;
  function applyViewWin() {
    if (viewWin && W_ && H_) {
      const r = canvas.getBoundingClientRect();
      camera.aspect = viewWin.w / viewWin.h;
      camera.setViewOffset(viewWin.w, viewWin.h, -(viewWin.x - r.left), -(viewWin.y - r.top), W_, H_);
    } else if (camera.view && camera.view.enabled) {
      camera.clearViewOffset(); camera.aspect = (W_ || 1) / (H_ || 1); camera.updateProjectionMatrix();
    }
  }
  function render() {
    applyViewWin();
    if ((shadowTick++) % 2 === 0) renderer.shadowMap.needsUpdate = true; // 影は 2 コマに 1 回
    if (quality !== 'low' && ((screenTick++) % 4 === 0)) renderScreen();  // 大型ビジョンは 4 コマに 1 回
    composer.render();
  }
  // 自動の品質調整：最初の約 2 秒の平均 fps が低ければ low に落とす（autoQuality=false で無効）
  let autoQuality = !/[?&]hq\b/.test(location.search), fpsAcc = 0, fpsN = 0, fpsSkip = 30;
  function watchFps(dtR) {
    if (!autoQuality || quality === 'low') return;
    if (fpsSkip > 0) { fpsSkip--; return; }
    fpsAcc += dtR; fpsN++;
    if (fpsN >= 120) {
      const fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0;
      if (fps < 42) { console.info('[scene] 平均 ' + fps.toFixed(0) + 'fps のため軽い表示に切り替え'); api.setQuality('low'); autoQuality = false; }
    }
  }
  function frame(now) {
    raf = requestAnimationFrame(frame);
    const raw = (now - last) / 1000;
    const dtR = clamp(raw, 0, 1 / 20); last = now; lastRealDt = dtR;
    if (!document.hidden && raw > 0 && raw < 0.5) watchFps(raw);
    if (frozen) { render(); return; }
    update(paused ? 0 : dtR * timeScale, dtR); render();
  }
  function resize() {
    const w = canvas.clientWidth || window.innerWidth, h = canvas.clientHeight || window.innerHeight;
    if (w === W_ && h === H_) return; W_ = w; H_ = h;
    renderer.setPixelRatio(dprNow); renderer.setSize(w, h, false); composer.setPixelRatio(dprNow); composer.setSize(w, h);
    bloom.resolution.set(Math.round(w / 2), Math.round(h / 2));
    camera.aspect = w / h; camera.updateProjectionMatrix();
    world.refl.getRenderTarget().setSize(Math.max(64, Math.round(w * dprNow * 0.35)), Math.max(64, Math.round(h * dprNow * 0.35)));
  }
  const onResize = () => resize();
  window.addEventListener('resize', onResize);
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null; if (ro) ro.observe(canvas);
  resize();
  world.setMood('title');
  raf = requestAnimationFrame(frame);

  // ---- 止める・飛ぶ（判定の可視化用）----
  function ensureRunning() {
    if (mode !== 'perform' || kcOn) return null;
    let guard = 0;
    while ((!running || running.kind !== 'el') && guard++ < 40) {
      if (running && running.kind === 'bow') { bowState(dt, M, W); return; }
      if (running && running.kind === 'glide') { running.job.resolve(); running = null; }
      if (!queue.length) break;
      startNext();
    }
    if (running && running.kind === 'el') return running;
    if (lastJob) {
      initPair();
      const job = Object.assign({}, lastJob, { resolve() {} });
      running = { kind: 'el', ctx: beginElement(job), job };
      return running;
    }
    return null;
  }
  function seekTo(r, t) {
    const ctx = r.ctx, el = ctx.el, M = sts.man, W = sts.woman;
    ctx.t = clamp(t, 0, el.dur);
    M.reset(); W.reset();
    el.eval(ctx.t, M, W);
    elemWorld(ctx, M, ctx.t); elemWorld(ctx, W, ctx.t);
    ctx.zoom = el.zoom ? el.zoom(ctx.t) : 0;
    (el.events || []).forEach((ev, i) => { if (ev.t <= ctx.t) ctx.fired.add(i); else ctx.fired.delete(i); });
    blend.t = 99; snapPose = true; camSnap = true;
    apply(0.0001);
    paused = true;
  }

  // ---- 公開 API ----
  const api = {
    bodiesReady,
    // コーチが話す（秒）。身ぶりとうなずきが入る
    coachTalk(sec = 2.5) { co.talk = Math.max(co.talk, sec); },
    coachPoint(sec = 2) { co.point = Math.max(co.point, sec); co.talk = Math.max(co.talk, sec); },
    // 作戦室の画面上の位置（CSS ピクセル）。ボードの四隅と、コーチの頭
    roomLayout() {
      const r = canvas.getBoundingClientRect(), v = new THREE.Vector3();
      const px = (x, y, z) => { v.set(x, y, z).project(camera); return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height }; };
      const b = room.board, a = px(b.x - b.w / 2, b.y + b.h / 2, b.z), c = px(b.x + b.w / 2, b.y - b.h / 2, b.z);
      let head = null;
      if (co.ready && coach.head) {   // 吹き出しの先は頭の少し上（Tripo のコーチは頭の骨から測る）
        const hb = AI_COACH && coach.body?.bones?.head;
        if (hb) { hb.getWorldPosition(v); v.y += 0.2 * (coach.body.scale || 1) + 0.04; } else { coach.head.getWorldPosition(v); v.y += 0.12; }
        head = px(v.x, v.y, v.z);
      }
      return { board: { x: a.x, y: a.y, w: c.x - a.x, h: c.y - a.y }, head };
    },
    hasCoach() { return co.ready; },
    // 3D を見せる窓（CSS ピクセルの { x, y, w, h }）。null で全画面に戻す
    setViewWindow(r) { viewWin = r && r.w > 10 && r.h > 10 ? { x: r.x, y: r.y, w: r.w, h: r.h } : null; applyViewWin(); },
    // レッスンの画角: 'talk'（コーチと話す）| 'demo'（お手本を追う）
    lessonView(v) { if ((v === 'talk' || v === 'demo') && v !== lessonView) { lessonView = v; camSnap = true; camState.side = 0; } return lessonView; },
    _coach() { const p = coach.root.position; return { vis: coach.root.visible, x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2), cine: cine && cine.name, mode }; },
    setFace(img) { pairs.player[playerKey()].setFace(img); api._faceImg = img; },
    setRole(r) {
      role = r === 'flyer' ? 'flyer' : 'lifter';
      pairs.player[role === 'lifter' ? 'woman' : 'man'].setFace(null);
      if (api._faceImg) pairs.player[playerKey()].setFace(api._faceImg);
    },
    setMode(m) {
      if (!['title', 'select', 'perform', 'result', 'room', 'lesson'].includes(m) || m === mode) return;
      startBlend(0.5); mode = m; plush.clear(); camSnap = true; cheer = false; endCine(); snapPose = true;
      if (kcOn) { kcOn = false; world.setKC(false); }
      world.setMood(m === 'room' ? 'select' : m === 'lesson' ? 'perform' : m);
      if (m !== 'lesson') lesson.show(false);
      showRoom(m === 'room');
      if (m === 'lesson') { lesson.show(true); lessonView = 'talk'; co.turn = 0; }
      setCoachShirt();
      { const o = pairs[which]; o.man.root.visible = o.woman.root.visible = m !== 'room'; }
      if (m === 'perform' || m === 'lesson') {
        initPair();
      } else {
        for (const j of queue.splice(0)) j.resolve();
        if (running && running.job) running.job.resolve(); running = null;
      }
    },
    focusFace(on = true) { ff.on = !!on; if (ff.on) { ffInit = true; faceCutStart = false; } else camSnap = false; },
    setFaceCams(on = true) { faceCams = !!on; if (!faceCams) faceCut = 0; },
    getPlayerScreenPos() {
      const sk = pairs.player[playerKey()];
      if (which !== 'player') return { x: 0, y: 0, visible: false };
      camera.updateMatrixWorld(); sk.head.updateWorldMatrix(true, false);
      const v = new THREE.Vector3(0, 0.17, 0); sk.head.localToWorld(v); v.project(camera);
      const r = canvas.getBoundingClientRect();
      const vis = v.z > -1 && v.z < 1 && Math.abs(v.x) <= 1.05 && Math.abs(v.y) <= 1.05;
      return { x: r.left + (v.x * 0.5 + 0.5) * r.width, y: r.top + (-v.y * 0.5 + 0.5) * r.height, visible: vis };
    },
    setTimeScale(v) { timeScale = clamp(+v || 1, 0.1, 2); },
    setCamera(n) { if (['broadcast', 'judge', 'close', 'top'].includes(n)) { camMode = n; camState.side = 0; } },
    pause(b = true) { paused = !!b; },
    reset() {
      for (const j of queue.splice(0)) j.resolve();
      if (running && running.job) running.job.resolve(); running = null;
      initPair(); plush.clear(); blend.t = 99; camSnap = true; cheer = false; camState.side = 0; faceCut = 0; faceCutStart = false; endCine(); judge.reset(); snapPose = true; headingInit = false;
    },
    setPair(w) {
      if (!pairs[w] || w === which) return;
      const o = pairs[which]; o.man.root.visible = o.woman.root.visible = o.woman.tail.group.visible = false;
      which = w; const n = pairs[w]; n.man.root.visible = n.woman.root.visible = n.woman.tail.group.visible = true;
      man = n.man; woman = n.woman; S.man = man; S.woman = woman; env.man = man; env.woman = woman;
      for (const j of queue.splice(0)) j.resolve(); if (running && running.job) running.job.resolve(); running = null;
      startBlend(0.3); camSnap = true; n.woman.tail.init = false; world.trails.clear(); snapPose = true;
    },
    playElement(type, o = {}) {
      const success = o.success !== false, fall = !!o.fall;
      const m = fall ? 'fall' : success ? 'ok' : 'wobble';
      const fail = ['throw', 'twist', 'lift', 'deathspiral'].includes(type) ? 'woman' : playerKey();
      return new Promise((resolve) => { queue.push({ kind: 'el', type, mode: m, fail, seed: o.seed, resolve }); });
    },
    glide(sec = 1.5) { return new Promise((resolve) => { queue.push({ kind: 'glide', sec, resolve }); }); },
    // 演技のあとのお辞儀。客席からぬいぐるみと花束が投げ込まれる。終わったら resolve
    bow() { const p = new Promise((resolve) => { queue.push({ kind: 'bow', resolve }); }); api.cinematic('bow'); return p; },
    clearPlush() { plush.clear(); },
    // ===== V（3D）追加 =====
    // カメラ演出: 'intro'|'jump'|'landing'|'finish'|'kisscry' → 終わったら resolve する Promise
    cinematic(name) {
      const c = CINE[name]; if (!c) return Promise.resolve();
      endCine();
      return new Promise((resolve) => {
        cine = { name, t: 0, dur: c.dur, sync: !!c.sync, pre: c.pre || 0, post: c.post || 0, resolve, snap: true };
        if (name === 'intro') { world.introShow(c.dur + 0.4); world.crowd.set(0.5, 3); }
        if (name === 'finish') { world.finishShow(5.5); world.crowd.set(1, 6); world.pulse(0xffd166, 1); }
        if (name === 'kisscry') { world.pulse(0xffa8d8, 0.6); }
      });
    },
    // 判定の可視化の on/off。type は playElement の type（省略すると今の技に合わせて出す）
    judgeEye(type, on) {
      if (typeof type === 'boolean' || type === undefined) { on = type !== false; type = null; }
      judge.setOn(on !== false, type ? type : null);
    },
    // 'takeoff'|'peak'|'landing' の瞬間で止めて数値を返す。null / 'release' で再開
    freezeAt(phase = 'landing') {
      if (phase == null || phase === 'release' || phase === false) { paused = false; return null; }
      const r = ensureRunning(); if (!r) return null;
      const j = r.ctx.el.judge;
      const t = j ? (phase === 'takeoff' ? j.t0 : phase === 'peak' ? j.tPeak : j.t1) : r.ctx.el.tLand;
      seekTo(r, t);
      judge.update(r.ctx, 0);
      return judge.measure(r.ctx, phase);
    },
    setBigScreen(source) { world.screens.setMode(source); },
    // キス＆クライ（結果の場面）。faceCanvas は大型ビジョンに映す（省略可）
    kissAndCry(faceCanvas, on = true) {
      if (faceCanvas === false || faceCanvas === true) { on = faceCanvas; faceCanvas = null; }
      if (on) {
        for (const j of queue.splice(0)) j.resolve(); if (running && running.job) running.job.resolve(); running = null;
        kcOn = true; plush.clear(); world.setKC(true); startBlend(0.5); camSnap = true;
        if (faceCanvas) world.screens.setMode(faceCanvas); else world.screens.setMode('face');
        api.cinematic('kisscry');
        world.crowd.set(0.8, 6);
      } else {
        kcOn = false; world.setKC(false); endCine(); startBlend(0.4); camSnap = true; world.screens.setMode('live');
      }
    },
    // 観客の盛り上がり 0〜1（しばらく保って、ゆっくり落ち着く）。高いと光もはしる
    crowd(level = 0.5) {
      level = clamp(+level || 0, 0, 1);
      world.crowd.set(level, level > 0.6 ? 4 : 2.5);
      if (level >= 0.65) world.pulse(level > 0.9 ? 0xffd166 : 0x6fd8ff, (level - 0.4) * 1.3);
    },
    // 'high' | 'low'
    setQuality(q) {
      quality = q === 'low' ? 'low' : 'high';
      const low = quality === 'low';
      world.setQuality(quality);
      world.lights.key.castShadow = !low;
      bloom.enabled = !low;
      dprNow = low ? Math.min(dpr, 1) : dpr; W_ = 0; resize();
    },
    get quality() { return quality; },
    celebrate() { cheer = true; world.crowd.set(1, 6); world.pulse(0xffd166, 0.9); const c = mode === 'result' ? { x: 0, z: -8 } : { x: tmp.x, z: tmp.z }; world.celebrate(c.x, c.z); },
    dispose() {
      cancelAnimationFrame(raf); window.removeEventListener('resize', onResize); if (ro) ro.disconnect();
      for (const j of queue.splice(0)) j.resolve(); if (running && running.job) running.job.resolve();
      for (const pr of [pairs.player, pairs.cpu]) { pr.man.dispose(); pr.woman.dispose(); scene.remove(pr.man.root, pr.woman.root, pr.woman.tail.group); }
      endCine(); judge.dispose(); plush.dispose(); world.dispose(); composer.dispose(); rt.dispose(); renderer.dispose();
    },
    // --- デバッグ・テスト用 ---
    _freeze(v = true) { frozen = v; },
    _aiFace(b, o) { return aiFace ? (aiFace._set(b, o), aiFace.meshes) : -1; },
    _sk(k) { return S[k]; },
    _step(dt = 1 / 60) { update(dt); },
    _render: render,
    _dbgCam(c) { dbg.cam = c; },
    _world: world, _judge: judge,
    _info() { const i = renderer.info; return { calls: i.render.calls, tris: i.render.triangles, geos: i.memory.geometries, tex: i.memory.textures }; },
  };
  return api;
}

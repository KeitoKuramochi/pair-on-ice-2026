// 人体モデル（MakeHuman で作った glb）を、rig.js の骨組みの動きに合わせて動かす。
// rig.js の関節（Group）の回転を、人体モデルの骨にそのまま移す（リターゲット）。
// 使い方: const t = await loadBodies(); attachBody(skater, t.man, scene);
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { DIMS as D } from './rig.js';

const URLS = { man: './models/man.glb', woman: './models/woman.glb', coach: './models/coach.glb' };
let _loading = null;
export function loadBodies() {
  if (_loading) return _loading;
  const loader = new GLTFLoader();
  _loading = Promise.all(Object.entries(URLS).map(([k, u]) => loader.loadAsync(u).then((g) => [k, g]).catch((e) => { console.warn('body load failed', u, e); return [k, null]; })))
    .then((list) => Object.fromEntries(list));
  return _loading;
}

// 骨組みの関節 → 人体モデルの骨。dir は「関節の角度がすべて 0 のとき、その骨が向く方向」（骨組みのローカル＝root 基準）
function mapFor(sk) {
  const J = sk.joints, L = sk.legs, A = sk.arms;
  const m = [
    { node: J.pelvis, bone: 'pelvis', child: 'spine_01', dir: [0, 1, 0] },
    { node: J.spine1, bone: 'spine_01', child: 'spine_02', dir: [0, 1, 0] },
    { node: J.spine2, bone: 'spine_02', child: 'spine_03', dir: [0, 1, 0] },
    { node: J.chest, bone: 'spine_03', child: 'neck_01', dir: [0, 1, 0] },
    { node: J.neck, bone: 'neck_01', child: 'head', dir: [0, 1, 0] },
    { node: J.head, bone: 'head', dir: [0, 1, 0] },
  ];
  for (const s of ['l', 'r']) {
    m.push({ node: L[s].thigh, bone: 'thigh_' + s, child: 'calf_' + s, dir: [0, -1, 0], len: D.thigh });
    m.push({ node: L[s].shin, bone: 'calf_' + s, child: 'foot_' + s, dir: [0, -1, 0], len: D.shin });
    m.push({ node: L[s].foot, bone: 'foot_' + s, child: 'ball_' + s, dir: [0, -0.55, 1] });
    m.push({ node: A[s].arm, bone: 'upperarm_' + s, child: 'lowerarm_' + s, dir: [0, -1, 0], len: D.upper });
    m.push({ node: A[s].fore, bone: 'lowerarm_' + s, child: 'hand_' + s, dir: [0, -1, 0], len: D.fore });
    m.push({ node: A[s].hand, bone: 'hand_' + s, child: 'middle_01_' + s, dir: [0, -1, 0] });
  }
  return m;
}

const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _p = new THREE.Vector3();

function glitterMat(base, color, extra = {}) {
  const m = base ? base.clone() : new THREE.MeshPhysicalMaterial({ roughness: 0.4 });
  if (color != null) m.color.set(color);
  Object.assign(m, extra);
  return m;
}

// sk: rig.js の createSkater の戻り値。tmpl: loadBodies() の1つ（gltf）
export function attachBody(sk, tmpl, scene) {
  if (!tmpl) return null;
  const isMan = sk.isMan, cfg = sk.cfg, pal = cfg.palette;
  const model = cloneSkinned(tmpl.scene);
  const bones = {};
  model.traverse((o) => { if (o.isBone) bones[o.name] = o; });
  if (!bones.pelvis) { console.warn('no pelvis bone'); return null; }

  // ---- 大きさ: 身長を骨組みに合わせる（骨組みは scale 1 で約 1.77 m）----
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model, true);
  const h0 = box.max.y - box.min.y;
  const target = 1.77 * cfg.scale * (isMan ? 1.03 : 1.0);
  const s = target / h0;
  model.scale.setScalar(s);
  model.updateMatrixWorld(true);

  // ---- 材質: 衣装の色を付け直す ----
  const mats = sk.mats;
  model.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true; o.receiveShadow = false; o.frustumCulled = false;
    const mm = Array.isArray(o.material) ? o.material : [o.material];
    const out = mm.map((m) => {
      const n = m.name || '';
      if (n === 'suit') return glitterMat(mats.suit, null);
      if (n === 'pants') return new THREE.MeshPhysicalMaterial({ color: pal.pants, roughness: 0.5, metalness: 0.15, sheen: 0.6, sheenColor: new THREE.Color(0x8899cc) });
      if (n === 'tights') return new THREE.MeshPhysicalMaterial({ color: pal.tights ?? 0xe8b9a0, roughness: 0.42, sheen: 1, sheenColor: new THREE.Color(0xffffff), sheenRoughness: 0.5 });
      if (n === 'sleeve') return new THREE.MeshPhysicalMaterial({ color: pal.sleeve ?? 0xf2d8e0, roughness: 0.35, sheen: 1, sheenColor: new THREE.Color(0xffffff), emissive: 0x111111 });
      if (/body/.test(n)) { m.roughness = 0.55; m.metalness = 0; }
      // 肌・目は不透明に（半透明だと口の中や目のくぼみが透ける）
      if (/body|low-poly|high-poly|eye(?!brow|lash)/i.test(n)) { m.transparent = false; m.alphaTest = 0; m.depthWrite = true; m.opacity = 1; }
      if (/eyebrow|eyelash|ponytail|short|hair/i.test(n)) { m.alphaTest = 0.35; m.transparent = false; m.side = THREE.DoubleSide; m.depthWrite = true; }
      if (/ponytail|short|hair/i.test(n) && pal.hair != null) { m.color = new THREE.Color(pal.hair).lerp(new THREE.Color(0xffffff), 0.35); }
      return m;
    });
    o.material = Array.isArray(o.material) ? out : out[0];
  });

  // ---- 対応表と較正 ----
  const map = mapFor(sk).filter((e) => bones[e.bone]);
  // 骨の長さを骨組みに合わせる（関節の位置をそろえて、刃の位置や手のつなぎがずれないように）
  for (const e of map) {
    if (!e.len || !e.child || !bones[e.child]) continue;
    const c = bones[e.child];
    const cur = c.position.length();
    if (cur > 1e-6) c.position.multiplyScalar((e.len * cfg.scale / s) / cur);
  }
  model.updateMatrixWorld(true);

  // 骨組みを「角度 0」にして、その時の各関節の向き（root 基準）を記録
  const saved = sk.pose.slice();
  const zero = new Float32Array(saved.length);
  sk.applyPose(zero);
  // applyPose は脚・腕の既定値（DEF）を入れないので、そのまま 0。足首の Level 補正も 0
  sk.root.updateMatrixWorld(true);
  const rootInv = new THREE.Quaternion();
  sk.root.getWorldQuaternion(rootInv).invert();
  for (const e of map) {
    const b = bones[e.bone];
    // 骨組み側（root 基準）の向き
    e.qL0 = new THREE.Quaternion(); e.node.getWorldQuaternion(e.qL0); e.qL0.premultiply(rootInv);
    // モデル側: 休み姿勢の骨の向き（モデル基準）と、骨の方向
    const qM = new THREE.Quaternion(); b.getWorldQuaternion(qM);
    const modelQ = new THREE.Quaternion(); model.getWorldQuaternion(modelQ); qM.premultiply(modelQ.invert());
    let d = null;
    if (e.child && bones[e.child]) {
      const p0 = b.getWorldPosition(new THREE.Vector3()), p1 = bones[e.child].getWorldPosition(new THREE.Vector3());
      d = p1.sub(p0).normalize();
    }
    const want = new THREE.Vector3(...e.dir).normalize();
    const align = d ? new THREE.Quaternion().setFromUnitVectors(d, want) : new THREE.Quaternion();
    // 頭・骨盤など、向きを合わせたくない骨は休み姿勢のまま
    e.qM0 = align.multiply(qM);
    // 骨組みの関節の向き（root 基準）を e.qL0 とし、qM = qL * qL0^-1 * qM0
    e.k = e.qL0.clone().invert();
  }
  sk.applyPose(saved);

  // 骨の階層順（親が先）
  const order = [];
  model.traverse((o) => { if (o.isBone) { const e = map.find((x) => x.bone === o.name); if (e) order.push(e); } });

  // ---- 骨組みの見た目を隠す（靴・刃・スカートは残す）----
  const keep = new Set();
  for (const s2 of ['l', 'r']) sk.legs[s2].foot.traverse((o) => keep.add(o));
  if (sk.skirt) { sk.skirt.layers.forEach((l) => keep.add(l.mesh)); }
  const hidden = [];
  sk.root.traverse((o) => { if (o.isMesh && !keep.has(o) && o.visible) { o.visible = false; hidden.push(o); } });
  if (sk.tail) sk.tail.group.visible = false;
  sk._tailHidden = true;

  // モデルは骨組みの root の子に置く（表示・非表示が連動する）。毎フレーム位置と骨の向きを合わせる
  sk.root.add(model);
  model.scale.setScalar(s / cfg.scale);
  const pelvisBone = bones.pelvis;
  const restPelvisLocal = pelvisBone.position.clone();
  const _rq = new THREE.Quaternion(), _pq = new THREE.Quaternion();
  sk.body = { model, bones, map, hidden, scale: s };

  sk.syncBody = function () {
    if (sk.tail) sk.tail.group.visible = false;
    sk.root.getWorldQuaternion(_rq);
    // 骨の向き
    for (const e of order) {
      const b = bones[e.bone];
      e.node.getWorldQuaternion(_q);        // 骨組みの関節（ワールド）
      _q.multiply(e.k).multiply(e.qM0);      // = qL * qL0^-1 * qM0 （ワールド、モデルの回転は 0 として）
      // 親のワールド回転で割ってローカルに
      b.parent.getWorldQuaternion(_pq);
      b.quaternion.copy(_pq.invert().multiply(_q));
      b.updateMatrixWorld(true);
    }
    // 位置: 骨盤の位置を骨組みの骨盤に合わせる
    sk.joints.pelvis.getWorldPosition(_v);
    pelvisBone.getWorldPosition(_v2);
    _p.subVectors(_v, _v2);
    model.getWorldPosition(_v2).add(_p);
    model.position.copy(model.parent.worldToLocal(_v2));
    model.updateMatrixWorld(true);
  };
  return sk.body;
}

export function fixMat(m) {
  const n = m.name || '';
  if (/body|low-poly|high-poly|eye(?!brow|lash)/i.test(n)) { m.transparent = false; m.alphaTest = 0; m.depthWrite = true; m.opacity = 1; }
  if (/eyebrow|eyelash|ponytail|short|hair|bob|braid/i.test(n)) { m.alphaTest = 0.35; m.transparent = false; m.side = THREE.DoubleSide; m.depthWrite = true; }
}

// コーチ: 骨組みなしで置く。ポーズは骨の回転を直接決める
export function createCoach(tmpl, scene) {
  if (!tmpl) return null;
  const model = cloneSkinned(tmpl.scene);
  const bones = {};
  model.traverse((o) => { if (o.isBone) bones[o.name] = o; if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; const mm = Array.isArray(o.material) ? o.material : [o.material]; mm.forEach((m) => { fixMat(m); }); } });
  const rest = {}; for (const k in bones) rest[k] = bones[k].quaternion.clone();
  scene.add(model);
  const c = { model, bones, rest, t: 0, pose: 'stand', talk: 0 };
  const E = new THREE.Euler(), Q = new THREE.Quaternion();
  const rot = (name, x, y, z) => { const b = bones[name]; if (!b) return; E.set(x, y, z, 'XYZ'); Q.setFromEuler(E); b.quaternion.copy(rest[name]).multiply(Q); };
  c.update = function (dt) {
    c.t += dt;
    const t = c.t, br = Math.sin(t * 1.6) * 0.02;
    for (const k in bones) bones[k].quaternion.copy(rest[k]);
    // 腕を下ろす（A ポーズ → 体の横）
    rot('upperarm_l', 0, 0, 0); rot('upperarm_r', 0, 0, 0);
    rot('spine_03', br, 0, 0);
    if (c.talk > 0) {
      c.talk -= dt;
      rot('head', Math.sin(t * 7) * 0.05, Math.sin(t * 2.3) * 0.12, 0);
      rot('lowerarm_r', 0, 0, -0.6 - Math.sin(t * 5) * 0.25);
    } else {
      rot('head', 0, Math.sin(t * 0.5) * 0.2, 0);
    }
    if (c.armsDown) c.armsDown(bones, rot);
  };
  return c;
}

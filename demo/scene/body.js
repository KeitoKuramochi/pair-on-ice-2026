// 人体モデル（MakeHuman で作った glb）を、rig.js の骨組みの動きに合わせて動かす。
// rig.js の関節（Group）の回転を、人体モデルの骨にそのまま移す（リターゲット）。
// 使い方: const t = await loadBodies(); attachBody(skater, t.man, scene);
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { DIMS as D, makeFaceCanvas } from './rig.js';

// ?coach=ai で Tripo で作ったコーチを試せる
// コーチは Tripo で作ったもの（models/coach.glb）。?coach=mpfb で前の MakeHuman のコーチ、
// ?coach=_cmp/3_hunyuan のように models/ の中のファイル名でも試せる（名前に mpfb を含むものは MakeHuman 用の設定）
const CQ = typeof location !== 'undefined' ? (location.search.match(/[?&]coach=([\w/]+)/) || [])[1] : null;
export const AI_COACH = !CQ || !/mpfb/.test(CQ);
// 選手も Tripo で作ったもの（models/skater_m.glb, skater_w.glb）。?skaters=mpfb で前の MakeHuman の選手
export const AI_SKATERS = typeof location === 'undefined' || !/[?&]skaters=mpfb/.test(location.search);
const URLS = { man: AI_SKATERS ? './models/skater_m.glb' : './models/man.glb', woman: AI_SKATERS ? './models/skater_w.glb' : './models/woman.glb', coach: !CQ || CQ === 'ai' ? './models/coach.glb' : CQ === 'mpfb' ? './models/coach_mpfb.glb' : `./models/${CQ}.glb` };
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
export function attachBody(sk, tmpl, scene, opt = {}) {
  if (!tmpl) return null;
  const isMan = sk.isMan, cfg = sk.cfg, pal = cfg.palette;
  const model = cloneSkinned(tmpl.scene);
  const bones = {};
  model.traverse((o) => { if (o.isBone) bones[o.name] = o; });
  if (!bones.pelvis) { console.warn('no pelvis bone'); return null; }
  // 髪の揺れ用の骨を先に足す（形は複製間で共有。重みを書き換えた後は骨が足りないと寸法を測れない）
  setupPonytail(sk, model);

  // ---- 大きさ: 身長を骨組みに合わせる（骨組みは scale 1 で約 1.77 m）----
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model, true);
  const h0 = box.max.y - box.min.y;
  const target = 1.77 * cfg.scale * (isMan ? 1.03 : 1.0);
  const s = target / h0;
  model.scale.setScalar(s);
  model.updateMatrixWorld(true);
  // 足首から刃の下までの高さ（keepLen のとき、刃の高さを骨組みに合わせるのに使う）
  let ankleH = 0;
  if (opt.keepLen && bones.foot_l) ankleH = bones.foot_l.getWorldPosition(new THREE.Vector3()).y - new THREE.Box3().setFromObject(model, true).min.y;

  // ---- 材質: 衣装の色を付け直す ----
  const mats = sk.mats;
  model.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true; o.receiveShadow = false; o.frustumCulled = false;
    const mm = Array.isArray(o.material) ? o.material : [o.material];
    const out = mm.map((m) => {
      const n = m.name || '';
      if (opt.keepMaterials) {
        fixMat(m);
        if (opt.matte) { m.roughness = 0.9; m.metalness = 0; m.metalnessMap = null; if (opt.bright) m.color.multiplyScalar(opt.bright); m.needsUpdate = true; }   // Tripo の選手: 髪や服がライトで白く光らないように
        const rc = opt.recolor && Object.keys(opt.recolor).find((k) => n.includes(k));
        if (rc) { // 服を清潔な単色に（しわの陰影は法線マップで残す）
          const r = opt.recolor[rc];
          if (r.map === false) m.map = null;
          m.color = new THREE.Color(r.color); if (r.rough != null) m.roughness = r.rough;
          if (m.normalScale) m.normalScale.multiplyScalar(r.normal ?? 0.5);
          m.side = THREE.DoubleSide; m.needsUpdate = true;
        }
        if (opt.eyeTint && /low-poly|high-poly/.test(n)) m.color = new THREE.Color(opt.eyeTint);
        return m;
      }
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
    if (!e.len || !e.child || !bones[e.child] || opt.keepLen) continue;   // keepLen: モデル自身の骨の長さのまま（伸ばすと関節が腕や脚の途中にずれる）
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
  if (!opt.hideFeet) for (const s2 of ['l', 'r']) sk.legs[s2].foot.traverse((o) => keep.add(o));
  if (sk.skirt && !opt.hideSkirt) { sk.skirt.layers.forEach((l) => keep.add(l.mesh)); }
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
  curlFingers(bones);
  if (!opt.noPhoto || opt.anime) setupPhotoFace(sk, model);
  if (opt.anime && sk.paintFace) sk.paintFace(drawAnimeFace, opt.anime);
  setupFaceAnim(sk, model);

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
      // 子の骨は次の getWorldQuaternion が親をたどって更新するので、ここで部分木ごと更新しない
    }
    // 位置: 骨盤の位置を骨組みの骨盤に合わせる
    sk.joints.pelvis.getWorldPosition(_v);
    pelvisBone.getWorldPosition(_v2);
    _p.subVectors(_v, _v2);
    model.getWorldPosition(_v2).add(_p);
    model.position.copy(model.parent.worldToLocal(_v2));
    model.updateMatrixWorld(true);
    if (ankleH && sk.bladeTips) {
      // 脚の長さが骨組みと違うので、低い方の刃の高さを骨組みの刃に合わせる
      const pb = Math.min(sk.bladeTips('l', _v).y, sk.bladeTips('r', _v).y);
      const mb = Math.min(bones.foot_l.getWorldPosition(_v).y, bones.foot_r.getWorldPosition(_v).y) - ankleH;
      model.getWorldPosition(_v2); _v2.y += pb - mb;
      model.position.copy(model.parent.worldToLocal(_v2));
      model.updateMatrixWorld(true);
    }
    if (sk.faceTick) sk.faceTick();
  };
  return sk.body;
}

// ---- 表情: まばたき・話すときの口・ときどきの笑顔と眉 ----
// モデルに表情のシェイプキー（blinkL/blinkR/mouthOpen/smile/browUp）があるときだけ動かす。
// まつげの板はまぶたに付いてこないので隠す（目の線は肌に描いてある）
function setupFaceAnim(sk, model) {
  let body = null;
  model.traverse((o) => { if (o.isMesh && o.morphTargetDictionary && 'blinkL' in o.morphTargetDictionary) body = o; });
  if (!body) return;
  model.traverse((o) => { if (o.isMesh && /eyelash/i.test(o.material?.name || '')) o.visible = false; });
  const D = body.morphTargetDictionary, W = body.morphTargetInfluences;
  const set = (k, v) => { if (k in D) W[D[k]] = v; };
  let t0 = performance.now() / 1000, nextBlink = t0 + 2, blinkT = -1, mouth = 0, smile = 0.25, nextSmile = t0 + 4;
  sk.faceTick = function () {
    const t = performance.now() / 1000, dt = Math.min(0.1, t - t0); t0 = t;
    // まばたき: 2〜5 秒ごと、0.16 秒で閉じて開く。ときどき 2 回続ける
    if (t >= nextBlink) { blinkT = t; nextBlink = t + 2 + Math.random() * 3; if (Math.random() < 0.15) nextBlink = t + 0.35; }
    const b = blinkT >= 0 ? Math.max(0, 1 - Math.abs((t - blinkT) / 0.08 - 1)) : 0;
    set('blinkL', b); set('blinkR', b);
    // 口: 話している間は音節くらいの速さで開け閉め
    const talking = (sk.talking || 0) > 0;
    const goal = talking ? 0.18 + 0.32 * Math.max(0, Math.sin(t * 11.3) * 0.6 + Math.sin(t * 7.1) * 0.4) : 0;
    mouth += (goal - mouth) * Math.min(1, dt * 18);
    set('mouthOpen', mouth);
    // 笑顔: 基本は軽く口角を上げ、ときどき少し強くする。話すときは眉も少し動く
    if (t >= nextSmile) nextSmile = t + 3 + Math.random() * 4;
    const sGoal = 0.3 + (nextSmile - t > 2.2 ? 0.25 : 0) + (talking ? 0.1 : 0);
    smile += (sGoal - smile) * Math.min(1, dt * 3);
    set('smile', smile);
    const brow = talking ? 0.15 + 0.2 * Math.max(0, Math.sin(t * 2.3)) : 0.05;
    set('browUp', brow); set('browUpR', brow);
  };
}

// ---- 顔写真を肌のテクスチャに描き込む ----
// 写真（makeFaceCanvas で円く切り抜いたもの）を、モデルの目の位置に合わせて正面から投影し、
// 顔の三角形ごとに UV 空間へ写す。鼻や頬の立体はそのまま残る。
function setupPhotoFace(sk, model) {
  let body = null, eyes = null, brows = [];
  model.traverse((o) => {
    if (!o.isMesh) return;
    const n = (o.material && o.material.name) || '';
    if (/body/.test(n) && o.isSkinnedMesh) body = o;
    if (/low-poly|high-poly/.test(n)) eyes = o;
    if (/eyebrow|eyelash/.test(n)) brows.push(o);
  });
  if (!body || !eyes) return;
  const baseMat = body.material, baseMap = baseMat.map;
  const g = body.geometry, pos = g.attributes.position, uv = g.attributes.uv, si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
  const headIdx = body.skeleton.bones.findIndex((b) => b.name === 'head');
  // 目の中心（体メッシュのローカル座標にそろえる）
  const ep = eyes.geometry.attributes.position, tmp = new THREE.Vector3();
  const toBody = new THREE.Matrix4().copy(body.matrixWorld).invert().multiply(eyes.matrixWorld);
  const L = new THREE.Vector3(), R = new THREE.Vector3(); let nl = 0, nr = 0;
  for (let i = 0; i < ep.count; i++) { tmp.fromBufferAttribute(ep, i).applyMatrix4(toBody); if (tmp.x > 0) { L.add(tmp); nl++; } else { R.add(tmp); nr++; } }
  if (!nl || !nr) return;
  L.divideScalar(nl); R.divideScalar(nr);
  const ec = L.clone().add(R).multiplyScalar(0.5), half = L.distanceTo(R) / 2;
  // 顔の頂点: head の重みが大きく、目より前側
  const isFace = new Uint8Array(pos.count), P = new Float32Array(pos.count * 2);
  const nor = g.attributes.normal, nv = new THREE.Vector3();
  // 写真の枠: カメラ画面の円いガイド（直径 86%）に顔を収めて撮る。makeFaceCanvas の 256px では
  // 目の中心がおよそ (128, 124)、目の間隔の半分が 30px、顔の幅の半分が 68px
  const EX = 128, EY = 124, EH = 30, FX = 68, FY = 86, FCY = 138;
  for (let i = 0; i < pos.count; i++) {
    let w = 0; for (let k = 0; k < 4; k++) if (si.getComponent(i, k) === headIdx) w += sw.getComponent(i, k);
    tmp.fromBufferAttribute(pos, i);
    const dx = (tmp.x - ec.x) / half, dy = (tmp.y - ec.y) / half;
    P[i * 2] = EX + dx * EH; P[i * 2 + 1] = EY - dy * EH;
    nv.fromBufferAttribute(nor, i);
    const ex = (P[i * 2] - 128) / FX, ey = (P[i * 2 + 1] - FCY) / FY;
    if (w > 0.5 && tmp.z > ec.z - half * 0.9 && (nv.z > 0.2 || Math.abs(dy) < 1.2) && ex * ex + ey * ey < 1.1) isFace[i] = 1;
  }
  const idx = g.index;
  const tris = [];
  for (let t = 0; t < idx.count; t += 3) {
    const a = idx.getX(t), b = idx.getX(t + 1), c = idx.getX(t + 2);
    if (isFace[a] && isFace[b] && isFace[c]) tris.push(a, b, c);
  }
  sk.body.photo = { tris: tris.length / 3 };
  // 写真ではなく、線（眉・アイライン）だけを描いた透明な画像を肌に重ねる。目玉や眉の 3D はそのまま
  sk.paintFace = function (draw, o = {}) {
    if (!baseMap || !baseMap.image) return;
    const src = document.createElement('canvas'); src.width = src.height = 256;
    const g1 = src.getContext('2d');
    if (o.smooth) { // 肌をならす: 顔の楕円を肌色で薄く塗る（毛穴や影を弱める）
      g1.save(); g1.translate(128, FCY); g1.scale(FX, FY);
      const gr = g1.createRadialGradient(0, 0, 0.3, 0, 0, 1.0);
      gr.addColorStop(0, o.skin + 'ff'); gr.addColorStop(1, o.skin + '00');
      g1.globalAlpha = o.smooth; g1.fillStyle = gr; g1.fillRect(-2, -2, 4, 4); g1.restore(); g1.globalAlpha = 1;
    }
    draw(g1, { EX, EY, EH }, o);
    const im = baseMap.image, W = im.width, H = im.height;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const c2 = cv.getContext('2d'); c2.drawImage(im, 0, 0, W, H);
    for (let t = 0; t < tris.length; t += 3) {
      const v = [tris[t], tris[t + 1], tris[t + 2]];
      drawTri(c2, src, v.map((i) => P[i * 2]), v.map((i) => P[i * 2 + 1]), v.map((i) => uv.getX(i) * W), v.map((i) => uv.getY(i) * H));
    }
    const tex = new THREE.CanvasTexture(cv); tex.flipY = baseMap.flipY; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const m = baseMat.clone(); m.map = tex; m.needsUpdate = true; body.material = m;
    if (o.hideBrows) brows.forEach((b) => { if (/eyebrow/.test(b.material?.name || '')) b.visible = false; });
  };
  const orig = sk.setFace;
  sk.setFace = function (img) {
    orig.call(sk, img);
    if (!img || !baseMap || !baseMap.image) {
      body.material = baseMat; brows.forEach((o) => { o.visible = true; }); eyes.visible = true; return;
    }
    const src = makeFaceCanvas(img, sk.faceSkin, 0);
    { // 顔の楕円の外側をぼかして消す
      const g2 = src.getContext('2d'); g2.save(); g2.globalCompositeOperation = 'destination-in';
      g2.translate(128, FCY); g2.scale(FX, FY);
      const gr = g2.createRadialGradient(0, 0, 0.55, 0, 0, 1.0);
      gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g2.fillStyle = gr; g2.fillRect(-2, -2, 4, 4); g2.restore();
    }
    const im = baseMap.image, W = im.width, H = im.height;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const c2 = cv.getContext('2d'); c2.drawImage(im, 0, 0, W, H);
    for (let t = 0; t < tris.length; t += 3) {
      const v = [tris[t], tris[t + 1], tris[t + 2]];
      const sx = v.map((i) => P[i * 2]), sy = v.map((i) => P[i * 2 + 1]);
      const dx = v.map((i) => uv.getX(i) * W), dy = v.map((i) => uv.getY(i) * H);
      drawTri(c2, src, sx, sy, dx, dy);
    }
    const tex = new THREE.CanvasTexture(cv); tex.flipY = baseMap.flipY; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const m = baseMat.clone(); m.map = tex; m.needsUpdate = true;
    if (body.material !== baseMat) { body.material.map?.dispose(); body.material.dispose(); }
    body.material = m;
    // 写真の眉・目と重ならないよう、眉・まつげ・目玉を隠す
    brows.forEach((o) => { o.visible = false; }); eyes.visible = false;
  };
}
// アニメ調の顔: 太めの眉と、上まぶたのはっきりした線を描く（座標は写真の枠: 目の中心 EX±EH, EY）
function drawAnimeFace(g, { EX, EY, EH }, o) {
  const k = o.k ?? {}; const ew = k.ew ?? 15, ey = k.ey ?? 0, by = k.by ?? -17, bw = k.bw ?? 3.2;
  g.lineCap = 'round'; g.lineJoin = 'round';
  for (const sgn of [-1, 1]) {
    const cx = EX + sgn * EH, cy = EY + ey;
    // 上まぶたの線（目じり側を太く、少しはね上げる）
    g.strokeStyle = o.line ?? '#1c1410';
    g.lineWidth = k.lw ?? 2.6;
    g.beginPath();
    g.moveTo(cx - sgn * ew * 0.95, cy + 1.5);
    g.quadraticCurveTo(cx, cy - ew * 0.62, cx + sgn * ew * 1.05, cy - 1.2);
    g.stroke();
    // 眉: 太めでまっすぐ気味、眉じりを細く
    g.strokeStyle = o.brow ?? '#221a16';
    for (let i = 0; i < 6; i++) {
      const u0 = i / 6, u1 = (i + 1) / 6;
      const x = (u) => cx - sgn * ew * 0.85 + sgn * u * ew * 2.05, y = (u) => cy + by - Math.sin(u * Math.PI * 0.7) * (k.arc ?? 1.6) + u * 2.2;
      g.lineWidth = bw * (1.1 - u0 * 0.45);
      g.beginPath(); g.moveTo(x(u0), y(u0)); g.lineTo(x(u1), y(u1)); g.stroke();
    }
  }
  // 口: 短い線と、口角を少し上げる
  if (k.mouth !== false) {
    g.strokeStyle = 'rgba(120,60,50,0.55)'; g.lineWidth = 1.6;
    g.beginPath(); g.moveTo(EX - 11, EY + (k.my ?? 66)); g.quadraticCurveTo(EX, EY + (k.my ?? 66) + 3, EX + 11, EY + (k.my ?? 66)); g.stroke();
  }
}
// 三角形 (sx,sy) の画像を (dx,dy) へアフィン変換で描く。継ぎ目が出ないよう少し広げて切り抜く
function drawTri(g, img, sx, sy, dx, dy) {
  const [x0, x1, x2] = sx, [y0, y1, y2] = sy, [u0, u1, u2] = dx, [v0, v1, v2] = dy;
  const den = x0 * (y2 - y1) - x1 * y2 + x2 * y1 + (x1 - x2) * y0;
  if (Math.abs(den) < 1e-6) return;
  const a = -(y0 * (u2 - u1) - y1 * u2 + y2 * u1 + (y1 - y2) * u0) / den;
  const b = (x0 * (u2 - u1) - x1 * u2 + x2 * u1 + (x1 - x2) * u0) / den;
  const c = (x0 * (y2 * u1 - y1 * u2) + y0 * (x1 * u2 - x2 * u1) + (x2 * y1 - x1 * y2) * u0) / den;
  const d = -(y0 * (v2 - v1) - y1 * v2 + y2 * v1 + (y1 - y2) * v0) / den;
  const e = (x0 * (v2 - v1) - x1 * v2 + x2 * v1 + (x1 - x2) * v0) / den;
  const f = (x0 * (y2 * v1 - y1 * v2) + y0 * (x1 * v2 - x2 * v1) + (x2 * y1 - x1 * y2) * v0) / den;
  const cx = (u0 + u1 + u2) / 3, cy = (v0 + v1 + v2) / 3, k = 1.06;
  g.save(); g.beginPath();
  g.moveTo(cx + (u0 - cx) * k, cy + (v0 - cy) * k); g.lineTo(cx + (u1 - cx) * k, cy + (v1 - cy) * k); g.lineTo(cx + (u2 - cx) * k, cy + (v2 - cy) * k);
  g.closePath(); g.clip();
  g.setTransform(a, d, b, e, c, f);
  g.drawImage(img, 0, 0);
  g.restore();
}

// ---- ポニーテールを揺らす ----
// MakeHuman の髪は頭の骨だけに付いていて固い。結び目から下の頂点を、後から足した 2 本の骨に付け替え、
// 重り付きのひも（ベルレ法）で動かす。回転すると遠心力で外へ広がり、止まると下へ垂れる。
const PT = { root: [0, 0.075, -0.1], seg: [[0, -0.11, -0.035], [0, -0.11, -0.01]], top: 0.075, len: 0.25 };
function setupPonytail(sk, model) {
  let hair = null;
  model.traverse((o) => { if (o.isSkinnedMesh && /ponytail/i.test(o.material?.name || '')) hair = o; });
  if (!hair) return;
  const skel = hair.skeleton, hi = skel.bones.findIndex((b) => b.name === 'head');
  if (hi < 0) return;
  const head = skel.bones[hi], headInv = skel.boneInverses[hi];
  const b1 = new THREE.Bone(), b2 = new THREE.Bone();
  b1.name = 'pony_1'; b2.name = 'pony_2';
  b1.position.fromArray(PT.root); b2.position.fromArray(PT.seg[0]);
  head.add(b1); b1.add(b2);
  const T1 = new THREE.Matrix4().makeTranslation(...PT.root), T2 = new THREE.Matrix4().makeTranslation(...PT.seg[0]);
  const inv1 = new THREE.Matrix4().copy(T1).invert().multiply(headInv);
  const inv2 = new THREE.Matrix4().multiplyMatrices(T1, T2).invert().multiply(headInv);
  const n = skel.bones.length;
  hair.bind(new THREE.Skeleton(skel.bones.concat([b1, b2]), skel.boneInverses.concat([inv1, inv2])), hair.bindMatrix);
  // 重みの付け替え（形は複製間で共有なので 1 度だけ）
  const g = hair.geometry;
  if (!g.userData.ponyDone) {
    g.userData.ponyDone = true;
    const pos = g.attributes.position, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, v = new THREE.Vector3();
    const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    // 頭の形（頭の骨の座標）。つながった部品ごとに分け、下へ長く垂れる部品だけを尻尾とみなす
    const hp = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(hair.bindMatrix).applyMatrix4(headInv); v.toArray(hp, i * 3); }
    const par = new Int32Array(pos.count).map((_, i) => i);
    const f = (x) => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
    const same = new Map();
    for (let i = 0; i < pos.count; i++) { const k = Math.round(hp[i * 3] * 1e4) + ',' + Math.round(hp[i * 3 + 1] * 1e4) + ',' + Math.round(hp[i * 3 + 2] * 1e4); if (same.has(k)) par[f(i)] = f(same.get(k)); else same.set(k, i); }
    const ix = g.index;
    for (let t = 0; t < ix.count; t += 3) { const a = f(ix.getX(t)); par[f(ix.getX(t + 1))] = a; par[f(ix.getX(t + 2))] = a; }
    const minY = new Map();
    for (let i = 0; i < pos.count; i++) { const r = f(i); minY.set(r, Math.min(minY.get(r) ?? 9, hp[i * 3 + 1])); }
    for (let i = 0; i < pos.count; i++) {
      if (minY.get(f(i)) > -0.12) continue;
      v.fromArray(hp, i * 3);
      const u = (PT.top - v.y) / PT.len;
      const a = sm(0.0, 0.3, u), b = sm(0.35, 0.85, u);
      si.setXYZW(i, hi, n, n + 1, 0); sw.setXYZW(i, 1 - a, a * (1 - b), a * b, 0);
    }
    si.needsUpdate = sw.needsUpdate = true;
  }
  const st = { p: [new THREE.Vector3(), new THREE.Vector3()], o: [new THREE.Vector3(), new THREE.Vector3()], init: false };
  const r0 = new THREE.Vector3(), rest = [new THREE.Vector3(), new THREE.Vector3()], d = new THREE.Vector3(), dr = new THREE.Vector3();
  const qw = new THREE.Quaternion(), qp = new THREE.Quaternion(), qr = new THREE.Quaternion();
  const G = new THREE.Vector3(0, -9.8, 0), tmp = new THREE.Vector3();
  const prev = sk.updateSecondary;
  sk.updateSecondary = function (dt, time) {
    prev.call(sk, dt, time);
    if (!sk.root.visible) return;
    // 休み姿勢の位置（頭に固定したときの各節の先）
    b1.quaternion.identity(); b2.quaternion.identity(); b1.updateMatrixWorld(true);
    b1.getWorldPosition(r0); b2.getWorldPosition(rest[0]); rest[1].copy(b2.localToWorld(tmp.fromArray(PT.seg[1])));
    const L = [rest[0].distanceTo(r0), rest[1].distanceTo(rest[0])];
    if (!st.init || st.p[0].distanceTo(rest[0]) > 0.6 || dt <= 0) {
      for (let k = 0; k < 2; k++) { st.p[k].copy(rest[k]); st.o[k].copy(rest[k]); }
      st.init = true;
      if (dt <= 0) return;
    }
    const h = Math.min(dt, 1 / 30);
    for (let k = 0; k < 2; k++) {
      const p = st.p[k], o = st.o[k];
      tmp.subVectors(p, o).multiplyScalar(0.9);           // 空気の抵抗
      o.copy(p); p.add(tmp).addScaledVector(G, h * h);
      p.lerp(rest[k], 1 - Math.exp(-h * 9));                // 髪のこし（頭の向きへ戻ろうとする）
    }
    for (let it = 0; it < 2; it++) {
      const a = r0;
      for (let k = 0; k < 2; k++) {
        const base = k === 0 ? a : st.p[0];
        d.subVectors(st.p[k], base); const len = d.length() || 1;
        st.p[k].copy(base).addScaledVector(d, L[k] / len);
      }
    }
    // 骨の向き: 休み方向 → 今の方向
    const bones = [b1, b2], from = [r0, st.p[0]];
    for (let k = 0; k < 2; k++) {
      const b = bones[k];
      b.parent.getWorldQuaternion(qp);
      dr.subVectors(rest[k], k === 0 ? r0 : rest[0]).normalize();
      if (k === 1) { b1.getWorldQuaternion(qw); dr.fromArray(PT.seg[1]).applyQuaternion(qw).normalize(); }
      d.subVectors(st.p[k], from[k]).normalize();
      qr.setFromUnitVectors(dr, d);
      b.parent.getWorldQuaternion(qw);
      qw.premultiply(qr);                                   // 世界での向き = 回転 × 親の向き
      b.quaternion.copy(qp.invert().multiply(qw));
      b.updateMatrixWorld(true);
    }
  };
}

// 指を軽く曲げる（休み姿勢の指はまっすぐで板のように見える）。指の骨は骨組みに対応がないので一度だけ回す
function curlFingers(bones) {
  const axis = new THREE.Vector3(1, 0, 0); // 骨のローカル +X 回りが手のひら側への曲げ（左右とも）
  for (const s of ['l', 'r']) for (const f of ['index', 'middle', 'ring', 'pinky']) for (const k of ['01', '02', '03']) {
    const b = bones[`${f}_${k}_${s}`]; if (!b) continue;
    const ang = 0.3 * (k === '01' ? 0.8 : 1) * (f === 'index' ? 0.8 : f === 'pinky' ? 1.3 : 1);
    b.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(axis, ang));
  }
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

// 会場の見せ場: 動く観客（立つ・手をあげる・旗）、大型ビジョン、キス＆クライの看板
import * as THREE from 'three';
import { mulberry32, clamp } from './util.js';

// ---------- 観客（インスタンス＋頂点シェーダで動かす）----------
// spots = [{x,z,y,nx,nz}]。level(0..1) で「座って拍手 → 立って手をあげる」
export function createCrowd(group, spots, seed = 31) {
  const rr = mulberry32(seed);
  const U = { uT: { value: 0 }, uC: { value: 0.25 } };
  // 描画数を減らしても全体がまばらになるだけになるよう、順番をシャッフル
  const order = spots.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rr() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  const N = spots.length;

  const inject = (m, body) => {
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uT = U.uT; sh.uniforms.uC = U.uC;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>\nattribute vec3 aPh;\nuniform float uT; uniform float uC;\n${body ? 'attribute float aSide;' : ''}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          float vig = 0.5 + aPh.z;
          float stand = smoothstep(0.30, 0.85, uC * (0.6 + 0.8 * aPh.z));
          float bob = 0.5 + 0.5 * sin(uT * (3.5 + aPh.y * 5.0) + aPh.x * 6.2831);
          ${body ? `
          vec3 pv = vec3(aSide * 0.21, 0.26, 0.0);
          vec3 r = transformed - pv;
          float raise = smoothstep(0.35, 0.8, uC * (0.55 + 0.7 * aPh.z));
          float clap = (1.0 - raise) * smoothstep(0.1, 0.5, uC);
          float wv = sin(uT * (5.0 + aPh.y * 4.0) + aPh.x * 6.2831);
          float ang = mix(0.12, 2.75, raise) + wv * 0.45 * raise;
          float ca = cos(ang * aSide), sa = sin(ang * aSide);
          r = vec3(r.x * ca - r.y * sa, r.x * sa + r.y * ca, r.z);
          // 手拍子: 腕を前でたたく
          float cl = clap * (0.5 + 0.5 * wv);
          r.z += cl * 0.2 * (-r.y); r.x -= aSide * cl * 0.1 * (-r.y);
          transformed = pv + r;
          ` : ''}
          transformed.y += stand * 0.2 + bob * uC * 0.06 * vig;`);
    };
    m.customProgramCacheKey = () => (body ? 'crowdArm' : 'crowdBody');
  };

  const mkMat = (rough, body) => { const m = new THREE.MeshStandardMaterial({ roughness: rough, metalness: 0, side: body ? THREE.DoubleSide : THREE.FrontSide }); inject(m, body); return m; };
  const bodyG = new THREE.CapsuleGeometry(0.19, 0.32, 2, 6);
  const headG = new THREE.IcosahedronGeometry(0.115, 1);
  // 腕 2 本（左右、肩から下がる）
  const armG = (() => {
    const a = new THREE.CapsuleGeometry(0.05, 0.3, 2, 5); a.translate(0, -0.2, 0);
    const b = a.clone();
    a.translate(0.21, 0.26, 0); b.translate(-0.21, 0.26, 0);
    const pos = [], side = [], idx = [];
    let off = 0;
    for (const [g, s] of [[a, 1], [b, -1]]) {
      const p = g.attributes.position, n = g.attributes.normal;
      for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); side.push(s); }
      for (const k of g.index.array) idx.push(k + off);
      off += p.count;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aSide', new THREE.Float32BufferAttribute(side, 1));
    g.setIndex(idx); g.computeVertexNormals();
    return g;
  })();
  const bodyM = mkMat(0.85, false), headM = mkMat(0.7, false), armM = mkMat(0.85, true);
  const mk = (g, m) => { const im = new THREE.InstancedMesh(g, m, N); im.frustumCulled = false; return im; };
  const body = mk(bodyG, bodyM), head = mk(headG, headM), arms = mk(armG, armM);
  // per-instance phase (x: 位相, y: 速さ, z: ノリの良さ)
  const ph = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) { ph[i * 3] = rr(); ph[i * 3 + 1] = rr(); ph[i * 3 + 2] = rr(); }
  const attr = new THREE.InstancedBufferAttribute(ph, 3);
  for (const im of [body, head, arms]) im.geometry.setAttribute('aPh', attr);
  const dummy = new THREE.Object3D(), col = new THREE.Color();
  order.forEach((si, i) => {
    const s = spots[si];
    const sc = 0.9 + rr() * 0.25;
    const yaw = Math.atan2(-s.nx, -s.nz);
    dummy.position.set(s.x, s.y + 0.48 * sc, s.z); dummy.rotation.set(0, yaw, 0); dummy.scale.set(sc, sc, sc); dummy.updateMatrix();
    body.setMatrixAt(i, dummy.matrix); arms.setMatrixAt(i, dummy.matrix);
    // 服の色: ほぼ紺〜暗い彩度の色。ときどき明るい色（ファンのシャツ）
    const bright = rr() < 0.07;
    col.setHSL(rr(), bright ? 0.65 : 0.25 + rr() * 0.4, bright ? 0.3 + rr() * 0.15 : 0.05 + rr() * 0.12);
    body.setColorAt(i, col); arms.setColorAt(i, col);
    dummy.position.set(s.x, s.y + 0.98 * sc, s.z); dummy.rotation.set(0, 0, 0); dummy.scale.setScalar(sc); dummy.updateMatrix();
    head.setMatrixAt(i, dummy.matrix);
    col.setHSL(0.07 + rr() * 0.04, 0.4 + rr() * 0.3, 0.22 + rr() * 0.28); head.setColorAt(i, col);
  });
  for (const im of [body, head, arms]) { im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; group.add(im); }

  // ---- 旗とペンライト棒 ----
  const flagSpots = order.slice(0, N).filter((_, i) => i % 34 === 7);
  const FN = flagSpots.length;
  const flagG = new THREE.PlaneGeometry(0.4, 0.25, 8, 1); flagG.translate(0.2, 0.0, 0);
  const poleG = new THREE.CylinderGeometry(0.011, 0.011, 1.25, 5); poleG.translate(0, 0.62, 0);
  const flagM = new THREE.MeshStandardMaterial({ roughness: 0.7, side: THREE.DoubleSide, emissive: 0x222222 });
  flagM.onBeforeCompile = (sh) => {
    sh.uniforms.uT = U.uT; sh.uniforms.uC = U.uC;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aPh;\nuniform float uT; uniform float uC;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float wv = sin(position.x * 9.0 - uT * (5.0 + aPh.y * 3.0) + aPh.x * 6.28);
        transformed.z += wv * 0.09 * position.x * (0.35 + uC * 1.4);
        transformed.y += sin(position.x * 7.0 - uT * 4.0 + aPh.x) * 0.025 * position.x * uC;`);
  };
  flagM.customProgramCacheKey = () => 'crowdFlag';
  const poleM = new THREE.MeshStandardMaterial({ color: 0xcfd6e6, roughness: 0.4, metalness: 0.6 });
  const flags = new THREE.InstancedMesh(flagG, flagM, FN), poles = new THREE.InstancedMesh(poleG, poleM, FN);
  flags.frustumCulled = poles.frustumCulled = false;
  const fph = new Float32Array(FN * 3); const fcol = [0xd63a7a, 0xd9ae4a, 0x2cb4d0, 0xdfe6f0, 0x7a56d0, 0xd9572e].map((c) => new THREE.Color(c));
  flagSpots.forEach((si, i) => {
    const s = spots[si];
    fph[i * 3] = rr(); fph[i * 3 + 1] = rr(); fph[i * 3 + 2] = rr();
    const yaw = Math.atan2(-s.nx, -s.nz) + (rr() - 0.5) * 0.8;
    dummy.position.set(s.x + s.nx * 0.05, s.y + 0.55, s.z + s.nz * 0.05); dummy.rotation.set(0, yaw, (rr() - 0.5) * 0.25); dummy.scale.setScalar(1); dummy.updateMatrix();
    poles.setMatrixAt(i, dummy.matrix);
    dummy.translateY(0.85); dummy.updateMatrix();
    flags.setMatrixAt(i, dummy.matrix);
    flags.setColorAt(i, fcol[i % fcol.length]);
  });
  flags.geometry.setAttribute('aPh', new THREE.InstancedBufferAttribute(fph, 3));
  flags.instanceMatrix.needsUpdate = poles.instanceMatrix.needsUpdate = true; if (flags.instanceColor) flags.instanceColor.needsUpdate = true;
  group.add(flags, poles);

  let level = 0.25, target = 0.25, hold = 0;
  return {
    meshes: [body, head, arms],
    flags, poles,
    // 盛り上がり 0..1。hold 秒保ってからゆっくり 0.25 に戻る
    set(l, holdSec = 2.5) { target = clamp(l, 0, 1); hold = holdSec; },
    get level() { return level; },
    update(dt, time) {
      if (hold > 0) hold -= dt; else target += (0.22 - target) * Math.min(1, dt * 0.35);
      level += (target - level) * Math.min(1, dt * (target > level ? 4 : 1.2));
      U.uT.value = time; U.uC.value = level;
    },
    // 品質: 描く人数の割合（順番がシャッフル済みなので一様に間引ける）
    setDensity(f) { const n = Math.max(1, Math.floor(N * f)); for (const im of [body, head, arms]) im.count = n; flags.count = Math.floor(FN * Math.min(1, f * 1.4)); poles.count = flags.count; },
    count: N,
    dispose() { for (const g of [bodyG, headG, armG, flagG, poleG]) g.dispose(); for (const m of [bodyM, headM, armM, flagM, poleM]) m.dispose(); body.dispose(); head.dispose(); arms.dispose(); flags.dispose(); poles.dispose(); },
  };
}

// ---------- 大型ビジョン ----------
const FONT = '"Hiragino Sans","Noto Sans JP","Helvetica Neue",Arial,sans-serif';
function bannerCanvas(kind) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 576;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 1024, 576);
  const badge = (txt, col, x = 36, y = 34) => {
    g.fillStyle = col; g.beginPath(); g.roundRect(x, y, 22 + txt.length * 30, 56, 12); g.fill();
    g.fillStyle = '#fff'; g.font = `900 38px ${FONT}`; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(txt, x + 14, y + 30);
  };
  if (kind === 'live') badge('● LIVE', 'rgba(230,30,60,0.92)');
  if (kind === 'replay') { badge('REPLAY', 'rgba(255,170,30,0.95)'); }
  if (kind === 'face') badge('FACE CAM', 'rgba(40,120,255,0.92)');
  // 下の帯
  const gr = g.createLinearGradient(0, 470, 0, 576); gr.addColorStop(0, 'rgba(8,14,40,0)'); gr.addColorStop(1, 'rgba(8,14,40,0.85)');
  g.fillStyle = gr; g.fillRect(0, 450, 1024, 126);
  g.fillStyle = '#ffd166'; g.fillRect(36, 520, 6, 38);
  g.fillStyle = '#fff'; g.font = `900 34px ${FONT}`; g.textAlign = 'left'; g.fillText('PAIR ON ICE 2026', 56, 540);
  g.fillStyle = 'rgba(255,255,255,0.7)'; g.font = `700 22px ${FONT}`; g.textAlign = 'right'; g.fillText('ペア フリースケーティング', 990, 542);
  // 枠
  g.strokeStyle = 'rgba(255,255,255,0.22)'; g.lineWidth = 3; g.strokeRect(10, 10, 1004, 556);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function createScreens(group, renderer) {
  const rt = new THREE.WebGLRenderTarget(640, 360, { type: THREE.HalfFloatType, depthBuffer: true });
  const banners = { live: bannerCanvas('live'), replay: bannerCanvas('replay'), face: bannerCanvas('face'), canvas: bannerCanvas('none') };
  const blank = new THREE.CanvasTexture((() => { const c = document.createElement('canvas'); c.width = c.height = 4; return c; })());
  const shader = {
    uniforms: { tRT: { value: rt.texture }, tCv: { value: blank }, tOv: { value: banners.live }, uMode: { value: 0 }, uGain: { value: 1.35 }, uT: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: `uniform sampler2D tRT; uniform sampler2D tCv; uniform sampler2D tOv; uniform float uMode; uniform float uGain; uniform float uT; varying vec2 vUv;
      void main(){
        vec3 c = uMode > 2.5 ? texture2D(tCv, vUv).rgb : texture2D(tRT, vUv).rgb;
        if (uMode < 2.5) { c = c / (1.0 + c * 0.55); c *= 1.15; }
        c *= 0.9 + 0.1 * sin(vUv.y * 900.0);
        vec2 q = vUv - 0.5; c *= 1.0 - dot(q, q) * 0.9;
        vec4 ov = texture2D(tOv, vUv); c = mix(c, ov.rgb, ov.a);
        gl_FragColor = vec4(c * uGain, 1.0);
      }`,
  };
  const mat = new THREE.ShaderMaterial({ ...shader, toneMapped: false, fog: false });
  const bezelM = new THREE.MeshStandardMaterial({ color: 0x0a0d1c, roughness: 0.4, metalness: 0.7 });
  const ledM = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x35e0ff).multiplyScalar(2.2), toneMapped: false });
  const screens = [];
  const planeG = new THREE.PlaneGeometry(1, 1), boxG = new THREE.BoxGeometry(1, 1, 1);
  function add(x, y, z, w, ry) {
    const h = w * 9 / 16;
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; group.add(g);
    const bz = new THREE.Mesh(boxG, bezelM); bz.scale.set(w + 0.7, h + 0.7, 0.3); bz.position.z = -0.17; g.add(bz);
    const sc = new THREE.Mesh(planeG, mat); sc.scale.set(w, h, 1); g.add(sc);
    for (const s of [-1, 1]) { const l = new THREE.Mesh(boxG, ledM); l.scale.set(w + 0.7, 0.07, 0.06); l.position.set(0, s * (h / 2 + 0.38), 0.0); g.add(l); }
    screens.push({ g, sc });
    return g;
  }
  add(0, 12.0, -23.6, 17.5, 0);
  add(0, 12.0, 23.6, 17.5, Math.PI);
  let mode = 'live';
  const api = {
    rt, mat, screens, group: null, add,
    setMode(m) {
      if (m && m.getContext) { // canvas
        if (api.cvTex) api.cvTex.dispose();
        api.cvTex = new THREE.CanvasTexture(m); api.cvTex.colorSpace = THREE.SRGBColorSpace;
        mat.uniforms.tCv.value = api.cvTex; mat.uniforms.uMode.value = 3; mat.uniforms.tOv.value = banners.canvas; mode = 'canvas'; api.canvasSrc = m; return;
      }
      api.canvasSrc = null;
      mode = m === 'replay' ? 'replay' : m === 'face' ? 'face' : 'live';
      mat.uniforms.uMode.value = mode === 'live' ? 0 : mode === 'face' ? 1 : 2;
      mat.uniforms.tOv.value = banners[mode];
    },
    get mode() { return mode; },
    // 出しておく canvas が書き換わるとき用（毎フレーム呼んでよい）
    touch() { if (api.cvTex) api.cvTex.needsUpdate = true; },
    set visible(v) { for (const s of screens) s.g.visible = v; },
    dispose() { rt.dispose(); mat.dispose(); bezelM.dispose(); ledM.dispose(); planeG.dispose(); boxG.dispose(); for (const k in banners) banners[k].dispose(); blank.dispose(); if (api.cvTex) api.cvTex.dispose(); },
  };
  return api;
}

// ---------- 文字つきのネオン看板 ----------
export function neonSign(text, hueA, hueB, w = 1024, h = 300, fs = 190) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(8,4,24,0.9)'; g.beginPath(); g.roundRect(6, 6, w - 12, h - 12, 36); g.fill();
  g.strokeStyle = hueB; g.lineWidth = 9; g.shadowColor = hueB; g.shadowBlur = 36; g.beginPath(); g.roundRect(22, 22, w - 44, h - 44, 30); g.stroke();
  g.strokeStyle = '#fff'; g.lineWidth = 3; g.shadowBlur = 10; g.beginPath(); g.roundRect(22, 22, w - 44, h - 44, 30); g.stroke();
  g.font = `900 ${fs}px "Helvetica Neue",Arial,sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  for (const [col, lw, blur] of [[hueA, 20, 54], [hueA, 12, 26], ['#ffffff', 4, 8]]) { g.shadowColor = hueA; g.shadowBlur = blur; g.strokeStyle = col; g.lineWidth = lw; g.strokeText(text, w / 2, h / 2 + 6); }
  g.shadowBlur = 0; g.fillStyle = 'rgba(255,255,255,0.16)'; g.fillText(text, w / 2, h / 2 + 6);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

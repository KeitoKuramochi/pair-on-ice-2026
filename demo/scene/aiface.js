// Tripo で作ったコーチの顔に、まばたきと口の動きを描き足す。
// 目と口はテクスチャに描かれた絵なので、形は動かせない。描画のときに、モデルの元の姿勢での位置（rest）で
// 目と口の場所を決めて、まぶた（肌の色）と開いた口（暗い楕円）を上から塗る。
// 位置はモデルごとに測る（tools/models/coach_ai/README.md）。単位は m、glTF の座標（+Z が顔の正面）
import * as THREE from 'three';

export const FACE_9 = {
  eyes: [[-0.0434, 1.6227], [0.0256, 1.6212]], eye: [0.018, 0.0078],
  mouth: [-0.0079, 1.5612], mouthW: 0.017, front: 0.06, hairY: 1.645, hair: '#151212',
  skin: '#c49c7f', lid: '#a9826a', lash: '#24160f', inner: '#2e1414',
};

export function addAIFace(root, cfg = FACE_9) {
  const U = {
    uBlink: { value: 0 }, uOpen: { value: 0 },
    uEyeL: { value: new THREE.Vector2(...cfg.eyes[0]) }, uEyeR: { value: new THREE.Vector2(...cfg.eyes[1]) },
    uEye: { value: new THREE.Vector2(...cfg.eye) }, uMouth: { value: new THREE.Vector3(cfg.mouth[0], cfg.mouth[1], cfg.mouthW) },
    uFront: { value: cfg.front }, uHairY: { value: cfg.hairY }, uHair: { value: new THREE.Color(cfg.hair) },
    uSkin: { value: new THREE.Color(cfg.skin) }, uLid: { value: new THREE.Color(cfg.lid) }, uLash: { value: new THREE.Color(cfg.lash) }, uInner: { value: new THREE.Color(cfg.inner) },
  };
  let n = 0;
  root.traverse((o) => {
    if (!o.isMesh || !o.material || !o.material.map) return;
    const m = o.material; n++;
    m.side = THREE.DoubleSide;   // 面を減らしたときの小さな穴から後ろの壁が白く透けないように、裏側も描く
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nif (vRest.y > uHairY) roughnessFactor = 1.0;')
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nif (vRest.y > uHairY) metalnessFactor = 0.0;')
        .replace('#include <common>', `#include <common>
varying vec3 vRest;
uniform float uBlink, uOpen, uFront; uniform vec2 uEyeL, uEyeR, uEye; uniform vec3 uMouth; uniform vec3 uSkin, uLid, uLash, uInner, uHair; uniform float uHairY;
vec3 aiEye(vec3 c, vec2 e) {
  vec2 d = (vRest.xy - e) / (uEye * vec2(1.3, 1.75));
  float inE = 1.0 - smoothstep(0.7, 1.0, length(d));
  float lidY = e.y + uEye.y * 1.7 - uEye.y * 2.5 * uBlink - 0.0025 * (1.0 - d.x * d.x) * uBlink;          // まぶたの縁（上から下りる）
  float cov = inE * smoothstep(-0.0006, 0.0006, vRest.y - lidY);
  c = mix(c, mix(uSkin, uLid, smoothstep(lidY + 0.004, lidY, vRest.y)), cov * step(0.02, uBlink));
  float w = 1.0 - smoothstep(0.6, 0.85, abs(d.x));
  float line = w * (1.0 - smoothstep(0.0006, 0.0014, abs(vRest.y - lidY))) * smoothstep(0.15, 0.4, uBlink);
  return mix(c, uLash, line * 0.9);
}`).replace('#include <map_fragment>', `#include <map_fragment>
// 髪の縁の白い点（テクスチャの継ぎ目から出る）を髪の色にする。肌は色みがあるので残る
if (vRest.y > uHairY) {
  vec3 q = diffuseColor.rgb; float mx = max(q.r, max(q.g, q.b)), mn = min(q.r, min(q.g, q.b));
  float white = smoothstep(0.18, 0.35, mx) * (1.0 - smoothstep(0.12, 0.3, (mx - mn) / max(mx, 1e-3)));
  diffuseColor.rgb = mix(q, uHair, white);
}
if (vRest.z > uFront) {
  vec3 c = diffuseColor.rgb;
  if (uBlink > 0.001) { c = aiEye(c, uEyeL); c = aiEye(c, uEyeR); }
  if (uOpen > 0.01) {
    vec2 dm = (vRest.xy - vec2(uMouth.x, uMouth.y - 0.0018 * uOpen)) / vec2(uMouth.z * (0.75 + 0.25 * uOpen), 0.0008 + 0.0075 * uOpen);
    float mm = 1.0 - smoothstep(0.75, 1.0, length(dm));
    c = mix(c, uInner, mm * 0.88);
  }
  diffuseColor.rgb = c;
}`);
    };
    m.customProgramCacheKey = () => 'aiface';
    m.needsUpdate = true;
  });
  // 動き: まばたきは 2〜5 秒おき（ときどき 2 回続ける）。話している間は口を開け閉めする
  let nextBlink = 2, blinkT = -1, open = 0;
  return {
    meshes: n,
    hold: false,
    update(t, talking) {
      if (this.hold) return;
      if (t >= nextBlink) { blinkT = t; nextBlink = t + 2 + Math.random() * 3; if (Math.random() < 0.15) nextBlink = t + 0.35; }
      U.uBlink.value = blinkT >= 0 ? Math.max(0, 1 - Math.abs((t - blinkT) / 0.08 - 1)) : 0;
      const goal = talking ? Math.max(0, 0.25 + 0.75 * (Math.sin(t * 11.3) * 0.6 + Math.sin(t * 7.1) * 0.4)) : 0;
      open += (goal - open) * 0.35;
      U.uOpen.value = open;
    },
    // 試すとき用: まぶたと口を固定する
    _set(b, o) { this.hold = b != null; if (b != null) { U.uBlink.value = b; U.uOpen.value = o; } },
  };
}

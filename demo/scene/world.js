// アリーナ: リンク・氷・ボード・観客席・看板・照明・飾り
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { mulberry32, clamp, lerp } from './util.js';
import { Particles, Trails, Confetti, beamMaterial, beamGeometry } from './fx.js';
import { createCrowd, createScreens, neonSign } from './stage.js';

export const SL = 13, RR = 11; // リンク: 直線部の半長 / 端の半径
const TWO_PI = Math.PI * 2;

// 楕円（スタジアム形）の外周。o = 外向きオフセット
export function perimeter(o) {
  const r = RR + o, straight = 2 * SL, arc = Math.PI * r, len = 2 * straight + 2 * arc;
  return {
    len,
    at(s) {
      s = ((s % len) + len) % len;
      if (s < straight) return { x: -SL + s, z: r, nx: 0, nz: 1 };
      s -= straight;
      if (s < arc) { const f = s / r; return { x: SL + r * Math.sin(f), z: r * Math.cos(f), nx: Math.sin(f), nz: Math.cos(f) }; }
      s -= arc;
      if (s < straight) return { x: SL - s, z: -r, nx: 0, nz: -1 };
      s -= straight;
      const f = s / r; return { x: -SL - r * Math.sin(f), z: -r * Math.cos(f), nx: -Math.sin(f), nz: -Math.cos(f) };
    },
  };
}
// 外周に沿った帯。(oA,yA) → (oB,yB)
function strip(oA, yA, oB, yB, uPer = 8, step = 0.3) {
  const pA = perimeter(oA), pB = perimeter(oB);
  const n = Math.ceil(pA.len / step);
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const a = pA.at(t * pA.len), b = pB.at(t * pB.len);
    pos.push(a.x, yA, a.z, b.x, yB, b.z);
    const u = (t * pA.len) / uPer;
    uv.push(u, 0, u, 1);
    if (i < n) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 2, k + 1, k + 3); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

// ---- テクスチャ生成 ----
function snowflake(g, x, y, r, lw) {
  g.save(); g.translate(x, y); g.lineWidth = lw; g.lineCap = 'round';
  for (let i = 0; i < 6; i++) {
    g.rotate(Math.PI / 3);
    g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -r); g.stroke();
    for (const k of [0.45, 0.72]) {
      g.beginPath(); g.moveTo(0, -r * k); g.lineTo(r * 0.28, -r * (k + 0.2)); g.moveTo(0, -r * k); g.lineTo(-r * 0.28, -r * (k + 0.2)); g.stroke();
    }
  }
  g.restore();
}
function boardTexture() {
  const c = document.createElement('canvas'); c.width = 2048; c.height = 256;
  const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, '#0d1b3e'); gr.addColorStop(1, '#16113a');
  g.fillStyle = gr; g.fillRect(0, 0, 2048, 256);
  const r = mulberry32(4);
  for (let i = 0; i < 160; i++) { g.fillStyle = `rgba(160,200,255,${0.1 + r() * 0.4})`; g.fillRect(r() * 2048, r() * 256, 2, 2); }
  const panels = 2;
  for (let p = 0; p < panels; p++) {
    const ox = p * 1024;
    g.strokeStyle = 'rgba(255,214,120,0.9)'; g.lineWidth = 3; g.strokeRect(ox + 8, 10, 1008, 236);
    g.strokeStyle = 'rgba(120,220,255,0.55)'; g.lineWidth = 1.5; g.strokeRect(ox + 16, 18, 992, 220);
    const tg = g.createLinearGradient(0, 60, 0, 200); tg.addColorStop(0, '#fff1b8'); tg.addColorStop(0.5, '#ffc857'); tg.addColorStop(1, '#ff8fb8');
    g.fillStyle = tg; g.font = '900 150px "Helvetica Neue", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.shadowColor = 'rgba(255,200,120,0.8)'; g.shadowBlur = 18;
    g.fillText('2026', ox + 512, 132);
    g.shadowBlur = 0;
    g.strokeStyle = '#bfeaff';
    snowflake(g, ox + 150, 128, 78, 4); snowflake(g, ox + 874, 128, 78, 4);
    snowflake(g, ox + 290, 70, 26, 2.5); snowflake(g, ox + 734, 190, 26, 2.5); snowflake(g, ox + 290, 196, 20, 2); snowflake(g, ox + 734, 64, 20, 2);
    g.fillStyle = 'rgba(255,255,255,0.8)';
    for (let i = 0; i < 24; i++) g.fillRect(ox + 40 + (i * 41) % 940, 28 + ((i * 53) % 24), 3, 3);
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
function iceTextures() {
  const W = 2048, H = 1024;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, H);
  const r = mulberry32(11);
  // 微かな青み斑
  for (let i = 0; i < 70; i++) {
    const x = r() * W, y = r() * H, rad = 60 + r() * 220;
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, `rgba(150,200,255,${0.05 + r() * 0.06})`); gr.addColorStop(1, 'rgba(150,200,255,0)');
    g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  // 氷のひっかき跡
  g.lineCap = 'round';
  for (let i = 0; i < 520; i++) {
    const x = r() * W, y = r() * H, a = r() * TWO_PI, l = 60 + r() * 420, curv = (r() - 0.5) * 0.004;
    g.strokeStyle = `rgba(${r() < 0.5 ? '120,160,205' : '255,255,255'},${0.06 + r() * 0.16})`; g.lineWidth = 0.6 + r() * 1.3;
    g.beginPath(); g.moveTo(x, y);
    let px = x, py = y, aa = a;
    for (let k = 0; k < 14; k++) { aa += curv * l; px += Math.cos(aa) * l / 14; py += Math.sin(aa) * l / 14; g.lineTo(px, py); }
    g.stroke();
  }
  // センターのロゴ（リンク全体 48x22 m が 2048x1024）
  const cx = W / 2, cy = H / 2;
  g.save();
  g.strokeStyle = 'rgba(90,150,235,0.5)'; g.lineWidth = 7;
  g.beginPath(); g.arc(cx, cy, 250, 0, TWO_PI); g.stroke();
  g.lineWidth = 3; g.beginPath(); g.arc(cx, cy, 276, 0, TWO_PI); g.stroke();
  g.fillStyle = 'rgba(70,130,225,0.55)'; g.font = '900 210px "Helvetica Neue", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('2026', cx, cy + 6);
  g.strokeStyle = 'rgba(100,160,240,0.55)';
  snowflake(g, cx - 410, cy, 90, 5); snowflake(g, cx + 410, cy, 90, 5);
  g.restore();
  // ブルーライン
  g.fillStyle = 'rgba(110,160,235,0.28)';
  g.fillRect(W * 0.28 - 4, 0, 8, H); g.fillRect(W * 0.72 - 4, 0, 8, H);
  g.fillStyle = 'rgba(235,100,120,0.26)'; g.fillRect(cx - 4, 0, 8, H);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  // 粗さマップ: ひっかき傷で少し粗く（白=粗い）。傷を反転ぼかしでコピー
  const c2 = document.createElement('canvas'); c2.width = W / 2; c2.height = H / 2;
  const g2 = c2.getContext('2d');
  g2.fillStyle = '#1c1c1c'; g2.fillRect(0, 0, W / 2, H / 2);
  const r2 = mulberry32(23);
  g2.lineCap = 'round';
  for (let i = 0; i < 700; i++) {
    const x = r2() * W / 2, y = r2() * H / 2, a = r2() * TWO_PI, l = 20 + r2() * 160;
    g2.strokeStyle = `rgba(255,255,255,${0.08 + r2() * 0.3})`; g2.lineWidth = 0.7 + r2();
    g2.beginPath(); g2.moveTo(x, y); g2.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g2.stroke();
  }
  const rough = new THREE.CanvasTexture(c2); rough.anisotropy = 4;
  return { map, rough };
}
function neonTexture(text, hueA, hueB) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 440;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(8,4,24,0.88)'; g.roundRect(8, 8, 1008, 424, 40); g.fill();
  const frame = (col, lw, blur) => { g.strokeStyle = col; g.lineWidth = lw; g.shadowColor = col; g.shadowBlur = blur; g.beginPath(); g.roundRect(26, 26, 972, 388, 34); g.stroke(); };
  frame(hueB, 10, 40); frame('#fff', 3.5, 12);
  g.font = '900 290px "Helvetica Neue", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const [col, lw, blur] of [[hueA, 22, 60], [hueA, 14, 28], ['#ffffff', 5, 8]]) {
    g.shadowColor = hueA; g.shadowBlur = blur; g.strokeStyle = col; g.lineWidth = lw; g.lineJoin = 'round';
    g.strokeText(text, 512, 236);
  }
  g.shadowBlur = 0; g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillText(text, 512, 236);
  g.strokeStyle = '#fff'; g.shadowColor = hueB; g.shadowBlur = 20; g.lineWidth = 4;
  snowflake(g, 120, 220, 70, 4); snowflake(g, 904, 220, 70, 4);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
function glowSprite() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'); const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

const smoothstepJS = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ================= 本体 =================
export function createWorld(scene, renderer) {
  const W = { group: new THREE.Group(), disposables: [], t: 0 };
  scene.add(W.group);
  const own = (o) => { W.disposables.push(o); return o; };

  scene.background = new THREE.Color(0x04050d);
  scene.fog = new THREE.FogExp2(0x070a1c, 0.0105);
  const pm = new THREE.PMREMGenerator(renderer);
  const envRT = pm.fromScene(new RoomEnvironment(), 0.03);
  scene.environment = envRT.texture; scene.environmentIntensity = 0.22;
  pm.dispose();
  own({ dispose: () => envRT.dispose() });

  // ---- 氷 ----
  const iceShapePts = [];
  { const p = perimeter(-0.04); const n = 260; for (let i = 0; i < n; i++) { const a = p.at((i / n) * p.len); iceShapePts.push(new THREE.Vector2(a.x, -a.z)); } }
  const iceShape = new THREE.Shape(iceShapePts);
  const iceGeo = new THREE.ShapeGeometry(iceShape);
  { const p = iceGeo.attributes.position, uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) { uv[i * 2] = (p.getX(i) + 24) / 48; uv[i * 2 + 1] = (p.getY(i) + 11) / 22; }
    iceGeo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); }
  const { map: iceMap, rough: iceRough } = iceTextures();
  const iceMat = new THREE.MeshPhysicalMaterial({
    color: 0x9fb8d8, map: iceMap, roughness: 0.9, roughnessMap: iceRough, metalness: 0.0, clearcoat: 0.6, clearcoatRoughness: 0.3,
    envMap: envRT.texture, envMapIntensity: 0.03, bumpMap: iceRough, bumpScale: 0.4,
  });
  const ice = new THREE.Mesh(iceGeo, iceMat); ice.rotation.x = -Math.PI / 2; ice.receiveShadow = true;
  W.group.add(ice); own(iceGeo); own(iceMat);
  // 反射（フレネルで薄く重ねる）
  const reflShader = {
    name: 'IceReflect',
    uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, uStrength: { value: 0.5 } },
    vertexShader: `uniform mat4 textureMatrix; varying vec4 vUv; varying float vF;
      void main(){ vUv=textureMatrix*vec4(position,1.0); vec4 wp=modelMatrix*vec4(position,1.0); vec3 v=normalize(cameraPosition-wp.xyz); vF=pow(1.0-clamp(v.y,0.0,1.0),2.2); gl_Position=projectionMatrix*viewMatrix*wp; }`,
    fragmentShader: `uniform vec3 color; uniform sampler2D tDiffuse; uniform float uStrength; varying vec4 vUv; varying float vF;
      void main(){ vec4 uv=vUv; uv.xy+= (vec2(sin(uv.x*90.0),cos(uv.y*70.0))*0.0006)*uv.w; vec4 b=texture2DProj(tDiffuse,uv); float a=clamp(mix(0.16,0.72,vF)*uStrength*1.6,0.0,0.85); gl_FragColor=vec4(b.rgb*color,a); }`,
  };
  const refl = new Reflector(iceGeo, { textureWidth: 960, textureHeight: 540, clipBias: 0.003, color: 0xcfe6ff, shader: reflShader, multisample: 0 });
  refl.rotation.x = -Math.PI / 2; refl.position.y = 0.004;
  refl.material.transparent = true; refl.material.depthWrite = false; refl.renderOrder = 1;
  W.group.add(refl); W.refl = refl;
  own({ dispose: () => refl.dispose() });

  // ---- 地面（外側）----
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(220, 220), new THREE.MeshStandardMaterial({ color: 0x0a0c18, roughness: 0.9 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -0.05; W.group.add(floor); own(floor.geometry); own(floor.material);

  // ---- ボード ----
  const boardTex = boardTexture(); boardTex.repeat.x = -1;
  const boardMat = new THREE.MeshStandardMaterial({ map: boardTex, emissiveMap: boardTex, emissive: 0xffffff, emissiveIntensity: 0.85, roughness: 0.45, metalness: 0.2, side: THREE.DoubleSide });
  const boardFace = new THREE.Mesh(strip(0.0, 0.0, 0.0, 1.12, 16), boardMat); W.group.add(boardFace);
  const boardTopMat = new THREE.MeshStandardMaterial({ color: 0x1a2250, roughness: 0.3, metalness: 0.6, side: THREE.DoubleSide });
  const boardTop = new THREE.Mesh(strip(0.0, 1.12, 0.22, 1.12), boardTopMat); W.group.add(boardTop);
  const boardOuter = new THREE.Mesh(strip(0.22, 1.12, 0.22, 0.0), boardTopMat); W.group.add(boardOuter);
  const ledMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x40d8ff).multiplyScalar(2.2), toneMapped: false, side: THREE.DoubleSide });
  const led = new THREE.Mesh(strip(0.0, 1.128, 0.02, 1.128 + 0.07), ledMat); W.group.add(led);
  const led2Mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff5ad0).multiplyScalar(2.0), toneMapped: false, side: THREE.DoubleSide });
  const led2 = new THREE.Mesh(strip(0.0, 0.07, 0.01, 0.13), led2Mat); W.group.add(led2);
  own(boardFace.geometry); own(boardMat); own(boardTop.geometry); own(boardOuter.geometry); own(led.geometry); own(led2.geometry); own(boardTopMat); own(ledMat); own(led2Mat); own(boardTex);
  // ガラス（上の透明パネル）
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0xaad4ff, transparent: true, opacity: 0.1, roughness: 0.05, metalness: 0, side: THREE.DoubleSide, depthWrite: false });
  const glass = new THREE.Mesh(strip(0.0, 1.14, 0.0, 2.4), glassMat); W.group.add(glass); own(glass.geometry); own(glassMat);

  // ---- 観客席（段・観客・スマホライト）----
  const ROWS = 11;
  const stepMat = new THREE.MeshStandardMaterial({ color: 0x14172e, roughness: 0.85, side: THREE.DoubleSide });
  const riserMat = new THREE.MeshStandardMaterial({ color: 0x0c0f22, roughness: 0.9, side: THREE.DoubleSide });
  const o0 = 2.2, od = 1.0, hd = 0.62;
  for (let k = 0; k < ROWS; k++) {
    const o = o0 + k * od, h = 0.7 + k * hd;
    const tread = new THREE.Mesh(strip(o, h, o + od, h), stepMat);
    const riser = new THREE.Mesh(strip(o, h - hd, o, h), riserMat);
    W.group.add(tread, riser); own(tread.geometry); own(riser.geometry);
  }
  // 手前の通路（ボードとの間）
  const apron = new THREE.Mesh(strip(0.22, 0.0, 2.2, 0.0), new THREE.MeshStandardMaterial({ color: 0x10142a, roughness: 0.7, side: THREE.DoubleSide })); W.group.add(apron); own(apron.geometry); own(apron.material);
  const apronRise = new THREE.Mesh(strip(2.2, 0.0, 2.2, 0.7), riserMat); W.group.add(apronRise); own(apronRise.geometry);
  // 奥の壁
  const backWallMat = new THREE.MeshStandardMaterial({ color: 0x080a1a, roughness: 0.9, side: THREE.DoubleSide });
  const oBack = o0 + ROWS * od;
  const backWall = new THREE.Mesh(strip(oBack, 0.7 + ROWS * hd - hd, oBack, 18), backWallMat); W.group.add(backWall); own(backWall.geometry); own(backWallMat);

  // 観客（動く: 座って拍手 → 立って手をあげる・旗）
  const spots = [];
  const rr = mulberry32(31);
  for (let k = 0; k < ROWS; k++) {
    const o = o0 + k * od + 0.5, h = 0.7 + k * hd;
    const p = perimeter(o); const n = Math.floor(p.len / 0.66);
    for (let i = 0; i < n; i++) {
      const s = (i + rr() * 0.4) * (p.len / n);
      const a = p.at(s);
      spots.push({ x: a.x, z: a.z, y: h, k, nx: a.nx, nz: a.nz });
    }
  }
  const crowd = createCrowd(W.group, spots, 31); own(crowd); W.crowd = crowd;
  const phone = [];
  { const rp = mulberry32(77); spots.forEach((s) => { if (rp() < 0.3) phone.push(s.x - s.nx * 0.28, s.y + 1.18 + rp() * 0.25, s.z - s.nz * 0.28, rp() * 100, 0.4 + rp() * 1.6); }); }
  // スマホライト（GPU でまたたく）
  const phoneN = phone.length / 5;
  const pg = new THREE.BufferGeometry();
  const ppos = new Float32Array(phoneN * 3), pph = new Float32Array(phoneN * 2);
  for (let i = 0; i < phoneN; i++) { ppos.set([phone[i * 5], phone[i * 5 + 1], phone[i * 5 + 2]], i * 3); pph.set([phone[i * 5 + 3], phone[i * 5 + 4]], i * 2); }
  pg.setAttribute('position', new THREE.BufferAttribute(ppos, 3)); pg.setAttribute('aPh', new THREE.BufferAttribute(pph, 2));
  const glowMat = (size, fl) => new THREE.ShaderMaterial({
    uniforms: { uT: { value: 0 }, uScale: { value: 600 }, uFlash: { value: 0 }, uSize: { value: size } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    vertexShader: `attribute vec2 aPh; uniform float uT; uniform float uScale; uniform float uFlash; uniform float uSize; varying float vA; varying vec3 vC;
      void main(){ float s=sin(uT*aPh.y+aPh.x); float tw=smoothstep(-0.2,0.8,s); float fl=step(0.985-uFlash*0.3,sin(uT*7.0*aPh.y+aPh.x*3.0))*uFlash; vA=0.25+tw*0.75+fl*2.0; vC=mix(vec3(0.7,0.85,1.0),vec3(1.0,0.9,0.7),fract(aPh.x*0.37)); vec4 mv=modelViewMatrix*vec4(position,1.0); gl_PointSize=uSize*(1.0+fl*1.3)*uScale/-mv.z; gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `varying float vA; varying vec3 vC; void main(){ float d=length(gl_PointCoord-0.5)*2.0; if(d>1.0) discard; float a=pow(1.0-d,2.0)*vA; gl_FragColor=vec4(vC*a*1.6,a); }`,
  });
  const phoneMat = glowMat(0.2);
  const phones = new THREE.Points(pg, phoneMat); phones.frustumCulled = false; W.group.add(phones); own(pg); own(phoneMat);

  // ---- 天井のトラスと照明 ----
  const trussMat = new THREE.MeshStandardMaterial({ color: 0x1b1f36, metalness: 0.85, roughness: 0.35 });
  const mkRing = (o, y, rad) => {
    const p = perimeter(o); const pts = [];
    for (let i = 0; i < 180; i++) { const a = p.at((i / 180) * p.len); pts.push(new THREE.Vector3(a.x, y, a.z)); }
    const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 360, rad, 6, true), trussMat);
    W.group.add(m); own(m.geometry); return pts;
  };
  const ringPts = mkRing(1.0, 13.5, 0.16);
  mkRing(1.0, 12.9, 0.08);
  own(trussMat);
  // 看板
  const signs = [];
  for (const [sx, ha, hb] of [[1, '#ff3fa8', '#35e0ff'], [-1, '#35e0ff', '#ff3fa8']]) {
    const tex = neonTexture('2026', ha, hb);
    const m = new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, side: THREE.DoubleSide });
    m.color.setScalar(1.45);
    const s = new THREE.Mesh(new THREE.PlaneGeometry(15, 6.45), m);
    s.position.set(sx * (SL + RR + 6.2), 10.2, 0); s.rotation.y = -sx * Math.PI / 2;
    W.group.add(s); own(s.geometry); own(m); own(tex); signs.push(s);
    // 後光
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowSprite(), color: new THREE.Color(ha).multiplyScalar(0.7), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
    halo.scale.set(26, 14, 1); halo.position.copy(s.position); halo.position.x -= sx * 0.3; W.group.add(halo); own(halo.material);
  }
  // 側面の大きな雪の結晶ライト（デコ）
  const flakeTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); g.strokeStyle = '#fff'; g.shadowColor = '#6fd0ff'; g.shadowBlur = 24; snowflake(g, 128, 128, 108, 8); return new THREE.CanvasTexture(c); })();
  own(flakeTex);
  const flakes = [];
  for (const [fx, fz, rotY] of [[-12, 28, Math.PI], [12, 28, Math.PI], [-12, -28, 0], [12, -28, 0], [0, 30.5, Math.PI], [0, -30.5, 0]]) {
    const m = new THREE.MeshBasicMaterial({ map: flakeTex, transparent: true, toneMapped: false, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    m.color.setScalar(1.3);
    const s = new THREE.Mesh(new THREE.PlaneGeometry(5.5, 5.5), m); s.position.set(fx, 9.3, fz); s.rotation.y = rotY; W.group.add(s); flakes.push(s); own(s.geometry); own(m);
  }

  // 照明器具＋光線
  const beamGeo = beamGeometry(); own(beamGeo);
  const beams = [];
  const beamCols = [0xff3fa8, 0x35e0ff, 0xffc857, 0x9b6bff, 0x4dff9a, 0xff6a3d];
  const lampN = 14;
  for (let i = 0; i < lampN; i++) {
    const a = ringPts[Math.floor((i / lampN) * ringPts.length)];
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 0.5, 10), trussMat); lamp.position.set(a.x, a.y - 0.35, a.z);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.21, 14), new THREE.MeshBasicMaterial({ color: new THREE.Color(beamCols[i % 6]).multiplyScalar(3), toneMapped: false }));
    lens.rotation.x = Math.PI / 2; lens.position.y = -0.26; lamp.add(lens);
    W.group.add(lamp); own(lamp.geometry); own(lens.geometry); own(lens.material);
    const bm = beamMaterial(beamCols[i % 6]);
    const b = new THREE.Mesh(beamGeo, bm); b.position.copy(lamp.position); b.position.y -= 0.3; b.frustumCulled = false; W.group.add(b);
    beams.push({ mesh: b, mat: bm, ph: i * 1.7, sp: 0.18 + (i % 4) * 0.05, rx: 6 + (i % 3) * 3, rz: 4 + (i % 4) * 1.5 });
    own(bm);
  }

  // シャンデリア（クリスタル）
  const crystals = [];
  const crystalGeo = new THREE.OctahedronGeometry(0.14, 0); crystalGeo.scale(0.7, 1.7, 0.7); own(crystalGeo);
  const crystalMat = new THREE.MeshPhysicalMaterial({ color: 0xdff4ff, metalness: 0.1, roughness: 0.04, iridescence: 1, iridescenceIOR: 1.8, clearcoat: 1, envMapIntensity: 2.4, emissive: 0x6fa8ff, emissiveIntensity: 0.25, flatShading: true });
  own(crystalMat);
  const lineMat = new THREE.LineBasicMaterial({ color: 0xaec8ff, transparent: true, opacity: 0.5 });
  own(lineMat);
  for (const [cx, cz] of [[-9, 0], [0, 0], [9, 0], [-17, 0], [17, 0]]) {
    const grp = new THREE.Group(); grp.position.set(cx, 13.4, cz);
    const N = 36;
    const inst = new THREE.InstancedMesh(crystalGeo, crystalMat, N);
    const lp = [];
    const rc = mulberry32(cx * 7 + 91);
    const d2 = new THREE.Object3D();
    for (let i = 0; i < N; i++) {
      const ring = i % 3, ang = (i / N) * TWO_PI * 3 + ring, rad = 0.35 + ring * 0.5 + rc() * 0.15, len = 1.2 + rc() * 2.4 + ring * 0.2;
      d2.position.set(Math.cos(ang) * rad, -len, Math.sin(ang) * rad); d2.rotation.set(0, ang, 0); d2.scale.setScalar(0.8 + rc() * 0.7); d2.updateMatrix();
      inst.setMatrixAt(i, d2.matrix);
      lp.push(Math.cos(ang) * 0.05, 0, Math.sin(ang) * 0.05, d2.position.x, d2.position.y + 0.25, d2.position.z);
    }
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3));
    const lines = new THREE.LineSegments(lg, lineMat);
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.5, 1), crystalMat); core.scale.set(0.8, 1.6, 0.8); core.position.y = -0.8;
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowSprite(), color: 0x4a6a99, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false })); glow.scale.set(2.5, 2.5, 1); glow.position.y = -1.5;
    grp.add(inst, lines, core, glow); W.group.add(grp);
    crystals.push({ grp, ph: rc() * 6 }); own(lg); own(core.geometry); own(glow.material);
    inst.frustumCulled = false;
  }

  // 観客席の縁のライトストリング
  const strPts = [];
  for (const [o, y, n] of [[o0 + 0.0, 0.9 + 0.2, 380], [oBack - 0.1, 7.4, 380], [oBack - 0.1, 11.0, 380]]) {
    const p = perimeter(o);
    for (let i = 0; i < n; i++) { const a = p.at((i / n) * p.len); strPts.push(a.x - a.nx * 0.05, y + Math.sin(i * 0.9) * 0.1, a.z - a.nz * 0.05, Math.random() * 50, 0.8 + Math.random() * 2.2); }
  }
  const sN = strPts.length / 5, sg = new THREE.BufferGeometry();
  const sp = new Float32Array(sN * 3), sph = new Float32Array(sN * 2);
  for (let i = 0; i < sN; i++) { sp.set([strPts[i * 5], strPts[i * 5 + 1], strPts[i * 5 + 2]], i * 3); sph.set([strPts[i * 5 + 3], strPts[i * 5 + 4]], i * 2); }
  sg.setAttribute('position', new THREE.BufferAttribute(sp, 3)); sg.setAttribute('aPh', new THREE.BufferAttribute(sph, 2));
  const stringMat = glowMat(0.28);
  const strings = new THREE.Points(sg, stringMat); strings.frustumCulled = false; W.group.add(strings); own(sg); own(stringMat);

  // ---- 雪・キラキラ（GPU）----
  const SN = 1600, snG = new THREE.BufferGeometry();
  const snP = new Float32Array(SN * 3), snA = new Float32Array(SN * 4);
  const rs = mulberry32(5);
  for (let i = 0; i < SN; i++) { snP.set([(rs() - 0.5) * 60, rs() * 14, (rs() - 0.5) * 34], i * 3); snA.set([rs() * 100, 0.25 + rs() * 0.55, 0.6 + rs() * 1.4, rs()], i * 4); }
  snG.setAttribute('position', new THREE.BufferAttribute(snP, 3)); snG.setAttribute('aA', new THREE.BufferAttribute(snA, 4));
  const snowMat = new THREE.ShaderMaterial({
    uniforms: { uT: { value: 0 }, uScale: { value: 600 } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    vertexShader: `attribute vec4 aA; uniform float uT; uniform float uScale; varying float vA; varying vec3 vC;
      void main(){ vec3 p=position; p.y=mod(p.y-uT*aA.y*1.1,14.0); p.x+=sin(uT*0.4*aA.z+aA.x)*1.2; p.z+=cos(uT*0.35*aA.z+aA.x)*1.2; float tw=0.5+0.5*sin(uT*3.0*aA.z+aA.x*5.0);
        vA=(0.25+0.75*tw)*smoothstep(0.0,1.5,p.y)*smoothstep(14.0,12.0,p.y); vC=mix(vec3(1.0),mix(vec3(0.6,0.85,1.0),vec3(1.0,0.7,0.9),aA.w),0.6);
        vec4 mv=modelViewMatrix*vec4(p,1.0); gl_PointSize=(0.07+aA.w*0.06)*uScale/-mv.z; gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `varying float vA; varying vec3 vC; void main(){ vec2 q=gl_PointCoord-0.5; float d=length(q)*2.0; if(d>1.0) discard; float cross=max(0.0,1.0-abs(q.x)*14.0)+max(0.0,1.0-abs(q.y)*14.0); float a=(pow(1.0-d,2.5)+cross*0.35)*vA; gl_FragColor=vec4(vC*a*1.5,a); }`,
  });
  const snow = new THREE.Points(snG, snowMat); snow.frustumCulled = false; W.group.add(snow); own(snG); own(snowMat); W.snow = snow;

  // ---- ライト ----
  const hemi = new THREE.HemisphereLight(0x8fa8ff, 0x1a1030, 0.22); scene.add(hemi);
  const key = new THREE.SpotLight(0xfff2e0, 650, 0, 0.42, 0.7, 2);
  key.castShadow = true; key.shadow.mapSize.set(1536, 1536); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.015; key.shadow.camera.near = 8; key.shadow.camera.far = 40;
  scene.add(key, key.target);
  const rimA = new THREE.SpotLight(0xff3fa8, 150, 0, 0.28, 0.8, 2); scene.add(rimA, rimA.target);
  const rimB = new THREE.SpotLight(0x35e0ff, 150, 0, 0.28, 0.8, 2); scene.add(rimB, rimB.target);
  const fill = new THREE.PointLight(0xffd8b0, 2.5, 8, 2); scene.add(fill);
  W.lights = { hemi, key, rimA, rimB, fill };

  // ---- キスクラ（結果画面用）----
  const kc = new THREE.Group(); kc.position.set(0, 0, -8.2); W.group.add(kc);
  const kcRug = new THREE.Mesh(new THREE.CircleGeometry(3.2, 40), new THREE.MeshStandardMaterial({ color: 0x7a1b45, roughness: 0.8 })); kcRug.rotation.x = -Math.PI / 2; kcRug.position.set(0, 0.012, 1.2); kc.add(kcRug); own(kcRug.geometry); own(kcRug.material);
  const kcRug2 = new THREE.Mesh(new THREE.RingGeometry(2.7, 3.0, 48), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffd166).multiplyScalar(1.4), toneMapped: false })); kcRug2.rotation.x = -Math.PI / 2; kcRug2.position.set(0, 0.016, 1.2); kc.add(kcRug2); own(kcRug2.geometry); own(kcRug2.material);
  const bench = new THREE.Mesh(new THREE.BoxGeometry(3.9, 0.22, 0.6), new THREE.MeshStandardMaterial({ color: 0xf6e3c8, roughness: 0.5 })); bench.position.set(0, 0.35, 0); kc.add(bench); own(bench.geometry); own(bench.material);
  const benchLegs = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.36, 0.5), new THREE.MeshStandardMaterial({ color: 0xd9a35a, roughness: 0.4, metalness: 0.4 })); benchLegs.position.set(0, 0.17, 0); kc.add(benchLegs); own(benchLegs.geometry); own(benchLegs.material);
  const backdropTex = neonTexture('2026', '#ffd166', '#ff5ad0'); own(backdropTex);
  const bdMat = new THREE.MeshBasicMaterial({ map: backdropTex, toneMapped: false, transparent: true }); bdMat.color.setScalar(0.75);
  const bd = new THREE.Mesh(new THREE.PlaneGeometry(6.5, 2.8), bdMat); bd.position.set(0, 2.6, -1.35); kc.add(bd); own(bd.geometry); own(bdMat);
  const bdBack = new THREE.Mesh(new THREE.PlaneGeometry(7.4, 4.4), new THREE.MeshStandardMaterial({ color: 0x1a1240, roughness: 0.5, metalness: 0.3 })); bdBack.position.set(0, 2.2, -1.5); kc.add(bdBack); own(bdBack.geometry); own(bdBack.material);
  // ぬいぐるみと花束
  const plush = new THREE.Group(); kc.add(plush);
  const plushM = [0xf4b6c2, 0xe6c58f, 0xc7b3ff, 0xffffff].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9 }));
  plushM.forEach(own);
  const sphereG = new THREE.SphereGeometry(1, 14, 10); own(sphereG);
  [[-2.4, 0.0, 0], [2.5, 0.2, 0.1], [-3.0, 0.8, 0.4], [3.1, 0.8, 0.3], [-1.9, 1.5, 1.0], [2.0, 1.6, 0.9]].forEach(([x, z, r], i) => {
    const b = new THREE.Group(); const M = plushM[i % 4];
    const body = new THREE.Mesh(sphereG, M); body.scale.set(0.24, 0.28, 0.22); body.position.y = 0.28; b.add(body);
    const hd = new THREE.Mesh(sphereG, M); hd.scale.setScalar(0.18); hd.position.y = 0.66; b.add(hd);
    for (const s of [-1, 1]) { const ear = new THREE.Mesh(sphereG, M); ear.scale.setScalar(0.07); ear.position.set(s * 0.13, 0.8, 0); b.add(ear); const arm = new THREE.Mesh(sphereG, M); arm.scale.set(0.07, 0.14, 0.07); arm.position.set(s * 0.25, 0.32, 0.03); b.add(arm); const leg = new THREE.Mesh(sphereG, M); leg.scale.set(0.09, 0.1, 0.12); leg.position.set(s * 0.13, 0.06, 0.1); b.add(leg); }
    const eyeM = new THREE.MeshBasicMaterial({ color: 0x1b1020 }); own(eyeM);
    for (const s of [-1, 1]) { const e = new THREE.Mesh(sphereG, eyeM); e.scale.setScalar(0.022); e.position.set(s * 0.065, 0.69, 0.16); b.add(e); }
    b.position.set(x, 0, 1.6 + z * 0.6); b.rotation.y = r * 0.6; plush.add(b);
  });
  const roseM = new THREE.MeshStandardMaterial({ color: 0xff2e63, roughness: 0.5 }); own(roseM);
  const leafM = new THREE.MeshStandardMaterial({ color: 0x2f8f5b, roughness: 0.7 }); own(leafM);
  [[-1.3, 2.5], [1.4, 2.7], [-0.4, 3.0]].forEach(([x, z]) => {
    const bq = new THREE.Group();
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.5, 10, 1, true), new THREE.MeshStandardMaterial({ color: 0xf2e6ff, roughness: 0.6, side: THREE.DoubleSide })); cone.rotation.x = Math.PI; cone.position.y = 0.25; bq.add(cone); own(cone.geometry); own(cone.material);
    for (let i = 0; i < 9; i++) { const a = i * 2.4, r = 0.09 + (i % 3) * 0.04; const f = new THREE.Mesh(sphereG, i % 4 === 0 ? leafM : roseM); f.scale.setScalar(0.09); f.position.set(Math.cos(a) * r, 0.58 + (i % 3) * 0.04, Math.sin(a) * r); bq.add(f); }
    bq.position.set(x, 0.01, z); bq.rotation.z = (x > 0 ? -1 : 1) * 0.5; bq.position.y = 0.12; plush.add(bq);
  });
  // KISS & CRY の看板と暖かいライト
  const kcSignTex = neonSign('KISS & CRY', '#ff5ad0', '#ffd166', 1400, 330, 190); own(kcSignTex);
  const kcSignM = new THREE.MeshBasicMaterial({ map: kcSignTex, toneMapped: false, transparent: true }); kcSignM.color.setScalar(1.35);
  const kcSign = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 1.32), kcSignM); kcSign.position.set(0, 4.75, -1.35); kc.add(kcSign); own(kcSign.geometry); own(kcSignM);
  const kcSpot = new THREE.SpotLight(0xffd9a8, 35, 0, 0.6, 0.8, 2); kcSpot.position.set(0, 6.5, 3.8); kcSpot.target.position.set(0, 0.5, 0); kc.add(kcSpot, kcSpot.target);
  const kcGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowSprite(), color: 0x6a3a58, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false })); kcGlow.scale.set(9, 5, 1); kcGlow.position.set(0, 3.4, -1.2); kc.add(kcGlow); own(kcGlow.material);
  W.kc = kc; W.kcSpot = kcSpot;
  kc.visible = false;

  // ---- 大型ビジョン ----
  const screens = createScreens(W.group, renderer); own(screens); W.screens = screens;
  const kcScr = screens.add(0, 7.4, -8.2 - 1.9, 7.4, 0); screens.kcScreen = kcScr; kcScr.visible = false;

  // ---- ブレード跡・氷しぶき・紙吹雪 ----
  const trails = new Trails(9000); W.group.add(trails.mesh); own(trails);
  const spray = new Particles(900, { gravity: 7, drag: 1.0, soft: 0.8 }); W.group.add(spray.points); own(spray);
  const sparks = new Particles(500, { blending: THREE.AdditiveBlending, gravity: 1.5, drag: 0.8, soft: 1.2 }); W.group.add(sparks.points); own(sparks);
  const chips = new Particles(700, { gravity: 9.5, drag: 0.5, soft: 0.35 }); W.group.add(chips.points); own(chips); W.chips = chips;
  const confetti = new Confetti(800); W.group.add(confetti.mesh); own(confetti);
  W.trails = trails; W.spray = spray; W.sparks = sparks; W.confetti = confetti;

  // ---- 動的な状態 ----
  const mood = { name: 'title', key: 1, rim: 1, beam: 1, hemi: 1, flash: 0 };
  const moodTarget = { key: 1, rim: 1, beam: 1, hemi: 1 };
  let flashT = -1;
  const perim03 = perimeter(0.3);
  const show = { key: 1, rim: 1, beam: 1, hemi: 1, env: 1, led: 1, screen: 1, keyAngle: 0.42, flash: 0 };
  let introT = -1, introDur = 3.4, finT = -1, finDur = 5.5, pulseT = -1, pulseCol = new THREE.Color(0xffffff), pulseAmt = 1, kcOn = false;
  const focus = new THREE.Vector3();
  const tmpV = new THREE.Vector3();
  W.focus = focus;

  W.setMood = (name) => {
    mood.name = name;
    const M = { title: { key: 0.5, rim: 1.2, beam: 1.0, hemi: 0.8 }, select: { key: 1.5, rim: 1.2, beam: 0.55, hemi: 0.35 }, perform: { key: 0.85, rim: 1.0, beam: 0.3, hemi: 0.7 }, result: { key: 0.9, rim: 1.2, beam: 1.2, hemi: 0.85 } }[name] ?? { key: 1, rim: 1, beam: 1, hemi: 1 };
    Object.assign(moodTarget, M);
    kc.visible = name === 'result' || kcOn;
  };
  W.setKC = (on) => { kcOn = !!on; kc.visible = kcOn || mood.name === 'result'; };
  // 入場: 暗転 → スポット → 照明が入る
  W.introShow = (dur = 3.4) => { introT = 0; introDur = dur; };
  // フィニッシュ: ビームとしぶきの演出
  W.finishShow = (dur = 5.5) => { finT = 0; finDur = dur; };
  // 成功の光（色つきのパルス）
  W.pulse = (color = 0xffffff, amt = 1) => { pulseT = 0; pulseCol.set(color); pulseAmt = amt; };
  W.celebrate = (cx, cz) => { confetti.burst(cx, cz, W.t); flashT = 0; };
  W.spraySpray = (x, z, dirx, dirz, n = 40, power = 3) => {
    // 削れた氷のかけら（硬い小片）
    const cn = Math.ceil(n * 0.45);
    for (let i = 0; i < cn; i++) {
      const a = Math.random() * TWO_PI, sp = (0.5 + Math.random()) * power;
      chips.emit(x, 0.04, z, dirx * sp * 0.8 + Math.cos(a) * sp * 0.45, 1.2 + Math.random() * power * 0.9, dirz * sp * 0.8 + Math.sin(a) * sp * 0.45, 0.45 + Math.random() * 0.5, 0.022 + Math.random() * 0.03, 0.85, 0.95, 1);
    }
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TWO_PI, sp = (0.3 + Math.random()) * power;
      spray.emit(x, 0.03, z, dirx * sp * 0.6 + Math.cos(a) * sp * 0.5, 0.8 + Math.random() * power * 0.7, dirz * sp * 0.6 + Math.sin(a) * sp * 0.5, 0.5 + Math.random() * 0.7, 0.05 + Math.random() * 0.05, 0.92, 0.97, 1);
    }
  };
  W.sparkle = (x, y, z, n = 20) => {
    for (let i = 0; i < n; i++) sparks.emit(x + (Math.random() - 0.5) * 0.3, y + (Math.random() - 0.5) * 0.3, z + (Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 2, Math.random() * 2, (Math.random() - 0.5) * 2, 0.6 + Math.random() * 0.6, 0.06 + Math.random() * 0.06, 1, 0.9, 0.7);
  };

  W.update = (dt, time, cam, target, pixelScale) => {
    W.t = time;
    for (const k of ['key', 'rim', 'beam', 'hemi']) mood[k] += (moodTarget[k] - mood[k]) * Math.min(1, dt * 2.5);
    focus.lerp(target, Math.min(1, dt * 6));
    // ---- ショーの進行（入場の暗転→スポット→点灯 / フィニッシュ / パルス）----
    show.key = show.rim = show.beam = show.hemi = show.env = show.led = show.screen = 1; show.keyAngle = 0.42;
    let strobe = 0;
    if (introT >= 0) {
      introT += dt; const u = introT / introDur;
      if (u >= 1) introT = -1;
      else {
        const spot = smoothstepJS(0.14, 0.3, u) * (1 - smoothstepJS(0.62, 0.9, u)); // スポットだけの区間
        const lit = smoothstepJS(0.5, 0.95, u);                                          // 会場が明るくなる
        show.hemi = show.env = show.led = show.screen = lit * lit; show.beam = lit; show.rim = lit * 0.9 + spot * 0.3;
        show.key = Math.max(spot * 1.6, lit); show.keyAngle = 0.42 - 0.27 * spot;
        strobe = smoothstepJS(0.7, 0.8, u) * (1 - smoothstepJS(0.85, 1, u));
      }
    }
    // フラッシュ（結果発表）
    let flash = 0;
    if (flashT >= 0) { flashT += dt; flash = flashT < 4 ? Math.max(0, Math.sin(flashT * 18)) * (1 - flashT / 4) : 0; if (flashT >= 4) flashT = -1; }
    // フィニッシュ
    let fin = 0;
    if (finT >= 0) {
      finT += dt; fin = Math.min(1, finT / 0.6) * (1 - smoothstepJS(finDur - 1.2, finDur, finT)); if (finT >= finDur) finT = -1;
      for (let i = 0; i < 4; i++) { const a = perim03.at(Math.random() * perim03.len); sparks.emit(a.x, 1.2, a.z, -a.nx * 1.2 + (Math.random() - 0.5), 5 + Math.random() * 5, -a.nz * 1.2 + (Math.random() - 0.5), 1.3 + Math.random() * 0.8, 0.08 + Math.random() * 0.06, 1, 0.85 + Math.random() * 0.15, 0.5 + Math.random() * 0.4); }
    }
    let pulse = 0;
    if (pulseT >= 0) { pulseT += dt; pulse = pulseAmt * Math.exp(-pulseT * 3.2); if (pulseT > 2) pulseT = -1; }
    phoneMat.uniforms.uFlash.value = Math.max(flashT >= 0 ? 1 - flashT / 4 : 0, fin * 0.8, strobe, pulse * 0.6, crowd.level > 0.7 ? (crowd.level - 0.7) * 2 : 0);
    // 光の追従
    key.position.set(focus.x + 5, 16, focus.z + 7); key.target.position.copy(focus);
    key.angle = show.keyAngle;
    const away = tmpV.subVectors(focus, cam.position).setY(0).normalize();
    const side = new THREE.Vector3(-away.z, 0, away.x);
    rimA.position.copy(focus).addScaledVector(away, 7).addScaledVector(side, 6).setY(7); rimA.target.position.copy(focus);
    rimB.position.copy(focus).addScaledVector(away, 7).addScaledVector(side, -6).setY(7); rimB.target.position.copy(focus);
    fill.position.set(focus.x, 5.5, focus.z).addScaledVector(away, -1.5);
    const boostAll = 1 + flash * 0.8 + pulse * 0.7 + fin * 0.5;
    key.intensity = 300 * mood.key * show.key * boostAll * (introT >= 0 && show.keyAngle < 0.4 ? 2.2 : 1);
    const rimI = 150 * mood.rim * show.rim * (1 + flash * 1.5 + pulse * 1.2 + fin * 1.2);
    rimA.intensity = rimI; rimB.intensity = rimI;
    fill.intensity = 2.5 * show.hemi;
    hemi.intensity = (0.22 * mood.hemi + flash * 0.5 + pulse * 0.25 + fin * 0.2) * show.hemi;
    scene.environmentIntensity = 0.22 * show.env;
    const cyc = flashT >= 0 || fin > 0.01;
    if (cyc) { rimA.color.setHSL((time * 0.6) % 1, 1, 0.55); rimB.color.setHSL((time * 0.6 + 0.5) % 1, 1, 0.55); }
    else if (pulse > 0.05) { rimA.color.copy(pulseCol); rimB.color.copy(pulseCol); }
    else { rimA.color.setHex(0xff3fa8); rimB.color.setHex(0x35e0ff); }
    // ビーム
    beams.forEach((b, i) => {
      const a = time * b.sp * (1 + fin * 2.5) + b.ph;
      tmpV.set(focus.x * 0.5 + Math.sin(a) * b.rx * (1 + (mood.name === 'result' ? 0.5 : 0) + fin * 0.6), 0, focus.z * 0.5 + Math.cos(a * 1.3) * b.rz);
      b.mesh.lookAt(tmpV);
      b.mat.uniforms.uI.value = (0.16 + 0.07 * Math.sin(time * 1.3 + i)) * mood.beam * show.beam * (1 + flash * 1.2 + pulse * 1.5 + fin * 1.4) * (1 + strobe * (i % 2 ? 1.5 : 0));
      if (cyc) b.mat.uniforms.uColor.value.setHSL(((time * 0.5 + i / beams.length) % 1), 1, 0.6);
      else if (pulse > 0.05) b.mat.uniforms.uColor.value.copy(pulseCol);
      else b.mat.uniforms.uColor.value.setHex(beamCols[i % 6]);
    });
    crystals.forEach((c, i) => { c.grp.rotation.y = time * 0.15 + c.ph; c.grp.rotation.z = Math.sin(time * 0.5 + c.ph) * 0.02; });
    flakes.forEach((f, i) => { f.rotation.z = time * 0.1 * (i % 2 ? 1 : -1); f.material.color.setScalar((1.1 + 0.4 * Math.sin(time * 1.5 + i)) * show.led); });
    // LED の色変化
    ledMat.color.setHSL(0.5 + 0.12 * Math.sin(time * 0.4), 1, 0.55).multiplyScalar(2.0 * show.led);
    led2Mat.color.setHSL(0.88 + 0.06 * Math.sin(time * 0.3), 1, 0.6).multiplyScalar(1.8 * show.led);
    boardMat.emissiveIntensity = 0.85 * show.led;
    boardTex.offset.x = (time * 0.012) % 1;
    screens.mat.uniforms.uGain.value = 1.35 * show.screen * (1 + fin * 0.25 + pulse * 0.2);
    for (const m of [phoneMat, stringMat, snowMat]) { m.uniforms.uT.value = time; m.uniforms.uScale.value = pixelScale; }
    snowMat.uniforms.uScale.value = pixelScale;
    spray.mat.uniforms.uScale.value = pixelScale; sparks.mat.uniforms.uScale.value = pixelScale; chips.mat.uniforms.uScale.value = pixelScale;
    spray.update(dt); sparks.update(dt); chips.update(dt); confetti.update(dt, time);
    crowd.update(dt, time);
    snow.position.set(0, 0, 0);
    refl.material.uniforms.uStrength.value = 0.4;
    W.kcSpot.visible = kc.visible; kcScr.visible = kc.visible && W.quality !== 'low';
  };
  // 品質: high / low（影・観客数・反射・ビーム・雪を下げる）
  W.quality = 'high';
  W.setQuality = (q) => {
    const low = q === 'low'; W.quality = low ? 'low' : 'high';
    crowd.setDensity(low ? 0.28 : 1);
    const sz = low ? 768 : 1536; key.shadow.mapSize.set(sz, sz); if (key.shadow.map) { key.shadow.map.dispose(); key.shadow.map = null; }
    screens.visible = !low; refl.visible = !low;
    snG.setDrawRange(0, low ? 450 : SN);
    beams.forEach((b, i) => { b.mesh.visible = !low || i % 3 === 0; });
    phones.visible = !low; strings.visible = !low;
    chips.points.visible = true;
  };
  W.dispose = () => {
    scene.remove(hemi, key, key.target, rimA, rimA.target, rimB, rimB.target, fill);
    scene.remove(W.group);
    for (const d of W.disposables) { try { d.dispose && d.dispose(); } catch (e) { /* noop */ } }
    scene.environment = null;
  };
  return W;
}

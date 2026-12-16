// パーティクル・足跡・紙吹雪・光線
import * as THREE from 'three';
import { mulberry32, clamp } from './util.js';

// ---- 汎用パーティクル（CPU 更新, Points 1 つ）----
export class Particles {
  constructor(max, { blending = THREE.NormalBlending, gravity = 9.8, drag = 0.4, soft = 0.5 } = {}) {
    this.max = max; this.gravity = gravity; this.drag = drag;
    this.pos = new Float32Array(max * 3); this.col = new Float32Array(max * 4); this.size = new Float32Array(max);
    this.vel = new Float32Array(max * 3); this.life = new Float32Array(max); this.maxLife = new Float32Array(max);
    this.base = new Float32Array(max * 3);
    this.head = 0;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('aColor', new THREE.BufferAttribute(this.col, 4));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1));
    this.geo = g;
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 600 }, uSoft: { value: soft } },
      transparent: true, depthWrite: false, blending,
      vertexShader: `attribute vec4 aColor; attribute float aSize; uniform float uScale; varying vec4 vC;
        void main(){ vC=aColor; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_PointSize=max(aSize*uScale/-mv.z,0.0); gl_Position=projectionMatrix*mv; }`,
      fragmentShader: `varying vec4 vC; uniform float uSoft;
        void main(){ vec2 p=gl_PointCoord-0.5; float d=length(p)*2.0; if(d>1.0) discard; float a=pow(1.0-d,uSoft*3.0); gl_FragColor=vec4(vC.rgb, vC.a*a); }`,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.colors = new Float32Array(max * 3);
  }
  emit(x, y, z, vx, vy, vz, life, size, r = 1, g = 1, b = 1) {
    const i = this.head; this.head = (this.head + 1) % this.max;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.life[i] = life; this.maxLife[i] = life; this.size[i] = size;
    this.colors[i * 3] = r; this.colors[i * 3 + 1] = g; this.colors[i * 3 + 2] = b;
  }
  update(dt) {
    const { pos, vel, life, maxLife, col, size, colors } = this;
    const dr = Math.exp(-this.drag * dt);
    for (let i = 0; i < this.max; i++) {
      if (life[i] <= 0) { col[i * 4 + 3] = 0; continue; }
      life[i] -= dt;
      const j = i * 3;
      vel[j + 1] -= this.gravity * dt;
      vel[j] *= dr; vel[j + 2] *= dr;
      pos[j] += vel[j] * dt; pos[j + 1] += vel[j + 1] * dt; pos[j + 2] += vel[j + 2] * dt;
      if (pos[j + 1] < 0.01 && vel[j + 1] < 0) { pos[j + 1] = 0.01; vel[j + 1] *= -0.25; vel[j] *= 0.6; vel[j + 2] *= 0.6; }
      const f = clamp(life[i] / maxLife[i], 0, 1);
      col[i * 4] = colors[j]; col[i * 4 + 1] = colors[j + 1]; col[i * 4 + 2] = colors[j + 2];
      col[i * 4 + 3] = Math.min(1, f * 1.6) * 0.9;
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.aColor.needsUpdate = true;
    this.geo.attributes.aSize.needsUpdate = true;
  }
  dispose() { this.geo.dispose(); this.mat.dispose(); }
}

// ---- 氷上のブレード跡（リボンのリングバッファ、時間で薄れる）----
export class Trails {
  constructor(maxQuads = 3000) {
    this.max = maxQuads; this.n = 0;
    this.pos = new Float32Array(maxQuads * 4 * 3);
    this.birth = new Float32Array(maxQuads * 4).fill(-1e5);
    this.side = new Float32Array(maxQuads * 4); this.boost = new Float32Array(maxQuads * 4).fill(1);
    for (let i = 0; i < maxQuads; i++) { this.side.set([1, -1, 1, -1], i * 4); }
    this.last = new Map();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('aBirth', new THREE.BufferAttribute(this.birth, 1));
    g.setAttribute('aSide', new THREE.BufferAttribute(this.side, 1));
    g.setAttribute('aBoost', new THREE.BufferAttribute(this.boost, 1));
    const idx = new Uint32Array(maxQuads * 6);
    for (let i = 0; i < maxQuads; i++) { const o = i * 4; idx.set([o, o + 1, o + 2, o + 2, o + 1, o + 3], i * 6); }
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    this.geo = g;
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uLife: { value: 40 } },
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
      vertexShader: `attribute float aBirth; attribute float aSide; attribute float aBoost; varying float vAge; varying float vSide; varying float vBoost; uniform float uTime; void main(){ vAge=uTime-aBirth; vSide=aSide; vBoost=aBoost; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);} `,
      fragmentShader: `varying float vAge; varying float vSide; varying float vBoost; uniform float uLife; void main(){ float a=clamp(1.0-vAge/uLife,0.0,1.0); a=a*a; float e=abs(vSide); a*=(0.28+0.72*smoothstep(0.25,0.95,e))*0.5*vBoost; if(a<0.01) discard; vec3 col=mix(vec3(0.6,0.76,0.95),vec3(0.96,0.99,1.0),e); gl_FragColor=vec4(col,min(a,0.9));} `,
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 2;
    this.time = 0;
  }
  // key: 刃ごとの識別子。on=false で線を切る
  stamp(key, x, z, on, time, width = 0.026, boost = 1) {
    this.time = time; this.mat.uniforms.uTime.value = time;
    const L = this.last.get(key);
    if (!on) { this.last.delete(key); return; }
    if (!L) { this.last.set(key, { x, z }); return; }
    const dx = x - L.x, dz = z - L.z, d = Math.hypot(dx, dz);
    if (d < 0.08) return;
    if (d > 2.5) { this.last.set(key, { x, z }); return; }
    const nx = -dz / d * width, nz = dx / d * width;
    const q = this.n; this.n = (this.n + 1) % this.max;
    const o = q * 12, y = 0.006;
    this.pos.set([L.x + nx, y, L.z + nz, L.x - nx, y, L.z - nz, x + nx, y, z + nz, x - nx, y, z - nz], o);
    this.birth.fill(time, q * 4, q * 4 + 4); this.boost.fill(boost, q * 4, q * 4 + 4);
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.aBirth.needsUpdate = true; this.geo.attributes.aBoost.needsUpdate = true;
    L.x = x; L.z = z;
  }
  clear() { this.birth.fill(-1e5); this.geo.attributes.aBirth.needsUpdate = true; this.last.clear(); }
  dispose() { this.geo.dispose(); this.mat.dispose(); }
}

// ---- 紙吹雪 ----
export class Confetti {
  constructor(count = 700) {
    this.count = count;
    const g = new THREE.PlaneGeometry(0.14, 0.09);
    this.mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false });
    this.mesh = new THREE.InstancedMesh(g, this.mat, count);
    this.mesh.frustumCulled = false;
    const r = mulberry32(77);
    this.p = new Float32Array(count * 3); this.v = new Float32Array(count * 3); this.rot = new Float32Array(count * 3); this.spin = new Float32Array(count * 3);
    this.life = new Float32Array(count).fill(0);
    const cols = [0xff4d8d, 0xffd166, 0x4dd8ff, 0xffffff, 0x9b6bff, 0x6bffb0].map((c) => new THREE.Color(c).multiplyScalar(1.3));
    for (let i = 0; i < count; i++) this.mesh.setColorAt(i, cols[i % cols.length]);
    this.mesh.instanceColor.needsUpdate = true;
    this.r = r; this.dummy = new THREE.Object3D(); this.active = false;
    this.mesh.visible = false;
  }
  burst(cx, cz, time) {
    const r = this.r;
    for (let i = 0; i < this.count; i++) {
      const a = r() * Math.PI * 2, rad = r() * 10;
      this.p[i * 3] = cx + Math.cos(a) * rad; this.p[i * 3 + 1] = 11 + r() * 5; this.p[i * 3 + 2] = cz + Math.sin(a) * rad;
      this.v[i * 3] = (r() - 0.5) * 3; this.v[i * 3 + 1] = -r() * 2; this.v[i * 3 + 2] = (r() - 0.5) * 3;
      this.rot[i * 3] = r() * 6; this.rot[i * 3 + 1] = r() * 6; this.rot[i * 3 + 2] = r() * 6;
      this.spin[i * 3] = (r() - 0.5) * 14; this.spin[i * 3 + 1] = (r() - 0.5) * 14; this.spin[i * 3 + 2] = (r() - 0.5) * 14;
      this.life[i] = 7 + r() * 5;
    }
    this.active = true; this.mesh.visible = true;
  }
  update(dt, time) {
    if (!this.active) return;
    let alive = 0;
    const d = this.dummy;
    for (let i = 0; i < this.count; i++) {
      if (this.life[i] <= 0) { d.scale.setScalar(0); d.updateMatrix(); this.mesh.setMatrixAt(i, d.matrix); continue; }
      alive++;
      this.life[i] -= dt;
      const j = i * 3;
      // ひらひら落ちる
      this.v[j + 1] += (-1.1 - this.v[j + 1]) * Math.min(1, dt * 1.4);
      this.p[j] += (this.v[j] + Math.sin(time * 2 + i) * 0.9) * dt; this.p[j + 1] += this.v[j + 1] * dt; this.p[j + 2] += (this.v[j + 2] + Math.cos(time * 1.7 + i) * 0.9) * dt;
      if (this.p[j + 1] < 0.02) { this.p[j + 1] = 0.02; this.v[j + 1] = 0; this.spin[j] = this.spin[j + 1] = this.spin[j + 2] = 0; }
      this.rot[j] += this.spin[j] * dt; this.rot[j + 1] += this.spin[j + 1] * dt; this.rot[j + 2] += this.spin[j + 2] * dt;
      d.position.set(this.p[j], this.p[j + 1], this.p[j + 2]);
      d.rotation.set(this.rot[j], this.rot[j + 1], this.rot[j + 2]);
      d.scale.setScalar(1);
      d.updateMatrix(); this.mesh.setMatrixAt(i, d.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (!alive) { this.active = false; this.mesh.visible = false; }
  }
  dispose() { this.mesh.geometry.dispose(); this.mat.dispose(); this.mesh.dispose?.(); }
}

// ---- ビーム（光の筋）----
export function beamMaterial(color) {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uI: { value: 0.22 } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    vertexShader: `varying vec3 vN; varying vec3 vP; varying float vY;
      void main(){ vN=normalize(normalMatrix*normal); vec4 mv=modelViewMatrix*vec4(position,1.0); vP=mv.xyz; vY=clamp(position.z/17.0,0.0,1.0); gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `varying vec3 vN; varying vec3 vP; varying float vY; uniform vec3 uColor; uniform float uI;
      void main(){ float e=abs(dot(normalize(vN),normalize(-vP))); e=pow(e,1.6); float a=uI*e*(1.0-vY*0.75)*smoothstep(0.0,0.06,vY); gl_FragColor=vec4(uColor*a*2.2,a); }`,
  });
}
export function beamGeometry(len = 17, rad = 2.3) {
  const g = new THREE.CylinderGeometry(0.06, rad, len, 28, 1, true);
  g.translate(0, -len / 2, 0); g.rotateX(-Math.PI / 2);
  return g;
}

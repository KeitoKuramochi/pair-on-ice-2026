// 作戦室: 演技をつくる画面の背景。ホワイトボードのある控え室で、コーチと作戦を練る。
// リンクとは別の場所として、原点に置く（作戦室を出すときはリンクを隠す）。
// 寸法はメートル。奥の壁が z = -3、カメラは手前（z ≈ 3.6）から奥を見る。
import * as THREE from 'three';

const W = 8, D = 7, H = 3.1, BACK = -3;

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
function woodTex() {
  return canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#8a6446'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 8; i++) {
      const y = i * 64, k = 0.9 + ((i * 37) % 7) / 30;
      g.fillStyle = `rgb(${138 * k | 0},${100 * k | 0},${70 * k | 0})`; g.fillRect(0, y + 1, w, 62);
      g.strokeStyle = 'rgba(60,35,20,.25)'; g.lineWidth = 1;
      for (let j = 0; j < 6; j++) { g.beginPath(); g.moveTo(0, y + 8 + j * 9); g.bezierCurveTo(w * 0.3, y + 4 + j * 9, w * 0.6, y + 14 + j * 9, w, y + 8 + j * 9); g.stroke(); }
      g.fillStyle = 'rgba(40,22,10,.5)'; g.fillRect(0, y, w, 1.5);
      g.fillRect(((i * 173) % w), y, 1.5, 64);
    }
  });
}

export function createRoom(scene) {
  const R = { group: new THREE.Group() };
  R.group.visible = false; scene.add(R.group);
  const add = (m) => { m.receiveShadow = true; R.group.add(m); return m; };
  const std = (o) => new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.85, metalness: 0 }, o));

  // 床・壁・天井
  const wt = woodTex(); wt.wrapS = wt.wrapT = THREE.RepeatWrapping; wt.repeat.set(4, 4);
  const floor = add(new THREE.Mesh(new THREE.PlaneGeometry(W, D), std({ map: wt, roughness: 0.6 })));
  floor.rotation.x = -Math.PI / 2; floor.position.z = BACK + D / 2;
  const wallMat = std({ color: 0xd9dde6 });
  const back = add(new THREE.Mesh(new THREE.PlaneGeometry(W, H), wallMat)); back.position.set(0, H / 2, BACK);
  const left = add(new THREE.Mesh(new THREE.PlaneGeometry(D, H), wallMat)); left.rotation.y = Math.PI / 2; left.position.set(-W / 2, H / 2, BACK + D / 2);
  const right = add(new THREE.Mesh(new THREE.PlaneGeometry(D, H), wallMat)); right.rotation.y = -Math.PI / 2; right.position.set(W / 2, H / 2, BACK + D / 2);
  const ceil = add(new THREE.Mesh(new THREE.PlaneGeometry(W, D), std({ color: 0xf2f2f2 }))); ceil.rotation.x = Math.PI / 2; ceil.position.set(0, H, BACK + D / 2);
  // 腰板（壁の下側を濃い色に）
  const wain = add(new THREE.Mesh(new THREE.BoxGeometry(W, 0.9, 0.03), std({ color: 0x2b3a5c, roughness: 0.6 }))); wain.position.set(0, 0.45, BACK + 0.015);
  const wainL = add(new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.9, D), std({ color: 0x2b3a5c, roughness: 0.6 }))); wainL.position.set(-W / 2 + 0.015, 0.45, BACK + D / 2);

  // 天井の照明（光る板）
  for (const x of [-2, 1.2]) for (const z of [-1.6, 0.8]) {
    const p = add(new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.5), new THREE.MeshBasicMaterial({ color: 0xfff6e8 }))); p.rotation.x = Math.PI / 2; p.position.set(x, H - 0.01, z);
  }

  // ホワイトボード（奥の壁、左寄り）
  const BW = 3.3, BH = 1.75, BX = -1.15, BY = 1.72;
  R.board = { w: BW, h: BH, x: BX, y: BY, z: BACK + 0.06 };
  const frame = add(new THREE.Mesh(new THREE.BoxGeometry(BW + 0.1, BH + 0.1, 0.05), std({ color: 0xb8bec8, metalness: 0.6, roughness: 0.35 })));
  frame.position.set(BX, BY, BACK + 0.03);
  const bc = document.createElement('canvas'); bc.width = 1320; bc.height = 700; R.boardCanvas = bc;
  const btex = new THREE.CanvasTexture(bc); btex.colorSpace = THREE.SRGBColorSpace; btex.anisotropy = 8;
  const surf = add(new THREE.Mesh(new THREE.PlaneGeometry(BW, BH), new THREE.MeshStandardMaterial({ map: btex, roughness: 0.25, metalness: 0, emissive: 0xffffff, emissiveMap: btex, emissiveIntensity: 0.05 })));
  surf.position.set(BX, BY, BACK + 0.06);
  const tray = add(new THREE.Mesh(new THREE.BoxGeometry(BW * 0.9, 0.04, 0.1), std({ color: 0xa8aeb8, metalness: 0.6, roughness: 0.4 }))); tray.position.set(BX, BY - BH / 2 - 0.06, BACK + 0.09);
  for (const [i, c] of [[0, 0x1b3a9a], [1, 0xc8283c], [2, 0x111111]]) {
    const mk = add(new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.13, 10), std({ color: c, roughness: 0.4 }))); mk.rotation.z = Math.PI / 2; mk.position.set(BX - 1.1 + i * 0.18, BY - BH / 2 - 0.03, BACK + 0.1);
  }
  // 板の中身（下書き）。中身は main 側の HTML が上に重なるので、ここは線と飾りだけ
  R.drawBoard = (info = {}) => {
    const g = bc.getContext('2d'), w = bc.width, h = bc.height;
    g.fillStyle = '#f7f8fa'; g.fillRect(0, 0, w, h);
    const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.55, 'rgba(255,255,255,.55)'); gr.addColorStop(0.6, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    // 消し残し
    g.strokeStyle = 'rgba(120,130,150,.12)'; g.lineWidth = 18; g.lineCap = 'round';
    g.beginPath(); g.moveTo(980, 520); g.bezierCurveTo(1060, 470, 1150, 560, 1240, 500); g.stroke();
    btex.needsUpdate = true;
  };
  R.drawBoard();

  // 窓（左の壁）。外はリンクの明かり
  const winTex = canvasTex(512, 320, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#0b1a44'); gr.addColorStop(0.55, '#2a4a8a'); gr.addColorStop(0.62, '#cfe6ff'); gr.addColorStop(1, '#9cc4f0');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(255,${200 + (i * 7) % 55},${150 + (i * 13) % 100},.8)`; g.beginPath(); g.arc((i * 97) % w, 40 + (i * 53) % 120, 2 + (i % 3), 0, 7); g.fill(); }
  });
  const win = add(new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.3), new THREE.MeshBasicMaterial({ map: winTex, toneMapped: false, color: 0xbbbbbb })));
  win.rotation.y = Math.PI / 2; win.position.set(-W / 2 + 0.02, 1.75, 0.6);
  for (const [w2, h2, y, z] of [[0.06, 1.42, 1.75, 0.6 - 1.13], [0.06, 1.42, 1.75, 0.6 + 1.13], [0.06, 2.32, 1.75 + 0.68, 0.6], [0.06, 2.32, 1.75 - 0.68, 0.6]]) {
    const f = add(new THREE.Mesh(new THREE.BoxGeometry(0.06, h2 > 2 ? 0.06 : h2, h2 > 2 ? h2 : 0.06), std({ color: 0xeeeeee }))); f.position.set(-W / 2 + 0.03, y, z);
  }

  // 棚とトロフィー（奥の壁、右寄り）
  const shelfMat = std({ color: 0x6b4a32, roughness: 0.6 });
  for (const y of [1.25, 1.85]) { const s = add(new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.04, 0.3), shelfMat)); s.position.set(1.85, y, BACK + 0.15); }
  const gold = std({ color: 0xd9a93a, metalness: 0.9, roughness: 0.25 }), silver = std({ color: 0xc8ccd4, metalness: 0.9, roughness: 0.25 });
  [[1.35, 1.27, gold, 0.28], [1.75, 1.27, silver, 0.22], [2.2, 1.27, gold, 0.2], [1.5, 1.87, silver, 0.2], [2.05, 1.87, gold, 0.26]].forEach(([x, y, m, hh]) => {
    const cup = add(new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.035, hh * 0.55, 16), m)); cup.position.set(x, y + 0.04 + hh * 0.45, BACK + 0.15); cup.castShadow = true;
    const base = add(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.06, 0.1), std({ color: 0x222222 }))); base.position.set(x, y + 0.05, BACK + 0.15);
    const stem = add(new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.02, hh * 0.25, 8), m)); stem.position.set(x, y + 0.08 + hh * 0.12, BACK + 0.15);
  });
  // ポスター（棚の上）。架空の大会
  const poster = canvasTex(400, 560, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#14307a'); gr.addColorStop(1, '#e0457d'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,.9)'; g.font = '900 64px sans-serif'; g.textAlign = 'center'; g.fillText('2026', w / 2, 120);
    g.font = '800 34px sans-serif'; g.fillText('PAIR ON ICE', w / 2, 175);
    g.strokeStyle = '#fff'; g.lineWidth = 6; g.beginPath(); g.ellipse(w / 2, 360, 120, 60, 0, 0, 7); g.stroke();
    g.fillStyle = '#f5c242'; g.beginPath(); g.arc(w / 2 - 30, 330, 16, 0, 7); g.arc(w / 2 + 34, 345, 14, 0, 7); g.fill();
  });
  const pst = add(new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.86), std({ map: poster, roughness: 0.5 }))); pst.position.set(1.85, 2.45, BACK + 0.01);

  // 机といす（ボードの前、左手前）
  const desk = add(new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.05, 0.8), std({ color: 0xece6dc, roughness: 0.4 }))); desk.position.set(-1.6, 0.74, -0.9); desk.castShadow = true;
  for (const [x, z] of [[-0.85, -0.38], [0.85, -0.38], [-0.85, 0.38], [0.85, 0.38]]) { const l = add(new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.72, 8), silver)); l.position.set(-1.6 + x, 0.36, -0.9 + z); }
  const clip = add(new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.01, 0.4), std({ color: 0xffffff }))); clip.position.set(-1.9, 0.77, -0.85); clip.rotation.y = 0.2;
  const cupM = add(new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.04, 0.1, 14), std({ color: 0x1b3a9a }))); cupM.position.set(-1.1, 0.82, -1.0);
  // 植物（右奥）
  const pot = add(new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.14, 0.35, 16), std({ color: 0xe9e2d6 }))); pot.position.set(3.3, 0.175, BACK + 0.5);
  const leafM = std({ color: 0x3f7a4a, roughness: 0.7 });
  for (let i = 0; i < 9; i++) { const lf = add(new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), leafM)); const a = i * 2.4; lf.scale.set(0.6, 1.3, 0.35); lf.position.set(3.3 + Math.cos(a) * 0.15, 0.6 + (i % 3) * 0.22, BACK + 0.5 + Math.sin(a) * 0.15); lf.rotation.set(Math.sin(a) * 0.5, a, Math.cos(a) * 0.4); }

  // 照明（作戦室だけ）
  const amb = new THREE.HemisphereLight(0xfff4e6, 0x6a5a50, 1.1); R.group.add(amb);
  const key = new THREE.DirectionalLight(0xfff2e0, 1.2); key.position.set(1.5, 3.0, 3.5); key.target.position.set(0, 1, -1); R.group.add(key, key.target);
  const fill = new THREE.PointLight(0xbcd4ff, 6, 9, 2); fill.position.set(-3.2, 2.0, 0.8); R.group.add(fill);
  R.lights = [amb, key, fill];

  // カメラと人の位置
  R.cam = { pos: new THREE.Vector3(0.35, 1.74, 3.9), look: new THREE.Vector3(-0.05, 1.64, 0), fov: 40 };
  R.coach = { x: 0.88, z: 1.75, yaw: -22 };
  return R;
}

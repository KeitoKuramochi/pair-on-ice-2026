// youcam.js - 顔写真を「整える」モジュール
//
// 今は MOCK（キャンバスだけで完結する簡易補正）。実際の YouCam API を使うときは、
// ブラウザのコンソールか別の <script> で window.YOUCAM_KEY = '...' を入れるだけで
// 下の enhanceWithYouCam() が使われる。キーをこのファイルに書かないこと。

export function isRealYouCam() { return !!window.YOUCAM_KEY; }

export async function enhanceFace(canvas) {
  if (window.YOUCAM_KEY) {
    try { return await enhanceWithYouCam(canvas, window.YOUCAM_KEY); }
    catch (e) { console.warn('[youcam] API 失敗。簡易補正に切り替え:', e); }
  }
  return mockEnhance(canvas);
}

/* ---------------- MOCK: 肌なめらか + 明るさ/コントラスト + 少しあたたかい色 ---------------- */
function mockEnhance(src) {
  const w = src.width, h = src.height;
  const out = document.createElement('canvas');
  out.width = w; out.height = h;
  const ctx = out.getContext('2d');
  ctx.drawImage(src, 0, 0);

  // 1) ぼかし層（縮小→拡大でどのブラウザでも同じ結果）
  const small = document.createElement('canvas');
  const k = 0.16;
  small.width = Math.max(8, Math.round(w * k)); small.height = Math.max(8, Math.round(h * k));
  const sctx = small.getContext('2d');
  sctx.imageSmoothingQuality = 'high';
  sctx.drawImage(src, 0, 0, small.width, small.height);
  ctx.save();
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.globalAlpha = 0.55;                       // 元画像と混ぜて質感は残す
  ctx.drawImage(small, 0, 0, w, h);
  ctx.restore();

  // 2) 明るさ・コントラスト・彩度（ctx.filter が使えるブラウザのみ）
  if ('filter' in ctx) {
    const tmp = document.createElement('canvas'); tmp.width = w; tmp.height = h;
    tmp.getContext('2d').drawImage(out, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.filter = 'brightness(1.07) contrast(1.05) saturate(1.08)';
    ctx.drawImage(tmp, 0, 0);
    ctx.filter = 'none';
  }

  // 3) あたたかいトーン
  ctx.save();
  ctx.globalCompositeOperation = 'soft-light';
  ctx.fillStyle = 'rgba(255,196,160,0.28)';
  ctx.fillRect(0, 0, w, h);
  ctx.restore();

  // 4) ほんのりハイライト
  const g = ctx.createRadialGradient(w * 0.5, h * 0.38, w * 0.05, w * 0.5, h * 0.45, w * 0.7);
  g.addColorStop(0, 'rgba(255,255,255,0.12)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  return out;
}

/* ---------------- 本物の YouCam REST フロー（window.YOUCAM_KEY があるときだけ） ----------------
   1) POST /s2s/v2.0/file        → アップロード先 URL と file_id を受け取る
   2) PUT  <upload url>          → 画像本体を送る
   3) POST /s2s/v2.0/task/<name> → 加工タスクを作る（task_id）
   4) GET  /s2s/v2.0/task/<name>/<task_id> をポーリング → 結果画像 URL
   ※ TASK_NAME と本文の形は公式ドキュメントで要確認（ここは骨組み）。 */
const BASE = 'https://yce-api-01.makeupar.com/s2s/v2.0';
const TASK_NAME = 'skin-smooth'; // TODO: 公式の正しいタスク名に合わせる

async function enhanceWithYouCam(canvas, key) {
  const auth = { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };
  const blob = await new Promise(r => canvas.toBlob(r, 'image/jpeg', 0.92));

  const up = await (await fetch(`${BASE}/file`, {
    method: 'POST', headers: auth,
    body: JSON.stringify({ files: [{ content_type: 'image/jpeg', file_name: 'face.jpg', file_size: blob.size }] }),
  })).json();
  const f = up?.data?.files?.[0];
  if (!f) throw new Error('file API の応答が想定外');
  const req = f.requests?.[0];
  await fetch(req.url, { method: req.method || 'PUT', headers: req.headers || { 'Content-Type': 'image/jpeg' }, body: blob });

  const task = await (await fetch(`${BASE}/task/${TASK_NAME}`, {
    method: 'POST', headers: auth,
    body: JSON.stringify({ src_file_id: f.file_id, dst_actions: ['smooth'] }),
  })).json();
  const id = task?.data?.task_id;
  if (!id) throw new Error('task_id が取れない');

  for (let i = 0; i < 30; i++) {
    await new Promise(r => setTimeout(r, 1000));
    const st = await (await fetch(`${BASE}/task/${TASK_NAME}/${id}`, { headers: auth })).json();
    const s = st?.data?.task_status;
    if (s === 'success') {
      const url = st.data.results?.url || st.data.results?.[0]?.url;
      const img = await loadImage(url);
      const out = document.createElement('canvas'); out.width = canvas.width; out.height = canvas.height;
      out.getContext('2d').drawImage(img, 0, 0, out.width, out.height);
      return out;
    }
    if (s === 'error' || s === 'failed') throw new Error('YouCam タスク失敗');
  }
  throw new Error('YouCam タイムアウト');
}

function loadImage(url) {
  return new Promise((res, rej) => {
    const im = new Image(); im.crossOrigin = 'anonymous';
    im.onload = () => res(im); im.onerror = rej; im.src = url;
  });
}

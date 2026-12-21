// server.mjs - 依存なしの Node サーバー。demo/ を静的配信し、/api/* で Adaption と YouCam を中継する。
//   node server.mjs        → http://localhost:8770/
// 学習した A をこの PC で動かしているとき（python model/serve.py）は、質問タイムとコーチを A に聞く（LOCAL_MODEL_URL、既定 http://127.0.0.1:8771）。
// 環境変数: ADAPTION_API_KEY / ADAPTION_MODEL（学習モデル。実況・採点・解説・助言）/ ADAPTION_BASE_MODEL（質問タイム用）
//           ADAPTION_BASE_URL（既定 https://api.prod.adaptionlabs.ai）/ YOUCAM_API_KEY / PORT / HOST
// 鍵はログにも応答にも出さない。鍵がなければ該当 API は 503 を返し、ブラウザ側はルールベースに落ちる。
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 8770);
const HOST = process.env.HOST || '127.0.0.1';
const ADAPTION_BASE = (process.env.ADAPTION_BASE_URL || 'https://api.prod.adaptionlabs.ai').replace(/\/$/, '');
const YOUCAM_BASE = 'https://yce-api-01.makeupar.com';
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.glb': 'model/gltf-binary', '.wasm': 'application/wasm' };

const LOCAL = (process.env.LOCAL_MODEL_URL || 'http://127.0.0.1:8771').replace(/\/$/, '');
let localUp = null;   // 最後に確かめた結果（{device} か null）
// ---------- VOICEVOX（この PC で動いていれば、実況とコーチの声に使う）----------
// 実況：玄野武宏（ノーマル）、コーチ：白上虎太郎（ふつう）。クレジット表記「VOICEVOX:玄野武宏」「VOICEVOX:白上虎太郎」
const VV = (process.env.VOICEVOX_URL || 'http://127.0.0.1:50021').replace(/\/$/, '');
const VV_VOICE = { live: { id: 11, speed: 1.2 }, coach: { id: 12, speed: 1.15 } };
let vvUp = false;
async function checkVV() {
  try { const r = await fetch(VV + '/version', { signal: AbortSignal.timeout(1200) }); vvUp = r.ok; } catch { vvUp = false; }
  return vvUp;
}
const vvCache = new Map();
async function tts(text, who) {
  const v = VV_VOICE[who] || VV_VOICE.live, key = who + '|' + text;
  if (vvCache.has(key)) return vvCache.get(key);
  const q = await fetch(`${VV}/audio_query?speaker=${v.id}&text=${encodeURIComponent(text)}`, { method: 'POST', signal: AbortSignal.timeout(8000) });
  if (!q.ok) throw new Error('audio_query ' + q.status);
  const query = await q.json(); query.speedScale = v.speed; query.prePhonemeLength = 0.05; query.postPhonemeLength = 0.1;
  const w = await fetch(`${VV}/synthesis?speaker=${v.id}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(query), signal: AbortSignal.timeout(15000) });
  if (!w.ok) throw new Error('synthesis ' + w.status);
  const buf = Buffer.from(await w.arrayBuffer());
  if (vvCache.size > 300) vvCache.delete(vvCache.keys().next().value);
  vvCache.set(key, buf); return buf;
}

async function checkLocal() {
  try { const r = await fetch(`${LOCAL}/health`, { signal: AbortSignal.timeout(1500) }); localUp = r.ok ? await r.json() : null; } catch { localUp = null; }
  return localUp;
}
async function local(kind, prompt) {
  const r = await fetch(`${LOCAL}/generate`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kind, prompt }), signal: AbortSignal.timeout(60000) });
  if (!r.ok) throw new Error(`local ${r.status}`);
  return (await r.json()).text || '';
}
async function localSafe(kind, prompt) {   // A が止まっていたら null（次からは確かめ直す）
  try { return await local(kind, prompt); } catch { localUp = null; return null; }
}

const json = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(obj)); };
async function readBody(req, limit) {
  const chunks = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > limit) throw Object.assign(new Error('too large'), { code: 413 }); chunks.push(c); }
  return Buffer.concat(chunks);
}
const str = (x, max) => (typeof x === 'string' ? x.slice(0, max) : '');

// ---------- Adaption（Responses 形式: POST {base}/api/v1/responses、Authorization: Bearer）----------
async function adaption({ model, instructions, input, maxTokens = 400, temperature = 0.7 }) {
  const r = await fetch(`${ADAPTION_BASE}/api/v1/responses`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.ADAPTION_API_KEY}` },
    body: JSON.stringify({ model, ...(instructions ? { instructions } : {}), input, max_output_tokens: maxTokens, temperature }),
    signal: AbortSignal.timeout(30000),
  });
  if (!r.ok) throw new Error(`adaption ${r.status}`);
  const j = await r.json();
  if (typeof j.output_text === 'string') return j.output_text.trim();
  const parts = (j.output || []).filter((o) => o.role === 'assistant').flatMap((o) => o.content || []).filter((c) => c.type === 'output_text');
  return parts.map((p) => p.text).join('').trim();
}
const need = (res, ...envs) => {
  const miss = envs.filter((k) => !process.env[k]);
  if (miss.length) { json(res, 503, { error: 'not configured', missing: miss }); return false; }
  return true;
};

const ASK_RULES = 'あなたはフィギュアスケート（ペア）の採点としくみを、初心者に日本語でやさしく教える先生です。' +
  '与えられた「いま見ている技」と「採点表」だけを根拠に、3〜4 文で答えます。実在の選手・解説者・コーチの名前は出さない。' +
  '練習方法の指導はせず、見方と採点の理由を説明する。分からないことは分からないと言う。';

const JUDGE_INSTR = 'ペアのショートプログラムの 1 要素の採点係です。出力は 1 行目「出来栄え: +N」（N は -5〜+5 の整数）、2 行目「理由: …」（1 文）の形だけ。';
const JUDGE_INSTR_LIVE = 'ペアのフィギュアスケートの実況です。与えられた場面を、実況の口調で 1 行（40 字程度）だけ話してください。';

async function handleApi(req, res, route) {
  const body = JSON.parse((await readBody(req, 64 * 1024)).toString('utf8') || '{}');
  if (route === 'status') {
    const l = await checkLocal();
    return json(res, 200, { local: !!l, device: l?.device || null, voicevox: await checkVV(), adaption: !!process.env.ADAPTION_API_KEY });
  }
  if (route === 'coach') {
    // 【コーチ】リプレイ の形（ゲームが作る）をそのまま A に渡す
    if (!localUp && !(await checkLocal())) return json(res, 503, { error: 'local model not running' });
    const text = await localSafe('coach', str(body.prompt, 600));
    return text ? json(res, 200, { text, source: 'local' }) : json(res, 503, { error: 'local model failed' });
  }
  if (route === 'liveone') {
    // 演技中の実況 1 行。ゲームが作った【実況】の形をそのまま A に渡す
    if (!localUp && !(await checkLocal())) return json(res, 503, { error: 'local model not running' });
    const text = await localSafe('live', str(body.prompt, 600));
    return text ? json(res, 200, { text, source: 'local' }) : json(res, 503, { error: 'local model failed' });
  }
  if (route === 'ask' && (localUp || await checkLocal())) {
    // 学習データと同じ形「【コーチ】質問／…」で A に聞く
    const text = await localSafe('ask', '【コーチ】質問／' + str(body.question, 300));
    if (text) return json(res, 200, { text, source: 'local' });
  }
  if (route === 'ask') {
    if (!need(res, 'ADAPTION_API_KEY', 'ADAPTION_BASE_MODEL')) return;
    const text = await adaption({ model: process.env.ADAPTION_BASE_MODEL, instructions: ASK_RULES + '\n' + str(body.context, 3000), input: str(body.question, 400), maxTokens: 500 });
    return json(res, 200, { text });
  }
  if (['pcs', 'commentary', 'advice'].includes(route)) {
    if (!need(res, 'ADAPTION_API_KEY', 'ADAPTION_MODEL')) return;
    const text = await adaption({ model: process.env.ADAPTION_MODEL, input: str(body.prompt, 1500), maxTokens: route === 'pcs' ? 500 : 600, temperature: 0.4 });
    return json(res, 200, { text });
  }
  if (route === 'judge') {
    // 学習前/後の比較用。which='tuned'（ADAPTION_MODEL・学習データと同じ prompt のまま）か 'base'（ADAPTION_BASE_MODEL・形式の指示だけ添える）
    const which = body.which === 'base' ? 'base' : 'tuned';
    const model = which === 'base' ? process.env.ADAPTION_BASE_MODEL : process.env.ADAPTION_MODEL;
    if (!need(res, 'ADAPTION_API_KEY', which === 'base' ? 'ADAPTION_BASE_MODEL' : 'ADAPTION_MODEL')) return;
    const live = body.kind === 'live';
    const text = await adaption({ model, input: str(body.prompt, 800), maxTokens: live ? 120 : 300, temperature: 0.2,
      instructions: which === 'base' ? (live ? JUDGE_INSTR_LIVE : JUDGE_INSTR) : undefined });
    return json(res, 200, { text: live ? text.split('\n')[0] : text, which });
  }
  if (route === 'live') {
    if (!need(res, 'ADAPTION_API_KEY', 'ADAPTION_MODEL')) return;
    const prompts = (Array.isArray(body.prompts) ? body.prompts : []).slice(0, 48).map((p) => str(p, 600));
    const lines = new Array(prompts.length).fill('');
    let next = 0;
    await Promise.all(Array.from({ length: 6 }, async () => {
      while (next < prompts.length) {
        const i = next++;
        try { lines[i] = (await adaption({ model: process.env.ADAPTION_MODEL, input: prompts[i], maxTokens: 120, temperature: 0.8 })).split('\n')[0]; } catch { lines[i] = ''; }
      }
    }));
    return json(res, 200, { lines });
  }
  json(res, 404, { error: 'unknown api' });
}

// ---------- YouCam: AI Photo Enhance（scale=1：解像度は変えず、顔まわりの画質だけを整える軽い補正）----------
// 単位: 1 回 2 units 消費。入力 jpg/png、長辺 4096 以下、10MB 未満（ブラウザ側で長辺 1024 に縮小して送る）。
async function youcam(buf, contentType) {
  const auth = { Authorization: `Bearer ${process.env.YOUCAM_API_KEY}` };
  const jh = { ...auth, 'Content-Type': 'application/json' };
  let r = await fetch(`${YOUCAM_BASE}/s2s/v2.0/file`, { method: 'POST', headers: jh,
    body: JSON.stringify({ files: [{ content_type: contentType, file_name: 'face.jpg', file_size: buf.length }] }) });
  if (!r.ok) throw new Error(`youcam file ${r.status}`);
  const f = (await r.json()).data.files[0];
  const up = f.requests[0];
  const upHeaders = { 'Content-Type': contentType };
  r = await fetch(up.url, { method: up.method || 'PUT', headers: upHeaders, body: buf });
  if (!r.ok) throw new Error(`youcam upload ${r.status}`);
  r = await fetch(`${YOUCAM_BASE}/s2s/v2.0/task/enhance`, { method: 'POST', headers: jh, body: JSON.stringify({ src_file_id: f.file_id, scale: 1 }) });
  if (!r.ok) throw new Error(`youcam task ${r.status}`);
  const taskId = (await r.json()).data.task_id;
  for (let i = 0; i < 40; i++) {
    await new Promise((ok) => setTimeout(ok, 1500));
    r = await fetch(`${YOUCAM_BASE}/s2s/v2.0/task/enhance/${encodeURIComponent(taskId)}`, { headers: auth });
    if (!r.ok) throw new Error(`youcam poll ${r.status}`);
    const d = (await r.json()).data;
    if (d.task_status === 'success') {
      const img = await fetch(d.results.url);
      if (!img.ok) throw new Error('youcam result');
      return { buf: Buffer.from(await img.arrayBuffer()), type: img.headers.get('content-type') || 'image/jpeg' };
    }
    if (d.task_status === 'error') throw new Error(`youcam error ${d.error || ''}`);
  }
  throw new Error('youcam timeout');
}

async function serveStatic(req, res) {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  const file = path.resolve(ROOT, '.' + p);
  if (file !== ROOT && !file.startsWith(ROOT + path.sep)) return json(res, 403, { error: 'forbidden' });
  try {
    const data = await fs.readFile(file);
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  } catch { json(res, 404, { error: 'not found' }); }
}

http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, 'http://x');
    if (u.pathname.startsWith('/api/')) {
      if (req.method !== 'POST') return json(res, 405, { error: 'POST only' });
      const route = u.pathname.slice(5);
      if (route === 'tts') {
        const body = JSON.parse((await readBody(req, 16 * 1024)).toString('utf8') || '{}');
        const text = String(body.text || '').slice(0, 160).trim();
        if (!text) return json(res, 400, { error: 'no text' });
        if (!vvUp && !(await checkVV())) return json(res, 503, { error: 'voicevox not running' });
        try { const buf = await tts(text, body.who === 'coach' ? 'coach' : 'live'); res.writeHead(200, { 'Content-Type': 'audio/wav' }); return res.end(buf); }
        catch (e) { vvUp = false; return json(res, 503, { error: 'voicevox failed' }); }
      }
      if (route === 'youcam') {
        if (!need(res, 'YOUCAM_API_KEY')) return;
        const type = (req.headers['content-type'] || '').startsWith('image/png') ? 'image/png' : 'image/jpeg';
        const out = await youcam(await readBody(req, 9 * 1024 * 1024), type);
        res.writeHead(200, { 'Content-Type': out.type }); return res.end(out.buf);
      }
      return await handleApi(req, res, route);
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { error: 'method' });
    await serveStatic(req, res);
  } catch (e) {
    // 鍵や外部の応答本文は出さず、短い理由だけ記録
    console.error('[server]', req.url, e.code || '', String(e.message).slice(0, 80));
    if (!res.headersSent) json(res, e.code === 413 ? 413 : 502, { error: 'upstream failed' });
  }
}).listen(PORT, HOST, async () => {
  const l = await checkLocal();
  console.log(`http://${HOST}:${PORT}/  (学習した A: ${l ? 'つながった（' + l.device + '）' : 'なし → 前もって作った答えで動く'}  ADAPTION:${process.env.ADAPTION_API_KEY ? 'key' : 'no key'} YOUCAM:${process.env.YOUCAM_API_KEY ? 'key' : 'no key'})`);
});

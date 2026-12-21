// ai.js - Adaption / YouCam への窓口（ブラウザ側）。
// 鍵はブラウザに出さない。server.mjs（node server.mjs）が /api/* を中継し、
// 鍵なし・サーバーなし・失敗のときは、すべて game.js のルールベースに落ちる（画面は止まらない）。
import * as G from './game.js';
import { ELEMENTS } from './data.js';
import { enhanceFace as mockEnhanceFace } from './youcam.js';
import { judgePanel, compareModels } from './lab/lab.js';

const TIMEOUT_MS = { ask: 15000, pcs: 8000, commentary: 10000, advice: 8000, live: 20000, judge: 12000, youcam: 60000 };

async function api(path, body, { raw = false, timeout = 10000 } = {}) {
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), timeout);
    const res = await fetch(path, {
      method: 'POST', signal: ctl.signal,
      headers: { 'Content-Type': raw ? body.type || 'application/octet-stream' : 'application/json' },
      body: raw ? body : JSON.stringify(body),
    });
    clearTimeout(t);
    if (!res.ok) return null;                 // 503（鍵なし）や 404（python http.server）は落とす
    return raw ? await res.blob() : await res.json();
  } catch (e) { return null; }
}

// 実際にモデルを使えているかの目安（画面のバッジ用）。最後に成功した経路を持つ
export const status = { ask: 'rule', pcs: 'rule', commentary: 'rule', advice: 'rule', live: 'rule', judge: 'rule', youcam: 'mock' };   // live は 'modelA'（事前生成の A）も

// ---------- 質問タイム ----------
// context = { el, row, result, scores }（いま見ている技と採点表。どれも省略可）
function contextText(c = {}) {
  const parts = [];
  if (c.el) parts.push(`いま見ている技: ${c.el.id}（${c.el.name}）／種類: ${c.el.type}／基礎点 ${c.el.bv}／説明: ${c.el.desc}`);
  if (c.row) parts.push(`この技の結果: 出来栄え ${c.row.goe}／出来栄え点 ${c.row.goeScore}／得点 ${c.row.total}／転倒 ${c.row.fall ? 'あり' : 'なし'}`);
  if (c.scores) {
    const s = c.scores;
    parts.push(`採点表: 技術点 ${s.tes}／演技構成点 ${s.pcs.total}（スケーティング技術 ${s.pcs.ss}・構成 ${s.pcs.co}・表現 ${s.pcs.pr}）／減点 ${s.deductions}／合計 ${s.total}`);
    parts.push('各技: ' + s.rows.map((r) => `${r.id} 出来栄え${r.goe}`).join('、'));
  }
  return parts.join('\n');
}

function ruleAnswer(q, c = {}) {
  const el = c.el;
  if (!el) return 'まず気になる技を選んでください。技ごとに、基礎点・出来栄え・「ここを見る」のポイントを説明できます。';
  const q1 = String(q || '');
  if (/減点|なぜ|どうして|低い|下が/.test(q1) && c.row) return G.explainRow(c.row, el, c.result);
  if (/成功|どうしたら|コツ|うまく|決め/.test(q1)) return `${el.name}を成功させるポイントは、${el.tips}。見るべき点は次の 3 つです。` + G.watchPoints(el).map((t, i) => `(${i + 1}) ${t}`).join(' ');
  if (/点|基礎/.test(q1) && c.row) return G.explainRow(c.row, el, c.result);
  return `${el.name}は、${el.desc}。基礎点は ${el.bv.toFixed(2)} です。ここを見ると分かりやすいです：` + G.watchPoints(el).map((t, i) => `(${i + 1}) ${t}`).join(' ');
}

export async function askQuestion(question, context) {
  let q = String(question).slice(0, 400);
  // A は質問の文だけを見るので、「この技」は技の名前に置きかえる
  if (context?.el) q = q.replace(/(この|いまの|今の)(技|ジャンプ|リフト|要素)/g, context.el.name);
  const j = await api('/api/ask', { question: q, context: contextText(context) }, { timeout: runtime.local ? 60000 : TIMEOUT_MS.ask });
  if (j && j.text) { status.ask = j.source === 'local' ? 'modelA' : 'adaption'; return j.text; }
  status.ask = 'rule';
  return ruleAnswer(question, context);
}

// ---------- 演技構成点 ----------
// → { ss, co, pr, reasons:{ss,co,pr}, source:'adaption'|'rule' }
export async function scorePCS(log) {
  const j = await api('/api/pcs', { prompt: G.pcsPrompt(log) }, { timeout: TIMEOUT_MS.pcs });
  const p = j && G.parsePCSCompletion(j.text);
  if (p) {
    const base = G.computeScores(log), rule = G.explainPCS(base.pcs, log);
    status.pcs = 'adaption';
    return { ss: p.ss, co: p.co, pr: p.pr, reasons: { ss: p.reasons.ss || rule.ss, co: p.reasons.co || rule.co, pr: p.reasons.pr || rule.pr }, source: 'adaption' };
  }
  status.pcs = 'rule';
  const base = G.computeScores(log);
  return { ss: base.pcs.ss, co: base.pcs.co, pr: base.pcs.pr, reasons: G.explainPCS(base.pcs, log), source: 'rule' };
}

// ---------- 解説（総合）----------
export async function commentaryFor(scores, log) {
  const j = await api('/api/commentary', { prompt: G.commentaryPrompt(scores, log) }, { timeout: TIMEOUT_MS.commentary });
  if (j && j.text) {
    const lines = j.text.split(/(?<=[。！？])/).map((s) => s.trim()).filter(Boolean);
    if (lines.length >= 2) { status.commentary = 'adaption'; return lines.slice(0, 6); }
  }
  status.commentary = 'rule';
  return G.commentary(scores, log);
}

// ---------- 演技構成点のアドバイス ----------
export async function advicePCS(scores, log) {
  const j = await api('/api/advice', { prompt: G.advicePrompt(log) }, { timeout: TIMEOUT_MS.advice });
  const a = j && G.parseAdviceCompletion(j.text);
  if (a) { status.advice = 'adaption'; return a.slice(0, 4); }
  status.advice = 'rule';
  return G.adviceForPCS(scores, log);
}

// ---------- 実況 ----------
// 事前生成の代わりに常に使える、遅延ゼロの結果（ルールベース）。
// PRECOMPUTED_LIVE[elementId][kind] = 実況 1 行の配列（3 種類ずつ）。
export const PRECOMPUTED_LIVE = {};
for (const el of ELEMENTS) {
  PRECOMPUTED_LIVE[el.id] = {};
  for (const kind of Object.keys(G.KIND_RESULT)) {
    PRECOMPUTED_LIVE[el.id][kind] = [0, 1, 2].map((v) => G.liveCall(el, G.KIND_RESULT[kind], { index: 1, total: 7, stamina: 100, combo: 0, variant: v }));
  }
}

function programEls(program) {
  return program.map((p) => (typeof p === 'string' ? ELEMENTS.find((e) => e.id === p) : p)).filter(Boolean);
}
// ---------- 学習したモデル A の答え（Mac で事前に生成した demo/model_A_lines.json）----------
// サーバーも鍵もなしで、学習した A の実況とコーチ（関西弁）が出る。ファイルがなければルールベース。
// 形: { live: {elId: {kind: [1〜7 番目の行]}}, coach: {elId: {kind: {grade: 行}}} }
export let modelA = null;
export const modelAReady = fetch(new URL('./model_A_lines.json', import.meta.url))
  .then((r) => (r.ok ? r.json() : null)).then((j) => { modelA = j; return j; }).catch(() => null);

// この PC で学習した A が動いているか（python model/serve.py ＋ node server.mjs）。動いていれば質問とコーチをその場で A に聞く
export const runtime = { local: false, device: null, voicevox: false };
export const runtimeReady = api('/api/status', {}, { timeout: 2500 }).then((j) => {
  if (j && j.local) { runtime.local = true; runtime.device = j.device; }
  if (j && j.voicevox) runtime.voicevox = true;
  return runtime;
});

// 学習データ（dataset_v4）と同じ形のコーチの問い
const KIND_COACH = { perfect: '成功（加点大）', good: '成功', wobble: '乱れ', fall: '転倒' };
export function coachPrompt(el, result, grade = 'good') {
  const st = Math.round(Math.min(100, (result.staminaAfter ?? 100) + el.stamina * (result.fall ? 1.3 : 1)));
  const goe = Math.round(result.goe ?? 0);
  return `【コーチ】リプレイ／要素: ${el.id}（${el.name}）／結果: ${KIND_COACH[G.liveKind(result)]}／出来栄え: ${goe >= 0 ? '+' : ''}${goe}／タイミング: ${G.GRADE_JA[grade] || G.GRADE_JA.good}／スタミナ: ${st}`;
}
// その場で A に聞くコーチ（この PC で動いているときだけ）。だめなら null
export async function coachLive(el, result, grade = 'good') {
  if (!runtime.local) return null;
  const j = await api('/api/coach', { prompt: coachPrompt(el, result, grade) }, { timeout: 60000 });
  return j && j.text && j.text.length >= 8 ? j.text : null;
}

// A のコーチの文をルールで直す: 結果（転倒・成功）と食い違う文、でっち上げの決まり・数字の文を外し、
// 冒頭の結果の一言はルールで書く。残りが空ならルールの助言で埋める
const COACH_TIP = {
  fall: 'リズムを落ち着けて、入りのタイミングを合わせていこか。',
  wobble: '最後の姿勢をもう少しこらえたら、点が伸びるで。',
  good: 'この調子で、入りと出をもっときれいに見せていこ。',
  perfect: 'この感じを忘れんように、次もいこか。',
};
export function fixCoach(text, el, result, grade = 'good') {
  const goe = Math.round(result.goe ?? 0);
  const kind = result.fall ? 'fall' : goe < 0 ? 'wobble' : goe >= 3 ? 'perfect' : 'good', bad = kind === 'fall' || kind === 'wobble';
  const lands = /ジャンプ|トウ|ループ|サルコウ|アクセル|ルッツ|フリップ|ツイスト|スロー/.test(el.name);  // 着氷のある技
  const head = kind === 'fall' ? `${el.name}、転倒やったな。`
    : kind === 'wobble' ? `${el.name}、${lands ? '着氷が' : '少し'}乱れたな。`
    : kind === 'perfect' ? `${el.name}、ええ出来や！`
    : `${el.name}、成功や。`;
  const NM = '\u0001';   // 技の名前の中の空白で切らないように、いったん記号にしておく
  const parts = String(text || '').split(el.name).join(NM).split(/(?<=[。！？!?])|\s+/).map(x => x && x.trim().split(NM).join(el.name)).filter(Boolean);
  const keep = [];
  for (let x of parts) {
    if (x.length < 6) continue;
    if (!/[。！？!?]$/.test(x)) { if (/[でやわなねんよみぞさ]$/.test(x)) x += '。'; else continue; }   // 途中で切れた文は外す
    const body = x.split(el.name).join('').split(el.id).join('');
    if (/着氷|転倒|転ん|こけ|成功|失敗|乱れ|決ま(った|りや)|おしい|惜しい|ナイス|完璧|満点/.test(body)) continue; // 結果の言いかえは冒頭に任せる（食い違いを防ぐ）
    if (bad && /ええ|いい|最高|すごい|見事/.test(body)) continue;                                  // 失敗のときのほめ言葉
    if (!lands && /着氷|跳/.test(body)) continue;
    if (/ボタン|画面|タップ/.test(body)) continue;                                                // ゲームの操作の話
    if (/[「『]/.test(body) && /決まり|ルール|規定|以上|まで|平均|最大/.test(body)) continue;      // でっち上げの決まり
    if (/[0-9０-９]/.test(body)) continue;                                                        // 点・数字はルールの画面に任せる
    if (keep.includes(x)) continue;
    keep.push(x); if (keep.join('').length > 60) break;
  }
  if (!keep.length) keep.push(COACH_TIP[kind] || COACH_TIP.good);
  return head + ' ' + keep.slice(0, 2).join(' ');
}

// 演技中の実況を、その場で A に 1 行作らせる（この PC で動いているときだけ）。だめなら null
export async function liveA(el, result, ctx = {}) {
  if (!runtime.local) return null;
  const j = await api('/api/liveone', { prompt: G.livePrompt(el, result, ctx) }, { timeout: 9000 });
  if (j && j.text && j.text.length >= 4) { status.live = 'local'; return j.text; }
  return null;
}

// 見直しの画面に出すコーチのひとこと（学習した A）。なければ null
export function coachLine(el, result, grade = 'good') {
  const c = modelA?.coach?.[el.id]?.[G.liveKind(result)];
  let line = (c && (c[grade] || c.good)) || null;
  if (!line) return null;
  // 事前生成の行は代表的な結果で作ってあるので、実際の結果と食い違う行は使わない（画面の点と矛盾させない）
  const goe = Math.round(result.goe ?? 0);
  if (!result.fall && /転/.test(line)) return null;
  if (goe >= 0 && /減点|マイナス/.test(line)) return null;
  // 出来栄えの数字は実際の値に書きかえる
  line = line.replace(/(出来栄え[はがも]?\s*)([+＋−\-]?\s*\d+(?:\.\d+)?)/g, (_, a) => a + (goe > 0 ? '+' : goe < 0 ? '−' : '') + Math.abs(goe));
  return line;
}

// 同期・遅延ゼロ。学習した A の実況（何番目かも合わせる）があればそれ、なければルールベース
export function liveLinesNow(program) {
  const els = programEls(program), out = {};
  let n = 0;
  els.forEach((el, i) => {
    out[el.id] = {};
    for (const kind of Object.keys(G.KIND_RESULT)) {
      const m = modelA?.live?.[el.id]?.[kind];
      const line = m && m[i === els.length - 1 ? m.length - 1 : Math.min(i, m.length - 2)];   // 最後の技は「最後の要素」の行
      if (line) { out[el.id][kind] = [line]; n++; continue; }
      out[el.id][kind] = [0, 1, 2].map((v) => G.liveCall(el, G.KIND_RESULT[kind], { index: i, total: els.length, stamina: 100, combo: 0, variant: v }));
    }
  });
  if (n) status.live = 'modelA';
  return out;
}

// 演技が始まる前に呼んで事前生成。→ { [elementId]: { perfect:[], good:[], wobble:[], fall:[] } }
// モデルの行が取れた分だけ先頭に足し、残りはルールベース。待たせず使うなら先に liveLinesNow を使う。
export async function liveLines(program) {
  const els = programEls(program), out = liveLinesNow(program);
  const jobs = [];
  els.forEach((el, i) => {
    for (const kind of Object.keys(G.KIND_RESULT)) {
      jobs.push({ id: el.id, kind, prompt: G.livePrompt(el, G.KIND_RESULT[kind], { index: i, total: els.length, stamina: 100, combo: 0 }) });
    }
  });
  const j = await api('/api/live', { prompts: jobs.map((x) => x.prompt) }, { timeout: TIMEOUT_MS.live });
  if (j && Array.isArray(j.lines)) {
    let n = 0;
    jobs.forEach((job, k) => {
      const line = j.lines[k];
      if (line && typeof line === 'string') { out[job.id][job.kind].unshift(line.trim()); n++; }
    });
    if (n) status.live = 'adaption';
  } else status.live = 'rule';
  return out;
}

// 実況の 1 行を選ぶ（lines = liveLines/liveLinesNow の結果）。なければ liveCall。
export function pickLive(lines, el, result, ctx = {}) {
  const arr = lines && lines[el.id] && lines[el.id][G.liveKind(result)];
  return arr && arr.length ? arr[(ctx.index || 0) % arr.length] : G.liveCall(el, result, ctx);
}

// ---------- 顔（YouCam AI Photo Enhance, scale=1）----------
function toCanvas(bitmap) {
  const c = document.createElement('canvas'); c.width = bitmap.width; c.height = bitmap.height;
  c.getContext('2d').drawImage(bitmap, 0, 0); return c;
}
export async function enhanceFace(canvas) {
  try {
    const maxSide = 1024, k = Math.min(1, maxSide / Math.max(canvas.width, canvas.height));
    const c = document.createElement('canvas'); c.width = Math.round(canvas.width * k); c.height = Math.round(canvas.height * k);
    c.getContext('2d').drawImage(canvas, 0, 0, c.width, c.height);
    const blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.92));
    const out = blob && await api('/api/youcam', blob, { raw: true, timeout: TIMEOUT_MS.youcam });
    if (out) { status.youcam = 'youcam'; return toCanvas(await createImageBitmap(out)); }
  } catch (e) { /* モックへ */ }
  status.youcam = 'mock';
  return mockEnhanceFace(canvas);
}

// ---------- AI ジャッジ席（S1）：学習モデルに出来栄えを出させ、9 人の審判の点にする ----------
// ex = { grade, stamina }（任意）。モデルが答えられない・範囲外・失敗のときはルール（judgePanel の既定）。
// → judgePanel() と同じ形（model:'tuned'|'rule'）
export async function judgeElement(el, result, ex = {}) {
  const j = await api('/api/judge', { prompt: G.judgePrompt(el, result, ex), which: 'tuned', kind: 'judge' }, { timeout: TIMEOUT_MS.judge });
  const p = j && G.parseJudgeCompletion(j.text);
  if (p && p.inRange) { status.judge = 'adaption'; return judgePanel(el, result, { goe: p.goe, model: 'tuned', reason: p.reason }); }
  status.judge = 'rule';
  return judgePanel(el, result);
}

// ---------- 学習前/後の比較（S2）：両方のモデルをその場で呼ぶ ----------
// 4 つとも取れたら sample:false・source:'adaption'。1 つでも取れなければ lab の見本/実測済み出力（compareModels、sample を正直に返す）
export async function compareLive(el, result, ex = {}) {
  const fallback = compareModels(el, result);
  const jp = G.judgePrompt(el, result, ex), lp = G.livePrompt(el, result, { index: ex.index ?? 0, total: ex.total ?? 7, stamina: ex.stamina ?? 100, combo: ex.combo ?? 0 });
  const [tj, bj, tl, bl] = await Promise.all([
    api('/api/judge', { prompt: jp, which: 'tuned', kind: 'judge' }, { timeout: TIMEOUT_MS.judge }),
    api('/api/judge', { prompt: jp, which: 'base', kind: 'judge' }, { timeout: TIMEOUT_MS.judge }),
    api('/api/judge', { prompt: lp, which: 'tuned', kind: 'live' }, { timeout: TIMEOUT_MS.judge }),
    api('/api/judge', { prompt: lp, which: 'base', kind: 'live' }, { timeout: TIMEOUT_MS.judge }),
  ]);
  const pt = tj && G.parseJudgeCompletion(tj.text), pb = bj && G.parseJudgeCompletion(bj.text);
  if (!(pt && pb && tl?.text && bl?.text)) return fallback;
  const mk = (p, line) => {
    const o = { goe: p.goe, line: line.trim(), judge: p.reason || '' };
    if (!Number.isInteger(o.goe) || o.goe < -5 || o.goe > 5) o.issues = ['範囲外']; else o.issues = [];
    return o;
  };
  return { base: mk(pb, bl.text), tuned: mk(pt, tl.text), truth: fallback.truth, sample: false, source: 'adaption' };
}

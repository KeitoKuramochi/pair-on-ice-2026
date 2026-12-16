// eval_models.mjs - 学習前（ベース）と学習後（tuned）を同じ 50 問で比べ、lab/model_outputs.json と lab/results.json を sample:false で書き換える。
//   ADAPTION_API_KEY=… ADAPTION_MODEL=… ADAPTION_BASE_MODEL=… node demo/lab/eval_models.mjs [--dry] [--leaderboard 0.72]
// 鍵は環境変数のみ（ログに出さない）。--dry は問題の作成だけ（API を呼ばず、問題数を表示）。
// 問題は dataset_v2/eval.csv の全行（160 問：本物の出来栄え 60・本物の構成点 20・知識 30・ゲームの出来栄え 25・構成点 15・実況 10）。学習データに入れていない。
import fs from 'node:fs';
import path from 'node:path';
import { HERE, DATASET_DIR, EVAL_SEED, EVAL_FILE, parseCsv } from './config.mjs';
import { ELEMENTS } from '../data.js';
import * as G from '../game.js';
import { checkIssues } from './lab.js';

const args = process.argv.slice(2), DRY = args.includes('--dry');
const lb = args.includes('--leaderboard') ? Number(args[args.indexOf('--leaderboard') + 1]) : null;
const KEY = process.env.ADAPTION_API_KEY, TUNED = process.env.ADAPTION_MODEL, BASE = process.env.ADAPTION_BASE_MODEL;
const URL_BASE = (process.env.ADAPTION_BASE_URL || 'https://api.prod.adaptionlabs.ai').replace(/\/$/, '');
if (!DRY && (!KEY || !TUNED || !BASE)) { console.log('鍵がありません（ADAPTION_API_KEY / ADAPTION_MODEL / ADAPTION_BASE_MODEL を環境変数で渡してください）。'); process.exit(0); }

function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
// 評価問題は dataset_v2/eval.csv の全行（学習に入れない。本物の採点は学習に使わない大会、知識は言い換えの取り置き、ゲーム用は学習に無い prompt）
const load = (f) => parseCsv(fs.readFileSync(path.join(DATASET_DIR, f), 'utf8')).slice(1).filter((r) => r.length >= 3 && r[0]);
const idOf = (p) => /要素:\s*([^（／]+)/.exec(p)?.[1]?.trim();
const items = [];
for (const [p, c, task, group] of load(EVAL_FILE)) {
  const base = { prompt: p, ref: c, group };
  if (task === 'judge' || task === 'real_goe') { const t = G.parseJudgeCompletion(c); if (t) items.push({ ...base, kind: task, id: idOf(p), truth: t.goe, el: ELEMENTS.find((e) => e.id === idOf(p)) }); }
  else if (task === 'pcs' || task === 'real_pcs') { const t = G.parsePCSCompletion(c); if (t) items.push({ ...base, kind: task, truth: t }); }
  else if (task === 'live') { const goe = Number(/出来栄え:\s*([+\-]?\d+)/.exec(p)?.[1]), el = ELEMENTS.find((e) => e.id === idOf(p)); if (el && Number.isFinite(goe)) items.push({ ...base, kind: 'live', id: el.id, truth: goe, el }); }
  else if (task === 'knowledge') items.push({ ...base, kind: 'qa', truth: /\[(K\d+)\]/.exec(c)?.[1] });
}
const nOf = (k) => items.filter((x) => x.kind === k).length;
console.log(`評価問題: ${items.length} 件（${EVAL_FILE}。ゲームの出来栄え ${nOf('judge')}／本物の出来栄え ${nOf('real_goe')}／構成点 ${nOf('pcs')}／本物の構成点 ${nOf('real_pcs')}／実況 ${nOf('live')}／知識 ${nOf('qa')}）、seed ${EVAL_SEED}`);
if (DRY) process.exit(0);

const JUDGE_INSTR = 'ペアのショートプログラムの 1 要素の採点係です。出力は 1 行目「出来栄え: +N」（N は -5〜+5 の整数）、2 行目「理由: …」（1 文）の形だけ。';
const REAL_INSTR = 'ペアの実際の大会の 1 要素の採点係です。出力は 1 行目「出来栄え: +N」（N は -5〜+5 の整数）、あとは根拠を短く。';
const QA_INSTR = 'ペアフィギュアスケートの採点・技の質問に、日本語で簡潔に答えてください。';
const LIVE_INSTR = 'ペアのフィギュアスケートの実況です。与えられた場面を、実況の口調で 1 行（40 字程度）だけ話してください。';
const PCS_INSTR = 'ペアのショートプログラムの演技構成点の採点係です。「演技構成点: スケーティング技術 x.xx／構成 x.xx／表現 x.xx（…）」の 1 行目と、各項目の理由（「スケーティング技術の理由：…」など）を出力してください。';
async function call(model, input, instructions, maxTokens) {
  for (let t = 0; t < 3; t++) {
    try {
      const r = await fetch(`${URL_BASE}/api/v1/responses`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${KEY}` },
        body: JSON.stringify({ model, ...(instructions ? { instructions } : {}), input, max_output_tokens: maxTokens, temperature: 0.2 }), signal: AbortSignal.timeout(60000) });
      if (!r.ok) throw new Error(`status ${r.status}`);
      const j = await r.json();
      if (typeof j.output_text === 'string') return j.output_text.trim();
      return (j.output || []).filter((o) => o.role === 'assistant').flatMap((o) => o.content || []).filter((c) => c.type === 'output_text').map((p) => p.text).join('').trim();
    } catch (e) { if (t === 2) return null; await new Promise((ok) => setTimeout(ok, 1500 * (t + 1))); }
  }
}
// ベースには形式の指示だけ添える（学習済みは学習時と同じ prompt のまま）
const instr = (k) => (k === 'judge' ? JUDGE_INSTR : k === 'real_goe' ? REAL_INSTR : k === 'pcs' || k === 'real_pcs' ? PCS_INSTR : k === 'qa' ? QA_INSTR : LIVE_INSTR);
const tokens = (k) => (k === 'live' ? 120 : k === 'pcs' || k === 'real_pcs' ? 500 : 300);
async function runAll(model, withInstr) {
  const res = new Array(items.length); let next = 0;
  await Promise.all(Array.from({ length: 4 }, async () => { while (next < items.length) { const i = next++; res[i] = await call(model, items[i].prompt, withInstr ? instr(items[i].kind) : undefined, tokens(items[i].kind)); } }));
  return res;
}
const [tOut, bOut] = [await runAll(TUNED, false), await runAll(BASE, true)];

// ---- 採点 ----
const bigram = (a, b) => { const g = (x) => { const s = new Set(); for (let i = 0; i < x.length - 1; i++) s.add(x.slice(i, i + 2)); return s; }, A = g(a), B = g(b); if (!A.size || !B.size) return 0; let n = 0; for (const x of A) if (B.has(x)) n++; return n / B.size; };   // 正解文の文字 2-gram のうち答えに含まれる割合
const score = (out) => items.map((it, i) => {
  const t = out[i];
  if (it.kind === 'judge' || it.kind === 'real_goe') { const p = G.parseJudgeCompletion(t); return { ok: !!p && p.inRange, err: p ? Math.abs(Math.max(-5, Math.min(5, p.goe)) - it.truth) : null, goe: p?.goe, reason: p?.reason }; }
  if (it.kind === 'qa') { const cite = new RegExp(`\\[${it.truth}\\]`).test(t || ''); return { ok: (t || '').length >= 8, cite, err: null, ov: bigram(t || '', it.ref) }; }
  if (it.kind === 'pcs' || it.kind === 'real_pcs') { const p = G.parsePCSCompletion(t); return { ok: !!p, err: p ? (Math.abs(p.ss - it.truth.ss) + Math.abs(p.co - it.truth.co) + Math.abs(p.pr - it.truth.pr)) / 3 : null }; }
  const line = (t || '').trim(); return { ok: line.length >= 8 && line.length <= 90 && !line.includes('\n'), line };
});
const ts = score(tOut), bs = score(bOut);
const mean = (a) => (a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length * 1000) / 1000 : null);
const errs = (sc, kind) => sc.map((s, i) => (items[i].kind === kind && s.err != null ? s.err : null)).filter((x) => x != null);
// 答えられなかった問題は最大誤差（GOE 10、構成点 10）で数える
const errAll = (sc, kind, worst) => sc.map((s, i) => (items[i].kind === kind ? (s.err ?? worst) : null)).filter((x) => x != null);
const ok = (sc) => mean(sc.map((s) => (s.ok ? 1 : 0)));
let win = 0, tie = 0, cmp = 0;
items.forEach((it, i) => { if (it.kind === 'live' || it.kind === 'qa') return; cmp++; const a = ts[i].err ?? 99, b = bs[i].err ?? 99; if (a < b) win++; else if (a === b) tie++; });
const winRate = Math.round((win + tie / 2) / cmp * 1000) / 1000;
const m = { base: mean(errAll(bs, 'judge', 10)), tuned: mean(errAll(ts, 'judge', 10)) };
const pm = { base: mean(errAll(bs, 'pcs', 10)), tuned: mean(errAll(ts, 'pcs', 10)) };
const rm = { base: mean(errAll(bs, 'real_goe', 10)), tuned: mean(errAll(ts, 'real_goe', 10)) }, rp = { base: mean(errAll(bs, 'real_pcs', 10)), tuned: mean(errAll(ts, 'real_pcs', 10)) };
const qaIdx = items.map((it, i) => (it.kind === 'qa' ? i : -1)).filter((i) => i >= 0);
const qa = { base: mean(qaIdx.map((i) => (bs[i].cite ? 1 : 0))), tuned: mean(qaIdx.map((i) => (ts[i].cite ? 1 : 0))) }, qo = { base: mean(qaIdx.map((i) => bs[i].ov)), tuned: mean(qaIdx.map((i) => ts[i].ov)) };
const now = new Date().toISOString();
fs.writeFileSync(path.join(HERE, 'results.json'), JSON.stringify({ sample: false, measuredAt: now, seed: EVAL_SEED, n: items.length,
  note: `ベースにだけ形式の指示を添えて実測（${items.length} 問）。勝率は出来栄え・演技構成点（ゲーム用・本物）の問題で学習後が近かった割合（同点は半分）`,
  winRate: { local: winRate, autoScientist: lb }, mae: m,
  items: [{ id: 'goe_mae', label: '出来栄えの平均誤差（小さいほど良い）', base: m.base, tuned: m.tuned, unit: '点', lowerIsBetter: true },
    { id: 'pcs_mae', label: '演技構成点の平均誤差（小さいほど良い）', base: pm.base, tuned: pm.tuned, unit: '点', lowerIsBetter: true },
    { id: 'real_goe_mae', label: '本物の大会の出来栄えの平均誤差（小さいほど良い）', base: rm.base, tuned: rm.tuned, unit: '点', lowerIsBetter: true },
    { id: 'real_pcs_mae', label: '本物の大会の演技構成点の平均誤差（小さいほど良い）', base: rp.base, tuned: rp.tuned, unit: '点', lowerIsBetter: true },
    { id: 'qa_cite', label: '正しい出典番号 [K###] を添えた割合', base: qa.base, tuned: qa.tuned, unit: '', lowerIsBetter: false },
    { id: 'qa_overlap', label: '知識の答えが正解文と重なる割合（文字 2-gram）', base: qo.base, tuned: qo.tuned, unit: '', lowerIsBetter: false },
    { id: 'format_ok', label: '形式が正しい割合', base: ok(bs), tuned: ok(ts), unit: '', lowerIsBetter: false }] }));
// 画面の S2 で使う出力（key = 要素:出来栄え。実測した項目だけを持ち、ほかは見本で補う）
const merged = new Map();
items.forEach((it, i) => {
  if (!it.el || !['judge', 'live'].includes(it.kind)) return; const key = `${it.id}:${it.truth}`, cur = merged.get(key) || { key, base: {}, tuned: {} };
  for (const [w, sc] of [['tuned', ts[i]], ['base', bs[i]]]) {
    if (it.kind === 'judge' && sc.goe != null) { cur[w].goe = sc.goe; if (sc.reason) cur[w].judge = sc.reason; }
    if (it.kind === 'live' && sc.line) cur[w].line = sc.line;
  }
  merged.set(key, cur);
});
fs.writeFileSync(path.join(HERE, 'model_outputs.json'), JSON.stringify({ sample: false, measuredAt: now, note: '実測した項目だけ。ない項目は画面側で見本として補い「見本」と表示する', items: [...merged.values()] }));
console.log('出来栄え MAE', m, '／演技構成点 MAE', pm, '／形式 OK', { base: ok(bs), tuned: ok(ts) }, '／勝率', winRate);

// build_lab.mjs - lab/*.json を作る（見本）。実測は eval_models.mjs が results.json / model_outputs.json を sample:false で書き換える。
//   node demo/lab/build_lab.mjs
// 作るもの: index.json（近さ検索）, dataset_info.json（件数・例・データカード）, spread.json（審判のばらつき・仮）,
//           model_outputs.json / results.json（見本。すでに実測済み sample:false なら上書きしない）, knowledge.json（research/knowledge.csv があれば）
import fs from 'node:fs';
import path from 'node:path';
import { HERE, DATASET_DIR, DATASET_SEED, RESEARCH_DIR, CSV_FILES, parseCsv } from './config.mjs';
import { ELEMENTS } from '../data.js';
import { resolveElement } from '../game.js';
import { sampleOutputsFor, checkIssues } from './lab.js';

const out = (n, o) => fs.writeFileSync(path.join(HERE, n), JSON.stringify(o));
const rd = (n) => { try { return JSON.parse(fs.readFileSync(path.join(HERE, n), 'utf8')); } catch { return null; } };
function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

const MAN = (() => { try { return JSON.parse(fs.readFileSync(path.join(DATASET_DIR, 'manifest.json'), 'utf8')); } catch { return null; } })();
const DESC = MAN?.desc || { 'live.csv': '演技中の 1 要素 → 実況 1 行', 'explain.csv': '技＋結果 → 「ここを見る」と点数の理由', 'pcs.csv': '演技の記録 → 演技構成点 3 項目と理由',
  'advice.csv': '演技の記録 → 演技構成点を上げる助言', 'commentary.csv': '要素ごとの出来栄えと点数 → 総合講評' };
const KEEP = MAN?.keep || { 'live.csv': 450, 'explain.csv': 450, 'pcs.csv': 250, 'advice.csv': 150, 'commentary.csv': 150 };   // 索引に入れる件数（2MB 以内）
const cut = (s, n) => (s.length > n ? s.slice(0, n) + '…' : s);

const datasets = [], idx = []; let total = 0;
for (const f of CSV_FILES) {
  const p = path.join(DATASET_DIR, f); if (!fs.existsSync(p)) continue;
  const rows = parseCsv(fs.readFileSync(p, 'utf8')).slice(1).filter((r) => r.length >= 2 && r[0]);
  total += rows.length;
  const rng = mulberry(DATASET_SEED + f.length), keep = KEEP[f] || 100;
  const pickIdx = new Set(); while (pickIdx.size < Math.min(keep, rows.length)) pickIdx.add(Math.floor(rng() * rows.length));
  for (const i of [...pickIdx].sort((a, b) => a - b)) idx.push({ f, p: rows[i][0], c: cut(rows[i][1], 240) });
  const ex = rows[Math.floor(mulberry(7)() * rows.length)];
  datasets.push({ name: f, rows: rows.length, desc: DESC[f] || '', example: { prompt: ex[0], completion: cut(ex[1], 400) } });
}
out('index.json', { source: path.relative(path.resolve(HERE, '../..'), DATASET_DIR), total, rows: idx });
const dataCard = MAN?.dataCard ? { ...MAN.dataCard, source: path.relative(path.resolve(HERE, '../..'), DATASET_DIR), rows: total } : {
  name: 'PAIR ON ICE 2026 学習データ（v1・プログラム生成）', source: path.relative(path.resolve(HERE, '../..'), DATASET_DIR), rows: total, format: 'CSV（prompt, completion）', language: '日本語',
  generator: `old/dataset_v1/make_dataset.mjs（seed ${DATASET_SEED}、再生成可）`,
  tasks: ['実況 1 行', '技の解説（ここを見る・点の理由）', '演技構成点 3 項目', '助言', '総合講評'],
  origin: 'ゲームの採点関数で合成。実況の言い回しは公開されている放送字幕の型を抽出して整えたもの（元の文は載せない）',
  privacy: '選手・解説者・コーチの名前は除去し、生成時にブロックリストで検査',
  limitations: ['合成データであり、実際の審判の採点ではない', 'ペア固有の基礎点は公式 Scale of Values との照合が必要', 'GOE を直接答えさせる【採点】形式は v1 に含まれない（v2 で追加予定）'],
};
out('dataset_info.json', { datasets, dataCard });

// 審判のばらつき：research/protocols/elements.csv（ISU 採点表）から要素の種類×出来栄えの帯ごとに、同じ要素に付いた審判どうしの標準偏差を出す
const typeOf = (c) => (/Tw/.test(c) ? 'twist' : /Th/.test(c) ? 'throw' : /Li/.test(c) ? 'lift' : /Sp/.test(c) ? 'spin' : /Ds/.test(c) ? 'deathspiral' : /StSq|ChSq/.test(c) ? 'step' : 'jump');
const bucketOf = (m, fall) => (fall ? 'fall' : m <= -0.5 ? 'neg' : m < 0.5 ? 'zero' : m < 2.5 ? 'pos' : 'high');
const ecsv = path.join(RESEARCH_DIR, 'protocols', 'elements.csv');
if (fs.existsSync(ecsv)) {
  const [head, ...rows] = parseCsv(fs.readFileSync(ecsv, 'utf8'));
  const h = Object.fromEntries(head.map((x, i) => [x, i])), J = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => h['j' + i]);
  const acc = {}, dist = {}; let n = 0; const events = new Set();
  for (const r of rows) {
    const js = J.map((i) => r[i]).filter((x) => x !== '' && x !== undefined).map(Number).filter(Number.isFinite);
    if (js.length < 5) continue;
    const type = typeOf(r[h.element_code]), m = js.reduce((a, b) => a + b, 0) / js.length, fall = /F/.test(r[h.info] || '');
    const ss = js.reduce((a, b) => a + (b - m) ** 2, 0) / (js.length - 1), bk = bucketOf(m, fall);
    const o = ((acc[type] ||= {})[bk] ||= { v: 0, n: 0 }); o.v += ss; o.n++;
    const d = (dist[type] ||= { n: 0, hist: {} }), g = Math.round(Number(r[h.goe_panel])); d.n++; d.hist[g] = (d.hist[g] || 0) + 1;
    n++; events.add(r[h.event]);
  }
  const r3 = (x) => Math.round(x * 1000) / 1000, sdByType = {}, byType = {};
  for (const [t, bs] of Object.entries(acc)) {
    sdByType[t] = Object.fromEntries(Object.entries(bs).map(([k, o]) => [k, r3(Math.sqrt(o.v / o.n))]));
    const all = Object.values(bs).reduce((a, o) => ({ v: a.v + o.v, n: a.n + o.n }), { v: 0, n: 0 }); byType[t] = { sd: r3(Math.sqrt(all.v / all.n)), n: all.n };
  }
  const goeDist = Object.fromEntries(Object.entries(dist).map(([t, d]) => [t, { n: d.n, share: Object.fromEntries(Object.entries(d.hist).sort((a, b) => a[0] - b[0]).map(([g, c]) => [g, r3(c / d.n)])) }]));
  out('spread.json', { sample: false, source: `ISU 採点表 ${events.size} 大会の集計`, elements: n, byType, sdByType, goeDist, judgeBias: Array(9).fill(0), fallSd: sdByType.jump?.fall ?? 0.35 });
} else if (!fs.existsSync(path.join(HERE, 'spread.json'))) out('spread.json', { sample: true, source: '仮の値（research/protocols の実測に差し替え可）',
  byType: { jump: { sd: 0.8 }, throw: { sd: 0.9 }, twist: { sd: 0.85 }, lift: { sd: 0.7 }, spin: { sd: 0.7 }, deathspiral: { sd: 0.6 }, step: { sd: 0.6 } },
  judgeBias: [-0.25, 0.1, 0, 0.2, -0.1, 0.3, -0.2, 0.05, 0.15], fallSd: 0.35 });

// 知識ベース：research/knowledge.csv（列 id, category, fact_ja, detail_ja, source_id, confidence, season）。出典名は sources.md の表から引く。
// 実名（data_private/name_blocklist.json）を含む行は出さない。confidence が「要確認」の行は tentative:true
const kcsv = path.join(RESEARCH_DIR, 'knowledge.csv');
if (fs.existsSync(kcsv)) {
  const srcName = {};
  try { for (const line of fs.readFileSync(path.join(RESEARCH_DIR, 'sources.md'), 'utf8').split('\n')) { const c = line.split('|').map((x) => x.trim()); if (/^S\d+$/.test(c[1])) srcName[c[1]] = `${c[2]}（${c[3]}${c[4] ? '、' + c[4] : ''}）`; } } catch {}
  let blocked = []; try { blocked = JSON.parse(fs.readFileSync(path.resolve(HERE, '../../data_private/name_blocklist.json'), 'utf8')); } catch {}
  const [head, ...rows] = parseCsv(fs.readFileSync(kcsv, 'utf8')), h = Object.fromEntries(head.map((x, i) => [x.trim(), i]));
  let skipped = 0; const kb = [];
  for (const r of rows) {
    if (!r[h.fact_ja]) continue;
    if (blocked.some((b) => r.join('').includes(b))) { skipped++; continue; }
    const ids = (r[h.source_id] || '').split(/[;；,\s]+/).filter(Boolean);
    kb.push({ id: r[h.id], category: r[h.category], fact: r[h.fact_ja], detail: r[h.detail_ja] || '', source: ids.map((i) => `${i} ${srcName[i] || ''}`.trim()).join(' ／ '), sources: ids, tentative: r[h.confidence] === '要確認' });
  }
  out('knowledge.json', kb); console.log('knowledge', kb.length, '実名で除外', skipped);
}

// 見本の出力（全 要素 × 出来栄え。実測済みなら上書きしない）
const prev = rd('model_outputs.json');
if (!prev || prev.sample !== false) {
  const items = [];
  for (const el of ELEMENTS) for (const goe of [-5, -4, -3, -2, -1, 1, 2, 3, 4, 5]) {
    const result = { success: goe > 0, fall: goe === -5, goe, bv: el.bv, goeScore: Math.round(el.bv * goe * 10) / 100, total: Math.round((el.bv + el.bv * goe * 0.1) * 100) / 100 };
    const s = sampleOutputsFor(el, result, 0);
    items.push({ key: `${el.id}:${goe}`, base: s.base, tuned: s.tuned });
  }
  out('model_outputs.json', { sample: true, note: '見本（実測前）。eval_models.mjs で実測すると sample:false になる', items });
}
const prevR = rd('results.json');
if (!prevR || prevR.sample !== false) {
  // 見本の結果：見本の出力から GOE の誤差と形式の正しさを数える（演技構成点・勝率は仮の値）
  const o = rd('model_outputs.json').items; const n = o.length;
  const mae = (w) => Math.round(o.reduce((a, x) => a + Math.abs(x[w].goe - Number(x.key.split(':')[1])), 0) / n * 100) / 100;
  const fmt = (w) => Math.round(o.filter((x) => x[w].issues.length === 0 && Number.isInteger(x[w].goe) && x[w].goe >= -5 && x[w].goe <= 5).length / n * 100) / 100;
  const m = { base: mae('base'), tuned: mae('tuned') }, f = { base: fmt('base'), tuned: fmt('tuned') };
  out('results.json', { sample: true, note: '見本（実測前）。勝率と演技構成点の誤差は仮の値',
    winRate: { local: 0.72, autoScientist: null }, mae: m,
    items: [{ id: 'goe_mae', label: '出来栄えの平均誤差（小さいほど良い）', base: m.base, tuned: m.tuned, unit: '点', lowerIsBetter: true },
      { id: 'pcs_mae', label: '演技構成点の平均誤差（小さいほど良い）', base: 1.1, tuned: 0.3, unit: '点', lowerIsBetter: true },
      { id: 'format_ok', label: '形式が正しい割合', base: f.base, tuned: f.tuned, unit: '', lowerIsBetter: false }] });
}
console.log('built lab json:', { rows: total, indexRows: idx.length });

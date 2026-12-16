import assert from 'node:assert/strict';
import { ELEMENTS } from '../data.js';
import * as G from '../game.js';
import * as L from './lab.js';
import fs from 'node:fs';

function mulberry(a){return()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
const status = await L.loadLab();
assert(status.spread && status.outputs && status.results && status.info && status.index);

// judgePanel：9 個・整数 -5..5・パネル=上下 1 つ除いた平均（小数 2 桁）・seed で同じ
const rng = mulberry(11);
let n = 0;
for (const el of ELEMENTS) for (const grade of ['perfect', 'good', 'miss']) for (let k = 0; k < 6; k++) {
  const r = G.resolveElement(el, { grade, stamina: 100 - k * 15, rng });
  const a = L.judgePanel(el, r), b = L.judgePanel(el, r);
  assert.deepEqual(a, b);
  assert.equal(a.goes.length, 9);
  assert(a.goes.every((g) => Number.isInteger(g) && g >= -5 && g <= 5));
  const s = a.goes.slice().sort((x, y) => x - y).slice(1, -1), mean = s.reduce((x, y) => x + y, 0) / 7;
  assert.equal(a.panelGoe, Math.round(mean * 100) / 100);
  assert(/^-?\d+(\.\d{1,2})?$/.test(String(a.panelGoe)));
  assert(a.bullets.length >= 1 && a.bullets.every((x) => x.id && x.text));
  assert.equal(a.reductions.length, r.fall ? 1 : 0);
  assert.equal(a.model, 'rule'); assert.equal(typeof a.sample, 'boolean');
  if (r.fall) assert(a.goes.every((g) => g <= -3));
  assert(Math.abs(a.panelGoe - r.goe) <= 2.5);
  n++;
}
const r0 = G.resolveElement(ELEMENTS[1], { grade: 'great', stamina: 90, rng: mulberry(3) });
assert.equal(L.judgePanel(ELEMENTS[1], r0, { goe: 4 }).model, 'tuned');
assert.notDeepEqual(L.judgePanel(ELEMENTS[1], r0, { seed: 1 }).goes.join(), L.judgePanel(ELEMENTS[1], r0, { seed: 2 }).goes.join() + 'x');

// compareModels：形・見本フラグ・決定性・素のモデルの間違いが再現される
let badCount = 0, total = 0;
for (const el of ELEMENTS) for (const goe of [-5, -3, -1, 1, 2, 3, 5]) {
  const r = { success: goe > 0, fall: goe === -5, goe, bv: el.bv, goeScore: Math.round(el.bv * goe * 10) / 100, total: el.bv };
  const c = L.compareModels(el, r), d = L.compareModels(el, r);
  assert.deepEqual(c, d);
  for (const w of ['base', 'tuned']) { assert.equal(typeof c[w].goe, 'number'); assert(c[w].line && c[w].judge); assert(Array.isArray(c[w].issues)); }
  assert.equal(c.truth.goe, goe); assert(c.truth.note);
  assert.equal(c.sample, true);                 // 実測前なので見本
  assert.equal(c.tuned.issues.length, 0);
  total++; if (c.base.issues.length) badCount++;
}
assert(badCount / total > 0.4, '素のモデルの間違いの見本が少なすぎる');
// 範囲外の例が含まれる
assert(JSON.parse(fs.readFileSync(new URL('./model_outputs.json', import.meta.url))).items.some((x) => x.base.goe > 5 || x.base.goe < -5));

// 近さ検索：50ms 以内（初回の索引づくりを除く）
const q = G.explainPrompt(ELEMENTS[1], { goe: 2, fall: false }, { grade: 'great', stamina: 100 });
L.nearestExamples(q, 3);
const t0 = performance.now(); let ex;
for (let i = 0; i < 10; i++) ex = L.nearestExamples(q, 3);
const per = (performance.now() - t0) / 10;
console.log('nearest ms/回', per.toFixed(2)); assert(per < 50);
assert.equal(ex.length, 3);
assert(ex.every((e) => e.prompt && e.completion && e.file && e.score > 0 && e.score <= 1.0001));
assert(ex[0].score >= ex[1].score && ex[1].score >= ex[2].score);
assert.deepEqual(ex, L.nearestExamples(q, 3));
assert.equal(ex[0].file, 'explain.csv');
const t1 = performance.now(); L.nearestForElement(ELEMENTS[0], r0, {}, 3); assert(performance.now() - t1 < 50);
assert.deepEqual(L.nearestExamples('', 3), []);
assert(fs.statSync(new URL('./index.json', import.meta.url)).size < 2 * 1024 * 1024);

// labSummary
const s = L.labSummary();
assert(s.datasets.length >= 5 && s.datasets.every((d) => d.name && d.rows > 0 && d.example.prompt));
assert.equal(s.datasets.reduce((a, d) => a + d.rows, 0), s.dataCard.rows);
assert.equal(s.results.sample, true); assert(s.results.items.length >= 3); assert(s.dataCard.name && s.dataCard.limitations.length);

// S3
assert.deepEqual(L.scoreGuess(2, 2), { points: 3, label: 'ぴったり' });
assert.deepEqual(L.scoreGuess(2, 2.43), { points: 3, label: 'ぴったり' });
assert.deepEqual(L.scoreGuess(1, 2.3), { points: 1, label: 'おしい' });
assert.deepEqual(L.scoreGuess(-3, 2), { points: 0, label: 'はずれ' });
assert.equal(L.scoreGuess(NaN, 1).label, 'はずれ');
assert.equal(L.titleFor({ rounds: 0, points: 0 }), '');
assert.equal(L.titleFor({ rounds: 10, points: 28 }), '氷上の名ジャッジ');
assert.equal(L.titleFor({ rounds: 10, points: 5 }), '観戦デビュー');

// S6：知識ベースが無い間は空の cites
const c = L.citeAnswer('ツイストとは？', { answer: '女性を投げ上げる技です。' });
assert(status.knowledge);
const tw = L.citeAnswer('トリプルツイストの基礎点は？', { answer: '答え' });
assert(tw.cites.length >= 1 && tw.text.startsWith('答え') && tw.cites.every((x) => x.id && x.fact && x.source));
assert(tw.text.includes(`［${tw.cites[0].id}］`));
const kb = JSON.parse(fs.readFileSync(new URL('./knowledge.json', import.meta.url)));
assert.equal(kb.length, 260); const tk = kb.find((x) => x.tentative); assert(tk);
assert(L.citeAnswer(tk.fact).cites.some((x) => x.id === tk.id && x.tentative === true));
assert(L.citeAnswer('zzzzqqq').cites.length === 0);
// spread は実データ
const sp = JSON.parse(fs.readFileSync(new URL('./spread.json', import.meta.url)));
assert.equal(sp.sample, false); assert(sp.source.includes('ISU 採点表') && sp.source.includes('30 大会'));
assert.equal(L.judgePanel(ELEMENTS[1], r0).sample, false);

// game.js の判定 prompt と解析
const jp = G.judgePrompt(ELEMENTS[1], r0, { grade: 'great', stamina: 80 }); assert(jp.startsWith('【採点】'));
assert.deepEqual(G.parseJudgeCompletion('出来栄え: +2\n理由: 着氷が流れた'), { goe: 2, inRange: true, reason: '着氷が流れた' });
assert.equal(G.parseJudgeCompletion('出来栄え: −3').goe, -3);
assert.equal(G.parseJudgeCompletion('出来栄え: +7').inRange, false);
assert.equal(G.parseJudgeCompletion('よく分かりません'), null);
console.log('lab OK', n, 'panels');

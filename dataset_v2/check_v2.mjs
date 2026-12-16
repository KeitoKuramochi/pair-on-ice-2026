// check_v2.mjs - 書き出した train.csv / eval.csv を、文面だけから検査する（make_v2.mjs の最後にも自動で走る）。
//   node dataset_v2/check_v2.mjs      1 件でも違反があれば終了コード 1
// 検査：(1) 要素の種類・日本語名・根拠の出典番号が種類と合う  (2) 結果（成功/失敗/転倒）と文が矛盾しない
//       (3) completion の数値の計算（基礎点＋出来栄え点＝要素点、パネル平均、ばらつき、構成点の合計×係数 ほか）
//       (4) [K###] がすべて knowledge.csv に実在する
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCsv } from '../demo/lab/config.mjs';
import { classify } from './element_types.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const load = (f) => parseCsv(fs.readFileSync(path.join(HERE, f), 'utf8')).slice(1).filter((r) => r.length >= 2 && r[0]);
const kIds = new Set(parseCsv(fs.readFileSync(path.join(HERE, '../research/knowledge.csv'), 'utf8')).slice(1).map((r) => r[0]));
const bad = {}; const fail = (k, msg, ex) => { (bad[k] ||= []).push(`${msg} :: ${String(ex).replace(/\n/g, ' / ').slice(0, 140)}`); };
const num = (s) => Number(String(s).replace(/＋/g, '+'));
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const sd = (a) => { const m = mean(a); return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / Math.max(1, a.length - 1)); };
const near = (a, b, t = 0.0051) => Math.abs(a - b) <= t;
const trimmed = (js) => { const s = js.slice().sort((a, b) => a - b); return mean(s.length >= 3 ? s.slice(1, -1) : s); };

// 種類ごとに許される「見るところ」の出典番号（ここに無い種類の番号が出たら違反）
const TYPE_K = { twist: ['K204', 'K079'], throw: ['K205', 'K081'], lift: ['K208', 'K078'], jump: ['K139', 'K080'], deathspiral: ['K209', 'K083'], step: ['K210', 'K084'], spin: ['K082', 'K105'], choreo: ['K085', 'K258'] };
const ALL_TYPE_K = new Set(Object.values(TYPE_K).flat());

let n = 0, realN = 0, goeDev = {};
function checkRealGoe(p, c) {
  realN++;
  const code = /要素: ([^（]+)（/.exec(p)?.[1], gl = /要素: [^（]+（(.+?)）／基礎点/.exec(p)?.[1], bv = num(/基礎点: ([\d.]+)/.exec(p)?.[1]);
  const k = classify(code); if (!k) return fail('分類', '未分類', code);
  if (gl !== k.ja) fail('名前', `日本語名が種類と合わない ${code}`, gl);
  const L = c.split('\n');
  const m1 = /^出来栄え: ([+\-]\d+)（審判 (\d) 人の最高・最低を除く平均 ([+\-][\d.]+)）$/.exec(L[0]); if (!m1) return fail('形式', '1 行目', L[0]);
  const N = num(m1[1]), cnt = Number(m1[2]), avg = num(m1[3]);
  const m2 = /^要素点: 基礎点 ([\d.]+) ＋ 出来栄え点 ([+\-][\d.]+) ＝ ([\d.\-]+)$/.exec(L[1]); if (!m2) return fail('形式', '2 行目', L[1]);
  if (!near(num(m2[1]), bv, 0.0001)) fail('計算', '基礎点がプロンプトと違う', L[1]);
  if (!near(num(m2[1]) + num(m2[2]), num(m2[3]))) fail('計算', '基礎点＋出来栄え点≠要素点', L[1]);
  const m3 = /^審判の点（小さい順）: (.+)（ばらつき ([\d.]+)）$/.exec(L[2]); if (!m3) return fail('形式', '3 行目', L[2]);
  const js = m3[1].split(', ').map(num);
  if (js.length !== cnt) fail('計算', '人数が合わない', L[2]);
  if (js.some((x, i) => i && x < js[i - 1])) fail('計算', '小さい順でない', L[2]);
  if (!near(trimmed(js), avg)) fail('計算', 'パネル平均（最高・最低を除く）が合わない', `${L[0]} / ${L[2]}`);
  if (Math.round(avg) !== N) fail('計算', '整数の出来栄えが平均の四捨五入と違う', L[0]);
  if (!near(sd(js), num(m3[2]))) fail('計算', 'ばらつきが合わない', L[2]);
  // 出来栄え点：通常は 平均 × 基礎点 × 0.1。コレオシークエンスは 平均 × 0.5（固定幅 [K258]）。連続ジャンプ・シークエンスは基礎点の高いジャンプが軸（[K130] 近辺の規定）なので、合計の基礎点 × 平均 × 0.1 を超えない
  const gp = num(m2[2]);
  let okp;
  if (k.type === 'choreo') okp = near(gp, avg * 0.5, 0.03);
  else if (k.type === 'jump' && code.includes('+')) okp = Math.abs(gp) <= Math.abs(avg * (code.includes('REP') ? bv / 0.7 : bv) * 0.1) + 0.03 && (gp === 0 || Math.sign(gp) === Math.sign(avg) || Math.abs(gp) < 0.03);
  else okp = near(gp, avg * bv * 0.1, 0.03);
  if (!okp) fail('計算', `出来栄え点が平均×基礎点×10%（コレオは×0.5）と合わない ${k.type}`, `${code} ${gp} 平均${avg} 基礎${bv}`);
  // 根拠の出典番号
  const reason = L.slice(3).join('\n'), ks = [...reason.matchAll(/\[(K\d+)\]/g)].map((x) => x[1]);
  const flagged = /判定: (?!なし)/.test(p) && /転倒（F）|無効（\*）/.test(p);
  const usedType = ks.filter((x) => ALL_TYPE_K.has(x));
  if (!flagged && usedType.length && !usedType.every((x) => TYPE_K[k.type].includes(x))) fail('根拠', `種類 ${k.type} と違う出典番号`, `${code} ${ks.join('')}`);
  if (!flagged && !usedType.length) fail('根拠', '種類の根拠文がない', `${code} ${reason}`);
  if (k.type !== 'jump' && /ペアのジャンプは/.test(reason)) fail('根拠', 'ジャンプの文が別の種類に付いている', code);
  if (/判定: .*転倒（F）/.test(p) && !/転倒（F）は出来栄え -5/.test(reason)) fail('根拠', '転倒の根拠がない', code);
  if (!/判定: .*(転倒（F）|無効)/.test(p) && /転倒（F）は出来栄え -5|「\*」は要件違反/.test(reason)) fail('根拠', '転倒・無効でないのにその根拠', code);
}
function checkRealPcs(p, c) {
  const L = c.split('\n');
  const m = /^演技構成点: スケーティング技術 ([\d.]+)／構成 ([\d.]+)／表現 ([\d.]+)（合計 ([\d.]+) × 係数 ([\d.]+) ＝ ([\d.]+)）$/.exec(L[0]); if (!m) return fail('形式', '構成点 1 行目', L[0]);
  const [ss, co, pr, sum, fac, tot] = m.slice(1).map(Number);
  if (!near(ss + co + pr, sum)) fail('計算', '3 項目の合計が合わない', L[0]);
  if (!near(sum * fac, tot)) fail('計算', '合計×係数が合わない', L[0]);
  if (![1.33, 2.67].includes(fac)) fail('計算', '係数が SP 1.33／FS 2.67 でない', L[0]);
  if ((fac === 1.33) !== /ペア・ショート/.test(p)) fail('計算', '係数とセグメントが合わない', L[0]);
  const rg = [...L[1].matchAll(/([\d.]+)〜([\d.]+)/g)].map((x) => [Number(x[1]), Number(x[2])]);
  [ss, co, pr].forEach((v, i) => { if (!rg[i] || v < rg[i][0] - 0.0051 || v > rg[i][1] + 0.0051) fail('計算', '平均が審判の幅の外', L[1]); });
  const falls = Number(/転倒: (\d+)回/.exec(p)?.[1]), mark = (/要素: (.+?)／転倒/.exec(p)?.[1].match(/（[^）]*F[^）]*）/g) || []).length;
  if (falls !== mark) fail('計算', '転倒回数と要素の印が合わない', p);
  const els = /要素: (.+?)／転倒/.exec(p)?.[1].split(', ').map((x) => x.split(' ')[0].replace(/（.*$/, ''));
  for (const e of els || []) if (!classify(e)) fail('分類', '未分類', e);
  if (falls >= 2 && !/最高は 8\.75/.test(c)) fail('根拠', '転倒 2 回以上の上限文がない', c);
  if (falls === 1 && !/最高は 9\.50/.test(c)) fail('根拠', '転倒 1 回の上限文がない', c);
  if (falls === 0 && /最高は (8\.75|9\.50)/.test(c)) fail('根拠', '転倒がないのに上限文', c);
}
const GSUC = /成功しました|成功です/, GFAIL = /失敗|転倒/;
function checkGame(task, p, c) {
  if (task === 'explain') {
    const bv = num(/基礎点: ([\d.]+)/.exec(p)[1]), goe = num(/出来栄え: ([+\-]\d+)/.exec(p)[1]), fall = /転倒: あり/.test(p);
    const m = /基礎点 ([\d.]+) ＋ 出来栄え点 ([+\-][\d.]+)（出来栄え ([+\-]\d+)、基礎点の (\d+)%）＝ ([\d.]+)/.exec(c);
    if (!m) return fail('形式', '解説の計算行', c);
    if (!near(num(m[1]) + num(m[2]), num(m[5]))) fail('計算', '解説：基礎点＋出来栄え点≠要素点', c);
    if (!near(num(m[2]), bv * goe * 0.1)) fail('計算', '解説：出来栄え点≠基礎点×出来栄え×10%', c);
    if (num(m[3]) !== goe || Number(m[4]) !== Math.abs(goe) * 10 || !near(num(m[1]), bv, 0.0001)) fail('計算', '解説：プロンプトと数値が違う', c);
    const note = c.split('点数の理由：')[1] || '';
    if (goe < 0 && !fall && (GSUC.test(note) || /失敗しました/.test(note))) fail('矛盾', '出来栄えがマイナスで転倒なしなのに成功/失敗と断定', note);
    if (goe > 0 && (GFAIL.test(note) || /乱れて/.test(note.replace(/転倒ではありません/, '')))) fail('矛盾', '出来栄えがプラスなのに失敗・乱れ', note);
    if (!fall && /転倒しました|着氷で転倒/.test(note)) fail('矛盾', '転倒なしなのに転倒', note);
    if (fall && !/転倒/.test(note)) fail('矛盾', '転倒ありなのに転倒の記述がない', note);
    if (fall && goe !== -5) fail('矛盾', '転倒は -5', p);
  }
  if (task === 'judge') {
    const goe = num(/^出来栄え: ([+\-]\d+)/.exec(c)?.[1]), res = /結果: (成功|失敗|転倒)/.exec(p)[1];
    if (res === '転倒' && goe !== -5) fail('矛盾', '転倒で -5 でない', c);
    if (res === '失敗' && !(goe >= -3 && goe <= -1)) fail('矛盾', '失敗で -1〜-3 でない', c);
    if (res === '成功' && !(goe >= 1 && goe <= 5)) fail('矛盾', '成功で +1〜+5 でない', c);
    const why = /理由: ([^\n]+)/.exec(c)?.[1] || '';
    if (res === '成功' && /乱れ|転倒|失敗/.test(why)) fail('矛盾', '成功なのに乱れ・失敗の理由', c);
    if (res !== '成功' && /加点項目が/.test(why)) fail('矛盾', '失敗・転倒なのに加点の理由', c);
    if (res !== '転倒' && /転倒は出来栄え -5/.test(why)) fail('矛盾', '転倒でないのに転倒の理由', c);
  }
  if (task === 'pcs') {
    const m = /スケーティング技術 ([\d.]+)／構成 ([\d.]+)／表現 ([\d.]+)（合計 ([\d.]+) × 係数 ([\d.]+) ＝ ([\d.]+)）/.exec(c); if (!m) return fail('形式', 'ゲーム構成点', c);
    const [a, b, d, s, f, t] = m.slice(1).map(Number); if (!near(a + b + d, s) || !near(s * f, t)) fail('計算', 'ゲーム構成点の合計・係数', c);
  }
  if (task === 'commentary') {
    const m = /技術点([\d.\-]+)、演技構成点([\d.\-]+)、減点([\d.\-]+)で総合([\d.\-]+)/.exec(c); if (!m) return fail('形式', '講評の合計', c);
    const [te, pc, de, to] = m.slice(1).map(Number); if (!near(te + pc + de, to)) fail('計算', '講評：技術点＋構成点＋減点≠総合', c);
    const mp = /技術点 ([\d.\-]+)／演技構成点 ([\d.\-]+)／減点 ([\d.\-]+)/.exec(p); if (mp && (!near(Number(mp[1]), te) || !near(Number(mp[2]), pc) || !near(Number(mp[3]), de))) fail('計算', '講評：プロンプトの点と違う', c);
  }
}
const kind = (p) => (p.startsWith('【実採点】') ? 'real_goe' : p.startsWith('【実構成点】') ? 'real_pcs' : p.startsWith('【解説】') ? 'explain' : p.startsWith('【採点】') ? 'judge' : p.startsWith('【芸術点】') ? 'pcs' : p.startsWith('【総合】') ? 'commentary' : p.startsWith('【質問】') ? 'qa' : 'other');
const counts = {};
for (const f of ['train.csv', 'eval.csv']) for (const r of load(f)) {
  const [p, c] = r; const k = kind(p); counts[k] = (counts[k] || 0) + 1; n++;
  if (k === 'real_goe') checkRealGoe(p, c); else if (k === 'real_pcs') checkRealPcs(p, c); else checkGame(k, p, c);
  for (const x of c.matchAll(/\[(K\d+)\]/g)) if (!kIds.has(x[1])) fail('出典', '存在しない出典番号', x[1]);
}
const dev = Object.fromEntries(Object.entries(goeDev).map(([t, a]) => [t, a.length]));
console.log(`check_v2: ${n} 行を検査（${JSON.stringify(counts)}）`);
const keys = Object.keys(bad);
if (keys.length) { for (const k of keys) console.log(`違反 [${k}] ${bad[k].length} 件`, bad[k].slice(0, 3)); process.exit(1); }
console.log('check_v2: 違反 0');

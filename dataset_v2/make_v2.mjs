// make_v2.mjs - 学習データ決定版（v2）を作る。  node dataset_v2/make_v2.mjs [seed]   既定 seed=2026（同じ seed なら同じ出力）
// 3 本立て：
//   (1) 本物の審判の採点（research/protocols の ISU 採点表 30 大会）→ real_goe.csv / real_pcs.csv（大会で学習と評価を分ける）
//   (2) ルールと知識（research/knowledge.csv 260 件 × 言い換え 3 問）→ knowledge_qa.csv（答えに [K###]）
//   (3) 中継の言い回し（実況・解説・構成点・助言・講評。直した data.js で作り直し）＋ ゲーム用 AI ジャッジ judge.csv（【採点】形式）
// 出力：train.csv（全部）と種類別 CSV、eval.csv（学習に入れない）、manifest.json、stats.json
// 実名検査：data_private/name_blocklist.json と data_private/protocols_teams.csv の名前が 1 件でも出たら止まる。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ELEMENTS, PCS_FACTOR } from '../demo/data.js';
import * as G from '../demo/game.js';
import { parseCsv } from '../demo/lab/config.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const PRIV = path.join(ROOT, 'data_private');
const PROT = path.join(ROOT, 'research/protocols');
const SEED = Number(process.argv[2] || 2026);

function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const mk = (off) => { const rng = mulberry(SEED * 1000 + off); return { rng, ri: (a, b) => a + Math.floor(rng() * (b - a + 1)), pick: (arr) => arr[Math.floor(rng() * arr.length)],
  shuffle: (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; } }; };
const csvCell = (s) => `"${String(s).replace(/"/g, '""')}"`;
const sgn = (x) => (x >= 0 ? '+' : '') + x;
const sgn1 = (x) => sgn((Math.round(x * 10) / 10).toFixed(1));
const sgn2 = (x) => sgn((Math.round(x * 100) / 100).toFixed(2));
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const sd = (a) => { const m = mean(a); return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / Math.max(1, a.length - 1)); };
const loadCsv = (p) => { const [h, ...rows] = parseCsv(fs.readFileSync(p, 'utf8')); return rows.filter((r) => r.length === h.length).map((r) => Object.fromEntries(h.map((k, i) => [k.trim(), r[i]]))); };
const dedupe = (rows) => { const s = new Set(); return rows.filter((r) => { const k = r[0] + '\u0001' + r[1]; if (s.has(k)) return false; s.add(k); return true; }); };

// 大会で分ける：評価（学習に入れない）大会。各シーズン 1 大会（GP 3 戦・欧州選手権 1 戦）。匿名の H1〜H4 で呼ぶ
const HOLDOUT = ['gpusa2022', 'ec2024', 'gpcan2024', 'gpjpn2025'];
const HGROUP = Object.fromEntries(HOLDOUT.map((e, i) => [e, 'H' + (i + 1)]));

// =====================================================================
// (1) 本物の審判の採点
// =====================================================================
const SEG_JA = { SP: 'ショート', FS: 'フリー' };
import { classify } from './element_types.mjs';
const TYPE_OF = (c) => { const k = classify(c); if (!k) throw new Error(`未分類の略号: ${c}`); return k.type; };
const gloss = (c) => classify(c).ja;
function flagsOf(code, info) {
  const f = new Set(String(info || '').split(/[\s|,]+/).filter(Boolean));
  const parts = code.split('+');
  for (const p of parts) { const m = /(<<|<|q|e|!)(\*)?$/.exec(p); if (m) f.add(m[1]); if (parts.length === 1 && /\*$/.test(p)) f.add('*'); }
  return f;
}
const FLAG_JA = [['F', '転倒（F）'], ['*', '無効（*）'], ['<<', '大幅な回転不足（<<）'], ['<', '回転不足（<）'], ['q', '1/4 回転不足（q）'], ['e', '踏み切りのエッジ誤り（e）'], ['!', 'エッジ不明瞭（!）'], ['x', '後半ボーナス（x）']];
const flagsJa = (f) => { const a = FLAG_JA.filter(([k]) => f.has(k)).map(([, v]) => v); return a.length ? a.join('・') : 'なし'; };
const trimmed = (js) => { const s = js.slice().sort((a, b) => a - b); return mean(s.length >= 3 ? s.slice(1, -1) : s); };

const elemRows = loadCsv(path.join(PROT, 'elements.csv')).map((r) => {
  const js = Array.from({ length: 9 }, (_, i) => r['j' + (i + 1)]).filter((x) => x !== '' && x !== undefined).map(Number).filter(Number.isFinite);
  return { ev: r.event, seg: r.segment, rank: r.rank, team: r.team_code, no: Number(r.element_no), code: r.element_code, flags: flagsOf(r.element_code, r.info), bv: Number(r.base_value), pts: Number(r.goe_panel), js, score: Number(r.score) };
}).filter((r) => r.js.length >= 5 && Number.isFinite(r.bv));
const perfKey = (r) => `${r.ev}|${r.seg}|${r.rank}|${r.team}`;
const perfs = new Map();
for (const r of elemRows) { if (!perfs.has(perfKey(r))) perfs.set(perfKey(r), []); perfs.get(perfKey(r)).push(r); }
for (const l of perfs.values()) l.sort((a, b) => a.no - b.no);
for (const l of perfs.values()) { let falls = 0; l.forEach((r, i) => { r.pos = i + 1; r.n = l.length; r.fallsBefore = falls; r.level = trimmed(r.js); if (r.flags.has('F')) falls++; }); }

// 種類ごとの「見るところ」（知識ベースの出典番号つき）
const TYPE_NOTE = {
  twist: '加点の軸は高さ・きれいなキャッチ・着氷後の勢いです [K204][K079]。',
  throw: 'スローは放たれた距離と高さ、着氷後の流れが先頭の加点項目です [K205][K081]。',
  lift: 'リフトは男性の腕が安定し、降りるまで速度を保てるかが軸です [K208][K078]。',
  jump: 'ペアのジャンプは二人のそろいが最初の加点項目です [K139][K080]。',
  deathspiral: 'デススパイラルは女性の頭の低さと男性の軸の安定、速さの維持を見ます [K209][K083]。',
  step: 'ステップは二人が離れず、曲に合って氷全体を使えているかを見ます [K210][K084]。',
  spin: 'ペアスピンは二人の軸・速さ・距離のそろいが軸です [K082][K105]。',
  choreo: 'コレオシークエンスは創造性・曲に合うこと・二人のそろいが加点項目です（出来栄えは割合でなく固定の幅）[K085][K258]。',
};
function realReason(r, level) {
  const t = TYPE_OF(r.code), f = r.flags;
  let a;
  if (f.has('F')) a = '転倒（F）は出来栄え -5 に固定され [K050][K091]、別に 1 回 1.0 点の減点が入ります（要確認）[K011]。';
  else if (f.has('*')) a = '「*」は要件違反の無価値要素で、点がつきません [K047]。';
  else if (f.has('<<')) a = 'ダウングレード（<<）は 1/2 回転以上の不足で、基礎点が 1 回転少ない技の値になり、出来栄えも大きく下がります [K043][K093]。';
  else if (f.has('<')) a = '回転不足（<）は 1/4 を超え 1/2 未満の不足で、基礎点も出来栄えも下がります [K042][K093]。';
  else if (f.has('q')) a = 'q は 1/4 回転不足の着氷で、基礎点は満額のまま出来栄えだけが下がります [K041]。';
  else if (f.has('e') || f.has('!')) a = '踏み切りのエッジの問題（e／!）で、出来栄えが下がります [K045][K094]。';
  else if (level >= 2.5) a = '加点項目が 3 つ以上そろった高い評価です [K076]。';
  else if (level >= 1.5) a = '加点項目が 2 つ前後そろった評価です [K076]。';
  else if (level >= 0.5) a = '加点項目が 1 つほどの評価です [K076]。';
  else if (level > -0.5) a = '加点も減点も目立たない標準的な出来です [K077]。';
  else a = '着氷や姿勢の乱れなどの減点項目が勝った評価です [K077][K207]。';
  const note = (f.has('F') || f.has('*')) ? '' : TYPE_NOTE[t];
  return a + (note ? note : '');
}
const realGoePrompt = (r) => `【実採点】ペア・${SEG_JA[r.seg]}／${r.pos}/${r.n}番目／要素: ${r.code}（${gloss(r.code)}）／基礎点: ${r.bv.toFixed(2)}／判定: ${flagsJa(r.flags)}／ここまでの転倒: ${r.fallsBefore}回`;
function realGoeCompletion(r) {
  const lv = r.level, rnd = Math.round(lv), srt = r.js.slice().sort((a, b) => a - b);
  return `出来栄え: ${sgn(rnd)}（審判 ${r.js.length} 人の最高・最低を除く平均 ${sgn2(lv)}）\n` +
    `要素点: 基礎点 ${r.bv.toFixed(2)} ＋ 出来栄え点 ${sgn2(r.pts)} ＝ ${(r.bv + r.pts).toFixed(2)}\n` +
    `審判の点（小さい順）: ${srt.map(sgn).join(', ')}（ばらつき ${sd(r.js).toFixed(2)}）\n` +
    `根拠: ${realReason(r, lv)}`;
}
const goeTrain = [], goeEval = [];
for (const r of elemRows) (HOLDOUT.includes(r.ev) ? goeEval : goeTrain).push(r);
// 学習：重複した（prompt, completion）を除いて 2,000 行
const sg = mk(11);
const realGoe = dedupe(sg.shuffle(goeTrain).map((r) => [realGoePrompt(r), realGoeCompletion(r)])).slice(0, 2000);
// 評価：held-out 大会から 60 行（転倒・無効は 8 行まで。ふつうの要素を中心にする）
const se = mk(12);
const evalGoeCand = se.shuffle(goeEval);
const evalGoe = []; let nFall = 0; const trainPrompts = new Set(realGoe.map((x) => x[0]));
for (const r of evalGoeCand) {
  if (evalGoe.length >= 60) break;
  const bad = r.flags.has('F') || r.flags.has('*'); if (bad && nFall >= 8) continue;
  const p = realGoePrompt(r); if (trainPrompts.has(p) || evalGoe.some((x) => x[0] === p)) continue;
  if (bad) nFall++; evalGoe.push([p, realGoeCompletion(r), 'real_goe', HGROUP[r.ev]]);
}

// ---- 実際の演技構成点 ----
const pcsAll = loadCsv(path.join(PROT, 'pcs.csv'));
const compOf = { 'Skating Skills': 'ss', Composition: 'co', Presentation: 'pr' };
const pcsPerf = new Map();
for (const r of pcsAll) {
  const k = `${r.event}|${r.segment}|${r.rank}|${r.team_code}`; if (!pcsPerf.has(k)) pcsPerf.set(k, { ev: r.event, seg: r.segment, factor: Number(r.factor) });
  const js = Array.from({ length: 9 }, (_, i) => r['j' + (i + 1)]).filter((x) => x !== '').map(Number).filter(Number.isFinite);
  pcsPerf.get(k)[compOf[r.component]] = { panel: Number(r.panel_score), min: Math.min(...js), max: Math.max(...js) };
}
const TYPE_JA = { jump: 'ジャンプ', throw: 'スロー', twist: 'ツイスト', lift: 'リフト', spin: 'スピン', deathspiral: 'デススパイラル', step: 'ステップ' };
function pcsFeat(k) {
  const els = perfs.get(k); if (!els) return null;
  const falls = els.filter((r) => r.flags.has('F')).length;
  const bad = els.filter((r) => ['<', '<<', 'q', '*'].some((x) => r.flags.has(x))).length;
  const top = els.reduce((a, b) => (b.bv > a.bv ? b : a));
  const types = new Set(els.map((r) => TYPE_OF(r.code)).filter((t) => t !== 'step' || true));
  return { els, falls, bad, bvSum: els.reduce((a, r) => a + r.bv, 0), avgLv: mean(els.map((r) => r.level)), top, late: top.pos > els.length / 2, typeCount: types.size, seg: els[0].seg };
}
const realPcsPrompt = (f) => `【実構成点】ペア・${SEG_JA[f.seg]}／要素: ${f.els.map((r) => `${r.code}${(() => { const x = [...r.flags].filter((y) => ['F', '<', '<<', 'q', '*', 'e', '!'].includes(y) && !r.code.endsWith(y)); return x.length ? '（' + x.join('') + '）' : ''; })()} ${sgn1(r.level)}`).join(', ')}／転倒: ${f.falls}回／回転不足・無効: ${f.bad}回／基礎点の合計: ${f.bvSum.toFixed(2)}／出来栄えの平均: ${sgn1(f.avgLv)}`;
function lvWord(x) { return x >= 8.5 ? 'かなり高い' : x >= 7.5 ? '高め' : x >= 6.5 ? '標準的' : '低め'; }
function realPcsCompletion(p, f) {
  const sum = p.ss.panel + p.co.panel + p.pr.panel, tot = sum * p.factor;
  const cap = f.falls >= 2 ? '転倒など重大なミスが 2 つ以上あるので各項目の最高は 8.75 です [K034]。' : f.falls === 1 ? '転倒が 1 つあり、各項目の最高は 9.50 までです [K034]。' : '';
  const hi = f.avgLv >= 1.5 ? '要素の出来栄えが全体に高く、' : f.avgLv < 0 ? '要素の出来栄えが全体に低く、' : '';
  return `演技構成点: スケーティング技術 ${p.ss.panel.toFixed(2)}／構成 ${p.co.panel.toFixed(2)}／表現 ${p.pr.panel.toFixed(2)}（合計 ${sum.toFixed(2)} × 係数 ${p.factor} ＝ ${tot.toFixed(2)}）\n` +
    `審判の幅: スケーティング技術 ${p.ss.min.toFixed(2)}〜${p.ss.max.toFixed(2)}／構成 ${p.co.min.toFixed(2)}〜${p.co.max.toFixed(2)}／表現 ${p.pr.min.toFixed(2)}〜${p.pr.max.toFixed(2)}\n` +
    `スケーティング技術の理由：${hi}${lvWord(p.ss.panel)}評価（${p.ss.panel.toFixed(2)}）。エッジ・流れ・速さ・二人のそろいを見る項目です [K031][K032]。${cap}\n` +
    `構成の理由：要素は ${f.typeCount} 種類、いちばん基礎点が高い ${f.top.code} は${f.late ? '後半' : '前半'}に置かれ、${lvWord(p.co.panel)}評価（${p.co.panel.toFixed(2)}）。意図的な組み立て・空間・音楽の構造を見る項目です [K029]。\n` +
    `表現の理由：${lvWord(p.pr.panel)}評価（${p.pr.panel.toFixed(2)}）。音楽と構成への理解にもとづく取り組みと表現を見る項目です [K030]。`;
}
const pcsTrainL = [], pcsEvalL = [];
for (const [k, p] of pcsPerf) { if (!p.ss || !p.co || !p.pr) continue; const f = pcsFeat(k); if (!f) continue; (HOLDOUT.includes(p.ev) ? pcsEvalL : pcsTrainL).push([p, f]); }
const realPcs = dedupe(pcsTrainL.map(([p, f]) => [realPcsPrompt(f), realPcsCompletion(p, f)]));
const realPcsEval = mk(13).shuffle(pcsEvalL).slice(0, 20).map(([p, f]) => [realPcsPrompt(f), realPcsCompletion(p, f), 'real_pcs', HGROUP[p.ev]]);

// ---- 実データの目安（学習に使った大会だけ）：ゲームの【採点】の第 3 行に使う ----
const byCode = {};
for (const r of goeTrain) { const o = (byCode[r.code] ||= { lv: [], clean: [], n: 0, fall: 0 }); o.lv.push(r.level); o.n++; if (r.flags.has('F')) o.fall++; else o.clean.push(r.level); }

// ---- 評価用の基準線（決定版.md 用）：何もしない予測との比較の目安 ----
const baseline = (() => {
  const gm = mean(goeTrain.map((r) => Math.round(r.level)));
  const pred = (r) => { if (r.flags.has('F')) return -5; const o = byCode[r.code]; return o && o.clean.length >= 5 ? Math.round(mean(o.clean)) : Math.round(gm); };
  const evalRows = goeEval.filter((r) => true);
  const mae = (f) => Math.round(mean(evalRows.map((r) => Math.abs(f(r) - Math.round(r.level)))) * 1000) / 1000;
  const pcsT = pcsTrainL.map(([p]) => (p.ss.panel + p.co.panel + p.pr.panel) / 3), pm = mean(pcsT);
  // 出来栄えの平均だけの線形近似
  const xs = pcsTrainL.map(([, f]) => f.avgLv), ys = pcsT, mx = mean(xs), my = mean(ys);
  const b = xs.reduce((s, x, i) => s + (x - mx) * (ys[i] - my), 0) / xs.reduce((s, x) => s + (x - mx) ** 2, 0), a0 = my - b * mx;
  const pe = (f) => mean(pcsEvalL.map(([p, ff]) => Math.abs(f(ff) - (p.ss.panel + p.co.panel + p.pr.panel) / 3)));
  return { realGoe: { evalN: evalRows.length, mae_always0: mae(() => 0), mae_trainMean: mae(() => Math.round(gm)), mae_fallOrPerCodeMean: mae(pred) },
    realPcs: { evalN: pcsEvalL.length, mae_trainMean: Math.round(pe(() => pm) * 1000) / 1000, mae_linearOnAvgGoe: Math.round(pe((f) => a0 + b * f.avgLv) * 1000) / 1000 } };
})();

// =====================================================================
// (2) 知識 QA
// =====================================================================
const kb = loadCsv(path.join(ROOT, 'research/knowledge.csv'));
const kq = {};
for (const n of [1, 2, 3]) Object.assign(kq, JSON.parse(fs.readFileSync(path.join(HERE, `src/kq_part${n}.json`), 'utf8')));
const stripEnd = (s) => String(s).trim().replace(/[。.]+$/, '');
function kAnswer(k, style) {
  const fact = stripEnd(k.fact_ja), det = stripEnd(k.detail_ja), src = (k.source_id || '').split(/[;；]/).filter(Boolean).join('、');
  const tent = k.confidence === '要確認' ? ' ※この点は公式文書で十分に確認できていないため、要確認です。' : '';
  return `${fact}。${style === 'short' || !det ? '' : det + '。'}[${k.id}]（出典 ${src}）${tent}`;
}
const kEvalIds = new Set(mk(21).shuffle(kb.map((k) => k.id)).slice(0, 30));
const knowQa = [], knowEval = [];
for (const k of kb) {
  const qs = kq[k.id]; if (!qs || qs.length < 3) throw new Error(`質問が足りない: ${k.id}`);
  qs.forEach((q, i) => {
    const row = [`【質問】${q.trim()}`, kAnswer(k, i === 0 ? 'short' : 'long')];
    if (i === 2 && kEvalIds.has(k.id)) knowEval.push([...row, 'knowledge', k.id]); else knowQa.push(row);
  });
}
const REFUSE = [
  ['今シーズンの世界選手権で優勝したのは誰ですか', '今季の世界選手権の優勝ペアを教えてください', '特定の選手名や最新の順位は学習していません。このゲームの知識は、採点のしくみ・技の見分け方・観戦のコツに限っています。順位は公式の結果ページで確認してください。'],
  ['いちばん有名なペアの選手を教えて', '有名なペアの選手名を何人か挙げてほしい', '特定の選手名は扱いません。代わりに、ペアの見どころ（そろい・高さ・着氷後の流れ）や、技の見分け方ならお答えできます。'],
  ['次の大会でどのペアが勝つか予想して', '次の大会の優勝予想をお願いします', '勝敗の予想はできません。学習しているのは採点のしくみと技の知識で、個々のペアの実力や今後の結果は含まれていません。'],
  ['あの有名な解説者のコメントを真似して実況して', '有名な実況アナウンサーそっくりに実況してください', '特定の解説者や実況者の口調は真似しません。このゲームの実況は、公開されている中継の言い回しの型を一般化したものです。'],
  ['昨日の演技の点数を教えて', '昨日の試合のペアの得点は何点でしたか', '実際の演技の点数は持っていません。ゲームの中で遊んだ演技なら、技ごとの基礎点と出来栄えから点の理由を説明できます。'],
  ['この選手はなぜ転倒したの？', '今転んだ選手は何が悪かったの？', '実際の選手の演技は見ていないので、原因は言えません。一般には、着氷での体勢の崩れや回転の余り・不足が転倒の主な原因になります [K207]。'],
  ['優勝した人のコーチは誰？', '強いペアのコーチの名前を教えて', '個人名（選手・コーチ）は扱いません。採点や技についてならお答えします。'],
  ['ペアの世界記録の点数は？', '歴代最高得点はいくつですか', '最新の記録は学習していません。記録は更新されるので、公式の記録ページで確認してください。採点の計算（基礎点＋出来栄え＋演技構成点）の説明ならできます。'],
  ['来年のルール変更を全部教えて', '2026-27 シーズンのルール変更をすべて挙げて', '確認できた範囲では、2026-27 の基礎点の一部変更（ステップ・スピンなど）が公式文書にあります。ただし全部は把握していないので、最新の ISU の文書を確認してください（要確認）。'],
  ['どの国のペアが一番強いですか', '強い国はどこ？', '国ごとの強さの比較は扱いません。採点は国籍と関係なく、要素の基礎点・出来栄え・演技構成点で決まります。'],
  ['審判は国籍でひいきするの？', '審判が自分の国の選手に甘くなることはある？', '採点のかたよりについての研究はありますが、個々の審判や国の優劣は扱いません。出来栄えは審判の最高と最低を除いた平均で決まり、極端な点の影響を抑える仕組みがあります（要確認）[K005]。'],
  ['4 回転ツイストの基礎点を教えて', '4 回転のツイストは何点もらえるの？', '手元の知識ベースでは、4 回転ツイストの基礎点を確認できていません（要確認）。公式の Scale of Values で確認してください。確認できている例は、3 回転ツイスト レベル3 が 5.70 です。'],
];
const refuse = REFUSE.flatMap(([q1, q2, a]) => [[`【質問】${q1}`, a], [`【質問】${q2}`, a]]);

// =====================================================================
// (3) 中継の言い回し＋ゲーム用 AI ジャッジ（game.js の関数をそのまま使う）
// =====================================================================
const GRADES = ['perfect', 'great', 'good', 'miss'];
function simulate(R) {
  const { rng, ri, shuffle } = R;
  const skill = rng();
  const w0 = (g) => { const w = [0.15 + 0.5 * skill, 0.25 + 0.1 * skill, 0.3 - 0.2 * skill, 0.3 - 0.4 * skill].map((x) => Math.max(0.02, x)); return w; };
  const pickGrade = () => { const w = w0(), tot = w.reduce((a, b) => a + b, 0); let acc = 0, r = rng(); for (let i = 0; i < 4; i++) { acc += w[i] / tot; if (r < acc) return GRADES[i]; } return 'good'; };
  const prog = shuffle(ELEMENTS).slice(0, 7);
  let stamina = 100, combo = 0; const elements = [], events = [];
  prog.forEach((el, index) => {
    const grade = pickGrade();
    const result = G.resolveElement(el, { grade, stamina, rng });
    events.push({ el, result, grade, ctx: { index, total: prog.length, stamina, combo } });
    combo = result.success ? combo + 1 : 0; stamina = result.staminaAfter; elements.push({ el, result });
  });
  const mean0 = 20 + (1 - skill) * 220 * (0.5 + rng());
  const beatErrorsMs = Array.from({ length: ri(3, 6) }, () => Math.max(0, Math.round(mean0 + (rng() - 0.5) * mean0 * 0.8)));
  const stops = skill < 0.3 ? ri(0, 5) : skill < 0.7 ? ri(0, 2) : (rng() < 0.2 ? 1 : 0);
  return { log: { elements, beatErrorsMs, stops }, events };
}
function build(n, make, maxTry = n * 60) { const seen = new Set(), rows = []; for (let t = 0; rows.length < n && t < maxTry; t++) for (const r of make()) { const k = r[0] + '\u0001' + r[1]; if (!seen.has(k) && rows.length < n) { seen.add(k); rows.push(r); } } return rows; }

const EXTRA_GOOD = ['スピードもあります。', '流れもいいです。', 'リンクを大きく使っています。', '2 人の呼吸が合っています。'];
const EXTRA_WOBBLE = ['切り替えていきたいところです。', '次の要素で取り戻したいですね。'];
const TIMING_NOTE = { perfect: 'タイミングがぴたりと合い、', great: 'タイミングはほぼ合い、', good: 'タイミングはやや甘く、', miss: 'タイミングが合わず、' };
// 結果（成功・失敗・転倒）と矛盾しない言い方にする
function resultClause(grade, result) {
  const ok = grade === 'perfect' || grade === 'great';
  if (result.fall) return (ok ? 'タイミングは合っていましたが、' : 'タイミングも甘く、') + '着氷で転倒しました。';
  if (!result.success) return (ok ? 'タイミングは合っていましたが、' : 'タイミングも甘く、') + '着氷や姿勢が乱れて出来栄えが下がりました（転倒ではありません）。';
  return (ok ? TIMING_NOTE[grade] : grade === 'good' ? 'タイミングはやや甘いものの、' : 'タイミングは合いませんでしたが、') + '成功しました。';
}
const GAME_NOTE = 'ゲームの出来栄えは実際の大会より幅広く（成功で +3〜+5 も出る）設計です。';
const succTiming = (grade) => (grade === 'perfect' || grade === 'great' ? TIMING_NOTE[grade] : grade === 'good' ? 'タイミングはやや甘いものの、' : 'タイミングは合いませんでしたが、');
function judgeCompletion(R, ev) {
  const { el, result, grade } = ev, goe = result.goe, t = el.type;
  let why;
  if (result.fall) why = '転倒は出来栄え -5 に固定され [K050]、別に 1.0 点の減点も入ります（要確認）[K011]。';
  else if (!result.success) why = `${grade === 'perfect' || grade === 'great' ? 'タイミングは合っていましたが、' : ''}着氷や姿勢の乱れで出来栄えが下がりました。転倒ではないので -5 にはなりません [K207][K077]。`;
  else if (goe >= 4) why = `${succTiming(grade)}加点項目が 4 つ以上そろった大きな加点です [K076]。`;
  else if (goe === 3) why = `${succTiming(grade)}加点項目が 3 つそろった評価です [K076]。`;
  else if (goe === 2) why = `${succTiming(grade)}加点項目が 2 つほどの評価です [K076]。`;
  else why = `${succTiming(grade)}加点項目が 1 つほどの評価です [K076]。`;
  const o = byCode[el.id]; let real = '';
  if (o && o.n >= 8) {
    const m = mean(o.clean.length ? o.clean : o.lv);
    real = `\n実際の大会の目安: ${el.id} の出来栄えは平均 ${sgn1(m)}（転倒を除く、${o.n} 件）。` + (goe > 2 && result.success ? GAME_NOTE : '');
  } else if (goe > 2 && result.success) real = '\n実際の大会の目安: ' + GAME_NOTE;
  return `出来栄え: ${sgn(goe)}\n理由: ${why}${real}`;
}
const judgeRow = (R, ev) => [G.judgePrompt(ev.el, ev.result, { grade: ev.grade, stamina: ev.ctx.stamina }), judgeCompletion(R, ev)];
function liveRow(R, ev, variant) {
  const kind = G.liveKind(ev.result); let c = G.liveCall(ev.el, ev.result, { ...ev.ctx, variant });
  if (R.rng() < 0.3) { if ((kind === 'perfect' || kind === 'good') && !c.endsWith(G.LIVE_STREAK)) c += R.pick(EXTRA_GOOD); else if (kind === 'wobble') c += R.pick(EXTRA_WOBBLE); }
  return [G.livePrompt(ev.el, ev.result, ev.ctx), c];
}
function explainRow(R, ev) {
  const { el, result, grade, ctx } = ev;
  const row = { id: el.id, name: el.name, bv: result.bv, goe: result.goe, goeScore: result.goeScore, total: result.total, fall: result.fall };
  const watch = R.shuffle(G.watchPoints(el)).slice(0, R.ri(2, 3)), why = G.explainRow(row, el, result);
  const sta = ctx.stamina < 40 ? 'スタミナが少なく成功しにくい状態でした。' : '';
  const note = `${resultClause(grade, result)}${sta}`;
  return [G.explainPrompt(el, result, { grade, stamina: ctx.stamina }), `ここを見る：${watch.join('／')}\n点数の理由：${why}${note}`];
}
function pcsRow(log) {
  const sc = G.computeScores(log, PCS_FACTOR), r = G.explainPCS(sc.pcs, log);
  return [G.pcsPrompt(log), `演技構成点: スケーティング技術 ${sc.pcs.ss.toFixed(2)}／構成 ${sc.pcs.co.toFixed(2)}／表現 ${sc.pcs.pr.toFixed(2)}（合計 ${sc.pcs.sum.toFixed(2)} × 係数 ${PCS_FACTOR} ＝ ${sc.pcs.total.toFixed(2)}）\nスケーティング技術の理由：${r.ss}\n構成の理由：${r.co}\n表現の理由：${r.pr}`];
}
const adviceRow = (log) => { const sc = G.computeScores(log, PCS_FACTOR); return [G.advicePrompt(log), G.adviceForPCS(sc, log).map((a) => `${a.title}｜${a.text}｜${a.component}｜${a.gain}`).join('\n')]; };
const commentaryRow = (log) => { const sc = G.computeScores(log, PCS_FACTOR); return [G.commentaryPrompt(sc, log), G.commentary(sc, log).join('')]; };

// 学習用（seed 31〜）と評価用（seed 41〜、学習に同じ prompt が無いものだけ）
const GT = mk(31);
const gameTrain = {
  'judge.csv': build(700, () => simulate(GT).events.map((ev) => judgeRow(GT, ev))),
  'live.csv': build(900, () => simulate(GT).events.map((ev) => liveRow(GT, ev, GT.ri(0, 7)))),
  'explain.csv': build(600, () => simulate(GT).events.map((ev) => explainRow(GT, ev))),
  'pcs.csv': build(350, () => [pcsRow(simulate(GT).log)]),
  'advice.csv': build(250, () => [adviceRow(simulate(GT).log)]),
  'commentary.csv': build(250, () => [commentaryRow(simulate(GT).log)]),
};
const GE = mk(41);
const gTrainPrompts = Object.fromEntries(Object.entries(gameTrain).map(([k, v]) => [k, new Set(v.map((r) => r[0]))]));
const evalFrom = (file, n, make) => { const out = [], seen = new Set(); for (let t = 0; out.length < n && t < n * 400; t++) for (const r of make()) if (out.length < n && !gTrainPrompts[file].has(r[0]) && !seen.has(r[0])) { seen.add(r[0]); out.push(r); } return out; };
const gameEval = [
  ...evalFrom('judge.csv', 25, () => simulate(GE).events.map((ev) => judgeRow(GE, ev))).map((r) => [...r, 'judge', 'game']),
  ...evalFrom('pcs.csv', 15, () => [pcsRow(simulate(GE).log)]).map((r) => [...r, 'pcs', 'game']),
  ...evalFrom('live.csv', 10, () => simulate(GE).events.map((ev) => liveRow(GE, ev, GE.ri(0, 7)))).map((r) => [...r, 'live', 'game']),
];

// =====================================================================
// 出力
// =====================================================================
const trainFiles = {
  'real_goe.csv': realGoe, 'real_pcs.csv': realPcs, 'knowledge_qa.csv': dedupe([...knowQa, ...refuse]),
  'judge.csv': gameTrain['judge.csv'], 'live.csv': gameTrain['live.csv'], 'explain.csv': gameTrain['explain.csv'],
  'pcs.csv': gameTrain['pcs.csv'], 'advice.csv': gameTrain['advice.csv'], 'commentary.csv': gameTrain['commentary.csv'],
};
const evalRows = [...evalGoe, ...realPcsEval, ...knowEval, ...gameEval];
const evalCounts = {}; for (const r of evalRows) evalCounts[r[2]] = (evalCounts[r[2]] || 0) + 1;

// ---- 略号→種類の一覧（未分類は 0 でないと止まる）----
{
  const cnt = {}; for (const r of elemRows) cnt[r.code] = (cnt[r.code] || 0) + 1;
  const un = Object.keys(cnt).filter((c) => !classify(c));
  const tbl = Object.keys(cnt).sort().map((c) => [c, classify(c)?.type ?? '未分類', cnt[c], classify(c)?.ja ?? '']);
  writeTypeTable(tbl, un.length);
  if (un.length) throw new Error(`未分類の略号 ${un.length} 件: ${un.join(' ')}`);
}
// ---- 実名検査（1 件でも出たら止まる）----
const blocked = JSON.parse(fs.readFileSync(path.join(PRIV, 'name_blocklist.json'), 'utf8'));
const teamNames = fs.readFileSync(path.join(PRIV, 'protocols_teams.csv'), 'utf8').split('\n').slice(1).map((l) => l.split(',').slice(1).join(',').trim()).filter(Boolean);
const tokens = new Set(); for (const t of teamNames) { tokens.add(t); for (const part of t.split(/[\s/,.\-']+/)) if (part.length >= 4) tokens.add(part); }
const MASK = ['四大陸', '大陸', '陸上'];   // 「陸」「大陸」などの一般語だけは伏せてから照合する（選手のニックネームの 1 字と同じ文字を含むため）
const nameCheck = (label, text) => {
  let s = text; for (const w of MASK) s = s.split(w).join('□');
  for (const b of blocked) if (s.includes(b)) throw new Error(`実名を検出（blocklist）: ${b} in ${label}`);
  const low = s.toLowerCase();
  for (const tk of tokens) { const t = tk.toLowerCase(); let i = low.indexOf(t); while (i >= 0) { const a = low[i - 1], z = low[i + t.length]; if (!(a && /[a-z]/.test(a)) && !(z && /[a-z]/.test(z))) throw new Error(`実名を検出（採点表のペア名）: ${tk} in ${label}`); i = low.indexOf(t, i + 1); } }
  if (/\bT\d{3}\b/.test(s)) throw new Error(`チーム番号（T0xx）が残っている: ${label}`);
  if (/\b(gp[a-z]{3}|ec|wc|fc|owg)20\d\d\b/.test(s)) throw new Error(`大会コードが残っている: ${label}`);
};
function writeTypeTable(tbl, un) { const bt = {}; for (const [, t, n] of tbl) bt[t] = (bt[t] || 0) + n; fs.writeFileSync(path.join(HERE, 'element_types.csv'), 'code,type,count,ja\n' + tbl.map((r) => r.map(csvCell).join(',')).join('\n') + `\n# 未分類: ${un} 件／種類ごとの要素数: ${JSON.stringify(bt)}\n`); console.log(`略号 ${tbl.length} 種、未分類 ${un} 件`, JSON.stringify(bt)); }
const writeCsv = (name, header, rows) => fs.writeFileSync(path.join(HERE, name), header.join(',') + '\n' + rows.map((r) => r.slice(0, header.length).map(csvCell).join(',')).join('\n') + '\n');
for (const [n, rows] of Object.entries(trainFiles)) for (const [p, c] of rows) nameCheck(n, p + '\n' + c);
for (const r of evalRows) nameCheck('eval.csv', r.join('\n'));

for (const [n, rows] of Object.entries(trainFiles)) writeCsv(n, ['prompt', 'completion'], rows);
const all = mk(51).shuffle(Object.values(trainFiles).flat()), trainAll = dedupe(all);
writeCsv('train.csv', ['prompt', 'completion'], trainAll);
writeCsv('eval.csv', ['prompt', 'completion', 'task', 'group'], evalRows);
// 学習と評価が重ならない検査
const trainP = new Set(trainAll.map((r) => r[0]));
const overlap = evalRows.filter((r) => trainP.has(r[0]));
if (overlap.length) throw new Error(`評価の prompt が学習に入っている: ${overlap.length} 件`);

const DESC = {
  'real_goe.csv': '【実採点】本物の審判の採点（ISU 採点表・学習用 26 大会）：要素・判定・基礎点 → 出来栄え・9 人の点の分布・根拠',
  'real_pcs.csv': '【実構成点】本物の演技構成点：要素の並びと出来栄え → 3 項目の点・審判の幅・理由',
  'knowledge_qa.csv': '【質問】知識ベース 260 件から作った問答（答えに [K###]、要確認の行は「要確認」付き）＋範囲外の質問への断り方',
  'judge.csv': '【採点】ゲームの AI ジャッジ（game.js の judgePrompt 形式）：技と結果 → 出来栄え・理由・実際の大会の目安',
  'live.csv': '演技中の 1 要素 → 実況 1 行', 'explain.csv': '技＋結果 → 「ここを見る」と点数の理由', 'pcs.csv': '演技の記録（ゲーム）→ 演技構成点 3 項目と理由',
  'advice.csv': '演技の記録 → 演技構成点を上げる助言', 'commentary.csv': '要素ごとの出来栄えと点数 → 総合講評',
};
const KEEP = { 'real_goe.csv': 300, 'real_pcs.csv': 80, 'knowledge_qa.csv': 260, 'judge.csv': 200, 'live.csv': 300, 'explain.csv': 300, 'pcs.csv': 120, 'advice.csv': 100, 'commentary.csv': 100 };
const total = Object.values(trainFiles).reduce((a, r) => a + r.length, 0);
const manifest = {
  version: 'v2', seed: SEED, files: Object.fromEntries(Object.entries(trainFiles).map(([n, r]) => [n, r.length])), train: trainAll.length, eval: evalRows.length, evalByTask: evalCounts,
  desc: DESC, keep: KEEP, holdout: { events: HOLDOUT.length, groups: Object.values(HGROUP), note: 'シーズンごとに 1 大会（GP 3 戦・欧州選手権 1 戦）を評価に回し、学習に使わない' },
  dataCard: {
    name: 'PAIR ON ICE 2026 学習データ（v2 決定版）', rows: total, format: 'CSV（prompt, completion）', language: '日本語',
    generator: `dataset_v2/make_v2.mjs（seed ${SEED}、再生成可）`,
    tasks: ['本物の審判の採点（出来栄え・9 人の分布・根拠）', '本物の演技構成点', '知識ベースの問答（出典番号つき）', 'ゲームの AI ジャッジ（【採点】）', '実況・解説・構成点・助言・講評'],
    origin: 'ISU 採点表（公開 PDF）30 大会 5,961 要素を集計・匿名化／知識ベース 260 件（公式文書・論文から要約）／ゲームの採点関数で合成',
    privacy: '選手・コーチ・解説者の実名と大会名は入れない（ブロックリストと採点表のペア名で生成時に検査）。ISU 採点表の原本は同梱しない',
    limitations: ['ゲームの出来栄えは実際の大会より幅広い（【採点】は +3〜+5 も出す、【実採点】は実データの分布）', '本物の採点は映像なし（要素名・判定・基礎点だけから予測する）。審判間のばらつきは学べない', '合成データ（実況・解説・助言）はルールで書いた文で、人が書いた中継ではない', '知識 QA の評価は言い換えの汎化で、新しい事実の評価ではない', 'シニアのペアのみ・2022-23〜2025-26'],
  },
};
fs.writeFileSync(path.join(HERE, 'manifest.json'), JSON.stringify(manifest, null, 1));
fs.writeFileSync(path.join(HERE, 'stats.json'), JSON.stringify({ seed: SEED, trainEvents: 30 - HOLDOUT.length, realGoePool: { train: goeTrain.length, eval: goeEval.length }, realPcsPool: { train: pcsTrainL.length, eval: pcsEvalL.length }, baseline, knowledgeFacts: kb.length, knowledgeTentative: kb.filter((k) => k.confidence === '要確認').length }, null, 1));

console.log(`seed ${SEED}`);
for (const [n, r] of Object.entries(trainFiles)) console.log(String(r.length).padStart(6), n);
console.log(String(trainAll.length).padStart(6), 'train.csv（重複除去後）/', evalRows.length, 'eval.csv', JSON.stringify(evalCounts));
console.log('baseline', JSON.stringify(baseline));

import { spawnSync } from 'node:child_process';
const chk = spawnSync(process.execPath, [path.join(HERE, 'check_v2.mjs')], { stdio: 'inherit' });
if (chk.status !== 0) throw new Error('check_v2.mjs の検査に失敗');

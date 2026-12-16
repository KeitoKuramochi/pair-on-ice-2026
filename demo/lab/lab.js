// lab.js - 学習モデルの見せ場（S1〜S6）のロジック。ブラウザでも Node でも動く。画面は持たない。
// データは lab/*.json（build_lab.mjs が作る。eval_models.mjs が実測で書き換える）。
import * as G from '../game.js';
import { ELEMENTS } from '../data.js';

// ---------- 乱数（seed 固定）----------
function hash(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const gauss = (rng) => Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());
const round2 = (x) => Math.round(x * 100) / 100 + 0;
const sgn = (x) => (x >= 0 ? '+' : '') + x;
function shuffled(arr, rng) { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

// ---------- データの読み込み ----------
const lab = { spread: null, outputs: null, results: null, info: null, index: null, knowledge: null, search: null, ksearch: null };

export async function loadLab(base = 'lab/') {
  const names = ['spread', 'model_outputs', 'results', 'dataset_info', 'index', 'knowledge'];
  const isNode = typeof process !== 'undefined' && !!process.versions?.node && typeof window === 'undefined';
  const read = async (n) => {
    try {
      if (isNode) {
        const fs = await import('node:fs/promises'), url = await import('node:url'), path = await import('node:path');
        const dir = base === 'lab/' ? url.fileURLToPath(new URL('./', import.meta.url)) : base;
        return JSON.parse(await fs.readFile(path.join(dir, n + '.json'), 'utf8'));
      }
      const u = base === 'lab/' ? new URL(`./${n}.json`, import.meta.url) : base + n + '.json';
      const r = await fetch(u); return r.ok ? await r.json() : null;
    } catch { return null; }
  };
  const [spread, outputs, results, info, index, knowledge] = await Promise.all(names.map(read));
  Object.assign(lab, { spread, outputs, results, info, index, knowledge, search: null, ksearch: null });
  if (outputs?.items) lab.outMap = new Map(outputs.items.map((x) => [x.key, x])); else lab.outMap = null;
  return { spread: !!spread, outputs: !!outputs, results: !!results, info: !!info, index: !!index, knowledge: !!knowledge };
}

// ---------- 近さ検索（文字 2-gram の TF-IDF、転置索引）----------
const grams = (s) => { const t = String(s).replace(/[\s／:：、。（）()「」]+/g, ''); const m = new Map(); for (let i = 0; i < t.length - 1; i++) { const g = t.slice(i, i + 2); m.set(g, (m.get(g) || 0) + 1); } return m; };
function buildSearch(docs) {
  const df = new Map(), tfs = docs.map((d) => { const g = grams(d); for (const k of g.keys()) df.set(k, (df.get(k) || 0) + 1); return g; });
  const N = docs.length, idf = new Map([...df].map(([k, v]) => [k, Math.log(1 + N / v)]));
  const post = new Map(), norm = new Float64Array(N);
  tfs.forEach((g, i) => {
    let n = 0;
    for (const [k, tf] of g) { const w = (1 + Math.log(tf)) * idf.get(k); n += w * w; let p = post.get(k); if (!p) post.set(k, p = []); p.push([i, w]); }
    norm[i] = Math.sqrt(n) || 1;
  });
  return { idf, post, norm, N };
}
function query(S, text, k) {
  const q = grams(text), sc = new Float64Array(S.N); let qn = 0;
  for (const [g, tf] of q) {
    const idf = S.idf.get(g); if (idf === undefined) continue;
    const w = (1 + Math.log(tf)) * idf; qn += w * w;
    for (const [i, dw] of S.post.get(g)) sc[i] += w * dw;
  }
  qn = Math.sqrt(qn) || 1;
  const top = [];
  for (let i = 0; i < S.N; i++) if (sc[i] > 0) { const s = sc[i] / (S.norm[i] * qn); if (top.length < k || s > top[top.length - 1].s) { top.push({ i, s }); top.sort((a, b) => b.s - a.s); if (top.length > k) top.pop(); } }
  return top;
}
export function nearestExamples(text, k = 3) {
  if (!lab.index?.rows?.length) return [];
  if (!lab.search) lab.search = buildSearch(lab.index.rows.map((r) => r.p));
  return query(lab.search, text, k).map(({ i, s }) => { const r = lab.index.rows[i]; return { prompt: r.p, completion: r.c, score: Math.round(s * 1000) / 1000, file: r.f }; });
}
// 「この判断は学習データのこの 3 件に近い」用：場面から学習データと同じ形の prompt を作って検索する
export function nearestForElement(el, result, ctx = {}, k = 3) {
  return nearestExamples(G.judgePrompt(el, result, ctx), k);
}

// ---------- S1 AI ジャッジ席 ----------
const DEFAULT_SPREAD = { sample: true, source: '仮の値（ISU プロトコルの実測に差し替え可）',
  byType: { jump: { sd: 0.8 }, throw: { sd: 0.9 }, twist: { sd: 0.85 }, lift: { sd: 0.7 }, spin: { sd: 0.7 }, deathspiral: { sd: 0.6 }, step: { sd: 0.6 } },
  judgeBias: [-0.25, 0.1, 0, 0.2, -0.1, 0.3, -0.2, 0.05, 0.15], fallSd: 0.35 };
const spreadOf = () => lab.spread || DEFAULT_SPREAD;

// ISU の加点項目（positive aspects）に沿った短文。id は種類ごと
const PLUS = {
  jump: [['j1', '高さと幅（距離）が十分にある'], ['j2', '踏み切りと着氷がきれい'], ['j3', '空中の姿勢が最初から最後まで良い'], ['j4', '2 人のタイミング・高さ・位置がそろっている'], ['j5', '着氷のあとスピードと流れが残っている'], ['j6', '曲の流れに合っている'], ['j7', '入りが独創的・難しい']],
  throw: [['t1', '投げが楽に見え、高さと距離が十分'], ['t2', '踏み切りと着氷がきれい'], ['t3', '空中の姿勢が良い'], ['t4', '着氷のあとスピードと流れが残っている'], ['t5', '男性と女性の動きがそろっている'], ['t6', '曲の流れに合っている']],
  twist: [['w1', '女性の高さと距離が十分にある'], ['w2', '空中の回転が速く姿勢が良い'], ['w3', 'キャッチがやわらかく安定している'], ['w4', '入りと出のスピードが落ちない'], ['w5', '2 人のそろいと曲への合い方が良い']],
  lift: [['l1', '上げ下げがなめらかで楽に見える'], ['l2', '姿勢の変化が難しく安定している'], ['l3', '入りから降ろしまでスピードと流れがある'], ['l4', '男性の軸が安定し、リンクを大きく使えている'], ['l5', '曲の流れに合っている']],
  spin: [['s1', '回転が速く、加速がある'], ['s2', '軸が安定している'], ['s3', '姿勢の変化がなめらか'], ['s4', '2 人の軸・速さ・ポジションがそろっている'], ['s5', '曲の流れに合っている']],
  deathspiral: [['d1', '女性の姿勢が低く深い'], ['d2', '男性の軸が安定している'], ['d3', '回転の速さが最後まで保たれる'], ['d4', '入りと出がなめらか'], ['d5', '曲の流れに合っている']],
  step: [['p1', '曲の細かい部分まで表現している'], ['p2', '2 人の動きとターンがそろっている'], ['p3', '難しいターンを全身を使ってこなしている'], ['p4', 'スピードとエネルギーが最後まで落ちない'], ['p5', 'リンクを大きく使えている']],
};
const MINUS = {
  jump: [['jm1', '着氷が乱れ、流れが止まった'], ['jm2', '2 人のタイミングや着氷がそろわなかった'], ['jm3', '回転が足りない、または踏み切りが不安定']],
  throw: [['tm1', '着氷が乱れ、流れが止まった'], ['tm2', '投げの距離や高さが足りない'], ['tm3', '回転が足りない、または踏み切りが合わなかった']],
  twist: [['wm1', '高さが足りない'], ['wm2', 'キャッチが固く、スピードが落ちた'], ['wm3', '回転が足りない']],
  lift: [['lm1', '姿勢が崩れ、降ろしで流れが止まった'], ['lm2', 'スピードが落ちて、リンクを使えなかった'], ['lm3', '上げ下げがぎこちない']],
  spin: [['sm1', '軸がぶれた、または速さが落ちた'], ['sm2', '2 人の軸や速さがそろわなかった'], ['sm3', '姿勢の変化がぎこちない']],
  deathspiral: [['dm1', '姿勢が浅い'], ['dm2', '回転の速さが落ちた'], ['dm3', '入りか出で軸が乱れた']],
  step: [['pm1', '曲に遅れた、または止まった'], ['pm2', '2 人の動きがそろわなかった'], ['pm3', 'スピードが落ちた']],
};
const FALL_BULLET = ['fall', '転倒（出来栄え −5 になる）'];

// 9 人の出来栄え。ルールの goe を中心に、実際の審判のばらつきに似せて分ける（seed 固定）
export function judgePanel(el, result, opts = {}) {
  const sp = spreadOf(), type = el.type in sp.byType ? el.type : 'jump';
  const center = opts.goe != null ? clamp(Math.round(opts.goe), -5, 5) : result.goe;
  const model = opts.model || (opts.goe != null ? 'tuned' : 'rule');
  const rng = mulberry(hash(`${opts.seed ?? 0}|${el.id}|${result.goe}|${result.fall ? 1 : 0}|${model}`));
  const bk = result.fall ? 'fall' : center <= -1 ? 'neg' : center === 0 ? 'zero' : center <= 2 ? 'pos' : 'high';   // build_lab.mjs の帯と同じ
  const sd = Math.max(0.25, sp.sdByType?.[type]?.[bk] ?? (result.fall ? (sp.fallSd ?? 0.35) : sp.byType[type].sd));
  const goes = Array.from({ length: 9 }, (_, i) => {
    let g = Math.round(center + (sp.judgeBias?.[i] ?? 0) + gauss(rng) * sd);
    if (result.fall) g = Math.min(g, -3);                       // 転倒は大きな減点のまま
    else if (center > 0) g = Math.max(g, 0);                    // 成功が減点に飛ばないようにする
    return clamp(g, -5, 5);
  });
  const sorted = goes.slice().sort((a, b) => a - b), trimmed = sorted.slice(1, -1);
  const panelGoe = round2(trimmed.reduce((a, b) => a + b, 0) / trimmed.length);
  // 根拠の項目
  const r2 = mulberry(hash(`b|${el.id}|${center}`)); const bullets = [];
  if (center > 0) {
    const n = Math.min(4, Math.ceil(center / 1.5));
    for (const [id, text] of shuffled(PLUS[el.type] || PLUS.jump, r2).slice(0, n)) bullets.push({ id, text });
  } else {
    if (result.fall || center <= -5) bullets.push({ id: FALL_BULLET[0], text: FALL_BULLET[1] });
    else for (const [id, text] of shuffled(MINUS[el.type] || MINUS.jump, r2).slice(0, center <= -3 ? 2 : 1)) bullets.push({ id, text });
  }
  const reductions = result.fall ? [{ id: 'fall', text: '転倒：演技全体から 1.00 の減点' }] : [];
  return { goes, panelGoe, bullets, reductions, model, sample: !!sp.sample, ...(opts.reason ? { reason: opts.reason } : {}) };
}

// ---------- S2 学習前 / 学習後 ----------
const WRONG_NAMES = ['トリプルルッツ', 'ダブルアクセル', 'トリプルフリップ', 'フライングキャメルスピン', 'シットスピン'];
function sampleOutputs(el, result, seed = 0) {
  const rng = mulberry(hash(`s|${seed}|${el.id}|${result.goe}`)), truth = result.goe;
  // 素のモデル：よくある間違いを正直に再現（範囲外／要素名の取り違え／説明調で長い実況／理由があいまい）
  const kind = Math.floor(rng() * 4);
  let bGoe = clamp(truth + Math.round(gauss(rng) * 1.6), -5, 5), bLine = G.liveCall(el, result, { index: 2, total: 7, stamina: 80, combo: 0, variant: 1 });
  let bJudge = G.explainRow({ id: el.id, name: el.name, bv: el.bv, goe: bGoe, goeScore: result.goeScore, total: result.total, fall: result.fall }, el, result);
  const issues = [];
  if (kind === 0) { bGoe = truth >= 0 ? truth + 3 + Math.floor(rng() * 2) : truth - 3; if (bGoe < -5 || bGoe > 5) issues.push('範囲外'); else bGoe = clamp(bGoe, -5, 5); }
  if (kind === 1) { const w = WRONG_NAMES[Math.floor(rng() * WRONG_NAMES.length)]; bLine = `${w}に入りました。${bLine}`; issues.push('要素名の取り違え'); }
  if (kind === 2) { bLine = `${el.name}は、${el.desc}という技で、一般的には回転数や着氷の安定性、出来栄えなど複数の観点から総合的に評価されると言われています。今回の演技では全体として${truth >= 0 ? '良い' : '課題の残る'}印象でした。`; issues.push('実況が長い・説明調'); }
  if (kind === 3) { bJudge = `全体的に${truth >= 0 ? '良い' : '良くない'}演技だったため、${truth >= 0 ? '高め' : '低め'}の点になりました。`; issues.push('点の理由があいまい'); }
  const bIssues = issues.slice();
  // 学習したモデル：ほぼ正解、たまに ±1
  const tGoe = rng() < 0.78 ? truth : clamp(truth + (rng() < 0.5 ? -1 : 1), -5, 5);
  const row = { id: el.id, name: el.name, bv: el.bv, goe: truth, goeScore: result.goeScore, total: result.total, fall: result.fall };
  return {
    base: { goe: bGoe, line: bLine, judge: bJudge, issues: bIssues },
    tuned: { goe: tGoe, line: G.liveCall(el, result, { index: 2, total: 7, stamina: 80, combo: 0, variant: 0 }), judge: G.explainRow(row, el, result), issues: [] },
  };
}
export function sampleOutputsFor(el, result, seed = 0) { return sampleOutputs(el, result, seed); }

export function compareModels(el, result, ctx = {}) {
  const s = sampleOutputs(el, result, ctx.seed ?? 0), it = lab.outMap?.get(`${el.id}:${result.goe}`);
  let sample = lab.outputs ? lab.outputs.sample !== false : true;   // 見本の JSON なら見本。実測済み(sample:false)でも欠けた項目を見本で補ったら見本
  const pick = (which) => {
    const out = {}, m = it?.[which] || {};
    for (const f of ['goe', 'line', 'judge']) { if (m[f] !== undefined && m[f] !== null && m[f] !== '') out[f] = m[f]; else { out[f] = s[which][f]; sample = true; } }
    out.issues = m.issues ?? (it && lab.outputs.sample === false ? checkIssues(out, el) : s[which].issues);
    return out;
  };
  const base = pick('base'), tuned = pick('tuned');
  const row = { id: el.id, name: el.name, bv: el.bv, goe: result.goe, goeScore: result.goeScore, total: result.total, fall: result.fall };
  return { base, tuned, truth: { goe: result.goe, note: G.explainRow(row, el, result) }, sample };
}
// 実測した出力に対する簡単な点検（範囲外・要素名・長すぎ・あいまい）
export function checkIssues(out, el) {
  const issues = [];
  if (!Number.isInteger(out.goe) || out.goe < -5 || out.goe > 5) issues.push('範囲外');
  if (out.line) {
    const own = [el.name, G.SPOKEN[el.id]].filter(Boolean);
    const others = ELEMENTS.filter((e) => e.id !== el.id).flatMap((e) => [e.name, G.SPOKEN[e.id]]).filter((n) => n && !own.some((o) => o.includes(n) || n.includes(o)));
    if (others.some((n) => out.line.includes(n)) || WRONG_NAMES.some((w) => out.line.includes(w) && !own.some((o) => o.includes(w)))) issues.push('要素名の取り違え');
    if (out.line.length > 90) issues.push('実況が長い・説明調');
  }
  if (out.judge && !/\d/.test(out.judge)) issues.push('点の理由があいまい');
  return issues;
}

// ---------- S5 学習ラボ ----------
export function labSummary() {
  const info = lab.info || { datasets: [], dataCard: {} }, res = lab.results || { sample: true, winRate: null, mae: { base: null, tuned: null }, items: [] };
  return {
    datasets: info.datasets,
    results: { winRate: res.winRate, mae: res.mae, items: res.items, sample: res.sample !== false, ...(res.note ? { note: res.note } : {}), ...(res.measuredAt ? { measuredAt: res.measuredAt } : {}) },
    dataCard: info.dataCard,
  };
}

// ---------- S3 あなた vs AI ジャッジ ----------
// truth は 整数 GOE でも panelGoe（小数）でもよい。0.5 以内ならぴったり、1.5 以内でおしい
export function scoreGuess(guess, truth) {
  const d = Math.abs(Number(guess) - Number(truth));
  if (!Number.isFinite(d)) return { points: 0, label: 'はずれ' };
  if (d <= 0.5) return { points: 3, label: 'ぴったり' };
  if (d <= 1.5) return { points: 1, label: 'おしい' };
  return { points: 0, label: 'はずれ' };
}
// stats = { rounds, points }（1 回 3 点満点）。回数が 0 なら ''
export function titleFor(stats = {}) {
  const n = stats.rounds || 0; if (!n) return '';
  const r = (stats.points || 0) / (3 * n);
  if (r >= 0.85) return '氷上の名ジャッジ';
  if (r >= 0.65) return 'ジャッジ席の常連';
  if (r >= 0.4) return '目利き見習い';
  return '観戦デビュー';
}

// ---------- S6 出典つきの答え ----------
// knowledge.json = [{ id, fact, source, tentative? }]（要確認の行は cites に tentative:true）。ctx.answer があればそれに出典番号を足す。無ければ空の cites
export function citeAnswer(question, ctx = {}) {
  const kb = lab.knowledge;
  if (!Array.isArray(kb) || !kb.length) return { text: ctx.answer || '', cites: [] };
  if (!lab.ksearch) lab.ksearch = buildSearch(kb.map((x) => x.fact));
  const hits = query(lab.ksearch, `${question} ${ctx.el?.name || ''}`, 2).filter((h) => h.s >= 0.12);
  const cites = hits.map((h) => ({ id: kb[h.i].id, fact: kb[h.i].fact, source: kb[h.i].source, ...(kb[h.i].tentative ? { tentative: true } : {}) }));
  const mark = cites.map((c) => `［${c.id}］`).join('');
  const text = ctx.answer ? ctx.answer + mark : (cites.length ? cites.map((c) => c.fact).join(' ') + mark : '');
  return { text, cites };
}

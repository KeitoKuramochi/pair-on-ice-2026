// labdata.js - 見せ場 S1〜S6 のデータ窓口。demo/lab/lab.js（L 担当）があればそれを使い、
// 無い・壊れている・形が違うときは「見本（実測前）」の値で画面を止めない。
// 画面は必ず sample フラグを見て「見本（実測前）」と出す。

let LAB = null, loading = null;
export function loadLabModule() {
  if (!loading) loading = (async () => {
    try { LAB = await import('../lab/lab.js'); try { await LAB.loadLab?.(); } catch (e) { console.warn('loadLab', e); } }
    catch (e) { LAB = null; }
    return LAB;
  })();
  return loading;
}
export const labReady = () => !!LAB;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function rngOf(seedStr) { let a = 2166136261; for (const c of String(seedStr)) a = Math.imul(a ^ c.charCodeAt(0), 16777619); return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const num = (...v) => { for (const x of v) if (typeof x === 'number' && isFinite(x)) return x; return null; };

/* ---------- 加点・減点の項目（見本） ---------- */
const PLUS = {
  jump: ['高さ・距離がある', '着氷後の流れがある', '2人のそろい', '入りが独創的'],
  throw: ['高さ・距離がある', '着氷の流れ', '踏み切りがなめらか', '音楽に合っている'],
  twist: ['高さがある', 'キャッチがやわらかい', '回転の軸がまっすぐ', '2人のそろい'],
  lift: ['姿勢が安定', '降ろしが静か', '速さが落ちない', '音楽に合っている'],
  spin: ['軸がぶれない', '2人の回転がそろう', '姿勢の変化が美しい', '速さがある'],
  deathspiral: ['低さと形', '軸が安定', '回転がなめらか', '入りが独創的'],
  step: ['足さばきが細かい', '2人のそろい', '氷にスピードが残る', '音楽に合っている'],
};
const MINUS = ['回転が足りない', '着氷が乱れた', '流れが止まった', '2人がずれた', '転倒'];

export function sampleJudge(el, result) {
  const r = rngOf(el.id + ':' + result.goe + ':' + (result.fall ? 1 : 0));
  const g = clamp(Math.round(result.goe ?? 0), -5, 5);
  const judges = Array.from({ length: 9 }, () => { const u = r(); return clamp(g + (u < 0.3 ? -1 : u > 0.72 ? 1 : 0), -5, 5); });
  const order = judges.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const lo = order[0][1], hi = order[order.length - 1][1];
  const kept = judges.filter((_, i) => i !== lo && i !== hi), mean = kept.reduce((a, b) => a + b, 0) / kept.length;
  let feats;
  if (g > 0) { const pool = PLUS[el.type] || PLUS.jump; const n = Math.min(pool.length, g >= 3 ? 3 : 2); feats = pool.slice(0, n).map((label) => ({ label, on: true, kind: 'plus' })); }
  else if (g < 0) { const n = result.fall ? [4] : [0, 1, 2, 3].slice(0, Math.min(3, -g)); feats = (result.fall ? [4, 1] : n).map((i) => ({ label: MINUS[i], on: true, kind: 'minus' })); }
  else feats = [{ label: '基礎点どおり', on: true, kind: 'plus' }];
  return { judges, lo, hi, mean, goe: Math.round(mean * 10) / 10, features: feats, sample: true };
}

export function sampleCompare(el, result) {
  const r = rngOf('cmp:' + el.id + ':' + result.goe), g = clamp(result.goe ?? 0, -5, 5);
  const tuned = clamp(g + (r() < 0.8 ? 0 : (r() < 0.5 ? -1 : 1)), -5, 5);
  const base = clamp(Math.max(1, g + 2 + (r() < 0.5 ? 0 : 1)), -5, 5); // 素のモデルは甘め（見本）
  return {
    truth: { goe: g },
    base: { goe: base, issues: ['点の理由があいまい'], text: `${el.name}、とても素晴らしい演技です。全体的にいい出来栄えだと思います。` },
    tuned: { goe: tuned, issues: [], text: result.fall ? `${el.name}、転倒で大きな減点。ここは痛い。` : g >= 2 ? `${el.name}、着氷までぴたり。流れを残して加点です。` : `${el.name}、着氷は無難。加点は小さめ。` },
    sample: true,
  };
}

export function sampleNearest(text, k = 3) {
  const base = [
    ['ジャンプの着氷後も流れが残り、出来栄えは +3 とされた', 0.82], ['2人のそろいが高く評価され、加点が付いた', 0.77], ['着氷が乱れて出来栄えは -1 の評価', 0.71],
    ['回転不足と判定され、基礎点が下がった', 0.66],
  ];
  return base.slice(0, k).map(([t, sim], i) => ({ text: t, sim, id: 'ex' + (i + 1), sample: true }));
}

const SAMPLE_SUMMARY = {
  total: 10547,
  parts: [{ name: '演技構成点', count: 3200 }, { name: 'アドバイス', count: 2647 }, { name: '技の解説', count: 2400 }, { name: '実況', count: 1700 }, { name: '講評', count: 600 }],
  examples: [
    { kind: '実況', prompt: '要素：StSq4／成功／出来栄え +2', completion: '演技冒頭はステップ。しっかり刻んでいます。' },
    { kind: '演技構成点', prompt: '音楽とのずれ平均 71ms／転倒 0 回', completion: 'スケーティング技術 7.00／構成 7.75／表現 8.25' },
    { kind: '技の解説', prompt: '3Tw3／成功／出来栄え +3', completion: '高さとキャッチが決まり、加点が大きい。' },
  ],
  win: { local: null, auto: null }, items: [], note: '', limits: [],
  card: [['出典', '公式放送局の演技字幕（匿名化）・採点表'], ['言語', '日本語'], ['個人名', '学習データ・画面とも匿名化']],
  sample: true,
};

/* ---------- 正規化して返す（L の lab.js / ai.js の形：CONTRACT3 追記（L）） ---------- */
function normJudge(v) {
  const goes = (v.goes || v.judges).map(Number);
  const order = goes.map((x, i) => [x, i]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const lo = order[0][1], hi = order[order.length - 1][1];
  const kept = goes.filter((_, i) => i !== lo && i !== hi), mean = num(v.panelGoe, v.mean) ?? kept.reduce((a, b) => a + b, 0) / kept.length;
  const feats = [
    ...(v.bullets || v.features || []).map((f) => ({ label: typeof f === 'string' ? f : f.text || f.label, on: true, kind: 'plus' })),
    ...(v.reductions || []).map((f) => ({ label: typeof f === 'string' ? f : f.text || f.label, on: true, kind: 'minus' })),
  ];
  return { judges: goes, lo, hi, mean, goe: Math.round(mean * 10) / 10, features: feats, model: v.model, sample: !!v.sample };
}
export async function judge(el, result, ai) {
  await loadLabModule();
  try {
    let v = null;
    if (ai?.judgeElement) v = await ai.judgeElement(el, result);
    else if (LAB?.judgePanel) v = LAB.judgePanel(el, result, { seed: 1 });
    if (v && (Array.isArray(v.goes) || Array.isArray(v.judges)) && (v.goes || v.judges).length >= 3) return normJudge(v);
  } catch (e) { console.warn('judge', e); }
  return sampleJudge(el, result);
}

export async function compare(el, result, ai, ctx) {
  await loadLabModule();
  try {
    let v = null;
    if (ai?.compareLive) v = await ai.compareLive(el, result);
    if (!v && LAB?.compareModels) v = LAB.compareModels(el, result, ctx);
    if (v && v.base && v.tuned) {
      const g = (x) => ({ goe: num(x.goe) ?? 0, text: x.line || x.text || '', issues: x.issues || [], judge: x.judge || '' });
      return { base: g(v.base), tuned: g(v.tuned), truth: { goe: num(v.truth?.goe, result.goe) ?? 0, note: v.truth?.note || '' }, sample: !!v.sample, source: v.source };
    }
  } catch (e) { console.warn('compare', e); }
  return sampleCompare(el, result);
}

export async function nearestEl(el, result, k = 3) {
  await loadLabModule();
  try {
    const v = LAB?.nearestForElement?.(el, result, {}, k * 4) || [];
    // 同じ要素・同じ種類の行を優先する
    const id = el?.id || '', nm = el?.name || '';
    const same = v.filter(x => (x.prompt || '').includes(id) || (nm && (x.prompt || '').includes(nm)));
    const pick = (same.length >= k ? same : same.concat(v.filter(x => !same.includes(x)))).slice(0, k);
    if (pick.length) return pick.map((x, i) => ({ text: x.completion || x.prompt || String(x), sim: num(x.score, x.sim) ?? 0.5, file: x.file || '', id: 'ex' + i, sample: false }));
  } catch (e) { console.warn('nearestEl', e); }
  return nearest(el?.name || '', k);
}

export async function nearest(text, k = 3) {
  await loadLabModule();
  try {
    const v = LAB?.nearestExamples?.(text, k);
    if (Array.isArray(v) && v.length) return v.map((x, i) => ({ text: x.completion || x.prompt || String(x), sim: num(x.score, x.sim) ?? 0.5, file: x.file || '', id: 'ex' + i, sample: false }));
  } catch (e) { console.warn('nearest', e); }
  return sampleNearest(text, k);
}

const PART_JA = { 'live.csv': '実況', 'explain.csv': '技の解説', 'pcs.csv': '演技構成点', 'advice.csv': '助言', 'commentary.csv': '総合講評', 'real_goe.csv': '本物の採点（出来栄え）', 'real_pcs.csv': '本物の採点（構成点）', 'knowledge_qa.csv': '知識の問答（出典つき）', 'judge.csv': 'AI ジャッジ（採点）' };
const REAL = new Set(['real_goe.csv', 'real_pcs.csv']);
export async function summary() {
  await loadLabModule();
  try { const v = LAB?.labSummary?.(); if (v && Array.isArray(v.datasets)) return normSummary(v); } catch (e) { console.warn('labSummary', e); }
  return SAMPLE_SUMMARY;
}
function normSummary(v) {
  const parts = v.datasets.map((d) => ({ name: PART_JA[d.name] || d.name, count: num(d.rows) ?? 0, real: REAL.has(d.name) }));
  const ex = [...v.datasets.filter((d) => REAL.has(d.name)), ...v.datasets.filter((d) => !REAL.has(d.name))].filter((d) => d.example).slice(0, 3).map((d) => ({ kind: PART_JA[d.name] || d.name, prompt: d.example.prompt, completion: d.example.completion }));
  const r = v.results || {}, c = v.dataCard || {};
  const card = [['形式', c.format], ['言語', c.language || '日本語'], ['作り方', c.generator], ['出典', c.origin], ['個人名', c.privacy]].filter(([, x]) => x);
  return {
    total: num(c.rows) ?? parts.reduce((a, p) => a + p.count, 0), parts, examples: ex.length ? ex : SAMPLE_SUMMARY.examples,
    win: { local: num(r.winRate?.local), auto: num(r.winRate?.autoScientist) },
    items: (r.items || []).map((i) => ({ label: String(i.label || '').replace(/（[^）]*）/g, ''), base: num(i.base), tuned: num(i.tuned), unit: i.unit || '', lower: i.lowerIsBetter !== false })),
    note: r.note || '', limits: c.limitations || [], card, sample: r.sample !== false,
  };
}

export function scoreGuess(guess, truth) {
  const d = Math.abs(guess - truth);
  try { const v = LAB?.scoreGuess?.(guess, truth); if (v && typeof v === 'object') return { diff: Math.round(d), hit: v.points === 3, points: num(v.points) ?? 0, label: v.label || '' }; } catch (e) {}
  return { diff: Math.round(d), hit: d === 0, points: d === 0 ? 3 : d <= 1 ? 1 : 0, label: '' };
}
export function titleFor(stats) {
  try { const t = LAB?.titleFor?.({ rounds: stats.n || 0, points: stats.points || 0 }); if (t) return typeof t === 'string' ? t : (t.title || t.label || String(t)); } catch (e) {}
  const n = stats.n || 0, pt = stats.points || 0; if (!n) return '';
  const r = pt / (n * 3);
  return r >= .7 ? '氷上の名ジャッジ' : r >= .4 ? 'ジャッジ席の常連' : pt ? '目利き見習い' : '観戦デビュー';
}

// 質問タイム：答え（answer）に出典を付ける。knowledge.json が無いあいだ cites は空（画面にはチップを出さない）
export async function cite(question, ctx, ai) {
  await loadLabModule();
  try {
    const v = LAB?.citeAnswer?.(question, ctx);
    if (v && v.text) return { text: String(v.text).replace(/\s*\[K\d+\]/g, ''), cites: (v.cites || []).map((c, i) => ({ n: i + 1, title: c.fact || c.title || '出典', source: c.source || '' })), sample: false };
  } catch (e) { console.warn('cite', e); }
  return null;
}
export const sampleCites = () => [{ n: 1, title: '技の出来栄えは基礎点の 10% 刻みで加減される（見本）', source: '採点の基本ルール' }, { n: 2, title: '転倒は出来栄え -5 と減点 1 点（見本）', source: '採点の基本ルール' }];

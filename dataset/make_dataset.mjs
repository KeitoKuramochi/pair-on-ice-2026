// make_dataset.mjs - Adaption 用の学習データ（prompt,completion の CSV）をプログラムで生成する。
//   node make_dataset.mjs [seed]     既定 seed=2026
// 出力: live.csv / explain.csv / pcs.csv / advice.csv / commentary.csv（このフォルダ）
//       ../data_private/patterns.json（実況の言い回しパターン。非公開フォルダ）
// 採点・実況・解説の文は demo/game.js と同じ関数を使うので、ゲームの採点と必ず一致する。
// 実況の言い回しは、公式放送局のペア演技の実況字幕（非公開・再配布しない）から要素の呼び方・言い回しを
// 抜き出して ASR 誤変換を直し、人名をすべて除いたもの（game.js の LIVE_POOL 等）が元。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ELEMENTS, PCS_FACTOR } from '../demo/data.js';
import * as G from '../demo/game.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PRIV = path.resolve(HERE, '../data_private');
const SEED = Number(process.argv[2] || 2026);

function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const rng = mulberry(SEED);
const ri = (a, b) => a + Math.floor(rng() * (b - a + 1));
const pick = (arr) => arr[Math.floor(rng() * arr.length)];
function shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const csvCell = (s) => `"${String(s).replace(/"/g, '""')}"`;
function writeCsv(name, rows) {
  fs.writeFileSync(path.join(HERE, name), 'prompt,completion\n' + rows.map(([p, c]) => `${csvCell(p)},${csvCell(c)}`).join('\n') + '\n');
}

// ---- 演技のシミュレーション（スキル＝タイミングの上手さ）----
const GRADES = ['perfect', 'great', 'good', 'miss'];
function pickGrade(skill) {
  const r = rng();
  const w = [0.15 + 0.5 * skill, 0.25 + 0.1 * skill, 0.3 - 0.2 * skill, 0.3 - 0.4 * skill].map((x) => Math.max(0.02, x));
  const tot = w.reduce((a, b) => a + b, 0); let acc = 0;
  for (let i = 0; i < 4; i++) { acc += w[i] / tot; if (r < acc) return GRADES[i]; }
  return 'good';
}
function simulate() {
  const skill = rng();
  const prog = shuffle(ELEMENTS).slice(0, 7);
  let stamina = 100, combo = 0; const elements = [], events = [];
  prog.forEach((el, index) => {
    const grade = pickGrade(skill);
    const result = G.resolveElement(el, { grade, stamina, rng });
    events.push({ el, result, grade, ctx: { index, total: prog.length, stamina, combo } });
    combo = result.success ? combo + 1 : 0;
    stamina = result.staminaAfter;
    elements.push({ el, result });
  });
  const mean = 20 + (1 - skill) * 220 * (0.5 + rng());
  const beatErrorsMs = Array.from({ length: ri(3, 6) }, () => Math.max(0, Math.round(mean + (rng() - 0.5) * mean * 0.8)));
  const stops = skill < 0.3 ? ri(0, 5) : skill < 0.7 ? ri(0, 2) : (rng() < 0.2 ? 1 : 0);
  return { log: { elements, beatErrorsMs, stops }, events };
}

// ---- live.csv ----
const EXTRA_GOOD = ['スピードもあります。', '流れもいいです。', 'リンクを大きく使っています。', '2 人の呼吸が合っています。'];
const EXTRA_WOBBLE = ['切り替えていきたいところです。', '次の要素で取り戻したいですね。'];
function liveRow(ev, variant) {
  const kind = G.liveKind(ev.result);
  let c = G.liveCall(ev.el, ev.result, { ...ev.ctx, variant });
  if (rng() < 0.3) {
    if ((kind === 'perfect' || kind === 'good') && !c.endsWith(G.LIVE_STREAK)) c += pick(EXTRA_GOOD);
    else if (kind === 'wobble') c += pick(EXTRA_WOBBLE);
  }
  return [G.livePrompt(ev.el, ev.result, ev.ctx), c];
}

// ---- explain.csv ----
const TIMING_NOTE = { perfect: 'タイミングがぴたりと合い、', great: 'タイミングはほぼ合い、', good: 'タイミングはやや甘く、', miss: 'タイミングが合わず、' };
function explainRow(ev) {
  const { el, result, grade, ctx } = ev;
  const row = { id: el.id, name: el.name, bv: result.bv, goe: result.goe, goeScore: result.goeScore, total: result.total, fall: result.fall };
  const watch = shuffle(G.watchPoints(el)).slice(0, ri(2, 3));
  const why = G.explainRow(row, el, result);
  const sta = ctx.stamina < 40 ? 'スタミナが少なく成功しにくい状態でした。' : '';
  const note = `${TIMING_NOTE[grade]}${result.success ? '成功しました。' : result.fall ? '失敗して転倒しました。' : '失敗しました。'}${sta}`;
  return [G.explainPrompt(el, result, { grade, stamina: ctx.stamina }), `ここを見る：${watch.join('／')}\n点数の理由：${why}${note}`];
}

// ---- pcs / advice / commentary ----
function pcsRow(log) {
  const sc = G.computeScores(log, PCS_FACTOR);
  const r = G.explainPCS(sc.pcs, log);
  const c = `演技構成点: スケーティング技術 ${sc.pcs.ss.toFixed(2)}／構成 ${sc.pcs.co.toFixed(2)}／表現 ${sc.pcs.pr.toFixed(2)}` +
    `（合計 ${sc.pcs.sum.toFixed(2)} × 係数 ${PCS_FACTOR} ＝ ${sc.pcs.total.toFixed(2)}）\n` +
    `スケーティング技術の理由：${r.ss}\n構成の理由：${r.co}\n表現の理由：${r.pr}`;
  return [G.pcsPrompt(log), c];
}
function adviceRow(log) {
  const sc = G.computeScores(log, PCS_FACTOR);
  return [G.advicePrompt(log), G.adviceForPCS(sc, log).map((a) => `${a.title}｜${a.text}｜${a.component}｜${a.gain}`).join('\n')];
}
function commentaryRow(log) {
  const sc = G.computeScores(log, PCS_FACTOR);
  return [G.commentaryPrompt(sc, log), G.commentary(sc, log).join('')];
}

// ---- 生成（重複した prompt は捨てる）----
function build(n, make, maxTry = n * 40) {
  const seen = new Set(), rows = [];
  for (let t = 0; rows.length < n && t < maxTry; t++) for (const r of make()) { if (!seen.has(r[0] + '\u0001' + r[1]) && rows.length < n) { seen.add(r[0] + '\u0001' + r[1]); rows.push(r); } }
  return rows;
}
const live = build(1700, () => simulate().events.map((ev) => liveRow(ev, ri(0, 7))));
const explain = build(1200, () => simulate().events.map(explainRow));
const pcs = build(800, () => [pcsRow(simulate().log)]);
const advice = build(800, () => [adviceRow(simulate().log)]);
const commentary = build(600, () => [commentaryRow(simulate().log)]);
const files = { 'live.csv': live, 'explain.csv': explain, 'pcs.csv': pcs, 'advice.csv': advice, 'commentary.csv': commentary };

// ---- 人名チェック（非公開のブロックリストがあれば、全出力に実名が無いことを確かめる）----
let blocked = [];
try { blocked = JSON.parse(fs.readFileSync(path.join(PRIV, 'name_blocklist.json'), 'utf8')); } catch { console.warn('name_blocklist.json なし：人名チェックを省略'); }
for (const [name, rows] of Object.entries(files)) {
  for (const [p, c] of rows) for (const b of blocked) if (p.includes(b) || c.includes(b)) throw new Error(`実名を検出: ${b} in ${name}`);
  writeCsv(name, rows);
}

// ---- 言い回しパターン（非公開）----
const patterns = {
  note: '公式放送局のペア演技実況字幕（自動字幕）から抽出。ASR 誤変換を補正し、選手・解説者・コーチの名前は全て除去。再配布しない。',
  sourceVideos: { used: 8, noSubtitles: 3 },
  structure: ['冒頭: 「演技冒頭の要素は{要素名}。{評価}」', '中盤: 「{要素名}。{評価}」「次は{要素名}」', '終盤: 「これで最後の要素です。{要素名}。{評価}」', '終わり: 「攻め切った。素晴らしい演技」'],
  observedTemplates: [
    '演技冒頭の要素はツイストリフト、トリプルツイスト安定しています。',
    '{スロー要素}、少し左足がつきましたが大きなミスではありません。しっかりまとめました。',
    'グループ5、{リフト}。スピードが全く落ちません。リンクを端から端まで大きくカバーしました。',
    '{ジャンプ}、とても綺麗に決まりました。',
    '少し回転のタイミングに乱れが見られますが、ここで修正できました。',
    'ランディングにもう少し余裕があるといいですね。',
    '{デススパイラル}、ポジションがしっかり取れています。',
    '{ステップ}。曲にもよく合っています。スピードと解放感にあふれています。',
  ],
  asrCorrections: [
    ['トリプルッツ', 'トリプルルッツ'], ['スロートリプループ', 'スロートリプルループ'], ['トリプルトループ', 'トリプルトウループ'],
    ['ステップシークス', 'ステップシークエンス'], ['リバースラストリフト', 'リバースラッソーリフト'], ['アクセルラソリフト', 'アクセルラッソーリフト'],
    ['ヘアコンビネーションスピン', 'ペアコンビネーションスピン'], ['バックインサイブデスパイラル', 'バックインサイドデスパイラル'], ['決成', '結成'],
  ],
  openers: G.LIVE_OPENERS, middle: G.LIVE_MIDDLE, last: G.LIVE_LAST, tired: G.LIVE_TIRED, streak: G.LIVE_STREAK,
  elementCalls: G.SPOKEN, tailsByTypeAndKind: G.LIVE_POOL,
};
const ps = JSON.stringify(patterns, null, 1);
for (const b of blocked) if (ps.includes(b)) throw new Error(`patterns.json に実名: ${b}`);
fs.mkdirSync(PRIV, { recursive: true });
fs.writeFileSync(path.join(PRIV, 'patterns.json'), ps);

// ---- 報告 ----
let total = 0;
for (const [name, rows] of Object.entries(files)) {
  total += rows.length;
  console.log(`\n== ${name}: ${rows.length} rows`);
  for (let i = 0; i < 5; i++) { const [p, c] = rows[Math.floor(i * rows.length / 5)]; console.log(`- P: ${p}\n  C: ${c.replace(/\n/g, '\n     ')}`); }
}
console.log(`\nTOTAL ${total} rows (seed ${SEED})`);

// node make_dataset.mjs [--seed 2036] - 学習データ（Adaption 用 prompt,completion の CSV）を再現可能に生成する。
//   maze.csv   : 依頼文 → 迷路 JSON（全行を validate で合格させてから書く。依頼どおりの個数・サイズも確認）
//   scene.csv  : 年＋テーマ(＋時間帯) → 看板・音・ニュース
//   alt.csv    : 年＋テーマ＋分岐点 → ありえた別の未来
//   letter.csv : 一言＋テーマ＋歩数・寄り道・鏡 → 未来の自分からの手紙
//   eval_prompts.csv : 学習に使わない 50 件の迷路の依頼文（元のモデルの検証合格率の測定用）
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generate, validate, toPrompt, toCompletion, rng, THEMES, DIFFICULTIES } from '../maze/maze.js';
import { scenePrompt, altPrompt, letterPrompt, ruleScene, sceneText, ruleAlt, ruleLetter, BRANCHES, TIMES } from '../maze/ai.js';

const OUT = path.dirname(fileURLToPath(import.meta.url));
const argSeed = process.argv.indexOf('--seed');
const SEED = argSeed > 0 ? Number(process.argv[argSeed + 1]) : 2036;
const N_MAZE = 2400, N_EVAL = 50, N_OTHER = 600;

const q = (s) => `"${String(s).replace(/"/g, '""')}"`;
const writeCsv = (name, rows) => {
  fs.writeFileSync(path.join(OUT, name), 'prompt,completion\n' + rows.map(([p, c]) => `${q(p)},${q(c)}`).join('\n') + '\n');
};
const shuffle = (a, r) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// ---------- maze.csv ----------
// 依頼の全組み合わせ（サイズ 3 × 難しさ 3 × テーマ 16 × 鏡 1〜5 × 別の未来 0〜4 = 3,600）をシャッフルし、先頭 50 を評価用に取り分ける
const combos = [];
for (const size of [15, 21, 27]) for (const diff of DIFFICULTIES) for (const theme of THEMES)
  for (let mirrors = 1; mirrors <= 5; mirrors++) for (let alts = 0; alts <= 4; alts++) combos.push({ size, difficulty: diff, theme, mirrors, alts });
shuffle(combos, rng(SEED));
const evalReqs = combos.slice(0, N_EVAL);
const mazeRows = [];
let regen = 0;
for (let i = 0; i < N_MAZE; i++) {
  const req = combos[N_EVAL + i];
  let ok = false;
  for (let k = 0; k < 30 && !ok; k++, regen += k > 1 ? 1 : 0) {
    const m = generate({ w: req.size, seed: SEED * 100003 + i * 31 + k, theme: req.theme, difficulty: req.difficulty, mirrors: req.mirrors, alts: req.alts });
    const v = validate(m);
    const cnt = v.counts;
    if (v.ok && m.w === req.size && cnt.M === req.mirrors && cnt.D === req.alts) { mazeRows.push([toPrompt(req), toCompletion(m)]); ok = true; }
  }
  if (!ok) throw new Error(`maze row ${i} failed`);
}
writeCsv('maze.csv', mazeRows);
fs.writeFileSync(path.join(OUT, 'eval_prompts.csv'), 'prompt\n' + evalReqs.map((r) => q(toPrompt(r))).join('\n') + '\n');

// ---------- scene.csv ----------
const r1 = rng(SEED + 1);
const sceneKeys = [];
for (let y = 2026; y <= 2036; y++) for (const t of THEMES) for (const tm of TIMES) sceneKeys.push([y, t, tm]);
shuffle(sceneKeys, r1);
const sceneRows = sceneKeys.slice(0, N_OTHER).map(([y, t, tm]) => [scenePrompt(y, t, tm), sceneText(ruleScene(y, t, r1, tm))]);
writeCsv('scene.csv', sceneRows);

// ---------- alt.csv ----------
const r2 = rng(SEED + 2);
const altKeys = [];
for (let y = 2026; y <= 2036; y++) for (const t of THEMES) for (const b of BRANCHES) altKeys.push([y, t, b]);
shuffle(altKeys, r2);
writeCsv('alt.csv', altKeys.slice(0, N_OTHER).map(([year, theme, branch]) => [altPrompt({ year, theme, branch }), ruleAlt({ year, theme, branch }, r2)]));

// ---------- letter.csv ----------
const r3 = rng(SEED + 3);
const WISHES = ['海の近くで、少し難しめ', 'ゆっくり進みたい', 'とにかく速く着きたい', '迷っても楽しみたい', '静かな場所がいい', '元気が出る道がいい',
  '夜の街を歩きたい', '森の中で深呼吸したい', '友だちに見せたい', '短くていいから面白いやつ', '少し冒険したい', 'のんびり景色を見たい', '雪の景色が見たい', '難しくてもあきらめたくない'];
const letterRows = [], seen = new Set();
while (letterRows.length < N_OTHER) {
  const c = { wish: r3() < 0.1 ? '' : WISHES[Math.floor(r3() * WISHES.length)], theme: THEMES[Math.floor(r3() * THEMES.length)],
    steps: 30 + Math.floor(r3() * 320), detours: Math.floor(r3() * r3() * 7), mirrors: Math.floor(r3() * 6), year: 2036 };
  const p = letterPrompt(c);
  if (seen.has(p)) continue;
  seen.add(p);
  letterRows.push([p, ruleLetter(c, r3)]);
}
writeCsv('letter.csv', letterRows);

// ---------- 報告 ----------
const sentences = (t) => (t.match(/[。！？]/g) || []).length;
const lens = letterRows.map(([, c]) => sentences(c));
console.log(`seed ${SEED}`);
console.log(`maze.csv   ${mazeRows.length} rows (all validated; regenerated ${regen} extra tries)  eval_prompts.csv ${evalReqs.length}`);
console.log(`scene.csv  ${sceneRows.length}  alt.csv ${N_OTHER}  letter.csv ${letterRows.length} (sentences/letter min ${Math.min(...lens)} max ${Math.max(...lens)})`);
const show = (name, rows, f = (x) => x) => { console.log(`\n--- ${name} samples ---`); for (const i of [0, Math.floor(rows.length / 2), rows.length - 1]) console.log('PROMPT:', rows[i][0].split('\n')[0], '\nCOMPLETION:', f(rows[i][1])); };
show('maze', mazeRows, (c) => `${c.length} chars, ${JSON.parse(c).rows.length} rows\n` + JSON.parse(c).rows.slice(0, 5).join('\n') + '\n...');
show('scene', sceneRows); show('alt', altKeys.slice(0, N_OTHER).map((k, i) => [altPrompt({ year: k[0], theme: k[1], branch: k[2] }), 'n/a']), () => '(see alt.csv)');
console.log('\n--- alt.csv samples ---');
for (const l of fs.readFileSync(path.join(OUT, 'alt.csv'), 'utf8').split('\n').slice(1, 4)) console.log(l.slice(0, 220));
show('letter', letterRows);

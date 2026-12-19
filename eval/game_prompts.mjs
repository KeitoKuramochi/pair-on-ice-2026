// ゲームが学習モデルに聞く形（v4 のタグ）の問いを全部書き出す → eval/game_prompts.json
// 実況: 16 要素 × 4 結果 × 7 番目、コーチのリプレイ: 16 要素 × 4 結果 × 4 タイミング
import fs from 'node:fs';
import * as G from '../demo/game.js';
import { ELEMENTS } from '../demo/data.js';
const KIND_COACH = { perfect: '成功（加点大）', good: '成功', wobble: '乱れ', fall: '転倒' };
const sgn = (x) => (x >= 0 ? '+' : '') + x;
export const coachPrompt = (el, kind, grade, stamina = 100) =>
  `【コーチ】リプレイ／要素: ${el.id}（${el.name}）／結果: ${KIND_COACH[kind]}／出来栄え: ${sgn(G.KIND_RESULT[kind].goe)}／タイミング: ${G.GRADE_JA[grade]}／スタミナ: ${stamina}`;
const out = [];
for (const el of ELEMENTS) for (const kind of Object.keys(G.KIND_RESULT)) {
  for (let i = 0; i < 7; i++) out.push({ key: ['live', el.id, kind, i], prompt: G.livePrompt(el, G.KIND_RESULT[kind], { index: i, total: 7, stamina: 100, combo: 0 }) });
  for (const grade of Object.keys(G.GRADE_JA)) out.push({ key: ['coach', el.id, kind, grade], prompt: coachPrompt(el, kind, grade) });
}
fs.writeFileSync(new URL('./game_prompts.json', import.meta.url), JSON.stringify(out, null, 0));
console.log(out.length, out[0].prompt, '|', out[7].prompt);

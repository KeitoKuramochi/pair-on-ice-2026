import assert from 'node:assert/strict';
import { ELEMENTS, PROGRAM_SIZE, PCS_FACTOR } from './data.js';
import { judgeTiming, resolveElement, computeScores, commentary, lessonsFor } from './game.js';

function mulberry(a){return ()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
const types = new Set(['jump','throw','twist','lift','spin','deathspiral','step']);
for (const e of ELEMENTS) { assert(types.has(e.type)); assert(e.rate>0&&e.rate<1&&e.bv>0&&e.stamina>0&&e.tips&&e.desc&&e.name); }
assert(ELEMENTS.length >= 12 && PROGRAM_SIZE === 7 && PCS_FACTOR === 1.33);

assert.equal(judgeTiming(0).grade,'perfect'); assert.equal(judgeTiming(-50).grade,'perfect');
assert.equal(judgeTiming(51).grade,'great'); assert.equal(judgeTiming(110).grade,'great');
assert.equal(judgeTiming(190).grade,'good'); assert.equal(judgeTiming(191).grade,'miss');
for (const v of [Infinity,null,undefined,NaN]) assert.deepEqual(judgeTiming(v),{grade:'miss',goeBonus:-2});

// 範囲・丸め・決定性
for (let s=0;s<300;s++){
  const rng=mulberry(s);
  for (const el of ELEMENTS) for (const grade of ['perfect','great','good','miss']) for (const st of [100,50,20,0]) {
    const r=resolveElement(el,{grade,stamina:st,rng});
    assert(r.goe>=-5&&r.goe<=5&&Number.isInteger(r.goe));
    if (r.fall) assert.equal(r.goe,-5), assert(!r.success);
    if (r.success) assert(r.goe>=1); else assert(r.goe<0);
    assert.equal(r.goeScore, Math.round(el.bv*r.goe*10)/100 + 0 === r.goeScore ? r.goeScore : NaN);
    assert.equal(r.total, Math.round((el.bv+r.goeScore)*100)/100);
    assert(Math.abs(r.goeScore*100-Math.round(r.goeScore*100))<1e-9);
    assert(r.staminaAfter>=0&&r.staminaAfter<=st);
  }
}
const a=resolveElement(ELEMENTS[1],{grade:'great',stamina:80,rng:mulberry(7)});
const b=resolveElement(ELEMENTS[1],{grade:'great',stamina:80,rng:mulberry(7)});
assert.deepEqual(a,b);

// 成功率の傾向（スタミナ低下・ミスで下がる）
const rate=(grade,st)=>{let n=0;const rng=mulberry(1);for(let i=0;i<4000;i++)n+=resolveElement(ELEMENTS[1],{grade,stamina:st,rng}).success;return n/4000;};
assert(rate('perfect',100)>rate('good',100)); assert(rate('good',100)>rate('miss',100)); assert(rate('good',100)>rate('good',10));
console.log('success rates 3T: perfect',rate('perfect',100),'good',rate('good',100),'miss',rate('miss',100),'good@10',rate('good',10));

// 採点
function play(seed, grade){
  const rng=mulberry(seed); let st=100; const elements=[];
  const pick=[0,1,5,8,10,11,15];
  for (const i of pick){ const el=ELEMENTS[i]; const result=resolveElement(el,{grade,stamina:st,rng}); st=result.staminaAfter; elements.push({el,result}); }
  return {elements,beatErrorsMs:[30,45,60,40],stops:0};
}
for (let s=0;s<100;s++){
  const log=play(s,['perfect','good','miss'][s%3]);
  const sc=computeScores(log);
  for (const k of ['ss','co','pr']) assert(sc.pcs[k]>=0&&sc.pcs[k]<=10&&sc.pcs[k]*4===Math.round(sc.pcs[k]*4));
  assert.equal(sc.pcs.total,Math.round(sc.pcs.sum*1.33*100)/100);
  assert.equal(sc.deductions,0-sc.rows.filter(r=>r.fall).length);
  assert.equal(sc.total,Math.round((sc.tes+sc.pcs.total+sc.deductions)*100)/100);
  const c=commentary(sc,log); assert(c.length>=3&&c.length<=5&&c.every(x=>typeof x==='string'&&x));
  const l=lessonsFor(sc,log); assert(l.length>=1&&l.length<=3&&l.every(x=>x.elementId&&x.title&&x.steps.length));
  assert.deepEqual(sc,computeScores(log));
}
const lg=play(3,'perfect'); const sc=computeScores(lg);
console.log(commentary(sc,lg).join('\n')); console.log(JSON.stringify(lessonsFor(sc,lg)[0],null,1));
// 良い演技は悪い演技より高得点
const good=computeScores({...play(5,'perfect')}), bad=computeScores({...play(5,'miss'),beatErrorsMs:[250,300],stops:3});
assert(good.total>bad.total); console.log('good',good.total,'bad',bad.total);
console.log('OK');

// ---- v2 ----
import * as G2 from './game.js';
import { HOW_TO_WATCH, CPU_PAIR, UNLOCKS, BADGES, INITIAL_UNLOCKED } from './data.js';
assert.equal(HOW_TO_WATCH.length, 3);
assert.equal(CPU_PAIR.program.length, 7); assert(CPU_PAIR.program.every((id) => ELEMENTS.some((e) => e.id === id)));
assert.equal(CPU_PAIR.results.length, 7);
assert.equal(INITIAL_UNLOCKED.length, 8);
for (const u of UNLOCKS) { assert(ELEMENTS.some((e) => e.id === u.id)); assert(!INITIAL_UNLOCKED.includes(u.id)); assert(u.condition && typeof u.test === 'function'); }
assert.equal(new Set([...INITIAL_UNLOCKED, ...UNLOCKS.map((u) => u.id)]).size, ELEMENTS.length);
const zero = { plays: 0, bestTotal: 0, bestTES: 0, bestPCS: 0, perfectCount: 0, noFallRuns: 0 };
assert(UNLOCKS.every((u) => u.test(zero) === false));
assert(UNLOCKS.every((u) => u.test({ plays: 9, bestTotal: 99, bestTES: 99, bestPCS: 99, perfectCount: 99, noFallRuns: 9 })));
assert(BADGES.every((b) => b.id && b.label && typeof b.test === 'function'));
for (let s = 0; s < 60; s++) {
  const lg = play(s, ['perfect', 'good', 'miss'][s % 3]); const sc = computeScores(lg);
  for (const [i, x] of lg.elements.entries()) {
    const line = G2.liveCall(x.el, x.result, { index: i, total: 7, stamina: 50, combo: 1 });
    assert(typeof line === 'string' && line.length > 5);
    assert(G2.watchPoints(x.el).length >= 2 && G2.watchPoints(x.el).length <= 3);
    assert(G2.explainRow(sc.rows[i], x.el, x.result).includes('基礎点'));
  }
  const ex = G2.explainPCS(sc.pcs, lg); assert(ex.ss && ex.co && ex.pr);
  const adv = G2.adviceForPCS(sc, lg); assert(adv.length >= 1 && adv.length <= 4 && adv.every((a) => a.title && a.text && ['ss', 'co', 'pr'].includes(a.component) && /^\+\d\.\d〜\d\.\d$/.test(a.gain)));
  const p = G2.parsePCSCompletion(`演技構成点: スケーティング技術 ${sc.pcs.ss.toFixed(2)}／構成 ${sc.pcs.co.toFixed(2)}／表現 ${sc.pcs.pr.toFixed(2)}（合計…）\nスケーティング技術の理由：x`);
  assert.equal(p.ss, sc.pcs.ss); assert.equal(p.reasons.ss, 'x');
  assert(G2.parseAdviceCompletion(adv.map((a) => `${a.title}｜${a.text}｜${a.component}｜${a.gain}`).join('\n')).length === adv.length);
}
console.log('v2 OK');

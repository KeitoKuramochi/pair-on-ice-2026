import assert from 'node:assert/strict';
import { ELEMENTS, PROGRAM_SIZE, PCS_FACTOR } from './data.js';
import { judgeTiming, resolveElement, computeScores, commentary, lessonsFor } from './game.js';

function mulberry(a){return ()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
const types = new Set(['jump','throw','twist','lift','spin','deathspiral','step']);
for (const e of ELEMENTS) { assert(types.has(e.type)); assert(e.rate>0&&e.rate<1&&e.bv>0&&e.stamina>0&&e.tips&&e.desc&&e.name); }
assert(ELEMENTS.length >= 30 && PROGRAM_SIZE === 7 && PCS_FACTOR === 1.33);
assert.equal(new Set(ELEMENTS.map((e) => e.id)).size, ELEMENTS.length);
// 基礎点は rules/2026-27/sov.csv と同じ（連続ジャンプは 2 つの合計）
import { readFileSync } from 'node:fs';
const SOV = Object.fromEntries(readFileSync(new URL('../rules/2026-27/sov.csv', import.meta.url), 'utf8').trim().split('\n').slice(1).map((l) => { const c = l.split(','); return [c[0], +c[1]]; }));
for (const e of ELEMENTS) {
  const want = e.id.split('+').reduce((a, c) => { assert(c in SOV, 'sov.csv にない ' + c); return a + SOV[c]; }, 0);
  assert(Math.abs(e.bv - want) < 1e-9, `${e.id} ${e.bv} != ${want}`);
}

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
const E3T=ELEMENTS.find((e)=>e.id==='3T');
const rate=(grade,st)=>{let n=0;const rng=mulberry(1);for(let i=0;i<4000;i++)n+=resolveElement(E3T,{grade,stamina:st,rng}).success;return n/4000;};
assert(rate('perfect',100)>rate('good',100)); assert(rate('good',100)>rate('miss',100)); assert(rate('good',100)>rate('good',10));
console.log('success rates 3T: perfect',rate('perfect',100),'good',rate('good',100),'miss',rate('miss',100),'good@10',rate('good',10));

// 採点
const LEGAL=['3Tw3','3T','3STh','PCoSp3','3Li3','FiDs3','StSq3'];
function play(seed, grade){
  const rng=mulberry(seed); let st=100; const elements=[];
  const pick=LEGAL;
  for (const id of pick){ const el=ELEMENTS.find((e)=>e.id===id); const result=resolveElement(el,{grade,stamina:st,rng}); st=result.staminaAfter; elements.push({el,result}); }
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
import { HOW_TO_WATCH, CPU_PAIR, UNLOCKS, BADGES, INITIAL_UNLOCKED, SP_TYPES, spJudge, FAMILIES } from './data.js';
assert.equal(HOW_TO_WATCH.length, 3);
assert.equal(CPU_PAIR.program.length, 7); assert(CPU_PAIR.program.every((id) => ELEMENTS.some((e) => e.id === id)));
assert.equal(CPU_PAIR.results.length, 7);
// 最初から 7 種類それぞれにショートで使える技がある
for (const t of SP_TYPES) assert(ELEMENTS.some((e) => e.type === t && e.sp && INITIAL_UNLOCKED.includes(e.id)), t);
for (const u of UNLOCKS) { assert(u.key && u.ids.length && u.ids.every((id) => ELEMENTS.some((e) => e.id === id) && !INITIAL_UNLOCKED.includes(id))); assert(u.condition && typeof u.test === 'function'); }
assert.equal(new Set([...INITIAL_UNLOCKED, ...UNLOCKS.flatMap((u) => u.ids)]).size, ELEMENTS.length);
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

// ---- ショートの決まり（7 種類を 1 つずつ。Rule 620-1）----
assert.equal(SP_TYPES.length, 7);
assert(spJudge(LEGAL).ok); assert(spJudge(CPU_PAIR.program).ok);
assert(spJudge([...LEGAL].reverse()).ok, '順番は自由');
for (const t of SP_TYPES) assert(FAMILIES.filter((f) => f.type === t && f.sp).length >= 1);
// SP で使えない要素は無価値（基礎点 0、記号 *）。その種類の枠はふさがる
const NG = ['3T+2T', '5ALi3', '5RLi4', 'BiDs4'];
for (const id of NG) assert.equal(ELEMENTS.find((e) => e.id === id).sp, false);
{
  const ids = ['3Tw3', '3T+2T', '3STh', 'PCoSp3', '5ALi3', 'FiDs3', 'StSq3'];
  const j = spJudge(ids); assert(!j.ok); assert.deepEqual(j.items.map((x) => x.status), ['ok', 'nv', 'ok', 'ok', 'nv', 'ok', 'ok']); assert.deepEqual(j.missing, []);
  const log = { elements: ids.map((id) => { const el = ELEMENTS.find((e) => e.id === id); return { el, result: resolveElement(el, { grade: 'perfect', stamina: 100, rng: mulberry(4) }) }; }), beatErrorsMs: [30], stops: 0 };
  const sc = computeScores(log);
  for (const i of [1, 4]) { assert.equal(sc.rows[i].total, 0); assert.equal(sc.rows[i].bv, 0); assert(sc.rows[i].id.endsWith('*')); assert(sc.rows[i].spReason); assert(G2.explainRow(sc.rows[i], log.elements[i].el, log.elements[i].result).includes('基礎点 0')); }
  assert.equal(sc.tes, Math.round(sc.rows.reduce((a, r) => a + r.total, 0) * 100) / 100);
  assert.equal(sc.spOk, false);
  const c = commentary(sc, log); assert(c.length >= 3 && c.length <= 5 && c.some((x) => x.includes('点になりません')));
}
// 同じ種類の 2 つ目は採点されない。足りない種類は 0（missing に出る）。最初の 1 つが枠に入る
{
  const ids = ['3T', '3S', '3STh', 'PCoSp3', '3Li3', 'FiDs3', 'StSq3'];
  const j = spJudge(ids); assert.deepEqual(j.items.map((x) => x.status), ['ok', 'extra', 'ok', 'ok', 'ok', 'ok', 'ok']); assert.deepEqual(j.missing, ['twist']);
  const log = { elements: ids.map((id) => { const el = ELEMENTS.find((e) => e.id === id); return { el, result: resolveElement(el, { grade: 'perfect', stamina: 100, rng: mulberry(5) }) }; }), beatErrorsMs: [30], stops: 0 };
  const sc = computeScores(log); assert.equal(sc.rows[1].total, 0); assert.equal(sc.rows[1].sp, 'extra'); assert.deepEqual(sc.missing, ['twist']);
  // SP で使えない技が先に来ると、その枠はふさがり、あとの正しい技も採点されない
  const j2 = spJudge(['5ALi3', '3Li3']); assert.deepEqual(j2.items.map((x) => x.status), ['nv', 'extra']);
}
// コーチのおすすめ・おまかせ・直す は、いつもショートの決まりどおり
import { createCoachRoom } from './ui/coachroom.js';
{
  const stam = (st) => { st = Math.min(100, Math.max(0, st)); return st >= 40 ? 1 - (100 - st) * 0.0005 : 0.97 * Math.pow(st / 40, 1.5); };
  for (const locked of [(id) => !INITIAL_UNLOCKED.includes(id), () => false]) {
    let slots = Array(7).fill(null);
    const CR = createCoachRoom({ $: () => null, size: 7, els: () => ELEMENTS, slots: () => slots, elById: (id) => ELEMENTS.find((e) => e.id === id), isLocked: locked, stamFactor: stam, spJudge });
    const ps = CR.presets(); assert(ps.length >= 1);
    for (const p of ps) { assert(spJudge(p.list).ok, p.name); assert(p.list.every((e) => !locked(e.id))); }
    assert(spJudge(CR.build((ev) => ev.exp)).ok);
    for (const bad of [['3T+2T', '5ALi3', '3T', '3S', 'BiDs4', 'StSq3', 'StSq4'], ['3T', '3S', '3Lo', '2T', '2S', '2Lo', '2F'], ['5RLi4', '2Tw3', '2STh', '2T', 'PCoSp3', 'BiDs4', 'StSq3']]) {
      const f = CR.fixed(bad); assert(spJudge(f).ok, f.join()); assert(f.every((id) => !locked(id) || bad.includes(id)));   // 足す技は解放済みだけ
    }
    const f2 = CR.fixed(['5ALi3', null, '3T+2T', null, null, null, null]); assert(f2.filter(Boolean).length === 2 && spJudge(f2.filter(Boolean)).items.every((x) => x.status === 'ok'));
  }
}
console.log('sp OK');

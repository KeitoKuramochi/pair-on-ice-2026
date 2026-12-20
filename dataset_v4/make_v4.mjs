// make_v4.mjs - 学習データ v4 を作る。  node dataset_v4/make_v4.mjs [seed]   既定 seed=2026
// v3（make_v3.mjs）に、れのあの追加（12/18）から選んだものを足した版：
//   採点表の追加分（research/protocols_extra、シニアのみ。ジュニアは使わない）、豆知識（research/trivia*.csv の確認済み・重複なし・人名なし）、
//   実況の調査（research/commentary）にもとづく実況の作り直し（前置きを減らす・転倒は事実＋次への一言・回転不足は言い切らない・無言・演技後と得点の場面）
// チームの会議（12/18）で決めた 3 つの役を 1 つのモデルに学ばせる。行の頭のタグで役を切り替える。
//   【構成採点】技の並び → 本物の大会での点の予想と根拠（ISU 採点表 26 大会の本物の演技から）
//   【実況】    演技中の出来事 1 つ → 短い実況（ゲームの出来事＋本物の採点表の判定）
//   【コーチ】  関西弁のコーチ：構成の相談／リプレイ／本物の採点の見方／質問・豆知識／ひとこと（楽しみ方・メタな話）／断り
// 出来栄えと点数の計算はゲーム側のルールで行う（学習させない）。
// 出力：train.csv・種類別 CSV・eval.csv（学習に入れない）・manifest.json・stats.json
// 実名検査：data_private の名前が 1 件でも出たら止まる。数値の検査も最後に走る。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ELEMENTS } from '../demo/data.js';
import * as G from '../demo/game.js';
import { parseCsv } from '../demo/lab/config.mjs';
import { classify as classifyBase } from '../dataset_v2/element_types.mjs';
// 追加の採点表には、判定記号が 2 つ付いた略号（2F!<）と、2026-27 の新しい要素（コレオペアリフト・コレオペアスピン）がある
const stripFlags = (c) => c.split('+').map((p) => p.replace(/((<<|<|q|e|!)+)\*?$/, '')).join('+');
const classify = (c) => classifyBase(c) || classifyBase(stripFlags(c)) || (/^ChPLi/.test(c) ? { type: 'choreo', ja: 'コレオペアリフト' } : /^ChPSp/.test(c) ? { type: 'choreo', ja: 'コレオペアスピン' } : /^\d?(T|S|Lo|F|Lz|A)Th/.test(c) ? { type: 'throw', ja: 'スロージャンプ' } : null);

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const PRIV = path.join(ROOT, 'data_private');
const PROT = path.join(ROOT, 'research/protocols');
const PROT_X = path.join(ROOT, 'research/protocols_extra');
const SEED = Number(process.argv[2] || 2026);

function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const mk = (off) => { const rng = mulberry(SEED * 1000 + off); return { rng, ri: (a, b) => a + Math.floor(rng() * (b - a + 1)), pick: (arr) => arr[Math.floor(rng() * arr.length)],
  shuffle: (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; } }; };
const csvCell = (s) => `"${String(s).replace(/"/g, '""')}"`;
const sgn = (x) => (x >= 0 ? '+' : '') + x;
const sgn1 = (x) => sgn((Math.round(x * 10) / 10).toFixed(1));
const f1 = (x) => (Math.round(x * 10) / 10).toFixed(1);
const f2 = (x) => Number(x).toFixed(2);
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const sd = (a) => { const m = mean(a); return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / Math.max(1, a.length - 1)); };
const quant = (a, q) => { const s = a.slice().sort((x, y) => x - y); const i = (s.length - 1) * q, lo = Math.floor(i), hi = Math.ceil(i); return s[lo] + (s[hi] - s[lo]) * (i - lo); };
const loadCsv = (p) => { const [h, ...rows] = parseCsv(fs.readFileSync(p, 'utf8')); return rows.filter((r) => r.length === h.length).map((r) => Object.fromEntries(h.map((k, i) => [k.trim(), r[i]]))); };
const dedupe = (rows) => { const s = new Set(); return rows.filter((r) => { const k = r[0] + '\u0001' + r[1]; if (s.has(k)) return false; s.add(k); return true; }); };
function build(n, make, maxTry = n * 80) { const seen = new Set(), rows = []; for (let t = 0; rows.length < n && t < maxTry; t++) for (const r of make()) { const k = r[0] + '\u0001' + r[1]; if (!seen.has(k) && rows.length < n) { seen.add(k); rows.push(r); } } return rows; }

// 評価（学習に入れない）大会：v2 と同じ。シーズンごとに 1 大会、匿名の H1〜H4
const HOLDOUT = ['gpusa2022', 'ec2024', 'gpcan2024', 'gpjpn2025', 'gpusa2026'];   // v4 で 2026-27 の 1 大会を足した
const HGROUP = Object.fromEntries(HOLDOUT.map((e, i) => [e, 'H' + (i + 1)]));
const SEG_JA = { SP: 'ショート', FS: 'フリー' };
const TYPE_JA = { jump: 'ジャンプ', throw: 'スロー', twist: 'ツイスト', lift: 'リフト', spin: 'スピン', deathspiral: 'デススパイラル', step: 'ステップ', choreo: 'コレオ' };

// =====================================================================
// 本物の採点表を読む（v2 と同じ）
// =====================================================================
const TYPE_OF = (c) => { const k = classify(c); if (!k) throw new Error(`未分類の略号: ${c}`); return k.type; };
const gloss = (c) => classify(c).ja;
function flagsOf(code, info) {
  const f = new Set(String(info || '').split(/[\s|,]+/).filter(Boolean));
  const parts = code.split('+');
  for (const p of parts) { const m = /((?:<<|<|q|e|!)+)(\*)?$/.exec(p); if (m) for (const x of m[1].match(/<<|<|q|e|!/g)) f.add(x); if (parts.length === 1 && /\*$/.test(p)) f.add('*'); }
  return f;
}
const FLAG_JA = [['F', '転倒（F）'], ['*', '無効（*）'], ['<<', '大幅な回転不足（<<）'], ['<', '回転不足（<）'], ['q', '1/4 回転不足（q）'], ['e', '踏み切りのエッジ誤り（e）'], ['!', 'エッジ不明瞭（!）']];
const flagsJa = (f) => { const a = FLAG_JA.filter(([k]) => f.has(k)).map(([, v]) => v); return a.length ? a.join('・') : 'なし'; };
const trimmed = (js) => { const s = js.slice().sort((a, b) => a - b); return mean(s.length >= 3 ? s.slice(1, -1) : s); };
// 判定記号を外した「計画した技」の略号
const planCode = (c) => stripFlags(c).replace(/V$/, '');

// 採点表：チームの 30 大会（T 番号）＋れのあの追加分（X 番号、シニアのみ）。GOE が −5〜+5 になった 2018-19 以降
const isJunior = (ev) => /^wjc/.test(ev);
const elemRows = [path.join(PROT, 'elements.csv'), path.join(PROT_X, 'elements.csv')].flatMap((f) => loadCsv(f)).filter((r) => !isJunior(r.event)).map((r) => {
  const js = Array.from({ length: 9 }, (_, i) => r['j' + (i + 1)]).filter((x) => x !== '' && x !== undefined).map(Number).filter(Number.isFinite);
  return { ev: r.event, season: r.season, seg: r.segment, rank: Number(r.rank), team: r.team_code, no: Number(r.element_no), code: r.element_code, flags: flagsOf(r.element_code, r.info), bv: Number(r.base_value), pts: Number(r.goe_panel), js, score: Number(r.score) };
}).filter((r) => r.js.length >= 5 && Number.isFinite(r.bv));
const era = (season) => (season === '2026-27' ? '2026-27' : '2025-26 まで');
const perfKey = (r) => `${r.ev}|${r.seg}|${r.rank}|${r.team}`;   // 大会コードは 2 つの採点表で重ならない
const perfs = new Map();
for (const r of elemRows) { if (!perfs.has(perfKey(r))) perfs.set(perfKey(r), []); perfs.get(perfKey(r)).push(r); }
for (const l of perfs.values()) { l.sort((a, b) => a.no - b.no); let falls = 0; l.forEach((r, i) => { r.pos = i + 1; r.n = l.length; r.fallsBefore = falls; r.level = trimmed(r.js); r.plan = planCode(r.code); if (r.flags.has('F')) falls++; }); }

// 計画どおりに決まったときの基礎点（判定記号のない行の最頻値）
// 季ごとに基礎点が違うので、季ごとに集める。BV_PLAN は 2022-23〜2025-26 の値（ゲームと同じ時代）
const bvVotes = {}, bvVotesS = {};
const vote = (o, k, bv) => { const v = (o[k] ||= {}); v[bv] = (v[bv] || 0) + 1; };
const modeOf = (o) => Object.fromEntries(Object.entries(o).map(([c, v]) => [c, Number(Object.entries(v).sort((a, b) => b[1] - a[1])[0][0])]));
for (const r of elemRows) if (r.code === r.plan && ![...r.flags].some((f) => ['<', '<<', 'q', 'e', '*'].includes(f))) { vote(bvVotesS, `${r.season}|${r.plan}`, r.bv); if (r.season >= '2022-23' && r.season <= '2025-26') vote(bvVotes, r.plan, r.bv); }
const BV_PLAN = modeOf(bvVotes), BV_PLAN_S = modeOf(bvVotesS);
for (const e of ELEMENTS) BV_PLAN[e.id] = e.bv;   // ゲームの技はゲームの値（2025-26 の公式値）
const planBv = (r) => BV_PLAN_S[`${r.season}|${r.plan}`] ?? BV_PLAN[r.plan] ?? r.bv;

// 学習用の大会だけで、技ごとの本物の傾向を集める（評価の大会は使わない）
const isTrain = (ev) => !HOLDOUT.includes(ev);
const codeStat = {};
for (const r of elemRows) { if (!isTrain(r.ev)) continue; const o = (codeStat[r.plan] ||= { n: 0, fall: 0, clean: [] }); o.n++; if (r.flags.has('F')) o.fall++; else o.clean.push(r.level); }
const statOf = (c) => { const o = codeStat[c]; if (!o || o.n < 8) return null; return { n: o.n, fallPct: Math.round(100 * o.fall / o.n), avg: o.clean.length ? mean(o.clean) : 0 }; };

// 演技構成点
const pcsAll = [path.join(PROT, 'pcs.csv'), path.join(PROT_X, 'pcs.csv')].flatMap((f) => loadCsv(f)).filter((r) => !isJunior(r.event));   // 2021-22 までは 5 項目なので、下の n === 3 で外れる
const pcsPerf = new Map();
for (const r of pcsAll) { const k = `${r.event}|${r.segment}|${r.rank}|${r.team_code}`; const o = (pcsPerf.get(k) || { factor: Number(r.factor), sum: 0, n: 0 }); o.sum += Number(r.panel_score); o.n++; pcsPerf.set(k, o); }

// 1 演技 = 計画した技の並び＋本物の点
const PERF = [];
for (const [k, els] of perfs) {
  const p = pcsPerf.get(k); if (!p || p.n !== 3) continue;
  const tes = els.reduce((a, r) => a + r.score, 0), pcs = p.sum * p.factor;
  PERF.push({ key: k, ev: els[0].ev, season: els[0].season, era: era(els[0].season), seg: els[0].seg, rank: els[0].rank, els, plan: els.map((r) => r.plan), bvSum: els.reduce((a, r) => a + planBv(r), 0), tes, pcs, total: tes + pcs, falls: els.filter((r) => r.flags.has('F')).length });
}
const PERF_TRAIN = PERF.filter((p) => isTrain(p.ev)), PERF_EVAL = PERF.filter((p) => !isTrain(p.ev));
// 比べるのは同じ種目・同じルールの時代（2026-27 は要素の決まりが変わったので別にする）
const ERA_OLD = '2025-26 まで';
const pctile = (seg, bv, ea = ERA_OLD) => { const a = PERF_TRAIN.filter((p) => p.seg === seg && p.era === ea).map((p) => p.bvSum); return Math.max(1, Math.round(100 * a.filter((x) => x > bv).length / a.length)); };
const similar = (seg, bv, exceptKey, k = 15, ea = ERA_OLD) => PERF_TRAIN.filter((p) => p.seg === seg && p.era === ea && p.key !== exceptKey).sort((a, b) => Math.abs(a.bvSum - bv) - Math.abs(b.bvSum - bv)).slice(0, k);

// 読みやすい名前
const plainName = (c) => gloss(c).replace(/^(連続ジャンプ|ジャンプ)：/, '').replace(/（[^）]*）/g, '').replace(/＋/g, '、');
const GAME_EL = Object.fromEntries(ELEMENTS.map((e) => [e.id, e]));
const nameOf = (c) => GAME_EL[c]?.name || plainName(c);

// =====================================================================
// 1.【構成採点】
// =====================================================================
function riskOf(codes) {
  let best = null;
  for (const c of new Set(codes)) { const s = statOf(c); if (!s) continue; if (!best || s.fallPct > best.s.fallPct || (s.fallPct === best.s.fallPct && s.avg < best.s.avg)) best = { c, s }; }
  return best;
}
const compPrompt = (p, v) => v === 0
  ? `【構成採点】${p.season}・ペア・${SEG_JA[p.seg]}／要素（${p.plan.length}）: ${p.plan.join(', ')}`
  : `【構成採点】${p.season} の${SEG_JA[p.seg]}の構成：${p.plan.join(' → ')}　この構成だと本物の大会で何点くらい？`;
function compCompletion(p) {
  const sim = similar(p.seg, p.bvSum, p.key, 15, p.era), tot = sim.map((x) => x.total);
  const top = p.els.map((r) => ({ c: r.plan, bv: planBv(r) })).sort((a, b) => b.bv - a.bv).slice(0, 2);
  const risk = riskOf(p.plan);
  const riskLine = risk && risk.s.fallPct > 0
    ? `注意: ${risk.c} は本物で転倒 ${risk.s.fallPct}%（${risk.s.n} 本中）、転倒を除く出来栄えは平均 ${sgn1(risk.s.avg)}。転倒すると出来栄え −5 に加えて減点 1.0 が入ります [K091][K011]`
    : risk ? `注意: 大きな転倒リスクの技はありません。出来栄えの平均がいちばん低いのは ${risk.c}（平均 ${sgn1(risk.s.avg)}）です` : '注意: 本物のデータが少ない技が多く、予想の幅は広めです';
  return `予想: 技術点 ${f2(p.tes)}／演技構成点 ${f2(p.pcs)}／合計 ${f2(p.total)}（減点を除く）\n` +
    `基礎点の合計: ${f2(p.bvSum)}（すべて決まった場合。${p.era === ERA_OLD ? '2022-23〜2025-26' : '2026-27'} の本物の${SEG_JA[p.seg]}の中で上位 ${pctile(p.seg, p.bvSum, p.era)}%）\n` +
    `似た難しさの本物の演技 ${sim.length} 件: 合計 ${f1(quant(tot, 0.1))}〜${f1(quant(tot, 0.9))}（中央 ${f1(quant(tot, 0.5))}）\n` +
    `得点源: ${top.map((t) => `${t.c}（基礎点 ${f2(t.bv)}）`).join('・')}\n${riskLine}`;
}
const compTrain = dedupe(PERF_TRAIN.flatMap((p) => [0, 1].map((v) => [compPrompt(p, v), compCompletion(p)])));
const compEvalTrainP = new Set(compTrain.map((r) => r[0]));
const compEval = mk(12).shuffle(PERF_EVAL).filter((p) => !compEvalTrainP.has(compPrompt(p, 0))).slice(0, 100).map((p) => [compPrompt(p, 0), compCompletion(p), 'comp', HGROUP[p.ev]]);

// =====================================================================
// 2.【実況】ゲームの出来事（game.js の形式）＋本物の採点表の判定
// =====================================================================
const GRADES = ['perfect', 'great', 'good', 'miss'];
function simulate(R, n = 7) {
  const { rng, ri, shuffle } = R, skill = rng();
  const w = [0.15 + 0.5 * skill, 0.25 + 0.1 * skill, 0.3 - 0.2 * skill, 0.3 - 0.4 * skill].map((x) => Math.max(0.02, x)), wt = w.reduce((a, b) => a + b, 0);
  const pickGrade = () => { let acc = 0; const r = rng(); for (let i = 0; i < 4; i++) { acc += w[i] / wt; if (r < acc) return GRADES[i]; } return 'good'; };
  const prog = shuffle(ELEMENTS).slice(0, n);
  let stamina = 100, combo = 0; const events = [];
  prog.forEach((el, index) => {
    const grade = pickGrade(), result = G.resolveElement(el, { grade, stamina, rng });
    events.push({ el, result, grade, ctx: { index, total: prog.length, stamina, combo } });
    combo = result.success ? combo + 1 : 0; stamina = result.staminaAfter;
  });
  return { prog, events };
}
// ---- v4 の実況：research/commentary/style_notes.md と patterns.csv の原則で作り直し ----
// 要素名＋一言が基本／前置きは 3 回に 1 回／転倒は「短い事実」＋「次への一言」で、同じ演技の中で同じ文を繰り返さない
// 回転不足の判定は実況では言い切らない（コーチに任せる）／ステップ・スピン・コレオでは黙ることもある（「（無言）」）
// スタミナの数字は言わず「後半」「疲れが出る時間帯」と言う。文言は自作で、放送の台詞を写したものではない
const SILENT = '（無言）';
const shortGame = (el) => (el.id === '3T+2T' ? 'トリプルトウループからのコンビネーション' : String(G.SPOKEN[el.id] || el.name).replace(/^グループ5、/, ''));
const shortReal = (code) => {
  const parts = code.split('+').filter((x) => !['SEQ', 'COMBO', 'REP'].includes(x));
  if (parts.length > 1) return `${plainName(parts[0])}からの${/SEQ/.test(code) ? 'シークエンス' : 'コンビネーション'}`;
  return plainName(code);
};
const OK_LINE = {
  jump: { perfect: ['2 人そろいました', '高さがあります', 'きれいに決めました'], good: ['決まりました', '降りました', 'そろっています'] },
  throw: { perfect: ['大きく投げて、降りました', '距離も高さも十分です', 'きれいに決めました'], good: ['降りました', '決まりました'] },
  twist: { perfect: ['高さがあります。キャッチもしっかり', '高く上がりました'], good: ['キャッチもしっかり', '決まりました'] },
  lift: { perfect: ['高く上がっています', '最後まで持ち上げて、降ろしました'], good: ['降ろしました', '安定しています'] },
  deathspiral: { perfect: ['低い姿勢で回っています', '深い姿勢です'], good: ['回りました', '姿勢が取れています'] },
  spin: { perfect: ['回転がそろっています', '最後までぶれません'], good: ['回り切りました', 'そろっています'] },
  step: { perfect: ['音楽と合っています', '2 人の距離が近いです'], good: ['刻んでいます', '音楽と合っています'] },
  choreo: { perfect: ['リンクを大きく使っています', '音楽と合っています'], good: ['流れを保っています'] },
};
const SHAKY_LINE = { jump: ['こらえました', '少し乱れましたが、降りています'], throw: ['こらえました', '着氷で少し乱れました'], twist: ['キャッチで少し乱れました', 'こらえました'],
  lift: ['降ろすところで少し崩れました', '少しふらつきました'], deathspiral: ['少し姿勢が高くなりました'], spin: ['少し回転がずれました'], step: ['少しタイミングがずれました'], choreo: ['少し動きが小さくなりました'] };
const FALL_FACT = (name, t) => [`あっと。${name}は転倒です。`, `${name}は転倒です。`, t === 'throw' ? 'スローは着氷で転倒です。' : `${name}、転倒がありました。`];
const FALL_NEXT = (left) => (left > 0 ? ['すぐに立ち上がりました。', `演技はまだ残り ${left} 要素あります。`, 'すぐに立ち上がって、次へ。'] : ['最後の要素でした。', '最後まで滑り切ります。']);
// 1 演技ぶんの実況。st は演技の中で使った転倒の文を覚えておく
function liveLine(R, st, { t, name, kind, idx, total, combo, tired }) {
  if (kind === 'fall') {
    const facts = FALL_FACT(name, t).filter((x) => !st.used.has(x)), nexts = FALL_NEXT(total - idx - 1).filter((x) => !st.used.has(x));
    const a = R.pick(facts.length ? facts : FALL_FACT(name, t)), b = R.pick(nexts.length ? nexts : FALL_NEXT(total - idx - 1)); st.used.add(a); st.used.add(b);
    return a + b;
  }
  if ((kind === 'perfect' || kind === 'good') && ((['step', 'spin', 'choreo'].includes(t) && R.rng() < 0.3) || (combo >= 2 && R.rng() < 0.12))) return SILENT;
  let pre = '';
  if (R.rng() < 0.34) pre = idx === 0 ? '最初は' : idx === total - 1 ? '最後の要素、' : idx >= Math.ceil(total / 2) ? '後半に入って、' : '';
  const body = kind === 'wobble' ? `${name}、${R.pick(SHAKY_LINE[t] || SHAKY_LINE.jump)}。` : `${name}。${R.pick((OK_LINE[t] || OK_LINE.jump)[kind])}。`;
  let line = pre + body;
  if (kind === 'perfect' && combo >= 3 && R.rng() < 0.5) line += 'ここまでノーミスです。';
  else if (tired && kind !== 'perfect' && R.rng() < 0.5) line += '疲れが出る時間帯です。';
  return line;
}
function liveGamePerf(R) {
  const st = { used: new Set() };
  return simulate(R).events.map((ev) => {
    const kind = G.liveKind(ev.result);
    return [G.livePrompt(ev.el, ev.result, ev.ctx), liveLine(R, st, { t: ev.el.type, name: shortGame(ev.el), kind, idx: ev.ctx.index, total: ev.ctx.total, combo: ev.ctx.combo, tired: ev.ctx.stamina < 30 && ev.ctx.index >= 3 })];
  });
}
const evalWord = (lv) => (lv >= 2 ? '高い' : lv >= 0.5 ? 'やや高い' : lv > -0.5 ? '標準' : '低い');
const realLivePrompt = (r) => `【実況】ペア・${SEG_JA[r.seg]}／${r.pos}/${r.n}番目／要素: ${r.plan}（${plainName(r.plan)}）／判定: ${flagsJa(r.flags)}／審判の評価: ${evalWord(r.level)}／ここまでの転倒: ${r.fallsBefore}回`;
function realLiveCall(R, st, r) {
  const t = TYPE_OF(r.code), f = r.flags, name = shortReal(r.plan);
  if (f.has('F')) return liveLine(R, st, { t, name, kind: 'fall', idx: r.pos - 1, total: r.n });
  if (f.has('<<') || f.has('<') || f.has('q')) return `${name}。着氷はしました。${R.rng() < 0.5 ? '回転はどうだったか、あとでリプレーで見てみましょう。' : ''}`;
  if (f.has('*')) return `${name}。ここは判定を待ちます。`;
  const kind = r.level >= 2 ? 'perfect' : r.level >= 0.5 ? 'good' : r.level > -0.5 ? 'good' : 'wobble';
  return liveLine(R, st, { t, name, kind, idx: r.pos - 1, total: r.n, combo: r.fallsBefore === 0 ? r.pos - 1 : 0, tired: false });
}
// 場面の実況（入場・演技終了・得点待ち・得点発表・順位）。ペアの名前は架空
const PAIR_NAMES = ['ニュースター・ペア', 'オーロラ組', 'ブルーウィング組', 'ほしぞら組', 'シルバーリンク組', 'あさひ組', 'ミルキーウェイ組', 'こはる組', 'ノースライト組', 'みなと組'];
function sceneRow(R) {
  const p = R.pick(PERF_TRAIN.filter((x) => x.era === ERA_OLD)), name = R.pick(PAIR_NAMES), seg = SEG_JA[p.seg], k = R.ri(0, 5);
  if (k === 0) { const rank = R.rng() < 0.5 ? R.ri(1, 8) : 0; return [`【実況】場面: 入場／ペア: ${name}／種目: ${seg}${rank ? `／ここまで: ${rank}位` : ''}`, R.rng() < 0.25 ? SILENT : rank ? `ここまで${rank}位。${name}の${seg}です。` : `${name}、${seg}です。`]; }
  if (k === 1) { const late = R.pick(['良い', '乱れ']); return [`【実況】場面: 演技終了／ペア: ${name}／種目: ${seg}／ミス: ${p.falls}回／後半: ${late}`,
    p.falls === 0 ? R.pick(['ノーミスの演技です。', `${name}、ノーミスで滑り切りました。`]) : late === '良い' ? `${p.falls}つのミスはありましたが、最後まで攻めました。` : `${name}、${seg}を滑り切りました。`]; }
  if (k === 2) { const best = p.els.slice().sort((a, b) => b.score - a.score)[0]; const nm = shortReal(best.plan); return [`【実況】場面: 得点待ち／見せ場: ${best.plan}（${nm}）`, R.rng() < 0.4 ? '得点を待ちます。' : `${nm}、あれは大きかったですね。`]; }
  if (k === 3) { const pb = R.rng() < 0.25; return [`【実況】場面: 得点発表／合計: ${f2(p.total - p.falls)}／技術点: ${f2(p.tes)}／演技構成点: ${f2(p.pcs)}／減点: ${p.falls ? '-' + p.falls.toFixed(2) : 'なし'}／自己ベスト: ${pb ? 'あり' : 'なし'}`,
    `得点は ${f2(p.total - p.falls)}。技術点 ${f2(p.tes)}、演技構成点 ${f2(p.pcs)}。${pb ? '自己ベストを更新しました。' : ''}`]; }
  const rank = R.ri(1, 10), gap = rank === 1 ? 0 : f2(R.rng() * 15), left = R.ri(0, 8);
  return [`【実況】場面: 順位／順位: ${rank}位／トップとの差: ${gap}／残り: ${left}組`, `現在 ${rank}位です。${rank > 1 && R.rng() < 0.6 ? `トップとの差は ${gap} 点。` : ''}${left > 0 && R.rng() < 0.5 ? `残りは ${left} 組です。` : ''}`];
}
const LR = mk(31);
const liveGame = build(600, () => liveGamePerf(LR));
// 本物の判定：演技ごとに順番に読む（転倒の文が同じ演技で重ならないように）
const liveRealPerfs = LR.shuffle([...perfs.values()].filter((l) => isTrain(l[0].ev)));
const liveRealRows = [];
for (const l of liveRealPerfs) { const st = { used: new Set() }; for (const r of l) liveRealRows.push([realLivePrompt(r), realLiveCall(LR, st, r), [...r.flags].some((x) => ['F', '<', '<<', 'q', 'e', '!', '*'].includes(x))]); if (liveRealRows.length > 6000) break; }
const liveReal = dedupe([...liveRealRows.filter((x) => x[2]).slice(0, 150), ...liveRealRows.filter((x) => !x[2]).slice(0, 170)].map((x) => [x[0], x[1]])).slice(0, 300);
const liveScene = build(250, () => [sceneRow(LR)]);
const LE = mk(41), liveTrainP = new Set([...liveGame, ...liveReal, ...liveScene].map((r) => r[0]));
const liveEval = [];
for (let t = 0; liveEval.length < 20 && t < 4000; t++) for (const r of liveGamePerf(LE)) if (liveEval.length < 20 && !liveTrainP.has(r[0]) && !liveEval.some((x) => x[0] === r[0])) liveEval.push([...r, 'live', 'game']);


// =====================================================================
// 3.【コーチ】関西弁。キャラ設定は 決定版.md（架空の元ペア選手。実在の選手は出さない）
// =====================================================================
const SP_REQ = ['lift', 'twist', 'throw', 'jump', 'spin', 'deathspiral', 'step'];   // [K187]
const CLOSE_COMP = ['この構成で一回いってみよか！', 'ほな、滑ってみよ！', 'どこで攻めるか決めるのは、あんたやで。', 'まずはこれで滑って、リプレイで確かめよ。', 'ワイは好きやで、この構成。ほな、いってこい！', 'よっしゃ、腹くくっていこか！'];
function coachCompCompletion(R, seg, codes, isGame) {
  const bvs = codes.map((c) => BV_PLAN[c] ?? 0), sum = bvs.reduce((a, b) => a + b, 0), pct = pctile(seg, sum), segJa = SEG_JA[seg];
  const L = [];
  if (pct <= 20) L.push(`${R.pick(['この構成はかなり難しいでぇ！', 'この構成はかなり難しいでぇ。', '攻めた構成やなあ！', 'おっ、強気やな！'])}基礎点の合計は ${f2(sum)}。本物の${segJa}でも上位 ${pct}% に入る難しさやで。`);
  else if (pct <= 55) L.push(`${R.pick(['ええバランスや。', 'なかなかええ構成やん。'])}基礎点の合計は ${f2(sum)}、本物の${segJa}で上位 ${pct}% くらいや。`);
  else L.push(`${R.pick(['手堅い構成やな。', 'まずは確実にいく構成やな。'])}基礎点の合計は ${f2(sum)}、本物の${segJa}やと上位 ${pct}% あたりや。`);
  const sim = similar(seg, sum, null), tes = sim.map((x) => x.tes);
  L.push(`似た難しさの本物の演技は、技術点 ${f1(quant(tes, 0.1))}〜${f1(quant(tes, 0.9))} 点（真ん中 ${f1(quant(tes, 0.5))}）やったで。`);
  const ti = bvs.indexOf(Math.max(...bvs));
  L.push(`稼ぎ頭は ${nameOf(codes[ti])}（基礎点 ${f2(bvs[ti])}）や。`);
  const risk = riskOf(codes);
  if (risk && risk.s.fallPct >= 3) {
    const late = codes.lastIndexOf(risk.c) >= Math.ceil(codes.length * 2 / 3);
    L.push(`いちばん怖いのは ${nameOf(risk.c)}。本物でも ${risk.s.fallPct}% が転んどる技や。転んだら出来栄え −5 に減点 1.0 も付くから、ここは確実にいきたいとこやな [K091][K011]。` + (late ? (isGame ? 'しかも終盤に置いとるから、スタミナが減ったとこで跳ぶことになるで（ゲームの決まりや）。' : 'しかもそれが終盤や。体力が落ちたとこで跳ぶのは度胸がいるで。') : ''));
  } else if (risk) L.push(`${nameOf(risk.c)} も含めて、本物でほとんど転ばへん安定した技が並んどるな。`);
  if (isGame) {
    // もっと点を取りたいときの入れ替え（同じ種類で基礎点が高いゲームの技）
    const ups = codes.map((c) => { const a = GAME_EL[c]; const b = ELEMENTS.filter((e) => e.type === a.type && e.bv >= a.bv + 0.5 && !codes.includes(e.id)).sort((x, y) => x.bv - y.bv)[0]; return b ? { a, b } : null; }).filter(Boolean);
    if (ups.length) { const u = R.pick(ups); L.push(`もっと点を狙うなら、${u.a.name}を${u.b.name}に変えると基礎点 +${f2(u.b.bv - u.a.bv)} や。そのかわりゲームでの成功率は ${Math.round(u.a.rate * 100)}% → ${Math.round(u.b.rate * 100)}% に下がるで。`); }
    const types = codes.map((c) => GAME_EL[c].type), missing = SP_REQ.filter((t) => !types.includes(t));
    const dup = Object.entries(types.reduce((o, t) => ((o[t] = (o[t] || 0) + 1), o), {})).filter(([, n]) => n >= 2).map(([t]) => TYPE_JA[t]);
    if (missing.length) L.push(`ちなみに本物のショートやったら、${missing.map((t) => TYPE_JA[t]).join('・')}も入れなあかん決まりやで [K187]。ゲームでは自由に組めるけどな。`);
    else if (dup.length) L.push(`${dup.join('・')}が 2 本以上あるな。本物のショートは種類ごとに決まった本数なんやで [K187]。`);
  } else {
    // 本物の構成：レベルを 1 つ上げたときの基礎点の差
    const ups = codes.map((c) => { const m = /^(.*?)(\d)$/.exec(c); if (!m || /\+/.test(c)) return null; const n2 = `${m[1]}${Number(m[2]) + 1}`; return BV_PLAN[n2] && BV_PLAN[c] ? { a: c, b: n2, d: BV_PLAN[n2] - BV_PLAN[c] } : null; }).filter(Boolean);
    if (ups.length) { const u = R.pick(ups); L.push(`${u.a} をレベル ${u.b.slice(-1)} の ${u.b} にできたら、基礎点 +${f2(u.d)} や。レベルは満たした特徴の数で決まるんやで [K198]。`); }
  }
  L.push(R.pick(CLOSE_COMP));
  return L.join('\n');
}
const coachCompPrompt = (seg, codes) => `【コーチ】構成の相談／${SEG_JA[seg]}（${codes.length} 要素）: ${codes.join(' → ')}`;
const CR = mk(51);
const coachCompGame = build(300, () => { const codes = CR.shuffle(ELEMENTS).slice(0, 7).map((e) => e.id); return [[coachCompPrompt('SP', codes), coachCompCompletion(CR, 'SP', codes, true)]]; });
const coachCompReal = dedupe(CR.shuffle(PERF_TRAIN.filter((p) => p.era === ERA_OLD)).map((p) => [coachCompPrompt(p.seg, p.plan), coachCompCompletion(CR, p.seg, p.plan, false)])).slice(0, 300);

// ---- リプレイ（ゲームの演技）----
const KIND_COACH = { perfect: '成功（加点大）', good: '成功', wobble: '乱れ', fall: '転倒' };
const coachKind = (r) => (r.fall ? 'fall' : !r.success ? 'wobble' : r.goe >= 3 ? 'perfect' : 'good');
const coachReplayPrompt = (ev) => `【コーチ】リプレイ／要素: ${ev.el.id}（${ev.el.name}）／結果: ${KIND_COACH[coachKind(ev.result)]}／出来栄え: ${sgn(ev.result.goe)}／タイミング: ${G.GRADE_JA[ev.grade]}／スタミナ: ${Math.round(ev.ctx.stamina)}`;
function coachReplayCompletion(R, ev) {
  const { el, result, grade, ctx } = ev, kind = coachKind(result), goe = result.goe, wp = G.watchPoints(el);
  const L = [];
  const LAND = ['jump', 'throw', 'twist'].includes(el.type);
  L.push({ perfect: R.pick([`${el.name}の出来栄えめっちゃええやん！これは得点伸びるで！`, `${el.name}の出来栄えめっちゃええやん！`, 'めっちゃええやん！これは得点伸びるで！', 'うわ、最高やん！文句なしや！']), good: R.pick(['ええやん！', 'ええやんええやん！', 'よう決めた！', 'うん、ええ感じやで。']), wobble: R.pick(LAND ? ['着氷が乱れとんなぁ。これは減点やで。', '着氷が乱れとんなぁ。', 'おしい！あとちょっとやったな。'] : ['乱れとんなぁ。これは減点やで。', 'おしい！あとちょっとやったな。']), fall: R.pick(['あかん、転んでもうたな。', 'あちゃー、転んでもうたな。', 'あかーん！…まあ、切り替えていこ。', '痛かったなあ。でも気にしたらあかんで。']) }[kind]);
  L.push(`基礎点 ${f2(result.bv)} に出来栄え ${sgn(goe)}（基礎点の ${Math.abs(goe) * 10}%）で ${result.goeScore >= 0 ? '+' : ''}${f2(result.goeScore)}、合わせて ${f2(result.total)} 点や。`);
  if (result.fall) L.push('転倒は 1 点の減点やな。それに出来栄えも −5 に決まっとるんや [K091][K011]。');
  else if (!result.success) L.push(`転倒やないけど、着氷か姿勢が乱れて減点や。手をつく・二回踏む・ぐらつくは減点のサインやで [K207]。`);
  else if (goe >= 4) L.push(`「${wp[0]}」も「${wp[1]}」もできとったから、加点がようけ付いたんや [K076]。`);
  else if (goe >= 2) { const w = R.pick(wp.slice(1)); L.push(`加点は付いたけど、「${w}」がもうひとつやったかな [K076]。`); wp.splice(wp.indexOf(w), 1); wp.push(w); }
  else L.push(`成功はしたけど、加点は少なめや。加点は「ええとこ」の数で決まるんやで [K076]。`);
  if (grade === 'miss' || grade === 'good') L.push(R.pick(['タイミングもちょっとずれとったな。', 'ボタンのタイミングがもう少し合うと、成功しやすなるで（ゲームの決まりや）。']));
  if (ctx.stamina < 40) L.push('スタミナも減っとった。きつい技は前半に置くのも手やで（ゲームの決まりや）。');
  if (result.fall) L.push(`次はまず「${wp[0]}」を意識して、確実に降りることからや。`);
  else if (goe < 5) L.push(`次は「${goe >= 2 && goe < 4 ? wp[wp.length - 1] : R.pick(wp)}」を意識してみ。そこが決まったら、もう一段上がるで。`);
  const s = statOf(el.id);
  if (s && R.rng() < 0.6) L.push(`ちなみに本物の大会やと、${el.id} の出来栄えは転倒を除いて平均 ${sgn1(s.avg)} や。` + (goe >= 3 ? 'ゲームはちょっと甘めに出とるで。' : ''));
  return L.join('\n');
}
const RR = mk(61);
const coachReplay = build(600, () => simulate(RR).events.map((ev) => [coachReplayPrompt(ev), coachReplayCompletion(RR, ev)]));

// ---- 本物の採点の見方（本物の審判 9 人の点）----
const TYPE_NOTE_K = {
  twist: 'ツイストは、女の人の高さと、男の人のやわらかいキャッチ、着氷のあとの勢いを見るんや [K204][K079]。',
  throw: 'スローは、投げた距離と高さ、着氷のあとに流れが残るかが加点の先頭やで [K205][K081]。',
  lift: 'リフトは、男の人の腕がぴんと伸びて安定しとるか、降りるまでスピードを保てるかや [K208][K078]。',
  jump: 'ペアのジャンプは、まず 2 人のそろいを見るんや [K139][K080]。',
  deathspiral: 'デススパイラルは、女の人の頭の低さと、男の人の軸がぶれへんか、速さが落ちへんかやで [K209][K083]。',
  step: 'ステップは、2 人が離れんと、曲に合わせて氷全体を使えとるかを見るんや [K210][K084]。',
  spin: 'ペアのスピンは、2 人の軸と速さと距離がそろっとるかや [K082][K105]。',
  choreo: 'コレオは、創造性と曲との合い方、2 人のそろいが加点のポイントやで [K085]。',
};
function realReasonKansai(r) {
  const f = r.flags, lv = r.level;
  if (f.has('F')) return '「F」は転倒の印や。出来栄えは −5 に決まって、別に 1.0 点の減点も入るで [K050][K091][K011]。';
  if (f.has('*')) return '「*」は要件を満たさへんかった印で、この要素は点がつかへんのや [K047]。';
  if (f.has('<<')) return '「<<」はダウングレード、回転が 1/2 以上足りへんかった印や。基礎点が 1 回転少ない技の値になって、出来栄えも大きく下がるで [K043][K093]。';
  if (f.has('<')) return '「<」は回転不足や。1/4 より多く 1/2 より少なく足りへんかった。基礎点も出来栄えも下がるんや [K042][K093]。';
  if (f.has('q')) return '「q」は 1/4 回転ちょうど足りへん着氷や。基礎点はそのままで、出来栄えだけ下がるんやで [K041]。';
  if (f.has('e') || f.has('!')) return '踏み切りのエッジに問題があった印（e か !）や。出来栄えが下がるで [K045][K094]。';
  const base = lv >= 2.5 ? 'ええとこが 3 つ以上そろった高い評価や [K076]。' : lv >= 1.5 ? 'ええとこが 2 つくらいそろった評価や [K076]。' : lv >= 0.5 ? 'ええとこが 1 つくらいの評価や [K076]。' : lv > -0.5 ? '加点も減点も目立たん、ふつうの出来や [K077]。' : '着氷や姿勢の乱れで、減点のほうが勝った評価や [K077][K207]。';
  return base + TYPE_NOTE_K[TYPE_OF(r.code)];
}
const coachRealPrompt = (r) => `【コーチ】本物の採点の見方／${SEG_JA[r.seg]}／要素: ${r.code}（${plainName(r.plan)}）／判定: ${flagsJa(r.flags)}／審判 ${r.js.length} 人の出来栄え: ${r.js.slice().sort((a, b) => a - b).map(sgn).join(', ')}`;
function coachRealCompletion(R, r) {
  const srt = r.js.slice().sort((a, b) => a - b), s = sd(r.js);
  const L = [`審判 ${r.js.length} 人の点は ${sgn(srt[0])}〜${sgn(srt[srt.length - 1])}。いちばん高いのと低いのを外した平均が ${sgn((Math.round(r.level * 100) / 100).toFixed(2))} や [K005]。`];
  L.push(realReasonKansai(r));
  L.push(s >= 1.0 ? '審判でけっこう意見が割れとるな。見る人によって評価が分かれる演技やったんや。' : s <= 0.5 ? '審判の意見はほぼそろっとる。誰が見ても同じくらいの出来やったってことや。' : '審判の意見はだいたいそろっとるな。');
  return L.join('\n');
}
const RS = mk(71);
const coachRealCand = RS.shuffle(elemRows.filter((r) => isTrain(r.ev)));
const coachRealFlag = coachRealCand.filter((r) => [...r.flags].some((x) => ['F', '<', '<<', 'q', 'e', '!', '*'].includes(x))).slice(0, 70);
const coachReal = dedupe([...coachRealFlag, ...coachRealCand.filter((r) => !coachRealFlag.includes(r)).slice(0, 140)].map((r) => [coachRealPrompt(r), coachRealCompletion(RS, r)])).slice(0, 200);

// ---- 質問・豆知識（知識 260 件。ゲーム設計の K255〜K260 は除く）----
const kb = loadCsv(path.join(ROOT, 'research/knowledge.csv')).filter((k) => Number(k.id.slice(1)) <= 254);
const kq = {};
for (const n of [1, 2, 3]) Object.assign(kq, JSON.parse(fs.readFileSync(path.join(ROOT, `dataset_v2/src/kq_part${n}.json`), 'utf8')));
const stripEnd = (s) => String(s).trim().replace(/[。.]+$/, '');
// 文末を関西弁に（見本：「出来栄えは〇〇で評価されるで」「〇〇の技やで」）。数字やかっこで終わる文はそのまま
const END_RULES = [[/(ねん|んや|やで|やな|へん)$/, ['$1']], [/ではない$/, ['ちゃうで', 'ちゃうねん', 'ちゃうんや']], [/でない$/, ['ちゃうで', 'ちゃうねん']], [/なければならない$/, ['なあかん', 'なあかんねん']], [/なければいけない$/, ['なあかん', 'なあかんねん']],
  [/しない$/, ['せえへんで', 'せえへんねん', 'せえへんのや']], [/できない$/, ['できへんで', 'できへんねん', 'できへんのや']],
  [/([らかえけさわまがばた])ない$/, ['$1へんで', '$1へんねん', '$1へんのや']], [/ている$/, ['とるで', 'とんねん', 'とるんや']], [/ていた$/, ['とったんや', 'とったんやで']],
  [/である$/, ['やで', 'やねん', 'や']], [/です$/, ['やで', 'やねん']], [/ます$/, ['るで', 'るねん']], [/だった$/, ['やったんや', 'やってん', 'やったんやで']], [/だ$/, ['や', 'やで', 'やねん']],
  [/([うくすつぬむぶぐる])$/, ['$1で', '$1ねん', '$1んや', '$1んやで']], [/い$/, ['いで', 'いねん', 'いんや']], [/た$/, ['たんや', 'たんやで', 'てん']],
  [/([一-龥ぁ-んァ-ヶー]|[a-zA-Z])$/, ['$1や', '$1やで', '$1やねん', '$1やな']], [/([\d）)])$/, ['$1や', '$1やで']]];
const KR = mk(83);
const endOf = (y) => (y.match(/(で|ねん|んや|んやで|や|やな|のや|てん)$/) || [''])[0];
// 一覧の形（「見出し：A −3、B −2」「①…②…」）を話し言葉に
const CIRC = '①②③④⑤⑥⑦⑧⑨';
const spoken = (t) => String(t).split('。').map((x) => {
  let y = x.replace(/([はが]) (?=[^\d\s−+\-])/g, '$1');
  const m = /^([^：]{1,40})：(.+)$/.exec(y);
  if (!m) return y;
  const head = m[1].trim(), rest = m[2].trim();
  if (/①/.test(rest)) {
    if (/は|る$/.test(head)) return `${head}。${rest}`;
    const items = rest.split(/[①②③④⑤⑥⑦⑧⑨]/).map((z) => z.trim()).filter(Boolean);
    return `${head}は、ぜんぶで ${items.length} つあるねん。${items.map((z, i) => `${CIRC[i]}${z}`).join('、')}`;
  }
  const r2 = rest.replace(/([^、\s]+?)(?: |(?<=）))((?:[−+\-]?\d[\d.]*)(?:〜[−+\-]?\d[\d.]*)?)(?=、|$)/g, '$1は $2');
  return /は|る$/.test(head) ? `${head}。${r2}` : `${head}は、${r2}`;
}).join('。');
const LISTY = (t) => /：|①|\d[\d.]*、/.test(t);
const Q_CLOSE_LIST = ['覚えといてな。', '中継で見るとき、ちょっと注目してみ。', 'いっぺんに覚えんでええで。', '', ''];
const closeFor = (R, raw) => R.pick(LISTY(raw) ? Q_CLOSE_LIST : Q_CLOSE);
const kansai = (t0) => { const t = spoken(t0); let prev = ''; return String(t).split('。').map((x) => { const y = x.trim(); if (!y) return x;
  for (const [re, tos] of END_RULES) if (re.test(y)) { const opts = tos.map((to) => y.replace(re, to)); const ok = opts.filter((o) => endOf(o) !== prev); const out = KR.pick(ok.length ? ok : opts); prev = endOf(out); return out; }
  prev = ''; return y; }).join('。'); };
const Q_OPEN = ['ええとこ聞くなあ。', 'お、ええ質問やん！', 'あー、それな。', 'よっしゃ、教えたろ。', 'それ気になるやろ？', 'ほな説明するわ。', ''];
const Q_CLOSE = ['覚えといてな。', '中継で見るとき、ちょっと注目してみ。', 'ここ、意外と知られてへんねん。', 'おもろいやろ？', 'これ知っとったら、もう通やで。', 'な、ちゃんと理由あるやろ？', '', ''];
function coachAnswer(R, k, long) {
  const body = kansai(long && stripEnd(k.detail_ja) ? `${stripEnd(k.fact_ja)}。${stripEnd(k.detail_ja)}` : stripEnd(k.fact_ja)), src = (k.source_id || '').split(/[;；]/).filter(Boolean).join('、');
  const tent = k.confidence === '要確認' ? 'ただ、ここは公式の文書で確かめきれてへんから、要確認やで。' : '';
  return `${R.pick(Q_OPEN)}${body}。[${k.id}]（出典 ${src}）${tent}${tent ? '' : closeFor(R, k.fact_ja + k.detail_ja)}`.trim();
}
// v2 と同じ 30 件を評価用に取り置く（3 問目は学習に入れない）
const evalKids = new Set(mk(21).shuffle(loadCsv(path.join(ROOT, 'research/knowledge.csv')).map((k) => k.id)).slice(0, 30));
const QR = mk(81);
const coachQa = [], coachQaEval = [];
for (const k of kb) {
  const qs = kq[k.id]; if (!qs || qs.length < 3) throw new Error(`質問が足りない: ${k.id}`);
  qs.forEach((q, i) => {
    const row = [`【コーチ】質問／${q.trim()}`, coachAnswer(QR, k, i !== 0)];
    if (i === 2 && evalKids.has(k.id)) coachQaEval.push([...row, 'coach_qa', k.id]); else coachQa.push(row);
  });
}
// 場面の豆知識：技の前にひとこと
const SCENE_CAT = { twist: ['ツイストリフト'], throw: ['スロージャンプ'], lift: ['リフト'], deathspiral: ['デススパイラル'], spin: ['スピン'], step: ['ステップ・コレオシークエンス'], jump: ['サイドバイサイドジャンプ', '技の見分け方'] };
const TRIVIA_OPEN = ['豆知識いくで！', 'なあなあ、知っとる？', 'ちょっと聞いてや。', '次の技の前にひとつだけ。', '知っとった？', 'ここだけの話な、'];
const coachTrivia = [];
for (const [t, cats] of Object.entries(SCENE_CAT)) for (const k of kb.filter((x) => cats.includes(x.category) && !evalKids.has(x.id) && (t !== 'jump' || /ジャンプ|トウ|サルコウ|ループ|フリップ|ルッツ|アクセル|着氷/.test(x.fact_ja)))) {
  for (const el of ELEMENTS.filter((e) => e.type === t).slice(0, 2)) coachTrivia.push([`【コーチ】豆知識／場面: ${el.name}（${el.id}）の前`, `${QR.pick(TRIVIA_OPEN)}${kansai(stripEnd(k.fact_ja))}。[${k.id}]${k.confidence === '要確認' ? '（要確認）' : ''}`]);
}

// ---- れのあの豆知識（research/trivia.csv・trivia_extra.csv）----
// 確認済みだけ／知識ベースや他の豆知識と重なるもの（dup あり）は除く／実在の人名（歴史上の選手を含む）が出る行は除く
const TRIVIA_HAS_NAME = new Set(['T006', 'T015', 'T018', 'T019', 'T020', 'T023', 'T024', 'T028', 'T029', 'T030', 'T031']);
const cleanTxt = (x) => String(x || '').replace(/（ほか:[^）]*）/g, '').replace(/https?:\/\/\S+/g, '').trim();
const triviaAll = ['research/trivia.csv', 'research/trivia_extra.csv'].flatMap((f) => loadCsv(path.join(ROOT, f)));
const triviaUse = triviaAll.filter((t) => t.confidence === '確認済' && !t.dup && !TRIVIA_HAS_NAME.has(t.id));
const TR = mk(85), coachTriviaR = [];
for (const t of triviaUse) {
  const fact0 = stripEnd(cleanTxt(t.trivia_ja)), det0 = stripEnd(cleanTxt(t.detail_ja)), fact = kansai(fact0), both = kansai(det0 ? `${fact0}。${det0}` : fact0);
  coachTriviaR.push([`【コーチ】豆知識／テーマ: ${t.category}`, `${TR.pick(TRIVIA_OPEN)}${fact}。[${t.id}]${closeFor(TR, fact0)}`]);
  coachTriviaR.push([`【コーチ】質問／${t.category}の豆知識を教えて`, `${TR.pick(Q_OPEN)}${both}。[${t.id}]${closeFor(TR, fact0 + det0)}`.trim()]);
}

// ---- 本物のペアの得意技（実名なし。学習用 26 大会の採点表から計算）----
// 例：「本物の大会には、ツイストで出来栄え平均 +2.6 を取るペアもおるで」。チーム番号・名前・大会名は出さない
const teamType = {};
for (const r of elemRows) { if (!isTrain(r.ev)) continue; const t = TYPE_OF(r.code), k = `${r.team}|${t}`; const o = (teamType[k] ||= { team: r.team, t, lv: [], fall: 0 }); o.lv.push(r.level); if (r.flags.has('F')) o.fall++; }
const typeAvg = {}; for (const o of Object.values(teamType)) { const a = (typeAvg[o.t] ||= []); a.push(...o.lv); }
const PAIR_FACTS = [];
const TYPE_WHY = {
  twist: '高さとキャッチのきれいさで加点を重ねとるんやろな [K079]', throw: '投げの距離と高さ、着氷のあとの流れで加点を取っとるんやろな [K081]',
  lift: '腕が伸びて安定して、降りるまでスピードを保てとるんやろな [K078]', jump: '2 人のそろいがええんやろな。ペアのジャンプはそろいが最初の加点項目や [K139]',
  deathspiral: '女の人の姿勢の低さと速さを保てとるんやろな [K083]', step: '2 人が離れんと、曲に合わせて氷を大きく使えとるんやろな [K084]',
  spin: '2 人の軸と速さがそろっとるんやろな [K082]', choreo: '曲との合い方と 2 人のそろいで加点を取っとるんやろな [K085]',
};
for (const t of Object.keys(TYPE_WHY)) {
  const all = typeAvg[t]; if (!all) continue; const m = mean(all);
  const top = Object.values(teamType).filter((o) => o.t === t && o.lv.length >= 6).map((o) => ({ ...o, avg: mean(o.lv) })).sort((a, b) => b.avg - a.avg).slice(0, 4);
  for (const o of top) PAIR_FACTS.push({ t, n: o.lv.length, avg: o.avg, m, fallPct: Math.round(100 * o.fall / o.lv.length) });
}
// 転倒が少ないペア（全要素 40 本以上）
const teamAll = {}; for (const r of elemRows) { if (!isTrain(r.ev)) continue; const o = (teamAll[r.team] ||= { n: 0, fall: 0 }); o.n++; if (r.flags.has('F')) o.fall++; }
const allFallPct = 100 * elemRows.filter((r) => isTrain(r.ev) && r.flags.has('F')).length / elemRows.filter((r) => isTrain(r.ev)).length;
const steady = Object.values(teamAll).filter((o) => o.n >= 40).sort((a, b) => a.fall / a.n - b.fall / b.n).slice(0, 3);
const PR = mk(95);
const pairLine = (f) => `${PR.pick(['本物の大会には、', '本物にはな、', 'ちなみに本物では、'])}${TYPE_JA[f.t]}で出来栄えが平均 ${sgn1(f.avg)}（${f.n} 本）を取るペアもおるで。全体の平均は ${sgn1(f.m)} やから、かなり上や。${TYPE_WHY[f.t]}。`;
const coachPairs = [];
for (const f of PAIR_FACTS) {
  const els = ELEMENTS.filter((e) => e.type === f.t);
  coachPairs.push([`【コーチ】本物のペアの話／技: ${TYPE_JA[f.t]}／平均 ${sgn1(f.avg)}`, pairLine(f)]);
  coachPairs.push([`【コーチ】質問／${TYPE_JA[f.t]}が得意なペアっているの？（平均 ${sgn1(f.avg)} の例）`, pairLine(f) + 'ただ、どのペアかは言わへんことにしとるんや。']);
  for (const e of els.slice(0, 2)) coachPairs.push([`【コーチ】豆知識／場面: ${e.name}（${e.id}）の前／本物の得意なペア: 平均 ${sgn1(f.avg)}`, pairLine(f)]);
}
for (const o of steady) {
  const pct = (100 * o.fall / o.n).toFixed(1), line = `本物には、${o.n} 本の要素で転倒がたった ${pct}% のペアもおるで。全体は ${allFallPct.toFixed(1)}% や。転ばへんことは、構成点の上限を守ることにもつながるんや [K034]。`;
  coachPairs.push([`【コーチ】本物のペアの話／転倒の少なさ: ${pct}%`, line]);
  coachPairs.push([`【コーチ】質問／ミスの少ないペアっているの？（転倒 ${pct}% の例）`, line + 'どのペアかは言わへんで。']);
}

// ---- ひとこと（楽しみ方・メタな話）----
const WP_ANY = (R) => R.pick(G.watchPoints(R.pick(ELEMENTS)));
const META = [
  // [場面, (R, st) => プロンプトの状態, (R, st) => 文]
  ['はじめ', () => '', (R) => R.pick([
    'ようこそ！ここでは採点のしくみを、見て・滑って・見直して覚えていくで。むずかしい言葉は後回しでええからな。',
    'フィギュアの点数って「なんでこの点なん？」って思たことない？今日はそれがわかるようになるで。',
    '最初は知識ゼロで大丈夫。見たまんまの感想が、だいたい審判の見とるとこと同じやったりするんや。',
    'このゲームは、本物の審判の点で勉強したコーチ、つまりワイが一緒に見ていくで。気軽に聞いてな。'])],
  ['見る前', (R, st) => (st.wp = WP_ANY(R), `見どころ: ${st.wp}`), (R, st) => R.pick([
    `まずは見るだけでええ。今回見るとこは「${st.wp}」、そこだけでええで。技が終わったら「どう見えた？」って聞くからな。`,
    `見るとこは 1 個だけ。「${st.wp}」。ほかは気にせんでええ。`,
    `「${st.wp}」に注目や。審判もまずそこを見とるんやで。`])],
  ['遊ぶ前', () => '', (R) => R.pick([
    'タイミングよう押したら成功しやすなる。ゲームやからボタンやけど、本物は何千回も練習して体で覚えるんやで。',
    'スタミナにも気ぃつけや。難しい技ばっかり続けると後半しんどなる。これはゲームの決まりやけど、本物も体力の配分は大事や。',
    '緊張せんでええ。転んでも、なんで点が下がったかがわかったら、それで勝ちや。'])],
  ['演技のあと', (R, st) => (st.f = R.pick([0, 0, 1, 1, 2, 3]), st.t = f1(40 + R.rng() * 45), `転倒: ${st.f}回／合計: ${st.t}`), (R, st) => st.f === 0
    ? R.pick([`ノーミスや！${st.t} 点。ミスなしは演技構成点にも効くんやで [K036]。`, `転倒なしで ${st.t} 点、ようやった！ミスがないと構成点の上限も下がらへんのや [K034]。`])
    : st.f === 1 ? R.pick([`転倒 1 回で ${st.t} 点。転倒は技の点だけやなくて、構成点の上限も 9.50 に下がるんや [K034]。`, `${st.t} 点。転んだ 1 回が −5 と減点 1.0 の二重で効いとるで [K091][K011]。`])
    : R.pick([`転倒 ${st.f} 回はさすがに響いたなあ。${st.t} 点や。構成点の上限が 8.75 まで下がるんや [K034]。次は難しい技を 1 個減らしてみよか。`, `${st.t} 点。転倒 ${st.f} 回やと、攻めたぶんより失ったぶんが大きいかもしれんな。ミスのコストも考えよ [K212]。`])],
  ['リプレイ', (R, st) => (st.el = R.pick(ELEMENTS), `要素: ${st.el.id}`), (R, st) => R.pick([
    'ゲームでは見えへんけど、本物は顔の表情とか曲の表現も「表現」の点に入るんやで [K030]。',
    '本物は表情や曲の表現でも評価されるで。ゲームでは見えへんけどな [K030]。',
    '本物は 2 人のそろい方でも評価されるで。手の動きまでぴったりか見てみ [K023]。',
    '本物の中継でもリプレイがあるやろ？審判も一部の要素は映像で見直せるんや [K010]。',
    'ゲームは出来栄えが +3〜+5 まで出やすいけど、本物の大会は +0〜+2 くらいが中心や。本物はもっと厳しいで。',
    'このゲームは手の振りとか衣装の動きまでは見てへん。本物はそういう細かいとこも全部ひっくるめて見とるんや。',
    `${st.el.name}やったら、「${G.watchPoints(st.el)[0]}」をスローで確かめてみ。`])],
  ['構成点の画面', () => '', (R) => R.pick([
    '演技構成点は 3 つ：スケーティング技術、構成、表現や [K023]。ゲームではタイミングや止まった回数から出しとるけど、本物は審判が演技の最中に積み上げて付けるんや [K039]。',
    'ペアは 2 人のそろいもスケーティング技術に入るんやで [K032]。',
    '同じ動きばっかり繰り返すと、構成の点が下がるで [K038]。',
    '構成点はフリーやと係数 2.67 を掛けるから、けっこう大きいんや [K025]。'])],
  ['得点発表', (R, st) => (st.tes = f1(20 + R.rng() * 30), st.pcs = f1(15 + R.rng() * 20), `技術点: ${st.tes}／演技構成点: ${st.pcs}`), (R, st) => R.pick([
    `合計は 技術点 ＋ 演技構成点 − 減点 や [K001]。今回は技術点 ${st.tes}、構成点 ${st.pcs}。どこで稼いでどこで落としたか、内訳を見てみ。`,
    `技術点 ${st.tes} は技の点の合計、構成点 ${st.pcs} は演技全体の点や [K002][K023]。両方そろって初めて高得点になるんやで。`])],
  ['観戦のコツ', () => '', (R) => R.pick([
    'テレビで見るときは、まずツイストの高さを見てみ。女の人がどれだけ高う上がるかで、だいたい加点がわかるで [K204]。',
    'スローの着氷のあと、すーっと流れとったら加点のサインや [K205]。',
    '2 人のジャンプがぴったりそろうか見てみ。ペアはそろいが命やで [K206][K211]。',
    '手をつく、二回踏む、ぐらつく。この 3 つは減点のサインや [K207]。覚えとくだけで中継がめっちゃおもろなるで。',
    '審判は 9 人おって、いちばん高いのと低いのを外して平均するんや [K005][K007]。せやから 1 人だけ極端でも大丈夫なしくみや。',
    '余裕のある演技ほど点が伸びるんや。苦しそうな技に +4・+5 は付かへん [K213]。',
    'ジャンプの前に難しいステップを入れると加点になるんや。何気ない入りより、凝った入りのほうが評価されるで [K214]。',
    'デススパイラルは、女の人の頭がどれだけ氷に近いかを見てみ [K209]。',
    'リフトは、男の人の腕がぴんと伸びとるか、降りるまでスピードが落ちへんかやで [K208]。'])],
  ['点が低かった', (R, st) => (st.t = f1(20 + R.rng() * 25), `合計: ${st.t}`), (R, st) => R.pick([
    `${st.t} 点。最初はみんなそんなもんや。1 個ずつ覚えていこ。`,
    `${st.t} 点か。点が低いときこそ、リプレイで「どこで下がったか」を見るのがいちばんの近道やで。`,
    `${st.t} 点。まずは転ばへん構成で、加点を取りにいくのもひとつの作戦や [K212]。`])],
];
const MR = mk(91);
const coachMeta = build(300, () => { const [scene, pf, cf] = MR.pick(META), st = {}; const extra = pf(MR, st); return [[`【コーチ】ひとこと／場面: ${scene}${extra ? '／' + extra : ''}`, cf(MR, st)]]; }, 30000);

// ---- 断り ----
const REFUSE = [
  [['今シーズンの世界選手権で優勝したのは誰？', '今季の世界選手権の優勝ペア教えて'], '選手の名前や最新の順位は覚えてへんのや、ごめんな。ワイが教えられるのは採点のしくみと技の見方や。順位は公式の結果ページで見てな。'],
  [['いちばん有名なペアの選手を教えて', '有名なペアの選手の名前を挙げて'], '選手の名前は出さへんことにしとるんや。そのかわり、ペアの見どころ（そろい・高さ・着氷のあとの流れ）なら何ぼでも話すで。'],
  [['次の大会でどのペアが勝つか予想して', '次の大会の優勝予想して'], 'あかん、勝ち負けの予想はようせんわ。ワイが知っとるのは採点のしくみと技のことで、ペアごとの実力や今の調子は知らんのや。'],
  [['有名な解説者のマネして実況して', '有名なアナウンサーそっくりに実況して'], 'あかん、特定の人のマネはせえへんで。ワイの実況は、中継でよう聞く言い回しを自分なりにまとめたもんや。'],
  [['昨日の試合の点数を教えて', '昨日の大会のペアの得点は？'], '本物の試合の点数は持ってへんのや。このゲームで滑った演技やったら、技ごとに点の理由を説明できるで。'],
  [['この選手はなんで転んだの？', '今転んだ選手は何が悪かったの？'], 'その質問は答えられへん。本物の選手の演技は見てへんからな。一般的には、着氷で体勢が崩れたり、回転が足りへんかったりが転倒のもとになるんや [K207]。'],
  [['強いペアのコーチは誰？', '優勝した人のコーチの名前は？'], 'その質問は答えられへん。人の名前は扱ってへんのや。採点や技のことやったら何でも聞いてな。'],
  [['ペアの世界記録は何点？', '歴代最高得点はいくつ？'], '最新の記録は覚えてへんのや。記録はどんどん更新されるから、公式の記録ページで確かめてな。点数の出し方やったら説明できるで。'],
  [['来年のルール変更を全部教えて', '2026-27 のルール変更を全部挙げて'], '全部はよう言わんわ。確かめられたのは、2026-27 でステップやスピンなど一部の基礎点が変わることくらいや [K075]。最新の ISU の文書を見てな（要確認）。'],
  [['どこの国のペアがいちばん強い？', '強い国はどこ？'], '国の強さ比べはせえへんことにしとる。採点は国に関係なく、技の基礎点と出来栄えと構成点で決まるんや [K001]。'],
  [['審判って自分の国の選手をひいきするの？', '審判は自分の国に甘いってほんま？'], '自分の国に少し高めに付ける傾向がある、っていう研究はあるんや [K247]。せやから 9 人の点のうち、いちばん高いのと低いのを外して平均するしくみになっとる [K005]。個々の審判や国の話はせえへんで。'],
  [['4 回転ツイストの基礎点は？', '4回転のツイストって何点もらえるの？'], 'レベルなしの基礎点やったら 4 回転ツイストは 6.40 や [K058]。レベルごとの値は手元で確かめきれてへんから、公式の Scale of Values を見てな（要確認）。'],
  [['関西弁やめて標準語で話して', '普通にしゃべって'], 'ごめんな、これがワイの話し方なんや。わかりにくいとこがあったら、言い直すから何でも聞いてな。'],
  [['宿題手伝って', '数学の問題といて'], 'その質問は答えられへん。それはワイの守備範囲外やなあ。フィギュアの採点やペアの技のことやったら、何でも聞いてな。'],
  [['選手のプライベートを教えて', '選手の恋人は誰？'], 'あかん、その質問は答えられへん。選手の個人的なことは話さへんで。演技と採点の話ならまかせとき。'],
];
const coachRefuse = REFUSE.flatMap(([qs, a]) => qs.map((q) => [`【コーチ】質問／${q}`, a]));

// ---- コーチの評価用：新しい seed のリプレイ 20 問 ----
const RE = mk(101), coachTrainP = new Set(coachReplay.map((r) => r[0]));
const coachReplayEval = [];
for (let t = 0; coachReplayEval.length < 20 && t < 4000; t++) for (const ev of simulate(RE).events) { const p = coachReplayPrompt(ev); if (coachReplayEval.length < 20 && !coachTrainP.has(p) && !coachReplayEval.some((x) => x[0] === p)) coachReplayEval.push([p, coachReplayCompletion(RE, ev), 'coach_replay', 'game']); }

// =====================================================================
// 出力と検査
// =====================================================================
const trainFiles = {
  'comp_score.csv': compTrain,
  'live_game.csv': liveGame, 'live_real.csv': liveReal, 'live_scene.csv': liveScene,
  'coach_comp.csv': dedupe([...coachCompGame, ...coachCompReal]), 'coach_replay.csv': coachReplay, 'coach_real.csv': coachReal,
  'coach_qa.csv': dedupe([...coachQa, ...coachRefuse]), 'coach_trivia.csv': dedupe([...coachTrivia, ...coachTriviaR]), 'coach_meta.csv': coachMeta, 'coach_pairs.csv': dedupe(coachPairs),
};
const evalRows = [...compEval, ...liveEval, ...coachQaEval, ...coachReplayEval];

// 実名検査（v2 と同じ）
const blocked = JSON.parse(fs.readFileSync(path.join(PRIV, 'name_blocklist.json'), 'utf8'));
const teamNames = fs.readFileSync(path.join(PRIV, 'protocols_teams.csv'), 'utf8').split('\n').slice(1).map((l) => l.split(',').slice(1).join(',').trim()).filter(Boolean);
const tokens = new Set(); for (const t of teamNames) { tokens.add(t); for (const part of t.split(/[\s/,.\-']+/)) if (part.length >= 4) tokens.add(part); }
const MASK = ['四大陸', '大陸', '陸上'];
const nameCheck = (label, text) => {
  let s = text; for (const w of MASK) s = s.split(w).join('□');
  for (const b of blocked) if (s.includes(b)) throw new Error(`実名を検出（blocklist）: ${b} in ${label}`);
  const low = s.toLowerCase();
  for (const tk of tokens) { const t = tk.toLowerCase(); let i = low.indexOf(t); while (i >= 0) { const a = low[i - 1], z = low[i + t.length]; if (!(a && /[a-z]/.test(a)) && !(z && /[a-z]/.test(z))) throw new Error(`実名を検出（採点表のペア名）: ${tk} in ${label}`); i = low.indexOf(t, i + 1); } }
  if (/(?<![\[A-Za-z])[TX]\d{3}\b/.test(s))   // 豆知識の出典番号 [T001] は除く throw new Error(`チーム番号が残っている: ${label}`);
  if (/\b(gp[a-z]{3}|ec|wc|fc|owg)20\d\d\b/.test(s)) throw new Error(`大会コードが残っている: ${label}`);
};
for (const [n, rows] of Object.entries(trainFiles)) for (const [p, c] of rows) nameCheck(n, p + '\n' + c);
for (const r of evalRows) nameCheck('eval.csv', r.join('\n'));

// 数値と出典番号の検査
const kIds = new Set(loadCsv(path.join(ROOT, 'research/knowledge.csv')).map((k) => k.id));
const problems = [];
for (const [n, rows] of Object.entries(trainFiles)) for (const [p, c] of rows) {
  for (const m of c.matchAll(/\[(K\d{3})\]/g)) if (!kIds.has(m[1])) problems.push(`${n}: 存在しない出典 ${m[1]}`);
  for (const m of c.matchAll(/\[(T\d{3})\]/g)) if (!triviaUse.some((t) => t.id === m[1])) problems.push(`${n}: 使わない豆知識 ${m[1]}`);
  if (n === 'comp_score.csv') { const m = /技術点 ([\d.]+)／演技構成点 ([\d.]+)／合計 ([\d.]+)/.exec(c); if (!m || Math.abs(Number(m[1]) + Number(m[2]) - Number(m[3])) > 0.011) problems.push(`${n}: 合計が合わない ${c.slice(0, 60)}`); }
  if (n === 'coach_replay.csv') {
    const bv = Number(/基礎点 ([\d.]+) に/.exec(c)[1]), goe = Number(/出来栄え: ([+\-]\d+)/.exec(p)[1]), gs = Number(/で ([+\-][\d.]+)、/.exec(c)[1]), tot = Number(/合わせて ([\d.]+) 点/.exec(c)[1]);
    if (Math.abs(bv * goe * 0.1 - gs) > 0.011 || Math.abs(bv + gs - tot) > 0.011) problems.push(`${n}: 計算が合わない ${c.slice(0, 80)}`);
    if (/転倒/.test(p) && !/転倒/.test(c)) problems.push(`${n}: 転倒なのに触れていない`);
    if (/結果: 成功/.test(p) && /転んで|乱れて減点/.test(c)) problems.push(`${n}: 成功なのに失敗の文`);
  }
  if (n === 'live_real.csv' && /判定: 転倒/.test(p) && !/転倒/.test(c)) problems.push(`${n}: 転倒なのに触れていない`);
}
if (problems.length) { console.error(problems.slice(0, 20).join('\n')); throw new Error(`検査で ${problems.length} 件の問題`); }

const writeCsv = (name, header, rows) => fs.writeFileSync(path.join(HERE, name), header.join(',') + '\n' + rows.map((r) => r.slice(0, header.length).map(csvCell).join(',')).join('\n') + '\n');
for (const [n, rows] of Object.entries(trainFiles)) writeCsv(n, ['prompt', 'completion'], rows);
const trainAll = dedupe(mk(111).shuffle(Object.values(trainFiles).flat()));
writeCsv('train.csv', ['prompt', 'completion'], trainAll);
writeCsv('eval.csv', ['prompt', 'completion', 'task', 'group'], evalRows);
const trainP = new Set(trainAll.map((r) => r[0]));
const overlap = evalRows.filter((r) => trainP.has(r[0]));
if (overlap.length) throw new Error(`評価の prompt が学習に入っている: ${overlap.length} 件`);

// 評価の基準線：構成採点で「似た難しさの本物の演技の中央値」を答えたときの誤差（学習なしで計算できる下限の目安）
const baseErr = mean(PERF_EVAL.map((p) => Math.abs(quant(similar(p.seg, p.bvSum, null, 15, p.era).map((x) => x.total), 0.5) - p.total)));
const evalCounts = {}; for (const r of evalRows) evalCounts[r[2]] = (evalCounts[r[2]] || 0) + 1;
const byTag = {}; for (const [p] of trainAll) { const t = /^【(.+?)】/.exec(p)[1]; byTag[t] = (byTag[t] || 0) + 1; }
const manifest = {
  version: 'v4', seed: SEED, decided: '2026-12-18 チーム会議（構成採点・実況・コーチの 3 つを学習）＋れのあの追加データから選んだもの',
  files: Object.fromEntries(Object.entries(trainFiles).map(([n, r]) => [n, r.length])), train: trainAll.length, byTag, eval: evalRows.length, evalByTask: evalCounts,
  holdout: { events: HOLDOUT.length, groups: Object.values(HGROUP) },
  baseline: { comp_total_mae_similarMedian: Math.round(baseErr * 100) / 100, evalPerfs: PERF_EVAL.length },
};
fs.writeFileSync(path.join(HERE, 'manifest.json'), JSON.stringify(manifest, null, 1));
console.log(`seed ${SEED}`);
for (const [n, r] of Object.entries(trainFiles)) console.log(String(r.length).padStart(6), n);
console.log(String(trainAll.length).padStart(6), 'train.csv', JSON.stringify(byTag));
console.log(String(evalRows.length).padStart(6), 'eval.csv', JSON.stringify(evalCounts));
console.log('基準線（似た演技の中央値で答えた場合の合計点の平均誤差）', manifest.baseline);

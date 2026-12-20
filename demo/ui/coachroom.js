// 作戦室のコーチ: 手順の案内・おすすめの構成・組み合わせのコツ・技の説明・質問への答え。
// 口調は関西弁、一人称は「ワイ」。点数の数字はルール（data.js）の値だけを使う。
// 使い方: const C = createCoachRoom({ ... }); C.open(); C.onAdd(el); C.onRemove(el); C.explain(el); C.ask(q)

import { TYPE_JA, TYPE_ABOUT, WHAT_Q, pct, f2, REAL, GAME, kansai, findTopic, askAIWithTimeout, fallbackAnswer, cleanAnswer } from './coachask.js';
export { kansai };
import { SP_TYPES } from '../data.js';
const pick = (a, seed) => a[Math.abs(seed | 0) % a.length];

export function createCoachRoom(o) {
  // o: { $, els(), slots(), setSlots(ids), size, elById, isLocked, stamFactor, spJudge(list), ack(), speak, talk(sec), point(sec), askAI(q, ctx), watchPoints(el) }
  const box = o.$('#rb-say'), txt = o.$('#rb-text'), acts = o.$('#rb-acts');
  let seq = 0, lastEl = null, nTalk = 0;

  // ---- 話す（一文字ずつ出す）----
  async function say(text, { actions = [], point = false, voice = true } = {}) {
    const id = ++seq; nTalk++;
    acts.innerHTML = ''; box.classList.add('typing');
    const plain = text.replace(/<span class="(?:real|gameonly)">[^<]*<\/span>/g, '').replace(/<[^>]+>/g, '');   // 「本番でも使える」「ゲームだけ」の印は画面だけ。読み上げない
    o.talk(Math.min(7, 1.2 + plain.length * 0.045)); if (point) o.point(2.2);
    if (voice) o.speak(plain);
    // HTML のタグは一度に出し、文字だけを少しずつ
    const parts = text.split(/(<[^>]+>)/);
    let out = '';
    for (const p of parts) {
      if (p.startsWith('<')) { out += p; continue; }
      for (let i = 0; i < p.length; i += 2) {
        if (id !== seq) return;
        out += p.slice(i, i + 2); txt.innerHTML = out;
        await new Promise((r) => setTimeout(r, 18));
      }
    }
    if (id !== seq) return;
    txt.innerHTML = text; box.classList.remove('typing');
    for (const a of actions) {
      const b = document.createElement('button'); b.type = 'button'; b.innerHTML = a.label;
      b.onclick = () => a.fn(); acts.append(b);
    }
  }

  // ---- 構成の計算 ----
  const cur = () => o.slots().map((id) => id && o.elById(id)).filter(Boolean);
  function evaluate(list) {
    let st = 100, exp = 0, bv = 0, risky = [];
    const j = o.spJudge(list);
    list.forEach((e, i) => {
      const p = Math.min(0.98, e.rate * o.stamFactor(st));
      const counts = j.items[i]?.status === 'ok';
      if (counts) { exp += e.bv * p; bv += e.bv; }
      if (st < 40 && e.rate < 0.85) risky.push({ e, i, st });
      st -= e.stamina;
    });
    const types = new Set(list.map((e) => e.type));
    return { bv, exp, left: Math.max(0, st), rawLeft: st, risky, types, missing: j.missing, judge: j };
  }
  // 並べ方: 体力が多いうちに難しい技、後半は安定した技（成功率の低い順に前へ）
  const order = (list) => [...list].sort((a, b) => a.rate - b.rate || b.stamina - a.stamina);
  // ショートで使えて、いま使える技（種類ごと）
  const legal = (t) => o.els().filter((e) => e.type === t && e.sp && !o.isLocked(e.id));
  // ショートの決まりどおりの構成を作る: 種類ごとに 1 つ。山登りで score を高くする（決まった結果になる）
  function build(score) {
    const types = SP_TYPES.filter((t) => legal(t).length);
    let pick = types.map((t) => [...legal(t)].sort((a, b) => b.rate - a.rate)[0]);
    const sc = (l) => { const ol = order(l); return score(evaluate(ol), ol); };
    let best = sc(pick);
    for (let pass = 0; pass < 4; pass++) {
      let moved = false;
      types.forEach((t, k) => {
        for (const c of legal(t)) {
          if (c === pick[k]) continue;
          const tr = pick.slice(); tr[k] = c; const v = sc(tr);
          if (v > best + 1e-9) { best = v; pick = tr; moved = true; }
        }
      });
      if (!moved) break;
    }
    return order(pick);
  }
  function presets() {
    const ps = [
      { key: 'safe', name: '安定型', why: '成功率の高い技でそろえて、体力も残す。まず 1 回きれいに滑り切りたいときに', list: build((ev, l) => ev.exp + l.reduce((a, e) => a + e.rate, 0) * 2 - Math.max(0, 40 - ev.rawLeft) * 0.6) },
      { key: 'bal', name: 'バランス型', why: '期待得点がいちばん高くなるように、7 種類それぞれの難しさを選んだ', list: build((ev) => ev.exp - Math.max(0, 25 - ev.rawLeft) * 0.5) },
      { key: 'atk', name: '攻め型', why: '基礎点の高い技を選んだ。決まれば大きいけど、後半は体力との勝負や', list: build((ev) => ev.bv - Math.max(0, 5 - ev.rawLeft) * 1.5) },
    ].filter((p) => p.list && p.list.length === o.size);
    // 使える技が少ないうちは同じ構成になることがある。同じものはまとめる
    const out = [];
    for (const p of ps) {
      const k = p.list.map((e) => e.id).join();
      const same = out.find((q) => q.k === k);
      if (same) same.name += '・' + p.name; else out.push({ ...p, k });
    }
    return out;
  }
  const TJ = (t) => TYPE_JA[t];
  const spLine = () => `ショートは <b>${SP_TYPES.map(TJ).join('・')}</b>を 1 つずつ。順番は自由や`;

  // ---- 決まりに合わない構成を止める ----
  // ids の違反を直した並び（直せないところは空きのまま）
  function fixed(ids) {
    const els = ids.map((id) => id && o.elById(id));
    const j = o.spJudge(els.filter(Boolean));
    const out = ids.slice(), used = new Set();
    let k = 0;
    const todo = [];
    els.forEach((e, i) => {
      if (!e) return;
      const st = j.items[k++].status;
      if (st === 'ok') { used.add(e.type); return; }
      todo.push({ i, e, st });
    });
    const near = (list, bv) => [...list].sort((a, b) => Math.abs(a.bv - bv) - Math.abs(b.bv - bv))[0];
    // 使えない技 → 同じ種類のショートで使える技（基礎点の近いもの）
    for (const x of todo) if (x.st === 'nv' && !used.has(x.e.type)) { const c = near(legal(x.e.type), x.e.bv); out[x.i] = c ? c.id : null; if (c) used.add(c.type); x.done = true; }
    // 2 つ目以降 → 足りない種類の技（基礎点の近いもの）
    for (const x of todo) {
      if (x.done) continue;
      const t = SP_TYPES.find((tt) => !used.has(tt) && legal(tt).length);
      if (!t) { out[x.i] = null; continue; }
      const c = near(legal(t), x.e.bv); out[x.i] = c.id; used.add(t);
    }
    return out;
  }
  function problems(list) {
    const j = o.spJudge(list), lines = [];
    list.forEach((e, i) => {
      const s = j.items[i];
      if (s.status === 'nv') lines.push(`「${e.name}」はショートでは使えへん。${kansai(e.ng)}。本物やと<b>点にならへん</b>（記号 *）`);
      else if (s.status === 'extra') lines.push(`${TJ(e.type)}が 2 つ入ってる。ショートは${TJ(e.type)} 1 つだけで、本物やと <b>2 つ目は採点されへん</b>`);
    });
    if (list.length >= o.size && j.missing.length) lines.push(`<b>${j.missing.map(TJ).join('・')}</b>が入ってへん。入ってない種類は 0 点や`);
    return lines;
  }
  function stop(lines, { start = null } = {}) {
    o.learn('sp');
    const fx = () => { const f = fixed(o.slots()); o.setSlots(f); say(`直したで。${spLine()}。${o.slots().every(Boolean) ? '' : '\n空いた枠は自分で選んでな。'}`, { point: true, actions: start ? [{ label: '演技スタート', fn: start }] : [{ label: 'この構成どう？', fn: check }] }); };
    const keep = start
      ? { label: 'このまま滑る', fn: () => { o.ack(); start(); } }
      : { label: 'このまま進める', fn: () => { o.ack(); say('わかった。決めるのは自分や。本番やったらどうなるかは、演技のあとの点で確かめてみ。', { voice: false }); } };
    const all = o.spJudge(cur());
    const more = all.items.some((x) => x.status === 'extra') || (cur().length >= o.size && all.missing.length);
    say(`ちょっと待ち。${REAL}\n${lines.join('。\n')}。${more ? `\n${spLine()}。` : ''}`, { point: true, actions: [{ label: '直す', fn: fx }, keep] });
  }
  // 演技スタートを押したとき。決まりどおりなら true（そのまま始めてよい）
  function beforeStart(start) {
    const l = cur(), lines = problems(l);
    if (!lines.length) return true;
    stop(lines, { start });
    return false;
  }

  // ---- 場面ごとのせりふ ----
  function next() {
    const l = cur(), n = o.size - l.length, ev = evaluate(l);
    if (!l.length) return say(`ほな作戦立てよか。${REAL}${spLine()}。\n左の 7 つの枠を上から押して、技を 1 つずつ選んでな。難しさは「やさしい・ふつう・攻める」で選べる。迷ったら「おすすめの構成」でもええ。`,
      { point: true, actions: [{ label: 'おすすめを見せて', fn: rec }, { label: 'まず何から選ぶ？', fn: firstPick }] });
    if (problems(l).length) return stop(problems(l));
    if (n > 0) {
      const miss = ev.missing.map(TJ).join('・');
      return say(`あと <b>${n} つ</b>や。まだ入ってない種類は <b>${miss}</b>。ショートは全部 1 つずつ要る。\n${ev.rawLeft < 30 ? `体力が残り <b>${Math.max(0, ev.rawLeft)}</b> しかない。軽い技を選びや。` : ''}`, { point: true });
    }
    return check();
  }
  function firstPick() {
    const t = SP_TYPES.find((x) => !cur().some((e) => e.type === x)) || 'lift';
    const e = [...legal(t)].sort((a, b) => b.rate - a.rate)[0];
    say(`7 つの種類はどれから選んでもええ。迷ったら<b>${TJ(t)}</b>からいこか。${e ? `いちばん失敗しにくいのは「${e.name}」（基礎点 ${f2(e.bv)}、成功率 ${pct(e.rate)}%）。` : ''}\n難しさを上げると点は上がるけど、そのぶん失敗しやすい。そこが作戦や。`,
      { actions: e ? [{ label: `「${e.name}」を入れる`, fn: () => o.add(e.id) }] : [] });
  }
  function rec() {
    const ps = presets();
    say(`ワイのおすすめや。どれも${spLine()}という決まりどおりにしてある。押したらその構成に入れ替えるで（今の並びは消える）。${ps.length < 3 ? '\n使える技が少ないうちは、似た構成になる。' : ''}`, {
      actions: ps.map((p) => { const ev = evaluate(p.list); return { label: `${p.name}<small>期待 ${f2(ev.exp)} 点・体力 ${Math.max(0, ev.rawLeft)} 残る</small>`, fn: () => applyPreset(p) }; }),
    });
  }
  function applyPreset(p) {
    o.setSlots(p.list.map((e) => e.id));
    const ev = evaluate(p.list);
    say(`<b>${p.name}</b>にしたで。${p.why}。\n並びは、体力があるうちに成功率の低い技、後半に安定した技にしてある。期待得点は <b>${f2(ev.exp)}</b>、最後に体力が <b>${Math.max(0, ev.rawLeft)}</b> 残る計算や。`, { point: true, actions: [{ label: 'この構成どう？', fn: check }] });
  }
  const TIPS = [
    () => `${REAL}${spLine()}。抜けた種類は 0 点、同じ種類の 2 つ目は採点されへん。決められてない技（連続ジャンプやグループ 5 のリフトなど）を入れると、その枠はふさがったまま点にならへん。`,
    () => `${REAL}同じ種類でも、ツイストやリフト、スピン、デススパイラル、ステップは<b>レベル 1〜4</b>で基礎点が変わる。レベルは、決められた特徴をいくつ満たしたかで決まるんや。ジャンプとスローは回転数で変わる。`,
    () => `${GAME}体力が <b>40</b> を切ると、成功率がガクッと下がる。重たい技（体力を 14 以上使う技）を後ろに並べると危ないで。`,
    () => '並べる順番も作戦のうちや。体力が多い<b>前半に難しい技</b>、疲れてくる<b>後半に安定した技</b>。ステップやスピンは最後に置きやすい。',
    () => `${GAME}いちばん基礎点の高い技を後半に置くと、このゲームでは構成の点が少し上がる。そのかわり疲れたところで跳ぶことになる。どっちを取るかや。`,
    () => 'スローとソロジャンプはどっちも転びやすい。両方トリプルにするなら、片方は得意な種類にしとくと安心や。',
  ];
  let tipN = 0;
  function tips() { const t = TIPS[tipN++ % TIPS.length](); say(t, { actions: [{ label: '他のコツも', fn: tips }, { label: '観戦のコツ', fn: watch }] }); if (tipN === 1) o.learn('sp'); }

  function check() {
    const l = cur(), ev = evaluate(l);
    if (l.length < o.size) {
      if (problems(l).length) return stop(problems(l));
      return say(`まだ ${l.length} つや。あと ${o.size - l.length} つ、<b>${ev.missing.map(TJ).join('・')}</b>を選んでから見せてな。`, { actions: [{ label: '次は何をする？', fn: next }] });
    }
    const pr = problems(l);
    if (pr.length) return stop(pr);
    const good = [`${SP_TYPES.length} 種類がそろってショートの決まりどおり`], warn = [];
    if (ev.rawLeft >= 25) good.push(`体力が最後に ${ev.rawLeft} 残る`);
    else if (ev.rawLeft >= 0) warn.push(`最後は体力が ${ev.rawLeft} まで減る。後半の成功率が落ちる`);
    else warn.push('体力が途中で足りへん。後半はかなり失敗しやすい');
    if (ev.risky.length) warn.push(`${ev.risky.map((r) => `${r.i + 1} 番目の「${r.e.name}」`).join('と')}は、疲れたところで難しい技になってる`);
    const sorted = order(l), better = evaluate(sorted).exp - ev.exp;
    const acts = [];
    if (better > 0.15) acts.push({ label: `並べ替えてもらう<small>期待得点 +${f2(better)}</small>`, fn: () => { o.setSlots(sorted.map((e) => e.id)); say(`並べ替えたで。難しい技を前、安定した技を後ろにしただけで、期待得点が <b>${f2(better)}</b> 上がる。`, { point: true }); } });
    acts.push({ label: 'おすすめと比べる', fn: rec });
    say(`見せてもろたで。期待得点は <b>${f2(ev.exp)}</b>、基礎点の合計は ${f2(ev.bv)}。\n${good.length ? 'ええとこ：' + good.join('、') + '。\n' : ''}${warn.length ? '気になるとこ：' + warn.join('、') + '。' : 'ワイから言うことはない。自信持って行っといで！'}`, { point: true, actions: acts });
  }

  function onAdd(el, { replaced = null } = {}) {
    lastEl = el;
    const l = cur(), n = o.size - l.length, idx = l.indexOf(el);
    const pr = problems(l);
    if (pr.length && (!el.sp || l.filter((e) => e.type === el.type).length > 1 || n === 0)) return stop(pr);
    let st = 100; for (let i = 0; i < idx; i++) st -= l[i].stamina;
    let s;
    if (replaced) s = `${TJ(el.type)}を「${replaced.name}」から「${el.name}」に替えたな。基礎点は ${f2(replaced.bv)} → <b>${f2(el.bv)}</b>、成功率は ${pct(replaced.rate)}% → ${pct(el.rate)}%。`;
    else if (el.rate < 0.7) s = `攻めたな！「${el.name}」は決まれば <b>${f2(el.bv)}</b> 点やけど、成功率は ${pct(el.rate)}%。${idx <= 2 ? '前半に置いたのはええ判断や。' : '体力のある前半に置くと決まりやすいで。'}`;
    else if (el.stamina >= 14) s = `「${el.name}」は体力を <b>${el.stamina}</b> 使う重たい技や。${st < 50 ? 'もう疲れてくる位置やから気をつけや。' : 'ここならまだ体力は足りる。'}`;
    else s = pick([`「${el.name}」、ええ選択や。基礎点 ${f2(el.bv)}、成功率 ${pct(el.rate)}%。`, `「${el.name}」やな。成功率 ${pct(el.rate)}% で、計算しやすい技や。`, `よっしゃ、「${el.name}」。${el.tips ? kansai(el.tips.split('。')[0]) + '。' : ''}`], nTalk);
    if (n === 0) return say(s + '\nこれで 7 種類そろったな。最後にワイが見たろか？', { actions: [{ label: 'この構成どう？', fn: check }] });
    const miss = evaluate(l).missing;
    say(s + (miss.length && n <= 3 ? `\nあとは <b>${miss.map(TJ).join('・')}</b>。` : ''), { voice: false });
  }
  function onRemove(el) { if (el) say(`「${el.name}」を外したな。あと ${o.size - cur().length} つや。`, { voice: false }); }
  function explain(el) {
    lastEl = el;
    const n = o.noteFor(el.type);
    const acts = [];
    if (!o.isLocked(el.id) && !o.slots().includes(el.id)) acts.push({ label: '演技に入れる', fn: () => o.add(el.id) });
    acts.push({ label: '観戦ノートを見る', fn: () => o.openNotes() });
    say(`「<b>${el.name}</b>」は、${kansai(el.desc)}。基礎点は <b>${f2(el.bv)}</b>。${el.sp ? '' : `\n${REAL}ただし、${kansai(el.ng)}。`}${n ? `\n${REAL}${kansai(n.body)}\n見どころは「<b>${n.see}</b>」や。` : ''}\n${GAME}このゲームでは成功率 ${pct(el.rate)}%、体力を ${el.stamina} 使う。`, { actions: acts });
    if (n) o.learn(n.id);
  }
  // 観戦のコツ（本番の試合を見るときに使える知識）を順に
  const WATCH_ORDER = ['sp', 'score', 'unison', 'landing', 'fall'];
  let wn = 0;
  function watch() {
    const id = WATCH_ORDER.find((x) => !o.hasNote(x)) || WATCH_ORDER[wn++ % WATCH_ORDER.length];
    const n = o.noteFor(id);
    say(`${REAL}<b>${n.title}</b>や。テレビで見るときは「<b>${n.see}</b>」を見てみ。\n${kansai(n.body)}`, { actions: [{ label: '他の観戦のコツ', fn: watch }, { label: '観戦ノートを見る', fn: () => o.openNotes() }] });
    o.learn(id);
  }
  async function ask(q) {
    q = String(q || '').trim(); if (!q) return;
    const { named, type: ty } = findTopic(q, o.els());
    if (ty && WHAT_Q.test(q)) {
      const list = o.els().filter((e) => e.type === ty);
      const can = list.filter((e) => !o.isLocked(e.id)), lock = list.filter((e) => o.isLocked(e.id));
      const nn = o.noteFor(ty); if (nn) setTimeout(() => o.learn(nn.id), 50);
      return say(`<b>${TYPE_JA[ty]}</b>は、${TYPE_ABOUT[ty]}。${nn ? `\n${REAL}見どころは「<b>${nn.see}</b>」。` : ''}\n${can.length ? `いま使えるのは ${can.length} 個。基礎点は ${f2(Math.min(...can.map((e) => e.bv)))}〜${f2(Math.max(...can.map((e) => e.bv)))} や。` : 'いまはまだ使えへん。'}${lock.length ? `ほかに ${lock.length} 個、条件を満たすと使えるようになる。` : ''}${list.some((e) => !e.sp) ? `\n${list.filter((e) => !e.sp).map((e) => `「${e.name}」`).join('、')}はショートでは使えへん。比べるために置いてある。` : ''}`,
        { actions: can.filter((e) => e.sp).sort((a, b) => b.rate - a.rate).slice(0, 2).map((e) => ({ label: `「${e.name}」を詳しく`, fn: () => explain(e) })) });
    }
    const el = named || lastEl;
    // よく聞かれることはルールで答える（数字がずれないように）
    if (/おすすめ|何を選|どれがいい|どれがええ/.test(q)) return rec();
    if (/ショート|SP|決まり|ルール|必須|7 ?[つ種要]/i.test(q)) { o.learn('sp'); return say(TIPS[0](), { actions: [{ label: 'この構成どう？', fn: check }] }); }
    if (/レベル/.test(q)) return say(TIPS[1]());
    if (/順番|並べ|並び/.test(q)) return say(TIPS[3](), { actions: [{ label: 'この構成どう？', fn: check }] });
    if (/体力|スタミナ|疲れ/.test(q)) return say(TIPS[2]());
    say('ちょっと待ってな…', { voice: false });
    const a = (await askAIWithTimeout(o.askAI, q, { el })) || fallbackAnswer(el);
    say(cleanAnswer(a));
  }
  function open() {
    nTalk = 0;
    const l = cur();
    if (!l.length) { if (!o.hasNote('sp')) { o.learn('sp'); return say(`ほな作戦立てよか。${REAL}${spLine()}。ここでは、その 7 つの技と順番を決める。\nついでに、本物の試合を見るときに役立つことも教えたる。この印が付いた話は、<b>観戦ノート</b>に書いとくで。`, { actions: [{ label: '何から選ぶ？', fn: next }, { label: '観戦のコツ', fn: watch }] }); } return next(); }
    if (l.length < o.size) return say(`おかえり。続きからやな。あと <b>${o.size - l.length} つ</b>や。`, { actions: [{ label: '次は何をする？', fn: next }, { label: 'おすすめを見せて', fn: rec }] });
    say('前の構成が残ってるで。このまま行くか、ワイが見たろか？', { actions: [{ label: 'この構成どう？', fn: check }, { label: 'おすすめを見せて', fn: rec }] });
  }
  return { say, open, next, rec, tips, watch, check, onAdd, onRemove, explain, ask, evaluate, presets, build, beforeStart, fixed, problems };
}

// 作戦室のコーチ: 手順の案内・おすすめの構成・組み合わせのコツ・技の説明・質問への答え。
// 口調は関西弁、一人称は「ワイ」。点数の数字はルール（data.js）の値だけを使う。
// 使い方: const C = createCoachRoom({ ... }); C.open(); C.onAdd(el); C.onRemove(el); C.explain(el); C.ask(q)

const TYPE_JA = { jump: 'ジャンプ', throw: 'スロー', twist: 'ツイスト', lift: 'リフト', spin: 'スピン', deathspiral: 'デススパイラル', step: 'ステップ' };
const ALL_TYPES = Object.keys(TYPE_JA);
// 種類ごとの説明（ペア競技の一般的な説明）
const TYPE_ABOUT = {
  jump: '2 人が並んで、同時に同じジャンプを跳ぶ技や。回転が足りてるかに加えて、2 人がそろってるかも見られる',
  throw: '男性が女性を投げ上げて、女性が空中で回って 1 人で降りる技や。高さと距離が出ると迫力があるけど、着氷で転びやすい',
  twist: '男性が女性を真上に投げ上げて、女性が空中で回転し、男性が受け止めて降ろす技や。高さと受け止めのきれいさが見どころ',
  lift: '男性が女性を頭の上まで持ち上げて、氷の上を進みながら回る技や。ペアでいちばん基礎点が高い',
  spin: '2 人が組んで、同じ場所で回る技や。軸がぶれへんか、2 人の回転がそろってるかを見る',
  deathspiral: '男性が軸になって回り、女性が片足のエッジだけで氷すれすれまで体を倒して円を描く技や。女性の頭が氷にどれだけ近いかが見どころ',
  step: '2 人で細かい足さばきを続けながら、リンクを大きく使って進む技や。2 人の動きがそろってるかが大事',
};
const TYPE_WORDS = { jump: /ジャンプ/, throw: /スロー/, twist: /ツイスト/, lift: /リフト/, spin: /スピン/, deathspiral: /デス|スパイラル/, step: /ステップ/ };
const pct = (x) => Math.round(x * 100);
const f2 = (x) => (Math.round(x * 100) / 100).toFixed(2);
const pick = (a, seed) => a[Math.abs(seed | 0) % a.length];
const REAL = '<span class="real">本番でも使える</span>';
const GAME = '<span class="gameonly">ゲームだけ</span>';

// 標準語の答え（ルールの答え）を、ゆるく関西弁に寄せる
export function kansai(t) {
  return String(t || '')
    .replace(/ではありません/g, 'ちゃうで').replace(/じゃありません/g, 'ちゃうで')
    .replace(/ありません/g, 'あらへん').replace(/できません/g, 'できへん').replace(/いけません/g, 'あかん')
    .replace(/でしょう/g, 'やろ').replace(/ですね/g, 'やな').replace(/ですよ/g, 'やで')
    .replace(/です(?=[。！：:\n]|$)/g, 'や').replace(/ください/g, 'な')
    .replace(/なります/g, 'なるで').replace(/あります/g, 'あるで').replace(/できます/g, 'できるで').replace(/います/g, 'おるで')
    .replace(/されます/g, 'されるで').replace(/見ます/g, '見るで');
}

export function createCoachRoom(o) {
  // o: { $, els(), slots(), setSlots(ids), size, elById, isLocked, stamFactor, speak, talk(sec), point(sec), askAI(q, ctx), watchPoints(el) }
  const box = o.$('#rb-say'), txt = o.$('#rb-text'), acts = o.$('#rb-acts');
  let seq = 0, lastEl = null, nTalk = 0;

  // ---- 話す（一文字ずつ出す）----
  async function say(text, { actions = [], point = false, voice = true } = {}) {
    const id = ++seq; nTalk++;
    acts.innerHTML = ''; box.classList.add('typing');
    const plain = text.replace(/<[^>]+>/g, '');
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
    list.forEach((e, i) => {
      const p = Math.min(0.98, e.rate * o.stamFactor(st));
      exp += e.bv * p; bv += e.bv;
      if (st < 40 && e.rate < 0.85) risky.push({ e, i, st });
      st -= e.stamina;
    });
    const types = new Set(list.map((e) => e.type));
    return { bv, exp, left: Math.max(0, st), rawLeft: st, risky, types, missing: ALL_TYPES.filter((t) => !types.has(t)) };
  }
  // 並べ方: 体力が多いうちに難しい技、後半は安定した技（成功率の低い順に前へ）
  const order = (list) => [...list].sort((a, b) => a.rate - b.rate || b.stamina - a.stamina);
  function search(score, { oneEach = false } = {}) {
    const pool = o.els().filter((e) => !o.isLocked(e.id));
    let best = null, bs = -1e9;
    for (let t = 0; t < 600; t++) {
      let pick7;
      if (oneEach) {
        pick7 = [];
        for (const ty of ALL_TYPES) { const c = pool.filter((e) => e.type === ty); if (c.length) pick7.push(c[Math.floor(Math.random() * c.length)]); }
        const rest = pool.filter((e) => !pick7.includes(e)).sort(() => Math.random() - 0.5);
        while (pick7.length < o.size && rest.length) pick7.push(rest.pop());
        pick7 = pick7.slice(0, o.size);
      } else pick7 = [...pool].sort(() => Math.random() - 0.5).slice(0, o.size);
      const l = order(pick7), ev = evaluate(l), s = score(ev, l);
      if (s > bs) { bs = s; best = l; }
    }
    return best;
  }
  const avail = () => ALL_TYPES.filter((t) => o.els().some((e) => e.type === t && !o.isLocked(e.id)));
  function presets() {
    return [
      { key: 'safe', name: '安定型', why: '成功率の高い技でそろえて、体力も残す。まず 1 回きれいに滑り切りたいときに', list: search((ev, l) => ev.exp + l.reduce((a, e) => a + e.rate, 0) * 2 - Math.max(0, 40 - ev.rawLeft) * 0.6, { oneEach: true }) },
      { key: 'bal', name: 'バランス型', why: avail().length >= 7 ? '7 種類を 1 つずつ。本物のペアのショートと同じ形で、期待得点もいちばん伸びやすい' : `いま使える ${avail().length} 種類を 1 つずつ入れて、残りで点を足した。本物のショートに近い形や`, list: search((ev) => ev.exp - Math.max(0, 25 - ev.rawLeft) * 0.5, { oneEach: true }) },
      { key: 'atk', name: '攻め型', why: '基礎点の高い技を詰めこむ。決まれば大きいけど、後半は体力との勝負や', list: search((ev) => ev.bv - Math.max(0, 5 - ev.rawLeft) * 1.5) },
    ].filter((p) => p.list && p.list.length === o.size);
  }

  // ---- 場面ごとのせりふ ----
  function next() {
    const l = cur(), n = o.size - l.length, ev = evaluate(l);
    if (!l.length) return say('ほな作戦立てよか。今日のショートで滑る技を <b>7 つ</b>選んで、順番を決めるんや。\n左の一覧で技をクリックしたら演技に入るで。迷ったら「おすすめの構成」から選んでもええ。',
      { point: true, actions: [{ label: 'おすすめを見せて', fn: rec }, { label: 'まず何から選ぶ？', fn: firstPick }] });
    if (n > 0) {
      const miss = ev.missing.slice(0, 3).map((t) => TYPE_JA[t]).join('・');
      return say(`あと <b>${n} つ</b>や。${miss ? `まだ入ってない種類は <b>${miss}</b>${ev.missing.length > 3 ? 'など' : ''}。種類をばらすと、見せ場が散って演技構成点も伸びやすいで。` : 'ここからは体力と相談やな。'}\n${ev.rawLeft < 30 ? `体力が残り <b>${Math.max(0, ev.rawLeft)}</b> しかない。軽い技を選びや。` : ''}`, { point: true });
    }
    return check();
  }
  function firstPick() {
    const l = o.els().filter((e) => !o.isLocked(e.id) && e.type === 'lift').sort((a, b) => b.bv - a.bv)[0];
    say(`最初は<b>リフト</b>がおすすめや。基礎点がいちばん高くて、しかも成功率も高い。${l ? `いま使えるのは「${l.name}」（基礎点 ${f2(l.bv)}、成功率 ${pct(l.rate)}%）。` : ''}\n大きい技を先に決めて、残りで体力を配る。これが作戦の立て方や。`,
      { actions: l ? [{ label: `「${l.name}」を入れる`, fn: () => o.add(l.id) }] : [] });
  }
  function rec() {
    const ps = presets();
    say('ワイのおすすめは 3 つや。押したらその構成に入れ替えるで（今の並びは消える）。', {
      actions: ps.map((p) => { const ev = evaluate(p.list); return { label: `${p.name}<small>期待 ${f2(ev.exp)} 点・体力 ${Math.max(0, ev.rawLeft)} 残る</small>`, fn: () => applyPreset(p) }; }),
    });
  }
  function applyPreset(p) {
    o.setSlots(p.list.map((e) => e.id));
    const ev = evaluate(p.list);
    say(`<b>${p.name}</b>にしたで。${p.why}。\n並びは、体力があるうちに成功率の低い技、後半に安定した技にしてある。期待得点は <b>${f2(ev.exp)}</b>、最後に体力が <b>${Math.max(0, ev.rawLeft)}</b> 残る計算や。`, { point: true, actions: [{ label: 'この構成どう？', fn: check }] });
  }
  const TIPS = [
    () => REAL + '本物のペアのショートは、<b>ツイスト・スロー・ジャンプ・リフト・スピン・デススパイラル・ステップ</b>を 1 つずつ入れるのが決まりや。このゲームでは自由に選べるけど、1 つずつにするとバランスがええ。',
    () => `${GAME}体力が <b>40</b> を切ると、成功率がガクッと下がる。重たい技（体力を 14 以上使う技）を後ろに並べると危ないで。`,
    () => '並べる順番も作戦のうちや。体力が多い<b>前半に難しい技</b>、疲れてくる<b>後半に安定した技</b>。ステップやスピンは最後に置きやすい。',
    () => {
      const c = o.els().find((e) => e.id === '3T+2T');
      return c ? `連続ジャンプ「${c.name}」は基礎点 ${f2(c.bv)} と大きいけど、成功率は ${pct(c.rate)}%。${o.isLocked(c.id) ? '1 回演技を終えると使えるようになるで。' : '体力があるうちに跳ぶんやで。'}` : 'ジャンプは前半に置くのが基本や。';
    },
    () => 'スローは男性が女性を投げて、女性が 1 人で降りる技。決まれば大きいけど転びやすい。スローとジャンプを両方入れるなら、片方は安定した技にしとくと安心や。',
    () => 'リフトは基礎点がいちばん高くて成功率も高い、ペアの稼ぎ頭や。ただ体力をたくさん使うから、2 つ目の重たい技とは並べんほうがええ。',
  ];
  let tipN = 0;
  function tips() { const t = TIPS[tipN++ % TIPS.length](); say(t, { actions: [{ label: '他のコツも', fn: tips }, { label: '観戦のコツ', fn: watch }] }); }

  function check() {
    const l = cur(), ev = evaluate(l);
    if (l.length < o.size) return say(`まだ ${l.length} つや。あと ${o.size - l.length} つ選んでから見せてな。`, { actions: [{ label: '次は何をする？', fn: next }] });
    const good = [], warn = [];
    if (ev.types.size >= 6) good.push(`種類がよう散らばってる（${ev.types.size} 種類）`);
    else warn.push(`種類が ${ev.types.size} つに偏ってる。入ってないのは ${ev.missing.map((t) => TYPE_JA[t]).join('・')}`);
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

  function onAdd(el) {
    lastEl = el;
    const l = cur(), ev = evaluate(l), n = o.size - l.length, idx = l.indexOf(el);
    let st = 100; for (let i = 0; i < idx; i++) st -= l[i].stamina;
    const same = l.filter((e) => e.type === el.type).length;
    let s;
    if (el.rate < 0.7) s = `攻めたな！「${el.name}」は決まれば <b>${f2(el.bv)}</b> 点やけど、成功率は ${pct(el.rate)}%。${idx <= 2 ? '前半に置いたのはええ判断や。' : '体力のある前半に置くと決まりやすいで。'}`;
    else if (el.stamina >= 14) s = `「${el.name}」は体力を <b>${el.stamina}</b> 使う重たい技や。${st < 50 ? 'もう疲れてくる位置やから気をつけや。' : 'ここならまだ体力は足りる。'}`;
    else if (same >= 2) s = `${TYPE_JA[el.type]}が ${same} つ目や。点は取れるけど、同じ種類が続くと見せ場が偏る。`;
    else s = pick([`「${el.name}」、ええ選択や。基礎点 ${f2(el.bv)}、成功率 ${pct(el.rate)}%。`, `「${el.name}」やな。成功率 ${pct(el.rate)}% で、計算しやすい技や。`, `よっしゃ、「${el.name}」。${el.tips ? kansai(el.tips.split('。')[0]) + '。' : ''}`], nTalk);
    if (n === 0) return say(s + '\nこれで 7 つそろったな。最後にワイが見たろか？', { actions: [{ label: 'この構成どう？', fn: check }] });
    say(s + (n <= 2 ? `\nあと <b>${n} つ</b>。` : ''), { voice: false });
  }
  function onRemove(el) { if (el) say(`「${el.name}」を外したな。あと ${o.size - cur().length} つや。`, { voice: false }); }
  function explain(el) {
    lastEl = el;
    const n = o.noteFor(el.type);
    const acts = [];
    if (!o.isLocked(el.id) && !o.slots().includes(el.id)) acts.push({ label: '演技に入れる', fn: () => o.add(el.id) });
    acts.push({ label: '観戦ノートを見る', fn: () => o.openNotes() });
    say(`「<b>${el.name}</b>」は、${kansai(el.desc)}。基礎点は <b>${f2(el.bv)}</b>。${n ? `\n${REAL}${kansai(n.body)}\n見どころは「<b>${n.see}</b>」や。` : ''}\n${GAME}このゲームでは成功率 ${pct(el.rate)}%、体力を ${el.stamina} 使う。`, { actions: acts });
    if (n) o.learn(n.id);
  }
  // 観戦のコツ（本番の試合を見るときに使える知識）を順に
  const WATCH_ORDER = ['score', 'unison', 'landing', 'fall'];
  let wn = 0;
  function watch() {
    const id = WATCH_ORDER.find((x) => !o.hasNote(x)) || WATCH_ORDER[wn++ % WATCH_ORDER.length];
    const n = o.noteFor(id);
    say(`${REAL}<b>${n.title}</b>や。テレビで見るときは「<b>${n.see}</b>」を見てみ。\n${kansai(n.body)}`, { actions: [{ label: '他の観戦のコツ', fn: watch }, { label: '観戦ノートを見る', fn: () => o.openNotes() }] });
    o.learn(id);
  }
  async function ask(q) {
    q = String(q || '').trim(); if (!q) return;
    const named = o.els().find((e) => q.includes(e.name) || q.includes(e.id));
    const ty = named ? null : ALL_TYPES.find((t) => TYPE_WORDS[t].test(q));
    if (ty && /何|なに|どんな|って|とは|教えて/.test(q)) {
      const list = o.els().filter((e) => e.type === ty);
      const can = list.filter((e) => !o.isLocked(e.id)), lock = list.filter((e) => o.isLocked(e.id));
      const nn = o.noteFor(ty); if (nn) setTimeout(() => o.learn(nn.id), 50);
      return say(`<b>${TYPE_JA[ty]}</b>は、${TYPE_ABOUT[ty]}。${nn ? `\n${REAL}見どころは「<b>${nn.see}</b>」。` : ''}\n${can.length ? 'いま使えるのは ' + can.map((e) => `「${e.name}」（${f2(e.bv)}）`).join('、') + '。' : 'いまはまだ使えへん。'}${lock.length ? `\n${lock.map((e) => `「${e.name}」`).join('、')}は条件を満たすと使えるようになる。` : ''}`,
        { actions: can.slice(0, 3).map((e) => ({ label: `「${e.name}」を詳しく`, fn: () => explain(e) })) });
    }
    const el = named || lastEl;
    // よく聞かれることはルールで答える（数字がずれないように）
    if (/おすすめ|何を選|どれがいい|どれがええ/.test(q)) return rec();
    if (/順番|並べ|並び/.test(q)) return say(TIPS[2](), { actions: [{ label: 'この構成どう？', fn: check }] });
    if (/体力|スタミナ|疲れ/.test(q)) return say(TIPS[1]());
    say('ちょっと待ってな…', { voice: false });
    let a = null;
    try { a = await Promise.race([o.askAI(q, { el }), new Promise((r) => setTimeout(() => r(null), 15000))]); } catch (e) {}
    if (!a) a = el ? `${el.name}は、${el.desc}。基礎点は ${f2(el.bv)} や。` : 'うーん、それはワイにもよう分からん。技の名前を入れて聞いてみてな。';
    say(kansai(String(a).replace(/\s*\[K\d+\]/g, '')));
  }
  function open() {
    nTalk = 0;
    const l = cur();
    if (!l.length) { if (!o.hasNote('score')) return say('ほな作戦立てよか。ここでは技を 7 つ選んで順番を決める。\nついでに、本物の試合を見るときに役立つことも教えたる。<span class="real">本番でも使える</span>の印が付いた話は、<b>観戦ノート</b>に書いとくで。', { actions: [{ label: '何から選ぶ？', fn: next }, { label: '観戦のコツ', fn: watch }] }); return next(); }
    if (l.length < o.size) return say(`おかえり。続きからやな。あと <b>${o.size - l.length} つ</b>や。`, { actions: [{ label: '次は何をする？', fn: next }, { label: 'おすすめを見せて', fn: rec }] });
    say('前の構成が残ってるで。このまま行くか、ワイが見たろか？', { actions: [{ label: 'この構成どう？', fn: check }, { label: 'おすすめを見せて', fn: rec }] });
  }
  return { say, open, next, rec, tips, watch, check, onAdd, onRemove, explain, ask, evaluate };
}

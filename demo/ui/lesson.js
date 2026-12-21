// パーソナルレッスン: 観客のいない練習リンクで、コーチが技を 1 つずつ説明し、お手本のペアが実際に滑って見せる。
// ゲーム本編とは別の場所。教えた見どころは観戦ノート（notes.js）に書く。質問の受け答えは作戦室と共通（coachask.js）。
// 画面（section・タイトルのボタン・CSS）はこのファイルが自分で足すので、index.html は変えなくてよい。
// 使い方（main.js）: createLesson({ $, S, A, goto, els, notes, speak, askAI })
import { noteFor } from './notes.js';
import { TYPE_JA, TYPE_ABOUT, WHAT_Q, f2, REAL, kansai, findTopic, watchTopic, askAIWithTimeout, fallbackAnswer, cleanAnswer } from './coachask.js';

const TYPE_COLOR = { jump: '#6fd6ff', throw: '#ff8fc7', twist: '#ffd36b', lift: '#9dffb5', spin: '#c7a6ff', deathspiral: '#ff9f7a', step: '#7ff0e0' };
const TYPE_ORDER = ['lift', 'twist', 'throw', 'jump', 'deathspiral', 'spin', 'step'];
const WATCH_IDS = ['sp', 'score', 'unison', 'landing', 'fall'];
// おすすめの順番（点の見方 → ペアらしい技 → 見どころの仕上げ）
const COURSE = ['sp', 'score', 'lift', 'twist', 'throw', 'jump', 'deathspiral', 'spin', 'step', 'unison', 'landing', 'fall'];
const KIND_JA = { ok: '成功', wobble: '乱れた例', fall: '転倒' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const HTML = `
<section class="screen ls" id="s-lesson" aria-label="パーソナルレッスン">
  <div class="ls-left glass">
    <div class="rb-row"><h2 class="rb-h">レッスン <small>技を選ぶと、コーチが説明します</small></h2><button class="btn ghost small" id="ls-back">タイトルへ</button></div>
    <div class="ls-list" id="ls-list"></div>
  </div>
  <div class="ls-see" id="ls-see" hidden><small>見るポイント</small><b id="ls-see-t"></b></div>
  <div class="rb-say" id="ls-say" aria-live="polite"><div class="rb-name">コーチ</div><div class="rb-text" id="ls-text"></div><div class="rb-acts" id="ls-acts"></div></div>
  <div class="ls-bar glass" id="ls-bar">
    <b class="ls-bar-name" id="ls-bar-name"></b>
    <button class="ib main" id="ls-again">もう一度</button>
    <div class="seg" id="ls-speed" aria-label="速さ"><button data-v="1" class="on">ふつう</button><button data-v="0.5">ゆっくり</button><button data-v="0.25">とてもゆっくり</button></div>
    <div class="seg" id="ls-kind" aria-label="見せ方"><button data-v="ok" class="on">成功</button><button data-v="wobble">乱れた例</button><button data-v="fall">転倒</button></div>
    <div class="seg" id="ls-cam" aria-label="カメラ"><button data-v="broadcast" class="on">中継</button><button data-v="close">寄り</button><button data-v="judge">ジャッジ席</button><button data-v="top">真上</button></div>
    <button class="ib" id="ls-eye" aria-pressed="false">線と数字</button>
    <button class="ib" id="ls-loop" aria-pressed="false">くり返す</button>
    <button class="ib" id="ls-stop">コーチの話に戻る</button>
  </div>
  <div class="rb-coach glass" id="ls-coach">
    <div class="rb-asks">
      <button class="chip" data-c="next">おすすめの順番</button>
      <button class="chip" data-c="demo">お手本を見る</button>
      <button class="chip real-c" data-c="see">見るポイント</button>
      <button class="chip note-c" data-c="notes" id="ls-note-chip">観戦ノート</button>
    </div>
    <form class="rb-ask" id="ls-ask"><input id="ls-q" type="text" maxlength="200" placeholder="コーチに質問する（例：ツイストとスローの違いは？）" autocomplete="off"><button class="btn small" type="submit">聞く</button></form>
  </div>
  <div class="notes-pane glass" id="ls-notes" hidden role="dialog" aria-label="観戦ノート">
    <div class="rb-row"><h2 class="rb-h">観戦ノート <small>テレビで試合を見るときに使える <b id="ls-notes-n"></b></small></h2><button class="btn ghost small" id="ls-notes-close">閉じる</button></div>
    <ul class="notes" id="ls-notes-list"></ul>
    <p class="ls-hint">伏せてある項目は、左の一覧で技や試合の見方を選ぶと、コーチが教えてくれて書けます。</p>
  </div>
</section>`;

export function createLesson(o) {
  const { $, S, A } = o;
  const els = o.els;
  const NB = () => o.notes();
  // ---- 画面を足す ----
  if (!document.querySelector('link[href$="ui/lesson.css"]')) {
    const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = new URL('./lesson.css', import.meta.url).href; document.head.append(l);
  }
  $('#app').insertAdjacentHTML('beforeend', HTML);
  const btn = document.createElement('button'); btn.className = 'btn ghost'; btn.id = 'btn-lesson'; btn.textContent = 'レッスン';
  const start = $('#btn-start'); if (start) start.after(btn); else $('.title-btns')?.append(btn);
  const sec = $('#s-lesson'), box = $('#ls-say'), txt = $('#ls-text'), acts = $('#ls-acts');

  // ---- 状態 ----
  const cur = { el: null, type: null, watch: null, see: null, steps: null, i: 0 };
  const D = { on: false, token: 0, kind: 'ok', speed: 1, cam: 'broadcast', eye: false, loop: false, type: null, el: null, see: null };
  let seq = 0, askTok = 0, raf = 0;
  const active = () => document.body.dataset.screen === 'lesson';

  // ---- 話す（一文字ずつ出す）----
  async function say(text, { actions = [], point = false, voice = true } = {}) {
    const id = ++seq;
    acts.innerHTML = ''; box.classList.add('typing');
    const plain = text.replace(/<span class="(?:real|gameonly)">[^<]*<\/span>/g, '').replace(/<[^>]+>/g, '');   // 「本番でも使える」「ゲームだけ」の印は画面だけ。読み上げない
    S.call('coachTalk', Math.min(7, 1.2 + plain.length * 0.045)); if (point) S.call('coachPoint', 2.2);
    if (voice) o.speak?.(plain);
    const parts = text.split(/(<[^>]+>)/);
    let out = '';
    for (const p of parts) {
      if (p.startsWith('<')) { out += p; continue; }
      for (let i = 0; i < p.length; i += 2) {
        if (id !== seq) return;
        out += p.slice(i, i + 2); txt.innerHTML = out;
        await sleep(16);
      }
    }
    if (id !== seq) return;
    txt.innerHTML = text; box.classList.remove('typing'); txt.scrollTop = 0;
    for (const a of actions) {
      const b = document.createElement('button'); b.type = 'button'; b.innerHTML = a.label; if (a.main) b.className = 'main';
      b.onclick = () => { A.play('click'); a.fn(); }; acts.append(b);
    }
  }

  // ---- 観戦ノート ----
  function learn(id) { const n = NB().learn(id); renderList(); return n; }
  function renderNoteChip() { $('#ls-note-chip').textContent = `観戦ノート ${NB().count()} / ${NB().total}`; }
  function openNotes() { $('#ls-notes-list').innerHTML = NB().html({ hint: false }); $('#ls-notes-n').textContent = `${NB().count()} / ${NB().total}`; $('#ls-notes').hidden = false; A.play('click'); }
  $('#ls-notes-close').onclick = () => { $('#ls-notes').hidden = true; A.play('click'); };

  // ---- 左の一覧 ----
  // 技の代表（レベル 3 か 3 回転。なければ最初）
  const famRep = (f) => els.find((e) => e.id === (f.vars.find((v) => v[2] === '3') || f.vars[0])[0]);
  function renderList() {
    const has = (id) => NB().has(id);
    const w = WATCH_IDS.map((id) => { const n = noteFor(id); return `<button class="ls-it${cur.watch === id ? ' on' : ''}" data-w="${id}">${n.title}${has(id) ? '<i class="ls-ok">ノート済</i>' : ''}</button>`; }).join('');
    const g = TYPE_ORDER.map((t) => {
      // 1 つの技（レベル・回転数違いをまとめたもの）を 1 行に。? でくわしい説明を開く
      const fams = (o.families || []).filter((f) => f.type === t);
      const row = (f) => { const e = famRep(f); const bvs = f.vars.map((v) => v[1]);
        return `<span class="ls-row"><button class="ls-it${cur.el && cur.el.fam === f.fam ? ' on' : ''}${f.sp ? '' : ' nosp'}" data-id="${e.id}">${f.label}${f.sp ? '' : '<i class="ls-ng">SP 外</i>'}<small>基礎点 ${f2(Math.min(...bvs))}${bvs.length > 1 ? `〜${f2(Math.max(...bvs))}` : ''}</small></button><button class="ls-q" data-q="${e.id}" title="くわしく見る" aria-label="${f.label}をくわしく見る">?</button></span>`; };
      return `<div class="ls-grp" style="--c:${TYPE_COLOR[t]}"><h3><button class="ls-ty${cur.type === t && !cur.el ? ' on' : ''}" data-t="${t}">${TYPE_JA[t]}</button>${has(t) ? '<i class="ls-ok">ノート済</i>' : ''}</h3>
        <div class="ls-els">${fams.map(row).join('')}</div></div>`;
    }).join('');
    $('#ls-list').innerHTML = `<div class="ls-grp ls-watch"><h3>試合の見方</h3><div class="ls-els">${w}</div></div>${g}`;
    renderNoteChip();
  }
  $('#ls-list').onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return; A.play('click');
    if (b.dataset.q) { stopDemo(false); o.info?.(els.find((x) => x.id === b.dataset.q)); return; }
    if (b.dataset.id) startElement(els.find((x) => x.id === b.dataset.id));
    else if (b.dataset.t) startType(b.dataset.t);
    else if (b.dataset.w) startWatch(b.dataset.w);
  };

  // ---- 説明を順番に話す ----
  // 話題を替えるときは、お手本の見せ方も成功例に戻す
  function setTopic(t) { Object.assign(cur, { el: null, type: null, watch: null, see: null, steps: null, i: 0 }, t); D.kind = 'ok'; renderList(); }
  function run(steps, i = 0) {
    cur.steps = steps; cur.i = i;
    const st = steps[i];
    if (st.learn) learn(st.learn);
    const a = [];
    if (i < steps.length - 1) a.push({ label: `つづき<small>${i + 1} / ${steps.length}</small>`, fn: () => run(steps, i + 1), main: true });
    a.push(...(st.acts || []));
    if (i === steps.length - 1) a.push(...endActs());
    say(st.text, { actions: a, point: !!st.point });
  }
  function endActs() {
    const a = [];
    if (cur.el) {
      const others = (o.families || []).filter((f) => f.type === cur.el.type && f.fam !== cur.el.fam && f.sp).map(famRep);
      if (others[0]) a.push({ label: `同じ${TYPE_JA[cur.el.type]}の「${others[0].name}」`, fn: () => startElement(others[0]) });
    }
    a.push({ label: '次のおすすめへ', fn: next });
    return a;
  }
  const demoAct = (label, type, kind = 'ok', speed) => ({ label, main: true, fn: () => demo(type, { kind, speed }) });

  function rankLine(el) {
    const f = (o.families || []).find((x) => x.fam === el.fam);
    let t = '';
    if (f && f.vars.length > 1) t = `${f.vlab === 'レベル' ? 'レベル' : '回転数'}で基礎点が変わる：${f.vars.map((v) => `${f.vlab === 'レベル' ? 'レベル' + v[2] : v[3]} ${f2(v[1])}`).join('、')}。`;
    if (el.sp === false) t += `\nただ、${kansai(el.ng)}。`;
    return t;
  }
  function startElement(el) {
    if (!el) return;
    stopDemo(false);
    const t = el.type, n = noteFor(t);
    setTopic({ el, type: t, see: n?.see || null });
    const steps = [
      { text: `「<b>${el.name}</b>」やな。<b>${TYPE_JA[t]}</b>の技のひとつや。\n${TYPE_JA[t]}は、${TYPE_ABOUT[t]}。` },
      { text: `この技は、${kansai(el.desc)}。\n基礎点は <b>${f2(el.bv)}</b>。${rankLine(el)}` },
    ];
    if (n) {
      steps.push({ text: `${REAL}${kansai(n.body)}` });
      steps.push({ text: `見るポイントは「<b>${n.see}</b>」や。\nお手本のペアに滑ってもらうから、そこを見ててな。`, learn: n.id, point: true, acts: [demoAct('お手本を見る', t)] });
    }
    steps.push({ text: `滑る側からひとこと言うとくと、${kansai(el.tips)}。\n見る側は、ここがうまくいったかどうかで出来栄えが上下すると思って見たらええ。`, acts: [demoAct('もう一度お手本を見る', t), { label: 'ゆっくり見る', fn: () => demo(t, { speed: 0.5 }) }] });
    run(steps);
  }
  function startType(t) {
    stopDemo(false);
    const n = noteFor(t), list = (o.families || []).filter((f) => f.type === t && f.sp).map(famRep);
    setTopic({ type: t, see: n?.see || null });
    const steps = [
      { text: `<b>${TYPE_JA[t]}</b>は、${TYPE_ABOUT[t]}。${n ? `\n${REAL}${kansai(n.body)}` : ''}` },
      { text: `${n ? `見るポイントは「<b>${n.see}</b>」や。` : ''}\nお手本で見てみよか。`, learn: n?.id, point: true, acts: [demoAct('お手本を見る', t)] },
      { text: `ショートで使える${TYPE_JA[t]}の技は ${list.length} つ用意してある。名前を押したら、1 つずつくわしく話すで。`, acts: list.slice(0, 6).map((e) => ({ label: `${e.name}<small>基礎点 ${f2(e.bv)}</small>`, fn: () => startElement(e) })) },
    ];
    run(steps);
  }
  function startWatch(id) {
    stopDemo(false);
    const n = noteFor(id); if (!n) return;
    setTopic({ watch: id, see: n.see });
    let steps;
    if (id === 'sp') {
      steps = [
        { text: `${REAL}まずは試合の組み立てからや。ペアのショートは、<b>リフト・ツイスト・スロー・ソロジャンプ・スピン・デススパイラル・ステップ</b>の 7 つを 1 つずつ入れる決まりになってる。順番は自由や。` },
        { text: `決められてない技を代わりに入れると、その枠はふさがったまま点にならへん。記号は「*」。同じ種類を 2 つ入れても、2 つ目は採点されへん。\n2026-27 シーズンは、リフトは腰を持つグループ 3、スピンはペアスピンコンビネーション、デススパイラルは前向き内側や。`, learn: 'sp' },
        { text: `見るポイントは「<b>${n.see}</b>」。\n7 つのうち、いまどれが終わったかを数えながら見てみてな。` },
      ];
    } else if (id === 'score') {
      const e = els.find((x) => x.id === '3T') || els[0], bv = e.bv;
      steps = [
        { text: `${REAL}まずは点数の見方からいこか。技の点は「<b>基礎点＋出来栄え</b>」で決まる。\n基礎点は技の難しさで決まった点、出来栄え（GOE）はジャッジが見た出来ばえや。` },
        { text: kansai(n.body) },
        { text: `たとえば「${e.name}」は基礎点 <b>${f2(bv)}</b>。\n出来栄えが <b>+2</b> なら 10% の 2 つぶんで +${f2(bv * 0.2)}、合わせて <b>${f2(bv * 1.2)}</b> 点。\n転んで出来栄えが −5 になると −${f2(bv * 0.5)} で、そのうえ 1 点引かれる。`, learn: 'score' },
        { text: `見るポイントは「<b>${n.see}</b>」。\n技ごとの点が出たら、基礎点より上か下かを見てみてな。上なら、ジャッジがええ出来やと見たということや。` },
      ];
    } else if (id === 'unison') {
      steps = [
        { text: `${REAL}<b>${n.title}</b>の話や。${kansai(n.body)}` },
        { text: `見るポイントは「<b>${n.see}</b>」。\n2 人が並んで跳ぶジャンプがいちばんわかりやすい。踏み切りと着氷が同時かどうか、見比べてみてな。`, learn: id, point: true, acts: [demoAct('ジャンプで見る', 'jump'), { label: 'スピンで見る', fn: () => demo('spin') }] },
      ];
    } else if (id === 'landing') {
      steps = [
        { text: `${REAL}<b>${n.title}</b>や。${kansai(n.body)}` },
        { text: `見るポイントは「<b>${n.see}</b>」。\nわざと着氷が乱れたジャンプを見せるから、成功のときと比べてみてな。`, learn: id, point: true, acts: [demoAct('乱れた例を見る', 'jump', 'wobble'), { label: '成功例を見る', fn: () => demo('jump', { kind: 'ok' }) }] },
      ];
    } else {
      steps = [
        { text: `${REAL}<b>${n.title}</b>。${kansai(n.body)}` },
        { text: `見るポイントは「<b>${n.see}</b>」。\nスローで転んだ例を見せるで。転んだあと、どれだけ早く演技に戻れるかも見どころや。`, learn: id, point: true, acts: [demoAct('転倒の例を見る', 'throw', 'fall')] },
      ];
    }
    run(steps);
  }
  // おすすめの順番で、まだ観戦ノートに書いていないもの
  function next() {
    const id = COURSE.find((x) => !NB().has(x));
    if (!id) return say('ひと通り教えたな。観戦ノートも全部そろった。\n気になる技をもう一度選んでもええし、下の欄から何でも聞いてな。', { actions: [{ label: '観戦ノートを見る', fn: openNotes }] });
    if (WATCH_IDS.includes(id)) return startWatch(id);
    const e = els.filter((x) => x.type === id).sort((a, b) => a.bv - b.bv)[0];
    return e ? startElement(e) : startType(id);
  }

  // ---- お手本（選手ペアが実際に滑る）----
  const SEED = { jump: 424242, throw: 424243, twist: 424244, lift: 424245, spin: 424246, deathspiral: 424247, step: 424248 };
  function setSeg(id, v) { sec.querySelectorAll(`#${id} button`).forEach((x) => x.classList.toggle('on', x.dataset.v === String(v))); }
  async function demo(type, { kind, speed } = {}) {
    if (kind) D.kind = kind;
    if (speed) D.speed = speed;
    setSeg('ls-kind', D.kind); setSeg('ls-speed', D.speed);
    const tok = ++D.token;
    if (D.on) S.reset();
    D.on = true; D.type = type;
    const see = (cur.type === type || cur.watch) && cur.see ? cur.see : noteFor(type)?.see;
    D.see = see;
    sec.classList.add('demo'); $('#ls-notes').hidden = true;
    S.call('lessonView', 'demo'); S.setCamera(D.cam); S.setTimeScale(D.speed); S.pause(false);
    S.call('judgeEye', type, D.eye);
    const name = cur.el && cur.el.type === type ? cur.el.name : TYPE_JA[type];
    $('#ls-bar-name').textContent = `${name}・${KIND_JA[D.kind]}`;
    const sb = $('#ls-see'); $('#ls-see-t').textContent = see || ''; sb.hidden = !see; sb.classList.remove('pulse'); void sb.offsetWidth; sb.classList.add('pulse');
    say(D.kind === 'ok' ? `よう見ててな。${see ? `「<b>${see}</b>」や。` : ''}` : D.kind === 'wobble' ? '今度は着氷が乱れた例や。降りた瞬間をよう見てな。' : '転倒した例や。転んだあとも見ててな。', { voice: false });
    S.call('coachPoint', 1.5);
    const p = S.playElement(type, { success: D.kind === 'ok', fall: D.kind === 'fall', seed: SEED[type] }, 0);
    await Promise.race([p || sleep(4000), sleep(60000)]);
    if (tok !== D.token) return;
    await sleep(900);
    if (tok !== D.token) return;
    if (D.loop && active()) return demo(type);
    stopDemo(true);
    afterDemo(type);
  }
  function stopDemo(done) {
    if (!D.on) return;
    D.on = false; D.token++;
    sec.classList.remove('demo'); $('#ls-see').hidden = true;
    S.call('lessonView', 'talk'); S.setTimeScale(1); S.call('judgeEye', D.type, false);
    if (!done) S.reset();
    sync();
  }
  function afterDemo(type) {
    const k = D.kind, see = D.see;
    const a = [{ label: 'もう一度見る', main: true, fn: () => demo(type) }];
    a.push(D.speed === 1 ? { label: 'ゆっくり見る', fn: () => demo(type, { speed: 0.5 }) } : { label: 'ふつうの速さで見る', fn: () => demo(type, { speed: 1 }) });
    a.push(k === 'ok' ? { label: '乱れた例を見る', fn: () => demo(type, { kind: 'wobble' }) } : { label: '成功例を見る', fn: () => demo(type, { kind: 'ok' }) });
    if (cur.steps && cur.i < cur.steps.length - 1) a.unshift({ label: `つづき<small>${cur.i + 2} / ${cur.steps.length}</small>`, main: true, fn: () => run(cur.steps, cur.i + 1) });
    let s;
    if (k === 'wobble') { s = `${REAL}今のは着氷で乱れた例や。手をつく、もう片方の足をつく、体が大きく揺れる。どれも出来栄えが下がるサインや。\nきれいな着氷は片足で、そのまま流れが残る。`; learn('landing'); }
    else if (k === 'fall') { s = `${REAL}転倒すると、その技の出来栄えが −5 になって、さらに 1 点引かれる。\n難しい技に挑むかどうかは、このリスクとの相談なんや。`; learn('fall'); }
    else s = `どうやった？${see ? `\n見るポイントは「<b>${see}</b>」やったな。` : ''}${D.speed === 1 ? '\n速くて見えにくかったら、ゆっくりでもう一度見てみ。' : '\nゆっくりやと、どこで差がつくかよう見えるやろ。'}`;
    say(s, { actions: a });
  }
  // 操作バー
  $('#ls-again').onclick = () => { A.play('click'); if (D.type) demo(D.type); };
  $('#ls-stop').onclick = () => { A.play('click'); stopDemo(false); say('ほな、続きを話そか。', { actions: cur.steps ? [{ label: 'さっきの話の続き', main: true, fn: () => run(cur.steps, Math.min(cur.i + 1, cur.steps.length - 1)) }] : [] }); };
  $('#ls-speed').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; A.play('click'); D.speed = +b.dataset.v; setSeg('ls-speed', D.speed); if (D.on) S.setTimeScale(D.speed); };
  $('#ls-kind').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; A.play('click'); D.kind = b.dataset.v; setSeg('ls-kind', D.kind); if (D.on && D.type) demo(D.type); };
  $('#ls-cam').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; A.play('click'); D.cam = b.dataset.v; setSeg('ls-cam', D.cam); S.setCamera(D.cam); };
  $('#ls-eye').onclick = () => { A.play('click'); D.eye = !D.eye; $('#ls-eye').setAttribute('aria-pressed', D.eye); if (D.on) S.call('judgeEye', D.type, D.eye); };
  $('#ls-loop').onclick = () => { A.play('click'); D.loop = !D.loop; $('#ls-loop').setAttribute('aria-pressed', D.loop); };

  // ---- 質問 ----
  async function ask(q) {
    q = String(q || '').trim(); if (!q) return;
    const tk = ++askTok;
    const { named, type } = findTopic(q, els);
    const wantDemo = /お手本|見せて|見たい|滑って|やって/.test(q);
    if (wantDemo && (named || type)) {
      const t = named ? named.type : type;
      setTopic({ el: named, type: t, see: noteFor(t)?.see || null });
      return demo(t);
    }
    if (named && WHAT_Q.test(q)) return startElement(named);
    if (type && WHAT_Q.test(q) && !/違い|ちがい/.test(q)) return startType(type);
    const w = !named && !type ? watchTopic(q) : null;
    if (w) return startWatch(w);
    if (D.on) stopDemo(false);
    const el = named || cur.el || null;
    say('ちょっと待ってな…', { voice: false });
    const a = (await askAIWithTimeout(o.askAI, q, { el })) || fallbackAnswer(el);
    if (tk !== askTok || !active()) return;
    const ty = el ? el.type : type;
    say(esc(cleanAnswer(a)), { actions: ty ? [{ label: `${el ? `「${el.name}」` : TYPE_JA[ty]}のお手本を見る`, fn: () => demo(ty) }] : [] });
  }
  $('#ls-ask').onsubmit = (e) => { e.preventDefault(); const q = $('#ls-q').value; $('#ls-q').value = ''; A.play('click'); ask(q); };
  $('#ls-coach .rb-asks').onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return; A.play('click');
    const c = b.dataset.c;
    if (c === 'next') next();
    else if (c === 'notes') openNotes();
    else if (c === 'demo') { const t = cur.el?.type || cur.type || (cur.watch === 'fall' ? 'throw' : cur.watch ? 'jump' : null); if (t) demo(t, cur.watch === 'landing' ? { kind: 'wobble' } : cur.watch === 'fall' ? { kind: 'fall' } : {}); else say('左の一覧から技を選んでな。選んだ技を、お手本のペアに滑ってもらうで。'); }
    else if (c === 'see') { if (cur.see) say(`見るポイントは「<b>${cur.see}</b>」や。`, { point: true, actions: cur.type || cur.el ? [demoAct('お手本で確かめる', cur.el?.type || cur.type)] : [] }); else say('見るポイントは、技ごとに違う。左の一覧から技を選んだら教えるで。'); }
  };

  // ---- コーチの頭に吹き出しを合わせる ----
  // 毎フレームは追わない。レッスンに入った時・お手本から話に戻った時（カメラが落ち着くまで約 1.5 秒）と、
  // ウィンドウの大きさが変わった時だけ頭の位置を読み、その後は動かさない。
  // 文の長さで吹き出しの高さが変わったときは、覚えておいた頭の位置で置き直す（はみ出し防止のみ）
  let head = null;
  function place() {
    if (!head || D.on) return;
    const hy = head.y, h = box.offsetHeight || 200;
    const top = Math.round(Math.max(64, Math.min(window.innerHeight - h - 190, hy - 110)));
    box.style.top = top + 'px';
    box.style.setProperty('--tt', Math.round(Math.max(18, Math.min(h - 40, hy - top - 14))) + 'px');
    box.style.setProperty('--hx', head.x + 'px');
    box.classList.toggle('notail', head.x < 700 || head.x > window.innerWidth);
  }
  function sync(dur = 1500) {
    cancelAnimationFrame(raf);
    const t0 = performance.now();
    const tick = () => {
      if (!active() || D.on) return;
      const L = S.call('roomLayout');
      if (L && L.head) { head = { x: Math.round(L.head.x), y: Math.round(L.head.y) }; place(); }
      if (performance.now() - t0 < dur) raf = requestAnimationFrame(tick);
    };
    tick();
  }
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => { if (active()) place(); }).observe(box);
  addEventListener('resize', () => { if (active() && !D.on) sync(400); });

  // ---- 出入り ----
  function open(first = null) {
    o.goto('lesson');
    S.setMode('lesson'); S.setPair('cpu'); S.setCamera('broadcast'); S.setTimeScale(1); S.pause(false);
    D.cam = 'broadcast'; setSeg('ls-cam', 'broadcast');
    const vb = $('#btn-voice'); if (vb) vb.hidden = false;
    renderList(); sync();
    setTimeout(() => {
      if (!active()) return;
      if (first) return startElement(first);
      const c = NB().count();
      if (!c) say('ようこそ。今日はリンクを貸し切りにしてあるで。\n左の一覧から技を選んだら、ワイが説明して、お手本のペアに実際に滑ってもらう。わからんことは、下の欄から何でも聞いてな。', { actions: [{ label: 'どこから始めたらええ？', main: true, fn: next }, { label: '点数の見方から', fn: () => startWatch('score') }] });
      else say(`おかえり。観戦ノートは ${c} / ${NB().total} まで書けてるで。\n続きをやろか。それとも好きな技を選ぶか？`, { actions: [{ label: '続きから', main: true, fn: next }, { label: '観戦ノートを見る', fn: openNotes }] });
    }, 500);
  }
  function close() {
    stopDemo(false); seq++; askTok++;
    $('#ls-notes').hidden = true; cancelAnimationFrame(raf);
    S.setTimeScale(1); S.setPair('player');
    o.goto('title');
  }
  btn.onclick = async () => { await A.init?.(); A.play('click'); open(); };
  $('#ls-back').onclick = () => { A.play('click'); close(); };
  addEventListener('keydown', (e) => {
    if (!active() || e.code !== 'Escape' || e.target.matches?.('input,select,textarea')) return;
    if (!$('#ls-notes').hidden) $('#ls-notes').hidden = true;
    else if (D.on) $('#ls-stop').click();
    else close();
  });
  return { open, close, ask, startElement, startType, startWatch, demo, next, _state: () => ({ cur: { ...cur, el: cur.el?.id }, demo: { ...D } }) };
}

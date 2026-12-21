// 技のくわしい説明（ポップアップ）。作戦室のカードの ? と、レッスンの一覧の ? から開く。
// 左はお手本のペアが滑る 3D（背後のメインの 3D を練習リンクに切り替え、この窓に合わせて描く）、右は説明。
// 説明の根拠: data.js（desc・基礎点は rules/2026-27/sov.csv）、notes.js（見どころ）、research/knowledge.csv（K 番号）。
// 使い方: const EI = createElInfo({ els, families, noteFor, isLocked, lockText, learn, S, A, enter, leave, onAsk, onLesson }); EI.open(el)

const TYPE_JA = { jump: 'ジャンプ', throw: 'スロー', twist: 'ツイスト', lift: 'リフト', spin: 'スピン', deathspiral: 'デススパイラル', step: 'ステップ' };
const TYPE_COLOR = { jump: '#6fd6ff', throw: '#ff8fc7', twist: '#ffd36b', lift: '#9dffb5', spin: '#c7a6ff', deathspiral: '#ff9f7a', step: '#7ff0e0' };
const SP_RULE = { lift: 'グループ 3（腰を持つヒップリフト）のリフトを 1 つ', twist: 'ダブルかトリプルのツイストを 1 つ。女性の踏み切りはルッツかフリップ', throw: 'ダブルかトリプルのスローを 1 つ（種類は自由）', jump: 'ダブルかトリプルのソロジャンプを 1 本', spin: 'ペアスピンコンビネーションを 1 つ', deathspiral: '前向き内側のデススパイラルを 1 つ', step: 'リンク全面を使うステップシークエンスを 1 つ' };
// レベル・回転数で基礎点が何で変わるか（research/knowledge.csv。特徴の中身は 2025-26 の資料）
const LEVEL = {
  jump: { t: '回転数で基礎点が決まる。レベルはない。アクセルだけ前向きに踏み切るので、回転は半回転多い。', k: 'K216・K221' },
  throw: { t: '回転数と種類で基礎点が決まる。レベルはない。回転が 1/2 以上足りないと、1 回転少ないスローの基礎点になる。', k: 'K129' },
  twist: { t: '回転数と、レベル 1〜4 で決まる。レベルは特徴をいくつ満たしたか。特徴の例は、女性の開脚、男性に触れずに腰の横で受け止める、腕を上げての回転、難しい踏み切り。', k: 'K111・K198（2025-26 の資料）' },
  lift: { t: 'グループとレベル 1〜4 で決まる。レベルは特徴をいくつ満たしたか。特徴の例は、難しい踏み切り、持ち替えや姿勢の変更、女性の難しい姿勢、男性の片手での支え、回転方向の変更。', k: 'K066・K145・K198（2025-26 の資料）' },
  spin: { t: 'レベル 1〜4 で決まる。特徴の例は、難しい姿勢を 3 つ、難しい入り（跳んで入る）、難しい出、両方向に回る、変えずに 6 回転以上。', k: 'K171・K198（2025-26 の資料）' },
  deathspiral: { t: '種類（前・後ろと内・外）とレベル 1〜4 で決まる。特徴は、難しい入りか出と、低い姿勢での女性の回転。', k: 'K068・K159（2025-26 の資料）' },
  step: { t: 'レベル 1〜4 で決まる。特徴の例は、いろいろなターンとステップ（必須）、全身の回転、体の動き、2 人が離れない、難しいターンの組み合わせ。', k: 'K179・K198（2025-26 の資料）' },
};
const SEED = { jump: 424242, throw: 424243, twist: 424244, lift: 424245, spin: 424246, deathspiral: 424247, step: 424248 };
const f2 = (x) => Number(x).toFixed(2);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const HTML = `
<div class="ei-wrap" id="ei" hidden role="dialog" aria-modal="true" aria-labelledby="ei-title">
  <div class="ei glass">
    <div class="ei-vid" id="ei-vid">
      <div class="ei-vbar">
        <div class="seg" id="ei-speed" aria-label="速さ"><button data-v="1" class="on">ふつう</button><button data-v="0.5">ゆっくり</button></div>
        <button class="btn ghost small" id="ei-again">もう一度</button>
      </div>
      <p class="ei-novid" id="ei-novid" hidden>この環境では 3D の映像を出せません</p>
    </div>
    <div class="ei-txt">
      <div class="ei-head"><span class="ei-ty" id="ei-ty"></span><h2 id="ei-title"></h2><button class="btn ghost small" id="ei-close">閉じる</button></div>
      <div class="ei-body" id="ei-body"></div>
      <div class="ei-acts"><button class="btn small" id="ei-lesson">レッスンでお手本を見る</button><button class="btn ghost small" id="ei-ask">コーチに聞く</button></div>
    </div>
  </div>
</div>`;

export function createElInfo(o) {
  document.body.insertAdjacentHTML('beforeend', HTML);
  const $ = (s) => document.querySelector(s);
  const wrap = $('#ei'), vid = $('#ei-vid');
  let cur = null, tok = 0, speed = 1, isOpen = false;

  function famOf(el) { return o.families.find((f) => f.fam === el.fam); }
  // 同じ種類の基礎点の表（行 = 技、列 = レベルか回転数）
  function table(el) {
    const fams = o.families.filter((f) => f.type === el.type);
    const cols = [...new Set(fams.flatMap((f) => f.vars.map((v) => v[2])))].sort((a, b) => parseFloat(a || 0) - parseFloat(b || 0));
    const head = fams.some((f) => f.vlab === 'レベル') ? 'レベル' : '回転';
    const th = cols.map((c) => `<th>${head === 'レベル' ? 'Lv' + c : { 2: 'ダブル', 3: 'トリプル' }[c] || c}</th>`).join('');
    const rows = fams.map((f) => `<tr class="${f.sp ? '' : 'ng'}"><td>${f.label}${f.sp ? '' : '<i>SP 外</i>'}</td>${cols.map((c) => {
      const v = f.vars.find((x) => x[2] === c);
      return v ? `<td class="${v[0] === el.id ? 'on' : ''}">${f2(v[1])}</td>` : '<td class="na">－</td>';
    }).join('')}</tr>`).join('');
    return `<table class="ei-tb"><thead><tr><th></th>${th}</tr></thead><tbody>${rows}</tbody></table>`;
  }
  function body(el) {
    const n = o.noteFor(el.type), L = LEVEL[el.type], lock = o.isLocked(el.id);
    const sp = el.sp
      ? `<p class="ei-sp ok"><b>ショートで使える</b>ショートの必須：${SP_RULE[el.type]}</p>`
      : `<p class="ei-sp ng"><b>ショートでは使えない</b>${el.ng}。入れると点にならない（記号 *）</p>`;
    return `
      <section><h3>どんな技</h3><p>${el.desc}。</p></section>
      ${n ? `<section><h3><span class="real">本番でも使える</span>見どころ</h3><p><b class="ei-see">${n.see}</b>${n.body}</p></section>` : ''}
      <section><h3>基礎点 <b class="ei-bv">${f2(el.bv)}</b><small>2026-27 の表（ISU）</small></h3>${table(el)}</section>
      <section><h3>何で基礎点が変わる</h3><p>${L.t}<small class="ei-k">${L.k}</small></p></section>
      ${sp}
      <p class="ei-game"><span class="gameonly">ゲームだけ</span>成功率 ${Math.round(el.rate * 100)}%・体力 ${el.stamina}${lock ? `<span class="ei-lock">${o.lockText(el.id)}で使える</span>` : ''}</p>`;
  }
  // 窓の位置に 3D を合わせる
  function fit() { if (!isOpen) return; const r = vid.getBoundingClientRect(); o.S.call('setViewWindow', { x: r.left, y: r.top, w: r.width, h: r.height }); }
  async function loop() {
    const my = ++tok;
    if (!o.S.has('playElement')) { $('#ei-novid').hidden = false; return; }
    $('#ei-novid').hidden = true;
    await sleep(350);
    while (isOpen && my === tok) {
      o.S.reset(); o.S.setTimeScale(speed);
      await o.S.playElement(cur.type, { success: true, fall: false, seed: SEED[cur.type] }, 0);
      if (!isOpen || my !== tok) return;
      await sleep(900);
    }
  }
  function open(el) {
    if (!el) return;
    const first = !isOpen;
    cur = el; isOpen = true;
    $('#ei-ty').textContent = TYPE_JA[el.type]; $('#ei-ty').style.setProperty('--c', TYPE_COLOR[el.type]);
    $('#ei-title').textContent = el.name;
    $('#ei-body').innerHTML = body(el); $('#ei-body').scrollTop = 0;
    wrap.hidden = false; document.body.classList.add('ei-on');
    if (first) o.enter?.();
    requestAnimationFrame(() => { fit(); loop(); });
    o.learn?.(el.type);
    $('#ei-close').focus({ preventScroll: true });
  }
  function close() {
    if (!isOpen) return;
    isOpen = false; tok++;
    wrap.hidden = true; document.body.classList.remove('ei-on');
    o.S.call('setViewWindow', null); o.S.setTimeScale(1); o.S.reset();
    o.leave?.();
  }
  $('#ei-close').onclick = () => { o.A?.play('click'); close(); };
  wrap.addEventListener('pointerdown', (e) => { if (e.target === wrap) close(); });
  $('#ei-again').onclick = () => { o.A?.play('click'); loop(); };
  $('#ei-speed').onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return; o.A?.play('click');
    speed = +b.dataset.v; document.querySelectorAll('#ei-speed button').forEach((x) => x.classList.toggle('on', x === b)); o.S.setTimeScale(speed);
  };
  $('#ei-ask').onclick = () => { o.A?.play('click'); const el = cur; close(); o.onAsk?.(el); };
  $('#ei-lesson').onclick = () => { o.A?.play('click'); const el = cur; close(); o.onLesson?.(el); };
  // 表の中の基礎点を押すと、その技に切り替える
  $('#ei-body').addEventListener('click', (e) => {
    const td = e.target.closest('td'); if (!td || td.classList.contains('na') || !td.parentElement) return;
    const tr = td.parentElement, i = [...tr.children].indexOf(td); if (i < 1) return;
    const label = tr.children[0].firstChild?.textContent; const f = o.families.find((x) => x.label === label && x.type === cur.type);
    const col = [...wrap.querySelectorAll('.ei-tb thead th')][i]?.textContent || '';
    const v = f && f.vars.find((x) => col === 'Lv' + x[2] || col === { 2: 'ダブル', 3: 'トリプル' }[x[2]]);
    if (v) { o.A?.play('click'); open(o.els.find((x) => x.id === v[0])); }
  });
  addEventListener('keydown', (e) => { if (isOpen && e.code === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); close(); } }, true);
  addEventListener('resize', () => fit());
  return { open, close, isOpen: () => isOpen };
}

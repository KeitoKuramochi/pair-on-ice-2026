// labui.js - 見せ場 S1〜S6 の画面部品。データは labdata.js から受け取る。
import { sgn, sgnf, confetti, reduced } from './bc.js';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const mk = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const goeCls = (g) => (g > 0 ? 'pos' : g < 0 ? 'neg' : 'zero');
export const sampleTag = (d) => (d && d.sample ? '<span class="sample-tag">見本（実測前）</span>' : '');
export const trainedBadge = () => '<span class="tbadge"><i></i>Adaption で学習</span>';

/* ---------------- S1 AI ジャッジ席 ---------------- */
export async function showJudge(box, d, { instant = false, hold = false, snd = () => {}, token = () => true } = {}) {
  box.innerHTML = '';
  const head = mk('div', 'jb-head', `<b>AI ジャッジ席</b>${trainedBadge()}${sampleTag(d)}`);
  const row = mk('div', 'jb-row'); row.setAttribute('role', 'list');
  const cards = d.judges.map((v, i) => { const c = mk('div', 'jcard ' + goeCls(v), `<div class="jf"><div class="jback"><small>J${i + 1}</small><b>?</b></div><div class="jfront"><small>J${i + 1}</small><b>${sgn(v)}</b></div></div>`); c.setAttribute('role', 'listitem'); c.setAttribute('aria-label', `審判${i + 1}：${sgn(v)}`); row.append(c); return c; });
  const res = mk('div', 'jb-res'), feats = mk('div', 'jb-feats');
  const mean = mk('div', 'jb-mean', `<small>出来栄え GOE</small><b>–</b>`); mean.setAttribute('aria-live', 'polite');
  res.append(mean);
  box.append(head, row, res, feats);
  if (hold) return;
  const feat = d.features.map((f) => mk('span', 'jfeat ' + (f.kind || 'plus'), `<i></i>${esc(f.label)}`));
  feat.forEach((f) => feats.append(f));
  const finish = () => {
    cards.forEach((c, i) => { c.classList.add('up'); if (i === d.lo || i === d.hi) c.classList.add('out'); });
    mean.querySelector('b').textContent = sgnf(d.mean); mean.classList.add('on', goeCls(d.mean)); feat.forEach((f) => f.classList.add('lit'));
  };
  if (instant || reduced()) { finish(); return; }
  for (let i = 0; i < cards.length; i++) { if (!token()) return; await sleep(170); cards[i].classList.add('up'); snd('click'); }
  await sleep(450); if (!token()) return;
  cards[d.hi]?.classList.add('out'); cards[d.lo]?.classList.add('out'); snd('move');
  await sleep(550); if (!token()) return;
  mean.querySelector('b').textContent = sgnf(d.mean); mean.classList.add('on', goeCls(d.mean)); snd('perfect');
  for (const f of feat) { await sleep(320); if (!token()) return; f.classList.add('lit'); snd('select'); }
}

/* ---------------- S2 学習前 / 学習後 ---------------- */
export function showCompare(box, d, { snd = () => {}, startAfter = false } = {}) {
  box.innerHTML = '';
  const dev = (g) => Math.round(Math.abs(g - d.truth.goe)), devCls = (x) => (x === 0 ? 'd0' : x === 1 ? 'd1' : 'd2');
  const devTxt = (x) => (x === 0 ? 'ぴたり' : `ずれ ${x}`);
  const head = mk('div', 'jb-head', `<b>学習前 / 学習後</b>${sampleTag(d)}`);
  const tog = mk('div', 'ba-tog'); tog.setAttribute('role', 'group');
  const bBtn = mk('button', '', '素のモデル'), aBtn = mk('button', '', `Adaption で学習`);
  tog.append(bBtn, aBtn);
  const stage = mk('div', 'ba-stage');
  const track = mk('div', 'ba-track', `<div class="scale">${Array.from({ length: 11 }, (_, i) => `<i><u>${sgn(i - 5)}</u></i>`).join('')}</div>`);
  const pin = (cls, g, label) => { const p = mk('div', 'pin ' + cls, `<span>${label}</span>`); p.style.left = ((g + 5) / 10 * 100) + '%'; track.append(p); return p; };
  pin('truth', d.truth.goe, '正解'); const pb = pin('base', Math.max(-5, Math.min(5, d.base.goe)), '素'), pa = pin('tuned', Math.max(-5, Math.min(5, d.tuned.goe)), '学習後');
  const card = mk('div', 'ba-card');
  stage.append(track, card);
  const sum = mk('div', 'ba-sum');
  box.append(head, tog, stage, sum);
  const draw = (after) => {
    const m = after ? d.tuned : d.base, x = dev(m.goe);
    bBtn.classList.toggle('on', !after); aBtn.classList.toggle('on', after);
    pb.classList.toggle('show', !after); pa.classList.toggle('show', after);
    card.className = 'ba-card ' + (after ? 'after' : 'before') + ' ' + devCls(x);
    card.innerHTML = `<div class="ba-who">${after ? trainedBadge() : '<span class="plain">素のモデル（学習なし）</span>'}</div>
      <div class="ba-num"><small>GOE</small><b>${sgn(Math.round(m.goe))}</b><em class="dev ${devCls(x)}">${devTxt(x)}</em></div>
      <div class="ba-ans"><small>正解</small><b>${sgn(d.truth.goe)}</b></div>
      ${m.text ? `<p class="ba-text">${esc(m.text)}</p>` : ''}${(m.issues || []).length ? `<div class="issues">${m.issues.map((t) => `<span>${esc(t)}</span>`).join('')}</div>` : ''}`;
    sum.innerHTML = `<span class="dev ${devCls(dev(d.base.goe))}">素 ${devTxt(dev(d.base.goe))}</span><i>→</i><span class="dev ${devCls(dev(d.tuned.goe))}">学習後 ${devTxt(dev(d.tuned.goe))}</span>`;
  };
  bBtn.onclick = () => { snd('click'); draw(false); }; aBtn.onclick = () => { snd('select'); draw(true); };
  draw(startAfter);
  return { toggle: () => draw(!aBtn.classList.contains('on')) };
}

/* ---------------- S3 あなた vs AI ジャッジ ---------------- */
// 5 つのことばで選ぶ（数字の知識がなくても選べる）。値は代表値
const GUESS_BUCKETS = [
  { v: -4, l: '大ミス', s: '転倒など', test: (g) => g <= -3 },
  { v: -2, l: '小ミス', s: '乱れた', test: (g) => g >= -2.5 && g < -0.5 },
  { v: 0, l: 'ふつう', s: '乱れなし', test: (g) => g >= -0.5 && g < 0.5 },
  { v: 2, l: 'よい', s: '流れあり', test: (g) => g >= 0.5 && g < 2.5 },
  { v: 4, l: '最高', s: '文句なし', test: (g) => g >= 2.5 },
];
const bucketIdx = (g) => Math.max(0, GUESS_BUCKETS.findIndex((x) => x.test(g)));
export function showGuess(box, { el, aiGoe, truth, sample, scoreFn, snd = () => {}, onDone, instant, hint }) {
  box.innerHTML = '';
  const head = mk('div', 'jb-head', `<b>あなた vs AI ジャッジ</b>${sampleTag({ sample })}`);
  const q = mk('p', 'g-q', '今の技、審判はどう評価した？');
  const h = mk('p', 'g-hint', hint ? 'ここを見た？ ' + esc(hint) : '見たままで選んでね');
  const btns = mk('div', 'g-btns');
  let pick = null;
  GUESS_BUCKETS.forEach((x, i) => { const b = mk('button', '', `${x.l}<small>${x.s}</small>`); b.setAttribute('aria-label', x.l); b.onclick = () => { if (b.disabled) return; snd('click'); pick = i; [...btns.children].forEach((c, k) => c.classList.toggle('on', k === i)); go.disabled = false; }; btns.append(b); });
  const go = mk('button', 'btn', '答え合わせ'); go.disabled = true;
  const out = mk('div', 'g-out');
  box.append(head, q, h, btns, go, out);
  const reveal = async (guessV) => {
    const gi = guessV == null ? pick : bucketIdx(guessV);
    [...btns.children].forEach((c) => { c.disabled = true; }); go.hidden = true; snd('tick');
    const ti = bucketIdx(truth), ai = bucketIdx(aiGoe);
    const hit = gi === ti, diff = Math.abs(gi - ti);
    out.innerHTML = [['あなた', GUESS_BUCKETS[gi].l, ''], ['AI ジャッジ', `${GUESS_BUCKETS[ai].l}<small>${sgnf(Math.round(aiGoe * 10) / 10)}</small>`, 'ai'], ['正解', `${GUESS_BUCKETS[ti].l}<small>出来栄え ${sgn(truth)}</small>`, 'truth']].map(([l, v, c]) => `<div class="gcard ${c}"><small>${l}</small><b>${v}</b></div>`).join('');
    const cs = [...out.children]; cs.forEach((c) => c.classList.add('shut'));
    for (const c of cs) { if (!instant) await sleep(420); c.classList.remove('shut'); c.classList.add('open'); snd('click'); }
    const msg = mk('div', 'g-msg ' + (hit ? 'hit' : diff === 1 ? 'near' : 'miss'), hit ? '大当たり！' : diff === 1 ? '惜しい！となり' : '審判はこう見た');
    out.append(msg); if (hit) { snd('perfect'); confetti(160); } else snd(diff === 1 ? 'good' : 'miss');
    const r = scoreFn ? scoreFn(GUESS_BUCKETS[gi].v, truth) : {};
    onDone?.({ guess: GUESS_BUCKETS[gi].v, truth, aiGoe, ...r, hit, diff });
  };
  go.onclick = () => { if (pick != null) reveal(); };
  return { reveal, setGuess: (v) => { pick = bucketIdx(v); [...btns.children].forEach((c, k) => c.classList.toggle('on', k === pick)); go.disabled = false; } };
}

/* ---------------- S4 AI の根拠 ---------------- */
export function evidence(items, { open = false } = {}) {
  const d = mk('details', 'evi'); if (open) d.open = true;
  d.innerHTML = `<summary>学習データのこの ${items.length} 件に近い</summary>` +
    `<ol>${items.map((x) => `<li><span class="sim"><u style="width:${Math.round(Math.max(0, Math.min(1, x.sim)) * 100)}%"></u></span><b>${Math.round(x.sim * 100)}%</b><p>${esc(x.text)}${x.file ? ` <em>${esc(x.file.replace('.csv', ''))}</em>` : ''}</p></li>`).join('')}</ol>` +
    (items.some((x) => x.sample) ? '<small class="sample-tag">見本（実測前）</small>' : '');
  return d;
}

/* ---------------- S6 出典チップ ---------------- */
export function citeChips(cites) {
  const w = mk('div', 'cites');
  const pop = mk('div', 'cite-pop'); pop.hidden = true;
  cites.forEach((c) => { const b = mk('button', 'cchip', `[${c.n}]`); b.setAttribute('aria-label', `出典 ${c.n}`); b.onclick = () => { pop.hidden = false; pop.innerHTML = `<b>[${c.n}] ${esc(c.title)}</b><small>${esc(c.source)}</small>`; }; w.append(b); });
  w.append(pop); return w;
}

/* ---------------- S5 学習ラボ ---------------- */
const nfmt = (n) => (n == null ? '—' : n.toLocaleString('ja-JP'));
export function renderLab(root, s) {
  const max = Math.max(1, ...s.parts.map((p) => p.count));
  const parts = [...s.parts].sort((a, b) => b.count - a.count);
  const bars = parts.map((p) => `<div class="hb${p.real ? ' real' : ''}" tabindex="0" title="${esc(p.name)} ${nfmt(p.count)} 件"><span class="hl">${esc(p.name)}</span><div class="ht"><i style="width:${(p.count / max * 100).toFixed(1)}%"></i></div><b>${nfmt(p.count)}</b></div>`).join('');
  const table = `<details class="viewtab"><summary>表で見る</summary><table><tbody>${parts.map((p) => `<tr><td>${esc(p.name)}</td><td>${nfmt(p.count)} 件</td></tr>`).join('')}</tbody></table></details>`;
  const ex = (s.examples || []).slice(0, 3).map((e) => `<div class="lex"><small>${esc(e.kind || '例')}</small><p class="q">${esc(e.prompt)}</p><p class="a">${esc(e.completion)}</p></div>`).join('');
  const pct = (v) => (v == null ? null : Math.round(v * 100));
  const winRow = (label, v) => v == null ? `<div class="rp"><span>${label}</span><div class="ht"></div><b class="na">実測前</b></div>` : `<div class="rp"><span>${label}</span><div class="ht"><i class="t" style="width:${pct(v)}%"></i></div><b>${pct(v)}%</b></div>`;
  const win = `<div class="rgroup"><h4>学習後モデルの勝率<small>素のモデルとの比較・高いほどよい</small></h4>${winRow('自前の評価', s.win?.local)}${winRow('AutoScientist', s.win?.auto)}</div>`;
  const items = (s.items || []).map((r) => {
    if (r.base == null || r.tuned == null) return '';
    const asPct = r.unit === '' && Math.max(r.base, r.tuned) <= 1, f = (v) => (asPct ? Math.round(v * 100) + '%' : (Math.round(v * 100) / 100) + (r.unit || '')), m = Math.max(r.base, r.tuned) || 1;
    return `<div class="rgroup"><h4>${esc(r.label)}<small>${r.lower ? '小さいほどよい' : '高いほどよい'}</small></h4>
      <div class="rp"><span>素のモデル</span><div class="ht"><i class="b" style="width:${r.base / m * 100}%"></i></div><b>${f(r.base)}</b></div>
      <div class="rp"><span>学習後</span><div class="ht"><i class="t" style="width:${r.tuned / m * 100}%"></i></div><b>${f(r.tuned)}</b></div></div>`;
  }).join('');
  const card = (s.card || []).map(([k, v]) => `<div class="cd"><small>${esc(k)}</small><b>${esc(v)}</b></div>`).join('');
  const lim = (s.limits || []).length ? `<ul class="lims">${s.limits.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>` : '';
  root.innerHTML = `
  <header class="lab-head"><div><small>LEARNING LAB</small><h2>学習ラボ</h2></div>${trainedBadge()}${s.sample ? '<span class="sample-tag big">見本（実測前）</span>' : ''}</header>
  <div class="lab-grid">
    <section class="lab-card c-data"><h3>データセット<b>${nfmt(s.total)}<em>件</em></b></h3><div class="hbars">${bars}</div>${parts.some((p) => p.real) ? '<div class="legend"><span><i class="g"></i>実際の大会の採点表から</span><span><i></i>ゲームの採点関数で合成</span></div>' : ''}${table}</section>
    <section class="lab-card c-ex"><h3>学習データの例</h3>${ex}</section>
    <section class="lab-card c-res"><h3>学習の結果</h3>${win}${items}${s.note ? `<p class="better">${esc(s.note)}</p>` : ''}</section>
    <section class="lab-card c-card"><h3>データカード</h3><div class="cds">${card}</div>${lim}</section>
  </div>`;
}

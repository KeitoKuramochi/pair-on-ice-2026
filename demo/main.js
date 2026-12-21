// main.js - 画面の流れ / カメラ / 構成づくり / 実演 / 結果 / 学び
// scene.js・audio.js が壊れていても UI だけで最後まで動くようにしてある。

import * as LD from './ui/labdata.js';
import * as BC from './ui/bc.js';
import * as LU from './ui/labui.js';
import { createCoachRoom } from './ui/coachroom.js';
import { createNotes, noteFor } from './ui/notes.js';
import { createLesson } from './ui/lesson.js';
import { createElInfo } from './ui/elinfo.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const sleep = ms => new Promise(r => setTimeout(r, ms));
const rnow = () => performance.now() / 1000;
const fmt = n => (Math.round((+n || 0) * 100) / 100).toFixed(2);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const mk = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };

/* ============================ モジュール読み込み ============================ */
let D = null, G = null, AU = null, YC = null, AI = null, sceneApi = null;
try { D = await import('./data.js'); G = await import('./game.js'); }
catch (e) { console.error('data.js / game.js を読めない', e); }
try { AU = await import('./audio.js'); } catch (e) { console.warn('audio.js なし', e); }
try { AI = await import('./ai.js'); } catch (e) { console.warn('ai.js なし（ルールベースで続行）'); }
try { YC = await import('./youcam.js'); } catch (e) { console.warn('youcam.js なし', e); }
try {
  if (location.search.includes('nogl')) throw new Error('nogl（画面だけ確認するデバッグ用）');
  const SM = await import('./scene.js');
  sceneApi = SM.createScene($('#scene'));
} catch (e) { console.warn('scene.js なし（UI のみで続行）', e); sceneApi = null; }

if (!D || !G) {
  document.body.insertAdjacentHTML('beforeend',
    '<div style="position:fixed;inset:0;z-index:99;display:grid;place-items:center;background:#06142e;text-align:center;padding:30px">data.js / game.js が読み込めませんでした。ファイルの準備ができたらページを再読み込みしてください。</div>');
  throw new Error('data/game missing');
}
const { ELEMENTS, PROGRAM_SIZE } = D;

/* ---- 安全ラッパー ---- */
const lastPlay = {};
const A = {
  async init() { try { await AU?.initAudio(); } catch (e) { console.warn('audio init', e); } },
  play(n) { try { AU?.play(n); } catch (e) { /* 音が壊れても進める */ } },
  playL(n, gap = 110) { const t = performance.now(); if (t - (lastPlay[n] || 0) < gap) return; lastPlay[n] = t; this.play(n); },
  startBGM() { try { AU?.startBGM(); } catch (e) {} },
  stopBGM() { try { AU?.stopBGM(); } catch (e) {} },
  startGlide() { try { AU?.startGlide(); } catch (e) {} },
  stopGlide() { try { AU?.stopGlide(); } catch (e) {} },
  mute(b) { try { AU?.setMuted(b); } catch (e) {} },
  beat() { try { const b = AU?.beatInfo(); if (b && isFinite(b.beatSec) && b.beatSec > 0.2 && isFinite(b.nextBeatTime)) return b; } catch (e) {} return null; },
};
const withTimeout = (p, ms) => Promise.race([Promise.resolve(p), sleep(ms)]);
const S = {
  setFace(c) { try { sceneApi?.setFace(c); } catch (e) { console.warn(e); } },
  setRole(r) { try { sceneApi?.setRole(r); } catch (e) { console.warn(e); } },
  setMode(m) { try { sceneApi?.setMode(m); } catch (e) { console.warn(e); } },
  celebrate() { try { sceneApi?.celebrate(); } catch (e) { console.warn(e); } },
  glide(s) { try { if (sceneApi) return withTimeout(sceneApi.glide(s), s * 1000 + 4000); } catch (e) { console.warn(e); } return sleep(s * 1000); },
  // ms=0 のときはタイムアウトなし（リプレイのスローや一時停止で長引くため）
  playElement(t, r, ms = 7000) { try { if (sceneApi) return ms ? withTimeout(sceneApi.playElement(t, r), ms) : Promise.resolve(sceneApi.playElement(t, r)); } catch (e) { console.warn(e); } return null; },
  has(n) { return !!sceneApi && typeof sceneApi[n] === 'function'; },
  call(n, ...a) { try { if (S.has(n)) return sceneApi[n](...a); } catch (e) { console.warn(n, e); } },
  setPair(w) { S.call('setPair', w); }, setCamera(c) { S.call('setCamera', c); }, setTimeScale(v) { S.call('setTimeScale', v); },
  reset() { S.call('reset'); }, pause(b) { S.call('pause', b); },
};
const dbg = { instant: false };   // #hash のデバッグ入口で、演出を飛ばして最終状態を撮るため

/* ============================ 画面遷移 ============================ */
const MODE = { title: 'title', lab: 'title', camera: 'title', reveal: 'select', role: 'select', builder: 'room', watch: 'perform', perform: 'perform', replay: 'perform', kc: 'result', result: 'result' };
let current = 'title';
function goto(name) {
  current = name;
  $$('.screen').forEach(s => s.classList.toggle('active', s.id === 's-' + name));
  const sc = $('#s-' + name); if (sc?.classList.contains('scroll')) sc.scrollTop = 0;
  S.setMode(MODE[name] || 'title');
  $('#btn-pause').hidden = name !== 'perform';
  $('#who').hidden = name !== 'replay'; $('#who-n').textContent = pairName;
  if (name !== 'watch') { wPaused = false; }
  $('#btn-voice').hidden = !['watch', 'perform', 'replay', 'builder'].includes(name);
  if (name === 'builder') roomSync();
  if (name !== 'watch' && name !== 'perform') stopVoice();
  if (name === 'camera') startCamera(); else if (name !== 'camera') stopCamera();
  if (name !== 'kc' && name !== 'result') S.call('kissAndCry', null, false);
  document.body.dataset.screen = name;
}

/* きらきら */
(() => {
  const g = $('#glitter');
  for (let i = 0; i < 42; i++) {
    const s = document.createElement('i');
    s.style.cssText = `left:${Math.random() * 100}%;top:${Math.random() * 100}%;--s:${2 + Math.random() * 5}px;--t:${2 + Math.random() * 3}s;--d:${-Math.random() * 5}s`;
    g.append(s);
  }
})();

/* 音 ON/OFF */
let muted = false;
$('#btn-mute').onclick = () => { muted = !muted; A.mute(muted); $('#btn-mute').textContent = muted ? '音 OFF' : '音 ON'; };

/* ============================ タイトル ============================ */
$('#btn-start').onclick = async () => {
  // 顔の写真は撮らない（YouCam もなし）。モデルの顔のまま役を選ぶ画面へ
  await A.init(); A.play('click'); rawFace = finalFace = null; S.setFace(null); drawFaces(); S.setPair('player'); S.setCamera('broadcast'); S.setRole(role); openBuilder();   // 役をえらぶ画面は出さない（持ち上げる側・ペア名は既定のまま）
};

/* ============================ 学習ラボ（S5） ============================ */
LD.loadLabModule();

/* ============================ カメラ ============================ */
let stream = null, rawFace = null, enhFace = null, finalFace = null, camBusy = false;
const video = $('#cam'), prev = $('#preview'), stage = $('#cam-stage');

async function startCamera() {
  setReview(false);
  if (stream) return;
  $('#cam-msg').textContent = 'カメラを起動中…';
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('no getUserMedia');
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
    video.srcObject = stream; await video.play();
    $('#cam-msg').textContent = '顔を円の中に';
    $('#btn-shoot').disabled = false;
  } catch (e) {
    console.warn('camera', e);
    $('#btn-shoot').disabled = true;
    $('#cam-msg').textContent = 'カメラなし：写真か「顔なしで進む」';
  }
}
function stopCamera() { if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; video.srcObject = null; } }

function setReview(on) {
  stage.classList.toggle('review', on);
  $('#cam-live').hidden = on; $('#cam-review').hidden = !on;
}

function squareCanvas(src, sw, sh, mirror = false, zoom = 1) {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const x = c.getContext('2d');
  const s = Math.min(sw, sh) * zoom, sx = (sw - s) / 2, sy = (sh - s) / 2 - (sh - s) * 0.08;
  if (mirror) { x.translate(512, 0); x.scale(-1, 1); }
  x.drawImage(src, sx, Math.max(0, sy), s, s, 0, 0, 512, 512);
  return c;
}

async function countdownShot() {
  if (camBusy || !stream) return; camBusy = true;
  $('#btn-shoot').disabled = true;
  const cnt = $('#cam-count');
  for (const n of [3, 2, 1]) {
    cnt.textContent = n; cnt.classList.remove('go'); void cnt.offsetWidth; cnt.classList.add('go');
    A.play('tick'); await sleep(900);
  }
  cnt.textContent = '';
  const f = $('#flash'); f.classList.remove('on'); void f.offsetWidth; f.classList.add('on'); A.play('shutter');
  rawFace = squareCanvas(video, video.videoWidth, video.videoHeight, true, 0.8);
  camBusy = false; $('#btn-shoot').disabled = false;
  await sleep(180); beginReview();
}
$('#btn-shoot').onclick = countdownShot;

$('#file').onchange = e => {
  const f = e.target.files?.[0]; if (!f) return;
  const img = new Image(); const url = URL.createObjectURL(f);
  img.onload = () => { rawFace = squareCanvas(img, img.naturalWidth, img.naturalHeight, false, 0.95); URL.revokeObjectURL(url); A.play('shutter'); beginReview(); };
  img.onerror = () => { $('#cam-msg').textContent = '画像を読み込めませんでした。'; };
  img.src = url; e.target.value = '';
};
// 顔なし: 似顔絵などは貼らず、モデルの顔のまま進む
$('#btn-noface').onclick = () => { A.play('click'); rawFace = finalFace = null; S.setFace(null); drawFaces(); S.setPair('player'); S.setCamera('broadcast'); S.setRole(role); openBuilder(); };

async function beginReview() {
  enhFace = null;
  setReview(true);
  const real = !!AI?.enhanceFace || YC?.isRealYouCam?.();
  $('#yc-note').textContent = '肌の明るさや色味を整えます。';
  drawPreview(rawFace);
  $('#cam-msg').textContent = 'OK？';
  if ($('#yc-toggle').checked) await applyEnhance();
}
function drawPreview(c) { const x = prev.getContext('2d'); x.clearRect(0, 0, 512, 512); x.drawImage(c, 0, 0, 512, 512); }
async function applyEnhance() {
  if (!enhFace) {
    $('#cam-msg').textContent = '整えています…';
    try { enhFace = (AI?.enhanceFace ? await AI.enhanceFace(rawFace) : await YC?.enhanceFace(rawFace)) || rawFace; } catch (e) { console.warn(e); enhFace = rawFace; }
    $('#cam-msg').textContent = 'OK？';
  }
  if ($('#yc-toggle').checked) drawPreview(enhFace);
}
$('#yc-toggle').onchange = async () => { A.play('click'); if ($('#yc-toggle').checked) await applyEnhance(); else drawPreview(rawFace); };
const before = on => { if (!rawFace) return; drawPreview(on || !$('#yc-toggle').checked || !enhFace ? rawFace : enhFace); };
const bb = $('#btn-before');
['pointerdown'].forEach(ev => bb.addEventListener(ev, () => before(true)));
['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => bb.addEventListener(ev, () => before(false)));
$('#btn-retake').onclick = () => { A.play('click'); setReview(false); $('#cam-msg').textContent = stream ? '顔を円の中に' : 'もう一度えらんでね。'; };
$('#btn-ok').onclick = () => { A.play('click'); finalFace = ($('#yc-toggle').checked && enhFace) ? enhFace : rawFace; useFace(); };

function drawFaces() {
  [['#face-prev', 160], ['#rv-face', 200], ['#hud-face', 96], ['#who-face', 96]].forEach(([q, n]) => { const c = $(q); if (!c) return; c.style.visibility = finalFace ? '' : 'hidden'; if (!finalFace) return; const x = c.getContext('2d'); x.clearRect(0, 0, n, n); x.drawImage(finalFace, 0, 0, n, n); });
}
let revealT = 0;
function useFace() {
  S.setFace(finalFace); drawFaces();
  goto('reveal'); S.setPair('player');
  if (S.has('focusFace')) S.call('focusFace', true); else S.setCamera('close');
  clearTimeout(revealT); revealT = setTimeout(endReveal, 3000);
}
function endReveal() {
  if (current !== 'reveal') return; clearTimeout(revealT);
  if (S.has('focusFace')) S.call('focusFace', false);
  S.setCamera('broadcast'); S.setRole(role); openBuilder();   // 役をえらぶ画面は出さない（持ち上げる側・ペア名は既定のまま）
}
$('#btn-rv').onclick = () => { A.play('click'); endReveal(); };

/* ============================ 役の選択 ============================ */
let role = 'lifter', pairName = 'ニュースター・ペア';
$$('.role-card').forEach(b => b.onclick = () => {
  A.play('click'); role = b.dataset.role;
  $$('.role-card').forEach(x => x.classList.toggle('sel', x === b)); S.setRole(role);
});
function roleDone() { pairName = ($('#pair-name').value || '').trim() || 'ニュースター・ペア'; S.setRole(role); }
$('#btn-role-next').onclick = () => { A.play('click'); roleDone(); startWatch(); };
$('#btn-role-skip').onclick = () => { A.play('click'); roleDone(); openBuilder(); };

/* ============================ 保存・解放・バッジ ============================ */
const SAVE_KEY = 'pairOnIce.v1';
const blankSave = () => ({ plays: 0, bestTotal: 0, bestTES: 0, bestPCS: 0, perfectCount: 0, noFallRuns: 0, unlocked: [], badges: [], lastProgram: [] });
let save = blankSave();
try { save = Object.assign(blankSave(), JSON.parse(localStorage.getItem(SAVE_KEY) || '{}')); } catch (e) { /* 初回 */ }
const persist = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) {} };
// 観戦ノート（本番の試合を見るときに使える知識）。演技中は知らせを出さない
let NB = null;
const notesBook = () => NB || (NB = createNotes(save, persist, (n, c, t) => {
  renderNoteChip();
  if (current !== 'perform' && current !== 'watch') toast(`観戦ノートに「<b>${n.title}</b>」を書いたで（${c} / ${t}）`, 2600);
}));
function renderNoteChip() { const b = document.querySelector('[data-c=notes]'); if (b) b.textContent = `観戦ノート ${notesBook().count()} / ${notesBook().total}`; }
$('#notes-close').onclick = () => { $('#notes-pane').hidden = true; A.play('click'); };
function openNotes() {
  const N = notesBook(), pane = $('#notes-pane');
  $('#notes-list').innerHTML = N.html(); $('#notes-n').textContent = `${N.count()} / ${N.total}`;
  pane.hidden = false; A.play('click');
}
const pickD = n => (G && G[n] !== undefined) ? G[n] : (D && D[n] !== undefined ? D[n] : undefined);

const UNLOCKS = (() => {
  if (Array.isArray(D.UNLOCKS) && D.UNLOCKS.length) return D.UNLOCKS;
  const top = [...ELEMENTS].sort((a, b) => b.bv - a.bv).slice(0, 4);
  const defs = [['2回演技すると解放', s => s.plays >= 2], ['合計35点以上で解放', s => s.bestTotal >= 35], ['4回演技すると解放', s => s.plays >= 4], ['合計50点以上で解放', s => s.bestTotal >= 50]];
  return top.map((e, i) => ({ id: e.id, label: e.name, condition: defs[i][0], test: defs[i][1] }));
})();
const BADGES = (Array.isArray(D.BADGES) && D.BADGES.length) ? D.BADGES : [
  { id: 'first', label: '初演技', test: s => s.plays >= 1 },
  { id: 'five', label: '5回演技', test: s => s.plays >= 5 },
  { id: 'clean', label: 'ノーミス', test: s => s.noFallRuns >= 1 },
  { id: 'high', label: '60点超え', test: s => s.bestTotal >= 60 },
];
const condText = u => u.condition || u.cond || u.text || u.desc || '条件を満たすと解放';
const isLocked = id => UNLOCKS.some(u => (u.ids || [u.id]).includes(id) && !save.unlocked.includes(u.key || u.id));
const gStats = () => ({ plays: save.plays, bestTotal: save.bestTotal, bestTES: save.bestTES, bestPCS: save.bestPCS, perfectCount: save.perfectCount, noFallRuns: save.noFallRuns });
function checkProgress() {
  const st = gStats(), newU = [], newB = [];
  UNLOCKS.forEach(u => { const k = u.key || u.id; if (!save.unlocked.includes(k)) { let ok = false; try { ok = !!u.test(st); } catch (e) {} if (ok) { save.unlocked.push(k); newU.push(u); } } });
  BADGES.forEach(b => { if (!save.badges.includes(b.id)) { let ok = false; try { ok = !!b.test(st); } catch (e) {} if (ok) { save.badges.push(b.id); newB.push(b); } } });
  persist(); return { newU, newB };
}
checkProgress();   // 最初から条件を満たすものは静かに解放
const sleepSkip = ms => sleep(ms);

function renderStats() {
  const t = save.plays ? `ベスト <b>${fmt(save.bestTotal)}</b>　演技 <b>${save.plays}</b> 回　バッジ <b>${save.badges.length}</b>` : '';
  $('#title-stats').innerHTML = t; $('#b-stats') && ($('#b-stats').innerHTML = save.plays ? `（ベスト ${fmt(save.bestTotal)} / ${save.plays} 回演技）` : '');
}
renderStats();

/* トースト */
let toastT = 0;
function toast(html, ms = 3600) {
  const t = $('#toast'); t.innerHTML = html; t.hidden = false; t.classList.remove('on'); void t.offsetWidth; t.classList.add('on');
  clearTimeout(toastT); toastT = setTimeout(() => { t.classList.remove('on'); setTimeout(() => { t.hidden = true; }, 400); }, ms);
}

/* ============================ 構成づくり ============================ */
const TYPES = {
  jump: { label: 'ジャンプ', code: 'JP', color: '#6fd6ff' },
  throw: { label: 'スロー', code: 'TH', color: '#ff8fc7' },
  twist: { label: 'ツイスト', code: 'TW', color: '#ffd36b' },
  lift: { label: 'リフト', code: 'LF', color: '#9dffb5' },
  spin: { label: 'スピン', code: 'SP', color: '#c7a6ff' },
  deathspiral: { label: 'デススパイラル', code: 'DS', color: '#ff9f7a' },
  step: { label: 'ステップ', code: 'ST', color: '#7ff0e0' },
};
const tmeta = t => TYPES[t] || { label: t, code: '??', color: '#fff' };
const glyph = t => `<span class="glyph" style="--c:${tmeta(t).color}">${tmeta(t).code}</span>`;
const { FAMILIES, SP_SLOTS, SP_TYPES, spJudge } = D;
const famById = id => FAMILIES.find(f => f.vars.some(v => v[0] === id));
const elById = id => ELEMENTS.find(e => e.id === id);
let slots = Array(PROGRAM_SIZE).fill(null), program = [];
let ackKey = '';             // コーチの「このまま」を選んだ構成

// ---- 作戦室: 1) 7 種類の枠ごとに技を選ぶ → 2) 順番を決める ----
// ショートは 7 種類を 1 つずつ（Rule 620）。枠に種類の名前が付いているので、決まりが形でわかる。
// ショートで使えない技（SP 外）は出さない
let bStep = 'pick', openType = null;
const ROT = { '2': 'ダブル', '3': 'トリプル' };
const famVars = f => f.vars.map(v => elById(v[0]));
const lockOf = id => UNLOCKS.find(u => (u.ids || [u.id]).includes(id));
const typeAt = t => slots.findIndex(id => id && elById(id).type === t);
// 難しさの選択肢: [{ label, el, locked }]
function choices(f) {
  if (f.vars.length < 2) return [];
  return f.vars.map(v => ({ label: f.vlab === 'レベル' ? `レベル${v[2]}` : ROT[v[2]] || v[2], el: elById(v[0]), locked: isLocked(v[0]), lv: [v[2]] }));
}
const diffLabel = e => { const f = famById(e.id), c = choices(f).find(x => x.lv.includes(famVar(e)[2])); return c ? c.label : ''; };
const famVar = e => famById(e.id).vars.find(v => v[0] === e.id);
function restoreSlots() {
  // 前回の構成。種類ごとに 1 つだけ残す
  const seen = new Set();
  slots = Array(PROGRAM_SIZE).fill(null);
  (save.lastProgram || []).slice(0, PROGRAM_SIZE).forEach((id, i) => { const e = id && elById(id); if (!e || !e.sp || isLocked(id) || seen.has(e.type)) return; seen.add(e.type); slots[i] = id; });
}
function setPick(id) {
  const e = elById(id); if (!e || !e.sp) return;
  if (isLocked(id)) { A.play('miss'); toast(`${e.name} は <b>${condText(lockOf(id))}</b>`, 2400); return; }
  const j = typeAt(e.type), old = j >= 0 ? elById(slots[j]) : null;
  if (old && old.id === id) return;
  if (j >= 0) slots[j] = id; else { const i = slots.indexOf(null); if (i < 0) return; slots[i] = id; }
  A.play('click');
  // 選んだら、まだ空いている次の種類を開く（難しさを変えただけなら開いたまま）
  if (!old || famById(old.id) !== famById(id)) { const nx = SP_TYPES.find(t => typeAt(t) < 0); openType = nx || null; }
  renderBuilder();
  CR.onAdd(e, old ? { replaced: old } : undefined);
}
// 体力バーの下のひとこと。60・40・20 を切るごとに成功率が下がる
function zoneHint() {
  const pc = f => Math.round((1 - f) * 100);
  return `体力を <b class="z1">40</b>・<b class="z2">60</b>・<b class="z3">80</b> より多く使うと、そのあとの技の成功率が下がる（${D.STAMINA_ZONES.slice(1).map(x => `−${pc(x.f)}%`).join('・')}）`;
}
// 技を選ぶ基準になる 3 つの数字
const stLine = e => `<span>基礎点 <b>${e.bv.toFixed(2)}</b></span><span>成功率 <b>${Math.round(e.rate * 100)}</b>%</span><span>体力 <b>${e.stamina}</b></span>`;
function optCard(f) {
  const cur = slots.map(elById).find(x => x && famById(x.id) === f);
  const ch = choices(f), allLock = famVars(f).every(e => isLocked(e.id));
  const base = cur || ([...ch].reverse().find(c => !c.locked) || {}).el || famVars(f).find(e => !isLocked(e.id)) || famVars(f)[0];
  const c = mk('div', 'opt' + (cur ? ' on' : '') + (allLock ? ' locked' : '') + (f.sp ? '' : ' nosp'),
    `<div class="otop"><b>${f.label}</b>${f.sp ? '' : '<span class="spng" title="ショートでは使えない">SP 外</span>'}<button class="q" type="button" aria-label="${f.label}をくわしく見る">?</button></div>
     ${allLock ? `<p class="ecnd">${condText(lockOf(famVars(f)[0].id))}で使える</p>`
      : ch.length ? `<div class="dsel">${ch.map(x => `<button type="button" data-id="${x.el.id}" class="${cur && cur.id === x.el.id ? 'on' : ''}${x.locked ? ' lk' : ''}" title="${x.locked ? condText(lockOf(x.el.id)) + 'で使える' : x.el.name}">${x.label}</button>`).join('')}</div>`
      : `<p class="odesc">${f.desc}</p>`}
     ${allLock ? '' : `<p class="ost">${stLine(cur || base)}</p>`}`);
  const st = c.querySelector('.ost');
  c.querySelectorAll('.dsel button').forEach(b => { b.onmouseenter = b.onfocus = () => { if (st) st.innerHTML = stLine(elById(b.dataset.id)); }; });
  c.onmouseleave = () => { if (st) st.innerHTML = stLine(cur || base); };
  c.querySelector('.q').onclick = ev => { ev.stopPropagation(); A.play('click'); EI.open(cur || base); };
  c.querySelectorAll('.dsel button').forEach(b => b.onclick = ev => { ev.stopPropagation(); setPick(b.dataset.id); });
  c.onclick = () => { if (allLock) { A.play('miss'); toast(`${f.label} は <b>${condText(lockOf(famVars(f)[0].id))}</b>`, 2400); return; } setPick(base.id); };
  c.tabIndex = 0; c.setAttribute('role', 'button');
  c.onkeydown = ev => { if (ev.target === c && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); c.onclick(); } };
  return c;
}
function renderPick() {
  const box = $('#tp-list'); box.innerHTML = '';
  const jd = spJudge(slots.filter(Boolean).map(elById));
  // 並びは演技の順番（slots の並び）。空いている枠には、まだ選んでいない種類を順に当てる
  const emptyTypes = SP_SLOTS.map(x => x.type).filter(t => typeAt(t) < 0);
  const order = slots.map((id, i) => ({ i, s: SP_SLOTS.find(x => x.type === (id ? elById(id).type : emptyTypes.shift())) })).filter(o => o.s);
  order.forEach(({ i: pos, s }) => {
    const t = s.type, i = typeAt(t), e = i >= 0 ? elById(slots[i]) : null, ng = e && !famById(e.id).sp, open = openType === t;
    const row = mk('div', 'tp' + (e ? ' full' : '') + (ng ? ' bad' : '') + (open ? ' open' : '') + (drag && drag.on && drag.to === pos ? ' drag' : ''));
    row.dataset.pos = pos; row.prepend(mk('span', 'tpno', String(pos + 1)));
    row.style.setProperty('--c', tmeta(t).color);
    const head = mk('button', 'tph', `<span class="tpn">${tmeta(t).label}</span>
      ${e ? `<span class="tpe">${e.name.replace(/（.*$/, '')}${diffLabel(e) ? `<small>${diffLabel(e)}</small>` : ''}${ng ? '<span class="spng">SP 外</span>' : ''}</span>` : '<span class="tpe empty">＋ 選ぶ</span>'}
      <i class="tpa">${open ? '閉じる' : e ? '変える' : ''}</i>`);
    head.type = 'button';
    head.onclick = () => { if (dragEnded()) return; A.play('click'); openType = open ? null : t; renderPick(); };
    dragSource(row, pos);
    row.append(head);
    if (open) {
      row.append(mk('p', 'tpr', `ショートでは ${s.rule}`));
      const g = mk('div', 'opts');
      FAMILIES.filter(f => f.type === t && f.sp).forEach(f => g.append(optCard(f)));
      row.append(g);
    }
    box.append(row);
  });
  void jd;
  const l = slots.filter(Boolean).map(elById), bv = l.reduce((a, e) => a + e.bv, 0), used = l.reduce((a, e) => a + e.stamina, 0), left = 100 - used;
  $('#b-est').innerHTML = `<span class="bsum">基礎点の合計 <b>${bv.toFixed(1)}</b></span><span class="bsum">使う体力 <b class="${used > 80 ? 'low' : ''}">${used}</b> / 100</span>
    <i class="bbar zu"><i style="width:${Math.min(100, used)}%;background-size:${10000 / Math.max(used, 1)}% 100%"></i><u style="left:40%">40</u><u style="left:60%">60</u><u style="left:80%">80</u></i>
    <small>${zoneHint(left, l.length)}</small>`;
}
function renderOrder() {
  const box = $('#od-list'); box.innerHTML = '';
  slots.forEach((id, i) => {
    const e = elById(id), ng = !famById(id).sp;
    const r = mk('div', 'od' + (ng ? ' bad' : ''), `<span class="odn">${i + 1}</span><span class="odt">${tmeta(e.type).label}</span><span class="ode">${e.name.replace(/（.*$/, '')}${diffLabel(e) ? `<small>${diffLabel(e)}</small>` : ''}${ng ? '<span class="spng">SP 外</span>' : ''}</span>
      <span class="odm"><button type="button" aria-label="前へ" ${i === 0 ? 'disabled' : ''}>↑</button><button type="button" aria-label="後ろへ" ${i === slots.length - 1 ? 'disabled' : ''}>↓</button></span>`);
    r.style.setProperty('--c', tmeta(e.type).color);
    const [up, dn] = r.querySelectorAll('.odm button');
    up.onclick = () => moveSlot(i, i - 1); dn.onclick = () => moveSlot(i, i + 1);
    box.append(r);
  });
  const ev = CR.evaluate(slots.map(elById));
  $('#b-est').innerHTML = `技の点（技術点）の目安：だいたい <b>${Math.round(ev.exp)}</b> 点` + (ev.rawLeft < 15 ? '<small>後半は体力が足りなくなりそう。重い技を前に置こう</small>' : '<small>順番は自由。疲れる前に難しい技を置くのが定石</small>');
}
// ---- 構成の枠をドラッグで並べ替える（マウスは押して動かす、タッチは長押ししてから動かす）----
let drag = null, dragEndAt = 0;
const dragEnded = () => Date.now() - dragEndAt < 250;   // 並べ替えた直後のクリックで欄が開かないように
function dragSource(row, pos) {
  row.addEventListener('pointerdown', ev => {
    if (ev.button > 0 || ev.target.closest('.opts')) return;
    drag = { on: false, from: pos, to: pos, x: ev.clientX, y: ev.clientY, touch: ev.pointerType !== 'mouse' };
    if (drag.touch) drag.timer = setTimeout(() => { if (drag && !drag.on) startDrag(); }, 350);
  });
}
function startDrag() { drag.on = true; openType = null; A.play('select'); navigator.vibrate?.(15); renderPick(); document.body.classList.add('dragging'); }
window.addEventListener('pointermove', ev => {
  if (!drag) return;
  const dx = ev.clientX - drag.x, dy = ev.clientY - drag.y, far = Math.hypot(dx, dy) > 8;
  if (!drag.on) { if (far) { if (drag.touch) { clearTimeout(drag.timer); drag = null; } else startDrag(); } return; }
  const el = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('#tp-list .tp');
  const to = el ? Number(el.dataset.pos) : drag.to;
  if (to !== drag.to && !Number.isNaN(to)) { const [x] = slots.splice(drag.to, 1); slots.splice(to, 0, x); drag.to = to; A.play('move'); renderPick(); }
});
const endDrag = () => { if (!drag) return; clearTimeout(drag.timer); const was = drag.on; drag = null; document.body.classList.remove('dragging'); if (was) { dragEndAt = Date.now(); renderBuilder(); } };
window.addEventListener('pointerup', endDrag); window.addEventListener('pointercancel', endDrag);
window.addEventListener('touchmove', ev => { if (drag?.on) ev.preventDefault(); }, { passive: false });   // 並べ替え中は画面をスクロールさせない
function moveSlot(i, j) { if (j < 0 || j >= slots.length) return; [slots[i], slots[j]] = [slots[j], slots[i]]; A.play('move'); renderBuilder(); }
function renderBuilder() {
  const n = slots.filter(Boolean).length, all = n >= PROGRAM_SIZE;
  bStep = 'pick';   // 「演技の順番」のページはなくした（順番は枠をドラッグ・長押しで入れ替え）
  $('#tp-list').hidden = false; $('#od-list').hidden = true; $('#b-est').hidden = false; $('#btn-back-pick').hidden = true;
  $('#b-title').innerHTML = 'あなたのショート <small>7 種類から 1 つずつ選ぶ・順番はドラッグ（長押し）で入れ替え</small>';
  $('#btn-auto-order').hidden = !all;
  const nb = $('#btn-next');
  nb.disabled = !all; nb.textContent = all ? '演技スタート' : `あと ${PROGRAM_SIZE - n} 種類`; renderPick();
  save.lastProgram = slots.slice(); persist();
}
// 古い呼び名（コーチからの呼び出し）
const renderSlots = renderBuilder, buildCards = () => {};
function addEl(id) { setPick(id); }
// おすすめの順番: 失敗しやすい技（体力を使う技）を前に
function autoOrder() {
  slots = slots.slice().sort((a, b) => { const x = elById(a), y = elById(b); return (x.rate - y.rate) || (y.stamina - x.stamina); });
  A.play('move'); renderBuilder();
  CR.say('難しい技を前に寄せたで。体力があるうちに大きい技、最後は軽い技で締める並びや。', { voice: true });
}
function autoFill(quiet = false) {
  const best = CR.build(ev => ev.exp - Math.max(0, 20 - ev.rawLeft) * 0.6);
  slots = best.map(e => e.id); while (slots.length < PROGRAM_SIZE) slots.push(null);
  openType = null; A.play('move'); renderBuilder();
  if (!quiet) CR.say('おまかせで選んだで。7 種類を 1 つずつ、点が伸びるように選んである。順番は枠をドラッグ（長押し）で入れ替えられる。よければ「演技スタート」や。');
}
const goPerform = () => { program = slots.map(elById); startPerformance(); };
$('#btn-next').onclick = () => {
  A.play('click');
  if (!slots.every(Boolean)) return;
  // ショートの決まりに合わない構成なら、コーチが止める（「このまま滑る」を選んだ構成はそのまま）
  if (ackKey === slots.join() || CR.beforeStart(goPerform)) goPerform();
};
$('#btn-back-pick').onclick = () => { A.play('click'); bStep = 'pick'; renderBuilder(); };
$('#btn-auto-order').onclick = () => autoOrder();
$('#btn-b-watch').onclick = () => { A.play('click'); startWatch(); };
function openBuilder() { restoreSlots(); bStep = 'pick'; openType = SP_TYPES.find(t => typeAt(t) < 0) || null; renderBuilder(); renderStats(); renderNoteChip(); goto('builder'); setTimeout(() => CR.open(), 450); }

/* ---- 作戦室のコーチ ---- */
const stamFactor = D.staminaFactor;
const CR = createCoachRoom({
  $, size: PROGRAM_SIZE, els: () => ELEMENTS, slots: () => slots, elById, isLocked, stamFactor, spJudge,
  ack: () => { ackKey = slots.join(); },
  setSlots: ids => { slots = Array(PROGRAM_SIZE).fill(null); ids.slice(0, PROGRAM_SIZE).forEach((id, i) => { slots[i] = id || null; }); A.play('move'); renderSlots(); buildCards(); },
  add: id => addEl(id),
  speak: t => speak(t, 'coach'), talk: sec => S.call('coachTalk', sec), point: sec => S.call('coachPoint', sec),
  askAI: (q, ctx) => AI?.askQuestion ? AI.askQuestion(q, ctx) : null,
  learn: id => notesBook().learn(id), hasNote: id => notesBook().has(id), noteFor, openNotes,
  watchPoints: el => { try { return G.watchPoints?.(el) || []; } catch (e) { return []; } },
});
$('#rb-coach .rb-asks').onclick = e => { const b = e.target.closest('button'); if (!b) return; A.play('click'); ({ next: CR.next, rec: CR.rec, tips: CR.tips, check: CR.check, watch: CR.watch, notes: openNotes })[b.dataset.c]?.(); };
$('#rb-ask').onsubmit = e => { e.preventDefault(); const q = $('#rb-q').value; $('#rb-q').value = ''; A.play('click'); CR.ask(q); };
/* ---- パーソナルレッスン（画面・ボタンは ui/lesson.js が足す）---- */
const LS = createLesson({ $, S, A, goto, els: ELEMENTS, families: D.FAMILIES, info: el => EI.open(el), notes: notesBook, speak: t => speak(t, 'coach'), askAI: (q, ctx) => AI?.askQuestion ? AI.askQuestion(q, ctx) : null });
/* ---- 技のくわしい説明（ポップアップ）。左の窓にお手本のペアを映す ---- */
const EI = createElInfo({
  els: ELEMENTS, families: D.FAMILIES, noteFor, isLocked, lockText: id => condText(lockOf(id)), S, A,
  learn: t => notesBook().learn(t),
  // 作戦室から開いたときは、背後の 3D を練習リンクに切り替え、閉じたら作戦室に戻す
  enter: () => {
    if (current === 'builder') { S.setMode('lesson'); S.setPair('cpu'); S.setCamera('broadcast'); S.pause(false); }
    S.call('lessonView', 'demo'); S.setCamera('broadcast');
  },
  leave: () => {
    if (current === 'builder') { S.setPair('player'); S.setMode('room'); roomSync(); $('#rb-q')?.blur(); }
    else if (current === 'lesson') S.call('lessonView', 'talk');
  },
  onAsk: el => { if (current === 'builder') CR.explain(el); else LS.startElement(el); },
  onLesson: el => { LS.open(el); },
});
// 3D のホワイトボードとコーチの頭の位置に、HTML を合わせる
let roomRaf = 0;
// 吹き出しやボードの位置はコーチの頭に合わせるが、カメラの揺れで動かないよう、
// 画面に入ってカメラが落ち着くまで（約 1.5 秒）と、ウィンドウの大きさが変わったときだけ合わせる
function roomSync(dur = 1500) {
  cancelAnimationFrame(roomRaf);
  const el = $('#s-builder'), t0 = performance.now();
  const tick = () => {
    if (current !== 'builder') return;
    const L = S.call('roomLayout');
    if (L) {
      el.style.setProperty('--bx', L.board.x + 'px'); el.style.setProperty('--by', L.board.y + 'px');
      el.style.setProperty('--bw', L.board.w + 'px'); el.style.setProperty('--bh', L.board.h + 'px');
      if (L.head) { el.style.setProperty('--hx', Math.round(L.head.x) + 'px'); el.style.setProperty('--hy', Math.round(L.head.y) + 'px'); }
    }
    if (performance.now() - t0 < dur) roomRaf = requestAnimationFrame(tick);
  };
  tick();
}
addEventListener('resize', () => { if (current === 'builder') roomSync(400); });

/* ============================ 実況・解説の共通部品 ============================ */
const WP_FALLBACK = {
  jump: ['回転は足りているか（着氷までに回り切れているか）', '着氷のあとの流れ（スピードが残っているか）', '2人のそろい（同時に跳べているか）'],
  throw: ['投げの高さと距離', '着氷の形（片足でしっかり降りられたか）', '投げたあとの2人の位置関係'],
  twist: ['空中の回転数と高さ', '受け止めの安定', '投げ上げのタイミング'],
  lift: ['持ち上げの高さと姿勢の安定', '回転のなめらかさ', '降ろすときの静かさ'],
  spin: ['回転の軸がぶれないか', '2人の回転がそろっているか', '速さと姿勢の変化'],
  deathspiral: ['パートナーの体の低さと形', '軸になる人の安定', '回転のなめらかさ'],
  step: ['足さばきの細かさ', '2人の動きのそろい', '氷に残るスピード'],
};
const shortSent = (t, n = 40) => { t = String(t || '').split(/(?<=[。！？!?])/)[0].trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t; };
const wpFor = el => { try { const r = G.watchPoints?.(el); if (Array.isArray(r) && r.length) return r; } catch (e) {} return WP_FALLBACK[el.type] || ['着氷の安定', '2人のそろい']; };
// 見どころの言葉は作戦室・演技中・見直しで同じにする（観戦ノートの see を使う）
const seeFor = el => noteFor(el.type)?.see || wpFor(el)[0];
const explainRowFor = (row, el, r) => {
  try { const t = G.explainRow?.(row, el, r); if (t) return t; } catch (e) {}
  const goe = row.goe;
  return `基礎点は ${fmt(row.bv)}（技の難しさ）。` + (r.fall ? '転倒したので出来栄えは大きく減点（-5）。' : goe > 0 ? `出来栄え +${goe} で加点。` : goe < 0 ? `出来栄え ${goe} で減点。` : '出来栄えは標準。') + ` 合計 ${fmt(row.total)} 点。`;
};
const HOW = (() => { const h = pickD('HOW_TO_WATCH'); return Array.isArray(h) && h.length ? h : [
  '技の「回転と着氷」を見る：基礎点は技の難しさ、出来栄えは着氷の安定で決まる',
  '2人の「そろい」を見る：ペアは動きとタイミングがそろっているほど高く評価される',
  '「転倒」と「そのあとの流れ」を見る：転倒は大きな減点。立て直しのスピードも見どころ'];
})();
const liveCache = {};
function preloadLive(prog) {
  Object.keys(liveCache).forEach(k => delete liveCache[k]);
  const ids = prog.map(e => e.id);
  try { const m = AI?.liveLinesNow?.(ids); if (m && typeof m === 'object') Object.assign(liveCache, m); } catch (e) {}
  try { AI?.liveLines?.(ids).then(m => { if (m && typeof m === 'object') Object.assign(liveCache, m); }).catch(() => {}); } catch (e) {}
}
function liveText(el, r, ctx) {
  let cat = r.fall ? 'fall' : r.goe >= 2 ? 'perfect' : r.success ? 'good' : 'wobble'; try { cat = G.liveKind?.(r) || cat; } catch (e) {}
  const L = AI?.runtime?.local ? null : liveCache[el.id]?.[cat];   // A がこの PC で動いているときは前もって作った行を使わない
  if (Array.isArray(L) && L.length) return shortSent(L[((ctx && ctx.index) || 0) % L.length], 34);
  try { const t = G.liveCall?.(el, r, ctx); if (t) return shortSent(t, 34); } catch (e) {}
  return r.fall ? `${el.name}、転倒！ここは痛い減点です。` : r.goe >= 2 ? `${el.name}、見事に決めました！出来栄えも素晴らしい！` : r.success ? `${el.name}、着氷！` : `${el.name}、なんとかこらえました…`;
}
// 学習した A がこの PC で動いていれば、結果が決まった時点で実況を頼み、着氷で出す（間に合わなければルールの実況）
// 着氷の音：本物の会場のように、きれいに決まれば拍手、転倒なら客席の「あっ」
function landSound(r) {
  A.play(r.fall ? 'fall' : 'land');
  if (r.fall) setTimeout(() => A.play('gasp', 0.8), 120);
  else if (r.success && (r.goe ?? 0) >= 2) setTimeout(() => A.play('applause', 0.7), 250);
  else if (r.success) setTimeout(() => A.play('applause', 0.35), 250);
}
// 実況は、技の結果が決まった時点（着氷の約 1.5 秒前）に文と声を用意し、着氷で字幕と声を同時に出す
// 文：この PC で A が動いていれば A がその場で作る（間に合わなければルールの実況）。声：VOICEVOX があれば前もって作る
const cleanA = (t, ctx) => {
  let a = t ? String(t).trim() : '';
  if (a && ctx.index < ctx.total - 1) a = a.replace(/^最後の要素[、,]\s*/, '');   // A は途中の技でも「最後の要素」と言いがち
  if (a && !/[。！？!?]$/.test(a)) { const k = Math.max(a.lastIndexOf('。'), a.lastIndexOf('！'), a.lastIndexOf('？')); if (k > 0) a = a.slice(0, k + 1); }   // 途中で切れた文は落とす
  return a.length > 60 ? a.slice(0, 59) + '…' : a;
};
function liveStart(el, r, ctx) {
  const rule = liveText(el, r, ctx);
  const aP = (AI?.runtime?.local && AI.liveA) ? AI.liveA(el, r, ctx).catch(() => null) : Promise.resolve(null);
  return (async () => {
    const text = cleanA(await Promise.race([aP, sleep(2600).then(() => null)]), ctx) || rule;
    return { text, voice: prepVoice(text, 'live') };
  })();
}
let liveSeq = 0;
async function liveShow(capId, p, el, r, ctx, alive) {
  const seq = ++liveSeq;
  const x = await Promise.race([p, sleep(1500).then(() => null)]);
  if (seq !== liveSeq || !alive()) return;
  const text = x?.text || liveText(el, r, ctx);
  caption(capId, text, false);
  const url = x?.voice ? await Promise.race([x.voice, sleep(2000).then(() => null)]) : null;
  if (seq !== liveSeq || !alive()) return;
  if (url) playVoiceUrl(url); else speak(text);
}
let voiceOn = !save.voiceOff;   // 声は最初からオン（自分で切ったときだけオフ。古い save.voice は見ない）
const voiceBtn = $('#btn-voice');
const renderVoice = () => { voiceBtn.textContent = '声 ' + (voiceOn ? 'ON' : 'OFF'); voiceBtn.classList.toggle('on', voiceOn); };
renderVoice();
voiceBtn.onclick = () => { voiceOn = !voiceOn; save.voiceOff = !voiceOn; persist(); renderVoice(); if (voiceOn) speak('実況の声、オンです'); else stopVoice(); };
// 声は男性。実況とコーチで声を分ける（Mac: Reed・Eddy・Rocko、Windows: Ichiro・Keita）。無ければ日本語の声を低めにする
const MALE = { live: ['Reed', 'Eddy', 'Otoya', 'Hattori', 'Ichiro', 'Keita', 'Rocko'], coach: ['Rocko', 'Eddy', 'Otoya', 'Hattori', 'Keita', 'Ichiro', 'Reed'] };
const voiceFor = who => {
  const vs = speechSynthesis.getVoices().filter(x => /^ja/i.test(x.lang));
  for (const n of MALE[who] || MALE.live) { const v = vs.find(x => x.name.includes(n)); if (v) return { v, male: true }; }
  return { v: vs[0] || null, male: false };
};
try { speechSynthesis.getVoices(); speechSynthesis.onvoiceschanged = () => speechSynthesis.getVoices(); } catch (e) {}
// VOICEVOX につながっていないときは、タイトルにひとこと出す（メンバーの PC で声が低いままになるのを防ぐ）
setTimeout(() => { const n = $('#vv-note'); if (n) n.hidden = !!AI?.runtime?.voicevox; }, 3000);
// コーチは長い説明を全部読まない：最初の 1〜2 文（60 字まで）だけ
const shortSpeech = t => { const ss = String(t).split(/(?<=[。！？!?\n])/).map(x => x.trim()).filter(Boolean); let o = ''; for (const x of ss) { if (o && (o + x).length > 60) break; o += x; } return o || String(t).slice(0, 60); };
// VOICEVOX がこの PC で動いていれば、その声で読む（実況：玄野武宏、コーチ：白上虎太郎）。なければブラウザの声
var vvAudio = null, vvTok = 0;
function stopVoice() { vvTok++; try { vvAudio?.pause(); } catch (e) {} vvAudio = null; try { speechSynthesis.cancel(); } catch (e) {} }
async function speakVV(text, who) {
  const tk = ++vvTok;
  try { vvAudio?.pause(); } catch (e) {} vvAudio = null;
  try {
    const r = await fetch('/api/tts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, who }), signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error('tts ' + r.status);
    const url = URL.createObjectURL(await r.blob());
    if (tk !== vvTok) { URL.revokeObjectURL(url); return true; }
    const a = new Audio(url); a.volume = muted ? 0 : 1; a.onended = () => URL.revokeObjectURL(url);
    vvAudio = a; await a.play(); return true;
  } catch (e) { return tk !== vvTok; }
}
// 声を前もって作る（VOICEVOX がなければ null）
function prepVoice(text, who) {
  if (!voiceOn || navigator.webdriver || !AI?.runtime?.voicevox) return null;
  return fetch('/api/tts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, who }), signal: AbortSignal.timeout(8000) })
    .then(r => r.ok ? r.blob() : null).then(b => b ? URL.createObjectURL(b) : null).catch(() => null);
}
function playVoiceUrl(url) {
  if (!voiceOn) return;
  vvTok++; try { vvAudio?.pause(); } catch (e) {} try { speechSynthesis.cancel(); } catch (e) {}
  const a = new Audio(url); a.volume = muted ? 0 : 1; vvAudio = a; a.play().catch(() => {});
}
function speak(t, who = 'live') {
  if (!voiceOn || navigator.webdriver) return;   // 自動テストでは読み上げない
  const text = who === 'coach' ? shortSpeech(t) : String(t);
  if (AI?.runtime?.voicevox) { try { speechSynthesis.cancel(); } catch (e) {} speakVV(text, who).then(ok => { if (!ok) speakBrowser(text, who); }); return; }
  speakBrowser(text, who);
}
function speakBrowser(text, who) {
  if (!('speechSynthesis' in window)) return;
  try {
    speechSynthesis.cancel(); if (speechSynthesis.paused) speechSynthesis.resume();
    const u = new SpeechSynthesisUtterance(text); u.lang = 'ja-JP';
    const { v, male } = voiceFor(who); if (v) u.voice = v;
    u.rate = who === 'coach' ? 1.05 : 1.15; u.pitch = male ? 1.1 : 0.9;
    speechSynthesis.speak(u);
  } catch (e) {}
}
const capTok = {};
async function caption(id, text, sp = false) {
  const box = $('#' + id), ct = $('.ct', box), tk = capTok[id] = (capTok[id] || 0) + 1;
  box.classList.add('on'); if (sp) speak(text); ct.textContent = '';
  for (let i = 1; i <= text.length; i++) { if (capTok[id] !== tk) return; ct.textContent = text.slice(0, i); await sleep(15); }
}
const hideCap = id => { capTok[id] = (capTok[id] || 0) + 1; $('#' + id).classList.remove('on'); };

/* ============================ 見る（お手本ペア + 予想） ============================ */
function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const CPU = () => {
  const cp = pickD('CPU_PAIR');
  if (cp && Array.isArray(cp.program) && cp.program.length) return { name: cp.name || 'アイス・ブルーム', ids: cp.program, results: cp.results };
  const ids = [...ELEMENTS].sort((a, b) => a.stamina - b.stamina).slice(0, PROGRAM_SIZE).map(e => e.id);
  return { name: 'アイス・ブルーム', ids };
};
let watchHits = 0;
function bucketOf(el, total) { return total < el.bv * 0.85 ? 0 : total <= el.bv * 1.05 ? 1 : 2; }

// from: その技から見る（上の技のチップで好きな技へ飛べる）
async function startWatch(from = 0) {
  const id = ++runId; stopVoice();
  const cp = CPU(), prog = cp.ids.map(elById).filter(Boolean);
  const rng = mulberry(2026), grades = ['perfect', 'good', 'great', 'good', 'miss', 'great', 'perfect'];
  let st = 100;
  const res = prog.map((el, i) => {
    let r = Array.isArray(cp.results) ? cp.results[i] : null;
    if (r && typeof r.goe === 'number') { const gs = Math.round(el.bv * r.goe * 10) / 100; r = { ...r, bv: el.bv, goeScore: gs, total: Math.round((el.bv + gs) * 100) / 100, staminaAfter: Math.max(0, st - el.stamina) }; }
    else r = G.resolveElement(el, { grade: grades[i % grades.length], stamina: st, rng });
    st = clamp(r.staminaAfter ?? st - el.stamina, 0, 100); return r;
  });
  goto('watch'); S.setPair('cpu'); S.setCamera('broadcast'); S.setTimeScale(1); S.pause(false); S.reset();
  $('#wsum').hidden = true; $('#predict').hidden = true; $('#pres').innerHTML = ''; $('#w-banner').classList.remove('on');
  $('#w-pair').textContent = cp.name; $('#w-prog').textContent = `0 / ${prog.length}`; $('#w-hit').textContent = '0';
  $('#btn-skip').hidden = false; $('#btn-skip').onclick = () => { runId++; endWatchAudio(); openBuilder(); };
  watchHits = 0; const picks = []; preloadLive(prog);
  const wch = $('#w-chips'); wch.innerHTML = '';
  prog.forEach((el, i) => { const b = mk('button', 'chip' + (i === from ? ' on' : ''), `<i>${i + 1}</i><span>${shortName(el.name)}</span>`); b.onclick = () => { A.play('click'); startWatch(i); }; wch.append(b); });
  const markChip = i => $$('.chip', wch).forEach((b, k) => b.classList.toggle('on', k === i));
  A.startBGM(); A.startGlide();
  wPaused = false;
  if (from === 0) { caption('cap-w', 'まずは見てみよう。技のあとに 1 問だけ聞きます。上の技を押すと、その技に飛べます', true); await wsleep(2200); }
  for (let i = from; i < prog.length; i++) {
    if (id !== runId) return;
    markChip(i);
    const el = prog[i], r = res[i];
    $('#w-prog').textContent = `${i + 1} / ${prog.length}`;
    $('#w-type').textContent = `ELEMENT ${i + 1} / ${tmeta(el.type).label}`; $('#w-name').textContent = el.name; $('#w-desc').innerHTML = chipsFor(el, false);
    $('#w-banner').classList.add('on');
    // 先に「見るところ」を 1 つだけ教える（予想は演技を見たあと）
    const wp0 = seeFor(el);
    caption('cap-w', 'ここを見よう：' + wp0, true); notesBook().learn(el.type);
    await S.glide(1.2); if (id !== runId) return;
    // 演技
    A.play(TYPE_SOUND[el.type] || 'jump');
    const wctx = { index: i, total: prog.length, stamina: st, combo: 0 }, wlive = liveStart(el, r, wctx);
    const anim = S.playElement(el.type, { success: r.success, fall: r.fall, seed: 1000 + i });
    let landed = false; const land = () => { if (landed) return; landed = true; landSound(r); liveShow('cap-w', wlive, el, r, wctx, () => id === runId); };
    const early = (el.type === 'spin' || el.type === 'step') ? 0 : 1500; if (early) setTimeout(() => { if (id === runId) land(); }, early);
    await (anim || sleep(2300)); if (id !== runId) return; land();
    await wsleep(900); if (id !== runId) return;
    // 見たあとに聞く：最初の 3 つは「どう見えた？」、4 つ目からは「何点くらい？」
    const goe = typeof r.goe === 'number' ? r.goe : (r.total - el.bv) / (el.bv * 0.1);
    const looked = r.fall || goe < 0 ? 0 : goe >= 2 ? 2 : 1;
    const pointsMode = i >= 3;
    const labels = pointsMode
      ? [`${fmt(el.bv)} 点より下`, `だいたい ${fmt(el.bv)} 点`, `${fmt(el.bv)} 点より上`]
      : ['ミスがあった', 'ふつう', 'すごい！'];
    const subs = pointsMode
      ? ['ミスで減点', '基礎点そのまま', 'よくて加点']
      : ['転んだ・着氷が乱れた', '大きな乱れはない', '流れ・高さ・そろい'];
    $('#pq-t').textContent = pointsMode ? `基礎点は ${fmt(el.bv)} 点。今のは何点くらい？` : `今の${el.name}、どう見えた？`;
    $('#pq-s').textContent = pointsMode ? 'よければ足され、ミスなら引かれる' : '見たままで OK';
    $('#p-hint').textContent = 'ここを見た？ ' + wp0; notesBook().learn(el.type);
    const choice = await new Promise(resv => {
      const box = $('#pbtns'); box.innerHTML = '';
      labels.forEach((l, k) => { const b = mk('button', 'pb', `<b>${l}</b><small>${subs[k]}</small>`); b.onclick = () => { A.play('click'); resv(k); }; box.append(b); });
      $('#predict').hidden = false; watchKey = k => resv(k);
    });
    watchKey = null; if (id !== runId) return;
    $('#predict').hidden = true;
    const ok = choice === looked; picks.push({ el, r, choice, ok }); if (ok) { watchHits++; $('#w-hit').textContent = watchHits; }
    const why = r.fall ? '転倒は大きく減点（出来栄え −5 と減点 −1）'
      : goe >= 2 ? `加点：「${wp0}」を審判が評価`
      : goe < 0 ? '減点：着氷や姿勢が乱れた'
      : '大きな乱れなし → ほぼ基礎点どおり';
    const pr = mk('div', 'pr ' + (ok ? 'ok' : 'ng'), `<b>${ok ? '正解！' : '審判はこう見た'}</b><span>${fmt(r.total)} 点（出来栄え ${goe > 0 ? '+' : ''}${Math.round(goe)}）</span><small>${why}</small>`);
    $('#pres').innerHTML = ''; $('#pres').append(pr);
    A.playL(ok ? 'perfect' : 'good');
    await wsleep(2800); if (id !== runId) return;
    $('#pres').innerHTML = ''; $('#w-banner').classList.remove('on');
  }
  endWatchAudio(); hideCap('cap-w'); $('#btn-skip').hidden = true;
  A.play('fanfare');
  const sum = $('#wsum'); sum.hidden = false;
  sum.innerHTML = `<small class="kicker">見る目の結果</small><h2><b class="big">${watchHits}</b> / ${prog.length}</h2>
    <div class="plist">${picks.map((p, i) => `<div class="pi ${p.ok ? 'ok' : 'ng'}"><i>${p.ok ? '○' : '×'}</i><span>${i + 1}. ${p.el.name}</span><b>${fmt(p.r.total)}</b></div>`).join('')}</div>
    <div class="row"><button class="btn" id="w-play">遊ぶ</button><button class="btn ghost" id="w-again">もう一度見る</button></div>`;
  $('#w-play').onclick = () => { A.play('click'); S.pause(false); openBuilder(); };
  $('#w-again').onclick = () => { A.play('click'); startWatch(); };
}
let watchKey = null, wPaused = false;
async function wsleep(ms) { let left = ms; while (left > 0) { await sleep(50); if (!wPaused) left -= 50; } }
const chipsFor = (el, rate = true) => `<span class="bchip">基礎点 ${el.bv.toFixed(2)}</span>` + (rate ? `<span class="bchip">成功率 ${Math.round(el.rate * 100)}%</span><span class="bchip">体力 -${el.stamina}</span>` : '');
function pIcon(isPaused) {
  const e = $('#pauseicon'); e.className = 'pauseicon'; void e.offsetWidth;
  e.innerHTML = isPaused ? '<b><u class="pbars"></u></b><small>タップで再開</small>' : '<b><u class="ptri"></u></b>';
  e.classList.add(isPaused ? 'hold' : 'fade');
}
function watchTogglePause() {
  if (current !== 'watch' || !$('#wsum').hidden) return;
  wPaused = !wPaused; S.pause(wPaused); A.mute(wPaused || muted); pIcon(wPaused);
  try { wPaused ? speechSynthesis.pause() : speechSynthesis.resume(); } catch (e) {}
}
$('#s-watch').addEventListener('pointerdown', e => { if (e.target.closest('button,.predict,.wsum')) return; watchTogglePause(); });
function endWatchAudio() { if (wPaused) { wPaused = false; S.pause(false); A.mute(muted); $('#pauseicon').className = 'pauseicon'; } A.stopBGM(); A.stopGlide(); $('#btn-skip').hidden = true; $('#predict').hidden = true; }

/* ============================ 遊ぶ（実演） ============================ */
let runId = 0, paused = false, pausedTotal = 0, pauseStart = 0, tapHandler = null;
const gnow = () => rnow() - pausedTotal - (paused ? rnow() - pauseStart : 0);
const waitResume = async () => { while (paused) await sleep(60); };
const TYPE_SOUND = { jump: 'jump', throw: 'jump', twist: 'jump', lift: 'jump', spin: 'spin', deathspiral: 'spin', step: 'move' };

addEventListener('keydown', e => { if (e.shiftKey && (e.key === 'S' || e.key === 's') && current === 'perform') { e.preventDefault(); skipToBow(); } });
function onTap() { if (current !== 'perform' || paused) return; tapHandler?.(gnow()); }
$('#s-perform').addEventListener('pointerdown', e => { if (e.target.closest('button')) return; onTap(); });
const BACK = { kc: () => $('#kc-next').click(), reveal: () => endReveal(), camera: () => goto('title'), role: () => goto('title'), builder: () => goto('title'), result: () => goto('builder'), replay: () => showResult(), watch: () => $('#btn-skip').click() };
addEventListener('keydown', e => {
  if (e.target.matches?.('input,select,textarea')) { if (e.code === 'Escape') e.target.blur(); return; }
  if (current === 'perform') {
    if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); if (!e.repeat) onTap(); }
    else if (e.code === 'Escape' || e.code === 'KeyP') { setPause(!paused); }
    return;
  }
  if (current === 'watch' && watchKey && ['Digit1', 'Digit2', 'Digit3'].includes(e.code)) { watchKey(+e.code.slice(-1) - 1); return; }
  if (current === 'replay' && e.code === 'Space') { e.preventDefault(); $('#rp-play').click(); return; }
  if (e.code === 'Escape') { BACK[current]?.(); }
});
let resuming = false;
function forceResume() { if (!paused) return; pausedTotal += rnow() - pauseStart; paused = false; resuming = false; $('#pause').hidden = true; A.mute(muted); S.pause(false); try { speechSynthesis.resume(); } catch (e) {} }
async function resumeCountdown() {
  if (resuming) return; resuming = true; $('#pause').hidden = true;
  const big = $('#bigcount');
  for (const n of ['3', '2', '1']) { if (!resuming) return; big.textContent = n; big.classList.remove('go'); void big.offsetWidth; big.classList.add('go'); A.play('tick'); await sleep(650); }
  if (resuming) forceResume();
}
function setPause(p) {
  if (current !== 'perform') return;
  if (p) { if (paused) return; paused = true; pauseStart = rnow(); A.mute(true); S.pause(true); $('#pause').hidden = false; try { speechSynthesis.pause(); } catch (e) {} }
  else if (paused) resumeCountdown();
}
$('#btn-pause').onclick = () => setPause(true);
$('#btn-resume').onclick = () => setPause(false);
$('#s-perform').addEventListener('touchstart', e => { if (e.touches.length >= 2) setPause(true); }, { passive: true });
$('#btn-quit').onclick = () => { if (!confirm('演技をやめてタイトルへ戻りますか？')) return; forceResume(); runId++; A.stopBGM(); A.stopGlide(); hideCap('cap-p'); goto('title'); };

const GR = { perfect: 'PERFECT', great: 'GREAT', good: 'GOOD', miss: 'MISS' };
function pop(text, cls, x, y) {
  const d = mk('div', 'pop ' + cls); d.textContent = text; d.style.left = x + 'px'; d.style.top = y + 'px';
  $('#pops').append(d); setTimeout(() => d.remove(), 900);
}
function gradeSound(g) { A.playL(g === 'perfect' ? 'perfect' : g === 'miss' ? 'miss' : 'good'); }
const centerOf = el => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
function countUp(el, from, to, ms, f = fmt, done) {
  if (!ms) { el.textContent = f(to); done?.(); return; }
  const t0 = performance.now();
  const step = t => { const p = clamp((t - t0) / ms, 0, 1), e = 1 - Math.pow(1 - p, 3); el.textContent = f(from + (to - from) * e); if (p < 1) requestAnimationFrame(step); else done?.(); };
  requestAnimationFrame(step);
}
function setStamina(v) { v = clamp(Math.round(v), 0, 100); const f = $('#sta-fill'); f.style.width = v + '%'; f.style.backgroundSize = `${10000 / Math.max(v, 1)}% 100%`; f.classList.toggle('low', v < 20); $('#sta-num').textContent = v; }
function setCombo(n) { const c = $('#combo'); $('#combo-n').textContent = n; c.classList.remove('on'); if (n >= 2) { void c.offsetWidth; c.classList.add('on'); } }

let lastLog = null, lastRec = [], lastScores = null, progressed = true;

async function startPerformance() {
  const id = ++runId; stopVoice();
  paused = false; resuming = false; pausedTotal = 0; $('#pause').hidden = true;
  const log = { elements: [], beatErrorsMs: [], stops: 0 }, rec = [];
  let stamina = 100, tes = 0, combo = 0;
  $('#hud-pair').textContent = pairName; $('#hud-prog').textContent = `0 / ${program.length}`; $('#tes').textContent = '0.00';
  setStamina(100); setCombo(0); hideCap('cap-p');
  ['#banner', '#qte', '#lane'].forEach(s => $(s).classList.remove('on'));
  goto('perform'); S.setPair('player'); S.setCamera('broadcast'); S.setTimeScale(1); S.pause(false); S.reset();
  preloadLive(program);
  const big = $('#bigcount');
  for (const n of ['3', '2', '1']) {
    if (id !== runId) return;
    big.textContent = n; big.classList.remove('go'); void big.offsetWidth; big.classList.add('go'); A.play('tick'); await sleep(850);
  }
  big.textContent = 'GO!'; big.classList.remove('go'); void big.offsetWidth; big.classList.add('go');
  A.startBGM(); A.startGlide();
  const spj = D.spJudge(program);   // ショートの決まりに合わない要素は点にならない（Rule 620-1）
  for (let i = 0; i < program.length; i++) {
    if (id !== runId) return;
    const el = program[i], counts = spj.items[i]?.status === 'ok';
    $('#hud-prog').textContent = `${i + 1} / ${program.length}`;
    showBanner(el, 'NEXT'); caption('cap-p', i === 0 ? `スタート！ ${el.name}` : `次は ${el.name}`);
    await beatPhase(log, id);
    if (id !== runId) return; await waitResume();
    showBanner(el, 'ELEMENT ' + (i + 1));
    const { grade } = await qtePhase(el, stamina, id);
    if (id !== runId) return; await waitResume();
    const result = G.resolveElement(el, { grade, stamina });
    const seed = (Math.random() * 1e9) | 0;
    stamina = clamp(result.staminaAfter ?? (stamina - el.stamina), 0, 100);
    const rr = { type: el.type, el, result, seed, grade }; log.elements.push({ el, result }); rec.push(rr); notesBook().learn(el.type);
    if (result.fall) log.stops++;
    A.play(TYPE_SOUND[el.type] || 'jump'); setStamina(stamina);
    caption('cap-p', el.name + '！');
    const pctx = { index: i, total: program.length, stamina, combo }, plive = liveStart(el, result, pctx);
    const anim = S.playElement(el.type, { success: result.success, fall: result.fall, seed });
    let landed = false;
    const land = () => { if (landed) return; landed = true; landSound(result); liveShow('cap-p', plive, el, result, pctx, () => id === runId).finally(() => prepCoach(rr)); if (result.fall) { const a = $('#app'); a.classList.remove('shake'); void a.offsetWidth; a.classList.add('shake'); } };
    const early = (el.type === 'spin' || el.type === 'step') ? 0 : 1500;
    if (early) setTimeout(() => { if (id === runId) land(); }, early);
    await (anim || sleep(2300)); if (id !== runId) return; land();
    const [qx, qy] = centerOf($('#qte'));
    pop(result.fall ? 'FALL...' : result.success ? (result.goe >= 3 ? 'EXCELLENT!' : 'CLEAN!') : 'ミス', result.fall ? 'miss big' : 'perfect', qx, qy - 90);
    const got = counts ? result.total : 0;
    flyScore(got, qx, qy); if (!counts) setTimeout(() => { if (id === runId) caption('cap-p', `${el.name}は点にならない。${spj.items[i].reason}`); }, 1200);
    const prevTes = tes; tes += got; setTimeout(() => countUp($('#tes'), prevTes, tes, 600), 650);
    combo = (result.success && !result.fall) ? combo + 1 : 0; setCombo(combo);
    $('#qte').classList.remove('on'); $('#banner').classList.remove('on');
    await sleep(1900); await waitResume();
  }
  if (id !== runId) return;
  await sleep(300);
  A.stopBGM(); A.stopGlide(); hideCap('cap-p'); forceResume();
  await bowScene(id); if (id !== runId) { fadeTo(0, 300); return; }
  lastLog = log; lastRec = rec; progressed = false; lastScores = G.computeScores(log);
  await coachGate(); if (id !== runId) return;
  enterReplay(); fadeTo(0, 800);
}

// 演技のあと: 審判と客席にお辞儀。客席からぬいぐるみや花束が投げ込まれる（タップで飛ばせる）
async function bowScene(id) {
  if (!S.has('bow')) return;
  A.play('applause_long'); S.call('crowd', 1);
  caption('cap-p', '演技終了！ 審判と客席にお辞儀');
  let skip; const skipped = new Promise(r => { skip = r; });
  tapHandler = () => skip();
  const ts = [
    setTimeout(() => { if (id === runId) caption('cap-p', '客席からぬいぐるみや花束が投げ込まれる。本物の試合でも、演技のあとによく見られる光景'); }, 2600),
    setTimeout(() => { if (id === runId) caption('cap-p', '拍手が鳴りやまない。二人は四方の客席に手を振って応える'); }, 8500),
    setTimeout(() => { if (id === runId) hideCap('cap-p'); }, 13500),
  ];
  await Promise.race([withTimeout(S.call('bow'), 20000), skipped]);
  ts.forEach(clearTimeout); tapHandler = null;
  await fadeTo(1, 1100); hideCap('cap-p');
}
// 画面全体を黒に（1）/ 黒から戻す（0）
function fadeTo(v, ms) {
  let f = $('#fade');
  if (!f) { f = mk('div', ''); f.id = 'fade'; f.style.cssText = 'position:fixed;inset:0;background:#000;opacity:0;pointer-events:none;z-index:9000'; document.body.append(f); }
  f.style.transition = `opacity ${ms}ms ease`; void f.offsetWidth; f.style.opacity = v;
  return sleep(ms);
}
// 試すとき用: 滑るパートを飛ばして、お辞儀の場面へ（演技中に Shift+S、または URL の #bow）
async function skipToBow(fresh = false) {
  if (!fresh && current !== 'perform') return;
  const id = ++runId; tapHandler = null;
  ['#banner', '#qte', '#lane'].forEach(s => $(s).classList.remove('on'));
  A.stopBGM(); A.stopGlide(); hideCap('cap-p'); forceResume();
  if (!fresh) { fakeRun(true); S.reset(); }
  const tes = lastLog.elements.reduce((a, x) => a + (x.result.total || 0), 0);
  $('#hud-prog').textContent = `${program.length} / ${program.length}`; $('#tes').textContent = fmt(tes); setStamina(lastLog.elements.at(-1)?.result.staminaAfter ?? 100);
  await S.glide(1.5); if (id !== runId) return;
  await bowScene(id); if (id !== runId) { fadeTo(0, 300); return; }
  enterReplay(); fadeTo(0, 800);
}
function showBanner(el, tag) {
  const b = $('#banner'); b.classList.remove('on');
  $('#bn-type').textContent = `${tag}  /  ${tmeta(el.type).label}`; $('#bn-name').textContent = el.name;
  $('#bn-desc').innerHTML = chipsFor(el);
  void b.offsetWidth; b.classList.add('on');
}
function flyScore(total, x, y) {
  const d = mk('div', 'scorefly' + (total < 0 ? ' neg' : '')); d.textContent = (total >= 0 ? '+' : '') + fmt(total);
  d.style.left = x + 'px'; d.style.top = y + 'px'; $('#pops').append(d);
  const [tx, ty] = centerOf($('#tes')), dx = tx - x, dy = ty - y;
  d.animate([
    { transform: 'translate(-50%,-50%) scale(.5)', opacity: 0 }, { transform: 'translate(-50%,-80%) scale(1.3)', opacity: 1, offset: .3 },
    { transform: 'translate(-50%,-80%) scale(1.3)', opacity: 1, offset: .55 }, { transform: `translate(calc(-50% + ${dx}px),calc(-50% + ${dy}px)) scale(.45)`, opacity: .8 },
  ], { duration: 1050, easing: 'ease-in-out' }).onfinish = () => d.remove();
}

async function beatPhase(log, id) {
  const lane = $('#lane'), mkWrap = $('#markers'); mkWrap.innerHTML = ''; lane.classList.add('on');
  const glideP = S.glide(1.6); let glideDone = false; glideP.then(() => { glideDone = true; });
  const bi = A.beat(), beatSec = bi ? bi.beatSec : 0.625, t0 = gnow();
  let first = bi ? bi.nextBeatTime - pausedTotal : t0 + 0.6;
  while (first < t0 + 0.55) first += beatSec;
  const travel = 1.25, HIT = 20;
  const marks = [0, 1, 2].map(k => { const e = mk('div', 'mk'); mkWrap.append(e); return { t: first + k * beatSec, e, done: false }; });
  const endT = marks[2].t + 0.32;
  tapHandler = g => {
    let best = null, bd = 1e9;
    marks.forEach(m => { if (m.done) return; const d = Math.abs(m.t - g); if (d < bd) { bd = d; best = m; } });
    if (!best || bd > 0.3) return;
    best.done = true; best.e.classList.add('done');
    const err = bd * 1000; log.beatErrorsMs.push(err);
    const gr = G.judgeTiming(err).grade; gradeSound(gr);
    const [hx, hy] = centerOf($('.hitline')); pop(GR[gr], gr, hx + 40, hy - 36);
  };
  await new Promise(res => {
    const loop = () => {
      if (id !== runId) return res();
      const g = gnow();
      marks.forEach(m => {
        if (m.done) return;
        const rem = m.t - g; m.e.style.left = (HIT + rem / travel * (100 - HIT)) + '%'; m.e.style.display = rem > travel + .05 ? 'none' : '';
        if (rem < -0.3) { m.done = true; m.e.classList.add('done'); log.beatErrorsMs.push(400); gradeSound('miss'); const [hx, hy] = centerOf($('.hitline')); pop('MISS', 'miss', hx + 40, hy - 36); }
      });
      if (glideDone && g > endT && !paused) return res();
      requestAnimationFrame(loop);
    };
    loop();
  });
  tapHandler = null; lane.classList.remove('on');
}

function qtePhase(el, stamina, id) {
  return new Promise(res => {
    const q = $('#qte'), ring = $('#ring'), label = $('#qte-label');
    const hurry = stamina < 30, dur = clamp(1.25 - (el.bv - 3) * 0.07 - (hurry ? 0.15 : 0), 0.7, 1.3);
    const start = gnow(), hit = start + dur, END = 0.38;
    q.classList.toggle('hurry', hurry); label.textContent = 'TAP'; q.classList.add('on');
    let finished = false;
    const finish = (errMs, grade) => {
      if (finished) return; finished = true; tapHandler = null; gradeSound(grade);
      const [x, y] = centerOf(q); pop(GR[grade], grade, x, y - 80); label.textContent = ''; res({ grade, errMs });
    };
    tapHandler = g => { if (g - start < 0.15) return; const err = Math.abs(g - hit) * 1000; finish(err, G.judgeTiming(err).grade); };
    const loop = () => {
      if (finished || id !== runId) { if (id !== runId && !finished) { finished = true; res({ grade: 'miss', errMs: 999 }); } return; }
      const g = gnow(), p = (g - start) / dur, s = p <= 1 ? 2.9 - 1.9 * p : 1 - (p - 1) * 0.9;
      ring.style.transform = `scale(${Math.max(.3, s)})`; ring.style.opacity = p > 1 ? Math.max(0, 1 - (g - hit) / END) : 1;
      if (g > hit + END && !paused) return finish(999, G.judgeTiming(999).grade);
      requestAnimationFrame(loop);
    };
    loop();
  });
}

/* ============================ 見直す（リプレイ + AI ジャッジ席 + 質問タイム） ============================ */
const rp = { mode: 'mine', idx: 0, paused: false, speed: 1, cam: 'broadcast', token: 0, playing: false, ended: false, tab: 'ask', eye: false, jtok: 0, cache: {}, gstats: { n: 0, hits: 0, points: 0 }, guessWait: null, landedIdx: -1 };
function rchipTxt(row, res) { if (row.sp === 'nv') return '点にならない *'; if (row.sp === 'extra') return '採点されない'; return res.fall ? '転倒' : row.goe >= 3 ? '成功◎' : row.goe >= 1 ? '成功○' : row.goe === 0 ? '標準' : '乱れ △'; }
function rchipCls(row, res) { if (row.sp && row.sp !== 'ok') return 'bad'; return res.fall ? 'bad' : row.goe >= 1 ? 'good' : row.goe === 0 ? '' : 'warn'; }
const shortName = n => n.length > 8 ? n.slice(0, 7) + '…' : n;
const rowOf = k => lastScores.rows[k] || { bv: lastRec[k].el.bv, goe: lastRec[k].result.goe, total: lastRec[k].result.total, fall: lastRec[k].result.fall };

function enterReplay(opt = {}) {
  stopVoice();
  lastScores = lastScores || G.computeScores(lastLog);
  goto('replay'); S.setPair('player'); S.setCamera('broadcast'); S.setTimeScale(1); S.pause(false);
  rp.speed = 1; rp.cam = 'broadcast'; rp.paused = false; rp.mode = 'mine'; rp.cache = {}; rp.eye = false; rp.gstats = { n: 0, hits: 0, points: 0 }; rp.guessWait = null; rp.landedIdx = -1;
  $$('#rp-mode button').forEach(b => b.classList.toggle('on', b.dataset.v === 'mine'));
  $$('#rp-speed button').forEach(b => b.classList.toggle('on', b.dataset.v === '1')); $$('#rp-cam button').forEach(b => b.classList.toggle('on', b.dataset.v === 'broadcast'));
  $('#rp-prev').textContent = '前の技へ'; $('#rp-play').textContent = '一時停止'; $('#measure').hidden = true;
  const eye = $('#rp-eye'); eye.hidden = true;   // 見直しは簡潔に（判定の目は出さない） eye.setAttribute('aria-pressed', 'false');
  setTab(opt.tab || 'ask', true);   // 見直しの右側は「コーチに質問」だけ（ジャッジ席の札めくり・予想は出さない）
  const ch = $('#chips'); ch.innerHTML = '';
  lastRec.forEach((r, i) => { const b = mk('button', 'chip' + (r.result.fall ? ' fall' : ''), `<i>${i + 1}</i><span>${shortName(r.el.name)}</span>`); b.onclick = () => { A.play('click'); rpFrom(i); }; ch.append(b); });
  const log = $('#chat-log'); log.innerHTML = '';
  addMsg('ai', AI?.runtime?.local ? '気になる技があれば聞いてね（少し時間がかかります）' : '気になる技があれば聞いてね');
  renderGStat();
  if (opt.still != null) { const r = lastRec[opt.still]; rp.token++; rp.playing = false; rpSetCur(opt.still); renderPane(opt.tab || 'ask', opt.still, { instant: true, startAfter: !!opt.startAfter }); S.playElement(r.type, { success: r.result.success, fall: r.result.fall, seed: r.seed }, 0); return; }
  rpFrom(0);
}
function rpSetCur(k) {
  rp.idx = k;
  $$('#chips .chip').forEach((c, i) => c.classList.toggle('on', i === k));
  $$('#chips .chip')[k]?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
  const r = lastRec[k], row = rowOf(k);
  const bad = r.result.fall || !r.result.success, full = explainRowFor(row, r.el, r.result);
  if (row.sp && row.sp !== 'ok') notesBook().learn('sp');
  $('#rp-watch').innerHTML = `<h3>${k + 1}. ${r.el.name}<b class="pt ${row.total < r.el.bv * .85 ? 'neg' : ''}">${fmt(row.total)}</b></h3>
    <div class="wchips"><span class="wchip">見どころ：${seeFor(r.el)}</span></div>
    <p class="one"><span class="rchip ${rchipCls(row, r.result)}">${rchipTxt(row, r.result)}</span> 基礎点 ${fmt(row.bv)} → <b>${fmt(row.total)}</b></p>
    ${row.sp && row.sp !== 'ok' ? `<p class="spwhy">${row.spReason}。<small>観戦ノート「ショートの 7 要素」</small></p>` : ''}
    ${coachHtml(r)}
    <div class="rrow"><details><summary>くわしく</summary><p>${full}</p></details><button class="btn small ideal${bad ? ' pulse' : ''}" id="rp-ideal">成功例を見る</button></div>`;
  $('#measure').hidden = true; rp.jtok++;
  // 技のあいだは、ジャッジ席も伏せた札にもどす
  if (rp.tab === 'judge') holdJudge();
  else if (rp.tab === 'cmp') { $('#cbox').innerHTML = '<p class="idle">技を見ています…</p>'; $('#cevi').innerHTML = ''; }
  else if (rp.tab === 'guess') { $('#gbox').innerHTML = '<p class="idle">技を見ています…</p>'; $('#g-next').hidden = true; }
}
// 学習した A（Adaption で学習・Mac で事前に生成）のコーチのひとこと。なければ出さない
// この PC で A が動いていれば、その技の本当の結果（出来栄え・スタミナ）でその場で聞き直して差しかえる
function coachHtml(r) {
  const live = !!AI?.runtime?.local;
  let t = null; if (!live) try { t = AI?.coachLine?.(r.el, r.result, r.grade || 'good'); } catch (e) {}
  // 演技中に A が作って直しておいたコメントがあれば、そのまま出す（「考え中」は出さない）
  if (live && coachReady.has(r)) { t = coachReady.get(r); return t ? `<p class="coach"><span class="cwho">コーチ</span><span class="ct">${escH(t)}</span></p>` : ''; }
  if (live) coachLiveFor(r);
  if (!t && !live) return '';
  return `<p class="coach"><span class="cwho">コーチ${live ? '（考え中…）' : ''}</span><span class="ct">${escH(t || '')}</span></p>`;
}
const escH = x => String(x).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const coachCache = new Map(), coachReady = new Map();
// 技ごとのコーチのコメントを裏で A に作らせ、ルールで直してから取っておく（見直しに入る前にそろえる）
function prepCoach(r) {
  if (!AI?.runtime?.local || !r) return null;
  let p = coachCache.get(r);
  if (!p) {
    p = AI.coachLive(r.el, r.result, r.grade || 'good').catch(() => null)
      .then(t => AI.fixCoach(t, r.el, r.result, r.grade || 'good'))
      .then(t => { coachReady.set(r, t); return t; });
    coachCache.set(r, p);
  }
  return p;
}
// 見直しに入る前に全部の技のコメントがそろうのを待つ（待つ間は進み具合を出す。最長 90 秒）
async function coachGate(alive) {
  if (!AI?.runtime?.local || !lastRec.length) return;
  const ps = lastRec.map(prepCoach);
  if (lastRec.every(r => coachReady.has(r))) return;
  const ov = mk('div', 'coachwait', ''); document.body.append(ov);
  const upd = () => { ov.innerHTML = `<b>コーチがコメントを準備中…</b><span>${lastRec.filter(r => coachReady.has(r)).length} / ${lastRec.length}</span>`; };
  upd(); const iv = setInterval(upd, 300);
  await Promise.race([Promise.all(ps), sleep(90000)]);
  clearInterval(iv); ov.remove();
}
async function coachLiveFor(r) {
  const t = await prepCoach(r);
  if (lastRec[rp.idx] !== r || current !== 'replay') return;
  const box = $('#rp-watch .coach'); if (!box) return;
  box.querySelector('.cwho').textContent = 'コーチ';
  if (t) box.querySelector('.ct').textContent = t;
  else box.remove();
}
function holdJudge() { $('#jevi').innerHTML = ''; LU.showJudge($('#jbox'), { judges: Array(9).fill(0), lo: -1, hi: -1, goe: 0, features: [], sample: false }, { hold: true }); }

/* パネル（タブ）の中身 */
function dataFor(k) {
  const c = rp.cache[k] = rp.cache[k] || {}, r = lastRec[k], res = r.result;
  c.judge = c.judge || LD.judge(r.el, res, AI);
  c.cmp = c.cmp || LD.compare(r.el, res, AI, { index: k });
  return c;
}
async function renderPane(tab, k, o = {}) {
  const r = lastRec[k]; if (!r) return;
  const c = dataFor(k), tk = ++rp.jtok, alive = () => tk === rp.jtok && rp.idx === k && current === 'replay';
  const snd = n => A.play(n);
  if (tab === 'judge') {
    const row = rowOf(k);
    if (row.sp && row.sp !== 'ok') { $('#jevi').innerHTML = ''; $('#jbox').innerHTML = `<p class="spwhy">この技は点にならないので、出来栄えの点もありません。<br>${row.spReason}。<small>観戦ノート「ショートの 7 要素」</small></p>`; return; }
    const d = await c.judge; if (!alive()) return;
    $('#jevi').innerHTML = '';
    await LU.showJudge($('#jbox'), d, { instant: !!(o.instant || dbg.instant), snd, token: alive }); if (!alive()) return;
  } else if (tab === 'cmp') {
    const d = await c.cmp; if (!alive()) return;
    LU.showCompare($('#cbox'), d, { snd, startAfter: !!o.startAfter });
    const near = await LD.nearestEl(r.el, r.result, 3); if (alive()) { $('#cevi').innerHTML = ''; $('#cevi').append(LU.evidence(near)); }
    if (o.wait && !dbg.instant) await sleep(2600);
  } else if (tab === 'guess') {
    const j = await c.judge; if (!alive()) return;
    const truth = rowOf(k).goe, still = !!(o.instant || dbg.instant);
    await new Promise(resv => {
      rp.guessWait = resv; $('#g-next').hidden = true;
      const g = LU.showGuess($('#gbox'), { el: r.el, aiGoe: j.goe, truth, sample: j.sample, scoreFn: LD.scoreGuess, snd, instant: still, hint: seeFor(r.el),
        onDone: (x) => { rp.gstats.n++; rp.gstats.points += x.points; if (x.hit) rp.gstats.hits++; renderGStat(); const nx = $('#g-next'); nx.hidden = false; nx.textContent = k + 1 < lastRec.length ? 'つぎの技へ' : 'おわる'; if (!o.wait) resv(); } });
      if (still) { const gv = Math.max(-5, Math.min(5, truth - (truth > -5 ? 1 : 0))); g.setGuess(gv); g.reveal(gv); resv(); }
    });
    rp.guessWait = null;
  }
}
function renderGStat() { const g = rp.gstats; $('#gstat').innerHTML = g.n ? `あなたの当たり <b>${g.hits}</b> / ${g.n}` : ''; }
$('#g-next').onclick = () => { A.play('click'); $('#g-next').hidden = true; rp.guessWait?.(); rp.guessWait = null; };
function setTab(t, quiet) {
  rp.tab = t; $$('#rp-tabs button').forEach(b => { b.classList.toggle('on', b.dataset.t === t); b.setAttribute('aria-selected', b.dataset.t === t); });
  $$('.pane').forEach(p => p.classList.toggle('on', p.id === 'pane-' + t));
  if (!quiet && lastRec[rp.idx] && t !== 'ask') {
    const landed = rp.ended || rp.landedIdx === rp.idx;
    if (landed || rp.paused) renderPane(t, rp.idx, {});
    else rpSetCur(rp.idx);
  }
}
$('#rp-tabs').onclick = e => { const b = e.target.closest('button'); if (!b) return; A.play('click'); setTab(b.dataset.t); };

async function rpFrom(i, opt = {}) {
  const tk = ++rp.token; rp.ended = false; rp.paused = false; rp.playing = true; rp.landedIdx = -1;
  $('#rp-play').textContent = '一時停止'; $('#rp-next').classList.remove('pulse'); $('#measure').hidden = true; $('#pauseicon').className = 'pauseicon';
  S.pause(false); S.reset(); S.setTimeScale(rp.speed);
  BC.wipe('REPLAY'); await sleep(350);
  // 1 つの技をくり返し見せる（次の技へ進むのは「次の技へ」・上のチップを押したときだけ）。成功例は 1 回見せたら自分の演技に戻る
  const k = i; rpSetCur(k); $('#rp-nextel').disabled = k >= lastRec.length - 1; $('#rp-next').classList.toggle('pulse', k >= lastRec.length - 1);
  for (let n = 0; ; n++) {
    if (tk !== rp.token) return;
    const r = lastRec[k], ideal = rp.mode === 'ideal' || (opt.idealFirst && n === 0);
    rpLabel(ideal);
    if (n > 0) { S.reset(); S.setTimeScale(rp.speed); }
    if (rp.frozen) rpUnfreeze();
    const a = S.playElement(r.type, ideal ? { success: true, fall: false, seed: 424242 + k } : { success: r.result.success, fall: r.result.fall, seed: r.seed }, 0);
    if (a) await a; else { let left = 2300; while (left > 0 && tk === rp.token) { await sleep(60); if (!rp.paused) left -= 60 * rp.speed; } }
    while (rp.paused && tk === rp.token) await sleep(60);
    if (tk !== rp.token) return;
    A.playL(!ideal && r.result.fall ? 'fall' : 'land', 300);
    rp.landedIdx = k;
    if (!ideal && n === 0) { await renderPane(rp.tab, k, { wait: true }); if (tk !== rp.token) return; }
    while (rp.paused && tk === rp.token) await sleep(60);
    await sleep(1200 / rp.speed);
  }
}
// 判定の目：着氷の瞬間に止めて、回転・高さ・そろいを測る（V の freezeAt。null で再開）
function rpFreeze(r) {
  let m = null;
  try { const a = S.call('freezeAt', 'peak'), b = S.call('freezeAt', 'landing'); m = { ...(a || {}), ...Object.fromEntries(Object.entries(b || {}).filter(([, v]) => v != null)) }; } catch (e) {}
  if (!m || !Object.keys(m).length) return;
  rp.paused = true; rp.frozen = true; $('#rp-play').textContent = '再生'; pIcon(true);
  const f1 = v => (Math.round(v * 10) / 10);
  const cells = [];
  if (m.rotationDeg != null) cells.push(['回転', f1(m.rotationDeg), '°', '']);
  if (m.underRotDeg != null) cells.push(['回転不足', f1(m.underRotDeg), '°', m.underRotDeg > 90 ? 'warn' : m.underRotDeg > 0 ? '' : 'good']);
  if (m.heightM != null) cells.push(['高さ', Math.round(m.heightM * 100) / 100, ' m', '']);
  if (m.syncMs != null) cells.push(['そろい', Math.round(m.syncMs), ' ms', m.syncMs > 80 ? 'warn' : 'good']);
  const box = $('#measure'); box.innerHTML = cells.map(([l, v, u, c]) => `<div class="m ${c}"><small>${l}</small><b>${v}<em>${u}</em></b></div>`).join(''); box.hidden = !cells.length;
}
function rpUnfreeze() { if (rp.frozen) { rp.frozen = false; S.call('freezeAt', null); } $('#measure').hidden = true; }
$('#rp-eye').onclick = () => { rp.eye = !rp.eye; const e = $('#rp-eye'); e.setAttribute('aria-pressed', rp.eye); A.play('click'); if (!rp.eye) { $('#measure').hidden = true; S.call('judgeEye', lastRec[rp.idx]?.type, false); } else toast('着氷の瞬間に止めて測ります', 2200); };
$('#rp-play').onclick = () => {
  A.play('click');
  if (rp.ended) { rpFrom(0); return; }
  rp.paused = !rp.paused; if (!rp.paused) rpUnfreeze(); S.pause(rp.paused); $('#rp-play').textContent = rp.paused ? '再生' : '一時停止'; pIcon(rp.paused);
};
function rpLabel(ideal) { const l = $('#rp-label'); l.textContent = ideal ? '成功したら' : '自分の演技'; l.classList.toggle('ideal', !!ideal); }
$('#rp-mode').onclick = e => { const b = e.target.closest('button'); if (!b) return; rp.mode = b.dataset.v; A.play('click'); $$('#rp-mode button').forEach(x => x.classList.toggle('on', x === b)); rpFrom(rp.idx); };
$('#rp-watch').addEventListener('click', e => { if (e.target.closest('#rp-ideal')) { A.play('click'); rpFrom(rp.idx, { idealFirst: true }); } });
$('#s-replay').addEventListener('pointerdown', e => { if (current !== 'replay' || e.target.closest('button,input,select,form,details,.rp-side,.rp-ctrl,.rp-top,.rp-lower')) return; if (rp.ended) return; rp.paused = !rp.paused; if (!rp.paused) rpUnfreeze(); S.pause(rp.paused); $('#rp-play').textContent = rp.paused ? '再生' : '一時停止'; pIcon(rp.paused); });
$('#rp-prev').onclick = () => { A.play('click'); rp.jtok++; rpUnfreeze(); rpFrom(Math.max(0, rp.idx - 1)); };
$('#rp-nextel').onclick = () => { A.play('click'); rp.jtok++; rpUnfreeze(); if (rp.idx < lastRec.length - 1) rpFrom(rp.idx + 1); };
$('#rp-speed').onclick = e => { const b = e.target.closest('button'); if (!b) return; rp.speed = +b.dataset.v; S.setTimeScale(rp.speed); A.play('click'); $$('#rp-speed button').forEach(x => x.classList.toggle('on', x === b)); };
$('#rp-cam').onclick = e => { const b = e.target.closest('button'); if (!b) return; rp.cam = b.dataset.v; S.setCamera(rp.cam); A.play('click'); $$('#rp-cam button').forEach(x => x.classList.toggle('on', x === b)); };
$('#rp-next').onclick = () => { A.play('click'); rp.token++; rp.jtok++; rp.paused = false; rpUnfreeze(); S.pause(false); $('#pauseicon').className = 'pauseicon'; showResult(); };

/* 質問タイム（S6：答えに出典番号。S4：学習データの近い例） */
function addMsg(who, text) { const m = mk('div', 'msg-' + who); m.textContent = text; const l = $('#chat-log'); l.append(m); l.scrollTop = l.scrollHeight; return m; }
async function typeInto(el, text) { for (let i = 1; i <= text.length; i++) { el.textContent = text.slice(0, i); if (i % 3 === 0) { $('#chat-log').scrollTop = 1e6; await sleep(10); } } el.textContent = text; $('#chat-log').scrollTop = 1e6; }
function chatContext() {
  const r = lastRec[rp.idx], row = rowOf(rp.idx);
  return { el: r.el, row, result: r.result, scores: lastScores, index: rp.idx + 1,
    element: r.el, watchPoints: wpFor(r.el), explanation: explainRowFor(row, r.el, r.result) };
}
function askFallback(q, c) {
  const e = c.element;
  if (/成功|どうしたら|コツ|うまく/.test(q)) return `${e.name} は、${c.watchPoints.join('、')} が決め手です。リングが的に重なる瞬間にタップし、スタミナを残しておくと成功しやすくなります。`;
  if (/なぜ|理由|点|減点|加点/.test(q)) return c.explanation;
  if (/何|なに|どんな|とは/.test(q)) return `${e.name}：${e.desc || tmeta(e.type).label + 'の技です'}。基礎点は ${fmt(e.bv)} です。`;
  return `いま見ているのは ${e.name} です。「この技は何？」「どうしたら成功？」「なぜこの点？」のように聞いてみてね。`;
}
let asking = false;
async function ask(q) {
  q = (q || '').trim(); if (!q || asking || !lastRec.length) return; asking = true;
  addMsg('me', q); $('#chat-input').value = ''; A.play('click');
  const m = addMsg('ai', ''); m.classList.add('typing'); m.textContent = '…';
  const ctx = chatContext(); let ans = null, cites = [], sample = false;
  const live = !!AI?.runtime?.local; if (live) m.textContent = '考え中…';
  try { if (AI?.askQuestion) ans = await withTimeoutNull(AI.askQuestion(q, ctx), live ? 60000 : 12000); } catch (e) { console.warn('ask', e); }
  if (!ans || typeof ans !== 'string') ans = askFallback(q, ctx);
  try { const c = await withTimeoutNull(LD.cite(q, { answer: ans, el: ctx.el }, AI), 4000); if (c?.text) { ans = c.text; cites = c.cites; } } catch (e) { console.warn('cite', e); }
  ans = String(ans).replace(/\s*\[K\d+\]/g, '');
  if (!cites.length && dbg.instant) { cites = LD.sampleCites(); sample = true; }
  m.classList.remove('typing'); S.call('coachTalk', Math.min(6, 1.2 + ans.length * 0.05)); await typeInto(m, ans);
  if (cites.length) m.append(LU.citeChips(cites));
  if (sample) m.insertAdjacentHTML('beforeend', ' <span class="sample-tag">見本（実測前）</span>');
  asking = false;
}
const withTimeoutNull = (p, ms) => Promise.race([Promise.resolve(p), new Promise(r => setTimeout(() => r(null), ms))]);
$('#qchips').onclick = e => { const b = e.target.closest('button'); if (b) ask(b.textContent); };
$('#chat-form').onsubmit = e => { e.preventDefault(); ask($('#chat-input').value); };

/* ============================ わかる（キス＆クライ → 点数表と解説） ============================ */
let resultToken = 0, rskip = false, commLines = [];
function renderComm() { const p = $('#comm-text'); if (!commLines.length) return; p.textContent = document.body.classList.contains('detail') ? commLines.join('\n') : shortSent(commLines[0], 46); }
$('#btn-detail').onclick = () => { const d = document.body.classList.toggle('detail'); $('#btn-detail').textContent = d ? '閉じる' : 'くわしく'; renderComm(); A.play('click'); };
const dedVal = d => typeof d === 'number' ? d : Array.isArray(d) ? d.reduce((a, x) => a + (typeof x === 'number' ? x : +(x.value ?? x.points ?? 0)), 0) : +(d?.total ?? d?.sum ?? 0) || 0;
const rs = ms => rskip ? Promise.resolve() : sleep(ms);
const PCS_NAMES = [['ss', 'スケーティング技術'], ['co', '構成'], ['pr', '表現']];

function pcsFallbackReason(k, v) {
  const lv = v >= 8 ? '高い' : v >= 6 ? '標準的な' : '伸ばせる';
  return { ss: `滑りのスピードやなめらかさの評価は ${lv}水準です。`, co: `演技の組み立てや氷の使い方の評価は ${lv}水準です。`, pr: `音楽との合わせ（拍の正確さ）や表現の評価は ${lv}水準です。` }[k];
}
function adviceFor(sc, log) {
  try { const a = G.adviceForPCS?.(sc, log); if (Array.isArray(a) && a.length) return a.map(x => typeof x === 'string' ? { title: '', text: x, gain: '' } : { title: x.title || x.label || '', text: x.text || x.body || x.advice || '', gain: x.gain || '' }); } catch (e) { console.warn(e); }
  const out = [], errs = log.beatErrorsMs || [], mean = errs.length ? errs.reduce((a, b) => a + b, 0) / errs.length : 0;
  if (mean > 150) out.push({ title: '表現：拍に合わせる', text: `拍のずれが平均 ${Math.round(mean)}ms でした。音楽の拍に合わせて動くと表現が上がります。` });
  if (log.stops > 0) out.push({ title: '技術：転倒を減らす', text: `転倒が ${log.stops} 回ありました。スタミナを残し、難しい技は連続させない構成にすると安定します。` });
  if (!out.length) out.push({ title: 'いい調子です', text: '次は基礎点の高い技に挑戦して、出来栄えの加点も狙ってみよう。' });
  return out.slice(0, 3);
}

async function showResult() {
  const token = ++resultToken; rskip = !!dbg.instant;
  A.stopBGM(); A.stopGlide(); stopVoice(); rp.token++; rp.jtok++;
  if (!lastLog) { openBuilder(); return; }
  const log = lastLog, sc = lastScores = G.computeScores(log);
  const alive = () => token === resultToken && (current === 'kc' || current === 'result');

  // ---- キス＆クライ：数字が回って止まる ----
  goto('kc'); S.call('kissAndCry', finalFace, true); S.call('crowd', 1); S.call('coachTalk', 3.5);
  ['#kc-tes', '#kc-pcs', '#kc-ded'].forEach(q => { $(q).textContent = '--'; $(q).classList.remove('rolling'); });
  $('#kc-total').textContent = '0.00'; $('#kc-total').parentElement.classList.remove('fin'); $('#kc-next').hidden = true;
  $('#btn-skip').hidden = false; $('#btn-skip').onclick = () => { rskip = true; };
  const pcsP = (async () => { try { if (AI?.scorePCS) return await withTimeoutNull(AI.scorePCS(log), 9000); } catch (e) { console.warn('scorePCS', e); } return null; })();
  await rs(900);
  const pr = await pcsP; if (!alive()) return;
  let ss = sc.pcs.ss, co = sc.pcs.co, pv = sc.pcs.pr, reasons = null;
  if (pr && [pr.ss, pr.co, pr.pr].every(v => typeof v === 'number')) { ss = pr.ss; co = pr.co; pv = pr.pr; reasons = pr.reasons; }
  const sum = ss + co + pv, factor = sc.pcs.factor, pcsTotal = (pr ? sum * factor : sc.pcs.total);
  const finalTotal = sc.total - sc.pcs.total + pcsTotal;
  const finalPcs = { ...sc.pcs, ss, co, pr: pv, sum, total: pcsTotal };
  const dv = dedVal(sc.deductions);
  const tk = () => A.playL('tick', 45);
  await BC.rollNumber($('#kc-tes'), sc.tes, { ms: 500, tick: tk, instant: rskip }); if (!alive()) return; await rs(150);
  await BC.rollNumber($('#kc-pcs'), pcsTotal, { ms: 500, tick: tk, instant: rskip }); if (!alive()) return; await rs(150);
  $('#kc-ded').textContent = dv ? '−' + fmt(Math.abs(dv)) : '0.00'; $('#kc-ded').style.color = dv ? 'var(--bad)' : ''; await rs(250);
  await BC.rollNumber($('#kc-total'), finalTotal, { ms: 1200, tick: i => A.playL('tick', 40), instant: rskip }); if (!alive()) return;
  $('#kc-total').parentElement.classList.add('fin');
  const good = finalTotal >= 55;
  A.play('fanfare'); if (good) { S.celebrate(); BC.confetti(180); A.play('applause'); setTimeout(() => A.play('cheer'), 500); } else A.play('applause');
  $('#btn-skip').hidden = true;

  // 進捗の保存と解放
  if (!progressed) {
    progressed = true; save.plays++; save.bestTotal = Math.max(save.bestTotal, finalTotal); save.bestTES = Math.max(save.bestTES, sc.tes); save.bestPCS = Math.max(save.bestPCS, pcsTotal);
    if (!log.stops) save.noFallRuns++;
    save.perfectCount += lastRec.filter(r => r.grade === 'perfect').length + (log.beatErrorsMs || []).filter(e => { try { return G.judgeTiming(e).grade === 'perfect'; } catch (x) { return false; } }).length;
    const { newU, newB } = checkProgress();
    renderStats();
    if (newU.length) { toast(`<b class="gold">新しい技を解放</b><br>${newU.map(u => u.label || elById(u.id)?.name || u.id).join('、')}`, 5200); }
    else if (newB.length) toast(`<b class="gold">バッジ獲得</b><br>${newB.map(b => b.label).join('、')}`, 3600);
  }
  const nx = $('#kc-next'); nx.hidden = false;
  if (!dbg.instant) await new Promise(res => { nx.onclick = () => { A.play('click'); res(); }; });
  else return;
  if (!alive()) return;

  // ---- 点数表 ----
  fillSheet(token, sc, log, finalPcs, finalTotal, reasons, sum, factor, pcsTotal, dv);
}
async function fillSheet(token, sc, log, finalPcs, finalTotal, reasons, sum, factor, pcsTotal, dv) {
  goto('result'); rskip = false;
  const alive = () => token === resultToken && current === 'result';
  $('#sheet-title').textContent = pairName;
  const tb = $('#tbody'); tb.innerHTML = '';
  sc.rows.forEach((r, i) => {
    const el = log.elements[i]?.el || elById(r.id), res = log.elements[i]?.result || {};
    const main = mk('tr', 'rw main' + (r.fall ? ' fall' : ''), `<td>${i + 1}</td><td>${r.name}</td><td><b>${fmt(r.total)}</b></td><td><span class="rchip ${rchipCls(r, res)}">${rchipTxt(r, res)}</span></td>`);
    const exr = mk('tr', 'rw ex', `<td></td><td colspan="3">${el ? explainRowFor(r, el, res) : ''}</td>`);
    main.onclick = () => { exr.classList.toggle('open'); A.playL('click', 80); };
    if (r.sp && r.sp !== 'ok') { main.classList.add('nv'); exr.classList.add('open'); }
    tb.append(main, exr);
  });
  // 入っていない種類（ショートの 7 要素）は 0 点
  if (sc.missing?.length) {
    tb.append(mk('tr', 'rw main nv', `<td>－</td><td>${sc.missing.map(t => tmeta(t).label).join('・')}がない</td><td><b>0.00</b></td><td><span class="rchip bad">入っていない</span></td>`),
      mk('tr', 'rw ex open', `<td></td><td colspan="3">ショートは 7 種類を 1 つずつ入れる決まり。入っていない種類の分は点がありません（観戦ノート「ショートの 7 要素」）。</td>`));
  }
  if (sc.missing?.length || sc.rows.some(r => r.sp && r.sp !== 'ok')) notesBook().learn('sp');
  const tesEl = $('#r-tes'); $('b', tesEl).textContent = fmt(sc.tes);
  const pcsBox = $('#r-pcs'); pcsBox.innerHTML = '';
  const vals = { ss: finalPcs.ss, co: finalPcs.co, pr: finalPcs.pr };
  let ex = null; try { ex = G.explainPCS?.(finalPcs, log); } catch (e) {}
  // 構成点は 1 行に（3 項目の内訳は小さく）
  pcsBox.append(mk('div', 'sum-row pcs1', `<span>演技構成点 PCS<small>${PCS_NAMES.map(([k, n]) => `${n} ${fmt(vals[k])}`).join('・')}</small></span><b>${fmt(pcsTotal)}</b>`));
  const dedEl = $('#r-ded'); $('b', dedEl).textContent = dv ? '−' + fmt(Math.abs(dv)) : '0.00'; $('b', dedEl).style.color = dv ? 'var(--bad)' : '';
  const totEl = $('#r-total'); $('b', totEl).textContent = fmt(finalTotal);
  const comm = $('.comm'); comm.classList.remove('show', 'done'); $('#comm-text').textContent = ''; commLines = []; document.body.classList.remove('detail'); $('#btn-detail').textContent = 'くわしく';
  ['#adv', '#how', '#res-btns', '#title-card'].forEach(s => { $(s).hidden = true; $(s).classList.remove('show'); });
  [tesEl, dedEl, totEl].forEach(e => e.classList.remove('show')); $$('.tbl tr.rw').forEach(e => e.classList.remove('show'));
  $('#s-result').scrollTop = 0;
  const quick = !!dbg.instant, pace = ms => quick ? Promise.resolve() : sleep(ms);
  await pace(200);
  $$('.rw', tb).forEach(tr => tr.classList.add('show'));   // 1 行ずつめくらず、一度に出す
  tesEl.classList.add('show'); $$('.pcs1', pcsBox).forEach(p => p.classList.add('show')); dedEl.classList.add('show'); totEl.classList.add('show'); A.play('click');
  await pace(200);
  if (!alive()) return;
  // 解説（Adaption）
  comm.classList.add('show');
  let lines; try { lines = AI?.commentaryFor ? await withTimeoutNull(AI.commentaryFor({ ...sc, pcs: finalPcs, total: finalTotal }, log), 8000) : null; } catch (e) { lines = null; }
  if (!Array.isArray(lines) || !lines.length) { try { lines = G.commentary({ ...sc, pcs: finalPcs, total: finalTotal }, log); } catch (e) { lines = ['おつかれさまでした']; } }
  commLines = (Array.isArray(lines) ? lines : [String(lines)]).filter(Boolean);
  const text = shortSent(commLines[0] || '', 46), p = $('#comm-text'); p.style.whiteSpace = 'pre-wrap';
  for (let i = 0; i <= text.length; i++) { if (!alive()) return; if (quick) { p.textContent = text; break; } p.textContent = text.slice(0, i); await sleep(22); }
  comm.classList.add('done'); renderComm();
  const sc2 = { ...sc, pcs: finalPcs, total: finalTotal };
  $('#adv-list').innerHTML = adviceFor(sc2, log).map(a => `<div class="advc">${a.title ? `<b>${a.title}</b>` : ''}<p>${shortSent(a.text, 38)}</p>${a.gain ? `<span class="gain">構成点 ${a.gain}</span>` : ''}</div>`).join('');
  if ((log.elements || []).some(x => x.result?.fall)) notesBook().learn('fall');
  $('#how').querySelector('h3').innerHTML = `観戦ノート <small>テレビで試合を見るときのチェックリスト（${notesBook().count()} / ${notesBook().total}）</small>`;
  $('#how-list').innerHTML = notesBook().html();
  if (0) $('#how-list').innerHTML = HOW.map(h => { const title = typeof h === 'string' ? h.split('：')[0] : (h.title || ''); const body = typeof h === 'string' ? h.split('：').slice(1).join('：') : (h.body || h.text || ''); return `<li><details><summary>${title}</summary><p>${body}</p></details></li>`; }).join('');
  const t = rp.gstats.n ? LD.titleFor(rp.gstats) : '';
  if (t) $('#title-card').innerHTML = `<small>あなたの称号（ジャッジ予想 ${rp.gstats.hits} / ${rp.gstats.n} 当たり）</small><h3>${t}</h3>`;
  // アドバイス・観戦ノート・称号は出さない（簡潔に）
  for (const s of ['#res-btns']) { $(s).hidden = false; void $(s).offsetWidth; $(s).classList.add('show'); await pace(200); }
}
$('#btn-retry').onclick = () => { A.play('click'); startPerformance(); };
$('#btn-rebuild').onclick = () => { A.play('click'); openBuilder(); };
$('#btn-rereplay').onclick = () => { A.play('click'); enterReplay(); };
$('#btn-home').onclick = () => { A.play('click'); goto('title'); };

/* ============================ 起動 ============================ */
S.setMode('title'); renderStats();
window.__game = { goto }; window.__scene = sceneApi;   // 試すとき用
(function tagLoop() {
  requestAnimationFrame(tagLoop);
  const tg = $('#tag'); let p = null;
  if (['perform', 'replay', 'reveal'].includes(current) && S.has('getPlayerScreenPos')) { try { p = sceneApi.getPlayerScreenPos(); } catch (e) { p = null; } }
  if (p && p.visible && isFinite(p.x) && isFinite(p.y)) { tg.hidden = false; tg.style.transform = `translate(${p.x}px,${p.y - 6}px) translate(-50%,-100%)`; } else tg.hidden = true;
})();
function fakeRun(keep = false) {
  if (!keep || !program.length) { restoreSlots(); if (slots.filter(Boolean).length < PROGRAM_SIZE) autoFill(true); program = slots.map(elById); } const log = { elements: [], beatErrorsMs: [60, 90, 200, 40, 310, 20], stops: 0 }; lastRec = []; let st = 100;
  program.forEach((el, i) => { const result = G.resolveElement(el, { grade: ['perfect', 'good', 'great'][i % 3], stamina: st }); st = result.staminaAfter ?? st - el.stamina; log.elements.push({ el, result }); if (result.fall) log.stops++; lastRec.push({ type: el.type, el, result, seed: 7 + i }); });
  lastLog = log; lastScores = G.computeScores(log); progressed = false;
}
{
  const h = location.hash.slice(1);
  if (h) drawFaces();
  const D0 = () => { dbg.instant = true; };
  if (h === 'role') goto('role');
  else if (h === 'builder') openBuilder();
  else if (h === 'watch') startWatch();
  else if (h === 'perform') { restoreSlots(); autoFill(true); program = slots.map(elById); startPerformance(); }
  else if (h === 'replay') { fakeRun(); coachGate().then(() => enterReplay()); }
  else if (h === 'bow') { fakeRun(); goto('perform'); S.setPair('player'); S.setCamera('broadcast'); S.reset(); skipToBow(true); }
  else if (h === 'judge') { D0(); fakeRun(); enterReplay({ still: 1, tab: 'judge' }); }
  else if (h === 'cmp') { D0(); fakeRun(); enterReplay({ still: 1, tab: 'cmp', startAfter: true }); }
  else if (h === 'guess') { D0(); fakeRun(); enterReplay({ still: 1, tab: 'guess' }); }
  else if (h === 'ask') { D0(); fakeRun(); enterReplay({ still: 1, tab: 'ask' }); setTimeout(() => ask('なぜこの点？'), 300); }
  else if (h === 'badresult') { D0(); save.lastProgram = ['3T', '3T+2T', '5ALi3', '2Tw3', '3STh', 'FiDs3', 'StSq3']; fakeRun(); lastScores = G.computeScores(lastLog); progressed = true; (async () => { const sc = lastScores; const t = ++resultToken; await fillSheet(t, sc, lastLog, sc.pcs, sc.total, null, sc.pcs.sum, sc.pcs.factor, sc.pcs.total, dedVal(sc.deductions)); })(); }
  else if (h === 'badreplay') { D0(); save.lastProgram = ['3T', '3T+2T', '5ALi3', '2Tw3', '3STh', 'FiDs3', 'StSq3']; fakeRun(); enterReplay({ still: 1, tab: 'judge' }); }
  else if (h === 'kc') { D0(); fakeRun(); showResult(); }
  else if (h === 'kcroll') { fakeRun(); showResult(); }
  else if (h === 'result') { D0(); fakeRun(); lastScores = G.computeScores(lastLog); progressed = true; (async () => { const sc = lastScores; const t = ++resultToken; await fillSheet(t, sc, lastLog, sc.pcs, sc.total, null, sc.pcs.sum, sc.pcs.factor, sc.pcs.total, dedVal(sc.deductions)); })(); }
}

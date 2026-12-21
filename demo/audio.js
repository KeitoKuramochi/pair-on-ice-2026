// 効果音（./sounds/ の実録音）と BGM（実録音のワルツ。ファイルが無いときだけ Web Audio 生成のワルツ）。
// 出典・ライセンスは sounds/CREDITS.md。initAudio() を呼ぶまで一切鳴らさない。

let ctx = null, master = null, sfxBus = null, muted = false;
const buffers = {};            // name -> AudioBuffer（欠けていても可）
let initPromise = null;

const FILES = {
  spin: 'spin.mp3', fall: 'fall.mp3', applause: 'applause.mp3', cheer: 'cheer.mp3',
  perfect: 'perfect.mp3', good: 'good.mp3', miss: 'miss.mp3', click: 'click.mp3',
  move: 'move.mp3', shutter: 'shutter.mp3', fanfare: 'fanfare.mp3', tick: 'tick.mp3',
  jump_1: 'jump_1.mp3', jump_2: 'jump_2.mp3', jump_3: 'jump_3.mp3',
  land_1: 'land_1.mp3', land_2: 'land_2.mp3', land_3: 'land_3.mp3',
  glide: 'glide.ogg',
  gasp: 'gasp.mp3', applause_long: 'applause_long.mp3', select: 'select.mp3',
};
// 効果音は基本 0.55 倍、UI 音はさらに控えめ、拍手・歓声は中くらい
const GAIN = {
  jump: 0.55, land: 0.55, fall: 0.55, spin: 0.5, applause: 0.6, cheer: 0.55, fanfare: 0.6,
  perfect: 0.35, good: 0.3, miss: 0.3, click: 0.25, move: 0.2, shutter: 0.45, tick: 0.2,
  gasp: 0.5, applause_long: 0.55, select: 0.22,
};
const PITCH_VAR = { jump: 0.05, land: 0.05 };

async function loadOne(key, file) {
  try {
    const res = await fetch('./sounds/' + file);
    if (!res.ok) return false;
    const arr = await res.arrayBuffer();
    buffers[key] = await new Promise((ok, ng) => ctx.decodeAudioData(arr, ok, ng));
    return true;
  } catch (e) { return false; /* 欠けた・壊れたファイルは無視 */ }
}

// 実録音 BGM（sounds/bgm.ogg → 無ければ bgm.mp3）と拍の表（sounds/bgm.json）。どれが欠けても動く。
// 測定値（bgm.json が無いときの既定）: 約 185.3 BPM の 3 拍子、最初の拍は 0.1285 秒。
const BGM_META = { bpm: 185.28, firstBeat: 0.1285 };
let bgmBeats = null;           // 1 周ぶんの小節頭の時刻（秒、ファイル先頭基準）。ゲームは 1 小節 = 1 拍で数える
let bgmFine = null;            // 4分音符ごとの拍の時刻（細かい拍）
let bgmFineBpm = BGM_META.bpm; // 曲のテンポ（4分音符 BPM）
async function loadBGM() {
  if (!(await loadOne('bgm', 'bgm.ogg')) && !(await loadOne('bgm', 'bgm.mp3'))) return;
  let meta = null;
  try { const r = await fetch('./sounds/bgm.json'); if (r.ok) meta = await r.json(); } catch (e) {}
  const dur = buffers.bgm.duration;
  let beats = meta && Array.isArray(meta.beats) ? meta.beats.filter((t) => t >= 0 && t <= dur - 0.9) : [];
  if (beats.length < 8) {   // 拍の表が無い・壊れている: 測定済みテンポの等間隔で代用
    const sec = 60 / ((meta && meta.bpm) || BGM_META.bpm), t0 = (meta && meta.firstBeat) ?? BGM_META.firstBeat;
    beats = [];
    for (let t = t0; t <= dur - 0.9; t += sec) beats.push(t);
  }
  // 小節頭 = 拍番号 mod 3 が downbeatPhase のもの（bgm.json の downbeatPhase: 曲全体でオンセットが最も強い位相。推定で確度は低い）
  const ph = (meta && Number.isInteger(meta.downbeatPhase)) ? meta.downbeatPhase % 3 : 0;
  bgmFine = beats;
  bgmFineBpm = (meta && meta.bpm) || BGM_META.bpm;
  bgmBeats = beats.filter((_, i) => i % 3 === ph);
}

// 何度呼ばれても AudioContext と読み込みは 1 回だけ。
// initPromise は await より前に入れる（resume を待つ間に 2 回目が来ると、AudioContext が 2 つできて音が二重になるため）。
export function initAudio() {
  if (initPromise) { try { ctx.resume().catch(() => {}); } catch (e) {} return initPromise; }
  const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!AC) return Promise.resolve();
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = muted ? 0 : 1; master.connect(ctx.destination);
  sfxBus = ctx.createGain(); sfxBus.connect(master);
  const resumed = (async () => { try { await ctx.resume(); } catch (e) {} })();
  initPromise = resumed.then(() => Promise.all([loadBGM(), ...Object.entries(FILES).map(([k, f]) => loadOne(k, f))]))
    .then(() => { if (buffers.glide) buffers.glide = makeSeamless(buffers.glide); });
  return initPromise;
}

// 末尾を頭にクロスフェードして継ぎ目のないループ用バッファを作る
function makeSeamless(buf) {
  const xf = Math.min(Math.floor(buf.sampleRate * 0.15), Math.floor(buf.length / 3));
  const len = buf.length - xf;
  const out = ctx.createBuffer(buf.numberOfChannels, len, buf.sampleRate);
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const src = buf.getChannelData(c), dst = out.getChannelData(c);
    dst.set(src.subarray(0, len));
    for (let i = 0; i < xf; i++) {
      const t = i / xf;
      dst[i] = src[i] * Math.sin(t * Math.PI / 2) + src[len + i] * Math.cos(t * Math.PI / 2);
    }
  }
  return out;
}

// 同じ効果音が短い間に重ねて呼ばれたら 2 回目は鳴らさない（ボタンの処理と呼び先の両方で click を鳴らす、など）
const SFX_GAP = 0.06;   // 秒
const lastSfx = {};
export function play(name, vol = 1) {   // vol: 音量の倍率（拍手を小さめに鳴らすときなど）
  if (!ctx) return;
  const now = ctx.currentTime;
  if (now - (lastSfx[name] ?? -1) < SFX_GAP && ctx.state === 'running') return;
  lastSfx[name] = now;
  let key = name;
  if (name === 'jump' || name === 'land') key = `${name}_${1 + Math.floor(Math.random() * 3)}`;
  const buf = buffers[key] || (name === 'jump' || name === 'land' ? buffers[`${name}_1`] : null);
  if (!buf) return;
  const src = ctx.createBufferSource(); src.buffer = buf;
  const v = PITCH_VAR[name];
  if (v) src.playbackRate.value = 1 + (Math.random() * 2 - 1) * v;
  const g = ctx.createGain(); g.gain.value = (GAIN[name] ?? 0.5) * vol;
  src.connect(g); g.connect(sfxBus);
  src.start();
}

// ---------- 滑走音ループ ----------
let glide = null;
const fadingGlide = new Set();   // 止めている途中（フェードアウト中）の滑走音
export function startGlide() {
  if (!ctx || !buffers.glide || glide) return;
  cutFading(fadingGlide, (x) => x.g.gain, (x) => x.src);
  const src = ctx.createBufferSource(); src.buffer = buffers.glide; src.loop = true;
  src.loopStart = 0.02; src.loopEnd = buffers.glide.duration - 0.02;
  const g = ctx.createGain(); g.gain.setValueAtTime(0, ctx.currentTime);
  g.gain.linearRampToValueAtTime(0.22, ctx.currentTime + 0.4);
  src.connect(g); g.connect(sfxBus); src.start();
  glide = { src, g };
}
export function stopGlide() {
  if (!glide) return;
  const x = glide, { src, g } = x; glide = null;
  const t = ctx.currentTime;
  g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t);
  g.gain.linearRampToValueAtTime(0, t + 0.35);
  try { src.stop(t + 0.4); } catch (e) {}
  fadingGlide.add(x); src.addEventListener?.('ended', () => fadingGlide.delete(x));
}

// フェードアウト中の音を 0.08 秒で切る（止めた直後に同じ音を始めると、古い方の残りと新しい方が重なって聞こえるため）
function cutFading(set, gainOf, srcOf) {
  const t = ctx.currentTime;
  for (const x of set) {
    const g = gainOf(x);
    try { g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(0, t + 0.08); } catch (e) {}
    const s = srcOf(x); if (s) { try { s.stop(t + 0.1); } catch (e) {} }
  }
  set.clear();
}

// ---------- BGM（3 拍子ワルツを生成）----------
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
// ハ長調。1 小節ごとの [ベース, 和音(下から)]。I - vi - IV - V | I - vi - ii - V
const PROG = [
  [36, [60, 64, 67]], [33, [60, 64, 69]], [41, [60, 65, 69]], [31, [59, 62, 67]],
  [36, [60, 64, 67]], [33, [60, 64, 69]], [38, [59, 62, 65]], [31, [59, 62, 67]],
];
let bgm = null;   // { gain, timer, startT, beatSec, bpm, nextBeat, reverb }。鳴っている BGM は常にこの 1 本だけ
const fadingBGM = new Set();   // 止めている途中（フェードアウト中）の BGM

function makeImpulse(sec = 2.2, decay = 2.5) {
  const n = Math.floor(ctx.sampleRate * sec);
  const b = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, decay);
  }
  return b;
}

function pluck(dest, midi, t, vel, dur = 0.9) {
  const f = mtof(midi);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vel, t + 0.006);
  g.gain.exponentialRampToValueAtTime(vel * 0.25, t + 0.12);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  const o1 = ctx.createOscillator(); o1.type = 'sine'; o1.frequency.value = f;
  const o2 = ctx.createOscillator(); o2.type = 'triangle'; o2.frequency.value = f * 2; // 倍音で硬さを少し
  const g2 = ctx.createGain(); g2.gain.value = 0.25;
  o1.connect(g); o2.connect(g2); g2.connect(g); g.connect(dest);
  o1.start(t); o2.start(t); o1.stop(t + dur + 0.05); o2.stop(t + dur + 0.05);
}

function pad(dest, notes, t, dur) {
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(0.05, t + dur * 0.35);
  g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.25);
  lp.connect(g); g.connect(dest);
  for (const m of notes) for (const det of [-5, 5]) {
    const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = mtof(m - 12); o.detune.value = det;
    o.connect(lp); o.start(t); o.stop(t + dur + 0.3);
  }
}

function bass(dest, midi, t, dur) {
  const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = mtof(midi);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.28, t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.05);
}

function scheduleBeat(n, t) {
  const bar = Math.floor(n / 3), beat = n % 3;
  const [root, chord] = PROG[bar % PROG.length];
  const d = bgm.dry;
  if (beat === 0) {
    bass(d, root, t, bgm.beatSec * 1.8);
    pad(bgm.wet, chord, t, bgm.beatSec * 3);
    // 小節頭にやわらかいメロディ音（和音の上の音を少し揺らす）
    const mel = chord[(bar * 2) % 3] + 12;
    pluck(d, mel, t, 0.10, 1.2);
  } else {
    // 2・3 拍目は和音を分散して刻む
    const a = beat === 1 ? [chord[1], chord[2]] : [chord[0] + 12, chord[2]];
    pluck(d, a[0], t, 0.07);
    pluck(d, a[1], t + bgm.beatSec * 0.5 * 0.0, 0.05);
  }
}

// 実録音のワルツを流す（ループ）。beatInfo() は bgm.json の拍の表で正確に答える。
function startRealBGM() {
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0, ctx.currentTime);
  gain.gain.linearRampToValueAtTime(0.55, ctx.currentTime + 0.8);
  gain.connect(master);
  const src = ctx.createBufferSource(); src.buffer = buffers.bgm; src.loop = true;
  src.loopStart = 0; src.loopEnd = buffers.bgm.duration;
  src.connect(gain);
  const startT = ctx.currentTime + 0.15;   // ファイル先頭の再生開始（AudioContext 時刻）
  src.start(startT);
  bgm = { real: true, gain, src, startT, dur: buffers.bgm.duration, beats: bgmBeats, fine: bgmFine, fineBpm: bgmFineBpm, timer: null };
}

export function startBGM(bpm = 96) {
  if (!ctx || bgm) return;   // すでに鳴っていれば何もしない（二重に始めない）
  cutFading(fadingBGM, (x) => x.gain.gain, (x) => x.src);
  if (buffers.bgm && bgmBeats) return startRealBGM();
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0, ctx.currentTime);
  gain.gain.linearRampToValueAtTime(0.5, ctx.currentTime + 0.8);
  gain.connect(master);
  const dry = ctx.createGain(); dry.gain.value = 0.9; dry.connect(gain);
  const rev = ctx.createConvolver(); rev.buffer = makeImpulse();
  const wet = ctx.createGain(); wet.gain.value = 1;
  const send = ctx.createGain(); send.gain.value = 0.35;
  wet.connect(dry);                 // パッドはドライにも流す
  dry.connect(send); send.connect(rev); rev.connect(gain);
  const beatSec = 60 / bpm;
  bgm = { gain, dry, wet, rev, send, timer: null, bpm, beatSec, startT: ctx.currentTime + 0.15, nextBeat: 0 };
  const LOOKAHEAD = 0.35;
  const tick = () => {
    if (!bgm) return;
    while (bgm.startT + bgm.nextBeat * beatSec < ctx.currentTime + LOOKAHEAD) {
      scheduleBeat(bgm.nextBeat, bgm.startT + bgm.nextBeat * beatSec);
      bgm.nextBeat++;
    }
  };
  tick();
  bgm.timer = setInterval(tick, 25);
}

export function stopBGM() {
  if (!bgm) return;
  const b = bgm; bgm = null;
  clearInterval(b.timer);
  const t = ctx.currentTime;
  b.gain.gain.cancelScheduledValues(t); b.gain.gain.setValueAtTime(b.gain.gain.value, t);
  b.gain.gain.linearRampToValueAtTime(0, t + 0.8);
  if (b.src) { try { b.src.stop(t + 0.9); } catch (e) {} }
  fadingBGM.add(b);
  setTimeout(() => { fadingBGM.delete(b); try { b.gain.disconnect(); } catch (e) {} }, 3000);
}

// 音声時刻 → performance.now()/1000 基準へ
function audioToPerf(at) {
  if (ctx.getOutputTimestamp) {
    const ts = ctx.getOutputTimestamp();
    if (ts && ts.performanceTime > 0) return ts.performanceTime / 1000 + (at - ts.contextTime);
  }
  return performance.now() / 1000 + (at - ctx.currentTime);
}

// 実録音 BGM の n 番目の拍（再生開始からの秒）。1 周ごとに曲の長さぶんずらす。
function realBeatTime(n) {
  const { beats, dur } = bgm, N = beats.length;
  return Math.floor(n / N) * dur + beats[n % N];
}

export function beatInfo() {
  if (!ctx || !bgm) return { bpm: 0, beatSec: 0, nextBeatTime: 0, beatIndex: 0 };
  const nowA = ctx.getOutputTimestamp && ctx.getOutputTimestamp().contextTime > 0
    ? ctx.getOutputTimestamp().contextTime : ctx.currentTime;
  if (bgm.real) {
    // ゲームの「拍」= 小節の頭（約 0.97 秒）。生演奏でテンポは ±3% ゆれるので、時刻は表から、間隔は先の 2 小節の平均
    const pos = Math.max(0, nowA - bgm.startT), N = bgm.beats.length;
    const k = Math.floor(pos / bgm.dur), local = pos - k * bgm.dur;
    let i = 0; while (i < N && bgm.beats[i] < local) i++;
    const n = k * N + i;
    const t0 = realBeatTime(n), beatSec = (realBeatTime(n + 2) - t0) / 2;
    // bpm は曲の 4 分音符テンポ、fineBeatSec は 4 分音符 1 拍の秒数（参考）
    return { bpm: bgm.fineBpm, beatSec, nextBeatTime: audioToPerf(bgm.startT + t0), beatIndex: n, fineBeatSec: 60 / bgm.fineBpm };
  }
  const { startT, beatSec, bpm } = bgm;
  const idx = Math.max(0, Math.ceil((nowA - startT) / beatSec));
  return { bpm, beatSec, nextBeatTime: audioToPerf(startT + idx * beatSec), beatIndex: idx };
}

export function setMuted(m) {
  muted = !!m;
  if (master) master.gain.setTargetAtTime(muted ? 0 : 1, ctx.currentTime, 0.02);
}

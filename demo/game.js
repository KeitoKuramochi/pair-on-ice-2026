// 判定・採点・講評・学び。DOM にも three.js にも依存しない純粋なロジック。
import { spJudge, TYPE_LABEL, ELEMENTS } from './data.js';

const round2 = (x) => Math.round(x * 100) / 100 + 0; // -0 を 0 に
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const snap25 = (x) => clamp(Math.round(x * 4) / 4, 0, 10);

// ---------- タイミング判定 ----------
export function judgeTiming(errorMs) {
  if (errorMs == null || typeof errorMs !== 'number' || !Number.isFinite(errorMs)) {
    return { grade: 'miss', goeBonus: -2 };
  }
  const e = Math.abs(errorMs);
  if (e <= 50)  return { grade: 'perfect', goeBonus: 2 };
  if (e <= 110) return { grade: 'great',   goeBonus: 1 };
  if (e <= 190) return { grade: 'good',    goeBonus: 0 };
  return { grade: 'miss', goeBonus: -2 };
}

// ---------- 1 要素の結果 ----------
const GRADE_ADJ = { perfect: 0.12, great: 0.06, good: 0, miss: -0.35 };
const FALL_P = { jump: 0.65, throw: 0.75, twist: 0.5, lift: 0.4, deathspiral: 0.25, spin: 0.1, step: 0.1 }; // 失敗時に転倒になる確率
const GOE_SUCCESS_BASE = { perfect: 3, great: 2, good: 1, miss: 1 };
const GOE_FAIL_BASE = { perfect: -1, great: -1, good: -2, miss: -3 };

function staminaFactor(s) {
  const st = clamp(Number.isFinite(s) ? s : 100, 0, 100);
  if (st >= 40) return 1 - (100 - st) * 0.0005;        // 100→1.0, 40→0.97
  return 0.97 * Math.pow(st / 40, 1.5);                // 40 未満は強く下がる
}

export function resolveElement(el, { grade = 'good', stamina = 100, rng = Math.random } = {}) {
  const g = GRADE_ADJ[grade] !== undefined ? grade : 'miss';
  const p = clamp((el.rate + GRADE_ADJ[g]) * staminaFactor(stamina), 0.05, 0.98);
  const success = rng() < p;
  let fall = false, goe;
  if (success) {
    goe = GOE_SUCCESS_BASE[g];
    const r = rng();
    if (r < 0.25) goe += 1; else if (r > 0.85) goe -= 1;
    goe = clamp(goe, 1, 5);
  } else {
    fall = rng() < (FALL_P[el.type] ?? 0.5);
    if (fall) { goe = -5; }
    else {
      goe = GOE_FAIL_BASE[g];
      const r = rng();
      if (r < 0.2) goe += 1; else if (r > 0.8) goe -= 1;
      goe = clamp(goe, -3, -1);
    }
  }
  const goeScore = round2(el.bv * goe * 0.1);
  const total = round2(el.bv + goeScore);
  const staminaAfter = Math.max(0, round2(stamina - el.stamina * (fall ? 1.3 : 1)));
  return { success, fall, goe, bv: el.bv, goeScore, total, staminaAfter };
}

// ---------- 採点 ----------
export const PCS_FACTOR_DEFAULT = 1.33;

// 演技構成点の入力になる特徴量（computeScores / explainPCS / 学習データのプロンプトで共通）
export function pcsFeatures(log) {
  const items = log.elements || [];
  const n = Math.max(1, items.length);
  const falls = items.filter((x) => x.result.fall).length;
  const succ = items.filter((x) => x.result.success).length;
  const errs = (log.beatErrorsMs || []).filter((e) => Number.isFinite(e)).map(Math.abs);
  const meanErr = errs.length ? errs.reduce((a, b) => a + b, 0) / errs.length : 150;
  const stas = items.map((x) => x.result.staminaAfter).filter(Number.isFinite);
  const minSta = stas.length ? Math.min(...stas) : 50;
  const types = new Set(items.map((x) => x.el.type));
  let hardIdx = 0, hardBv = -1;
  items.forEach((x, i) => { if (x.el.bv > hardBv) { hardBv = x.el.bv; hardIdx = i; } });
  const late = items.length > 1 && hardIdx >= Math.floor(items.length / 2);
  return {
    n, falls, succ, meanErr: Math.round(meanErr), stops: log.stops || 0, minSta: Math.round(minSta),
    typeCount: types.size, late, hardName: items.length ? items[hardIdx].el.name : '', hardIdx,
  };
}

export function computeScores(log, factor = PCS_FACTOR_DEFAULT) {
  const items = log.elements || [];
  // ショートの決まり（Rule 620-1）: 無価値（nv）と、採点されない追加の要素（extra）は 0 点
  const sp = spJudge(items.map((x) => x.el));
  const rows = items.map(({ el, result }, i) => {
    const j = sp.items[i] || { status: 'ok', reason: '' };
    const base = { id: el.id, name: el.name, fall: !!result.fall, sp: j.status, spReason: j.reason };
    if (j.status !== 'ok') return { ...base, id: j.status === 'nv' ? el.id + '*' : el.id, bv: 0, goe: j.status === 'nv' ? -5 : 0, goeScore: 0, total: 0 };
    return { ...base, bv: result.bv, goe: result.goe, goeScore: result.goeScore, total: result.total };
  });
  const tes = round2(rows.reduce((a, r) => a + r.total, 0));
  const f = pcsFeatures(log);
  const errs = (log.beatErrorsMs || []).filter((e) => Number.isFinite(e)).map(Math.abs);
  const meanErr = errs.length ? errs.reduce((a, b) => a + b, 0) / errs.length : 150;
  const stas = items.map((x) => x.result.staminaAfter).filter(Number.isFinite);
  const minSta = stas.length ? Math.min(...stas) : 50;
  // 表現: 音楽とのずれが小さいほど高い + 成功率
  const pr = snap25(9.5 - meanErr * 0.024 + (f.succ / f.n - 0.5) * 1.0);
  // スケーティング技術: 停止・転倒で下がる、スタミナを使い切ると下がる
  const ss = snap25(8.25 - f.stops * 0.75 - f.falls * 0.75 - (minSta < 10 ? 1 : minSta < 25 ? 0.5 : 0));
  // 構成: 種類の多さ + いちばん難しい要素が後半
  const co = snap25(4.5 + f.typeCount * 0.6 + (f.late ? 0.75 : 0) - f.falls * 0.25);

  const sum = round2(pr + ss + co);
  const pcsTotal = round2(sum * factor);
  const deductions = round2(-1.0 * f.falls);
  const total = round2(tes + pcsTotal + deductions);
  return { rows, tes, pcs: { ss, co, pr, sum, factor, total: pcsTotal }, deductions, total, missing: sp.missing, spOk: sp.ok };
}

// ---------- 講評（ルールベースの仮実装）----------
// 注意: これは Adaption で学習・微調整したモデルに差し替えるまでの【ルールベースのプレースホルダ】。
// 関数の形（同期・string[] を返す）はそのままで中身だけ置き換える。
function pick(arr, seed) { return arr[Math.abs(seed) % arr.length]; }
const fmt = (x) => (x >= 0 ? '+' : '') + x;

export function commentary(scores, log) {
  const rows = scores.rows;
  const out = [];
  if (!rows.length) return ['演技の記録がありません。'];
  const seed = Math.round(scores.total * 100);
  const valid = rows.filter((r) => !r.sp || r.sp === 'ok');
  const vr = valid.length ? valid : rows;
  const best = vr.reduce((a, b) => (b.goe > a.goe || (b.goe === a.goe && b.bv > a.bv) ? b : a));
  const worst = vr.reduce((a, b) => (b.goe < a.goe ? b : a));
  const falls = rows.filter((r) => r.fall);

  // 1) 立ち上がり / 最高の要素
  if (best.goe >= 2) {
    out.push(pick([
      `${best.name}は高さも流れもあり、出来栄え${fmt(best.goe)}の大きな加点です。`,
      `見事でした、${best.name}。2 人の呼吸がぴたりと合って出来栄え${fmt(best.goe)}。`,
      `${best.name}が今日のハイライトでしょう。出来栄え${fmt(best.goe)}は妥当な評価です。`,
    ], seed));
  } else {
    out.push(pick([
      `全体として堅実な滑り出しで、いちばん良かったのは${best.name}（出来栄え${fmt(best.goe)}）でした。`,
      `大きな加点には届きませんでしたが、${best.name}はまとまっていました。`,
    ], seed));
  }

  // ショートの決まりに合わない構成（Rule 620-1）
  const bad = rows.filter((r) => r.sp && r.sp !== 'ok'), miss = scores.missing || [];
  if (bad.length || miss.length) {
    out.push(`ショートの決まりに合わない構成でした。${bad.length ? `${bad.map((r) => r.name).join('、')}は点になりません。` : ''}${miss.length ? `${miss.map((t) => TYPE_LABEL[t]).join('・')}が入っておらず、その分の点を取りこぼしています。` : ''}`);
  }

  // 2) 転倒 / 乱れ
  if (falls.length) {
    const f = falls[0];
    out.push(pick([
      `${f.name}で転倒。出来栄え-5に加え、1 点の減点が入ります。${falls.length > 1 ? `転倒は合計${falls.length}回でした。` : ''}`,
      `惜しいのは${f.name}の転倒です。挑戦は評価できますが、-5と減点で大きく響きました。`,
    ], seed + 1));
  } else if (worst.goe < 0) {
    out.push(`${worst.name}は着氷が乱れて出来栄え${fmt(worst.goe)}。転倒ではないので減点はありません。`);
  } else {
    out.push(pick(['ミスらしいミスはなく、減点もありません。', '転倒なし。安定した演技でした。'], seed + 2));
  }

  // 3) タイミング・構成
  const errs = (log.beatErrorsMs || []).filter(Number.isFinite).map(Math.abs);
  const mean = errs.length ? errs.reduce((a, b) => a + b, 0) / errs.length : null;
  if (mean != null) {
    if (mean <= 60) out.push(`音楽とのずれは平均${Math.round(mean)}ms。曲の拍とよく重なり、表現の点を押し上げています。`);
    else if (mean <= 130) out.push(`音楽とのずれは平均${Math.round(mean)}ms。ところどころ遅れる場面があり、表現は伸びしろがあります。`);
    else out.push(`音楽とのずれが平均${Math.round(mean)}msと大きく、2 人の動きと曲が噛み合いませんでした。`);
  }
  if ((log.stops || 0) > 0) out.push(`途中で${log.stops}回止まって流れが切れたのも、スケーティング技術のマイナスです。`);

  // 4) 総括
  out.push(`技術点${scores.tes.toFixed(2)}、演技構成点${scores.pcs.total.toFixed(2)}、減点${scores.deductions.toFixed(2)}で総合${scores.total.toFixed(2)}。` +
    (scores.pcs.co >= 7 ? '構成も工夫されていました。' : '要素の並びにもう一工夫あるとさらに良くなります。'));
  return out.length > 5 ? [...out.slice(0, 4), out[out.length - 1]] : out;
}

// ---------- 学び（初心者向け） ----------
const SAFETY = '安全のために：ヘルメット・手袋・膝や手首のプロテクターをつけ、必ずコーチ（指導者）のいる環境で練習しましょう。';
const COACH_PAIR = 'ペアの技は 2 人の息と専門の指導が必要で、独学は危険です。必ずコーチとパートナーといっしょに、まずはリンクの外で基礎から始めましょう。';

const JUMP_STEPS = [
  '前向きにまっすぐ滑る（バランスを取り、膝をやわらかく）',
  '片足で滑る（氷の上で 3 秒キープできるまで）',
  '両足でのジャンプ（バニーホップ）で、着氷の姿勢を覚える',
  'ワルツジャンプ（半回転）で、踏み切りと着氷のリズムをつかむ',
  'シングルジャンプ（トウループ）へ。ここからは必ずコーチに見てもらう',
];

function lessonFor(el) {
  const base = { elementId: el.id, title: `${el.name}に近づくために` };
  switch (el.type) {
    case 'jump':
      return { ...base, steps: [...JUMP_STEPS, SAFETY] };
    case 'step':
      return { ...base, steps: [
        '前向き・後ろ向きにまっすぐ滑る（止まらずに 1 周）',
        'スリーターン・モホークなど基本のターンを片足ずつ練習する',
        '曲を流してカウントに合わせ、同じステップを繰り返す',
        '2 人で手をつないで速さとタイミングをそろえる',
        SAFETY] };
    case 'spin':
      return { ...base, steps: [
        'リンクの外で、片足立ちのまま回る（バランス練習）',
        '氷の上で両足スピン（その場でくるっと回る）',
        '片足スピンへ。目線を一点に置いて軸を保つ',
        COACH_PAIR + '（ペアスピンは 2 人の軸と速さをそろえる練習が中心）',
        SAFETY] };
    case 'throw':
    case 'twist':
    case 'lift':
    case 'deathspiral': {
      const t = { throw: 'スロージャンプ', twist: 'ツイスト', lift: 'リフト', deathspiral: 'デススパイラル' }[el.type];
      return { ...base, steps: [
        COACH_PAIR,
        `リンクの外で、${t}に必要な体幹・柔軟・バランスのトレーニングをする`,
        '氷の上では、まず 2 人で手をつないで同じ速さで滑る（基本のホールド）',
        el.type === 'lift' ? '低い位置のリフトから、コーチの補助つきで少しずつ高さを上げる'
          : el.type === 'deathspiral' ? '男性は軸足を安定させ、女性は浅い姿勢から少しずつ深くする（必ずコーチの補助つき）'
          : '男性は女性を支える体勢、女性は踏み切りと着氷の姿勢を、陸上で何度も確認する',
        SAFETY] };
    }
    default:
      return { ...base, steps: ['コーチに相談して、基本の滑りから練習しましょう', SAFETY] };
  }
}

export function lessonsFor(scores, log) {
  const items = log.elements || [];
  const rowOf = (i) => scores.rows[i] || {};
  const struggled = items
    .map((x, i) => ({ el: x.el, goe: rowOf(i).goe ?? 0, fall: !!rowOf(i).fall, sp: rowOf(i).sp }))
    .filter((x) => (!x.sp || x.sp === 'ok') && (x.fall || x.goe <= 0))
    .sort((a, b) => (b.fall - a.fall) || (a.goe - b.goe));
  let chosen = struggled;
  if (!chosen.length && items.length) {
    const h = items.reduce((a, b) => (b.el.bv > a.el.bv ? b : a));
    chosen = [{ el: h.el }];
  }
  const seen = new Set();
  const out = [];
  for (const c of chosen) {
    if (seen.has(c.el.id)) continue;
    seen.add(c.el.id);
    out.push(lessonFor(c.el));
    if (out.length >= 3) break;
  }
  return out;
}

// =====================================================================
// v2 追加：実況・見どころ・点数の理由・アドバイス（ルールベース。ai.js 経由で Adaption に差し替え可）
// =====================================================================

// 実況での読み（アナウンサーふうの呼び方）
const SPOKEN_FAM = { Li3: 'グループ3、ヒップリフト', Li5A: 'グループ5、アクセルラッソーリフト', Li5R: 'グループ5、リバースラッソーリフト',
  FiDs: 'フォワードインサイドデススパイラル', BiDs: 'バックインサイドデススパイラル', combo: 'トリプルトウループ、ダブルトウループのコンビネーション' };
export const SPOKEN = Object.fromEntries(ELEMENTS.map((e) => [e.id, SPOKEN_FAM[e.fam] || e.name.replace(/（.*）/, '').replace('スロー ', 'スロー')]));

// 実況の言い回しのもと。実際の放送の言い回しを手本に、固有名詞を除いて整えたもの。
export const LIVE_POOL = {
  jump: {
    perfect: ['高さも流れもあって素晴らしい着氷です', 'とても綺麗に決まりました', '大きく綺麗に決まりました', '着氷までぴたりとそろっています'],
    good:    ['決まりました', 'まとまりました', '落ち着いています', 'しっかり降りました'],
    wobble:  ['少し乱れましたがこらえました', '着氷で少し体勢が崩れましたが大きなミスではありません', 'ランディングにもう少し余裕がほしいですね'],
    fall:    ['あっ、転倒！回転は足りていましたが着氷で崩れました', '着氷で転倒してしまいました。ここは痛いミスです', '惜しい、氷に手をついてしまいました'],
  },
  throw: {
    perfect: ['距離も高さも十分、流れのある着氷です', '大きく綺麗に決まりました', '迷いのない着氷です'],
    good:    ['流れが良かったです', 'しっかりまとめました', '決まりました'],
    wobble:  ['少し足がつきましたが大きなミスではありません', 'こらえました', '着氷が少し乱れましたがしっかり降りました'],
    fall:    ['着氷で転倒。スローは難しい要素です', 'あっと、転倒！女性が着氷で崩れました', '惜しい、回転が流れてしまいました'],
  },
  twist: {
    perfect: ['高く投げ上げて、キャッチもやわらかい。素晴らしいです', 'スピードもあり素晴らしかったです', '勢いがあって、空中の回転も美しい'],
    good:    ['落ち着いています', '安定しています', '決まりました'],
    wobble:  ['ランディングにもう少し余裕があるといいですね', 'キャッチが少し乱れましたがこらえました'],
    fall:    ['投げ上げの高さはありましたが、着氷でバランスを崩しました', 'あっ、キャッチで崩れて転倒です'],
  },
  lift: {
    perfect: ['スピードが全く落ちません。リンクを端から端まで大きくカバーしました', '軽やか。そしてスムーズ。素晴らしいです', '迷いが全くありません。スムーズです'],
    good:    ['スムーズです', '安定しています', 'ポジションの変化もしっかり決まりました'],
    wobble:  ['降ろす瞬間に少しふらつきました', 'ポジションの変化で少し間が空きました'],
    fall:    ['降ろす際にバランスを崩してしまいました', 'あっ、リフトの降りで転倒です'],
  },
  spin: {
    perfect: ['綺麗ですね。回転のタイミングがよく合っています', 'スピンでのシンクロが素晴らしい', '最後まで軸がぶれません'],
    good:    ['回転の速さが保てています', 'しっかり回りました', '決まりました'],
    wobble:  ['少し回転のタイミングに乱れが見られますが、ここで修正できました', '途中で軸が少しぶれました'],
    fall:    ['バランスを崩してしまいました'],
  },
  deathspiral: {
    perfect: ['スピードが安定しています。ポジションがしっかり取れています', '深く、そして速く回っています'],
    good:    ['よく回っています', 'ポジションがしっかり取れています', '決まりました'],
    wobble:  ['少し軸がぶれましたが持ちこたえました', '回転が少し遅くなりました'],
    fall:    ['軸が崩れてしまいました'],
  },
  step: {
    perfect: ['曲にもよく合っています。スピードと解放感にあふれています', '2 人の距離の近さが際立ちます', '全体から力強さを感じます'],
    good:    ['しっかり刻んでいます', 'よく合わせました', '決まりました'],
    wobble:  ['ターンのタイミングが少しずれました', '途中で少し流れが止まりかけました'],
    fall:    ['ステップの途中で転倒してしまいました'],
  },
};
export const LIVE_OPENERS = ['演技冒頭の要素は', '最初の要素は', '最初はこの要素から入ります。'];
export const LIVE_MIDDLE = ['', '', 'さあ、次は', '続いて', '次が'];
export const LIVE_LAST = ['これで最後の要素です。', '最後の要素。', 'フィニッシュへ向けて、'];
export const LIVE_TIRED = '終盤、スタミナの消耗も気になります。';
export const LIVE_STREAK = 'ここまで全ての要素にいい評価がつきそうです。';

export const KIND_JA = { perfect: '完璧', good: '成功', wobble: '乱れ', fall: '転倒' };
export function liveKind(result) {
  if (result.fall) return 'fall';
  if (!result.success || result.goe <= 1) return 'wobble';
  if (result.goe >= 3) return 'perfect';
  return 'good';
}
// 事前生成用の代表的な結果（kind → result）
export const KIND_RESULT = {
  perfect: { success: true, fall: false, goe: 3 }, good: { success: true, fall: false, goe: 2 },
  wobble: { success: false, fall: false, goe: -2 }, fall: { success: false, fall: true, goe: -5 },
};

const hashStr = (s) => { let h = 7; for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) | 0; return Math.abs(h); };

// 1 行の実況。ctx = { index, total, stamina, combo, variant? }
export function liveCall(el, result, ctx = {}) {
  const idx = ctx.index ?? 0, total = ctx.total ?? 7;
  const kind = liveKind(result);
  const pool = (LIVE_POOL[el.type] || LIVE_POOL.jump)[kind];
  const seed = hashStr(el.id) + idx * 13 + (ctx.variant || 0) * 7 + (result.goe + 5);
  const tail = pool[seed % pool.length];
  const spoken = SPOKEN[el.id] || el.name;
  let head = '';
  if (idx === 0) head = LIVE_OPENERS[seed % LIVE_OPENERS.length];
  else if (idx === total - 1 && total > 1) head = LIVE_LAST[seed % LIVE_LAST.length];
  else head = LIVE_MIDDLE[seed % LIVE_MIDDLE.length];
  const sep = kind === 'fall' ? '、' : (seed % 3 === 0 ? '。' : '、');
  let line = `${head}${spoken}${sep}${tail}${/[。！？]$/.test(tail) ? '' : '。'}`;
  if (kind !== 'fall' && (ctx.stamina ?? 100) < 30 && idx >= 3) line += LIVE_TIRED;
  else if (kind === 'perfect' && (ctx.combo || 0) >= 3) line += LIVE_STREAK;
  return line;
}

// ---------- ここを見る ----------
const WATCH = {
  jump: ['回転が足りているか（着氷で氷に降りたときの向き）', '着氷のあとに流れ（スピード）が残っているか', '2 人の踏み切りと着氷がそろっているか'],
  throw: ['投げの距離と高さが十分か', '女性の回転が足りて、着氷が流れているか', '男性が投げたあとの滑り（流れ）が止まっていないか'],
  twist: ['女性の高さと空中の回転の速さ', '男性のキャッチがやわらかいか', '着氷のあとスピードが落ちていないか'],
  lift: ['女性の姿勢・ポジションが安定しているか', 'スピードを保ったままリンクを大きく使えているか', '降ろす瞬間まで滑りが止まらないか'],
  spin: ['2 人の軸と回転の速さがそろっているか', '姿勢を変えても速さが落ちないか', '最後までぶれずに回り切れるか'],
  deathspiral: ['女性の頭が氷に近づく深さ', '男性の軸が安定して円を描けているか', '回転のスピードが最後まで保たれているか'],
  step: ['曲の拍に合ったステップか', '2 人の動きとターンのタイミングがそろっているか', 'スピードを保ったまま止まらずに滑れているか'],
};
export function watchPoints(el) {
  return (WATCH[el.type] || WATCH.jump).slice(0, 3);
}

// ---------- 点数の理由 ----------
const sgn = (x) => (x >= 0 ? '+' : '') + x;
const f2 = (x) => Number(x).toFixed(2);
export function explainRow(row, el, result) {
  if (row.sp === 'nv') return `基礎点 0（記号 *）。${row.spReason}。本物のショートでは、決められていない要素を滑ると、その枠はふさがったまま点にならない。${row.fall ? '転倒の 1.00 の減点は別に入ります。' : ''}`;
  if (row.sp === 'extra') return `基礎点 0。${row.spReason}。本物のショートでは、追加の要素は採点されない。${row.fall ? '転倒の 1.00 の減点は別に入ります。' : ''}`;
  const goe = result?.goe ?? row.goe, bv = row.bv, gs = row.goeScore, tot = row.total;
  const head = `基礎点 ${f2(bv)} ＋ 出来栄え点 ${gs >= 0 ? '+' : ''}${f2(gs)}（出来栄え ${sgn(goe)}、基礎点の ${Math.abs(goe) * 10}%）＝ ${f2(tot)}。`;
  let why;
  if (row.fall) why = '転倒は出来栄え -5 で、さらに演技全体から 1.00 の減点が別に入ります。';
  else if (goe < 0) why = '転倒ではありませんが、着氷や姿勢の乱れで出来栄えが下がりました。';
  else if (goe === 0) why = '必要な条件は満たした標準の出来栄えです。';
  else if (goe <= 2) why = '流れや 2 人のそろいに良い点があり、加点になりました。';
  else why = '高さ・流れ・そろいがそろった、大きな加点です。';
  return `${head}${why}`;
}

export function explainPCS(pcs, log) {
  const f = pcsFeatures(log);
  const ss = f.stops + f.falls === 0
    ? `止まらず滑り切れたため、${pcs.ss.toFixed(2)} と高めです。`
    : `${[f.stops ? `途中の停止 ${f.stops} 回` : '', f.falls ? `転倒 ${f.falls} 回` : ''].filter(Boolean).join('・')}が滑りの流れを切り、${pcs.ss.toFixed(2)} になりました。` +
      (f.minSta < 25 ? 'スタミナを使い切ったことも響いています。' : '');
  const co = `${f.typeCount >= 7 ? 'ショートの 7 種類がそろい、' : `要素の種類は ${f.typeCount} 種類、`}いちばん難しい${f.hardName ? `「${f.hardName}」` : '要素'}は` +
    `${f.late ? '後半' : '前半'}に置かれ、${pcs.co.toFixed(2)}。` + (f.late ? '見せ場を後半に積む構成が評価されました。' : '難しい技を後半に置くと構成点が伸びます。');
  const pr = `音楽とのずれは平均 ${f.meanErr}ms、成功は ${f.n} 要素中 ${f.succ}。${pcs.pr.toFixed(2)} は` +
    (f.meanErr <= 60 ? '曲の拍によく乗れた表現です。' : f.meanErr <= 130 ? '拍に遅れる場面があった分の評価です。' : '音楽との噛み合いが弱かった評価です。');
  return { ss, co, pr };
}

// ---------- 演技構成点アドバイス ----------
// 返り値: [{ title, text, component:'ss'|'co'|'pr', gain:'+0.5〜1.0' }]（gain は合計点の目安）
export function adviceForPCS(scores, log) {
  const f = pcsFeatures(log);
  const fac = scores.pcs.factor ?? PCS_FACTOR_DEFAULT;
  const gainStr = (pcsPts) => {
    const hi = Math.max(0.2, Math.round(pcsPts * fac * 10) / 10);
    const lo = Math.max(0.1, Math.round(pcsPts * fac * 6) / 10);
    return `+${lo.toFixed(1)}〜${hi.toFixed(1)}`;
  };
  const out = [];
  if (f.meanErr > 60) {
    const d = Math.min(scores.pcs.pr < 10 ? (f.meanErr - 40) * 0.024 : 0, 3);
    out.push({ component: 'pr', gainVal: d,
      title: '拍に合わせてタップする',
      text: `音楽とのずれが平均 ${f.meanErr}ms でした。ビートマーカーが的に重なる瞬間を目で追い、60ms 以内（パーフェクトの目安は 50ms）を目指すと表現点が上がります。`,
      gain: gainStr(d) });
  }
  if (f.falls > 0) {
    const d = f.falls * 1.0;
    out.push({ component: 'ss', gainVal: d,
      title: '転倒を減らして流れを守る',
      text: `転倒 ${f.falls} 回は、減点（1 回 -1.00）に加え、スケーティング技術と構成の点も下げています。難しい技はスタミナが十分なときに、確実性の高い技（率の高い要素）で土台を作りましょう。`,
      gain: gainStr(d) });
  }
  if (f.stops > 0) {
    const d = f.stops * 0.75;
    out.push({ component: 'ss', gainVal: d,
      title: '途中で止まらず滑り続ける',
      text: `途中の停止が ${f.stops} 回ありました。要素の間の滑りでもリズムを切らさないことが、スケーティング技術の点になります。`,
      gain: gainStr(d) });
  }
  if (f.minSta < 25) {
    const d = f.minSta < 10 ? 1 : 0.5;
    out.push({ component: 'ss', gainVal: d,
      title: 'スタミナの配分を考える',
      text: `最低スタミナは ${f.minSta} まで下がりました。体力を食うリフトや大技を続けず、間にスピンやステップをはさんで回復させましょう。`,
      gain: gainStr(d) });
  }
  if (!f.late) {
    out.push({ component: 'co', gainVal: 0.75,
      title: '最難関の技を後半に置く',
      text: `いちばん難しい${f.hardName ? `「${f.hardName}」` : '技'}が前半にありました。後半に置くと、盛り上がりを作る構成として評価されます（スタミナ配分にも注意）。`,
      gain: gainStr(0.75) });
  }
  out.sort((a, b) => b.gainVal - a.gainVal);
  const res = out.slice(0, 4).map(({ gainVal, ...r }) => r);
  if (!res.length) res.push({ component: 'pr', title: '完成度が高い演技', text: '3 項目とも大きな減点要素がありません。さらに上を狙うなら、技の難度を上げつつ、拍へのタップを 50ms 以内にそろえましょう。', gain: '+0.1〜0.3' });
  return res;
}

// ---------- Adaption 用のプロンプト（学習データと実運用で同じ形式を使う）----------
export function livePrompt(el, result, ctx = {}) {
  const kind = liveKind(result);
  return `【実況】ペア・ショート／${(ctx.index ?? 0) + 1}/${ctx.total ?? 7}番目／要素: ${el.id}（${SPOKEN[el.id] || el.name}）／結果: ${KIND_JA[kind]}／出来栄え: ${sgn(result.goe)}／スタミナ: ${Math.round(ctx.stamina ?? 100)}／連続成功: ${ctx.combo ?? 0}`;
}
export const GRADE_JA = { perfect: 'パーフェクト', great: 'グレート', good: 'グッド', miss: 'ミス' };
// ex = { grade, stamina }（任意。あれば解説の根拠になる）
export function explainPrompt(el, result, ex = {}) {
  return `【解説】要素: ${el.id}（${el.name}）／基礎点: ${f2(el.bv)}／出来栄え: ${sgn(result.goe)}／転倒: ${result.fall ? 'あり' : 'なし'}` +
    (ex.grade ? `／タイミング: ${GRADE_JA[ex.grade]}` : '') + (ex.stamina != null ? `／スタミナ: ${Math.round(ex.stamina)}` : '');
}
function featureLine(log) {
  const f = pcsFeatures(log);
  return `音楽とのずれ平均: ${f.meanErr}ms／途中の停止: ${f.stops}回／転倒: ${f.falls}回／成功: ${f.succ}/${f.n}／最低スタミナ: ${f.minSta}／要素の種類: ${f.typeCount}／最難関の位置: ${f.late ? '後半' : '前半'}`;
}
export function pcsPrompt(log) { return `【芸術点】ペア・ショート／${featureLine(log)}`; }
export function advicePrompt(log) { return `【アドバイス】ペア・ショート／${featureLine(log)}`; }
export function commentaryPrompt(scores, log) {
  const els = scores.rows.map((r) => `${r.id} ${sgn(r.goe)}`).join(', ');
  return `【総合】ペア・ショート／要素: ${els}／${featureLine(log)}／技術点 ${f2(scores.tes)}／演技構成点 ${f2(scores.pcs.total)}／減点 ${f2(scores.deductions)}`;
}

// モデル出力（pcsPrompt への completion）の解析。失敗したら null
export function parsePCSCompletion(text) {
  const m = /スケーティング技術\s*([\d.]+)\s*[／/]\s*構成\s*([\d.]+)\s*[／/]\s*表現\s*([\d.]+)/.exec(text || '');
  if (!m) return null;
  const v = [m[1], m[2], m[3]].map((x) => snap25(parseFloat(x)));
  if (v.some((x) => !Number.isFinite(x))) return null;
  const reasons = {};
  for (const [k, label] of [['ss', 'スケーティング技術'], ['co', '構成'], ['pr', '表現']]) {
    const r = new RegExp(`${label}の理由[:：]\\s*(.+)`).exec(text);
    if (r) reasons[k] = r[1].trim();
  }
  return { ss: v[0], co: v[1], pr: v[2], reasons };
}
// アドバイス出力（1 行 1 件「見出し｜本文｜ss|co|pr｜+a〜b」）の解析
export function parseAdviceCompletion(text) {
  const out = [];
  for (const line of String(text || '').split('\n')) {
    const p = line.split('｜');
    if (p.length >= 4 && ['ss', 'co', 'pr'].includes(p[2].trim())) out.push({ title: p[0].trim(), text: p[1].trim(), component: p[2].trim(), gain: p[3].trim() });
  }
  return out.length ? out : null;
}

// ---------- 出来栄え（GOE）の採点 prompt（AI ジャッジ席・学習前後の比較）----------
// ex = { grade, stamina }（任意）。結果は 成功／失敗／転倒（観客に見える結果）
export function judgePrompt(el, result, ex = {}) {
  const res = result.fall ? '転倒' : result.success ? '成功' : '失敗';
  return `【採点】ペア・ショート／要素: ${el.id}（${el.name}）／基礎点: ${f2(el.bv)}／結果: ${res}` +
    (ex.grade ? `／タイミング: ${GRADE_JA[ex.grade]}` : '') + (ex.stamina != null ? `／スタミナ: ${Math.round(ex.stamina)}` : '');
}
// 「出来栄え: +2」を含むモデル出力の解析。→ { goe, inRange, reason } か null
export function parseJudgeCompletion(text) {
  const m = /出来栄え[:：]?\s*([+＋\-−－]?)\s*(\d+)/.exec(String(text || ''));
  if (!m) return null;
  const n = parseInt(m[2], 10) * (/[-−－]/.test(m[1]) ? -1 : 1);
  const r = /(?:理由|根拠)[:：]\s*([^\n]+)/.exec(text);
  return { goe: n, inRange: n >= -5 && n <= 5, reason: r ? r[1].trim() : '' };
}

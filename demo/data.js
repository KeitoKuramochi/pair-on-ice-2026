// ペアスケートの要素データ（2026-27 シーズン、シニアペアのショートプログラム）。
// 基礎点(bv)は rules/2026-27/sov.csv（ISU Communication 2786）の値をそのまま書き写したもの（test_game.mjs で照合）。
// ショートは 7 種類を 1 つずつ入れる決まり（rules/2026-27/program.json の pairs_senior_sp、ISU Rule 620）。
// 比べるために、ショートでは使えない要素（連続ジャンプ、グループ 5 のリフト、後ろ向き内側のデススパイラル）も少し残す。sp:false で区別する。
// rate = 万全のときの成功率(0-1)、stamina = 消費(0-100)。この 2 つはゲームだけの数値で、種類ごとの同じ式で基礎点から決める（gameNums）。

// ショートの 7 つの必須要素（rules/2026-27/program.json の pairs_senior_sp）。順番は自由
export const SP_SLOTS = [
  { type: 'lift',        rule: 'グループ 3（腰を持つヒップリフト）のリフト' },
  { type: 'twist',       rule: 'ダブルかトリプルのツイスト' },
  { type: 'throw',       rule: 'ダブルかトリプルのスロー（種類は自由）' },
  { type: 'jump',        rule: 'ダブルかトリプルのソロジャンプ 1 本' },
  { type: 'spin',        rule: 'ペアスピンコンビネーション' },
  { type: 'deathspiral', rule: '前向き内側のデススパイラル' },
  { type: 'step',        rule: 'リンク全面を使うステップシークエンス' },
];
export const SP_TYPES = SP_SLOTS.map((s) => s.type);
export const TYPE_LABEL = { lift: 'リフト', twist: 'ツイスト', throw: 'スロー', jump: 'ジャンプ', spin: 'スピン', deathspiral: 'デススパイラル', step: 'ステップ' };

// ゲームだけの数値: 種類ごとに、基礎点が高いほど成功率が下がり、体力を多く使う
const RATE = { jump: [1.00, 0.055], throw: [1.02, 0.075], twist: [1.00, 0.04], lift: [1.10, 0.06], spin: [1.06, 0.04], deathspiral: [1.15, 0.07], step: [1.15, 0.065] };
const STAM = { jump: [3, 1.4], throw: [4, 1.8], twist: [4, 1.8], lift: [2, 2.6], spin: [2, 2], deathspiral: [2, 1.8], step: [3, 2.4] };
export function gameNums(type, bv) {
  const [r0, r1] = RATE[type], [s0, s1] = STAM[type];
  return { rate: Math.round(Math.min(0.97, Math.max(0.5, r0 - r1 * bv)) * 100) / 100, stamina: Math.round(s0 + s1 * bv) };
}

const JUMP = { T: ['トウループ', '後ろ外側のエッジで、つま先（トウ）を突いて踏み切り、同じ足で降りる'],
  S: ['サルコウ', '後ろ内側のエッジから、つま先を突かずに踏み切る'],
  Lo: ['ループ', '後ろ外側のエッジから、つま先を突かずに踏み切り、同じ足で降りる'],
  F: ['フリップ', '後ろ内側のエッジから、つま先を突いて踏み切る'],
  Lz: ['ルッツ', '後ろ外側のエッジから、つま先を突いて踏み切る'],
  A: ['アクセル', 'ただ 1 つ前向きに踏み切るジャンプ。回転は半回転多い'] };
const LV = (n) => `レベル${n}`;
const TIPS = {
  jump: '踏み切りの瞬間を 2 人でそろえる。高さより着氷の安定',
  throw: '投げられる側の踏み切りとタイミングを合わせる。着氷のあと流れを止めない',
  twist: '女性の高さと、男性のやわらかいキャッチ。まず安全に決めたい要素',
  lift: '降ろす瞬間まで姿勢と速度を保つ。長いほど体力を使う',
  spin: '2 人の回転速度と軸をそろえる。姿勢を変えても速さを落とさない',
  deathspiral: '女性の頭の深さと男性の軸の安定。回転が遅くならないように',
  step: '曲に合わせて 2 人の動きをそろえる。止まらないことが大事',
};
// FAMILIES: 作戦室の 1 枚のカード。vars = [id, 基礎点, 切り替えの表示, 名前]
// ng = ショートで使えない理由（sp:false のとき）
export const FAMILIES = [
  { fam: 'Li3', type: 'lift', label: 'グループ3リフト', sp: true, vlab: 'レベル',
    desc: '男性が女性の腰（か脚の上のほう）を持って頭の上まで持ち上げ、滑りながら回る',
    vars: [['3Li1', 3.90, '1'], ['3Li2', 4.30, '2'], ['3Li3', 4.70, '3'], ['3Li4', 5.10, '4']].map(([id, bv, v]) => [id, bv, v, `グループ3リフト（${LV(v)}）`]) },
  { fam: 'Li5A', type: 'lift', label: 'グループ5リフト（アクセルラッソー）', sp: false, ng: '2026-27 のショートのリフトはグループ 3 だけ。グループ 5 のリフトは条件に合わない',
    desc: '男性と女性が手と手を組み、女性を投げ縄のように振り上げて頭の上で支える',
    vars: [['5ALi3', 6.60, '3', 'グループ5リフト（アクセルラッソー・レベル3）']] },
  { fam: 'Li5R', type: 'lift', label: 'グループ5リフト（リバースラッソー）', sp: false, ng: '2026-27 のショートのリフトはグループ 3 だけ。グループ 5 のリフトは条件に合わない',
    desc: '手と手を組んだラッソー系のリフトで、後ろ向きの入りから持ち上げる',
    vars: [['5RLi4', 7.00, '4', 'グループ5リフト（リバースラッソー・レベル4）']] },
  { fam: '2Tw', type: 'twist', label: 'ダブルツイスト', sp: true, vlab: 'レベル',
    desc: '男性が女性を真上に投げ上げ、女性が空中で 2 回転、男性が受け止めて降ろす',
    vars: [1, 2, 3, 4].map((n, i) => [`2Tw${n}`, [2.80, 3.00, 3.20, 3.40][i], String(n), `ダブルツイスト（${LV(n)}）`]) },
  { fam: '3Tw', type: 'twist', label: 'トリプルツイスト', sp: true, vlab: 'レベル',
    desc: '男性が女性を真上に投げ上げ、女性が空中で 3 回転、男性が受け止めて降ろす',
    vars: [1, 2, 3, 4].map((n, i) => [`3Tw${n}`, [5.10, 5.40, 5.70, 6.00][i], String(n), `トリプルツイスト（${LV(n)}）`]) },
  ...[['T', 2.50, 4.40], ['S', 2.50, 4.40], ['Lo', 2.80, 5.00], ['F', 3.00, 5.30], ['Lz', 3.00, 5.30], ['A', 4.00, 6.00]].map(([k, b2, b3]) => ({
    fam: k + 'Th', type: 'throw', label: `スロー ${JUMP[k][0]}`, sp: true, vlab: k === 'A' ? '回転（＋半回転）' : '回転',
    desc: `男性が女性を投げ、女性が空中で回って 1 人で降りる。投げ方は${JUMP[k][0]}の踏み切り`,
    vars: [[`2${k}Th`, b2, '2', `スロー ダブル${JUMP[k][0]}`], [`3${k}Th`, b3, '3', `スロー トリプル${JUMP[k][0]}`]] })),
  ...[['T', 1.30, 4.20], ['S', 1.30, 4.30], ['Lo', 1.70, 4.90], ['F', 1.80, 5.30], ['Lz', 2.10, 5.90], ['A', 3.30, null]].map(([k, b2, b3]) => ({
    fam: k, type: 'jump', label: JUMP[k][0], sp: true, vlab: k === 'A' ? '回転（＋半回転）' : '回転',
    desc: `2 人が並んで、同時に同じ${JUMP[k][0]}を跳ぶ。${JUMP[k][1]}`,
    vars: [[`2${k}`, b2, '2', `ダブル${JUMP[k][0]}`], ...(b3 ? [[`3${k}`, b3, '3', `トリプル${JUMP[k][0]}`]] : [])] })),
  { fam: 'combo', type: 'jump', label: '連続ジャンプ', sp: false, ng: 'ショートのジャンプはソロジャンプ 1 本。連続ジャンプ（コンビネーション）は条件に合わない',
    desc: '2 人が並んで、トリプルトウループのすぐあとにダブルトウループを続けて跳ぶ。基礎点は 2 つの合計',
    vars: [['3T+2T', 5.50, '3', 'トリプルトウループ＋ダブルトウループ']] },
  { fam: 'PCoSp', type: 'spin', label: 'ペアコンビネーションスピン', sp: true, vlab: 'レベル',
    desc: '2 人が組んで同じ場所で回り、足を替え、姿勢も変える',
    vars: [1, 2, 3, 4].map((n, i) => [`PCoSp${n}`, [3.30, 3.90, 4.40, 5.00][i], String(n), `ペアコンビネーションスピン（${LV(n)}）`]) },
  { fam: 'FiDs', type: 'deathspiral', label: '前向き内側のデススパイラル', sp: true, vlab: 'レベル',
    desc: '男性を軸に、女性が前向き・内側のエッジで氷すれすれまで体を倒して円を描く',
    vars: [1, 2, 3, 4].map((n, i) => [`FiDs${n}`, [2.90, 3.20, 3.50, 3.80][i], String(n), `前向き内側のデススパイラル（${LV(n)}）`]) },
  { fam: 'BiDs', type: 'deathspiral', label: '後ろ向き内側のデススパイラル', sp: false, ng: '2026-27 のショートのデススパイラルは前向き内側だけ。後ろ向き内側は条件に合わない',
    desc: '男性を軸に、女性が後ろ向き・内側のエッジで氷すれすれまで体を倒して円を描く',
    vars: [['BiDs4', 4.00, '4', '後ろ向き内側のデススパイラル（レベル4）']] },
  { fam: 'StSq', type: 'step', label: 'ステップシークエンス', sp: true, vlab: 'レベル',
    desc: '2 人で細かいステップとターンを続けながら、リンク全体を使って進む',
    vars: [1, 2, 3, 4].map((n, i) => [`StSq${n}`, [1.90, 2.70, 3.50, 4.10][i], String(n), `ステップシークエンス（${LV(n)}）`]) },
];

export const ELEMENTS = FAMILIES.flatMap((f) => f.vars.map(([id, bv, v, name]) => ({
  id, name, type: f.type, bv, ...gameNums(f.type, bv), desc: f.desc, tips: TIPS[f.type],
  fam: f.fam, variant: v, sp: f.sp, ...(f.sp ? {} : { ng: f.ng }),
})));
export const famOf = (id) => FAMILIES.find((f) => f.vars.some((v) => v[0] === id)) || null;

// 体力と成功率。体力がこの値を切るごとに、成功率に掛ける値が 1 段下がる（作戦室と演技中のバーの色もこれに合わせる）
export const STAMINA_ZONES = [
  { min: 60, f: 1.00, name: 'ふつう' },
  { min: 40, f: 0.92, name: '少し疲れ' },
  { min: 20, f: 0.80, name: '疲れ' },
  { min: 0, f: 0.62, name: 'へとへと' },
];
export const staminaZone = (s) => { const st = Math.min(100, Math.max(0, Number.isFinite(s) ? s : 100)); return STAMINA_ZONES.find((z) => st >= z.min) || STAMINA_ZONES[STAMINA_ZONES.length - 1]; };
export const staminaFactor = (s) => staminaZone(s).f;
export const PROGRAM_SIZE = 7;   // ペア ショートの要素数（rules/2026-27/program.json）
export const PCS_FACTOR = 1.33;  // ペア ショートの演技構成点の係数（rules/2026-27/program.json の pcs_factors）

// ---------- ショートの決まりで構成を判定する（ISU Rule 620-1）----------
// c) 決められていない要素が必須要素の代わりに滑られたら、その枠はふさがり、その要素は無価値（* / 点にならない）
// d) 追加の要素（同じ種類の 2 つ目以降など）は採点されず、ほかの種類の枠もふさがない
// 演技の順に見て、種類ごとに最初の 1 つがその枠に入る。
// → { items: [{ status: 'ok'|'nv'|'extra', reason }], missing: [種類], ok }
export function spJudge(list) {
  const els = list.map((x) => (typeof x === 'string' ? ELEMENTS.find((e) => e.id === x) : x));
  const used = new Set();
  const items = els.map((e) => {
    if (!e) return { status: 'extra', reason: '知らない要素' };
    if (used.has(e.type)) return { status: 'extra', reason: `ショートの${TYPE_LABEL[e.type]}は 1 つだけ。2 つ目は採点されない` };
    used.add(e.type);
    if (!e.sp) return { status: 'nv', reason: e.ng };
    return { status: 'ok', reason: '' };
  });
  const missing = SP_TYPES.filter((t) => !used.has(t));
  return { items, missing, ok: els.length === PROGRAM_SIZE && !missing.length && items.every((x) => x.status === 'ok') };
}

// ---------- v2 追加 ----------
// 見る→遊ぶ→見直す→わかる の「わかる」で出す、スケートの見方 3 つのまとめ
export const HOW_TO_WATCH = [
  { title: '技の点は「基礎点＋出来栄え」',
    body: '技ごとに難しさで決まる基礎点があり、そこに出来栄え（-5〜+5）の加点・減点が乗ります。難しい技ほど基礎点は高いですが、失敗すると出来栄えで大きく削られます。' },
  { title: '見るのは「着氷の流れ」と「2人のそろい」',
    body: '回転が足りたかだけでなく、着氷のあとに流れが残るか、踏み切り・回転・ポジションが 2 人でそろっているかが出来栄えを左右します。' },
  { title: '滑り全体は 3 項目で採点され、転倒は二重に響く',
    body: '演技構成点はスケーティング技術・構成・表現の 3 項目。転倒は出来栄え -5 に加えて 1 点の減点も入るので、攻めるときは「ミスのコスト」も一緒に考えます。' },
];

// 画面に出す、オリジナルのお手本ペア（実在の選手とは無関係）
export const CPU_PAIR = {
  name: 'ルナ＆ソラ',
  program: ['3Tw3', '3S', '3LoTh', 'PCoSp4', '3Li4', 'FiDs4', 'StSq4'],
  // 教材として、成功・小さな乱れ・高評価がまざる結果（scene.playElement にそのまま渡せる）
  results: [
    { success: true,  fall: false, goe: 3 },
    { success: true,  fall: false, goe: 2 },
    { success: false, fall: false, goe: -2 },
    { success: true,  fall: false, goe: 2 },
    { success: true,  fall: false, goe: 3 },
    { success: true,  fall: false, goe: 1 },
    { success: true,  fall: false, goe: 2 },
  ],
  beatErrorsMs: [40, 55, 35, 60, 45],
  stops: 0,
};

// ---------- 解放（アンロック）----------
// 最初は、ここに挙げていない要素が使える。7 種類それぞれに入門の選択肢がある（レベル 1〜2、ダブルのトウループとサルコウ）。
// ショートで使えない比べる用の技（グループ5リフト・連続ジャンプ・後ろ向きデススパイラル）は、決まりを学ぶために最初から置く。
// 条件は試算に合わせてある（入門の構成で合計 50〜60 点、技術点 19〜27 点。上の段の技を足すほど技術点が伸びる）
// UNLOCKS[i] = { key, label: 表示名, ids: 解放される要素, condition: 条件の日本語, test(stats) → boolean }
// stats = { plays, bestTotal, bestTES, bestPCS, perfectCount, noFallRuns }
const LVS = (fams, n) => fams.map((f) => f + n);
const LV_FAMS = ['3Li', '2Tw', 'PCoSp', 'FiDs', 'StSq'];
export const UNLOCKS = [
  { key: 'sp_lv3', label: 'レベル3（リフト・ダブルツイスト・スピン・デススパイラル・ステップ）', ids: LVS(LV_FAMS, 3), condition: '演技を 1 回終える', test: (s) => s.plays >= 1 },
  { key: 'sp_dbl', label: 'ダブルのループ・フリップ・ルッツ・アクセル（ジャンプとスロー）', ids: ['2Lo', '2F', '2Lz', '2A', '2LoTh', '2FTh', '2LzTh', '2ATh'], condition: '転倒なしで演技を 1 回終える', test: (s) => s.noFallRuns >= 1 },
  { key: 'sp_lv4', label: 'レベル4（リフト・ダブルツイスト・スピン・デススパイラル・ステップ）', ids: LVS(LV_FAMS, 4), condition: '演技を 3 回終え、技術点 26 点以上を出す', test: (s) => s.plays >= 3 && s.bestTES >= 26 },
  { key: 'sp_3TS', label: 'トリプルトウループ・トリプルサルコウ（ジャンプとスロー）', ids: ['3T', '3S', '3TTh', '3STh'], condition: '技術点 28 点以上を出す', test: (s) => s.bestTES >= 28 },
  { key: 'sp_3Lo', label: 'トリプルループ・スロー トリプルループ', ids: ['3Lo', '3LoTh'], condition: 'タイミングで「パーフェクト」を通算 5 回', test: (s) => s.perfectCount >= 5 },
  { key: 'sp_3Tw', label: 'トリプルツイスト', ids: ['3Tw1', '3Tw2', '3Tw3', '3Tw4'], condition: '合計点 62 点以上を出す', test: (s) => s.bestTotal >= 62 },
  { key: 'sp_3F', label: 'トリプルフリップ・スロー トリプルフリップ', ids: ['3F', '3FTh'], condition: '技術点 32 点以上を出す', test: (s) => s.bestTES >= 32 },
  { key: 'sp_3Lz', label: 'トリプルルッツ・スロー トリプルルッツ', ids: ['3Lz', '3LzTh'], condition: '技術点 35 点以上、かつ転倒なしで 2 回終える', test: (s) => s.bestTES >= 35 && s.noFallRuns >= 2 },
  { key: 'sp_3ATh', label: 'スロー トリプルアクセル', ids: ['3ATh'], condition: '合計点 68 点以上、かつ転倒なしで 3 回終える', test: (s) => s.bestTotal >= 68 && s.noFallRuns >= 3 },
];
const LOCKED_IDS = UNLOCKS.flatMap((u) => u.ids);
export const INITIAL_UNLOCKED = ELEMENTS.map((e) => e.id).filter((id) => !LOCKED_IDS.includes(id));

// バッジ。BADGES[i] = { id, label, desc, test(stats) → boolean }（stats は UNLOCKS と同じ）
export const BADGES = [
  { id: 'first',   label: 'はじめの一歩',   desc: '演技を 1 回終えた',               test: (s) => s.plays >= 1 },
  { id: 'regular', label: '常連',           desc: '演技を 5 回終えた',               test: (s) => s.plays >= 5 },
  { id: 'clean',   label: 'ノーミス',       desc: '転倒なしで演技を終えた',          test: (s) => s.noFallRuns >= 1 },
  { id: 'timing',  label: 'タイミング名人', desc: 'パーフェクトを通算 10 回',        test: (s) => s.perfectCount >= 10 },
  { id: 'score50', label: '50点の壁',       desc: '合計点 50 点以上',                test: (s) => s.bestTotal >= 50 },
  { id: 'score70', label: '70点の壁',       desc: '合計点 70 点以上',                test: (s) => s.bestTotal >= 70 },
  { id: 'artist',  label: '表現者',         desc: '演技構成点 28 点以上',            test: (s) => s.bestPCS >= 28 },
  { id: 'tech',    label: '技のひと',       desc: '技術点 38 点以上',                test: (s) => s.bestTES >= 38 },
];

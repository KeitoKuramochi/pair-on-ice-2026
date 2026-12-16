// ペアスケートの要素データ。基礎点(bv)は ISU Scale of Values を参考にした値。
// シングルジャンプ・ステップは ISU 値。ペア固有の値は記憶ベースなので `// 要確認`（公式 SOV で照合すること）。
// rate = 万全のときの成功率(0-1)、難しいほど低い。stamina = 消費(0-100)。

export const ELEMENTS = [
  // --- サイドバイサイドジャンプ（ISU シングル値）---
  { id:'2T',  name:'ダブルトウループ', type:'jump', bv:1.30, rate:0.95, stamina:5,  desc:'2 人そろって 2 回転するジャンプ',
    tips:'踏み切りの瞬間を 2 人でそろえる。まずは確実に決めて流れを作る' },
  { id:'3T',  name:'トリプルトウループ', type:'jump', bv:4.20, rate:0.78, stamina:9, desc:'2 人そろって 3 回転するジャンプ',
    tips:'高さより着氷の安定。そろった着氷は出来栄えが大きく伸びる' },
  { id:'3S',  name:'トリプルサルコウ', type:'jump', bv:4.30, rate:0.74, stamina:9, desc:'後ろ内側のエッジから跳ぶ 3 回転',
    tips:'エッジの角度が命。焦って回転を急ぐと着氷が乱れる' },
  { id:'3T+2T', name:'3回転＋2回転コンボ', type:'jump', bv:5.50, rate:0.68, stamina:13, desc:'3 回転のあとにすぐ 2 回転をつなぐ連続ジャンプ', // 3T 4.20 + 2T 1.30
    tips:'1 本目の着氷で流れを残す。出来栄えは基礎点の高い 3T 側で評価される' },

  // --- スロージャンプ（ペア固有値）---
  { id:'3STh',  name:'スロー3回転サルコウ', type:'throw', bv:4.40, rate:0.70, stamina:11, desc:'男性が女性を投げ、女性が 3 回転して着氷する', // 公式 2025-26 SOV（research/sov_check.md）
    tips:'投げられる側の踏み切りとタイミングが合うかどうかが全て' },
  { id:'3LoTh', name:'スロー3回転ループ', type:'throw', bv:5.00, rate:0.64, stamina:12, desc:'ループ系のスロー。距離と高さが求められる', // 要確認
    tips:'着氷のあと流れを止めない。難しい分、決まれば大きな加点' },
  { id:'3FTh',  name:'スロー3回転フリップ', type:'throw', bv:5.30, rate:0.56, stamina:14, desc:'大技のスロー 3 回転フリップ', // 公式 2025-26 SOV（research/sov_check.md）
    tips:'成功率は低めだが得点は高い。スタミナに余裕のあるうちに' },

  // --- ツイスト（ペア固有値）---
  { id:'2Tw3', name:'ダブルツイスト', type:'twist', bv:3.20, rate:0.86, stamina:10, desc:'女性を投げ上げ空中で 2 回転、男性がキャッチ', // 公式 2025-26 SOV（research/sov_check.md）
    tips:'女性の高さとキャッチのやわらかさ。まず安全に決めたい要素' },
  { id:'3Tw3', name:'トリプルツイスト', type:'twist', bv:5.70, rate:0.76, stamina:14, desc:'女性を投げ上げ空中で 3 回転', // 公式 2025-26 SOV（research/sov_check.md）
    tips:'高さとキャッチの両方で加点。ペアの見せ場になる' },

  // --- リフト（ペア固有値）---
  { id:'5ALi3', name:'リフト（グループ5・レベル3）', type:'lift', bv:6.60, rate:0.88, stamina:16, desc:'女性を頭上に持ち上げ、滑りながら姿勢を変える', // 公式 2025-26 SOV（research/sov_check.md）
    tips:'降ろす瞬間まで姿勢と速度を保つ。長いほどスタミナを使う' },
  { id:'5RLi4', name:'リフト（グループ5・レベル4）', type:'lift', bv:7.00, rate:0.78, stamina:20, desc:'難しい入りと回転を含む最高難度のリフト', // 公式 2025-26 SOV（research/sov_check.md）
    tips:'難度が高く体力も食う。後半の見せ場に置くと構成点が上がる' },

  // --- スピン・デススパイラル（ペア固有値）---
  { id:'PCoSp4', name:'ペアコンビネーションスピン', type:'spin', bv:4.50, rate:0.90, stamina:12, desc:'2 人が軸をそろえ、姿勢を変えながら回る', // 要確認
    tips:'2 人の回転速度と軸をそろえる。ぶれなければ安定して加点' },
  { id:'FiDs4', name:'前向きインサイドのデススパイラル', type:'deathspiral', bv:3.80, rate:0.88, stamina:9, desc:'男性を軸に女性が氷すれすれで円を描く', // 公式 2025-26 SOV（research/sov_check.md）
    tips:'女性の頭の深さと軸の安定。回転が遅くならないように' },
  { id:'BiDs4', name:'後ろ向きインサイドのデススパイラル', type:'deathspiral', bv:4.00, rate:0.84, stamina:10, desc:'後ろ向きに入る一段難しいデススパイラル', // 公式 2025-26 SOV（research/sov_check.md）
    tips:'入りのエッジが不安定になりやすい。落ち着いて深く' },

  // --- ステップ（ISU 値）---
  { id:'StSq3', name:'ステップシークエンス（レベル3）', type:'step', bv:3.30, rate:0.93, stamina:11, desc:'音楽に合わせて 2 人でステップを刻む',
    tips:'曲に合わせ 2 人の動きをそろえる。止まらないことが大事' },
  { id:'StSq4', name:'ステップシークエンス（レベル4）', type:'step', bv:3.90, rate:0.88, stamina:13, desc:'複雑なターンを織り込んだ高難度のステップ',
    tips:'難しいターンを入れても音楽から遅れない。表現点にも直結' },
];

export const PROGRAM_SIZE = 7;   // ショートプログラム（ペア）の要素数 要確認
export const PCS_FACTOR = 1.33;  // ペア ショートの演技構成点の係数 要確認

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
  program: ['3Tw3', '3T+2T', '3LoTh', 'PCoSp4', '5RLi4', 'FiDs4', 'StSq4'],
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
// 最初から使える要素（8 個）。残りは UNLOCKS の条件を満たすと使える。
export const INITIAL_UNLOCKED = ['2T', '3T', '3S', '2Tw3', '5ALi3', 'PCoSp4', 'FiDs4', 'StSq3'];
// stats = { plays, bestTotal, bestTES, bestPCS, perfectCount, noFallRuns }
// UNLOCKS[i] = { id: 解放される要素の id, label: 表示名, condition: 条件の日本語, test(stats) → boolean }
export const UNLOCKS = [
  { id: '3T+2T', label: '3回転＋2回転コンボ', condition: 'はじめて 1 回演技を終える',                 test: (s) => s.plays >= 1 },
  { id: 'StSq4', label: 'ステップ レベル4',   condition: '演技を 2 回終える',                          test: (s) => s.plays >= 2 },
  { id: '3STh',  label: 'スロー3回転サルコウ', condition: 'タイミングで「パーフェクト」を通算 3 回',     test: (s) => s.perfectCount >= 3 },
  { id: '3LoTh', label: 'スロー3回転ループ',   condition: '転倒なしで演技を 1 回終える',                test: (s) => s.noFallRuns >= 1 },
  { id: '3Tw3',  label: 'トリプルツイスト',    condition: '合計点 50 点以上を出す',                     test: (s) => s.bestTotal >= 50 },
  { id: 'BiDs4', label: '後ろ向きデススパイラル', condition: '演技構成点 26 点以上を出す',              test: (s) => s.bestPCS >= 26 },
  { id: '5RLi4', label: 'リフト レベル4',      condition: '技術点 33 点以上を出す',                     test: (s) => s.bestTES >= 33 },
  { id: '3FTh',  label: 'スロー3回転フリップ', condition: '合計点 60 点以上、かつ転倒なしで 2 回終える', test: (s) => s.bestTotal >= 60 && s.noFallRuns >= 2 },
];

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

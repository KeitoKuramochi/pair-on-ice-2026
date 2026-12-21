// 観戦ノート: コーチが教えた「本番の試合を見るときにも使える」知識を集める。
// 中身は research/knowledge.csv の出典つきの項目（K 番号）と rules/ の表から。ゲームだけの仕組み（体力・期待得点）は入れない。
export const NOTES = [
  { id: 'sp', title: 'ショートの 7 要素', see: '7 つの種類がそろっているか、どの順番で出てくるか', body: 'ペアのショートは、リフト・ツイスト・スロー・ソロジャンプ・スピン・デススパイラル・ステップを 1 つずつ入れる決まり。順番は自由。決められていない技を代わりに入れると、その枠は点にならない（記号 *）。同じ種類の 2 つ目は採点されない。2026-27 シーズンは、リフトはグループ 3、スピンはペアスピンコンビネーション、デススパイラルは前向き内側。', k: 'rules/2026-27/program.json・ISU Rule 620-1・K191' },
  { id: 'score', title: '点の仕組み', see: '技の点＝基礎点＋出来栄え（GOE）', body: '出来栄えは −5〜+5 の 11 段階で、1 段階が基礎点の 10%。難しい技ほど基礎点が高く、出来栄えで上下する。', k: 'K003' },
  { id: 'unison', title: 'ペアは「そろい」', see: '2 人のタイミング・距離・姿勢がそろっているか', body: 'ペアでいちばん大事な見どころ。ジャンプでは加点の先頭の項目で、スピンやステップでは離れすぎると減点になる。', k: 'K139・K211' },
  { id: 'landing', title: '着氷の減点サイン', see: '手をつく・足を二度つく・ぐらつく', body: '着氷で氷に手をつく、もう片方の足をつく、体が大きく揺れるのは減点のサイン。きれいな着氷は片足で、流れが残る。', k: 'K207' },
  { id: 'fall', title: '転倒は二重に響く', see: '転んだら 出来栄え −5 と 1 点の減点', body: 'その技の出来栄えが −5 になり、さらに 1 点引かれる。演技構成点にも上限がかかるので、攻めるかどうかは大きな判断。', k: 'K011・K212' },
  { id: 'jump', type: 'jump', title: 'ジャンプの見方', see: '2 人の踏み切り・高さ・着氷の位置がそろうか', body: '見分け方：2 人が並んで、同時に同じジャンプを跳ぶ（サイド・バイ・サイド）。', k: 'K206' },
  { id: 'throw', type: 'throw', title: 'スローの見方', see: '放たれた距離と高さ、着氷のあとに流れが残るか', body: '見分け方：男性が女性を放ち、女性が空中で回って 1 人で降りる。', k: 'K205・K222' },
  { id: 'twist', type: 'twist', title: 'ツイストの見方', see: '女性の高さと、男性が腰の位置で静かに受け止めるか', body: '見分け方：女性が真上に投げ上げられて回り、男性が受け止めてから降ろす（スローとの違いは「受け止める」こと）。', k: 'K204・K222' },
  { id: 'lift', type: 'lift', title: 'リフトの見方', see: '男性の腕が伸び切って安定しているか、降りるまで速さを保つか', body: '見分け方：男性が女性を頭の上まで持ち上げたまま、氷の上を進みながら回る。', k: 'K208' },
  { id: 'deathspiral', type: 'deathspiral', title: 'デススパイラルの見方', see: '女性の頭の低さ、男性の軸がぶれないか、遅くならないか', body: '見分け方：男性を軸に、女性が片足で氷すれすれまで体を倒して円を描く。', k: 'K209' },
  { id: 'spin', type: 'spin', title: 'スピンの見方', see: '2 人の回転と間隔がそろっているか', body: '見分け方：その場で回り続ける。姿勢（キャメル・シット・アップライト）や足を替えながら回る。', k: 'K225・K211' },
  { id: 'step', type: 'step', title: 'ステップの見方', see: '2 人が離れず、曲に合って氷全体を使っているか', body: '見分け方：細かい足さばきを続けながら、リンクを大きく使って進む。', k: 'K210' },
];
const byId = Object.fromEntries(NOTES.map((n) => [n.id, n]));
export const noteFor = (idOrType) => byId[idOrType] || NOTES.find((n) => n.type === idOrType) || null;

// store: { notes: [] } を持つ保存先（main.js の save）。persist: 保存関数。onNew(note): 新しく書いたとき
export function createNotes(store, persist, onNew) {
  if (!Array.isArray(store.notes)) store.notes = [];
  const has = (id) => store.notes.includes(id);
  function learn(idOrType) {
    const n = noteFor(idOrType); if (!n || has(n.id)) return null;
    store.notes.push(n.id); persist(); onNew?.(n, store.notes.length, NOTES.length);
    return n;
  }
  // 一覧の HTML（覚えたものは中身、まだのものは伏せる）
  function html({ hint = true } = {}) {
    return NOTES.map((n) => has(n.id)
      ? `<li class="nt on"><b>${n.title}</b><span class="nt-see">${n.see}</span><small>${n.body}</small></li>`
      : `<li class="nt"><b>？？？</b>${hint ? `<small>${n.type ? `コーチに「${n.title.replace('の見方', '')}」のことを聞くか、演技で滑ると書ける` : 'コーチの「観戦のコツ」で書ける'}</small>` : ''}</li>`).join('');
  }
  return { learn, has, html, count: () => store.notes.length, total: NOTES.length };
}

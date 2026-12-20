// コーチの言葉と質問の受け答えのうち、作戦室（coachroom.js）とレッスン（lesson.js）で共通の部分。
// 口調は関西弁、一人称は「ワイ」。点数の数字はルール（data.js）の値だけを使う。

export const TYPE_JA = { jump: 'ジャンプ', throw: 'スロー', twist: 'ツイスト', lift: 'リフト', spin: 'スピン', deathspiral: 'デススパイラル', step: 'ステップ' };
export const ALL_TYPES = Object.keys(TYPE_JA);
// 種類ごとの説明（ペア競技の一般的な説明）。見どころは観戦ノートの see で続けて言うので、ここには書かない
export const TYPE_ABOUT = {
  jump: '2 人が並んで、同時に同じジャンプを跳ぶ技や',
  throw: '男性が女性を投げ上げて、女性が空中で回って 1 人で降りる技や。高さと距離が出ると迫力があるけど、着氷で転びやすい',
  twist: '男性が女性を真上に投げ上げて、女性が空中で回転し、男性が受け止めて降ろす技や',
  lift: '男性が女性を頭の上まで持ち上げて、氷の上を進みながら回る技や。持つ場所（わきの下・腰・手と手など）でグループが分かれる',
  spin: '2 人が組んで、同じ場所で回る技や',
  deathspiral: '男性が軸になって回り、女性が片足のエッジだけで氷すれすれまで体を倒して円を描く技や',
  step: '2 人で細かい足さばきを続けながら、リンクを大きく使って進む技や',
};
export const TYPE_WORDS = { jump: /ジャンプ/, throw: /スロー/, twist: /ツイスト/, lift: /リフト/, spin: /スピン/, deathspiral: /デス|スパイラル/, step: /ステップ/ };
// 「〜って何？」のような、技そのものを聞く質問
export const WHAT_Q = /何|なに|どんな|って|とは|教えて/;
export const pct = (x) => Math.round(x * 100);
export const f2 = (x) => (Math.round(x * 100) / 100).toFixed(2);
export const REAL = '<span class="real">本番でも使える</span>';
export const GAME = '<span class="gameonly">ゲームだけ</span>';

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

// 質問の中の技の名前・種類を探す → { named: 技 | null, type: 種類 | null }
export function findTopic(q, els) {
  const named = els.find((e) => q.includes(e.name) || q.includes(e.id)) || null;
  const type = named ? null : (ALL_TYPES.find((t) => TYPE_WORDS[t].test(q)) || null);
  return { named, type };
}
// 試合の見方の質問（観戦ノートの項目 id）。当てはまらなければ null
export function watchTopic(q) {
  if (/ショート|SP|7 ?[つ種要]|必須|決まり/i.test(q)) return 'sp';
  if (/出来栄え|GOE|ＧＯＥ|基礎点|点の仕組み|点数|採点|何点/i.test(q)) return 'score';
  if (/転倒|転ん|こけ|コケ/.test(q)) return 'fall';
  if (/着氷|手をつ|ぐらつ|降り方/.test(q)) return 'landing';
  if (/そろ|揃|シンクロ|同時/.test(q)) return 'unison';
  return null;
}
// AI に聞く（届かないときや遅いときは null）
export async function askAIWithTimeout(askAI, q, ctx, ms = 15000) {
  try { return await Promise.race([Promise.resolve(askAI ? askAI(q, ctx) : null), new Promise((r) => setTimeout(() => r(null), ms))]); }
  catch (e) { return null; }
}
// AI の答えがなかったときの言い方
export const fallbackAnswer = (el) => (el ? `${el.name}は、${el.desc}。基礎点は ${f2(el.bv)} や。` : 'うーん、それはワイにもよう分からん。技の名前を入れて聞いてみてな。');
// AI の答えを画面に出す形に（出典の番号を外して関西弁に寄せる）
export const cleanAnswer = (a) => kansai(String(a).replace(/\s*\[K\d+\]/g, ''));

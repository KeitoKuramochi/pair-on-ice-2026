// element_types.mjs - ISU 要素略号 → 種類・日本語名（make_v2.mjs と check_v2.mjs が共有）
export const JP = { T: 'トウループ', S: 'サルコウ', Lo: 'ループ', F: 'フリップ', Lz: 'ルッツ', A: 'アクセル', Eu: 'オイラー' };
const LASSO = { A: 'アクセル', B: 'バレエ', F: 'フリップ', L: 'ルッツ', R: 'リバース', S: 'サルコウ', T: 'トウ' };
const lvJa = (x) => (x === 'B' ? 'レベルB・ベース' : x ? `レベル${x}` : 'レベル表記なし');
const JPART = /^(\d)?(T|S|Lo|F|Lz|A|Eu)(<<|<|q|!|e)?(\*)?$/;
// 全略号を種類（jump/throw/twist/lift/deathspiral/spin/step/choreo）と日本語名に分ける。分類できなければ null（make_v2 は 0 件でないと止まる）
export function classify(code) {
  let m;
  if ((m = /^(\d)(T|S|Lo|F|Lz|A)Th(<<|<|q|!|e)?\*?$/.exec(code))) return { type: 'throw', ja: `スロー${m[1]}回転${JP[m[2]]}` };
  if ((m = /^(\d)Tw(\d|B)?\*?$/.exec(code))) return { type: 'twist', ja: `${m[1]}回転ツイスト（${lvJa(m[2])}）` };
  if (code === 'Tw') return { type: 'twist', ja: 'ツイスト（回転数・レベルの表記なし）' };
  if ((m = /^(\d)([ABFLRST]?)Li(\d|B)?$/.exec(code))) return { type: 'lift', ja: `グループ${m[1]}${m[2] ? ' ' + LASSO[m[2]] + 'ラッソー' : ''}リフト（${lvJa(m[3])}）` };
  if ((m = /^(PCoSp|FCCoSp|CCoSp)(\d|B)?(V)?$/.exec(code))) return { type: 'spin', ja: `${{ PCoSp: 'ペアコンビネーションスピン', FCCoSp: '足替えのソロコンビネーションスピン', CCoSp: 'ソロコンビネーションスピン' }[m[1]]}（${lvJa(m[2])}${m[3] ? '、基本姿勢が足りない V' : ''}）` };
  if ((m = /^(Fi|Fo|Bi|Bo)Ds(\d|B)?$/.exec(code))) return { type: 'deathspiral', ja: `${m[1][0] === 'F' ? '前向き' : '後ろ向き'}${m[1][1] === 'i' ? 'インサイド' : 'アウトサイド'}のデススパイラル（${lvJa(m[2])}）` };
  if ((m = /^StSq(\d|B)?$/.exec(code))) return { type: 'step', ja: `ステップシークエンス（${lvJa(m[1])}）` };
  if ((m = /^ChSq(\d)?$/.exec(code))) return { type: 'choreo', ja: 'コレオシークエンス' };
  const parts = code.split('+');
  if (JPART.test(parts[0]) && parts.every((p) => JPART.test(p) || ['SEQ', 'COMBO', 'REP'].includes(p))) {
    const jp = (p) => { if (p === 'SEQ') return 'ジャンプシークエンス'; if (p === 'COMBO') return 'コンビネーション'; if (p === 'REP') return '同じジャンプの 2 回目（REP）'; const x = JPART.exec(p); return `${x[1] ? x[1] + '回転' : ''}${JP[x[2]]}`; };
    return { type: 'jump', ja: (parts.length > 1 ? '連続ジャンプ：' : 'ジャンプ：') + parts.map(jp).join('＋') };
  }
  return null;
}

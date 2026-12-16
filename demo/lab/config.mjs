// lab の設定（Node 用）。データセットの置き場はここ 1 か所。dataset_v2 に切り替えるときは DATASET_DIR だけ変える。
import path from 'node:path';
import { fileURLToPath } from 'node:url';
export const HERE = path.dirname(fileURLToPath(import.meta.url));
export const DATASET_DIR = path.resolve(HERE, '../../dataset_v2');   // v2 決定版（12/15 切り替え）。v1 は ../../dataset
export const DATASET_SEED = 2026;                                     // make_v2.mjs の既定 seed
export const RESEARCH_DIR = path.resolve(HERE, '../../research');
export const EVAL_SEED = 20261215;                                    // 評価用 50 件の選び方（固定）
export const EVAL_FILE = 'eval.csv';                                  // 評価用（学習に入れない、列 prompt,completion,task,group）。eval_models.mjs が全行を使う
export const CSV_FILES = ['real_goe.csv', 'real_pcs.csv', 'knowledge_qa.csv', 'judge.csv', 'live.csv', 'explain.csv', 'pcs.csv', 'advice.csv', 'commentary.csv'];   // train.csv（全部まとめ）は二重に数えないよう除く

// 引用符つき・複数行セルに対応した最小の CSV 解析（prompt,completion の 2 列）
export function parseCsv(text) {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
    else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (ch !== '\r') cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

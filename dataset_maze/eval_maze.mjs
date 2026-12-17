// eval_maze.mjs - 迷路モデルの出力を評価する。
//   node eval_maze.mjs outputs.csv                 prompt,output（または completion）列の CSV を評価
//   node eval_maze.mjs --self                      maze.csv（学習データそのもの）を評価（満点になるはずの確認）
//   node eval_maze.mjs --live [--which base|tuned] [--n 50] [--server http://localhost:8780] [--save out.csv]
//        server.mjs 経由で Adaption を呼び、評価用の依頼文（eval_prompts.csv）に対する合格率を測る。
//        鍵がなければ（/api/health が false）何もせず終了する。base = 学習前の元モデル（ADAPTION_BASE_MODEL）、tuned = 学習後（ADAPTION_MODEL_MAZE）。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validate, repair, parseModelMaze, parseRequest } from '../maze/maze.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };

export function parseCsv(text) {
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(f); f = ''; if (row.some((x) => x !== '')) rows.push(row); row = []; }
    else f += c;
  }
  if (f !== '' || row.length) { row.push(f); rows.push(row); }
  const head = rows.shift() || [];
  return rows.map((r) => Object.fromEntries(head.map((h, i) => [h.trim(), r[i] ?? ''])));
}
const pct = (a, n) => (n ? `${(100 * a / n).toFixed(1)}%` : 'n/a');
const quant = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : NaN; };

export function evaluate(items) {
  const r = { n: items.length, parsed: 0, valid: 0, repaired: 0, size: 0, mirrors: 0, alts: 0, all: 0, lens: [], errors: {} };
  for (const { prompt, output } of items) {
    const m = parseModelMaze(output);
    if (!m) { r.errors['解析できない'] = (r.errors['解析できない'] || 0) + 1; continue; }
    r.parsed++;
    const v = validate(m);
    if (v.ok) { r.valid++; r.lens.push(v.pathLen); }
    else {
      for (const e of v.errors) r.errors[e.replace(/\d+/g, 'N')] = (r.errors[e.replace(/\d+/g, 'N')] || 0) + 1;
      if (repair(m)) r.repaired++;
    }
    const q = parseRequest(prompt);
    if (q.w !== null && v.ok) {
      const flat = m.rows.join('');
      const a = m.w === q.w && m.h === q.h, b = flat.split('M').length - 1 === q.mirrors, c = flat.split('D').length - 1 === q.alts;
      r.size += a; r.mirrors += b; r.alts += c; r.all += a && b && c;
    }
  }
  return r;
}
export function report(label, r) {
  console.log(`\n== ${label} (n=${r.n}) ==`);
  console.log(`解析できた         ${r.parsed}/${r.n}  ${pct(r.parsed, r.n)}`);
  console.log(`検証合格率(そのまま) ${r.valid}/${r.n}  ${pct(r.valid, r.n)}   <- 発表で使う数字`);
  console.log(`修復後の合格率      ${r.valid + r.repaired}/${r.n}  ${pct(r.valid + r.repaired, r.n)}   (不合格のうち repair で直せた ${r.repaired})`);
  console.log(`依頼の達成（合格した迷路のうち）サイズ ${pct(r.size, r.valid)}／鏡の数 ${pct(r.mirrors, r.valid)}／別の未来の数 ${pct(r.alts, r.valid)}／3つとも ${pct(r.all, r.valid)}`);
  if (r.lens.length) console.log(`最短路の歩数 min ${Math.min(...r.lens)} / p25 ${quant(r.lens, 0.25)} / 中央値 ${quant(r.lens, 0.5)} / 平均 ${(r.lens.reduce((a, b) => a + b, 0) / r.lens.length).toFixed(1)} / p75 ${quant(r.lens, 0.75)} / max ${Math.max(...r.lens)}`);
  const errs = Object.entries(r.errors).sort((a, b) => b[1] - a[1]).slice(0, 6);
  if (errs.length) console.log('不合格の主な理由: ' + errs.map(([k, v]) => `${k}×${v}`).join('、'));
}

async function live() {
  const base = opt('--server', 'http://localhost:8780').replace(/\/$/, '');
  const which = opt('--which', 'base');
  const n = Number(opt('--n', 50));
  let h = null;
  try { h = await (await fetch(`${base}/api/health`)).json(); } catch { /* サーバーなし */ }
  const need = which === 'base' ? h?.baseModel : h?.mazeModel;
  if (!h || !h.adaption || !need) {
    console.log(`スキップ: ${base} が起動していないか、鍵／モデル名がありません（ADAPTION_API_KEY と ${which === 'base' ? 'ADAPTION_BASE_MODEL' : 'ADAPTION_MODEL_MAZE'} を付けて server.mjs を起動してください）`);
    return;
  }
  const prompts = parseCsv(fs.readFileSync(path.join(HERE, 'eval_prompts.csv'), 'utf8')).map((r) => r.prompt).slice(0, n);
  const items = new Array(prompts.length);
  let next = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (next < prompts.length) {
      const i = next++;
      const q = parseRequest(prompts[i]);
      try {
        const res = await fetch(`${base}/api/maze`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ request: { size: q.w, difficulty: q.difficulty, theme: q.theme, mirrors: q.mirrors, alts: q.alts, seed: i + 1 }, which, debug: true }) });
        const j = res.ok ? await res.json() : null;
        items[i] = { prompt: prompts[i], output: j?.text || '' };
      } catch { items[i] = { prompt: prompts[i], output: '' }; }
    }
  }));
  const save = opt('--save');
  if (save) fs.writeFileSync(save, 'prompt,output\n' + items.map((x) => `"${x.prompt.replace(/"/g, '""')}","${x.output.replace(/"/g, '""')}"`).join('\n') + '\n');
  report(`${which === 'base' ? '元のモデル' : '学習後のモデル'} 生の出力（サーバーの修復・手続き生成は使わない）`, evaluate(items));
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('eval_maze.mjs')) {
  if (args.includes('--live')) await live();
  else if (args.includes('--self')) {
    const rows = parseCsv(fs.readFileSync(path.join(HERE, 'maze.csv'), 'utf8'));
    report('maze.csv（学習データ）', evaluate(rows.map((r) => ({ prompt: r.prompt, output: r.completion }))));
  } else if (args[0] && !args[0].startsWith('--')) {
    const rows = parseCsv(fs.readFileSync(args[0], 'utf8'));
    report(path.basename(args[0]), evaluate(rows.map((r) => ({ prompt: r.prompt, output: r.output ?? r.completion ?? '' }))));
  } else console.log('usage: node eval_maze.mjs outputs.csv | --self | --live [--which base|tuned] [--n 50] [--server URL] [--save out.csv]');
}

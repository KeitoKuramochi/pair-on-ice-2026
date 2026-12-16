# デモ版 第2版の約束ごと（CONTRACT.md に追加・上書き）

## 方針（本人決定 12/15）
- 目的は「採点のしくみと、スケートの見方がわかる」。自分で滑れるようにする講座は**入れない**（学びの画面 `lessonsFor` は外す）。
- 流れ：**見る（考える）→ 遊ぶ → 見直す → わかる**
- 担当：顔 = YouCam（本物の API、キーは環境変数）／技術点 = プログラム／**演技構成点・実況・解説 = Adaption**／質問タイム = Adaption の AI
- テーマ「2026」は発表で口頭補足。画面で強調しなくてよい。
- 完成度を突き詰める。実在の選手名は画面にも学習データにも出さない。

## 画面の流れ
1. タイトル → 写真（YouCam 補正）→ 役を選ぶ
2. **見る**：お手本ペア（オリジナルの CPU ペア、名前もオリジナル）の演技を実況つきで見る。各技の前に「何点だと思う？」の 3 択予想（考える）。終わりに予想の当たり数。
3. **遊ぶ**：構成づくり → 自分の顔のペアで演技。技ごとに**リアルタイム実況**（字幕＋任意で読み上げ speechSynthesis ja-JP、オン/オフ）。
4. **見直す（リプレイ）**：再生／一時停止／巻き戻し（前の技へ）／スロー 0.25・0.5・1x／カメラ切替（中継・ジャッジ席・寄り・真上）／技ごとのタイムライン。各技に「ここを見る」（例：ジャンプ＝回転は足りたか・着氷の流れ・2人のそろい）と解説。**質問タイム**：チャット欄で「この技は何？」「どうしたら成功？」「なぜ減点？」に AI が答える（いま見ている技と採点表を文脈に渡す）。
5. **わかる**：点数表（技術点の行ごとの理由、演技構成点 3 項目の理由）と「スケートの見方」3 つのまとめ。もう一度／構成し直す。

## 追加する関数

### scene.js（B）
```js
api.setTimeScale(s)        // 0.25 / 0.5 / 1（スロー）
api.setCamera(name)        // 'broadcast'|'judge'|'close'|'top'（perform/replay 中のカメラ）
api.setPair(which)         // 'cpu'|'player'：お手本ペア（オリジナルの見た目・名前）か自分のペアか
api.playElement(type, { success, fall, seed })  // seed で同じ動きを再現できること（リプレイ用）
api.reset()                // ペアを開始位置へ、跡を消す（リプレイの巻き戻し用）
api.pause(bool)            // 描画は続け、アニメの時間だけ止める
```
- リプレイは「同じ要素・同じ結果・同じ seed」で playElement を順に呼び直して再現する（映像の録画はしない）。

### game.js / data.js（C）
- `lessonsFor` は残してよいが画面では使わない。
- `export function liveCall(el, result, ctx)` → string：1 行の実況（「スロートリプルループ、着氷！流れもあります！」）。ctx = { index, total, stamina, combo }。
- `export function watchPoints(el)` → string[]：その技で「ここを見る」2〜3 点。
- `export function explainRow(row, el, result)` → string：その技の点数の理由（基礎点・出来栄え・転倒）。
- `export function explainPCS(pcs, log)` → { ss, co, pr }：各項目の理由 1〜2 文。
- `export const HOW_TO_WATCH` → 3 つのまとめ。
- `export const CPU_PAIR = { name, program:[elementId…7], results? }` お手本の構成。
- これらはまず**ルールベース**で、後で Adaption のモデル出力に差し替えられるよう `ai.js` 経由で呼ぶ。

### ai.js（C）— Adaption / YouCam への窓口
```js
export async function askQuestion(question, context)   // → string（質問タイム）
export async function scorePCS(log)                     // → { ss, co, pr, reasons }（Adaption 学習モデル。未接続ならルールベース）
export async function commentaryFor(scores, log)        // → string[]（解説）
export async function liveLines(program)                // → { [elementId]: { perfect:[], good:[], wobble:[], fall:[] } }（実況の事前生成。未接続なら liveCall）
export async function enhanceFace(canvas)               // → canvas（YouCam。未接続なら youcam.js のモック）
```
- ブラウザから鍵を出さないため、`server.mjs`（Node、依存なし）を同じフォルダに置き、静的ファイル配信＋`/api/ask` `/api/pcs` `/api/commentary` `/api/live` `/api/youcam` を中継する。鍵は環境変数 `ADAPTION_API_KEY` `ADAPTION_MODEL`（学習モデル）`ADAPTION_BASE_MODEL`（質問用）`YOUCAM_API_KEY`。鍵がなければ各 API は 503 を返し、ai.js はルールベースに落ちる。
- 起動は `node server.mjs`（ポート 8770）。`python3 -m http.server` でも鍵なしで遊べること。

## 学習データ（C、別フォルダ）
- `../data_private/`（GitHub に上げない）：YouTube 字幕（`subs/*.json`、公式放送局のノーカット演技）。実名は必ず匿名化。
- `../dataset/`：Adaption に入れる CSV（prompt, completion）。
  - `live.csv`：演技イベント → 実況 1 行（本物の実況の言い回しを手本に）
  - `explain.csv`：技＋結果 → 解説（ここを見る＋点数の理由）
  - `pcs.csv`：演技の記録 → 演技構成点 3 項目＋理由
  - 合計 3,000 行以上、プログラムで生成。`make_dataset.mjs` で再生成できること（seed 固定）。

## 追記（C：v2 実装・形の確定）

### data.js
```js
export const HOW_TO_WATCH   // [{ title, body }] × 3
export const CPU_PAIR       // { name:'ルナ＆ソラ', program:[elementId×7], results:[{success,fall,goe}×7], beatErrorsMs:[…], stops:0 }
export const INITIAL_UNLOCKED // 最初から使える要素 id（8 個）
export const UNLOCKS        // 解放される要素（残り 8 個）。[{ id, label, condition(日本語), test(stats)→boolean }]
export const BADGES         // [{ id, label, desc, test(stats)→boolean }]
// stats = { plays, bestTotal, bestTES, bestPCS, perfectCount, noFallRuns }  （端末の localStorage に A が持つ）
```
- 使える要素 = `INITIAL_UNLOCKED` ＋ `UNLOCKS.filter(u => u.test(stats)).map(u => u.id)`。一度解放したら戻さない（A が保存）。
- 条件：3T+2T=1 回完走／StSq4=2 回完走／3STh=パーフェクト通算 3／3LoTh=転倒なし完走 1／3Tw3=合計 50／BiDs4=演技構成点 26／5RLi4=技術点 33／3FTh=合計 60 かつ転倒なし完走 2。

### game.js（追加）
```js
liveCall(el, result, ctx)        // → string。ctx={index,total,stamina,combo,variant?}
liveKind(result)                 // → 'perfect'|'good'|'wobble'|'fall'
watchPoints(el)                  // → string[2〜3]
explainRow(row, el, result)      // → string
explainPCS(pcs, log)             // → { ss, co, pr }（各 1〜2 文）
adviceForPCS(scores, log)        // → [{ title, text, component:'ss'|'co'|'pr', gain:'+0.5〜1.0' }]（最大 4 件、効果の大きい順）
pcsFeatures(log)                 // 演技構成点の入力特徴量
livePrompt / explainPrompt / pcsPrompt / advicePrompt / commentaryPrompt   // Adaption へ送る prompt（学習データと同形式）
parsePCSCompletion / parseAdviceCompletion                                  // モデル出力の解析
SPOKEN, LIVE_POOL, KIND_RESULT, KIND_JA, GRADE_JA                           // 実況の部品
```

### ai.js（ブラウザ。失敗・503・サーバーなしは全部ルールベースへ）
```js
askQuestion(question, context)   // context = { el, row, result, scores }（省略可）→ string
scorePCS(log)                    // → { ss, co, pr, reasons:{ss,co,pr}, source:'adaption'|'rule' }
commentaryFor(scores, log)       // → string[]
advicePCS(scores, log)           // → [{ title, text, component, gain }]
liveLinesNow(program)            // 同期・遅延ゼロ。{ [id]: { perfect:[], good:[], wobble:[], fall:[] } }（program は id か要素の配列）
liveLines(program)               // 非同期。モデルの行を先頭に足して返す。演技前に投げておき、待たずに liveLinesNow を使ってもよい
pickLive(lines, el, result, ctx) // 実況 1 行を選ぶ
PRECOMPUTED_LIVE                 // 全要素ぶんの事前生成（ルールベース）
enhanceFace(canvas)              // YouCam(AI Photo Enhance, scale=1) → canvas。失敗時は youcam.js のモック
status                           // 直近の経路 'adaption'|'rule'|'youcam'|'mock'（画面のバッジ用）
```

### server.mjs（`node server.mjs`、既定 127.0.0.1:8770、依存なし）
- `/api/ask` `/api/pcs` `/api/commentary` `/api/advice` `/api/live` `/api/youcam`（POST）。鍵がなければ 503。
- 環境変数：`ADAPTION_API_KEY` `ADAPTION_MODEL`（学習モデル）`ADAPTION_BASE_MODEL`（質問用）`ADAPTION_BASE_URL`（既定 https://api.prod.adaptionlabs.ai）`YOUCAM_API_KEY` `PORT` `HOST`。

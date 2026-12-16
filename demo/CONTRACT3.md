# 第4版の約束ごと（CONTRACT.md・CONTRACT2.md に追加・上書き）

## 本人の方針（12/15 夜）
- 作品はペアスケート一本。**「Adaption で学習したモデルをちゃんと使っている」が一目でわかる見せ場**を複数つくる。
- 見た目を一新してグレードアップ。**驚き・面白さ**を重視。今のコードを土台に何を変えてもよい。
- 学習データセットを調べ直し「このデータセットで行く」という決定版まで作る（本番の学習はまだ）。
- スケートの調査：学習に使える動画 100〜200 件、事実に基づく知識（出典つき）約 200 件。

## 見た目の方向：「架空のテレビ中継」
- 本物の中継のような**放送グラフィック**（得点の帯、下三分の一のテロップ、リプレイのワイプ、キス＆クライ）。ただし実在の放送局・大会のロゴや名前は使わない。大会名は架空（例「PAIR ON ICE 2026」）。
- 色：深い藍の夜のリンク＋氷の白＋差し色 1 つ（金か朱）。文字は少なく大きく。
- 3D は「映画のような寄り・スロー・判定の可視化」で驚かせる（下の V）。

## 学習モデルの見せ場（ここが本作の芯）
| # | 名前 | 何をする | 学習との関係 |
|---|---|---|---|
| S1 | **AI ジャッジ席** | 技ごとに 9 人の審判の出来栄え点（GOE）を AI が出し、根拠の項目（GOE の加点項目）を示す | 実際の大会の採点表（ISU のプロトコル）で学習 |
| S2 | **学習前 / 学習後 の切り替え** | 同じ場面で「素のモデル」と「学習したモデル」の採点・実況を並べる。正解（ルールの計算・実データ）とのずれを色で | AutoScientist の比較そのもの |
| S3 | **あなた vs AI ジャッジ** | リプレイで技を見て、自分で GOE を予想 → AI と正解を同時に開ける。当たり数で称号 | 遊びながら採点を覚える |
| S4 | **AI の根拠** | 「この判断は学習データのこの 3 件に近い」と似た学習例を見せる（ブラウザ内の近さ検索） | 学習データが画面に出る |
| S5 | **学習ラボ** | データセットの中身（件数・内訳・例）、学習の結果（勝率・正解とのずれ）、データカード。発表で使う画面 | 発表の証拠 |
| S6 | **質問タイム（出典つき）** | 答えに知識ベースの出典番号を添える | 知識ベースから作った問答で学習 |

- 実測していない数字は画面で必ず「見本（実測前）」と表示する。実測したら JSON を差し替えるだけで本物になる形にする。

## データの置き場
- `research/videos.csv`・`research/videos.md`：学習に使える動画の一覧（R1）
- `research/knowledge.csv`・`research/knowledge.md`・`research/sources.md`：知識ベース（R2）
- `research/protocols/`：大会の採点表（ISU プロトコル）の取得と解析（R3）
- `dataset_v2/`：決定版の学習データ（後で D が作る）
- `demo/lab/`：見せ場のデータ（JSON）とロジック（L）

## 担当とファイル（ほかの担当のファイルは触らない）
- V（3D）：`demo/scene.js`・`demo/scene/*`・`demo/scene_test.html`
- U（画面と組み込み）：`demo/index.html`・`demo/style.css`・`demo/main.js`・`demo/audio.js`
- L（見せ場のロジックとデータ）：`demo/lab/*`（新規）。`demo/game.js`・`demo/data.js`・`demo/ai.js`・`demo/server.mjs` も L が持つ
- R1・R2・R3（調査）：`research/*` のみ

## 決まり
- 実在の選手・解説者・コーチの名前は画面にも学習データにも出さない（調査の一覧の中で動画のタイトルに出るのはよいが、`research/` は GitHub に上げるときに確認する）。
- `data_private/` は GitHub に上げない。鍵は環境変数だけ。
- 音を鳴らすテストはしない（本人の許可がいる）。
- three.js はローカルの `demo/vendor/three/`（CDN なし）。ビルドなしの ES モジュール。
- コミットに Co-Authored-By・Claude-Session を付けない。

## 追記（L）：見せ場ロジックの最終形（`demo/lab/lab.js`、ブラウザ・Node 両用）
`import * as Lab from './lab/lab.js'`。**先に `await Lab.loadLab()`**（既定は lab.js と同じフォルダの `*.json` を読む）。データが無くても落ちず、見本・空で返る。

```js
loadLab(base='lab/')               // → { spread, outputs, results, info, index, knowledge }（読めたか）
judgePanel(el, result, opts)       // S1 ルール版。opts={seed, goe?, model?, reason?}。→ { goes:[9 個の整数 -5..5], panelGoe(上下1つ除いた平均・小数2桁),
                                   //   bullets:[{id,text}]（ISU の加点項目／減点の理由）, reductions:[{id,text}]（転倒なら 1 件）, model:'rule'|'tuned', sample }
                                   //   sample は spread.json の sample。いまは実データ（ISU 採点表 30 大会の集計）なので false。9 人のばらつきは実データ、中心はゲームのルールの GOE（実際の審判の GOE は 0〜+2 が大半で、ゲームの +3〜+5 は実データより広い点に注意）
compareModels(el, result, ctx)     // S2。→ { base:{goe,line,judge,issues[]}, tuned:{…同じ}, truth:{goe,note}, sample }
                                   //   sample=true のあいだは画面に必ず「見本（実測前）」。issues は 範囲外/要素名の取り違え/実況が長い・説明調/点の理由があいまい（赤表示に使う）
nearestExamples(text, k=3)         // S4。同期・約 0.4ms。→ [{ prompt, completion, score(0-1), file:'live.csv'… }]
nearestForElement(el, result, ctx, k) // 場面から【採点】prompt を作って検索する近道
labSummary()                       // S5。→ { datasets:[{name,rows,desc,example:{prompt,completion}}], results:{ winRate:{local,autoScientist}, mae:{base,tuned},
                                   //   items:[{id,label,base,tuned,unit,lowerIsBetter}], sample, note, measuredAt? }, dataCard:{name,rows,format,generator,tasks,origin,privacy,limitations[]} }
scoreGuess(guess, truth)           // S3。truth は整数でも panelGoe でも可。→ { points:3|1|0, label:'ぴったり'|'おしい'|'はずれ' }（差 0.5 以内/1.5 以内）
titleFor({rounds, points})         // S3。→ '氷上の名ジャッジ'|'ジャッジ席の常連'|'目利き見習い'|'観戦デビュー'（rounds=0 なら ''）
citeAnswer(question, ctx)          // S6。ctx={answer?, el?}。→ { text, cites:[{id,fact,source,tentative?}] }。knowledge.json（260 件）から近い事実を最大 2 件。confidence=要確認 の行は tentative:true（画面で「要確認」と添える）。近い事実が無ければ cites=[]
```
- **ai.js（実モデル、失敗はルールへ）**：`judgeElement(el, result, ex?)` → judgePanel と同じ形（成功時 `model:'tuned'`）。`compareLive(el, result, ex?)` → compareModels と同じ形（4 回とも成功なら `sample:false, source:'adaption'`、失敗なら lab の出力）。`ex={grade,stamina}` は任意。`status.judge` も追加。
- **server.mjs**：`POST /api/judge` `{prompt, which:'tuned'|'base', kind:'judge'|'live'}`。tuned は `ADAPTION_MODEL`、base は `ADAPTION_BASE_MODEL`（形式の指示だけ添える）。鍵なしは 503。
- **game.js**：`judgePrompt(el, result, ex?)`（`【採点】…`）、`parseJudgeCompletion(text)` → `{goe,inRange,reason}`|null。
- **見本 → 実測**：`node demo/lab/eval_models.mjs`（`ADAPTION_API_KEY` `ADAPTION_MODEL` `ADAPTION_BASE_MODEL` が要る。`--leaderboard 0.72` で AutoScientist の勝率を記録、`--dry` は問題作成のみ）。`lab/results.json`・`lab/model_outputs.json` が `sample:false` になり、画面は何も変えずに本物になる（実測が無い項目だけ見本で補い、`compareModels().sample` が true のまま）。
- **データ**：`node demo/lab/build_lab.mjs` で `lab/index.json`（0.9MB）・`dataset_info.json` を `dataset/` から作り直す。置き場は `lab/config.mjs` の `DATASET_DIR` だけ（dataset_v2 に切り替える）。審判のばらつきは `research/protocols/elements.csv` から種類×出来栄えの帯ごとの標準偏差を出して `lab/spread.json`（sample:false、出典「ISU 採点表 30 大会の集計」）、知識ベースは `research/knowledge.csv` から `knowledge.json`（出典名は sources.md から）。
- 注意：`dataset/*.csv` は基礎点修正（12/15）前に作られたまま（例：3STh が 4.50）。`node dataset/make_dataset.mjs` で作り直し → `node demo/lab/build_lab.mjs` で索引を更新する必要がある（dataset は L の担当外なので未実行）。v1 のデータセットには【採点】形式が無いため、学習前後の GOE 比較は v2 で追加してから学習するのが本筋（データカードの limitations に明記済み）。テスト：`node demo/lab/test_lab.mjs`。

## 追記（V：3D の最終形）
既存の `scene.js` の api は**そのまま**（`setFace / setRole / setMode / playElement / glide / celebrate / setTimeScale / setCamera / setPair / reset / pause / focusFace / setFaceCams / getPlayerScreenPos / dispose`）。以下は**すべて任意で呼べる追加**。

```js
api.cinematic(name)        // 'intro'|'jump'|'landing'|'finish'|'kisscry' → Promise（演出が終わったら resolve）
api.judgeEye(type, on)     // 判定の可視化 on/off。type = playElement と同じ名前、省略/null = 今の技に合わせて出す。judgeEye(true) も可
api.freezeAt(phase)        // 'takeoff'|'peak'|'landing' で止めて数値を返す。null / 'release' で再開（pause(false) でも再開）
api.setBigScreen(source)   // 'live'|'face'|'replay'|<canvas>
api.kissAndCry(canvas, on) // キス＆クライの場面。canvas は大型ビジョンに出す絵（省略可）。on=false で戻す
api.crowd(level)           // 0〜1 の盛り上がり（しばらく保ってゆっくり落ち着く。0.65 以上は光もはしる）
api.setQuality('high'|'low')  // low = 影なし・観客 28%・反射/大型ビジョン/ブルーム/ビーム減・解像度 1x
```

### 使い方（リプレイ）
```js
scene.reset(); scene.setPair('player'); scene.judgeEye(true);        // 判定表示をオン（技の種類は自動）
const p = scene.playElement('jump', { success:false, fall:false, seed });
scene.cinematic('jump');                       // 回り込み（技の時間に同期。一時停止すると止まる）
const m = scene.freezeAt('landing');           // すぐ着氷の瞬間で止まる（再生待ち不要）
// m = { rotationDeg, underRotDeg, heightM, syncMs, kind, type, phase, verdict, elbowDeg }
scene.freezeAt(null);                          // 再生に戻す（pause(false) と同じ）
```
- `freezeAt` は、キューにある技・今の技を引き寄せて止める。技がまったく無いときは**直前の技を同じ seed でやり直して**止める。カメラは切り替わる（カット）。
- 返す値：
  - `rotationDeg` その瞬間までの空中の回転（3 回転 = 1080。回転不足があれば 1080 − 不足）／ `underRotDeg` 着氷での回転不足（度）／ `verdict` = 'full'|'quarter'(90°以内)|'under'(＜)|'down'(＜＜)
  - `heightM` ジャンプ・スローは**刃の地面からの高さ**、ツイスト・リフトは**女性の腰の高さ**、デススパイラルは**女性の頭の高さ**
  - `syncMs` スピンの 2 人のずれ（ミリ秒）／ `elbowDeg` 男性の肘の曲がり（ツイスト・リフトで、30°未満 = 腕がのびている）。当てはまらない値は 0。
- 技ごとに出るもの（`judgeEye` オン時）：
  - `jump` `throw`：空中の「回転 x.x / 3.0」札 → 着氷の瞬間に氷へ「理想の向き（白）・1/4 回転の線（桃）・実際の刃の向き（色つき太線）・不足の扇」＋「回転不足 xx°」と判定文（回転は足りた／1/4 回転の線の内側／回転不足＜／ダウングレード＜＜）
  - `twist`：回転の札＋高さの定規（1・2・3 m）＋男性の腕（緑 = のびている）
  - `lift`：高さの定規・男性の頭の高さ・腕のひじ角・男性が回った周数
  - `deathspiral`：女性の頭の高さ（線と数字）・男性の軸（リング）と周回の円・軸のぶれ
  - `spin`：回転数・2 人の向きの矢印・ずれ（度と ミリ秒）
  - `step`：なし
- 失敗の見せ方：`playElement` の `success:false` = 回転不足 85°（「1/4 回転の線の内側」）、`fall:true` = 150°（「回転不足 ＜」）。リフトは成功 2.14 m・失敗でひじが曲がる。

### 大型ビジョン・キス＆クライ・照明
- 会場の長辺の奥と手前の壁に大型ビジョン 2 面（同じ映像）。`'live'` = 演技の寄り、`'face'` = プレイヤーの顔（3D の顔）、`'replay'` = 低い横からの映像（「REPLAY」表示）、`canvas` = その絵をそのまま出す（毎フレーム書き換えてよい）。low では出さない。
- `kissAndCry(canvas, true)`：席に座る・花とぬいぐるみ・「KISS & CRY」の看板・カメラが寄る。canvas 省略で顔の映像。`setMode` を切り替えると自動で解除。
- `cinematic('intro')` = 暗転 → スポットライト → 点灯＋空から降りてくるカメラ（約 3.2 秒）／ `'finish'` = ビーム・火花・引きのカメラ（約 5.2 秒）／ `'jump'` = 技に同期した回り込み／ `'landing'` = 氷すれすれの低い位置／ `'kisscry'` = 席の前でゆっくり寄る（`kissAndCry` が呼ぶ）。
- 成功時：`crowd(0.9)` で手拍子 → 立って手をあげる・旗がゆれる・スマホライトのフラッシュ・光のパルス。転倒時は `crowd(0.1)` で静かに座る。`celebrate()` は内部で `crowd(1)` も呼ぶ。

### 見た目で変わった点（api は変えていない）
- スケーター：2 人のそろいの衣装（男＝紺の上着＋桃の差し色の帯・ひし形の飾り／女＝紺の身ごろ＋桃のスカート）。スカートは 2 層（サテン＋シフォン）・スカラップ裾。前髪・もみあげ・太いポニーテールとシュシュ。刃は速く動くとキラリと光る。関節の動きに約 20ms のなめらか化。お手本ペアは青緑でそろえた。
- 氷：ブレードの跡が約 40 秒残り（溝のような 2 本線）、着氷の直後は跡が濃くなる。削れた氷のかけら（硬い小片）が飛ぶ。着氷でカメラがわずかに揺れる。
- リフトの高さは成功 2.14 m（腕がのびる）／失敗 1.9〜1.96 m（腕が曲がる）。
- 影は 1 フレームに 1 回だけ更新する設定（`renderer.shadowMap.autoUpdate=false`）。大型ビジョンのため副カメラで 1 フレームおきにもう 1 回描く（low では無し）。

### U への注意
- `scene_test.html` の URL 引数：`el=jump|throw|twist|lift|spin|deathspiral|step` `ok=0` `fall=1` `eye=1` `fa=takeoff|peak|landing` `cine=intro|jump|landing|finish` `kc=1` `big=live|face|replay` `crowd=0..1` `quality=low` `at=秒` `freeze=1`、`az/d/h/ty` で固定カメラ。
- 判定の札は 3D 空間の Sprite（日本語、カメラに正対）。画面の DOM 文字とは別物なので、U の側の解説文と重ならないよう、判定表示中は下 1/4 を空けておくとよい。
- 実機 GPU での fps は未計測（下の「V の報告」参照）。

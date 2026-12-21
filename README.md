# PAIR ON ICE 2026

第2回 ShipLab Hackathon（テーマ「2026」）チーム **ハウステンボス**：タキシードネコ（大和田）／れのあ（前田）／otiek（倉持）

> 見て、滑って、見直すと、フィギュアスケートの楽しみ方がわかる。

ペアスケートの採点のしくみと見方が、遊ぶうちにわかるブラウザ 3D ゲーム。構成の採点・実況・コーチ（関西弁）は、Adaption で学習させた自分たち専用のモデルが担当し、点数の計算はルールで行う。

## 共有事項（12/21 時点）

**締切**：12/21（月）18:00 提出（動画 30〜90 秒・GitHub・作品名・キャッチコピー）→ 20:00 デモデイ（3 分）

**提出したもの**：紹介動画 https://youtu.be/Hntjp5qnmGw ／ 発表スライドと動画のファイルは Release [presentation](https://github.com/KeitoKuramochi/pair-on-ice-2026/releases/tag/presentation)

**いま遊べるもの**：`git pull` して、VOICEVOX を起動してから `node demo/server.mjs` → http://localhost:8770/ 。API キーはいらない。

- **声が低いときは VOICEVOX が動いていない**（ブラウザの声になっている）。`python3 -m http.server` で開いたときも同じで、VOICEVOX の声は出ない。タイトル画面の下に「いまはブラウザの声です」と出ていたらこの状態

- 演技中の**実況**と、見直し画面の**コーチ（関西弁）**は、学習したモデル A の答え。前もって全部の組み合わせ（16 技 × 結果 4 種 × 何番目／タイミング）を A に答えさせ、[demo/model_A_lines.json](demo/model_A_lines.json) に入れてある
- **声**：この PC で [VOICEVOX](https://voicevox.hiroshiba.jp/)（無料）を起動しておくと、実況（VOICEVOX:玄野武宏）とコーチ（VOICEVOX:白上虎太郎）の声になる。`model/start.py` で起動した場合、Mac では VOICEVOX も自動で立ち上げる
- **ゲームの裏で A をその場で動かす**こともできる（質問タイムに A が答える・コーチをその場で生成）。準備は [model/README.md](model/README.md)（Python 3.11 以上と 8GB ほどのダウンロードが要る。準備のあとは `model/.venv/bin/python model/start.py`、Windows は `model\.venv\Scripts\python model\start.py`。12/21 に新しく clone した場所で準備から起動まで確認済み）
- A の重み（LoRA）は GitHub の Release [model-A](https://github.com/KeitoKuramochi/pair-on-ice-2026/releases/tag/model-A) にある
- コーチの答えにある点数の文は外した（A はよく数字を間違えるため。点数は画面にルールで出る）
- 点数の計算・構成点はルールのまま

**学習の状況**（まとめ：[docs/学習の結果.md](docs/学習の結果.md)）：A・B とも完了。**小さい A（4B・データそのまま）の方が、大きい B（31B・データを増やした）より学習の効果が大きかった。ゲームは A を使う。**

| | 中身 | 状況 |
|---|---|---|
| A | 学習データ v4（5,871 行）、Gemma 3 4B（LoRA） | **完了**（12/18 18:20、Adaption の Gain 73.5%）。重みを落として Mac で動かし、学習前と比べた → [eval/結果.md](eval/結果.md) |
| B | v4 を Adaption で 3 万行ほどに増やしたもの、Gemma 4 31B（全体を学習） | **完了**（12/20 5:15）。勝率 学習後 61 対 学習前 39（Gain 60.9%）。31B は Mac で動かせないので、ゲームには使わない |

A の学習前 → 後（156 問、[eval/結果.md](eval/結果.md)）

- 構成採点：合計点を出せた 0 → 58 / 87 問、本物の点との差は中央値 7.3 点
- 実況：平均 629 字 → 41 字（お手本は 26 字）
- コーチ：関西弁で答えた 0 → 34 / 49 問
- 実名：学習前も後も 0
- 弱いところ：基礎点などの数字をよく間違える（例：3T の基礎点）、タイミングの違いでコーチの答えがほぼ変わらない。画面では「学習した AI」と書いて出している

**やること**

- [ ] 紹介動画（30〜90 秒）・3 分の発表・発表者を決める
- [ ] 遊んでみて、おかしな実況・コーチの答えがあれば知らせる（作り直しは `eval/gen_game_lines.py` → `eval/build_game_lines.py`）
- [ ] 提出の直前に、リポジトリを公開する

**チームで決めること**

- 構成採点を、ゲームの点とは別の「本物ならこのくらい」という参考表示にするか（れのあは、点はルールだけで出したい）
- ゲームを 2026-27 のルールに合わせるか

## どこに何があるか

| 見たいもの | 場所 |
|---|---|
| 発表用のまとめ | [docs/発表.md](docs/発表.md) |
| 学習の結果（A と B） | [docs/学習の結果.md](docs/学習の結果.md) |
| 経緯と設計（AI もまずここ） | [docs/経緯と設計.md](docs/経緯と設計.md)、[AGENTS.md](AGENTS.md) |
| ゲーム本体 | [demo/](demo/)（`index.html` から） |
| 学習した A の評価・ゲーム用の答えの作り方 | [eval/](eval/結果.md) |
| 学習した A を自分の PC で動かす | [model/README.md](model/README.md)（重みは Release [model-A](https://github.com/KeitoKuramochi/pair-on-ice-2026/releases/tag/model-A)） |
| **学習データ（決定版 v4）** | [dataset_v4/決定版.md](dataset_v4/決定版.md)、[train.csv](dataset_v4/train.csv)（5,871 行）、[eval.csv](dataset_v4/eval.csv)（156 問） |
| れのあの提案・調査 | [docs/](docs/)（`提案_れのあ*.md`、`データ収集_れのあ_1218.md`、`構成点と過去ルール_れのあ_1218.md`） |
| スケートの知識 260 件（出典つき） | [research/knowledge.md](research/knowledge.md) |
| 本物の採点データの集計（30 大会） | [research/protocols/README.md](research/protocols/README.md) |
| ルール（2025-26／2026-27） | [rules/](rules/README.md) |
| 日程と大会のルールの要点 | [00_進め方.md](00_進め方.md) |
| 旧版 | v3 [dataset_v3/](dataset_v3/決定版.md)、v2 [dataset_v2/](dataset_v2/決定版.md)（ゲームの学習ラボが今も使う） |

## 動かし方

```bash
cd demo && python3 -m http.server 8770    # http://localhost:8770/
node demo/test_game.mjs                    # テスト
node demo/lab/test_lab.mjs
node dataset_v4/make_v4.mjs                # 学習データを作り直す（CSV は手で直さない）
model/.venv/bin/python model/start.py      # 学習した A をその場で動かして遊ぶ（準備は model/README.md）
```

- 画質を最高にするときは `?hq`、3D なしは `?nogl`。
- 画面を直接開くときは `#lab`・`#judge`・`#cmp`・`#guess`・`#ask` など。
- API キーは環境変数だけに入れる。

## 入れていないもの

選手の実名を含むもの（採点表の原本・中継の字幕・動画の一覧）と、主催者の配布資料。実在の選手の名前と顔は、画面にも学習データにも出さない。

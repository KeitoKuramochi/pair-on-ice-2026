# PAIR ON ICE 2026

第2回 ShipLab Hackathon（テーマ「2026」）チーム **ハウステンボス**：タキシードネコ（大和田）／れのあ（前田）／otiek（倉持）

> 見て、滑って、見直すと、フィギュアスケートの点数がわかる。

ペアスケートの採点のしくみと見方が、遊ぶうちにわかるブラウザ 3D ゲーム。審判・実況・解説は、本物の ISU 採点表とスケートの知識で学習させた自分たち専用のモデル（Adaption AutoScientist）が担当する。

## このリポジトリの地図

| 見たいもの | 場所 |
|---|---|
| 発表用のまとめ（何を・なぜ・効果） | [docs/発表.md](docs/発表.md) |
| ゲーム本体 | [demo/](demo/)（`index.html` から） |
| 学習データ 決定版 v4（構成採点・実況・コーチ＋れのあの追加データ） | [dataset_v4/決定版.md](dataset_v4/決定版.md)、学習用 [train.csv](dataset_v4/train.csv)（5,871 行）、評価用 [eval.csv](dataset_v4/eval.csv)（156 問） |
| 学習データ v3（12/18 会議の最初の版） | [dataset_v3/決定版.md](dataset_v3/決定版.md) |
| 経緯と設計（何をしたくて、どうやったか。AI もまずここ） | [docs/経緯と設計.md](docs/経緯と設計.md)、[AGENTS.md](AGENTS.md) |
| 旧版の学習データ（記録として残す。今は使わない） | v2 [dataset_v2/](dataset_v2/決定版.md)（6,412 行）／v1 [dataset/](dataset/README.md)（5,100 行）／最初の見本 [学習データ見本.csv](学習データ見本.csv)／やめた迷路案 [dataset_maze/](dataset_maze/README.md) |
| 学習の見せ場の作り（学習ラボ・評価スクリプト） | [demo/lab/](demo/lab/) |
| スケートの知識 260 件（出典つき） | [research/knowledge.md](research/knowledge.md)、[research/sources.md](research/sources.md) |
| 本物の採点データの集計（30 大会） | [research/protocols/README.md](research/protocols/README.md) |
| 学習に使える動画 200 本の一覧 | [research/videos_public.csv](research/videos_public.csv) |
| 基礎点の確認（2025-26 公式） | [research/sov_check.md](research/sov_check.md) |
| 進め方・日程 | [00_進め方.md](00_進め方.md) |
| 音の出典 | [demo/sounds/CREDITS.md](demo/sounds/CREDITS.md) |

## 動かし方

```bash
cd demo
python3 -m http.server 8770
# ブラウザで http://localhost:8770/
```

- 重いときは自動で画質を下げる。最高画質で見るときは `http://localhost:8770/?hq`、3D なしは `?nogl`。
- 画面を直接開く: `#lab`（学習ラボ）`#judge`（AI ジャッジ席）`#cmp`（学習前後）`#guess`（あなた vs AI）`#ask`（質問）`#watch` `#perform` `#replay` `#result`
- 本物のモデルを使うとき（任意）: キーは環境変数だけに入れる。

```bash
ADAPTION_API_KEY=... ADAPTION_MODEL=... ADAPTION_BASE_MODEL=... node demo/server.mjs
node demo/lab/eval_models.mjs            # 学習前後の実測（demo/lab/results.json を作り直す）
```

- テスト: `node demo/test_game.mjs`、`node demo/lab/test_lab.mjs`、`node dataset_v2/check_v2.mjs`

## いまの状態（2026-12-18）

- 遊べる: 見る → 遊ぶ → 見直す → わかる の通し、学習の見せ場 S1〜S6
- 実データ: 審判の点のばらつき・根拠の学習データ・知識 260 件
- 学習データ v4 ができた（v3 にれのあの採点表・豆知識・実況調査から選んで追加）。AutoScientist への投入はこれから
- **見本のまま**: 学習前後の数字（勝率 72% など）と AI の答え。学習後に実測へ差し替える
- ゲームが AI に聞く形はまだ v2 のまま。v3／v4 の形（【構成採点】【実況】【コーチ】）に合わせるのはこれから
- 未確認: 本物の Adaption / YouCam API、スマホ、実機の fps

## 入れていないもの（.gitignore）

選手の実名を含むもの（採点表の PDF と対応表、動画の題名入り一覧、中継の字幕）、主催者の配布資料、やめた迷路案のゲーム本体。実在の選手の名前・顔は画面にも学習データにも出さない。

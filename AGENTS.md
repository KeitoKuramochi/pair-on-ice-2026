# AGENTS.md（AI・新しく入る人へ）

最初に `docs/経緯と設計.md` を読んでください。何をしたくて、何を決めて、どう作ったかが書いてあります。

## 要点
- 作品：ペアスケートの採点がわかるブラウザ 3D ゲーム（`demo/`）。ハッカソンの締切は 2026-12-21 18:00
- 学習データの正：`dataset_v4/`（作り直しは `node dataset_v4/make_v4.mjs`）。`dataset_v3/`・`dataset_v2/` は旧版
- Adaption に任せるのは 構成の採点・実況・コーチ（関西弁）の 3 つ。点数の計算はルール（`demo/game.js`）

## 動かし方・テスト
```bash
cd demo && python3 -m http.server 8770      # http://localhost:8770/
node demo/test_game.mjs
node demo/lab/test_lab.mjs
node dataset_v4/make_v4.mjs                  # 実名・計算・重なりの検査つき
```

## 守ること
- 実在の選手名・顔を画面にも学習データにも入れない
- `data_private/` と採点表の原本はコミットしない
- API キーは環境変数だけ
- 学習データは CSV を手で直さず、生成スクリプトを直す

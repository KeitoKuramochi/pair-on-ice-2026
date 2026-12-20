# Adaption の確認メモ（2026-12-16）

公式ドキュメント全文（https://docs.adaptionlabs.ai/llms-full.txt ）と API リファレンスで確認。「記載なし」はドキュメントに書かれていないという意味で、できないとは限らない。

## 最重要: 学習したモデルを Adaption の API で呼べるか
- Responses API の model に指定できるのは「hosted モデルの ID」か「stack/<slug>」だけ（https://docs.adaptionlabs.ai/api/resources/responses/methods/create/ ）
- Stacks の model も「GET /models?type=hosted が返す hosted モデルの id」だけ（https://docs.adaptionlabs.ai/api/resources/stacks/methods/create/ ）
- 学習済みモデルの ID は結果画面に出るが、その使い道の記載なし。ドキュメントにある手段は、チェックポイント（LoRA なら adapter_model.safetensors など）のダウンロードと、Hugging Face への手動公開だけ（https://docs.adaptionlabs.ai/autoscientist/download-the-model/ ）
- 影響: `demo/server.mjs` は学習モデルを `ADAPTION_MODEL` として Adaption の Responses API で呼ぶ前提。呼べない場合は、ダウンロードした LoRA を別の場所で動かす必要がある
- 確かめ方: 学習が終わったら、結果画面のモデル ID を Responses API に渡して試す。だめなら外部の推論サービスか手元で動かす案を用意する

## 活用賞のリーダーボード
- ドキュメントと公式サイトに「AutoScientist のリーダーボード」という機能は見つからない。近いのは各 run の結果画面の勝率グラフと best_win_rate
- 1 チームで複数モデルがある場合の扱いは手がかりなし
- 公式の「AutoScientist Challenge」は別の大会で、Adaption 社内の非公開テストで測る（https://www.adaptionlabs.ai/autoscientist-challenge ）

## 勝率の評価
- 学習データから評価用を取り分け（holdout）、ベースと学習後を 1 問ずつ比べる。割合と判定方法（LLM judge か）は記載なし
- 目標勝率の初期値: 小さいモデル 0.7、大きい Gemma 0.8、ほかの大きいモデル 0.9（API リファレンス）

## 費用
- 学習 1 回のクレジットは公開されていない。アプリの最後の注文確認で、拡張 2 種と学習の費用が分けて表示される（https://docs.adaptionlabs.ai/runbooks/autoscientist-app-walkthrough/ ）
- クレジットは失効しない（FAQ）

## Adaptive Data
- blueprint は全行にかかる。行ごとには指定できない（app walkthrough）
- 品質評価は整形後に 0〜10 点の前後比較、改善率、パーセンタイルが取れる（https://docs.adaptionlabs.ai/adaptive-data/evaluate-dataset-quality/ ）
- 一部の行だけ整形する機能は記載なし。整形したい行（コーチ・知識）だけを別データセットにして整形し、あとで結合（combine）するのが現実的（推測）
- 整形結果は enhanced_prompt / enhanced_completion という別の列に出て、元の列も残ると読める（推測を含む）

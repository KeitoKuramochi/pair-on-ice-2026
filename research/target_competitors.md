# ターゲット・需要・競合（下書き 2026-12-16）

## 1. ターゲット
フィギュアスケートに興味を持ち始めたが、採点のしくみはまだわからない人。五輪を見たかどうかは問わない。

- きっかけの例: 五輪や大会の中継、ペアの金メダルの話題、アイスショー、SNS の動画
- 困りごと: 「なぜこの点？」がわからない。中継の解説を聞いても、基礎点・出来栄え・構成点を初見では追えない
- 五輪の視聴数は「興味を持つ人が増えた」根拠の一つとして使う

## 2. 需要の根拠（確認済み）
| 事実 | 出典 |
|---|---|
| 五輪期間の地上波・BS 全 678 番組で、平均推計視聴人数 1 位は女子フリー（NHK、2/20 早朝、1,365 万 3 千人） | [ビデオリサーチ VR Digest plus](https://www.videor.co.jp/digestplus/article/tv260529.html) |
| 同ランキング上位 10 番組のうち、フィギュア関連が 4 本（団体 1,009.6 万人など） | 同上 |
| 2/17 早朝のペア決勝で日本のペアが金メダル。この日の X 投稿数が期間中最多（62,286 件） | 同上 |
| 女子フリーの世帯視聴率は関東 21.7% | [時事ドットコム](https://www.jiji.com/jc/article?k=2026022400693&g=spo) |

未確認（検索結果の要約のみ。使う前に原文を確認）:
- ISU 公式チャンネルの五輪期間の動画再生 4 億 800 万回、北京 2022 比 25 倍 — [ISU](https://www.isu.org/en/news/record-reach-historic-results-isus-olympic-digital-success-at-milano-cortina-2026)（取得失敗）
- 米 NBC の五輪中継が 2014 年以来の高水準 — [SVG](https://www.sportsvideo.org/2026/02/27/ratings-roundup-nbc-sports-takes-gold-with-milano-cortina-2026-viewership-hitting-all-time-highs/)

逆向きの材料: 人気は長期的に下がっており、観客動員も減っているという週刊誌の記事もある（[文春オンライン](https://bunshun.jp/articles/-/76110)、未読）。発表では「五輪で一時的に関心が高まった今、入口を用意する」という言い方が安全。

## 3. 競合
| 種類 | 例 | 何ができるか | 向いている人 | 本作との違い |
|---|---|---|---|---|
| 採点計算アプリ | [Score Skates](https://apps.apple.com/us/app/score-skates/id1636008565)（$4.99、初心者モードは GOE 入力なし）、[ijsPro](https://apps.apple.com/us/app/ijspro/id6479448213)、[Clean Skate](https://apps.apple.com/ie/app/clean-skate-ijs-calculator/id6755794407)、[IJS Skater Grader](https://apps.apple.com/pg/app/ijs-skater-grader/id1498267324) | 要素と GOE を入れると点を計算 | ルールを知っている人、選手・保護者 | 自分で技の略号や GOE を入れる前提。見て学ぶ流れも理由の説明もない |
| スケートゲーム | [フィギュアスケートあにまるず２](https://g.magicalrod.com/fsa2/)（基本無料、2016-17 と 2018-19 のルール、GOE 一覧表示あり） | 動物の選手を育てて滑らせる、採点画面で内訳を見る | ゲーム好き | シングル中心でペアの記載なし。ルールが古い。実際の審判の点との比較はない |
| AI 動画採点 | [Skate Score: AI Coach & Judge](https://play.google.com/store/apps/details?id=com.checkform.figskating)（ストアの要約より。詳細未確認） | 自分の演技動画を上げると AI が点を出す | 滑る人 | 対象が競技者。観戦者が見方を覚える用途ではない |
| 中継・競技側の AI | OMEGA と ISU のジャンプ計測（回転・高さ・滞空を計測し中継に表示）— [Malay Mail](https://www.malaymail.com/news/sports/2026/02/11/figure-skating-brings-in-ai-to-track-jumps-spins-amid-judging-controversies/208742) | 数値を測って見せる | 審判・放送局 | 測った数値を見せるだけで、視聴者が考えて答える仕組みはない |
| 解説記事・動画 | [Olympics.com の採点解説](https://olympics.com/en/news/how-does-figure-skating-scoring-system-work)、[Forbes の採点ガイド](https://www.forbes.com/sites/carolineprice/2026/02/07/how-is-olympic-figure-skating-judged-2026-milano-cortina-scoring-guide/) | 読んで理解する | 誰でも | 一方向。読んだ内容を試す場がない |

## 4. 差別化（新規性として言えること）
1. 知識ゼロの人向け。見つかった競合は、ルールを知っている人・滑る人向けのものか、採点の理由までは示さないものだった
2. 「見る → 予想する → 理由を聞く」の流れ。計算アプリは入力が前提、解説記事は読むだけ
3. 本物の審判の点から学習したモデル。ISU 採点表 30 大会、審判の点 53,083 個から、出来栄えの「ばらつき」と根拠を返す。審判 9 人の点が割れることを体験できる
4. 2025-26 のルールで、答えには出典番号が付く。知らないことは断る
5. 審判・実況・コーチを 1 つの学習済みモデルが演じ分ける。コーチはプログラム作成の補助、滑走後の講評、質問への回答をする
6. 自分の顔で滑る（YouCam）、架空のテレビ中継の演出

## 5. 注意
- 調べたのは英語・日本語の検索で上位に出たものだけ。「初心者が見て・予想して・理由を聞く形で採点を学べるものは見つからなかった」とは言えるが、「存在しない」とは言えない
- 中国語・韓国語圏、Steam や Web ゲーム、スケート連盟の教材は未調査

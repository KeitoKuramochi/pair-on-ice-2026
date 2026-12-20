# ルールと採点基準

ゲームの技術点（基礎点と GOE）は、このフォルダの表だけを使ってコードで計算する。過去の大会の点から点数を出すことはしない。学習データを作るときも同じ表を読む。

構成点はチームの決定で AI が判断する。上限や係数などルールで決まっている部分はコードで守らせる（`pcs.md`）。

## ファイル

| ファイル | 中身 |
|---|---|
| `2026-27/sov.csv` | 基礎点と GOE ごとの点（625 要素）。ゲームはこの季を使う |
| `2026-27/program.json` | ペアの SP・FS の要素の決まり、構成点の係数、GOE の加点の条件 |
| `2026-27/goe_plus_pairs.csv` | ペアの GOE 加点項目（要素の種類ごとに 6 項目）。1〜2 番目は +4・+5 に必須 |
| `2026-27/goe_minus_pairs.csv` | ペアの GOE 減点表（84 行）。`start_goe_max_plus2` が yes のミスがあると、開始 GOE は +2 まで |
| `2025-26/sov.csv` | 前の季の基礎点（623 要素）。「前のルールなら」の比較用 |
| `2025-26/program.json` | 前の季の要素の決まり。一部は ISU 本文ではなく各国連盟の資料から |
| `changes_2025-26_to_2026-27.md` | 2 季の違いと、今のゲームとのずれ |
| `pcs.md` | 構成点の決め方（2026-27 と昔の方式）、採点表での確認、ゲームでの分担の案 |
| `history.csv` | 昔のルールの年表（34 行）。いつからいつまでのルールかと、2026-27 ではどうなったかを並べた。豆知識で「以前は」を話すときの根拠 |

## sov.csv の列
- `code`: ISU の略号（例 `3Tw3`、`5RLi4`、`PCoSp4`）。`<` は回転不足、`<<` はダウングレード、`e` はエッジ違反、`V` は条件不足で減額
- `base`: 基礎点
- `goe_m5`〜`goe_m1`、`goe_p1`〜`goe_p5`: GOE −5〜+5 のときに足す点。原則は基礎点の 10% 刻みだが、端数は表の値をそのまま使う
- `group`: jump, spin, step, lift, twist, throw, death_spiral, pivot, pair_spin, choreo
- `discipline`: single_pair（両方）か pair（ペアだけ）
- `source`: 原典

## 原典
- ISU Communication 2786（2026-27 の基礎点、2026-05-08 更新）: https://isu-d8g8b4b7ece7aphs.a03.azurefd.net/isudamcontainer/CMS/Corporate-Site/Governance/Transparency/ISU-Communications/2786-SinglesPairs-SOV-2026-27-updated-26-05-08-1778227839-8725.pdf
- ISU Communication 2707（2025-26 の基礎点）: https://isu-d8g8b4b7ece7aphs.a03.azurefd.net/isudamcontainer/CMS/Corporate-Site/Governance/Transparency/ISU-Communications/2707-ISU-SOV-SinglesPairs-2025-26-25-05-01-1747377995-9986.pdf
- ISU Special Regulations & Technical Rules 2026（Rule 620・621）: https://isu-d8g8b4b7ece7aphs.a03.azurefd.net/isudamcontainer/CMS/Corporate-Site/Governance/Isu-Regulations/3a--FS-Single---Pair-and-Ice-Dance-Sports-Rules-2026-1781102224-4036.pdf
- ISU Technical Panel Handbook Pair Skating 2026-27、ISU Communication 2769
- ISU Special Regulations & Technical Rules 2006（2006 年 6 月版）: 昔の構成点の項目と係数、ペアの後半ボーナス
- ISU Communication 2788（GOE の加点項目と減点表、2026-05-19 更新。米国連盟の掲載）: https://s3.us-east-2.amazonaws.com/sidearm.nextgen.sites/usafs.sidearmsports.com/documents/2026/5/26/ISU_2788-SP-Levels-and-GOE-2026-Updated-MAY-19_with_notes.pdf

PDF は pdftotext で読み、表の行を機械的に取り出した。GOE の値が基礎点の 10% 刻みと合うことを全行で検算した。合わないのはノービスのボーナス付き（`b`）8 行だけで、これはボーナスを除いた基礎点から GOE を出すため。

## GOE の決め方（2026-27、Communication 2788）
1. 加点項目をいくつ満たしたかで開始 GOE を決める。1 つで +1、2 つで +2、3 つで +3、4 つで +4、5 つ以上で +5
2. +4・+5 には、その要素の 1・2 番目の項目が両方必要
3. 減点が必要なミスが 1 つでもあれば、開始 GOE は +4 まで。減点表で灰色の欄のミス（`start_goe_max_plus2` が yes）なら +2 まで
4. 開始 GOE から減点表の値を引いた結果が最終の GOE。転倒は −5
5. 審判 9 人の GOE から最高と最低を除いた平均を、sov.csv の GOE の点に換算する

減点表の値の範囲と灰色の欄は、PDF の 15 ページを画像にして目で確認した。表のセルが結合されているため、テキスト抽出だけでは読み取れない。「FS: 点の付かないジャンプ」の行だけ灰色かどうかが判別しにくく、要確認とした。

## history.csv の列
- `old_rule_ja`: 昔のルールの内容
- `valid_from`・`valid_to`: そのルールが使われた季。`〜` は始まりが資料にないもの、`要確認` は確かめていないもの
- `rule_2026_27_ja`: 2026-27 のルールではどうなっているか
- `related`: 関係する豆知識（T）と知識ベース（K）の番号

豆知識や解説で昔のルールを話すときは、必ず「2025-26 までは」のように季を付ける。今のルールとして話すのは `rule_2026_27_ja` だけにする。

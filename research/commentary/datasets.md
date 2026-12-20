# 実況・解説のデータセット候補とライセンス

取得日 2026-12-18。ライセンスは各ページと GitHub API（`gh api repos/<repo>`）で確認した。「記載なし」は確認した範囲で見つからなかったという意味。

## 結論

- フィギュアスケートの実況テキストを、明確なライセンス付きで公開しているデータセットは見つからなかった。
- 一番近い FSAnno は英語放送の音声を Whisper で文字起こししたもので、ライセンスの記載がなく、配布も止まっている。学習データには使えない。
- 日本語の実況コーパスは産総研（AIST）のサッカーとレースゲームのものがあるが、どちらも再配布と商用利用が禁止。ハッカソンで作ったモデルや生成データを公開する予定があるなら、使わないほうが安全。
- 当面は、ISU の公式文書と自作テンプレートで作る今の方針が妥当。

## 一覧

| 名前 | 言語 | 競技 | 規模 | ライセンス | 確認した URL | 使えるか |
|---|---|---|---|---|---|---|
| FSAnno（FSBench の元データ） | 記載なし。ISU の GP と JGP の国際映像なので英語と推定 | フィギュア | 783 演技、約 76 時間。解説は音声を Whisper で文字起こしし、要素に時刻で割り当て | 記載なし。GitHub に LICENSE なし。論文の arXiv ライセンスは論文本体のみ | https://arxiv.org/html/2504.19514v1 ／ https://github.com/Moomin-Fin/Ano | 不可。Google フォームで申請制、2025 年 5 月から配布停止とある |
| Live Football Commentary（LFC） | 日本語（J リーグ 2021） | サッカー | 40 試合分の SRT | 独自の利用規約。非商用の学術研究のみ、再配布・公開禁止、派生データにも同じ制限 | https://kirt.airc.aist.go.jp/corpus/en/LFC | 原則不可。研究目的の文体分析にとどめるなら規約の確認が必要 |
| RacingGame Commentary Dataset | 日本語（後述の調査論文による。データページには言語の記載なし） | レースゲーム | 1,389 レース、129,226 発話、約 700GB | ライセンス名なし。再配布と商用利用は禁止と明記 | https://kirt.airc.aist.go.jp/corpus/en/RacingCommentary ／ https://aclanthology.org/2021.inlg-1.11 | 不可に近い。申請制 |
| SCBench | 英語 | 陸上、バスケ、サッカー、体操、卓球、テニス。フィギュアなし | 5,775 クリップ | 記載なし。「近日公開」のまま | https://ar5iv.labs.arxiv.org/html/2412.17637 | 不可 |
| 将棋解説コーパス群（Kameko ほか、Mori ほか） | 日本語 | 将棋 | 最大 約 74 万文 | 調査論文の表では記載なし | https://arxiv.org/html/2506.17294v1 （調査論文。各コーパスのページは未確認） | 競技が違いすぎる。参考外 |
| MMFS | なし（解説テキストなし） | フィギュア | 骨格データ | リポジトリは MIT。RGB 映像は著作権の問題で個別連絡 | https://github.com/dingyn-reno/mmfs | 実況用途には関係なし |
| FineFS | なし（解説テキストなし） | フィギュア | 映像と骨格 | GitHub API で license は null（記載なし） | https://github.com/yanliji/FineFS-dataset | 実況用途には関係なし |
| Termcat Figure Skating | カタルーニャ語、英語、仏語、西語 | フィギュア用語集 | 不明 | CC BY-ND 4.0（改変不可） | https://huggingface.co/datasets/FrancophonIA/Termcat_Figure_Skating | 日本語なし。改変不可なので学習データへの加工は不可 |
| turkish-figure-skating-qa | トルコ語 | フィギュアの QA | 526 件。大半は DeepSeek-V3 で生成 | GPL-3.0 | https://huggingface.co/datasets/filiz-yalcin/turkish-figure-skating-qa | 実況ではなく QA。参考外 |
| OSL-loc-FigureSkating | 不明 | フィギュア | 不明 | Hugging Face 上は「other」。閲覧に認証が必要で中身は未確認 | https://huggingface.co/datasets/OpenSportsLab/OSL-loc-FigureSkating | 未確認 |

## 補足

- Hugging Face のデータセット検索 API で「figure skating」「commentary japanese」「jikkyo」を検索した。日本語の実況データは出てこなかった。
- 調査論文 AI-Generated Game Commentary（arXiv 2506.17294）は 45 のデータセットを整理しているが、フィギュアや採点競技のものは含まれていない。
- 検索で名前だけ出てきたもの（ボクシング実況の BoxComm など）はページを開いていないので表に入れていない。

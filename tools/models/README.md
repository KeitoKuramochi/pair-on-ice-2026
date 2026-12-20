# 人体モデルの作り方

`demo/models/` の `woman.glb`・`man.glb`・`coach_mpfb.glb`（前のコーチ）は、このフォルダのスクリプトで作る。

## 必要なもの
- Blender 5.2
- MPFB 拡張（MakeHuman の Blender 版）。`blender --online-mode --command extension install mpfb --enable`
- MakeHuman system assets（CC0）。https://files.makehumancommunity.org/asset_packs/makehuman_system_assets/makehuman_system_assets_cc0.zip を MPFB のユーザーデータ（`~/Library/Application Support/Blender/5.2/extensions/.user/blender_org/mpfb/data`）に展開する

## 作り直し
```bash
blender -b --python tools/models/build.py -- tools/models/woman.json demo/models/woman.glb /tmp/woman.png
```
最後の引数はプレビュー画像（正面と横）の出力先。

## 設定（*.json）
| キー | 中身 |
|---|---|
| `info.phenotype` | 体型。性別・年齢・筋肉・体重・身長など 0〜1 |
| `info.hair` など | 髪・眉・まつげ・目・服の素材 |
| `regions` | 衣装の塗り分け。骨の名前ごとに、どのマテリアルにするか |
| `colors` | 塗り分けの仮の色。ゲーム側で色を付け直す |
| `neck_offset`・`waist_offset` | 首まわりと腰の境目の高さ |

## できたモデル
| ファイル | 身長 | 中身 |
|---|---|---|
| `woman.glb` | 約 1.59 m | 女性の選手。マテリアル `suit`（胴）・`sleeve`（腕）・`tights`（脚） |
| `man.glb` | 約 1.86 m | 男性の選手。マテリアル `suit`（上半身と腕）・`pants`（脚） |
| `coach_mpfb.glb` | 約 1.68 m | 前のコーチ。ジャケットとジーンズ（素材のまま） |

骨は 53 本（MPFB の `game_engine`）。テクスチャは WebP、1 体あたり約 1.4 MB。

## ライセンス
MakeHuman で書き出したモデルと system assets は CC0。MPFB 本体（GPL）はリポジトリに入れていない。

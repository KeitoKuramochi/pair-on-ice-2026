# Tripo で作ったコーチ（標準。前の MakeHuman 版は ?coach=mpfb）

1. Tripo（Pro）で A ポーズの画像を作り（無料枠）、H3.5 の HD モデルを生成（70 クレジット）。GLB・4K で書き出す。
2. 骨と重み: `SHF=1.15 SMREP=6 TEX=4096 IMGF=JPEG TF=200000 blender -b --python rig_a.py -- in.glb rigged.glb 80000`
   - 手が太ももに近く重みの自動計算が解けないので、ボクセルで作った代わりの形で計算して本体へ写す。
3. なめらかに: `IMGF=JPEG blender -b --python smooth.py -- rigged.glb demo/models/coach.glb`
4. 顔の位置: `blender -b --python facecam.py -- coach_ai.glb face.png` で正面を撮り、目と口の位置を `demo/scene/aiface.js` の FACE_9 に書く
   （画像の 1px = 0.5mm、中心は出力の MAP 行）。

Tripo の元データ（180MB 前後）はリポジトリに入れない。

## 選手（2026-12-21 追加）

Tripo の画像から 3D（H3.5、4K）→ GLB を書き出し、次の順で処理する。`?skaters=ai` のときだけゲームで使う（`demo/models/skater_m.glb`・`skater_w.glb`）。

```
SHF=1.15 SMREP=6 TEX=4096 IMGF=JPEG TF=200000 blender -b --python rig_a.py -- in.glb rig.glb 150000 -y
blender -b --python fixarm.py -- rig.glb out.glb
```

- 前後は Tripo の出力では常に同じなので `-y` で固定する（自動判定は白い靴で逆になった）
- rig_a.py: 指先を探すとき、腕の中心が急に体へ戻ったところで止める（脚を指先と取り違えないように）
- fixarm.py: 手から表面に沿って遠い頂点（スカート・腰）から腕の重みを外す。継ぎ目をつないで法線をなめらかにする
- rig_t.py: T ポーズ用（テキスト生成のモデル）。重みは代わりの形で計算して写す

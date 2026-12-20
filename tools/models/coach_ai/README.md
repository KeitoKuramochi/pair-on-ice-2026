# コーチのモデルの作り方

1. Tripo Studio で生成したコーチを、ビューアで正面から撮る（全身 `front.png`、顔のアップ `face.png`）
2. `gen21.py front.png <出力名>` で Hugging Face の Hunyuan3D-2.1 から色付きの GLB を得る
3. `blender -b --python rig.py -- in.glb rigged.glb 40000` で骨（ゲームと同じ名前）と重みを付ける
4. `blender -b --python faceproj.py -- rigged.glb face.png face.glb` で顔のアップを UV テクスチャへ焼き込む（目・口・あご・髪の上端の位置を合わせてある）
5. `blender -b --python smooth.py -- face.glb coach.glb` でなめらかな法線にして `demo/models/coach.glb` へ置く

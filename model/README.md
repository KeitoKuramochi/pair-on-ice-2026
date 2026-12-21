# 学習した A を自分の PC で動かす

ゲームは **A がなくても遊べる**（実況とコーチは、前もって A に答えさせた [demo/model_A_lines.json](../demo/model_A_lines.json) を使う）。
ここに書いてある準備をすると、ゲームの裏で A がその場で動き、次の 2 つが A の答えになる。

- **質問タイム**（見直し画面の「質問」）：好きな質問に A が関西弁のコーチとして答える（1 問 7〜10 秒）
- **コーチ**（見直し画面の左下）：その技の本当の結果（出来栄え・スタミナ）で A に聞き直す（「その場で生成」と出る）

## 要るもの

- Python 3.11 以上（3.12 で確認）、Node.js、空き 20GB くらい
- GPU か Apple シリコンの Mac（12/20 に M シリーズの Mac で確認）。CPU だけでも動くが、1 問 1 分以上かかる
- 元のモデル（約 8GB）を落とすので、速い回線で

## 準備（1 回だけ）

Mac・Linux:
```bash
cd pair-on-ice-2026
python3 -m venv model/.venv
model/.venv/bin/pip install -r model/requirements.txt
model/.venv/bin/python model/setup.py
```

Windows（PowerShell。NVIDIA の GPU があるなら、先に https://pytorch.org の手順で CUDA 版の torch を入れる）:
```powershell
cd pair-on-ice-2026
py -m venv model\.venv
model\.venv\Scripts\pip install -r model\requirements.txt
model\.venv\Scripts\python model\setup.py
```

`setup.py` がやること：

1. A の LoRA（約 216MB）を GitHub の Release [model-A](https://github.com/KeitoKuramochi/pair-on-ice-2026/releases/tag/model-A) から落とす（`gh` でログインしていれば自動。リポジトリが非公開のうちは `gh` が要る。だめなら Release のページから `A_lora.tgz` を落として `--lora-tgz <ファイル>` を付けて実行）
2. 元のモデル `unsloth/gemma-3-4b-pt`（Gemma 3 4B と同じ重み、ログイン不要）を Hugging Face から落とし、文字の部分だけを取り出す
3. どちらも `model/weights/` に置く（Git には入らない）

## 遊ぶ

```bash
model/.venv/bin/python model/start.py          # Mac・Linux（bash model/start.sh でも同じ）
model\.venv\Scripts\python model\start.py      # Windows
```

A（http://127.0.0.1:8771）とゲーム（http://localhost:8770/）が一度に起動する。ブラウザで http://localhost:8770/ を開く。止めるときは Ctrl+C。
ゲームのサーバーのログに「学習した A: つながった（mps / cuda / cpu）」と出れば OK。A が動いていなければ、前もって作った答えで動く。

## しくみ

```
ブラウザ（demo/ai.js） → node demo/server.mjs（/api/ask・/api/coach）→ python model/serve.py（A）
                         ↑ A が動いていなければ 503 → ゲームは前もって作った答え・ルールに戻る
```

- A に渡す形は学習データ（dataset_v4）と同じ：`【コーチ】質問／…`、`【コーチ】リプレイ／要素: …／結果: …／出来栄え: …／タイミング: …／スタミナ: …`
- A は数字をよく間違えるので、コーチの答えから点数の文は外す（点数は画面にルールで出す）。出典番号（[K076] など）と「本物の大会では…」の文も外す（`serve.py` の `clean`）

## 注意

- 元のモデルは Gemma の利用規約（https://ai.google.dev/gemma/terms）に従う
- A の答えは学習データの言い回しをまねているだけで、中身はよく間違える（[eval/結果.md](../eval/結果.md)）。画面では「学習した AI」と書いて出している

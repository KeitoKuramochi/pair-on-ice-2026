"""学習した A を動かす準備（1 回だけ）。model/weights/ に 2 つ置く。
  1. A の LoRA（約 216MB）… GitHub の Release から（gh コマンド、またはブラウザで落として --lora-tgz で渡す）
  2. 元のモデル Gemma 3 4B（約 8GB）… Hugging Face から落とし、文字の部分だけを取り出す（画像の部分は使わない）
使い方:
  python model/setup.py                       # gh でログイン済みなら全部自動
  python model/setup.py --lora-tgz ~/Downloads/A_lora.tgz   # Release から手で落とした場合
"""
import argparse, json, os, shutil, subprocess, sys, tarfile

HERE = os.path.dirname(os.path.abspath(__file__))
W = os.path.join(HERE, "weights")
LORA = os.path.join(W, "A_lora")
BASE = os.path.join(W, "base_text")
REPO = "KeitoKuramochi/pair-on-ice-2026"
TAG = "model-A"
TGZ_NAME = "A_lora.tgz"
# 学習に使われた元のモデル（Adaption 内部の写し）と同じ重みの公開版。ログインなしで落とせる
BASE_REPO = "unsloth/gemma-3-4b-pt"

ap = argparse.ArgumentParser()
ap.add_argument("--lora-tgz")
ap.add_argument("--base-src", help="元のモデルをもう落としてあるフォルダ（あれば Hugging Face から落とさない）")
a = ap.parse_args()
os.makedirs(W, exist_ok=True)

# ---- 1. LoRA ----
if not os.path.exists(os.path.join(LORA, "adapter_model.safetensors")):
    tgz = a.lora_tgz and os.path.expanduser(a.lora_tgz)
    if not tgz:
        tgz = os.path.join(W, TGZ_NAME)
        if not os.path.exists(tgz):
            print("LoRA を GitHub の Release から落とします…")
            ok = False
            if shutil.which("gh"):
                ok = subprocess.run(["gh", "release", "download", TAG, "-R", REPO, "-p", TGZ_NAME, "-D", W]).returncode == 0
            if not ok:  # 公開リポジトリなら gh なしで落とせる
                import urllib.request
                url = f"https://github.com/{REPO}/releases/download/{TAG}/{TGZ_NAME}"
                print("gh なしで落とします:", url)
                try:
                    urllib.request.urlretrieve(url, tgz + ".part"); os.replace(tgz + ".part", tgz); ok = True
                except Exception as e:
                    print("  だめでした:", e)
            if not ok:
                sys.exit(f"落とせませんでした。https://github.com/{REPO}/releases/tag/{TAG} から {TGZ_NAME} を落として\n"
                         f"  python model/setup.py --lora-tgz <落としたファイル>\nを実行してください。")
    os.makedirs(LORA, exist_ok=True)
    with tarfile.open(tgz) as t:
        for m in t.getmembers():
            if m.isfile() and not m.name.startswith(("/", "..")) and ".." not in m.name:
                m.name = os.path.basename(m.name)
                t.extract(m, LORA, filter="data")
    print("LoRA:", LORA)
else:
    print("LoRA はもうあります:", LORA)

# ---- 2. 元のモデル（文字の部分だけ）----
if not os.path.exists(os.path.join(BASE, "config.json")):
    from huggingface_hub import snapshot_download
    from safetensors.torch import load_file, save_file
    if a.base_src:
        src = os.path.expanduser(a.base_src)
    else:
        print(f"元のモデル {BASE_REPO} を落とします（約 8GB）…")
        src = snapshot_download(BASE_REPO, allow_patterns=["*.safetensors", "*.json", "tokenizer.model"])
    idx = json.load(open(os.path.join(src, "model.safetensors.index.json")))
    sd = {}
    for f in sorted(set(idx["weight_map"].values())):
        for k, v in load_file(os.path.join(src, f)).items():
            # 画像つきの形（Gemma3ForConditionalGeneration）から、文字のモデルの重みだけを取り出す
            for p in ("model.language_model.", "language_model.model.", "language_model."):
                if k.startswith(p):
                    nk = "model." + k[len(p):] if not k[len(p):].startswith(("model.", "lm_head")) else k[len(p):]
                    sd[nk] = v
                    break
    os.makedirs(BASE, exist_ok=True)
    save_file(sd, os.path.join(BASE, "model.safetensors"), metadata={"format": "pt"})
    # 文字のモデルの設定は、LoRA に付いてきた config.json（Gemma3ForCausalLM）をそのまま使う
    shutil.copy(os.path.join(LORA, "config.json"), os.path.join(BASE, "config.json"))
    for f in ("tokenizer.json", "tokenizer_config.json", "special_tokens_map.json", "tokenizer.model", "generation_config.json"):
        if os.path.exists(os.path.join(src, f)):
            shutil.copy(os.path.join(src, f), BASE)
    print("元のモデル（文字の部分）:", BASE, f"（{len(sd)} 個の重み）")
else:
    print("元のモデルはもうあります:", BASE)
print("準備できました。次は: python model/start.py")

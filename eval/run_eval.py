"""学習したモデル（LoRA）と元のモデルに dataset_v4/eval.csv の問題を解かせ、答えを jsonl に書く。

使い方（重みはリポジトリの外に置く）:
  python eval/run_eval.py --base <元のモデルのフォルダ> --adapter <LoRA のフォルダ> --out eval/out_A.jsonl
  python eval/run_eval.py --base <元のモデルのフォルダ> --out eval/out_base.jsonl   # 学習前
途中で止めても、続きから再開する（out に書き済みの問題は飛ばす）。
"""
import argparse, csv, json, os, sys, time

import torch
from transformers import AutoModelForCausalLM, AutoTokenizer

ap = argparse.ArgumentParser()
ap.add_argument("--base", required=True)
ap.add_argument("--adapter")
ap.add_argument("--eval", default=os.path.join(os.path.dirname(__file__), "..", "dataset_v4", "eval.csv"))
ap.add_argument("--out", required=True)
ap.add_argument("--max-new", type=int, default=400)
ap.add_argument("--limit", type=int, default=0)
a = ap.parse_args()

dev = "mps" if torch.backends.mps.is_available() else "cpu"
# 学習時のチャットの形（[INST] … [/INST]）は LoRA 側のトークナイザーが持っている
tok = AutoTokenizer.from_pretrained(a.adapter or a.base)
model = AutoModelForCausalLM.from_pretrained(a.base, torch_dtype=torch.bfloat16).to(dev)
if a.adapter:
    from peft import PeftModel
    model = PeftModel.from_pretrained(model, a.adapter).to(dev)
model.eval()

rows = list(csv.DictReader(open(a.eval, encoding="utf-8")))
if a.limit:
    rows = rows[: a.limit]
done = set()
if os.path.exists(a.out):
    done = {json.loads(l)["i"] for l in open(a.out, encoding="utf-8")}

tmpl_tok = AutoTokenizer.from_pretrained(a.adapter) if a.adapter else None
with open(a.out, "a", encoding="utf-8") as f:
    for i, r in enumerate(rows):
        if i in done:
            continue
        if tmpl_tok is not None and tmpl_tok.chat_template:
            text = tmpl_tok.apply_chat_template([{"role": "user", "content": r["prompt"]}], tokenize=False)
        else:
            text = tok.bos_token + "[INST] " + r["prompt"] + " [/INST]"
        ids = tok(text, return_tensors="pt", add_special_tokens=False).to(dev)
        t0 = time.time()
        with torch.no_grad():
            out = model.generate(**ids, max_new_tokens=a.max_new, do_sample=False,
                                 repetition_penalty=1.05, use_cache=True, pad_token_id=tok.eos_token_id)
        ans = tok.decode(out[0][ids["input_ids"].shape[1]:], skip_special_tokens=True).strip()
        rec = {"i": i, "task": r["task"], "group": r["group"], "prompt": r["prompt"],
               "ref": r["completion"], "out": ans, "sec": round(time.time() - t0, 1)}
        f.write(json.dumps(rec, ensure_ascii=False) + "\n")
        f.flush()
        print(i, r["task"], rec["sec"], "s", ans[:60].replace("\n", " "), file=sys.stderr, flush=True)

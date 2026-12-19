"""学習した A に、ゲームが聞く問い（eval/game_prompts.json）を全部答えさせる → eval/out_game.jsonl
そのあと eval/build_game_lines.py で demo/model_A_lines.json にまとめる。途中から再開できる。
使い方: python eval/gen_game_lines.py --base <base_text> --adapter <LoRA>
"""
import argparse, json, os, sys, time
import torch
from transformers import AutoModelForCausalLM, AutoTokenizer
from peft import PeftModel

here = os.path.dirname(os.path.abspath(__file__))
ap = argparse.ArgumentParser()
ap.add_argument("--base", required=True)
ap.add_argument("--adapter", required=True)
ap.add_argument("--out", default=os.path.join(here, "out_game.jsonl"))
a = ap.parse_args()

dev = "mps" if torch.backends.mps.is_available() else "cpu"
tok = AutoTokenizer.from_pretrained(a.adapter)
model = AutoModelForCausalLM.from_pretrained(a.base, torch_dtype=torch.bfloat16).to(dev)
model = PeftModel.from_pretrained(model, a.adapter).to(dev).eval()

items = json.load(open(os.path.join(here, "game_prompts.json"), encoding="utf-8"))
done = set()
if os.path.exists(a.out):
    done = {json.dumps(json.loads(l)["key"]) for l in open(a.out, encoding="utf-8")}
with open(a.out, "a", encoding="utf-8") as f:
    for it in items:
        if json.dumps(it["key"]) in done:
            continue
        text = tok.apply_chat_template([{"role": "user", "content": it["prompt"]}], tokenize=False)
        ids = tok(text, return_tensors="pt", add_special_tokens=False).to(dev)
        t0 = time.time()
        with torch.no_grad():
            out = model.generate(**ids, max_new_tokens=60 if it["key"][0] == "live" else 200, do_sample=False,
                                 repetition_penalty=1.05, use_cache=True, pad_token_id=tok.eos_token_id)
        ans = tok.decode(out[0][ids["input_ids"].shape[1]:], skip_special_tokens=True).strip()
        f.write(json.dumps({"key": it["key"], "prompt": it["prompt"], "out": ans, "sec": round(time.time() - t0, 1)}, ensure_ascii=False) + "\n")
        f.flush()
        print(it["key"], round(time.time() - t0, 1), ans[:50].replace("\n", " "), file=sys.stderr, flush=True)
print("ALLDONE", file=sys.stderr)

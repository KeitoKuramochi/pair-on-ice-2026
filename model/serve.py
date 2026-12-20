"""学習した A をこの PC で動かす小さなサーバー（ゲームの server.mjs から呼ばれる）。
  python model/serve.py            → http://127.0.0.1:8771/
  POST /generate {"kind": "ask"|"coach"|"live", "prompt": "…"} → {"text": "…", "sec": 1.2}
  GET  /health → {"ok": true, "device": "mps"}
先に python model/setup.py で model/weights/ を用意しておく。GPU（CUDA）・Apple シリコン（MPS）・CPU のどれでも動く（CPU は遅い）。
"""
import json, os, re, sys, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import torch
from transformers import AutoModelForCausalLM, AutoTokenizer
from peft import PeftModel

HERE = os.path.dirname(os.path.abspath(__file__))
LORA = os.environ.get("A_LORA", os.path.join(HERE, "weights", "A_lora"))
BASE = os.environ.get("A_BASE", os.path.join(HERE, "weights", "base_text"))
PORT = int(os.environ.get("A_PORT", "8771"))
for d in (LORA, BASE):
    if not os.path.exists(os.path.join(d, "config.json")):
        sys.exit(f"{d} がありません。先に python model/setup.py を実行してください。")

dev = "cuda" if torch.cuda.is_available() else "mps" if torch.backends.mps.is_available() else "cpu"
dtype = torch.bfloat16 if dev != "cpu" else torch.float32
print(f"読み込み中…（{dev}）", flush=True)
tok = AutoTokenizer.from_pretrained(LORA)       # 学習時の会話の形（[INST] … [/INST]）は LoRA 側にある
model = AutoModelForCausalLM.from_pretrained(BASE, dtype=dtype).to(dev)
model = PeftModel.from_pretrained(model, LORA).to(dev).eval()
lock = threading.Lock()                          # 1 度に 1 問ずつ（GPU のメモリを食い合わないように）

MAX_NEW = {"live": 60, "coach": 200, "ask": 220}

def clean(kind, t):
    t = re.sub(r"\s*\[[A-Z]\d*[^\]\n]*\]?", "", t)              # 学習データの出典番号 [K076]・[T231] など
    t = re.sub(r"[（(]出典[^）)]*[）)]", "", t)
    t = re.sub(r"\s*ちなみに[^\n]*", "", t)                    # 「本物の大会では平均…」は確かめられない数字なので出さない
    if kind == "live":
        return t.strip().split("\n")[0].strip()
    if kind == "coach":                                       # 点数の文はモデルがよく間違える。点数は画面にルールで出す
        t = "\n".join(x for x in t.split("\n") if not re.search(r"基礎点|合わせて\s*-?[0-9.]+\s*点", x))
    return re.sub(r"\s*\n\s*", " ", t).strip()

def generate(kind, prompt):
    text = tok.apply_chat_template([{"role": "user", "content": prompt}], tokenize=False)
    ids = tok(text, return_tensors="pt", add_special_tokens=False).to(dev)
    with lock, torch.no_grad():
        out = model.generate(**ids, max_new_tokens=MAX_NEW.get(kind, 200), do_sample=False,
                             repetition_penalty=1.05, use_cache=True, pad_token_id=tok.eos_token_id)
    return tok.decode(out[0][ids["input_ids"].shape[1]:], skip_special_tokens=True).strip()

class H(BaseHTTPRequestHandler):
    def _send(self, code, obj):
        b = json.dumps(obj, ensure_ascii=False).encode()
        self.send_response(code); self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)
    def do_GET(self):
        if self.path == "/health": return self._send(200, {"ok": True, "device": dev, "model": "A（gemma-3-4b-pt + LoRA）"})
        self._send(404, {"error": "not found"})
    def do_POST(self):
        if self.path != "/generate": return self._send(404, {"error": "not found"})
        try:
            n = int(self.headers.get("Content-Length", 0))
            if n > 16384: return self._send(413, {"error": "too large"})
            body = json.loads(self.rfile.read(n) or b"{}")
            kind = body.get("kind") if body.get("kind") in MAX_NEW else "coach"
            prompt = str(body.get("prompt", ""))[:1500]
            if not prompt: return self._send(400, {"error": "no prompt"})
            t0 = time.time()
            text = clean(kind, generate(kind, prompt))
            sec = round(time.time() - t0, 1)
            print(f"[{kind}] {sec}s {prompt[:40]!r} → {text[:40]!r}", flush=True)
            self._send(200, {"text": text, "sec": sec})
        except Exception as e:
            print("error", type(e).__name__, str(e)[:120], flush=True)
            self._send(500, {"error": "generate failed"})
    def log_message(self, *a): pass

# 起動直後の 1 問目は遅いので、1 回空で動かしておく
generate("live", "【実況】ペア・ショート／1/7番目／要素: 3T（トリプルトウループ）／結果: 完璧／出来栄え: +3／スタミナ: 100／連続成功: 0")
print(f"学習した A が動いています: http://127.0.0.1:{PORT}/（止めるときは Ctrl+C）", flush=True)
ThreadingHTTPServer(("127.0.0.1", PORT), H).serve_forever()

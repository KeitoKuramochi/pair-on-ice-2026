"""eval/out_game.jsonl（学習した A の答え）→ demo/model_A_lines.json（ゲームが読む）
実名が入った行・空の行は捨てる（その場所はゲームがルールベースで埋める）。"""
import json, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from score import has_name

here = os.path.dirname(os.path.abspath(__file__))
live, coach, dropped = {}, {}, 0
for l in open(os.path.join(here, "out_game.jsonl"), encoding="utf-8"):
    r = json.loads(l); k = r["key"]; t = r["out"].strip()
    t = re.sub(r"\s*\[[A-Z]\d*[^\]\n]*\]?", "", t)              # 学習データの出典番号 [K076]・[T231] は画面に出さない
    t = re.sub(r"\s*ちなみに[^\n]*", "", t).strip()           # 「本物の大会では…」の数字は確かめられないので出さない
    if k[0] == "live":
        t = t.split("\n")[0].strip()
        if k[3] < 6:
            t = re.sub(r"^最後の要素、", "", t)          # 途中の技なのに「最後」と言った分は削る
    else:
        # 点数の文（基礎点…合わせて…点）はモデルがよく間違える。点数は画面にルールで出すので、コーチの答えからは外す
        t = "\n".join(x for x in t.split("\n") if not re.search(r"基礎点|合わせて\s*-?[0-9.]+\s*点", x))
        t = re.sub(r"\s*\n\s*", " ", t)
        m = re.match(r"^(.{0,220}[。！？!?])", t)       # 長いものは文の切れ目で止める
        if len(t) > 230 and m: t = m.group(1)
    if len(t) < 8 or has_name(t):
        dropped += 1; continue
    if k[0] == "live":
        arr = live.setdefault(k[1], {}).setdefault(k[2], [None] * 7); arr[k[3]] = t
    else:
        coach.setdefault(k[1], {}).setdefault(k[2], {})[k[3]] = t
for el in live.values():
    for kind, arr in el.items():
        for i in range(7):
            if arr[i] is None: arr[i] = next((x for x in arr if x), "")
out = {"model": "gemma-3-4b-pt + LoRA（Adaption AutoScientist で学習した A、Mac で事前に生成）",
       "live": live, "coach": coach}
json.dump(out, open(os.path.join(here, "..", "demo", "model_A_lines.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=0)
print("live", sum(len(v) for v in live.values()), "coach", sum(len(c) for v in coach.values() for c in v.values()), "dropped", dropped)

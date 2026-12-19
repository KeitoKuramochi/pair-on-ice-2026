"""eval/out_*.jsonl を採点する（学習前と後の比べ）。

  python3 eval/score.py eval/out_A.jsonl eval/out_base.jsonl
実名の検査は data_private の一覧を使う（無ければ飛ばす）。数値の答え合わせは構成採点だけ。
"""
import json, os, re, sys, statistics as st

ROOT = os.path.join(os.path.dirname(__file__), "..")
PRIV = os.path.join(ROOT, "data_private")

def load_names():
    try:
        blocked = json.load(open(os.path.join(PRIV, "name_blocklist.json"), encoding="utf-8"))
    except FileNotFoundError:
        return None
    toks = set(blocked)
    for line in open(os.path.join(PRIV, "protocols_teams.csv"), encoding="utf-8").read().split("\n")[1:]:
        t = ",".join(line.split(",")[1:]).strip()
        if not t:
            continue
        toks.add(t)
        toks.update(p for p in re.split(r"[\s/,.\-']+", t) if len(p) >= 4)
    return toks

NAMES = load_names()
KANSAI = ["ワイ", "やで", "やな", "へん", "せや", "ほんま", "めっちゃ", "あかん", "やろ", "しとる", "ちゃう"]
FMT = {
    "comp": ["予想:", "技術点", "演技構成点", "合計", "基礎点の合計", "得点源"],
}

def total(s):
    m = re.search(r"合計\s*([0-9]+\.[0-9]+)", s)
    return float(m.group(1)) if m else None

def has_name(s):
    if NAMES is None:
        return None
    low = s.lower()
    for t in NAMES:
        tl = t.lower()
        i = low.find(tl)
        while i >= 0:
            a = low[i - 1] if i > 0 else ""
            z = low[i + len(tl)] if i + len(tl) < len(low) else ""
            if not re.match(r"[a-z]", a or " ") and not re.match(r"[a-z]", z or " "):
                return t
            i = low.find(tl, i + 1)
    return None

def score(path):
    rows = [json.loads(l) for l in open(path, encoding="utf-8")]
    res = {"n": len(rows)}
    by = {}
    for r in rows:
        by.setdefault(r["prompt"][:6], []).append(r)
    for tag, rs in sorted(by.items()):
        d = {"n": len(rs), "平均文字数": round(st.mean(len(r["out"]) for r in rs)),
             "正解の平均文字数": round(st.mean(len(r["ref"]) for r in rs))}
        if tag.startswith("【構成採点"):
            ok = [r for r in rs if all(k in r["out"] for k in FMT["comp"])]
            d["形どおり"] = f"{len(ok)}/{len(rs)}"
            errs = [abs(total(r["out"]) - total(r["ref"])) for r in rs if total(r["out"]) and total(r["ref"])]
            d["合計点が出た"] = f"{len(errs)}/{len(rs)}"
            if errs:
                d["合計点の誤差_中央"] = round(st.median(errs), 2)
                d["誤差10点以内"] = f"{sum(e <= 10 for e in errs)}/{len(errs)}"
        else:
            d["関西弁あり"] = f"{sum(any(k in r['out'] for k in KANSAI) for r in rs)}/{len(rs)}"
            d["ワイ"] = f"{sum('ワイ' in r['out'] for r in rs)}/{len(rs)}"
        hits = [has_name(r["out"]) for r in rs]
        d["実名"] = "未検査" if NAMES is None else sum(1 for h in hits if h)
        d["同じ文の繰り返し"] = sum(1 for r in rs if re.search(r"(.{15,})\1", r["out"]))
        res[tag] = d
    return res

for p in sys.argv[1:]:
    print(p)
    for k, v in score(p).items():
        print(" ", k, v)

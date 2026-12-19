"""Adaption で整形した B（figure_skating_coach_commentary）を学習用にきれいにする。

  python3 dataset_v4/clean_B.py <Adaption から落とした .jsonl> <出力 .csv>

- 私たちの元データ（completion あり・【タグ】つき）: 書き直された答えを捨て、元の答えに戻す
- Adaption が足した似た問題（expand_row_source=similar）: Adaption の答えを使う
- 幅を広げる一般のデータ（domain-diversity / domain-specific）: そのまま使う
- 実名（data_private の一覧）に当たる行は、どの種類でも捨てる
出力 CSV はリポジトリに入れない（一般のデータを含むため）。
"""
import csv, json, os, re, sys, collections

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
PRIV = os.path.join(ROOT, "data_private")
MASK = ["四大陸", "大陸", "陸上"]  # make_v4.mjs と同じ

blocked = json.load(open(os.path.join(PRIV, "name_blocklist.json"), encoding="utf-8"))
tokens = set()
for line in open(os.path.join(PRIV, "protocols_teams.csv"), encoding="utf-8").read().split("\n")[1:]:
    t = ",".join(line.split(",")[1:]).strip()
    if t:
        tokens.add(t)
        tokens.update(p for p in re.split(r"[\s/,.\-']+", t) if len(p) >= 4)

def has_name(text):
    s = text
    for w in MASK:
        s = s.replace(w, "□")
    for b in blocked:
        if b in s:
            return b
    low = s.lower()
    for tk in tokens:
        t = tk.lower()
        i = low.find(t)
        while i >= 0:
            a = low[i - 1] if i > 0 else ""
            z = low[i + len(t)] if i + len(t) < len(low) else ""
            if not re.match(r"[a-z]", a) and not re.match(r"[a-z]", z):
                return tk
            i = low.find(t, i + 1)
    return None

src, dst = sys.argv[1], sys.argv[2]
stat = collections.Counter()
dropped = collections.Counter()
out = []
seen = set()
for line in open(src, encoding="utf-8"):
    r = json.loads(line)
    kind = r.get("expand_row_source") or "ours"
    if kind == "ours" or (r.get("completion") and str(r.get("prompt", "")).startswith("【")):
        kind = "ours" if kind in ("ours", "None") else kind
    if kind == "ours":
        p, c = r["prompt"], r["completion"]
    elif kind == "similar":
        p, c = r.get("enhanced_prompt") or r["prompt"], r.get("enhanced_completion") or r.get("completion")
        if c:  # 答えの頭に付いた【実況】などのタグは元データに無いので外す
            c = re.sub(r"^\s*【[^】]{1,6}】\s*", "", c)
    else:
        p, c = r.get("prompt"), r.get("completion") or r.get("enhanced_completion")
    if not p or not c:
        dropped[(kind, "空")] += 1
        continue
    h = has_name(p + "\n" + c)
    if h:
        dropped[(kind, "実名")] += 1
        continue
    key = (p.strip(), c.strip())
    if key in seen:
        dropped[(kind, "重複")] += 1
        continue
    seen.add(key)
    stat[kind] += 1
    out.append((p, c))

with open(dst, "w", encoding="utf-8", newline="") as f:
    w = csv.writer(f)
    w.writerow(["prompt", "completion"])
    w.writerows(out)
print("残した", dict(stat), "計", len(out))
print("捨てた", dict(dropped))

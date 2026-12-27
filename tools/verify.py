#!/usr/bin/env python3
"""Checks rules.json against the source files.
For every quote (main, extra_quotes, doc_date_quote): whitespace-collapsed exact match in its own source;
also lists every other source that contains it. Checks value presence, quote length, sha256, gaps.
Exit code 1 on any failure."""
import hashlib, html, json, re, sys

RULES = sys.argv[1] if len(sys.argv) > 1 else "data/rules.json"
d = json.load(open(RULES, encoding="utf-8"))

def collapse(s):
    return re.sub(r"\s+", " ", s).strip()

def load(src):
    s = d["sources"][src]
    if s["kind"] == "html":
        raw = open(s["local_file"], encoding="utf-8").read()
        raw = re.sub(r"(?is)<(script|style)\b.*?</\1>", " ", raw)
        return collapse(html.unescape(re.sub(r"<[^>]+>", " ", raw)))
    return collapse(open(s["local_text"], encoding="utf-8").read())

texts = {k: load(k) for k in d["sources"]}
fails, notes, checked = [], [], 0

for k, s in d["sources"].items():
    h = hashlib.sha256(open(s["local_file"], "rb").read()).hexdigest()
    if h != s["sha256"]:
        fails.append(f"sha256 mismatch {k}")

WORDS = {1: ["jedan", "један", "prvog", "првог"], 2: ["dva", "два"], 3: ["tri", "три"], 5: ["pet", "пет"],
         6: ["šest", "шест"], 10: ["deset", "десет"], 60: ["šezdeset", "шездесет"]}

def has_value(q, v):
    if v is None:
        return True
    cands = set()
    if float(v).is_integer():
        n = int(v)
        cands |= {str(n), f"{n:,}".replace(",", "."), f"{n:,}".replace(",", " ")}
        cands |= set(WORDS.get(n, []))
    else:
        cands |= {str(v), str(v).replace(".", ",")}
    return any(re.search(r"(?<![0-9])" + re.escape(c) + r"(?![0-9])", q) for c in cands)

def check(q, src, label, value=None):
    global checked
    checked += 1
    cq = collapse(q)
    if not 10 <= len(cq) <= 300:
        fails.append(f"{label}: length {len(cq)}")
    if src not in texts:
        fails.append(f"{label}: unknown source {src}")
        return
    if cq not in texts[src]:
        fails.append(f"{label}: NOT FOUND in own source {src}: {cq[:80]!r}")
    also = [o for o, t in texts.items() if o != src and cq in t]
    if also:
        notes.append(f"{label}: also found in {', '.join(also)}")
    if not has_value(cq, value):
        fails.append(f"{label}: value {value} not present in quote")

for k, s in d["sources"].items():
    if s.get("doc_date_quote"):
        check(s["doc_date_quote"], k, f"source {k} doc_date_quote")

topics = set(d["topics"])
for c in d["carriers"]:
    if set(c["rules"]) != topics:
        fails.append(f"{c['id']}: topic set differs")
    nulls = [t for t, r in c["rules"].items() if r is None]
    if len(c["gaps_en"]) < len(nulls):
        fails.append(f"{c['id']}: {len(nulls)} null topics but {len(c['gaps_en'])} gaps")
    for t, r in c["rules"].items():
        if r is None:
            continue
        lab = f"{c['id']}.{t}"
        check(r["quote"], r["source"], lab, r.get("value"))
        if r.get("value") is not None and not r.get("unit"):
            fails.append(f"{lab}: value without unit")
        for i, e in enumerate(r.get("extra_quotes", [])):
            check(e["quote"], r["source"], f"{lab}.extra{i+1}")

print(f"quotes checked: {checked}")
print(f"sources: {len(d['sources'])}, carriers: {len(d['carriers'])}, "
      f"rules filled: {sum(1 for c in d['carriers'] for r in c['rules'].values() if r)}, "
      f"null: {sum(1 for c in d['carriers'] for r in c['rules'].values() if r is None)}")
for n in notes:
    print("NOTE", n)
for f in fails:
    print("FAIL", f)
print("RESULT:", "PASS" if not fails else f"FAIL ({len(fails)})")
sys.exit(1 if fails else 0)

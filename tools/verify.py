#!/usr/bin/env python3
"""Checks data/rules.json against the documents it quotes.
By default it downloads every source again from its URL (full TLS check; the regulator's register
does not send its intermediate certificate, so the one it chains to is bundled in tools/ca).
With --sources DIR it reads local copies instead, laid out as <carrier>/<file name from the URL>.
For every quote (main, extra_quotes, doc_date_quote): whitespace-collapsed exact match in its own source;
also lists every other source that contains it. Checks value presence, quote length, sha256, gaps.
Needs pdftotext (poppler-utils). Exit code 1 on any failure."""
import argparse, glob, hashlib, html, http.cookiejar, json, os, re, ssl, subprocess, sys, tempfile, urllib.parse, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
_args = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
_args.add_argument("rules", nargs="?", default=os.path.join(HERE, "..", "data", "rules.json"), help="rules.json to check")
_args.add_argument("--sources", help="folder with local copies of the documents instead of downloading them")
ARGS = _args.parse_args()
d = json.load(open(ARGS.rules, encoding="utf-8"))

def collapse(s):
    return re.sub(r"\s+", " ", s).strip()

def download(url):
    context = ssl.create_default_context()
    for pem in glob.glob(os.path.join(HERE, "ca", "*.pem")):
        context.load_verify_locations(cafile=pem)
    opener = urllib.request.build_opener(urllib.request.HTTPSHandler(context=context),
                                         urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
    opener.addheaders = [("User-Agent", "pouzece-rules-verify/1.0")]
    with opener.open(url, timeout=60) as response:
        return response.read()

def local_copy(url):
    name = urllib.parse.unquote(url.rsplit("/", 1)[-1])
    ascii_name = name.replace("Š", "S").replace("š", "s").replace(" ", "_")
    found = [p for n in {name, ascii_name} for p in glob.glob(os.path.join(ARGS.sources, "**", n), recursive=True)]
    if not found and "ratel.rs" in url:
        found = glob.glob(os.path.join(ARGS.sources, "ratel_registry_*.html"))
    if not found:
        raise FileNotFoundError(f"no local copy of {url} in {ARGS.sources}")
    return open(sorted(found)[0], "rb").read()

def text_of(raw, kind):
    if kind == "html":
        page = raw.decode("utf-8", "replace")
        page = re.sub(r"(?is)<(script|style)\b.*?</\1>", " ", page)
        return collapse(html.unescape(re.sub(r"<[^>]+>", " ", page)))
    with tempfile.TemporaryDirectory(prefix="pouzece-rules-verify-") as tmp:
        pdf, txt = os.path.join(tmp, "doc.pdf"), os.path.join(tmp, "doc.txt")
        open(pdf, "wb").write(raw)
        subprocess.run(["pdftotext", "-layout", pdf, txt], check=True)
        return collapse(open(txt, encoding="utf-8").read())

fails, notes, checked = [], [], 0
texts = {}
for k, s in d["sources"].items():
    try:
        raw = local_copy(s["url"]) if ARGS.sources else download(s["url"])
    except Exception as error:
        fails.append(f"source {k} unreachable: {error}")
        continue
    if hashlib.sha256(raw).hexdigest() != s["sha256"]:
        if s["kind"] == "html":
            notes.append(f"source {k}: page markup changed since the snapshot, quotes still checked")
        else:
            fails.append(f"sha256 mismatch {k}: the document is no longer the one recorded")
    texts[k] = text_of(raw, s["kind"])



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

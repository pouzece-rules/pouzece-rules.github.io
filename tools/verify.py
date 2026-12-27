#!/usr/bin/env python3
"""Checks data/rules.json against the documents it quotes.
By default it downloads every source again from its URL (full TLS check; the regulator's register
does not send its intermediate certificate, so the one it chains to is bundled in tools/ca).
With --sources DIR it reads local copies instead, laid out as <carrier>/<file name from the URL>.
For every quote (main, extra_quotes, gap quotes, doc_date_quote): whitespace-collapsed exact match in its own
source's printed text, which is the document's text layer with the misreadings rules.json lists under that source
(layer_fixes, each read by eye against the printed page) replaced where they stand as a whole word or phrase; a listed
misreading the layer does not hold fails. Also lists every other source that contains the quote. Checks value presence, quote length, sha256, and that
every number in a rule's answer_en and short_en (and in a gap's text) appears in that rule's (or gap's) own quotes
or value, read as Serbian writes it (31,5, 1,65, 100.000). Each gap names a topic whose rule is null, and each
null rule has exactly one gap.
An answer or gap that says the terms give no figure ("not stated", "no number") must carry not_stated, and
then the whole document is searched for that figure: for delivery attempts, a count written in digits or in
words (jedan, dva, tri, jednom, dvaput, više puta, and the Cyrillic forms) next to pokušaj / покушај, or an
ordinal in any case (prvog, drugom, trećeg, другог) within two words of it. A place the claim's own quotes
already hold is what the claim reports and does not count. A hit fails the check, so the claim of absence rests on the document, not on the wording.
--selftest runs that search on planted sentences and exits.
Needs pdftotext (poppler-utils). Exit code 1 on any failure."""
import argparse, glob, hashlib, html, http.cookiejar, json, os, re, ssl, subprocess, sys, tempfile, urllib.parse, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
_args = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
_args.add_argument("rules", nargs="?", default=os.path.join(HERE, "..", "data", "rules.json"), help="rules.json to check")
_args.add_argument("--sources", help="folder with local copies of the documents instead of downloading them")
_args.add_argument("--selftest", action="store_true", help="check the absence search on planted sentences and exit")
ARGS = _args.parse_args()

# Words that say an answer gives no figure for its topic.
NEGATIVE = re.compile(r"(?i)\bnot stated\b|\bno (?:general )?number\b|\bset no\b|\bis not given\b|\bnone given\b")
# For each topic that may be claimed absent: the word the figure would stand next to, a count
# within WINDOW characters of it, and an ordinal ("nakon drugog pokušaja") within two words of it.
COUNT_WORDS = (r"jedan|jedna|jednom|jedanput|dva|dve|dvaput|dva puta|tri|triput|tri puta|četiri|cetiri|pet|"
               r"više puta|vise puta|nekoliko puta|"
               r"један|једна|једном|једанпут|два|две|двапут|три|трипут|четири|пет|више пута|неколико пута")
# Ordinals in every case form, Latin and Cyrillic. Forms such as "drugim", "drugih" and
# "drugačije" mean "other" and are left out; "drugi kanal" is left out by the two-word limit.
ORDINALS = (r"(?:prv|drug|treć|trec|četvrt|cetvrt|pet|šest|sest)(?:i|a|o|e|u|og|oga|om|omu|ome|oj|eg|ega|em|emu)|"
            r"(?:прв|друг|трећ|четврт|пет|шест)(?:и|а|о|е|у|ог|ога|ом|ому|оме|ој|ег|ега|ем|ему)")
ATTEMPT = r"poku[šs]a\w*|покуша\w*"
# What may stand between two words: spaces, and a comma or semicolon ("nakon drugog, neuspelog pokušaja").
GAP = r"\s*[,;]?\s+"
ABSENCE = {
    "delivery_attempts": {
        "word": re.compile(r"(?i)" + ATTEMPT),
        "count": re.compile(r"(?i)(?<![\w.])(?:\d+|" + COUNT_WORDS + r")(?![\w]|\.\d)"),
        "ordinal": re.compile(r"(?i)(?<!\w)(?:" + ORDINALS + r")(?!\w)(?:" + GAP + r"\w+){0,2}?" + GAP + r"(?:" + ATTEMPT + r")"
                              r"|(?:" + ATTEMPT + r")(?:" + GAP + r"\w+){0,2}?" + GAP + r"(?:" + ORDINALS + r")(?!\w)"),
    },
}
# Section numbers such as "13.3" are not counts, so a number joined to another by a dot is skipped.
WINDOW = 40

def absence_hits(text, topic, own_quotes=()):
    """Places in a document's text where a figure for the topic stands next to its word: a count
    within WINDOW characters ("dva pokušaja", "3 покушаја") or an ordinal within two words
    ("nakon drugog pokušaja"). An ordinal whose words already stand in the claim's own quotes is
    what the claim itself reports ("odmah nakon prvog pokušaja"), so it is not a hit; a count
    always is, even when a quote holds it."""
    rule = ABSENCE[topic]
    own = [re.sub(r"\s+", " ", q) for q in own_quotes if q]
    hits = []
    for m in rule["word"].finditer(text):
        lo = max(0, m.start() - WINDOW)
        around = text[lo:m.end() + WINDOW]
        for f in rule["count"].finditer(around):
            a, b = sorted([f.start() + lo, f.end() + lo, m.start(), m.end()])[::3]
            hits.append(text[a:b])
    for m in rule["ordinal"].finditer(text):
        if not any(m.group(0) in q for q in own):
            hits.append(m.group(0))
    return sorted(set(hits))

if ARGS.selftest:
    planted = ["Uručenje se pokušava dva puta.", "Kurir pokušava dostavu dva puta.", "Nakon 3 pokušaja pošiljka se vraća.", "Достављач више пута покушава уручење.",
               "Pošiljka se uručuje u najviše tri pokušaja.", "После два покушаја уручења пошиљка се враћа.",
               "Nakon drugog pokušaja uručenja pošiljka se vraća.", "Posle trećeg neuspelog pokušaja pošiljka se vraća.",
               "После другог покушаја пошиљка се враћа.", "Pri prvom pokušaju dostave kurir ostavlja obaveštenje.",
               "Ukoliko ni treći pokušaj ne uspe, pošiljka se vraća.", "Покушај уручења други пут не успева.",
               "Покушај доставе се, по правилу, врши само једанпут.", "Dostava se pokušava jedanput.",
               "Nakon drugog, neuspelog pokušaja pošiljka se vraća.", "После трећег; неуспелог покушаја пошиљка се враћа."]
    clean = ["Nakon neuspelih pokušaja uručenja pošiljka se vraća.", "U slučaju neuspele dostave šalje se poruka.",
             "o prispeću i pokušaju dostave pošiljke. 13.3 Neisporučive pošiljke",
             "obavesti primaoca o pokušaju uručenja putem SMS poruke i drugim kanalima.",
             "nakon pokušaja pribavljanja instrukcija, ukoliko nije drugačije dogovoreno.",
             "obaveštenje o pokušaju dostave šalje se SMS porukom ili drugi kanal komunikacije koji je pošiljalac odabrao"]
    own_case = absence_hits("Pošiljka se vraća odmah nakon prvog pokušaja dostave.", "delivery_attempts",
                            ["Pošiljka se vraća odmah nakon prvog pokušaja dostave"])
    bad = [t for t in planted if not absence_hits(t, "delivery_attempts")] + [t for t in clean if absence_hits(t, "delivery_attempts")]
    if own_case:
        bad.append(f"own quote counted as a hit: {own_case}")
    own_count = absence_hits("Dostava se pokušava dva puta.", "delivery_attempts", ["Dostava se pokušava dva puta."])
    if not own_count:
        bad.append("a count was let through because a quote holds it")
    print("selftest:", "PASS" if not bad else f"FAIL {bad}")
    sys.exit(1 if bad else 0)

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

def printed(src, layer, fixes):
    """The document's printed text: its text layer with each listed misreading replaced where it
    stands as a whole word or phrase, in the listed order, as tools/build_rules.py does."""
    for fix in fixes:
        pattern = re.compile(r"(?<!\w)" + re.escape(fix["layer"]) + r"(?!\w)")
        layer, count = pattern.subn(lambda match: fix["print"], layer)
        if not count:
            fails.append(f"source {src}: listed misreading {fix['layer']!r} is not in the text layer")
    return layer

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
    texts[k] = printed(k, text_of(raw, s["kind"]), s.get("layer_fixes") or [])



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

def english_numbers(text):
    """Numbers written in English text: "100,000" is 100000, "31.5" stays 31.5."""
    return [float(m.replace(",", "")) for m in re.findall(r"\d+(?:[.,]\d+)*", text)]

def quote_numbers(text):
    """Every number a quote can be read as. Serbian writes "31,5", "1,65" and "100.000", so each
    match gives each reading."""
    found = set()
    for m in re.findall(r"\d+(?:[.,]\d+)*", text):
        for reading in (m.replace(",", "."), re.sub(r"[.,]", "", m), m.replace(".", "").replace(",", ".")):
            try:
                found.add(float(reading))
            except ValueError:
                pass
    return found

def check_absence(label, claim, topic, src, own_quotes=()):
    """A claim that the terms give no figure: it must say so with not_stated, and the document
    must hold no such figure."""
    said = [t for t in claim["texts"] if t and NEGATIVE.search(t)]
    if said and not claim["not_stated"]:
        fails.append(f"{label}: says the terms give no figure but has no not_stated")
    if not claim["not_stated"]:
        return
    if topic not in ABSENCE:
        fails.append(f"{label}: not_stated, but there is no absence search for {topic}")
        return
    if src not in texts:
        fails.append(f"{label}: not_stated, but source {src} was not read")
        return
    places = len(ABSENCE[topic]["word"].findall(texts[src]))
    notes.append(f"{label}: absence search read {places} place(s) with the topic's word in {src}")
    if not places:
        fails.append(f"{label}: not_stated, but {src} never uses the topic's word, so the search proves nothing")
    for hit in absence_hits(texts[src], topic, own_quotes):
        fails.append(f"{label}: not_stated, but the document has a figure: {hit!r}")

def date_quote(src):
    """The source's own date line, which backs a date named in a not_stated claim."""
    return (d["sources"].get(src) or {}).get("doc_date_quote") or ""

def check_numbers(label, texts, quotes, value=None):
    backed = set()
    for q in quotes:
        backed |= quote_numbers(q)
    if value is not None:
        backed.add(float(value))
    for name, t in texts:
        missing = [n for n in english_numbers(t or "") if n not in backed]
        if missing:
            fails.append(f"{label}: {name} has numbers no quote holds: {', '.join(f'{n:g}' for n in missing)}")

topics = set(d["topics"])
for c in d["carriers"]:
    if set(c["rules"]) != topics:
        fails.append(f"{c['id']}: topic set differs")
    nulls = sorted(t for t, r in c["rules"].items() if r is None)
    gap_topics = [g.get("topic") for g in c.get("gaps", [])]
    for g in c.get("gaps", []):
        lab = f"{c['id']}.gap.{g.get('topic')}"
        if g.get("topic") not in topics:
            fails.append(f"{lab}: names no topic")
        elif c["rules"][g["topic"]] is not None:
            fails.append(f"{lab}: its topic has a published rule")
        if not g.get("text_en"):
            fails.append(f"{lab}: no text_en")
        if "quote" in g:
            if g.get("source") != c["source_main"]:
                fails.append(f"{lab}: quote source is not the carrier's terms")
            check(g["quote"], g["source"], lab)
        for i, e in enumerate(g.get("extra_quotes", [])):
            check(e["quote"], e.get("source", c["source_main"]), f"{lab}.extra{i+1}")
        gap_quotes = [g.get("quote", "")] + [e["quote"] for e in g.get("extra_quotes", [])]
        check_absence(lab, {"texts": [g.get("text_en")], "not_stated": g.get("not_stated", False)}, g.get("topic"), c["source_main"], gap_quotes)
        check_numbers(lab, [("text_en", g.get("text_en"))],
                      gap_quotes + ([date_quote(c["source_main"])] if g.get("not_stated") else []))
    if sorted(gap_topics) != nulls:
        fails.append(f"{c['id']}: null topics {nulls} but gaps for {sorted(map(str, gap_topics))}")
    for t, r in c["rules"].items():
        if r is None:
            continue
        lab = f"{c['id']}.{t}"
        check(r["quote"], r["source"], lab, r.get("value"))
        if r.get("value") is not None and not r.get("unit"):
            fails.append(f"{lab}: value without unit")
        if not r.get("short_en") or not r.get("answer_en"):
            fails.append(f"{lab}: no short_en or answer_en")
        for i, e in enumerate(r.get("extra_quotes", [])):
            check(e["quote"], e.get("source", r["source"]), f"{lab}.extra{i+1}")
        check_absence(lab, {"texts": [r.get("answer_en"), r.get("short_en")], "not_stated": r.get("not_stated", False)}, t, r["source"],
                      [r["quote"]] + [e["quote"] for e in r.get("extra_quotes", [])])
        check_numbers(lab, [("answer_en", r.get("answer_en")), ("short_en", r.get("short_en"))],
                      [r["quote"]] + [e["quote"] for e in r.get("extra_quotes", [])] + ([date_quote(r["source"])] if r.get("not_stated") else []),
                      r.get("value"))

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

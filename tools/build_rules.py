#!/usr/bin/env python3
"""Builds rules.json. Every quote is cut out of the document's printed text between a start anchor
and an end anchor, so no quote is retyped by hand. The printed text is the scanned PDF's OCR text layer
(whitespace collapsed) with the misreadings listed in tools/layer_fixes.json put right, each read by eye
against the printed page; rules.json carries that list under each source, so the difference from the
text layer is in the data and verify.py checks every quote against the layer through it."""
import argparse, hashlib, json, os, re, sys

_args = argparse.ArgumentParser(description=__doc__)
_args.add_argument("--sources", required=True,
                   help="folder with the downloaded source documents and their pdftotext -layout text, laid out as <carrier>/<file>")
_args.add_argument("--fixes", default=os.path.join(os.path.dirname(os.path.abspath(__file__)), "layer_fixes.json"),
                   help="the text layer's misreadings and their printed words (default: tools/layer_fixes.json)")
_args.add_argument("--out", default=os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data", "rules.json"),
                   help="where to write rules.json (default: data/rules.json in this repository)")
ARGS = _args.parse_args()
U = ARGS.sources.rstrip("/")
REG = "https://www.ratel.rs/en/general-terms-and-price-lists-for-postal-services"

SOURCES = {
    "ratel_registry": dict(
        title="RATEL: General terms and price lists for postal services (operator registry)",
        publisher="RATEL (Regulatorno telo za elektronske komunikacije i poštanske usluge)",
        url=REG, file=f"{U}/ratel_registry_2026-12-27.html", kind="html",
        doc_date=None, doc_date_quote=None,
        note="Registry page that links each operator's 'General conditions' PDF on ceneusluga.rs; snapshot 2026-12-27."),
    "posta_ou_izvan_upu": dict(
        title="Opšti uslovi za obavljanje poštanskih usluga izvan opsega univerzalne poštanske usluge (Pošta Srbije d.o.o.)",
        publisher="Pošta Srbije d.o.o. Beograd",
        url="https://ceneusluga.rs/operator/pricelist/JPO_izvan%20opsega_UPU_1.pdf",
        file=f"{U}/post_express/JPO_izvan_opsega_UPU_1.pdf", txt=f"{U}/post_express/JPO_izvan_opsega_UPU_1.txt",
        kind="pdf-scan", doc_date=None, doc_date_quote=None,
        note="Covers Post Express (express) shipments. Scanned PDF with OCR text layer. "
             "Handwritten date on page 1 reads '22.04' or '22.09' 2026 (ambiguous), RATEL receipt stamp 02-09-2026 (image only, OCR garbled), so doc_date left null."),
    "posta_ou_upu": dict(
        title="Opšti uslovi za obavljanje univerzalne poštanske usluge (JPO Pošta Srbije d.o.o.)",
        publisher="Pošta Srbije d.o.o. Beograd",
        url="https://ceneusluga.rs/operator/pricelist/JPO_UPU_OU.pdf",
        file=f"{U}/post_express/JPO_UPU_OU.pdf", txt=f"{U}/post_express/JPO_UPU_OU.txt",
        kind="pdf-scan", doc_date=None, doc_date_quote=None,
        note="Universal service terms (letters, parcels up to 10 kg). Quoted only where a Post Express answer covers Pošta's ordinary COD parcel up to 10 kg, a universal service. Scanned PDF with OCR text layer."),
    "dexpress_ou": dict(
        title="Opšti uslovi za obavljanje poštanskih usluga DAILY EXPRESS (D Express)",
        publisher="Daily Express d.o.o. Beograd",
        url="https://ceneusluga.rs/operator/pricelist/Dexpress_OU.pdf",
        file=f"{U}/d_express/Dexpress_OU.pdf", txt=f"{U}/d_express/Dexpress_OU.txt",
        kind="pdf-scan", doc_date=None, doc_date_quote="Avgust 2026.",
        note="Cover page gives month only (August 2026). Scanned PDF with OCR text layer."),
    "cityexpress_ou": dict(
        title="Opšti uslovi City Express-a za obavljanje poštanskih usluga",
        publisher="City Express d.o.o. (Surčin)",
        url="https://ceneusluga.rs/operator/pricelist/CITY_EXPRESS_DOO_OU.pdf",
        file=f"{U}/city_express/CITY_EXPRESS_DOO_OU.pdf", txt=f"{U}/city_express/CITY_EXPRESS_DOO_OU.txt",
        kind="pdf-scan", doc_date=None, doc_date_quote="Maj 2026.godine",
        note="Signature block gives month only (May 2026). Scanned PDF with OCR text layer."),
    "aks_ou": dict(
        title="Opšte uslove za obavljanje poštanskih usluga AKS Express Kurir d.o.o. Šabac",
        publisher="AKS Express Kurir d.o.o. Šabac",
        url="https://ceneusluga.rs/operator/pricelist/AKS_OU.pdf",
        file=f"{U}/aks/AKS_OU.pdf", txt=f"{U}/aks/AKS_OU.txt",
        kind="pdf-scan", doc_date=None, doc_date_quote="U Šapcu, jul 2026. godine",
        note="Signature block gives month only (July 2026). Scanned PDF with OCR text layer."),
    "bex_ou": dict(
        title="Opšti uslovi za obavljanje poštanskih usluga Bexexpress d.o.o. Šabac",
        publisher="Bexexpress d.o.o. Šabac",
        url="https://ceneusluga.rs/operator/pricelist/BEXEXPRESS_DOO_%C5%A0ABAC_OU1.pdf",
        file=f"{U}/bex/BEXEXPRESS_DOO_SABAC_OU1.pdf", txt=f"{U}/bex/BEXEXPRESS_DOO_SABAC_OU1.txt",
        kind="pdf-scan", doc_date=None, doc_date_quote="Šabac, novembar 2025. godine",
        note="Signature block gives month only (November 2025); replaces the June 2025 terms. Scanned PDF with OCR text layer."),
}

TOPICS = {
    "cod_payout_deadline": ("COD payout deadline", "How soon does the carrier pay the collected cash-on-delivery amount to the sender?"),
    "delivery_attempts": ("Delivery attempts", "How many times will the courier try to deliver the parcel?"),
    "storage_period": ("Storage period", "How long is an undelivered parcel held at the depot, shop or parcel locker?"),
    "refused_return": ("Refused parcel", "What happens if the recipient refuses the parcel, and who pays for the return?"),
    "recipient_inspection": ("Inspection before paying", "Can the recipient open or inspect the parcel before paying the COD amount?"),
    "liability_no_declared_value": ("Compensation without declared value", "What do I get if a parcel without declared value is lost or damaged?"),
    "liability_declared_value": ("Compensation with declared value", "What do I get if a parcel with declared value is lost or damaged?"),
    "complaint_deadline": ("Complaint deadline", "By when must a complaint be filed?"),
    "prohibited_contents": ("Prohibited contents", "What may not be sent?"),
    "max_dimensions_weight": ("Maximum weight and size", "What are the maximum weight and dimensions?"),
}

def collapse(s):
    return re.sub(r"\s+", " ", s).strip()

FIXES = json.load(open(ARGS.fixes, encoding="utf-8"))["sources"]
for _src in FIXES:
    if _src not in SOURCES:
        sys.exit(f"layer_fixes.json names an unknown source: {_src}")

def printed(layer, fixes):
    """The printed text: the text layer with each listed misreading replaced where it stands as a
    whole word or phrase, in the listed order. A misreading the layer no longer holds is an error,
    so the list cannot keep a stale entry."""
    for fix in fixes:
        pattern = re.compile(r"(?<!\w)" + re.escape(fix["layer"]) + r"(?!\w)")
        layer, count = pattern.subn(lambda match: fix["print"], layer)
        if not count:
            sys.exit(f"misreading {fix['layer']!r} is not in the text layer")
    return layer

_text = {}
def text(src):
    if src not in _text:
        _text[src] = printed(collapse(open(SOURCES[src]["txt"], encoding="utf-8").read()), FIXES.get(src, []))
    return _text[src]

def cut(src, start, end):
    t = text(src)
    i = t.find(start)
    if i < 0 or t.find(start, i + 1) >= 0 and False:
        pass
    if i < 0:
        sys.exit(f"[{src}] start anchor not found: {start!r}")
    j = t.find(end, i)
    if j < 0:
        sys.exit(f"[{src}] end anchor not found after start: {end!r}")
    q = t[i:j + len(end)]
    if not (10 <= len(q) <= 300):
        sys.exit(f"[{src}] quote length {len(q)} out of 10..300: {q!r}")
    return q

def R(src, art, answer, short, start, end, value=None, unit=None, extra=(), not_stated=False):
    """One published rule: its English answer, its short answer for the page, and its quotes,
    each cut verbatim from the source's text layer between a start and an end anchor.
    not_stated marks an answer that says the terms give no figure for the topic; verify.py then
    searches the whole document for one."""
    r = dict(answer_en=answer, short_en=short, value=value, unit=unit, quote=cut(src, start, end), source=src, article=art)
    if extra:
        r["extra_quotes"] = [extra_quote(src, *x) for x in extra]
    if not_stated:
        r["not_stated"] = True
    return r

def extra_quote(src, art, start, end, other=None):
    """One more quote for a rule: from the rule's own document, or from another one (other)
    when the rule covers a service that document governs; then the quote names its source."""
    q = dict(quote=cut(other or src, start, end), article=art)
    if other and other != src:
        q["source"] = other
    return q

def G(src, topic, text_en, start=None, end=None, not_stated=False, extra=()):
    """One topic the terms do not cover: what is missing and, when the note says what the
    terms do say instead, the quote that shows it. not_stated as in R()."""
    g = dict(topic=topic, text_en=text_en)
    if start:
        g["quote"] = cut(src, start, end)
        g["source"] = src
    if extra:
        g["extra_quotes"] = [extra_quote(src, *x) for x in extra]
    if not_stated:
        g["not_stated"] = True
    return g

def items(art, anchors):
    """Extra quotes for the items of a list, one quote per item or per run of short items."""
    return [(art, s, e) for s, e in anchors]

PROHIB_EN = ("The terms ban parcels containing: dangerous or harmful substances, and items that can endanger people or damage other parcels; "
             "narcotics and psychotropic substances, unless sender and recipient are authorised; "
             "pornographic material showing the sexual exploitation of children, or sexual acts with animals or necrophilia; "
             "products or substances that can damage other parcels or postal equipment; "
             "money, coins, banknotes, securities, precious metals and valuable jewellery, except in declared-value items; "
             "live animals{animals}; items whose import is banned in the destination country; other items banned by other regulations.")

carriers = []

# ---------------- Post Express (Pošta Srbije) ----------------
P = "posta_ou_izvan_upu"
carriers.append(dict(id="post_express", name="Post Express (Pošta Srbije d.o.o.)", source_main=P, rules={
    "cod_payout_deadline": None,
    "delivery_attempts": R(P, "Član 8",
        "Post Express services (next-day delivery to an address, a post office or a parcel locker) and parcels over 10 kg: the number of attempts is not stated in the general terms for services outside the universal service (an undated copy in the RATEL register). The recipient may ask the destination post office, in writing or orally, for a repeat delivery; the postage set in the price list for it is paid when the parcel is handed over. "
        "Pošta's ordinary COD parcel (otkupni paket) up to 10 kg is a universal service, and the universal-service general terms say delivery is, as a rule, attempted only once, unless a separate contract says otherwise.",
        "Post Express: not stated; COD parcel up to 10 kg: one attempt",
        "Поновну доставу поштанске пошиљке", "плаћа се приликом уручења пошиљке.", not_stated=True,
        extra=[("Član 7", "3) пријем, усмеравање, пренос и уручење пакета масе до 10", "килограма;", "posta_ou_upu"),
               ("Član 35", "Откупни пакет је регистрована поштанска пошиљка", "у корист пошиљаоца тог пакета.", "posta_ou_upu"),
               ("Član 66", "Покушај доставе се, по правилу, врши само једанпут", "није другачије одређено.", "posta_ou_upu")]),
    "storage_period": R(P, "Član 35",
        "Post Express items are held at the post office for 5 working days, counted from the day after the arrival notice is left. In a parcel locker an item waits 2 working days, then goes to the delivering post office, where it is held until the end of the post office period. "
        "Pošta's ordinary COD parcel (otkupni paket) up to 10 kg (universal service): the universal-service terms give the same 5 working days at the post office, counted from the day after the arrival notice, which may also be an SMS, Viber message or e-mail, and 2 working days in a parcel locker; the recipient may ask for storage beyond these periods, up to 30 days.",
        "5 working days, 2 in a parcel locker",
        "5 (пет) радних дана", "користе поштански преградак;", value=5, unit="working_days",
        extra=[("Član 7", "3) пријем, усмеравање, пренос и уручење пакета масе до 10", "килограма;", "posta_ou_upu"),
               ("Član 35", "Рокови за чување поштанских пошиљака теку од наредног дана", "извештаја о приспећу пошиљака"),
               ("Član 35", "Поштанске пошиљке из ових општих услова чувају се у пакетоматима", "радна дана од дана приспећа у пакетомат"),
               ("Član 35", "након чега се отпремају у испоручну пошту", "у складу са ставом 1. овог члана."),
               ('Član 71', 'Поштанске пошиљке, осим судских писама, чувају се у пошти 5 (пет) радних дана,', 'Поштанске пошиљке, осим судских писама, чувају се у пошти 5 (пет) радних дана,', 'posta_ou_upu'),
               ('Član 71', 'Рокови за чување поштанских пошиљака теку од наредног дана од дана достављања обавештења о приспећу пошиљаке (извештај о приспећу пошиљке, СМС/Вибер порука, имејл и др.),', 'Рокови за чување поштанских пошиљака теку од наредног дана од дана достављања обавештења о приспећу пошиљаке (извештај о приспећу пошиљке, СМС/Вибер порука, имејл и др.),', 'posta_ou_upu'),
               ('Član 71', 'Поштанске пошиљке чувају се у пакетоматима 2 (два) радна дана од дана приспећа у пакетомат, након чега се отпремају у испоручну пошту надлежну за пуњење пакетомата, где се чувају до истека рока предвиђеног за чување пошиљака у испоручној пошти, у складу са ставом 1. овог члана.', 'Поштанске пошиљке чувају се у пакетоматима 2 (два) радна дана од дана приспећа у пакетомат, након чега се отпремају у испоручну пошту надлежну за пуњење пакетомата, где се чувају до истека рока предвиђеног за чување пошиљака у испоручној пошти, у складу са ставом 1. овог члана.', 'posta_ou_upu'),
               ('Član 42', '1) чување регистроване пошиљке у пошти, ван прописаних рокова, али не дуже од 30 дана;', '1) чување регистроване пошиљке у пошти, ван прописаних рокова, али не дуже од 30 дана;', 'posta_ou_upu')]),
    "refused_return": R(P, "Član 22",
        "If the recipient refuses, the item is returned to the sender at the latest on the next working day (unless the sender instructed otherwise). On return postage, the terms say all registered items are subject to return postage when Pošta is not at fault, except Post Express items whose postage the sender paid. "
        "Pošta's ordinary COD parcel (otkupni paket) up to 10 kg (universal service): the universal-service terms return a refused parcel to the sender's address unless the sender instructed otherwise, without naming a day, and the sender pays return postage when Pošta is not at fault: the postage charged at posting, less the price of extra services not performed.",
        "Post Express: back to the sender by the next working day",
        "Неуручена пошиљка се, ако пошиљалац", "1) прималац одбио пријем;",
        extra=[("Član 7", "3) пријем, усмеравање, пренос и уручење пакета масе до 10", "килограма;", "posta_ou_upu"),
               ("Član 37", "Све регистроване поштанске пошиљке, осим Пост експрес", "није одговорна Пошта Србије."),
               ('Član 69', 'враћају се на адресу пошиљаоца, која је означена на пошиљци, у следећим случајевима: - прималац одбио пријем;', 'враћају се на адресу пошиљаоца, која је означена на пошиљци, у следећим случајевима: - прималац одбио пријем;', 'posta_ou_upu'),
               ('Član 45', 'За враћене неуручене регистроване пошиљке из унутрашњег и међународног поштанског саобраћаја, ако за њихово неуручење није одговорна Пошта Србије, од пошиљаоца се приликом уручења наплаћује повратна поштарина у складу са ценовником и другим актима Поште Србије.', 'За враћене неуручене регистроване пошиљке из унутрашњег и међународног поштанског саобраћаја, ако за њихово неуручење није одговорна Пошта Србије, од пошиљаоца се приликом уручења наплаћује повратна поштарина у складу са ценовником и другим актима Поште Србије.', 'posta_ou_upu'),
               ('Član 45', 'У унутрашњем поштанском саобраћају за враћање неуручених поштанских пошиљака наплаћује се поштарина као приликом пријема, умањена за цену неизвршених допунских услуга.', 'У унутрашњем поштанском саобраћају за враћање неуручених поштанских пошиљака наплаћује се поштарина као приликом пријема, умањена за цену неизвршених допунских услуга.', 'posta_ou_upu')]),
    "recipient_inspection": R(P, "Član 21",
        "No. All items are handed over closed; the recipient cannot have them opened to check the contents. "
        "The universal-service terms for Pošta's ordinary COD parcel (otkupni paket) up to 10 kg (universal service) say the same, and a COD item is handed over only after the COD amount is paid.",
        "No, handed over closed",
        "Све пошиљке се уручују затворене", "на захтев примаоца.",
        extra=[("Član 7", "3) пријем, усмеравање, пренос и уручење пакета масе до 10", "килограма;", "posta_ou_upu"),
               ('Član 65', 'Све пошиљке се уручују затворене без могућности отварања ради провере садржине пошиљке на захтев примаоца.', 'Све пошиљке се уручују затворене без могућности отварања ради провере садржине пошиљке на захтев примаоца.', 'posta_ou_upu'),
               ('Član 65', 'Откупна и оцарињена пошиљка уручује се примаоцу, пуномоћнику или овлашћеном лицу уз претходну наплату откупног износа или износа којим је пошиљка оптерећена', 'Откупна и оцарињена пошиљка уручује се примаоцу, пуномоћнику или овлашћеном лицу уз претходну наплату откупног износа или износа којим је пошиљка оптерећена', 'posta_ou_upu')]),
    "liability_no_declared_value": R(P, "Član 43",
        "Loss or total damage of a registered item without declared value: ten times the postage charged. "
        "The universal-service terms, which cover Pošta's ordinary COD parcel up to 10 kg (universal service), give the same: ten times the postage charged.",
        "Ten times the postage charged",
        "губитак или потпуно оштећење регистроване", "износ наплаћене поштарине;",
        extra=[("Član 7", "3) пријем, усмеравање, пренос и уручење пакета масе до 10", "килограма;", "posta_ou_upu"),
               ('Član 81', '3) губитак или потпуно оштећење регистроване поштанске пошиљке - десетоструки износ наплаћене поштарине;', '3) губитак или потпуно оштећење регистроване поштанске пошиљке - десетоструки износ наплаћене поштарине;', 'posta_ou_upu')]),
    "liability_declared_value": R(P, "Član 43",
        "Loss or total damage of a declared-value item: the declared amount plus the postage charged for that item. "
        "Pošta's ordinary COD parcel (otkupni paket) up to 10 kg (universal service) is a registered item with declared value, and the universal-service terms give the same for it: the declared amount plus the postage charged.",
        "Declared value plus postage",
        "губитак или потпуно оштећење вредносне", "поштарине за ту пошиљку;",
        extra=[("Član 7", "3) пријем, усмеравање, пренос и уручење пакета масе до 10", "килограма;", "posta_ou_upu"),
               ('Član 81', '1) губитак или потпуно оштећење пошиљке вредносне поштанске пошиљке - износ означен на пошиљци увећан за износ наплаћене поштарине за ту пошиљку;', '1) губитак или потпуно оштећење пошиљке вредносне поштанске пошиљке - износ означен на пошиљци увећан за износ наплаћене поштарине за ту пошиљку;', 'posta_ou_upu'),
               ('Član 35', 'Откупни пакет је регистрована поштанска пошиљка', 'у корист пошиљаоца тог пакета.', 'posta_ou_upu')]),
    "complaint_deadline": R(P, "Član 38",
        "Domestic complaints: within 60 days counted from the day after posting. Damage or missing contents: the recipient complains on delivery, at the latest the next working day. "
        "The universal-service terms set the same two deadlines for Pošta's ordinary COD parcel (otkupni paket) up to 10 kg (universal service).",
        "60 days from the day after posting",
        "изјавити рекламацију Пошти Србије у року од 60", "од дана предаје поштанске пошиљке.", value=60, unit="days",
        extra=[("Član 7", "3) пријем, усмеравање, пренос и уручење пакета масе до 10", "килограма;", "posta_ou_upu"),
               ("Član 40", "Прималац или овлашћено лице може да изјави рекламацију због оштећења", "најкасније наредног радног дана."),
               ('Član 76', 'изјавити рекламацију Пошти Србије у року од 60 (шездесет) дана у унутрашњем поштанском саобраћају и у року од 6 (шест) месеци у међународном поштанском саобраћају, рачунајући од наредног дана од дана предаје поштанске пошиљке.', 'изјавити рекламацију Пошти Србије у року од 60 (шездесет) дана у унутрашњем поштанском саобраћају и у року од 6 (шест) месеци у међународном поштанском саобраћају, рачунајући од наредног дана од дана предаје поштанске пошиљке.', 'posta_ou_upu'),
               ('Član 76', 'У случајевима оштећења или умањења садржине поштанске пошиљке корисник или овлашћено лице може изјавити рекламацију Пошти Србије одмах приликом уручења пошиљке или најкасније наредног радног дана од дана уручења пошиљке.', 'У случајевима оштећења или умањења садржине поштанске пошиљке корисник или овлашћено лице може изјавити рекламацију Пошти Србије одмах приликом уручења пошиљке или најкасније наредног радног дана од дана уручења пошиљке.', 'posta_ou_upu')]),
    "prohibited_contents": R(P, "Član 15", PROHIB_EN.format(animals=" (bees, leeches and silkworms are allowed in domestic express items)") + " "
        "The universal-service terms for Pošta's ordinary COD parcel (otkupni paket) up to 10 kg (universal service) have the same list, with two differences: dangerous substances whose handling a special law or an international act regulates are not banned, and live animals are banned with no exception for bees, leeches or silkworms.",
        "Dangerous and harmful substances, and more",
        "Забрањено је слање поштанских пошиљака које садрже:", "оштетити друге поштанске пошиљке,",
        extra=items("Član 15", [
            ("2) наркотике и психотропне супстанце", "за њихову употребу;"),
            ("3) материјале порнографског", "и некрофилију;"),
            ("4) производе или супстанце које могу оштетити", "односно паковања;"),
            ("5) новац, кованице", "осим у вредносним пошиљкама;"),
            ("6) живе животиње, осим пчела", "у унутрашњем саобраћају;"),
            ("7) предмете чији је увоз", "забрањено другим прописима."),
        ]) + [("Član 7", "3) пријем, усмеравање, пренос и уручење пакета масе до 10", "килограма;", "posta_ou_upu"),
               ('Član 58', 'осим материја у вези са којима је поступање уређено посебним законом, међународном конвенцијом и другим међународним актима;', 'осим материја у вези са којима је поступање уређено посебним законом, међународном конвенцијом и другим међународним актима;', 'posta_ou_upu'),
               ('Član 58', '6) живе животиње; 7) предмете чији је увоз забрањен у држави у коју се шаље; 8) друге материје, односно предмете чије слање је забрањено другим прописима.', '6) живе животиње; 7) предмете чији је увоз забрањен у држави у коју се шаље; 8) друге материје, односно предмете чије слање је забрањено другим прописима.', 'posta_ou_upu')]),
    "max_dimensions_weight": R(P, "Član 26",
        "Post Express: max 20 kg for 'Danas za sutra', 'Danas za sutra - isporuka u pošti' and 'Danas za danas'; max 15 kg for 'Danas za sutra - isporuka na paketomatu' (parcel locker) and 'Danas za odmah'. Above 20 kg, up to 50 kg, only where there are technical means to accept and handle it. Standard max size 60x50x50 cm; larger items are non-standard: length plus girth at the widest point up to 300 cm, largest side up to 150 cm. "
        "Pošta's ordinary COD parcel (otkupni paket) up to 10 kg is a universal service, and the universal-service terms set at most 10 kg, length plus girth at the widest point up to 3,000 mm and the largest side up to 1,500 mm, unless it is a bulky parcel. Over 10 kg, up to 31.5 kg, the parcel falls under the terms for services outside the universal service, which set the largest parcel weight at 31.5 kg.",
        "Post Express 20 kg; COD parcel 31.5 kg (universal service up to 10 kg)",
        "Максимална маса Пост експрес пошиљке износи 20 kg", "максимална маса пошиљке износи 15 kg.", value=20, unit="kg",
        extra=[("Član 7", "3) пријем, усмеравање, пренос и уручење пакета масе до 10", "килограма;", "posta_ou_upu"),
               ("Član 26", "Пост експрес пошиљке чија је маса већа од 20 kg", "не може бити већа од 50 kg."),
               ("Član 26", "Максималне димензије Пост експрес пошиљке износе", "нестандардних димензија."),
               ("Član 26", "Збир дужине и обима пошиљке нестандардних димензија", "до 150 cm."),
               ("Član 32", "Највећа маса пакета је 31,5 килограма.", "Највећа маса пакета је 31,5 килограма."),
               ('Član 33', 'У складу са овим општим условима, највећа маса пакета у унутрашњем и међународном поштанском саобраћају у пријему је 10 (десет) килограма.', 'У складу са овим општим условима, највећа маса пакета у унутрашњем и међународном поштанском саобраћају у пријему је 10 (десет) килограма.', 'posta_ou_upu'),
               ('Član 33', 'У унутрашњем поштанском саобраћају збир дужине и обима пакета на најширем месту попречно може бити највише 3000 mm, с тим да највећа димензија може бити до 1500 mm, изузев ако је у питању гломазни пакет.', 'У унутрашњем поштанском саобраћају збир дужине и обима пакета на најширем месту попречно може бити највише 3000 mm, с тим да највећа димензија може бити до 1500 mm, изузев ако је у питању гломазни пакет.', 'posta_ou_upu')]),
}, gaps=[
    G(P, "cod_payout_deadline", "No deadline for paying the collected COD amount to the sender (the terms only say it is remitted by payment order or postal money order). The universal-service terms for Pošta's ordinary COD parcel (otkupni paket) up to 10 kg (universal service) name the ways too, by payment order, postal money order or PostNet money order, and give no deadline either.",
      "Откупни износ може се пошиљаоцу дозначити", "налогом за уплату и поштанском упутницом",
      extra=[("Član 7", "3) пријем, усмеравање, пренос и уручење пакета масе до 10", "килограма;", "posta_ou_upu"),
               ('Član 35', 'Откупни износ може се пошиљаоцу дозначити налогом за уплату, поштанском упутницом и ПостНет упутницом.', 'Откупни износ може се пошиљаоцу дозначити налогом за уплату, поштанском упутницом и ПостНет упутницом.', 'posta_ou_upu')]),
]))

# ---------------- D Express ----------------
D = "dexpress_ou"
carriers.append(dict(id="d_express", name="D Express (Daily Express d.o.o.)", source_main=D, rules={
    "cod_payout_deadline": None,
    "delivery_attempts": None,
    "storage_period": R(D, "13.2",
        "After failed delivery attempts the parcel is held for three working days at D Express branches, parcel shops or other authorised locations; the recipient is notified by SMS, e-mail or a left notice.",
        "3 working days",
        "Nakon neuspelih pokušaja uručenja", "u trajanju od tri radna dana", value=3, unit="working_days",
        extra=[("13.2", "se primalac obaveštava putem SMS poruke", "ostavljenim izveštajem")]),
    "refused_return": R(D, "13.2",
        "A refused parcel is returned to the sender, as a rule on the next working day, after D Express tries to get further instructions from the sender. D Express may charge storage or return postage if it is not responsible for the non-delivery; no storage fee is charged when the recipient refuses.",
        "Back to the sender the next working day, as a rule",
        "Pošiljke iz prethodnog stava, osim pošiljaka kojima", "dodatnih instrukcija pošiljaoca",
        extra=[("13.2", "poštanska pošiljka se smatra neuručenom i vraća se pošiljaocu", "primalac odbije prijem pošiljke;"),
               ("13.2", "Za registrovane poštanske pošiljke D Express može naplatiti", "nije odgovoran D Express."),
               ("13.2", "Ležarina se ne obračunava u slučaju kada primalac odbije prijem", "odbije prijem pošiljke")]),
    "recipient_inspection": R(D, "12.1",
        "No. All parcels are handed over closed, without the possibility of opening them to check the contents before delivery.",
        "No, handed over closed",
        "Sve poštanske pošiljke uručuju se zatvorene", "pre uručenja."),
    "liability_no_declared_value": R(D, "17.1",
        "Loss or total damage of a registered parcel without declared value: ten times the postage charged.",
        "Ten times the postage charged",
        "za gubitak ili potpuno oštećenje registrovane pošiljke bez označene vrednosti", "iznos naplaćene poštarine;"),
    "liability_declared_value": R(D, "17.1",
        "Loss or total damage of a declared-value parcel: the declared value plus the postage charged.",
        "Declared value plus postage",
        "za gubitak ili potpuno oštećenje vrednosne pošiljke", "iznos naplaćene poštarine"),
    "complaint_deadline": R(D, "16.2",
        "Domestic complaints: within 60 days counted from the day after posting. Damage or missing contents: on receipt, at the latest the next working day after delivery.",
        "60 days from the day after posting",
        "U unutrašnjem poštanskom saobraćaju reklamacija se podnosi u roku od 60 dana", "od dana predaje pošiljke.", value=60, unit="days",
        extra=[("16.2", "U slučaju oštećenja ili umanjenja sadržine pošiljke, reklamacija se podnosi", "od dana uručenja.")]),
    "prohibited_contents": R(D, "11",
        "The terms ban anything whose carriage is banned or restricted by Serbian law, international conventions and other binding acts, in particular: "
        "dangerous or harmful substances and items that can endanger people or damage other parcels, postal equipment or property, unless special regulations allow them; "
        "narcotics and psychotropic substances, unless sender and recipient are authorised; "
        "pornographic material showing the sexual exploitation of children, or sexual acts with animals or necrophilia; "
        "items or substances that can damage other parcels or postal equipment; "
        "money, coins, banknotes, securities, precious metals and valuable jewellery, except when sent as declared-value items; "
        "live animals; items whose import, export or trade is banned in the destination country; other items banned or restricted by regulations.",
        "Anything restricted by Serbian law, and more",
        "Preko D Express-a zabranjeno", "a naročito pošiljaka koje sadrže:",
        extra=items("11", [
            ("- opasne ili štetne materije", "zakonom propisani uslovi;"),
            ("- narkotike i psihotropne supstance", "u skladu sa posebnim propisima;"),
            ("- materijale pornografskog ili erotskog", "ili nekrofiliju;"),
            ("- predmete i supstance koje zbog svoje prirode", "ili poštansku opremu;"),
            ("- novac, kovanice", "u skladu sa ovim Opštim uslovima;"),
            ("- žive životinje;", "ili ograničeno važećim propisima."),
        ])),
    "max_dimensions_weight": R(D, "6.1, 7.3, 7.5",
        "Standard parcel: up to 25 kg per package and no side over 80 cm. Non-standard parcels: no single side over 3 m and length plus girth not over 4 m. Parcel-locker delivery: max 20 kg per package.",
        "25 kg and 80 cm per package, 20 kg in a parcel locker",
        "masa pojedinačnog paketa ne prelazi 25 kg", "ne prelazi 80 cm", value=25, unit="kg",
        extra=[("7.3", "Nestandardne pošiljke ne mogu imati:", "veći od 4 m."),
               ("7.5", "Maksimalna dozvoljena masa pošiljke za uručenje putem paketomata", "20 kg po paketu.")]),
}, gaps=[
    G(D, "cod_payout_deadline", "No deadline for paying the collected COD amount to the sender (the terms only say it is paid to the sender's current account or forwarded by money transfer).",
      "koji D Express isplaćuje pošiljaocu", "novčanom doznakom"),
    G(D, "delivery_attempts", "The number of attempts is not stated in the general terms (August 2026); they mention failed delivery attempts without a count.",
      "Nakon neuspelih pokušaja uručenja", "Nakon neuspelih pokušaja uručenja ili preusmeravanja", not_stated=True),
]))

# ---------------- City Express ----------------
C = "cityexpress_ou"
carriers.append(dict(id="city_express", name="City Express d.o.o.", source_main=C, rules={
    "cod_payout_deadline": None,
    "delivery_attempts": R(C, "Raspolaganje pošiljkom",
        "No general number of attempts is stated in the general terms (May 2026). They say the parcel goes back to the sender right after the first delivery attempt (unless agreed otherwise with the sender) when the recipient refuses it, is unknown, the address is incomplete or wrong, the recipient moved or died, or refuses to pay the COD amount or delivery.",
        "Listed cases go back after the first attempt",
        "Pošiljka se vraća pošiljaocu odmah nakon prvog pokušaja dostave", "dogovoreno sa pošiljaocem)",
        extra=[("Raspolaganje pošiljkom", "1) primalac odbio prijem pošiljke;", "iznos otkupnine ili dostave.")], not_stated=True),
    "storage_period": R(C, "Raspolaganje pošiljkom",
        "If the recipient is not at home, a notice is left and the parcel is held for the next 2 days (the terms say days, not working days). If the recipient comes in that time, it is handed over without a storage fee; if not, it is returned to the sender.",
        "2 days",
        "Ako primalac nije kod kuće", "čuva naredna 2 dana.", value=2, unit="days",
        extra=[("Raspolaganje pošiljkom", "U slučaju da se primalac u pomenutom roku pojavi", "biti vraćena pošiljaocu.")]),
    "refused_return": R(C, "Raspolaganje pošiljkom",
        "A refused parcel, or one where the recipient refuses to pay the COD amount or delivery, is returned to the sender right after the first attempt, and City Express keeps the right to charge the sender the set postage.",
        "Back to the sender, postage may be charged",
        "1) primalac odbio prijem pošiljke;", "iznos otkupnine ili dostave.",
        extra=[("Raspolaganje pošiljkom", "Pošiljka se vraća pošiljaocu odmah nakon prvog pokušaja dostave", "dogovoreno sa pošiljaocem)"),
               ("Raspolaganje pošiljkom", "zadržava pravo potraživanja prema pošiljaocu", "utvrđene poštarine.")]),
    "recipient_inspection": R(C, "Reklamacije, naknada štete i odgovornost",
        "Only after accepting it: if at delivery the recipient suspects damage or missing contents, the recipient opens the parcel after confirming receipt, with City Express staff present at a committee opening, and a record is made.",
        "Opened after receipt, with staff present",
        "U slučaju da primalac ili ovlašćeno lice prilikom uručenja", "sačiniti zapisnik."),
    "liability_no_declared_value": R(C, "Reklamacije, naknada štete i odgovornost",
        "Loss or total damage of a registered parcel without declared value: ten times the postage charged.",
        "Ten times the postage charged",
        "za gubitak ili potpuno oštećenje registrovane poštanske pošiljke", "naplaćene poštarine;"),
    "liability_declared_value": R(C, "Reklamacije, naknada štete i odgovornost",
        "Loss or total damage of a declared-value parcel: the declared amount plus the postage charged. All COD express parcels are insured up to the value the sender states (i.e. up to the COD amount), capped at the maximum set in the price list unless agreed otherwise.",
        "Declared value plus postage",
        "za gubitak ili potpuno oštećenje vrednosne poštanske pošiljke", "poštarine za tu pošiljku;",
        extra=[("Vrste usluga", "Sve otkupne ekspres pošiljke su osigurane", "osim ukoliko nije drugačije ugovoreno.")]),
    "complaint_deadline": R(C, "Reklamacije, naknada štete i odgovornost",
        "Domestic complaints: within 60 days counted from the day after posting. Damage or missing contents: immediately on delivery or at the latest the next working day.",
        "60 days from the day after posting",
        "može podneti reklamaciju u roku od 60 dana", "od dana predaje poštanske pošiljke.", value=60, unit="days",
        extra=[("Reklamacije, naknada štete i odgovornost", "Korisnik može da izjavi reklamaciju zbog oštećenja", "najkasnije narednog radnog dana.")]),
    "prohibited_contents": R(C, "Zabranjeni predmeti", PROHIB_EN.format(animals=""),
        "Dangerous and harmful substances, and more",
        "Zabranjeno je slanje pošiljaka koje sadrže:", "oštetiti druge poštanske pošiljke,",
        extra=items("Zabranjeni predmeti", [
            ("2) narkotike i psihotropne supstance", "za njihovu upotrebu;"),
            ("3) materijale pornografskog ili erotskog", "i nekrofiliju;"),
            ("4) proizvode ili supstance", "odnosno pakovanja;"),
            ("5) novac, kovanice", "osim u vrednosnim pošiljkama;"),
            ("6) žive životinje;", "zabranjeno drugim propisima."),
        ])),
    "max_dimensions_weight": R(C, "Masa i dimenzije pošiljaka",
        "Standard express parcel (each package): up to 31.5 kg and 60x60x60 cm. Packages of 31.5 to 50 kg count as overweight; packages above the standard size count as bulky. Pallet shipments: 120x80 cm pallet, 50 to 500 kg, up to 185 cm high.",
        "31.5 kg, 60 x 60 x 60 cm",
        "Standardna masa i dimenzije pošiljaka", "60x60x60 cm.", value=31.5, unit="kg",
        extra=[("Masa i dimenzije pošiljaka", "Preteška pošiljka", "za standardnu pošiljku."),
               ("Vrste usluga", "Pod paletnom pošiljkom podrazumeva se", "visina pošiljke sa paletom).")]),
}, gaps=[
    G(C, "cod_payout_deadline", "No deadline for paying the collected COD amount (the terms only say City Express must pay it to the account the sender named).",
      "dužan da primljeni otkupni iznos", "prilikom predaje pošiljke"),
]))

# ---------------- AKS ----------------
A = "aks_ou"
carriers.append(dict(id="aks", name="AKS Express Kurir d.o.o.", source_main=A, rules={
    "cod_payout_deadline": None,
    "delivery_attempts": None,
    "storage_period": R(A, "Raspolaganje pošiljkama i postupak sa neuručenim pošiljkama",
        "If the recipient was not found at the address, the parcel can be collected at the place named on the notice within 5 working days, counted from the next working day after the notice was delivered.",
        "5 working days",
        "pošiljka za koju je ostavljen", "u roku od 5 radnih dana.", value=5, unit="working_days",
        extra=[("Raspolaganje pošiljkama i postupak sa neuručenim pošiljkama", "Rokovi se računaju počev od narednog radnog dana", "dostavljanja izveštaja")]),
    "refused_return": R(A, "Raspolaganje pošiljkama i postupak sa neuručenim pošiljkama",
        "Refusal is point 1 on the terms' list of parcels returned to the sender, and points 1, 5 and 7 go back to the sender immediately (the terms print it as 'tačkama1, 5 i 7'). All registered parcels are subject to storage fee or return postage if AKS is not responsible for the non-delivery.",
        "Back to the sender immediately",
        "U slučajevima pod tačkama", "pošiljka se odmah vraća pošiljaocu",
        extra=[("Raspolaganje pošiljkama i postupak sa neuručenim pošiljkama", "poštanska pošiljka se vraća pošiljaocu kada je: 1.", "Primalac odbio prijem;"),
               ("Raspolaganje pošiljkama i postupak sa neuručenim pošiljkama", "Sve registrovane poštanske pošiljke podležu plaćanju ležarine", "nije odgovoran poštanski operator.")]),
    "recipient_inspection": R(A, "Način i uslovi obavljanja poštanskih usluga",
        "No. All parcels are delivered closed, without the possibility of opening them to check the contents at the recipient's request.",
        "No, delivered closed",
        "Sve pošiljke se dostavljaju isključivo zatvorene", "na zahtev primaoca."),
    "liability_no_declared_value": R(A, "Odgovornost i naknada štete",
        "Loss or total damage of a registered parcel without declared value: ten times the postage charged.",
        "Ten times the postage charged",
        "za gubitak ili potpuno oštećenje registrovane poštanske pošiljke", "naplaćene poštarine;"),
    "liability_declared_value": R(A, "Vrste poštanskih pošiljaka; Odgovornost i naknada štete",
        "Loss or total damage of a declared-value parcel: the declared amount plus the postage charged. The highest value a sender can declare, and for which AKS is liable, is 100,000 dinars.",
        "Declared value (up to 100,000 RSD) plus postage",
        "Maksimalna vrednost koju pošiljalac može da", "100.000 dinara.", value=100000, unit="rsd",
        extra=[("Odgovornost i naknada štete", "1) za gubitak ili potpuno oštećenje vrednosne poštanske pošiljke", "poštarine za tu pošiljku.")]),
    "complaint_deadline": R(A, "Reklamacije",
        "Domestic complaints: within 60 days counted from the day after posting. Damage or missing contents: at the latest the next working day after delivery.",
        "60 days from the day after posting",
        "reklamaciju poštanskom operatoru u roku od 60 dana", "od dana predaje poštanske pošiljke.", value=60, unit="days",
        extra=[("Reklamacije", "U slučajevima oštećenja ili umanjenja sadržine poštanske pošiljke korisnik može", "od dana uručenja pošiljke.")]),
    "prohibited_contents": R(A, "Predmeti zabranjeni za prenos", PROHIB_EN.format(animals=""),
        "Dangerous and harmful substances, and more",
        "Zabranjeno je slanje poštanskih pošiljaka koje sadrže:", "oštetiti druge poštanske pošiljke,",
        extra=items("Predmeti zabranjeni za prenos", [
            ("2) narkotike i psihotropne supstance", "za njihovu upotrebu;"),
            ("3) materijale pornografskog ili erotskog", "i nekrofiliju;"),
            ("4) proizvode ili supstance", "odnosno pakovanja;"),
            ("5) novac, kovanice", "osim u vrednosnim pošiljkama;"),
            ("6) žive životinje;", "zabranjeno drugim propisima."),
        ])),
    "max_dimensions_weight": R(A, "Vrste poštanskih pošiljki prema fizičkim karakteristikama",
        "Standard parcel: one package up to 31.5 kg with the largest side up to 80 cm, or several packages each within those sizes. Non-standard parcels: no side over three metres and length plus girth not over four metres. Palletised shipments from one sender to one recipient: up to 750 kg and 1.65 m high.",
        "31.5 kg, largest side 80 cm",
        "Standardne pošiljke mogu se sastojati od", "ne prelazi navedene dimenzije.", value=31.5, unit="kg",
        extra=[("Vrste poštanskih pošiljki prema fizičkim karakteristikama", "ne sme biti veći od tri metra", "četiri metra za zbir dužine"),
               ("Vrste poštanskih usluga", "istog pošiljaoca za istog primaoca maksimalne mase do 750kg", "visine do 1,65 m.")]),
}, gaps=[
    G(A, "cod_payout_deadline", "No deadline for paying the collected COD amount (the terms only say it is paid to the sender's current account).",
      "koji iznos poštanski operator", "pošiljaocu na tekući račun."),
    G(A, "delivery_attempts", "The number of attempts is not stated in the general terms (July 2026).", not_stated=True),
]))

# ---------------- BEX ----------------
B = "bex_ou"
carriers.append(dict(id="bex", name="BEX Express (Bexexpress d.o.o.)", source_main=B, rules={
    "cod_payout_deadline": None,
    "delivery_attempts": None,
    "storage_period": R(B, "13.2",
        "After failed delivery attempts the parcel is held for the next three working days at Bexexpress branches or parcel shops named in the message or notice.",
        "3 working days",
        "Nakon neuspelih pokušaja dostave", "pokušaju dostave pošiljke.", value=3, unit="working_days"),
    "refused_return": R(B, "13.2, 8.7",
        "A refused parcel is returned on the next working day, as a rule after trying to get instructions from the sender. Bexexpress may charge storage or return postage if it is not responsible for the non-delivery. If the recipient was to pay the postage and refused the parcel, Bexexpress may claim double postage for all services from the sender on return.",
        "Returned the next working day",
        "Pošiljke iz prethodnog stava, osim pošiljaka kojima je istekao rok čuvanja", "instrukcija pošiljaoca",
        extra=[("13.2", "poštanska pošiljka se vraća pošiljaocu kada je: 1)", "primalac odbio prijem;"),
               ("13.2", "Za registrovane poštanske pošiljke Bexexpress može", "nije odgovoran."),
               ("8.7", "poštarinu plaća primalac koji je odbio da primi pošiljku", "prilikom vraćanja pošiljke.")]),
    "recipient_inspection": R(B, "12.1",
        "No. All parcels are handed over closed, without the possibility of opening them to check the contents at the recipient's request before delivery.",
        "No, handed over closed",
        "pošiljke se uručuju isključivo zatvorene", "zahtev primaoca pre uručenja."),
    "liability_no_declared_value": R(B, "17",
        "Loss or total damage of a registered parcel without declared value: ten times the postage charged.",
        "Ten times the postage charged",
        "za gubitak ili potpuno oštećenje registrovane poštanske pošiljke", "naplaćene poštarine;"),
    "liability_declared_value": R(B, "17",
        "Loss or total damage of a declared-value parcel: the declared amount plus the postage charged.",
        "Declared value plus postage",
        "za gubitak ili potpuno oštećenje vrednosne poštanske pošiljke", "poštarine za tu pošiljku;"),
    "complaint_deadline": R(B, "16",
        "Domestic complaints: within 60 days counted from the day after posting. Damage or missing contents: on receipt, at the latest the next working day after delivery.",
        "60 days from the day after posting",
        "reklamaciju u roku od 60 dana u unutrašnjem", "od dana predaje poštanske pošiljke.", value=60, unit="days",
        extra=[("16", "U slučajevima oštećenja ili umanjenja sadržine poštanske pošiljke korisnik može", "od dana uručenja pošiljke.")]),
    "prohibited_contents": R(B, "11", PROHIB_EN.format(animals=""),
        "Dangerous and harmful substances, and more",
        "Preko Bexexpress-a zabranjeno je slanje", "oštetiti druge poštanske pošiljke,",
        extra=items("11", [
            ("2) narkotike i psihotropne supstance", "za njihovu upotrebu;"),
            ("3) materijale pornografskog ili erotskog", "i nekrofiliju;"),
            ("4) proizvode ili supstance", "odnosno pakovanja;"),
            ("5) novac, kovanice", "osim u vrednosnim pošiljkama;"),
            ("6) žive životinje;", "zabranjeno drugim propisima."),
        ])),
    "max_dimensions_weight": R(B, "6.2, 7",
        "Standard parcel (single package): as a rule up to 31.5 kg with the largest side not over 80 cm. Non-standard parcels: no side over three metres and length plus girth not over four metres. Pallet shipments: 120x80 cm euro pallet, up to 160 cm high and 800 kg.",
        "31.5 kg, largest side 80 cm",
        "Po pravilu, standardne pošiljke koje se ne sastoje iz koleta", "ne prelazi 80cm", value=31.5, unit="kg",
        extra=[("7", "Maksimalna dimenzija nestandardne pošiljke ne sme biti veća od", "za zbir"),
               ("7", "složenih na ravnu euro paletu", "mase do 800kg.")]),
}, gaps=[
    G(B, "cod_payout_deadline", "No deadline for paying the collected COD amount (the terms only say Bexexpress pays it to the sender's current account).",
      "pošiljalac i koji Bexexpress", "pošiljaocu na tekući račun."),
    G(B, "delivery_attempts", "The number of attempts is not stated in the general terms (November 2025); an SMS or Viber notice follows a failed attempt, without a count.",
      "U slučaju neuspele dostave registrovane poštanske pošiljke", "Viber poruku primaocu", not_stated=True),
]))

def sha(p):
    return hashlib.sha256(open(p, "rb").read()).hexdigest()

out = {
    "snapshot_retrieved": "2026-12-27",
    "registry": REG,
    "sources": {k: {kk: vv for kk, vv in dict(
        title=v["title"], publisher=v["publisher"], url=v["url"], doc_date=v["doc_date"],
        doc_date_quote=v["doc_date_quote"], sha256=sha(v["file"]), kind=v["kind"],
        note=v.get("note"), layer_fixes=FIXES.get(k)).items() if vv is not None or kk.startswith("doc_date")} for k, v in SOURCES.items()},
    "topics": {k: dict(label_en=a, question_en=b) for k, (a, b) in TOPICS.items()},
    "carriers": [],
}
for c in carriers:
    rules = {t: c["rules"].get(t) for t in TOPICS}
    missing = sorted(t for t, r in rules.items() if r is None)
    out["carriers"].append(dict(id=c["id"], name=c["name"], source_main=c["source_main"], rules=rules, gaps=c["gaps"]))
    # Exactly one gap for each topic the terms do not cover, and none for a published rule.
    assert sorted(g["topic"] for g in c["gaps"]) == missing, (c["id"], missing, [g["topic"] for g in c["gaps"]])

for k, v in SOURCES.items():
    if v["doc_date_quote"]:
        cut(k, v["doc_date_quote"], v["doc_date_quote"]) if "txt" in v else None

json.dump(out, open(ARGS.out, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print("ok", sum(1 for c in out["carriers"] for r in c["rules"].values() if r), "rules")

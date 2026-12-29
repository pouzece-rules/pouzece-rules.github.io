# Pouzece Rules

An open agentic website that answers a seller's questions about the general terms Serbian
parcel carriers publish for cash-on-delivery (pouzeće) parcels: when the collected cash is
paid out, delivery attempts, storage, refused parcels and who pays the return, inspection
before paying, compensation with and without declared value, complaint deadlines, banned
contents, and weight and size limits.

Every rule comes with the exact wording of the carrier's document and a link to it. The
assistant types no quote and answers in plain sentences, lists or tables, never in a `> `
block: it gives the rule's link, which opens that wording on the page. Where
a carrier's terms say nothing on a topic, the site says "Not published in the general terms"
and what is missing. That is a finding in itself: none of the five carriers publishes a
deadline for paying out the cash it collects.

Live site: https://pouzece-rules.github.io/

## What it is

- **The page** (`index.html`): a carrier by topic table, with each rule's summary, exact
  wording and document one click away. On narrow screens it becomes a topic picker with one
  card per carrier. Each rule has its own link, such as
  `https://pouzece-rules.github.io/#rule-aks-storage_period`.
- **The assistant**: a chat in the page that runs in the visitor's browser on the visitor's
  own LLM key (BYOK). It answers only from the site's actions, never from the model's own
  knowledge. The visitor's messages, and the rules the assistant reads, go to the LLM
  provider the visitor picks in the settings. Nothing goes to the carriers.
- **Data**: `data/rules.json` is the source of truth: five carriers (Post Express, D Express,
  City Express, AKS Express Kurir, BEX Express), ten topics, 42 published rules and 8 gaps.
  Each rule has an English answer (`answer_en`), a short answer for its cell (`short_en`),
  and verbatim quotes with their article and source document (a quote from another document
  names it: Pošta's ordinary COD parcel up to 10 kg is a universal service, so every Pošta
  topic also quotes the universal-service terms for it, and its weight limit reads 10 kg
  under those terms and 31.5 kg under the terms outside the universal service, the same
  limit and sentence the desk uses); every fact in the answers
  comes from those quotes, and `tools/verify.py` fails on any number in them that the quotes
  do not hold. Each gap names its topic and, where the note says what the terms say
  instead, quotes it. An answer that says the terms give no figure, such as no number of
  delivery attempts, is marked `not_stated`, and `tools/verify.py` searches the whole
  document for that figure, in digits, in words or as an ordinal ("after the second attempt"),
  and fails if it finds one. A count fails even when one of the claim's own quotes holds it;
  only an ordinal the claim itself reports ("right after the first attempt") is let through.

### The agent network

Network `carrier_rules`, front agent `carrier_rules_assistant`, default model
`alibaba/qwen3.8-flash` on hosted Otari (the visitor can pick another provider and model).

| Action | Effect | What it does | Wraps |
| --- | --- | --- | --- |
| `get_carrier_rules` | read | Rules for a carrier, a topic or both, each with short answer, summary, quotes, article, document link and date; gaps with their note. With no arguments, an overview of every carrier and topic. | `RulesPage.rules` → `catalog.getCarrierRules` |
| `compare_topic` | read | One topic across every carrier, with carriers grouped by the same answer and the list of carriers that do not publish it. | `RulesPage.compare` → `catalog.compareTopic` |
| `show_rule_on_page` | write | Opens one rule in the table and in the topic view, and scrolls it into view. | `RulesPage.showRule` |

There is no irreversible action. The assistant cannot give prices, track parcels, create
shipments, contact carriers, give contract terms or give legal advice, and says so.

### Other agent sites

The network URL is `https://pouzece-rules.github.io/carrier_rules`. Other agent sites can run
it from their own chat: their visitor sees a consent card first, and the network then gets
the two reads that `bridge/bridge-actions.js` shares with every site (`callerOrigins: ["*"]`),
since both return only the public terms the page shows:

- `get_carrier_rules` with `{"carrierId"?: "post_express" | "d_express" | "city_express" | "aks" | "bex", "topic"?: "cod_payout_deadline" | "delivery_attempts" | "storage_period" | "refused_return" | "recipient_inspection" | "liability_no_declared_value" | "liability_declared_value" | "complaint_deadline" | "prohibited_contents" | "max_dimensions_weight"}`
- `compare_topic` with `{"topic": <one of the topics above>}`

`show_rule_on_page` stays on this site's own page. This network calls no partner site
(`allowed_peers` is empty, `peer_policy.mode` is `closed`).

## Linked site

[Pouzece Desk](https://github.com/pouzece-desk/pouzece-desk.github.io), the cash-on-delivery cost
calculator for the same carriers, calls this network as a partner when its visitor asks
what a carrier's terms say.

- The desk's visitor first sees a consent card with the label "Pouzece Rules", this site's
  host and the first 140 characters of the request. **Always allow** skips the card for
  every partner on this host until the desk's page is reloaded.
- The request is a short question. The desk's assistant is told never to put names,
  emails, phone numbers or booking codes in it; the runtime does not filter it, so the
  visitor checks it on the card.
- This network then runs in the desk's browser, on the desk visitor's key, with the two
  reads above and nothing else. A call costs more tokens than the card's estimate, since
  this site's assistant also reads and answers.
- To try both sites on one machine, serve them under different host names, so the key
  cookie of one does not reach the other, and point the desk at
  `http://localhost:8482/carrier_rules`:

      node skills/agentify-website/scripts/serve_site.mjs /path/to/pouzece-desk --port 8480 --open-as 127.0.0.1
      node skills/agentify-website/scripts/serve_site.mjs /path/to/pouzece-rules --port 8482 --open-as localhost
      node skills/agentify-website/scripts/check_partner.mjs http://localhost:8482/carrier_rules --origin http://127.0.0.1:8480

## Build

You need Node.js 22 or newer and a checkout of
[cognizant-ai-labs/agentic-web](https://github.com/cognizant-ai-labs/agentic-web).

    AGENTIC_WEB_DIR=/path/to/agentic-web node scripts/build.mjs          # writes everything
    AGENTIC_WEB_DIR=/path/to/agentic-web node scripts/build.mjs --check  # the same, and fails on any problem

`scripts/build-data.mjs` checks `data/rules.json` and writes `data/rules.js`. Then the agentify-website build turns `carrier_rules.hocon` into
`carrier_rules.network.json` and writes `agent-mcp.json`, `.well-known/nsdeploy*.json`,
`bridge/action-bridge.html` and `bridge/agent-manifest.json`. Do not edit those files, or
`data/rules.js`, by hand.

## Check it

    node --test "tests/*.test.mjs"

The tests use the real runtime and the real page code with a scripted model, and call no LLM:

- `tests/agentified.test.mjs`: the network, the manifest, each action, the page's own clicks,
  the dialogs and the consent card (from the agentify-website template);
- `tests/rules.test.mjs`: every rule on the page and in every action result carries its exact
  quote and its own document's link, every gap carries its note and quote, and no answer
  holds a number its quotes do not; every Pošta topic names the 10 kg border of the universal
  service; the COD parcel weight limit equals the desk's `max_kg` from the same sentence
  (reads the desk from `POUZECE_DESK_DIR` or a sibling `pouzece-desk` folder; skipped without
  either, failed when `POUZECE_DESK_DIR` is set but the desk cannot be read);
- `tests/bridge.test.mjs`: other sites get the same two reads, and only public data.

CI (`.github/workflows/test.yml`) checks out the desk next to the rules, sets
`POUZECE_DESK_DIR`, so the consistency test runs there and cannot be skipped, then runs the
absence-search self-test. The default token reads the desk because it is a public
repository; while the desk is private, that checkout step fails and so does CI.

To check the data against the documents themselves (every quote found verbatim in its
document, every number in every answer present in that rule's quotes, every gap on a topic
the terms leave out):

    python3 tools/verify.py                      # downloads every source again from its URL
    python3 tools/verify.py --sources DIR        # or reads local copies, laid out as <carrier>/<file>
    python3 tools/verify.py --selftest           # the absence search on planted sentences

`tools/build_rules.py` rebuilds `data/rules.json` from local copies (`--sources DIR`), cutting
each quote out of the document's printed text between two anchors, so no quote is retyped.
The printed text is the OCR text layer with the misreadings in `tools/layer_fixes.json` put
right (such as "i1i" for "ili", or a Latin letter inside a Cyrillic word), each read by eye
against the scanned page; `rules.json` carries that list under each source, and
`tools/verify.py` checks every quote against the text layer through it. Both
need pdftotext (poppler-utils); `tools/ca` holds the intermediate certificate the regulator's
register (ceneusluga.rs) does not send.

## Run it locally

From the root of the agentic-web checkout:

    node skills/agentify-website/scripts/serve_site.mjs /path/to/pouzece-rules --port 8080

Then open http://localhost:8080/ and enter your own key under AI model settings. On
localhost the runtime also keeps the key in a cookie any local site can read, so use a key
with a low spending limit, and afterwards delete the saved setup and close the tab.

## Sources

The general terms each carrier filed with the regulator, from RATEL's public register
(https://www.ratel.rs/en/general-terms-and-price-lists-for-postal-services), retrieved
27 December 2026. The documents are scanned PDFs; quotes give their printed wording, read by
eye against the page where the OCR text layer misreads it. A contract with a carrier can set
other terms.

| Carrier | Document |
| --- | --- |
| Post Express | [Opšti uslovi izvan opsega univerzalne poštanske usluge (Pošta Srbije)](https://ceneusluga.rs/operator/pricelist/JPO_izvan%20opsega_UPU_1.pdf) |
| D Express | [Opšti uslovi DAILY EXPRESS](https://ceneusluga.rs/operator/pricelist/Dexpress_OU.pdf) |
| City Express | [Opšti uslovi City Express-a](https://ceneusluga.rs/operator/pricelist/CITY_EXPRESS_DOO_OU.pdf) |
| AKS Express Kurir | [Opšte uslove AKS Express Kurir](https://ceneusluga.rs/operator/pricelist/AKS_OU.pdf) |
| BEX Express | [Opšti uslovi Bexexpress](https://ceneusluga.rs/operator/pricelist/BEXEXPRESS_DOO_%C5%A0ABAC_OU1.pdf) |

## Files

| Path | What it is |
| --- | --- |
| `index.html`, `styles.css`, `favicon.svg` | The page |
| `og.png`, `robots.txt`, `sitemap.xml` | The share image and the files for search engines; the JSON-LD `dateModified` in `index.html` and the sitemap `lastmod` equal `snapshot_retrieved` in `data/rules.json` (`tests/search-meta.test.mjs` checks it) |
| `js/catalog.js` | The rules as plain JSON for the page, the actions and the bridge (no DOM) |
| `js/rules-page.js` | The page object: rendering and the operations the actions wrap |
| `js/app.js` | The page's own controls: cells, close buttons, topic picker, rule links |
| `js/action-specs.js` | Shared descriptions and input schemas of the actions |
| `js/data-checks.js`, `js/format.js` | Data checks and text formatting (no DOM) |
| `site-actions.js` | The page's actions for the assistant |
| `site.js` | Mounts the assistant in the page |
| `carrier_rules.hocon` | The agent network's source; `carrier_rules.network.json` is built from it |
| `agent-manifest.json`, `links.json` | The public manifest and links |
| `agent-mcp.json`, `.well-known/` | Discovery files the build writes |
| `bridge/bridge-actions.js` | The reads other agent sites get; the build writes the rest of `bridge/` |
| `data/rules.json` | The data; `data/rules.js` is built from it |
| `scripts/` | The build |
| `tests/` | Node tests, with the template's DOM stand-ins and scripted model |
| `tools/` | Data extraction and verification against the documents |
| `runtime/` | The agentify-website browser runtime, unmodified |

## Hosting

The site is static and served by GitHub Pages from the repository root. `.nojekyll` keeps
`.well-known/` in the published site. GitHub Pages sends `Access-Control-Allow-Origin: *`
on every file, which the agent files need so that other sites can read them. It cannot send
the `Content-Security-Policy` the agentify-website skill suggests for
`runtime/sandbox-worker.js`; on a host that can, add it as
`bundle_and_hosting.md` in the skill says.

## Limits

- Static hosting only, with the agentify-website copy of the runtime.
- `show_rule_on_page` is a write and runs without asking, as the runtime runs every write.
  It only opens a rule on the page.
- A partner that calls this network runs it on its visitor's key, after the visitor agrees
  on a consent card that shows only the first 140 characters of the request.
- The LLM provider must allow CORS. The network file, instructions included, is public.

## License

MIT (see `LICENSE`), except `runtime/`, which is the agentic-web runtime under the Apache
License 2.0 (see `NOTICE` and `runtime/LICENSE.txt`).

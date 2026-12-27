# Pouzece Rules

Work in progress. An open agentic website that answers questions about Serbian couriers'
published general terms for cash-on-delivery parcels (storage, returns, liability,
complaints, prohibited contents), with a quote and a link for every answer.

data/rules.json is the source of truth. Check it against the documents it quotes:

    python3 tools/verify.py                      # downloads every source again from its URL
    python3 tools/verify.py --sources DIR        # or reads local copies, laid out as <carrier>/<file>

tools/build_rules.py rebuilds data/rules.json from local copies (`--sources DIR`). Both need
pdftotext (poppler-utils); tools/ca holds the intermediate certificate the regulator's register
(ceneusluga.rs) does not send.

// Checks the rules themselves: data/rules.js matches data/rules.json, every published rule
// on the page and in every action result carries its exact quote and its document's link,
// every topic a carrier does not publish comes back as a gap with its note and quote, and
// no answer holds a number its quotes do not.
// Run: node --test "tests/*.test.mjs"
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { App, readNode } from "./site_harness.mjs";
import { CARRIERS, SOURCES, TOPICS } from "../data/rules.js";
import {
  CARRIER_IDS, NOT_PUBLISHED, TOPIC_IDS, compareTopic, getCarrierRules, parseRuleHash, ruleCell, ruleLink,
} from "../js/catalog.js";
import { checkData, misreadWords, quoteNumbers, ruleQuotes, unbackedNumbers } from "../js/data-checks.js";

const RULES = JSON.parse(await readFile(new URL("../data/rules.json", import.meta.url), "utf8"));

/** The topics no carrier or only some carriers publish, as data/rules.json has them. */
const NOT_PUBLISHED_CELLS = [
  "post_express/cod_payout_deadline",
  "d_express/cod_payout_deadline",
  "d_express/delivery_attempts",
  "city_express/cod_payout_deadline",
  "aks/cod_payout_deadline",
  "aks/delivery_attempts",
  "bex/cod_payout_deadline",
  "bex/delivery_attempts",
];

/**
 * The carrier's entry in rules.json.
 *
 * :param id: A carrier id.
 * :return: The carrier.
 */
function jsonCarrier(id) {
  return RULES.carriers.find((carrier) => carrier.id === id);
}

/**
 * The carrier's gap on a topic in rules.json.
 *
 * :param carrierId: A carrier id.
 * :param topic: A topic id.
 * :return: The gap, or undefined.
 */
function jsonGap(carrierId, topic) {
  return jsonCarrier(carrierId).gaps.find((gap) => gap.topic === topic);
}

const quotesOf = ruleQuotes;

/**
 * Check one cell against rules.json: a published rule has its exact quotes, article and
 * the link of its own source; a gap has its note and the carrier's main document.
 *
 * :param cell: A cell from an action result.
 */
function assertCellMatchesData(cell) {
  const carrier = jsonCarrier(cell.carrierId);
  const rule = carrier.rules[cell.topic];
  if (rule === null) {
    assert.equal(cell.published, false, `${cell.carrierId}/${cell.topic}`);
    assert.equal(cell.short, NOT_PUBLISHED);
    const gap = jsonGap(cell.carrierId, cell.topic);
    assert.ok(gap, `${cell.carrierId}/${cell.topic} has no gap in rules.json.`);
    assert.equal(cell.notPublished, gap.text_en);
    assert.equal(cell.quote, gap.quote);
    assert.equal(cell.source.url, RULES.sources[carrier.source_main].url);
    assert.deepEqual(cell.extraQuotes.map((extra) => [extra.quote, extra.source ? extra.source.url : null]),
      (gap.extra_quotes || []).map((extra) => [extra.quote, extra.source ? RULES.sources[extra.source].url : null]));
    return;
  }
  assert.equal(cell.published, true, `${cell.carrierId}/${cell.topic}`);
  assert.equal(cell.quote, rule.quote);
  assert.ok(cell.quote.length > 0);
  assert.deepEqual(cell.extraQuotes.map((extra) => extra.quote), quotesOf(rule).slice(1));
  // A quote from another document names that document; one from the rule's own names none.
  (rule.extra_quotes || []).forEach((extra, index) => {
    const named = cell.extraQuotes[index].source;
    if (extra.source && extra.source !== rule.source) {
      assert.equal(named.url, RULES.sources[extra.source].url, `${cell.carrierId}/${cell.topic} quote ${index + 1}`);
      assert.equal(named.title, RULES.sources[extra.source].title);
    } else {
      assert.equal(named, undefined);
    }
  });
  assert.equal(cell.article, rule.article);
  assert.equal(cell.answer, rule.answer_en);
  assert.equal(cell.short, rule.short_en);
  assert.equal(cell.source.url, RULES.sources[rule.source].url);
  assert.ok(cell.source.url.startsWith("https://"));
  assert.equal(cell.source.title, RULES.sources[rule.source].title);
}

test("data/rules.json passes its checks, and data/rules.js is built from it", () => {
  assert.deepEqual(checkData(RULES), []);
  assert.equal(CARRIERS.length, RULES.carriers.length);
  assert.deepEqual(TOPICS.map((topic) => topic.id), Object.keys(RULES.topics));
  for (const carrier of CARRIERS) {
    const json = jsonCarrier(carrier.id);
    assert.equal(carrier.name, json.name);
    for (const gap of json.gaps) {
      assert.deepEqual(carrier.gaps[gap.topic], gap);
    }
    for (const topic of TOPIC_IDS) {
      const built = carrier.rules[topic];
      const source = json.rules[topic];
      if (source === null) {
        assert.equal(built, null);
        continue;
      }
      assert.deepEqual(built, source, `data/rules.js is stale for ${carrier.id}/${topic}: run node scripts/build-data.mjs.`);
    }
  }
  for (const [id, source] of Object.entries(RULES.sources)) {
    assert.equal(SOURCES[id].url, source.url);
  }
});

test("the topics carriers do not publish are exactly the gaps in rules.json, each with its note", () => {
  const gaps = [];
  for (const carrierId of CARRIER_IDS) {
    for (const topic of TOPIC_IDS) {
      if (!ruleCell(carrierId, topic).published) {
        gaps.push(`${carrierId}/${topic}`);
      }
    }
  }
  assert.deepEqual(gaps, NOT_PUBLISHED_CELLS);
  // No carrier publishes a payout deadline.
  const payout = compareTopic({ topic: "cod_payout_deadline" });
  assert.deepEqual(payout.groups, []);
  assert.equal(payout.notPublishedBy.length, CARRIER_IDS.length);
  assert.equal(payout.notPublishedCount, "five of five");
  for (const rule of payout.rules) {
    assertCellMatchesData(rule);
  }
});

test("every rule in every read result carries its quote and its own document, and every gap its note", () => {
  let cells = 0;
  for (const carrierId of CARRIER_IDS) {
    const byCarrier = getCarrierRules({ carrierId });
    assert.equal(byCarrier.ok, true);
    assert.equal(byCarrier.rules.length, TOPIC_IDS.length);
    for (const cell of byCarrier.rules) {
      assertCellMatchesData(cell);
      cells += 1;
    }
    for (const topic of TOPIC_IDS) {
      const one = getCarrierRules({ carrierId, topic });
      assert.deepEqual(one.rules, [ruleCell(carrierId, topic)]);
      assertCellMatchesData(one.rules[0]);
    }
  }
  assert.equal(cells, CARRIER_IDS.length * TOPIC_IDS.length);
  for (const topic of TOPIC_IDS) {
    const byTopic = getCarrierRules({ topic });
    assert.equal(byTopic.rules.length, CARRIER_IDS.length);
    byTopic.rules.forEach(assertCellMatchesData);
    const comparison = compareTopic({ topic });
    comparison.rules.forEach(assertCellMatchesData);
    // The groups name each publishing carrier once, under its own short answer.
    const grouped = comparison.groups.flatMap((group) => group.carriers);
    const publishing = comparison.rules.filter((rule) => rule.published).map((rule) => rule.carrier);
    assert.deepEqual([...grouped].sort(), [...publishing].sort());
    for (const group of comparison.groups) {
      for (const name of group.carriers) {
        assert.equal(comparison.rules.find((rule) => rule.carrier === name).short, group.short);
      }
    }
    assert.deepEqual(comparison.notPublishedBy, comparison.rules.filter((rule) => !rule.published).map((rule) => rule.carrier));
  }
});

test("the overview lists every carrier and topic with each short answer, and no quote", () => {
  const overview = getCarrierRules({});
  assert.equal(overview.kind, "overview");
  assert.deepEqual(overview.carriers.map((carrier) => carrier.id), CARRIER_IDS);
  assert.deepEqual(overview.topics.map((topic) => topic.id), TOPIC_IDS);
  assert.equal(overview.cells.length, CARRIER_IDS.length * TOPIC_IDS.length);
  for (const cell of overview.cells) {
    assert.equal(cell.short, ruleCell(cell.carrierId, cell.topic).short);
  }
  assert.ok(!JSON.stringify(overview).includes(RULES.carriers[0].rules.storage_period.quote));
  for (const carrier of overview.carriers) {
    assert.equal(carrier.terms.url, RULES.sources[jsonCarrier(carrier.id).source_main].url);
  }
});

test("a carrier or topic the site does not have is refused with the lists it has", () => {
  const carrier = getCarrierRules({ carrierId: "dhl" });
  assert.equal(carrier.ok, false);
  assert.equal(carrier.field, "carrierId");
  assert.match(carrier.reason, /post_express, d_express, city_express, aks, bex/);
  const topic = getCarrierRules({ topic: "price" });
  assert.equal(topic.ok, false);
  assert.equal(topic.field, "topic");
  assert.equal(compareTopic({}).ok, false);
  assert.equal(compareTopic({ topic: "price" }).ok, false);
});

test("every quote is the printed text: no text-layer misreading is left, in either alphabet", () => {
  const LAYER_FIXES = JSON.parse(readFileSync(new URL("../tools/layer_fixes.json", import.meta.url), "utf8")).sources;
  // rules.json carries the misreadings it put right under each source, as tools/layer_fixes.json lists them.
  for (const [id, source] of Object.entries(RULES.sources)) {
    assert.deepEqual(source.layer_fixes || [], LAYER_FIXES[id] || [], id);
  }
  assert.ok(Object.values(LAYER_FIXES).flat().length > 0);
  // The detector catches each kind of misreading the layer makes, and passes the printed words.
  assert.deepEqual(misreadWords("za gubitak i1i potpuno oštećenje"), ["i1i"]);
  assert.deepEqual(misreadWords("elektronske pošte iii ostavljenim"), ["iii"]);
  assert.deepEqual(misreadWords("Nakon uručenja ili preusmeravanja ро zahtevu"), ["ро"]);
  assert.deepEqual(misreadWords("у следећuм случајевима"), ["следећuм"]);
  assert.deepEqual(misreadWords("поштанском cao6paћaja, ако"), ["cao6paћaja"]);
  assert.deepEqual(misreadWords("поштанском saobraćaju, ако за њихово неуручење"), ["saobraćaju"]);
  assert.deepEqual(misreadWords("opasne materije, i<ao i predmete"), ["i<ao"]);
  assert.deepEqual(misreadWords("najveća dimenzija ne prelazi 8Ocm"), ["8Ocm"]);
  assert.deepEqual(misreadWords("износи 20 kg, а димензије 60x50x50 cm и 3000 mm"), []);
  assert.deepEqual(misreadWords("od 1paketa (pošiljke 1/1) mase do 31,5 kg i 120x80cm"), []);
  // Every quote in the data is clean, and checkData refuses one that is not, in both directions.
  assert.deepEqual(checkData(RULES).filter((problem) => problem.includes("misreading")), []);
  const broken = structuredClone(RULES);
  const dx = broken.carriers.find((carrier) => carrier.id === "d_express").rules.liability_no_declared_value;
  dx.quote = dx.quote.replace("ili", "i1i");
  const pe = broken.carriers.find((carrier) => carrier.id === "post_express").rules.recipient_inspection;
  pe.quote = pe.quote.replace("затворене", "затвoрене");
  const city = broken.carriers.find((carrier) => carrier.id === "city_express").rules.storage_period;
  city.quote = city.quote.replace(" o ", " о ");
  const problems = checkData(broken).filter((problem) => problem.includes("misreading"));
  assert.deepEqual(problems, [
    "post_express: recipient_inspection quote keeps text-layer misreadings: затвoрене",
    "d_express: liability_no_declared_value quote keeps text-layer misreadings: i1i",
    "city_express: storage_period quote keeps text-layer misreadings: о",
  ]);
});

test("no answer can hold a number its rule's quotes and value do not", () => {
  // Every number in the real answers has a source (checked in checkData above).
  const bex = jsonCarrier("bex").rules.max_dimensions_weight;
  // The page prints 80 as "80cm" and 31.5 as "31,5".
  assert.ok(quoteNumbers(bex.quote).has(80));
  assert.ok(quoteNumbers(bex.quote).has(31.5));
  assert.deepEqual(unbackedNumbers("31.5 kg, largest side 80 cm", ruleQuotes(bex), bex.value), []);
  // A made-up number is caught.
  assert.deepEqual(unbackedNumbers("31.5 kg, largest side 90 cm", ruleQuotes(bex), bex.value), [90]);
  // 1.65 m is printed "1,65 т", and 100,000 dinars "100.000".
  const aks = jsonCarrier("aks").rules;
  assert.deepEqual(unbackedNumbers("up to 750 kg and 1.65 m high", ruleQuotes(aks.max_dimensions_weight)), []);
  assert.deepEqual(unbackedNumbers("up to 750 kg and 1.75 m high", ruleQuotes(aks.max_dimensions_weight)), [1.75]);
  assert.deepEqual(unbackedNumbers("Declared value (up to 100,000 RSD) plus postage", ruleQuotes(aks.liability_declared_value)), []);
  assert.deepEqual(unbackedNumbers("10 times the postage", ruleQuotes(aks.liability_no_declared_value)), [10]);
  // checkData refuses a number no quote holds, a missing short answer, a gap on a
  // published rule and a topic with no gap.
  const broken = structuredClone(RULES);
  broken.carriers.find((carrier) => carrier.id === "post_express").rules.max_dimensions_weight.answer_en += " Max 35 kg on request.";
  delete broken.carriers.find((carrier) => carrier.id === "aks").rules.storage_period.short_en;
  const bexCarrier = broken.carriers.find((carrier) => carrier.id === "bex");
  bexCarrier.gaps = bexCarrier.gaps.filter((gap) => gap.topic !== "delivery_attempts");
  bexCarrier.gaps.push({ topic: "storage_period", text_en: "No storage period." });
  const problems = checkData(broken);
  assert.ok(problems.includes("post_express: max_dimensions_weight answer_en has numbers no quote holds: 35"), problems.join("\n"));
  assert.ok(problems.includes("aks: storage_period has no quote, answer_en or short_en"));
  assert.ok(problems.includes("bex: gap for storage_period, which has a published rule"));
  assert.ok(problems.includes("bex: delivery_attempts is not published but has no gap"));
});

test("each rule link opens that rule, and nothing else is read as one", () => {
  for (const carrierId of CARRIER_IDS) {
    for (const topic of TOPIC_IDS) {
      const link = ruleLink(carrierId, topic);
      assert.deepEqual(parseRuleHash(link.slice(link.indexOf("#"))), { carrierId, topic });
    }
  }
  for (const hash of ["", "#", "#rules", "#rule-aks", "#rule-aks-", "#rule-aks-price", "#rule-dhl-storage_period", "#rule-aks-storage_period-x"]) {
    assert.equal(parseRuleHash(hash), null, hash);
  }
});

test("every rule on the page shows its short answer, its exact quotes and its document link", () => {
  for (const carrierId of CARRIER_IDS) {
    for (const topic of TOPIC_IDS) {
      const cell = ruleCell(carrierId, topic);
      const button = App.page.cellButtons.get(`${carrierId}/${topic}`);
      assert.ok(button, `The matrix has no cell for ${carrierId}/${topic}.`);
      assert.equal(button.className, cell.published ? "cell" : "cell cell--gap");
      assert.deepEqual(readNode(button).texts, [cell.published ? cell.short : "Not published"]);
      App.page.showRule({ carrierId, topic });
      const shown = readNode(App.page.detailBoxes.get(topic));
      assert.ok(shown.texts.includes(cell.short));
      assert.ok(shown.hrefs.includes(cell.source.url), `${carrierId}/${topic} shows no link to its document.`);
      const rule = jsonCarrier(carrierId).rules[topic];
      if (rule === null) {
        assert.ok(shown.texts.includes(cell.notPublished));
        // A gap shows what the terms say instead, when its note quotes it, and nothing else.
        const gap = jsonGap(carrierId, topic);
        const gapQuotes = [...(gap.quote ? [gap.quote] : []), ...(gap.extra_quotes || []).map((extra) => extra.quote)];
        assert.deepEqual(shown.elements.filter((element) => element.tag === "blockquote").map((element) => element.textContent), gapQuotes);
        for (const extra of gap.extra_quotes || []) {
          if (extra.source) {
            assert.ok(shown.hrefs.includes(RULES.sources[extra.source].url), `${carrierId}/${topic} shows no link to ${extra.source}.`);
          }
        }
      } else {
        for (const quote of quotesOf(rule)) {
          assert.ok(shown.texts.includes(quote), `${carrierId}/${topic} does not show the quote: ${quote}`);
        }
        assert.ok(shown.texts.includes(rule.answer_en));
        assert.ok(shown.texts.includes(rule.article));
        // The quotes are marked as Serbian for screen readers and translation.
        for (const block of shown.elements.filter((element) => element.tag === "blockquote")) {
          assert.equal(block.getAttribute("lang"), "sr");
        }
      }
    }
  }
  App.page.hideRule();
});

test("the one-topic view shows every carrier's rule with its quotes and document for each topic", () => {
  for (const topic of TOPIC_IDS) {
    assert.equal(App.page.showTopic(topic), true);
    assert.equal(document.getElementById("topic-question").textContent, TOPICS.find((item) => item.id === topic).question);
    const list = document.getElementById("topic-cards");
    assert.equal(list.children.length, CARRIER_IDS.length);
    CARRIER_IDS.forEach((carrierId, index) => {
      const cell = ruleCell(carrierId, topic);
      const card = readNode(list.children[index]);
      assert.ok(card.texts.includes(cell.carrier));
      assert.ok(card.texts.includes(cell.short));
      assert.ok(card.hrefs.includes(cell.source.url));
      if (cell.published) {
        assert.ok(card.texts.includes(cell.quote));
        // The wording waits behind "Exact wording" until the visitor opens it.
        const details = card.elements.find((element) => element.tag === "details");
        assert.equal(details.open, false);
      } else {
        assert.ok(card.texts.includes(cell.notPublished));
        if (cell.quote) {
          assert.ok(card.texts.includes(cell.quote));
        }
      }
    });
  }
  assert.equal(App.page.showTopic("no-such-topic"), false);
});

test("the sources list each carrier's document with its date as printed, and the hero states the payout gap", () => {
  const rows = [...document.getElementById("sources-rows").children].map(readNode);
  // Each carrier's terms, then every other document one of its rules quotes.
  const expected = RULES.carriers.flatMap((carrier) => {
    const ids = new Set([carrier.source_main]);
    for (const rule of Object.values(carrier.rules).filter(Boolean)) {
      ids.add(rule.source);
      (rule.extra_quotes || []).forEach((extra) => extra.source && ids.add(extra.source));
    }
    return [...ids].map((id) => RULES.sources[id]);
  });
  assert.equal(rows.length, expected.length);
  assert.ok(expected.length > CARRIER_IDS.length, "No rule quotes a second document.");
  expected.forEach((source, index) => {
    assert.ok(rows[index].hrefs.includes(source.url));
    assert.ok(rows[index].texts.includes(source.doc_date_quote || "No clear date"));
  });
  assert.equal(document.getElementById("sources-asof").textContent, "Dec 27, 2026");
  assert.equal(document.getElementById("finding").textContent, "None of the five carriers publishes a deadline for paying out the cash it collects on delivery.");
});

test("Pošta's attempts answer keeps the two services apart, each quoted from the terms that govern it", () => {
  const cell = ruleCell("post_express", "delivery_attempts");
  const rule = jsonCarrier("post_express").rules.delivery_attempts;
  // Post Express (outside the universal service): no count, the absence search backs it.
  assert.equal(rule.source, "posta_ou_izvan_upu");
  assert.equal(rule.not_stated, true);
  assert.match(cell.answer, /not stated/);
  // The ordinary COD parcel up to 10 kg is a universal service: one attempt, from its own terms.
  const universal = cell.extraQuotes.filter((extra) => extra.source && extra.source.id === "posta_ou_upu");
  assert.deepEqual(universal.map((extra) => extra.article), ["Član 7", "Član 35", "Član 66"]);
  assert.match(universal[2].quote, /само једанпут/);
  assert.match(cell.answer, /attempted only once/);
  // The page shows the universal-service document under its own quotes, after the Post Express one.
  App.page.showRule({ carrierId: "post_express", topic: "delivery_attempts" });
  const shown = readNode(App.page.detailBoxes.get("delivery_attempts"));
  const own = shown.hrefs.indexOf(RULES.sources.posta_ou_izvan_upu.url);
  const other = shown.hrefs.indexOf(RULES.sources.posta_ou_upu.url);
  assert.ok(own >= 0 && other > own, "The universal-service document is not shown after the Post Express one.");
  App.page.hideRule();
});

test("every Pošta topic also quotes the universal-service terms for the ordinary COD parcel", () => {
  const carrier = jsonCarrier("post_express");
  for (const topic of TOPIC_IDS) {
    const item = carrier.rules[topic] || jsonGap("post_express", topic);
    const universal = (item.extra_quotes || []).filter((extra) => extra.source === "posta_ou_upu");
    assert.ok(universal.length > 0, `post_express/${topic} has no quote from the universal-service terms`);
    assert.match(item.answer_en || item.text_en, /universal-service (?:general )?terms/, `post_express/${topic} does not say what the universal-service terms give`);
    // The universal service covers the COD parcel only up to 10 kg, so every topic names that limit
    // and quotes the article that sets it.
    assert.match(item.answer_en || item.text_en, /ordinary COD parcel (?:\(otkupni paket\) )?up to 10 kg/, `post_express/${topic} does not say the universal service covers the COD parcel up to 10 kg`);
    assert.ok(universal.some((extra) => extra.article === "Član 7" && /пакета масе до 10/.test(extra.quote)), `post_express/${topic} does not quote the 10 kg limit of the universal service`);
  }
});

// The desk (pouzece-desk) sells Pošta's ordinary COD parcel up to its max_kg; the rules must give the
// same weight limit for it, from the same sentence of the same document, and name the 10 kg border.
// The desk checkout is read from POUZECE_DESK_DIR, or from a sibling folder named pouzece-desk.
const DESK_DIR = process.env.POUZECE_DESK_DIR
  ? new URL(`file://${process.env.POUZECE_DESK_DIR.replace(/\/?$/, "/")}`)
  : new URL("../../pouzece-desk/", import.meta.url);

/**
 * Whether the desk checkout is there. Named on purpose (CI sets POUZECE_DESK_DIR), a missing
 * desk is a failure, not a skip.
 *
 * :param t: The test context, to skip with.
 * :return: True when the desk can be read.
 */
async function deskPresent(t) {
  try {
    await readFile(new URL("data/carriers.json", DESK_DIR), "utf8");
    return true;
  } catch (error) {
    if (process.env.POUZECE_DESK_DIR) {
      throw new Error(`POUZECE_DESK_DIR is set, but ${DESK_DIR.pathname}data/carriers.json cannot be read: ${error.message}`);
    }
    t.skip(`no desk checkout at ${DESK_DIR.pathname}; set POUZECE_DESK_DIR to run this check`);
    return false;
  }
}

test("the COD parcel weight limit in the rules is the desk's max_kg, with the 10 kg universal-service border", async (t) => {
  if (!await deskPresent(t)) {
    return;
  }
  const desk = JSON.parse(await readFile(new URL("data/carriers.json", DESK_DIR), "utf8"));
  const parcel = desk.carriers.find((c) => c.id === "post_express").services.find((s) => s.id === "standard_parcel_cod");
  const deskSource = desk.sources[parcel.max_kg_source];
  const rule = jsonCarrier("post_express").rules.max_dimensions_weight;
  const kg = String(parcel.max_kg);
  assert.match(rule.answer_en, new RegExp(`up to ${kg.replace(".", "\\.")} kg`), `rules answer does not give the desk's ${kg} kg`);
  assert.match(rule.short_en, new RegExp(`COD parcel ${kg.replace(".", "\\.")} kg`), `rules short answer does not give the desk's ${kg} kg`);
  assert.match(rule.answer_en, /COD parcel \(otkupni paket\) up to 10 kg is a universal service/);
  assert.match(rule.short_en, /universal service up to 10 kg/);
  const same = (rule.extra_quotes || []).find((extra) => extra.quote === parcel.max_kg_quote);
  assert.ok(same, `rules do not quote the desk's sentence ${parcel.max_kg_quote}`);
  assert.equal(RULES.sources[same.source || rule.source].url, deskSource.url, "the limit is quoted from another document than the desk's");
});

// The desk shows these rules word for word in its carrier-terms card (js/terms-panel.js), read
// from this site's data/rules.json: every carrier and topic must be found there, with each quote
// exactly as this file keeps it, and the desk's topic list must be this site's.
test("the desk's carrier-terms card finds every rule here, with its quotes as written", async (t) => {
  if (!await deskPresent(t)) {
    return;
  }
  const { CarrierTerms, TERMS_TOPICS } = await import(new URL("js/terms-panel.js", DESK_DIR).href);
  assert.deepEqual([...TERMS_TOPICS], Object.keys(RULES.topics));
  for (const carrier of RULES.carriers) {
    for (const topic of Object.keys(RULES.topics)) {
      const found = CarrierTerms.find(RULES, carrier.id, topic);
      assert.ok(found, `the desk's card finds nothing for ${carrier.id}/${topic}`);
      const entry = carrier.rules[topic] || jsonGap(carrier.id, topic);
      const expected = [entry.quote, ...(entry.extra_quotes || []).map((extra) => extra.quote)].filter(Boolean);
      assert.deepEqual(found.quotes.map((item) => item.quote), expected, `${carrier.id}/${topic}: the card's quotes differ from rules.json`);
      assert.equal(found.published, Boolean(carrier.rules[topic]));
      assert.ok(found.quotes.every((item) => item.source && item.source.url), `${carrier.id}/${topic}: a quote has no document`);
    }
  }
});

/**
 * Every node under a stub element with the given tag, in order.
 *
 * :param node: A stub element of the desk's test document.
 * :param tag: A tag name.
 * :return: The matching nodes.
 */
function stubNodes(node, tag) {
  const out = [];
  for (const child of node.children || []) {
    if (child.tag === tag) {
      out.push(child);
    }
    out.push(...stubNodes(child, tag));
  }
  return out;
}

// The card draws what find() returns: each blockquote it draws must hold its quote exactly as
// rules.json keeps it, typographic quotation marks such as „ and ” included.
test("the desk's carrier-terms card draws every quote here exactly as written", async (t) => {
  if (!await deskPresent(t)) {
    return;
  }
  const { CarrierTerms } = await import(new URL("js/terms-panel.js", DESK_DIR).href);
  const { StubDocument } = await import(new URL("tests/stub_document.mjs", DESK_DIR).href);
  const own = globalThis.document;
  globalThis.document = StubDocument.fromHtml(await readFile(new URL("index.html", DESK_DIR), "utf8"));
  try {
    // The visitor chose "Always allow" for this host on the runtime's card for carrier_rules, so
    // the card may read; the desk's own tests check that it reads nothing without that answer.
    const terms = new CarrierTerms({ fetch: async () => ({ ok: true, status: 200, json: async () => RULES }), remembered: (host) => host === "pouzece-rules.github.io" });
    let drawn = 0;
    for (const carrier of RULES.carriers) {
      for (const topic of Object.keys(RULES.topics)) {
        const result = await terms.show({ carrierId: carrier.id, topic });
        assert.equal(result.ok, true, `${carrier.id}/${topic}: ${result.reason}`);
        const entry = carrier.rules[topic] || jsonGap(carrier.id, topic);
        // The card groups the quotes by document, in the order each document first appears.
        const items = [{ quote: entry.quote, source: entry.source }, ...(entry.extra_quotes || []).map((extra) => ({ quote: extra.quote, source: extra.source || entry.source }))]
          .filter((item) => item.quote);
        const order = [...new Set(items.map((item) => RULES.sources[item.source].url))];
        const expected = order.flatMap((url) => items.filter((item) => RULES.sources[item.source].url === url).map((item) => item.quote));
        const blocks = stubNodes(document.getElementById("terms-card"), "blockquote");
        assert.deepEqual(blocks.map((node) => node.textContent), expected, `${carrier.id}/${topic}: the card draws its quotes differently from rules.json`);
        drawn += blocks.length;
      }
    }
    // The check covers the quotes with typographic quotation marks, not only plain text.
    assert.ok(JSON.stringify(RULES).includes("\u201d"), "rules.json has no quote with ”: the check below proves less than it says.");
    assert.ok(drawn > 0);
  } finally {
    globalThis.document = own;
  }
});

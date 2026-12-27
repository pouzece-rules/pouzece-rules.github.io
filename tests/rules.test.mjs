// Checks the rules themselves: data/rules.js matches data/rules.json, every published rule
// on the page and in every action result carries its exact quote and its document's link,
// every topic a carrier does not publish comes back as a gap with its note, and no short
// answer holds a number the document does not.
// Run: node --test "tests/*.test.mjs"
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { App, readNode } from "./site_harness.mjs";
import { CARRIERS, SOURCES, TOPICS } from "../data/rules.js";
import {
  CARRIER_IDS, NOT_PUBLISHED, TOPIC_IDS, compareTopic, getCarrierRules, parseRuleHash, ruleCell, ruleLink,
} from "../js/catalog.js";
import { checkData, gapTopic, quoteNumbers, unbackedNumbers } from "../js/data-checks.js";

const RULES = JSON.parse(await readFile(new URL("../data/rules.json", import.meta.url), "utf8"));
const HEADLINES = JSON.parse(await readFile(new URL("../data/headlines.json", import.meta.url), "utf8"));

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
 * Every quote a rule in rules.json has, the main one first.
 *
 * :param rule: A rule from rules.json.
 * :return: The quotes.
 */
function quotesOf(rule) {
  return [rule.quote, ...(rule.extra_quotes || []).map((extra) => extra.quote)];
}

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
    assert.ok(carrier.gaps_en.includes(cell.notPublished), `${cell.carrierId}/${cell.topic} has no gap note from gaps_en.`);
    assert.equal(gapTopic(cell.notPublished), cell.topic);
    assert.equal(cell.quote, undefined);
    assert.equal(cell.source.url, RULES.sources[carrier.source_main].url);
    return;
  }
  assert.equal(cell.published, true, `${cell.carrierId}/${cell.topic}`);
  assert.equal(cell.quote, rule.quote);
  assert.ok(cell.quote.length > 0);
  assert.deepEqual(cell.extraQuotes.map((extra) => extra.quote), quotesOf(rule).slice(1));
  assert.equal(cell.article, rule.article);
  assert.equal(cell.answer, rule.answer_en);
  assert.equal(cell.short, HEADLINES[cell.carrierId][cell.topic]);
  assert.equal(cell.source.url, RULES.sources[rule.source].url);
  assert.ok(cell.source.url.startsWith("https://"));
  assert.equal(cell.source.title, RULES.sources[rule.source].title);
}

test("data/rules.json and data/headlines.json agree, and data/rules.js is built from them", () => {
  assert.deepEqual(checkData(RULES, HEADLINES), []);
  assert.equal(CARRIERS.length, RULES.carriers.length);
  assert.deepEqual(TOPICS.map((topic) => topic.id), Object.keys(RULES.topics));
  for (const carrier of CARRIERS) {
    const json = jsonCarrier(carrier.id);
    assert.equal(carrier.name, json.name);
    for (const topic of TOPIC_IDS) {
      const built = carrier.rules[topic];
      const source = json.rules[topic];
      if (source === null) {
        assert.equal(built, null);
        continue;
      }
      const { headline, ...rest } = built;
      assert.deepEqual(rest, source, `data/rules.js is stale for ${carrier.id}/${topic}: run node scripts/build-data.mjs.`);
      assert.equal(headline, HEADLINES[carrier.id][topic]);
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

test("a short answer cannot hold a number its rule's quotes and value do not", () => {
  // Every number in the real short answers has a source (checked in checkData above).
  const rule = jsonCarrier("bex").rules.max_dimensions_weight;
  // The OCR text writes 80 as "8Ocm" and 31.5 as "31,5".
  assert.ok(quoteNumbers(rule.quote).has(80));
  assert.ok(quoteNumbers(rule.quote).has(31.5));
  assert.deepEqual(unbackedNumbers("31.5 kg, largest side 80 cm", rule), []);
  // A made-up number is caught.
  assert.deepEqual(unbackedNumbers("31.5 kg, largest side 90 cm", rule), [90]);
  assert.deepEqual(unbackedNumbers("10 times the postage", jsonCarrier("aks").rules.liability_no_declared_value), [10]);
  assert.deepEqual(unbackedNumbers("Declared value (up to 100,000 RSD) plus postage", jsonCarrier("aks").rules.liability_declared_value), []);
  // checkData refuses a headline for a topic the carrier does not publish, and a missing one.
  const broken = structuredClone(HEADLINES);
  broken.bex.cod_payout_deadline = "Paid within 7 days";
  delete broken.aks.storage_period;
  const problems = checkData(RULES, broken);
  assert.ok(problems.some((problem) => problem.startsWith("bex: headline given for cod_payout_deadline")));
  assert.ok(problems.some((problem) => problem.startsWith("aks: storage_period has no headline")));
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
        assert.ok(!shown.tags.includes("blockquote"));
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
      }
    });
  }
  assert.equal(App.page.showTopic("no-such-topic"), false);
});

test("the sources list each carrier's document with its date as printed, and the hero states the payout gap", () => {
  const rows = document.getElementById("sources-rows").children;
  assert.equal(rows.length, CARRIER_IDS.length);
  for (const [index, carrierId] of CARRIER_IDS.entries()) {
    const source = RULES.sources[jsonCarrier(carrierId).source_main];
    const row = readNode(rows[index]);
    assert.ok(row.hrefs.includes(source.url));
    assert.ok(row.texts.includes(source.doc_date_quote || "No clear date"));
  }
  assert.equal(document.getElementById("sources-asof").textContent, "Dec 27, 2026");
  assert.equal(document.getElementById("finding").textContent, "None of the five carriers publishes a deadline for paying out the cash it collects on delivery.");
});

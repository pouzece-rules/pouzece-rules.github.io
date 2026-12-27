// Checks what other agent sites get through the action bridge: the same two reads as the
// page, under the same names and input, shared with every site, giving only public data.
// This file loads no page and defines no document, as the bridge's hidden frame has none,
// so a bridge read that touched a page would fail here.
// Run: node --test "tests/*.test.mjs"
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ActionRegistry } from "../runtime/actions.js";
import { CARRIER_IDS, NOT_PUBLISHED, PAGE_URL, QUOTE_NOTE, SCOPE_NOTE, TOPIC_IDS, compareTopic, getCarrierRules } from "../js/catalog.js";
import { CARRIERS, TOPICS } from "../data/rules.js";
import { RULES_INPUT, COMPARE_INPUT } from "../js/action-specs.js";

const MANIFEST = JSON.parse(await readFile(new URL("../agent-manifest.json", import.meta.url), "utf8"));
const BRIDGE_MANIFEST = JSON.parse(await readFile(new URL("../bridge/agent-manifest.json", import.meta.url), "utf8"));
const RULES = JSON.parse(await readFile(new URL("../data/rules.json", import.meta.url), "utf8"));
const HEADLINES = JSON.parse(await readFile(new URL("../data/headlines.json", import.meta.url), "utf8"));

/**
 * Load the module the bridge's manifest names and collect what it registers.
 *
 * :return: A map of name to definition.
 */
async function bridgeDefinitions() {
  const loaded = await import(new URL(`../bridge/${BRIDGE_MANIFEST.actions.module}`, import.meta.url).href);
  const definitions = new Map();
  await loaded.registerActions({ register: (definition) => definitions.set(definition.name, definition) });
  return definitions;
}

/**
 * Every string in a value, at any depth.
 *
 * :param value: Plain JSON.
 * :return: The strings.
 */
function strings(value) {
  if (typeof value === "string") {
    return [value];
  }
  if (Array.isArray(value)) {
    return value.flatMap(strings);
  }
  if (value && typeof value === "object") {
    return Object.values(value).flatMap(strings);
  }
  return [];
}

test("the bridge shares exactly the page's two reads, with every site, as reads", async () => {
  assert.equal(typeof globalThis.document, "undefined");
  const shared = await bridgeDefinitions();
  assert.deepEqual([...shared.keys()], ["get_carrier_rules", "compare_topic"]);
  for (const definition of shared.values()) {
    assert.equal(definition.effect, "read");
    assert.equal(definition.availability, "bridge");
    assert.deepEqual(definition.callerOrigins, ["*"]);
    assert.ok(MANIFEST.actions.agentTools.includes(definition.name));
  }
  assert.deepEqual(shared.get("get_carrier_rules").inputSchema, RULES_INPUT);
  assert.deepEqual(shared.get("compare_topic").inputSchema, COMPARE_INPUT);
  // The runtime accepts both as they are.
  const registry = new ActionRegistry();
  for (const definition of shared.values()) {
    registry.register({ base: "https://pouzece-rules.github.io", network: "carrier_rules" }, definition);
  }
  assert.equal(registry.catalog({ base: "https://pouzece-rules.github.io", network: "carrier_rules" }).length, 2);
});

test("the bridge's reads give the same rules as the page's, without anything about one visitor's page", async () => {
  const shared = await bridgeDefinitions();
  const read = shared.get("get_carrier_rules").execute;
  const compare = shared.get("compare_topic").execute;
  const calls = [{}];
  for (const carrierId of CARRIER_IDS) {
    calls.push({ carrierId });
    for (const topic of TOPIC_IDS) {
      calls.push({ carrierId, topic });
    }
  }
  for (const topic of TOPIC_IDS) {
    calls.push({ topic });
  }
  for (const args of calls) {
    const result = await read(args);
    assert.deepEqual(result, getCarrierRules(args));
    assert.equal(Object.hasOwn(result, "shownOnPage"), false);
  }
  for (const topic of TOPIC_IDS) {
    assert.deepEqual(await compare({ topic }), compareTopic({ topic }));
  }
});

test("every text the bridge returns is public: from the published data, or the site's own labels and links", async () => {
  const shared = await bridgeDefinitions();
  const allowed = new Set([...strings(RULES), ...strings(HEADLINES)]);
  for (const text of [NOT_PUBLISHED, QUOTE_NOTE, SCOPE_NOTE, PAGE_URL, "No clear date", "overview", "rules", "comparison"]) {
    allowed.add(text);
  }
  for (const carrier of CARRIERS) {
    allowed.add(carrier.shortName);
  }
  for (const topic of TOPICS) {
    allowed.add(topic.id);
  }
  const derived = [
    /^Call again with a carrierId, a topic or both for the exact wording and the document of each rule\.$/,
    /^[\d.,]+ (working days|days|kg|RSD)$/,
    /^[A-Z][a-z]{2} \d{1,2}, \d{4}$/,
    /^(none|one|two|three|four|five) of five$/,
  ];
  const results = [await shared.get("get_carrier_rules").execute({})];
  for (const carrierId of CARRIER_IDS) {
    results.push(await shared.get("get_carrier_rules").execute({ carrierId }));
  }
  for (const topic of TOPIC_IDS) {
    results.push(await shared.get("compare_topic").execute({ topic }));
  }
  for (const result of results) {
    for (const text of strings(result)) {
      const known = allowed.has(text) || text.startsWith(`${PAGE_URL}#rule-`) || derived.some((pattern) => pattern.test(text));
      assert.ok(known, `The bridge returned a text that is not in the published data: ${text}`);
    }
  }
});

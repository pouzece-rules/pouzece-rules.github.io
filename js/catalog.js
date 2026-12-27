// The carriers' published rules as plain JSON, with the exact wording and the document of
// each. No DOM and no storage: the page, the assistant's actions and the action bridge
// (other agent sites) all answer from here, so they give the same facts.
import { CARRIERS, SNAPSHOT, SOURCES, TOPICS } from "../data/rules.js";
import { countWord, documentDate, humanDate, valueText } from "./format.js";

/** Carrier ids, in the order the page shows them. */
export const CARRIER_IDS = Object.freeze(CARRIERS.map((carrier) => carrier.id));

/** Topic ids, in the order the page shows them. */
export const TOPIC_IDS = Object.freeze(TOPICS.map((topic) => topic.id));

/** What the page and the results say for a topic a carrier's terms do not cover. */
export const NOT_PUBLISHED = "Not published in the general terms";

/** How the quotes were taken: the printed wording, not the OCR text layer. */
export const QUOTE_NOTE = "Each quote is the document's printed wording, read by eye against the scanned page. The scans' OCR text layer misreads some words, such as \"i1i\" for \"ili\"; rules.json lists every word put right, with its page. Search the PDF for a few words of the quote to find it.";

/** What every result says about what the rules are and are not. */
export const SCOPE_NOTE = "These are the general terms each carrier filed with the regulator (RATEL). A contract with the carrier can set other terms.";

/** The site's own page, which shows every rule. */
export const PAGE_URL = new URL("../", import.meta.url).href;

/**
 * Find a carrier by id.
 *
 * :param id: A carrier id.
 * :return: The carrier from data/rules.js, or undefined.
 */
export function carrierById(id) {
  return CARRIERS.find((carrier) => carrier.id === id);
}

/**
 * Find a topic by id.
 *
 * :param id: A topic id.
 * :return: The topic, or undefined.
 */
export function topicById(id) {
  return TOPICS.find((topic) => topic.id === id);
}

/**
 * The link to one rule on this site's page, which opens it.
 *
 * :param carrierId: A carrier id.
 * :param topicId: A topic id.
 * :return: The URL.
 */
export function ruleLink(carrierId, topicId) {
  return `${PAGE_URL}#rule-${carrierId}-${topicId}`;
}

/**
 * Read a rule link's fragment back into its carrier and topic.
 *
 * :param hash: A fragment such as "#rule-aks-storage_period".
 * :return: {carrierId, topic}, or null when it names no rule.
 */
export function parseRuleHash(hash) {
  const text = String(hash || "");
  for (const carrierId of CARRIER_IDS) {
    const prefix = `#rule-${carrierId}-`;
    if (text.startsWith(prefix) && TOPIC_IDS.includes(text.slice(prefix.length))) {
      return { carrierId, topic: text.slice(prefix.length) };
    }
  }
  return null;
}

/**
 * Describe one source document for people and for the model.
 *
 * :param id: A source id from rules.json.
 * :return: {id, title, publisher, url, documentDate, retrieved}, or null.
 */
export function describeSource(id) {
  const source = SOURCES[id];
  if (!source) {
    return null;
  }
  return {
    id,
    title: source.title,
    publisher: source.publisher,
    url: source.url,
    documentDate: documentDate(source),
    retrieved: SNAPSHOT.retrieved,
  };
}

/**
 * One more quote of a rule. A quote from another document than the rule's own, such as
 * the universal-service terms behind Pošta's ordinary COD parcel, names that document.
 *
 * :param extra: An extra_quotes entry from rules.json.
 * :param ruleSource: The rule's own source id.
 * :return: {quote, article, source?}.
 */
function extraQuote(extra, ruleSource) {
  const out = { quote: extra.quote, article: extra.article };
  if (extra.source && extra.source !== ruleSource) {
    out.source = describeSource(extra.source);
  }
  return out;
}

/**
 * One carrier's rule on one topic, as plain JSON. A published rule carries its short
 * answer, the summary, every quote and its document. A topic the terms do not cover
 * carries the note that says what is missing, the document that leaves it out and, when
 * the note says what the terms say instead, the quote that shows it.
 *
 * :param carrierId: A carrier id.
 * :param topicId: A topic id.
 * :return: The cell.
 */
export function ruleCell(carrierId, topicId) {
  const carrier = carrierById(carrierId);
  const topic = topicById(topicId);
  const rule = carrier.rules[topicId];
  const cell = {
    carrierId,
    carrier: carrier.shortName,
    topic: topicId,
    topicLabel: topic.label,
    published: rule !== null,
    link: ruleLink(carrierId, topicId),
  };
  if (rule === null) {
    const gap = carrier.gaps[topicId];
    const out = {
      ...cell,
      short: NOT_PUBLISHED,
      notPublished: gap.text_en,
      source: describeSource(carrier.sourceMain),
    };
    if (gap.quote) {
      // What the terms do say instead, such as how the cash is paid out but not when.
      out.quote = gap.quote;
    }
    out.extraQuotes = (gap.extra_quotes || []).map((extra) => extraQuote(extra, carrier.sourceMain));
    return out;
  }
  const out = {
    ...cell,
    short: rule.short_en,
    answer: rule.answer_en,
    value: valueText(rule.value, rule.unit),
    quote: rule.quote,
    article: rule.article,
    extraQuotes: (rule.extra_quotes || []).map((extra) => extraQuote(extra, rule.source)),
    source: describeSource(rule.source),
  };
  return out;
}

/**
 * The facts every result starts with.
 *
 * :return: The retrieval date, the register, the page and the notes.
 */
function resultBase() {
  return {
    ok: true,
    retrieved: SNAPSHOT.retrieved,
    retrievedHuman: humanDate(SNAPSHOT.retrieved),
    register: SNAPSHOT.registry,
    page: PAGE_URL,
    scope: SCOPE_NOTE,
  };
}

/**
 * Refuse a carrier or topic the site does not have.
 *
 * :param args: {carrierId?, topic?}.
 * :return: {ok: false, reason, field}, or null when both are known or left out.
 */
function checkIds(args) {
  if (args.carrierId !== undefined && !carrierById(args.carrierId)) {
    return { ok: false, field: "carrierId", reason: `There is no carrier ${args.carrierId}. The carriers are ${CARRIER_IDS.join(", ")}.` };
  }
  if (args.topic !== undefined && !topicById(args.topic)) {
    return { ok: false, field: "topic", reason: `There is no topic ${args.topic}. The topics are ${TOPIC_IDS.join(", ")}.` };
  }
  return null;
}

/**
 * Every carrier and topic with each short answer, without quotes.
 *
 * :return: The overview.
 */
export function overview() {
  return {
    ...resultBase(),
    kind: "overview",
    carriers: CARRIERS.map((carrier) => ({ id: carrier.id, name: carrier.shortName, operator: carrier.name, terms: describeSource(carrier.sourceMain) })),
    topics: TOPICS.map((topic) => ({ id: topic.id, label: topic.label, question: topic.question })),
    cells: CARRIERS.flatMap((carrier) => TOPICS.map((topic) => {
      const cell = ruleCell(carrier.id, topic.id);
      return { carrierId: carrier.id, topic: topic.id, published: cell.published, short: cell.short };
    })),
    next: "Call again with a carrierId, a topic or both for the exact wording and the document of each rule.",
  };
}

/**
 * The published rules for one carrier, one topic, or one carrier on one topic. With
 * neither, the overview of every carrier and topic.
 *
 * :param args: {carrierId?, topic?}.
 * :return: {ok: true, kind, rules, ...} or {ok: false, reason, field}.
 */
export function getCarrierRules(args = {}) {
  const refused = checkIds(args);
  if (refused) {
    return refused;
  }
  if (args.carrierId === undefined && args.topic === undefined) {
    return overview();
  }
  const carriers = args.carrierId === undefined ? CARRIER_IDS : [args.carrierId];
  const topics = args.topic === undefined ? TOPIC_IDS : [args.topic];
  return {
    ...resultBase(),
    kind: "rules",
    query: { carrierId: args.carrierId ?? null, topic: args.topic ?? null },
    rules: carriers.flatMap((carrierId) => topics.map((topicId) => ruleCell(carrierId, topicId))),
    quotes: QUOTE_NOTE,
  };
}

/**
 * One topic across every carrier: each rule, and the carriers grouped by the same short
 * answer, so a reply can say which carriers agree without counting.
 *
 * :param args: {topic}.
 * :return: {ok: true, topic, groups, notPublishedBy, rules, ...} or {ok: false, reason, field}.
 */
export function compareTopic(args = {}) {
  if (args.topic === undefined) {
    return { ok: false, field: "topic", reason: `Give a topic. The topics are ${TOPIC_IDS.join(", ")}.` };
  }
  const refused = checkIds({ topic: args.topic });
  if (refused) {
    return refused;
  }
  const topic = topicById(args.topic);
  const rules = CARRIER_IDS.map((carrierId) => ruleCell(carrierId, args.topic));
  const groups = [];
  for (const rule of rules.filter((item) => item.published)) {
    const group = groups.find((item) => item.short === rule.short);
    if (group) {
      group.carriers.push(rule.carrier);
    } else {
      groups.push({ short: rule.short, carriers: [rule.carrier] });
    }
  }
  groups.sort((a, b) => b.carriers.length - a.carriers.length);
  for (const group of groups) {
    group.count = `${countWord(group.carriers.length)} of ${countWord(rules.length)}`;
  }
  const missing = rules.filter((item) => !item.published).map((item) => item.carrier);
  return {
    ...resultBase(),
    kind: "comparison",
    topic: { id: topic.id, label: topic.label, question: topic.question },
    groups,
    notPublishedBy: missing,
    notPublishedCount: `${countWord(missing.length)} of ${countWord(rules.length)}`,
    rules,
    quotes: QUOTE_NOTE,
  };
}

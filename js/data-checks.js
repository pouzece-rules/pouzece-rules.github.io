// Pure checks that tie the data together. scripts/build-data.mjs runs them before it writes
// data/rules.js, and the tests run them again, so the page never shows a rule without its
// quote, a gap without its topic, or a short answer with a number the document does not have.

/**
 * Which topic each "not published" note in a carrier's gaps_en is about. rules.json keeps
 * these notes as a plain list, so each one is matched by its own words.
 */
export const GAP_PATTERNS = Object.freeze({
  cod_payout_deadline: /deadline for paying the collected COD amount/i,
  delivery_attempts: /number of delivery attempts/i,
});

/**
 * Find the topic a gap note is about.
 *
 * :param text: One entry of a carrier's gaps_en.
 * :return: The topic id, or null when no pattern or more than one matches.
 */
export function gapTopic(text) {
  const found = Object.keys(GAP_PATTERNS).filter((topic) => GAP_PATTERNS[topic].test(text));
  return found.length === 1 ? found[0] : null;
}

/**
 * Every number written in a text, as numbers. English thousands commas are dropped, so
 * "100,000" is 100000 and "31.5" stays 31.5.
 *
 * :param text: A short English answer.
 * :return: The numbers, in order.
 */
export function englishNumbers(text) {
  return [...String(text).matchAll(/\d+(?:[.,]\d+)*/g)].map((match) => Number(match[0].replace(/,/g, "")));
}

/**
 * Every number a quote can be read as. OCR text writes a zero as the letter O next to a
 * digit, such as "8Ocm", and Serbian writes "31,5" and "100.000", so each match gives
 * every reading: comma as decimal point, and dots or commas as thousands separators.
 *
 * :param text: A quote from the document.
 * :return: A set of numbers.
 */
export function quoteNumbers(text) {
  const cleaned = String(text).replace(/(?<=\d)[OoО]|[OoО](?=\d)/g, "0");
  const found = new Set();
  for (const match of cleaned.matchAll(/\d+(?:[.,]\d+)*/g)) {
    const raw = match[0];
    for (const reading of [raw.replace(/,/g, "."), raw.replace(/[.,]/g, ""), raw.replace(/\./g, "").replace(/,/g, ".")]) {
      const value = Number(reading);
      if (Number.isFinite(value)) {
        found.add(value);
      }
    }
  }
  return found;
}

/**
 * The numbers in a short answer that neither the rule's value, its article nor any of its
 * quotes holds.
 *
 * :param headline: The short English answer.
 * :param rule: The rule from rules.json, with quote, extra_quotes and value.
 * :return: The unbacked numbers; empty when every number has a source.
 */
export function unbackedNumbers(headline, rule) {
  const backed = new Set();
  // The article number counts too, as in "listed in section 11".
  for (const text of [rule.quote, rule.article || "", ...(rule.extra_quotes || []).map((extra) => extra.quote)]) {
    for (const value of quoteNumbers(text)) {
      backed.add(value);
    }
  }
  if (typeof rule.value === "number") {
    backed.add(rule.value);
  }
  return englishNumbers(headline).filter((value) => !backed.has(value));
}

/**
 * Check rules.json and headlines.json together.
 *
 * :param data: The parsed rules.json.
 * :param headlines: The parsed headlines.json, {carrierId: {topicId: text}}.
 * :return: A list of problems; empty when the data is consistent.
 */
export function checkData(data, headlines) {
  const problems = [];
  const topics = Object.keys(data.topics);
  for (const carrier of data.carriers) {
    const own = headlines[carrier.id] || {};
    const gapsByTopic = {};
    for (const gap of carrier.gaps_en || []) {
      const topic = gapTopic(gap);
      if (!topic) {
        problems.push(`${carrier.id}: gap note matches no single topic: ${gap}`);
      } else if (gapsByTopic[topic]) {
        problems.push(`${carrier.id}: two gap notes for ${topic}`);
      } else {
        gapsByTopic[topic] = gap;
      }
    }
    if (!data.sources[carrier.source_main]) {
      problems.push(`${carrier.id}: source_main ${carrier.source_main} is not in sources`);
    }
    for (const topic of topics) {
      const rule = carrier.rules[topic];
      if (rule === undefined) {
        problems.push(`${carrier.id}: no entry for topic ${topic}`);
        continue;
      }
      if (rule === null) {
        if (!gapsByTopic[topic]) {
          problems.push(`${carrier.id}: ${topic} is not published but has no gap note`);
        }
        if (own[topic] !== undefined) {
          problems.push(`${carrier.id}: headline given for ${topic}, which is not published`);
        }
        continue;
      }
      if (!rule.quote || !rule.answer_en) {
        problems.push(`${carrier.id}: ${topic} has no quote or answer`);
      }
      if (!data.sources[rule.source] || !data.sources[rule.source].url) {
        problems.push(`${carrier.id}: ${topic} source ${rule.source} has no url`);
      }
      const headline = own[topic];
      if (typeof headline !== "string" || !headline.trim()) {
        problems.push(`${carrier.id}: ${topic} has no headline`);
        continue;
      }
      const unbacked = unbackedNumbers(headline, rule);
      if (unbacked.length) {
        problems.push(`${carrier.id}: ${topic} headline has numbers no quote holds: ${unbacked.join(", ")}`);
      }
    }
    for (const topic of Object.keys(own)) {
      if (!topics.includes(topic)) {
        problems.push(`${carrier.id}: headline for unknown topic ${topic}`);
      }
    }
  }
  for (const id of Object.keys(headlines)) {
    // Keys that start with "_" are notes about the file.
    if (!id.startsWith("_") && !data.carriers.some((carrier) => carrier.id === id)) {
      problems.push(`headlines.json names unknown carrier ${id}`);
    }
  }
  return problems;
}

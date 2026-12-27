// Pure checks on data/rules.json. scripts/build-data.mjs runs them before it writes
// data/rules.js, and the tests run them again, so the page never shows a rule without its
// quote, a gap without its topic, or an answer with a number the document does not have.
// tools/verify.py makes the same number check against the documents themselves.

/**
 * Every number written in English text, as numbers. Thousands commas are dropped, so
 * "100,000" is 100000 and "31.5" stays 31.5.
 *
 * :param text: An English answer.
 * :return: The numbers, in order.
 */
export function englishNumbers(text) {
  return [...String(text).matchAll(/\d+(?:[.,]\d+)*/g)].map((match) => Number(match[0].replace(/,/g, "")));
}

/**
 * Every number a quote can be read as. OCR text writes a zero as the letter O next to a
 * digit, such as "8Ocm", and Serbian writes "31,5", "1,65" and "100.000", so each match
 * gives every reading: comma as decimal point, and dots or commas as thousands separators.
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
 * The numbers in a text that neither the value nor any of the quotes holds.
 *
 * :param text: An English answer.
 * :param quotes: The quotes that back it.
 * :param value: The rule's value, or null.
 * :return: The unbacked numbers; empty when every number has a source.
 */
export function unbackedNumbers(text, quotes, value = null) {
  const backed = new Set();
  for (const quote of quotes) {
    for (const number of quoteNumbers(quote)) {
      backed.add(number);
    }
  }
  if (typeof value === "number") {
    backed.add(value);
  }
  return englishNumbers(text).filter((number) => !backed.has(number));
}

/**
 * Every quote of a published rule, the main one first.
 *
 * :param rule: A rule from rules.json.
 * :return: The quotes.
 */
export function ruleQuotes(rule) {
  return [rule.quote, ...(rule.extra_quotes || []).map((extra) => extra.quote)];
}

/**
 * Check rules.json: every published rule has its quote, short and full answer and a
 * source with a link, and no number in either answer that its quotes do not hold; every
 * topic the terms do not cover has exactly one gap, and every gap names such a topic.
 *
 * :param data: The parsed rules.json.
 * :return: A list of problems; empty when the data is consistent.
 */
export function checkData(data) {
  const problems = [];
  const topics = Object.keys(data.topics);
  for (const carrier of data.carriers) {
    if (!data.sources[carrier.source_main]) {
      problems.push(`${carrier.id}: source_main ${carrier.source_main} is not in sources`);
    }
    const gapTopics = new Map();
    for (const gap of carrier.gaps || []) {
      if (!topics.includes(gap.topic)) {
        problems.push(`${carrier.id}: gap names no topic: ${gap.topic}`);
      } else if (carrier.rules[gap.topic] !== null) {
        problems.push(`${carrier.id}: gap for ${gap.topic}, which has a published rule`);
      } else if (gapTopics.has(gap.topic)) {
        problems.push(`${carrier.id}: two gaps for ${gap.topic}`);
      }
      if (!gap.text_en) {
        problems.push(`${carrier.id}: gap for ${gap.topic} has no text`);
      }
      const unbacked = unbackedNumbers(gap.text_en, gap.quote ? [gap.quote] : []);
      if (unbacked.length) {
        problems.push(`${carrier.id}: gap for ${gap.topic} has numbers no quote holds: ${unbacked.join(", ")}`);
      }
      gapTopics.set(gap.topic, gap);
    }
    for (const topic of topics) {
      const rule = carrier.rules[topic];
      if (rule === undefined) {
        problems.push(`${carrier.id}: no entry for topic ${topic}`);
        continue;
      }
      if (rule === null) {
        if (!gapTopics.has(topic)) {
          problems.push(`${carrier.id}: ${topic} is not published but has no gap`);
        }
        continue;
      }
      if (!rule.quote || !rule.answer_en || !rule.short_en) {
        problems.push(`${carrier.id}: ${topic} has no quote, answer_en or short_en`);
        continue;
      }
      if (!data.sources[rule.source] || !data.sources[rule.source].url) {
        problems.push(`${carrier.id}: ${topic} source ${rule.source} has no url`);
      }
      for (const field of ["answer_en", "short_en"]) {
        const unbacked = unbackedNumbers(rule[field], ruleQuotes(rule), rule.value);
        if (unbacked.length) {
          problems.push(`${carrier.id}: ${topic} ${field} has numbers no quote holds: ${unbacked.join(", ")}`);
        }
      }
    }
  }
  return problems;
}

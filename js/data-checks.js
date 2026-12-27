// Pure checks on data/rules.json. scripts/build-data.mjs runs them before it writes
// data/rules.js, and the tests run them again, so the page never shows a rule without its
// quote, a gap without its topic, or an answer with a number the document does not have.
// tools/verify.py makes the same number check against the documents themselves, and for an
// answer that says the terms give no figure, it searches the whole document for one.
// Quotes are the documents' printed text; checkData also refuses a quote that still holds a
// misreading of the scanned text layer, such as "i1i" for "ili" or a word with letters of both
// alphabets, in either direction.

/** Words that say an answer gives no figure for its topic; such an answer needs not_stated. */
export const NEGATIVE = /\bnot stated\b|\bno (?:general )?number\b|\bset no\b|\bis not given\b|\bnone given\b/i;

/**
 * The quotes that back a rule or a gap, and for a not_stated one also its document's own
 * date line, which backs the date the answer names, such as "(July 2026)".
 *
 * :param data: The parsed rules.json.
 * :param item: A rule or a gap.
 * :param quotes: Its own quotes.
 * :param sourceId: The document it was checked in.
 * :return: The quotes, with the date line added when it applies.
 */
function backingQuotes(data, item, quotes, sourceId) {
  const dateLine = item.not_stated && data.sources[sourceId] ? data.sources[sourceId].doc_date_quote : null;
  return dateLine ? [...quotes, dateLine] : quotes;
}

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
 * Every number a quote can be read as. Serbian writes "31,5", "1,65" and "100.000", so each
 * match gives every reading: comma as decimal point, and dots or commas as thousands separators.
 *
 * :param text: A quote from the document.
 * :return: A set of numbers.
 */
export function quoteNumbers(text) {
  const found = new Set();
  for (const match of String(text).matchAll(/\d+(?:[.,]\d+)*/g)) {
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

const CYRILLIC = /[\u0400-\u04ff]/;
const LATIN = /[a-zčćšžđ]/i;
/** Latin words a Cyrillic document prints: units and sizes such as "20 kg" and "60x50x50 cm". */
const LATIN_IN_CYRILLIC = /^\d*(?:kg|cm|mm|m)$|^\d+(?:x\d+)+(?:cm|mm)?$/;

/**
 * The words of a quote that the scanned text layer misread and the printed page does not
 * have: a word with letters of both alphabets ("следећuм"), a Latin word in a Cyrillic quote
 * or a Cyrillic word in a Latin one ("ро" for "po"), a digit or bracket among letters ("i1i",
 * "i<ao", "I(oja"), a semicolon inside a number ("100;00"), the letter O beside a digit ("8Ocm"), and "iii" for "ili".
 *
 * :param quote: A quote.
 * :return: The misread words; empty for a clean quote.
 */
export function misreadWords(quote) {
  const text = String(quote);
  // Each word without the punctuation around it ("(lomljivom)," is "lomljivom").
  const words = text.split(/\s+/).map((word) => word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ""));
  // The quote's alphabet, from its words other than units and sizes ("до 2 kg" is Cyrillic).
  const letters = words.filter((word) => !LATIN_IN_CYRILLIC.test(word)).join(" ");
  const cyrillic = (letters.match(/[\u0400-\u04ff]/g) || []).length > (letters.match(/[a-zčćšžđ]/gi) || []).length;
  return words.filter((word) => {
    if (!word) {
      return false;
    }
    const mixed = CYRILLIC.test(word) && LATIN.test(word);
    const foreign = cyrillic ? LATIN.test(word) && !LATIN_IN_CYRILLIC.test(word) : CYRILLIC.test(word);
    const digitAmongLetters = /(?![xX])\p{L}\d+(?![xX])\p{L}/u.test(word) || /\d[OoО]|^[OoО]\d/.test(word) || /[<>()]|\d;\d/.test(word);
    return mixed || foreign || digitAmongLetters || word === "iii";
  });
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
  for (const [id, source] of Object.entries(data.sources)) {
    if (source.doc_date_quote && misreadWords(source.doc_date_quote).length) {
      problems.push(`source ${id}: doc_date_quote keeps text-layer misreadings: ${misreadWords(source.doc_date_quote).join(", ")}`);
    }
    for (const fix of source.layer_fixes || []) {
      if (!fix.layer || !fix.print || !fix.where || fix.layer === fix.print) {
        problems.push(`source ${id}: a layer_fixes entry needs layer, print and where, and print must differ from layer`);
      }
    }
  }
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
      if (NEGATIVE.test(gap.text_en || "") && !gap.not_stated) {
        problems.push(`${carrier.id}: gap for ${gap.topic} says the terms give no figure but has no not_stated`);
      }
      for (const extra of gap.extra_quotes || []) {
        if (extra.source && (!data.sources[extra.source] || !data.sources[extra.source].url)) {
          problems.push(`${carrier.id}: gap for ${gap.topic} quote source ${extra.source} has no url`);
        }
      }
      const gapQuotes = [...(gap.quote ? [gap.quote] : []), ...(gap.extra_quotes || []).map((extra) => extra.quote)];
      for (const quote of gapQuotes) {
        if (misreadWords(quote).length) {
          problems.push(`${carrier.id}: gap for ${gap.topic} quote keeps text-layer misreadings: ${misreadWords(quote).join(", ")}`);
        }
      }
      const unbacked = unbackedNumbers(gap.text_en, backingQuotes(data, gap, gapQuotes, carrier.source_main));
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
      for (const extra of rule.extra_quotes || []) {
        if (extra.source && (!data.sources[extra.source] || !data.sources[extra.source].url)) {
          problems.push(`${carrier.id}: ${topic} quote source ${extra.source} has no url`);
        }
      }
      for (const quote of ruleQuotes(rule)) {
        if (misreadWords(quote).length) {
          problems.push(`${carrier.id}: ${topic} quote keeps text-layer misreadings: ${misreadWords(quote).join(", ")}`);
        }
      }
      for (const field of ["answer_en", "short_en"]) {
        if (NEGATIVE.test(rule[field]) && !rule.not_stated) {
          problems.push(`${carrier.id}: ${topic} ${field} says the terms give no figure but has no not_stated`);
        }
        const unbacked = unbackedNumbers(rule[field], backingQuotes(data, rule, ruleQuotes(rule), rule.source), rule.value);
        if (unbacked.length) {
          problems.push(`${carrier.id}: ${topic} ${field} has numbers no quote holds: ${unbacked.join(", ")}`);
        }
      }
    }
  }
  return problems;
}

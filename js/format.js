// Text formatting shared by the page and the assistant's results. No DOM.

/** Readable names of the units in rules.json. */
export const UNIT_LABELS = Object.freeze({
  working_days: "working days",
  days: "days",
  kg: "kg",
  rsd: "RSD",
});

/** Small counts written as words, as in "None of the five carriers". */
const COUNT_WORDS = ["none", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];

/**
 * Format an ISO date such as "2026-12-27" for people and for the model: "Dec 27, 2026".
 *
 * :param iso: A date as YYYY-MM-DD.
 * :return: The date, or the input when it is not a date.
 */
export function humanDate(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso))) {
    return String(iso);
  }
  const date = new Date(`${iso}T12:00:00Z`);
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

/**
 * Write a small count as a word, and a larger one in digits.
 *
 * :param count: A whole number.
 * :return: The count as text.
 */
export function countWord(count) {
  return Number.isInteger(count) && count >= 0 && count < COUNT_WORDS.length ? COUNT_WORDS[count] : String(count);
}

/**
 * Say how a document is dated: its date, the words it prints for a date, or that it has
 * no clear date.
 *
 * :param source: A source from data/rules.js.
 * :return: The text, such as "Avgust 2026." or "No clear date".
 */
export function documentDate(source) {
  if (source.doc_date) {
    return humanDate(source.doc_date);
  }
  if (source.doc_date_quote) {
    return source.doc_date_quote;
  }
  return "No clear date";
}

/**
 * A rule's value with its unit, such as "5 working days" or "31.5 kg".
 *
 * :param value: The number, or null.
 * :param unit: The unit id from rules.json, or null.
 * :return: The text, or null when the rule has no value.
 */
export function valueText(value, unit) {
  if (typeof value !== "number") {
    return null;
  }
  const number = value.toLocaleString("en-US", { maximumFractionDigits: 2 });
  return unit ? `${number} ${UNIT_LABELS[unit] || unit}` : number;
}

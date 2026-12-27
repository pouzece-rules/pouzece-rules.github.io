// The words and input schemas of the read actions, shared by the page's actions
// (site-actions.js) and the reads other agent sites get (bridge/bridge-actions.js), so both
// describe and accept exactly the same thing. No DOM.
import { CARRIERS, TOPICS } from "../data/rules.js";
import { CARRIER_IDS, TOPIC_IDS } from "./catalog.js";

/** The carrier argument. */
export const CARRIER_ARG = Object.freeze({
  type: "string",
  enum: [...CARRIER_IDS],
  description: `Carrier id: ${CARRIERS.map((carrier) => `${carrier.id} (${carrier.shortName})`).join(", ")}.`,
});

/** The topic argument. */
export const TOPIC_ARG = Object.freeze({
  type: "string",
  enum: [...TOPIC_IDS],
  description: `Topic id: ${TOPICS.map((topic) => `${topic.id} (${topic.label})`).join(", ")}.`,
});

/** get_carrier_rules: a carrier, a topic, both or neither. */
export const RULES_INPUT = Object.freeze({
  type: "object",
  additionalProperties: false,
  properties: { carrierId: CARRIER_ARG, topic: TOPIC_ARG },
});

/** compare_topic: one topic. */
export const COMPARE_INPUT = Object.freeze({
  type: "object",
  additionalProperties: false,
  required: ["topic"],
  properties: { topic: TOPIC_ARG },
});

/** show_rule_on_page: one carrier and one topic. */
export const SHOW_INPUT = Object.freeze({
  type: "object",
  additionalProperties: false,
  required: ["carrierId", "topic"],
  properties: { carrierId: CARRIER_ARG, topic: TOPIC_ARG },
});

/** What get_carrier_rules returns, as both the page and the bridge give it. */
export const RULES_DESCRIPTION = "Read the carriers' published general terms for cash-on-delivery parcels. Give a carrierId, a topic or both: each rule comes with a short answer, a summary, the exact Serbian wording, its article, and the document's link and date. A topic the terms do not cover has published false, notPublished saying what is missing and, where the terms say something related, its quote. With neither, it returns every carrier and topic with short answers only. Changes nothing. Call it before answering about any carrier's rule.";

/** What compare_topic returns, as both the page and the bridge give it. */
export const COMPARE_DESCRIPTION = "Compare one topic across every carrier: each carrier's rule with its wording and document, the carriers grouped by the same short answer, and the carriers that do not publish it. Changes nothing. Use it when the visitor asks how carriers differ or agree on one topic.";

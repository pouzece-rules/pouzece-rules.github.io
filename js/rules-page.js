// The page object: one instance per page load, shared by the page's own controls (app.js)
// and by the assistant's actions (site-actions.js), so both show the same rule the same way.
// Operations never move focus; app.js does that for the visitor's own clicks.
import { CARRIERS, SNAPSHOT, TOPICS } from "../data/rules.js";
import {
  CARRIER_IDS, TOPIC_IDS, QUOTE_NOTE, carrierById, compareTopic, describeSource,
  getCarrierRules, ruleCell, topicById,
} from "./catalog.js";
import { countWord, humanDate } from "./format.js";

/**
 * Create an element with a class and text, without parsing HTML.
 *
 * :param tag: Tag name.
 * :param className: Class names, or "".
 * :param text: Text content, or undefined.
 * :return: The element.
 */
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) {
    node.className = className;
  }
  if (text !== undefined) {
    node.textContent = text;
  }
  return node;
}

/**
 * Create a link that opens in a new tab.
 *
 * :param href: The URL.
 * :param text: The link text.
 * :param className: Class names, or "".
 * :return: The link.
 */
function link(href, text, className = "") {
  const node = el("a", className, text);
  node.href = href;
  node.target = "_blank";
  node.rel = "noopener";
  return node;
}

/**
 * The rules page: the carrier by topic matrix, the one-topic view for narrow screens and
 * the sources, rendered into index.html.
 */
export class RulesPage {
  constructor() {
    // The rule the page shows open, as {carrierId, topic}, or null.
    this.shown = null;
    // The topic the narrow-screen view shows.
    this.topic = TOPIC_IDS[0];
    // Elements the page changes again, by "carrierId/topic" or by topic.
    this.cellButtons = new Map();
    this.detailRows = new Map();
    this.detailBoxes = new Map();
    this.cards = new Map();
  }

  /** Ids of the carriers, for action schemas. */
  carrierIds() {
    return [...CARRIER_IDS];
  }

  /** Ids of the topics, for action schemas. */
  topicIds() {
    return [...TOPIC_IDS];
  }

  /**
   * Read rules, as get_carrier_rules returns them, with the rule the page shows open.
   * Changes nothing.
   *
   * :param args: {carrierId?, topic?}.
   * :return: The result of catalog.getCarrierRules, plus shownOnPage.
   */
  rules(args = {}) {
    const result = getCarrierRules(args);
    return result.ok ? { ...result, shownOnPage: this.shownOnPage() } : result;
  }

  /**
   * Compare one topic across every carrier. Changes nothing.
   *
   * :param args: {topic}.
   * :return: The result of catalog.compareTopic.
   */
  compare(args = {}) {
    return compareTopic(args);
  }

  /**
   * The rule the page shows open, as plain JSON.
   *
   * :return: {carrierId, carrier, topic, topicLabel}, or null.
   */
  shownOnPage() {
    if (!this.shown) {
      return null;
    }
    return {
      carrierId: this.shown.carrierId,
      carrier: carrierById(this.shown.carrierId).shortName,
      topic: this.shown.topic,
      topicLabel: topicById(this.shown.topic).label,
    };
  }

  /**
   * The read-only check behind showing a rule.
   *
   * :param args: {carrierId, topic}.
   * :return: {ok: true} or {ok: false, reason, field}.
   */
  checkShow(args) {
    if (!carrierById(args.carrierId)) {
      return { ok: false, field: "carrierId", reason: `There is no carrier ${args.carrierId}. The carriers are ${CARRIER_IDS.join(", ")}.` };
    }
    if (!topicById(args.topic)) {
      return { ok: false, field: "topic", reason: `There is no topic ${args.topic}. The topics are ${TOPIC_IDS.join(", ")}.` };
    }
    return { ok: true };
  }

  /**
   * Open one rule on the page: its cell in the matrix and its card in the one-topic view,
   * replacing the rule shown before.
   *
   * :param args: {carrierId, topic}.
   * :return: {ok: true, shownOnPage, rule} or {ok: false, reason, field}.
   */
  showRule(args) {
    const check = this.checkShow(args);
    if (!check.ok) {
      return check;
    }
    this.closeShown();
    this.shown = { carrierId: args.carrierId, topic: args.topic };
    this.openCell(args.carrierId, args.topic);
    this.showTopic(args.topic);
    return { ok: true, shownOnPage: this.shownOnPage(), rule: ruleCell(args.carrierId, args.topic) };
  }

  /**
   * Close the rule the page shows open, if any.
   */
  hideRule() {
    this.closeShown();
    this.shown = null;
    this.renderCards();
  }

  /**
   * Show one topic in the narrow-screen view.
   *
   * :param topic: A topic id.
   * :return: True when the topic exists.
   */
  showTopic(topic) {
    if (!topicById(topic)) {
      return false;
    }
    this.topic = topic;
    const select = document.getElementById("topic-select");
    if (select) {
      select.value = topic;
    }
    this.renderCards();
    return true;
  }

  /**
   * The element that shows the open rule, for the page's own scrolling: the detail row in
   * the matrix, or the card in the one-topic view, whichever the screen shows.
   *
   * :return: The elements, matrix first.
   */
  shownElements() {
    if (!this.shown) {
      return [];
    }
    const found = [this.detailRows.get(this.shown.topic), this.cards.get(this.shown.carrierId)];
    return found.filter(Boolean);
  }

  /**
   * Bring the open rule into view: the detail row on a wide screen, the card on a narrow
   * one. Only the element the screen shows has a layout box. Moves no focus.
   *
   * :param block: Where the element lands: "nearest" after the visitor's own click, so the
   *   page moves as little as possible, or "center" when the assistant opens it.
   * :return: True when it scrolled.
   */
  reveal(block = "nearest") {
    for (const node of this.shownElements()) {
      if (typeof node.scrollIntoView === "function" && typeof node.getClientRects === "function" && node.getClientRects().length) {
        const still = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
        node.scrollIntoView({ block, behavior: still ? "auto" : "smooth" });
        return true;
      }
    }
    return false;
  }

  // ---- Rendering. The operations above call these; focus moves stay in app.js. ----

  /** Close the open cell in the matrix, without changing this.shown. */
  closeShown() {
    if (!this.shown) {
      return;
    }
    const button = this.cellButtons.get(`${this.shown.carrierId}/${this.shown.topic}`);
    if (button) {
      button.setAttribute("aria-expanded", "false");
      button.className = button.className.replace(" is-open", "");
    }
    const row = this.detailRows.get(this.shown.topic);
    if (row) {
      row.hidden = true;
    }
    const box = this.detailBoxes.get(this.shown.topic);
    if (box) {
      box.replaceChildren();
    }
  }

  /**
   * Open one cell's rule in the detail row under its topic.
   *
   * :param carrierId: A carrier id.
   * :param topic: A topic id.
   */
  openCell(carrierId, topic) {
    const button = this.cellButtons.get(`${carrierId}/${topic}`);
    if (button) {
      button.setAttribute("aria-expanded", "true");
      button.className = `${button.className} is-open`;
    }
    const box = this.detailBoxes.get(topic);
    if (box) {
      const cell = ruleCell(carrierId, topic);
      const head = el("div", "detail-head");
      head.append(el("p", "detail-title", `${cell.carrier}: ${cell.topicLabel}`));
      const close = el("button", "icon-button detail-close");
      close.type = "button";
      close.dataset.close = topic;
      close.setAttribute("aria-label", "Close this rule");
      head.append(close);
      const parts = this.ruleParts(cell);
      const main = el("div", "detail-main");
      main.append(...parts.main);
      const wording = el("div", "detail-wording");
      if (parts.wording.length) {
        wording.append(el("p", "rule-label", parts.label), ...parts.wording);
      }
      box.replaceChildren(head, main, wording);
    }
    const row = this.detailRows.get(topic);
    if (row) {
      row.hidden = false;
    }
  }

  /**
   * The parts of one rule, shared by the matrix's detail row and the one-topic cards:
   * the short answer and the summary, then the exact wording and the document.
   *
   * :param cell: A cell from catalog.ruleCell.
   * :return: {main, wording, label}: two lists of nodes and the heading of the wording.
   *   For a topic the terms do not cover, the wording is what they say instead, if
   *   anything, and is empty otherwise.
   */
  ruleParts(cell) {
    const main = [el("p", cell.published ? "rule-short" : "rule-short rule-short--gap", cell.short)];
    if (!cell.published) {
      main.push(el("p", "rule-answer", cell.notPublished));
      if (!cell.quote) {
        const checked = el("p", "rule-checked");
        checked.append(el("span", "", "Checked in "), link(cell.source.url, cell.source.title, "doc-link"));
        main.push(checked);
        return { main, wording: [], label: "" };
      }
      return { main, wording: this.groupedWording(cell, { quote: cell.quote, article: null }), label: "What the terms say instead" };
    }
    main.push(el("p", "rule-answer", cell.answer));
    return { main, wording: this.groupedWording(cell, { quote: cell.quote, article: cell.article }), label: "Exact wording" };
  }

  /**
   * Each document's quotes, then that document: the cell's own document first, then any
   * other one a quote names, such as the universal-service terms behind Pošta's ordinary
   * COD parcel.
   *
   * :param cell: A cell from catalog.ruleCell.
   * :param first: {quote, article} of the cell's own main quote.
   * :return: The nodes, in order.
   */
  groupedWording(cell, first) {
    const groups = new Map([[cell.source.id, { source: cell.source, quotes: [first] }]]);
    for (const extra of cell.extraQuotes || []) {
      const source = extra.source || cell.source;
      if (!groups.has(source.id)) {
        groups.set(source.id, { source, quotes: [] });
      }
      groups.get(source.id).quotes.push(extra);
    }
    const wording = [];
    for (const group of groups.values()) {
      wording.push(...group.quotes.map((item) => this.quoteFigure(item.quote, item.article)), this.sourceMeta(group.source));
    }
    return wording;
  }

  /**
   * One quote, marked as Serbian, with its article when it has one.
   *
   * :param quote: The quote.
   * :param article: The article, or null.
   * :return: The figure.
   */
  quoteFigure(quote, article) {
    const figure = el("figure", "quote");
    const block = el("blockquote", "", quote);
    block.setAttribute("lang", "sr");
    figure.append(block);
    if (article) {
      figure.append(el("figcaption", "", article));
    }
    return figure;
  }

  /**
   * One rule as a card body: the short answer and summary, with the exact wording and
   * the document behind "Exact wording".
   *
   * :param cell: A cell from catalog.ruleCell.
   * :param open: True to show the exact wording at once.
   * :return: The nodes, in order.
   */
  ruleCardBody(cell, open) {
    const parts = this.ruleParts(cell);
    if (!parts.wording.length) {
      return parts.main;
    }
    const details = el("details", "rule-more");
    details.open = open;
    details.append(el("summary", "", parts.label), ...parts.wording);
    return [...parts.main, details];
  }

  /**
   * The document a rule comes from: its link and the date it prints.
   *
   * :param source: A source from catalog.describeSource.
   * :return: The element.
   */
  sourceMeta(source) {
    const list = el("dl", "doc-meta");
    const add = (label, value) => {
      const row = el("div", "");
      const dd = el("dd", "");
      if (typeof value === "string") {
        dd.textContent = value;
      } else {
        dd.append(value);
      }
      row.append(el("dt", "", label), dd);
      list.append(row);
    };
    // The publisher and the retrieval date are the same for every rule of a carrier, so
    // they stay in the sources table.
    add("Document", link(source.url, source.title, "doc-link"));
    add("Date as printed", source.documentDate);
    return list;
  }

  /** Render the matrix: one row per topic, one column per carrier. */
  renderMatrix() {
    const head = document.getElementById("matrix-head");
    const body = document.getElementById("matrix-body");
    if (!head || !body) {
      return;
    }
    const headRow = el("tr", "");
    const corner = el("th", "", "Topic");
    corner.setAttribute("scope", "col");
    headRow.append(corner);
    for (const carrier of CARRIERS) {
      const th = el("th", "", carrier.shortName);
      th.setAttribute("scope", "col");
      headRow.append(th);
    }
    head.replaceChildren(headRow);
    const rows = [];
    for (const topic of TOPICS) {
      const row = el("tr", "topic-row");
      const th = el("th", "topic-cell");
      th.setAttribute("scope", "row");
      th.append(el("span", "topic-label", topic.label), el("span", "topic-question", topic.question));
      row.append(th);
      for (const carrier of CARRIERS) {
        const cell = ruleCell(carrier.id, topic.id);
        const td = el("td", "");
        const button = el("button", cell.published ? "cell" : "cell cell--gap");
        button.type = "button";
        button.dataset.carrier = carrier.id;
        button.dataset.topic = topic.id;
        button.setAttribute("aria-expanded", "false");
        button.setAttribute("aria-controls", `detail-${topic.id}`);
        button.setAttribute("aria-label", `${carrier.shortName}, ${topic.label}: ${cell.short}`);
        // A cell has room for "Not published"; the detail row gives the full sentence.
        button.append(el("span", "cell-text", cell.published ? cell.short : "Not published"));
        td.append(button);
        row.append(td);
        this.cellButtons.set(`${carrier.id}/${topic.id}`, button);
      }
      const detailRow = el("tr", "detail-row");
      detailRow.hidden = true;
      const detailCell = el("td", "");
      detailCell.setAttribute("colspan", String(CARRIERS.length + 1));
      const box = el("div", "detail");
      box.id = `detail-${topic.id}`;
      box.setAttribute("role", "region");
      box.setAttribute("aria-label", `${topic.label}, selected carrier`);
      detailCell.append(box);
      detailRow.append(detailCell);
      this.detailRows.set(topic.id, detailRow);
      this.detailBoxes.set(topic.id, box);
      rows.push(row, detailRow);
    }
    body.replaceChildren(...rows);
  }

  /** Fill the topic picker of the one-topic view. */
  renderTopicPicker() {
    const select = document.getElementById("topic-select");
    if (!select) {
      return;
    }
    const options = TOPICS.map((topic) => {
      const option = el("option", "", topic.label);
      option.value = topic.id;
      return option;
    });
    select.replaceChildren(...options);
    select.value = this.topic;
  }

  /** Render the cards of the one-topic view for this.topic. */
  renderCards() {
    const list = document.getElementById("topic-cards");
    const question = document.getElementById("topic-question");
    if (!list) {
      return;
    }
    const topic = topicById(this.topic);
    if (question) {
      question.textContent = topic.question;
    }
    this.cards.clear();
    const items = [];
    for (const carrier of CARRIERS) {
      const cell = ruleCell(carrier.id, topic.id);
      const shown = this.shown && this.shown.carrierId === carrier.id && this.shown.topic === topic.id;
      const item = el("li", shown ? "rule-card is-shown" : "rule-card");
      // The card of the rule shown on the page opens its exact wording.
      item.append(el("h3", "rule-card-name", carrier.shortName), ...this.ruleCardBody(cell, Boolean(shown)));
      this.cards.set(carrier.id, item);
      items.push(item);
    }
    list.replaceChildren(...items);
  }

  /** Render the hero's finding: how many carriers publish a payout deadline. */
  renderFinding() {
    const node = document.getElementById("finding");
    if (!node) {
      return;
    }
    const missing = CARRIERS.filter((carrier) => carrier.rules.cod_payout_deadline === null).length;
    const total = CARRIERS.length;
    const count = missing === total ? `None of the ${countWord(total)} carriers publishes` : `${countWord(total - missing)} of the ${countWord(total)} carriers publish`;
    node.textContent = `${count[0].toUpperCase()}${count.slice(1)} a deadline for paying out the cash it collects on delivery.`;
  }

  /** Render the sources table: each carrier's documents. */
  renderSources() {
    const body = document.getElementById("sources-rows");
    if (body) {
      const rows = [];
      for (const carrier of CARRIERS) {
        const ids = new Set([carrier.sourceMain]);
        for (const rule of Object.values(carrier.rules)) {
          if (rule) {
            ids.add(rule.source);
          }
        }
        // Then every other document a rule or a gap quotes.
        for (const item of [...Object.values(carrier.rules), ...Object.values(carrier.gaps || {})]) {
          for (const extra of (item && item.extra_quotes) || []) {
            if (extra.source) {
              ids.add(extra.source);
            }
          }
        }
        for (const id of ids) {
          const source = describeSource(id);
          const row = el("tr", "");
          const docCell = el("td", "");
          docCell.append(link(source.url, source.title, "doc-link"));
          row.append(el("td", "", carrier.shortName), docCell, el("td", "", source.publisher), el("td", "", source.documentDate));
          rows.push(row);
        }
      }
      body.replaceChildren(...rows);
    }
    const asOf = document.getElementById("sources-asof");
    if (asOf) {
      asOf.textContent = humanDate(SNAPSHOT.retrieved);
    }
    const register = document.getElementById("sources-register");
    if (register) {
      register.href = SNAPSHOT.registry;
    }
    const note = document.getElementById("sources-quotes");
    if (note) {
      note.textContent = QUOTE_NOTE;
    }
  }

  /** First render of the whole page. */
  renderAll() {
    this.renderFinding();
    this.renderMatrix();
    this.renderTopicPicker();
    this.renderCards();
    this.renderSources();
  }
}

/** The single page object, as the assistant's actions and site.js expect. */
export class App {
  static page = new RulesPage();
}

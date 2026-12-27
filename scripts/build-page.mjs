// Puts the rendered rules into index.html: the hero's finding, the matrix, the one-topic
// view, and the sources. The page script draws the same elements again in the browser, so
// the page arrives complete, reads without JavaScript, and nothing moves while it loads.
// Each rendered part sits between <!--build:<id>--> and <!--/build:<id>--> in its element.
// Usage: node scripts/build-page.mjs [--check]   (--check fails if index.html is stale)
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { MiniDocument, MiniElement } from "./mini-dom.mjs";

/** The elements js/rules-page.js renders into, with their tag where it matters. */
export const PARTS = Object.freeze({
  "finding": "p",
  "matrix-head": "thead",
  "matrix-body": "tbody",
  "topic-select": "select",
  "topic-question": "p",
  "topic-cards": "ul",
  "sources-rows": "tbody",
  "sources-asof": "span",
  "sources-quotes": "p",
});

/**
 * Render the page with js/rules-page.js into a minimal document.
 *
 * :return: Each part's HTML, by element id.
 */
export async function renderParts() {
  const doc = new MiniDocument();
  for (const [id, tag] of Object.entries(PARTS)) {
    const element = new MiniElement(tag);
    element.id = id;
    doc.elements.set(id, element);
  }
  globalThis.document = doc;
  const { RulesPage } = await import("../js/rules-page.js");
  new RulesPage().renderAll();
  const html = {};
  for (const id of Object.keys(PARTS)) {
    html[id] = doc.getElementById(id).innerHTML();
  }
  return html;
}

/**
 * Put each rendered part between its markers in the page.
 *
 * :param page: The text of index.html.
 * :param parts: Each part's HTML, by element id.
 * :return: The new text of index.html.
 * :raises Error: When a part's markers are missing.
 */
export function inject(page, parts) {
  let out = page;
  for (const [id, html] of Object.entries(parts)) {
    const pattern = new RegExp(`(<!--build:${id}-->)[\\s\\S]*?(<!--/build:${id}-->)`);
    if (!pattern.test(out)) {
      throw new Error(`index.html has no <!--build:${id}--> ... <!--/build:${id}--> markers.`);
    }
    out = out.replace(pattern, (match, open, close) => `${open}${html}${close}`);
  }
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const path = fileURLToPath(new URL("../index.html", import.meta.url));
  const page = readFileSync(path, "utf8");
  const next = inject(page, await renderParts());
  if (process.argv.includes("--check") && next !== page) {
    console.error("index.html is stale: run node scripts/build-page.mjs.");
    process.exit(1);
  }
  writeFileSync(path, next);
  console.log(`index.html: rendered ${Object.keys(PARTS).length} parts`);
}

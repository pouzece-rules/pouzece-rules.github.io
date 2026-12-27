// Shared setup for the tests that need the page: a DOM stand-in built from index.html, the
// page script loaded as the browser loads it, and helpers to read what the page rendered.
// Each test file runs in its own process, so each gets its own page.
import { readFile } from "node:fs/promises";
import { StubDocument } from "./stub_document.mjs";
import { StubElement } from "./stub_element.mjs";
import { StubOption } from "./stub_option.mjs";

/** The page's address in these tests. site.js gives its own dialog only to this origin. */
export const BASE = "http://localhost:8080";

// Page scripts touch the DOM when they load, so give them a stand-in first. It knows the
// ids in index.html, so a mistyped id fails instead of passing silently.
globalThis.document = StubDocument.fromHtml(await readFile(new URL("../index.html", import.meta.url), "utf8"), `${BASE}/`);
globalThis.Option = StubOption;
// index.html loads js/app.js, which draws the page and wires its controls.
await import("../js/app.js");
const { App } = await import("../js/rules-page.js");
const { registerActions } = await import("../site-actions.js");
// site.js boots the runtime only in a browser. Here it gives the dialog's words.
const { AssistantMount } = await import("../site.js");

export { App, AssistantMount, StubElement, registerActions };

/**
 * Every element under a node, depth first, the node included.
 *
 * :param node: A StubElement.
 * :return: The elements.
 */
export function descendants(node) {
  const found = [node];
  for (const child of node.children || []) {
    if (child instanceof StubElement) {
      found.push(...descendants(child));
    }
  }
  return found;
}

/**
 * The text and the links under a node, as the visitor would read them.
 *
 * :param node: A StubElement.
 * :return: {texts, hrefs, tags}.
 */
export function readNode(node) {
  const all = descendants(node);
  return {
    texts: all.map((element) => element.textContent).filter(Boolean),
    hrefs: all.filter((element) => element.tag === "a").map((element) => element.href),
    tags: all.map((element) => element.tag),
    elements: all,
  };
}

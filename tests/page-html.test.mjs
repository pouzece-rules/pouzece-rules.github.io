// Checks that index.html carries the rules as the page script renders them, so the page
// reads without JavaScript and nothing moves when the script draws them again.
// Run: node --test "tests/*.test.mjs"
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PARTS, inject, renderParts } from "../scripts/build-page.mjs";

const PAGE = await readFile(new URL("../index.html", import.meta.url), "utf8");
const RULES = JSON.parse(await readFile(new URL("../data/rules.json", import.meta.url), "utf8"));

test("index.html is up to date with the rendered rules", async () => {
  const parts = await renderParts();
  assert.deepEqual(Object.keys(parts), Object.keys(PARTS));
  assert.equal(inject(PAGE, parts), PAGE, "index.html is stale: run node scripts/build-page.mjs.");
});

test("the HTML itself names every document and every carrier's gap, before any script runs", () => {
  for (const carrier of RULES.carriers) {
    const url = RULES.sources[carrier.source_main].url.replace(/&/g, "&amp;");
    assert.ok(PAGE.includes(`href="${url}"`), `index.html has no link to ${url}.`);
  }
  const gaps = RULES.carriers.reduce((sum, carrier) => sum + Object.values(carrier.rules).filter((rule) => rule === null).length, 0);
  assert.equal(PAGE.split('class="cell cell--gap"').length - 1, gaps);
  assert.ok(PAGE.includes("None of the five carriers publishes a deadline for paying out the cash it collects on delivery."));
});

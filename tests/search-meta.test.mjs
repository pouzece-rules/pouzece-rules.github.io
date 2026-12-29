// Checks the page's search and share metadata: one canonical address, the share image,
// robots.txt pointing at the sitemap, and the dates in the JSON-LD and the sitemap
// following the data snapshot, so a new snapshot cannot leave them stale.
// Run: node --test "tests/*.test.mjs"
import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import test from "node:test";

const SITE = "https://pouzece-rules.github.io/";
const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");
const PAGE = await read("index.html");
const RULES = JSON.parse(await read("data/rules.json"));

function jsonLd() {
  const blocks = [...PAGE.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  assert.equal(blocks.length, 1, "index.html needs exactly one JSON-LD block.");
  return JSON.parse(blocks[0][1]);
}

test("the page has one canonical address and the share image", async () => {
  assert.equal(PAGE.split('rel="canonical"').length - 1, 1);
  assert.ok(PAGE.includes(`<link rel="canonical" href="${SITE}">`));
  assert.ok(PAGE.includes(`<meta property="og:url" content="${SITE}">`));
  assert.ok(PAGE.includes(`<meta property="og:image" content="${SITE}og.png">`));
  assert.ok(!/name="robots"[^>]*noindex/.test(PAGE), "the page must stay indexable.");
  const png = await readFile(new URL("../og.png", import.meta.url));
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630]);
  assert.ok((await stat(new URL("../og.png", import.meta.url))).size < 300 * 1024);
});

test("the JSON-LD describes the site and the dataset as of the data snapshot", () => {
  const graph = jsonLd()["@graph"];
  const dataset = graph.find((node) => node["@type"] === "Dataset");
  assert.ok(graph.some((node) => node["@type"] === "WebSite" && node.url === SITE));
  assert.equal(dataset.url, SITE);
  assert.equal(dataset.dateModified, RULES.snapshot_retrieved, "Dataset dateModified must equal rules.json snapshot_retrieved.");
  assert.equal(dataset.isBasedOn, RULES.registry);
  assert.equal(dataset.distribution[0].contentUrl, `${SITE}data/rules.json`);
  assert.ok(!("license" in dataset), "no data license is declared in the JSON-LD.");
});

test("robots.txt allows everything and names the sitemap; the sitemap follows the snapshot", async () => {
  const robots = await read("robots.txt");
  assert.match(robots, /^User-agent: \*\nAllow: \/\n/);
  assert.ok(robots.includes(`Sitemap: ${SITE}sitemap.xml`));
  const sitemap = await read("sitemap.xml");
  assert.ok(sitemap.includes(`<loc>${SITE}</loc><lastmod>${RULES.snapshot_retrieved}</lastmod>`), "sitemap lastmod must equal rules.json snapshot_retrieved.");
});

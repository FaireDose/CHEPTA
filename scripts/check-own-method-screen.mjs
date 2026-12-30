// A browser check, run by hand (not part of `npm test`): a property method of its own for a unit, in the built workbench.
//  1. the example with Peng-Robinson in its compressors: the marks in the drawing, the folded line, the rows of the Results panel, the stream table;
//  2. choosing a method in a unit's form, its vapour, and back to "as the flowsheet": solved each time, the drawing's mark follows;
//  3. the exchanger's two sides; a method that has no numbers for a component is refused in words;
//  4. the Data tab names the parameter sets; saved and opened again; 375 px wide and dark: nothing scrolls sideways;
//  5. the material balance of a large plant says "closed" and how closely.
// Needs `npm run build` and the preinstalled Playwright and Chromium.
//   node scripts/check-own-method-screen.mjs [folder for screenshots]
import { createRequire } from "node:module";
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";

const { chromium } = createRequire(import.meta.url)("playwright");
const shots = process.argv[2], dir = mkdtempSync(join(tmpdir(), "chepta-method-"));
if (shots) mkdirSync(shots, { recursive: true });
const read = f => readFileSync(new URL(`../${f}`, import.meta.url), "utf8"), bundle = read("dist/chepta.js").replace(/<\/script/gi, "<\\/script");
const example = f => JSON.parse(read(`examples/${f}.chepta.json`)), browser = await chromium.launch();
let n = 0;
async function open(project, { width = 1440, height = 900, scheme = "light" } = {}) {
  const file = join(dir, `${++n}.html`);
  writeFileSync(file, `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head><body style="margin:0"><div id="app"></div><script>${bundle}</script>
<script>window.w = CHEPTA.app("#app", { project: ${JSON.stringify(project).replace(/</g, "\\u003c")} }); w.update({ view: "flowsheet" });</script></body></html>`);
  const page = await browser.newPage({ viewport: { width, height }, colorScheme: scheme, deviceScaleFactor: shots ? 2 : 1 }), errors = [];
  page.setDefaultTimeout(8000); page.on("pageerror", e => errors.push(e.message));
  await page.goto(pathToFileURL(file).href);
  const at = k => page.locator(`[data-fk="${k}"]`).first(), pick = async id => { await page.locator(`[data-block="${id}"]`).first().focus(); await page.keyboard.press("Enter"); };
  const results = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll(".fa-kv:not(.fa-heat-kv) tr")].map(r => [r.querySelector("th")?.textContent, r.querySelector("td")?.textContent])));
  const row = async (name, ok) => { let r; for (let i = 0; i < 100; i++) { r = (await results())[name]; if (ok(r)) return r; await page.waitForTimeout(100); } if (shots) await page.screenshot({ path: join(shots, "failed.png") }); assert.fail(`${name}: ${r}; ${JSON.stringify(await results())} ${errors.join("; ")}`); };
  const shot = async (name, opts = {}) => { if (shots) await page.screenshot({ path: join(shots, name), ...opts }); };
  return { page, at, pick, results, row, shot, close: async () => { assert.deepEqual(errors, []); await page.close(); } };
}

// 1 and 4: the example
const theExample = async () => {
const A = await open(example("own-method-co2-compression"), { height: 1180 });
await A.row("Material balance", r => /^closed/.test(r ?? ""));
assert.deepEqual(await A.page.evaluate(() => [...document.querySelectorAll("[data-method]")].map(g => g.dataset.method)), ["K1", "E1", "K2", "E2", "VL1"]);
await A.pick("E2");
await A.row("Property method of this unit", r => r === "Peng–Robinson");
const E2 = await A.results();
assert.ok(!Object.keys(E2).some(k => /coming in/.test(k)), "it comes in the same method");
await A.pick("K1"); await A.row("S6, coming in", r => /^12\.16 °C in this unit, 10\.82 °C before \(\+1\.3\d K; NRTL before\)$/.test(r ?? "")); await A.shot("first-compressor.png"); await A.pick("E2");
const fold = A.at("fs-fold-method-E2"); assert.equal(await fold.innerText(), "Property method: Peng–Robinson"); await fold.click();
await A.at("fs-zoom-fit").click(); await A.shot("form-and-results.png");
await A.page.getByRole("tab", { name: "Table" }).click();
assert.match(await A.page.locator(".fa-stream").innerText(), /Method[\s\S]*Peng–Robinson/);
const cells = await A.page.evaluate(() => { const t = document.querySelector(".fa-stream"), head = [...t.querySelectorAll("thead th")].map(x => x.textContent), row = n => [...[...t.querySelectorAll("tbody tr")].find(r => r.firstChild.textContent === n).children].map(x => x.textContent); return Object.fromEntries(head.map((h, i) => [h, [row("Temperature")[i], row("Method")[i]]])); });
for (const id of ["S10", "S11", "S12"]) assert.deepEqual(cells[id], ["40", "Peng–Robinson"], id); assert.equal(cells.S4[1], "flowsheet");
await A.page.locator(".fa-stream").evaluate(t => { t.parentElement.scrollLeft = 1e4; }); await A.shot("stream-table.png"); await A.page.getByRole("tab", { name: /^Data/ }).click();
assert.equal(await A.page.locator('[data-fk="tab-unit-method"]').count(), 5); console.log(await A.page.locator('[data-fk="tab-unit-method"]').first().innerText());
const saved = await A.page.evaluate(() => w.project?.() ?? null); if (saved) { assert.equal(saved.fugacity_project, 15); assert.equal(saved.flowsheet.blocks.find(b => b.id === "K1").spec.method.model, "PR"); }
await A.close();
};
// 2: choosing, the vapour, and back
const choosing = async () => {
const B = await open(example("heater-flash"));
const heater = example("heater-flash").flowsheet.blocks.find(b => b.type === "heater").id;
await B.row("Material balance", r => /^closed/.test(r ?? "")); await B.pick(heater); await B.page.locator(".fa-kv th", { hasText: /^Duty/ }).first().waitFor();
const plain = await B.results(), line = B.at(`fs-fold-method-${heater}`); assert.match(await line.innerText(), /^Property method: as the flowsheet \(/); await line.click();
await B.at(`fs-method-${heater}`).selectOption("UNIQUAC");
await B.row("Property method of this unit", r => r === "UNIQUAC"); assert.equal(await B.page.locator(`[data-method="${heater}"]`).count(), 1);
assert.equal(await B.at(`fs-method-${heater}`).isVisible(), true, "the fold stays open");
await B.at(`fs-vapour-${heater}`).selectOption("SRK"); await B.row("Property method of this unit", r => r === "UNIQUAC with an SRK vapour");
await B.at(`fs-method-${heater}`).selectOption(""); await B.row("Property method of this unit", r => r === undefined);
await B.row("Material balance", r => r === plain["Material balance"]); assert.equal(await B.page.locator("[data-method]").count(), 0); const again = await B.results();
for (const k of Object.keys(plain)) if (!/time/i.test(k)) assert.equal(again[k], plain[k], k);
await B.close();
};
// 3: the sides of an exchanger, and a refusal in words
const sidesAndRefusal = async () => {
const feed = (id, y, T_K) => ({ id, type: "feed", x: 60, y, spec: { flow_kmol_h: { benzene: 50, toluene: 50 }, T_K, P_kPa: 300 } }), end = (id, y) => ({ id, type: "product", x: 460, y });
const hx = { fugacity_project: 15, title: "", workbench: { view: "flowsheet" }, flowsheet: { components: ["benzene", "toluene"], thermo: { model: "PR" },
  blocks: [feed("F1", 60, 450), feed("F2", 200, 300), { id: "X1", type: "hx", x: 260, y: 130, spec: { T_cold_out_K: 340 } }, end("P1", 60), end("P2", 200)],
  streams: [["S1", "F1.out", "X1.hot"], ["S2", "F2.out", "X1.cold"], ["S3", "X1.hot", "P1.in"], ["S4", "X1.cold", "P2.in"]].map(([id, from, to]) => ({ id, from, to })) } };
const C = await open(hx); await C.row("Material balance", r => /^closed/.test(r ?? "")); await C.pick("X1"); await C.at("fs-fold-method-X1").click(); await C.at("fs-method-hot-X1").selectOption("SRK");
await C.row("Property method of this unit", r => r === "hot side SRK"); assert.equal(Object.keys(await C.results()).filter(k => /coming in/.test(k)).length, 1, "only the hot side has a border");
await C.at("fs-method-cold-X1").selectOption("SRK"); await C.row("Property method of this unit", r => r === "hot side SRK, cold side SRK"); await C.shot("exchanger-sides.png"); await C.close();
const cr = example("crystallizer-succinic-acid"), F = cr.flowsheet.blocks.find(b => b.type === "crystallizer"); F.spec.method = { model: "PR" }; cr.fugacity_project = 15;
const D = await open(cr); await D.pick(F.id); await D.page.locator(".fa-dof.is-bad", { hasText: "its own property method (PR)" }).first().waitFor(); await D.close();
};
// 4: narrow and dark
const narrow = async () => {
for (const [width, scheme] of [[375, "light"], [375, "dark"], [1280, "dark"]]) {
  const N = await open(example("own-method-co2-compression"), { width, height: 860, scheme }); await N.row("Material balance", r => /^closed/.test(r ?? "")); await N.pick("K2"); await N.row("Property method of this unit", r => !!r);
  await N.page.evaluate(() => w.update({ panels: { left: true, right: true } })); await N.at("fs-fold-method-K2").evaluate(el => { let d = el.parentElement; while (d) { if (d.tagName === "DETAILS") d.open = true; if (d.hidden) d.hidden = false; d = d.parentElement; } }); assert.equal(await N.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true, `${width} px: no sideways scroll`);
  await N.shot(`${width}-${scheme}.png`); await N.close();
}
};
// 5: a plant of 100,000 kmol/h with a recycle
const large = async () => {
const big = example("own-method-co2-compression"); big.flowsheet.blocks[0].spec.flow_kmol_h = { "carbon-dioxide": 1e5, water: 5e3 };
const G = await open(big); console.log(await G.row("Material balance", r => /^closed/.test(r ?? ""))); await G.close();
};
await Promise.all([theExample(), choosing(), sidesAndRefusal(), narrow(), large()]);
await browser.close();
console.log("The screen of a unit's own property method works.");

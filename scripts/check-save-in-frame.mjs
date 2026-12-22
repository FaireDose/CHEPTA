// A browser check, run by hand (not part of `npm test`): every file button of the built workbench, clicked
//  1. inside <iframe sandbox="allow-scripts"> (no allow-downloads, as a Claude artifact) with a stub of Claude's
//     download function: each file must reach the stub with its name and data;
//  2. in a normal page without the stub: the browser's own download must happen, as before.
// Needs `npm run build` and the preinstalled Playwright and Chromium.
//   node scripts/check-save-in-frame.mjs [folder for screenshots]
import { createRequire } from "node:module";
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { pure, checkProject } from "../dist/chepta.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");
const shots = process.argv[2];
if (shots) mkdirSync(shots, { recursive: true });
const dir = mkdtempSync(join(tmpdir(), "chepta-save-"));
const read = f => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");

const project = JSON.parse(read("examples/flowsheet-recycle.chepta.json"));
const src = { name: "check: a copy of ethanol's records" };
const vp = JSON.parse(read("src/data/components.json")).components.ethanol.vapourPressure;
const ethanol = pure("ethanol");
const userData = { components: { "user:my-solvent": { name: "My solvent", MW: ethanol.MW, source: src,
  vapourPressure: { equation: "DIPPR101", coefficients: { A: vp.A, B: vp.B, C: vp.C, D: vp.D, E: vp.E }, units: "Pa", Tmin_K: vp.Tmin_K, Tmax_K: vp.Tmax_K, source: src },
  properties: Object.fromEntries(["liquidHeatCapacity", "heatOfVaporization", "idealGasHeatCapacity"].map(k => [k, { ...ethanol.record(k), source: src }])) } } };
const reactions = [{ id: "R1", name: "Esterification", stoichiometry: { "acetic-acid": -1, ethanol: -1, "ethyl-acetate": 1, water: 1 } }];

const stub = `window.__saves = []; window.claude = { use: async name => name !== "downloads" ? null : { save: async ({ filename, data }) => {
  window.__saves.push({ filename, bytes: Array.from(new Uint8Array(await data.arrayBuffer())) }); return { status: "saved" }; } } };`;
const page = stubbed => `<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0">
<script>${stubbed ? stub : "window.__picked = [];"}</script><div id="app"></div>
<script>${read("dist/chepta.js").replace(/<\/script/gi, "<\\/script")}</script>
<script>window.w = CHEPTA.app("#app", { project: ${JSON.stringify(project)}, autosave: false });</script></body></html>`;
writeFileSync(join(dir, "stubbed.html"), page(true));
writeFileSync(join(dir, "plain.html"), page(false));
writeFileSync(join(dir, "framed.html"), `<!doctype html><meta charset="utf-8"><body style="margin:0"><iframe id="f" sandbox="allow-scripts" src="stubbed.html" style="border:0;width:100vw;height:100vh"></iframe></body>`);

const wait = ms => new Promise(r => setTimeout(r, ms));

/** Every file button: how to get there, and the names its file may have. */
async function buttons(f, click) {
  const update = async patch => { await f.evaluate(p => window.w.update(p), patch); await wait(700); };
  const press = async fk => { await f.locator(`[data-fk="${fk}"]`).first().dispatchEvent("click", undefined, { timeout: 60000 }); await wait(300); };
  const b = (fk, name) => click(fk, name, () => press(fk));

  await b("fs-xlsx", /^flowsheet\.xlsx$|\.xlsx$/);
  await b("fs-xlsx-concept", /concept model\.xlsx$/);
  await b("fs-csv", /^chepta-flowsheet-streams\.csv$/);

  await update({ view: "txy", components: ["ethanol", "water"], model: "NRTL" });
  await b("diagram-svg", /\.svg$/);
  await b("diagram-png", /\.png$/);
  await b("diagram-csv", /\.csv$/);
  await b("diagram-xlsx", /\.xlsx$/);

  await update({ view: "flash" });
  await b("csv-save", /^chepta-flash-.*\.csv$/);

  await update({ view: "steam", chart: { kind: "PH" } });
  await f.locator('[data-fk="pt-a"]').first().evaluate(e => { e.value = "200"; });
  await f.locator('[data-fk="pt-b"]').first().evaluate(e => { e.value = "1000"; });
  await press("pt-add");
  await b("pt-csv", /^chepta-points-.*\.csv$/);
  const line = await f.locator('[data-fk^="ln-save-"]').first().getAttribute("data-fk");
  await b(line, /\.csv$/);

  await update({ view: "column" });
  await press("col-example");
  await f.locator('[data-fk$="-svg"]').first().waitFor({ state: "attached", timeout: 120000 });
  const svg = await f.locator('[data-fk$="-svg"]').first().getAttribute("data-fk");
  await b(svg, /\.svg$/);
  await b(svg.replace(/svg$/, "png"), /\.png$/);

  await update({ view: "flowsheet", flowsheet: { components: ["ethanol", "water", "acetic-acid", "ethyl-acetate"], thermo: { model: "NRTL", vapour: "ideal" }, blocks: [], streams: [], reactions } });
  await f.getByRole("button", { name: /Reactions/ }).first().dispatchEvent("click");
  await b("fs-rx-export", / - reactions\.json$/);

  await update({ userData });
  await update({ utility: "mydata" });
  await b("mydata-save-file", /\.chepta-data\.json$/);
  const draft = f.locator('[data-fk^="mydata-draft-"]').first();
  const key = (await draft.getAttribute("data-fk")).slice("mydata-draft-".length);
  await draft.dispatchEvent("click"); await wait(300);
  await b(`mydata-draft-save-${key}`, /\.package\.json$/);

  await update({ utility: "aichat" });
  await b("ai-open-ollama", /^chepta-workbench\.html$/);

  await update({ userData: null, flowsheet: project.flowsheet, utility: "project" });
  await b("proj-save", /\.chepta\.json$/);
}

function checkFile(filename, bytes) {
  assert.ok(bytes.length > 50, `${filename}: not empty`);
  if (filename.endsWith(".xlsx")) assert.deepEqual([...bytes.subarray(0, 4)], [0x50, 0x4b, 3, 4], `${filename}: a zip`);
  if (filename.endsWith(".png")) assert.deepEqual([...bytes.subarray(1, 4)], [0x50, 0x4e, 0x47], `${filename}: a PNG`);
  if (filename.endsWith(".csv")) assert.deepEqual([...bytes.subarray(0, 3)], [0xef, 0xbb, 0xbf], `${filename}: byte-order mark`);
  if (filename.endsWith(".chepta.json")) assert.deepEqual(checkProject(JSON.parse(bytes.toString("utf8"))).problems, [], `${filename}: loads again`);
}

const browser = await chromium.launch();
const errors = [];

// 1. sandboxed frame with Claude's stub
{
  const p = await browser.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 });
  p.on("pageerror", e => errors.push(e.message));
  await p.goto(`file://${dir}/framed.html`);
  const f = await (await p.$("#f")).contentFrame();
  await f.waitForFunction(() => window.w);
  await wait(1000);
  await buttons(f, async (fk, name, press) => {
    const before = await f.evaluate(() => window.__saves.length);
    await press();
    await f.waitForFunction(n => window.__saves.length > n, before, { timeout: 15000 });
    const got = await f.evaluate(n => window.__saves[n], before);
    assert.match(got.filename, name, fk);
    checkFile(got.filename, Buffer.from(got.bytes));
    const said = await f.evaluate(() => document.body.innerText.includes("If nothing was downloaded"));
    assert.equal(said, false, `${fk}: the text for a normal page`);
    console.log(`frame  ok  ${fk.padEnd(34)} ${got.filename} (${got.bytes.length} bytes)`);
  });
  if (shots) {
    for (const [w, h] of [[1280, 900], [380, 800]]) {
      await p.setViewportSize({ width: w, height: h });
      await f.evaluate(() => window.w.update({ view: "flowsheet", utility: "project" })); await wait(1200);
      await f.locator('[data-fk="proj-save"]').first().dispatchEvent("click"); await wait(500);
      await f.locator('[data-fk="proj-save"]').first().scrollIntoViewIfNeeded();
      await p.screenshot({ path: join(shots, `file-panel-${w}.png`) });
      await f.evaluate(() => window.w.update({ utility: null })); await wait(800);
      await f.locator('[data-fk="tab-table"]').first().dispatchEvent("click"); await wait(800);
      await f.locator('[data-fk="fs-csv"]').first().dispatchEvent("click"); await wait(500);
      await f.locator('[data-fk="fs-csv"]').first().scrollIntoViewIfNeeded();
      await p.screenshot({ path: join(shots, `stream-table-${w}.png`) });
    }
  }
  await p.close();
}

// 2. a normal page: the browser's download, and the Save dialog for the project where the browser has one
for (const picker of [false, true]) {
  const p = await browser.newPage({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  p.on("pageerror", e => errors.push(e.message));
  await p.addInitScript(on => {
    window.__picked = [];
    window.showSaveFilePicker = on ? async o => ({ name: o.suggestedName, createWritable: async () => ({ write: async t => window.__picked.push(t), close: async () => {} }) }) : undefined;
  }, picker);
  await p.goto(`file://${dir}/plain.html`);
  await p.waitForFunction(() => window.w);
  await wait(1000);
  await buttons(p, async (fk, name, press) => {
    if (picker && fk !== "proj-save") return;   // only the project uses the dialog
    if (picker) {
      await press();
      const texts = await p.evaluate(() => window.__picked);
      assert.equal(texts.length, 1, "the Save dialog got the project");
      assert.deepEqual(checkProject(JSON.parse(texts[0])).problems, []);
      console.log(`page   ok  ${fk.padEnd(34)} through the browser's Save dialog`);
      return;
    }
    const [download] = await Promise.all([p.waitForEvent("download", { timeout: 30000 }), press()]);
    assert.match(download.suggestedFilename(), name, fk);
    checkFile(download.suggestedFilename(), readFileSync(await download.path()));
    console.log(`page   ok  ${fk.padEnd(34)} ${download.suggestedFilename()}`);
  });
  await p.close();
}
await browser.close();
assert.deepEqual(errors, []);
console.log("All file buttons saved.");

// A browser check, run by hand (not part of `npm test`): columns with salts, acids and caustic in the built workbench (proposal 0035, step E9).
//  1. the example of an HCl scrubber: the gas taken out, the pH of every stage, and the ions when they are asked for;
//  2. the example of an ammonia stripper: ammonia driven out, what became of the caustic;
//  3. a distillation of nitric acid: no shortcut, no second liquid to choose;  4. 375 px wide, light and dark: nothing scrolls sideways.
// Needs `npm run build` and the preinstalled Playwright and Chromium.
//   node scripts/check-ion-columns-screen.mjs [folder for screenshots]
import { createRequire } from "node:module";
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";

const { chromium } = createRequire(import.meta.url)("playwright");
const shots = process.argv[2], dir = mkdtempSync(join(tmpdir(), "chepta-ion-columns-"));
if (shots) mkdirSync(shots, { recursive: true });
const read = f => readFileSync(new URL(`../${f}`, import.meta.url), "utf8"), bundle = read("dist/chepta.js").replace(/<\/script/gi, "<\\/script");
const example = f => JSON.parse(read(`examples/${f}.chepta.json`)), browser = await chromium.launch();
let n = 0;
async function open(project, { width = 1280, height = 1000, scheme = "light" } = {}) {
  const file = join(dir, `${++n}.html`);
  writeFileSync(file, `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head><body style="margin:0"><div id="app"></div><script>${bundle}</script>
<script>window.w = CHEPTA.app("#app", { project: ${JSON.stringify(project).replace(/</g, "\\u003c")} }); w.update({ view: "flowsheet" });</script></body></html>`);
  const page = await browser.newPage({ viewport: { width, height }, colorScheme: scheme, deviceScaleFactor: shots ? 2 : 1 }), errors = [];
  page.setDefaultTimeout(6000); page.on("pageerror", e => errors.push(e.message));
  await page.goto(pathToFileURL(file).href);
  const at = k => page.locator(`[data-fk="${k}"]`).first(), pick = async id => { await page.locator(`[data-block="${id}"]`).first().focus(); await page.keyboard.press("Enter"); };
  const results = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll(".fa-kv:not(.fa-heat-kv) tr")].map(r => [r.querySelector("th")?.textContent, r.querySelector("td")?.textContent])));
  const row = async (name, ok) => { let r; for (let i = 0; i < 150; i++) { r = (await results())[name]; if (ok(r)) return r; await page.waitForTimeout(100); } assert.fail(`${name}: ${r}; ${JSON.stringify(await results())}`); };
  const shot = async (name, el) => { if (shots) await (el ?? page).screenshot({ path: join(shots, name) }); };
  return { page, at, pick, results, row, shot, close: async () => { assert.deepEqual(errors, []); await page.close(); } };
}
const wide = p => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

const HNO3 = spec => ({ ...example("ammonia-stripper"), title: "Nitric acid", flowsheet: { components: ["water", "nitric-acid"], thermo: { model: "ENRTL" }, blocks: [
  { id: "F1", type: "feed", x: 60, y: 200, spec: { flow_kmol_h: { water: 70, "nitric-acid": 10 }, T_K: 350, P_kPa: 101.325 } }, { id: "C1", type: "column", x: 260, y: 200, spec }, { id: "P1", type: "product", x: 460, y: 80 }, { id: "P2", type: "product", x: 460, y: 320 }],
  streams: [["S1", "F1.out", "C1.in"], ["S2", "C1.distillate", "P1.in"], ["S3", "C1.bottoms", "P2.in"]].map(([id, from, to]) => ({ id, from, to })) } });

const table = async P => { await P.page.getByRole("tab", { name: "Table" }).click(); await P.at("fs-column-table").waitFor(); };
const scrubber = async () => {
  const A = await open(example("hcl-gas-scrubber"), { height: 1100 });
  await A.pick("ABS"); await A.row("Hydrogen chloride taken out of the gas", r => /^99\.98/.test(r ?? ""));
  await table(A); const t = A.at("fs-column-gas"); await t.waitFor(); assert.match(await t.innerText(), /ppm/); assert.match(await A.at("fs-column-table").innerText(), /pH/);
  await A.shot("scrubber-1280-light.png");
  await A.page.getByRole("button", { name: "Show pH and ions" }).first().click(); await A.page.locator('[data-fk="fs-column-table"] th', { hasText: "Cl⁻, mol/kg" }).waitFor({ timeout: 20000 });
  await A.at("fs-column-table").scrollIntoViewIfNeeded(); await A.shot("scrubber-ions-1280-light.png", A.at("fs-column-table")); await A.close();
};
const stripper = async () => {
  const B = await open(example("ammonia-stripper"), { scheme: "dark", height: 1100 }); await B.pick("STRIP"); await B.row("Ammonia driven out", r => /^99\.2/.test(r ?? "")); await B.row("Caustic not used", r => /^9\.09/.test(r ?? ""));
  await table(B); assert.match(await B.at("fs-column-base").innerText(), /OH⁻ \(caustic not used\)/); await B.shot("stripper-1280-dark.png"); await B.close();
};
const distillation = async () => {
  const C = await open(HNO3({})); await C.pick("C1"); await C.at("fs-crig-C1").waitFor(); await C.shot("no-shortcut-1280-light.png"); await C.at("fs-crig-C1").click();
  await C.page.getByText("Rigorous column (stage by stage)").waitFor(); const form = await C.page.locator(".fa-in-sec").allInnerTexts();
  assert.ok(!/Liquids on the stages|second liquid goes|Shortcut/.test(form.join()), "nothing to choose that does not work with ions"); await C.close();
  const D = await open(HNO3({ mode: "rigorous", stages: 12, feed_stage: 7, reflux_ratio: 1, distillate_kmol_h: 45 })); await D.pick("C1"); await D.row("Bottom", r => /119/.test(r ?? "")); await D.shot("nitric-acid-1280-light.png"); await D.close();
};
const narrow = async () => {
  for (const scheme of ["light", "dark"]) {
    const N = await open(example("ammonia-stripper"), { width: 375, height: 1400, scheme }); await N.pick("STRIP"); await N.row("Ammonia driven out", r => !!r); assert.ok(await wide(N.page) <= 0, "nothing scrolls sideways");
    await table(N); await N.at("fs-column-table").scrollIntoViewIfNeeded(); await N.shot(`stripper-375-${scheme}.png`); await N.close();
  }
};
await Promise.all([scrubber(), stripper(), distillation(), narrow()]);
await browser.close();
console.log("columns with ions on the screen: all checks passed");

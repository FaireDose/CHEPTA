// A browser check, run by hand (not part of `npm test`): the two ion models in the built workbench (proposal 0035, step E11): the example with strong HCl, the list of ion
// models, a switch to Pitzer (which refuses the strong acid) and back; dark, and 375 px wide. Needs `npm run build` and the preinstalled Playwright and Chromium.
//   node scripts/check-ion-models-screen.mjs [folder for screenshots]
import { createRequire } from "node:module";
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";

const { chromium } = createRequire(import.meta.url)("playwright");
const shots = process.argv[2], dir = mkdtempSync(join(tmpdir(), "chepta-ions-")), read = f => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
if (shots) mkdirSync(shots, { recursive: true });
const bundle = read("dist/chepta.js").replace(/<\/script/gi, "<\\/script"), project = read("examples/hydrogen-chloride-from-acid.chepta.json").replace(/</g, "\\u003c"), browser = await chromium.launch();
for (const [name, width, height, scheme] of [["wide-light", 1280, 1000, "light"], ["wide-dark", 1280, 1000, "dark"], ["phone-light", 375, 900, "light"], ["phone-dark", 375, 900, "dark"]]) {
  const file = join(dir, `${name}.html`);
  writeFileSync(file, `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head><body style="margin:0"><div id="app"></div><script>${bundle}</script><script>window.w = CHEPTA.app("#app", { project: ${project} }); w.update({ view: "flowsheet" });</script></body></html>`);
  const page = await browser.newPage({ viewport: { width, height }, colorScheme: scheme, deviceScaleFactor: shots ? 2 : 1 }), errors = [];
  page.setDefaultTimeout(10000); page.on("pageerror", e => errors.push(e.message)); await page.goto(pathToFileURL(file).href);
  await page.getByText(/closed/).first().waitFor({ state: "attached" });
  const shot = async (n, o = {}) => { if (shots) await page.screenshot({ path: join(shots, `${name}-${n}.png`), ...o }); };
  await shot("solved", { fullPage: name.startsWith("phone") });
  const openMethod = () => page.locator('[data-fk="fn-method"]').first().click();
  await openMethod();
  const list = page.locator('select[data-fk$="-model"]').first(); await list.waitFor();
  assert.deepEqual(await list.locator("option").evaluateAll(o => o.map(x => x.value)), ["PITZER", "ENRTL"]); assert.equal(await list.inputValue(), "ENRTL");
  await list.scrollIntoViewIfNeeded(); await shot("method");
  await list.selectOption("PITZER"); await page.getByText(/heat only|not calculated|did not|refused/i).first().waitFor({ state: "attached" });
  if (!(await page.locator('select[data-fk$="-model"]').count())) await openMethod();
  await page.locator('select[data-fk$="-model"]').first().selectOption("ENRTL"); await page.getByText(/closed/).first().waitFor({ state: "attached" });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${name}: no sideways scroll`); assert.deepEqual(errors, []); await page.close();
  console.log(name, "ok");
}
await browser.close();

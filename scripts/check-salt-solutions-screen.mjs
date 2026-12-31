// A browser check, run by hand (not part of `npm test`): density and viscosity of salt solutions in the built workbench (decision 2026-12-31-04): 50 % caustic through a pump
// and a pipe, then into brine; the stream table, a stream, the pump and the pipe; light and dark, 1280 and 375 px. Needs `npm run build` and the preinstalled Playwright.
//   node scripts/check-salt-solutions-screen.mjs [folder for screenshots]
import { createRequire } from "node:module";
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";

const { chromium } = createRequire(import.meta.url)("playwright");
const shots = process.argv[2], dir = mkdtempSync(join(tmpdir(), "chepta-salt-")), read = f => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
if (shots) mkdirSync(shots, { recursive: true });
const project = JSON.parse(read("examples/strong-acid-caustic-neutralisation.chepta.json"));
const B = (id, type, spec, x, y) => ({ id, type, spec, x, y }), S = (id, from, to) => ({ id, from, to });
project.title = "50 % caustic through a pump and a pipe into brine"; delete project.results;
project.flowsheet = { ...project.flowsheet, components: ["water", "NaOH", "NaCl"], thermo: { model: "ENRTL" }, reactions: undefined, designSpecs: undefined, layout: undefined,
  blocks: [B("CAUSTIC", "feed", { flow_kg_h: { water: 5000, NaOH: 5000 }, T_K: 298.15, P_kPa: 101.325 }, 40, 60), B("P1", "pump", { P_kPa: 400 }, 180, 60), B("LINE", "pipe", { length_m: 100, diameter_m: 0.05, roughness_m: 5e-5 }, 320, 60),
    B("BRINE", "feed", { flow_kg_h: { water: 24000, NaCl: 6000 }, T_K: 298.15, P_kPa: 300 }, 320, 220), B("M1", "mixer", {}, 480, 130), B("OUT", "product", {}, 620, 130)],
  streams: [S("S1", "CAUSTIC.out", "P1.in"), S("S2", "P1.out", "LINE.in"), S("S3", "LINE.out", "M1.in"), S("S4", "BRINE.out", "M1.in"), S("S5", "M1.out", "OUT.in")] };
const bundle = read("dist/chepta.js").replace(/<\/script/gi, "<\\/script"), text = JSON.stringify(project).replace(/</g, "\\u003c"), browser = await chromium.launch();
for (const [name, width, height, scheme] of [["wide-light", 1280, 1000, "light"], ["wide-dark", 1280, 1000, "dark"], ["phone-light", 375, 900, "light"], ["phone-dark", 375, 900, "dark"]]) {
  const file = join(dir, `${name}.html`);
  writeFileSync(file, `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head><body style="margin:0"><div id="app"></div><script>${bundle}</script><script>window.w = CHEPTA.app("#app", { project: ${text} }); w.update({ view: "flowsheet" });</script></body></html>`);
  const page = await browser.newPage({ viewport: { width, height }, colorScheme: scheme, deviceScaleFactor: shots ? 2 : 1 }), errors = [];
  page.setDefaultTimeout(10000); page.on("pageerror", e => errors.push(e.message)); await page.goto(pathToFileURL(file).href);
  await page.getByText(/closed/).first().waitFor({ state: "attached" });
  const shot = async n => { if (shots) await page.screenshot({ path: join(shots, `${name}-${n}.png`) }); };
  const says = async words => { for (const w of words) await page.getByText(w).first().waitFor({ state: "attached" }); };
  await page.locator('[data-block="P1"]').first().focus(); await page.keyboard.press("Enter"); await says(["Density of the solution"]); await shot("pump");
  await page.locator('[data-stream="S5"]').first().focus(); await page.keyboard.press("Enter"); await says(["Density of the liquid", "Viscosity of the liquid", "Heat conductivity of the liquid"]); await shot("stream");
  await page.getByRole("tab", { name: "Table" }).click(); const row = page.getByText("Viscosity of the liquid").first(); await row.waitFor({ state: "attached" }); await row.scrollIntoViewIfNeeded(); await shot("table");
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${name}: no sideways scroll`); assert.deepEqual(errors, []); await page.close();
  console.log(name, "ok");
}
await browser.close();

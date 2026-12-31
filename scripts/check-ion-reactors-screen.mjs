// A browser check, run by hand (not part of `npm test`): reactors with salts, acids and caustic in the built workbench (proposal 0035, step E7).
//  1. the example of a saponification in a tank and a tube: pH, density and heat in the results, the pH along the tube, the target;
//  2. the reaction page: a reaction in water with its ions; a neutralisation typed by the user is answered with "happens by itself";
//  3. a neutralisation tank: a CSTR without a reaction;  4. 375 px wide and dark: nothing scrolls sideways.
// Needs `npm run build` and the preinstalled Playwright and Chromium.
//   node scripts/check-ion-reactors-screen.mjs [folder for screenshots]
import { createRequire } from "node:module";
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";

const { chromium } = createRequire(import.meta.url)("playwright");
const shots = process.argv[2], dir = mkdtempSync(join(tmpdir(), "chepta-ions-"));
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

const tankAndTube = async () => {
  const A = await open(example("saponification-tank-tube"));
  await A.pick("R1"); await A.row("pH", r => /^12\.1/.test(r ?? "")); await A.row("Density of the solution", r => /kg\/m³/.test(r ?? "")); await A.row("Heat of the slow reactions (− released)", r => /kW/.test(r ?? ""));
  await A.shot("tank-1280-light.png");
  await A.pick("R2"); await A.row("Conversion of Sodium hydroxide", r => !!r);
  await A.page.getByRole("tab", { name: "Table" }).click();
  const pH = A.page.locator('[data-fk$="-pH"]').first(); await pH.click(); await A.page.locator('[data-fk$="-pH"][aria-pressed="true"]').first().waitFor(); await A.shot("tube-ph-1280-light.png");
  await A.at("fs-go-reactions-R2").click(); await A.at("fs-rx-net-SAP").waitFor(); assert.match(await A.at("fs-rx-net-SAP").innerText(), /OH-/);
  assert.equal(await A.at("fs-rx-phase-SAP").count() + await A.page.locator('[data-fk^="fs-rx-phase-SAP"]').count() > 0, true);
  await A.at("fs-rx-self-SAP").scrollIntoViewIfNeeded(); await A.shot("reaction-1280-light.png"); await A.close();
};
const typedNeutralisation = async () => {
  const p = example("saponification-tank-tube"); p.flowsheet.reactions.push({ id: "N", name: "Neutralisation", phase: "aqueous", stoichiometry: { "hydrogen-chloride": -1, "sodium-hydroxide": -1, water: 1, "Na+": 1, "Cl-": 1 } });
  const B = await open(p, { scheme: "dark" }); await B.pick("R1"); await B.at("fs-go-reactions-R1").click(); const bad = B.at("fs-rx-bad-N"); await bad.waitFor(); assert.match(await bad.innerText(), /happens by itself/i); await bad.scrollIntoViewIfNeeded(); await B.shot("neutralisation-typed-1280-dark.png"); await B.close();
};
const tank = async () => {
  const p = example("neutralisation-ph-co2-glauber"), t = p.flowsheet.blocks.find(b => b.id === "T1");
  const q = { ...p, title: "Neutralisation tank", flowsheet: { components: ["water", "HCl", "NaOH"], thermo: { model: "PITZER" }, blocks: [
    { id: "F1", type: "feed", x: 40, y: 60, spec: { flow_kmol_h: { water: 55, HCl: 0.5 }, T_K: 298.15, P_kPa: 101.325 } }, { id: "F2", type: "feed", x: 40, y: 200, spec: { flow_kmol_h: { water: 55, NaOH: 0.4 }, T_K: 298.15, P_kPa: 101.325 } },
    { ...t, x: 260, y: 130, type: "cstr", spec: { reactions: [], V_m3: 2, duty_kW: 0 } }, { id: "P1", type: "product", x: 480, y: 130 }],
  streams: [["S1", "F1.out", "T1.in"], ["S2", "F2.out", "T1.in"], ["S3", "T1.out", "P1.in"]].map(([id, from, to]) => ({ id, from, to })), designSpecs: [{ id: "DS1", vary: { block: "F2", key: "flow_kmol_h", component: "NaOH", min: 0, max: 1 }, target: { stream: "S3", quantity: "pH", value: 7 } }] } };
  const C = await open(q); await C.pick("T1"); await C.row("pH", r => /^(7|7\.0|6\.99|7\.00)/.test(r ?? "")); assert.match(await C.at("fs-rx-self-T1").innerText(), /happen by themselves/); await C.shot("neutralisation-tank-1280-light.png"); await C.close();
};
const narrow = async () => {
  for (const scheme of ["light", "dark"]) {
    const N = await open(example("saponification-tank-tube"), { width: 375, height: 860, scheme }); await N.pick("R1"); await N.row("pH", r => !!r); assert.ok(await wide(N.page) <= 0, "nothing scrolls sideways");
    await N.page.locator(".fa-kv th", { hasText: /^pH$/ }).first().scrollIntoViewIfNeeded(); await N.shot(`results-375-${scheme}.png`);
    await N.page.getByRole("button", { name: "Inputs", exact: true }).click(); await N.at("fs-go-reactions-R1").click(); if (!await N.at("fs-rx-self-SAP").isVisible()) await N.page.getByRole("button", { name: "Inputs", exact: true }).click(); await N.at("fs-rx-self-SAP").scrollIntoViewIfNeeded(); assert.ok(await wide(N.page) <= 0, "nothing scrolls sideways"); await N.shot(`reaction-375-${scheme}.png`); await N.close();
  }
};
const parts = { tankAndTube, typedNeutralisation, tank, narrow };
const done = await Promise.allSettled(Object.entries(parts).map(async ([k, f]) => { await f(); console.log(`${k}: ok`); }));
await browser.close();
done.forEach((d, i) => { if (d.status === "rejected") { console.error(Object.keys(parts)[i], d.reason.message.slice(0, 700)); process.exitCode = 1; } });

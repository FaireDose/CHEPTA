/**
 * The calculated tubes of an exchanger on the screen, in Chromium (proposal 0031, step B2; run by hand after npm run build): the example, the form from
 * nothing to a result, rating, the Heat exchanger workspace, narrow and dark. Usage: node scripts/check-exchanger-tubes-screen.mjs [--shots DIR]
 */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, writeFileSync, readFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
const { chromium } = createRequire(import.meta.url)("playwright");
const root = fileURLToPath(new URL("../", import.meta.url)), dir = mkdtempSync(join(tmpdir(), "chepta-tubes-")), k = process.argv.indexOf("--shots"), shots = k > 0 ? process.argv[k + 1] : null;
if (shots) mkdirSync(shots, { recursive: true });
const example = () => JSON.parse(readFileSync(join(root, "examples/exchanger-tubes-ethanol.chepta.json"), "utf8"));
const browser = await chromium.launch();
let n = 0;
async function open(project, { width = 1440, height = 1000, scheme = "light", view = "flowsheet" } = {}) {
  const file = join(dir, `${++n}.html`);
  writeFileSync(file, `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head><body style="margin:0"><div id="app"></div><script src="${pathToFileURL(join(root, "dist/chepta.js")).href}"></script>
<script>window.w = CHEPTA.app("#app", { ${project ? `project: ${JSON.stringify(project).replace(/</g, "\\u003c")}` : ""} }); w.update({ view: "${view}" });</script></body></html>`);
  const page = await browser.newPage({ viewport: { width, height }, colorScheme: scheme, deviceScaleFactor: shots ? 2 : 1 }), errors = [];
  page.setDefaultTimeout(15000); page.on("pageerror", e => errors.push(e.message));
  await page.goto(pathToFileURL(file).href);
  const at = key => page.locator(`[data-fk="${key}"]`).first(), pick = async id => { await page.locator(`[data-block="${id}"]`).first().focus(); await page.keyboard.press("Enter"); };
  const results = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll(".fa-kv:not(.fa-heat-kv) tr")].map(r => [r.querySelector("th")?.textContent, r.querySelector("td")?.textContent])));
  const row = async (name, ok, s = 20) => { let r; for (let i = 0; i < 10 * s; i++) { r = (await results())[name]; if (ok(r)) return r; await page.waitForTimeout(100); } await page.screenshot({ path: join(shots ?? dir, "failed.png") }); assert.fail(`${name}: ${r}; ${JSON.stringify(await results())} ${errors.join("; ")}`); };
  const fill = async (key, v) => { await at(key).fill(String(v)); await at(key).press("Tab"); };
  const shot = async (name, opts = {}) => { if (shots) await page.screenshot({ path: join(shots, name), ...opts }); };
  const wide = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  return { page, at, pick, results, row, fill, shot, wide, close: async () => { assert.deepEqual(errors, []); await page.close(); } };
}

// 1: the example, both exchangers, then rated
const theExample = async () => {
  const A = await open(example(), { height: 1250 });
  await A.pick("E1");
  await A.row("Tubes", r => /^168 of 6\.7\d m \(length found\)$/.test(r ?? ""));
  const R = await A.results();
  assert.match(R["Held back most by"], /^shell side, 38 %$/); assert.match(R["Pressure drop in the tubes"], /^36\.\d kPa$/);
  await A.at("fs-zoom-fit").click(); await A.shot("1-exchanger.png");
  await A.at("fs-rate-E1").click();
  await A.row("Area (given)", r => /m²/.test(r ?? ""));
  assert.equal(await A.at("fs-field-E1-hx-t-length").inputValue(), "6.7538");
  const saved = await A.page.evaluate(() => w.project?.() ?? null); if (saved) { assert.equal(saved.fugacity_project, 15); assert.ok(saved.flowsheet.blocks.find(b => b.id === "E1").spec.design); }
  await A.close();
};
// 2: from an example without sizing: every field, the message of what is missing, dark
const theForm = async () => {
  const p = example(); const e2 = p.flowsheet.blocks.find(b => b.id === "E2"), e1 = p.flowsheet.blocks.find(b => b.id === "E1");
  delete e2.spec.sizing; delete e1.spec.U; e1.spec.arrangement = "counterflow"; delete e1.spec.shells; e1.spec.dP_cold_kPa = 30;
  const B = await open(p, { scheme: "dark", height: 1300 });
  await B.pick("E2"); await B.row("Duty (Q-E2)", r => !!r);
  await B.at("fs-E2-sz-kind").selectOption("steam").catch(async () => { await B.page.locator('[data-fk="E2-sz-kind"]').selectOption("steam"); });
  await B.page.locator('[data-fk="E2-sz-usrc"]').selectOption("tubes");
  await B.page.waitForTimeout(1500); await B.shot("missing.png");
  await B.page.waitForFunction(() => /number of tubes in one pass/.test(document.body.textContent));
  await B.fill("fs-field-E2-sz-t-n", 28);
  await B.page.waitForFunction(() => /coefficient of the shell side/.test(document.body.innerText));
  await B.fill("fs-field-E2-sz-t-shell", 8000);
  await B.fill("fs-field-E2-sz-t-passes", 4);
  await B.row("Tubes", r => /^112 of /.test(r ?? ""));
  await B.at("fs-zoom-fit").click(); await B.shot("2-steam-heater-dark.png");
  await B.close();
};
// 3: the Heat exchanger workspace: design, rating back to the same duty, and the other mode
const theWorkspace = async () => {
  const C = await open(null, { view: "hx", height: 1300 });
  await C.page.evaluate(() => w.update({ inputs: { hx: ["ethanol", "water"] }, hx: { process: { flow: 1000, T_K: 303.15, P_kPa: 400, T_out_K: 343.15 } } }));
  await C.at("step-unit").click();
  await C.page.getByRole("button", { name: "Tubes", exact: true }).click();
  await C.fill("field-hx-t-n", 28); await C.fill("field-hx-t-shell", 8000); await C.fill("field-hx-t-passes", 4);
  await C.row("Tubes", r => /^112 of /.test(r ?? ""));
  const duty = (await C.results()).Duty; await C.shot("workspace.png");
  await C.page.getByRole("button", { name: "Rating", exact: true }).click();
  await C.row("Effectiveness", r => !!r);
  const big = await C.page.locator(".fug-big").first().innerText(); assert.ok(Math.abs(parseFloat(big) / parseFloat(duty) - 1) < 2e-4, `${big} and ${duty}`);
  await C.page.getByRole("button", { name: "Process exchanger", exact: true }).click(); await C.page.waitForTimeout(500);
  await C.close();
};
// 4: a phone
const phone = async () => {
  const D = await open(example(), { width: 375, height: 1600, scheme: "light" });
  await D.pick("E1"); await D.row("Tubes", r => /^168 of/.test(r ?? ""));
  assert.ok(await D.wide() <= 0, `sideways ${await D.wide()} px`);
  await D.page.locator(".fa-tubes-box").scrollIntoViewIfNeeded(); await D.shot("3-phone.png");
  if (shots) await D.page.locator(".fa-tubes-box").screenshot({ path: join(shots, "phone-tables.png") });
  await D.close();
};
const only = process.argv.includes("--only") ? process.argv[process.argv.indexOf("--only") + 1] : null, all = { theExample, theForm, theWorkspace, phone };
const done = await Promise.allSettled(Object.entries(all).filter(([name]) => !only || name === only).map(async ([name, f]) => { await f(); console.log(`${name}: ok`); }));
await browser.close();
for (const d of done) if (d.status === "rejected") { console.error(d.reason); process.exitCode = 1; }

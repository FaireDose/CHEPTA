// A browser check, run by hand (not part of `npm test`): the five tasks with salts, acids and caustic, built on the screen only, from an empty project (proposal 0035,
// step E10; docs/models/electrolytes-on-the-screen.md). Each ends with the numbers of the same plant given to the engine as a document: they must agree.
//   a  acid waste water brought to pH 7 with 50 % caustic     b  a salt evaporator with a crystallizer     c  the SO2 scrubber with its liquid sent round, pH 6.5
//   d  ethanol distilled with CaCl2, the salt concentrated again     e  saponification in a tank
// and the screens beside them: "pH and ions", own numbers of an ion pair in My data, at 1280 and 375 px. Needs `npm run build` and the preinstalled Playwright and Chromium.
//   node scripts/check-ion-tasks-screen.mjs [folder for screenshots] [letters of the tasks]
import { createRequire } from "node:module";
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";

const { chromium } = createRequire(import.meta.url)("playwright"), CHEPTA = await import("../dist/chepta.mjs");
const shots = process.argv[2] && process.argv[2] !== "-" ? process.argv[2] : null, dir = mkdtempSync(join(tmpdir(), "chepta-ion-tasks-"));
if (shots) mkdirSync(shots, { recursive: true });
const read = f => readFileSync(new URL(`../${f}`, import.meta.url), "utf8"), bundle = read("dist/chepta.js").replace(/<\/script/gi, "<\\/script"), browser = await chromium.launch();
let n = 0;
/** An empty workbench, and what a person does in it. */
async function open({ width = 1280, height = 900, scheme = "light" } = {}) {
  const file = join(dir, `${++n}.html`), errors = [];
  writeFileSync(file, `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head><body style="margin:0"><div id="app"></div><script>${bundle}</script><script>window.w = CHEPTA.app("#app", {});</script></body></html>`);
  const page = await browser.newPage({ viewport: { width, height }, colorScheme: scheme, deviceScaleFactor: shots ? 2 : 1 });
  page.setDefaultTimeout(15000); page.on("pageerror", e => errors.push(e.message)); await page.goto(pathToFileURL(file).href);
  const at = k => page.locator(`[data-fk="${k}"]:visible`).first(), press = k => at(k).click(), pick = (k, v) => at(k).selectOption(v);
  const type = async (k, v) => { const e = at(k); await e.fill(String(v)); await e.press("Tab"); }, set = (k, v) => type(`fs-field-${k}`, v);
  const field = async () => page.evaluate(() => document.querySelector("[data-fk^='fs-name-']")?.dataset.fk.slice(8));
  /** Select a block or a stream with the keyboard, until its form is there (a solve that ends draws the canvas again). */
  const select = async id => { for (let i = 0; i < 40; i++) { if (await field() === id) return; await page.locator(`[data-block="${id}"],[data-stream="${id}"]`).first().focus({ timeout: 500 }).catch(() => {}); await page.keyboard.press("Enter"); await page.waitForTimeout(50); } assert.fail(`${id} could not be selected`); };
  const state = () => page.evaluate(() => JSON.parse(JSON.stringify(window.w.state.flowsheet)));
  const components = async (...list) => { for (const c of list) { await at("fs-addcomp").fill(c); await at("fs-addcomp").press("Enter"); } };
  const place = async (...path) => { const was = (await state()).blocks.map(b => b.id); for (const k of path) await press(`fs-add-${k}`); return (await state()).blocks.find(b => !was.includes(b.id) && b.type !== "product").id; };
  /** The stream that leaves a block by an outlet, and the one that a new feed of a block makes. */
  const from = async (block, port) => (await state()).streams.find(s => s.from === `${block}.${port}`).id;
  const join_ = async (stream, to) => { await select(stream); await pick(`fs-to-${stream}`, to); };
  const feed = async (block, { total, percent, flows, T, P }) => {
    await select(block); const was = (await state()).streams.map(s => s.id); await press(`fs-feed-${block}`);
    const s = (await state()).streams.find(x => !was.includes(x.id)), b = s.from.split(".")[0];
    await select(s.id);
    if (percent) { await press(`fs-funit-${b}-pct`); await set(`${b}-total`, total); for (const [c, v] of Object.entries(percent)) await set(`${b}-w-${c}`, v); }
    else { await press(`fs-funit-${b}-kmol_h`); for (const [c, v] of Object.entries(flows)) await set(`${b}-f-${c}`, v); }
    await set(`${b}-T_K`, T); await set(`${b}-P_kPa`, P); return { stream: s.id, block: b };
  };
  const results = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll(".fa-kv tr")].map(r => [r.querySelector("th")?.textContent, r.querySelector("td")?.textContent])));
  /** A row of the Results panel, once it is there and as expected. */
  const row = async (name, ok = v => v != null) => { let r; for (let i = 0; i < 400; i++) { r = (await results())[name]; if (ok(r)) return r; await page.waitForTimeout(100); } assert.fail(`${name}: ${r}; ${JSON.stringify(await results())}; ${await page.evaluate(() => [...document.querySelectorAll(".fa-warn")].map(e => e.textContent).join(" | ").slice(0, 600))}`); };
  const shot = async (name, el) => { if (shots) await (el ?? page).screenshot({ path: join(shots, `${name}.png`) }); };
  const narrow = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "nothing scrolls sideways");
  return { page, at, press, pick, type, set, select, state, components, place, from, join: join_, feed, results, row, shot, narrow, flowsheet: () => page.click('[data-fn="mode-flowsheet"]'), close: async () => { assert.deepEqual(errors, []); await page.close(); } };
}
const number = t => Number(String(t).replace(/[^\d.eE+-].*$/, ""));
/** Shown and calculated agree within the digits shown. */
const same = (shown, value, what, rel = 2e-4) => { assert.ok(Math.abs(number(shown) - value) <= rel * Math.max(Math.abs(value), 1e-9) + 0.5 * 10 ** -((String(shown).match(/\.(\d+)/)?.[1] ?? "").length), `${what}: the screen shows ${shown}, the engine gives ${value}`); return `${what} ${shown}`; };
const engine = doc => CHEPTA.runFlowsheet(doc), doc = (components, model, blocks, streams, more = {}) => ({ components, thermo: { model, vapour: "ideal" }, blocks, streams: streams.map(([id, from, to]) => ({ id, from, to })), ...more });
const products = (...ids) => ids.map(id => ({ id, type: "product" })), pHOf = s => s.phases.find(p => p.aqueous).aqueous.pH;
const reaches = async (p, stream, check) => { await p.select(stream); return p.row("pH of the liquid", check); };

const tasks = {
  async a() {
    const p = await open(); await p.flowsheet(); await p.components("water", "HCl", "NaOH"); await p.at("fs-use-ions").waitFor(); await p.shot("a1-method"); await p.press("fs-use-ions");
    const M = await p.place("mixer"); await p.feed(M, { total: 10100, percent: { "hydrogen-chloride": 1 }, T: 25, P: 101.325 }); const caustic = await p.feed(M, { total: 200, percent: { "sodium-hydroxide": 50 }, T: 25, P: 101.325 });
    await p.shot("a2-feed"); const out = await p.from(M, "out"); await p.select(out); await p.set(`ph-${out}`, 7); await p.press(`fs-phset-${out}`);
    const shown = await p.row("pH of the liquid", v => /^(7\.0|6\.99)/.test(v ?? "")); await p.press(`fs-fold-ions-${out}`); await p.shot("a3-ph-target");
    const r = engine(doc(["water", "HCl", "NaOH"], "PITZER", [{ id: "F1", type: "feed", spec: { flow_kg_h: { water: 9999, HCl: 101 }, T_K: 298.15, P_kPa: 101.325 } }, { id: "F2", type: "feed", spec: { flow_kg_h: { water: 100, NaOH: 100 }, T_K: 298.15, P_kPa: 101.325 } }, { id: "M1", type: "mixer" }, ...products("P1")],
      [["S1", "F1.out", "M1.in"], ["S2", "F2.out", "M1.in"], ["S3", "M1.out", "P1.in"]], { designSpecs: [{ id: "D", vary: { block: "F2", key: "flow_kg_h", min: 20, max: 2000 }, target: { stream: "S3", quantity: "pH", value: 7 } }] }));
    const say = [same(shown, pHOf(r.streams.S3), "pH", 1e-3), same((await p.results()).Temperature, r.streams.S3.T_K - 273.15, "°C")];
    await p.select(caustic.stream); say.push(same(await p.row("Mass flow"), r.streams.S2.mass_kg_h, "caustic, kg/h"));
    await p.press("tab-table"); await p.press("fs-show-ions"); await p.page.getByText("In the water: Na⁺").waitFor(); await p.page.getByText("In the water: Na⁺").scrollIntoViewIfNeeded(); await p.shot("a4-ions-table"); await p.close(); return say;
  },
  async b() {
    const p = await open(); await p.flowsheet(); await p.components("water", "NaCl"); await p.press("fs-use-ions");
    const E = await p.place("separators", "evaporator"); await p.feed(E, { total: 10000, percent: { "sodium-chloride": 10 }, T: 25, P: 150 }); await p.select(E); await p.press(`fs-evgive-${E}-product`); await p.set(`${E}-w`, 0.25);
    const C = await p.place("separators", "crystallizer"); await p.join(await p.from(E, "product"), `${C}.in`); await p.select(C); await p.pick(`fs-crsol-${C}`, "sodium-chloride"); await p.press(`fs-crmode-${C}-evaporative`); await p.press(`fs-crtp-${C}-P`);
    await p.set(`${C}-evaporated_kg_h`, 2000); await p.set(`${C}-P_kPa`, 20); const shown = await p.row("of these NaCl"); await p.shot("b1-crystallizer");
    const r = engine(doc(["water", "NaCl"], "PITZER", [{ id: "F1", type: "feed", spec: { flow_kg_h: { water: 9000, NaCl: 1000 }, T_K: 298.15, P_kPa: 150 } }, { id: "EV", type: "evaporator", spec: { P_kPa: [20], steam_P_kPa: 200, product_mass_fraction: { "sodium-chloride": 0.25 } } }, { id: "CR", type: "crystallizer", spec: { solute: "sodium-chloride", evaporated_kg_h: 2000, P_kPa: 20 } }, ...products("P1", "P2", "P3", "P4", "P5")],
      [["S1", "F1.out", "EV.in"], ["S2", "EV.product", "CR.in"], ["S3", "EV.vapour", "P1.in"], ["S4", "EV.condensate", "P2.in"], ["S5", "CR.crystals", "P3.in"], ["S6", "CR.liquor", "P4.in"], ["S7", "CR.vapour", "P5.in"]]));
    const say = [same(shown, r.blocks.CR.state.crystals[0].kg_h, "salt, kg/h")]; await p.select(E); const steam = Object.entries(await p.results()).find(([k]) => /^Steam \(/.test(k))[1]; say.push(same(steam, r.blocks.EV.state.steam_kg_h, "steam, kg/h")); await p.close(); return say;
  },
  async c() {
    const p = await open(), plant = JSON.parse(read("examples/sulfur-dioxide-scrubber.chepta.json")).flowsheet; await p.flowsheet(); await p.components("water", "SO2", "NaOH", "CO2", "nitrogen", "oxygen"); await p.press("fs-use-ions");
    const C = await p.place("column"); await p.press(`fs-cconf-${C}-absorber`); await p.set(`${C}-stages`, 3); await p.set(`${C}-P_kPa`, 103);
    await p.feed(C, { flows: plant.blocks.find(b => b.id === "GAS").spec.flow_kmol_h, T: 55, P: 103 });
    const M = await p.place("mixer"); await p.set(`${M}-P_kPa`, 103); const caustic = await p.feed(M, { total: 230, percent: { "sodium-hydroxide": 50 }, T: 25, P: 103 }); await p.feed(M, { total: 1200, percent: {}, T: 25, P: 103 });
    const S = await p.place("splitter"); await p.type(`fs-fr-${S}-all-0`, 0.98); await p.join(await p.from(M, "out"), `${C}.in`);
    // the gas came first, so it would enter at the top: the form says so, one button exchanges the two
    await p.select(C); await p.page.getByText("enters on stage").first().waitFor(); await p.press(`fs-swap-${C}`); await p.join(await p.from(C, "bottoms"), `${S}.in`);
    const [back, purge] = (await p.state()).streams.filter(s => s.from === `${S}.out`).map(s => s.id); await p.join(back, `${M}.in`);
    await p.select(purge); await p.row("pH of the liquid"); await p.set(`ph-${purge}`, 6.5); await p.pick(`fs-phfeed-${purge}`, caustic.block); await p.press(`fs-phset-${purge}`);
    const shown = await p.row("pH of the liquid", v => /^6\.50/.test(v ?? "")), r = engine(plant), say = [same(shown, pHOf(r.streams.PURGE), "pH", 1e-3)];
    await p.select(caustic.stream); say.push(same(await p.row("Mass flow"), r.streams.CAUSTIC.mass_kg_h, "caustic, kg/h", 2e-3)); await p.select(C); const so2 = await p.row("Sulfur dioxide taken out of the gas"); await p.shot("c1-scrubber");
    say.push(same(so2, r.blocks.ABS.state.gas_removed.find(q => /Sulfur/.test(q.name)).removed_percent, "SO2 taken out, %")); await p.close(); return say;
  },
  async d() {
    const p = await open(), plant = JSON.parse(read("examples/ethanol-calcium-chloride.chepta.json")).flowsheet; await p.flowsheet(); await p.components("water", "ethanol", "CaCl2"); assert.match(await p.at("fs-use-ions").innerText(), /electrolyte NRTL/); await p.press("fs-use-ions");
    const C = await p.place("column"); for (const id of ["SALT", "BEER"]) { const q = plant.blocks.find(b => b.id === id).spec; await p.feed(C, { flows: q.flow_kmol_h, T: q.T_K - 273.15, P: q.P_kPa }); }
    await p.select(C); await p.set(`${C}-stages`, 16); await p.set(`${C}-feed_stage`, "2, 9"); await p.set(`${C}-distillate_kmol_h`, 53); await p.set(`${C}-P_kPa`, 101.325);
    const V = await p.place("separators", "flash"); await p.set(`${V}-T_K`, 396 - 273.15); await p.set(`${V}-P_kPa`, 101.325); await p.join(await p.from(C, "bottoms"), `${V}.in`);
    const r = engine(plant); await p.select(C); const duty = await p.row("Reboiler duty"); await p.shot("d1-column"); const say = [same(duty, r.blocks.C1.state.reboiler_kW, "reboiler, kW")];
    await p.select(await p.from(C, "distillate")); say.push(same(await p.row("Ethanol"), r.streams.TOP.flow_kmol_h.ethanol, "ethanol on top, kmol/h")); await p.close(); return say;
  },
  async e() {
    const p = await open(), plant = JSON.parse(read("examples/saponification-tank-tube.chepta.json")).flowsheet, rate = plant.reactions[0].rate.forward.k, spec = id => plant.blocks.find(b => b.id === id).spec;
    await p.flowsheet(); await p.components("water", "NaOH"); await p.press("fs-use-ions"); await p.components("ethyl acetate", "ethanol", "sodium acetate", "acetic acid");
    assert.ok((await p.state()).components.includes("salt:CH3COONa")); const C = await p.place("reactor", "cstr"); await p.press("fs-reactions"); await p.press("fs-rx-add");
    for (const [c, nu] of Object.entries(plant.reactions[0].stoichiometry)) await p.set(`rx-r1-${c}`, nu);
    await p.press("fs-rx-kinetics-r1"); await p.pick("fs-rx-form-r1", "power-law"); await p.page.locator('[data-fk^="fs-field-"][data-fk$="-kf-k0"]').first().fill(String(rate.k0)); await p.page.keyboard.press("Tab"); await p.page.locator('[data-fk^="fs-field-"][data-fk$="-kf-ea"]').first().fill(String(rate.Ea_J_mol / 1000)); await p.page.keyboard.press("Tab"); await p.shot("e1-reaction");
    for (const id of ["F1", "F2"]) { const f = spec(id).flow_kg_h, total = Object.values(f).reduce((a, b) => a + b); await p.feed(C, { total, percent: Object.fromEntries(Object.entries(f).filter(([c]) => c !== "water").map(([c, v]) => [c, 100 * v / total])), T: 25, P: 101.325 }); }
    await p.select(C); await p.at(`fs-rx-none-${C}`).waitFor(); await p.at(`fs-rxuse-${C}-r1`).check(); await p.set(`${C}-V_m3`, 5); await p.press(`fs-mode-${C}-duty_kW`); await p.set(`${C}-duty_kW`, 0);
    const blocks = plant.blocks.filter(b => ["F1", "F2", "R1", "P1"].includes(b.id)), r = engine({ ...plant, blocks, streams: [["ESTER", "F1.out", "R1.in"], ["CAUSTIC", "F2.out", "R1.in"], ["S1", "R1.out", "P1.in"]].map(([id, from, to]) => ({ id, from, to })), designSpecs: undefined });
    const shown = await p.row("Conversion of Sodium hydroxide"); await p.shot("e2-tank"); const say = [same(shown, 1 - r.streams.S1.flow_kmol_h["sodium-hydroxide"] / r.streams.CAUSTIC.flow_kmol_h["sodium-hydroxide"], "caustic converted"), same(await p.row("pH"), r.blocks.R1.reaction.water.pH, "pH", 1e-3)]; await p.close(); return say;
  },
  async tools() {
    const say = [];
    for (const [width, scheme] of [[1280, "light"], [375, "dark"]]) {
      const p = await open({ width, scheme }), phone = width < 700, pane = async name => { if (phone) await p.page.getByRole("button", { name, exact: true }).click(); };
      await p.page.evaluate(() => window.w.update({ view: "solution" })); await pane("Inputs"); for (const c of ["NaCl", "sodium acetate", "HCl"]) { if (!await p.at("sol-add").count()) await pane("Inputs"); await p.at("sol-add").fill(c); await p.at("sol-add").press("Enter"); }
      const amounts = { "sodium-chloride": 6.3, "salt:CH3COONa": 0.1, "hydrogen-chloride": 0.05 }; for (const [id, v] of Object.entries(amounts)) { if (!await p.at(`field-sol-${id}`).count()) await pane("Inputs"); await p.type(`field-sol-${id}`, v); }
      await pane("Results"); await p.at("sol-ph").waitFor(); await p.at("sol-table-crystals").waitFor(); const r = CHEPTA.solutionSheet({ molality: { NaCl: 6.3, CH3COONa: 0.1, HCl: 0.05 } }); await p.page.waitForFunction(v => document.querySelector('[data-fk="sol-ph"]').textContent === v, r.pH.toFixed(2)); say.push(`pH ${r.pH.toFixed(2)} at ${width} px`);
      assert.match(await p.at("sol-table-crystals").innerText(), /falls out/); await p.narrow(); await p.shot(`f-ph-${width}-${scheme}`);
      await p.page.evaluate(() => window.w.update({ utility: "mydata" })); await p.pick("mydata-ion-cation", "K+"); await p.pick("mydata-ion-anion", "Cl-"); await p.press("mydata-ion-copy"); await p.type("mydata-ion-v-beta0.0", 0.05); await p.type("mydata-ion-source", "our measurements"); await p.press("mydata-ion-compare"); await p.at("mydata-ion-v-beta0.0").scrollIntoViewIfNeeded(); await p.narrow(); await p.shot(`g-my-data-${width}-${scheme}`);
      await p.press("mydata-ion-save"); assert.equal(await p.page.evaluate(() => window.w.state.userData.ion_pairs["K+ with Cl-"].PITZER.beta0[0]), 0.05); assert.equal(await p.page.evaluate(() => window.w.save().fugacity_project), 15); await p.close();
    }
    return say;
  },
  async phone() {
    const p = await open({ width: 375, height: 860 }), doc = { ...JSON.parse(read("examples/sulfur-dioxide-scrubber.chepta.json")) }; await p.page.evaluate(d => window.w.load(d), doc); await p.page.waitForTimeout(300);
    await p.select("PURGE"); await p.row("pH of the liquid"); await p.press("fs-fold-ions-PURGE"); await p.at("fs-fold-ions-PURGE").scrollIntoViewIfNeeded(); await p.narrow(); await p.shot("h-stream-375"); await p.page.getByRole("button", { name: "Inputs", exact: true }).click(); await p.at("fs-field-ph-PURGE").scrollIntoViewIfNeeded(); await p.narrow(); await p.shot("h-ph-target-375"); await p.close(); return ["stream with ions and pH target"];
  },
};
const wanted = process.argv[3] ? Object.keys(tasks).filter(k => process.argv[3].split(",").includes(k)) : Object.keys(tasks);
await Promise.all(wanted.map(async k => { const t = Date.now(); try { console.log(`${k}: ok, ${(await tasks[k]()).join("; ")} (${((Date.now() - t) / 1000).toFixed(0)} s)`); } catch (e) { console.error(`${k}: FAILED ${e.stack.slice(0, 1400)}`); process.exitCode = 1; } }));
await browser.close();

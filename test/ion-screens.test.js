// Salts, acids and caustic on the screen (proposal 0035, step E10): own numbers of an ion pair, the workspace "pH and ions", the ions of the streams, feeds in % by mass,
// a pH target, where streams enter a column. The five tasks in a browser: scripts/check-ion-tasks-screen.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as CHEPTA from "../src/index.js";
import { ION_PAIR_PARAMS, ionPairOf, shippedIonPair } from "../src/thermo/electrolyte/own-pairs.js";
import { saltsNamed } from "../src/thermo/electrolyte/ions.js";
import { debyeHueckel } from "../src/thermo/electrolyte/water.js";
import { molalityFromPercent, solutionSheet } from "../src/equilibrium/solution-sheet.js";
import { flowsFromPercent, inletStages, ionModelFor, ionRows, ionsOfStreams, percentOf, phFeeds, phTargetOf, setPhTarget, withoutKeys } from "../src/ui/ion-screens.js";
import { ionPairEntry, ionPairRows } from "../src/ui/my-data-ions.js";
import { calculateSolution, normalizeSolution, solutionChoices, solutionTables } from "../src/ui/solution-logic.js";
import { addBlock, setComponents, setCrystallizerMode, PALETTE } from "../src/ui/flowsheet-logic.js";
import { applyPatch, initialState } from "../src/ui/app-logic.js";
import { projectOf, projectText, stateFromProject } from "../src/ui/project.js";
import { readUserDataFile, setEntryUse, userDataDoc, userDataList } from "../src/ui/user-data-file.js";
import { flowsheetXlsx } from "../src/ui/flowsheet-excel.js";
import { summaryOf } from "../src/ui/warning.js";

const near = (a, b, rel, what) => assert.ok(Math.abs(a - b) <= rel * Math.abs(b), `${what ?? ""} ${a} against ${b}`);
const example = f => JSON.parse(readFileSync(new URL(`../examples/${f}.chepta.json`, import.meta.url), "utf8"));
const mine = (pair, entry) => ({ ion_pairs: { [pair]: { source: "a test", ...entry } } });

test("own ion pair: CHEPTA's numbers typed again give the same digits, others change the answer, and it says so", () => {
  for (const model of ["PITZER", "ENRTL"]) {
    const ship = shippedIonPair(model, "Na+", "Cl-"), flash = userData => { const sys = CHEPTA.system({ components: ["water", "NaCl"], model, userData }); return { sys, r: sys.flash({ z: [0.95, 0.05], P: 101.325, VF: 0 }) }; };
    const was = flash(undefined).r, copy = flash(mine("Cl- with Na+", { [model]: ship.values, valid: { T_K: ship.record.T_K, I_mol_kg: ship.record.I_max } })), other = flash(mine("Na+ with Cl-", { [model]: model === "PITZER" ? { beta0: 0.12, beta1: 0.27 } : { tau_wca: 9, tau_caw: -4.7 } }));
    assert.equal(copy.r.T, was.T); assert.ok(Math.abs(other.r.T - was.T) > 0.05);
    assert.match(other.r.warnings.join(" "), /your own numbers are used for Na\+ with Cl-/); assert.deepEqual(copy.sys.info.userData, [{ pair: ["Na+", "Cl-"], what: "ion pair", source: "a test" }]);
  }
});

test("own Pitzer numbers against the equation written out for one salt", () => {
  // phi - 1 = f + m B(phi) + m^2 C(phi) for a 1:1 salt (Pitzer 1973; USGS WRI 88-4153), f = -A sqrt(I)/(1 + 1.2 sqrt(I))
  const m = 2, [b0, b1, c] = [0.11, 0.3, 0.002], r = CHEPTA.ionActivities ? solutionSheet({ molality: { KBr: m }, userData: mine("K+ with Br-", { PITZER: { beta0: b0, beta1: b1, Cphi: c } }) }) : null;
  const A = debyeHueckel(298.15).A, s = Math.sqrt(m), phi = 1 - A * s / (1 + 1.2 * s) + m * (b0 + b1 * Math.exp(-2 * s)) + m * m * c;
  near(r.water_activity, Math.exp(-2 * m * 0.0180153 * phi), 2e-5, "activity of water");   // H+ and OH- of water are in the program only
  assert.deepEqual(r.own_pairs, [{ pair: "K+ with Br-", source: "a test" }]);
});

test("a pair CHEPTA has no numbers for is refused, and calculated with one's own", () => {
  const molality = { "K+": 1, "HSO3-": 1 };
  assert.throws(() => solutionSheet({ molality }), e => e.code === "MISSING_DATA");
  assert.ok(solutionSheet({ molality, userData: mine("K+ with HSO3-", { PITZER: { beta0: 0.01, beta1: 0.1 } }) }).pH > 2);
});

test("own ion pairs: what is refused, in words", () => {
  const no = (ud, re) => assert.throws(() => CHEPTA.system({ components: ["water", "NaCl"], model: "PITZER", userData: ud }), re);
  no(mine("Na+ with K+", { PITZER: { beta0: 1, beta1: 1 } }), /one positive and one negative/); no(mine("H+ with CH3COO-", { PITZER: { beta0: 1, beta1: 1 } }), /react with each other/);
  no(mine("Na+ with Cl-", { PITZER: { beta0: 1 } }), /needs beta1/); no(mine("Na+ with Cl-", {}), /give numbers for PITZER or ENRTL/); no(mine("Na+ with Cl-", { ENRTL: { tau_wca: 9, tau_caw: -4, N: 2 } }), /both N and lnK/);
  no(mine("Na+ with Xx-", { PITZER: { beta0: 1, beta1: 1 } }), /not an ion CHEPTA knows/); no({ ion_pairs: { "Na+ with Cl-": { PITZER: { beta0: 1, beta1: 1 } } } }, /source/);
  assert.equal(ionPairOf("SO4-2 with Na+").key, "Na+ with SO4-2");
});

test("My data: the typed column becomes the entry, kept with the project (format 15) and as a file, and can be switched off", () => {
  const { first, more } = ionPairRows("PITZER", "Na+", "Cl-"); assert.equal(first.length, ION_PAIR_PARAMS.PITZER.length); assert.ok(first[0].shipped > 0.07); assert.equal(more.length, 20);
  const entry = ionPairEntry("PITZER", { "beta0.0": "0,08", "beta1.0": "0.27", "beta0.3": "1e-4" }, { source: "ours", I: 4 }, { ENRTL: { tau_wca: 9, tau_caw: -4 } });
  assert.deepEqual(entry, { ENRTL: { tau_wca: 9, tau_caw: -4 }, PITZER: { beta0: [0.08, 0, 0, 1e-4], beta1: 0.27 }, valid: { I_mol_kg: 4 }, source: "ours" });
  assert.throws(() => ionPairEntry("PITZER", { "beta0.0": "0.08" }, { source: "x" }), /Type β¹/);
  const userData = { ion_pairs: { "Na+ with Cl-": entry } }, state = applyPatch(initialState({ components: [] }), { userData }), doc = projectOf(state);
  assert.equal(doc.fugacity_project, 15); assert.deepEqual(stateFromProject(projectText(doc)).userData, userData); assert.throws(() => stateFromProject({ ...doc, fugacity_project: 14 }), /need format 15/);
  const file = userDataDoc(userData); assert.equal(file.chepta_user_data, 2); assert.deepEqual(readUserDataFile(JSON.stringify(file)).user_data, userData); assert.equal(userDataDoc({}).chepta_user_data, 1);
  assert.equal(userDataList(userData)[0].what, "Na+ with Cl-, ion pair");
  const off = setEntryUse(userData, "ion_pairs.Na+ with Cl-", false); assert.deepEqual(CHEPTA.system({ components: ["water", "NaCl"], model: "PITZER", userData: off }).info.userData, []);
});

test("pH and ions: the same pH, density and saturation as a stream of a flowsheet; a saturated solution shows 1", () => {
  for (const model of ["PITZER", "ENRTL"]) {
    const molality = { NaCl: 3, NaOH: 0.5, "carbon-dioxide": 0.3 }, a = solutionSheet({ molality, model }), ids = ["water", ...Object.keys(molality)], sys = CHEPTA.system({ components: ids, model }), n = [1 / 0.0180153, ...Object.values(molality)], t = n.reduce((x, y) => x + y);
    const f = sys.flash({ z: n.map(v => v / t), T: 298.15, P: 1000 }), b = sys.aqueous(298.15, f.phases[0].composition), at = q => b.saturation.find(c => c.crystal === q)?.ratio;
    near(a.pH, b.pH, 1e-5, "pH"); near(a.density_kg_m3, f.phases[0].aqueous.density_kg_m3, 1e-5, "density"); near(a.saturation.find(c => c.crystal === "NaCl").times, at("NaCl"), 1e-4, "saturation");
    near(solutionSheet({ molality: { NaCl: CHEPTA.saltSolubility("NaCl", 298.15, { model }).mol_kg }, model }).saturation[0].times, 1, model === "PITZER" ? 1e-3 : 5e-2, "saturated NaCl");
  }
  const w = molalityFromPercent({ NaCl: 10, NaOH: 5 }); near(w.NaCl, 10 / 58.443 / 85 * 1000, 1e-4); assert.throws(() => molalityFromPercent({ NaCl: 100 }), /no water is left/);
});

test("pH and ions: what can be typed, the tables, the saved settings", () => {
  assert.equal(saltsNamed("KNO3")[0].id, "salt:KNO3"); assert.equal(saltsNamed("sodium acetate")[0].id, "salt:CH3COONa"); assert.equal(saltsNamed("NaCl").length, 0, "the listed salts are not offered twice");
  for (const q of ["potassium", "calcium", "ammonium"]) for (const s of saltsNamed(q)) assert.equal(CHEPTA.findComponent(s.id), s.id);
  for (const c of solutionChoices()) normalizeSolution({ items: [{ id: c.id, amount: 1 }] });
  const s = normalizeSolution({ items: [{ id: "sodium-chloride", amount: 7 }] }), t = solutionTables(calculateSolution(s)); assert.equal(calculateSolution(normalizeSolution({})), null);
  assert.deepEqual(t.map(x => x.name), ["Ions and molecules", "Crystals"]); assert.equal(t[1].rows[0][3], "falls out"); assert.match(calculateSolution(s).warnings[0].message, /^NaCl would fall out/);
  const state = applyPatch(initialState({ components: [] }), { view: "solution", solution: s }), doc = projectOf(state), back = stateFromProject(projectText(doc));
  assert.equal(doc.fugacity_project, 15); assert.deepEqual(back.solution, s); assert.equal(back.view, "solution"); assert.equal("solution" in doc.workbench.inputs, false);
  assert.throws(() => normalizeSolution({ items: [{ id: "sugar", amount: 1 }] })); assert.throws(() => normalizeSolution({ T: 1 }), /unknown key/);
  assert.ok(projectOf(initialState({ components: ["ethanol", "water"] })).fugacity_project < 15, "a project without them keeps its format");
});

test("the ions of the streams: rows for the table, the CSV and Excel, as the engine gives them", () => {
  const fs = example("neutralisation-ph-co2-glauber").flowsheet, res = CHEPTA.runFlowsheet(fs), ions = ionsOfStreams(fs, res), ids = fs.streams.map(s => s.id), rows = ionRows(ids, ions);
  assert.equal(rows[0][0], "Ionic strength"); assert.ok(rows.some(r => r[0] === "In the water: SO₄²⁻")); assert.ok(rows.every(r => r[2].length === ids.length));
  for (const id of Object.keys(ions)) near(ions[id].pH, res.streams[id].phases.find(p => p.aqueous).aqueous.pH, 1e-6, id);
  const text = new TextDecoder("latin1").decode(flowsheetXlsx(fs, res, { version: "test" })); assert.ok(text.includes("Ionic strength"));
  const plain = example("heater-flash").flowsheet, r2 = CHEPTA.runFlowsheet(plain); assert.deepEqual(ionRows(plain.streams.map(s => s.id), ionsOfStreams(plain, r2)), []);
});

test("a feed in % by mass: the flows and back", () => {
  assert.deepEqual(flowsFromPercent({ total: 200, percent: { "sodium-hydroxide": 50 } }), { water: 100, "sodium-hydroxide": 100 }); assert.deepEqual(percentOf({ water: 100, "sodium-hydroxide": 100 }), { total: 200, percent: { "sodium-hydroxide": 50 } });
  assert.equal(flowsFromPercent({ total: null, percent: {} }), null); assert.deepEqual(flowsFromPercent({ total: 10, percent: { a: 100 } }), { a: 10 }); assert.throws(() => flowsFromPercent({ total: 1, percent: { a: 60, b: 50 } }), /add up to 110 %/);
});

test("a pH target in two fields: the strongest feed first, the specification, and the pH is reached", () => {
  const fs = { components: ["water", "hydrogen-chloride", "sodium-hydroxide"], thermo: { model: "PITZER", vapour: "ideal" }, blocks: [
    { id: "F1", type: "feed", spec: { flow_kg_h: { water: 1000, "hydrogen-chloride": 10 }, T_K: 298.15, P_kPa: 101.325 } }, { id: "F2", type: "feed", spec: { flow_kg_h: { water: 15, "sodium-hydroxide": 15 }, T_K: 298.15, P_kPa: 101.325 } }, { id: "M1", type: "mixer", spec: {} }, { id: "P1", type: "product" }],
  streams: [{ id: "S1", from: "F1.out", to: "M1.in" }, { id: "S2", from: "F2.out", to: "M1.in" }, { id: "S3", from: "M1.out", to: "P1.in" }] };
  assert.deepEqual(phFeeds(fs), ["F2", "F1"]); const set = setPhTarget(fs, "S3", { pH: 7, feed: "F2" }), r = CHEPTA.runFlowsheet(set);
  assert.ok(Math.abs(r.streams.S3.phases[0].aqueous.pH - 7) < 2e-3); near(r.streams.S2.flow_kmol_h["sodium-hydroxide"], r.streams.S1.flow_kmol_h["hydrogen-chloride"], 1e-4, "as much caustic as acid");
  const again = setPhTarget(set, "S3", { pH: 9 }); assert.equal(again.designSpecs.length, 1); assert.equal(phTargetOf(again, "S3").spec.target.value, 9); assert.throws(() => setPhTarget(fs, "S3", { pH: 40, feed: "F2" }), /between/); assert.equal(fs.designSpecs, undefined);
});

test("columns: a new one is stage by stage with ions; which stream enters where; fed upside down it says so", () => {
  const ions = { ...setComponents({ components: [], thermo: { model: "PITZER", vapour: "ideal" }, blocks: [], streams: [] }, ["water", "sodium-hydroxide"]).fs }, b = addBlock(ions, "column").fs.blocks.find(x => x.type === "column"); assert.equal(b.spec.mode, "rigorous");
  assert.deepEqual(inletStages(["A", "B"], { stages: 5 }, { ends: true }), [{ stream: "A", stage: 1 }, { stream: "B", stage: 5 }]); assert.deepEqual(inletStages(["A", "B"], { stages: 5, feed_stage: [5, 1] }).map(q => q.stage), [5, 1]); assert.equal(inletStages(["A"], { stages: 5 }), null);
  const fs = example("sulfur-dioxide-scrubber").flowsheet, feeds = fs.blocks.filter(x => ["GAS", "NAOH"].includes(x.id)).map(x => (x.id === "NAOH" ? { ...x, spec: { ...x.spec, flow_kg_h: { "sodium-hydroxide": 115, water: 1315 } } } : x));
  const up = { components: fs.components, thermo: fs.thermo, blocks: [...feeds, { id: "ABS", type: "column", spec: { configuration: "absorber", stages: 3, P_kPa: 103, feed_stage: [1, 3] } }, { id: "P1", type: "product" }, { id: "P2", type: "product" }],
    streams: [["G", "GAS.out", "ABS.in"], ["L", "NAOH.out", "ABS.in"], ["T", "ABS.distillate", "P1.in"], ["B", "ABS.bottoms", "P2.in"]].map(([id, from, to]) => ({ id, from, to })) };
  assert.throws(() => CHEPTA.runFlowsheet(up), /The gas enters on stage 1, above the liquid on stage 3.*exchange the two feed stages/);
});

test("a crystallizer that evaporates gets its vapour outlet, one that cools loses it", () => {
  const one = addBlock({ components: ["water", "sodium-chloride"], thermo: { model: "PITZER", vapour: "ideal" }, blocks: [], streams: [] }, "crystallizer"), evap = setCrystallizerMode(one.fs, one.id, "evaporative", { evaporated_kg_h: 100 });
  assert.equal(evap.streams.filter(s => s.from === `${one.id}.vapour`).length, 1); const cold = setCrystallizerMode(evap, one.id, "cooling", { evaporated_kg_h: null, T_K: 298.15 }); assert.equal(cold.streams.length, one.fs.streams.length); assert.equal(cold.blocks.length, one.fs.blocks.length);
});

test("no key of the file in what a new block asks for, and a warning's line says more than a name", () => {
  for (const model of ["PITZER", "NRTL"]) for (const type of PALETTE.filter(t => t !== "feed")) {
    const fs = addBlock({ components: model === "NRTL" ? ["water", "ethanol"] : ["water", "sodium-chloride"], thermo: { model, vapour: "ideal" }, blocks: [], streams: [] }, type).fs, st = CHEPTA.flowsheetDocStatus(fs);
    for (const b of Object.values(st.blocks).filter(q => !q.ok)) assert.doesNotMatch(withoutKeys(b.message), /\b(T_K|P_kPa|V_m3|W_kg|duty_kW|dP_kPa)\b|mode "/, `${type}: ${withoutKeys(b.message)}`);
  }
  assert.equal(withoutKeys("the volume V_m3 (or the catalyst mass W_kg); the temperature T_K or the duty duty_kW"), "the volume (or the catalyst mass); the temperature or the duty");
  assert.equal(summaryOf("Pitzer model: too concentrated. The ionic strength is 30."), "Pitzer model: too concentrated"); assert.equal(summaryOf("Not solved: see below"), "Not solved");
  assert.equal(ionModelFor(["water", "ethanol"]), "ENRTL"); assert.equal(ionModelFor(["water"]), "PITZER");
});

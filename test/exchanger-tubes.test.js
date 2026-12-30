// An exchanger with a calculated tube side (proposal 0031, step B2; src/units/exchanger-tubes.js): against an independent calculation without zones
// (validation/python/reference_exchanger_tubes.py), two published worked examples (the property values are those of the sources), limits by hand, design against
// rating, the jump at Reynolds number 2300, boiling in the tubes, a recycle, and every way in and out of the program.
// Methods (docs/METHOD_SELECTION.md): benzene + toluene and ethanol + water, liquids at low pressure: NRTL. Water alone: ideal solution.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as CHEPTA from "../src/index.js";
import { system, stream, exchangerArea, exchangerApproach, exchangerRating, solveFlowsheet, exchangerTubesText } from "../src/index.js";
import { run } from "../src/api/dispatcher.js";
import { resultSummary } from "../src/api/mcp.js";
import { projectOf, readProject, stateFromProject } from "../src/ui/project.js";
import { buildSection } from "../src/api/section.js";
import { ratingPatch, designPatch } from "../src/ui/flowsheet-logic.js";
import { flowsheetSheets } from "../src/ui/flowsheet-excel.js";
import { normalizeHx, hxCalc, hxTables } from "../src/ui/hx-logic.js";
import { newTubesU, tubesOuterArea, withLength } from "../src/ui/exchanger-tubes-view.js";

const load = p => JSON.parse(readFileSync(new URL(p, import.meta.url)));
const close = (a, b, rel, what) => assert.ok(Math.abs(a / b - 1) <= rel, `${what}: ${a} against ${b} (${(100 * (a / b - 1)).toFixed(4)} %)`);
const K = 273.15, BT = system({ components: ["benzene", "toluene"], model: "NRTL" });
const TUBES = { D_i_m: 0.0157, D_o_m: 0.01905, per_pass: 60, passes: 4 };
const U = (side, more = {}, tubes = TUBES, h = 1500) => ({ film: { [side]: { tubeSide: { tubes, ...more }, Rf: 2e-4 }, [side === "hot" ? "cold" : "hot"]: { h, Rf: 2e-4 }, wall: { material: "steel-aisi-1010" } } });
const solve = doc => solveFlowsheet(system({ components: doc.components, ...doc.thermo }), doc);

test("against the independent calculation without zones: area, length, friction and the share of the tube side", () => {
  const W = system({ components: ["water"], model: "ideal" });
  for (const { case: c, result: r } of load("../validation/fixtures/exchanger-tubes.json").cases) {
    const heats = c.T_out_K > c.T_in_K, inner = heats ? "cold" : "hot", outer = heats ? "hot" : "cold";
    const x = exchangerArea(W, { [inner]: { stream: stream(W, { flow_kg_h: { water: c.flow_kg_h }, T_K: c.T_in_K, P_kPa: c.P_kPa }), T_out_K: c.T_out_K },
      [outer]: { utility: c.T_shell_K != null ? { kind: "fluid", T_K: c.T_shell_K } : { kind: "water", T_in_K: c.Ts_in_K, T_out_K: c.Ts_out_K, P_kPa: c.P_shell_kPa } },
      U: { film: { [inner]: { tubeSide: { tubes: { D_i_m: c.Di, D_o_m: c.Do, per_pass: c.per_pass, passes: c.passes, roughness_m: c.rough } }, Rf: c.Rf_in }, [outer]: { h: c.h_shell, Rf: c.Rf_out }, wall: { k_W_mK: c.k_wall } } } });
    const v = x.tubes;
    close(x.duty_kW, r.duty_kW, 1e-3, `${c.name}: duty`); close(x.area_m2, r.area_m2, 2e-3, `${c.name}: area`); close(v.length_m, r.length_m, 2e-3, `${c.name}: length`);
    close(v.dP_kPa.friction, r.friction_kPa, 3e-3, `${c.name}: friction`); if (r.returns_kPa) close(v.dP_kPa.returns, r.returns_kPa, 3e-3, `${c.name}: turns`);
    close(v.resistances[0].share, r.tube_share, 5e-3, `${c.name}: share`);
    assert.equal(v.zones.length, 20 + r.cut_kW.length, "a zone is cut where 2300 is passed");
    if (r.cut_kW.length) assert.equal(v.warnings[0].code, "FLOW_TRANSITION");
  }
});

test("NPTEL's kerosene heated by gasoline: the steps of the published design, and its two choices that differ", () => {
  // Chemical Engineering Design II, module 1, pp. 17-26: 368 tubes of 1 inch in 6 passes, kerosene inside; British units there
  const F = t => (t - 32) / 1.8 + K, B = 5.678263, lb = 0.45359237, inch = 0.0254, kc = 1.730735;
  const cp = 0.48 * 4186.8, Q = 150000 * lb / 3600 * cp * 25 / 1000, sides = (h, Rf, Ri) => ({ film: { cold: { tubeSide: { tubes: { D_i_m: 0.834 * inch, D_o_m: inch, per_pass: 61, passes: 6 },
    properties: { rho_kg_m3: 800, mu_Pa_s: 1.6e-3, k_W_mK: 0.083 * kc, mu_wall_Pa_s: 1.6e-3 } }, Rf: Ri }, hot: { h, Rf }, wall: { k_W_mK: 70 * kc } } });
  const r = exchangerArea(null, { duty_kW: Q, arrangement: "shell-and-tube", U: sides(155.3 * B, 0.0005 / B, 0.001 / B),
    hot: { utility: { kind: "fluid", T_in_K: F(160), T_out_K: F(120), cp_J_kgK: 0.57 * 4186.8 } }, cold: { utility: { kind: "fluid", T_in_K: F(75), T_out_K: F(120), cp_J_kgK: cp } } }), v = r.tubes;
  close(r.F, 0.802, 1e-3, "correction F"); close(v.Re[0], 11571.4 * 368 / 366, 1e-3, "Reynolds number (366 tubes here: 61 in each pass)"); close(v.velocity_m_s[0], 3.59 * 0.3048 * 368 / 366, 6e-3, "velocity");
  close(v.h_W_m2K / B, 141.3, 0.2, "coefficient: Kern's chart there, Gnielinski here"); assert.ok(v.h_W_m2K / B > 160);
  // with the source's coefficient the overall one follows, once with the ratio of the diameters and once with its square, as the source has it
  const ratio = 1 / 0.834, sum = v.resistances, wall = sum.find(x => x.id === "wall").R_m2K_W, U0 = p => 1 / (ratio ** p / (141.3 * B) + ratio ** p * 0.001 / B + 0.0005 / B + 1 / (155.3 * B) + wall) / B;
  close(U0(2), 53.5, 2e-3, "the source's 53.5"); close(U0(1), 59.8, 2e-3, "with the ratio of the surfaces");
});

test("Lewin's ethylbenzene and styrene heated by steam: the published coefficient, overall coefficient and Reynolds number", () => {
  // Plant Design, lecture 7, Class Exercise 2 (pp. 7-32 to 7-41): 106 tubes in 4 passes; kcal, hours. The source takes 115 °C for its steam
  const kc = 1.163, cp = 0.428 * 4186.8, own = { rho_kg_m3: 856, mu_Pa_s: 0.4765e-3, k_W_mK: 0.133 * kc, mu_wall_Pa_s: 0.4765e-3 };
  const r = exchangerArea(null, { duty_kW: 30000 * 0.428 * 87 * kc / 1000, hot: { utility: { kind: "fluid", T_K: 115 + K } }, cold: { utility: { kind: "fluid", T_in_K: 10 + K, T_out_K: 97 + K, cp_J_kgK: cp } }, arrangement: "shell-and-tube",
    U: { film: { cold: { tubeSide: { tubes: { D_i_m: 0.0198, D_o_m: 0.0254, per_pass: 26, passes: 4 }, properties: own }, Rf: 0.0002 / kc }, hot: { h: 7342 * kc, Rf: 0.0001 / kc }, wall: { k_W_mK: 1e9 } } } }), v = r.tubes;
  close(r.dT_mean_K, 49.33, 1e-3, "mean difference"); close(v.Re[0], 42304 * 26.5 / 26, 5e-3, "Reynolds number"); close(v.h_W_m2K / kc, 1538, 0.15, "coefficient: a chart there"); close(r.U_W_m2K / kc, 756, 0.09, "overall");
  const ratio = 0.0254 / 0.0198; close(1 / (1 / 7342 + 0.0001 + ratio / 1538 + 0.0002 * ratio), 756, 5e-3, "its own numbers with this sum of resistances");
  // CHEPTA's own ethylbenzene and styrene
  const own2 = run(load("../examples/exchanger-tubes-ethylbenzene.json")); assert.equal(own2.outcome, "ok"); close(own2.value.U_W_m2K / kc, 756, 0.03, "overall, own properties");
  assert.match(resultSummary(own2), /104 tubes of 19\.8\/25\.4 mm, 4 passes of 26/);
});

test("limits by hand: a very large shell side without dirt or wall leaves the tubes alone; a very slow shell side leaves itself; the parts add up", () => {
  const props = { rho_kg_m3: 900, mu_Pa_s: 1e-3, k_W_mK: 0.15, mu_wall_Pa_s: 1e-3 }, side = { utility: { kind: "fluid", T_in_K: 300, T_out_K: 340, cp_J_kgK: 2000 } }, hot = { utility: { kind: "fluid", T_K: 380 } };
  const size = (h, k_W_mK) => exchangerArea(null, { duty_kW: 500, hot, cold: side, U: { film: { cold: { tubeSide: { tubes: TUBES, properties: props } }, hot: { h }, wall: { k_W_mK } } } });
  const a = size(1e12, 1e12), G = 500 / 80 / (60 * Math.PI * 0.0157 ** 2 / 4), Re = G * 0.0157 / 1e-3, Pr = 1e-3 * 2000 / 0.15, f = (1.82 * Math.log10(Re) - 1.64) ** -2 / 8;
  const h = f * (Re - 1000) * Pr / (1 + 12.7 * Math.sqrt(f) * (Pr ** (2 / 3) - 1)) * 0.15 / 0.0157, lm = 40 / Math.log(80 / 40);
  close(a.tubes.h_W_m2K, h, 1e-9, "coefficient"); close(a.area_m2, 500e3 / (h * 0.0157 / 0.01905 * lm), 1e-6, "area"); close(a.tubes.resistances[0].share, 1, 1e-6, "share");
  close(a.tubes.length_m, a.area_m2 / (Math.PI * 0.01905 * 240), 1e-9, "length");
  close(size(1, 1e12).area_m2, 500e3 / lm, 2e-2, "a shell side of 1 W/(m² K)");
  const b = exchangerArea(BT, { hot: { stream: stream(BT, { flow_kmol_h: [200, 200], T_K: 90 + K, P_kPa: 400 }), T_out_K: 40 + K }, cold: { utility: { kind: "water", T_in_K: 298.15, T_out_K: 308.15 } }, U: U("hot"), arrangement: "shell-and-tube" });
  close(b.tubes.resistances.reduce((s, x) => s + x.area_m2, 0), b.area_m2, 1e-9, "parts of the area"); close(b.tubes.resistances.reduce((s, x) => s + x.share, 0), 1, 1e-9, "shares");
  close(b.U_W_m2K * b.area_m2 * b.dT_mean_K / 1000, b.duty_kW, 1e-9, "Q = U A ΔT"); close(b.tubes.zones.reduce((s, z) => s + z.length_m, 0), b.tubes.length_m, 1e-9, "zone lengths");
  // what it says of a wrong number is what the calculation gives with that number
  const u = b.tubes.uncertain.find(x => x.id === "shell"), again = exchangerArea(BT, { hot: { stream: stream(BT, { flow_kmol_h: [200, 200], T_K: 90 + K, P_kPa: 400 }), T_out_K: 40 + K }, cold: { utility: { kind: "water", T_in_K: 298.15, T_out_K: 308.15 } }, U: U("hot", {}, TUBES, 1050), arrangement: "shell-and-tube" });
  close(u.area_m2[0], again.area_m2, 5e-3, "30 % lower shell side"); assert.deepEqual(b.tubes.uncertain.map(x => x.id), ["shell", "dirt", "tubes", "viscosity"]);
});

test("a design put back as a rating gives the same duty, also with the calculated pressure drop, each side in its own method", () => {
  const PR = system({ components: ["propane", "n-butane"], model: "PR" }), cold = { stream: stream(PR, { flow_kmol_h: [90, 210], T_K: 290, P_kPa: 2500 }), sys: PR }, hot = { stream: stream(BT, { flow_kmol_h: [100, 100], T_K: 370, P_kPa: 400 }), sys: BT };
  const u = U("cold", { dP: "calculated" }, { ...TUBES, passes: 2 }), d = exchangerApproach(null, { hot, cold: { ...cold, dP_kPa: 999 }, U: u, dTmin_K: 15, arrangement: "shell-and-tube", shells: 2 }), v = d.tubes;
  close(cold.stream.P_kPa - d.cold.P_out_kPa, v.dP_kPa.total, 1e-6, "the drop put in is the drop found"); assert.equal(v.dP_kPa.used, true); assert.ok(v.dP_kPa.total > 1);
  close(d.outlets.cold.H_kW - cold.stream.H_kW, d.duty_kW, 1e-7, "heat taken"); close(hot.stream.H_kW - d.outlets.hot.H_kW, d.duty_kW, 1e-7, "heat given");
  const r = exchangerRating(null, { hot, cold, U: withLength(u, v.length_m), arrangement: "shell-and-tube", shells: 2 });
  close(r.duty_kW, d.duty_kW, 1e-6, "duty"); close(r.area_m2, d.area_m2, 1e-5, "area"); close(r.outlets.cold.P_kPa, d.outlets.cold.P_kPa, 1e-6, "pressure");
  assert.throws(() => exchangerRating(null, { hot, cold, U: withLength(u, v.length_m), area_m2: 5 }), /have an outer surface of/);
});

test("Reynolds number 2300 inside the exchanger: the duty of a rating grows without a jump while the flow does; the result says what it means", () => {
  const W = system({ components: ["water"], model: "ideal" }), u = { film: { cold: { tubeSide: { tubes: { ...TUBES, per_pass: 60, passes: 1, length_m: 3 } } }, hot: { h: 5000 }, wall: { k_W_mK: 60 } } };
  const rate = kg => exchangerRating(W, { cold: { stream: stream(W, { flow_kg_h: { water: kg }, T_K: 290, P_kPa: 300 }) }, hot: { utility: { kind: "fluid", T_K: 380 } }, U: u });
  const kgs = [2400, 2800, 3200, 3600, 4000], rs = kgs.map(rate), q = rs.map(r => r.duty_kW);
  assert.ok(rs[0].tubes.regimes.transition === undefined && rs.at(-1).tubes.regimes.transition > 0, "the flow becomes turbulent at the outlet");
  q.slice(1).forEach((x, i) => assert.ok(x > q[i] && x / q[i] < 1.25, `${kgs[i + 1]} kg/h: ${q[i]} to ${x} kW`));
  for (const r of rs) close(r.area_m2, r.rating.area_m2, 1e-6, "the area found is the area given");
  assert.match(rs.at(-1).tubes.warnings[0].message, /between 2000 and 3500.*If laminar there: .* m²; if turbulent/);
});

test("boiling and condensing in the tubes: refused by name, or with your own coefficient for that part only", () => {
  const WE = system({ components: ["water", "ethanol"], model: "NRTL" }), cold = { stream: stream(WE, { flow_kmol_h: [400, 160], T_K: 298, P_kPa: 300 }), VF_out: 0.2 }, hot = { utility: { kind: "steam", P_kPa: 300 } };
  assert.throws(() => exchangerArea(WE, { hot, cold, U: U("cold") }), e => e.code === "NOT_AVAILABLE" && e.details.reason === "TWO_PHASE_TUBE_SIDE" && /of the .* kW the cold side .*it boils or condenses.*for that part only/.test(e.message));
  const a = exchangerArea(WE, { hot, cold, U: U("cold", { h_two_phase_W_m2K: 3000 }) }), b = exchangerArea(WE, { hot, cold, U: U("cold", { h_two_phase_W_m2K: 6000 }) });
  assert.ok(b.area_m2 < a.area_m2); assert.ok(a.tubes.dP_kPa.part_calculated < 1); assert.ok(a.tubes.uncertain.some(x => x.id === "two_phase"));
  const calculated = v => v.zones.filter(z => z.Re != null).reduce((s, z) => s + z.kW, 0);
  close(calculated(a.tubes), calculated(b.tubes), 1e-9, "the calculated part is the same");
  assert.throws(() => exchangerArea(WE, { hot, cold, U: U("cold", { h_two_phase_W_m2K: 3000, dP: "calculated" }) }), /pressure drop is not calculated where/);
  assert.throws(() => exchangerArea(WE, { hot, cold: { stream: cold.stream, T_out_K: 320 }, U: U("hot") }), /whole exchanger.*steam condenses/);
  // water of the utility in the tubes; a pressure drop of its own replaces nothing
  const w = { hot: { stream: stream(BT, { flow_kmol_h: [200, 200], T_K: 360, P_kPa: 400 }), T_out_K: 315 }, cold: { utility: { kind: "water", T_in_K: 298.15, T_out_K: 308.15 } } };
  assert.equal(exchangerArea(BT, { ...w, U: U("cold") }).tubes.fluid, "water");
  assert.throws(() => exchangerArea(BT, { ...w, U: U("cold", { dP: "calculated" }) }), /is a utility/);
});

test("what is missing or cannot be is said in words; a typed U asks nothing of this", () => {
  const o = { hot: { utility: { kind: "steam", P_kPa: 300 } }, cold: { stream: stream(BT, { flow_kmol_h: [200, 200], T_K: 300, P_kPa: 400 }), T_out_K: 340 } }, at = u => () => exchangerArea(BT, { ...o, U: u });
  assert.throws(at(newTubesU(["cold", ""], ["hot", ""])), /^Error: Give the number of tubes in one pass; the coefficient of the shell side/);
  assert.throws(at({ film: { ...U("cold").film, hot: U("hot").film.hot } }), /Only one fluid/);
  assert.throws(at(U("cold", {}, { ...TUBES, length_m: 3 })), /length follows from the duty/);
  assert.throws(at(U("cold", { regime: 1 })), /unknown "regime"/i);
  assert.throws(() => exchangerRating(BT, { hot: o.hot, cold: { stream: o.cold.stream }, U: U("cold") }), /length of its tubes/);
  assert.throws(() => CHEPTA.overallU(U("cold")), /needs the streams/);
  assert.throws(at(U("cold", {}, { ...TUBES, per_pass: 2, passes: 4 })), /pressure/, "more friction than pressure");
  const codes = r => r.tubes.warnings.map(w => w.code);
  assert.ok(codes(exchangerArea(BT, { ...o, cold: { ...o.cold }, hot: { stream: stream(BT, { flow_kmol_h: [300, 300], T_K: 370, P_kPa: 400 }) }, U: U("cold") })).includes("PASSES"));
  assert.ok(codes(exchangerArea(BT, { ...o, U: U("cold", {}, { ...TUBES, per_pass: 400 }) })).includes("VELOCITY_LOW"));
});

const loop = () => ({ components: ["benzene", "toluene"], thermo: { model: "NRTL" }, blocks: [
  { id: "F", type: "feed", spec: { flow_kmol_h: { benzene: 200, toluene: 200 }, T_K: 300, P_kPa: 600 } },
  { id: "X", type: "hx", spec: { T_cold_out_K: 340, arrangement: "shell-and-tube", shells: 2, U: U("cold", { dP: "calculated" }, { ...TUBES, passes: 2 }) } },
  { id: "H", type: "heater", spec: { T_K: 375, sizing: { utility: { kind: "steam", P_kPa: 300 }, U: { film: { process: { tubeSide: { tubes: TUBES, dP: "calculated" } }, utility: { h: 8000 }, wall: { k_W_mK: 60 } } } } } }, { id: "P", type: "product" }],
  streams: [{ id: "1", from: "F.out", to: "X.cold" }, { id: "2", from: "X.cold", to: "H.in" }, { id: "3", from: "H.out", to: "X.hot" }, { id: "4", from: "X.hot", to: "P.in" }] });

test("in a recycle: designed, then both exchangers rated with their tubes: the same plant, energy closed, the pressure drops used", () => {
  const doc = loop(), a = solve(doc), z = id => a.blocks[id].sizing;
  close(600 - a.streams[2].P_kPa, z("X").tubes.dP_kPa.total, 1e-6, "drop of the exchanger"); close(a.streams[2].P_kPa - a.streams[3].P_kPa, z("H").tubes.dP_kPa.total, 1e-6, "drop of the heater");
  assert.ok(Math.abs(a.balance.energy_kW) < 1e-5 * z("H").duty_kW); assert.equal(z("H").tubes.fluid, "the cold stream");
  const b = loop(); for (const x of b.blocks) if (["X", "H"].includes(x.id)) { x.spec = { ...x.spec, ...ratingPatch(x.type, x.spec, a.blocks[x.id]) }; for (const k in x.spec) if (x.spec[k] == null) delete x.spec[k]; }
  const r = solve(b);
  close(r.blocks.X.sizing.duty_kW, z("X").duty_kW, 2e-5, "exchanger"); close(r.blocks.H.sizing.duty_kW, z("H").duty_kW, 2e-5, "heater"); assert.ok(r.loops[0].iterations < 15);
  const back = { ...b.blocks[1].spec, ...designPatch(b.blocks[1].spec) }; assert.equal(back.A_m2, null); assert.equal(back.T_cold_out_K, 340); assert.equal(back.U.film.cold.tubeSide.tubes.length_m, undefined);
});

// feed + recycle → heater of a given size (its tubes) → drum → 80 % of the liquid back: more heat, more vapour, less recycle, slower flow in the tubes
const slowLoop = (per_pass, properties) => ({ components: ["benzene", "toluene"], thermo: { model: "NRTL" }, solver: { maxIterations: 25 }, blocks: [
  { id: "F", type: "feed", spec: { flow_kmol_h: { benzene: 50, toluene: 50 }, T_K: 350, P_kPa: 400 } }, { id: "M", type: "mixer", spec: {} },
  { id: "H", type: "heater", spec: { A_m2: Math.PI * 0.01905 * 4 * per_pass * 2, sizing: { utility: { kind: "steam", P_kPa: 300 }, U: { film: { process: { tubeSide: { tubes: { D_i_m: 0.0157, D_o_m: 0.01905, per_pass, passes: 2, length_m: 4 }, properties } }, utility: { h: 8000 }, wall: { k_W_mK: 60 } } } } } },
  { id: "D", type: "flash", spec: { P_kPa: 101.325, duty_kW: 0 } }, { id: "S", type: "splitter", spec: { fractions: [0.8, 0.2] } }, { id: "U", type: "pump", spec: { P_kPa: 400 } }, { id: "V", type: "product" }, { id: "L", type: "product" }],
  streams: [{ id: "1", from: "F.out", to: "M.in" }, { id: "2", from: "M.out", to: "H.in", tear: true, guess: { flow_kmol_h: { benzene: 130, toluene: 200 }, T_K: 355, P_kPa: 400 } }, { id: "3", from: "H.out", to: "D.in" }, { id: "4", from: "D.vapour", to: "V.in" },
    { id: "5", from: "D.liquid", to: "S.in" }, { id: "6", from: "S.out", to: "U.in" }, { id: "7", from: "S.out", to: "L.in" }, { id: "8", from: "U.out", to: "M.in" }] });

test("a recycle across Reynolds number 2300: it converges, because the crossing moves inside the exchanger; with one viscosity for all temperatures it cannot, and the message names the tubes", () => {
  const r = solve(slowLoop(900)), v = r.blocks.H.sizing.tubes;
  assert.ok(v.Re[0] < 2300 && v.Re[1] > 2300, `Reynolds ${v.Re}`); assert.ok(r.loops[0].iterations < 25); close(r.blocks.H.sizing.area_m2, r.blocks.H.sizing.rating.area_m2, 1e-5, "area");
  assert.throws(() => solve(slowLoop(60, { mu_Pa_s: 6.1e-3 })), e => e.code === "NO_CONVERGENCE" && /in the tubes of H is near 2300, where the coefficient jumps/.test(e.message));
});

test("the example: solved, saved as format 15 and opened, Excel, cost with the area found, a section of the plant, the assistant's words", async () => {
  const file = load("../examples/exchanger-tubes-ethanol.chepta.json"), r = run({ capability: "solve_flowsheet", input: { project: file } });
  assert.equal(r.outcome, "ok"); const z = r.value.blocks.E1.sizing;
  assert.equal(z.tubes.largest, "shell"); assert.equal(z.tubes.tubes, 168); assert.match(resultSummary(r), /Exchanger E1: 67\.9\d? m²/);
  const saved = projectOf(stateFromProject(readProject(file))); assert.equal(saved.fugacity_project, 15);
  assert.deepEqual(saved.flowsheet.blocks.find(b => b.id === "E1").spec.U, file.flowsheet.blocks.find(b => b.id === "E1").spec.U);
  const sheet = flowsheetSheets(file.flowsheet, r.value).sheets.find(s => s.name === "Exchanger tubes"); assert.ok(sheet.rows.some(row => row[0] === "Length" && Math.abs(row[1] - z.tubes.length_m) < 1e-12));
  const c = run({ capability: "cost_flowsheet", input: { project: file } }); assert.equal(c.outcome, "ok");
  const m = c.value.machines.find(q => q.block === "E1"); close(m.size.area_m2, z.area_m2, 1e-9, "the cost takes this area"); assert.match(m.assumptions.join(" "), /In the tubes: the cold stream/); assert.ok(!c.value.warnings.some(w => w.code === "EXCHANGER_AREA"), "no typical U was used");
  const { request, blocks } = { request: { capability: "solve_flowsheet", input: { project: file } }, blocks: ["E2"] }, cut = buildSection(request, { blocks, result: r }), part = run(cut.request); assert.equal(part.outcome, "ok");
  close(part.value.blocks.E2.sizing.area_m2, r.value.blocks.E2.sizing.area_m2, 1e-7, "the heater alone, cut from the plant");
});

test("the Heat exchanger workspace: design, rating back, the sides renamed with the mode, tables", () => {
  const hx = normalizeHx({ process: { flow: 400, T_K: 300, P_kPa: 400, T_out_K: 340 }, U: { source: "tubes", tubes: { film: { process: { tubeSide: { tubes: TUBES } }, utility: { h: 8000 }, wall: { k_W_mK: 60 } } } } });
  const d = hxCalc(BT, hx).result, rated = normalizeHx({ task: "rating", U: { tubes: withLength(hx.U.tubes, d.tubes.length_m) } }, hx);
  close(hxCalc(BT, rated).result.duty_kW, d.duty_kW, 1e-6, "duty"); close(tubesOuterArea(rated.U.tubes), d.area_m2, 1e-6, "area");
  assert.deepEqual(Object.keys(normalizeHx({ mode: "two" }, hx).U.tubes.film), ["cold", "hot", "wall"]);
  assert.deepEqual(hxTables(d, { tFmt: x => x, tUnit: "K" }).map(t => t.name), ["Zones", "Tubes", "Resistances", "Uncertainty", "Tube zones"]);
  assert.match(exchangerTubesText(d.tubes), /holds the exchanger back most/);
});

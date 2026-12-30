// The inside of an exchanger's tubes (src/units/tube-side.js; proposal 0031, step B1) against Example 7.3 of Lienhard and Lienhard, an independent
// calculation (validation/python/reference_tube_side.py → validation/fixtures/tube-side.json) and measured conductivities of liquid mixtures.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as CHEPTA from "../src/index.js";
import { tubeFilm, laminarNusselt } from "../src/units/tube-side.js";
import { mixtureConductivity } from "../src/units/kinetic-reactors.js";
import { liLiquidConductivity, LIQUID_CONDUCTIVITY_ERROR } from "../src/thermo/liquid-conductivity.js";
import { resultSummary } from "../src/api/mcp.js";
import { mixtures, spread, RULES } from "../validation/liquid_transport_check.mjs";

const { tubeSide, system, stream, run } = CHEPTA;
const load = p => JSON.parse(readFileSync(new URL(p, import.meta.url)));
const ref = load("../validation/fixtures/tube-side.json");
const near = (a, b, rel, what) => assert.ok(Math.abs(a / b - 1) <= rel, `${what}: ${a} against ${b}`);
const water = system({ components: ["water"], model: "ideal" });
const nitrogen = system({ components: ["nitrogen"], model: "PR" });
const TUBES = { D_i_m: 0.0157, D_o_m: 0.01905, length_m: 4.88, per_pass: 100, passes: 4, roughness_m: 1.5e-6 };
const codes = r => r.warnings.map(w => w.code);
const waterAt = (kg_s, T_K = 303.15, P_kPa = 500) => stream(water, { flow_kg_h: { water: kg_s * 3600 }, T_K, P_kPa });
const geometry = c => ({ D_i_m: c.D, length_m: c.L, per_pass: c.per_pass, passes: c.passes, roughness_m: c.rough });

test("Example 7.3 of Lienhard and Lienhard: with the book's properties, and with CHEPTA's water", () => {
  const c = ref.given[0], o = { stream: waterAt(21.5, 323.15), tubes: geometry(c), T_wall_K: 363.15 };
  const book = tubeSide(water, { ...o, properties: { rho_kg_m3: c.rho, mu_Pa_s: c.mu, mu_wall_Pa_s: c.mu_wall, k_W_mK: c.k, cp_J_kgK: c.cp } });
  assert.equal(book.velocity_m_s.toFixed(3), "1.924");
  near(book.Re, 412300, 2e-3, "Re"); near(book.Nu, 1570, 3e-3, "Nu"); near(book.h_W_m2K, 8400, 3e-3, "h"); near(book.f_darcy, 0.0119, 3e-3, "f");
  const own = tubeSide(water, o);
  near(own.h_W_m2K, 8400, 0.02, "h with CHEPTA's water"); near(own.Re, 412300, 0.02, "Re");
});

test("single tubes with given properties are the independent reference's", () => {
  for (const c of ref.given) {
    const sys = c.gas ? nitrogen : water, kg = c.mass_kg_s * 3600;
    const s = stream(sys, { flow_kg_h: c.gas ? { nitrogen: kg } : { water: kg }, T_K: c.T, P_kPa: c.gas ? 500 : 2000 });
    const r = tubeSide(sys, { stream: s, tubes: geometry(c), T_wall_K: c.Tw, properties: { rho_kg_m3: c.rho, mu_Pa_s: c.mu, k_W_mK: c.k, cp_J_kgK: c.cp, ...(c.mu_wall ? { mu_wall_Pa_s: c.mu_wall } : {}) } });
    for (const [a, b] of [["Re", "Re"], ["Nu", "Nu"], ["h_W_m2K", "h"], ["f_darcy", "f"], ["velocity_m_s", "u"]]) near(r[a], c.result[b], 1e-9, `${c.name}, ${a}`);
    near(r.dP_kPa.friction, c.result.friction_kPa, 1e-9, c.name); near(r.dP_kPa.returns + 1, c.result.returns_kPa + 1, 1e-9, c.name);
    assert.equal(r.regime, c.result.Re < 2300 ? "laminar" : c.result.Re <= 3500 ? "transition" : "turbulent");
  }
});

test("water from 10 to 120 °C against CoolProp's IAPWS properties: within 1 %", () => {
  for (const c of ref.water) {
    const r = tubeSide(water, { stream: waterAt(c.mass_kg_s, c.T), tubes: geometry(c), T_wall_K: c.Tw });
    near(r.h_W_m2K, c.result.h, 0.01, c.name); near(r.dP_kPa.total, c.result.friction_kPa + c.result.returns_kPa, 0.01, `${c.name}, pressure drop`);
  }
});

test("the mixing rules: Mason and Saxena on the book's air, Li on the open library's example", () => {
  const a = ref.air, k = mixtureConductivity(a.x, a.k, a.mu, a.M);
  near(k, a.result, 1e-12, "air"); near(k, .02531, 1e-3, "the book's air");
  near(liLiquidConductivity(ref.li.x.map((v, i) => v * ref.li.V[i]), ref.li.k), ref.li.result, 1e-12, "Li");
  near(liLiquidConductivity([1, 3], [.2, .2]), .2, 1e-12, "two liquids with one conductivity");
  assert.throws(() => liLiquidConductivity([1, 1], [.2, 0]), { code: "BAD_INPUT" });
});

test("measured liquid mixtures: the errors that the results state, and Li's rule the best for water", () => {
  const all = mixtures(load("../validation/data/transport/liquid_conductivity.json").sets);
  assert.equal(all.length, 907);
  for (const [name, wet] of [["water", true], ["other", false]]) {
    const part = all.filter(m => m.set.components.includes("water") === wet), of = rule => spread(part.map(m => 100 * (RULES[rule](m) / m.measured - 1)));
    const s = of("Li"), said = LIQUID_CONDUCTIVITY_ERROR[name];
    assert.ok(s.mean <= said.mean + 0.05 && s.p95 <= said.p95 + 0.05 && s.max <= said.max, `${name}: ${JSON.stringify(s)}`);
    if (wet) for (const other of ["power law", "Filippov", "mole average"]) assert.ok(of(other).mean > s.mean, other);
  }
  // not used for the choice of the rule: water with two glycols (Deng and Zhang 2021), alcohols and toluene (Ogiwara et al. 1982, 1985)
  assert.ok(spread(all.filter(m => m.set.kind === "article").map(m => 100 * (RULES.Li(m) / m.measured - 1))).max < 6);
});

test("the borders: a jump at Re 2300, none in the coefficient at 3500, small ones in the friction", () => {
  const f = (Re, Pr = 6.1, LD = 300) => tubeFilm({ Re, Pr, D_L: 1 / LD, gas: false });
  near(f(2300).Nu / f(2299.999).Nu, 2.57, 0.01, "water, tubes 300 diameters long");
  near(f(3500.001).Nu, f(3500).Nu, 1e-5, "3500");
  assert.ok(Math.abs(f(3500.001).f / f(3500).f - 1) < 0.02 && Math.abs(f(2000).f / f(1999.999).f - 1) < 0.002);
  near(laminarNusselt(1e-3), 3.657, 1e-4, "a very long tube");
  // the warning names both values; between 2000 and 2300 as well
  const at = Re => tubeSide(water, { stream: waterAt(Re * 7.97e-4 * Math.PI * .0157 / 4 * 100), tubes: TUBES });
  for (const Re of [2100, 2900]) {
    const r = at(Re), w = r.warnings.find(x => x.code === "FLOW_TRANSITION");
    assert.ok(w.h_laminar_W_m2K < w.h_turbulent_W_m2K); near(r.h_W_m2K, Re < 2300 ? w.h_laminar_W_m2K : w.h_turbulent_W_m2K, 1e-9, `Re ${Re}`);
  }
  assert.ok(!codes(at(1500)).includes("FLOW_TRANSITION") && !codes(at(5000)).includes("FLOW_TRANSITION"));
});

// Until 2026-12-30 water with ethanol carried the warning; its viscosity is fitted to measured mixtures now (test/liquid-viscosity.test.js), so the warning is tested with water and propionic acid, a pair without a measurement.
test("water mixtures: Li's rule with its error, the viscosity's warning only where nothing was measured, and not with your own", () => {
  const at = (id, o = {}) => { const sys = system({ components: ["water", id], model: "NRTL" }); return tubeSide(sys, { stream: stream(sys, { flow_kg_h: { water: 50000, [id]: 50000 }, T_K: 310.15, P_kPa: 300 }), tubes: TUBES, ...o }); };
  const r = at("ethanol");
  assert.match(r.properties.how.k_W_mK, /Li's rule .*worst 30 %/); assert.match(r.properties.how.mu_Pa_s, /fitted to measured mixtures/);
  assert.ok(r.properties.k_W_mK > .17 && r.properties.k_W_mK < .62 && !codes(r).includes("WATER_MIXTURE_VISCOSITY"));
  near(r.h_W_m2K, at("ethanol", { properties: { mu_Pa_s: 1.64e-3 } }).h_W_m2K, .01, "with the measured viscosity");
  const q = at("propionic-acid"), w = q.warnings.find(x => x.code === "WATER_MIXTURE_VISCOSITY");
  assert.ok(w.h_worst_W_m2K < q.h_W_m2K && q.h_W_m2K < w.h_best_W_m2K);
  const given = at("propionic-acid", { T_wall_K: 330, properties: { mu_Pa_s: q.properties.mu_Pa_s * 1.52 } });
  assert.ok(!codes(given).includes("WATER_MIXTURE_VISCOSITY")); assert.ok(given.notes.some(n => /viscosity.*the one at the wall/.test(n)));
  near(given.h_W_m2K, w.h_worst_W_m2K, 1e-9, "the value the warning gave");
});

test("a component without a record: refused, a trace left out by name, your own values taken", () => {
  const sys = system({ components: ["water", "glucose"], model: "ideal" }), s = g => stream(sys, { flow_kg_h: { water: 100000, glucose: g }, T_K: 310, P_kPa: 300 });
  assert.throws(() => tubeSide(sys, { stream: s(20000), tubes: TUBES }), e => e.code === "MISSING_DATA" && /Glucose is 16\.7 % .*k_W_mK/i.test(e.message));
  assert.match(tubeSide(sys, { stream: s(500), tubes: TUBES }).warnings.find(w => w.code === "TRACE_LEFT_OUT").message, /Glucose/);
  const own = tubeSide(sys, { stream: s(20000), tubes: TUBES, properties: { rho_kg_m3: 1060, mu_Pa_s: 1.2e-3, k_W_mK: .58, cp_J_kgK: 3800 } });
  assert.equal(own.properties.how.k_W_mK, "your own value"); assert.ok(own.h_W_m2K > 0);
});

test("gases: Mason and Saxena, the warning above 10 bar, a gas that loses much of its pressure", () => {
  const sys = system({ components: ["nitrogen", "hydrogen"], model: "PR" }), s = (P_kPa, F = 100) => stream(sys, { flow_kmol_h: { nitrogen: F, hydrogen: F }, T_K: 450, P_kPa });
  const low = tubeSide(sys, { stream: s(900), tubes: TUBES }), high = tubeSide(sys, { stream: s(1100), tubes: TUBES });
  assert.match(low.properties.how.k_W_mK, /Mason and Saxena/);
  assert.ok(!codes(low).includes("LOW_PRESSURE_TRANSPORT") && codes(high).includes("LOW_PRESSURE_TRANSPORT"));
  assert.ok(codes(low).includes("OUT_OF_RANGE") && low.Pr < 0.6 && low.extrapolations.length === 1);   // hydrogen-rich: Pr below Gnielinski's 0.6
  assert.throws(() => CHEPTA.withRangePolicy({ strictRanges: true }, () => tubeSide(sys, { stream: s(900), tubes: TUBES })), { code: "OUT_OF_RANGE" });
  const long = { ...TUBES, per_pass: 10 }, fast = tubeSide(sys, { stream: s(900, 40), tubes: long });
  assert.ok(codes(fast).includes("GAS_EXPANDS") && fast.dP_kPa.total > 90);
  assert.throws(() => tubeSide(sys, { stream: s(900, 400), tubes: long }), /more than the pressure of the stream/);
});

test("refused with the reason: boiling and condensing, two liquids, wrong input", () => {
  const boil = stream(water, { flow_kmol_h: { water: 100 }, P_kPa: 101.325, VF: 0.3 });
  assert.throws(() => tubeSide(water, { stream: boil, tubes: TUBES }), e => e.code === "NOT_AVAILABLE" && e.details.reason === "TWO_PHASE_TUBE_SIDE" && /part vapour/.test(e.message));
  const two = system({ components: ["water", "1-butanol"], model: "NRTL" });
  assert.throws(() => tubeSide(two, { stream: stream(two, { flow_kmol_h: [80, 20], T_K: 300, P_kPa: 200 }), tubes: TUBES }), /two liquids/);
  const o = { stream: waterAt(30), tubes: TUBES };
  for (const [bad, re] of [[{ tubes: { ...TUBES, D_i_m: 0 } }, /inner diameter/], [{ tubes: { ...TUBES, passes: 1.5 } }, /whole number/], [{ tubes: { ...TUBES, D_o_m: .01 } }, /larger/],
    [{ tubes: { ...TUBES, diameter: 1 } }, /unknown "diameter"/], [{ properties: { k: 1 } }, /unknown "k"/], [{ wall: 1 }, /unknown "wall"/], [{ stream: null }, /give a stream/], [{ properties: { mu_wall_Pa_s: 1e-3 } }, /needs the wall temperature/]]) {
    assert.throws(() => tubeSide(water, { ...o, ...bad }), e => e.code === "BAD_INPUT" && re.test(e.message), String(re));
  }
  assert.throws(() => tubeSide(two, o), /another system/);
});

test("boiling or condensing at the wall, and velocities far from the usual ones, are said", () => {
  assert.ok(codes(tubeSide(water, { stream: waterAt(30, 360, 101.325), tubes: TUBES, T_wall_K: 385 })).includes("BOILS_AT_WALL"));
  const steam = stream(water, { flow_kg_h: { water: 3000 }, T_K: 390, P_kPa: 101.325 });
  assert.ok(codes(tubeSide(water, { stream: steam, tubes: TUBES, T_wall_K: 350 })).includes("CONDENSES_AT_WALL"));
  const v = kg => codes(tubeSide(water, { stream: waterAt(kg), tubes: TUBES }));
  assert.ok(v(12).includes("VELOCITY_LOW")); assert.deepEqual(v(35), []); assert.ok(v(70).includes("VELOCITY_HIGH"));
});

test("the results explain themselves: regime, what holds the coefficient down, twice the flow", () => {
  const r = tubeSide(water, { stream: waterAt(35), tubes: TUBES }), twice = tubeSide(water, { stream: waterAt(70), tubes: TUBES });
  assert.match(r.explanation[0], /^Turbulent flow .*thin layer at the wall/);
  near(r.if_flow_doubled.h_factor, twice.h_W_m2K / r.h_W_m2K, 1e-9, "h"); near(r.if_flow_doubled.dP_factor, twice.dP_kPa.total / r.dP_kPa.total, 1e-9, "pressure drop");
  near(r.h_outside_W_m2K, r.h_W_m2K * .0157 / .01905, 1e-12, "outer surface");
  assert.match(tubeSide(water, { stream: waterAt(1.5), tubes: TUBES, T_wall_K: 330 }).explanation[0], /layers that do not mix/);
});

test("as a request and in words", () => {
  const request = load("../examples/tube-side-water.json"), r = run(request);
  assert.equal(r.outcome, "ok", r.error?.message);
  assert.match(resultSummary(r), /^tube_side: ok\. Coefficient inside the tubes: \d+ W/);
  assert.equal(run({ ...request, input: { ...request.input, tubes: {} } }).outcome, "invalid_input");
});

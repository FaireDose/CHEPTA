// The viscosity of liquid mixtures (src/thermo/liquid-viscosity.js) against measured values (validation/data/transport/liquid_viscosity.json),
// and what the units do with it. The fit and the tests on values held back: validation/liquid_viscosity_fit.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as CHEPTA from "../src/index.js";
import { liquidMixtureViscosity, liquidViscosityOf, viscosityPair, generalRange, LIQUID_VISCOSITY } from "../src/thermo/liquid-viscosity.js";
import { points, spread, asPair, fitPair } from "../validation/liquid_viscosity_fit.mjs";

const { system, stream, runUnit, sizeDecanter } = CHEPTA;
const all = points(JSON.parse(readFileSync(new URL("../validation/data/transport/liquid_viscosity.json", import.meta.url))).sets);
const calc = p => liquidMixtureViscosity(p.ids, p.x, p.T, { mu: i => p.mu[i], V: i => p.V[i] });
const near = (a, b, rel, what = "") => assert.ok(Math.abs(a / b - 1) <= rel, `${what}: ${a} against ${b}`);
const nrtl = components => system({ components, model: "NRTL" });

test("measured mixtures: much closer with water, closer without, and three components that no fit has seen", () => {
  const part = (n, wet) => all.filter(p => (n === 2 ? p.ids.length === 2 : p.ids.length > 2) && p.ids.includes("water") === wet);
  // [components, with water, number of values, mean and 95 of 100 now, mean and 95 of 100 with the logarithms alone], in %
  for (const [n, wet, count, mean, p95, was, was95] of [[2, true, 3645, 5.7, 19, 43.3, 76], [2, false, 18384, 3.4, 11, 14.6, 42.6], [3, true, 1110, 10.8, 30, 42.3, 73], [3, false, 2094, 6, 20, 14.3, 31.3]]) {
    const pts = part(n, wet), s = spread(pts.map(p => Math.log(calc(p).mu) - p.y)), old = spread(pts.map(p => p.ln0 - p.y));
    assert.equal(pts.length, count);
    assert.ok(s.mean <= mean && s.p95 <= p95, `${n} components, water ${wet}: ${JSON.stringify(s)}`);
    near(old.mean, was, .01); near(old.p95, was95, .02);
  }
});

test("the range given with the result holds for 9 of 10 measured values", () => {
  let inside = 0;
  for (const p of all) { const r = calc(p), q = Math.exp(p.y) / r.mu; if (q >= r.range[0] - 1e-9 && q <= r.range[1] + 1e-9) inside++; }
  assert.ok(inside / all.length > 0.9, String(inside / all.length));
});

test("the shipped numbers are the fit's", () => {
  for (const [a, b] of [["acetone", "methanol"], ["1-propanol", "n-hexane"], ["acetone", "chloroform"]]) {
    const r = viscosityPair(a, b); if (!r) continue;
    const f = fitPair(asPair(all.filter(p => p.ids.length === 2 && p.ids.includes(a) && p.ids.includes(b)), r.b), [0, 0, 0, 0]);
    assert.deepEqual(f.p, r.p); assert.equal(f.k, r.k);
  }
  assert.ok(viscosityPair("acetone", "methanol") && viscosityPair("water", "ethanol") && !viscosityPair("water", "furfural"));
  for (const [key, r] of Object.entries(LIQUID_VISCOSITY.pairs)) {
    assert.equal(key, `${r.a}|${r.b}`); assert.ok(r.articles.length && r.n >= 8 && r.k > 0 && r.p.every(Number.isFinite) && r.T[0] <= r.T[1], key);
    if (r.b === "water") assert.fail("water is always the first of a pair");
  }
});

test("the equation by hand, its ends and its order", () => {
  const T = 330, mu = [5e-4, 6e-4], V = [18, 58], r = viscosityPair("water", "ethanol"), x = .3;
  const phi = r.k * x / (1 - x + r.k * x), w = 1 - phi, D = phi * w * (r.p[0] + r.p[1] * (w - phi) + r.p[2] * (w - phi) ** 2) * Math.exp(r.p[3] * 1000 * (1 / T - 1 / 298.15));
  const f = (ids, xs, m) => liquidMixtureViscosity(ids, xs, T, { mu: i => m[i], V: i => V[i] });
  near(f(["water", "ethanol"], [.7, .3], mu).mu, 5e-4 ** .7 * 6e-4 ** .3 * Math.exp(D), 1e-12);
  near(f(["ethanol", "water"], [3, 7], [6e-4, 5e-4]).mu, f(["water", "ethanol"], [.7, .3], mu).mu, 1e-12, "the other order, another scale");
  assert.equal(f(["water", "ethanol"], [1, 0], mu).mu.toPrecision(12), (5e-4).toPrecision(12)); assert.equal(f(["water", "ethanol"], [1, 0], mu).kind, "pure");
  near(f(["water", "ethanol"], [1 - 1e-7, 1e-7], mu).mu, 5e-4, 1e-5, "a trace changes nothing");
  // a third component at a trace: the binary mixture
  const three = liquidMixtureViscosity(["water", "ethanol", "acetone"], [.7, .3, 1e-9], T, { mu: i => [5e-4, 6e-4, 2e-4][i], V: i => [18, 58, 74][i] });
  near(three.mu, f(["water", "ethanol"], [.7, .3], mu).mu, 1e-6);
});

test("how sure: fitted, the general rule for water, far from the measured temperatures, no water", () => {
  const at = (ids, x, T) => liquidViscosityOf(nrtl(ids), x, T);
  const ethanol = at(["water", "ethanol"], [.719, .281], 310.15);   // equal masses, 37 °C; the articles at 35 and 40 °C give 1.62 to 1.69 mPa s
  assert.ok(ethanol.kind === "fitted" && !ethanol.unsure && ethanol.mu > 1.6e-3 && ethanol.mu < 1.7e-3, String(ethanol.mu));
  const furfural = at(["water", "furfural"], [.9, .1], 350);
  assert.ok(furfural.kind === "general" && furfural.unsure && /water \+ furfural/.test(furfural.pairs[0]));
  assert.ok(!at(["water", "furfural"], [.995, .005], 350).unsure, "a little of it is not uncertain");
  assert.ok(generalRange(0)[0] > .9 && generalRange(5)[0] === LIQUID_VISCOSITY.general.range[0]);
  const formic = at(["water", "formic-acid"], [.6, .4], 292.15), hot = at(["water", "formic-acid"], [.6, .4], 360);   // measured at one temperature
  assert.ok(!formic.unsure && hot.unsure && /outside the measured temperatures/.test(hot.how));
  assert.equal(at(["benzene", "toluene"], [.5, .5], 300).kind, "logarithms");
  // the two liquids of a partly miscible pair: each on its own side, finite and between sensible bounds
  for (const x of [[.98, .02], [.49, .51]]) { const r = at(["water", "1-butanol"], x, 298.15); assert.ok(r.mu > 8e-4 && r.mu < 5e-3, String(r.mu)); }
  // it fades as the liquid gets hotter and never turns round
  const excess = T => { const s = nrtl(["water", "ethanol"]), m = liquidViscosityOf(s, [.7, .3], T).mu, a = liquidViscosityOf(s, [1, 0], T).mu, b = liquidViscosityOf(s, [0, 1], T).mu; return Math.log(m) - .7 * Math.log(a) - .3 * Math.log(b); };
  const e = [280, 320, 360, 400, 440].map(excess); for (let i = 1; i < e.length; i++) assert.ok(e[i] < e[i - 1] && e[i] > 0);
});

test("the Pipe and the decanter use it; the user's own viscosity wins", () => {
  const spec = { length_m: 100, diameter_m: .05, roughness_m: 5e-5 }, s = nrtl(["water", "ethanol"]), inlets = { in: stream(s, { flow_kg_h: { water: 5000, ethanol: 5000 }, T_K: 310.15, P_kPa: 500 }) };
  const r = runUnit("pipe", { sys: s, inlets, spec }), own = runUnit("pipe", { sys: s, inlets, spec: { ...spec, viscosity_Pa_s: 1.64e-3 } });
  near(r.state.dP_kPa, own.state.dP_kPa, .005, "with the measured viscosity"); assert.ok(r.state.dP_kPa > 55.5);   // 51.1 kPa with the logarithms alone
  assert.ok(r.notes.some(n => /viscosity: fitted to measured mixtures/.test(n)) && !(r.warnings ?? []).length);
  const f = nrtl(["water", "furfural"]), wet = o => runUnit("pipe", { sys: f, inlets: { in: stream(f, { flow_kmol_h: { water: 3, furfural: 100 }, T_K: 360, P_kPa: 500 }) }, spec: { ...spec, ...o } });
  const g = nrtl(["water", "propionic-acid"]), acid = o => runUnit("pipe", { sys: g, inlets: { in: stream(g, { flow_kmol_h: [300, 100], T_K: 330, P_kPa: 500 }) }, spec: { ...spec, ...o } });
  assert.equal(acid({}).warnings[0].code, "WATER_MIXTURE_VISCOSITY"); assert.ok(!(acid({ viscosity_Pa_s: 1e-3 }).warnings ?? []).length);
  assert.ok(!(wet({}).warnings ?? []).some(w => w.code === "WATER_MIXTURE_VISCOSITY"), "furfural with little water");
  const b = nrtl(["water", "1-butanol"]), drum = runUnit("flash", { sys: b, inlets: { in: stream(b, { flow_kmol_h: [80, 20], T_K: 300, P_kPa: 101.325 }) }, spec: { T_K: 300, P_kPa: 101.325 } });
  const d = sizeDecanter(drum, { sys: b });
  assert.match(d.basis.viscosityRule, /light: .*general rule for water.*heavy: /); assert.ok(d.notes.some(n => /viscosity of the light liquid is uncertain/.test(n)));
});

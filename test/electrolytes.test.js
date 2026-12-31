// Ions in water (proposal 0035, steps E1 and E2; src/thermo/electrolyte/, src/data/ions.json, src/data/pitzer.json).
//
// Compared with printed evaluated tables (validation/data/electrolytes/: Hamer and Wu 1972, Goldberg 1981, Goldberg and
// Nuttall 1978, Staples and Nuttall 1977, Staples 1981, Pitzer, Peiper and Busey 1984), with measured sets of the ThermoML
// Archive that were not fitted, and with two independent calculations of mixtures (validation/fixtures/electrolytes.json:
// PHREEQC 3.8.6 and validation/python/reference_pitzer.py).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  ionModel, ionActivities, listIons, listSalts, ionsOf, dissociation, formationReaction, reactionBalance, checkReaction, findComponent,
  listComponents, createSystem, withRangePolicy, isCheptaError, steam, runFlowsheet,
} from "../src/index.js";
import { parseSpecies, parseFormula } from "../src/thermo/formula.js";
import { debyeHueckel } from "../src/thermo/electrolyte/water.js";
import { jFunction, LIMITS, pitzerModel } from "../src/thermo/electrolyte/pitzer.js";

const read = f => JSON.parse(readFileSync(new URL(`../${f}`, import.meta.url)));
const D = "validation/data/electrolytes/";
const ions = read("src/data/ions.json"), pitzer = read("src/data/pitzer.json"), sources = read("src/data/sources.json").sources;
const tables = read(`${D}activity_25C.json`).salts, nacl = read(`${D}nacl_temperature.json`), nbs = read(`${D}nbs1982.json`);
const thermoml = read(`${D}thermoml_sets.json`), fixture = read("validation/fixtures/electrolytes.json");
const MW = 0.018015268, T25 = 298.15;
const throwsCode = (fn, code, re) => assert.throws(fn, e => isCheptaError(e) && e.code === code && (!re || re.test(e.message)), String(re));
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} against ${b} (allowed ${tol})`);

// the ions of a salt written as a formula of the tables: "(NH4)2SO4" -> { "NH4+": 2, "SO4-2": 1 }
const PAIR = Object.fromEntries(pitzer.pairs.filter(p => tables[p.checked?.salt] && p.checked.salt !== "H2SO4").map(p => {
  const zc = ions.species[p.cation].charge, za = -ions.species[p.anion].charge, g = zc === za ? zc : 1;
  return [p.checked.salt, { [p.cation]: za / g, [p.anion]: zc / g }];
}));
/** phi and the mean activity coefficient of one fully dissociated salt */
function salt(name, m, T = T25) {
  const nu = PAIR[name], ids = Object.keys(nu), k = Object.values(nu);
  const r = ionModel("PITZER", ids).evaluate(T, k.map(v => v * m));
  return { phi: r.osmotic, gamma: Math.exp((k[0] * r.lnGamma[0] + k[1] * r.lnGamma[1]) / (k[0] + k[1])) };
}

test("a formula may carry a charge; one that can be read in two ways is refused with the right spelling", () => {
  for (const [f, atoms, charge] of [["SO4-2", { S: 1, O: 4 }, -2], ["Na+", { Na: 1 }, 1], ["NH4+", { N: 1, H: 4 }, 1], ["NO3-", { N: 1, O: 3 }, -1],
    ["Ca^2+", { Ca: 1 }, 2], ["Ca^+2", { Ca: 1 }, 2], ["SO4^2-", { S: 1, O: 4 }, -2], ["H2O", { H: 2, O: 1 }, 0], ["C6H5O7-3", { C: 6, H: 5, O: 7 }, -3], ["I3^-", { I: 3 }, -1]]) {
    assert.deepEqual(parseSpecies(f), { atoms, charge }, f);
  }
  assert.throws(() => parseSpecies("Ca2+"), /two ways.*"Ca\+2".*"Ca\^2\+"/);
  assert.throws(() => parseSpecies("SO42-"), /"SO4-2"/);
  assert.throws(() => parseSpecies("Na+0"), /charge of zero/);
  assert.throws(() => parseFormula("Na+"), /cannot read/);   // a component's formula never carries a charge
});

test("a reaction's charge is balanced like its elements; with ions it needs the phase aqueous (test/ion-reactions.test.js)", () => {
  assert.equal(reactionBalance({ "HSO4-": -1, "H+": 1, "SO4-2": 1 }).text, "balanced: H O S and charge");
  const b = reactionBalance({ "HCO3-": -1, "OH-": 1, "carbon-dioxide": 1 });
  assert.ok(b.ok);
  const wrong = reactionBalance({ "SO4-2": -1, "H+": -1, "HSO4-": 2 });
  assert.equal(wrong.ok, false);
  const onlyCharge = reactionBalance({ "Ca+2": -1, "CO3-2": 1, "carbon-dioxide": -1, "Mg+2": 1, "HCO3-": 0 });
  assert.equal(onlyCharge.charge, -2);
  assert.match(reactionBalance({ "H+": -2, hydrogen: 1 }).text, /not balanced: charge -2 \(the products are more negative\)/);
  throwsCode(() => checkReaction({ id: "x", stoichiometry: { "H+": -2, hydrogen: 1 }, phase: "liquid" }), "BAD_INPUT", /charge -2/);
  throwsCode(() => checkReaction({ id: "n", stoichiometry: { "H+": -1, "OH-": -1, water: 1 }, phase: "liquid" }), "BAD_INPUT", /H\+, OH- are ions.*give the reaction the phase "aqueous"/);
});

test("the 15 salts, acids and bases: neutral, their ions add up to their formula, and they are listed as components only when asked for", () => {
  const salts = listSalts();
  assert.equal(salts.length, 15);
  const known = new Set(listComponents().map(c => c.id));
  for (const s of salts) {
    const sum = {};
    let q = 0;
    for (const [ion, nu] of Object.entries(s.ions)) {
      const p = parseSpecies(ions.species[ion].formula);
      q += nu * p.charge;
      for (const [el, k] of Object.entries(p.atoms)) sum[el] = (sum[el] ?? 0) + nu * k;
    }
    assert.equal(q, 0, `${s.name}: neutral`);
    assert.deepEqual(Object.entries(sum).sort(), Object.entries(parseFormula(s.formula)).sort(), s.name);
    assert.ok(!known.has(s.id), s.id);
    for (const key of [s.id, s.name, s.formula, s.cas]) assert.equal(findComponent(key), s.id);   // step E4 (test/electrolyte-flash.test.js)
  }
  throwsCode(() => findComponent("Na+"), "NOT_AVAILABLE", /is an ion/);
  assert.throws(() => runFlowsheet({ components: ["water", "caustic soda"], thermo: { model: "NRTL" }, blocks: [], streams: [] }), /not ready|no blocks|block/i);
  assert.deepEqual(ionsOf({ "ammonium sulfate": 2, NaCl: 1 }), { "NH4+": 4, "SO4-2": 2, "Na+": 1, "Cl-": 1 });
  throwsCode(() => ionsOf({ benzene: 1 }), "BAD_INPUT", /not a salt, acid or base/);
});

test("formation data: the rows of dissolved salts in the NBS tables are the sums of CHEPTA's ions", () => {
  for (const [f, state, Hf, Gf] of nbs.rows.filter(r => r[1] === "ai")) {
    const pair = pitzer.pairs.filter(p => p.anion !== "HSO4-").map(p => ({ [p.cation]: Math.abs(ions.species[p.anion].charge), [p.anion]: ions.species[p.cation].charge }))
      .find(nu => JSON.stringify(Object.entries(sumAtoms(nu)).sort()) === JSON.stringify(Object.entries(parseFormula(f)).sort()));
    assert.ok(pair, `${f} (${state})`);
    let H = 0, G = 0;
    for (const [ion, nu] of Object.entries(pair)) { H += nu * ions.species[ion].formation.Hf_J_mol; G += nu * ions.species[ion].formation.Gf_J_mol; }
    near(H / 1000, Hf, 0.06, `${f}: enthalpy of formation`);
    near(G / 1000, Gf, 0.08, `${f}: Gibbs energy of formation`);
  }
  function sumAtoms(nu) {
    const out = {};
    for (const [ion, k] of Object.entries(nu)) for (const [el, n] of Object.entries(parseSpecies(ion).atoms)) out[el] = (out[el] ?? 0) + k * n;
    return out;
  }
});

test("dissociation constants: formation data against Goldberg et al. 2002, and water against IAPWS R11-24", () => {
  near(formationReaction({ H2O: -1, "H+": 1, "OH-": 1 }).log10K, -13.995, 0.001, "water, from the NBS tables");
  for (const [id, tolK, tolH] of [["ammonia", 0.01, 0.5], ["carbonate-1", 0.02, 1.6], ["carbonate-2", 0.02, 0.3], ["sulfate-2", 0.02, 0.6]]) {
    const r = ions.reactions.find(x => x.id === id), f = formationReaction(r.stoichiometry);
    near(-f.log10K, r.pK, tolK, `${id}: pK`);
    near(f.dH_J_mol / 1000, r.dH_J_mol / 1000, tolH, `${id}: enthalpy`);
    near(dissociation(id, T25).lnK, -r.pK * Math.LN10, 1e-12, `${id} at 25 degC`);
    // the equation that goes with the Pitzer numbers, over the range of both
    if (r.with_pitzer) for (const T of [278.15, 298.15, 323.15]) near(dissociation(id, T, { model: "PITZER" }).log10K, dissociation(id, T).log10K, 0.04, `${id} at ${T} K, two equations`);
    const h = 0.01, slope = (dissociation(id, 310 + h).lnK - dissociation(id, 310 - h).lnK) / (2 * h);
    near(dissociation(id, 310).dlnK_dT, slope, 1e-8, `${id}: slope`);
  }
  // IAPWS R11-24, eqns 2 to 4 and Table 1; checked with its Table 2
  const pKw = (T, rho) => {
    const Z = rho * Math.exp(-0.702132 + 8681.05 / T - 24145.1 / T ** 2 * rho ** (2 / 3));
    return -12 * (Math.log10(1 + Z) - Z / (Z + 1) * rho * (0.813876 - 51.4471 / T - 0.46992 * rho))
      + 0.61415 + 48251.33 / T - 67707.93 / T ** 2 + 10102100 / T ** 3 + 2 * Math.log10(0.018015268);
  };
  near(pKw(300, 1), 13.906672, 1e-6, "IAPWS Table 2, 300 K");
  near(pKw(600, 0.7), 11.147093, 1e-6, "IAPWS Table 2, 600 K");
  for (const t of [0.01, 25, 50, 75, 99, 150, 199]) {
    const T = t + 273.15;
    near(-dissociation("water", T).log10K, pKw(T, steam(T, t < 100 ? 101.325 : 1600).rho_kg_m3 / 1000), 0.007, `water at ${t} degC`);
  }
  near(dissociation("water", T25).dH_J_mol / 1000, 55.836, 0.15, "heat of the dissociation of water, NBS tables");
  for (const r of ions.reactions) {   // every reaction is balanced in elements and charge
    const sum = {};
    let q = 0;
    for (const [s, nu] of Object.entries(r.stoichiometry)) {
      const p = parseSpecies(s);
      q += nu * p.charge;
      for (const [el, k] of Object.entries(p.atoms)) sum[el] = (sum[el] ?? 0) + nu * k;
    }
    assert.ok(q === 0 && Object.values(sum).every(v => v === 0), r.id);
  }
});

test("the Debye-Hueckel slope of water and its temperature derivative (Pitzer, Peiper and Busey 1984, Tables A-1 and A-3)", () => {
  for (const r of nacl.rows) {
    const d = debyeHueckel(r.t_C + 273.15);
    if (r.A_phi) near(d.A, r.A_phi, 0.0001, `A_phi at ${r.t_C} degC`);
    near(4 * d.T * d.dA_dT, r.AL_RT, 0.004, `A_L/RT at ${r.t_C} degC`);
  }
  for (const [t, a] of Object.entries(fixture.A_phi)) near(debyeHueckel(+t + 273.15).A / a, 1, 5e-5, `A_phi at ${t} degC, Python`);
  throwsCode(() => debyeHueckel(260), "OUT_OF_RANGE", /outside the range of the ion model/);
});

// The goal of proposal 0035: 1 % in phi and gamma from 0.1 to 4 mol/kg at 25 degC. The salts that miss it, with the largest
// deviation found (phi, gamma, in %): said plainly in docs/models/electrolytes.md. A change here is a change of what users get.
const MISSES = { Li2SO4: [1.3, 1.8], K2SO4: [1.9, 3.7], Na2SO4: [3.3, 3.4], Na2CO3: [1.1, 0], MgBr2: [0.6, 1.2], CaCl2: [1.1, 2.3], "Mg(NO3)2": [1.6, 2.1], LiCl: [0.5, 1.1] };

test("activity and osmotic coefficients of 28 salts at 25 degC: 1 % to 4 mol/kg, or the miss that is written down", () => {
  assert.equal(Object.keys(PAIR).length, 28);
  for (const [name, t] of Object.entries(tables)) {
    if (name === "H2SO4") continue;
    const [tp, tg] = MISSES[name] ?? [1, 1];
    let worst = [0, 0];
    for (const [m, phi, gamma] of t.rows.filter(r => r[0] <= 4 && r[0] >= 0.05)) {
      const s = salt(name, m);
      worst = [Math.max(worst[0], Math.abs(s.phi / phi - 1) * 100), gamma === null ? worst[1] : Math.max(worst[1], Math.abs(s.gamma / gamma - 1) * 100)];
    }
    assert.ok(worst[0] <= tp && worst[1] <= tg, `${name}: phi ${worst[0].toFixed(2)} % (${tp}), gamma ${worst[1].toFixed(2)} % (${tg})`);
    if (MISSES[name]) assert.ok(worst[0] > 1 || worst[1] > 1, `${name} meets the goal now: take it out of the list`);
  }
});

test("NaCl from 0 to 100 degC and to 6 mol/kg, and the temperature derivatives (Pitzer, Peiper and Busey 1984)", () => {
  for (const r of nacl.rows) {
    const T = r.t_C + 273.15;
    nacl.molality.forEach((m, i) => {
      const s = salt("NaCl", m, T);
      near(s.phi / r.phi[i], 1, 0.01, `phi, ${m} mol/kg, ${r.t_C} degC`);
      near(s.gamma / r.gamma[i], 1, 0.012, `gamma, ${m} mol/kg, ${r.t_C} degC`);
    });
  }
  // the slope with temperature that step E5 needs: d ln gamma / dT at 1 mol/kg from the printed A_L and the derivatives of beta
  const model = ionModel("PITZER", ["Na+", "Cl-"]);
  for (const r of nacl.rows.filter(x => x.t_C >= 25)) {
    const T = r.t_C + 273.15, g = (1 - Math.exp(-2)) / 4;   // I = 1, alpha = 2
    const dA = r.AL_RT / (4 * T), printed = -dA * (1 / 2.2 + 2 / 1.2 * Math.log(2.2)) + 2 * r.beta0_L * 1e-3 + 2 * r.beta1_L * 1e-3 * g + 3 * r.C_L * 1e-3;
    near(model.evaluate(T, [1, 1], { derivatives: true }).dlnGamma_dT[0], printed, 2.5e-4, `d ln gamma / dT at ${r.t_C} degC`);
  }
});

// pitzer.json with the original numbers of the U.S. Geological Survey, which the changed terms keep under "survey": PHREEQC has those
const NUMBERS = ["beta0", "beta1", "beta2", "Cphi", "psi", "survey"];
const original = p => (p.survey ? { ...Object.fromEntries(Object.entries(p).filter(([k]) => !NUMBERS.includes(k))), ...p.survey } : p);
const SURVEY = { ...pitzer, pairs: pitzer.pairs.map(original), psi: pitzer.psi.map(original) };

test("mixtures of up to 13 species, 25 to 100 degC: PHREEQC with the Survey's numbers, and the Python reference", () => {
  assert.equal(fixture.mixtures.length, 11);
  assert.deepEqual(pitzer.pairs.filter(p => p.survey).map(p => `${p.cation} ${p.anion}`), ["H+ Cl-", "H+ Br-", "H+ HSO4-", "H+ SO4-2", "Li+ OH-", "Na+ OH-", "Na+ Br-", "Na+ HCO3-", "Na+ CO3-2", "K+ OH-", "K+ Br-", "K+ SO4-2", "Mg+2 Cl-", "Ca+2 Cl-"]);
  for (const c of [...fixture.mixtures, ...fixture.own]) {
    const ids = Object.keys(c.molality), r = ionModel("PITZER", ids).evaluate(c.T_K, Object.values(c.molality));
    const o = c.phreeqc && pitzerModel(ids, SURVEY).evaluate(c.T_K, Object.values(c.molality));
    ids.forEach((s, i) => {
      near(r.lnGamma[i], c.reference.ln_gamma[s], 5e-5, `${c.name}: ${s}, Python`);
      if (c.phreeqc) near(o.lnGamma[i], c.phreeqc.ln_gamma[s], 3e-4, `${c.name}: ${s}, PHREEQC`);
    });
    near(r.lnWater, c.reference.ln_a_w, 1e-6, `${c.name}: water, Python`);
    near(r.osmotic, c.reference.osmotic, 1e-5, `${c.name}: osmotic coefficient`);
    if (c.phreeqc) near(o.lnWater, c.phreeqc.ln_a_w, 5e-6, `${c.name}: water, PHREEQC`);
  }
});

test("derivatives by composition and temperature, symmetry, Gibbs-Duhem, and pure water", () => {
  const ids = ["H+", "Na+", "Ca+2", "Cl-", "SO4-2", "HSO4-", "CO2", "Mg+2", "NO3-"], m = [0.5, 1.2, 0.3, 1.1, 0.4, 0.2, 0.1, 0.15, 0.2];
  const model = ionModel("PITZER", ids), n = ids.length;
  for (const T of [T25, 330]) {
    const r = model.evaluate(T, m, { derivatives: true });
    for (let j = 0; j < n; j++) {
      const h = 1e-5, p = m.slice(), q = m.slice();
      p[j] += h; q[j] -= h;
      const P = model.evaluate(T, p), Q = model.evaluate(T, q);
      for (let i = 0; i < n; i++) {
        near(r.dlnGamma_dm[i][j], (P.lnGamma[i] - Q.lnGamma[i]) / (2 * h), 1e-6, `d ln gamma ${ids[i]} / d m ${ids[j]}`);
        near(r.dlnGamma_dm[i][j], r.dlnGamma_dm[j][i], 1e-12, "symmetry");
      }
      near(r.dlnWater_dm[j], (P.lnWater - Q.lnWater) / (2 * h), 1e-8, `d ln a_w / d m ${ids[j]}`);
      // Gibbs-Duhem: sum m_i d ln(m_i gamma_i) + d ln a_w / M_w = 0
      near(m.reduce((a, v, i) => a + v * r.dlnGamma_dm[i][j], 1) + r.dlnWater_dm[j] / MW, 0, 1e-10, "Gibbs-Duhem");
    }
    const P = model.evaluate(T + 0.02, m), Q = model.evaluate(T - 0.02, m);
    for (let i = 0; i < n; i++) near(r.dlnGamma_dT[i], (P.lnGamma[i] - Q.lnGamma[i]) / 0.04, 2e-7, `d ln gamma ${ids[i]} / dT`);
    near(r.dlnWater_dT, (P.lnWater - Q.lnWater) / 0.04, 1e-8, "d ln a_w / dT");
  }
  const zero = model.evaluate(T25, m.map(() => 0), { derivatives: true });
  assert.ok(zero.lnGamma.every(v => Math.abs(v) < 1e-8) && Math.abs(zero.lnWater) < 1e-12 && zero.osmotic === 1);
  // J(x): the two Chebyshev series meet at x = 1, and its derivatives are right on both sides
  jFunction(1).forEach((v, k) => near(v, jFunction(1 + 1e-9)[k], 1e-6, `J at x = 1 (${k})`));
  for (const x of [0.01, 0.5, 3, 40]) for (const k of [0, 1]) near(jFunction(x)[k + 1], (jFunction(x * 1.0001)[k] - jFunction(x / 1.0001)[k]) / (2 * Math.log(1.0001)), 1e-6 * Math.max(1, x), `J, x = ${x}`);
});

/** H2SO4 of molality m with the dissociation of HSO4- solved here by bisection: molalities of H+, HSO4-, SO4-2 and the model's answer */
function sulfuricAcid(m) {
  const model = ionModel("PITZER", ["H+", "HSO4-", "SO4-2"]), lnK = dissociation("sulfate-2", T25, { model: "PITZER" }).lnK;
  let lo = 1e-9 * m, hi = m * (1 - 1e-9), r, x;
  for (let k = 0; k < 80; k++) {
    const s = (lo + hi) / 2;
    x = [m + s, m - s, s];
    r = model.evaluate(T25, x);
    if (Math.log(x[0] * x[2] / x[1]) + r.lnGamma[0] + r.lnGamma[2] - r.lnGamma[1] > lnK) hi = s; else lo = s;
  }
  return { x, r };
}

test("sulfuric acid with its second dissociation (Staples 1981): what the ion solver of step E3 will find", () => {
  for (const [m, phi, gamma] of tables.H2SO4.rows) {
    const { x, r } = sulfuricAcid(m);
    near(-r.lnWater / (3 * MW * m) / phi, 1, m < 0.2 ? 0.025 : 0.012, `phi at ${m} mol/kg`);
    near(Math.exp((2 * (Math.log(x[0] / (2 * m)) + r.lnGamma[0]) + Math.log(x[2] / m) + r.lnGamma[2]) / 3) / gamma, 1, 0.048, `gamma at ${m} mol/kg`);
  }
});

test("an electrochemical cell: each side is its own liquid; the least work of splitting Na2SO4 (proposal 0035)", () => {
  // Na2SO4 + 2 H2O -> 2 NaOH + H2SO4, feed 1 mol/kg, 25 degC; the proposal's values were calculated with PHREEQC's activities
  const dG0 = formationReaction({ H2O: -2, "H+": 2, "OH-": 2 }).dG_J_mol, RT = 8.314462618 * T25;
  near(dG0 / 1000, 159.8, 0.05, "standard Gibbs energy");
  const feed = ionActivities({ T_K: T25, molality: { Na2SO4: 1 } });
  for (const [m, printed] of [[0.1, 118.9], [1, 152.2], [2, 164.4]]) {
    const base = ionActivities({ T_K: T25, molality: { NaOH: m } }), { x, r } = sulfuricAcid(m);
    const acid = 2 * (Math.log(x[0]) + r.lnGamma[0]) + Math.log(x[2]) + r.lnGamma[2];
    const ln = 2 * Math.log(base.activity["Na+"] * base.activity["OH-"]) + acid
      - 2 * Math.log(feed.activity["Na+"]) - Math.log(feed.activity["SO4-2"]) - 2 * Math.log(feed.water_activity);
    near((dG0 + RT * ln) / 1000, printed, 0.2, `kJ per mol Na2SO4, products at ${m} mol/kg`);
  }
});

test("fitted pairs against measured sets that were not fitted (ThermoML Archive)", () => {
  // average deviation allowed: percent of the osmotic coefficient, and of the water activity
  const allowed = { "10.1021/acs.jced.8b00400#4": [0.6, 0.06], "10.1016/j.fluid.2005.07.011#1": [1.8, 0.3], "10.1016/j.jct.2013.08.018#70": [1.4, 0.13], "10.1016/j.jct.2013.10.015#5": [8.5, 0.25],
    "10.1016/j.jct.2013.08.018#69": [1.3, 0.07], "10.1016/j.jct.2013.08.018#67": [1.5, 0.05], "10.1016/j.jct.2013.08.018#68": [0.6, 0.04], "10.1016/j.fluid.2018.03.002#15": [1.9, 0.2],
    "10.1016/j.jct.2017.05.006#3": [1.7, 0.12], "10.1016/j.jct.2017.05.006#2": [3.3, 0.23], "10.1021/acs.jced.6b00046#1": [1, 0.06],
    "10.1021/acs.jced.8b00400#1": [1.3, 0.07], "10.1021/acs.jced.6b00952#7": [0.2, 0.05], "10.1021/je7002176#1": [1.9, 0.3] };
  let seen = 0;
  for (const s of thermoml.sets) {
    const tol = allowed[`${s.doi}#${s.set}`];
    if (!tol) continue;
    seen++;
    const d = [], w = [];
    for (const row of s.rows) {
      const q = Object.fromEntries(s.columns.map((c, k) => [c, row[k]])), m = {};
      for (const name of s.salts) for (const [ion, nu] of Object.entries(PAIR[name])) m[ion] = (m[ion] ?? 0) + nu * q[name];
      const ids = Object.keys(m), x = Object.values(m), tot = x.reduce((a, v) => a + v, 0);
      const I = ids.reduce((a, k, i) => a + x[i] * ions.species[k].charge ** 2 / 2, 0);
      if (I < 0.3 || (s.salts[0] === "NaNO3" && I > 6)) continue;
      const r = ionModel("PITZER", ids).evaluate(q.T_K, x), phi = s.property === "Osmotic coefficient" ? q.value : -Math.log(q.value) / (MW * tot);
      d.push(Math.abs(r.osmotic / phi - 1) * 100);
      w.push(Math.abs(Math.exp(r.lnWater + phi * MW * tot) - 1) * 100);
    }
    const avg = v => v.reduce((a, b) => a + b, 0) / v.length;
    assert.ok(avg(d) <= tol[0] && avg(w) <= tol[1], `${s.salts.join("+")} ${s.doi}#${s.set}: phi ${avg(d).toFixed(2)} % (${tol[0]}), a_w ${avg(w).toFixed(3)} % (${tol[1]})`);
  }
  assert.equal(seen, Object.keys(allowed).length);
});

test("limits: a missing main pair is refused, a trace one is named; concentration and temperature warn, then refuse", () => {
  const codes = (T_K, molality) => ionActivities({ T_K, molality }).warnings.map(w => w.code);
  assert.deepEqual(codes(T25, { NaCl: 6 }), []);
  throwsCode(() => ionActivities({ T_K: T25, molality: { "Ca+2": 0.5, "NO3-": 1 } }), "MISSING_DATA", /no numbers for Ca\+2 with NO3-.*refused/);
  assert.deepEqual(codes(T25, { NaCl: 1, "Ca+2": 0.01, "NO3-": 0.02 }), []);   // both small: no effect
  assert.deepEqual(codes(T25, { HNO3: 1, "Ca+2": 0.01, "Cl-": 0.02 }), ["missing_pair"]);
  // concentration: warned above the compared range, refused above 1.5 times it
  assert.deepEqual(codes(T25, { NaCl: 7 }), ["concentration"]);
  // (NaCl: 6.7 mol/kg since step E8, the saturated solution at 100 degC, whose measured solubility the model follows)
  throwsCode(() => ionActivities({ T_K: T25, molality: { NaCl: 10.1 } }), "OUT_OF_RANGE", /too concentrated.*10\.1 mol\/kg.*6\.7/);
  throwsCode(() => ionActivities({ T_K: T25, molality: { CaCl2: 8 } }), "OUT_OF_RANGE", /too concentrated/);
  withRangePolicy({ strictRanges: true }, () => throwsCode(() => codes(T25, { NaCl: 7 }), "OUT_OF_RANGE", /strict range mode/));
  // temperature: a pair known at 25 degC only is used from 15 to 35 degC
  assert.deepEqual(codes(308, { "ammonium sulfate": 1 }), []);
  const hot = ionActivities({ T_K: 353.15, molality: { "ammonium sulfate": 1 } });   // since step E5 known with temperature
  assert.match(hot.warnings[0].message, /80\.0 °C is outside the temperatures of NH4\+ with SO4-2 \(known from 0 to 60 °C\)/);
  assert.match(ionActivities({ T_K: 353.15, molality: { "Na+": 1, "HCOO-": 1 } }).warnings[0].message, /Na\+ with HCOO- \(known at 25 °C only\)/);
  withRangePolicy({ strictRanges: true }, () => throwsCode(() => codes(353.15, { "ammonium sulfate": 1 }), "OUT_OF_RANGE", /strict range mode/));
  assert.deepEqual(codes(353.15, { NaCl: 1 }), []);
  assert.deepEqual(codes(T25, { "K+": 1, "HCO3-": 1 }), ["unchecked_pair"]);
  assert.deepEqual(codes(T25, { NaCl: 1, HNO3: 0.5 }), ["missing_mixing"]);
  assert.deepEqual(codes(T25, { H2SO4: 1 }), ["not_solved"]);
  // ions that react with each other are no missing pair
  assert.deepEqual(codes(T25, { NaCl: 1, "H+": 1e-5, "OH-": 1e-5 }), []);
  throwsCode(() => ionActivities({ T_K: T25, molality: { "Na+": 1 } }), "BAD_INPUT", /not electrically neutral: \+1 mol/);
  throwsCode(() => ionActivities({ T_K: 260, molality: { NaCl: 1 } }), "OUT_OF_RANGE", /range of the ion model/);
  throwsCode(() => ionActivities({ T_K: T25, molality: { "Na+": -1, "Cl-": -1 } }), "BAD_INPUT", /zero or more/);
  assert.equal(ionModel("ENRTL", ["Na+", "Cl-"]).name, "ENRTL");   // built at step E11: test/enrtl.test.js
  throwsCode(() => ionModel("NRTL", ["Na+", "Cl-"]), "BAD_INPUT", /Unknown ion model/);
  throwsCode(() => ionModel("PITZER", ["Na+", "Xx+"]), "BAD_INPUT", /Unknown ion/);
  throwsCode(() => ionModel("PITZER", ["H2O", "Na+"]), "BAD_INPUT", /solvent/);
  assert.equal(LIMITS.main_mol_kg, 0.1);
});

test("every record has a source that sources.json lists, and the notice of the U.S. Geological Survey is shipped", () => {
  const cited = new Set();
  const walk = v => {
    if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) {
      if (k === "source_ids") x.forEach(s => cited.add(s));
      else if (k === "source_id") cited.add(x);
      else walk(x);
    }
  };
  walk(ions); walk(pitzer);
  for (const s of cited) assert.ok(sources[s], s);
  for (const p of [...pitzer.pairs, ...pitzer.theta, ...pitzer.psi, ...pitzer.lambda, ...pitzer.zeta, ...ions.reactions, ...Object.values(ions.species).flatMap(s => s.formation ?? [])]) assert.ok(p.source_ids?.length && ["databank", "fitted", "estimate"].includes(p.tier), JSON.stringify(p));
  assert.match(pitzer.notice, /CHANGED by CHEPTA/);
  const md = readFileSync(new URL("../src/data/LICENSES.md", import.meta.url), "utf8");
  assert.match(md, /User Rights Notice/);
  assert.equal(listIons().length, Object.keys(ions.species).length);
});

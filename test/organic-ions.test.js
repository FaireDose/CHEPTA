// Organic acids and bases as ions in water: their constants, the salts of Na+, K+ and NH4+, and the estimated pairs
// (docs/models/electrolytes.md, "Organic acids and bases"; validation/python/organic_ions.py).
//
// Compared with evaluated tables (Hamer and Wu 1972, Goldberg 1981), measured sets of the ThermoML Archive, and the certified pH
// of a phthalate buffer (NIST SRM 185i), which no number was fitted to.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ionModel, ionActivities, dissociation, listComponents } from "../src/index.js";
import { parseSpecies } from "../src/thermo/formula.js";

const read = f => JSON.parse(readFileSync(new URL(`../${f}`, import.meta.url)));
const D = "validation/data/electrolytes/", T25 = 298.15, MW = 0.018015268;
const ions = read("src/data/ions.json"), pitzer = read("src/data/pitzer.json");
const tables = read(`${D}organic_activity_25C.json`).salts, sets = read(`${D}organic_thermoml.json`).sets, buffer = read(`${D}organic_buffer_ph.json`).phthalate;
const byId = Object.fromEntries(ions.reactions.map(r => [r.id, r]));
const pair = (c, a) => pitzer.pairs.find(p => p.cation === c && p.anion === a);
const charge = s => ions.species[s].charge;
/** phi and the mean activity coefficient of the salt of a cation of charge 1 */
function salt(c, a, m, T = T25) {
  const z = -charge(a), r = ionModel("PITZER", [c, a]).evaluate(T, [z * m, m]);
  return { phi: r.osmotic, gamma: Math.exp((z * r.lnGamma[0] + r.lnGamma[1]) / (z + 1)) };
}

// the acids and bases among the components, with the number of their dissociation steps
const STEPS = { "formic-acid": 1, "propionic-acid": 1, "acrylic-acid": 1, "benzoic-acid": 1, "salicylic-acid": 2, "levulinic-acid": 1, "lactic-acid": 1, "glycolic-acid": 1,
  "3-hydroxypropionic-acid": 1, "adipic-acid": 2, "fumaric-acid": 2, "itaconic-acid": 2, "malic-acid": 2, "glucaric-acid": 2, "terephthalic-acid": 2, fdca: 2, phenol: 1,
  pyridine: 1, aniline: 1, mdea: 1, "hydrogen-sulfide": 1, "hydrogen-peroxide": 1 };

test("every organic acid and base among the components has its ions, or says that nothing open was found", () => {
  const known = new Set(listComponents().map(c => c.id));
  for (const [id, n] of Object.entries(STEPS)) {
    assert.ok(known.has(id), id);
    const s = Object.keys(ions.species).find(k => ions.species[k].component === id);
    assert.ok(s, `${id} has a dissolved species`);
    let steps = 0;
    for (let at = s, r; (r = ions.reactions.find(x => x.stoichiometry[at] === (charge(s) === 0 && isBase(id) ? 1 : -1))) && steps < 4; steps++) {
      if (isBase(id)) { steps++; break; }
      at = Object.keys(r.stoichiometry).find(k => k !== "H+" && r.stoichiometry[k] === 1);
    }
    assert.equal(steps, n, `${id}: dissociation steps`);
  }
  const none = ions.no_open_data.map(x => x.component);
  assert.deepEqual(none, ["muconic-acid", "diphenolic-acid", "oleic-acid", "palmitic-acid", "stearic-acid"]);
  for (const x of ions.no_open_data) assert.ok(known.has(x.component) && x.missing && x.searched.length >= 4, x.component);
  // no component that is called an acid is forgotten
  const early = ["acetic-acid", "succinic-acid", "citric-acid"];
  for (const id of known) if (/-acid$/.test(id)) assert.ok(id in STEPS || none.includes(id) || early.includes(id), id);
  function isBase(id) { return ["pyridine", "aniline", "mdea"].includes(id); }
});

test("a species id carries the prefix of the isomer, and is still read as a formula", () => {
  for (const id of Object.keys(ions.species)) {
    const a = parseSpecies(id), b = parseSpecies(ions.species[id].formula);
    assert.deepEqual(a, b, id);
    assert.equal(a.charge, charge(id), id);
  }
  assert.deepEqual(parseSpecies("p-C6H4(COO)2-2"), { atoms: { C: 8, H: 4, O: 4 }, charge: -2 });
  assert.deepEqual(parseSpecies("trans-C2H2(COOH)COO-"), { atoms: { C: 4, H: 3, O: 4 }, charge: -1 });
  assert.throws(() => parseSpecies("x-C6H4"), /cannot read/);
});

test("dissociation constants at 25 degC (NIST SRD 46; phthalic acid: Goldberg et al. 2002), and the estimated ones", () => {
  for (const [id, pK] of Object.entries({ formate: 3.744, propionate: 4.874, acrylate: 4.258, benzoate: 4.202, "salicylate-1": 2.972, furoate: 3.162, lactate: 3.860, glycolate: 3.832, "adipate-1": 4.424,
    "adipate-2": 5.420, "fumarate-1": 3.02, "fumarate-2": 4.48, "itaconate-1": 3.85, "itaconate-2": 5.58, "malate-1": 3.459, "malate-2": 5.097, "terephthalate-1": 3.58, "terephthalate-2": 4.48,
    "phthalate-1": 2.950, "phthalate-2": 5.408, phenolate: 9.997, pyridine: 5.20, aniline: 4.601, methyldiethanolamine: 8.54, hydrosulfide: 7.02 })) {
    assert.ok(Math.abs(-dissociation(id, T25).log10K - pK) < 1e-9, id);
    assert.equal(byId[id].tier, "databank", id);
  }
  // SRD 46 has both steps of phthalic acid too: two sources
  const srd = read(`${D}organic_srd46.json`).rows, at = (lig, def, T) => srd.find(r => r[0] === lig && r[2] === def && r[3] === "K" && r[4] === T && r[5] === 0)[6];
  assert.ok(Math.abs(at(8938, "[H2L]/[HL][H]", 25) - 2.950) < 0.01 && Math.abs(at(8938, "[HL]/[L][H]", 25) - 5.408) < 0.01);
  // constants measured at other temperatures that no number was made from
  for (const [id, lig, def, T, tol] of [["formate", 8464, "[HL]/[L][H]", 10, 0.02], ["formate", 8464, "[HL]/[L][H]", 40, 0.02], ["propionate", 8467, "[HL]/[L][H]", 10, 0.02], ["propionate", 8467, "[HL]/[L][H]", 40, 0.02],
    ["salicylate-1", 9257, "[H2L]/[HL][H]", 10, 0.03], ["salicylate-1", 9257, "[H2L]/[HL][H]", 40, 0.03], ["phthalate-1", 8938, "[H2L]/[HL][H]", 40, 0.02], ["phthalate-2", 8938, "[HL]/[L][H]", 40, 0.02],
    ["aniline", 6817, "[HL]/[L][H]", 15, 0.01], ["aniline", 6817, "[HL]/[L][H]", 35, 0.01], ["methyldiethanolamine", 7276, "[HL]/[L][H]", 50, 0.02]]) {
    assert.ok(Math.abs(-dissociation(id, T + 273.15).log10K - at(lig, def, T)) < tol, `${id} at ${T} degC: ${-dissociation(id, T + 273.15).log10K} against ${at(lig, def, T)}`);
  }
  const estimated = ions.reactions.filter(r => r.tier === "estimate");
  assert.deepEqual(estimated.map(r => r.id).sort(), ["3-hydroxypropionate", "furandicarboxylate-1", "furandicarboxylate-2", "glucarate-1", "glucarate-2", "levulinate"]);
  for (const r of estimated) assert.ok(r.uncertainty_pK > 0 && /estimated|taken for/.test(r.source), r.id);
});

test("fitted salts follow their tables within 1 % (phi and the mean activity coefficient)", () => {
  const names = { "Na formate": ["Na+", "HCOO-"], "Na acetate": ["Na+", "CH3COO-"], "K acetate": ["K+", "CH3COO-"], "Na propionate": ["Na+", "C2H5COO-"], "Na H succinate": ["Na+", "C4H5O4-"], "K H succinate": ["K+", "C4H5O4-"],
    "Na H adipate": ["Na+", "C4H8(COOH)COO-"], "K H adipate": ["K+", "C4H8(COOH)COO-"], "Na2 fumarate": ["Na+", "trans-C2H2(COO)2-2"], "Na2 maleate": ["Na+", "C4H2O4-2"] };
  for (const [n, [c, a]] of Object.entries(names)) {
    assert.equal(pair(c, a).tier, "fitted", n);
    for (const [m, phi, gamma] of tables[n].rows) {
      const s = salt(c, a, m);
      assert.ok(Math.abs(s.phi / phi - 1) < 0.01 && Math.abs(s.gamma / gamma - 1) < 0.01, `${n}, ${m} mol/kg: ${s.phi} ${phi}, ${s.gamma} ${gamma}`);
    }
  }
});

test("measured sets of the ThermoML Archive: average deviation of the water activity", () => {
  // the last three were not fitted
  for (const [n, c, a, lo, hi, tol] of [["K formate", "K+", "HCOO-", 0.5, 8, 0.12], ["Na3 citrate", "Na+", "C6H5O7-3", 0.4, 1.7, 0.03], ["Na2 H citrate", "Na+", "C6H6O7-2", 0.25, 2.5, 0.06], ["K3 citrate", "K+", "C6H5O7-3", 0.2, 3.5, 0.4],
    ["(NH4)2 H citrate", "NH4+", "C6H6O7-2", 0.4, 3.3, 0.05], ["Na3 citrate, second laboratory", "Na+", "C6H5O7-3", 0.4, 1.7, 0.08], ["K acetate, dilute", "K+", "CH3COO-", 0.01, 0.3, 0.01]]) {
    const s = sets.find(x => x.name === n), d = [];
    for (const [T, m, v] of s.rows) {
      if (!(m >= lo && m <= hi)) continue;
      const w = Math.exp(-salt(c, a, m, T).phi * s.ions * MW * m);
      const measured = s.property.startsWith("Osmotic") ? Math.exp(-v * s.ions * MW * m) : s.property.includes("activity") ? v : null;
      if (measured) d.push(Math.abs(w / measured - 1) * 100);
    }
    if (!d.length) { assert.match(s.property, /pressure/, n); continue; }
    const avg = d.reduce((x, y) => x + y, 0) / d.length;
    assert.ok(avg < tol, `${n}: ${avg.toFixed(3)} % (${tol})`);
  }
});

test("estimated pairs: marked, with the salt they come from and the error the same loan makes for measured salts", () => {
  const est = pitzer.pairs.filter(p => p.tier === "estimate");
  assert.ok(est.length > 70);
  for (const p of est) {
    const u = p.uncertainty;
    assert.ok(p.like && /error up to \d+ %, in activity coefficients \d+ %$/.test(p.like) && u.osmotic_percent > 0 && u.activity_percent > 0 && u.to_mol_kg > 0 && /^Not measured/.test(p.source), `${p.cation} ${p.anion}`);
    assert.equal(p.checked, undefined);
  }
  for (const a of Object.keys(ions.species).filter(s => charge(s) < 0 && /COO/.test(s))) for (const c of ["Na+", "K+", "NH4+"]) assert.ok(pair(c, a), `${c} with ${a}`);
  // sodium propionate stands for simple carboxylates: the measured ones lie inside the stated error
  const u = pair("Na+", "C2H3COO-").uncertainty;
  assert.deepEqual(pair("Na+", "C2H3COO-").beta0, pair("Na+", "C2H5COO-").beta0);
  for (const n of ["Na acetate", "Na butyrate", "Na valerate"]) for (const [m, phi, gamma] of tables[n].rows.filter(r => r[0] <= 2)) {
    const s = salt("Na+", "C2H3COO-", m);
    assert.ok(Math.abs(s.phi / phi - 1) * 100 <= u.osmotic_percent && Math.abs(s.gamma / gamma - 1) * 100 <= u.activity_percent, `${n} at ${m}`);
  }
});

/** pH of a potassium salt of the first step of phthalic acid, by halving on the activity of H+ */
function phthalatePH(m, T) {
  const ids = ["K+", "H+", "OH-", "o-C6H4(COOH)2", "o-C6H4(COOH)COO-", "o-C6H4(COO)2-2"], model = ionModel("PITZER", ids);
  const k1 = dissociation("phthalate-1", T).lnK, k2 = dissociation("phthalate-2", T).lnK, kw = dissociation("water", T).lnK;
  let g = ids.map(() => 0), w = 0, x;
  for (let pass = 0; pass < 60; pass++) {
    let lo = -30, hi = 0;
    for (let k = 0; k < 70; k++) {
      const h = (lo + hi) / 2, a = h + g[1];
      const b = Math.exp(k1 - a - g[4]), c = b * Math.exp(k2 - a + g[4] - g[5]), s = m / (1 + b + c);
      x = [m, Math.exp(h), Math.exp(kw + w - a - g[2]), s, b * s, c * s];
      if (x[0] + x[1] - x[2] - x[4] - 2 * x[5] > 0) hi = h; else lo = h;
    }
    const r = model.evaluate(T, x);
    g = g.map((v, i) => (v + r.lnGamma[i]) / 2); w = r.lnWater;
  }
  return -(Math.log(x[1]) + g[1]) / Math.LN10;
}

test("an independent check: the certified pH of the phthalate buffer, 5 to 50 degC (NIST SRM 185i)", () => {
  for (const [t, pH] of buffer.rows) {
    const c = phthalatePH(0.05, t + 273.15);
    assert.ok(Math.abs(c - pH) < 0.022, `${t} degC: ${c.toFixed(3)} against ${pH}`);
  }
});

/** osmotic coefficient from a freezing point: ln a_w = Hfus/R (1/T0 - 1/T) + dCp/R (T0/T - 1 - ln(T0/T)); water: 6009.5 J/mol, 38.1 J/(mol K) */
const frozenPhi = (t, osmoles) => {
  const T0 = 273.15, T = T0 + t, R = 8.314462618;
  return -(6009.5 / R * (1 / T0 - 1 / T) + 38.1 / R * (T0 / T - 1 - Math.log(T0 / T))) / 0.018015268 / osmoles;
};
test("the estimate for disodium terephthalate against measured freezing points and solubilities (Rezazadeh 2021)", () => {
  const d = read(`${D}organic_disodium_terephthalate.json`), TP = "p-C6H4(COO)2-2";
  const at = (T, m, b) => ionActivities({ T_K: T, molality: { "Na+": 2 * m + b, [TP]: m, "OH-": b } });
  // from 0.39 mol/kg on; below, the paper's two series contradict each other (0.69 and 1.05 at 0.09 mol/kg, the estimate gives 0.82)
  for (const [, m, b, t] of d.freezing.bought_salt_table_8.filter(r => r[1] > 0.35)) {
    const phi = frozenPhi(t, 3 * m + 2 * b);
    assert.ok(Math.abs(at(273.15, m, b).osmotic_coefficient / phi - 1) < 0.12, `${m} mol/kg`);
  }
  // one solubility product must hold with little and with much NaOH
  const lnK = ([, m, b, t]) => { const r = at(t + 273.15, m, b); return 2 * Math.log(r.activity["Na+"]) + Math.log(r.activity[TP]); };
  assert.ok(Math.abs(lnK(d.solubility.weighing_table_5[0]) - lnK(d.solubility.weighing_more_NaOH_table_6[0])) < 0.05);
});

test("a solution of organic salts is calculated, and its limits hold", () => {
  const r = ionActivities({ T_K: T25, molality: { "Na+": 1, "p-C6H4(COO)2-2": 0.5 } });
  assert.ok(r.osmotic_coefficient > 0.7 && r.osmotic_coefficient < 1 && r.warnings.length >= 1);
  assert.throws(() => ionActivities({ T_K: T25, molality: { "Na+": 6, "p-C6H4(COO)2-2": 3 } }), /too concentrated/);
  assert.deepEqual(ionActivities({ T_K: T25, molality: { "Na+": 1, "CH3COO-": 1, "H+": 1e-5, "OH-": 1e-5 } }).warnings, []);
});

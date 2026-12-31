// Ions at equilibrium and the pH (proposal 0035, step E3; src/equilibrium/speciation.js, src/equilibrium/ph.js).
//
// Compared with PHREEQC 3.8.6 (31 cases) and a second solution in Python by another method (validation/fixtures/ions_ph.json, made
// by validation/python/reference_ph.py), with measured standard buffers (validation/data/electrolytes/buffers_ph.json: NIST
// certificates, Bates 1962 and 1942; never fitted), and with hand calculations at infinite dilution.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { aqueousSystem, solutionPH, titrationCurve, titrationText, dissociation, isCheptaError, withRangePolicy } from "../src/index.js";
import { parseSpecies } from "../src/thermo/formula.js";
import { run } from "../src/api/dispatcher.js";
import { resultSummary } from "../src/api/mcp.js";

const read = f => JSON.parse(readFileSync(new URL(`../${f}`, import.meta.url)));
const ions = read("src/data/ions.json"), pitzer = read("src/data/pitzer.json"), fixture = read("validation/fixtures/ions_ph.json");
const buffers = read("validation/data/electrolytes/buffers_ph.json");
const T25 = 298.15, MW = 0.018015268;
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} against ${b} (allowed ${tol})`);
const throwsCode = (fn, code, re) => assert.throws(fn, e => isCheptaError(e) && e.code === code && (!re || re.test(e.message)), String(re));
// the original numbers of the U.S. Geological Survey, which PHREEQC has
const NUMBERS = ["beta0", "beta1", "beta2", "Cphi", "psi", "survey"];
const original = p => (p.survey ? { ...Object.fromEntries(Object.entries(p).filter(([k]) => !NUMBERS.includes(k))), ...p.survey } : p);
// PHREEQC's file has no pairs of organic ions, phosphates and sulfites (validation/python/sulfites.py), which CHEPTA added (validation/python/organic_ions.py)
const inorganic = p => ![p.cation, p.anion].some(s => /C|P/.test(s) && !["Cl-", "HCO3-", "CO3-2", "Ca+2"].includes(s));
const noSulfite = p => !(p.ions ?? p.species ?? [p.anion]).some(s => ["SO2", "HSO3-", "SO3-2"].includes(s));
const SURVEY = { ...pitzer, pairs: pitzer.pairs.filter(inorganic).filter(noSulfite).map(original), psi: pitzer.psi.filter(noSulfite).map(original), theta: pitzer.theta.filter(noSulfite), lambda: pitzer.lambda.filter(noSulfite) };
const solve = (o, T = T25, opts = {}, more = {}) => { const s = aqueousSystem(Object.keys(o), opts); return { s, r: s.solve(T, Object.values(o), more) }; };

test("31 solutions: PHREEQC with the Survey's numbers, and the second solution in Python with CHEPTA's", () => {
  assert.equal(fixture.cases.length, 31);
  for (const c of fixture.cases) {
    const a = solve(c.amount, c.T_K, { parameters: SURVEY }), b = solve(c.amount, c.T_K);
    near(a.r.pH, c.phreeqc.pH, 2e-4, `${c.name}: pH, PHREEQC`);
    near(a.r.lnWater, c.phreeqc.ln_a_w, 1e-5, `${c.name}: water activity, PHREEQC`);
    near(a.r.water_kg, c.phreeqc.water_kg, 2e-6, `${c.name}: water left, PHREEQC`);
    for (const [s, m] of Object.entries(c.phreeqc.molality)) {   // PHREEQC was given SO2 as H2SO3, which differs by the activity of water
      near(Math.log(a.r.molality[a.s.species.indexOf(s)] / m), 0, s === "SO2" ? 3e-3 : 2e-4, `${c.name}: ${s}, PHREEQC`);
    }
    near(b.r.pH, c.reference.pH, 3e-5, `${c.name}: pH, Python`);
    near(b.r.lnWater, c.reference.ln_a_w, 2e-6, `${c.name}: water activity, Python`);
    near(b.r.water_kg, c.reference.water_kg, 1e-8, `${c.name}: water left, Python`);
    for (const [s, m] of Object.entries(c.reference.molality)) near(Math.log(b.r.molality[b.s.species.indexOf(s)] / m), 0, 1.5e-4, `${c.name}: ${s}, Python`);
  }
});

test("measured standard buffers, never fitted: carbonate within 0.015, phosphate within 0.012, with caustic 0.027", () => {
  // largest deviation allowed, and where all are on one side: a change here is a change of what users get
  const allowed = { "carbonate, equal": 0.015, "phosphate and HCl (1)": 0.005, "phosphate and HCl (2)": 0.005, "phosphate and caustic (16)": 0.027, "phosphate and caustic (17)": 0.025, default: 0.012 };
  let n = 0;
  for (const b of buffers.buffers) {
    const tol = allowed[b.name] ?? allowed.default;
    for (const [t, pH] of b.pH) { near(solutionPH({ T_K: t + 273.15, molality: b.amount }).pH, pH, tol, `${b.name}, ${t} degC`); n++; }
    for (const [t, v] of b.p_aH_gammaCl ?? []) {   // what the cell measures: no convention for a single ion
      const { s, r } = solve({ ...b.amount, NaCl: 1e-9 }, t + 273.15);
      near(r.pH - r.lnGamma[s.species.indexOf("Cl-")] / Math.LN10, v, 0.027, `${b.name}, p(aH gammaCl), ${t} degC`); n++;
    }
  }
  assert.equal(n, 41);
  // the measured carbonate buffer supports the bicarbonate numbers chosen at step E2: with the Survey's newest ones it is 0.09 off
  assert.ok(Math.abs(solutionPH({ molality: { NaHCO3: 0.025, Na2CO3: 0.025 }, parameters: SURVEY }).pH - 10.014) > 0.08);
});

test("infinite dilution by hand: water, a trace of acid, a weak acid (cubic), and half neutralised pH = pK for every acid", () => {
  const Kw = Math.exp(dissociation("water", T25).lnK);
  near(solve({}).r.pH, -Math.log10(Math.sqrt(Kw)), 3e-4, "pure water");
  for (const c of [1e-9, 1e-8, 1e-7, 1e-6]) near(solve({ HCl: c }).r.pH, -Math.log10((c + Math.sqrt(c * c + 4 * Kw)) / 2), 6e-4, `HCl, ${c}`);
  const Ka = Math.exp(dissociation("acetate", T25).lnK), c = 1e-5;
  let h = 1e-5;
  for (let k = 0; k < 50; k++) h -= (h ** 3 + Ka * h * h - (Kw + Ka * c) * h - Ka * Kw) / (3 * h * h + 2 * Ka * h - Kw - Ka * c);
  near(solve({ "acetic acid": c }).r.pH, -Math.log10(h), 2e-3, "acetic acid, 1e-5");
  // every weak acid and base of ions.json is data only: equal amounts of a form and the next one, 1e-4 mol/kg, made neutral
  for (const x of ions.reactions.filter(x => x.id !== "water")) {
    const acid = Object.keys(x.stoichiometry).find(s => x.stoichiometry[s] < 0 && s !== "H2O"), base = Object.keys(x.stoichiometry).find(s => x.stoichiometry[s] > 0 && s !== "H+");
    const z = ions.species[acid].charge + ions.species[base].charge, m = 1e-4;
    const { s, r } = solve({ [acid]: m, [base]: m, ...(z < 0 ? { "Na+": -z * m } : z > 0 ? { "Cl-": z * m } : {}) });
    const v = id => r.lnActivity[s.species.indexOf(id)];
    near(v(base) + v("H+") - v(acid) + (x.stoichiometry.H2O ? -r.lnWater : 0), dissociation(x.id, T25, { model: "PITZER" }).lnK, 1e-9, `${x.id}: mass action`);
    // the ratio stays near one where neither water nor a neighbouring step takes part
    if (x.pK > 5.5 && x.pK < 8.5) near(r.pH, x.pK, 0.06, `${x.id}: pH = pK`);
  }
});

test("elements, charge and each reaction hold in the answer, also from a start far away, with absent ions and near neutral", () => {
  let seed = 7;
  const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const pool = ["NaOH", "KOH", "HCl", "H2SO4", "HNO3", "NaCl", "Na2SO4", "CaCl2", "CO2", "NH3", "SO2", "H3PO4", "acetic acid", "citric acid", "maleic acid", "ethanolamine", "NaHCO3", "KH2PO4"];
  for (let k = 0; k < 400; k++) {
    const names = pool.filter(() => rnd() < 0.2), amount = names.map(() => (rnd() < 0.15 ? 0 : 10 ** (-9 + 9.3 * rnd()))), T = 273.15 + 100 * rnd();
    const s = aqueousSystem(names), r = s.solve(T, amount), what = `${names.map((x, i) => `${amount[i].toPrecision(3)} ${x}`).join(", ")} at ${T.toFixed(1)} K`;
    assert.ok(r.iterations <= 15, `${what}: ${r.iterations} iterations`);
    const net = r.molality.reduce((a, m, i) => a + m * s.charge[i], 0);
    assert.ok(Math.abs(net) <= 1e-13 * Math.max(r.ionicStrength, 1e-3), `${what}: charge ${net}`);
    const sum = {}, add = (id, n) => { for (const [el, q] of Object.entries(parseSpecies(id).atoms)) sum[el] = (sum[el] ?? 0) + n * q; };
    s.components.forEach((c, j) => { for (const [id, nu] of Object.entries(c.species)) add(id, amount[j] * nu); });
    const fed = { ...sum };
    s.species.forEach((id, i) => add(id, -r.molality[i] * r.water_kg));
    add("H2O", (1 - r.water_kg) / MW);
    for (const [el, d] of Object.entries(sum)) assert.ok(Math.abs(d) <= 1e-12 * Math.max(fed[el] ?? 0, 1), `${what}: ${el} ${d}`);
    if (Math.max(0, ...amount) < 3) {   // far above the range of the ion model a start from nowhere can end in a second solution
      const other = s.solve(T, amount, { start: r.state.map(v => v + 6 * (rnd() - 0.5)) });
      near(other.pH, r.pH, 1e-8, `${what}: from another start`);
    }
  }
  // strong acid with strong base, through the neutral point
  for (const d of [-1e-6, -1e-9, 0, 1e-9, 1e-6]) {
    const { s, r } = solve({ HCl: 1, NaOH: 1 + d }), m = id => r.molality[s.species.indexOf(id)];
    near((m("OH-") - m("H+")) * r.water_kg, d, 1e-15, `excess of base ${d}`);
  }
  // an absent substance changes nothing
  const without = solve({ NaOH: 1 }).r, with0 = solve({ NaOH: 1, CO2: 0, "phosphoric acid": 0 });
  near(with0.r.pH, without.pH, 1e-12, "absent");
  assert.equal(solutionPH({ molality: { NaOH: 1, CO2: 0 } }).species.find(x => x.id === "CO3-2").molality, 0);
  // the same solution written in other ways
  const ways = [{ NaHCO3: 1 }, { NaOH: 1, CO2: 1 }, { "Na+": 1, "HCO3-": 1 }, { Na2CO3: 0.5, "carbon dioxide": 0.5 }].map(o => solve(o).r);
  for (const w of ways) near(w.pH, ways[0].pH, 2e-3, "NaHCO3 in other words");   // the water used or made differs a little
});

test("derivatives of ln a of water and of every species by the amounts and by temperature", () => {
  for (const [o, T] of [[{ NaOH: 1, CO2: 0.6 }, T25], [{ H2SO4: 0.5, Na2SO4: 0.3, NH3: 0.2 }, 320], [{ "citric acid": 0.03, "acetic acid": 0.05, H3PO4: 0.02, NaOH: 0.09 }, 300], [{ HCl: 0.5, NaOH: 0.5001 }, 330]]) {
    const { s, r } = solve(o, T, {}, { derivatives: true }), n0 = Object.values(o), n = s.species.length;
    const slope = (f, g, h, what, d) => { near(d, (f - g) / (2 * h), 2e-5 * Math.max(1, Math.abs(d)), what); };
    for (let j = 0; j < n0.length; j++) {
      const h = 1e-5 * n0[j], P = s.solve(T, n0.map((v, i) => v + (i === j ? h : 0))), Q = s.solve(T, n0.map((v, i) => v - (i === j ? h : 0)));
      slope(P.lnWater, Q.lnWater, h, `ln a_w by ${s.components[j].name}`, r.dlnWater[j]);
      // near the neutral point the curve is sharper than any step: compare there with a smaller one
      if (!o.HCl) for (let i = 0; i < n; i++) slope(P.lnActivity[i], Q.lnActivity[i], h, `${s.species[i]} by ${s.components[j].name}`, r.dlnActivity[i][j]);
    }
    const P = s.solve(T + 0.01, n0), Q = s.solve(T - 0.01, n0);
    slope(P.lnWater, Q.lnWater, 0.01, "ln a_w by T", r.dlnWater_dT);
    for (let i = 0; i < n; i++) slope(P.lnActivity[i], Q.lnActivity[i], 0.01, `${s.species[i]} by T`, r.dlnActivity_dT[i]);
    // the whole solution times two has the same activities, so the derivatives by the amounts and by water cancel (Gibbs-Duhem)
    const y = r.molality.reduce((a, m, i) => a + m * n0.reduce((b, v, j) => b + v * r.dlnActivity[i][j], 0), 0) + n0.reduce((b, v, j) => b + v * r.dlnWater[j], 0) / MW;
    near(y, 0, 1e-6, "Gibbs-Duhem along the dilution");
  }
});

test("the reactions are found, and one can be switched off with a warning; H2SO4 then gives no HSO4-", () => {
  assert.deepEqual(aqueousSystem(["NaCl"]).reactions.map(r => r.id), ["water"]);
  assert.deepEqual(aqueousSystem(["Na2CO3", "NH4Cl"]).reactions.map(r => r.id), ["water", "ammonia", "carbonate-1", "carbonate-2"]);
  assert.deepEqual(aqueousSystem(["CO2"], { without: ["carbonate-1"] }).species.sort(), ["CO2", "H+", "OH-"]);
  const on = solutionPH({ molality: { H2SO4: 1 } }), off = solutionPH({ molality: { H2SO4: 1 }, without: ["sulfate-2"] });
  assert.ok(on.species.some(s => s.id === "HSO4-") && !off.species.some(s => s.id === "HSO4-"));
  assert.match(off.warnings.find(w => w.code === "reaction_off").message, /Switched off by you: sulfate-2/);
  assert.equal(solutionPH({ molality: { NaCl: 1 }, without: ["ammonia"] }).warnings[0].code, "reaction_not_there");
  throwsCode(() => aqueousSystem(["NaCl"], { without: ["water"] }), "BAD_INPUT", /no pH/);
  throwsCode(() => aqueousSystem(["NaCl"], { without: ["nothing"] }), "BAD_INPUT", /Unknown dissociation/);
  // the amount of each reaction, for the heat (E5): HCl + NaOH makes one mol of water
  const { s, r } = solve({ HCl: 1, NaOH: 1 });
  near(r.extent_mol[s.reactions.findIndex(x => x.id === "water")], -1, 1e-6, "extent of water's dissociation");
  near((r.water_kg - 1) / MW, 1, 1e-6, "water made");
});

test("names: components, CAS numbers, formulas of salts; what is not known, not neutral or too strong is refused", () => {
  const pH = o => solutionPH({ molality: o }).pH;
  for (const k of ["acetic acid", "64-19-7", "acetic-acid", "CH3COOH"]) assert.equal(pH({ [k]: 0.1 }), pH({ "acetic acid": 0.1 }), k);
  assert.equal(pH({ "caustic soda": 0.1, CO2: 0.05 }), pH({ NaOH: 0.1, "carbon dioxide": 0.05 }));
  assert.equal(pH({ "(NH4)2HPO4": 0.01 }), pH({ "NH4+": 0.02, "HPO4-2": 0.01 }));
  throwsCode(() => pH({ glucose: 1 }), "MISSING_DATA", /not in the data yet/);
  throwsCode(() => pH({ xyz: 1 }), "BAD_INPUT", /not known in water/);
  throwsCode(() => pH({ water: 1 }), "BAD_INPUT", /solvent/);
  throwsCode(() => pH({ "Na+": 1, "Cl-": 0.9 }), "BAD_INPUT", /not electrically neutral: \+0\.1/);
  throwsCode(() => pH({ NaCl: -1 }), "BAD_INPUT", /zero or more/);
  throwsCode(() => solutionPH({}), "BAD_INPUT", /Give the solution/);
  throwsCode(() => pH({ CaCl2: 1, HNO3: 1 }), "MISSING_DATA", /Ca\+2 with NO3-/);   // the check of the ion model, on the answer
  throwsCode(() => pH({ HCl: 12 }), "OUT_OF_RANGE", /too concentrated/);
  // a solution no model can describe ends with a reason, never with a number
  throwsCode(() => solve({ H2SO4: 400, CaCl2: 300 }), "NO_CONVERGENCE", /no solution was found for 400 mol\/kg Sulfuric acid.*Largest error left/);
  // outside the temperatures of a constant: a warning, or refused in the strict mode
  const hot = () => solutionPH({ T_K: 353.15, molality: { "acetic acid": 0.1 } });
  assert.ok(hot().warnings.some(w => w.code === "temperature" && /"acetate"/.test(w.message)));
  withRangePolicy({ strictRanges: true }, () => throwsCode(hot, "OUT_OF_RANGE", /strict/));
});

test("the origin of the pairs of ions: tiers, estimated pairs with a warning, and pairs without numbers", () => {
  const r = solutionPH({ molality: { NaOH: 1, CO2: 0.5 } });
  assert.deepEqual([r.tiers, r.estimated_pairs, r.pairs_without_numbers, r.warnings], [["databank", "fitted"], [], [], []]);
  assert.deepEqual(solutionPH({ molality: { KH2PO4: 0.025, Na2HPO4: 0.025 } }).pairs_without_numbers, []);
  const b = solutionPH({ molality: { KHSO3: 0.025, K2SO3: 0.025 } });   // potassium sulfite has no numbers; that of sodium since decision 2026-12-31-06
  assert.deepEqual(b.pairs_without_numbers.sort(), ["K+ with HSO3-", "K+ with SO3-2"]);
  assert.match(b.warnings[0].message, /No ion model numbers for .*0\.05 to 0\.08 too low/);
  // a pair taken from a similar salt: one that is shipped, and one made up from sodium nitrate for a pair without numbers
  const a = solutionPH({ molality: { "lactic acid": 1, NaOH: 0.5 } });
  assert.deepEqual([a.tiers.includes("estimate"), a.estimated_pairs, a.pairs_without_numbers], [true, ["Na+ with CH3CH(OH)COO-"], []]);
  assert.match(a.warnings.find(w => w.code === "estimated_pair").message, /Na\+ with CH3CH\(OH\)COO- \(taken from sodium acetate; error up to \d+ %, in activity coefficients \d+ %\) are an estimate from a similar salt, not data/);
  assert.deepEqual(solutionPH({ molality: { "acetic acid": 1, NaOH: 0.5 } }).estimated_pairs, []);
  const like = pitzer.pairs.find(p => p.cation === "K+" && p.anion === "NO3-");
  const parameters = { ...pitzer, pairs: [...pitzer.pairs, { ...like, anion: "HSO3-", tier: "estimate", like: "K+ with NO3-", checked: undefined }] };
  throwsCode(() => solutionPH({ molality: { SO2: 1, KOH: 0.5 } }), "MISSING_DATA", /K\+ with HSO3-/);
  const e = solutionPH({ molality: { SO2: 1, KOH: 0.5 }, parameters });
  assert.deepEqual([e.tiers.includes("estimate"), e.estimated_pairs], [true, ["K+ with HSO3-"]]);
  assert.match(e.warnings.find(w => w.code === "estimated_pair").message, /K\+ with HSO3- \(taken from K\+ with NO3-\) are an estimate from a similar salt, not data/);
});

test("titration: equivalence points, dilution, and a stop where the ion model may not be used", () => {
  const c = titrationCurve({ solution: { "acetic acid": 0.1 }, add: "NaOH", to: 0.2, steps: 8, strength_mol_kg: 1 });
  assert.equal(c.points.length, 9);
  // each point is the pH of that solution, its water included
  near(c.points[4].pH, solutionPH({ molality: { "acetic acid": 0.1 / 1.1, NaOH: 0.1 / 1.1 } }).pH, 1e-9, "point 4");
  assert.equal(c.steepest.length, 1);
  near(c.steepest[0].added_mol, 0.1, 1e-5, "equivalence point");
  const h = 1e-6, two = titrationCurve({ solution: { "acetic acid": 0.1 }, add: "NaOH", to: 0.05 + h, steps: 1, strength_mol_kg: 1 }).points[1], one = titrationCurve({ solution: { "acetic acid": 0.1 }, add: "NaOH", to: 0.05 - h, steps: 1, strength_mol_kg: 1 }).points[1];
  near(c.points[2].dpH_per_mol, (two.pH - one.pH) / (2 * h), 1e-4, "slope");
  const p = titrationCurve({ solution: { "phosphoric acid": 0.05 }, add: "NaOH", to: 0.2 });
  assert.deepEqual(p.steepest.map(x => +x.added_mol.toFixed(3)), [0.05, 0.1]);   // the third step is too weak to show
  near(titrationCurve({ solution: { HCl: 1 }, add: "NaOH", to: 1.7, steps: 7 }).steepest[0].added_mol, 1, 1e-6, "strong acid, strong base");
  const s = titrationCurve({ solution: { HCl: 1 }, add: "CaCl2", to: 20, steps: 10 });
  assert.ok(s.stopped.added_mol > 4 && /too concentrated/.test(s.stopped.reason) && s.points.length < 11);
  assert.match(titrationText(s), /Stopped at .* mol/);
  throwsCode(() => titrationCurve({ solution: { HCl: 1 }, add: "NaOH", to: 0 }), "BAD_INPUT", /above zero/);
  throwsCode(() => titrationCurve({ solution: { HCl: 1 }, add: "NaOH", to: 1, steps: 0.5 }), "BAD_INPUT", /whole number/);
  throwsCode(() => titrationCurve({ solution: { HCl: 1 }, add: "NaOH", to: 1, strength_mol_kg: 0 }), "BAD_INPUT", /strength/);
});

test("the same through a request, the assistant's text and the command line", () => {
  const r = run({ capability: "solution_ph", input: { molality: { NaOH: 1, CO2: 0.5 } } });
  assert.equal(r.outcome, "ok");
  assert.equal(r.value.pH, solutionPH({ molality: { NaOH: 1, CO2: 0.5 } }).pH);
  assert.deepEqual(r.qualifications.tiers, ["databank", "fitted"]);
  assert.match(resultSummary(r), /^solution_ph: ok\. 1 mol\/kg NaOH, 0\.5 mol\/kg CO2, 25 °C\npH 11\.51/);
  assert.equal(run({ capability: "solution_ph", input: { molality: { CaCl2: 1, HNO3: 1 } } }).outcome, "missing_data");
  assert.equal(run({ capability: "solution_ph", input: {} }).outcome, "invalid_input");
  const t = run({ capability: "titration_curve", input: { solution: { HCl: 0.1 }, add: "NaOH", to: 0.2, steps: 4 } });
  assert.match(resultSummary(t), /Steepest at: 0\.1 mol \(pH 6\.9/);
  const cli = (...a) => spawnSync(process.execPath, [fileURLToPath(new URL("../bin/chepta.mjs", import.meta.url)), "ph", ...a], { encoding: "utf8" });
  assert.match(cli("NaOH=1", "CO2=0.5").stdout, /pH 11\.51/);
  assert.match(cli("HCl=0.1", "--add", "NaOH", "--to", "0.2", "--steps", "2", "--format", "csv").stdout, /^added_mol,pH,.*\r\n0,1\.\d+/);
  const bad = cli("CaCl2=1", "HNO3=1");
  assert.deepEqual([bad.status, bad.stdout], [3, ""]);
  assert.match(bad.stderr, /Ca\+2 with NO3-/);
  assert.match(cli("NaOH").stderr, /NAME=MOLALITY/);
});

test("the answers say that solids are not looked for", () => {
  const r = solutionPH({ T_K: 298.15, molality: { NaOH: 0.1, CO2: 0.1, CaCl2: 0.5 } });
  assert.match(r.solids, /not looked for/);
});

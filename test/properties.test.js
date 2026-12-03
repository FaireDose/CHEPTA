// Pure-component temperature correlations (proposal 0002): the records in
// src/data/components.json against the source points stored in validation/data/pure/.
//
// The points were sampled from each record's source (CoolProp 8.0.0, the NIST WebBook tables,
// or the ChemSep v8.3 correlations) by validation/python/fit_properties.py, which is the
// independent calculation; this test needs neither CoolProp nor Python.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { evaluate } from "../src/thermo/correlations.js";
import { pure, listComponents, PROPERTIES, PROPERTY_NAMES, withRangePolicy } from "../src/index.js";

const components = JSON.parse(readFileSync(new URL("../src/data/components.json", import.meta.url))).components;
const POINTS_DIR = new URL("../validation/data/pure/", import.meta.url);
const points = Object.fromEntries(readdirSync(POINTS_DIR).filter(f => f.endsWith(".json"))
  .map(f => [f.replace(/\.json$/, ""), JSON.parse(readFileSync(new URL(f, POINTS_DIR)))]));

// gases at 25 °C and 1 atm (normal boiling point below 298.15 K): their vapour-pressure records are fitted
// with the other properties; the six of v0.2, the ten of proposal 0004, batch 1, four of proposal 0008, batch 2, and two of batch 3
// (carbon dioxide has no normal boiling point: Tb_K is null, it has no liquid at 1 atm)
const GASES = listComponents().map(c => c.id).filter(id => !components[id].Tb_note && (components[id].Tb_K ?? 0) < 298.15);
const TRANSPORT = new Set(["liquidViscosity", "vapourViscosity", "liquidThermalConductivity", "vapourThermalConductivity"]);
// "supplier": the average of supplier values for a single constant (docs/DATA_RULES.md section 1, 2026-10-22)
const TIERS = new Set(["standard", "fitted", "databank", "predicted", "supplier"]);

/** The record as correlations.js evaluates it (the gases' vapour pressure is stored flat). */
function recordOf(id, name) {
  const c = components[id];
  if (name !== "vapourPressure") return c.properties[name];
  const v = c.vapourPressure;
  return { equation: v.equation, units: "Pa", coefficients: { A: v.A, B: v.B, C: v.C, D: v.D, E: v.E },
    Tmin_K: v.Tmin_K, Tmax_K: v.Tmax_K, source: v.source };
}

/** Maximum deviation stated in the record, as a fraction. */
function statedMaxDeviation(rec) {
  const text = typeof rec.source === "string" ? rec.source : rec.source.fit;
  const m = /(?:max deviation|within) ([0-9.]+) %/.exec(text);
  assert.ok(m, `no maximum deviation stated in: ${text}`);
  return Number(m[1]) / 100;
}

test("every component has every property, as a record or an explicit 'no open data' marker", () => {
  // 161 since 2026-10-20: D-xylose and cis,cis-muconic acid (proposal 0009, batch 4; identity from PubChem); 171 with
  // the ten held for want of an open vapour pressure (glycerol carbonate has one; nine have none); 174 with
  // neopentane, helium and methylcyclohexane (2026-10-21, the natural gases of the phase-envelope examples); 177 with
  // biphenyl, p-terphenyl and cumene hydroperoxide (2026-10-28, Rawlings and Ekerdt's worked examples); 178 with
  // triethylene glycol (2026-12-02, the ethylene glycol plant of Shehata et al. 2024; registry batch 13)
  assert.equal(listComponents().length, 178);
  // 25: neopentane (Tb 282.7 K) and helium are gases at 25 °C
  assert.equal(GASES.length, 25);
  for (const { id, name } of listComponents()) {
    const props = components[id].properties;
    assert.ok(props, `${name}: no properties object`);
    for (const p of PROPERTY_NAMES) {
      const r = props[p];
      assert.ok(r, `${name}: ${p} is neither a record nor a "no open data" marker`);
      if (r.available === false) {
        // a property that does not apply (the vapour of a nonvolatile component) says why instead
        if (r.notApplicable) assert.match(r.notApplicable, /nonvolatile/, `${name} ${p}: why not applicable`);
        else assert.ok(Array.isArray(r.searched) && r.searched.length > 0, `${name} ${p}: list the sources searched`);
      }
    }
    for (const p of Object.keys(props)) assert.ok(PROPERTIES[p], `${name}: unknown property ${p}`);
    pure(id); // the loader also refuses wrong units
  }
});

test("records are complete: units, range, tier, source and stated fit quality", () => {
  for (const { id, name } of listComponents()) {
    for (const [p, r] of Object.entries(components[id].properties)) {
      if (r.available === false) continue;
      const where = `${name} ${p}`;
      assert.equal(r.units, PROPERTIES[p].recordUnits, `${where}: units`);
      assert.ok(r.Tmin_K > 0 && r.Tmax_K > r.Tmin_K, `${where}: range`);
      assert.ok(TIERS.has(r.tier), `${where}: tier ${r.tier}`);
      for (const k of ["name", "reference", "access", "fit"]) assert.ok(r.source?.[k], `${where}: source.${k}`);
      if (r.equation === "DIPPR106") assert.ok(r.Tc_K > r.Tmax_K - 1e-9, `${where}: Tc_K`);
      // a predicted record (no open measured values; docs/DATA_RULES.md section 10) is not fitted to data: it names
      // its method's groups and states the method's accuracy instead of a maximum deviation (test/nonvolatile.test.js)
      if (r.tier === "predicted") {
        assert.ok(r.source.groups && /Accuracy of the method/.test(r.source.notes), `${where}: groups and accuracy`);
        continue;
      }
      // targets of the task: 1 % for thermodynamic properties, 3 % for transport properties; a record made of measured
      // values whose stated uncertainties are above the target, because the only alternative is a prediction or no
      // record at all (docs/DATA_RULES.md, section 10: "measured before predicted"), is held to those uncertainties,
      // which it states
      const stated = r.source.stated_uncertainty_percent;
      if (stated != null) assert.match(r.source.name, /above the [0-9.]+ % target, used because (the only alternative is a prediction|no open values meet the target)/, `${where}: why`);
      const target = stated != null ? stated / 100 : TRANSPORT.has(p) ? 0.03 : 0.01;
      assert.ok(statedMaxDeviation(r) <= target, `${where}: stated deviation above the ${target * 100} % target`);
    }
  }
});

test("stored coefficients reproduce the source points within the stated maximum deviation", () => {
  let n = 0;
  for (const { id, name } of listComponents()) {
    const file = points[id];
    assert.ok(file, `${name}: no validation/data/pure/${id}.json`);
    for (const [p, pts] of Object.entries(file.records)) {
      const rec = recordOf(id, p);
      assert.ok(rec, `${name}: points for ${p} but no record`);
      assert.equal(pts.units, rec.units, `${name} ${p}: units of the points`);
      // stored points are rounded to 8 significant digits
      const tol = statedMaxDeviation(rec) + 2e-7;
      pts.T_K.forEach((T, i) => {
        const got = evaluate(rec, T);
        const dev = Math.abs(got / pts.values[i] - 1);
        assert.ok(dev <= tol, `${name} ${p} at ${T} K: ${got} vs ${pts.values[i]} (${(dev * 100).toFixed(3)} %)`);
        n++;
      });
    }
    for (const p of PROPERTY_NAMES) {
      const r = components[id].properties[p];
      if (r.available !== false && r.tier !== "predicted") assert.ok(file.records[p], `${name}: no source points for ${p}`);
    }
  }
  assert.ok(n > 5000, `only ${n} points checked`);
});

test("correlations are finite and positive over their whole range", () => {
  for (const { id, name } of listComponents()) {
    const names = [...PROPERTY_NAMES, ...(GASES.includes(id) ? ["vapourPressure"] : [])];
    for (const p of names) {
      const rec = recordOf(id, p);
      if (!rec || rec.available === false) continue;
      for (let k = 0; k <= 400; k++) {
        const T = rec.Tmin_K + (rec.Tmax_K - rec.Tmin_K) * k / 400;
        const v = evaluate(rec, T);
        assert.ok(Number.isFinite(v) && v > 0, `${name} ${p} at ${T} K: ${v}`);
      }
    }
  }
});

test("the gases' vapour pressures give their normal boiling points within 0.1 K", () => {
  for (const id of GASES) {
    const p = pure(id);
    const vp = components[id].vapourPressure;
    assert.equal(vp.equation, "DIPPR101");
    // fitted to CoolProp, or ChemSep's equation taken over unchanged (formaldehyde: "databank")
    assert.ok(["fitted", "databank"].includes(vp.tier), `${id}: tier ${vp.tier}`);
    if (p.Tb_K == null) {
      // no liquid at 1 atm: the vapour-pressure curve starts above 101.325 kPa, and the record says why
      assert.ok(p.psat(vp.Tmin_K) > 101.325, p.name);
      assert.match(components[id].constants_source, /No normal boiling point/, p.name);
      continue;
    }
    const tb = p.tsat(101.325);
    assert.ok(Math.abs(tb - p.Tb_K) < 0.1, `${p.name}: Tb ${tb.toFixed(3)} K vs ${p.Tb_K} K`);
    assert.ok(Math.abs(tb - points[id].records.vapourPressure.Tb_K_at_101325Pa) < 0.1);
  }
});

// Enthalpy: h(liquid) = h°(T) - ΔHvap(T) in pure.js is not asserted for acetic acid. Its ideal-gas cp
// is the monomer's and its ΔHvap is to the real, largely dimerized vapour, so that h is not consistent
// (review of #12, finding 1; the fix needs the vapour association / equation of state, #13).
const ENTHALPY_NOT_CONSISTENT = new Set(["acetic-acid"]);
// Components written with a gap between their records (the maintainer's decision of 2026-10-14): levulinic acid's
// open liquid densities end at 343 K and its vapour-pressure record starts at 375 K, so at its typical liquid state
// (375 K) the density was refused with an out-of-range note until 2026-11-13; since then (the maintainer's decision,
// docs/decisions/2026-11-13-03-extrapolation-policy.md) it is extrapolated with a note naming the record's range. gamma-Butyrolactone the same:
// its liquid densities end at 333 K, its viscosities at 323 K, and its vapour-pressure record starts at 377 K. Isoamyl
// alcohol too: densities to 332.7 K, viscosities to 323.15 K, vapour pressures from 335.85 K.
// (levulinic acid: its liquid records do not overlap, docs/DATA_RULES.md section 3, "a gap"; the measured heat
// capacity, added on 2026-10-17, ends at 374.12 K, below the 375 K where its vapour pressure starts)
// levulinic acid's viscosity (Lomba et al. 2011, 298-338 K, added 2026-10-18) does not reach the temperature either
const EXTRAPOLATED_AT_TYPICAL_STATE = { "levulinic-acid": ["rho_kg_m3", "cp_J_molK", "mu_Pa_s"], gbl: ["rho_kg_m3", "mu_Pa_s"],
  "isoamyl-alcohol": ["rho_kg_m3", "mu_Pa_s"],
  // the liquid densities of xylitol and erythritol (Hohlein et al. 2017, added 2026-10-18) were measured above their
  // melting points only, so 25 °C is outside them
  xylitol: ["rho_kg_m3"], erythritol: ["rho_kg_m3"] };

test("props() returns liquid and vapour properties for every component at a typical state", () => {
  // styrene at 25 °C: below its measured vapour pressure (303.07 K), so the record is continued with a note (until
  // 2026-11-13 the liquid enthalpy was refused; the maintainer's decision changed it); the strict range mode refuses
  const sty = pure("styrene").props(298.15, 101.325);
  assert.ok(Number.isFinite(sty.h_J_mol) && /^Styrene: vapour pressure at 298\.15 K is 4\.92 K below its range \(303\.07-636 K\)/.test(sty.notes[0]), sty.notes.join(" | "));
  assert.match(withRangePolicy({ strictRanges: true }, () => pure("styrene").props(298.15, 101.325)).notes.join(" "), /outside the range/);
  for (const { id, name } of listComponents()) {
    const p = pure(id);
    const isGas = GASES.includes(id);
    if (p.nonvolatile) {
      // a nonvolatile component (lactic acid) is a liquid at any pressure: its liquid properties at 25 °C are values or
      // "no open data" notes, its enthalpy is the integral of its liquid heat capacity, and it has no vapour state
      const L = p.props(298.15, 101.325);
      assert.equal(L.phase, "liquid", name);
      const none = new Set(Object.entries(components[id].properties).filter(([, r]) => r.available === false).map(([k]) => k));
      const rec = { rho_kg_m3: "liquidDensity", cp_J_molK: "liquidHeatCapacity", mu_Pa_s: "liquidViscosity", k_W_mK: "liquidThermalConductivity" };
      for (const [k, r] of Object.entries(rec)) {
        if (none.has(r)) { assert.equal(L[k], null, `${name} liquid ${k}`); continue; }
        if (EXTRAPOLATED_AT_TYPICAL_STATE[id]?.includes(k)) {
          assert.ok(Number.isFinite(L[k]), `${name} liquid ${k}`); assert.match(L.notes.join(" "), /its range .*This is an extrapolation, not data\./); continue;
        }
        assert.ok(Number.isFinite(L[k]), `${name} liquid ${k}: ${L.notes.join(" ")}`);
      }
      assert.ok(Math.abs(L.h_J_mol) < 1e-9, `${name}: h at the 298.15 K reference ${L.h_J_mol}`);
      continue;
    }
    if (!components[id].vapourPressure && components[id].vapourPressure_missing) {
      // a liquid without an open vapour pressure (2026-10-20): taken as a liquid, its liquid records or "no open data"
      // notes, no enthalpy (no heat of vaporization), the reason in the notes; test/no-vapour-pressure.test.js
      const L = p.props(298.15, 101.325);
      assert.equal(L.phase, "liquid", name);
      assert.equal(L.h_J_mol, null, name);
      assert.match(L.notes.join(" "), /No open data for the vapour pressure/, name);
      continue;
    }
    // liquid: 25 °C for the liquids (acetic acid: 30 °C, above its melting point), below Tb for the gases
    // without a normal boiling point (carbon dioxide): midway along the vapour-pressure curve, at twice the
    // vapour pressure for the liquid and a hundredth of it for the vapour
    const vp = components[id].vapourPressure;
    // (a component whose measured vapour pressures stop below 101.325 kPa, TbNote, is an ordinary liquid at 25 °C;
    // its vapour state is taken there too, where its record applies)
    const Tmid = p.Tb_K == null && !p.TbNote ? 0.5 * (vp.Tmin_K + vp.Tmax_K) : null;
    const TmidV = p.Tb_K == null ? 0.5 * (vp.Tmin_K + vp.Tmax_K) : null;
    // for a gas, Tb - 5 K, but at least 1 K above the triple point (argon: Tb is only 3.5 K above it); for a
    // liquid, 25 °C, or the lowest temperature of its vapour-pressure and liquid-density records when they start
    // above it: styrene (303.07 K: below it there is no open measured vapour pressure, and props() says so) and
    // phenol (a solid at 25 °C; its liquid records start at the triple point, 314.06 K); in general the lowest
    // temperature at which all its liquid records apply (N-methyl-2-pyrrolidone: the ChemSep heat capacity starts at
    // 306.45 K; sulfolane: the measured thermal conductivity starts at 303.15 K)
    const liquidMin = ["liquidDensity", "liquidHeatCapacity", "heatOfVaporization", "liquidViscosity", "liquidThermalConductivity"]
      .map(n => components[id].properties[n]?.Tmin_K ?? 0);
    // for a gas, the highest temperature up to Tb - 5 K at which all its liquid records apply (formaldehyde: the
    // ChemSep liquid thermal conductivity ends at 234 K)
    const liquidMax = ["liquidDensity", "liquidHeatCapacity", "heatOfVaporization", "liquidViscosity", "liquidThermalConductivity"]
      .map(n => components[id].properties[n]?.Tmax_K ?? Infinity);
    const TL = Tmid ?? (isGas ? Math.max(Math.min(p.Tb_K - 5, ...liquidMax), vp.Tmin_K + 1, ...liquidMin) : id === "acetic-acid" ? 303.15
      : Math.max(298.15, vp.Tmin_K, ...liquidMin));
    const L = p.props(TL, Tmid ? 2 * p.psat(Tmid) : 101.325);
    assert.equal(L.phase, "liquid", name);
    const hKeys = ENTHALPY_NOT_CONSISTENT.has(id) ? [] : ["h_J_mol"];
    // a property with an explicit "no open data" marker (propylene glycol: transport properties) is null, with
    // a note that says so; every other one has a value
    // (an ideal-gas heat capacity derived from the liquid's records where no open one exists, pure.js, 2026-10-17,
    // counts as data: test/derived-ideal-gas.test.js)
    const derivedIG = !!p.record("idealGasHeatCapacity")?.derived;
    const none = new Set(Object.entries(components[id].properties).filter(([k, r]) => r.available === false && !(derivedIG && k === "idealGasHeatCapacity")).map(([k]) => k));
    // the enthalpy needs the ideal-gas heat capacity: without it (2-methoxyethanol, no open data) h is null too;
    // the liquid enthalpy, h(ideal gas) - ΔHvap, also needs the heat of vaporization (terephthalic acid: no liquid
    // record, ChemSep's covers only the solid range)
    const recordOf_ = { rho_kg_m3: ["liquidDensity"], cp_J_molK: ["liquidHeatCapacity"], dHvap_J_mol: ["heatOfVaporization"],
      mu_Pa_s: ["liquidViscosity"], k_W_mK: ["liquidThermalConductivity"], h_J_mol: ["idealGasHeatCapacity", "heatOfVaporization"] };
    for (const k of ["rho_kg_m3", "cp_J_molK", "dHvap_J_mol", "mu_Pa_s", "k_W_mK", ...hKeys]) {
      if (recordOf_[k].some(r => none.has(r))) { assert.equal(L[k], null, `${name} liquid ${k}`); assert.match(L.notes.join(" "), /No open data/); continue; }
      if (EXTRAPOLATED_AT_TYPICAL_STATE[id]?.includes(k)) {
        assert.ok(Number.isFinite(L[k]), `${name} liquid ${k}`); assert.match(L.notes.join(" "), /its range .*This is an extrapolation, not data\./); continue;
      }
      assert.ok(Number.isFinite(L[k]), `${name} liquid ${k}: ${L.notes.join(" ")}`);
    }
    // vapour: 10 K above the normal boiling point at 1 kPa
    // (or the lowest temperature at which all its vapour records apply: formic acid's vapour thermal conductivity
    // in chemsep2.xml starts at 420 K)
    const vapourMin = ["idealGasHeatCapacity", "vapourViscosity", "vapourThermalConductivity"]
      .map(n => components[id].properties[n]?.Tmin_K ?? 0);
    // (at most halfway to the critical point: helium's is 1 K above its boiling point, so Tb + 10 K is supercritical)
    const V = TmidV ? p.props(TmidV, p.psat(TmidV) / 100) : p.props(Math.max(Number.isFinite(p.Tc_K) ? Math.min(p.Tb_K + 10, (p.Tb_K + p.Tc_K) / 2) : p.Tb_K + 10, ...vapourMin), 1);
    assert.equal(V.phase, "vapour", name);
    const recordOfV = { cp_J_molK: "idealGasHeatCapacity", mu_Pa_s: "vapourViscosity", k_W_mK: "vapourThermalConductivity",
      h_J_mol: "idealGasHeatCapacity" };
    for (const k of ["cp_J_molK", "mu_Pa_s", "k_W_mK", ...hKeys]) {
      if (none.has(recordOfV[k])) { assert.equal(V[k], null, `${name} vapour ${k}`); continue; }
      // a derived ideal-gas heat capacity ends with the liquid's records, below this vapour state: continued with a note
      // saying why (until 2026-11-13 refused; the maintainer's decision changed it)
      if (derivedIG && recordOfV[k] === "idealGasHeatCapacity" && V.T_K > p.record("idealGasHeatCapacity").Tmax_K) {
        assert.ok(Number.isFinite(V[k]), `${name} vapour ${k}`); assert.match(V.notes.join(" "), /derived from the liquid's records.*This is an extrapolation, not data\./); continue;
      }
      assert.ok(Number.isFinite(V[k]), `${name} vapour ${k}: ${V.notes.join(" ")}`);
    }
  }
});

test("the acetic-acid records carry the enthalpy-consistency warning", () => {
  const props = components["acetic-acid"].properties;
  assert.match(props.idealGasHeatCapacity.source.notes, /[Mm]onomer/);
  assert.match(props.heatOfVaporization.source.notes, /dimerized/);
});

// Measured data, independent of the sources the records were fitted to: NIST WebBook liquid heat
// capacities at 25 °C and heats of vaporization at the normal boiling point
// (validation/data/pure/measured/webbook.json, with the rules and references). Tolerance 2 %, the
// heat-capacity and heat-of-vaporization tolerances of the engineering report in proposal 0002.
test("records agree with measured data from the NIST WebBook within 2 %", () => {
  const M = JSON.parse(readFileSync(new URL("measured/webbook.json", POINTS_DIR)));
  let n = 0;
  for (const [id, e] of Object.entries(M.liquidHeatCapacity)) {
    const used = e.values.filter(v => v.year >= 1970 && Math.abs(v.T_K - 298.15) <= 0.5);
    assert.ok(used.length > 0, id);
    const mean = used.reduce((s, v) => s + v.cp_J_molK, 0) / used.length;
    const got = pure(id).property("liquidHeatCapacity", 298.15);
    const dev = got / mean - 1;
    assert.ok(Math.abs(dev) <= M.tolerance.liquidHeatCapacity,
      `${id} cpL(298.15 K) ${got.toFixed(2)} vs measured mean ${mean.toFixed(2)} J/(mol K): ${(dev * 100).toFixed(2)} %`);
    n++;
  }
  for (const [id, e] of Object.entries(M.heatOfVaporization)) {
    const got = pure(id).property("heatOfVaporization", e.T_K) / 1000;
    const dev = got / e.dHvap_kJ_mol - 1;
    assert.ok(Math.abs(dev) <= M.tolerance.heatOfVaporization,
      `${id} ΔHvap(${e.T_K} K) ${got.toFixed(3)} vs ${e.dHvap_kJ_mol} kJ/mol: ${(dev * 100).toFixed(2)} %`);
    n++;
  }
  assert.ok(n >= 12, `only ${n} comparisons`);
});

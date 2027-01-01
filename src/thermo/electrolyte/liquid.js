/**
 * A water solution with salts, acids, bases and dissolved gases as one liquid phase of whole components (proposal 0035, step E4). The flash
 * gives moles of components; the ions are found inside, at every call (src/equilibrium/speciation.js); back come the partial pressures
 *
 *   water            p = a_w P_sat(T)                       P_sat as in every activity model
 *   CO2, NH3, ...    p = k(T) a of the molecule             k: src/data/ion-gases.json, or Henry's law of src/data/henry.json
 *   HCl, HNO3        p = k(T) a(H+) a(Cl-)                  the molecule in the liquid is left out: the acid is taken as fully split
 *   an organic acid  p = P_sat gamma_inf M_w a              gamma_inf: infinitely dilute in water, from the NRTL pair (monomers in the vapour)
 *   an alcohol       p = P_sat a                            methanol and ethanol with electrolyte NRTL: a solvent beside water, its pure liquid = 1 (enrtl-alcohol.js)
 *   another molecule p = P_sat gamma_inf M_w m              the same with the molality: the salt does not act on it (no salting out)
 * and their exact derivatives by temperature and by moles. Salting out of CO2 comes from the ion model's lambda and zeta terms.
 * Another molecule lowers the activity of water as an ideal solute, ln a_w = ... - M_w m, which with activity coefficient 1 on the molality
 * scale satisfies the Gibbs-Duhem equation.
 *
 * Units: K, kPa, mol. The vapour is an ideal gas. The effect of pressure on the liquid is left out.
 */
import gasData from "../../data/ion-gases.json" with { type: "json" };
import { aqueousSystem, dissolved } from "../../equilibrium/speciation.js";
import { M_WATER } from "./water.js";
import { capacityIntegrals, ionHeat, speciesOfComponent } from "./ions.js";
import { ionParameters } from "./own-pairs.js";
import { speciesHeats } from "./enthalpy.js";
import { idealGasEntropy } from "../enthalpy.js";
import { componentRecord } from "../components.js";
import { createSystem } from "../system.js";
import { pure } from "../pure.js";
import { henry, henryInfo, HENRY_GASES } from "../henry.js";
import { dimerK, monomerPressure } from "../vapour.js";
import { isSolvent, solventSpecies } from "./alcohols.js";
import { fail, failRange, isCheptaError } from "../../util/errors.js";
import { pieces } from "../../util/interpolate.js";
import { quietly, noteExtrapolation } from "../../util/ranges.js";

const R = 8.314462618, T0 = 298.15, H_T = 0.01;
export const ION_GASES = gasData.gases;

/** ln k(T), kPa: the partial pressure is k times the product of the activities. */
export function lnGasConstant(id, T) {
  const g = ION_GASES[id];
  if (g.form === "heat") {   // the same, with the heat capacity of the anion, which changes with T
    const q = capacityIntegrals(ionHeat(Object.keys(g.species).find(s => s !== "H+")).Cp, T), H = g.Cp_gas_J_molK * (T - T0) - q.h, S = g.Cp_gas_J_molK * Math.log(T / T0) - q.s;
    return -g.dG_J_mol / (R * T0) - g.dH_J_mol / R * (1 / T - 1 / T0) + (S - H / T) / R + Math.log(100);
  }
  if (g.form === "sander") return -Math.log(g.Hcp0_mol_m3Pa * Math.exp(g.slope_K * (1 / T - 1 / T0))) + Math.log(997 / 1000);
  return -g.dG_J_mol / (R * T0) - g.dH_J_mol / R * (1 / T - 1 / T0) + g.dCp_J_molK / R * (T0 / T - 1 + Math.log(T / T0)) + Math.log(100);
}

/** Pure water, as in every activity model: ln of the vapour pressure, the enthalpy of the liquid and of the ideal gas. Kept as polynomials: the IAPWS equations took half of a flash. */
const WATER = (() => {
  let sys = null, one = null;
  const get = () => (sys ??= createSystem({ components: ["water"], model: "ideal" })), gas = () => (one ??= pure("water")), range = { from: 273.15, to: 473.15, width: 10 };
  // the step of the slopes reaches 0.01 K beyond the ends of the range; there the functions themselves are called
  return { lnP: pieces(T => Math.log(get().psat(T)[0]), range), hL: pieces(T => quietly(() => get().enthalpy("liquid", T, 101.325, [1])), range), hG: pieces(T => gas().hIdealGas(T), range), sG: (() => { let s = null; return T => (s ??= idealGasEntropy(t => gas().hIdealGas(t)))(T); })(), psat: T => get().psat(T)[0] };
})();

/** What each component is in the liquid. kind: "water", "ions" (never evaporates), "gas" (over its species), "other" (a molecule the ion data do not know), "solvent" (an alcohol beside the water). */
function roleOf(id, ud, model) {
  if (id === "water") return { kind: "water" };
  if (isSolvent(model, id)) {
    let one = null;
    const psat = T => quietly(() => (one ??= createSystem({ components: [id], model: "ideal", userData: ud })).psat(T)[0]);
    return { kind: "solvent", dissolves: true, species: { [solventSpecies(id)]: 1 }, lnK: T => Math.log(psat(T)), psat };
  }
  const rec = componentRecord(id, ud), gas = ION_GASES[id], s = speciesOfComponent(id);
  if (gas) return { kind: "gas", species: gas.species, dissolves: true, lnK: T => lnGasConstant(id, T), range: gas.T_K, strong: rec.class === "electrolyte" };
  if (rec.class === "electrolyte") return { kind: "ions", dissolves: true };
  if (HENRY_GASES.includes(id)) {
    const h = henryInfo(id, "water"), lnK = T => Math.log(quietly(() => henry(id, "water", T)) * M_WATER);
    return { kind: s ? "gas" : "other", light: true, dissolves: !!s, species: s ? { [s]: 1 } : null, lnK, range: [h.Tmin_K, h.Tmax_K] };
  }
  if (rec.class === "nonvolatile" || rec.vapourPressure_missing || !rec.vapourPressure) return { kind: s ? "ions" : "other", dissolves: !!s, stays: true, organic: true };
  // a volatile liquid: infinitely dilute in water, by the activity model's own pair
  let pair = null;
  const dilute = T => {
    pair ??= quietly(() => createSystem({ components: ["water", id], model: "NRTL", userData: ud }));
    const p = pair.psat(T)[1], a = rec.association?.type === "dimer" ? rec.association : null;
    return pair.gammas([1, 0], T)[1] * (a ? monomerPressure(p, dimerK(a, T)) : p);
  };
  return { kind: s ? "gas" : "other", dissolves: !!s, organic: true, species: s ? { [s]: 1 } : null, lnK: T => Math.log(quietly(() => dilute(T)) * M_WATER),
    psat: T => quietly(() => { dilute(T); return pair.psat(T)[1]; }), notes: () => { dilute(T0); return pair.info.estimatedPairs.map(e => e.warning); } };
}

/**
 * The liquid of a list of components.
 * @param {string[]} ids  component ids, water among them
 * @param {object|null} userData  a checked overlay
 * @param {string} model  the ion model (model.js)
 */
export function ionLiquid(ids, userData = null, model = "PITZER") {
  const n = ids.length, iw = ids.indexOf("water"), roles = ids.map(id => roleOf(id, userData, model));
  const names = ids.map(id => componentRecord(id, userData).name);
  const volatile = roles.map(r => r.kind === "water" || !!r.lnK);

  // ---- the functions of temperature: ln k_i (water: ln P_sat) and their slopes, the enthalpies; the last few temperatures are kept
  const kept = new Map();
  const at = T => {
    let c = kept.get(T);
    if (!c) {
      if (kept.size > 32) kept.clear();
      c = { lnK: new Array(n), slope: new Array(n), hG: new Array(n), hL: new Array(n) };
      kept.set(T, c);
    }
    return c;
  };
  const lnKof = (i, T) => (i === iw ? WATER.lnP(T) : roles[i].lnK(T));
  const lnK = (i, T) => {
    const c = at(T);
    if (c.lnK[i] === undefined) { c.lnK[i] = lnKof(i, T); c.slope[i] = (lnKof(i, T + H_T) - lnKof(i, T - H_T)) / (2 * H_T); }
    return c;
  };
  /** Enthalpy of the ideal gas, J/mol, zero at 298.15 K. */
  const hGas = (i, T) => {
    const c = at(T);
    return c.hG[i] ??= i === iw ? WATER.hG(T) : roles[i].strong ? ION_GASES[ids[i]].Cp_gas_J_molK * (T - T0) : pure(ids[i], { userData }).hIdealGas(T);
  };
  // ---- the enthalpy and Gibbs energy of what is dissolved, at infinite dilution (enthalpy.js); kept as polynomials, one for each component
  const range = { from: 273.15, to: 473.15, width: 20 };
  /** A neutral species that is a component of CHEPTA, also one that this liquid does not list (carbon dioxide behind NaHCO3). */
  const neutral = id => {
    const i = ids.indexOf(id), r = i >= 0 ? roles[i] : roleOf(id, userData, model), hG = T => pure(id, { userData }).hIdealGas(T);
    if (r.kind === "solvent") {   // the pure liquid, whose Gibbs energy is that of its vapour at P_sat
      const one = quietly(() => createSystem({ components: [id], model: "ideal", userData })), s = idealGasEntropy(hG);
      return { h: T => quietly(() => one.enthalpy("liquid", T, 101.325, [1])), g: T => hG(T) - T * s(T) + R * T * (r.lnK(T) - Math.log(101.325)) };
    }
    if (r.organic) { const one = quietly(() => createSystem({ components: [id], model: "ideal", userData })), h = T => quietly(() => one.enthalpy("liquid", T, 101.325, [1])), s = idealGasEntropy(h); return { h, g: T => h(T) - T * s(T) }; }
    const s = idealGasEntropy(hG);
    return { h: T => hG(T) - R * T * T * (r.lnK(T + H_T) - r.lnK(T - H_T)) / (2 * H_T), g: T => hG(T) - T * s(T) + R * T * (r.lnK(T) - Math.log(101.325)) };
  };
  const water = { h: WATER.hL, g: T => WATER.hG(T) - T * WATER.sG(T) + R * T * (WATER.lnP(T) - Math.log(101.325)) };
  const heatOf = speciesHeats(neutral, water), made = new Map();
  /** { h, g, unknown } of component i as it dissolves, J/mol; unknown: ids of molecules whose heat capacity is not known. */
  const standard = i => {
    if (!made.has(i)) {
      if (i === iw) made.set(i, { ...water, unknown: [] });
      else if (roles[i].dissolves) {
        const of = Object.entries(roles[i].kind === "solvent" ? roles[i].species : dissolved(ids[i]).species).map(([s, nu]) => [heatOf(s), nu]), sum = f => pieces(T => quietly(() => of.reduce((a, [x, nu]) => a + nu * x[f](T), 0)), range);
        made.set(i, { h: sum("h"), g: sum("g"), unknown: [...new Set(of.map(([x]) => x.unknown).filter(Boolean))] });
      } else { const v = neutral(ids[i]); made.set(i, { h: pieces(v.h, range), g: pieces(v.g, range), unknown: [] }); }
    }
    return made.get(i);
  };
  /** Enthalpy of component i at infinite dilution in water, J/mol. */
  const hLiquid = (i, T) => {
    const c = at(T);
    return c.hL[i] ??= standard(i).h(T);
  };

  // ---- the ions: one solver for each set of components that are really there
  const solvers = new Map();
  function solverOf(l) {
    let k = "";
    for (let i = 0; i < n; i++) if (roles[i].dissolves && l[i] > 0) k += `${i},`;
    let s = solvers.get(k);
    if (!s) {
      const list = ids.map((_, i) => i).filter(i => roles[i].dissolves && l[i] > 0);
      const sys = aqueousSystem(list.map(i => (roles[i].kind === "solvent" ? solventSpecies(ids[i]) : ids[i])), { model, parameters: ionParameters(model, userData) });
      const index = list.map(i => (roles[i].species ? Object.entries(roles[i].species).map(([id, nu]) => [sys.species.indexOf(id), nu]) : null));
      s = { sys, list, index, gives: sys.components.map(c => Object.entries(c.species).map(([id, nu]) => [sys.species.indexOf(id), nu])), last: null };
      solvers.set(k, s);
    }
    return s;
  }

  /**
   * The liquid at T with l[i] moles of each component (l of water above 0).
   * @param {{slopes?: boolean|"T", memory?: object}} [o]  slopes "T": only those by the temperature; memory: { last } of the caller's own, where the search for the ions starts
   *   from (a stage of a column) in place of the last liquid of any kind
   * @returns {object} lnp[i] (null for what stays in the liquid), solution, solver, kg (of water put in); with slopes dlnp[i][j] by l[j], dlnp_dT[i]
   *   and h[i], the partial molar enthalpy of each component (J/mol; the enthalpy of the liquid is the sum of l[i] h[i])
   */
  function evaluate(T, l, { slopes = false, memory = null } = {}) {
    const kg = l[iw] * M_WATER;
    if (!(kg > 0)) throw fail("BAD_INPUT", "The method for salts in water needs water in the liquid.");
    const s = solverOf(l), a = s.list.map(i => l[i] / kg);
    let r = null, lnaw = 0, w = 1;
    if (s.list.length) {
      // start from the last answer only when it is near: far away the ion model has false solutions
      const q = memory ? memory.last : s.last, near = q && q.a.length === a.length && (!memory || q.of === s) && Math.abs(q.T - T) < 15 && a.every((v, k) => v < 1.4 * q.a[k] && v > q.a[k] / 1.4);
      try { r = s.sys.solve(T, a, { derivatives: slopes, start: near ? q.state : undefined }); } catch (e) {
        // no answer because the water is almost gone: that is a range, not a failure of the method
        if (isCheptaError(e) && (e.code === "NO_CONVERGENCE" || /More water would be used up/.test(e.message))) throw failRange("OUT_OF_RANGE", `Salts in water: this liquid is too concentrated for the ion model. ${e.message}`, e.details);
        throw e;
      }
      if (memory) memory.last = { T, a, state: r.state, of: s }; else s.last = { T, a, state: r.state };
      lnaw = r.lnWater; w = r.water_kg;
    }
    let others = 0;
    for (let i = 0; i < n; i++) if (roles[i].kind === "other") others += l[i];
    lnaw -= M_WATER * others / (kg * w);
    const lnp = new Array(n).fill(null);
    for (let i = 0; i < n; i++) {
      if (!volatile[i] || !(l[i] > 0)) continue;
      const k = lnK(i, T).lnK[i];
      if (i === iw) lnp[i] = k + lnaw;
      else if (roles[i].kind === "other") lnp[i] = k + Math.log(l[i] / (kg * w));
      else lnp[i] = k + s.index[s.list.indexOf(i)].reduce((v, [q, nu]) => v + nu * r.lnActivity[q], 0);
    }
    const out = { T, l, kg, lnp, lnaw, solution: r, solver: s };
    if (!slopes) return out;
    out.h = new Array(n).fill(0);
    for (let i = 0; i < n; i++) if (l[i] > 0) out.h[i] = hLiquid(i, T);
    if (r) {
      out.h[iw] -= R * T * T * r.dlnWater_dT;
      s.list.forEach((i, c) => { let d = 0; for (const [q, nu] of s.gives[c]) d += nu * r.dlnActivity_dT[q]; out.h[i] -= R * T * T * d; });
    }
    out.dlnp_dT = new Array(n).fill(0);
    out.dlnp = Array.from({ length: n }, () => new Float64Array(n));
    for (let i = 0; i < n; i++) {
      if (lnp[i] === null) continue;
      const d = out.dlnp[i], other = roles[i].kind === "other";
      out.dlnp_dT[i] = lnK(i, T).slope[i];
      const terms = i === iw || other ? null : s.index[s.list.indexOf(i)];
      if (r && !other) out.dlnp_dT[i] += i === iw ? r.dlnWater_dT : terms.reduce((v, [q, nu]) => v + nu * r.dlnActivity_dT[q], 0);
      if (slopes === "T") continue;
      // by the amounts per kg of water, then by moles; a change of the water scales them all
      let sum = 0;
      if (!other) for (let c = 0; c < s.list.length; c++) {
        const v = i === iw ? r.dlnWater[c] : terms.reduce((u, [q, nu]) => u + nu * r.dlnActivity[q][c], 0);
        d[s.list[c]] = v / kg; sum += v * a[c];
      }
      if (i === iw) for (let j = 0; j < n; j++) if (roles[j].kind === "other") { d[j] = -M_WATER / (kg * w); sum -= M_WATER * l[j] / (kg * w); }
      if (other) { d[i] = 1 / l[i]; sum = 1; }
      d[iw] = -sum / l[iw];
    }
    return out;
  }
  /**
   * ln of the product of the activities of `ions` ({ species: number }) and of `water` molecules, for a crystal (crystals.js): null when an ion is not there.
   * With slopes (an evaluated liquid with slopes: true) also d[j] by l[j]; dT needs slopes true or "T".
   */
  function product(e, ions, water, slopes = false) {
    const r = e.solution, s = e.solver, at = Object.entries(ions).map(([id, nu]) => [s.sys.species.indexOf(id), nu]);
    if (!r || at.some(([q]) => q < 0)) return null;
    const out = { value: at.reduce((v, [q, nu]) => v + nu * r.lnActivity[q], water * e.lnaw) };
    if (r.dlnWater_dT !== undefined) out.dT = at.reduce((v, [q, nu]) => v + nu * r.dlnActivity_dT[q], water * r.dlnWater_dT);
    if (!slopes) return out;
    const d = out.d = new Float64Array(n), kg = e.kg;
    let sum = 0;
    for (let c = 0; c < s.list.length; c++) {
      const v = at.reduce((u, [q, nu]) => u + nu * r.dlnActivity[q][c], water * r.dlnWater[c]);
      d[s.list[c]] = v / kg; sum += v * e.l[s.list[c]] / kg;
    }
    if (water) for (let j = 0; j < n; j++) if (roles[j].kind === "other" && e.l[j] > 0) { const v = -water * M_WATER / (kg * r.water_kg); d[j] = v; sum += v * e.l[j]; }
    d[iw] = -sum / e.l[iw];
    return out;
  }
  /** The solver of a choice of components (their places), as evaluate() makes it. */
  const solverFor = list => solverOf(ids.map((_, i) => (list.includes(i) ? 1 : 0)));
  /** What no reaction changes in 1 mol of a salt that may not be in the list, in the rows of the solver of the whole list; null when its ions are not there. */
  function conservedOf(salt) {
    const at = ids.map((_, i) => i).filter(i => i !== iw && roles[i].dissolves), { sys } = solverFor(at), ions = dissolved(salt).species;
    return Object.keys(ions).every(s => sys.species.includes(s)) ? sys.conservedOf(ions) : null;
  }
  const single = new Map();
  /** Water with one salt alone. */
  const saltLiquid = salt => { if (!single.has(salt)) single.set(salt, ionLiquid(["water", salt], userData, model)); return single.get(salt); };
  /** Water with some alcohols and one salt. */
  const withSalt = (alcohols, salt) => { const k = [...alcohols, salt].join("|"); if (!single.has(k)) single.set(k, ionLiquid(["water", ...alcohols, salt], userData, model)); return single.get(k); };
  /** Forget the earlier answers: a flash then gives the same digits whatever was calculated before it. */
  const reset = () => { for (const s of solvers.values()) s.last = null; };

  /**
   * Gases that the ions could form but that the feed does not name (HCl over NaCl with HNO3, CO2 over NaHCO3): [{ id, name, p }], kPa.
   * The components of a stream are kept, so such a gas cannot leave the liquid.
   */
  function unnamed(e) {
    const out = [], sp = e.solver.sys.species;
    if (!e.solution) return out;
    for (const id of [...Object.keys(ION_GASES), "carbon-dioxide", "hydrogen-sulfide"]) {
      const i = ids.indexOf(id);
      if (i >= 0 && e.l[i] > 0) continue;
      const role = i >= 0 ? roles[i] : roleOf(id, null), terms = Object.entries(role.species).map(([s, nu]) => [sp.indexOf(s), nu]);
      if (terms.some(([q]) => q < 0) || terms.some(([q]) => !(e.solution.molality[q] > 1e-15))) continue;
      out.push({ id, name: componentRecord(id).name, p: Math.exp(role.lnK(e.T) + terms.reduce((v, [q, nu]) => v + nu * e.solution.lnActivity[q], 0)) });
    }
    return out;
  }
  /** Notes for constants used outside their temperatures. */
  function notes(T, l) {
    ids.forEach((id, i) => {
      const r = roles[i];
      if (r.range && l[i] > 0 && (T < r.range[0] - 1e-9 || T > r.range[1] + 1e-9)) {
        noteExtrapolation({ component: names[i], property: "Gas constant over water", lo: r.range[0], hi: r.range[1], value: T, kind: "henry", how: "its own equation" });
      }
    });
  }
  /** The enthalpy of a liquid from evaluate(..., { slopes }), J for the amounts it was given. */
  const enthalpy = e => { let h = 0; for (let i = 0; i < n; i++) if (e.l[i] > 0) h += e.l[i] * e.h[i]; return h; };
  /** The heat capacity it would have if every activity stayed as it is, J/K: the start of a search. */
  const idealCapacity = (T, l) => { let c = 0; for (let i = 0; i < n; i++) if (l[i] > 0) c += l[i] * (standard(i).h(T + 0.1) - standard(i).h(T - 0.1)) / 0.2; return c; };
  /** ln of the pressure over 1 mol/kg of an alcohol, very dilute in water: the scale of its activity in a reaction. */
  const diluteK = (i, T) => (roles[i].dilute ??= roleOf(ids[i], userData, null)).lnK(T);
  return { model, ids, names, n, iw, roles, diluteK, volatile, evaluate, product, heatOf, solverFor, conservedOf, saltLiquid, withSalt, enthalpy, idealCapacity, standard, reset, unnamed, notes, lnK: (i, T) => lnK(i, T).lnK[i], hGas, hLiquid, psatWater: WATER.psat };
}

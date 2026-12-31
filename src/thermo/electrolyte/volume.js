/**
 * Volume and density of a liquid with ions (proposal 0035, step E7): what a reactor needs for concentrations and the time in it.
 *
 *   volume = water left / its density + sum over the dissolved species of n V
 *
 * V of an ion or a dissolved gas (cm3/mol): the equation and the numbers of PHREEQC (U.S. Geological Survey; end of pitzer.dat; calc_vm in src/prep.cpp and
 * calc_dielectrics in src/utilities.cpp of version 3.8.6), in src/data/ion-volumes.json, made by validation/python/ion_volumes.py:
 *   V = 41.84 (0.1 a1 + 100 a2/(2600 + p) + a3/(T - 228) + 1e4 a4/((2600 + p)(T - 228)) - 1e5 W Q) + z^2/2 Av f(I) + (i1 + i2/(T - 228) + i3 (T - 228)) I^i4
 *   f = sqrt(I)/(1 + a0 B sqrt(I));  Q, Av, B from the permittivity of water (./water.js);  p in bar, I in mol/kg
 * Against 72 measured densities (International Critical Tables 1928): within 0.4 % for the salts; caustic and strong acids within 1 % to 10 % by mass, 2 % at 20 %,
 * 5 % too low at 30 % NaOH; sodium acetate, whose ion has no number, 3 % too low at 16 %.
 * Caustic is the bad one: the volume of OH- grows with the ionic strength without end, so 50 % NaOH comes out 27 % too light, 50 % KOH 20 %. HCl stays within 0.2 % to 38 %, H2SO4 within
 * 2.6 % to 70 %, HNO3 3 % to 60 %. Above the strengths of COMPARED the answer carries a warning (`beyond`).
 * A species without numbers there (organic acids and their ions, SO2): the pure liquid of its molecule at 25 °C, or as much as its mass of water. So with any other molecule.
 * Units: K, mol, m3.
 */
import data from "../../data/ion-volumes.json" with { type: "json" };
import { permittivity, M_WATER, T_MIN, T_MAX } from "./water.js";
import { dissociationReactions, species } from "./ions.js";
import { stateTP, saturationT, psat } from "../iapws/if97.js";
import { componentRecord } from "../components.js";
import { pure } from "../pure.js";
import { pieces } from "../../util/interpolate.js";
import { quietly } from "../../util/ranges.js";
import { isCheptaError } from "../../util/errors.js";

const N_A = 6.02214076e23, T0 = 298.15, range = { from: T_MIN, to: T_MAX, width: 20 };
const pressure = T => Math.max(101.325, psat(T) * 1.0001);
const rhoAt = (T, P) => stateTP(T, P).rho;
/** Density of liquid water at 1 atm, or at its vapour pressure where that is higher, kg/m3. */
export const waterDensity = pieces(T => (psat(T) > 101.325 ? saturationT(T).liquid.rho : rhoAt(T, 101.325)), range);
/** Of water at T: Av (cm3/mol), B (1/angstrom), Q (1/bar), p (bar). */
function slopes(T) {
  const P = pressure(T), p = P / 100, rho = rhoAt(T, P), eps = permittivity(T, P), l = 1.671008e-3 / (eps * T);
  const depsdp = (permittivity(T, P + 100) - permittivity(T, P)) / 1, kappa = (rhoAt(T, P + 100) - rho) / rho;   // per bar
  const B = Math.sqrt(8 * Math.PI * N_A * l * rho * 1e-6);
  return { p, B: B * 1e-8, Av: B * l * 83.14462618 * T * (depsdp / eps - kappa / 3), Q: depsdp / eps ** 2 };
}
const A = pieces(T => slopes(T).Av, range), DH_B = pieces(T => slopes(T).B, range);
const own = new Map();
/** The volume of a species as a function (T, I) → cm3/mol, or null without numbers. */
function speciesVolume(id) {
  if (own.has(id)) return own.get(id);
  const rec = data.species[id], z = species(id).charge;
  let f = null;
  if (rec) {
    const [a1 = 0, a2 = 0, a3 = 0, a4 = 0, W = 0, a0 = 0, i1 = 0, i2 = 0, i3 = 0, i4 = 0] = rec.Vm;
    const v0 = rec.Vm.length > 1 ? pieces(T => { const { p, Q } = slopes(T), t = T - 228; return 41.84 * (0.1 * a1 + 100 * a2 / (2600 + p) + a3 / t + 1e4 * a4 / (2600 + p) / t - 1e5 * W * Q); }, range) : () => 0;
    f = rec.Vm.length < 2 ? () => 0 : z ? (T, I) => { const s = Math.sqrt(I); return v0(T) + z * z / 2 * A(T) * s / (1 + a0 * DH_B(T) * s) + (i1 + i2 / (T - 228) + i3 * (T - 228)) * I ** (i4 || 1); } : v0;
  }
  own.set(id, f);
  return f;
}

/** Volume of 1 mol of a molecule as its own liquid at 25 °C (cm3/mol); without a density: that of its mass of water. */
function moleculeVolume(id, ud) {
  const c = componentRecord(id, ud);
  if (c.class !== "electrolyte") try { return { v: quietly(() => 1000 * c.MW / pure(id, { userData: ud }).property("liquidDensity", Math.max(T0, c.properties?.liquidDensity?.Tmin_K ?? T0))), known: true }; } catch (e) { if (!isCheptaError(e)) throw e; }
  return { v: 1000 * c.MW / 997, known: false };
}
/** The molecule that an ion comes from (acetic acid for acetate), or null. */
export function parentMolecule(id) {
  for (let s = id, k = 0; k < 4; k++) {
    const c = species(s).component;
    if (c) return c;
    const r = dissociationReactions().find(q => q.stoichiometry[s] > 0 && Object.keys(q.stoichiometry).some(x => q.stoichiometry[x] < 0 && x !== "H2O" && x !== s))
      ?? dissociationReactions().find(q => q.stoichiometry[s] < 0);
    s = r && Object.keys(r.stoichiometry).find(x => x !== s && x !== "H+" && x !== "H2O");
    if (!s) return null;
  }
  return null;
}

/** Ionic strength, mol/kg, up to which the density was compared with measured ones and is within 3 %; a pair that is not listed: 6. */
const COMPARED = new Map(Object.entries({ "H+|Cl-": 16.8, "H+|NO3-": 23.8, "H+|HSO4-": 36.5, "H+|SO4-2": 36.5, "Na+|OH-": 6.3, "K+|OH-": 6.3, "Ca+2|Cl-": 11.6, "NH4+|SO4-2": 9.7 })), OTHERWISE = 6;
/** What to say about a density beyond the comparison, or null. */
function beyondCompared(ids, m, I) {
  let share = 0, reach = 0, caustic = 0;
  ids.forEach((c, i) => { const zc = species(c).charge; if (zc > 0) ids.forEach((a, j) => { const za = species(a).charge; if (za < 0) { const w = m[i] * zc * m[j] * -za; share += w; reach += w * (COMPARED.get(`${c}|${a}`) ?? OTHERWISE); if (a === "OH-") caustic += w; } }); });
  const limit = share > 0 ? reach / share : Infinity;
  if (!(I > limit * 1.02)) return null;
  return `The density of the solution is an extrapolation: its ionic strength is ${I.toFixed(1)} mol/kg, and the volumes of these ions were compared with measured densities up to ${limit.toFixed(1)} mol/kg. ` +
    `${caustic > 0.2 * share ? "Strong caustic comes out too light: 30 % NaOH by 5 %, 40 % by 13 %, 50 % by 27 %, 50 % KOH by 20 %. Volumes, concentrations and the time in a reactor are off by as much." : "How far off it is, is not known; volumes, concentrations and the time in a reactor follow from it."}`;
}

/**
 * The volume of an evaluated liquid of src/thermo/electrolyte/liquid.js.
 * @returns {{ m3: number, kg_m3: number, assumed: string[], beyond?: string }}  assumed: names of what has no measured volume in water; beyond: a warning, stronger than what was compared
 */
export function solutionVolume(liq, e, ud = null) {
  const r = e.solution, kg = e.kg * (r?.water_kg ?? 1), assumed = [];
  let cm3 = 1e6 * kg / waterDensity(e.T), mass = 0;
  for (let i = 0; i < liq.n; i++) if (e.l[i] > 0) mass += e.l[i] * componentRecord(liq.ids[i], ud).MW / 1000;
  const guess = (key, id, mw) => { const k = `${key}`; if (!own.has(k)) own.set(k, id ? moleculeVolume(id, ud) : { v: 1000 * mw / 997, known: false }); return own.get(k); };
  if (r) e.solver.sys.species.forEach((id, i) => {
    const n = r.molality[i] * kg;
    if (!(n > 1e-19 * kg)) return;
    const f = speciesVolume(id);
    if (f) { cm3 += n * f(e.T, r.ionicStrength); return; }
    cm3 += n * guess(`~${id}`, parentMolecule(id), species(id).MW).v;
    if (r.molality[i] > 1e-3) assumed.push(species(id).name);
  });
  for (let i = 0; i < liq.n; i++) if (liq.roles[i].kind === "other" && e.l[i] > 0) {
    cm3 += e.l[i] * guess(`~~${liq.ids[i]}${liq.ids[i].startsWith("user:") ? JSON.stringify(componentRecord(liq.ids[i], ud).properties?.liquidDensity ?? null) : ""}`, liq.ids[i]).v;
    if (e.l[i] / kg > 1e-3) assumed.push(liq.names[i]);
  }
  const beyond = r && r.ionicStrength > 5 ? beyondCompared(e.solver.sys.species, r.molality, r.ionicStrength) : null;
  return { m3: cm3 * 1e-6, kg_m3: mass / (cm3 * 1e-6), assumed, ...(beyond ? { beyond } : {}) };
}
export { M_WATER };

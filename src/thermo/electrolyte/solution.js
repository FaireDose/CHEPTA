/**
 * Density, viscosity and heat conductivity of water with salts, acids and bases, alone and mixed (decision 2026-12-31-04; layer 1).
 *
 * With w the mass fraction of each dissolved salt, W that of everything dissolved, t the temperature:
 *   1 / rho          = (1 - W) / rho_water + sum of w v(W, t)          M. Laliberte, W. E. Cooper, J. Chem. Eng. Data 49 (2004) 1141
 *   ln(mu / mu_water) = sum of w g(W, t)                               M. Laliberte, J. Chem. Eng. Data 52 (2007) 321
 *   k / k_water      = 1 - sum of a w                                  International Critical Tables V (1929), page 229, table 11
 * The first two as written in the documentation of the thermo library (https://thermo.readthedocs.io/thermo.electrochem.html). The curves v (cm3/g) and g of each salt are
 * polynomials of this project, fitted to free measured tables (src/data/solution-properties.json, made by validation/python/solution_properties.py). One curve for each salt from
 * pure water to the strongest solution measured (H2SO4 and HNO3 to 100 %), so nothing jumps where a stream changes to "heat only" (./strong.js).
 *
 * Which salts are in a mixture? What counts are the ions, so NaCl + KNO3 and KCl + NaNO3 give the same. Each positive ion is shared among the negative ones by their charge.
 * HSO4- with H+ is the curve of sulfuric acid; NaHSO4 and KHSO4 have their own.
 *
 * What was never measured, always named in `assumed`:
 *  - an ion without any measured salt takes, gram for gram, the numbers of a similar ion ("like" in the data file);
 *  - a pair without its own table: ions exchanged, (Ca, Br) = (Ca, Cl) + (Na, Br) - (Na, Cl) per mol of charge;
 *  - water with methanol or ethanol as solvents (electrolyte NRTL): volumes added; the salts change the viscosity and conductivity of the solvent mixture as those of water;
 *  - an organic molecule: the volume of its pure liquid, and for the viscosity one number for all, the mean of eight measured ones.
 * Beyond the strongest solution of a salt its curve goes on along its last slope, which fades out; beyond the temperatures v goes straight on and g is held. `beyond` says so.
 * Units: K, mol, kg, m3, Pa s, W/(m K).
 */
import data from "../../data/solution-properties.json" with { type: "json" };
import { T_MIN, T_MAX } from "./water.js";
import { findSalt, species } from "./ions.js";
import { stateTP, saturationT, psat } from "../iapws/if97.js";
import { componentRecord } from "../components.js";
import { pure } from "../pure.js";
import { pieces } from "../../util/interpolate.js";
import { alcoholOf } from "./alcohols.js";
import { liquidMixtureViscosity } from "../liquid-viscosity.js";
import { liLiquidConductivity } from "../liquid-conductivity.js";
import { quietly } from "../../util/ranges.js";
import { isCheptaError } from "../../util/errors.js";

const T0 = 298.15, range = { from: T_MIN, to: T_MAX, width: 20 };
/** Density of liquid water at 1 atm, or at its vapour pressure where that is higher, kg/m3. */
export const waterDensity = pieces(T => (psat(T) > 101.325 ? saturationT(T).liquid.rho : stateTP(T, 101.325).rho), range);
const ofWater = name => { let w = null; return pieces(T => quietly(() => (w ??= pure("water")).property(name, T)), range); };
const lnMuWater = (f => T => Math.log(f(T)))(ofWater("liquidViscosity")), kWater = ofWater("liquidThermalConductivity");

/** How far a curve goes on beyond its strongest solution, as a mass fraction; how it is read there. */
const REACH = { rho: 0.25, mu: 0.03 }, STEP = { rho: 0.5, mu: 1 }, WORD = { rho: "density", mu: "viscosity" };
/** Kelvin outside the measured temperatures from which the result says so. */
const MARGIN_K = 15;
/** Shares of the dissolved mass from which an estimate, and a salt beyond its table, are named; a mass fraction from which it matters. */
const COUNTS = 0.05, MATTERS = 0.002;

/** A curve of the data file as a function (W, T). */
function curve(q, rec) {
  const at = (w, x) => {
    const s = STEP[q] === 1 ? w : Math.sqrt(w);
    let v = 0;
    for (let j = rec.c.length - 1; j >= 0; j--) { const c = rec.c[j]; let u = 0; for (let i = c.length - 1; i >= 0; i--) u = u * s + c[i]; v = v * x + u; }
    return v;
  };
  const [lo, hi] = rec.t, wm = rec.w, h = 0.5 * wm, reach = REACH[q];
  return (W, T) => {
    const t = T - 273.15, tc = t < lo ? lo : t > hi ? hi : t, x = (tc - 25) / 75, w = W < wm ? W : wm;
    let v = at(w, x);
    if (W > wm) v += (v - at(wm - h, x)) / h * reach * (1 - Math.exp((wm - W) / reach));
    if (q === "rho" && tc !== t && hi > lo) { const d = t > hi ? 1 : -1; v += (at(w, x) - at(w, (tc - d - 25) / 75)) / d * (t - tc); }
    return v;
  };
}

const alias = (c, a) => (c === "H+" && a === "HSO4-" ? "H+|SO4-2" : `${c}|${a}`);
const has = (q, c, a) => data.salts[alias(c, a)]?.[q] !== undefined;
const perCharge = (c, a) => species(c).MW / species(c).charge - species(a).MW / species(a).charge;
const REF_C = ["Na+", "K+", "NH4+", "Li+", "H+", "Ca+2", "Mg+2"], REF_A = ["Cl-", "NO3-", "SO4-2", "Br-"];
const made = new Map();
/** The curve of a pair of ions, or of a dissolved molecule with a table: { f(W, T), w, t, how }; how: null when measured, else the words for it. */
function pairCurve(q, c, a) {
  const key = `${q} ${c}|${a}`;
  let r = made.get(key);
  if (r) return r;
  const own = (x, y) => { const k = `${q}: ${alias(x, y)}`; if (!made.has(k)) { const rec = data.salts[alias(x, y)][q]; made.set(k, { f: curve(q, rec), w: rec.w, t: rec.t, strong: rec.strong, how: null }); } return made.get(k); };
  const c1 = data.like[q][c] ?? c, a1 = data.like[q][a] ?? a, like = [[c, c1], [a, a1]].filter(([x, y]) => x !== y).map(([x, y]) => `${species(x).name} as ${species(y).name}`).join(", ");
  if (has(q, c, a)) r = own(c, a);
  else if (has(q, c1, a1)) r = { ...own(c1, a1), how: like };
  else {
    const R = REF_C.find(x => x !== c1 && has(q, x, a1) && REF_A.some(y => y !== a1 && has(q, c1, y) && has(q, x, y))), X = REF_A.find(y => y !== a1 && has(q, c1, y) && has(q, R, y));
    const parts = [[own(c1, X), perCharge(c1, X)], [own(R, a1), perCharge(R, a1)], [own(R, X), -perCharge(R, X)]], m = perCharge(c1, a1);
    r = { f: (W, T) => parts.reduce((s, [p, k]) => s + k * p.f(W, T), 0) / m, w: Math.min(...parts.map(([p]) => p.w)), strong: parts.find(([p]) => p.strong)?.[0].strong, t: [Math.max(...parts.map(([p]) => p.t[0])), Math.min(...parts.map(([p]) => p.t[1]))],
      how: `${species(c).name} with ${species(a).name} from other salts${like ? ` (${like})` : ""}` };
    if (r.t[0] > r.t[1]) r.t = [25, 25];
  }
  made.set(key, r);
  return r;
}
const moleculeCurve = (q, id) => { const k = `${q} ${id}`; if (!made.has(k)) { const rec = data.salts[id]?.[q]; made.set(k, rec ? { f: curve(q, rec), w: rec.w, t: rec.t, strong: rec.strong, how: null } : null); } return made.get(k); };
/** The number a of k = k_water (1 - sum of a w), and whether it was measured. */
const conductivityOf = key => ({ a: data.salts[key]?.k ?? data.k_mean, known: data.salts[key]?.k !== undefined });

/** Volume of 1 mol of a molecule as its own liquid at 25 °C (cm3/mol); without a density: that of its mass of water. */
function moleculeVolume(id, ud) {
  const c = componentRecord(id, ud);
  if (c.class !== "electrolyte") try { return quietly(() => 1000 * c.MW / pure(id, { userData: ud }).property("liquidDensity", Math.max(T0, c.properties?.liquidDensity?.Tmin_K ?? T0))); } catch (e) { if (!isCheptaError(e)) throw e; }
  return 1000 * c.MW / 997;
}
const volumes = new Map();
const kept = (key, f) => { if (!volumes.has(key)) volumes.set(key, f()); return volumes.get(key); };

/**
 * What is dissolved, as salts and molecules with their masses.
 * @param {[string, number][]} dissolved  species of src/data/ions.json with their mol
 * @param {{ id: string, name: string, n: number, MW: number, ud?: object }[]} [others]  molecules that the ion data do not know
 */
export function dissolvedSalts(dissolved, others = []) {
  const plus = [], minus = [], pairs = [], molecules = [];
  let E = 0, kg = 0;
  for (const [id, n] of dissolved) {
    if (!(n > 0)) continue;
    const s = species(id);
    if (s.charge > 0) { plus.push([id, n * s.charge]); E += n * s.charge; }
    else if (s.charge < 0) minus.push([id, -n * s.charge]);
    else molecules.push({ id, name: s.name, kg: n * s.MW / 1000, n, known: !!data.salts[id], cm3: data.salts[id] ? null : data.molecule.cm3_mol[id] ?? kept(`~${id}`, () => (s.component ? moleculeVolume(s.component) : 1000 * s.MW / 997)), gas: id in data.molecule.cm3_mol });
  }
  const M = minus.reduce((s, [, e]) => s + e, 0);
  for (const [c, ec] of plus) for (const [a, ea] of minus) { const m = ec * (ea / M) * perCharge(c, a) / 1000; if (m > 1e-15 * E) pairs.push({ c, a, kg: m }); }
  for (const o of others) if (o.n > 0) molecules.push({ ...(o.solvent ? { solvent: true } : {}), id: o.id, name: o.name, kg: o.n * o.MW / 1000, n: o.n, known: false, cm3: kept(`~~${o.id}${o.id.startsWith("user:") ? JSON.stringify(componentRecord(o.id, o.ud).properties?.liquidDensity ?? null) : ""}`, () => moleculeVolume(o.id, o.ud)) });
  for (const p of [...pairs, ...molecules]) kg += p.kg;
  return { pairs, molecules, kg };
}

/** The sum over what is dissolved of one property, with what was assumed and what lies beyond the measured solutions. */
function over(q, s, water_kg, T) {
  const total = water_kg + s.kg, W = s.kg / total, assumed = [], strong = [], hot = [];
  let sum = 0;
  const count = (p, r, name) => {
    if (p.kg / total < MATTERS || p.kg < COUNTS * s.kg) return;
    if (r.how && !assumed.includes(r.how)) assumed.push(r.how);
    if (W > r.w * 1.1) strong.push([name, r.w]);
    const t = T - 273.15;
    if (t < r.t[0] - MARGIN_K || t > r.t[1] + MARGIN_K) hot.push([name, r.t]);
    else if (r.strong && W > r.strong[0] * 1.1 && (t < r.strong[1] - MARGIN_K || t > r.strong[2] + MARGIN_K)) hot.push([`${name}, above ${+(100 * r.strong[0]).toPrecision(2)} %`, r.strong.slice(1)]);
  };
  for (const p of s.pairs) { const r = pairCurve(q, p.c, p.a); sum += p.kg / total * r.f(W, T); count(p, r, data.salts[alias(p.c, p.a)]?.name ?? `${species(p.c).name} with ${species(p.a).name}`); }
  for (const m of s.molecules) {
    const r = moleculeCurve(q, m.id);
    if (r) { sum += m.kg / total * r.f(W, T); count(m, r, m.name); continue; }
    sum += q === "rho" ? m.n * m.cm3 / (1000 * total) : m.kg / total * data.molecule.g;
    if (!m.gas && m.kg / total > MATTERS) assumed.push(q === "rho" ? `${m.name} as its pure liquid` : `${m.name} as an average organic molecule`);
  }
  const say = [];
  if (strong.length) say.push(`it holds ${+(100 * W).toPrecision(3)} % by mass, and measured solutions end at ${strong.map(([n, w]) => `${+(100 * w).toPrecision(2)} % (${n})`).join(", ")}`);
  if (hot.length) say.push(`it is at ${(T - 273.15).toFixed(0)} °C, and measured solutions go ${hot.map(([n, [a, b]]) => (a === b ? `with ${a} °C only (${n})` : `from ${a} to ${b} °C (${n})`)).join(", ")}`);
  return { sum, W, assumed, beyond: say.length ? `The ${WORD[q]} of the solution is an extrapolation: ${say.join("; ")}.` : null };
}

/** Without the methanol and ethanol, which count as solvent beside the water. */
const withoutSpirit = s => { const a = s.molecules.filter(m => m.solvent); if (!a.length) return s; return { pairs: s.pairs, molecules: s.molecules.filter(m => !m.solvent), kg: s.kg - a.reduce((q, m) => q + m.kg, 0) }; };
/** Volume of the solution: { m3, kg_m3, assumed, beyond? }. */
export function volumeOf(s, water_kg, T) {
  const spirit = s.molecules.filter(m => m.solvent);
  if (spirit.length) {   // the volume of the salt in its water and that of the pure alcohol
    const v = volumeOf(withoutSpirit(s), water_kg, T), kg = water_kg + s.kg, m3 = v.m3 + spirit.reduce((q, m) => q + m.kg / quietly(() => pure(m.id).property("liquidDensity", T)), 0);
    return { ...v, m3, kg_m3: kg / m3 };
  }
  const r = over("rho", s, water_kg, T), kg = water_kg + s.kg, m3 = kg * ((1 - r.W) / waterDensity(T) + r.sum / 1000);
  return { m3, kg_m3: kg / m3, assumed: r.assumed, ...(r.beyond ? { beyond: r.beyond } : {}) };
}
/** Water with methanol or ethanol: the pure mixture's viscosity (../liquid-viscosity.js) and conductivity (../liquid-conductivity.js), to which the salts are added as to water; null without an alcohol. */
function solventMixture(s, water_kg, T) {
  const a = s.molecules.filter(m => m.solvent);
  if (!a.length) return null;
  const ids = ["water", ...a.map(m => m.id)], n = [water_kg / 0.01801528, ...a.map(m => m.n)], of = ids.map(id => pure(id)), get = (i, name) => quietly(() => of[i].property(name, T));
  const V = i => of[i].MW / get(i, "liquidDensity");
  return { kg: a.reduce((q, m) => q + m.kg, 0), mu: quietly(() => liquidMixtureViscosity(ids, n, T, { mu: i => get(i, "liquidViscosity"), V })).mu, k: liLiquidConductivity(n.map((v, i) => v * V(i)), ids.map((_, i) => get(i, "liquidThermalConductivity"))) };
}
/** Viscosity, Pa s: { mu, assumed, beyond? }. */
export function viscosityOf(s, water_kg, T) {
  const w = solventMixture(s, water_kg, T), r = over("mu", w ? withoutSpirit(s) : s, w ? water_kg + w.kg : water_kg, T);
  return { mu: w ? w.mu * Math.exp(r.sum) : Math.exp(lnMuWater(T) + r.sum), assumed: r.assumed, ...(r.beyond ? { beyond: r.beyond } : {}) };
}
/** Heat conductivity, W/(m K): { k, assumed }. */
export function conductivityOfSolution(s, water_kg, T) {
  const total = water_kg + s.kg, assumed = [], w = solventMixture(s, water_kg, T);
  let f = 1;
  for (const p of [...s.pairs.map(x => ({ kg: x.kg, key: alias(x.c, x.a), name: data.salts[alias(x.c, x.a)]?.name ?? `${species(x.c).name} with ${species(x.a).name}` })), ...s.molecules.filter(m => !m.solvent).map(m => ({ kg: m.kg, key: m.id, name: m.name }))]) {
    const { a, known } = conductivityOf(p.key);
    f -= a * p.kg / total;
    if (!known && p.kg / total > 0.02 && p.kg > COUNTS * s.kg) assumed.push(p.name);
  }
  return { k: (w ? w.k : kWater(T)) * f, assumed };
}

/** The dissolved salts of an evaluated liquid (./liquid.js) and the water left in it, kg. */
export function saltsOf(liq, e, ud = null) {
  const r = e.solution, water_kg = e.kg * (r?.water_kg ?? 1), others = [];
  liq.roles.forEach((role, i) => { if ((role.kind === "other" || role.kind === "solvent") && e.l[i] > 0) others.push({ ...(role.kind === "solvent" ? { solvent: true } : {}), id: liq.ids[i], name: liq.names[i], n: e.l[i], MW: componentRecord(liq.ids[i], ud).MW, ud }); });
  return { salts: dissolvedSalts(r ? e.solver.sys.species.map((id, i) => [id, alcoholOf(id) ? 0 : r.molality[i] > 1e-19 ? r.molality[i] * water_kg : 0]) : [], others), water_kg };
}
/** One salt, acid or base alone in water, percent by mass: the same, for strong feeds and for tables. */
export function saltAlone(id, percent) {
  const s = findSalt(id), n = percent / 100 / s.MW * 1000;
  return { salts: dissolvedSalts(Object.entries(s.ions).map(([ion, nu]) => [ion, nu * n])), water_kg: 1 - percent / 100 };
}
/** How far measured values lie from the calculated ones: 9 of 10 within (validation/python/solution_properties.py). */
const NINE_OF_TEN = { rho: "0.5 %, with several salts 1 %", mu: "6 %, with several salts 11 %" };
export const HOW = Object.freeze({ density: `fitted to measured salt solutions (9 of 10 measured values within ${NINE_OF_TEN.rho})`, viscosity: `fitted to measured salt solutions (9 of 10 measured values within ${NINE_OF_TEN.mu})`,
  conductivity: "water's, less what each salt takes off (table of 1929; within about 3 % of newer measurements)" });
/**
 * All three properties of a solution: { rho (kg/m3), mu (Pa s), k (W/(m K)), notes }. notes: sentences on what was estimated or lies beyond the measured solutions, by
 * property: { rho: [], mu: [], k: [] }.
 */
export function solutionProperties({ salts, water_kg }, T) {
  const v = volumeOf(salts, water_kg, T), m = viscosityOf(salts, water_kg, T), k = conductivityOfSolution(salts, water_kg, T);
  const say = (what, r, off) => [...(r.assumed.length ? [`The ${what} of the solution is partly an estimate, not measured: ${r.assumed.join("; ")}. ${off}`] : []), ...(r.beyond ? [r.beyond] : [])];
  const spirit = salts.molecules.filter(q => q.solvent && q.kg / (water_kg + salts.kg) > 0.02).map(q => q.name.toLowerCase()).join(" and "), mixed = (what, how) => (spirit ? [`The ${what} is an estimate: ${how}${what === "density" ? "; six measured solutions with NaCl and KCl are 1 to 3 % denser" : `; no measured value with salt and ${spirit} was compared`}.`] : []);
  return { rho: v.kg_m3, mu: m.mu, k: k.k, notes: {
    rho: [...say("density", v, "Likely within 0.5 % at 10 % by mass and 3 % at 25 %."), ...mixed("density", `the volumes of the salt solution and of pure ${spirit} added`)],
    mu: [...say("viscosity", m, "Likely within 10 % at 10 % by mass and 30 % at 25 %."), ...mixed("viscosity", `that of water with ${spirit}, raised by the salts as they raise water's`)],
    k: k.assumed.length ? [`The heat conductivity of ${k.assumed.join(", ")} in water was not found measured: the average of the other salts is used, likely within 5 %.`] : [] } };
}
/** The same as a stream shows them (phases[].aqueous). */
export const shownProperties = p => { const notes = [...p.notes.rho, ...p.notes.mu]; return { density_kg_m3: p.rho, viscosity_Pa_s: p.mu, conductivity_W_mK: p.k, ...(notes.length ? { property_notes: notes } : {}), ...(p.notes.k.length ? { conductivity_note: p.notes.k[0] } : {}) }; };
/** Density of one acid or base alone in water, kg/m3. */
export function densityAlone(id, percent, T) { const { salts, water_kg } = saltAlone(id, percent); return volumeOf(salts, water_kg, T).kg_m3; }

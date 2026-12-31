/**
 * Reactions in water with ions (proposal 0035, step E7): the phase "aqueous" of a reaction (layer 1).
 *
 * The user writes the reaction with whole substances (ethyl acetate + NaOH = sodium acetate + ethanol) or with ions (ethyl acetate + OH- = acetate + ethanol).
 * Both become the same net reaction of what is really in the water, `species`: { "ethyl-acetate": -1, "OH-": -1, "CH3COO-": 1, "ethanol": 1 }; Na+ cancels.
 * An id is an ion or dissolved molecule of src/data/ions.json, "H2O", or a component that the ion data do not know (ethanol).
 *
 * Fast reactions are not written: acids, bases, dissociation, neutralisation and crystals find their own equilibrium in every stream
 * (src/equilibrium/speciation.js). A reaction that is only a sum of those is refused, with that reason.
 *
 * Standard state: 1 mol per kg of water, infinitely dilute; water as the pure liquid. K(T) = product of the activities to the power of the coefficients.
 *
 * One zero of the enthalpies. The stream enthalpies have their own zeros (docs/models/electrolytes.md, "Heat"): a gas at 25 °C, dry NaCl, H+ ... `zero(species)`
 * is what must be added to the stream enthalpy of a species to stand on the elements (its enthalpy of formation): for a molecule its formation record, for Na+, Cl-, SO4-2
 * ... the NBS table minus the zero in ions.json, and for an ion that comes from another species the sum over that dissociation. This is the only place where the two meet.
 * Because it follows the dissociations, a fast reaction has the heat 0 here: it is in the stream enthalpy already and cannot be counted twice.
 * The Gibbs energies go the same way at 25 °C; with temperature by the Gibbs-Helmholtz equation from the same enthalpies.
 */
import { componentRecord, findComponent } from "../thermo/components.js";
import { dissociation, dissociationReactions, ionHeat, isSpecies, species as ionRecord, speciesByName, speciesOfComponent } from "../thermo/electrolyte/ions.js";
import { ionLiquid } from "../thermo/electrolyte/liquid.js";
import { fail, isCheptaError } from "../util/errors.js";
import { quietly } from "../util/ranges.js";

const R = 8.314462618, T0 = 298.15;
export const AQUEOUS_STATE = "1 mol per kg of water, infinitely dilute; water as the pure liquid";

/** The name of what a reaction in water holds. */
export const waterName = (id, ud = null) => (id === "H2O" ? "Water" : isSpecies(id) ? ionRecord(id).name : componentRecord(id, ud).name);

/** What a whole substance is in the water: { species: number }. */
export function inWater(id, ud = null) {
  if (id === "H2O" || id === "water") return { H2O: 1 };
  if (isSpecies(id)) return { [id]: 1 };
  const c = componentRecord(id, ud);
  if (c.class === "electrolyte") return c.ions;
  const s = speciesOfComponent(id);
  return { [s ?? id]: 1 };
}

/** The substance or ion of a reaction's stoichiometry, by any name: a species id, or a component id. A component's name wins, so that it stays what the person typed. */
export function reactantId(key, ud = null) {
  const text = String(key).trim();
  if (text === "H2O") return "water";
  if (isSpecies(text) && ionRecord(text).charge !== 0) return text;
  try { return findComponent(text, ud); } catch (e) {
    if (!isCheptaError(e)) throw e;
    const s = isSpecies(text) ? text : speciesByName(text);
    if (s) return s;
    throw e;
  }
}

/** What a rate law or an equilibrium reads: a species id, "H2O" or a component id. NaOH and KOH stand for OH-, HCl, HNO3 and H2SO4 for H+; an acid is its molecule. */
export function readId(key, what, ud = null) {
  const id = reactantId(key, ud), s = Object.keys(inWater(id, ud));
  if (s.length === 1) return s[0];
  if (s.includes("OH-")) return "OH-";
  if (s.includes("H+")) return "H+";
  throw fail("BAD_INPUT", `${what}: ${componentRecord(id, ud).name} is there as ions (${s.join(", ")}). Name the ion that takes part, for example ${s.at(-1)}.`);
}

/** The net reaction between what is really in the water. */
export function netReaction(stoichiometry, ud = null) {
  const out = {};
  for (const [id, nu] of Object.entries(stoichiometry)) for (const [s, k] of Object.entries(inWater(id, ud))) out[s] = (out[s] ?? 0) + nu * k;
  for (const s of Object.keys(out)) if (Math.abs(out[s]) < 1e-9) delete out[s];
  return out;
}

/** Is this net reaction a sum of fast ones (dissociations)? Gauss's method on their coefficients. */
export function happensByItself(net) {
  const ids = Object.keys(net);
  if (!ids.length) return true;
  if (ids.some(s => s !== "H2O" && !isSpecies(s))) return false;
  const all = ["H2O", ...new Set(dissociationReactions().flatMap(r => Object.keys(r.stoichiometry)).filter(s => s !== "H2O"))], at = new Map(all.map((s, i) => [s, i]));
  if (ids.some(s => !at.has(s))) return false;
  const vector = st => { const v = new Float64Array(all.length); for (const [s, nu] of Object.entries(st)) v[at.get(s)] = nu; return v; };
  const rows = dissociationReactions().map(r => vector(r.stoichiometry)), left = vector(net);
  let from = 0;
  for (let c = 0; c < all.length && from < rows.length; c++) {
    let p = -1;
    for (let i = from; i < rows.length; i++) if (Math.abs(rows[i][c]) > 1e-9) { p = i; break; }
    if (p < 0) continue;
    [rows[from], rows[p]] = [rows[p], rows[from]];
    const pivot = rows[from++];
    for (const v of [...rows.slice(from), left]) { const f = v[c] / pivot[c]; if (f) for (let j = c; j < all.length; j++) v[j] -= f * pivot[j]; }
  }
  return left.every(v => Math.abs(v) < 1e-9);
}

export const BY_ITSELF = "This happens by itself and at once in every stream with ions. Neutralisation, dissociation and crystals are calculated without it. What to do: delete it, and mix the streams in a mixer, a heater or any reactor; the heat, the pH and the crystals come out of the balance";

// ---- one zero
const zeros = new WeakMap(), PLAIN = {};
/** The dissolved species of CHEPTA on the elements: { zero(id), H(id, T), G(id, T) }, J/mol. */
export function onElements(ud = null) {
  const key = ud ?? PLAIN;
  if (zeros.has(key)) return zeros.get(key);
  const base = ionLiquid(["water"], ud), known = new Map(), open = new Set(), liquids = new Map();
  /** A molecule in water: its own two-component liquid. */
  const liquidOf = c => { if (!liquids.has(c)) liquids.set(c, c === "water" ? base : quietly(() => ionLiquid(["water", c], ud))); return liquids.get(c); };
  const molecule = c => {
    const f = formation(c, ud), liq = liquidOf(c), i = liq.ids.indexOf(c), h = T => quietly(() => liq.standard(i).h(T));
    // dissolved: the gas at its pressure over 1 mol/kg
    let G0 = null, why = f.G === null ? `no open Gibbs energy of formation for ${componentRecord(c, ud).name}` : null;
    if (f.G !== null) {
      if (liq.volatile[i]) G0 = f.G + R * T0 * (quietly(() => (i === liq.iw ? Math.log(liq.psatWater(T0)) : liq.lnK(i, T0))) - Math.log(100));
      else why = `${componentRecord(c, ud).name} does not evaporate, so its Gibbs energy in water is not known`;
    }
    return { zero: f.H, h, G0, why, notes: f.notes };
  };
  function find(id) {
    if (known.has(id)) return known.get(id);
    let v = null;
    if (id === "H+") v = { zero: 0, h: () => 0, G0: 0, why: null, notes: [] };
    else if (id === "H2O") v = molecule("water");
    else if (!isSpecies(id)) v = molecule(id);
    else if (ionHeat(id)) {
      const r = ionHeat(id), f = ionRecord(id).formation;
      v = { zero: f.Hf_J_mol - r.h0_J_mol, h: base.heatOf(id).h, G0: f.Gf_J_mol, why: null, notes: [] };
    } else if (ionRecord(id).component) v = molecule(ionRecord(id).component);
    else if (!open.has(id)) {
      open.add(id);
      for (const r of dissociationReactions()) {
        const nu = r.stoichiometry[id];
        if (!nu) continue;
        const rest = Object.entries(r.stoichiometry).filter(([s]) => s !== id), of = rest.map(([s]) => { try { return find(s); } catch (e) { if (!isCheptaError(e)) throw e; return null; } });
        if (of.some(x => !x)) continue;
        const add = f => -rest.reduce((a, [, k], i) => a + k * f(of[i]), 0) / nu, K = quietly(() => dissociation(r.id, T0, { model: "PITZER" }).lnK);
        v = { zero: add(x => x.zero), h: base.heatOf(id).h, G0: of.some(x => x.G0 === null) ? null : add(x => x.G0) - R * T0 * K / nu, why: of.map(x => x.why).find(Boolean) ?? null, notes: [...new Set(of.flatMap(x => x.notes))] };
        break;
      }
      open.delete(id);
    }
    if (!v) throw fail("MISSING_DATA", `${waterName(id, ud)} has no open enthalpy of formation, and none follows from the acid or base it comes from.`);
    known.set(id, v);
    return v;
  }
  const H = (id, T) => { const v = find(id); return v.zero + v.h(T); };
  const G = (id, T) => {
    const v = find(id);
    if (v.G0 === null) return null;
    // Gibbs-Helmholtz, Simpson's rule
    const n = Math.max(4, 2 * Math.ceil(Math.abs(T - T0) / 10)), d = (T - T0) / n, f = t => (v.zero + v.h(t)) / (t * t);
    let s = f(T0) + f(T);
    for (let k = 1; k < n; k++) s += (k % 2 ? 4 : 2) * f(T0 + k * d);
    return T * (v.G0 / T0 - s * d / 3);
  };
  const out = { find, zero: id => find(id).zero, H, G };
  zeros.set(key, out);
  return out;
}
let formation = () => { throw new Error("Internal: src/reactions/reaction.js was not loaded."); };
/** The formation record of a component in the reference state of the stream enthalpies: (id, userData) → { H, G, notes }. Given by reaction.js, which reads aqueous.js. */
export const setFormation = f => { formation = f; };

/** Heat of a net reaction on the zeros of the stream enthalpies, J/mol of extent; with the notes of the records. */
export function aqueousHeat(net, ud = null) {
  const on = onElements(ud), notes = new Set();
  let dH = 0;
  for (const [s, nu] of Object.entries(net)) { const v = on.find(s); dH += nu * v.zero; v.notes.forEach(n => notes.add(n)); }
  return { dH_J_mol: dH, notes: [...notes] };
}

/** ΔrH°, ΔrG° and ln K of a net reaction in water at T: { dH_J_mol, dG_J_mol, notes, species }; dG null where a Gibbs energy is missing. */
export function aqueousProperties(net, T, ud = null) {
  const on = onElements(ud), notes = new Set(), list = [];
  let dH = 0, dG = 0;
  for (const [s, nu] of Object.entries(net)) {
    const H = on.H(s, T), G = on.G(s, T), v = on.find(s);
    dH += nu * H;
    dG = G === null || dG === null ? null : dG + nu * G;
    if (G === null && v.why) notes.add(v.why);
    v.notes.forEach(n => notes.add(n));
    list.push({ id: s, nu, record: "in water", H_J_mol: H, G_J_mol: G });
  }
  return { dH_J_mol: dH, dG_J_mol: dG, notes: [...notes], species: list };
}

/** The enthalpy of a species in water at infinite dilution on the zeros of the streams, 298.15 K, J/mol: known also where its enthalpy of formation is not. */
export function streamEnthalpyInWater(s, ud = null) {
  const c = s === "H2O" ? "water" : isSpecies(s) ? null : s;
  if (!c) return quietly(() => ionLiquid(["water"], ud).heatOf(s).h(T0));
  const liq = quietly(() => ionLiquid(c === "water" ? ["water"] : ["water", c], ud));
  return quietly(() => liq.standard(liq.ids.indexOf(c)).h(T0));
}

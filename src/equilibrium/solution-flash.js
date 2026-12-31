/**
 * Two calculations a person can ask for at once (proposal 0035, step E4): a flash of a salt solution given in mol per kg of water, and the ions
 * of a stream. Both are the property method "PITZER" (ion-system.js) with names and text around it.
 */
import { system } from "../system.js";
import { M_WATER } from "../thermo/electrolyte/water.js";
import { fail, isCheptaError } from "../util/errors.js";
import { CRYSTALS } from "../thermo/electrolyte/crystals.js";
import { findComponent } from "../thermo/components.js";
import { dissolved } from "./speciation.js";

const KEYS = ["T_K", "P_kPa", "VF", "H_J_mol", "S_J_molK"], SHORT = { T_K: "T", P_kPa: "P", VF: "VF", H_J_mol: "H", S_J_molK: "S" };

/**
 * The names given, and after them the salts that their ions could make and that have a crystal (NaCl for NaOH with HCl): with the amount 0 they are there only so
 * that the crystal can be named.
 */
export function withPossibleSalts(names) {
  const ions = new Set(), here = new Set(names.map(k => findComponent(k)));
  for (const k of here) try { Object.keys(dissolved(k).species).forEach(s => ions.add(s)); } catch (e) { if (!isCheptaError(e)) throw e; }   // a molecule without ions
  if (ions.has("CO2") && [...here].some(k => ["sodium-hydroxide", "sodium-carbonate"].includes(k))) ions.add("CO3-2").add("HCO3-");
  if (ions.has("NH3") && here.has("sulfuric-acid")) ions.add("NH4+");
  return [...names, ...[...new Set(CRYSTALS.filter(c => Object.keys(c.ions).every(s => ions.has(s))).map(c => c.salt))].filter(id => !here.has(id))];
}

/**
 * A solution at two of temperature, pressure, vapour fraction, enthalpy and entropy (J per mol of everything).
 * @param {{molality: Object<string, number>, T_K?, P_kPa?, VF?, H_J_mol?, S_J_molK?, model?}} spec  molality: mol per kg of the water put in, by name; model "PITZER" (the default) or "ENRTL"
 * @returns {object} T_K, P_kPa, VF, boiling_point_rise_K (boiling points at one pressure only), vapour { mole fractions }, liquid { mol/kg, ions, pH }, crystals [{ crystal, mol, kg }] per kg of water put in, warnings
 */
export function flashSolution(spec = {}) {
  const { molality, model = "PITZER" } = spec;
  if (!molality || typeof molality !== "object" || Array.isArray(molality)) throw fail("BAD_INPUT", "Give the solution as names with mol per kg of water, for example { \"NaCl\": 5 }.");
  const given = KEYS.filter(k => spec[k] != null);
  if (given.length !== 2) throw fail("BAD_INPUT", `Give two of ${KEYS.join(", ")} (got ${given.join(", ") || "none"}). A boiling point: P_kPa and VF = 0.`);
  const amounts = Object.values(molality).map(Number);
  if (amounts.some(v => !(v >= 0 && Number.isFinite(v)))) throw fail("BAD_INPUT", "Every amount must be zero or more mol per kg of water.");
  const names = withPossibleSalts(Object.keys(molality)), sys = system({ components: ["water", ...names], model }), n = [1 / M_WATER, ...names.map((_, i) => amounts[i] ?? 0)], total = n.reduce((a, b) => a + b, 0);
  const r = sys.flash({ z: n.map(v => v / total), ...Object.fromEntries(given.map(k => [SHORT[k], spec[k]])) });
  const of = type => r.phases.find(p => p.type === type) ?? null, V = of("vapour"), L = of("liquid");
  const by = list => Object.fromEntries(sys.ids.map((id, i) => [id, list[i]]).filter(([, v], i) => i <= amounts.length || v > 0));
  // crystals: mol of the salt and kg, for the solution as it was given (one kg of water)
  const crystals = r.phases.filter(p => p.crystal).map(p => ({ crystal: p.crystal, mol: total * p.fraction * p.composition.reduce((a, x, i) => a + (i ? x : 0), 0), kg: total * p.fraction * p.composition.reduce((a, x, i) => a + x * sys.MW[i], 0) / 1000 }));
  let rise = null;
  if (spec.P_kPa != null && L) try { rise = r.T - system({ components: ["water"], model }).bubbleT([1], r.P).T; } catch { /* the pressure is outside the range of water */ }
  const boils = V || r.VF === 0 && given.includes("VF");
  return {
    model: sys.model, spec: r.spec, molality: { ...molality }, T_K: r.T, P_kPa: r.P, VF: r.VF, H_J_mol: r.H_J_mol, ...(r.S_J_molK !== undefined ? { S_J_molK: r.S_J_molK } : {}),
    boiling_point_rise_K: boils ? rise : null,
    vapour: V ? { fraction: V.fraction, y: by(V.composition) } : null,
    liquid: L?.aqueous?.heat_only ? { fraction: 1, x: by(L.composition), pH: null, species: [], heat_only: L.aqueous.heat_only, ...properties(L.aqueous), components_mol_kg: Object.fromEntries(Object.entries(molality).map(([k, v]) => [k, Number(v)])) }
      : L ? { fraction: L.fraction, x: by(L.composition), ...sys.aqueous(r.T, L.composition), ...properties(L.aqueous) } : null,
    crystals, warnings: r.warnings, sources: r.sources,
  };
}

/** Density, viscosity and heat conductivity of the liquid, with what is an estimate, from what the flash shows (src/thermo/electrolyte/solution.js). */
const properties = q => Object.fromEntries(["density_kg_m3", "viscosity_Pa_s", "conductivity_W_mK", "property_notes", "conductivity_note"].filter(k => q?.[k] != null).map(k => [k, q[k]]));

/** The ions, pH and activities of the liquid of a stream (or of a flash result), in the system it is written in; null when it has no liquid. */
export function streamIons(sys, st) {
  if (typeof sys?.aqueous !== "function") throw fail("NOT_AVAILABLE", `Ions are calculated by the method for salts in water (model "PITZER" or "ENRTL"); this system is ${sys?.info?.method ?? sys?.model}.`);
  const L = st?.phases?.find(p => p.type === "liquid");
  return L ? sys.aqueous(st.T_K ?? st.T, L.composition) : null;
}

const num = (v, d = 4) => (v === 0 ? "0" : Math.abs(v) < 1e-3 || Math.abs(v) >= 1e5 ? v.toExponential(d - 2) : String(+v.toPrecision(d)));
/** flashSolution() as text. */
export function flashSolutionText(r) {
  const L = r.liquid, V = r.vapour, wide = 24;
  return [
    `${Object.entries(r.molality).map(([k, v]) => `${v} mol/kg ${k}`).join(", ") || "pure water"}`,
    `${(r.T_K - 273.15).toFixed(2)} °C, ${num(r.P_kPa, 5)} kPa, vapour ${num(100 * r.VF)} mol %${r.boiling_point_rise_K !== null ? `; boils ${r.boiling_point_rise_K.toFixed(2)} K above pure water` : ""}`, "",
    ...(V ? ["Vapour, mol %:", ...Object.entries(V.y).filter(([, y]) => y > 0).map(([k, y]) => `  ${k.padEnd(wide)}${num(100 * y).padStart(11)}`), ""] : []),
    ...(L?.heat_only ? [`Heat only: density ${L.heat_only.density_kg_m3.toFixed(0)} kg/m3, viscosity ${num(1000 * L.viscosity_Pa_s, 3)} mPa s; no boiling point, pH or vapour`, ""] : L ? [`Liquid, mol per kg of water:`, ...Object.entries(L.components_mol_kg ?? {}).map(([k, v]) => `  ${k.padEnd(wide)}${num(v).padStart(11)}`),
      ...(L.pH != null ? [`  pH ${L.pH.toFixed(2)}, activity of water ${L.water_activity.toFixed(4)}`, ...(L.density_kg_m3 ? [`  density ${L.density_kg_m3.toFixed(1)} kg/m3, viscosity ${num(1000 * L.viscosity_Pa_s, 3)} mPa s, heat conductivity ${num(L.conductivity_W_mK, 3)} W/(m K)`] : []), "  as ions:", ...L.species.filter(s => s.molality > 1e-12).sort((a, b) => b.molality - a.molality).map(s => `    ${s.id.padEnd(wide - 2)}${num(s.molality).padStart(11)}`)] : []), ""] : []),
    ...(r.crystals.length ? ["Crystals, per kg of the water put in:", ...r.crystals.map(c => `  ${c.crystal.padEnd(wide)}${num(c.kg).padStart(11)} kg (${num(c.mol)} mol of the salt)`), ""] : L?.saturation?.length ? [`No crystals; nearest: ${L.saturation[0].crystal} at ${num(100 * L.saturation[0].ratio, 3)} % of its solubility product`, ""] : []),
    ...r.warnings.map(w => `Note: ${w}`), ...[...(L?.property_notes ?? []), L?.conductivity_note].filter(Boolean).map(w => `Note: ${w}`), ""].join("\n");
}

/**
 * Two calculations a person can ask for at once (proposal 0035, step E4): a flash of a salt solution given in mol per kg of water, and the ions
 * of a stream. Both are the property method "PITZER" (ion-system.js) with names and text around it.
 */
import { system } from "../system.js";
import { M_WATER } from "../thermo/electrolyte/water.js";
import { fail } from "../util/errors.js";

const KEYS = ["T_K", "P_kPa", "VF", "H_J_mol", "S_J_molK"], SHORT = { T_K: "T", P_kPa: "P", VF: "VF", H_J_mol: "H", S_J_molK: "S" };

/**
 * A solution at two of temperature, pressure, vapour fraction, enthalpy and entropy (J per mol of everything).
 * @param {{molality: Object<string, number>, T_K?, P_kPa?, VF?, H_J_mol?, S_J_molK?}} spec  molality: mol per kg of the water put in, by name
 * @returns {object} T_K, P_kPa, VF, boiling_point_rise_K (boiling points at one pressure only), vapour { mole fractions }, liquid { mol/kg, ions, pH }, warnings
 */
export function flashSolution(spec = {}) {
  const { molality } = spec;
  if (!molality || typeof molality !== "object" || Array.isArray(molality)) throw fail("BAD_INPUT", "Give the solution as names with mol per kg of water, for example { \"NaCl\": 5 }.");
  const given = KEYS.filter(k => spec[k] != null);
  if (given.length !== 2) throw fail("BAD_INPUT", `Give two of ${KEYS.join(", ")} (got ${given.join(", ") || "none"}). A boiling point: P_kPa and VF = 0.`);
  const amounts = Object.values(molality).map(Number);
  if (amounts.some(v => !(v >= 0 && Number.isFinite(v)))) throw fail("BAD_INPUT", "Every amount must be zero or more mol per kg of water.");
  const sys = system({ components: ["water", ...Object.keys(molality)], model: "PITZER" }), n = [1 / M_WATER, ...amounts], total = n.reduce((a, b) => a + b, 0);
  const r = sys.flash({ z: n.map(v => v / total), ...Object.fromEntries(given.map(k => [SHORT[k], spec[k]])) });
  const of = type => r.phases.find(p => p.type === type) ?? null, V = of("vapour"), L = of("liquid");
  const by = list => Object.fromEntries(sys.ids.map((id, i) => [id, list[i]]));
  let rise = null;
  if (spec.P_kPa != null && L) try { rise = r.T - system({ components: ["water"], model: "PITZER" }).bubbleT([1], r.P).T; } catch { /* the pressure is outside the range of water */ }
  const boils = V || r.VF === 0 && given.includes("VF");
  return {
    model: "PITZER", spec: r.spec, molality: { ...molality }, T_K: r.T, P_kPa: r.P, VF: r.VF, H_J_mol: r.H_J_mol, ...(r.S_J_molK !== undefined ? { S_J_molK: r.S_J_molK } : {}),
    boiling_point_rise_K: boils ? rise : null,
    vapour: V ? { fraction: V.fraction, y: by(V.composition) } : null,
    liquid: L?.aqueous?.heat_only ? { fraction: 1, x: by(L.composition), pH: null, species: [], heat_only: L.aqueous.heat_only, components_mol_kg: Object.fromEntries(Object.entries(molality).map(([k, v]) => [k, Number(v)])) }
      : L ? { fraction: L.fraction, x: by(L.composition), ...sys.aqueous(r.T, L.composition) } : null,
    warnings: r.warnings, sources: r.sources,
  };
}

/** The ions, pH and activities of the liquid of a stream (or of a flash result), in the system it is written in; null when it has no liquid. */
export function streamIons(sys, st) {
  if (typeof sys?.aqueous !== "function") throw fail("NOT_AVAILABLE", `Ions are calculated by the method for salts in water (model "PITZER"); this system is ${sys?.info?.method ?? sys?.model}.`);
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
    ...(L?.heat_only ? [`Heat only: density ${L.heat_only.density_kg_m3.toFixed(0)} kg/m3; no boiling point, pH or vapour`, ""] : L ? [`Liquid, mol per kg of water:`, ...Object.entries(L.components_mol_kg ?? {}).map(([k, v]) => `  ${k.padEnd(wide)}${num(v).padStart(11)}`),
      ...(L.pH != null ? [`  pH ${L.pH.toFixed(2)}, activity of water ${L.water_activity.toFixed(4)}`, "  as ions:", ...L.species.filter(s => s.molality > 1e-12).sort((a, b) => b.molality - a.molality).map(s => `    ${s.id.padEnd(wide - 2)}${num(s.molality).padStart(11)}`)] : []), ""] : []),
    ...r.warnings.map(w => `Note: ${w}`), ""].join("\n");
}

/**
 * When does a salt crystallise? (proposal 0035, step E8). For a person who asks about a solution, not a unit: the solubility of a salt with temperature, and for
 * a solution of given strength the temperature at which the first crystals appear, which crystals, and how much of them at each temperature.
 * The numbers are those of the flash with crystals (salt-crystals.js), at 1000 kPa so that nothing boils.
 */
import { system } from "../system.js";
import { ionLiquid } from "../thermo/electrolyte/liquid.js";
import { crystalFor, crystalFunctions, crystalsOfSalt } from "../thermo/electrolyte/crystals.js";
import { findComponent, componentRecord } from "../thermo/components.js";
import { M_WATER, T_MIN, T_MAX } from "../thermo/electrolyte/water.js";
import { withPossibleSalts } from "./solution-flash.js";
import { brent } from "../util/solve.js";
import { fail, isCheptaError } from "../util/errors.js";
import { quietly } from "../util/ranges.js";

const P_kPa = 1000;

/**
 * The solubility of one salt in water at T (K): its stable crystal, how much dissolves, and the heat; null where the ion model or the data end.
 * @returns {{T_K, crystal, name, mol_kg, g_per_100g_water, mass_percent, heat_kJ_mol, tier}|null}  heat: given off when one mole crystallises from the saturated solution
 */
export function saltSolubility(salt, T, { model = "PITZER" } = {}) {
  const id = findComponent(salt), found = crystalsOfSalt(id);
  if (!found.length) throw fail("MISSING_DATA", `CHEPTA has no crystal of ${componentRecord(id).name} with a solubility.`);
  const liq = ionLiquid(["water", id], null, model), MW = componentRecord(id).MW;
  let best = null;
  for (const rec of found) quietly(() => {
    const f = crystalFunctions(crystalFor(rec, model), liq.heatOf), at = m => { const e = liq.evaluate(T, [1 / M_WATER, m]); return liq.product(e, rec.ions, rec.water).value - f.lnK(T); };
    let lo = null, hi = null;
    for (let m = 1e-4; m < 40; m *= 1.25) { let v; try { v = at(m); } catch (e) { if (!isCheptaError(e)) throw e; return; } if (v >= 0) { hi = m; break; } lo = m; }
    if (hi === null || lo === null) return;
    const m = brent(at, lo, hi, { xtol: 1e-12 });
    if (!best || m < best.m) best = { m, rec, f };
  });
  if (!best) return null;
  const { m, rec, f } = best;
  // may the ion model be used there? the flash says so, and what it warns of
  let warnings;
  try { warnings = system({ components: ["water", id], model }).flash({ z: [1 / M_WATER / (1 / M_WATER + m), m / (1 / M_WATER + m)], T, P: P_kPa }).warnings; } catch (e) { if (!isCheptaError(e)) throw e; return null; }
  const e = quietly(() => liq.evaluate(T, [1 / M_WATER, m], { slopes: "T" }));
  return { T_K: T, crystal: rec.id, name: rec.name, mol_kg: m, g_per_100g_water: m * MW / 10, mass_percent: 100 * m * MW / (1000 + m * MW), heat_kJ_mol: (e.h[1] + rec.water * e.h[0] - f.h(T)) / 1000, tier: rec.tier, warnings };
}

/**
 * @param {{molality: Object<string, number>, T_from_K?: number, T_to_K?: number, steps?: number}} spec  molality: mol per kg of the water put in; from hot to cold unless given
 * @returns {object} rows [{ T_K, solubility (one salt alone), crystals [{ crystal, mol, kg }], solution { mol/kg }, refused }], starts { T_K, crystal, on: "cooling"|"heating" }|null, warnings
 */
export function saltCrystallisation({ molality, T_from_K = 373.15, T_to_K = 273.15, steps = 10, model = "PITZER" } = {}) {
  if (!molality || typeof molality !== "object" || Array.isArray(molality) || !Object.keys(molality).length) throw fail("BAD_INPUT", "Give the solution as names with mol per kg of water, for example { \"Na2SO4\": 2 }.");
  if (!(Number.isInteger(steps) && steps >= 1 && steps <= 200)) throw fail("BAD_INPUT", `The number of steps must be a whole number from 1 to 200, found ${steps}.`);
  for (const [k, T] of [["T_from_K", T_from_K], ["T_to_K", T_to_K]]) if (!(T >= T_MIN - 1e-9 && T <= T_MAX + 1e-9)) throw fail("BAD_INPUT", `${k} must be between ${T_MIN} and ${T_MAX} K (0 to 200 °C), found ${T}.`);
  const amounts = Object.values(molality).map(Number);
  if (amounts.some(v => !(v >= 0 && Number.isFinite(v))) || !amounts.some(v => v > 0)) throw fail("BAD_INPUT", "Every amount must be zero or more mol per kg of water, and one of them above zero.");
  const names = withPossibleSalts(Object.keys(molality)), sys = system({ components: ["water", ...names], model }), n = [1 / M_WATER, ...names.map((_, i) => amounts[i] ?? 0)], total = n.reduce((a, b) => a + b, 0), z = n.map(v => v / total);
  const only = amounts.filter(v => v > 0).length === 1 ? sys.ids[1 + amounts.findIndex(v => v > 0)] : null, alone = only && crystalsOfSalt(only).length ? only : null;
  const warnings = new Set(), at = T => {
    const r = sys.flash({ z, T, P: P_kPa }), L = r.phases.find(p => p.type === "liquid"), w = L ? L.composition[0] * M_WATER : 0;
    r.warnings.forEach(t => warnings.add(t));
    return { crystals: r.phases.filter(p => p.crystal).map(p => ({ crystal: p.crystal, mol: total * p.fraction * p.composition.reduce((a, x, i) => a + (i ? x : 0), 0), kg: total * p.fraction * p.composition.reduce((a, x, i) => a + x * sys.MW[i], 0) / 1000 })),
      solution: L ? Object.fromEntries(sys.ids.map((id, i) => [id, L.composition[i] / w]).filter(([id, v]) => id !== "water" && v > 0)) : null };
  };
  const rows = [], safe = T => { try { return at(T); } catch (e) { if (!isCheptaError(e)) throw e; return { refused: e.message }; } };
  for (let k = 0; k <= steps; k++) {
    const T = T_from_K + (T_to_K - T_from_K) * k / steps, s = alone ? saltSolubility(alone, T, { model }) : null;
    if (s) s.warnings.forEach(t => warnings.add(t));
    rows.push({ T_K: T, ...(alone ? { solubility: s && (({ warnings: _, T_K: __, ...rest }) => rest)(s) } : {}), ...safe(T) });
  }
  // the first crystals on the way: halving between the last row without and the first row with them
  let starts = null;
  const k = rows.findIndex(r => r.crystals?.length);
  if (k > 0 && !rows[k - 1].refused) {
    let a = rows[k - 1].T_K, b = rows[k].T_K, first = rows[k];
    for (let it = 0; it < 40 && Math.abs(b - a) > 1e-4; it++) { const m = (a + b) / 2, r = safe(m); if (r.refused) break; if (r.crystals.length) { b = m; first = r; } else a = m; }
    starts = { T_K: b, crystal: first.crystals.map(c => c.crystal).join(" + "), on: T_to_K < T_from_K ? "cooling" : "heating" };
  }
  // one note of each kind: that of the last temperature it was made at
  const notes = new Map([...warnings].filter(t => !/^The heat of dilution/.test(t)).map(t => [t.replace(/\d+(\.\d+)?/g, "#"), t]));
  return { model, molality: { ...molality }, starts, rows, warnings: [...notes.values()] };
}

const num = (v, d = 4) => (v === 0 ? "0" : Math.abs(v) < 1e-3 || Math.abs(v) >= 1e5 ? v.toExponential(d - 2) : String(+v.toPrecision(d)));
/** saltCrystallisation() as text: one table. */
export function crystallisationText(r) {
  const one = r.rows.some(x => x.solubility !== undefined), c = T => (T - 273.15).toFixed(1).padStart(7);
  return [Object.entries(r.molality).map(([k, v]) => `${v} mol/kg ${k}`).join(", "),
    r.starts ? `First crystals on ${r.starts.on}: ${r.starts.crystal}, at ${(r.starts.T_K - 273.15).toFixed(2)} °C` : r.rows[0].crystals?.length ? "Saturated from the first temperature on" : "No crystals between these temperatures", "",
    `${"°C".padStart(7)}${one ? `${"dissolves, g/100 g water".padStart(26)}` : ""}   crystals, kg per kg of water put in`,
    ...r.rows.map(x => `${c(x.T_K)}${one ? (x.solubility ? num(x.solubility.g_per_100g_water) : "-").padStart(26) : ""}   ${x.refused ? "refused (see below)" : x.crystals.map(k => `${num(k.kg)} ${k.crystal}`).join(" + ") || "none"}${x.solution === null ? " (no solution left)" : ""}`), "",
    ...[...new Set(r.rows.map(x => x.refused).filter(Boolean))].slice(0, 2).map(t => `Refused: ${t}`), ...r.warnings.map(w => `Note: ${w}`), ""].join("\n");
}
/** The same as a table for a spreadsheet. */
export const crystallisationCsv = r => {
  const kinds = [...new Set(r.rows.flatMap(x => (x.crystals ?? []).map(c => c.crystal)))];
  return `${["T_C", "solubility_g_per_100g_water", "stable_crystal", ...kinds.map(k => `kg_${k}_per_kg_water`)].join(",")}\r\n${r.rows.map(x => [+(x.T_K - 273.15).toFixed(6), x.solubility?.g_per_100g_water ?? "", x.solubility?.crystal ?? "", ...kinds.map(k => (x.refused ? "" : x.crystals.find(c => c.crystal === k)?.kg ?? 0))].join(",")).join("\r\n")}\r\n`;
};

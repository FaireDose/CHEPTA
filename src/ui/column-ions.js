/**
 * What a column with ions shows besides its stages (proposal 0035, step E9), as plain tables for the screen (flowsheet-view.js, columnTable) and for Excel
 * (column-excel.js): the gas taken out, what was driven out of the liquid, what became of the caustic, and the pH and ions of the stages. DOM-free.
 */
const SUB = "₀₁₂₃₄₅₆₇₈₉", SUP = "⁰¹²³⁴⁵⁶⁷⁸⁹";
/** An ion's formula as it is written: "SO4-2" as SO₄²⁻. */
export function ionText(id) {
  const m = /^(.*?)([+-])(\d*)$/.exec(id), body = m ? m[1] : id;
  return body.replace(/\d/g, d => SUB[d]) + (m ? m[3].replace(/\d/g, d => SUP[d]) + (m[2] === "+" ? "⁺" : "⁻") : "");
}
const list = a => (a.length > 1 ? `${a.slice(0, -1).join(", ")} and ${a.at(-1)}` : a[0]);

/**
 * @param {object} state  the column's result (state)
 * @returns {{ key: string, title: string, head: string[], rows: any[][] }[]}  numbers as numbers
 */
export function ionTables(state = {}) {
  const out = [];
  if (state.gas_removed) out.push({ key: "gas", title: "Taken out of the gas", head: ["Gas", "In, kmol/h", "Left, kmol/h", "Taken out, %", "Left in the dry gas, ppm"],
    rows: state.gas_removed.map(q => [q.name, q.gas_in_kmol_h, q.gas_out_kmol_h, q.removed_percent, q.gas_out_ppm_dry]) });
  if (state.stripped) out.push({ key: "stripped", title: "Driven out of the liquid", head: ["Substance", "In, kmol/h", "Left, kmol/h", "Driven out, %", "Left in the liquid, mg/kg"],
    rows: state.stripped.map(q => [q.name, q.liquid_in_kmol_h, q.liquid_out_kmol_h, q.stripped_percent, q.liquid_out_mg_kg]) });
  if (state.base_in_liquid) {
    const b = state.base_in_liquid, base = list(b.carried_by.map(ionText));
    out.push({ key: "base", title: "What became of the caustic", head: [`Beside the ${base} that leaves`, "Share, %"], rows: b.forms.map(q => [q.ion === "OH-" ? `${ionText(q.ion)} (caustic not used)` : `${ionText(q.ion)} (${q.name})`, q.percent]) });
  }
  return out;
}
/** A percentage near 100 with the digits that say how near: 99.9988. */
export const percentText = v => (v == null ? "–" : v > 99 && v < 100 ? (100 - v < 1e-10 ? "100" : v.toFixed(Math.min(10, Math.max(2, 1 - Math.floor(Math.log10(100 - v)))))) : v.toFixed(v < 0.1 ? 3 : 2));

/** The extra columns of the stages: { heads, cells(stage) }; none for a column without ions. withIons only where the result has them. */
export function ionColumns(profile = []) {
  if (!profile.some(s => s.aqueous)) return { heads: [], cells: () => [] };
  const ids = [...new Set(profile.flatMap(s => Object.entries(s.aqueous?.ions_mol_kg ?? {}).filter(([, m]) => m >= 1e-7).map(([id]) => id)))], salts = profile.some(s => s.aqueous?.saturated);
  return { heads: ["pH", ...(salts ? ["Above saturation"] : []), ...ids.map(id => `${ionText(id)}, mol/kg`)],
    cells: s => [s.aqueous?.pH ?? null, ...(salts ? [s.aqueous?.saturated?.map(q => `${q.crystal} (${+q.times.toPrecision(3)} ×)`).join(", ") ?? ""] : []), ...ids.map(id => s.aqueous?.ions_mol_kg?.[id] ?? 0)] };
}

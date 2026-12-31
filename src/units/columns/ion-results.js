/**
 * What a column with ions says besides its flows (proposal 0035, step E9): the pH of each stage, the gas taken out, what became of the caustic, and its warnings:
 * a stage above the solubility of a salt, a stage near or outside the range of the ion model (named), and carbon dioxide on equilibrium stages.
 */
import { isIonMethod, methodScope } from "../../thermo/method-scope.js";
import { species } from "../../thermo/electrolyte/ions.js";
import { fail, isCheptaError } from "../../util/errors.js";

const sum = v => v.reduce((a, b) => a + b, 0);
const stagesText = list => (list.length === 1 ? `stage ${list[0]}` : `stages ${ranges(list)}`);
/** 1, 2, 3, 5 as "1 to 3, 5". */
function ranges(list) {
  const out = [];
  for (const k of list) { const last = out.at(-1); if (last && last[1] === k - 1) last[1] = k; else out.push([k, k]); }
  return out.map(([a, b]) => (a === b ? `${a}` : b === a + 1 ? `${a}, ${b}` : `${a} to ${b}`)).join(", ");
}

/** The configurations that make no sense with ions, or are not built: refused before the solve, with what to use instead. spec: the block's own. */
export function refuseWithIons(model, spec) {
  if (!isIonMethod(model)) return;
  const label = methodScope(model).label, no = (what, remedy) => fail("NOT_AVAILABLE", `Column: ${what} does not work with the method "${label}". What to do: ${remedy}.`);
  const separator = ["absorber", "stripper"].includes(spec.configuration);
  if (!separator && (spec.mode ?? "shortcut") === "shortcut") throw no("the shortcut (Fenske, Underwood, Gilliland), which takes one relative volatility for the whole column,", "solve this column stage by stage (mode \"rigorous\"): with acids, caustic and salts the volatility changes by decades from stage to stage");
  if (spec.condenser === "decanter") throw no("a decanter on the condenser (two liquids)", "use a total or a partial condenser, or NRTL or UNIQUAC in this column where no salt reaches it");
  if (spec.phases === "VLL" || spec.phases === "LL") throw no("a second liquid on the stages", "look for one liquid (phases \"VL\"), or use NRTL or UNIQUAC in this column where no salt reaches it");
}

/** CO2 on an equilibrium stage: on every column that has any. The numbers and their sources: docs/models/columns.md, "Columns with ions". */
export const CO2_IS_SLOW = "Carbon dioxide reacts slowly in water. An equilibrium stage takes up or gives off far more of it than a real tray or a metre of packing, also with caustic";
export const CO2_REMEDY = "Read the CO2 of this column as the best that is possible. For the size, use a measured column or the maker's numbers. HCl, SO2 and ammonia react at once: there only the way of the gas to the liquid holds a real tray back";

/** SO2 with oxygen: said on every column that has both. Source: docs/models/electrolytes.md, "Sulfur dioxide in caustic". */
export const OXIDATION = "Oxygen turns dissolved sulfite and bisulfite into sulfate. That is not calculated: this result leaves them as they are. In a real scrubber a small or a large part becomes sulfate, depending on traces of metals, pH and time";
export const OXIDATION_REMEDY = "Sulfate does not take up SO2 any more, and it uses the same caustic. Measure the sulfate of the liquid, or feed the part you expect as sodium sulfate";

/**
 * @param {object} sys  the column's system (a method for ions)
 * @param {object[]} stages  of the engine's answer, each with x, T_K, P_kPa, l, v and aqueous
 * @param {{ total: boolean, withIons: boolean }} o  total: stage 1 is a total condenser
 * @returns {{ warnings: object[], aqueous: object[] }}
 */
export function ionStages(sys, stages, { total = false, withIons = false } = {}) {
  const said = new Map(), crystals = new Map(), warnings = [], out = [];
  const note = (text, stage) => {
    const key = text.replace(/\d+(\.\d+)?(e[-+]?\d+)?/gi, "#"), q = said.get(key);
    if (q) q.stages.push(stage); else said.set(key, { text, stages: [stage] });
  };
  for (const s of stages) {
    const { ions, ...a } = s.aqueous;
    let r;
    try { r = sys.stageLiquid(s.T_K, s.P_kPa, s.l, s.stage === 1 && total ? null : s.v); } catch (e) {
      if (!isCheptaError(e)) throw e;
      throw fail(e.code, `Column: stage ${s.stage} (${(s.T_K - 273.15).toFixed(1)} °C, ${a.ionic_strength_mol_kg.toFixed(1)} mol/kg of ions) leaves the range of the method. ${e.message} The column was solved, but its answer is not shown, because this stage cannot be trusted.`, { ...e.details, stage: s.stage });
    }
    for (const w of r.warnings) note(w, s.stage);
    for (const c of r.saturated) { const q = crystals.get(c.name) ?? { ...c, stages: [], worst: 0 }; q.stages.push(s.stage); if (c.ratio > q.worst) { q.worst = c.ratio; q.at = s.stage; } crystals.set(c.name, q); }
    out.push({ ...a, ...(r.saturated.length ? { saturated: r.saturated.map(c => ({ crystal: c.crystal, times: c.ratio })) } : {}), ...(withIons ? { ions_mol_kg: ions } : {}) });
  }
  for (const c of crystals.values()) warnings.push({ code: "SATURATED", stage: c.at, message: `${c.name} would crystallise on ${stagesText(c.stages)}: the liquid holds up to ${c.worst.toPrecision(3)} times its solubility product (stage ${c.at}). Crystals inside a column are not calculated, so this result takes the salt as dissolved. On real trays and packing it would plug them.`,
    remedy: "Use more water or a weaker feed, or a higher temperature where the salt then dissolves better; a stream that leaves the column shows how much falls out." });
  for (const q of said.values()) warnings.push({ code: "METHOD_RANGE", stage: q.stages[0], message: `${q.text.replace(/\.$/, "")} (${q.stages.length === stages.length ? "every stage" : stagesText(q.stages)}).` });
  return { warnings, aqueous: out };
}

/**
 * What was taken out of the gas or out of the liquid, and what became of the caustic.
 * @param {object} sys
 * @param {{ work: object, feeds: object[], gasOut: object, gasFlows: number[], liquidOut: object, bottom: object, separator: boolean }} o  streams; gasFlows: the top gas with its smallest traces; bottom: `aqueous` of the last stage, with ions;
 *   work: the components of the stages (./ion-stages.js), in which ammonia held as NH4Cl is ammonia
 */
export function ionBalance(sys, { work, feeds, gasOut, gasFlows = gasOut.flows, liquidOut, bottom, separator }) {
  const iw = sys.ids.indexOf("water"), gases = feeds.filter(f => f.VF >= 0.5), liquids = feeds.filter(f => !(f.VF >= 0.5)), flows = list => sys.ids.map((_, i) => sum(list.map(f => f.flows[i])));
  const out = {}, gasIn = flows(gases), liquidIn = flows(liquids), dry = sum(gasOut.flows) - gasOut.flows[iw];
  if (separator) {
    const taken = sys.ids.map((_, i) => i).filter(i => i !== iw && !sys.nonvolatile[i] && gasIn[i] > 0 && !(gasOut.flows[i] > 0.999 * (gasIn[i] + liquidIn[i])));
    if (taken.length) out.gas_removed = taken.map(i => ({ component: sys.ids[i], name: sys.names[i], gas_in_kmol_h: gasIn[i], gas_out_kmol_h: gasFlows[i], removed_percent: 100 * (1 - gasFlows[i] / gasIn[i]), gas_out_ppm_dry: dry > 0 ? 1e6 * gasFlows[i] / dry : null }));
    const came = work.to(liquidIn), stays = work.to(liquidOut.flows), left = work.ids.map((id, k) => ({ k, i: sys.ids.indexOf(id) })).filter(({ k, i }) => i >= 0 && i !== iw && !sys.nonvolatile[i] && came[k] > 0 && !(gasIn[i] > 0) && gasOut.flows[i] > 1e-6 * came[k]);
    if (left.length) out.stripped = left.map(({ k, i }) => ({ component: sys.ids[i], name: sys.names[i], liquid_in_kmol_h: came[k], liquid_out_kmol_h: stays[k], stripped_percent: 100 * gasOut.flows[i] / came[k], liquid_out_mg_kg: 1e6 * stays[k] * sys.MW[i] / liquidOut.mass_kg_h }));
  }
  // the charge of Na+, K+ ... and the ions that balance it now
  const ions = Object.entries(bottom.ions ?? {}).map(([id, m]) => ({ id, m, z: species(id).charge })), alkali = ions.filter(q => q.z > 0 && !["H+", "NH4+"].includes(q.id)), plus = sum(alkali.map(q => q.m * q.z));
  const fedBase = sys.ids.some((id, i) => liquidIn[i] > 0 && BASES.has(id.replace(/^salt:/, "")));
  if (fedBase && plus > 1e-6) {
    const all = sum(ions.filter(q => q.z > 0).map(q => q.m * q.z)), forms = ions.filter(q => q.z < 0).map(q => ({ ion: q.id, name: species(q.id).name, percent: 100 * q.m * -q.z / all })).filter(q => q.percent >= 0.005).sort((a, b) => b.percent - a.percent);
    out.base_in_liquid = { carried_by: alkali.map(q => q.id), forms, free_hydroxide_percent: 100 * (ions.find(q => q.id === "OH-")?.m ?? 0) / all };
  }
  return out;
}
const BASES = new Set(["sodium-hydroxide", "potassium-hydroxide", "sodium-carbonate", "sodium-bicarbonate", "K2CO3", "KHCO3", "LiOH", "Ca(OH)2", "Mg(OH)2", "sodium-sulfite", "sodium-bisulfite"]);

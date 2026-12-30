/**
 * Two calculations a person can use at once (proposal 0035, step E3): the pH of a solution, and a titration curve. Both are
 * src/equilibrium/speciation.js with names, warnings and the origin of the numbers around it.
 */
import { aqueousSystem, dissolved } from "./speciation.js";
import { species as speciesRecord } from "../thermo/electrolyte/ions.js";
import { fail, isCheptaError } from "../util/errors.js";

export const PH_CONVENTION = "molality scale, -log10 of the activity of H+; the activity of a single ion is a convention of the ion model, so in strong solutions a pH meter can differ by some tenths";
export const NO_SOLIDS = "Everything is taken as dissolved: a solid that would form (for example calcium carbonate) is not looked for here";
const shown = v => (v < 1e-19 ? 0 : v);   // an absent component is carried as 1e-20 mol/kg
const amountsOf = (o, what) => {
  if (!o || typeof o !== "object" || Array.isArray(o)) throw fail("BAD_INPUT", `Give ${what} as names with mol per kg of water, for example { "NaOH": 1, "CO2": 0.5 }.`);
  return [Object.keys(o), Object.values(o)];
};

/** Where the numbers come from: the tiers, the pairs of ions that are estimates, and those without numbers. */
export function pairOrigin(system, answer) {
  const pairs = system.model.pairs(answer.molality), name = p => p.ions.join(" with ");
  return {
    tiers: [...new Set([...pairs.map(p => p.tier), ...system.reactions.map(r => r.tier)].filter(Boolean))].sort(),
    estimated_pairs: pairs.filter(p => p.tier === "estimate").map(name),
    // only those that can move the pH: both ions above 0.001 mol/kg
    pairs_without_numbers: pairs.filter(p => !p.tier && p.ions.every(s => answer.molality[system.species.indexOf(s)] > 1e-3)).map(name),
  };
}

/** The warnings of an answer: those of the solver and the ion model, and the pairs without numbers they do not name. */
function warningsOf(system, answer, from) {
  const list = system.check(answer), named = list.map(w => w.message).join(" ");
  const rest = from.pairs_without_numbers.filter(p => !named.includes(p));
  if (rest.length) list.push({ code: "pairs_without_numbers", message: noNumbers(rest) });
  return list;
}
const noNumbers = pairs => `No ion model numbers for ${pairs.join("; ")}: only the general effect of the charges is calculated. In measured phosphate buffers of 0.1 mol/kg ionic strength this made the pH 0.05 to 0.08 too low.`;

/**
 * The pH and the species of a solution.
 * @param {{T_K?: number, molality: Object<string, number>, model?: string, without?: string[], parameters?: object}} spec
 *        molality: mol per kg of the water put in, by name: { NaOH: 1, CO2: 0.5 }; T_K: 298.15 unless given; without: dissociations
 *        to switch off
 */
export function solutionPH({ T_K = 298.15, molality, model = "PITZER", without = [], parameters } = {}) {
  const [names, amount] = amountsOf(molality, "the solution");
  const system = aqueousSystem(names, { model, without, parameters });
  const r = system.solve(T_K, amount), from = pairOrigin(system, r);
  return {
    model, T_K, molality: { ...molality }, pH: r.pH, pH_convention: PH_CONVENTION, solids: NO_SOLIDS,
    ionic_strength_mol_kg: r.ionicStrength, water_activity: Math.exp(r.lnWater), water_left_kg: r.water_kg,
    species: system.species.map((id, i) => ({ id, name: speciesRecord(id).name, molality: shown(r.molality[i]), activity: shown(Math.exp(r.lnActivity[i])) })),
    reactions: system.reactions.map((x, i) => ({ id: x.id, stoichiometry: x.stoichiometry, tier: x.tier, extent_mol: Math.abs(r.extent_mol[i]) < 1e-19 ? 0 : r.extent_mol[i] })),
    ...from, warnings: warningsOf(system, r, from),
  };
}

/**
 * The pH while an acid or a base is added in steps.
 * @param {{T_K?: number, solution: Object<string, number>, add: string, to: number, steps?: number, strength_mol_kg?: number,
 *          model?: string, without?: string[], parameters?: object}} spec
 *        solution: mol per kg of water at the start; add: what is added; to: the largest amount added, mol per kg of the water at the
 *        start; strength_mol_kg: of the solution that is added (it brings its water with it); without it the pure substance is added
 * @returns {object} points [{ added_mol, pH, dpH_per_mol, ionic_strength_mol_kg }], steepest [{ added_mol, pH }] (the equivalence
 *          points that show), stopped { added_mol, reason } when the ion model may not be used further on, warnings
 */
export function titrationCurve({ T_K = 298.15, solution, add, to, steps = 20, strength_mol_kg = null, model = "PITZER", without = [], parameters } = {}) {
  const [names, start] = amountsOf(solution, "the solution at the start");
  if (typeof add !== "string" || !add.trim()) throw fail("BAD_INPUT", "Say what is added, for example add: \"NaOH\".");
  if (!(to > 0 && Number.isFinite(to))) throw fail("BAD_INPUT", `The largest amount added must be above zero (mol per kg of water at the start), found ${to}.`);
  if (!(Number.isInteger(steps) && steps >= 1 && steps <= 1000)) throw fail("BAD_INPUT", `The number of steps must be a whole number from 1 to 1000, found ${steps}.`);
  if (strength_mol_kg !== null && !(strength_mol_kg > 0 && Number.isFinite(strength_mol_kg))) throw fail("BAD_INPUT", `The strength of what is added must be above zero mol per kg of water, found ${strength_mol_kg}.`);
  const system = aqueousSystem([...names, add], { model, without, parameters }), iH = system.species.indexOf("H+");
  const wet = strength_mol_kg ? 1 / strength_mol_kg : 0;   // kg of water with each mol added
  let last;
  const at = x => {
    const W = 1 + x * wet, amount = [...start, x].map(v => v / W);
    const r = system.solve(T_K, amount, { derivatives: true, start: last });
    last = r.state;
    // d amount / dx: what is added, and the dilution of everything
    const slope = amount.reduce((a, v, j) => a + r.dlnActivity[iH][j] * ((j === names.length ? 1 : 0) - v * wet) / W, 0) / -Math.LN10;
    return { r, slope, point: { added_mol: x, pH: r.pH, dpH_per_mol: slope, ionic_strength_mol_kg: r.ionicStrength } };
  };
  const points = [], warnings = [], tiers = new Set(), estimated = new Set(), none = new Set();
  let stopped = null;
  for (let k = 0; k <= steps; k++) {
    const x = to * k / steps;
    try {
      const { r, point } = at(x), from = pairOrigin(system, r);
      for (const w of warningsOf(system, r, from)) if (!warnings.some(v => v.code === w.code)) warnings.push({ ...w, from_added_mol: x });
      points.push(point);
      from.tiers.forEach(t => tiers.add(t)); from.estimated_pairs.forEach(p => estimated.add(p)); from.pairs_without_numbers.forEach(p => none.add(p));
    } catch (e) {
      if (k === 0 || !isCheptaError(e) || e.code === "BAD_INPUT") throw e;
      stopped = { added_mol: x, reason: e.message };
      break;
    }
  }
  const lacking = warnings.find(w => w.code === "pairs_without_numbers");
  if (lacking) lacking.message = noNumbers([...none]);   // all of the curve, not only of the first point
  // the steepest places: a point steeper than its neighbours, then closed in on between them; only where the curve is at least
  // twice as steep as somewhere on each side
  const steepest = [], s = points.map(p => Math.abs(p.dpH_per_mol));
  for (let k = 1; k < points.length - 1; k++) {
    if (!(s[k] >= s[k - 1] && s[k] > s[k + 1])) continue;
    let a = points[k - 1].added_mol, b = points[k + 1].added_mol;
    const g = (Math.sqrt(5) - 1) / 2, f = x => Math.abs(at(x).slope);
    let c = b - g * (b - a), d = a + g * (b - a), fc = f(c), fd = f(d);
    for (let it = 0; it < 60 && b - a > 1e-10 * to; it++) {
      if (fc > fd) { b = d; d = c; fd = fc; c = b - g * (b - a); fc = f(c); } else { a = c; c = d; fc = fd; d = a + g * (b - a); fd = f(d); }
    }
    const best = at((a + b) / 2), peak = Math.abs(best.slope);
    if (peak > 2 * Math.min(...s.slice(0, k)) && peak > 2 * Math.min(...s.slice(k + 1))) steepest.push({ added_mol: best.point.added_mol, pH: best.point.pH });
  }
  return { model, T_K, solution: { ...solution }, add: dissolved(add).name, strength_mol_kg, pH_convention: PH_CONVENTION, solids: NO_SOLIDS, points, steepest, stopped,
    tiers: [...tiers].sort(), estimated_pairs: [...estimated], pairs_without_numbers: [...none], warnings };
}

// ---- text, for the command line and the assistant's tool -----------------------------------------------------------------
const num = (v, d = 4) => (v === 0 ? "0" : Math.abs(v) < 1e-3 || Math.abs(v) >= 1e5 ? v.toExponential(d - 2) : String(+v.toPrecision(d)));
const listed = o => Object.entries(o).map(([k, v]) => `${v} mol/kg ${k}`).join(", ") || "pure water";
const notes = r => r.warnings.map(w => `Warning${w.from_added_mol ? ` (from ${num(w.from_added_mol)} mol on)` : ""}: ${w.message}`);

/** solutionPH() as text. */
export function phText(r) {
  const rows = r.species.filter(s => s.molality > 0).sort((a, b) => b.molality - a.molality);
  const wide = Math.max(...rows.map(s => s.id.length), 7) + 2;
  return [`${listed(r.molality)}, ${num(r.T_K - 273.15)} °C`, `pH ${r.pH.toFixed(2)}   ionic strength ${num(r.ionic_strength_mol_kg)} mol/kg   activity of water ${r.water_activity.toFixed(4)}`, "",
    `${"Species".padEnd(wide)}${"mol/kg water".padStart(13)}${"activity".padStart(12)}   name`,
    ...rows.map(s => `${s.id.padEnd(wide)}${num(s.molality).padStart(13)}${num(s.activity).padStart(12)}   ${s.name}`), "",
    ...notes(r), `Numbers: ${r.tiers.join(", ")}. pH: ${r.pH_convention}. ${r.solids}.`, ""].join("\n");
}

/** titrationCurve() as text. */
export function titrationText(r) {
  return [`${listed(r.solution)}, ${num(r.T_K - 273.15)} °C; ${r.add} added${r.strength_mol_kg ? ` as a solution of ${r.strength_mol_kg} mol/kg` : " without water"}`, "",
    `${"added, mol".padStart(11)}${"pH".padStart(8)}`, ...r.points.map(p => `${num(p.added_mol).padStart(11)}${p.pH.toFixed(2).padStart(8)}`), "",
    r.steepest.length ? `Steepest at: ${r.steepest.map(p => `${num(p.added_mol)} mol (pH ${p.pH.toFixed(2)})`).join("; ")}` : "No steep place between the steps.",
    ...(r.stopped ? [`Stopped at ${num(r.stopped.added_mol)} mol: ${r.stopped.reason}`] : []),
    ...notes(r), `Added amounts: mol per kg of the water at the start. Numbers: ${r.tiers.join(", ")}. pH: ${r.pH_convention}. ${r.solids}.`, ""].join("\n");
}
/** titrationCurve() as a table for a spreadsheet. */
export const titrationCsv = r => `${["added_mol", "pH", "dpH_per_mol", "ionic_strength_mol_kg"].join(",")}\r\n${r.points.map(p => [p.added_mol, p.pH, p.dpH_per_mol, p.ionic_strength_mol_kg].join(",")).join("\r\n")}\r\n`;

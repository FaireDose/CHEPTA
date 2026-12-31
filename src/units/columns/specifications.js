/**
 * Design specifications of the rigorous column (proposal 0015, Part II, step 11; milestone M4): instead of a reflux
 * ratio, a boil-up ratio or a product flow, the user fixes what the column must deliver, and the solver finds the
 * ratios and flows that deliver it:
 *
 *   { kind: "purity", product: "distillate" | "bottoms" | "side_draw", draw?: 1, component, value, basis?: "mole" | "mass" }
 *   { kind: "distillate_purity" | "bottoms_purity", component, value, basis? }       (the same, the product in the name)
 *   { kind: "recovery", product, draw?, component, value }          the share of the component's feed that leaves in it
 *   { kind: "component_flow", product, draw?, component, value, basis? }             mol/s (basis "mass": kg/s)
 *   { kind: "stage_temperature", stage, value }                                      K
 *
 * `component` is an index (from 0) or a name. They stand in the engine's `specs` beside its own (reflux_ratio,
 * boilup_ratio, distillate_rate, bottoms_rate, condenser_duty, reboiler_duty); together they must number the column's
 * degrees of freedom (two; one with a decanter or for a reboiled stripper). A side draw given without a rate adds one
 * degree of freedom: its rate is found too, for one more specification.
 *
 * The method: an outer loop around the stage solver (engine.js, solveCascade). The free variables are the engine's own
 * specifications that the user left open, in this order: the reflux ratio, the distillate flow, the boil-up ratio
 * (and the rates of the side draws given without one). The outer loop is Newton's method on
 *
 *   g_k(p) = s_k(column solved with p) - s_k(asked)        one per design specification
 *
 * in the variables p = ln(ratio), logit(D / (F - side draws)), ln(draw rate / F), so that every trial point is a
 * column (a positive ratio, a distillate between nothing and everything); s is the logit of a purity or a recovery
 * (a purity of 0.999 and an impurity of 0.001 are then met to the same relative accuracy), the logarithm of a flow, a
 * temperature over 10 K. The Jacobian of the outer loop comes from the converged column itself: by the implicit function
 * theorem the stage solver's own Jacobian gives how every stage variable answers to a ratio, a product flow or a draw
 * rate (engine.js, `sensitivities`), so one outer step costs one column and one Jacobian more (finite differences
 * between two columns where that is not available: a duty). Every column is started from the last one solved, without
 * the continuation; a step is halved until the residual falls. With one free variable, a scan of its whole range followed by a bracketing secant search (the
 * Illinois variant of regula falsi) takes over when Newton's method fails: it either finds the solution or shows
 * that the range holds none.
 *
 * Why an outer loop, and not the specifications among the MESH equations (docs/decisions/2026-11-11-01-column-
 * specifications.md has the full argument):
 *  - DWSIM's Naphtali-Sandholm solver writes one specification in place of the condenser's energy balance and one in
 *    place of the reboiler's, each a function of that end's own variables (component fraction, component flow,
 *    component recovery, product flow, stream ratio, temperature, duty; DWSIM, GPL-3.0, DWSIM.UnitOperations/
 *    UnitOperations/RigorousColumnSolvers/NewtonRaphson.vb, the block "handle user specs", branch "windows",
 *    https://github.com/DanWBR/dwsim, read 2026-11-11). That keeps the Jacobian block-tridiagonal, but only for one
 *    specification per end, on that end's product. Two specifications on one product (a purity and a recovery), a
 *    stage temperature inside the column or a specification on a side draw couple distant stages; here they need
 *    nothing new.
 *  - This engine reaches long columns with very pure products by a continuation that first solves a column without
 *    any separation (engine.js, step 3). A purity cannot be met by such a column, so a purity among the equations
 *    would take the continuation away. The ChemSep Book says the same of its own continuation in the stage
 *    efficiency: "it cannot, without modification, handle problems in which a product stream purity is specified"
 *    (H. A. Kooijman and R. Taylor, 2nd edition, 2006, public domain, http://www.chemsep.org/downloads/docs/book2.pdf,
 *    section 13.5, "Continuation Methods for Difficult Problems", p. 224, read 2026-11-11).
 *  - A specification that no column can meet makes Newton's method on the whole system fail without saying why. The
 *    outer loop sees how each specification answers to the reflux and to the product flow, so it can say what the
 *    column reaches at most and what limits it.
 * The price: several column solutions for one answer (each started from the last, so a few Newton iterations each).
 *
 * Which path each specification takes (proposal 0025, step 2; the maintainer, 2026-11-18; docs/decisions/
 * 2026-11-18-07-purity-in-mesh.md):
 *  - a column with a decanter (one degree of freedom) and one purity of its bottoms, on the mole or the mass basis,
 *    with no side draw and no other specification: the purity among the MESH equations, as DWSIM writes a component
 *    fraction (the same file and block as above: its residual ln(x / value), the mass fraction on the mass basis, in
 *    place of the reboiler's energy balance; DWSIM's own reboiler fraction reads the condenser's basis, a slip not
 *    copied). engine.js MESH_SPECS; the Jacobian stays block-tridiagonal. A decanter's trial columns at a fixed
 *    distillate flow are the hard ones near the dry end (the
 *    entrainer columns of proposal 0025: decision 2026-11-18-01 found the product flow a poor parameter there), and the
 *    outer loop refused even the easy entrainer columns at its first trial column. If the MESH equations do not
 *    converge, the outer loop below is tried as before, its `tried` starting with that attempt;
 *  - a column that has a restart profile (a flowsheet's last answer of the block, a design specification's next solve,
 *    a `start` given; proposal 0028, item 1, the maintainer, 2026-11-26; docs/decisions/2026-11-26-01-column-specs-in-
 *    mesh.md), whose design specifications are all purities, recoveries or component flows of the distillate, the
 *    vapour distillate, the bottoms or a side draw of given rate, with any condenser: the specifications among the MESH
 *    equations, one Newton solve from the profile, each in place of the energy balance of the end it frees (engine.js,
 *    product_spec: ln(x / value), ln(p_i / (value f_i)), ln(p_i / value), the forms of DWSIM's NewtonRaphson.vb; The
 *    ChemSep Book, section 13.2.4). Where that does not converge, the paths below, their `tried` starting with this
 *    attempt. The cold first call (no profile) keeps the outer loop: the continuation that solves it cannot hold a
 *    purity (above);
 *  - a ratio of the distillate, the bottoms or a side draw without a rate to the feed (flow_ratio, denominator "feed"):
 *    that flow, r F from the column's feed at this call, as distillate_to_feed (productFlows; CHEPTA-Lab M9, decision
 *    2026-12-01-04); the other design specifications of the column, if any, then by the paths below;
 *  - every other design specification (every column without a decanter, a distillate purity with a decanter, two
 *    specifications, a recovery, a component flow, a stage temperature, side draws): the outer loop, unchanged. A
 *    distillate purity with a decanter was tried among the MESH equations too and not kept: the decanter's distillate
 *    is a liquid of a three-phase state and hardly moves along a column's branch, so its purity hardly fixes the
 *    column (asked for F9's own distillate water, it converged to another column, 3.2 mol/s apart in the bottoms).
 *
 * With one free variable (CHEPTA-Lab M9, decision 2026-12-01-04): Newton's method stops where two steps in a row were cut
 * short by trial columns that failed; the scan then goes outward from the closest column to the first change of sign and
 * searches that bracket, each of its trial columns by the stage solver's full path (from the neighbour, then cold);
 * only where that finds nothing, the whole range as before. While the search runs its closest column goes with the
 * progress reports, so that a time-out carries it (error.details.best).
 *
 * Fail loudly (AGENTS.md, "Rules for code"). Refused before anything is solved (BAD_INPUT): a purity or a recovery
 * outside 0 to 1, a component that is not in the feed, a component flow above its feed, purities of one product that
 * add up to more than 1, a purity that a given product flow cannot hold. Refused as outside what the column can do
 * (OUT_OF_RANGE), with the reason and what would make it feasible:
 *  - a binary azeotrope between the feed and the purity asked for (found by the method's own azeotrope search); a
 *    decanter is exempt, since it crosses the azeotrope by the liquid-liquid split;
 *  - with one free variable, a range that holds no solution: the message gives the largest and the smallest value the
 *    specification reaches and where (a fixed reflux below the minimum for a purity; too few stages). Only where the
 *    whole range is accounted for (provenOut; docs/decisions/2026-12-22-06-condenser-temperature-search.md): each end
 *    solved, or a physical end (the reboiler has nothing left to do), or a reason why nothing beyond can meet it
 *    (beyondEnd). Otherwise NO_CONVERGENCE, with the closest column, the range solved and the part that was not;
 *  - with the reflux free, a specification still short at REFLUX_PROBE, a reflux ratio of 100 (near total reflux): the
 *    stages are too few, or an azeotrope is in the way (named when the method finds one near the product).
 * Anything else that fails is NO_CONVERGENCE, with the closest point reached: it is not a statement that the
 * specifications cannot be met. A result is returned only when every design specification is met within
 * SPEC_TOLERANCE; `specifications` lists each with the value asked, the value reached and the difference, and
 * `adjusted` the variables found.
 */
import { checkTime, setColumnProgress } from "../../util/progress.js";
import { fail } from "../../util/errors.js";
import { findAzeotrope, binaryAzeotropes } from "../../equilibrium/azeotrope.js";

/** The design specifications (milestone M4). */
export const DESIGN_SPECS = Object.freeze(["distillate_purity", "bottoms_purity", "purity", "recovery", "component_flow", "stage_temperature", "component_ratio", "flow_ratio"]);
const BASE = ["reflux_ratio", "boilup_ratio", "distillate_rate", "bottoms_rate", "condenser_duty", "reboiler_duty", "reflux_rate", "distillate_to_feed"];
/** The flows a ratio of two flows (flow_ratio) may name; a side draw as { flow: "side_draw", draw: 1 } (from 1). */
const FLOWS = ["reflux", "distillate", "vapour_distillate", "bottoms", "boilup", "feed", "side_draw"];
/** A design specification is met when its scaled residual (see the file header) is below this: for a purity x, about
 *  1e-6 x (1 - x); for a flow, a relative 1e-6; for a temperature, 1e-5 K. */
export const SPEC_TOLERANCE = 1e-6;
/** The reflux and boil-up ratios the outer loop may take (this project's choice: a column asked to run outside them
 *  is refused with the reason). */
export const RATIO_RANGE = Object.freeze([1e-3, 1e3]);
/** The reflux ratio taken as "near total reflux" when a failure is diagnosed. */
export const REFLUX_PROBE = 100;
const LOGIT_MAX = Math.log(0.9999 / 0.0001);
const MAX_OUTER = 30;
/** The scan of one free variable (explore): the halvings toward the first column that cannot be solved; the reboiler's
 *  duty taken as "next to nothing", as a share of the duty of the scan's smallest distillate; and how far from the value asked, in changes
 *  across a stretch of failed columns, both its ends must be for the value not to be met inside (this project's choice). */
const FRONTIER = 5, REBOILER_END = 1e-3, HOLE = 2, TRACE = 0.01;
/** The walk of the values asked for from the closest column's (walk below): the first, the largest and the smallest
 *  step as a share of the way, and the most steps; with one free variable only where the closest column is `far` from the
 *  value asked in the scaled form (a flow e^5 = 150 times off), nearer the scan has it (this project's choice). */
const WALK = Object.freeze({ first: 1 / 8, max: 1 / 4, min: 1 / 64, steps: 40, far: 5 });

const sum = v => v.reduce((a, b) => a + b, 0);
const fmt = v => +Number(v).toPrecision(4);
const fmt6 = v => +Number(v).toPrecision(6);
/** A reached value for a message: a fraction just below 1 that would print as 1 is printed as 1 - its difference. */
const fmtReach = v => (v < 1 && fmt6(v) === 1 ? `1 - ${+(1 - v).toPrecision(2)}` : `${fmt6(v)}`);
const logit = a => { const c = Math.min(Math.max(a, 1e-300), 1 - 1e-16); return Math.log(c / (1 - c)); };

/** Does the column carry a design specification, or a side draw whose rate is to be found? */
export const hasDesign = opts => (Array.isArray(opts?.specs) && opts.specs.some(s => DESIGN_SPECS.includes(s?.kind)))
  || (Array.isArray(opts?.draws) && opts.draws.some(d => d && d.rate == null && d.share == null && !d.free));

function componentIndex(c, th, sys, what) {
  if (Number.isInteger(c) && c >= 0 && c < th.n) return c;
  if (typeof c === "string") {
    const k = c.trim().toLowerCase();
    const i = (sys?.ids ?? []).findIndex(id => String(id).toLowerCase() === k);
    if (i >= 0) return i;
    const j = th.names.findIndex(nm => String(nm).toLowerCase() === k);
    if (j >= 0) return j;
  }
  throw fail("BAD_INPUT", `Column: ${what}: give its component, one of ${th.names.join(", ")} (got ${JSON.stringify(c)}).`);
}

/** The design specifications, normalized and checked against the feed. */
function normalize(opts, th) {
  const n = th.n, names = th.names, N = Number(opts.stages);
  if (!Array.isArray(opts.feeds) || !opts.feeds.length || opts.feeds.some(f => !Array.isArray(f?.flows) || f.flows.length !== n || f.flows.some(v => !(v >= 0)))) {
    throw fail("BAD_INPUT", `Column: give at least one feed, each with ${n} component flows, none negative.`);
  }
  const feed = opts.feeds.reduce((a, f) => a.map((v, i) => v + Number(f.flows[i])), new Array(n).fill(0)), F = sum(feed);
  if (!(F > 0)) throw fail("BAD_INPUT", "Column: the feeds have no flow.");
  const draws = (opts.draws ?? []).map(d => ({ ...d, free: d?.rate == null && d?.share == null }));
  let MW = null;
  const molarMass = () => {
    MW = MW ?? opts.molarMass ?? opts.sys?.MW ?? th.MW ?? null;
    if (!Array.isArray(MW) || MW.length !== n || MW.some(v => !(v > 0))) throw fail("BAD_INPUT", "Column: a specification on the mass basis needs the components' molar masses (the property system, or molarMass in g/mol).");
    return MW;
  };
  const design = [], base = [];
  for (const [k, s] of (opts.specs ?? []).entries()) {
    if (!DESIGN_SPECS.includes(s?.kind)) { base.push(s); continue; }
    const what = `specification ${k + 1} (${s.kind})`;
    const value = Number(s.value);
    if (!Number.isFinite(value)) throw fail("BAD_INPUT", `Column: ${what} needs a number (got ${JSON.stringify(s.value)}).`);
    if (s.kind === "stage_temperature") {
      const st = Number(s.stage);
      if (!(Number.isInteger(st) && st >= 1 && st <= N)) throw fail("BAD_INPUT", `Column: ${what}: give its stage, 1 to ${N} (got ${JSON.stringify(s.stage)}).`);
      if (!(value > 0)) throw fail("BAD_INPUT", `Column: ${what}: the temperature must be above 0 K (got ${value}).`);
      design.push({ kind: s.kind, stage: st, value, unit: "K", label: `the temperature of stage ${st}` });
      continue;
    }
    if (s.kind === "flow_ratio") {
      // a ratio of two of the column's flows (proposal 0029, step 5)
      const term = (t, which) => {
        const f = typeof t === "string" ? { flow: t } : t;
        if (!f || !FLOWS.includes(f.flow)) throw fail("BAD_INPUT", `Column: ${what}: the ${which} is one of ${FLOWS.join(", ")} (a side draw as { flow: "side_draw", draw: 1 }); got ${JSON.stringify(t)}.`);
        if (f.flow === "vapour_distillate" && opts.ends?.condenser !== "vapour_liquid") throw fail("BAD_INPUT", `Column: ${what}: the vapour distillate is the vapour + liquid condenser's (condenser "vapour_liquid").`);
        if (f.flow === "side_draw") {
          const k = Number(f.draw ?? 1);
          if (!(Number.isInteger(k) && k >= 1 && k <= draws.length)) throw fail("BAD_INPUT", `Column: ${what}: the ${which}'s side draw must be the number of a side draw, ${draws.length ? `1 to ${draws.length}` : "and the column has none"} (got ${JSON.stringify(f.draw ?? 1)}).`);
          return { flow: "side_draw", draw: k };
        }
        return { flow: f.flow };
      };
      const num = term(s.numerator, "numerator"), den = term(s.denominator, "denominator");
      if (num.flow === den.flow && num.draw === den.draw) throw fail("BAD_INPUT", `Column: ${what}: the numerator and the denominator are the same flow.`);
      if (!(value > 0)) throw fail("BAD_INPUT", `Column: ${what}: a ratio of two flows must be above 0 (got ${value}).`);
      const nm = t => (t.flow === "side_draw" ? `side draw ${t.draw}` : `the ${t.flow === "boilup" ? "boil-up (the reboiler's vapour)" : t.flow.replace("_", " ")}`);
      design.push({ kind: "flow_ratio", num, den, value, unit: "", label: `the ratio of ${nm(num)} to ${nm(den)}` });
      continue;
    }
    const kind = s.kind.endsWith("_purity") ? "purity" : s.kind;
    const product = s.kind === "distillate_purity" ? "distillate" : s.kind === "bottoms_purity" ? "bottoms" : s.product;
    // the vapour + liquid condenser (proposal 0026): "distillate" is its liquid distillate, "vapour_distillate" its vapour
    const vlc = opts.ends?.condenser === "vapour_liquid";
    if (product === "vapour_distillate" && !vlc) throw fail("BAD_INPUT", `Column: ${what}: product "vapour_distillate" is the vapour + liquid condenser's (condenser "vapour_liquid").`);
    if (!["distillate", "bottoms", "side_draw", "vapour_distillate"].includes(product)) throw fail("BAD_INPUT", `Column: ${what}: product must be "distillate", "bottoms" or "side_draw"${vlc ? ', or "vapour_distillate"' : ""} (got ${JSON.stringify(s.product)}).`);
    let draw = null;
    if (product === "side_draw") {
      draw = Number(s.draw ?? 1);
      if (!(Number.isInteger(draw) && draw >= 1 && draw <= draws.length)) throw fail("BAD_INPUT", `Column: ${what}: draw must be the number of a side draw, ${draws.length ? `1 to ${draws.length}` : "and the column has none"} (got ${JSON.stringify(s.draw ?? 1)}).`);
    }
    const i = componentIndex(s.component, th, opts.sys, what);
    const basis = s.basis ?? "mole";
    if (!["mole", "mass"].includes(basis)) throw fail("BAD_INPUT", `Column: ${what}: basis must be "mole" or "mass" (got ${JSON.stringify(s.basis)}).`);
    if (basis === "mass" && kind !== "recovery") molarMass();
    const where = product === "side_draw" ? `side draw ${draw}` : product === "vapour_distillate" ? "the vapour distillate" : vlc && product === "distillate" ? "the liquid distillate" : `the ${product}`;
    if (!(feed[i] > 0)) throw fail("BAD_INPUT", `Column: ${what}: ${names[i]} is not in the feed, so nothing can be asked of it in ${where}.`);
    const d = { kind, product, draw, i, basis: kind === "recovery" ? null : basis, value };
    if (kind === "component_ratio") {
      // a ratio of two components' flows in one product (proposal 0029, step 5)
      const k = componentIndex(s.relative_to, th, opts.sys, `${what}: relative_to`);
      if (k === i) throw fail("BAD_INPUT", `Column: ${what}: the two components are the same (${names[i]}).`);
      if (!(feed[k] > 0)) throw fail("BAD_INPUT", `Column: ${what}: ${names[k]} is not in the feed.`);
      if (!(value > 0)) throw fail("BAD_INPUT", `Column: ${what}: a ratio of two components must be above 0 (got ${value}).`);
      d.k = k; d.unit = `${basis} ratio`; d.label = `the ${basis} ratio of ${names[i]} to ${names[k]} in ${where}`;
      design.push(d);
      continue;
    }
    if (kind === "purity") {
      if (!(value > 0 && value < 1)) throw fail("BAD_INPUT", `Column: ${what}: a purity is a ${basis} fraction between 0 and 1, both excluded (got ${value}). ${value >= 1 ? "A pure product needs infinitely many stages: ask for 0.999 or 0.9999." : ""}`.trim());
      d.unit = `${basis} fraction`; d.label = `the ${basis} fraction of ${names[i]} in ${where}`;
    } else if (kind === "recovery") {
      if (!(value > 0 && value < 1)) throw fail("BAD_INPUT", `Column: ${what}: a recovery is the share of ${names[i]}'s feed that leaves in ${where}, between 0 and 1, both excluded (got ${value}). ${value >= 1 ? "No column recovers all of a component, or more than was fed: ask for 0.99 or 0.999." : ""}`.trim());
      d.unit = "fraction of the feed"; d.label = `the recovery of ${names[i]} in ${where}`;
    } else {
      const fed = basis === "mass" ? feed[i] * MW[i] / 1000 : feed[i], u = basis === "mass" ? "kg/s" : "mol/s";
      if (!(value > 0 && value < fed)) throw fail("BAD_INPUT", `Column: ${what}: the flow of ${names[i]} in ${where} must be above 0 and below its feed, ${fmt(fed)} ${u} (got ${value}).`);
      d.unit = u; d.label = `the flow of ${names[i]} in ${where}`;
    }
    design.push(d);
  }
  return { design, base, draws, feed, F, MW, N };
}

/** What is refused before anything is solved: the arithmetic of the specifications. */
function checkArithmetic({ design, base, draws, feed, F }, th, opts = {}) {
  const names = th.names;
  const same = (a, b) => a.kind === b.kind && a.product === b.product && a.draw === b.draw && a.i === b.i && a.stage === b.stage;
  for (let a = 0; a < design.length; a++) for (let b = a + 1; b < design.length; b++) {
    if (same(design[a], design[b])) throw fail("BAD_INPUT", `Column: ${design[a].label} is specified twice; give two different specifications.`);
  }
  // purities of one product, on one basis, add up to at most 1
  for (const d of design.filter(q => q.kind === "purity")) {
    const group = design.filter(q => q.kind === "purity" && q.product === d.product && q.draw === d.draw && q.basis === d.basis);
    const total = sum(group.map(q => q.value));
    if (group.length > 1 && total >= 1) throw fail("BAD_INPUT", `Column: ${group.map(q => q.label).join(" and ")} add up to ${fmt(total)}: the fractions of one product add up to 1 at most. Lower one of them.`);
  }
  // a purity with a given product flow: the product cannot hold more of the component than was fed
  const fixedDraws = sum(draws.filter(d => !d.free).map(d => Number(d.rate) || 0));
  const get = k => { const s = base.find(q => q?.kind === k); return s ? Number(s.value) : null; };
  const allFixed = draws.every(d => !d.free);
  // (the vapour + liquid condenser: neither distillate's own flow is given, only their sum)
  const vlc = opts.ends?.condenser === "vapour_liquid";
  const rateOf = d => (vlc && d.product !== "bottoms" && d.product !== "side_draw" ? null : d.product === "distillate" ? get("distillate_rate") ?? (get("bottoms_rate") != null && allFixed ? F - fixedDraws - get("bottoms_rate") : null)
    : d.product === "bottoms" ? get("bottoms_rate") ?? (get("distillate_rate") != null && allFixed ? F - fixedDraws - get("distillate_rate") : null)
      : draws[d.draw - 1].free ? null : Number(draws[d.draw - 1].rate));
  for (const d of design) {
    if (d.kind !== "purity" || d.basis !== "mole") continue;
    const rate = rateOf(d);
    if (rate > 0 && d.value * rate > feed[d.i] * (1 + 1e-12)) {
      throw fail("BAD_INPUT", `Column: ${d.label} is asked to be ${d.value}, but ${d.product === "side_draw" ? `side draw ${d.draw}` : `the ${d.product}`} is ${fmt(rate)} mol/s and the feed brings only ${fmt(feed[d.i])} mol/s of ${names[d.i]}: the fraction is ${fmt(feed[d.i] / rate)} at most. Ask for a lower purity, or a smaller product flow (${fmt(feed[d.i] / d.value)} mol/s or less).`);
    }
  }
  // a purity and a recovery of one component in one product fix that product's flow
  for (const p of design.filter(q => q.kind === "purity" && q.basis === "mole")) {
    const r = design.find(q => q.kind === "recovery" && q.product === p.product && q.draw === p.draw && q.i === p.i);
    if (!r) continue;
    const rate = r.value * feed[p.i] / p.value;
    if (!(rate < F - fixedDraws)) throw fail("BAD_INPUT", `Column: ${p.label} of ${p.value} with ${r.label} of ${r.value} needs a product of ${fmt(rate)} mol/s, more than the feed${fixedDraws ? " less the side draws" : ""} (${fmt(F - fixedDraws)} mol/s). Ask for a higher purity or a lower recovery.`);
  }
}

/**
 * A binary azeotrope between the feed and a purity asked for: no column of one feed region crosses it. Only for two
 * components, a property system with an azeotrope search, and a column without a decanter.
 */
function checkAzeotrope({ design, feed, F, MW }, th, opts) {
  const sys = opts.sys, P = opts.P_kPa;
  if (!sys || th.n !== 2 || !(P > 0) || ["decanter", "vapour_liquid"].includes(opts.ends?.condenser ?? "total")) return;
  const wanted = design.filter(d => d.kind === "purity" && d.product !== "side_draw");
  if (!wanted.length) return;
  let az;
  try { az = th.ions ? ionAzeotrope(th) : binaryAzeotropes(sys, P, 200, { gaps: true }); } catch { return; }
  if (!az?.length) return;
  const names = th.names;
  // every feed's fraction of the first component: the test needs them all on one side of the azeotrope
  const zs = opts.feeds.map(f => f.flows[0] / sum(f.flows)).filter(Number.isFinite), z0 = feed[0] / F;
  for (const d of wanted) {
    // the asked fraction as the mole fraction of the first component
    let x = d.value;
    if (d.basis === "mass") { const a = d.value / MW[d.i], b = (1 - d.value) / MW[1 - d.i]; x = a / (a + b); }
    const x0 = d.i === 0 ? x : 1 - x;
    for (const a of az) {
      const between = (a.x - z0) * (a.x - x0) < 0;
      if (!between || !zs.every(z => (z - a.x) * (z0 - a.x) > 0)) continue;
      const azI = d.i === 0 ? a.x : 1 - a.x, zI = feed[d.i] / F;
      const limit = d.basis === "mass" ? (azI * MW[d.i]) / (azI * MW[d.i] + (1 - azI) * MW[1 - d.i]) : azI;
      throw fail("OUT_OF_RANGE", `Column: ${d.label} is asked to be ${d.value}, beyond the azeotrope of ${names[0]} + ${names[1]}: by this method the mixture has a ${a.type} azeotrope at ${fmt(a.x)} ${names[0]} (mole fraction), ${fmt(a.T)} K, at ${fmt(P)} kPa. The feed holds ${fmt(zI)} of ${names[d.i]}, on the other side of it, and distillation does not cross an azeotrope at any reflux or number of stages. What would make it feasible: a ${d.basis} fraction on the feed's side of the azeotrope (${limit > zI ? "below" : "above"} ${fmt(limit)}); another pressure, if the azeotrope moves with it; or ${th.ions ? "a feed on the other side of it (an extractive agent such as sulfuric acid is not built with ions)" : 'an entrainer and a decanter (phases "VLL", condenser "decanter")'}.`,
        { azeotrope: { x: [a.x, 1 - a.x], T_K: a.T, P_kPa: P, type: a.type }, asked: d.value, limit });
    }
  }
}

/** The azeotrope of water with a strong acid (HCl, HNO3) where the ion model reaches it: both components with the same K at the boiling point. */
function ionAzeotrope(th) {
  const at = x => { const T = th.bubbleT([1 - x, x]), k = th.lnK([1 - x, x], null, T); return { x, T, d: k[1] - k[0] }; };
  let last = null;
  for (let x = 0.02; x <= 0.5; x += 0.02) {
    let q;
    try { q = at(x); } catch { break; }   // too strong for the model
    if (last && last.d * q.d < 0) {
      let [a, b] = [last, q];
      for (let k = 0; k < 30; k++) { const c = at((a.x + b.x) / 2); if (c.d * a.d > 0) a = c; else b = c; }
      return [{ x: 1 - a.x, T: a.T, type: "maximum-boiling" }];
    }
    last = q;
  }
  return [];
}

/** Solve a column with design specifications; `solve` is the stage solver (solveCascade), `th` its adapter. */
let depth = 0;
export function solveSpecified(opts, solve, th) {
  // (the closest column so far goes with the progress reports while the search runs, and no longer: setColumnProgress)
  depth += 1;
  try { return searchSpecified(opts, solve, th); } finally { depth -= 1; if (!depth) setColumnProgress(null); }
}
function searchSpecified(opts, solve, th) {
  // a ratio of a product's flow to the feed: that product's flow, from this call's feed (see productFlows)
  if (!opts.__flows) { const pf = productFlows(opts, solve, th); if (pf) return pf; }
  // a restart (the block's last answer in a flowsheet; proposal 0027, (a)): the search from the last answer's free
  // variables first; where it does not meet the specifications, the search exactly as without a restart
  if (Array.isArray(opts.startAdjusted) && !opts.restarted) {
    const t0 = Date.now();
    try { return solveSpecified({ ...opts, restarted: true }, solve, th); } catch (e) {
      if (e?.code !== "NO_CONVERGENCE") throw e;
      const note = `the search from the last answer: not met (${Date.now() - t0} ms), so the search as from a cold start`;
      const { start: _s, startAdjusted: _a, startEarly: _e, ...cold } = opts;
      const r = solveSpecified(cold, solve, th);
      return r.solver?.specifications ? { ...r, solver: { ...r.solver, specifications: { ...r.solver.specifications, tried: [note, ...r.solver.specifications.tried] } } } : r;
    }
  }
  const prob = normalize(opts, th);
  const { design, base, draws, feed, F, MW } = prob;
  if (!design.length && draws.every(d => !d.free)) return solve(opts);
  const names = th.names;
  const condenser = opts.ends?.condenser ?? "total", reboiler = opts.ends?.reboiler ?? "partial";
  const hasC = condenser !== "none", hasR = reboiler !== "none", decanter = condenser === "decanter";
  const need = (hasC && !decanter ? 1 : 0) + (hasR ? 1 : 0);
  const unknown = base.filter(s => !BASE.includes(s?.kind));
  if (unknown.length) throw fail("BAD_INPUT", `Column: unknown specification ${unknown.map(s => JSON.stringify(s?.kind)).join(", ")}. Known: ${[...BASE, ...DESIGN_SPECS].join(", ")}.`);
  const freeDraws = draws.map((d, k) => (d.free ? k : -1)).filter(k => k >= 0);
  if (freeDraws.length && !(hasC && hasR)) throw fail("NOT_AVAILABLE", "Column: side draws are built for a column with a condenser and a reboiler (distillation); an absorber or a stripper with a side draw is not built.");
  const given = base.length + design.length, wanted = need + freeDraws.length;
  if (given !== wanted) {
    const dofText = decanter ? "one (the decanter returns one liquid entirely, which fixes the reflux)" : !hasC && hasR ? "one (a reboiled stripper)" : !hasC ? "none (an absorber or a stripper without a reboiler: its products follow from its feeds and stages)" : "two";
    throw fail("BAD_INPUT", `Column: ${given} specification${given === 1 ? "" : "s"} given (${[...base, ...(opts.specs ?? []).filter(s => DESIGN_SPECS.includes(s?.kind))].map(s => s?.kind).join(", ") || "none"}), and the column takes ${wanted}: its degrees of freedom are ${dofText}${freeDraws.length ? `, and ${freeDraws.length} more for the side draw${freeDraws.length > 1 ? "s" : ""} given without a rate (${freeDraws.map(k => k + 1).join(", ")}): give ${freeDraws.length > 1 ? "their rates" : "its rate"}, or one specification more for each` : ""}. A design specification (${DESIGN_SPECS.join(", ")}) takes the place of a ratio, a product flow or a duty.`);
  }
  checkArithmetic(prob, th, opts);
  checkAzeotrope(prob, th, opts);

  // ---- a column with a decanter and one purity of its bottoms: the purity among the MESH equations
  // (proposal 0025, step 2; see the file header), the outer loop only if that fails
  let meshNote = null;
  const pd = design[0];
  if (decanter && hasR && design.length === 1 && !base.length && !draws.length && pd.kind === "purity" && pd.product === "bottoms") {
    const t0 = Date.now();
    try {
      const r = solve({ ...opts, specs: [{ kind: "bottoms_fraction", i: pd.i, value: pd.value, basis: pd.basis, ...(pd.basis === "mass" ? { MW } : {}), startD: (Array.isArray(opts.startAdjusted) ? opts.startAdjusted.find(q => q.variable === "distillate_rate")?.value : null) ?? estimateDistillate(prob, th, F) }] });
      const f = r.products.bottoms.flows;
      const a = pd.basis === "mass" ? f[pd.i] * MW[pd.i] / sum(f.map((v, k) => v * MW[k])) : f[pd.i] / sum(f);
      const g = logit(a) - logit(pd.value);
      if (Math.abs(g) <= SPEC_TOLERANCE) {
        const D = sum(r.products.distillate.flows);
        return {
          ...r,
          specifications: [{ kind: "purity", product: pd.product, component: pd.i, component_name: names[pd.i], basis: pd.basis, unit: pd.unit,
            asked: pd.value, achieved: a, error: a - pd.value, scaled_residual: g, met: true, label: pd.label }],
          adjusted: [{ variable: "distillate_rate", value: D, unit: "mol/s" }],
          residuals: { ...r.residuals, design_specifications: Math.abs(g) },
          tolerances: { ...r.tolerances, design_specifications: SPEC_TOLERANCE, units: { ...r.tolerances.units, design_specifications: "scaled (logit of a fraction, logarithm of a flow, K / 10)" } },
          solver: { ...r.solver, specifications: { method: `among the MESH equations: ln(x / ${pd.value}) = 0 for ${pd.label}, in place of the reboiler's energy balance (DWSIM's Naphtali-Sandholm solver; proposal 0025, step 2)`,
            column_solves: 1, column_iterations: r.iterations, tried: [`the purity among the MESH equations: converged (${r.iterations} iterations, ${Date.now() - t0} ms)`], tolerance: SPEC_TOLERANCE } },
        };
      }
      meshNote = `the purity among the MESH equations: converged, but ${pd.label} was met only to ${fmt(Math.abs(g))} (${Date.now() - t0} ms)`;
    } catch (e) {
      if (e?.code !== "NO_CONVERGENCE") throw e;
      meshNote = `the purity among the MESH equations: not converged (${Date.now() - t0} ms; ${e.message.replace(/^Column: /, "").slice(0, 600)})`;
    }
  }

  // ---- the free variables: the engine's own specifications that were left open
  const kinds = base.map(s => s.kind);
  const candidates = [
    hasC && !decanter && !kinds.includes("reflux_ratio") && !kinds.includes("condenser_duty") ? "reflux_ratio" : null,
    !kinds.includes("distillate_rate") && !kinds.includes("bottoms_rate") ? "distillate_rate" : null,
    hasR && !kinds.includes("boilup_ratio") && !kinds.includes("reboiler_duty") ? "boilup_ratio" : null,
  ].filter(Boolean).slice(0, need - base.length);
  const fixedDraws = sum(draws.filter(d => !d.free).map(d => Number(d.rate) || 0)), Dmax = F - fixedDraws;
  const ln = Math.log;
  // the largest rate a side draw found by the search can have: the feed less the side draws of given rate and the
  // product flows given (a distillate or a bottoms flow), the bottoms or distillate left to a trace (CHEPTA-Lab R3,
  // decision 2026-12-09-03: the MEG column's glycol side draw is 97 % of its feed; the search stopped at 98 % of the
  // feed as Newton's limit and 80 % as its scan's, whatever the other products took)
  const givenFlow = k => { const s = base.find(q => q.kind === k); return s ? Math.max(Number(s.value) || 0, 0) : 0; };
  const drawMax = Math.max(Dmax - givenFlow("distillate_rate") - givenFlow("bottoms_rate"), 1e-9 * F);
  const DRAW_HIGH = [0.9, 0.95, 0.98, 0.99, 0.995, 0.999];
  const vars = [
    ...candidates.map(name => (name === "distillate_rate"
      ? { name, unit: "mol/s", lo: -LOGIT_MAX, hi: LOGIT_MAX, to: p => Dmax / (1 + Math.exp(-p)), from: v => logit(v / Dmax), grid: [0.01, 0.03, 0.06, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 0.94, 0.97, 0.99].map(f => f * Dmax),
        edge: { low: [3e-3, 1e-3, 3e-4, 1e-4, 1e-5, 1e-6].map(f => f * Dmax), high: [0.997, 0.999, 0.9997, 0.9999, 0.99999, 0.999999].map(f => f * Dmax),
          limit: [logit(1e-6) - 1e-9, logit(0.999999) + 1e-9] } }
      : { name, unit: "", lo: ln(RATIO_RANGE[0]), hi: ln(RATIO_RANGE[1]), to: Math.exp, from: ln, grid: [0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 4, 8, 15, 30, 60, 120, 250],
        edge: { low: [0.01, 0.005, 0.002, 1.01e-3], high: [500, 990] } })),
    ...freeDraws.map(k => ({ name: "draw_rate", draw: k + 1, unit: "mol/s", lo: ln(1e-6), hi: ln(0.999 * drawMax / F), to: p => F * Math.exp(p), from: v => ln(v / F),
      grid: [0.001, 0.003, 0.01, 0.03, 0.06, 0.1, 0.15, 0.2, 0.3, 0.4, 0.5, 0.65, 0.8].map(f => f * F).filter(v => v < 0.999 * drawMax),
      // beyond the grid, toward the largest rate (as for the distillate, EA-19): to 99.9 % of it
      max: drawMax, edgeSecant: true, edge: { low: [1e-4, 1.01e-6].map(f => f * F), high: DRAW_HIGH.map(f => f * drawMax) } })),
  ];
  const m = vars.length;   // = design.length
  const varName = v => (v.name === "draw_rate" ? `the rate of side draw ${v.draw}` : v.name === "distillate_rate" ? "the distillate flow" : v.name === "reflux_ratio" ? "the reflux ratio" : "the boil-up ratio");
  const varText = (v, value) => `${varName(v)} ${fmt(value)}${v.unit ? ` ${v.unit}` : ""}`;

  // ---- a restart profile (a flowsheet's last answer of this block, a design specification's next solve, a start
  // given): the product specifications among the MESH equations first, one Newton solve from the profile (proposal
  // 0028, item 1; see the file header); where that does not converge, the outer loop below, its `tried` starting with
  // this attempt
  const profile = Array.isArray(opts.start?.stages) && opts.start.stages.length === prob.N;
  // (proposal 0029, step 5: also a stage temperature, a ratio of two components, a ratio of two flows; and step 4: side
  // draws whose rates are found, each rate one more variable of its own stage, its specification that stage's row)
  const product = d => ["purity", "recovery", "component_flow", "stage_temperature", "component_ratio", "flow_ratio"].includes(d.kind);
  const term = t => (t.flow === "side_draw" ? { flow: "side_draw", draw: t.draw - 1 } : { flow: t.flow });
  /** A design specification at a value, as the engine's row among the MESH equations (engine.js, product_spec). */
  const meshSpec = (d, value) => (d.kind === "stage_temperature" ? { kind: "product_spec", target: "temperature", stage: d.stage - 1, value }
    : d.kind === "flow_ratio" ? { kind: "product_spec", target: "flow_ratio", numerator: term(d.num), denominator: term(d.den), value }
      : { kind: "product_spec", target: d.kind === "purity" ? "fraction" : d.kind, product: d.product,
        ...(d.product === "side_draw" ? { draw: d.draw - 1 } : {}), i: d.i, ...(d.k != null ? { k: d.k } : {}), value, basis: d.basis ?? "mole", ...(d.basis === "mass" ? { MW } : {}) });
  /** A column solved with its specifications among the MESH equations, as the result (a, g: reached and scaled residual). */
  const meshResult = (r, a, g, solver) => ({
    ...r,
    specifications: design.map((d, k) => specEntry(d, a[k], g[k], names)),
    adjusted: vars.map(v => ({ variable: v.name, ...(v.draw ? { draw: v.draw } : {}), value: v.name === "draw_rate" ? sum(r.products.draws[v.draw - 1].flows) : freeValueOf(r, v.name, condenser), ...(v.unit ? { unit: v.unit } : {}) })),
    residuals: { ...r.residuals, design_specifications: Math.max(...g.map(Math.abs)) },
    tolerances: { ...r.tolerances, design_specifications: SPEC_TOLERANCE, units: { ...r.tolerances.units, design_specifications: "scaled (logit of a fraction, logarithm of a flow, K / 10)" } },
    solver: { ...r.solver, specifications: { ...solver, tolerance: SPEC_TOLERANCE } },
  });
  if (profile && !opts.__probe && !meshNote && design.every(product)) {
    const t0 = Date.now();
    // (a flowsheet's restart carries the last answer's free variables; any other start is a profile given)
    const from = Array.isArray(opts.startAdjusted) ? "from the last answer's profile" : "from the start profile given";
    const meshSpecs = design.map(d => meshSpec(d, d.value));
    // the found draws' rates start from the profile's draws from their stages (else a tenth of the feed)
    const st = opts.start.stages;
    const meshDraws = draws.map(d => { const { free, ...rest } = d;
      return free ? { ...rest, free: true, rate: Math.max((d.phase ?? "liquid") === "liquid" ? st[d.stage - 1].U_mol_s ?? 0 : st[d.stage - 1].W_mol_s ?? 0, 0) || 0.1 * F } : rest; });
    try {
      const { startEarly: _e, quick: _q, ...rest } = opts;
      const r = solve({ ...rest, specs: [...base, ...meshSpecs], ...(draws.length ? { draws: meshDraws } : {}) });
      const a = design.map(d => achievedIn(r, d, feed, MW)), g = design.map((d, k) => scaledOf(d, a[k], restOf(th, r, d, MW)));
      if (g.every(v => Math.abs(v) <= SPEC_TOLERANCE)) {
        return meshResult(r, a, g, { method: `among the MESH equations ${from}: ${design.map(d => d.label).join(" and ")} in place of the energy balance of the end${design.length > 1 ? "s" : ""} they free (The ChemSep Book, section 13.2.4; DWSIM's Naphtali-Sandholm solver; proposal 0028)`,
          column_solves: 1, column_iterations: r.iterations, tried: [`the specifications among the MESH equations ${from}: converged (${r.iterations} iterations, ${Date.now() - t0} ms)`] });
      }
      meshNote = `the specifications among the MESH equations ${from}: converged, but met only to ${fmt(Math.max(...g.map(Math.abs)))} (${Date.now() - t0} ms)`;
    } catch (e) {
      if (e?.code !== "NO_CONVERGENCE" && e?.code !== "PHASE_SPLIT") throw e;
      meshNote = `the specifications among the MESH equations ${from}: not converged (${Date.now() - t0} ms; ${e.message.replace(/^Column: /, "").slice(0, 300)})`;
    }
  }

  // ---- one column for a set of free variables; a failure is a failed trial point, kept for the report
  let anySolved = false;
  let solves = 0, innerIterations = 0, warm = opts.start ?? null, firstError = null, lastError = null;
  const columnAt = (values, full = false) => {
    const specs = [...base, ...vars.map((v, k) => (v.name === "draw_rate" ? null : { kind: v.name, value: values[k] })).filter(Boolean)];
    const ds = draws.map((d, k) => { const { free, ...rest } = d; return free ? { ...rest, rate: values[vars.findIndex(v => v.draw === k + 1)] } : rest; });
    solves += 1;
    try { checkTime(); } catch (e) { throw withBest(e); }   // a flowsheet's time limit (solver.timeLimit_s; proposal 0027)
    try {
      // after the first column, each is started from a solved neighbour, then from the bubble-point start; the
      // continuation is left to the first
      const r = solve({ ...opts, specs, draws: ds, start: warm, sensitivity: true, quick: !!warm && anySolved && !full });
      anySolved = true;
      innerIterations += r.iterations ?? 0;
      return r;
    } catch (e) {
      if (e?.code === "OUT_OF_TIME") throw withBest(e);
      if (!e?.code || ["NOT_AVAILABLE", "MISSING_DATA"].includes(e.code)) throw e;
      firstError = firstError ?? e; lastError = e;
      return null;
    }
  };
  const flowsOf = (r, d) => (d.product === "distillate" ? r.products.distillate.flows : d.product === "vapour_distillate" ? r.products.vapour_distillate.flows : d.product === "bottoms" ? r.products.bottoms.flows : r.products.draws[d.draw - 1].flows);
  const achieved = (r, d) => achievedIn(r, d, feed, MW);
  const scaled = scaledOf;
  // (a point is solved once: a second call with the same variables returns the first answer, a failure included)
  const seen = new Map(), fullFailed = new Set();
  // (full: from the neighbour, then every cold path of the stage solver in the same call, rather than a quick trial
  // column that gives up early: CHEPTA-Lab M9)
  const point = (p, cold = false, full = false) => {
    const key = p.join(",");
    if (seen.has(key) && !((cold || full) && !fullFailed.has(key) && seen.get(key) === null)) return seen.get(key);
    if (cold) warm = null;   // a column from the bubble-point start and the continuation, not from a neighbour
    const values = vars.map((v, k) => v.to(p[k])), r = columnAt(values, full);
    let q = null;
    if (r) { const a = design.map(d => achieved(r, d)), g = design.map((d, k) => scaled(d, a[k], restOf(th, r, d, MW))); q = { p: p.slice(), values, r, a, g, norm: Math.hypot(...g) }; }
    seen.set(key, q);
    if (!q && (full || cold)) fullFailed.add(key);
    return q;
  };
  const met = q => q.g.every(v => Math.abs(v) <= SPEC_TOLERANCE);
  const clamp = p => p.map((v, k) => Math.min(vars[k].hi, Math.max(vars[k].lo, v)));

  // ---- the start: the distillate from the specifications' own material balance, a moderate reflux
  const startValues = R0 => vars.map(v => (v.name === "distillate_rate" ? estimateDistillate(prob, th, Dmax)
    : v.name === "draw_rate" ? 0.1 * F : v.name === "reflux_ratio" ? R0 : Math.max(R0, 1)));
  const tried = meshNote ? [meshNote] : [];
  let best = null;
  const t0Search = Date.now();
  const keep = q => { if (q && (!best || q.norm < best.norm)) { best = q; setColumnProgress(bestReport()); } return q; };
  /** The closest column so far, as a time-out reports it (error.details.best; CHEPTA-Lab M9, decision 2026-11-25-03):
   *  each specification asked and reached, and the free variables there, in the units of the column's block. */
  function bestReport() {
    if (!best) return null;
    const toUser = (d, x) => (d.kind === "component_flow" ? x * 3600 / (d.basis === "mass" ? 1 : 1000) : x);
    return { kind: "column_design_specifications",
      specifications: design.map((d, k) => ({ label: d.label, asked: toUser(d, d.value), reached: toUser(d, best.a[k]), unit: d.kind === "component_flow" ? (d.basis === "mass" ? "kg/h" : "kmol/h") : d.unit, scaled_residual: best.g[k] })),
      at: Object.fromEntries(vars.map((v, k) => (v.name === "distillate_rate" ? ["distillate_kmol_h", best.values[k] * 3.6] : v.name === "draw_rate" ? [`side_draw_${v.draw}_kmol_h`, best.values[k] * 3.6] : [v.name, best.values[k]]))),
      column_solves: solves, elapsed_s: (Date.now() - t0Search) / 1000 };
  }
  /** An OUT_OF_TIME inside the search: no partial answer, the closest column in details.best and in words. */
  function withBest(e) {
    const b = bestReport();
    if (!b || e.details?.best) return e;
    e.message = `${e.message} The column's search for its design specifications had tried ${b.column_solves} columns in ${fmt(b.elapsed_s)} s; the closest: ${b.specifications.map(q => `${q.label} ${fmt6(q.reached)} (asked ${fmt6(q.asked)})`).join(", ")}, at ${Object.entries(b.at).map(([k, v]) => `${k} ${fmt6(v)}`).join(", ")}.`;
    e.details = { ...(e.details ?? {}), best: b };
    return e;
  }

  const limits = q => vars.map((v, k) => (q.p[k] >= v.hi - 1e-9 ? "upper" : q.p[k] <= v.lo + 1e-9 ? "lower" : null));
  const limitText = q => { const at = limits(q); return at.some(Boolean) ? vars.map((v, k) => (at[k] ? `${varName(v)} reached its ${at[k]} limit (${fmt(v.to(q.p[k]))})` : null)).filter(Boolean).join(" and ") : null; };
  // the stage variables as one vector (l, v, T per stage), and the specifications' residuals from it
  // (the vapour + liquid condenser: one more slot per stage, U1 / L1 on stage 1 and 1 elsewhere, as in the engine)
  const vlc = condenser === "vapour_liquid", nc = th.n, w = 2 * nc + 1 + (vlc ? 1 : 0);
  const vectorOf = r => Float64Array.from(r.stages.flatMap((st, j) => [...st.l, ...st.v, st.T_K, ...(vlc ? [j === 0 ? st.U_mol_s / st.L_mol_s : 1] : [])]));
  const residualsFrom = (u, values) => {
    const N = u.length / w, part = (j, o) => Array.from(u.subarray(j * w + o, j * w + o + nc));
    // (a draw by share: s / (1 - s) times its stage's liquid or vapour; proposal 0029, step 4)
    const rate = k => (draws[k].free ? values[vars.findIndex(v => v.draw === k + 1)] : draws[k].share != null
      ? draws[k].share / (1 - draws[k].share) * sum(part(Number(draws[k].stage) - 1, (draws[k].phase ?? "liquid") === "liquid" ? 0 : nc)) : Number(draws[k].rate));
    const flows = d => { if (d.product === "distillate") return vlc ? part(0, 0).map(a => a * u[2 * nc + 1]) : part(0, nc);
      if (d.product === "vapour_distillate") return part(0, nc); if (d.product === "bottoms") return part(N - 1, 0);
      const q = draws[d.draw - 1], f = part(Number(q.stage) - 1, (q.phase ?? "liquid") === "liquid" ? 0 : nc), t = sum(f); return f.map(a => a / t * rate(d.draw - 1)); };
    const total = (j, o) => sum(part(j, o));
    const flowFrom = t => (t.flow === "reflux" ? total(0, 0) : t.flow === "distillate" ? (vlc ? total(0, 0) * u[2 * nc + 1] + total(0, nc) : total(0, nc))
      : t.flow === "vapour_distillate" ? total(0, nc) : t.flow === "bottoms" ? total(N - 1, 0) : t.flow === "boilup" ? total(N - 1, nc) : t.flow === "feed" ? F
        : sum(flows({ product: "side_draw", draw: t.draw })));
    return design.map(d => {
      if (d.kind === "stage_temperature") return scaled(d, u[(d.stage - 1) * w + 2 * nc]);
      if (d.kind === "flow_ratio") return scaled(d, flowFrom(d.num) / flowFrom(d.den));
      const f = flows(d);
      if (d.kind === "component_ratio") return scaled(d, d.basis === "mass" ? f[d.i] * MW[d.i] / (f[d.k] * MW[d.k]) : f[d.i] / f[d.k]);
      const a = d.kind === "recovery" ? f[d.i] / feed[d.i] : d.kind === "component_flow" ? (d.basis === "mass" ? f[d.i] * MW[d.i] / 1000 : f[d.i])
        : d.basis === "mass" ? f[d.i] * MW[d.i] / sum(f.map((v, k) => v * MW[k])) : f[d.i] / sum(f);
      return scaled(d, a);
    });
  };
  /** The outer Jacobian dg/dp from the column's own sensitivities (see the file header); null where not available. */
  const exact = q => {
    if (typeof q.r.sensitivities !== "function") return null;
    let du;
    try { du = q.r.sensitivities(vars.map(v => (v.name === "draw_rate" ? { draw: v.draw - 1 } : { spec: v.name }))); } catch (e) { if (!e?.code) throw e; return null; }
    if (du.some(d => !d)) return null;
    const u = vectorOf(q.r), g0 = residualsFrom(u, q.values);
    const M = Array.from({ length: m }, () => new Array(m).fill(0));
    for (let k = 0; k < m; k++) {
      // a small step along the column's answer to variable k, then the chain rule to the outer variable p
      const eps = 1e-6 * Math.abs(q.values[k]), u1 = u.map((a, e) => a + eps * du[k][e]);
      const v1 = q.values.slice(); v1[k] += eps;
      const g1 = residualsFrom(u1, v1);
      const dvdp = vars[k].name === "distillate_rate" ? q.values[k] * (1 - q.values[k] / Dmax) : q.values[k];
      for (let e = 0; e < m; e++) M[e][k] = (g1[e] - g0[e]) / eps * dvdp;
    }
    return M.every(row => row.every(Number.isFinite)) ? M : null;
  };
  /** The same by finite differences between two columns. */
  const differences = q => {
    const M = Array.from({ length: m }, () => new Array(m).fill(0));
    for (let k = 0; k < m; k++) {
      let h = 1e-3, t = null;
      for (const sgn of [1, -1]) {
        const p = q.p.slice(); p[k] += sgn * h;
        if (p[k] > vars[k].hi || p[k] < vars[k].lo) continue;
        warm = q.r; t = point(p);
        if (t) { h *= sgn; break; }
      }
      if (!t) return null;
      for (let e = 0; e < m; e++) M[e][k] = (t.g[e] - q.g[e]) / h;
    }
    return M;
  };
  function newton(q0) {
    let q = q0, J = null, iterations = 0;
    const jacobian = () => exact(q) ?? differences(q);
    const history = [];
    let blocked = 0;
    for (; iterations < MAX_OUTER; iterations++) {
      if (met(q)) return { q, iterations, converged: true };
      // Newton's method converges fast near a solution: a residual that has not halved in six steps is far from one
      history.push(q.norm);
      if (history.length > 6 && q.norm > 0.5 * history[history.length - 7]) return { q, iterations, converged: false, atLimit: limits(q), why: limitText(q) ?? "the specifications' residual stopped falling" };
      J = jacobian();
      if (!J) { return { q, iterations, converged: false, why: "a column next to the last one could not be solved, so the specifications' slopes are not known" }; }
      let dp = linearSolve(J, q.g.map(v => -v));
      if (!dp) return { q, iterations, converged: false, why: "the specifications do not answer to the free variables here (a singular Jacobian): they may not be independent" };
      // at most a factor of e^1.5 in a ratio or a flow per step, and inside the variables' ranges
      const big = Math.max(...dp.map(Math.abs));
      if (big > 1.5) dp = dp.map(v => v * 1.5 / big);
      let next = null, lam = 1, failed = 0;
      for (let h = 0; h < 8; h++, lam /= 2) {
        const p = clamp(q.p.map((v, k) => v + lam * dp[k]));
        if (p.every((v, k) => v === q.p[k])) break;
        warm = q.r;
        const t = keep(point(p));
        if (!t) failed += 1;
        if (t && t.norm < q.norm) { next = t; break; }
      }
      // one free variable: a step cut short twice in a row by columns that could not be solved is a wall of unsolved
      // columns between this point and the answer (CHEPTA-Lab M9, 2026-12-01: past the distillate flow that holds all
      // the methanol, each step went on halving into it, eight failed columns of 9 to 15 s each per step); the scan and
      // the bracketing search below reach the answer from the other side, or from a cold start
      blocked = next && failed ? blocked + 1 : 0;
      if (m === 1 && blocked >= 2) return { q: next, iterations: iterations + 1, converged: met(next), blocked: true, why: `twice in a row the step was cut short by columns that could not be solved (${failed} on the last step)` };
      if (!next) {
        return { q, iterations, converged: false, atLimit: limits(q), why: limitText(q) ?? "no step lowered the specifications' residual" };
      }
      q = next;
    }
    return { q, iterations, converged: false, why: `${MAX_OUTER} outer iterations were not enough` };
  }

  /** One free variable: scan its range, then a bracketing secant search (Illinois) where the residual changes sign. */
  function scan(near, early = false) {
    const v = vars[0], pts = early && best ? [best] : [];
    const crossed = () => { const o = pts.slice().sort((a, b) => a.p[0] - b.p[0]); return o.some((q, k) => k > 0 && o[k - 1].g[0] * q.g[0] <= 0); };
    const order = v.grid.map(x => v.from(x)).filter(p => p >= v.lo && p <= v.hi).sort((a, b) => Math.abs(a - near) - Math.abs(b - near));
    // each column is started from the solved one nearest to it; where that fails, by way of the point halfway
    const solved = best ? [best] : [];
    const reach = (p, from, depth = 0) => {
      warm = from?.r ?? warm;
      // (early: the grid point itself by the stage solver's full path, as in the bracketing search below)
      const t = keep(point([p], false, early && depth === 0));
      if (t || !from || depth >= 3) return t;
      const mid = reach((from.p[0] + p) / 2, from, depth + 1);
      return mid ? reach(p, mid, depth + 1) : null;
    };
    for (const p of order) {
      const nb = solved.slice().sort((a, b) => Math.abs(a.p[0] - p) - Math.abs(b.p[0] - p))[0];
      const t = reach(p, nb);
      if (t && !pts.includes(t)) { solved.push(t); pts.push(t); }
      // (early: stop at the first change of sign, the bracket nearest the start; CHEPTA-Lab M9)
      if (early && crossed()) break;
    }
    pts.sort((a, b) => a.p[0] - b.p[0]);
    const brackets = [], unsolved = [];
    for (let k = 0; k + 1 < pts.length; k++) if (pts[k].g[0] * pts[k + 1].g[0] <= 0) brackets.push([pts[k], pts[k + 1]]);
    // no sign change, and the column nearest to the value asked is the grid's first or last: the value may lie beyond
    // the grid, toward the variable's own limit (EA-19, 2026-11-20: a feed nearly free of organics, whose water purity
    // is met only below 1 % of the feed as distillate). Go on toward that limit, each column from the last one solved
    if (!brackets.length && pts.length >= 2 && v.edge && !early) {
      const k = pts.reduce((a, q, e) => (Math.abs(q.g[0]) < Math.abs(pts[a].g[0]) ? e : a), 0);
      if (k === 0) explore("low", true); else if (k === pts.length - 1) explore("high", true);
    }
    /** From the outermost column solved toward one end of the variable's range, each column from the last one solved. */
    function explore(side, nearest = false) {
      if (!v.edge[side]?.length || covered[side]) return;
      pts.sort((a, b) => a.p[0] - b.p[0]);
      const k = side === "low" ? 0 : pts.length - 1;
      // (nothing to solve where the columns further out are known not to give the value asked; the end nearest to the
      // value is solved all the same, so that the refusal gives what the column reaches there)
      if (!nearest && beyondEnd(side, pts)) { covered[side] = { complete: false }; return; }
      const Q0 = pts[k].r.duties?.reboiler_W;
      let last = pts[k], prev = pts[side === "low" ? k + 1 : k - 1], complete = true;
      const beyond = (p, q) => (side === "low" ? p < q.p[0] : p > q.p[0]);
      // where the specification falls steeply near the end of the range, the next edge point may lie past the columns
      // that can be solved (CHEPTA-Lab R3, decision 2026-12-09-03: the glycol in the bottoms falls with the side draw
      // as the material balance says, about one mole for one, until the bottoms hold only the heavy glycols; past that
      // the column cannot be solved). The value asked is first tried where the line through the last two columns (the
      // value reached against the variable) meets it, if that lies before the next edge point
      const secant = () => {
        if (!v.edgeSecant || !prev || prev.a[0] === last.a[0]) return null;
        const x = last.values[0] + (design[0].value - last.a[0]) * (last.values[0] - prev.values[0]) / (last.a[0] - prev.a[0]);
        return Number.isFinite(x) && x > 0 ? v.from(x) : null;
      };
      const take = t => {
        if (!pts.includes(t)) pts.push(t);
        const crossed = t.g[0] * last.g[0] <= 0 || met(t);
        if (crossed) brackets.push(side === "low" ? [t, last] : [last, t]);
        prev = last; last = t;
        return { crossed };
      };
      // from the last column solved, else from the bubble-point start: a column with a trace of distillate is
      // often easier from nothing than from a neighbour (EA-19)
      const step = p => { const t = reach(p, last) ?? keep(point([p], true)); return t ? take(t) : null; };
      let hit = false;
      for (const x of v.edge[side]) {
        const p = v.from(x);
        // the edge may go beyond the range Newton's method takes (a distillate of 1e-4 to 0.9999 of the feed), to
        // the variable's own `limit` where it has one
        if (p < (v.edge.limit?.[0] ?? v.lo) || p > (v.edge.limit?.[1] ?? v.hi) || !beyond(p, last)) continue;
        for (let e = 0; e < 4 && !hit; e++) {
          const ps = secant();
          if (ps == null || !beyond(ps, last) || !beyond(p, { p: [ps] })) break;
          const s = step(ps);
          if (!s) break;
          hit = s.crossed;
        }
        if (hit) break;
        const s = step(p);
        if (s) { hit = s.crossed; if (hit || (!nearest && beyondEnd(side, pts))) { complete = false; break; } continue; }
        // The next edge point cannot be solved: the columns end somewhere between it and the last one solved, and the
        // value asked may be met there (docs/decisions/2026-12-22-06-condenser-temperature-search.md: with a partial
        // condenser and gas in the feed the top's temperature falls by 60 K while the distillate falls from 1.3 times
        // the gases' flow to that flow; the scan went from 2.4 times to 0.7 times it and stopped). First the points
        // halfway that were solved on the way to it, then halving between the last column solved and the first that fails
        complete = false;
        const between = [...seen.values()].filter(q => q && beyond(q.p[0], last) && beyond(p, q)).sort((a, b) => (side === "low" ? b.p[0] - a.p[0] : a.p[0] - b.p[0]));
        for (const q of between) { hit = take(q).crossed; if (hit) break; }
        if (!hit && beyondEnd(side, pts)) break;
        let wall = p;
        for (const [key, q] of seen) { const pk = Number(key); if (!q && beyond(pk, last) && beyond(wall, { p: [pk] })) wall = pk; }
        for (let e = 0; e < FRONTIER && !hit; e++) {
          const pm = (last.p[0] + wall) / 2;
          warm = last.r;
          const t = keep(point([pm]));
          if (t) hit = take(t).crossed; else wall = pm;
        }
        break;
      }
      // (a search that ended at a change of sign has its answer inside, and says nothing of the range beyond)
      covered[side] = { complete: complete && !hit };
      if (side === "low" && !complete && !hit && !beyondEnd(side, pts)) reboilerEnd(last, take, Q0);
      pts.sort((a, b) => a.p[0] - b.p[0]);
    }
    /**
     * The physical low end of the distillate flow at a given reflux ratio: the column whose reboiler has next to nothing
     * left to do. A smaller distillate would need a reboiler that cools. Near it the column's trial points often fail
     * (the gases begin to leave with the bottoms along a sharp front), but the end itself, solved with the reboiler's
     * duty given, is an easy column: with it the range is known to its physical end.
     */
    function reboilerEnd(last, take, Q0) {
      if (v.name !== "distillate_rate" || !hasR || !base.some(q => q.kind === "reflux_ratio")) return;
      const Q = last.r.duties?.reboiler_W;
      if (!Number.isFinite(Q)) return;
      if (Q <= REBOILER_END * Math.max(Q0, 0)) { covered.low = { complete: true, reboiler: true }; return; }
      // from the bubble-point start, else from the last column solved
      let r = null;
      for (const start of [null, last.r]) {
        if (r) break;
        solves += 1;
        try { r = solve({ ...opts, specs: [...base, { kind: "reboiler_duty", value: REBOILER_END * Q0 }], start, startAdjusted: undefined, sensitivity: true, quick: !!start }); } catch (e) {
          if (e?.code === "OUT_OF_TIME") throw withBest(e);
          if (!e?.code || ["NOT_AVAILABLE", "MISSING_DATA"].includes(e.code)) throw e;
        }
      }
      if (!r) return;
      const D = freeValueOf(r, v.name, condenser);
      if (!(D > 0 && D < last.values[0])) return;
      const a = design.map(d => achieved(r, d)), g = design.map((d, k) => scaled(d, a[k], restOf(th, r, d, MW)));
      const q = { p: [v.from(D)], values: [D], r, a, g, norm: Math.hypot(...g) };
      covered.low = { complete: true, reboiler: true };
      take(keep(q));
    }
    if (!brackets.length && pts.length >= 3 && !early) {
      // no sign change on the grid: the specification may still pass its value between two grid points, at an
      // extremum. Close in on the point nearest to the value asked, by halving the intervals next to it
      let k = pts.reduce((a, q, e) => (Math.abs(q.g[0]) < Math.abs(pts[a].g[0]) ? e : a), 0);
      for (let round = 0; round < 4 && !brackets.length; round++) {
        const c = pts[k];
        for (const nb of [pts[k - 1], pts[k + 1]]) {
          if (!nb) continue;
          warm = c.r;
          const t = keep(point([(c.p[0] + nb.p[0]) / 2]));
          if (t && !pts.includes(t)) pts.push(t);
        }
        pts.sort((a, b) => a.p[0] - b.p[0]);
        for (let e = 0; e + 1 < pts.length; e++) if (pts[e].g[0] * pts[e + 1].g[0] <= 0) brackets.push([pts[e], pts[e + 1]]);
        k = pts.reduce((a, q, e) => (Math.abs(q.g[0]) < Math.abs(pts[a].g[0]) ? e : a), 0);
      }
    }
    if (!brackets.length && pts.length >= 2 && !early && !exceededByFeed(design[0])) {
      // still no change of sign: before the specification is called impossible, the rest of the variable's range
      for (const side of ["low", "high"]) if (!brackets.length && v.edge) explore(side);
      for (const q of seen.values()) if (q && !pts.includes(q)) pts.push(q);
      pts.sort((a, b) => a.p[0] - b.p[0]);
      if (!brackets.length) for (let e = 0; e + 1 < pts.length; e++) if (pts[e].g[0] * pts[e + 1].g[0] <= 0) brackets.push([pts[e], pts[e + 1]]);
      // a stretch between two solved columns where one failed, unless both are far from the value asked against the
      // change between them (HOLE)
      const failed = [...seen].filter(([, q]) => !q).map(([key]) => Number(key));
      for (let e = 0; e + 1 < pts.length; e++) {
        const [a, b] = [pts[e], pts[e + 1]];
        // (an end's temperature rises with the distillate flow, beyondEnd: between two columns it lies between theirs)
        if (endTemperature(design[0]) && v.name === "distillate_rate" && a.a[0] < b.a[0]) continue;
        if (failed.some(p => p > a.p[0] && p < b.p[0])) (Math.min(Math.abs(a.g[0]), Math.abs(b.g[0])) < HOLE * Math.abs(a.g[0] - b.g[0]) ? holes : farHoles).push([a, b]);
      }
    }
    brackets.sort((a, b) => Math.abs((a[0].p[0] + a[1].p[0]) / 2 - near) - Math.abs((b[0].p[0] + b[1].p[0]) / 2 - near));
    for (let [a, b] of brackets) {
      // the Illinois rule: an end kept twice in a row has its residual halved in the secant formula
      let fa = a.g[0], fb = b.g[0], kept = null;
      for (let it = 0; it < 60; it++) {
        if (met(a)) return { q: a, pts };
        if (met(b)) return { q: b, pts };
        const pa = a.p[0], pb = b.p[0];
        let pc = (pa * fb - pb * fa) / (fb - fa);
        if (!(pc > Math.min(pa, pb) && pc < Math.max(pa, pb))) pc = (pa + pb) / 2;
        // each trial column from the nearer end, by way of the points halfway where it fails (as in the scan): a
        // column the outer loop cannot reach inside a bracket must not end the search unseen (EA-13, 2026-11-14)
        const nearer = Math.abs(pc - pa) < Math.abs(pc - pb) ? a : b;
        // and, last, from the bubble-point start (EA-19, 2026-11-20: a column with a trace of distillate)
        // (CHEPTA-Lab M9, 2026-12-01: the trial column from its neighbour and then, in the same call, every cold path of
        // the stage solver, before the points halfway: inside a narrow band of a product flow, near the flow that holds
        // all of a component, every quick trial column started from outside it failed, 9 to 18 s each, and the cold
        // path reached it in one; the columns next to it then start from it. The bubble-point start is not run twice)
        warm = nearer.r;
        let c = keep(point([pc], false, true)) ?? reach(pc, nearer);
        if (!c) { c = reach((pa + pb) / 2, nearer); if (!c) { unsolved.push([a, b]); break; } }
        if (c.g[0] * b.g[0] > 0) { b = c; fb = c.g[0]; if (kept === "a") fa /= 2; kept = "a"; }
        else { a = c; fa = c.g[0]; if (kept === "b") fb /= 2; kept = "b"; }
        if (Math.abs(a.p[0] - b.p[0]) < 1e-13) break;
      }
      if (met(a)) return { q: a, pts };
      if (met(b)) return { q: b, pts };
    }
    return { q: null, pts, unsolved };
  }

  let done = null, run = null, start = null, walked = null;
  const covered = { low: null, high: null }, holes = [], farHoles = [];   // what the scan of one free variable covered (explore in scan)
  // a restart (src/flowsheet/flowsheet.js: the block's last answer in a recycle loop or a design specification's
  // evaluation): the outer loop first starts from the variables found then, with that column as the start
  const prevVals = Array.isArray(opts.startAdjusted) ? vars.map(v => opts.startAdjusted.find(a => a.variable === v.name && (a.draw ?? null) === (v.draw ?? null))?.value) : null;
  if (prevVals && prevVals.every(v => Number.isFinite(v) && v > 0)) {
    warm = opts.start ?? null;
    const q = keep(point(clamp(vars.map((v, k) => v.from(prevVals[k])))));
    if (q) {
      const rr = newton(q);
      tried.push(`Newton's method on the specifications from the last answer's ${vars.map((v, k) => varText(v, prevVals[k])).join(", ")} (${rr.iterations} iterations${rr.converged ? "" : `: ${rr.why}`})`);
      if (rr.converged) { done = rr.q; run = rr; start = q; }
    } else tried.push(`a first column with the last answer's ${vars.map((v, k) => varText(v, prevVals[k])).join(", ")}: not solved (${lastError?.code})`);
  }
  if (opts.restarted && !done) throw fail("NO_CONVERGENCE", "Column: the specifications were not met from the last answer.");
  for (const R0 of done ? [] : [3, 8, 1.2, 20]) {
    warm = opts.start ?? null;
    const values = startValues(R0);
    start = keep(point(clamp(vars.map((v, k) => v.from(values[k])))));
    if (!start) { tried.push(`a first column with ${vars.map((v, k) => varText(v, values[k])).join(", ")}: not solved (${lastError?.code})`); if (!vars.some(v => v.name.endsWith("_ratio"))) break; continue; }
    run = newton(start);
    tried.push(`Newton's method on the specifications from ${vars.map((v, k) => varText(v, values[k])).join(", ")} (${run.iterations} iterations${run.converged ? "" : `: ${run.why}`})`);
    if (run.converged) { done = run.q; break; }
    // (one free variable, the condenser's temperature asked and Newton's steps cut short: near the flow of the gases in
    // the feed the temperature is a steep function of the distillate flow, but an easy specification among the MESH
    // equations, so the walk goes before the scan)
    if (!walked) { const r = walk(run.blocked && design[0].kind === "stage_temperature" && design[0].stage === 1); if (r) return r; }
    if (run.atLimit?.some(Boolean) || !vars.some(v => v.name.endsWith("_ratio"))) break;
  }
  if (!start && !best) {
    // no column at all at the start: the first refusal is the reason (a bad stage number, a phase split, no convergence)
    if (firstError?.code && firstError.code !== "NO_CONVERGENCE") throw firstError;
    throw fail("NO_CONVERGENCE", `Column: no column could be solved to start the search for the specifications (${design.map(d => `${d.label} = ${d.value}`).join("; ")}). Tried: ${tried.join("; ")}. The stage solver said: ${firstError?.message ?? "nothing"}`, { tried });
  }
  // one side draw's rate, Newton's method stopped: a secant step on the rate itself, through the two closest columns
  // (the value reached against the rate), at most four columns, before the scan (CHEPTA-Lab R3, decision 2026-12-09-03:
  // Newton's steps toward the MEG column's draw were cut short twice by columns past the rate where the bottoms hold
  // only the heavy glycols, and the scan then solved columns down to 0.1 % of the feed, 35 s of the 65 s; the glycol in
  // the bottoms falls with the draw nearly one mole for one, as the material balance says)
  if (!done && m === 1 && vars[0].edgeSecant) {
    const t0 = Date.now();
    let [a, b] = [...seen.values()].filter(Boolean).sort((u, w) => u.norm - w.norm), k = 0;
    for (; a && b && k < 4 && !done; k++) {
      if (a.a[0] === b.a[0]) break;
      const x = a.values[0] + (design[0].value - a.a[0]) * (a.values[0] - b.values[0]) / (a.a[0] - b.a[0]);
      if (!(x > 0)) break;
      const p = clamp([vars[0].from(x)]);
      if (p[0] === a.p[0] || p[0] === b.p[0]) break;
      warm = a.r;
      const t = keep(point(p));
      if (!t) { k += 1; break; }
      if (met(t)) done = t;
      [a, b] = [t, a];
    }
    if (k) tried.push(`a secant step on ${varName(vars[0])} through the two closest columns (${k} column${k > 1 ? "s" : ""}, ${Date.now() - t0} ms${done ? ": met" : ""})`);
  }
  let scanned = null;
  if (!done && m === 1) {
    // first the grid outward from the closest column, up to the first change of sign, and the bracketing search there
    // (CHEPTA-Lab M9, 2026-12-01); where that finds no answer, the whole range as before (the columns already solved
    // are not solved again)
    const near = best.p[0], first = scan(near, true);
    if (first.q) { scanned = first; tried.push(`a scan of ${varName(vars[0])} outward from ${varText(vars[0], vars[0].to(near))} to the first change of sign (${first.pts.length} columns), then a bracketing secant search`); }
    else scanned = scan(near);
    if (scanned !== first) tried.push(`a scan of ${varName(vars[0])} from ${fmt((scanned.pts[0] ?? best).values[0])} to ${fmt((scanned.pts.at(-1) ?? best).values[0])} (${scanned.pts.length} columns solved)${scanned.q ? ", then a bracketing secant search" : scanned.unsolved?.length ? `: the specification is crossed between ${scanned.unsolved.map(([a, b]) => `${fmt(a.values[0])} and ${fmt(b.values[0])}`).join(", ")}, but the columns between could not be solved` : ": no value meets the specification"}`);
    if (scanned.q) done = scanned.q;
    // not met, and not shown to be impossible: the walk from the closest column, wherever it lies (a change of sign whose
    // columns could not be solved is reported as such, except for a temperature, which the walk may still reach)
    else if (!provenOut() && (design[0].kind === "stage_temperature" || !scanned.unsolved?.length)) { const r = walk(true); if (r) return r; }
  }
  if (!done) throw refusal();

  // ---- the solution
  const r = done.r;
  const specifications = design.map((d, k) => ({
    kind: d.kind, ...(d.product ? { product: d.product } : {}), ...(d.draw ? { draw: d.draw } : {}), ...(d.stage ? { stage: d.stage } : {}),
    ...(d.i != null ? { component: d.i, component_name: names[d.i] } : {}), ...(d.basis ? { basis: d.basis } : {}), unit: d.unit,
    asked: d.value, achieved: done.a[k], error: done.a[k] - d.value, scaled_residual: done.g[k], met: true, label: d.label,
  }));
  const adjusted = vars.map((v, k) => ({ variable: v.name, ...(v.draw ? { draw: v.draw } : {}), value: done.values[k], ...(v.unit ? { unit: v.unit } : {}) }));
  const { sensitivities: _s, ...column } = r;
  return {
    ...column, specifications, adjusted,
    residuals: { ...r.residuals, design_specifications: Math.max(...done.g.map(Math.abs)) },
    tolerances: { ...r.tolerances, design_specifications: SPEC_TOLERANCE, units: { ...r.tolerances.units, design_specifications: "scaled (logit of a fraction, logarithm of a flow, K / 10)" } },
    solver: { ...r.solver, specifications: { method: "outer loop around the stage solver: Newton's method on the design specifications, its Jacobian from the converged column's own (implicit function theorem)" + (scanned?.q ? ", then a scan and a bracketing secant search" : ""),
      column_solves: solves, column_iterations: innerIterations, tried, tolerance: SPEC_TOLERANCE } },
  };

  // ---- the values asked for, walked from the closest column's (docs/decisions/2026-12-22-03-rigorous-column-more-gas.md)
  /**
   * Where the outer loop has stalled: the closest column solved meets its own values of the specifications exactly, so
   * these values are brought from there to the ones asked in steps (WALK; along a straight line in the specifications'
   * scaled form), each a Newton solve with the specifications among the MESH equations from the last column. The reflux
   * ratio and the product flows are results of each step, not guesses: near a sharp change (the reflux at which a
   * dissolved gas begins to leave with the bottoms: its flow there changes 1e8-fold while the reboiler's duty falls by
   * 9 %) columns at guessed ratios fail, and their slopes point the outer loop away. Only the last step, at the values
   * asked and with every check of an answer, is returned; null where it is not reached.
   */
  function walk(near = false) {
    if (opts.__probe || !best || walked === best || draws.some(d => d.free) || !design.every(product) || !best.a.every(v => v > 0) || (m === 1 && !near && best.norm < WALK.far)) return null;
    walked = best;
    const t0 = Date.now(), from = best.a, { startEarly: _e, quick: _q, startAdjusted: _a, ...rest } = opts;
    const between = (d, a, t) => {
      if (d.kind === "stage_temperature") return a + t * (d.value - a);
      if (d.kind === "purity" || d.kind === "recovery") return 1 / (1 + Math.exp(-(logit(a) + t * (logit(d.value) - logit(a)))));
      return a * Math.exp(t * Math.log(d.value / a));
    };
    let t = 0, dt = WALK.first, prev = best.r, steps = 0, iterations = 0, why = "";
    while (dt >= WALK.min && steps < WALK.steps) {
      const tn = Math.min(1, t + dt);
      steps += 1;
      try {
        const r = solve({ ...rest, specs: [...base, ...design.map((d, k) => meshSpec(d, tn === 1 ? d.value : between(d, from[k], tn)))], start: prev, ...(tn < 1 ? { homotopy: "step" } : {}) });
        iterations += r.iterations ?? 0;
        prev = r; t = tn; dt = Math.min(WALK.max, 2 * dt);
        if (tn < 1) continue;
        const a = design.map(d => achievedIn(r, d, feed, MW)), g = design.map((d, k) => scaledOf(d, a[k], restOf(th, r, d, MW)));
        if (!g.every(v => Math.abs(v) <= SPEC_TOLERANCE)) { why = `, met only to ${fmt(Math.max(...g.map(Math.abs)))}`; break; }
        const note = `the values asked for, walked from the closest column's (${design.map((d, k) => `${d.label} ${fmt6(from[k])}`).join(", ")}) in ${steps} steps with the specifications among the MESH equations (${iterations} iterations, ${Date.now() - t0} ms)`;
        return meshResult(r, a, g, { method: `outer loop around the stage solver, then ${note}`, column_solves: solves + steps, column_iterations: innerIterations + iterations, tried: [...tried, note] });
      } catch (e) {
        if (e?.code === "OUT_OF_TIME") throw withBest(e);
        if (!["NO_CONVERGENCE", "PHASE_SPLIT", "OUT_OF_RANGE"].includes(e?.code)) throw e;
        if (tn === 1 && e.code !== "NO_CONVERGENCE") { why = `: ${e.message.slice(0, 200)}`; break; }   // the answer itself is refused
        dt /= 2;
      }
    }
    tried.push(`the values asked for, walked from the closest column's with the specifications among the MESH equations: stopped at ${fmt(t * 100)} % of the way after ${steps} steps (${Date.now() - t0} ms)${why}`);
    return null;
  }

  // ---- the refusal: what was reached, and why no more
  function refusal() {
    const list = q => design.map((d, k) => `${d.label}: asked ${fmt6(d.value)}, reached ${fmt6(q.a[k])}`).join("; ");
    const at = q => vars.map((v, k) => varText(v, q.values[k])).join(", ");
    const details = { tried, specifications: design.map((d, k) => ({ label: d.label, asked: d.value, reached: best.a[k] })), at: Object.fromEntries(vars.map((v, k) => [v.name === "draw_rate" ? `draw_${v.draw}_rate` : v.name, best.values[k]])) };
    const fixedText = base.length ? ` with ${base.map(s => `${s.kind} ${fmt(s.value)}`).join(" and ")} given` : "";
    const azNote = product => azeotropeNear(product);
    if (m === 1 && scanned) {
      // the whole range of the one free variable was scanned: the specification's largest and smallest value
      const v = vars[0], d = design[0], pts = scanned.pts;
      if (pts.length >= 3) {
        const hi = pts.reduce((a, b) => (b.a[0] > a.a[0] ? b : a)), lo = pts.reduce((a, b) => (b.a[0] < a.a[0] ? b : a));
        if (d.value >= lo.a[0] && d.value <= hi.a[0]) {
          // the value lies inside the range the solved columns reach: the specification is not out of range, the
          // columns where it is met were not solved (EA-13, 2026-11-14: "cannot be 0.999 ... stays between 0.943249
          // and 1" was an OUT_OF_RANGE that contradicted itself)
          const crossed = (scanned.unsolved ?? []).map(([a, b]) => `between ${varText(v, a.values[0])} (${fmtReach(a.a[0])}) and ${fmt(b.values[0])}${v.unit ? ` ${v.unit}` : ""} (${fmtReach(b.a[0])})`);
          return fail("NO_CONVERGENCE", `Column: ${d.label} = ${fmt6(d.value)}${fixedText} lies inside the range the solved columns reach (${fmtReach(lo.a[0])} at ${fmt(lo.values[0])} to ${fmtReach(hi.a[0])} at ${fmt(hi.values[0])}${v.unit ? ` ${v.unit}` : ""}, ${pts.length} columns solved), but the stage solver did not converge on the columns where it is met${crossed.length ? ` (it is crossed ${crossed.join("; ")})` : ""}. This is not a statement that the specification cannot be met. Tried: ${tried.join("; ")}. The stage solver said: ${lastError?.message ?? "nothing"} What may help: a start nearer the answer (give ${varName(v).replace(/^the /, "")} near the crossing as a specification first and use that column's result as a start), more iterations (max_iterations), or a specification a little further inside the range.`,
            { ...details, range: { variable: v.name, lowest: { value: lo.a[0], at: lo.values[0] }, highest: { value: hi.a[0], at: hi.values[0] } }, crossed: (scanned.unsolved ?? []).map(([a, b]) => ({ from: a.values[0], to: b.values[0], reached: [a.a[0], b.a[0]] })) });
        }
        const short = d.value > hi.a[0] ? hi : lo;
        if (!provenOut() && !(d.value < lo.a[0] && d.kind !== "stage_temperature" && !ends(lo === pts[0] ? "low" : "high") && (lo === pts[0] || lo === pts.at(-1)))) return notReached(v, d, pts, lo, hi, fixedText, details);
        let why, cure;
        const over = exceeded(d, hi.a[0]);
        const what = d.kind === "purity" ? "purer" : d.kind === "stage_temperature" ? "hotter" : "higher";
        if (d.value < lo.a[0] && d.kind !== "stage_temperature") {
          // every column solved gives more than asked (EA-19, 2026-11-20: the advice was "the reflux is too low" for a
          // purity that every column exceeded). The specification is exceeded, not out of reach: the column separates
          // more than asked even at the end of the range, which in a plant usually means a feed nearly free of what
          // the specification limits
          const side = lo === pts[0] ? "low" : lo === pts.at(-1) ? "high" : null, end = side && covered[side];
          if (end && !ends(side)) {
            // the search stopped at columns it could not solve before the end of the variable's range: the value asked
            // may lie beyond them, so this is not shown to be exceeded (CHEPTA-Lab R3, decision 2026-12-09-03: "the
            // columns beyond it could not be solved: the specification is exceeded, not out of reach" contradicted
            // itself; the answer was a larger side draw)
            const endText = v.max ? `the largest rate the side draw can take, ${fmt(v.max)} ${v.unit} (the feed less the other products given)` : "the end of its range";
            return fail("NO_CONVERGENCE", `Column: ${d.label} = ${fmt6(d.value)}${fixedText} was not reached in the range searched: over ${varName(v)} from ${fmt(pts[0].values[0])} to ${fmt(pts.at(-1).values[0])}${v.unit ? ` ${v.unit}` : ""} (${pts.length} columns solved) it stays between ${fmtReach(lo.a[0])} (at ${fmt(lo.values[0])}) and ${fmtReach(hi.a[0])} (at ${fmt(hi.values[0])}). Every column solved is ${what} than asked, the least at ${varText(v, lo.values[0])}, and the columns beyond it, toward ${endText}, could not be solved: the value asked lies outside the searched range, so this is not a statement that the specification is exceeded at every feasible ${v.name === "draw_rate" ? "rate" : "value"}. Tried: ${tried.join("; ")}. The stage solver said: ${lastError?.message?.slice(0, 400) ?? "nothing"} What may help: give ${varName(v).replace(/^the /, "")} a little beyond ${fmt(lo.values[0])}${v.unit ? ` ${v.unit}` : ""} as a specification first and use that column's result as a start, more iterations (max_iterations), or a specification nearer the range above.`,
              { ...details, range: { variable: v.name, lowest: { value: lo.a[0], at: lo.values[0] }, highest: { value: hi.a[0], at: hi.values[0] } }, searched_to: lo.values[0], ...(v.max ? { largest_rate: v.max } : {}) });
          }
          const edgeText = end?.complete && side === "high" ? (v.max ? `, 99.9 % of the largest rate the side draw can take (${fmt(v.max)} ${v.unit}, the feed less the other products given)` : `, the end of the range the search takes`) : end?.complete ? ", the end of the range the search takes" : "";
          // a product cannot be made less pure than the feed by a column that sends the other components to the
          // other product: say so when the feed itself is already purer than asked
          let feedText = "";
          const z = exceededByFeed(d);
          if (z != null) feedText = ` The column's feed itself is ${fmtReach(z)} ${names[d.i]} (${d.basis ?? "mole"} fraction), already purer than asked: a column that sends the other components ${d.product === "bottoms" ? "up" : "down"} cannot make its ${d.product} less pure than that.`;
          why = `Every column solved is ${what} than asked; the least at ${varText(v, lo.values[0])}${edgeText}: the specification is exceeded${end && v.max ? " at every feasible rate" : ""}, not out of reach.${feedText}`;
          cure = feedText ? `a purity above the feed's (within the range above), or a flow specification (distillate or bottoms flow) in place of this one; in a flowsheet, a feed this pure is the state of the loop, so check what feeds the column`
            : base.length
            ? `${d.kind === "purity" ? "a purer specification (above the range), " : "a specification within the range above, "}${base.map(q => q.kind).includes("reflux_ratio") ? "a smaller reflux_ratio, " : ""}fewer stages, or a flow specification (distillate or bottoms flow) in place of this one; in a flowsheet, check the column's feed: one nearly free of the other components makes any purity near 1 met by a trace of distillate`
            : "a specification within the range above, or other values of the specifications given with it";
        } else if (over) {
          why = over;
          cure = `another specification in place of this one (the condenser's temperature, a product flow or a ratio), and the flow of ${names[d.i]} read from the result${base.length ? `; or ${base.map(q => q.kind).join(" and ")} left free, with a second design specification in its place` : ""}; or fewer stages`;
        } else if (d.kind === "stage_temperature" && d.value > hi.a[0]) {
          why = `Every column solved is colder there than asked; the hottest at ${varText(v, hi.values[0])}.`;
          cure = "a higher pressure, or a temperature within the range above";
        } else if (d.kind === "stage_temperature" && covered.low?.reboiler) {
          why = `With reflux_ratio fixed at ${fmt(base.find(q => q.kind === "reflux_ratio").value)}, no distillate flow makes it colder there.`;
          cure = "a larger reflux_ratio, or a temperature within the range above";
        } else if (v.name === "distillate_rate" && base.some(s => s.kind === "reflux_ratio" || s.kind === "condenser_duty" || s.kind === "boilup_ratio" || s.kind === "reboiler_duty")) {
          const s = base[0];
          why = `With ${s.kind} fixed at ${fmt(s.value)}, no distillate flow gives it: the ${s.kind.replace("_", " ")} is too low for this specification on ${prob.N} stages (below the minimum reflux for it), or the stages are too few.`;
          cure = `a larger ${s.kind} (or leave it free: give the distillate or bottoms flow, or a second design specification, in its place), more stages, or a specification within the range above`;
        } else if (v.name.endsWith("_ratio")) {
          why = short.values[0] >= 0.5 * v.grid.at(-1)
            ? `Even at ${varText(v, short.values[0])}, close to total reflux, ${prob.N} stages do not reach it: the stages are too few, or an azeotrope or a pinch is in the way.`
            : `No ${v.name.replace("_", " ")} between ${fmt(v.grid[0])} and ${fmt(v.grid.at(-1))} gives it with the other specification as given.`;
          cure = "more stages, another feed stage, another value of the other specification, or a specification within the range above";
        } else {
          why = `No ${varName(v).replace(/^the /, "")} between ${fmt(pts[0].values[0])} and ${fmt(pts.at(-1).values[0])} ${v.unit} gives it.`;
          cure = "a specification within the range above, or other values of the specifications given with it";
        }
        const az = azNote(d.product);
        const away = ["low", "high"].filter(k => !covered[k]?.complete).map(k => [k, beyondEnd(k, pts)]).filter(([, w]) => w);
        if (away.length) why += ` (Columns ${away.map(([k, w]) => `${k === "low" ? "below" : "above"} ${fmt((k === "low" ? pts[0] : pts.at(-1)).values[0])}${v.unit ? ` ${v.unit}` : ""} were not needed: ${w}`).join("; ")}.)`;
        if (farHoles.length) why += ` (Some columns between ${farHoles.map(([p, q]) => `${fmt(p.values[0])} and ${fmt(q.values[0])}`).join(", and between ")}${v.unit ? ` ${v.unit}` : ""} could not be solved; the values on both sides, ${farHoles.map(([p, q]) => `${fmtReach(p.a[0])} and ${fmtReach(q.a[0])}`).join("; ")}, are far from the one asked.)`;
        if (covered.low?.reboiler) why = `At ${varText(v, pts[0].values[0])} the reboiler has next to nothing left to do (${fmt(Math.max(pts[0].r.duties.reboiler_W, 0) / 1000)} kW), and a smaller distillate would need a reboiler that cools: that is the physical end of the range. ${why}`;
        return fail("OUT_OF_RANGE", `Column: ${d.label} cannot be ${fmt6(d.value)} in this column${fixedText}: over ${away.length ? "the range" : "the whole range"} of ${varName(v)} (${fmt(pts[0].values[0])} to ${fmt(pts.at(-1).values[0])}${v.unit ? ` ${v.unit}` : ""}, ${pts.length} columns solved) it stays between ${fmtReach(lo.a[0])} (at ${fmt(lo.values[0])}) and ${fmtReach(hi.a[0])} (at ${fmt(hi.values[0])}). ${why}${az} What would make it feasible: ${cure}.`,
          { ...details, range: { variable: v.name, lowest: { value: lo.a[0], at: lo.values[0] }, highest: { value: hi.a[0], at: hi.values[0] } } });
      }
    }
    if (m >= 2 && !opts.__probe && vars.some(v => v.name === "reflux_ratio")) {
      // near total reflux, with all the specifications but one met: does the one left reach its value?
      const shortOf = [];
      let feasible = true;
      const wanted = (opts.specs ?? []).filter(q => DESIGN_SPECS.includes(q?.kind));
      for (let k = 0; k < design.length; k++) {
        const d = design[k], rest = design.filter((_, e) => e !== k);
        const withRest = rest.length ? ` with ${rest.map(q => q.label).join(" and ")} met` : "";
        const at = R => {
          try { return { a: achieved(solveSpecified({ ...opts, specs: [...base, { kind: "reflux_ratio", value: R }, ...wanted.filter((_, e) => e !== k)], start: best?.r ?? null, __probe: true }, solve, th), d) }; }
          catch (e) { if (!e?.code) throw e; return { error: e }; }
        };
        const hi = at(REFLUX_PROBE);
        if (hi.error) {
          // the other specifications cannot be met even alone, near total reflux: their range says how far they get
          feasible = false;
          const rg = hi.error.details?.range, q = rest[0];
          if (hi.error.code === "OUT_OF_RANGE" && rg && rest.length === 1) {
            const reach = Math.abs(rg.highest.value - q.value) < Math.abs(rg.lowest.value - q.value) ? rg.highest.value : rg.lowest.value;
            const text = `${q.label}: asked ${fmt6(q.value)}, but at a reflux ratio of ${REFLUX_PROBE} it reaches ${fmt6(reach)} at most, whatever the distillate flow`;
            if (!shortOf.includes(text)) shortOf.push(text);
          }
          continue;
        }
        const lo = at(REFLUX_PROBE / 10);
        const within = lo.a != null && (d.value - lo.a) * (d.value - hi.a) <= 0;
        const approaching = lo.a == null || Math.abs(scaled(d, hi.a)) < Math.abs(scaled(d, lo.a));
        if (!within && approaching) shortOf.push(`${d.label}: asked ${fmt6(d.value)}, but at a reflux ratio of ${REFLUX_PROBE}${withRest} it reaches ${fmt6(hi.a)}${lo.a != null ? ` (${fmt6(lo.a)} at a reflux ratio of ${REFLUX_PROBE / 10})` : ""}`);
        if (!within) feasible = false;
      }
      // (an impurity's flow asked for, and every column leaves less of it: more stages would be the wrong advice)
      const over = design.map((d, k) => exceeded(d, best.a[k])).filter(Boolean);
      if (over.length) {
        return fail("NO_CONVERGENCE", `Column: the design specifications were not met. Closest: ${list(best)}, at ${at(best)}. ${over.join(" ")} Give another specification in its place (a reflux ratio, a duty or a product flow) and read that flow from the result, or take fewer stages. Tried: ${tried.join("; ")}. This does not show that the specifications cannot be met.`, details);
      }
      if (shortOf.length) {
        const az = [...new Set(design.map(d => d.product).filter(Boolean))].map(azNote).join("");
        return fail("OUT_OF_RANGE", `Column: these specifications cannot be met together on ${prob.N} stages${fixedText}. ${shortOf.join("; ")}. More reflux hardly changes that (a reflux ratio of ${REFLUX_PROBE} is close to total reflux): the stages are too few for both, or an azeotrope or a pinch is in the way.${az} What would make it feasible: more stages, another feed stage, or less strict specifications (the values reached above are the limit for this column).`,
          { ...details, near_total_reflux: shortOf });
      }
      if (feasible) tried.push(`near total reflux (reflux ratios ${REFLUX_PROBE / 10} and ${REFLUX_PROBE}) each specification brackets its value, so the specifications look feasible`);
    }
    const limit = run?.atLimit?.some(Boolean) ? ` ${run.why[0].toUpperCase()}${run.why.slice(1)}: the specifications ask for a column outside the ratios and flows the solver takes (ratios ${RATIO_RANGE[0]} to ${RATIO_RANGE[1]}).` : "";
    return fail("NO_CONVERGENCE", `Column: the design specifications were not met. Closest: ${list(best)}, at ${at(best)}.${limit} Tried: ${tried.join("; ")}.${lastError ? ` The stage solver's last refusal at a trial point: ${lastError.message.slice(0, 400)}` : ""} This does not show that the specifications cannot be met: try other specifications of the same column (a purity with a product flow, or with a reflux ratio), more stages or another feed stage.`,
      details);
  }

  /** One free variable, the value asked outside every column solved, but the range not covered: not reached. */
  function notReached(v, d, pts, lo, hi, fixedText, details) {
    const u = v.unit ? ` ${v.unit}` : "", [first, last] = [pts[0].values[0], pts.at(-1).values[0]];
    const open = [ends("low") ? null : `below ${fmt(first)}${u}`, ...holes.map(([a, b]) => `between ${fmt(a.values[0])} and ${fmt(b.values[0])}${u}`), ends("high") ? null : `above ${fmt(last)}${u}`].filter(Boolean);
    const near = d.value > hi.a[0] ? hi : lo;
    const ratio = base.find(q => q.kind === "reflux_ratio");
    const toward = near === pts[0] && !ends("low") ? ` (a little below ${fmt(first)}${u})` : near === pts.at(-1) && !ends("high") ? ` (a little above ${fmt(last)}${u})` : "";
    return fail("NO_CONVERGENCE", `Column: ${d.label} = ${fmt6(d.value)}${fixedText} was not reached: the closest column solved has ${fmt6(near.a[0])}, at ${varText(v, near.values[0])}. Over ${varName(v)} from ${fmt(first)} to ${fmt(last)}${u} (${pts.length} columns solved) it stays between ${fmtReach(lo.a[0])} (at ${fmt(lo.values[0])}) and ${fmtReach(hi.a[0])} (at ${fmt(hi.values[0])}), and the columns ${open.join(" and ")} could not be solved, so this does not show that the specification cannot be met. Tried: ${tried.join("; ")}. The stage solver said: ${lastError?.message?.slice(0, 400) ?? "nothing"} What may help: ${ratio ? "a larger reflux_ratio, " : ""}a value nearer ${fmt6(near.a[0])}, or ${varName(v)} given in place of this specification${toward}.`,
      { ...details, range: { variable: v.name, lowest: { value: lo.a[0], at: lo.values[0] }, highest: { value: hi.a[0], at: hi.values[0] } }, searched: { from: first, to: last }, not_solved: open });
  }
  /** One free variable: whether the scan shows that no value of it meets the specification: the value asked lies outside
   *  all the columns solved, and these cover the variable's range (each end solved, a physical end reached, or beyondEnd;
   *  no stretch of failed columns where it could be met), or the feed itself shows it. */
  function provenOut() {
    const a = scanned.pts.map(q => q.a[0]), d = design[0];
    if (scanned.pts.length < 3 || (d.value >= Math.min(...a) && d.value <= Math.max(...a))) return false;
    if (d.value < Math.min(...a) && exceededByFeed(d) && ["low", "high"].every(k => !covered[k] || ends(k))) return true;
    return ends("low") && ends("high") && !holes.length;
  }
  /** One end of the free variable's range is accounted for: solved, a physical end, or shown not to hold the value asked. */
  function ends(side) { return !!covered[side]?.complete || !!beyondEnd(side, scanned.pts); }
  /**
   * Why no column beyond the outermost one solved (pts, by the free variable) can meet the specification, or null where
   * that is not known. Three reasons, in this order:
   *  - the top's or the bottoms' temperature against the distillate flow: with less distillate each product is lighter
   *    and so colder, with more it is hotter (a stage between them may pass a minimum). A temperature above every column
   *    solved is not met at a still smaller distillate (nor one below them at a larger one), where the last columns
   *    solved toward that end show the same;
   *  - the balance: a distillate below D takes at most D of any component, so the bottoms' flows are the feed's less at
   *    most D, whatever the separation (and the distillate's likewise, where the bottoms are small);
   *  - a limit reached: where the small product is below TRACE of every component's feed (or a ratio is at an end of the
   *    grid: no reflux, or total reflux), the column's state is a straight line in that flow (in the ratio, in 1 / ratio)
   *    down to nothing, so what is left to change is at most the change over the last factor of 2 or more.
   */
  function beyondEnd(side, unsorted) {
    const v = vars[0], d = design[0], pts = unsorted.slice().sort((a, b) => a.p[0] - b.p[0]), low = side === "low", n = pts.length;
    if (n < 3) return null;
    const out = low ? pts : pts.slice().reverse(), x = out[0].values[0], all = pts.map(q => q.a[0]);
    const above = d.value > Math.max(...all), below = d.value < Math.min(...all);
    if (!above && !below) return null;
    if (v.name === "draw_rate" && !low) return null;
    if (endTemperature(d) && v.name === "distillate_rate") {
      const [a, b, c] = out.map(q => q.a[0]);
      if (low ? above && a < b && b < c : below && a > b && b > c) return low ? "a smaller distillate only makes the stage colder" : "a larger distillate only makes the stage hotter";
    }
    const small = low ? x : Dmax - x;   // the largest flow the small product has beyond
    if (v.name === "distillate_rate" && !draws.length && d.product === (low ? "bottoms" : "distillate") && !vlc) {
      const f = feed[d.i], most = f, least = Math.max(f - small, 0);
      let range = null;
      if (d.kind === "recovery") range = [least / f, 1];
      else if (d.kind === "component_flow") range = [least, most].map(w => (d.basis === "mass" ? w * MW[d.i] / 1000 : w));
      else if (d.kind === "purity") {
        const w = d.basis === "mass" ? MW : feed.map(() => 1), rest = sum(feed.map((q, k) => (k === d.i ? 0 : q * w[k]))), most1 = small * Math.max(...w);
        range = [least * w[d.i] / (least * w[d.i] + rest), f * w[d.i] / (f * w[d.i] + Math.max(rest - most1, 0))];
      }
      if (range && (d.value < range[0] || d.value > range[1])) return `the material balance keeps the ${d.product} near the feed there (between ${fmtReach(range[0])} and ${fmtReach(range[1])})`;
    }
    const factor = v.name.endsWith("_ratio") ? (low ? out[1].values[0] / x : x / out[1].values[0]) : (low ? out[1].values[0] : Dmax - out[1].values[0]) / small;
    const limit = v.name.endsWith("_ratio") ? (low ? x <= v.grid[0] * 1.001 : x >= v.grid.at(-1) * 0.999) : small <= TRACE * Math.min(...feed.filter(q => q > 0));
    if (limit && factor >= 1.8 && Math.abs(out[0].g[0]) > HOLE * Math.abs(out[0].g[0] - out[1].g[0])) return "it hardly changes any more there";
    return null;
  }
  /** The temperature of the first or the last stage. */
  function endTemperature(d) { return d.kind === "stage_temperature" && (d.stage === 1 || d.stage === prob.N); }
  /** The feed's own fraction of a component where it is already above the purity asked of an end product, else null. */
  function exceededByFeed(d) {
    if (d.kind !== "purity" || (d.product !== "bottoms" && d.product !== "distillate")) return null;
    const z = d.basis === "mass" ? feed[d.i] * MW[d.i] / sum(feed.map((f, k) => f * MW[k])) : feed[d.i] / F;
    return z >= d.value ? z : null;
  }

  /** Where a component's small flow (or share) in a product is asked for, most of it leaving in the other product, and a
   *  column leaves far less of it still (below a tenth): the column separates more than asked, it does not fall short. Empty otherwise. */
  function exceeded(d, reached) {
    if ((d.kind !== "component_flow" && d.kind !== "recovery") || d.product === "side_draw") return "";
    const asked = d.kind === "recovery" ? d.value : d.value / (feed[d.i] * (d.basis === "mass" ? MW[d.i] / 1000 : 1));
    if (!(asked < 0.5 && reached < 0.1 * d.value)) return "";
    return `Far less ${names[d.i]} than asked is left in the ${d.product.replace("_", " ")}: the column separates more than asked, so a limit on this impurity is met; as an equality it would take a poorer separation.`;
  }

  /** An azeotrope of the method near the product the closest column made (named in a refusal). */
  function azeotropeNear(product) {
    const sys = opts.sys, P = opts.P_kPa;
    if (!sys || !(P > 0) || !best || !["distillate", "bottoms"].includes(product) || decanter) return "";
    try {
      const f = best.r.products[product].flows, x = f.map(v => v / sum(f));
      const a = findAzeotrope(sys, x, P);
      if (!a) return "";
      if (Math.max(...a.x.map((v, i) => Math.abs(v - x[i]))) > 0.15) return "";
      return ` By this method the mixture has an azeotrope at ${names.map((nm, i) => `${nm} ${fmt(a.x[i])}`).join(", ")} (${fmt(a.T)} K at ${fmt(P)} kPa), near the ${product} reached (${names.map((nm, i) => `${nm} ${fmt(x[i])}`).join(", ")}): distillation does not cross an azeotrope.`;
    } catch { return ""; }
  }
}

/**
 * A ratio of a product's flow to the feed is a flow (CHEPTA-Lab M9, 2026-12-01; docs/decisions/2026-12-01-04-column-
 * specs-m9.md): flow_ratio { numerator: "distillate" | "bottoms" | a side draw without a rate, denominator: "feed",
 * value r } is solved as that product's flow r F, F the column's feed at this call, as distillate_to_feed is
 * (engine.js; proposal 0029, step 2; DWSIM's Feed_Recovery). The column's feed is known at each call, so the flow is
 * recomputed at every call and the specification holds inside a recycle too. The outer loop would otherwise search
 * the distillate flow for a value it can compute: CHEPTA-Lab's col-mhv1-BF0.48672 ran out of its 300 s that way, and
 * the same column with its bottoms flow given converged in 15 to 21 s. The ratio asked stays in the result
 * (`specifications`), with the ratio reached in the solved column and its residual, checked against SPEC_TOLERANCE.
 * Returns null when no specification is of this kind, or where the flow is already given (the count of the
 * specifications then refuses it as before).
 */
function productFlows(opts, solve, th) {
  const specs = Array.isArray(opts.specs) ? opts.specs : [];
  const term = t => (typeof t === "string" ? { flow: t } : t ?? {});
  const has = k => specs.some(s => s?.kind === k);
  const draws = Array.isArray(opts.draws) ? opts.draws.map(d => ({ ...d })) : [];
  let endFlow = has("distillate_rate") || has("bottoms_rate") || has("distillate_to_feed");
  const replaced = new Map();
  for (const [k, s] of specs.entries()) {
    if (s?.kind !== "flow_ratio" || term(s.denominator).flow !== "feed") continue;
    const num = term(s.numerator), v = Number(s.value);
    if (!(Number.isFinite(v) && v > 0)) continue;   // normalize() refuses it with its reason
    if (num.flow === "distillate" || num.flow === "bottoms") {
      if (endFlow) continue;
      endFlow = true;
      replaced.set(k, { num, v });
    } else if (num.flow === "side_draw") {
      const j = Number(num.draw ?? 1) - 1, d = draws[j];
      if (!d || d.rate != null || d.share != null) continue;
      replaced.set(k, { num, v, draw: j });
    }
  }
  if (!replaced.size) return null;
  // the checks of every specification as given (the ratio's own wording), before any is replaced
  const prob = normalize(opts, th);
  const F = prob.F;
  for (const { num, v } of replaced.values()) {
    if (!(v < 1)) throw fail("BAD_INPUT", `Column: the ratio of ${num.flow === "side_draw" ? `side draw ${num.draw ?? 1}` : `the ${num.flow}`} to the feed is a share of the feed, below 1 (got ${v}).`);
  }
  const newSpecs = [];
  for (const [k, s] of specs.entries()) {
    const q = replaced.get(k);
    if (!q) { newSpecs.push(s); continue; }
    if (q.draw != null) { draws[q.draw] = { ...draws[q.draw], rate: q.v * F }; continue; }
    newSpecs.push({ kind: q.num.flow === "distillate" ? "distillate_rate" : "bottoms_rate", value: q.v * F });
  }
  const t0 = Date.now();
  const r = solveSpecified({ ...opts, specs: newSpecs, ...(draws.length ? { draws } : {}), __flows: true }, solve, th);
  // the ratios asked, as reached in the solved column, in the order of the design specifications given
  const rest = r.specifications ?? [];
  let e = 0, worst = 0;
  const entries = [];
  const designIdx = specs.map((s, k) => (DESIGN_SPECS.includes(s?.kind) ? k : -1)).filter(k => k >= 0);
  for (const [n, k] of designIdx.entries()) {
    if (!replaced.has(k)) { entries.push(rest[e++]); continue; }
    const d = prob.design[n];
    const a = achievedIn(r, d, prob.feed, prob.MW), g = scaledOf(d, a, restOf(th, r, d, prob.MW));
    if (!(Math.abs(g) <= SPEC_TOLERANCE)) {
      throw fail("NO_CONVERGENCE", `Column: ${d.label} was asked to be ${fmt6(d.value)} and solved as that flow, ${fmt6(d.value * F)} mol/s of a feed of ${fmt6(F)} mol/s, but the solved column gives ${fmt6(a)} (a scaled residual of ${fmt(g)}, tolerance ${SPEC_TOLERANCE}).`,
        { asked: d.value, reached: a, scaled_residual: g });
    }
    worst = Math.max(worst, Math.abs(g));
    entries.push(specEntry(d, a, g, th.names));
  }
  const note = `${[...replaced.values()].map(q => `the ratio of ${q.num.flow === "side_draw" ? `side draw ${q.num.draw ?? 1}` : `the ${q.num.flow}`} to the feed, ${fmt6(q.v)}, solved as that flow, ${fmt6(q.v * F)} mol/s of this call's feed of ${fmt6(F)} mol/s`).join("; ")} (as distillate_to_feed; ${Date.now() - t0} ms)`;
  const sp = r.solver?.specifications;
  const { sensitivities: _s, ...column } = r;
  return {
    ...column,
    specifications: entries,
    adjusted: r.adjusted ?? [],
    residuals: { ...r.residuals, design_specifications: Math.max(worst, r.residuals?.design_specifications ?? 0) },
    tolerances: { ...r.tolerances, design_specifications: SPEC_TOLERANCE, units: { ...r.tolerances?.units, design_specifications: "scaled (logit of a fraction, logarithm of a flow, K / 10)" } },
    solver: { ...r.solver, specifications: sp
      ? { ...sp, method: `${note}; then ${sp.method}`, tried: [note, ...(sp.tried ?? [])] }
      : { method: note, column_solves: 1, column_iterations: r.iterations, tried: [note], tolerance: SPEC_TOLERANCE } },
  };
}

/** A first distillate flow from the specifications' own material balance (only a start). */
function estimateDistillate({ design, feed, F }, th, Dmax) {
  let order = null;
  const beyond = (i, up) => {
    // the feed of the components more (up) or less volatile than i at the feed's bubble point
    try {
      if (!order) { const z = feed.map(v => v / F), T = th.bubbleT(z); order = th.lnK(z, z, T); }
      return sum(feed.filter((_, k) => k !== i && (up ? order[k] > order[i] : order[k] <= order[i])));
    } catch { return 0; }
  };
  const ends = d => d.product !== "side_draw";
  const pur = design.find(d => d.kind === "purity" && ends(d)), rec = design.find(d => d.kind === "recovery" && ends(d));
  const flow = design.find(d => d.kind === "component_flow" && ends(d) && d.basis === "mole");
  // the flow of the product a specification names, then the distillate
  let of = null, product = null;
  if (pur && rec && pur.i === rec.i && pur.product === rec.product) { of = rec.value * feed[pur.i] / pur.value; product = pur.product; }
  else if (pur && pur.value >= 0.5) { of = 0.97 * feed[pur.i] / pur.value; product = pur.product; }
  else if (rec) { of = rec.value * feed[rec.i] + beyond(rec.i, rec.product !== "bottoms"); product = rec.product; }
  else if (flow) { of = flow.value + beyond(flow.i, flow.product !== "bottoms"); product = flow.product; }
  // with ions the acid or the salt that hardly evaporates stays in the bottoms: its purity there gives that flow
  const heavy = th.ions && design.find(d => d.kind === "purity" && d.product === "bottoms" && beyond(d.i, false) === 0 && d.basis === "mole");
  if (heavy) { of = feed[heavy.i] / heavy.value; product = "bottoms"; }
  let D = of == null ? 0.5 * Dmax : product !== "bottoms" ? of : Dmax - of;
  if (!(D > 0)) D = 0.5 * Dmax;
  return Math.min(Math.max(D, 0.03 * Dmax), 0.97 * Dmax);
}

/** Gaussian elimination with partial pivoting (a small dense system); null when singular. */
function linearSolve(A, b) {
  const n = b.length, M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (!(Math.abs(M[p][c]) > 1e-14)) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = c + 1; r < n; r++) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  const x = new Array(n);
  for (let r = n - 1; r >= 0; r--) { let s = M[r][n]; for (let k = r + 1; k < n; k++) s -= M[r][k] * x[k]; x[r] = s / M[r][r]; }
  return x.every(Number.isFinite) ? x : null;
}

/** A design specification's value in a solved column (proposal 0028: the MESH form's check, the outer loop's own). */
function achievedIn(r, d, feed, MW) {
  if (d.kind === "stage_temperature") return r.stages[d.stage - 1].T_K;
  if (d.kind === "flow_ratio") return flowInResult(r, d.num, feed) / flowInResult(r, d.den, feed);
  const f = d.product === "distillate" ? r.products.distillate.flows : d.product === "vapour_distillate" ? r.products.vapour_distillate.flows
    : d.product === "bottoms" ? r.products.bottoms.flows : r.products.draws[d.draw - 1].flows;
  if (d.kind === "component_ratio") return d.basis === "mass" ? f[d.i] * MW[d.i] / (f[d.k] * MW[d.k]) : f[d.i] / f[d.k];
  if (d.kind === "recovery") return f[d.i] / feed[d.i];
  if (d.kind === "component_flow") return d.basis === "mass" ? f[d.i] * MW[d.i] / 1000 : f[d.i];
  return d.basis === "mass" ? f[d.i] * MW[d.i] / sum(f.map((v, k) => v * MW[k])) : f[d.i] / sum(f);
}
/** With ions a distillate can hold 1e-30 of the acid: 1 - purity is then lost in rounding, and the search needs the others' share itself. Else null. */
function restOf(th, r, d, MW) {
  if (!th.ions || d.kind !== "purity" || d.value < 0.5) return null;
  const f = d.product === "side_draw" ? r.products.draws[d.draw - 1].flows : r.products[d.product].flows, w = f.map((v, k) => (d.basis === "mass" ? v * MW[k] : v));
  return sum(w.filter((_, k) => k !== d.i)) / sum(w);
}
/** The scaled residual of a design specification (see the file header); rest: restOf. */
function scaledOf(d, a, rest = null) {
  if (rest !== null) return Math.log(a / Math.max(rest, 1e-300)) - logit(d.value);
  return d.kind === "stage_temperature" ? (a - d.value) / 10 : ["component_flow", "component_ratio", "flow_ratio"].includes(d.kind) ? Math.log(Math.max(a, 1e-300) / d.value) : logit(a) - logit(d.value);
}
/** A design specification as the result lists it. */
function specEntry(d, a, g, names) {
  const where = d.kind === "stage_temperature" ? { stage: d.stage } : d.kind === "flow_ratio" ? { numerator: d.num, denominator: d.den }
    : { product: d.product, ...(d.draw ? { draw: d.draw } : {}), component: d.i, component_name: names[d.i], ...(d.k != null ? { relative_to: d.k, relative_to_name: names[d.k] } : {}), ...(d.basis ? { basis: d.basis } : {}) };
  return { kind: d.kind, ...where, unit: d.unit, asked: d.value, achieved: a, error: a - d.value, scaled_residual: g, met: true, label: d.label };
}
/** One of the column's flows in a solved column (flow_ratio; proposal 0029, step 5), mol/s. */
function flowInResult(r, t, feed) {
  const N = r.stages.length, D = sum(r.products.distillate.flows) + (r.products.vapour_distillate ? sum(r.products.vapour_distillate.flows) : 0);
  switch (t.flow) {
    case "reflux": return r.stages[0].L_mol_s;
    case "distillate": return D;
    case "vapour_distillate": return sum(r.products.vapour_distillate.flows);
    case "bottoms": return sum(r.products.bottoms.flows);
    case "boilup": return r.stages[N - 1].V_mol_s;
    case "feed": return sum(feed);
    default: return sum(r.products.draws[t.draw - 1].flows);
  }
}
/** The free variable's value in a solved column, as the outer loop names it (proposal 0028: the MESH form's
 *  `adjusted`, which the next restart starts from): the reflux ratio (with the vapour + liquid condenser L1 / U1), the
 *  whole distillate flow, the boil-up ratio. */
function freeValueOf(r, name, condenser) {
  const top = r.stages[0], bot = r.stages[r.stages.length - 1], vl = condenser === "vapour_liquid";
  const D = sum(r.products.distillate.flows) + (vl ? sum(r.products.vapour_distillate.flows) : 0), B = sum(r.products.bottoms.flows);
  if (name === "reflux_ratio") return top.L_mol_s / (vl ? top.U_mol_s : D);
  if (name === "distillate_rate") return D;
  return bot.V_mol_s / B;
}

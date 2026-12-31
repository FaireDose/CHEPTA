/**
 * Flowsheet solver (layer 5; proposal 0006, step 3; roadmap A8).
 *
 *   CHEPTA.solveFlowsheet(sys, {
 *     blocks:  [{ id: "F1", type: "feed", spec: { ... } }, { id: "M1", type: "mixer" }, ...],
 *     streams: [{ id: "S1", from: "F1.out", to: "M1.in" }, ..., { id: "S5", from: "SP1.out", to: "M1.in", tear: true }],
 *     energyStreams: [{ id: "Q1", to: "E1", duty_kW: 500 }, { id: "Q2", from: "E2", to: "E3" }],   // optional
 *     solver:  { maxIterations: 50, tolerance: 1e-8, strictRanges: false, balanceTolerance: 1e-4 }
 *   })
 *   → { streams: { S1: stream, ... }, blocks: { M1: { duty_kW, balance, notes }, ... },
 *       order, loops: [{ blocks, tears, iterations }],
 *       balance: { material_kmol_h, energy_kW, balanceTolerance, limit_kmol_h, warnings? } }
 *
 * Sequential modular:
 *  1. Blocks are nodes and streams are edges. Strongly connected components (Tarjan's
 *     depth-first search) are the loops; the components are calculated in topological order.
 *  2. In a loop, the tear streams are those marked `tear: true`, else the smallest set of the
 *     loop's streams whose removal leaves no cycle (searched by increasing size), the tear
 *     selection of pyomo.network (3-clause BSD; module foqus_graph, after FOQUS).
 *  3. The loop is converged on the tear streams' component flows x, with g(x) the flows after
 *     one pass through the loop:
 *     - "broyden" (default): Broyden's quasi-Newton method on F(x) = g(x) - x, all tear flows
 *       together, first step direct substitution (scipy.optimize.broyden1, BSD; below);
 *     - "wegstein": two steps of direct substitution, then Wegstein per flow as implemented in
 *       pyomo.network (SequentialDecomposition.solve_tear_wegstein):
 *       s = (g(x) - g(x_prev)) / (x - x_prev),  q = s / (s - 1) bounded to [-5, 0],
 *       x_new = q x + (1 - q) g(x);
 *     - "direct": x_new = g(x).
 *     On the flowsheet suite (docs/FLOWSHEET_TESTS.md) Broyden converged every case within the
 *     default 50 iterations (the Cavett problem in 37); Wegstein needed 170 for Cavett and
 *     oscillated without end on one case that direct substitution solves.
 *     The accelerated tear stream is flashed at the temperature and pressure just calculated
 *     for it (extrapolating the enthalpy flow as well can push the temperature out of range); where its phases
 *     jump by that (a stream at its boiling or dew point), at the pressure and the vapour fraction calculated.
 *     The start of a tear stream is its `guess` ({ flow_kmol_h, T_K, P_kPa }), else no flow.
 *     Converged when every component flow and the temperature of every tear stream change by
 *     less than `tolerance` (relative to the tear stream's total flow and to its
 *     temperature).
 *     Safeguards (decision 2026-11-14-08; below, before the iteration): a block that fails on an accelerated guess
 *     sends the iteration back to the last accepted pass with a shorter step; Broyden rejects a pass ten times worse
 *     than the last accepted one, and replaces its approximation by a finite-difference Jacobian when the change
 *     stalls. A loop that converges without them takes the same steps as before; what they did is in loops[].safeguards.
 *     An accelerated step that would make a component flow negative is shortened toward g(x) until every such flow
 *     keeps at least 1 % of its value in g(x) (the fraction-to-the-boundary rule; decision 2026-12-02-03), and the
 *     loop's safeguards record it; the temperature and pressure of a tear are never extrapolated.
 *  4. A loop that does not converge throws NO_CONVERGENCE naming the loop, the tear streams,
 *     the remaining change and what usually helps; no numbers are returned.
 *  5. Energy streams (proposal 0013, section 6): an energy feed (no `from`, a given duty_kW) or the heat one block
 *     gives up (`from`, a block with a duty: heater, flash drum, separator) into a block whose duty can be given
 *     (`to`: heater, flash drum). The block it goes into takes its duty from the stream, so it needs one specification
 *     fewer (a heater with an energy stream calculates its outlet temperature). Q = -duty of the block it comes from
 *     = duty of the block it goes into, so the flowsheet's energy balance is unchanged. A block has at most one energy
 *     stream. Energy streams are edges of the graph like material streams: they set the calculation order, and a
 *     loop closed by an energy stream is torn on its duty (one number), as a recycle is torn on its flows.
 *  6. Reactors (proposal 0010, step 3; src/units/reactors.js): the flowsheet's `reactions` (checked by
 *     src/reactions/reaction.js) reach every block. The whole flowsheet's balance per component is then
 *     feeds + what the reactors generate = products, and its energy balance counts the heats of the reactions
 *     (H_feeds + duties = H_products + Σ heat_kW): the streams' enthalpies keep their reference states, and the
 *     reactions' heats carry the enthalpies of formation.
 *  7. A splitter given by flow (flow_kmol_h / flow_kg_h; src/units/units.js) inside a loop: while the loop iterates its blocks
 *     are calculated with `iterating`, so an inlet short of the asked flow (an empty tear stream at the start) is shared
 *     instead of refused; a loop that converges with the splitter still short is refused (BAD_INPUT, naming it).
 *  8. Design specifications (proposal 0022; src/flowsheet/design-specs.js): `designSpecs` vary one number of a block's
 *     specification within bounds to meet a stream's or block's quantity, as an outer loop of whole solves around this
 *     solver (bracket + Brent for one, Broyden with bounds for several), the tear streams warm-started from the previous
 *     solve. The answer lists them (result.designSpecs) and writes the varied value into the block's result (`spec`).
 * References: https://pyomo.readthedocs.io/en/6.9.3/_modules/pyomo/network/foqus_graph.html and
 * https://pyomo.readthedocs.io/en/6.4.0/_modules/pyomo/network/decomposition.html (open source,
 * 3-clause BSD); Tarjan, SIAM Journal on Computing 1(2), 1972 (as cited there).
 * Units: K, kPa, kmol/h, kW.
 */
import { fail, failRange } from "../util/errors.js";
import { withRangePolicy, collectExtrapolations, mergeExtrapolations, strictRanges } from "../util/ranges.js";
import { stream, withMethod } from "../stream/stream.js";
import { methodParts, passedMethod, sameMethod, streamSystem, enterMethod, unitMethod } from "../units/own-method.js";
import { reportProgress, reportUnit, progressWanted, withTimeLimit, limitInForce, timeUp } from "../util/progress.js";
import { runUnit, unitType, specStatus } from "../units/units.js";
import "../units/reactors.js";   // registers the conversion and yield reactors
import "../units/kinetic-reactors.js";
import "../units/columns/column.js";
import "../units/membrane.js";   // the Membrane block (proposal 0015, M3)   // the Column block (proposal 0015, M1: shortcut mode)
import "../units/extraction.js";   // the Extraction block (proposal 0015, M3, step 8)
import "../units/pipe.js";   // the Pipe block (proposal 0020)
import "../units/evaporator.js";   // the Evaporator block (proposal 0015, M3, step 10)
import "../units/crystallizer.js";   // the Crystallizer block (proposal 0015, M3, step 10)
import { checkReactions } from "../reactions/reaction.js";
import { isSpecies } from "../thermo/electrolyte/ions.js";
import { undescribed } from "./method-check.js";
import { solveDesignSpecs, checkDesignSpecs, withStartValues } from "./design-specs.js";

/** Solver settings: `method` "broyden" (quasi-Newton on all tear flows together; the default since the
 *  flowsheet suite: it converged every case, mostly fastest), "wegstein" (direct substitution for two
 *  steps, then bounded Wegstein per flow; oscillated on one case of the suite) or "direct" (direct
 *  substitution only: slowest, never overshoots). */
export const SOLVER_DEFAULTS = Object.freeze({ method: "broyden", maxIterations: 50, tolerance: 1e-8, accelMin: -5, accelMax: 0 });
export const SOLVER_METHODS = ["wegstein", "broyden", "direct"];
// a boiling tear stream (setTears): the change of enthalpy, J/mol, that a change of 1 in mole fraction can explain, about five heats of evaporation;
// at the end of a loop the composition no longer moves, so nothing larger than the tolerance is left (this project's choice)
const JUMP_J_MOL = 2.5e5;
// the whole flowsheet's energy balance: a warning above this part of all duties and of the enthalpies that enter and leave (this project's choice)
const ENERGY_TOLERANCE = 1e-3;
const GROWTH_LIMIT = 1e6;     // a tear stream above this many times the total feed: the loop accumulates
// the whole flowsheet's component balance, relative to the total feed: at least 1e-6, and 1000 times the
// tear tolerance (a converged recycle leaves an imbalance of about the tolerance times the recycle flow)
const balanceTol = tolerance => Math.max(1e-6, 1e3 * tolerance);
// The plant's balance against its fresh feeds, on its own tolerance (decision 2026-11-18-02): for each component,
// |feeds + generated - products| must be within BALANCE_TOLERANCE times the total fresh feed, whatever the recycle
// tolerance. COFE has the same two settings, a "Mass balance relative tolerance" ("whether mass balances, component
// balances, mol fraction summations, etc, are accurate") beside a "Recycle relative tolerance" (COCO help, Flowsheet
// Options, https://www.cocosimulator.org/index_help.php?page=COFE/solveoptions.htm, read 2026-11-18; its default is not
// given there). DWSIM computes the flowsheet's residual mass balance (feeds minus products, kg/s;
// FlowsheetBase.UpdateMassAndEnergyBalance, github.com/DanWBR/dwsim commit 1abf72d, GPL) and reports it without a limit.
// The value 1e-4 is this project's choice: at the default recycle tolerance (1e-8) the check above is already 1e-5, so
// this one acts only when the recycle tolerance is above 1e-7; it caught CHEPTA-Lab's plant (0.42 kmol/h of ester in a
// feed of 1250 kmol/h, 3.4e-4) at a recycle tolerance of 1e-5. A plant beyond it is refused in the strict mode
// (solver.strictRanges) and warned about otherwise (result.balance.warnings).
export const BALANCE_TOLERANCE = 1e-4;

/** The inverse of a square matrix by Gauss-Jordan elimination with partial pivoting; null when it is singular or not
 *  finite. */
function inverse(A) {
  const m = A.length, M = A.map((row, i) => [...row, ...Array.from({ length: m }, (_, j) => (i === j ? 1 : 0))]);
  for (let c = 0; c < m; c++) {
    let p = c;
    for (let r = c + 1; r < m; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (!(Math.abs(M[p][c]) > 1e-14)) return null;
    [M[c], M[p]] = [M[p], M[c]];
    const d = M[c][c];
    for (let j = 0; j < 2 * m; j++) M[c][j] /= d;
    for (let r = 0; r < m; r++) {
      if (r === c || M[r][c] === 0) continue;
      const f = M[r][c];
      for (let j = 0; j < 2 * m; j++) M[r][j] -= f * M[c][j];
    }
  }
  const inv = M.map(row => row.slice(m));
  return inv.every(row => row.every(Number.isFinite)) ? inv : null;
}

/** "B1.out" → { block: "B1", port: "out" } (a port may hold "_": the column's "vapour_distillate", proposal 0026) */
function endpoint(text, what, sid) {
  const m = /^([^.\s]+)\.([a-z0-9_]+)$/i.exec(String(text ?? ""));
  if (!m) throw fail("BAD_INPUT", `Stream ${sid}: ${what} must be written "BLOCK.port", e.g. "V1.vapour" (got ${JSON.stringify(text)}).`);
  return { block: m[1], port: m[2] };
}

/**
 * The flowsheet's structure with every problem found, without stopping at the first:
 * { blocks: Map, edges, problems: [{ where, message }] }. A problem names its block or stream
 * (`where`); blocks of unknown types are left out of `blocks`.
 */
export function inspectFlowsheet(fs) {
  const problems = [];
  const add = (where, message) => problems.push({ where, message });
  const byId = new Map(), edges = [];
  if (!fs || typeof fs !== "object") { add(null, "The flowsheet must be an object with blocks and streams."); return { blocks: byId, edges, problems }; }
  const blocks = Array.isArray(fs.blocks) ? fs.blocks : [];
  const streams = Array.isArray(fs.streams) ? fs.streams : [];
  if (!blocks.length) add(null, "The flowsheet has no blocks.");
  const known = new Set();
  for (const b of blocks) {
    if (!b || typeof b.id !== "string" || !b.id) { add(null, "Every block needs an id such as \"V1\"."); continue; }
    if (known.has(b.id)) { add(b.id, `Two blocks are called ${b.id}.`); continue; }
    known.add(b.id);
    let u;
    try { u = unitType(b.type); } catch (e) { add(b.id, `${b.id}: ${e.message}`); continue; }
    byId.set(b.id, { id: b.id, type: b.type, unit: u, spec: b.spec ?? {}, energy: b.energy ?? null, ins: {}, outs: {} });
  }
  const sids = new Set();
  for (const s of streams) {
    if (!s || typeof s.id !== "string" || !s.id) { add(null, "Every stream needs an id such as \"S1\"."); continue; }
    if (sids.has(s.id)) { add(s.id, `Two streams are called ${s.id}.`); continue; }
    sids.add(s.id);
    let from, to;
    try { from = endpoint(s.from, "from", s.id); to = endpoint(s.to, "to", s.id); } catch (e) { add(s.id, e.message); continue; }
    const a = byId.get(from.block), b = byId.get(to.block);
    if (!a && !known.has(from.block)) { add(s.id, `Stream ${s.id} comes from ${from.block}, which is not a block of the flowsheet.`); continue; }
    if (!b && !known.has(to.block)) { add(s.id, `Stream ${s.id} goes to ${to.block}, which is not a block of the flowsheet.`); continue; }
    if (!a || !b) continue;   // a block of unknown type: already reported
    if (!a.unit.outlets.some(p => p.port === from.port)) { add(s.id, `Stream ${s.id}: ${a.unit.label} ${a.id} has no outlet "${from.port}"; its outlets: ${a.unit.outlets.map(p => p.port).join(", ") || "none"}.`); continue; }
    if (!b.unit.inlets.some(p => p.port === to.port)) { add(s.id, `Stream ${s.id}: ${b.unit.label} ${b.id} has no inlet "${to.port}"; its inlets: ${b.unit.inlets.map(p => p.port).join(", ") || "none"}.`); continue; }
    (a.outs[from.port] ??= []).push(s.id);
    (b.ins[to.port] ??= []).push(s.id);
    edges.push({ id: s.id, from: a.id, fromPort: from.port, to: b.id, toPort: to.port, tear: !!s.tear, guess: s.guess ?? null });
  }
  // energy streams (proposal 0013): an energy feed or a block's heat into a block whose duty can be given
  const energyEdges = [];
  const qList = Array.isArray(fs.energyStreams) ? fs.energyStreams : fs.energyStreams == null ? [] : (add(null, "energyStreams must be a list."), []);
  const qIds = new Set();
  for (const q of qList) {
    if (!q || typeof q.id !== "string" || !q.id) { add(null, "Every energy stream needs an id such as \"Q1\"."); continue; }
    if (qIds.has(q.id) || sids.has(q.id)) { add(q.id, `Two streams are called ${q.id}.`); continue; }
    qIds.add(q.id);
    const to = byId.get(q.to), from = q.from == null ? null : byId.get(q.from);
    if (q.to == null) { add(q.id, `Energy ${q.from == null ? "feed" : "stream"} ${q.id} is not connected: connect it to a heater or a flash drum.`); continue; }
    if (!to) { add(q.id, `Energy stream ${q.id} goes to ${q.to}, which is not a block of the flowsheet.`); continue; }
    if (!to.unit.dutySpec) { add(q.id, `Energy stream ${q.id}: ${to.unit.label} ${to.id} takes no energy stream (a heater or a flash drum does).`); continue; }
    if (q.from != null && !from) { add(q.id, `Energy stream ${q.id} comes from ${q.from}, which is not a block of the flowsheet.`); continue; }
    if (from && from.unit.energy !== "heat") { add(q.id, `Energy stream ${q.id}: ${from.unit.label} ${from.id} gives up no heat (a heater, flash drum or separator does).`); continue; }
    if (from && from.id === to.id) { add(q.id, `Energy stream ${q.id} cannot go back into the block it comes from.`); continue; }
    if (from && q.duty_kW != null) { add(q.id, `Energy stream ${q.id}: its duty comes from ${from.id}; leave out duty_kW (or remove "from" to make it an energy feed).`); continue; }
    if (!from && !Number.isFinite(Number(q.duty_kW))) { add(q.id, `Energy feed ${q.id}: give its duty_kW (+ heat into ${to.id}, - heat out).`); continue; }
    if (to.qin) { add(q.id, `${to.unit.label} ${to.id} has two energy streams in (${to.qin.id}, ${q.id}); it takes one.`); continue; }
    if (from && (from.qout || from.qin)) { add(q.id, `${from.unit.label} ${from.id} already has an energy stream (${(from.qout ?? from.qin).id}); a block has one.`); continue; }
    if (to.qout) { add(q.id, `${to.unit.label} ${to.id} already sends its heat out by ${to.qout.id}; a block has one energy stream.`); continue; }
    const e = { id: q.id, from: from?.id ?? null, to: to.id, energy: true, duty_kW: from ? null : Number(q.duty_kW), tear: !!q.tear, guess: q.guess ?? null, label: q.label ?? null };
    to.qin = e; if (from) from.qout = e;
    energyEdges.push(e);
  }
  const energyIds = new Set(qIds);
  for (const b of byId.values()) {
    for (const p of b.unit.inlets) {
      const n = (b.ins[p.port] ?? []).length;
      if (n < p.min) add(b.id, `${b.unit.label} ${b.id}: connect ${p.min === 1 ? "a stream" : `at least ${p.min} streams`} to its ${p.label} inlet.`);
      if (n > p.max) add(b.id, `${b.unit.label} ${b.id}: its ${p.label} inlet takes ${p.max === 1 ? "one stream" : `at most ${p.max}`} (${n} connected).`);
    }
    for (const p of b.unit.outlets) {
      const n = (b.outs[p.port] ?? []).length;
      if (!p.optional && n < p.min) add(b.id, `${b.unit.label} ${b.id}: connect ${p.min === 1 ? "a stream" : `at least ${p.min} streams`} to its ${p.label} outlet${p.min === 1 ? " (end it with a Product block if it leaves the flowsheet)" : ""}.`);
      if (n > p.max) add(b.id, `${b.unit.label} ${b.id}: its ${p.label} outlet takes one stream (${n} connected); use a Splitter to divide it.`);
    }
    // an outlet a block needs or refuses by its specification (the column's vapour distillate, proposal 0026)
    if (typeof b.unit.outletProblem === "function") {
      const msg = b.unit.outletProblem(b.spec, Object.fromEntries(Object.entries(b.outs).map(([k, v]) => [k, v.length])));
      if (msg) add(b.id, `${b.unit.label} ${b.id}: ${msg}`);
    }
    if (b.unit.duty && !b.qin && !b.qout) {
      const q = energyName(b);
      if (sids.has(q) || energyIds.has(q)) add(b.id, `${b.unit.label} ${b.id}: its energy stream ${q} has the name of another stream.`);
      energyIds.add(q);
    } else if (b.energy && !b.unit.duty) add(b.id, `${b.unit.label} ${b.id} has no duty, so it cannot have an energy stream (${b.energy}).`);
  }
  return { blocks: byId, edges, energyEdges, problems };
}

/** The name of a block's energy stream: the one connected to it, else given as `energy`, else "Q-" (a pump's power:
 *  "W-") and the block id. */
const energyName = b => (b.qin ?? b.qout)?.id || b.energy || `${b.unit.energy === "work" ? "W" : "Q"}-${b.id}`;

/** The flowsheet's reactions, checked (src/reactions/reaction.js) and with every component among the system's. */
function reactionsOf(sys, fs) {
  const list = fs?.reactions ?? [];
  if (!list.length) return [];
  const checked = list.every(r => r && r.balance) ? list : checkReactions(list, { userData: sys.userData });
  for (const r of checked) {
    const out = Object.keys(r.stoichiometry).filter(id => !sys.ids.includes(id) && !(r.phase === "aqueous" && isSpecies(id)));
    if (out.length) throw fail("BAD_INPUT", `Reaction ${r.name}: ${out.join(", ")} ${out.length > 1 ? "are" : "is"} not among the components of the flowsheet (${sys.names.join(", ")}).`);
  }
  return checked;
}

/** A block's specification with the duty an energy stream brings in (a placeholder for the count; the value at solve). */
const withEnergy = (b, duty = 0) => (b.qin ? { ...(b.spec ?? {}), duty_kW: duty } : b.spec);

/**
 * Check the flowsheet's structure and return it with its connections resolved: every block
 * of a known type with a unique id, every stream from an existing outlet port to an
 * existing inlet port, every required port connected. Throws the first problem
 * (inspectFlowsheet lists them all).
 */
export function checkFlowsheet(fs) {
  const r = inspectFlowsheet(fs);
  if (r.problems.length) throw fail("BAD_INPUT", r.problems[0].message, { problems: r.problems });
  return { blocks: r.blocks, edges: r.edges, energyEdges: r.energyEdges };
}

/**
 * Is the flowsheet ready to solve? Its structure, and the degrees of freedom of every block
 * (units.js specStatus): what each needs, what is given, what is missing or too much.
 * @returns {{ready:boolean, needed:number, given:number, structure:object[], blocks:Object<string,object>, message:string}}
 */
export function flowsheetStatus(sys, fs) {
  // design specifications (proposal 0022, section 4): each frees its varied input and fixes its target, so the degrees
  // of freedom are counted with the varied inputs at their start values; a malformed one is a problem of the structure
  let designSpecs = null, dsProblem = null, warnings = [];
  if (Array.isArray(fs?.designSpecs) ? fs.designSpecs.length : fs?.designSpecs != null) {
    try {
      const specs = checkDesignSpecs(sys, fs, inspectFlowsheet(fs), SOLVER_DEFAULTS.tolerance);
      fs = withStartValues(sys, fs, specs);
      designSpecs = specs.map(d => ({ id: d.id, varied: d.vary.label, target: d.target.label, asked: d.target.value, start: d.vary.start, min: d.vary.min, max: d.vary.max, tolerance: d.tolerance }));
      for (const d of specs) {
        for (const w of d.warnings) warnings.push({ designSpec: d.id, message: w });
        if (d.vary.given !== undefined && Number.isFinite(d.vary.given) && d.vary.given !== d.vary.start) {
          warnings.push({ designSpec: d.id, message: `${d.name}: ${d.vary.label} is given as ${+d.vary.given.toPrecision(6)} in ${d.vary.block}'s specification and guessed at ${+d.vary.start.toPrecision(6)}; the guess is the start, the value given is not used.` });
        }
      }
    } catch (e) {
      if (e?.code !== "BAD_INPUT") throw e;
      dsProblem = { where: "designSpecs", message: e.message };
    }
  }
  const { blocks, edges, problems } = inspectFlowsheet(fs);
  const refused = undescribed(sys, { blocks, edges });   // a method that has no model for what reaches its unit
  if (dsProblem) problems.push(dsProblem);
  const reactions = reactionsOf(sys, fs);
  const out = {};
  let needed = 0, given = 0;
  for (const b of blocks.values()) {
    const multi = b.unit.outlets.find(p => p.max > 1);
    const outletCount = multi ? Math.max((b.outs[multi.port] ?? []).length, multi.min) : undefined;
    let st = specStatus(b.type, withEnergy(b), { sys, outletCount, reactions });
    // an energy stream in counts as the block's duty: say so in its own words
    if (b.qin && b.spec && b.spec.duty_kW != null && b.spec.duty_kW !== "") {
      st = { ...st, ok: false, status: "extra", message: `${b.unit.label}: its duty comes from the energy stream ${b.qin.id}; leave out duty_kW.` };
    } else if (b.qin && st.message) st = { ...st, message: st.message.replace(/duty_kW/g, `the energy stream ${b.qin.id}`) };
    // name the block in the message: "Flash drum V1: ..."
    out[b.id] = st.message ? { ...st, message: st.message.startsWith(`${b.unit.label}:`) ? `${b.unit.label} ${b.id}:${st.message.slice(b.unit.label.length + 1)}` : `${b.unit.label} ${b.id}: ${st.message}` } : st;
    if ((out[b.id].ok || out[b.id].status === "invalid" || refused.notYet.has(b.id)) && refused.has(b.id)) out[b.id] = { ...out[b.id], ok: false, status: "invalid", message: refused.get(b.id) };
    needed += st.needed ?? 0; given += st.given ?? 0;
  }
  const bad = Object.entries(out).filter(([, st]) => !st.ok);
  const ready = !problems.length && !bad.length;
  const missing = Object.values(out).reduce((a, st) => a + (st.status === "missing" ? Math.max(1, (st.needed ?? 0) - (st.given ?? 0)) : 0), 0);
  const extra = Object.values(out).reduce((a, st) => a + (st.status === "extra" ? Math.max(1, (st.given ?? 0) - (st.needed ?? 0)) : 0), 0);
  const message = ready
    ? `Degrees of freedom: 0 (${given} specification${given === 1 ? "" : "s"} for ${needed} needed). Ready to solve.`
    : [problems.length ? `${problems.length} connection problem${problems.length === 1 ? "" : "s"}` : "",
      missing ? `${missing} specification${missing === 1 ? "" : "s"} missing` : "",
      extra ? `${extra} too many` : "",
      bad.some(([, st]) => st.status === "invalid") ? "a value to correct" : ""].filter(Boolean).join(", ") + ".";
  const dsNote = designSpecs?.length ? ` ${designSpecs.length} design specification${designSpecs.length === 1 ? "" : "s"} (${designSpecs.map(d => d.id).join(", ")}): each varies one input and fixes one target, so the count is unchanged.` : "";
  return { ready, needed, given, dof: needed - given, structure: problems, blocks: out, message: message[0].toUpperCase() + message.slice(1) + (ready ? dsNote : ""),
    ...(designSpecs ? { designSpecs } : {}), ...(warnings.length ? { warnings } : {}) };
}

/** Strongly connected components of a directed graph (Tarjan), in reverse topological order. */
function tarjan(nodes, next) {
  let index = 0;
  const idx = new Map(), low = new Map(), on = new Set(), st = [], out = [];
  const visit = v => {
    idx.set(v, index); low.set(v, index); index++; st.push(v); on.add(v);
    for (const w of next(v)) {
      if (!idx.has(w)) { visit(w); low.set(v, Math.min(low.get(v), low.get(w))); }
      else if (on.has(w)) low.set(v, Math.min(low.get(v), idx.get(w)));
    }
    if (low.get(v) === idx.get(v)) {
      const comp = [];
      let w;
      do { w = st.pop(); on.delete(w); comp.push(w); } while (w !== v);
      out.push(comp);
    }
  };
  for (const v of nodes) if (!idx.has(v)) visit(v);
  return out;
}

/** Is the graph of these nodes and edges free of cycles? (Kahn's algorithm) */
function acyclic(nodes, edges) {
  const indeg = new Map(nodes.map(n => [n, 0]));
  for (const e of edges) indeg.set(e.to, indeg.get(e.to) + 1);
  const q = nodes.filter(n => indeg.get(n) === 0);
  let seen = 0;
  while (q.length) {
    const n = q.shift(); seen++;
    for (const e of edges) if (e.from === n) { indeg.set(e.to, indeg.get(e.to) - 1); if (indeg.get(e.to) === 0) q.push(e.to); }
  }
  return seen === nodes.length;
}

/** Topological order of the nodes after removing the edges in `cut`. */
function order(nodes, edges) {
  const indeg = new Map(nodes.map(n => [n, 0]));
  for (const e of edges) indeg.set(e.to, indeg.get(e.to) + 1);
  const q = nodes.filter(n => indeg.get(n) === 0), out = [];
  while (q.length) {
    const n = q.shift(); out.push(n);
    for (const e of edges) if (e.from === n) { indeg.set(e.to, indeg.get(e.to) - 1); if (indeg.get(e.to) === 0) q.push(e.to); }
  }
  return out;
}

/** The smallest set of edges whose removal breaks every cycle of the loop. */
function chooseTears(nodes, edges) {
  // energy streams first: a duty is one number to converge, a material stream several
  edges = [...edges.filter(e => e.energy), ...edges.filter(e => !e.energy)];
  const marked = edges.filter(e => e.tear);
  if (marked.length) {
    const rest = edges.filter(e => !e.tear);
    if (!acyclic(nodes, rest)) throw fail("BAD_INPUT", `The streams marked as tear streams (${marked.map(e => e.id).join(", ")}) do not break every cycle of the loop ${nodes.join(", ")}; mark another stream or none (the solver then chooses).`);
    return marked;
  }
  const m = edges.length;
  const pick = (start, k, chosen) => {
    if (chosen.length === k) {
      const cut = new Set(chosen);
      return acyclic(nodes, edges.filter((_, i) => !cut.has(i))) ? chosen.slice() : null;
    }
    for (let i = start; i < m; i++) { chosen.push(i); const r = pick(i + 1, k, chosen); chosen.pop(); if (r) return r; }
    return null;
  };
  for (let k = 1; k <= Math.min(m, 4); k++) {
    const r = pick(0, k, []);
    if (r) return r.map(i => edges[i]);
  }
  throw fail("BAD_INPUT", `The loop ${nodes.join(", ")} needs more than four tear streams; mark the tear streams yourself.`);
}

const solvedFrom = new WeakMap();
/** The property package and the flowsheet an answer of solveFlowsheet was calculated from ({ sys, fs }), for what is calculated from the answer
 *  afterwards (src/flowsheet/heat-targets.js); null for an answer that was saved, copied or came from a worker. */
export const flowsheetOfResult = result => solvedFrom.get(result) ?? null;

/**
 * Solve a flowsheet with a property package.
 * @param {object} sys  the system (components and method) every stream uses
 * @param {object} fs   { blocks, streams, solver }
 */
export function solveFlowsheet(sys, fs, { columnStarts = null } = {}) {
  // solver.strictRanges (the maintainer, 2026-11-13; src/util/ranges.js): true refuses outside a record's range, as
  // before; false or absent (the default) continues the record with a warning, gathered in result.extrapolations
  const strict = fs?.solver?.strictRanges;
  if (strict !== undefined && typeof strict !== "boolean") throw fail("BAD_INPUT", `solver.strictRanges must be true or false (got ${JSON.stringify(strict)}).`);
  // proposal 0027: the columns restarted from their last answer ((a), solver.columnRestart), the timing of the run ((b),
  // result.timing) and its own time limit ((c), solver.timeLimit_s), shared by every solve of a design specification
  const restart = fs?.solver?.columnRestart ?? "previous";
  if (!COLUMN_RESTARTS.includes(restart)) throw fail("BAD_INPUT", `solver.columnRestart must be ${COLUMN_RESTARTS.map(v => `"${v}"`).join(" or ")} (got ${JSON.stringify(fs.solver.columnRestart)}).`);
  const limit = fs?.solver?.timeLimit_s;
  if (limit !== undefined && !(typeof limit === "number" && limit > 0 && Number.isFinite(limit))) throw fail("BAD_INPUT", `solver.timeLimit_s must be a positive number of seconds (got ${JSON.stringify(limit)}).`);
  // solver.coldColumns (decision 2026-12-02-02): the columns named start from their own start every time in this run,
  // as with "cold" but for them only; every other column follows solver.columnRestart. The workbench's Restart button
  // of one column sends it for one run; it is not a setting of the project.
  const cold = fs?.solver?.coldColumns;
  if (cold !== undefined) {
    if (!Array.isArray(cold) || !cold.every(id => typeof id === "string")) throw fail("BAD_INPUT", `solver.coldColumns must be a list of block ids (got ${JSON.stringify(cold)}).`);
    const ids = new Set((fs.blocks ?? []).map(b => b.id));
    const unknown = cold.filter(id => !ids.has(id));
    if (unknown.length) throw fail("BAD_INPUT", `solver.coldColumns names ${unknown.join(", ")}, which ${unknown.length === 1 ? "is not a block" : "are not blocks"} of the flowsheet.`);
  }
  const ctx = newRunContext(restart, limit ?? null, cold ?? []);
  // columnStarts (decision 2026-12-02-02): a rigorous column's profile from an earlier run (run.column_starts of a
  // request), used as its start in this one as its own last answer would be; one that does not fit the column now (its
  // stages, its components) is left out, and the column starts from its own start: a start, never part of the answer
  if (columnStarts != null) {
    if (typeof columnStarts !== "object" || Array.isArray(columnStarts)) throw fail("BAD_INPUT", "column_starts must be an object: a column's id to its profile.");
    const nc = sys?.names?.length ?? fs?.components?.length ?? null;
    for (const [id, start] of Object.entries(columnStarts)) {
      const b = (fs.blocks ?? []).find(x => x.id === id);
      if (!b || b.type !== "column" || restart !== "previous" || ctx.cold.has(id) || !fitsColumn(start, b.spec, nc)) continue;
      ctx.restarts.set(id, start);
    }
  }
  // design specifications (proposal 0022): an outer loop of whole solves around the sequential solver
  const ds = fs?.designSpecs;
  const withDs = ds != null && !(Array.isArray(ds) && ds.length === 0);
  const result = withTimeLimit(limit ?? null, () => withRangePolicy({ strictRanges: strict }, () => (withDs
    ? solveDesignSpecs(sys, fs, (s2, f2) => solveCore(s2, f2, ctx), inspectFlowsheet(fs), SOLVER_DEFAULTS.tolerance, ctx)
    : solveCore(sys, fs, ctx))));
  // the timing is not part of the answer (it differs from run to run): not enumerable, so that an answer compared or
  // saved is the same; a request's result carries it in run.timing (src/api/dispatcher.js)
  solvedFrom.set(result, { sys, fs });
  Object.defineProperty(result, "timing", { value: timingOf(ctx), enumerable: false, configurable: true });
  // each column's last profile in this run, to start the next run from (columnStarts); not part of the answer
  if (ctx.answers.size) Object.defineProperty(result, "columnStarts", { value: Object.fromEntries(ctx.answers), enumerable: false, configurable: true });
  return result;
}

/** solver.columnRestart (proposal 0027, (a)): "previous" starts each rigorous column from its last answer in the run,
 *  "cold" from its own start every time (the path of 0.6.2). */
export const COLUMN_RESTARTS = ["previous", "cold"];
const clockNow = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
const secs = ms => +(ms / 1000).toFixed(3);

/** What one run keeps between the solves of its design specifications: the blocks' last answers, the timing, and where
 *  the calculation is (for an OUT_OF_TIME). */
/** Whether a profile from an earlier run fits a column as it is now: one entry per stage, each with a liquid and a
 *  vapour of every component and a temperature. */
function fitsColumn(start, spec, nc) {
  const N = spec?.stages;
  if (!start || !Array.isArray(start.stages) || !Number.isInteger(N) || start.stages.length !== N) return false;
  return start.stages.every(st => st && Number.isFinite(st.T_K) && Array.isArray(st.l) && Array.isArray(st.v)
    && (nc == null || (st.l.length === nc && st.v.length === nc)) && st.l.every(Number.isFinite) && st.v.every(Number.isFinite));
}

function newRunContext(restart, limit_s, cold = []) {
  return { restart, limit_s, cold: new Set(cold), restarts: new Map(), answers: new Map(), t0: clockNow(), blocks: new Map(), loops: [], evaluations: null, where: null };
}

/** The run's timing (proposal 0027, (b)), in seconds: not part of the answer (it differs from run to run). */
export function timingOf(ctx) {
  return {
    total_s: secs(clockNow() - ctx.t0),
    blocks: Object.fromEntries([...ctx.blocks].map(([id, b]) => [id, { calls: b.calls, s: secs(b.ms) }])),
    loops: ctx.loops.map(l => ({ blocks: l.blocks, tears: l.tears, passes: l.passes.map(p => ({ iteration: p.iteration, s: secs(p.ms),
      ...(p.slowest ? { slowest: { block: p.slowest, s: secs(p.slowestMs) } } : {}), ...(p.jacobian ? { jacobian_passes: p.jacobian } : {}) })) })),
    ...(ctx.evaluations ? { designSpecs: { evaluations: ctx.evaluations.map(({ ms, ...e }) => ({ ...e, s: secs(ms) })) } } : {}),
    columnRestart: ctx.restart, ...(ctx.cold?.size ? { coldColumns: [...ctx.cold] } : {}), ...(ctx.limit_s != null ? { timeLimit_s: ctx.limit_s } : {}),
  };
}

/** The OUT_OF_TIME of a run's own time limit: where it was and where the time went (proposal 0027, (c)). */
export function outOfTime(ctx, extra = "", details = {}) {
  const t = timingOf(ctx);
  const slow = Object.entries(t.blocks).sort((a, b) => b[1].s - a[1].s).slice(0, 3);
  const w = ctx.where;
  const at = w ? ` It was calculating ${w.block}${w.loop ? ` in the loop through ${w.loop.join(", ")}, at iteration ${w.iteration}${w.residual != null ? ` (the tear streams changing by ${Number(w.residual).toExponential(2)} per iteration, tolerance ${w.tolerance})` : ""}` : ""}.` : "";
  const went = slow.length ? ` The time went to ${slow.map(([id, b]) => `${id} ${b.s} s (${b.calls} calculation${b.calls === 1 ? "" : "s"})`).join(", ")}, of ${t.total_s} s in all.` : "";
  // the flowsheet's own limit, or a shorter one of the request where it runs on the page's own thread (src/runtime/browser-worker.js)
  const limit = limitInForce() ?? ctx.limit_s, own = limit === ctx.limit_s, key = own ? "solver.timeLimit_s" : "limits.time_ms";
  return fail("OUT_OF_TIME", `The time limit of ${limit} s (${key}) passed.${at}${extra}${went} Raise ${key}, or start from values closer to the answer (the tear streams' guesses${details.best && details.best.kind !== "column_design_specifications" ? ", vary.guess" : ""}).`,
    { timing: t, ...(own ? {} : { limit_s: limit }), ...(w ? { where: { ...w } } : {}), ...details });
}

/**
 * The records a block used outside their range: those of the phase equilibrium and enthalpies at the temperatures of
 * its outlets and stages (the answer's states, not the searches that led to them: sys.extrapolations), and the others
 * it used (densities, viscosities, charts, solubility curves) as they were noted while it was calculated.
 */
const FINAL_STATE_KINDS = new Set(["vapourPressure", "liquidHeatCapacity", "idealGasHeatCapacity", "heatOfVaporization", "henry", "iapws"]);
// notes in the same list that are no record outside its range: the strict mode does not refuse them (the ion model refuses by itself)
const NOT_A_RANGE = new Set(["estimatedPair", "ionNote"]);
/** What the method for salts in water says of the liquids a block gives (src/equilibrium/ion-system.js), once each: solids that are not in it, heats without a comparison, strength, estimated pairs. */
function ionNotes(r) {
  const out = [];
  for (const got of Object.values(r.outlets ?? {})) for (const st of (Array.isArray(got) ? got : [got])) {
    if (!st?.phases?.some(p => p.aqueous)) continue;
    for (const w of st.warnings) {
      if (/(above|below) its range \(/.test(w)) continue;   // noted where the record was used
      const short = /^The heat of dilution of/.test(w) ? "Heat of dilution not compared with measured values" : /^Everything is taken as dissolved/.test(w) ? "Solids are not looked for in salt solutions" : /^Crystals of .* are not looked for/.test(w) ? "Some crystals are not looked for" : w.split(/; | \(|\. /)[0].slice(0, 120);
      out.push({ component: null, property: `Salts in water: ${w.replace(/[\d.]+/g, "#").slice(0, 60)}`, kind: "ionNote", side: "note", range: null, at: st.T_K, distance: Math.abs(st.T_K - 298.15), how: null, message: w, short });
    }
  }
  return out;
}
function blockExtrapolations(sys, r, noted) {
  const temps = new Set();
  // (an outlet written in another method than the flowsheet's is judged there: r.extrapolations)
  for (const got of Object.values(r.outlets ?? {})) for (const st of (Array.isArray(got) ? got : [got])) if (st && !st.method && Number.isFinite(st.T_K) && st.F_kmol_h > 0) temps.add(st.T_K);
  for (const q of r.method ? [] : r.state?.boundary ?? []) temps.add(q.T_after_K);   // an inlet taken into the flowsheet's method
  if (Array.isArray(r.profile) && !r.method?.boundary) for (const p of r.profile) if (Number.isFinite(p?.T_K)) temps.add(p.T_K);
  // only the components the block's outlets carry: a record of a component absent from them is not used in its
  // answer (decision 2026-11-14-06); a pair, when both are present
  const present = new Set();
  for (const got of Object.values(r.outlets ?? {})) {
    for (const st of (Array.isArray(got) ? got : [got])) (st?.flows ?? []).forEach((f, i) => { if (f > 0 && sys.names?.[i]) present.add(sys.names[i]); });
  }
  const used = n => !present.size || n.component == null || present.has(n.component)
    || (n.kind === "pairSet" || n.kind === "estimatedPair" ? n.component.split(" + ").every(c => present.has(c)) : !sys.names?.includes(n.component));
  const atStates = typeof sys.extrapolations === "function" ? [...temps].flatMap(T => sys.extrapolations(T)).filter(used) : [];
  return [...atStates, ...ionNotes(r), ...(r.extrapolations ?? []), ...noted.filter(n => !FINAL_STATE_KINDS.has(n.kind))];
}

/**
 * The warning of a flowsheet whose energy balance does not close, or null (version 0.7.1). gap: feeds + duties - products - heat of reaction, kW;
 * compared with ENERGY_TOLERANCE (or the material balance's tolerance, where larger) of the sum of all duties, the enthalpies of feeds and
 * products and the heat of reaction, each without its sign. No answer without a product, or where a stream has no enthalpy.
 */
export function energyWarning({ gap, feeds, products, duties, reactionHeat = 0, tolerance = 0 }) {
  const ends = [...feeds, ...products];
  if (!products.length || ends.some(s => s.H_kW == null)) return null;
  const scale = [...duties, ...ends.map(s => s.H_kW), reactionHeat].reduce((a, v) => a + Math.abs(v), 0), limit = Math.max(ENERGY_TOLERANCE, tolerance) * scale;
  if (!(Math.abs(gap) > limit)) return null;
  return { code: "ENERGY_BALANCE", energy_kW: gap, limit_kW: limit,
    message: `The energy balance does not close: ${+Math.abs(gap).toPrecision(3)} kW ${gap < 0 ? "missing" : "too much"} (feeds + duties - products - heat of reaction). Do not trust the heat duties of this answer. If a recycle returns a boiling liquid or a vapour at its dew point, choose direct substitution as the solver's method and compare.` };
}

function solveCore(sys, fs, ctx = newRunContext("previous", null)) {
  if (!sys || typeof sys.flash !== "function") throw fail("BAD_INPUT", "solveFlowsheet: the first argument must be a system, e.g. CHEPTA.system({ components, model }).");
  const opt = { ...SOLVER_DEFAULTS, ...(fs?.solver ?? {}) };
  if (!(Number.isInteger(opt.maxIterations) && opt.maxIterations >= 1)) throw fail("BAD_INPUT", `solver.maxIterations must be a positive whole number (got ${opt.maxIterations}).`);
  if (!(opt.tolerance > 0 && opt.tolerance < 0.1)) throw fail("BAD_INPUT", `solver.tolerance must be between 0 and 0.1 (got ${opt.tolerance}).`);
  if (opt.balanceTolerance !== undefined && !(opt.balanceTolerance > 0 && opt.balanceTolerance < 0.1)) throw fail("BAD_INPUT", `solver.balanceTolerance must be between 0 and 0.1 (got ${opt.balanceTolerance}).`);
  if (!SOLVER_METHODS.includes(opt.method)) throw fail("BAD_INPUT", `solver.method "${opt.method}" is not one of ${SOLVER_METHODS.join(", ")}.`);
  ctx.loops = [];   // the timing of the loops is that of the last solve (a design specification's: of its last evaluation)
  const status = flowsheetStatus(sys, fs);
  if (!status.ready) {
    const lines = [...status.structure.map(p => p.message), ...Object.values(status.blocks).filter(b => !b.ok).map(b => b.message)];
    throw fail("BAD_INPUT", `The flowsheet is not ready to solve: ${status.message} ${lines.join(" ")}`, { status });
  }
  const { blocks, edges, energyEdges } = checkFlowsheet(fs);
  const reactions = reactionsOf(sys, fs);
  const nodes = [...blocks.keys()];
  const values = new Map();   // stream id → stream
  const qvals = new Map();    // energy stream id → duty, kW
  const results = {};
  const outEdges = id => edges.filter(e => e.from === id);
  // the graph: material streams and the energy streams between blocks (an energy feed has no `from`)
  const graph = [...edges, ...energyEdges.filter(e => e.from)];
  const outGraph = id => graph.filter(e => e.from === id);
  for (const e of energyEdges) if (!e.from) qvals.set(e.id, e.duty_kW);

  // a block starts from its last answer in the run unless the run is "cold" or names it in solver.coldColumns
  const warm = id => ctx.restart === "previous" && !ctx.cold?.has(id);
  /** A loop that swings because the flow in an exchanger's tubes jumps between laminar and turbulent: named, with what helps. */
  const jumps = seq => {
    const near = seq.filter(id => results[id]?.sizing?.tubes?.warnings.some(w => w.code === "FLOW_TRANSITION"));
    return near.length ? `. The Reynolds number in the tubes of ${near.join(" and ")} is near 2300, where the coefficient jumps: the loop may swing between two answers. Change the number of tubes or passes there` : "";
  };
  /** Calculate one block from the streams known now, and store its outlet streams. */
  const calc = (id, iterating = false) => {
    const b = blocks.get(id);
    const inlets = {};
    for (const [port, sids] of Object.entries(b.ins)) inlets[port] = sids.map(s => values.get(s));
    const multi = b.unit.outlets.find(p => p.max > 1);
    const outletCount = multi ? (b.outs[multi.port] ?? []).length : b.unit.outlets.filter(p => !p.optional || (b.outs[p.port] ?? []).length).length;
    let r;
    let noted = [];
    // the time limit (solver.timeLimit_s): checked before every block; a block that fails once it has passed failed
    // for want of time (its own error handling may have caught the check made inside it)
    ctx.where = { ...(iterating && ctx.where?.loop ? ctx.where : {}), block: id };
    if (timeUp()) throw outOfTime(ctx);
    reportUnit(id);
    const t0 = clockNow();
    const timed = () => {
      const ms = clockNow() - t0, tb = ctx.blocks.get(id) ?? { calls: 0, ms: 0 };
      tb.calls += 1; tb.ms += ms; ctx.blocks.set(id, tb);
      if (pass && ms > pass.slowestMs) { pass.slowest = id; pass.slowestMs = ms; }
    };
    try {
      // a block's own last answer in this run (proposal 0027, (a): the rigorous column's profile)
      const got = collectExtrapolations(() => runUnit(b.type, { sys, inlets, spec: b.qin ? withEnergy(b, qvals.get(b.qin.id)) : b.spec, outletCount, reactions, iterating,
        restart: warm(id) ? ctx.restarts.get(id) ?? null : null }));
      r = got.value; noted = got.extrapolations;
      if (r.restart && warm(id)) ctx.restarts.set(id, r.restart);
      if (r.restart && !r.restart.tubes) ctx.answers.set(id, r.restart);   // an exchanger's (src/units/units.js, tubeRun) serves this run only
      timed();
    } catch (e) {
      timed();
      // (a rigorous column's search for its design specifications says how far it got: details.best; CHEPTA-Lab M9)
      if (timeUp() || e?.code === "OUT_OF_TIME") {
        const cb = e?.details?.best?.kind === "column_design_specifications" ? e.details.best : null;
        throw outOfTime(ctx, cb ? ` ${b.unit.label} ${b.id} was searching for its design specifications: ${cb.column_solves} columns tried in ${+cb.elapsed_s.toPrecision(3)} s; the closest ${cb.specifications.map(q => `${q.label} ${+q.reached.toPrecision(6)} (asked ${+q.asked.toPrecision(6)})`).join(", ")}, at ${Object.entries(cb.at).map(([k, v]) => `${k} ${+v.toPrecision(6)}`).join(", ")} (details.best).` : "", cb ? { best: { block: b.id, ...cb } } : {});
      }
      e.message = `${b.unit.label} ${b.id}: ${e.message.replace(new RegExp(`^${b.unit.label}: `), "")}${borderHint(b, inlets)}`;
      throw e;
    }
    for (const [port, sids] of Object.entries(b.outs)) {
      const got = r.outlets[port];
      const list = Array.isArray(got) ? got : [got];
      sids.forEach((sid, k) => values.set(sid, Object.freeze({ ...list[k], id: sid })));
    }
    if (b.qout) qvals.set(b.qout.id, -r.duty_kW);   // the heat this block gives up
    results[id] = { type: b.type, duty_kW: r.duty_kW, balance: r.balance, notes: r.notes, ...(r.exchange ? { exchange: r.exchange } : {}), ...(r.state ? { state: r.state } : {}), ...(r.sizing ? { sizing: r.sizing } : {}),
      ...(r.reaction ? { reaction: r.reaction } : {}),
      // Unit v2 (proposal 0015, contract 2): a block's profile, warnings and method reach the result (and the request path's qualifications)
      ...(r.profile ? { profile: r.profile } : {}), ...(r.warnings ? { warnings: r.warnings } : {}), ...(r.method ? { method: r.method } : {}) };
    // the last calculation of a block is its answer: its extrapolations replace those of earlier iterations
    blockNotes.set(id, blockExtrapolations(sys, r, noted));
  };
  /** A unit that refuses a stream's phases, where the stream has just crossed from a unit with another method: say so, and what helps. */
  const borderHint = (b, inlets) => {
    if (!["pump", "compressor", "expander", "extraction"].includes(b.type)) return "";
    for (const s of Object.values(inlets).flat()) {
      if (!(s?.F_kmol_h > 0) || s.VF == null) continue;
      let q = null;
      try { q = enterMethod(b.unit, sys, unitMethod(b.unit, sys, b.spec?.method), { in: [s] }).boundary[0]; } catch { /* its own message stands */ }
      if (!q || Math.abs(q.VF_before - q.VF_after) < 1e-9) continue;
      const from = edges.find(e => e.id === s.id)?.from;
      return ` Its inlet ${s.id} comes from ${from} in another property method: there its vapour fraction is ${+q.VF_before.toPrecision(3)}, in the method of ${b.id} ${+q.VF_after.toPrecision(3)}. Give ${b.id} the same property method as ${from}.`;
    }
    return "";
  };
  /**
   * The method (null: the flowsheet's) each stream is written in, known before the solve: that of the unit it leaves, passed on by a splitter whose
   * inlets agree. A tear stream starts in it, and its guess is meant in it, so that what a loop compares never changes its method.
   */
  const methods = new Map();
  const methodOf = (e, seen = new Set()) => {
    if (methods.has(e.id)) return methods.get(e.id);
    if (seen.has(e.id)) return undefined;
    seen.add(e.id);
    const b = blocks.get(e.from), parts = methodParts(b.spec?.method);
    let m = null;
    if (b.unit.ownMethod === null) {
      const ins = edges.filter(x => x.to === b.id).map(x => methodOf(x, seen)).filter(x => x !== undefined);
      m = passedMethod(sys, ins).method;
    } else m = parts.find(p => p.side == null || p.side === e.fromPort)?.method ?? null;
    if (m && !m.model) m = { ...m, model: sys.model };   // (an extraction may name only its sets)
    if (m && (sameMethod(sys, m, null) || (b.type === "column" && (b.spec.mode ?? "shortcut") !== "rigorous" && !["absorber", "stripper"].includes(b.spec.configuration)))) m = null;
    if (seen.size === 1) methods.set(e.id, m);
    return m;
  };
  const blockNotes = new Map();
  let pass = null;   // the timing of the loop's pass now running (proposal 0027, (b))
  /**
   * The strict range mode, as early as it can judge (CHEPTA-Lab EA-17, 2026-11-20). A block outside every recycle loop
   * is calculated once, from inlets that are already final (the blocks before it, and the loops before it, converged),
   * so its records outside their ranges are those of the answer: it is refused at once, before the loops after it are
   * solved, with the same message as at the end. A block inside a loop is judged at convergence only: its states while
   * the loop iterates are not the answer (a recycle may pass outside a record's range on its way); what the last pass
   * used outside the ranges is said when the loop stops without an answer (`strictPass`).
   */
  const strictOutside = ids => (strictRanges() ? mergeExtrapolations(ids.filter(id => blockNotes.has(id)).map(id => ({ where: id, notes: blockNotes.get(id) })))
    .filter(e => !NOT_A_RANGE.has(e.kind)) : []);
  const strictNow = id => {
    const outside = strictOutside([id]);
    if (!outside.length) return;
    throw failRange("OUT_OF_RANGE", `The strict range mode (strictRanges) refuses this answer: it uses ${outside.length === 1 ? "a record" : `${outside.length} records`} outside ${outside.length === 1 ? "its range" : "their ranges"}. ${outside.map(e => e.message).join(" ")} ${blocks.get(id).unit.label} ${id} is outside every recycle loop and is calculated once from its final inlets, so this is refused now, before the recycle loops after it are solved. Without the strict mode the flowsheet is solved and these are warnings.`,
      { strictRanges: true, extrapolations: outside, where: [{ block: id, message: outside.map(e => e.short ?? e.message).join("; ") }] });
  };
  /** A loop that stops without an answer, in the strict mode: the records its last pass used outside their ranges. */
  const strictPass = ids => {
    const outside = strictOutside(ids);
    return outside.length ? { text: ` In its last pass the loop used ${outside.length === 1 ? "a record" : `${outside.length} records`} outside ${outside.length === 1 ? "its range" : "their ranges"} (${outside.map(e => e.short ?? e.message).join("; ")}): the strict range mode (strictRanges) judges the loop's answer, not its passes, and will refuse the answer if they remain there.`,
      details: { strictRanges: true, extrapolations: outside } } : { text: "", details: {} };
  };

  /** Total flow of the feed streams calculated so far (kmol/h). */
  const feedTotal = () => nodes.filter(id => blocks.get(id).type === "feed")
    .flatMap(id => outEdges(id).map(e => values.get(e.id))).reduce((a, s) => a + (s?.F_kmol_h ?? 0), 0);
  const comps = tarjan(nodes, id => outGraph(id).map(e => e.to)).reverse();   // topological order
  const inLoop = new Set(comps.flatMap(c => { const set = new Set(c); return graph.filter(e => set.has(e.from) && set.has(e.to)).map(e => e.id); }));
  const stray = [...edges, ...energyEdges].filter(e => e.tear && !inLoop.has(e.id));
  if (stray.length) throw fail("BAD_INPUT", `${stray.map(e => e.id).join(", ")} ${stray.length > 1 ? "are" : "is"} marked as a tear stream but ${stray.length > 1 ? "are" : "is"} not part of a recycle loop.`);
  const loops = [];
  const isLoop = c => { const set = new Set(c); return graph.some(e => set.has(e.from) && set.has(e.to)); };
  for (const comp of comps) {
    const set = new Set(comp);
    const inner = graph.filter(e => set.has(e.from) && set.has(e.to));
    // (refused at once only where a recycle loop is still to be solved: without one the end of the flowsheet comes as
    // soon, and a block after it may refuse with its own, more specific reason, as before)
    if (!inner.length) { calc(comp[0]); if (comps.slice(comps.indexOf(comp) + 1).some(isLoop)) strictNow(comp[0]); continue; }
    const tears = chooseTears(comp, inner);
    const tearIds = new Set(tears.map(e => e.id));
    const seq = order(comp, inner.filter(e => !tearIds.has(e.id)));
    // start: the guess, else no flow (at the guess's or 298.15 K and the lowest known pressure); an energy stream: its
    // guessed duty, else none
    for (const e of tears) {
      const g = e.guess ?? {};
      if (e.energy) { qvals.set(e.id, Number.isFinite(Number(g.duty_kW)) ? Number(g.duty_kW) : 0); continue; }
      const m = methodOf(e), at = m ? streamSystem(sys, { method: m }) : sys;
      values.set(e.id, Object.freeze({ ...withMethod(stream(at, { flow_kmol_h: g.flow_kmol_h ?? new Array(sys.n).fill(0), T_K: g.T_K ?? 298.15, P_kPa: g.P_kPa ?? 101.325 }), m), id: e.id }));
    }
    // a tear's value: a material stream's component flows, an energy stream's duty
    const tearValue = e => (e.energy ? { duty_kW: qvals.get(e.id) } : values.get(e.id));
    // with ions the temperature of a tear is iterated with its flows: a scrubber that sends nine tenths of its liquid round warms up slowly, and the
    // acceleration did not see it (proposal 0035, step E9). Other methods keep the steps they always took
    const withT = sys.kind === "ions";
    const vec = (s, e) => (e?.energy ? [s.duty_kW] : withT ? [...s.flows, s.T_K ?? 298.15] : s.flows.slice());
    let x = tears.map(e => vec(tearValue(e), e));
    let xPrev = null, gPrev = null, it = 0, err = Infinity;
    const history = [];
    // a design specification's solve (CHEPTA-Lab's request 16): started from a solved point at nearby inputs, a slow
    // loop changes by less than the tolerance in its first pass and would stop before it has moved, giving the
    // design specification the old answer. There a pass below the tolerance counts only from the second pass on, and
    // only where the error left, estimated from the rate r of the last two passes (err r / (1 - r), the remaining
    // sum of a geometric series), is below the tolerance too
    const settled = (e, h) => {
      if (!ctx.designSpecSolve || e === 0) return true;
      if (h.length < 2) return false;
      const r = e / h[h.length - 2];
      return r < 1 && e * r / (1 - r) < opt.tolerance;
    };
    // the timing of each pass (proposal 0027, (b)), and where the loop is, for an OUT_OF_TIME
    const loopTiming = { blocks: seq.slice(), tears: tears.map(e => e.id), passes: [] };
    ctx.loops.push(loopTiming);
    let passStart = null;
    const endPass = () => { if (pass && passStart != null) pass.ms = clockNow() - passStart; };
    const safeguards = [];   // what the safeguards below did: { iteration, action, reason }
    const stop = (why, extra = {}, sp = strictPass(seq)) => fail("NO_CONVERGENCE",
      `The loop through ${seq.join(", ")} did not converge${why}.${sp.text} What usually helps: a purge or a smaller recycle fraction (a recycle with no way out keeps growing), a guess for the tear stream${tears.length > 1 ? "s" : ""} (${tears.map(e => e.id).join(", ")}) close to the answer, another tear stream, another convergence method, or more iterations.`,
      { loop: comp, tears: tears.map(e => e.id), history, ...(safeguards.length ? { safeguards } : {}), ...(negligible.passes ? { negligibleNegative: { ...negligible } } : {}), ...sp.details, ...extra });
    const sizes = x.map(v => v.length);   // material tears: n flows each; energy tears: one duty
    const isFlow = tears.flatMap((e, k) => new Array(sizes[k]).fill(!e.energy).map((v, i) => v && i < sys.n));
    const unflat = f => { let at = 0; return sizes.map(n => { const part = f.slice(at, at + n); at += n; return part; }); };
    const total = v => v.reduce((a, b) => a + b, 0);
    /** The size of each tear variable, as the convergence test measures it: the tear's total flow (a flow), or its
     *  duty (at least 1e-6 kW), the larger of two points. */
    const sizeOf = (xa, xb) => tears.flatMap((e, k) => (e.energy ? [Math.max(Math.abs(xa[k][0]), Math.abs(xb[k][0]), 1e-6)]
      : withT ? [...new Array(sys.n).fill(Math.max(total(xa[k].slice(0, sys.n)), total(xb[k].slice(0, sys.n))) || Math.max(feedTotal(), 1e-12)), Math.max(xa[k][sys.n], xb[k][sys.n])]
        : new Array(sizes[k]).fill(Math.max(total(xa[k]), total(xb[k])) || Math.max(feedTotal(), 1e-12))));
    /**
     * Broyden's "good" method on F(x) = g(x) - x over all tear flows at once: x+ = x - H F, with the
     * inverse-Jacobian update H+ = H + (dx - H df) (dx' H) / (dx' H df), H started at -I so the first
     * step is direct substitution (as scipy.optimize.broyden1, BSD; Broyden, Math. Comp. 19 (1965) 577).
     * Unlike Wegstein's per-flow slopes it learns how the tears act on each other. The change may grow
     * for a few steps (the method is not monotone; resetting H when it does was tried and made the
     * flowsheet suite slower, the Cavett problem divergent): H is reset only after a non-finite step, and replaced on a
     * stall (safeguard 4 below). Scaling the flows by each tear's total flow was tried (2026-11-14) and not kept: the
     * Cavett problem stalled at a change of 0.27.
     */
    let H = null, bPrev = null;   // inverse Jacobian of F, the last accepted point { x, F }
    const broydenUpdate = (xf, F) => {
      const m = xf.length;
      if (!H) H = Array.from({ length: m }, (_, i) => Array.from({ length: m }, (_, j) => (i === j ? -1 : 0)));
      else if (bPrev) {
        const dx = xf.map((v, i) => v - bPrev.x[i]), df = F.map((v, i) => v - bPrev.F[i]);
        const Hdf = H.map(row => row.reduce((a, h, j) => a + h * df[j], 0));
        const dxH = dx.map((_, j) => dx.reduce((a, d, i) => a + d * H[i][j], 0));
        const den = dx.reduce((a, d, i) => a + d * Hdf[i], 0);
        if (Math.abs(den) > 1e-300 && Number.isFinite(den)) {
          for (let i = 0; i < m; i++) { const c = (dx[i] - Hdf[i]) / den; for (let j = 0; j < m; j++) H[i][j] += c * dxH[j]; }
        }
      }
      return { x: xf, F };
    };
    /** Broyden's next point from an accepted point { x, F }; null when not finite. */
    const broydenFrom = pt => {
      const out = pt.x.map((v, i) => v - H[i].reduce((a, h, j) => a + h * pt.F[j], 0));
      return out.every(Number.isFinite) ? out : null;
    };
    /**
     * Safeguards (decision 2026-11-14-08; CHEPTA-Lab's closed ethyl acetate plant, request 14). An accelerated guess
     * (Broyden, Wegstein) extrapolates beyond the point that direct substitution would give, g(x), and the blocks must
     * solve the loop at that guess. A loop whose gain is close to one (a large recycle, or an inventory that leaves
     * only slowly) has a nearly singular F'(x): Broyden's steps then grow large (Lab's plant: jumps of up to 0.62 of
     * a tear's flow). What other simulators do, read 2026-11-18: COCO's COFE ("Flowsheet Options", cocosimulator.org
     * help) offers "Broyden's method; determines Jacobian at first iteration and when required", its gradients by
     * relative perturbations of the component flows, and all its Newton options "perform line search for global
     * convergence"; DWSIM (source, DWSIM.FlowsheetSolver/FlowsheetSolver.vb, commit 1abf72d) takes 0.3 of the old and
     * 0.7 of Broyden's new values, records a block's error and goes on by default. The rules here follow COFE's:
     *  1. a block that fails inside the loop stops it at once, with the block's message, the iteration, and whether
     *     the block was given an accelerated guess (the maintainer, 2026-11-18: "give early messages if the columns
     *     are not converging ... if it does not converge it means we need to look at the specs"); no retry;
     *  2. Broyden (a step reduction, in the manner of a line search): a pass whose change is more than REJECT times
     *     that of the last accepted pass is not accepted: its secant information still updates H, and the next guess
     *     is made again from the accepted pass, its extrapolation limited to a quarter of the rejected one's, down to
     *     direct substitution after MAX_RETRIES rejections in a row;
     *  3. the limit on the extrapolation (relative to each tear's flow, as the convergence test measures it) starts
     *     unlimited, so that a loop that converges without these rules takes exactly the same steps as before (the
     *     flowsheet suite does: docs/FLOWSHEET_TESTS.md), and doubles after every accepted pass that lowers the
     *     change; after a direct-substitution step (limit 0) the next accepted pass sets it to LIMIT_RESTART;
     *  4. Broyden: when the change has not halved in STALL accepted passes, H is replaced by the inverse of the
     *     Jacobian of F at the current point by forward differences (one pass per tear variable, each counted as an
     *     iteration; step FD_STEP of the tear's flow; COFE's "Jacobian ... when required"); a singular Jacobian
     *     restarts H at -I;
     *  5. a warning, not a stop: when a component's net change summed over the tear streams keeps one sign for
     *     ACC_PASSES accepted passes, above NET_SHARE of the feed and without falling below STEADY of its value at the
     *     start of the run (a loop filling toward its answer gains less each pass), the loop warns at once (progress report and
     *     `loops[].warnings`) that the products and purges, as specified, do not take what the loop receives (the
     *     maintainer, 2026-11-18); a refusal (a block that fails, too many iterations) names the components whose net
     *     change was nearly steady for REFUSE_PASSES accepted passes; no simulator read documents this, and it changes
     *     no number;
     *  6. the step to the boundary (decision 2026-12-02-03; CHEPTA-Lab's methanol plant on PR + MHV1, where a Broyden
     *     step at iteration 3 put five of the six flows of a tear stream below zero, down to -615 kmol/h of CO2, and they
     *     were set to zero without a word): an accelerated guess v (Broyden's, Wegstein's, or a shortened retry of rule 2)
     *     in which a component flow would be negative is moved back toward the pass's result g, which the blocks computed
     *     and which is never negative, as w = g + f (v - g), with one factor f for all the tear variables, so that the
     *     step keeps its direction: f is the largest value at most 1 that keeps every such flow at least (1 - TAU) of its
     *     g, f_i = TAU g_i / (g_i - v_i), the fraction-to-the-boundary rule of interior-point methods (IPOPT's option
     *     tau_min, default 0.99, coin-or.github.io/Ipopt/OPTIONS.html, read 2026-12-02; DWSIM's simultaneous adjust
     *     shortens its Newton step the same way, by ten until |step_i| <= x_i, DWSIM.FlowsheetSolver/FlowsheetSolver.vb,
     *     commit 1abf72d). A flow that g gives as zero takes zero (g's own value; no positive f keeps it non-negative)
     *     and does not shorten the step of the others; nor does a negative flow smaller than NEGLIGIBLE times the
     *     tolerance of its tear's total flow (a trace: CHEPTA-Lab's ethyl acetate plant puts 1e-13 kmol/h of acetic
     *     acid in a tear and Broyden's step takes it to -1e-9, which would shorten every step to 1e-6 of its length and
     *     lose the acceleration): it takes zero, a change of the guess far below what the convergence test sees, and
     *     the loop counts these in `negligibleNegative` (passes, largest). Each bounded step is listed in `safeguards` (action "bounded",
     *     the factor, the flows that would have been negative). Only the path changes: the loop is still converged on
     *     the change of an unmodified pass and the flowsheet's balance is checked as before. The temperature and
     *     pressure of a tear are not iterated variables (the tear takes those of the pass's result) and an energy
     *     tear's duty may be negative, so only component flows are bounded.
     * Every action is listed in the loop's `safeguards`. The numbers are this project's choices, set on a hard
     * two-tear test loop (test/flowsheet-safeguards.test.js), not a published standard.
     */
    const REJECT = 10, STALL = 8, MAX_RETRIES = 4, SHRINK = 4, FD_STEP = 1e-7, LIMIT_RESTART = 1e-3;
    const NET_SHARE = 1e-5, ACC_PASSES = 30, STEADY = 0.95, REFUSE_PASSES = 10;   // rule 5, and the refusal's naming of what accumulates
    const TAU = 0.99;         // rule 6: a bounded flow keeps at least 1 - TAU of its value in g (IPOPT's tau_min default)
    const NEGLIGIBLE = 0.1;   // rule 6: a negative flow below this times the tolerance of its tear's flow is a trace
    const negligible = { passes: 0, largest_kmol_h: 0 };   // rule 6's traces set to zero
    let good = null;          // the last accepted pass: { x, g, after, err, pt }
    let limit = Infinity;     // the largest extrapolation beyond g, relative to the tears' size
    let retries = 0;          // consecutive failed or rejected trials since the last accepted pass
    let best = Infinity, bestAt = 0;
    /** The limit after an accepted pass: doubled when the change fell; from direct substitution (0) back to LIMIT_RESTART,
     *  so that a loop sent back to direct substitution does not stay there. */
    const grown = (lim, fell) => (lim === 0 ? LIMIT_RESTART : fell ? 2 * lim : lim);
    /** The extrapolation of a guess beyond the accepted pass's result, relative to the tears' size. */
    const beyond = (xf, ok) => {
      const gf = ok.g.flat(), sz = sizeOf(ok.x, ok.g);
      return Math.max(0, ...xf.map((v, i) => Math.abs(v - gf[i]) / sz[i]));
    };
    /** Rule 6: the guess xf (flat) moved back toward gf, the flat result of the pass it extrapolates from, so that no
     *  component flow is negative; recorded in `safeguards` when it acts. */
    const tearVar = tears.flatMap((e, k) => new Array(sizes[k]).fill(0).map((_, i) => ({ tear: e.id, component: e.energy ? null : sys.ids[i] ?? null })));
    const toBoundary = (xf, gf, how) => {
      const neg = [], trace = new Set();
      const sz = sizeOf(unflat(gf), unflat(gf));
      let f = 1;
      xf.forEach((v, i) => {
        if (!isFlow[i] || !(v < 0)) return;
        if (-v <= NEGLIGIBLE * opt.tolerance * sz[i]) { trace.add(i); return; }
        neg.push(i);
        if (gf[i] > 0) f = Math.min(f, TAU * gf[i] / (gf[i] - v));
      });
      if (trace.size) {
        negligible.passes++;
        for (const i of trace) negligible.largest_kmol_h = Math.max(negligible.largest_kmol_h, -xf[i]);
      }
      if (!neg.length) return trace.size ? xf.map((v, i) => (trace.has(i) ? 0 : v)) : xf;
      const out = xf.map((v, i) => (trace.has(i) || (isFlow[i] && !(gf[i] > 0) && v < 0) ? 0 : gf[i] + f * (v - gf[i])));
      const worst = neg.slice().sort((a, b) => xf[a] - xf[b]).slice(0, 5);
      safeguards.push({ iteration: it + 1, action: "bounded", fraction: f,
        reason: `the ${how} step would make ${neg.length} component flow${neg.length > 1 ? "s" : ""} negative (${worst.map(i => `${tearVar[i].component} in ${tearVar[i].tear}: ${+xf[i].toPrecision(3)} kmol/h, the pass gave ${+gf[i].toPrecision(3)}`).join("; ")}${neg.length > worst.length ? "; ..." : ""}); the step beyond the pass's result was shortened to ${+f.toPrecision(3)} of its length`,
        negative: neg.map(i => ({ tear: tearVar[i].tear, component: tearVar[i].component, step_kmol_h: xf[i], pass_kmol_h: gf[i], bounded_kmol_h: out[i] })) });
      return out;
    };
    /** A guess limited to `lim` beyond the accepted pass's result (scaled along its direction), flows non-negative
     *  (rule 6). */
    const limited = (xf, ok, lim, how) => {
      const gf = ok.g.flat(), m = beyond(xf, ok);
      const f = m > lim ? lim / m : 1;
      return toBoundary(xf.map((v, i) => gf[i] + f * (v - gf[i])), gf, how);
    };
    /** Set the tear streams to the guess xs (per tear); `base` the streams whose T and P the material tears take. */
    const setTears = (xs, base, isG) => {
      tears.forEach((e, k) => {
        if (e.energy) { qvals.set(e.id, xs[k][0]); return; }
        const s = base[k];
        const flows = xs[k].slice(0, sys.n).map(v => Math.max(0, v));
        const F = flows.reduce((a, v) => a + v, 0);
        let next = s;
        if (!isG && F > 0) {
          // the accelerated guess may sit where the phase split does not converge (a liquid-liquid split next to a
          // plait point; CHEPTA-Lab's ethyl acetate plant, 2026-11-14): that tear then takes the computed stream, a
          // step of direct substitution, and the guess vector follows it
          const at = streamSystem(sys, s), spec = { flow_kmol_h: flows, P_kPa: s.P_kPa };
          try {
            next = stream(at, { ...spec, T_K: withT ? Math.min(473, Math.max(273.16, xs[k][sys.n])) : s.T_K });
            // a tear at its boiling or dew point: T and P do not say whether it is liquid or vapour, and its heat of evaporation would be lost or
            // made without a word (a column's distillate returned: 900 of 9,400 kW; decision 2026-12-30-01). Where the enthalpy jumps by more than
            // the guess's other composition can explain, the tear keeps the vapour fraction of the pass. (Not whenever the vapour fraction differs: a
            // gas of another composition may condense a little at its T, and moving its T stopped CHEPTA-Lab's methanol plant)
            const other = JUMP_J_MOL * Math.max(...next.z.map((v, i) => Math.abs(v - s.z[i])));
            if (s.VF != null && Math.abs(next.VF - s.VF) > 1e-9 && Math.abs(next.h_J_mol - s.h_J_mol) > other + 1e-3 && !s.phases.some(p => p.type === "solid")) {
              try { next = stream(at, { ...spec, VF: s.VF }); } catch (e2) { if (!e2?.code) throw e2; next = s; xs[k] = vec(s, e); }   // no such state: direct substitution
            }
            next = withMethod(next, s.method ?? null);
          } catch (err2) {
            if (err2?.code !== "NO_CONVERGENCE") throw err2;
            xs[k] = vec(s, e);
          }
        }
        values.set(e.id, Object.freeze({ ...next, id: e.id }));
      });
      return xs;
    };
    /** After a failed or rejected trial `tried`: the next guess `candidate` from the accepted pass, its extrapolation
     *  limited to a quarter of the trial's (direct substitution after MAX_RETRIES trials in a row). */
    const retry = (tried, candidate, action, reason) => {
      retries++;
      const m = beyond(tried, good);
      limit = retries >= MAX_RETRIES || !(m > 0) ? 0 : Math.min(limit, m / SHRINK);
      safeguards.push({ iteration: it + 1, action: limit === 0 ? `${action}; direct substitution` : action, reason, limit });
      const next = limited(candidate, good, limit, `${opt.method} retry`);
      x = setTears(unflat(next), good.after, limit === 0);
    };
    /** The Jacobian of F = g(x) - x at the accepted point x (tear streams `base`), by forward differences, one pass per
     *  tear variable; a pass that fails stops the loop (rule 1). */
    const jacobianAt = (x0, base, F0) => {
      const xf = x0.flat(), sz = sizeOf(x0, x0), m = xf.length;
      const cols = [];
      if (pass) pass.jacobian = m;
      try {
        for (let j = 0; j < m; j++) {
          const h = FD_STEP * sz[j];
          const xs = xf.slice(); xs[j] += h;
          setTears(unflat(xs), base, false);
          for (const id of seq) calc(id, true);
          const gj = tears.map(tearValue).map((st, k) => vec(st, tears[k])).flat();
          if (progressWanted()) {
            reportProgress({ kind: "flowsheet", loops: [...loops.map(l => ({ ...l, converged: true })),
              { blocks: seq.slice(), tears: tears.map(e => e.id), iterations: it + 1 + j, residual: err, tolerance: opt.tolerance, converged: false,
                maxIterations: opt.maxIterations, method: opt.method, recent: history.slice(-5), jacobian: { pass: j + 1, of: m } }] });
          }
          cols.push(gj.map((v, i) => (v - xs[i] - F0[i]) / h));
        }
      } catch (e) {
        if (!e?.code || e.code === "PHASE_SPLIT" || e.code === "OUT_OF_TIME") throw e;
        throw stop(`: at iteration ${it + 1}, while the Jacobian was computed (tear flows perturbed by ${FD_STEP} of their size), ${e.message}`, { cause: e.message });
      }
      return Array.from({ length: m }, (_, i) => cols.map(c => c[i]));
    };
    /** Rule 5: the net change of each component summed over the material tear streams, watched over the accepted
     *  passes; a steady gain or loss is warned about once, at once. */
    const warnings = [];
    const streak = new Array(sys.n).fill(0), first = new Array(sys.n).fill(0), warned = new Set();
    const netOf = (gs, xs) => sys.ids.map((_, i) => tears.reduce((a, e, k) => a + (e.energy ? 0 : gs[k][i] - xs[k][i]), 0));
    const watchNet = (gs, xs) => {
      const net = netOf(gs, xs), lim = NET_SHARE * Math.max(feedTotal(), 1e-12);
      // a run of passes with one sign, counted from where the change stopped shrinking: a loop that fills up toward its
      // answer also gains every pass, but less each time
      net.forEach((d, i) => {
        if (Math.abs(d) <= lim) { streak[i] = 0; return; }
        if (Math.sign(d) === Math.sign(streak[i]) && Math.abs(d) >= STEADY * Math.abs(first[i])) streak[i] += Math.sign(d);
        else { streak[i] = Math.sign(d); first[i] = d; }
      });
      const steady = sys.ids.map((_, i) => i).filter(i => Math.abs(streak[i]) >= ACC_PASSES && !warned.has(i));
      if (!steady.length) return;
      steady.forEach(i => warned.add(i));
      const message = `The loop through ${seq.join(", ")} has, for ${ACC_PASSES} passes in a row (to iteration ${it + 1}), ${steady.map(i => `${net[i] > 0 ? "gained" : "lost"} ${+Math.abs(net[i]).toPrecision(3)} kmol/h of ${sys.names[i]}`).join(" and ")} per pass, nearly steady (the net change summed over the tear streams ${tears.filter(e => !e.energy).map(e => e.id).join(", ")}, falling by less than ${100 * (1 - STEADY)} % in ${ACC_PASSES} passes). A steady gain or loss means the products and purges, as specified, do not take what the loop receives: check the specifications (a product given by its flow, a feed in excess of what reacts, a component with no way out). A loop that only fills very slowly looks the same; the iteration goes on.`;
      warnings.push({ iteration: it + 1, components: steady.map(i => sys.ids[i]), netChange_kmol_h: Object.fromEntries(steady.map(i => [sys.ids[i], net[i]])), message });
      if (progressWanted()) {
        reportProgress({ kind: "flowsheet", warning: message, loops: [...loops.map(l => ({ ...l, converged: true })),
          { blocks: seq.slice(), tears: tears.map(e => e.id), iterations: it + 1, residual: err, tolerance: opt.tolerance, converged: false,
            maxIterations: opt.maxIterations, method: opt.method, recent: history.slice(-5), warnings: warnings.slice() }] });
      }
    };
    /** For a refusal: the net change of each component in the last accepted pass, named where it was above NET_SHARE of
     *  the feed and nearly steady for at least REFUSE_PASSES accepted passes (mid-run every loop still changes; only a
     *  steady change points to the specifications); `details` has every component's. */
    const netReport = () => {
      const net = good ? netOf(good.g, good.x) : null;
      const big = net ? net.map((d, i) => [i, d]).filter(([i, d]) => Math.abs(d) > NET_SHARE * Math.max(feedTotal(), 1e-12) && Math.abs(streak[i]) >= REFUSE_PASSES) : [];
      const text = big.length ? `. In the last accepted pass the tear streams together ${big.map(([i, d]) => `${d > 0 ? "gained" : "lost"} ${+Math.abs(d).toPrecision(3)} kmol/h of ${sys.names[i]} (nearly steady for ${Math.abs(streak[i])} accepted passes in a row)`).join(", ")}: material that keeps accumulating or draining means the products and purges, as specified, do not take what the loop receives (a product given by its flow, a feed in excess of what reacts, a component with no way out); look at the specifications first` : "";
      return { text, details: { ...(net ? { netChange_kmol_h: Object.fromEntries(sys.ids.map((id, i) => [id, net[i]])) } : {}), ...(warnings.length ? { warnings } : {}) } };
    };
    for (; it < opt.maxIterations; it++) {
      endPass();
      pass = { iteration: it + 1, ms: 0, slowest: null, slowestMs: 0 }; passStart = clockNow();
      loopTiming.passes.push(pass);
      ctx.where = { loop: seq.slice(), iteration: it + 1, residual: Number.isFinite(err) ? err : null, tolerance: opt.tolerance };
      const before = tears.map(tearValue);
      try { for (const id of seq) calc(id, true); } catch (e) {
        if (e?.code === "OUT_OF_TIME") throw e;
        if (it === 0) {
          // the first pass is a plain calculation: its error is the block's own, but its inlets are those of
          // the start values of the tear streams (no flow, unless guessed), not of the converged loop
          if (!tears.every(t => t.guess)) {
            e.message += ` (This happened in the first pass through the loop ${seq.join(", ")}, with the tear stream${tears.length > 1 ? "s" : ""} ${tears.map(t => t.id).join(", ")} at ${tears.length > 1 ? "their" : "its"} start value${tears.length > 1 ? "s" : ""}: no flow unless a guess is given. A guess close to the answer may avoid this state.)`;
          }
          throw e;
        }
        // a state the property method cannot handle (two liquids with an equation of state) is not a
        // convergence problem: keep its code, with the loop as context
        if (e && e.code === "PHASE_SPLIT") {
          e.message = `In the loop through ${seq.join(", ")}, at iteration ${it + 1}: ${e.message}`;
          throw e;
        }
        // rule 1: a block that fails stops the loop at once; say whether it was given an accelerated guess
        const ext = good ? beyond(x.flat(), good) : 0;
        const how = ext > 0 ? ` (on an accelerated guess, ${opt.method}, ${+(100 * ext).toPrecision(2)} % of the tear flows beyond the last pass's result; the last pass changed the tears by ${good.err.toExponential(2)}. Check the specifications and the start values of the loop first; direct substitution, which never extrapolates, shows whether the guess was the cause)` : "";
        const nr = netReport();
        throw stop(`: at iteration ${it + 1}, ${e.message}${how}${nr.text}`, { cause: e.message, ...nr.details });
      }
      const after = tears.map(tearValue);
      const g = after.map((s, k) => vec(s, tears[k]));
      // the change of the tear streams: flows relative to the total flow, T relative to T; a duty relative to itself
      // (at least 1e-6 kW, so that a duty near zero does not count as a large change)
      err = Math.max(...after.map((s, k) => {
        if (tears[k].energy) return Math.abs(s.duty_kW - before[k].duty_kW) / Math.max(Math.abs(s.duty_kW), Math.abs(before[k].duty_kW), 1e-6);
        const Fs = Math.max(s.F_kmol_h, before[k].F_kmol_h);
        const dF = Fs > 0 ? Math.max(...s.flows.map((v, i) => Math.abs(v - before[k].flows[i]))) / Fs : 0;
        const dT = s.T_K != null && before[k].T_K != null && Fs > 0 ? Math.abs(s.T_K - before[k].T_K) / s.T_K : 0;
        return Math.max(dF, dT);
      }));
      history.push(err);
      // where the loops are, for a run stopped by its time limit (src/util/progress.js; CHEPTA-Lab EA-14)
      if (progressWanted()) {
        reportProgress({ kind: "flowsheet", loops: [...loops.map(l => ({ ...l, converged: true })),
          { blocks: seq.slice(), tears: tears.map(e => e.id), iterations: it + 1, residual: err, tolerance: opt.tolerance, converged: false,
            maxIterations: opt.maxIterations, method: opt.method, recent: history.slice(-5), ...(safeguards.length ? { safeguards: safeguards.slice(-3) } : {}),
            ...(strictRanges() ? { strictOutside: strictOutside(seq).map(e => e.short ?? e.message) } : {}) }] });
      }
      // a loop without a way out for some component accumulates it: its flows grow without bound, and a
      // method that extrapolates (Broyden) can reach flows so large that the relative change looks converged
      const Ffeed = feedTotal();
      const big = after.find((s, k) => !tears[k].energy && !(s.F_kmol_h <= GROWTH_LIMIT * Math.max(Ffeed, 1e-12)));
      if (big) {
        // which way the material goes in this pass, summed over the tear streams (decision 2026-11-18-02, question 4): a
        // loop that drains can also be pushed to ever larger recycles by an extrapolating method
        const net = netOf(after.map(s => s.flows), before.map(s => s.flows)).reduce((a, v) => a + v, 0);
        const way = net < 0
          ? `the loop drains: in this pass the tear streams together lost ${+(-net).toPrecision(3)} kmol/h, so its products take more than its feeds and reactions supply (a product or outlet given by its flow above what is fed or formed has no steady state); check the specifications first`
          : "material accumulates in the loop";
        throw stop(`: the recycle grows without bound (tear stream ${tears[after.indexOf(big)].id} carries more than ${GROWTH_LIMIT.toExponential(0)} times the feed): ${way}`, { netChangePass_kmol_h: net });
      }
      if (err < opt.tolerance && settled(err, history)) { it++; break; }
      const xf = x.flat(), F = g.flat().map((v, i) => v - xf[i]);
      if (opt.method === "broyden") {
        const pt = broydenUpdate(xf, F);
        // safeguard 2: a pass much worse than the accepted one is not accepted (its secant information is kept)
        if (good && err > REJECT * good.err && beyond(xf, good) > 0 && retries < MAX_RETRIES) {
          const from = broydenFrom(good.pt);
          retry(xf, from ?? good.g.flat(), "rejected", `the change grew from ${good.err.toExponential(2)} to ${err.toExponential(2)}`);
          continue;
        }
        limit = grown(limit, good && err < good.err);
        retries = 0;
        good = { x, g, after, err, pt };
        bPrev = pt;
        watchNet(g, x);
        // safeguard 4: on a stall, H from a finite-difference Jacobian here (or -I)
        if (err < best / 2) { best = err; bestAt = it; }
        else if (it - bestAt >= STALL) {
          const why = `the change has not halved in ${STALL} iterations (best ${best.toExponential(2)})`;
          H = null; bPrev = null; best = err; bestAt = it;
          bPrev = broydenUpdate(xf, F);
          good.pt = bPrev;
          const J = it + xf.length < opt.maxIterations ? jacobianAt(x, before, F) : null;
          let action = "restart";
          if (J) {
            it += xf.length; bestAt = it;
            const Hj = inverse(J);
            if (Hj) { H = Hj; action = `Jacobian (${xf.length} passes)`; }
          }
          safeguards.push({ iteration: it + 1, action, reason: why });
        }
        let next = broydenFrom(bPrev);
        if (!next) { H = null; bPrev = null; next = g.flat(); }
        const xs = limit === Infinity ? toBoundary(next, g.flat(), "Broyden") : limited(next, good, limit, "Broyden");
        xPrev = x; gPrev = g;
        x = setTears(unflat(xs), after, xs.every((v, i) => v === good.g.flat()[i]));
        continue;
      }
      // direct substitution and Wegstein: next tear values; direct substitution for two steps, then bounded Wegstein
      good = { x, g, after, err };
      watchNet(g, x);
      let xNew = g;
      if (opt.method === "wegstein" && it >= 2 && xPrev) {
        xNew = g.map((gk, k) => gk.map((gi, i) => {
          const dx = x[k][i] - xPrev[k][i];
          const s = dx !== 0 ? (gi - gPrev[k][i]) / dx : 0;
          let q = s !== 1 ? s / (s - 1) : opt.accelMin;
          q = Math.min(opt.accelMax, Math.max(opt.accelMin, q));
          return q * x[k][i] + (1 - q) * gi;
        }));
      }
      // rule 6 for Wegstein: its per-flow extrapolation (q < 0) can make a flow negative too
      if (xNew !== g) xNew = unflat(toBoundary(xNew.flat(), g.flat(), "Wegstein"));
      xPrev = x; gPrev = g;
      x = setTears(xNew, after, xNew === g);
    }
    endPass(); pass = null;
    if (!(err < opt.tolerance)) {
      // the net change of each component in the last accepted pass (decision 2026-11-14-08: Lab's plant gained 0.24
      // kmol/h of ethanol and lost 0.42 of ester per pass for 200 passes)
      const nr = netReport();
      throw stop(` in ${opt.maxIterations} iterations: the tear stream${tears.length > 1 ? "s" : ""} still change${tears.length > 1 ? "" : "s"} by ${err.toExponential(2)} (relative) per iteration; the tolerance is ${opt.tolerance}${nr.text}${jumps(seq)}`, nr.details);
    }
    // a splitter by flow whose inlet was short of the asked flow is allowed while the loop iterates, not in its answer
    const short = seq.filter(id => results[id]?.state?.limited);
    if (short.length) {
      const id = short[0], st = results[id].state, asked = st.asked.filter(v => v !== "rest").reduce((a, v) => a + v, 0);
      throw fail("BAD_INPUT", `${blocks.get(id).unit.label} ${id}: in the converged loop through ${seq.join(", ")} its outlets asked take ${+asked.toPrecision(6)} ${st.by}, more than its inlet's ${+st.inlet.toPrecision(6)} ${st.by}; lower the asked flow or give fractions.`,
        { block: id, asked, available: st.inlet, unit: st.by, loop: comp });
    }
    // an exchanger whose fluid boils in the tubes without a coefficient of the person's own is let pass on the way, not in the answer
    const boils = seq.find(id => results[id]?.state?.passing);
    if (boils) throw fail("NOT_AVAILABLE", `${blocks.get(boils).unit.label} ${boils}: ${results[boils].state.passing}`, { block: boils, reason: "TWO_PHASE_TUBE_SIDE", loop: comp });
    loops.push({ blocks: seq, tears: tears.map(e => e.id), iterations: it, residual: err, tolerance: opt.tolerance, ...(safeguards.length ? { safeguards } : {}), ...(negligible.passes ? { negligibleNegative: { ...negligible } } : {}), ...(warnings.length ? { warnings } : {}) });
  }

  // overall balances: feeds in, products out
  const feeds = nodes.filter(id => blocks.get(id).type === "feed").flatMap(id => outEdges(id).map(e => values.get(e.id)));
  const products = nodes.filter(id => blocks.get(id).type === "product").flatMap(id => (blocks.get(id).ins.in ?? []).map(s => values.get(s)));
  const sum = list => list.reduce((acc, s) => acc.map((v, i) => v + s.flows[i]), new Array(sys.n).fill(0));
  // what the reactors generate (kmol/h per component) and the heat of their reactions (kW)
  const reactive = Object.values(results).filter(r => r.reaction);
  const gen = reactive.reduce((acc, r) => acc.map((v, i) => v + r.reaction.generation[i]), new Array(sys.n).fill(0));
  // salts written with other salts where they crystallise (src/units/units.js, exchanged): the same atoms, no heat of its own
  for (const r of Object.values(results)) if (r.exchange) r.exchange.forEach((v, i) => { gen[i] += v; });
  const fin = sum(feeds).map((v, i) => v + gen[i]), fout = sum(products);
  // the whole flowsheet must balance: a converged loop that does not is not converged (fail loudly)
  const Fin = sum(feeds).reduce((a, v) => a + v, 0);
  const off = sys.ids.map((id, i) => [id, fin[i] - fout[i]]).filter(([, d]) => !(Math.abs(d) <= balanceTol(opt.tolerance) * Math.max(Fin, 1e-12)));
  if (off.length && products.length) {
    throw fail("NO_CONVERGENCE", `The flowsheet does not balance: ${off.map(([id, d]) => `${sys.names[sys.ids.indexOf(id)]} ${d > 0 ? "in" : "out"} exceeds ${d > 0 ? "out" : "in"} by ${Math.abs(d).toPrecision(3)} kmol/h`).join(", ")}. A recycle without a way out for a component, or a loop that has not really converged; a purge or another convergence method usually helps.`, { balance: Object.fromEntries(off) });
  }
  // the plant's balance on its own tolerance (decision 2026-11-18-02), not loosened with the recycle tolerance
  const balTol = opt.balanceTolerance ?? BALANCE_TOLERANCE;
  const balLimit = balTol * Fin;
  const unbalanced = products.length ? sys.ids.map((id, i) => [id, fin[i] - fout[i]]).filter(([, d]) => !(Math.abs(d) <= balLimit)) : [];
  const balanceWarnings = [];
  if (unbalanced.length) {
    const what = unbalanced.map(([id, d]) => `${sys.names[sys.ids.indexOf(id)]} ${d > 0 ? "in" : "out"} exceeds ${d > 0 ? "out" : "in"} by ${+Math.abs(d).toPrecision(3)} kmol/h`).join(", ");
    const tol = loops.length ? ` The recycle tolerance (${opt.tolerance}) let the loop${loops.length > 1 ? "s" : ""} stop there: a loop that drains or accumulates changes little per pass when its recycle is large.` : "";
    const message = `The flowsheet does not balance within ${balTol} of its feed (${+balLimit.toPrecision(3)} kmol/h): ${what} (feeds + reactions - products). Check the specifications first: a product or outlet given by its flow above what the feeds and reactions supply, or a feed in excess of what reacts with no way out, makes a loop that drains or accumulates and has no steady state.${tol} With the specifications right, a tighter solver.tolerance closes the balance.`;
    const details = { balance: Object.fromEntries(unbalanced), balanceTolerance: balTol, limit_kmol_h: balLimit, feed_kmol_h: Fin };
    if (strictRanges()) throw fail("NO_CONVERGENCE", `${message} The strict mode (strictRanges) refuses this answer; without it the flowsheet is solved and this is a warning.`, { ...details, strictRanges: true });
    balanceWarnings.push({ code: "BALANCE", components: unbalanced.map(([id]) => id), ...details, message: `${message} This answer is not a steady state of the plant.` });
  }
  const duties = Object.values(results).reduce((a, r) => a + (r.duty_kW ?? 0), 0);
  const H = list => list.reduce((a, s) => a + (s.H_kW ?? 0), 0);
  const reactionHeat = reactive.reduce((a, r) => a + r.reaction.heat_kW, 0), energyGap = H(feeds) + duties - H(products) - reactionHeat;
  const energyOff = energyWarning({ gap: energyGap, feeds, products, duties: Object.values(results).map(r => r.duty_kW ?? 0), reactionHeat, tolerance: balTol });
  if (energyOff && !balanceWarnings.length) balanceWarnings.push(energyOff);   // a plant whose material does not balance has that warning: its energy follows
  // energy streams: the ones given (an energy feed into a block, or a block's heat into another), then one per block with
  // a duty and no energy stream (heater, drum, separator; a pump's power), in kW (+ into the block, - out of it)
  const energy = Object.fromEntries([
    ...energyEdges.map(e => [e.id, { id: e.id, block: e.to, from: e.from, to: e.to, kind: "heat", duty_kW: results[e.to]?.duty_kW ?? qvals.get(e.id) ?? 0,
      internal: !!e.from, ...(e.label ? { label: e.label } : {}) }]),
    ...[...blocks.values()].filter(b => b.unit.duty && !b.qin && !b.qout)
      .map(b => [energyName(b), { id: energyName(b), block: b.id, kind: b.unit.energy, duty_kW: results[b.id]?.duty_kW ?? 0 }]),
  ]);
  // every record used outside its range, once per component, property and side, at the farthest distance reached,
  // with the blocks where it was (the maintainer, 2026-11-13; src/util/ranges.js)
  const extrapolations = mergeExtrapolations([...blockNotes].map(([where, notes]) => ({ where, notes })));
  // the strict range mode refuses an answer that would carry an extrapolation (decision 2026-11-14-06, CHEPTA-Lab EA-10).
  // The notes are those of the answer's states: the searches that led to it may pass outside a record's range in
  // either mode. A pair with no stored set is decided when the system is built (refused in the strict mode unless
  // thermo.missingPairs says otherwise), so an estimated pair here was asked for and is not refused again.
  const strict = strictRanges();
  const outside = strict ? extrapolations.filter(e => !NOT_A_RANGE.has(e.kind)) : [];
  if (outside.length) {
    throw failRange("OUT_OF_RANGE", `The strict range mode (strictRanges) refuses this answer: it uses ${outside.length === 1 ? "a record" : `${outside.length} records`} outside ${outside.length === 1 ? "its range" : "their ranges"}. ${outside.map(e => e.message).join(" ")} Without the strict mode the flowsheet is solved and these are warnings.`,
      { strictRanges: true, extrapolations: outside, where: [...new Set(outside.flatMap(e => e.where ?? []))].map(block => ({ block, message: outside.filter(e => e.where?.includes(block)).map(e => e.short ?? e.message).join("; ") })) });
  }
  return {
    components: sys.ids.slice(),
    // the range policy this answer was calculated with (decision 2026-11-14-06): "strict" refuses outside a record's
    // range, "lenient" (the default) continues the record with a warning (extrapolations)
    rangeMode: strict ? "strict" : "lenient",
    extrapolations,
    streams: Object.fromEntries(edges.map(e => [e.id, values.get(e.id)])),
    energy,
    blocks: results,
    order: comps.map(c => (c.length === 1 && !edges.some(e => e.from === c[0] && e.to === c[0]) ? c[0] : c)),
    loops,
    balance: {
      material_kmol_h: Object.fromEntries(sys.ids.map((id, i) => [id, fin[i] - fout[i]])),
      // each component's imbalance is checked against balanceTolerance times the fresh feed (decision 2026-11-18-02)
      balanceTolerance: balTol, limit_kmol_h: balLimit, ...(balanceWarnings.length ? { warnings: balanceWarnings } : {}),
      energy_kW: H(feeds) + duties - H(products) - reactive.reduce((a, r) => a + r.reaction.heat_kW, 0),
      ...(reactive.length || gen.some(v => v !== 0) ? { generation_kmol_h: Object.fromEntries(sys.ids.map((id, i) => [id, gen[i]])),
        reaction_kW: reactive.reduce((a, r) => a + r.reaction.heat_kW, 0) } : {}),
    },
  };
}

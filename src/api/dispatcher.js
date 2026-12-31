/**
 * The request path (proposal 0015, section 9, contract 6; roadmap G1; proposal 0011, step 1): one dispatcher,
 * run(request) → result, over the existing functions, for the workbench, chat pages, the command line and the MCP
 * server alike. No second simulator: every capability calls the functions of the layers below.
 *
 *   run({ capability: "solve_flowsheet", input: { project }, limits: { time_ms: 60000 } })
 *   → { chepta_result: 1, capability, outcome, value?, error?, checks?, qualifications?, reproduction, run }
 *
 * A request is plain JSON: component ids or names, the property method, the parameter sets and the user's data, from
 * which a capability builds the property package (flowsheetSystem), as the project files do; runUnit, which takes a
 * live system, is not called with a request's objects directly.
 *
 * outcome:
 *   "ok"              the calculation or the lookup was done (value)
 *   "invalid_input"   the request is wrong, or outside what can be calculated (BAD_INPUT, OUT_OF_RANGE: a physically
 *                     impossible state, or outside a record's range with options.strictRanges); error.where
 *                     names the fields or blocks
 *   "missing_data"    a property or parameter is not in the data (MISSING_DATA): supply it (My data), do not guess it
 *   "unsupported"     the capability, mode or state is not built yet, or the method cannot represent the state
 *                     (NOT_AVAILABLE, PHASE_SPLIT; a capability listed with status "unsupported")
 *   "not_converged"   a solver did not converge (NO_CONVERGENCE); this says nothing about whether the state exists
 *   "cancelled"       the run was cancelled before its result was accepted
 *   "out_of_time"     the run exceeded limits.time_ms (given by the worker of milestone M1; src/runtime/envelope.js)
 *   "error"           a bug in CHEPTA (an error without a code): please report it
 *
 * checks: the residuals by group (material, energy, the tear streams' change) and the tolerances. qualifications: the
 * method, each pair's parameter set and tier, the pairs without parameters, the notes and warnings of the blocks.
 * reproduction: (the command line adds engine_commit and engine_local_changes; the library has no git and leaves them out) the library version, the methods and parameter sets, and the hashes of the input, the records used
 * (databank) and the user's data (src/api/hash.js). A converged result is not a result validated against data.
 */
import pkg from "../../package.json" with { type: "json" };
import { isCheptaError, fail } from "../util/errors.js";
import { collectExtrapolations, withRangePolicy } from "../util/ranges.js";
import { hash64 } from "./hash.js";
import { checkSchema } from "./schema.js";
import { newRun, endRun, requestLimits } from "../runtime/envelope.js";
import { findComponent, componentRecord } from "../thermo/components.js";
import { componentSources } from "../thermo/library.js";
import { checkUserData } from "../thermo/user-data.js";
import { solutionPH, titrationCurve } from "../equilibrium/ph.js";
import { flashSolution } from "../equilibrium/solution-flash.js";
import { saltCrystallisation } from "../equilibrium/salt-solubility.js";
import ionData from "../data/ions.json" with { type: "json" };
import pitzerData from "../data/pitzer.json" with { type: "json" };
import enrtlData from "../data/enrtl.json" with { type: "json" };
import crystalData from "../data/salt-crystals.json" with { type: "json" };
import solutionData from "../data/solution-properties.json" with { type: "json" };
import strongData from "../data/strong-solutions.json" with { type: "json" };
import { flowsheetRun, flowsheetDocStatus, flowsheetSystem, normalizeFlowsheet } from "../flowsheet/document.js";
import { stream } from "../stream/stream.js";
import { tubeSide } from "../units/tube-side.js";
import { exchangerArea, exchangerApproach, exchangerRating } from "../units/heat-exchange.js";
import { problemTable, utilityTargets } from "../flowsheet/heat-targets.js";
import { evaluateNetwork } from "../flowsheet/heat-network.js";
import { checkHeatSettings } from "../flowsheet/heat-settings.js";
import { checkProject, readProject } from "../ui/project.js";
import { sizeDrum, sizeDecanter, flashBlockResult } from "../sizing/sizing.js";
import { blockSystem, methodParts } from "../units/own-method.js";
import { unitType } from "../units/units.js";
import { costFlowsheet } from "../cost/cost.js";
import { costSummary } from "../cost/report.js";
import { heatUtilities, pricedLevels, usualLevels } from "../cost/heat-utilities.js";
import { mergeOperating } from "../cost/operating-settings.js";
import { energyPrices } from "../cost/energy-prices.js";
import { BESIDE_ANSWERS } from "../cost/beside.js";
import { SETTINGS as COST_SETTINGS } from "../cost/section.js";

export const RESULT_FORMAT = 1;
export const OUTCOMES = Object.freeze(["ok", "invalid_input", "missing_data", "unsupported", "not_converged", "cancelled", "out_of_time", "error"]);
const OUTCOME_OF = { BAD_INPUT: "invalid_input", OUT_OF_RANGE: "invalid_input", MISSING_DATA: "missing_data",
  NOT_AVAILABLE: "unsupported", PHASE_SPLIT: "unsupported", NO_CONVERGENCE: "not_converged", OUT_OF_TIME: "out_of_time" };

const CAPS = new Map();

/**
 * Register a capability: { name, summary, status: "available" | "unsupported", readOnly, input (schema), planned
 * (for an unsupported one: where it is planned), run(input) → { value, checks?, qualifications?, reproduction? } }.
 */
export function registerCapability(def, { replace = false } = {}) {
  if (!def || !/^[a-z][a-z_]*$/.test(def.name ?? "")) throw new Error("Internal: a capability needs a name in snake_case.");
  if (CAPS.has(def.name) && !replace) throw new Error(`Internal: the capability "${def.name}" is registered already.`);
  if (!["available", "unsupported"].includes(def.status)) throw new Error(`Internal: capability ${def.name}: status must be "available" or "unsupported".`);
  if (def.status === "available" && typeof def.run !== "function") throw new Error(`Internal: capability ${def.name} has no run function.`);
  CAPS.set(def.name, Object.freeze({ readOnly: true, ...def }));
}

/** The capabilities, as an agent or a page reads them: name, summary, status, readOnly, input schema, planned. */
export const capabilities = () => [...CAPS.values()].map(c => ({ name: c.name, summary: c.summary, status: c.status, readOnly: c.readOnly,
  input: c.input, ...(c.planned ? { planned: c.planned } : {}) }));

/** Run a request; never throws (a bug in CHEPTA is the outcome "error"). */
export function run(request) {
  const reproduction = { library: pkg.version };
  let theRun = null, capability = request?.capability ?? null;
  const finish = (status, body) => {
    const runRec0 = theRun ? endRun(theRun, status) : null;
    // a flowsheet's timing per block, loop pass and design-specification evaluation (proposal 0027, (b)): how the run
    // went, not part of the answer, so in the run record
    // and each rigorous column's last profile (decision 2026-12-02-02), to give back as input.column_starts next time
    const runRec = runRec0 && (body.timing || body.columnStarts) ? { ...runRec0, ...(body.timing ? { timing: body.timing } : {}),
      ...(body.columnStarts ? { column_starts: body.columnStarts } : {}) } : runRec0;
    const outcome = runRec?.status === "cancelled" ? "cancelled" : body.outcome;
    return { chepta_result: RESULT_FORMAT, capability, outcome, ...(outcome === "cancelled" ? {} : body.rest),
      reproduction: { ...reproduction, ...(body.reproduction ?? {}) }, ...(runRec ? { run: runRec } : {}) };
  };
  try {
    if (!request || typeof request !== "object" || Array.isArray(request)) throw fail("BAD_INPUT", "A request is an object such as { \"capability\": \"solve_flowsheet\", \"input\": { ... } }.");
    const bad = Object.keys(request).filter(k => !["capability", "input", "limits", "options"].includes(k));
    if (bad.length) throw fail("BAD_INPUT", `request: unknown key ${bad.map(k => `"${k}"`).join(", ")}. Known: capability, input, limits, options.`, { where: bad.map(k => ({ field: `request.${k}` })) });
    // options.strictRanges (the maintainer, 2026-11-13; src/util/ranges.js): true refuses outside a record's range, as
    // before; false or absent (the default) continues the record with a warning
    const options = request.options ?? {};
    const badOpt = typeof options !== "object" || Array.isArray(options) ? ["(not an object)"] : Object.keys(options).filter(k => k !== "strictRanges");
    if (badOpt.length) throw fail("BAD_INPUT", `request.options: unknown ${badOpt.join(", ")}. Known: strictRanges (true or false).`, { where: [{ field: "request.options" }] });
    if (options.strictRanges !== undefined && typeof options.strictRanges !== "boolean") throw fail("BAD_INPUT", "request.options.strictRanges must be true or false.", { where: [{ field: "request.options.strictRanges" }] });
    const cap = CAPS.get(capability);
    if (!cap) throw fail("BAD_INPUT", `No capability "${capability}". Known: ${[...CAPS.keys()].join(", ")}.`, { where: [{ field: "request.capability" }] });
    const input = request.input ?? {};
    // (a flowsheet's column_starts change where its columns start, not the answer: not in the hash)
    const { column_starts: _starts, ...hashed } = input && typeof input === "object" ? input : {};
    reproduction.input_hash = hash64({ capability, input: input && typeof input === "object" && !Array.isArray(input) ? hashed : input });
    theRun = newRun(reproduction.input_hash, requestLimits(request));
    if (cap.status === "unsupported") {
      return finish("failed", { outcome: "unsupported", rest: { error: { code: "NOT_AVAILABLE", message: `${cap.summary}: not available yet${cap.planned ? ` (${cap.planned})` : ""}.`, where: [] } } });
    }
    checkSchema(cap.input, input);
    const r = withRangePolicy({ strictRanges: options.strictRanges ?? false }, () => cap.run(input));
    return finish("done", { outcome: "ok", reproduction: r.reproduction, ...(r.timing ? { timing: r.timing } : {}), ...(r.columnStarts ? { columnStarts: r.columnStarts } : {}),
      rest: { value: r.value, ...(r.checks ? { checks: r.checks } : {}), ...(r.qualifications ? { qualifications: r.qualifications } : {}) } });
  } catch (e) {
    if (!isCheptaError(e)) {
      return finish("failed", { outcome: "error", rest: { error: { code: null, message: `CHEPTA failed with an internal error: ${e?.message ?? e}. Please report it with the request.`, where: [] } } });
    }
    return finish("failed", { outcome: OUTCOME_OF[e.code] ?? "error", ...(e.details?.timing ? { timing: e.details.timing } : {}), rest: { error: { code: e.code, message: e.message, where: whereOf(e), ...(e.details !== undefined ? { details: e.details } : {}) } } });
  }
}

/** The fields or blocks an error concerns: given by the schema check, or read from a flowsheet's status. */
function whereOf(e) {
  if (Array.isArray(e.details?.where)) return e.details.where;
  const st = e.details?.status;
  if (st) {
    return [...(st.structure ?? []).map(p => ({ ...(p.where ? { block: p.where } : {}), message: p.message })),
      ...Object.entries(st.blocks ?? {}).filter(([, b]) => !b.ok).map(([id, b]) => ({ block: id, message: b.message }))];
  }
  const m = /flowsheet\.(\w+)\[(\d+)\](?: \(([^)]+)\))?/.exec(e.message);
  if (m) return [{ field: `flowsheet.${m[1]}[${m[2]}]`, ...(m[3] ? { block: m[3] } : {}) }];
  return [];
}

// ---------------------------------------------------------------------------------------
// The capabilities of milestone M0: lookups, project checks and the flowsheet

const USER_DATA = { type: ["object", "null"], description: "the user's own data (proposal 0012), as in a project's user_data" };
const FLOWSHEET_INPUT = {
  type: "object", additionalProperties: false,
  properties: {
    project: { type: "object", description: "a CHEPTA project file (fugacity_project, flowsheet, user_data)" },
    flowsheet: { type: "object", description: "a flowsheet document (components, thermo, blocks, streams; src/flowsheet/document.js). Every block except a splitter and a product may have spec.method, a property method of its own with the keys of thermo, e.g. { model: \"PR\" } (an hx also { hot, cold }); its streams cross with their enthalpy kept, and its temperatures are meant in it (qualifications.block_methods). A feed block: flow_kmol_h or flow_kg_h and the state as two of T_K, P_kPa, VF (T and P, P and VF, T and VF) or P_kPa with one of H_kW (total enthalpy flow, kW, as a stream reports it), h_J_mol (per mole), S_kW_K (total entropy flow, kW/K) or s_J_molK (per mole): a P-H or P-S flash (a project file in format 13); any other pair, more than one energy value, or T_K or VF with one is refused. Optional reactions: [{ id, name, stoichiometry: { component: coefficient }, phase: \"vapour\" | \"liquid\" | \"aqueous\" (in water, with a method for ions: also ions such as \"OH-\"; only slow reactions, never a neutralisation), rate, equilibrium, heatOfReaction, source }], used by the reactors. Optional designSpecs (proposal 0022): [{ id, vary: { block, key, component (a feed's flow of one component; without it the feed's total flow, its composition kept) or index (a splitter's outlet, from 0), min, max (required), guess }, target: { stream or block, quantity, component, value, ratio_of }, tolerance }]: the solver varies the input within its bounds until the target is met, recycles converged at every step. vary: feed flow_kmol_h, flow_kg_h, T_K, P_kPa; splitter fractions, flow_kmol_h, flow_kg_h (index); heater T_K, duty_kW; flash T_K, P_kPa, duty_kW; column: a number its specification gives and its mode uses (rigorous: reflux_ratio, boilup_ratio, distillate_kmol_h, bottoms_kmol_h, condenser_duty_kW, reboiler_duty_kW, condenser_T_K, vapour_distillate_kmol_h, vapour_share, side_draws with index; shortcut: reflux_ratio, reflux_over_minimum, the key recoveries; absorber/stripper: stage_duties_kW with index). target quantity of a stream: flow_kmol_h, flow_kg_h, component_flow_kmol_h, component_flow_kg_h, mole_fraction, mass_fraction, T_K, VF, pH; of a block: duty_kW; ratio_of { stream or block, quantity, component } makes the value a ratio. tolerance: relative to the value (absolute for fractions, VF and pH); default 1e-6 (pH 0.001), or 100 times solver.tolerance where that is looser; a tolerance you give is used, with a warning when it is tighter than 100 times solver.tolerance. One specification: bracket and Brent's method; several: Broyden's method with bounds; limits solver.designSpecIterations (a number, or { bracket: 8, solve: 50 }). A target out of reach is refused (not_converged, reason \"unreachable\") with the nearest value reached and its value at both bounds; checks.design_specs lists each as asked and as reached, and value.designSpecs the varied values (also written into value.blocks[id].spec). solver.columnRestart: \"previous\" (the default) starts each rigorous column from its last answer in the next recycle pass and design-specification solve, \"cold\" from its own start every time; solver.coldColumns: a list of column block ids started from their own start every time in this run, the others as solver.columnRestart says (the workbench's Restart button of one column); solver.timeLimit_s: a time limit of the solve itself, ended with out_of_time naming the block, the loop's iteration and, in a design specification, the solve, the varied value, the bracket and the best point (error.details.best); run.timing gives the time per block, recycle pass and design-specification solve (proposal 0027); an exchanger given by dTmin_K gets a first guess of its duty that the search checks (decision 2026-12-01-01; blocks[id].sizing.approach.predictor says which path gave the duty)." },
    user_data: USER_DATA,
  },
};

/** The flowsheet document and user's data of a request: exactly one of project and flowsheet. */
function flowsheetOf(input) {
  if ((input.project == null) === (input.flowsheet == null)) throw fail("BAD_INPUT", "Give either input.project or input.flowsheet (one of them).", { where: [{ field: "input.project" }, { field: "input.flowsheet" }] });
  if (input.project != null) {
    const doc = readProject(input.project);
    if (doc.flowsheet == null) throw fail("BAD_INPUT", "The project has no flowsheet.", { where: [{ field: "input.project.flowsheet" }] });
    return { flowsheet: doc.flowsheet, userData: checkUserData(input.user_data ?? doc.user_data ?? null) };
  }
  return { flowsheet: input.flowsheet, userData: checkUserData(input.user_data ?? null) };
}

/** The method and parameter sets of a system, and the hashes of the records it uses and of the user's data. */
function systemReproduction(sys, userData) {
  const info = sys.info ?? {};
  const fluid = sys.fluid ?? sys;
  return {
    method: { model: fluid.model ?? info.model ?? null, vapour: fluid.vapour ?? null, ...(info.mixing ? { mixing: info.mixing, name: info.method } : {}) },
    parameter_sets: (info.pairs ?? []).map(p => ({ pair: p.pair, set: p.set ?? null, tier: p.tier ?? null })),
    databank_hash: hash64({ components: sys.ids.map(id => componentRecord(id, userData)), pairs: info.pairs ?? [] }),
    user_data_hash: userData ? hash64(userData) : null,
  };
}

registerCapability({
  name: "capabilities", summary: "List what CHEPTA can calculate through this interface", status: "available",
  input: { type: "object", additionalProperties: false, properties: {} },
  run: () => ({ value: capabilities() }),
});

registerCapability({
  name: "find_component", summary: "Find a component by name, alias, formula or CAS number", status: "available",
  input: { type: "object", additionalProperties: false, required: ["query"],
    properties: { query: { type: "string", minLength: 1 }, user_data: USER_DATA } },
  run: ({ query, user_data }) => {
    const ud = checkUserData(user_data ?? null);
    const id = findComponent(query, ud);
    const r = componentRecord(id, ud);
    return { value: { id, name: r.name, formula: r.formula ?? null, cas: r.cas ?? null } };
  },
});

registerCapability({
  name: "component_info", summary: "A component's constants and property records, with their tiers and sources", status: "available",
  input: { type: "object", additionalProperties: false, required: ["component"],
    properties: { component: { type: "string", minLength: 1 }, user_data: USER_DATA } },
  run: ({ component, user_data }) => {
    const ud = checkUserData(user_data ?? null);
    const id = findComponent(component, ud);
    const r = componentRecord(id, ud);
    const properties = Object.entries(r.properties ?? {}).map(([key, p]) => (p?.available === false
      ? { key, available: false, ...(p.searched ? { searched: p.searched } : {}) }
      : { key, tier: p?.tier ?? null, Tmin_K: p?.Tmin_K ?? null, Tmax_K: p?.Tmax_K ?? null, source: p?.source ?? null }));
    let sources = [];
    try { sources = componentSources(id); } catch { /* a user's component: its sources are in its own record */ }
    return { value: { id, name: r.name, formula: r.formula ?? null, cas: r.cas ?? null, class: r.class ?? "volatile",
      MW: r.MW ?? null, Tc_K: r.Tc_K ?? null, Pc_Pa: r.Pc_Pa ?? null, omega: r.omega ?? null, Tb_K: r.Tb_K ?? null,
      ...(r.critical ? { critical: r.critical } : {}), ...(r.vapourPressure_missing ? { vapourPressure_missing: r.vapourPressure_missing } : {}),
      properties, sources }, reproduction: { databank_hash: hash64(r), user_data_hash: ud ? hash64(ud) : null } };
  },
});

// Ions at equilibrium (proposal 0035, step E3): the pH of a solution and a titration curve
const ION_MODEL = { type: "string", enum: ["PITZER", "ENRTL"], description: "the ion model: \"PITZER\" (the default; the more accurate one for salts to medium strength) or \"ENRTL\" (electrolyte NRTL, for strong acid and caustic)" };
const AQUEOUS = {
  T_K: { type: "number", description: "temperature in K; 298.15 unless given" },
  model: ION_MODEL,
  without: { type: "array", items: { type: "string" }, description: "dissociations to switch off, by id (\"sulfate-2\", \"carbonate-1\" ...); the answer says so" },
};
const AMOUNTS = "mol per kg of the water put in, by name: salts, acids and bases (NaOH, KH2PO4, \"acetic acid\"), dissolved gases (CO2, NH3, SO2) or ions with the charge last (HCO3-, SO4-2)";
let ionHash = null, flashHash = null;
const aqueous = r => ({ value: r, qualifications: { tiers: r.tiers, estimated_pairs: r.estimated_pairs, pairs_without_numbers: r.pairs_without_numbers, warnings: r.warnings },
  reproduction: { method: { model: r.model }, databank_hash: (ionHash ??= hash64({ ions: ionData, pitzer: pitzerData, enrtl: enrtlData, crystals: crystalData })) } });

registerCapability({
  name: "solution_ph", summary: "The pH of a solution of salts, acids, bases and dissolved gases in water, and the ions that are really there", status: "available",
  input: { type: "object", additionalProperties: false, required: ["molality"],
    properties: { molality: { type: "object", description: AMOUNTS }, ...AQUEOUS } },
  run: input => aqueous(solutionPH(input)),
});

registerCapability({
  name: "flash_solution", summary: "Boiling point, vapour pressure or flash of a solution of salts, acids, bases and dissolved gases in water, with its pH, its ions, its density, viscosity and heat conductivity, and the crystals that fall out; strong acid or caustic: with model \"ENRTL\" (to 38 % HCl, 70 % HNO3, 73 % H2SO4, 53 % NaOH and KOH); above, and with \"PITZER\", its heat, density and viscosity only", status: "available",
  input: { type: "object", additionalProperties: false, required: ["molality"], properties: { molality: { type: "object", description: AMOUNTS.replace(/ or ions with.*$/, "") },
    T_K: { type: "number", description: "temperature, K" }, P_kPa: { type: "number", description: "pressure, kPa" }, VF: { type: "number", description: "vapour fraction, 0 to 1, in moles; 0 is the boiling point" },
    H_J_mol: { type: "number", description: "enthalpy, J per mol of everything" }, S_J_molK: { type: "number", description: "entropy, J/(mol K)" }, model: ION_MODEL } },
  run: input => {
    const { value: r, extrapolations } = collectExtrapolations(() => flashSolution(input));
    return { value: r, qualifications: { tiers: r.liquid?.tiers ?? [], estimated_pairs: r.liquid?.estimated_pairs ?? [], pairs_without_numbers: r.liquid?.pairs_without_numbers ?? [], extrapolations, warnings: r.warnings },
      reproduction: { method: { model: r.model }, databank_hash: r.liquid?.heat_only ? hash64({ ions: ionData, pitzer: pitzerData, enrtl: enrtlData, strong: strongData, solution: solutionData }) : (flashHash ??= hash64({ ions: ionData, pitzer: pitzerData, enrtl: enrtlData, crystals: crystalData, solution: solutionData })) } };
  },
});

registerCapability({
  name: "salt_crystals", summary: "When a salt crystallises from water: its solubility with temperature, the temperature of the first crystals of a solution, which crystals (with or without water in them) and how much", status: "available",
  input: { type: "object", additionalProperties: false, required: ["molality"], properties: { molality: { type: "object", description: `${AMOUNTS.replace(/ or ions with.*$/, "")}. One salt alone: its solubility is given at every temperature, whatever its amount` },
    T_from_K: { type: "number", description: "first temperature, K; 373.15 unless given" }, T_to_K: { type: "number", description: "last temperature, K; 273.15 unless given" }, steps: { type: "integer", description: "number of steps between them, 1 to 200; 10 unless given" }, model: ION_MODEL } },
  run: input => {
    const { value: r, extrapolations } = collectExtrapolations(() => saltCrystallisation(input));
    return { value: r, qualifications: { extrapolations, warnings: r.warnings }, reproduction: { method: { model: r.model }, databank_hash: (ionHash ??= hash64({ ions: ionData, pitzer: pitzerData, enrtl: enrtlData, crystals: crystalData })) } };
  },
});

registerCapability({
  name: "titration_curve", summary: "The pH of a solution while an acid or a base is added in steps, with the equivalence points that show", status: "available",
  input: { type: "object", additionalProperties: false, required: ["solution", "add", "to"],
    properties: { solution: { type: "object", description: `the solution at the start, ${AMOUNTS}` }, add: { type: "string", minLength: 1, description: "what is added, for example NaOH or HCl" },
      to: { type: "number", description: "the largest amount added, mol per kg of the water at the start" }, steps: { type: "integer", description: "number of steps, 1 to 1000; 20 unless given" },
      strength_mol_kg: { type: ["number", "null"], description: "strength of the added solution, mol per kg of its water; without it the pure substance is added" }, ...AQUEOUS } },
  run: input => aqueous(titrationCurve(input)),
});

registerCapability({
  name: "check_project", summary: "Check a project file without opening it: every problem, and the flowsheet's status", status: "available",
  input: { type: "object", additionalProperties: false, required: ["project"], properties: { project: { type: ["object", "string"] } } },
  run: ({ project }) => ({ value: checkProject(project) }),
});

registerCapability({
  name: "flowsheet_status", summary: "A flowsheet's structure and degrees of freedom, block by block (no calculation)", status: "available",
  input: FLOWSHEET_INPUT,
  run: input => {
    const { flowsheet, userData } = flowsheetOf(input);
    return { value: flowsheetDocStatus(flowsheet, userData) };
  },
});

/**
 * What a single-block request (solve_column, solve_membrane, ...) keeps of its flowsheet's range notes: the records used
 * outside their range, with the blocks where (src/util/ranges.js), and the range mode the answer was calculated in
 * (decision 2026-11-14-06; CHEPTA-Lab's B2 question: solve_column dropped them).
 */
const rangeNotes = v => ({ rangeMode: v.rangeMode, extrapolations: v.extrapolations ?? [] });

/** The parameter set of each pair in a unit's own property method (each side of an exchanger): { pairs, missing_pairs }, for the qualifications. */
function ownPairs(sys, flowsheet, id) {
  const b = (flowsheet.blocks ?? []).find(x => x.id === id), parts = methodParts(b?.spec?.method);
  const of = port => { const info = blockSystem(unitType(b.type), sys, b.spec, port).info ?? {};
    return { pairs: (info.pairs ?? []).map(p => ({ pair: p.pair, set: p.set ?? null, tier: p.tier ?? null })), missing_pairs: info.missingPairs ?? [] }; };
  if (!b || b.type === "extraction" || !parts.length) return {};
  return parts.some(p => p.side) ? { sides: Object.fromEntries(parts.map(p => [p.side, of(p.side)])) } : of(null);
}

/** A solved flowsheet as a request's result: the value, the checks, the qualifications and the reproduction. */
function solvedFlowsheet(flowsheet, userData, options = {}) {
  normalizeFlowsheet(flowsheet, userData);
  const { sys, result } = flowsheetRun(flowsheet, userData, options);
  const blocks = Object.fromEntries(Object.entries(result.blocks).map(([id, b]) => [id, { material: b.balance?.material ?? null, energy_kW: b.balance?.energy_kW ?? null }]));
  const material = Object.values(result.balance.material_kmol_h).reduce((a, v) => Math.max(a, Math.abs(v)), 0);
  const notes = Object.entries(result.blocks).flatMap(([id, b]) => (b.notes ?? []).map(n => ({ block: id, note: n })));
  const warnings = [...Object.entries(result.blocks).flatMap(([id, b]) => (b.warnings ?? []).map(w => ({ block: id, ...w }))),
    // a design specification's tolerance tighter than 100 times the recycle tolerance (the maintainer, 2026-11-14)
    ...(result.designSpecs ?? []).flatMap(d => (d.warnings ?? []).map(message => ({ block: d.varied.block, designSpec: d.id, message }))),
    // the plant out of balance beyond solver.balanceTolerance of its feed, in the lenient mode (decision 2026-11-18-02)
    ...(result.balance.warnings ?? []).map(w => ({ block: null, code: w.code, components: w.components, message: w.message }))];
  const info = sys.info ?? {};
  return {
    value: result,
    ...(result.timing ? { timing: result.timing } : {}),
    ...(result.columnStarts ? { columnStarts: result.columnStarts } : {}),
    checks: {
      material_kmol_h: material, energy_kW: result.balance.energy_kW, blocks,
      // the limit each component's imbalance is held to: balance_tolerance times the fresh feed (decision 2026-11-18-02)
      balance_tolerance: result.balance.balanceTolerance, balance_limit_kmol_h: result.balance.limit_kmol_h,
      loops: result.loops.map(l => ({ tears: l.tears, iterations: l.iterations, residual: l.residual ?? null, tolerance: l.tolerance ?? null })),
      // the design specifications (proposal 0022): each target as asked and as reached, its tolerance, the varied value and the solves
      ...(result.designSpecs?.length ? { design_specs: result.designSpecs.map(d => ({ id: d.id, asked: d.target.asked, reached: d.target.reached, residual: d.target.residual,
        tolerance: d.target.tolerance, tolerance_default: d.target.tolerance_default, absolute: d.target.absolute, met: d.met, varied: d.varied, method: d.method, solves: d.solves })) } : {}),
      // the rigorous columns: their residuals by group, the tolerances and the iterations (contract 3)
      ...(Object.values(result.blocks).some(b => b.state?.residuals) ? { columns: Object.fromEntries(Object.entries(result.blocks).filter(([, b]) => b.state?.residuals)
        .map(([id, b]) => [id, { residuals: b.state.residuals, tolerances: b.state.tolerances, iterations: b.state.iterations, converged: b.state.converged,
          // the design specifications (milestone M4): each with the value asked, the value reached and their difference
          ...(b.state.design_specifications ? { specifications: b.state.design_specifications, adjusted: b.state.adjusted } : {}) }])) } : {}),
    },
    qualifications: {
      pairs: (info.pairs ?? []).map(p => ({ pair: p.pair, set: p.set ?? null, tier: p.tier ?? null, ...(p.quality_warning ? { quality_warning: p.quality_warning } : {}) })),
      missing_pairs: info.missingPairs ?? [],
      // pairs with no stored set: estimated from Modified UNIFAC 2.0, or ideal where it has no groups (decision 2026-11-13-05)
      ...(info.estimatedPairs?.length ? { estimated_pairs: info.estimatedPairs.map(e => ({ pair: e.pair, ideal: e.ideal, message: e.warning,
        ...(e.estimate ? { method: e.estimate.method, params: e.estimate.params, T_K: e.estimate.T_K, rms_ln_gamma: e.estimate.rms_ln_gamma } : {}) })) } : {}),
      notes, warnings,
      // per block and pair with two liquids: measured, predicted-unvalidated or predicted-contradicted (proposal 0019)
      ...(Object.values(result.blocks).some(b => b.state?.two_liquids) ? { two_liquids: Object.entries(result.blocks)
        .flatMap(([id, b]) => (b.state?.two_liquids ?? []).map(t => ({ block: id, ...t }))) } : {}),
      // blocks with their own property method (a column, milestone M2b), and the P-H boundary's temperature changes
      ...(Object.values(result.blocks).some(b => b.method) ? { block_methods: Object.fromEntries(Object.entries(result.blocks).filter(([, b]) => b.method)
        .map(([id, b]) => [id, { ...b.method, ...ownPairs(sys, flowsheet, id), ...(b.state?.boundary ? { boundary_streams: b.state.boundary } : {}) }])) } : {}),
    },
    reproduction: { ...systemReproduction(sys, userData),
      ...(Object.values(result.blocks).some(b => b.method) ? { block_methods: Object.fromEntries(Object.entries(result.blocks).filter(([, b]) => b.method)
        .map(([id, b]) => { const one = m => ({ model: m.model, vapour: m.vapour ?? null, ...(m.mixing ? { mixing: m.mixing } : {}), sets: m.sets ?? null, prefer: m.prefer ?? null });
          const parts = methodParts(b.method); return [id, parts.some(p => p.side) ? Object.fromEntries(parts.map(p => [p.side, one(p.method)])) : one(b.method)]; })) } : {}) },
  };
}

registerCapability({
  name: "solve_flowsheet", summary: "Solve a flowsheet: every stream, block, duty and balance", status: "available",
  input: { ...FLOWSHEET_INPUT, properties: { ...FLOWSHEET_INPUT.properties,
    column_starts: { type: "object", description: "optional: rigorous columns' profiles from an earlier solve (its run.column_starts), by block id, each used as that column's start (as its last answer in a recycle); one that does not fit the column now (another number of stages or of components) is left out and the column starts from its own start. A start only: the answer is the same within the tolerances. Not in the reproduction hash." } } },
  run: input => {
    const { flowsheet, userData } = flowsheetOf(input);
    return solvedFlowsheet(flowsheet, userData, input.column_starts != null ? { columnStarts: input.column_starts } : {});
  },
});

/** The utilities of the site for the two heat requests (proposal 0031, step A4). */
const UTILITY_INPUT = {
  utilities: { type: ["array", "string"], description: "the utilities of the site: the least amount of each, the cheapest that is hot or cold enough first, and what they cost in a year (value.utilities). \"usual\": a list to start from, steam of 20, 150 and 400 psig, a fired heater, cooling water, chilled water and brine. Or a list: { id: \"LP steam\", utility: \"steam\", P_kPa: 239 (or T_K), price }, { id, utility: \"cooling water\", \"chilled water\" or \"brine\", T_in_K, T_out_K (or without: those of the cost estimate) }, \"hot water\" or \"own fluid\" (hot oil) with both temperatures, \"fuel\" (a fired heater) or \"electricity\" (hot enough for everything), and { utility: \"steam\", made: true, P_kPa }: steam that the plant's own surplus heat raises. price: { price, per, currency }, or { from: \"fuel\" or \"electricity\", gives: kW from 1 kW of it }; without one that of operating. Without the list the one saved in the flowsheet (heatIntegration.utilities), else one kind of heating and one of cooling; \"none\": not the saved one" },
  operating: { type: "object", description: "prices for the utilities, with the fields utilities (electricity, fuel, steam, \"cooling water\", ...), hours_per_year and fired_heater_efficiency of cost_flowsheet's operating; they go before those saved in the project. CHEPTA has no default price: ask the user" },
  operating_prices: { type: "object", description: "private prices of the user, as in cost_flowsheet; they stay in this request" },
};
/** What the user set for the utilities, or null: { utilities, operating, operating_prices, assumptions }. */
function utilitiesOf(input, flowsheet = null) {
  const cost = input.project != null ? input.project.cost ?? null : null, assumptions = cost?.assumptions ?? {};
  if (typeof input.utilities === "string" && !["usual", "none"].includes(input.utilities)) throw fail("BAD_INPUT", `Utilities: utilities is a list, "usual" or "none" (got ${JSON.stringify(input.utilities)}).`, { where: [{ field: "input.utilities" }] });
  const list = input.utilities === "none" ? null : input.utilities === "usual" ? usualLevels(assumptions) : input.utilities ?? checkHeatSettings(flowsheet?.heatIntegration)?.utilities;
  if (!list?.length) {
    const extra = ["operating", "operating_prices"].find(k => input[k] != null);
    if (extra) throw fail("BAD_INPUT", `Utilities: ${extra} holds prices for the utilities, and there is no list of utilities: give utilities, for example "usual".`, { where: [{ field: `input.${extra}` }] });
    return null;
  }
  const o = { utilities: list, operating: mergeOperating(cost?.operating, input.operating), operating_prices: input.operating_prices ?? null, assumptions };
  return { ...o, levels: pricedLevels(list, o) };   // a wrong price is refused before the flowsheet is solved
}
/** Targets given with an answer, or streams by hand, at the smallest difference that the design uses. */
const targetsFor = (t, dT) => (t.grand && t.dTmin_K === dT ? t : { ...(({ side: _s, ...x }) => x)(problemTable(t.streams.filter(s => s.included !== false), { dTmin_K: dT })), streams: t.streams, ...(t.blocks ? { blocks: t.blocks } : {}) });
/** The answer with its utilities. */
const withUtilities = (t, set, design = null) => { const { levels, operating, operating_prices } = set; return heatUtilities(t, { levels, operating, operating_prices, ...(design ? { design } : {}) }); };

// The least heating and cooling (proposal 0031; docs/models/heat-exchangers.md): the flowsheet solved, then its pinch analysis (src/flowsheet/heat-targets.js).
registerCapability({
  name: "heat_targets", summary: "The least heating and cooling a flowsheet needs (pinch analysis), beside what it uses now: the pinch, the curves, and the heaters, coolers and exchangers that stand on the wrong side of it", status: "available",
  input: { ...FLOWSHEET_INPUT, properties: { ...FLOWSHEET_INPUT.properties,
    dTmin_K: { type: "number", description: "the smallest temperature difference between a stream that gives heat and one that takes it, K; without it the setting saved in the flowsheet (heatIntegration), else 10" },
    exclude: { type: "array", items: { type: "string", minLength: 1 }, description: "ids of blocks to leave out, or one stream of a block such as \"T1:condenser\"; without it the list saved in the flowsheet (heatIntegration)" },
    include: { type: "array", items: { type: "string", minLength: 1 }, description: "ids of blocks to take in that are left out by default: a reactor at one temperature (its duty holds the heat of reaction), or a duty below 0.1 % of the total; without it the list saved in the flowsheet (heatIntegration)" },
    ...UTILITY_INPUT } },
  run: input => {
    const { flowsheet, userData } = flowsheetOf(input), site = utilitiesOf(input, flowsheet), { value, checks, qualifications, reproduction, timing, columnStarts } = solvedFlowsheet(flowsheet, userData);
    const t = utilityTargets(value, Object.fromEntries(["dTmin_K", "exclude", "include"].filter(k => input[k] !== undefined).map(k => [k, input[k]]))), saved = checkHeatSettings(flowsheet.heatIntegration)?.network;
    let design = null;
    // a design saved on the Energy page: what it gives, in short
    if (saved) {
      const d = design = evaluateNetwork(t, saved, { on_problem: "unplaced", levels: site?.levels ?? null }), n = v => +v.toPrecision(4), k = d.units.exchangers, out = d.unplaced.length;
      t.saved_design = { exchangers: k, ...d.remaining, unplaced: d.unplaced };
      t.notes.push(`A design of ${k} exchanger${k === 1 ? "" : "s"} is saved in the project: with it ${n(d.remaining.hot_utility_kW)} kW of heating and ${n(d.remaining.cold_utility_kW)} kW of cooling are left${out ? `; ${out} more cannot work any more` : ""}. heat_network shows it.`);
    }
    if (site) t.utilities = withUtilities(t, site, design);
    return { value: t,
      checks, qualifications, reproduction, timing, columnStarts };
  },
});

// A design of exchangers between the streams of a flowsheet (proposal 0031, step A5; src/flowsheet/heat-network.js). Trying a second design does not need a
// second solution of the flowsheet: the targets of an earlier answer can be given in place of the project.
registerCapability({
  name: "heat_network", summary: "Try a design of heat exchangers between the hot and cold streams of a flowsheet: duty, temperatures and closest approach of each, what is still to be heated and cooled beside today and the least possible, and where heat could still be reused", status: "available",
  input: { ...FLOWSHEET_INPUT, properties: { ...FLOWSHEET_INPUT.properties,
    targets: { type: "object", description: "in place of project or flowsheet: the value of an earlier heat_targets answer, so that the flowsheet is not solved again; or { dTmin_K, streams: [{ id, kind: \"hot\" or \"cold\", T_supply_K, T_target_K, duty_kW or CP_kW_K }] } with streams of your own" },
    dTmin_K: { type: "number", description: "the smallest temperature difference, K; without it that of the design, else the setting saved in the flowsheet (heatIntegration), else 10" },
    exclude: { type: "array", items: { type: "string", minLength: 1 }, description: "as in heat_targets; only with project or flowsheet" },
    include: { type: "array", items: { type: "string", minLength: 1 }, description: "as in heat_targets; only with project or flowsheet" },
    network: { type: ["object", "string"], description: "the design; without it the one saved in the flowsheet (heatIntegration.network, drawn on the Energy page), else the exchangers that the flowsheet has today, a start that also lists the streams; \"today\" asks for these although a design is saved. { exchangers: [{ id: \"X1\", hot: \"T1:condenser\", cold: \"E1:cold\", duty_kW: 390, hot_after: null, cold_after: null }], splits }. Give one of duty_kW, T_hot_out_K, T_cold_out_K. hot, cold: stream ids of heat_targets. hot_after, cold_after: the exchanger that the stream leaves just before (null or left out: the first on it); every stream is followed from its own inlet, so a cold one from its cold end. A cooler is { id, hot, utility: \"cold\", hot_after }, a heater { id, cold, utility: \"hot\", cold_after }; without a duty it takes the rest of its stream. What no exchanger covers is listed as still to heat or cool. U (W/(m2 K), or { service } as in an exchanger's sizing) gives the area. level: the id of the utility that a heater or cooler takes; without it the first that fits. A split: { id: \"S1\", stream, branches: [0.6, 0.4], after }, then hot_after \"S1.1\" is the start of its first branch and \"S1\" the place after the branches are together again" },
    on_problem: { type: "string", enum: ["refuse", "unplaced"], description: "\"refuse\" (default): the first exchanger that cannot work is an error that names it, often with the largest duty that would work; \"unplaced\": it is taken out with what stands after it, listed in value.unplaced, and the rest is calculated; this is the default for the design saved in the flowsheet" },
    ...UTILITY_INPUT } },
  run: input => {
    const { on_problem, targets, dTmin_K } = input, today = input.network === "today", options = on_problem ? { on_problem } : {};
    if (typeof input.network === "string" && !today) throw fail("BAD_INPUT", `Heat network: network is a design, or "today" (got ${JSON.stringify(input.network)}).`, { where: [{ field: "input.network" }] });
    let network = today ? undefined : input.network;
    if (dTmin_K != null && network?.dTmin_K != null && network.dTmin_K !== dTmin_K) throw fail("BAD_INPUT", `Heat network: the smallest temperature difference is given twice, ${dTmin_K} K and ${network.dTmin_K} K in the design.`, { where: [{ field: "input.dTmin_K" }] });
    if (targets != null) {
      const other = ["project", "flowsheet", "user_data", "exclude", "include"].find(k => input[k] != null);
      if (other) throw fail("BAD_INPUT", `Heat network: targets stand in place of the flowsheet: leave ${other} out.`, { where: [{ field: `input.${other}` }] });
      const site = utilitiesOf(input), t = dTmin_K != null ? { ...targets, dTmin_K } : targets, d = evaluateNetwork(t, network, { ...options, levels: site?.levels ?? null });
      if (site) d.utilities = withUtilities(targetsFor(t, d.dTmin_K), site, d);
      return { value: d };
    }
    const { flowsheet, userData } = flowsheetOf(input), saved = network == null && !today ? checkHeatSettings(flowsheet.heatIntegration)?.network : null, site = utilitiesOf(input, flowsheet);
    if (saved) { network = saved; options.on_problem ??= "unplaced"; }
    const { value, checks, qualifications, reproduction, timing, columnStarts } = solvedFlowsheet(flowsheet, userData), dT = dTmin_K ?? network?.dTmin_K;
    const t = utilityTargets(value, { ...(dT != null ? { dTmin_K: dT } : {}), ...Object.fromEntries(["exclude", "include"].filter(k => input[k] !== undefined).map(k => [k, input[k]])) }), d = evaluateNetwork(t, network, { ...options, levels: site?.levels ?? null });
    if (site) d.utilities = withUtilities(targetsFor(t, d.dTmin_K), site, d);
    // what was counted, and how, is said with the design as with the targets
    return { value: { ...d, notes: [...(saved ? ["The design saved in the project was used."] : []), ...d.notes, ...t.notes], warnings: [...d.warnings, ...t.warnings] }, checks, qualifications, reproduction, timing, columnStarts };
  },
});

// The cost estimate (proposal 0032; docs/models/cost.md): the flowsheet solved, its machines sized and priced (src/cost/cost.js). The user's own
// price file is read, used and dropped: the answer names no row of it, and nothing is stored.
registerCapability({
  name: "cost_flowsheet", summary: "Estimate what the machines of a flowsheet cost: every machine with its size, price, range and label, the total, the installed plant, and what is missing; with \"operating\" also the cost of running it and the cost per kg of product", status: "available",
  input: { ...FLOWSHEET_INPUT, properties: { ...FLOWSHEET_INPUT.properties,
    form: { type: "string", enum: ["full", "summary"], description: "\"summary\": total, range, labels, what is missing and the five largest machines, also as text; \"full\" (default): every machine with its assumptions" },
    phase: { type: "string", enum: ["solids", "mixed", "fluids"], description: "what the plant handles, only for the check with one factor for the whole plant; default fluids" },
    reactors: { type: "string", enum: ["usual", "as drawn"], description: "methanol reactors far from the usual size: count reactors of the usual size (default) or those of the flowsheet; the other total stands beside" },
    material: { type: "string", enum: ["carbon steel", "stainless", "alloy"], description: "the plant's material; without it CHEPTA proposes one for each machine and marks it: ask the user" },
    exchanger_material: { type: "string", enum: ["carbon steel", "stainless", "carbon steel, stainless tubes", "alloy"], description: "the material of heat exchangers, when it differs" },
    assumptions: { type: "object", description: "plant-wide assumptions by name, e.g. { \"steam_levels_K\": [398, 448], \"pressure_margin_bar\": 1.7 }; docs/models/machines.md" },
    machines: { type: "object", description: "changes to single machines by id, e.g. { \"T1-reboiler\": { \"material\": \"stainless\" }, \"R1\": { \"assume\": { \"residence_s\": 600 } }, \"MB1\": { \"own_price\": { \"price\": 90000, \"currency\": \"EUR\", \"year\": 2024 } } }; fields: kind, size, pressure_bar (above atmosphere), vacuum, material, number, spare, own_price, assume, leave_out, phase, built_on_site, own_includes" },
    beside: { type: "object", additionalProperties: { type: "string", enum: [...BESIDE_ANSWERS] }, description: "the user's answers on what stands beside the process, e.g. { \"storage\": \"left out\", \"cooling_tower\": \"bought\" }; parts: boiler, cooling_tower, waste_water, electrical, control, storage, buildings. Without an answer CHEPTA says what it finds (value.beside); ask the user about those that are \"open\"" },
    own_prices: { type: ["string", "array", "object"], description: "the user's own price list, as CSV text or rows with equipment, size, unit, material, max. pressure in bar, price, currency, year, includes. It stays in this request: do not copy it into a project, a page or a message" },
    use_own_prices: { type: ["boolean", "array"], items: { type: "string" }, description: "ids of the machines for which the user's list replaces CHEPTA's estimate; true: wherever it has a price. Without it the user's price only stands beside" },
    operating: { type: ["boolean", "object"], description: "true or settings: also the cost of running the plant and the cost per kg of product (value.operating). Settings: hours_per_year, product { stream, component, price }, streams { \"S1\": { price, per, currency, role, of } }, utilities { electricity, steam, \"cooling water\", ... }, labour { people, price, per, currency }, shares, interest, years, working_capital, plant_cost, fired_heater_efficiency, raise_steam, sell_power, country (US, the default, or DE for Germany: starting values of the tax, old losses and write-off of the method after tax; the plant cost stays at the price level of the United States), shares.owner (start-up, spare parts, first fill, fees as a share of the plant), replaced [{ name, amount, unit, price, currency, life_years, first_fill }] for catalyst, membranes or cells, ranges { plant, interest, raw_materials, size, ... } as [low, high] for what matters most; method \"after tax\" with after_tax { tax, losses, depreciation, depreciation_years, steam_plant, building, startup_months, startup_product, startup_raw_materials, startup_variable, startup_fixed, land, loan, loan_interest, loan_years } adds value.operating.after_tax: the cost per kg with income tax, building time and start-up, beside the simple one. Ask the user for every price: there is no default. An official statistic can be chosen by name, { \"suggested\": \"electricity-us-2025\" }, only when the user agrees; docs/models/cost.md" },
    operating_prices: { type: "object", description: "private prices of the user for the operating cost, the fields product, streams, utilities and labour of operating. They stay in this request: do not copy them into a project, a page or a message" } } },
  run: input => {
    const { flowsheet, userData } = flowsheetOf(input), cost = input.project != null ? readProject(input.project).cost : undefined;
    const options = Object.fromEntries([...COST_SETTINGS, "own_prices", "use_own_prices", "operating", "operating_prices"].filter(k => input[k] !== undefined).map(k => [k, input[k]]));
    const { value, checks, qualifications, reproduction } = solvedFlowsheet(flowsheet, userData);
    const c = costFlowsheet({ flowsheet, ...(userData ? { user_data: userData } : {}), ...(cost ? { cost } : {}) }, value, options);
    return { value: input.form === "summary" ? costSummary(c) : c, checks, qualifications, reproduction };
  },
});

// The inside of an exchanger's tubes (proposal 0031, step B1; docs/models/heat-exchangers.md).
registerCapability({
  name: "tube_side", summary: "The heat transfer coefficient and the pressure drop of one fluid, one phase, inside the tubes of a heat exchanger, with the flow regime and what holds the coefficient down", status: "available",
  input: { type: "object", additionalProperties: false, required: ["components", "stream", "tubes"], properties: {
    components: { type: "array", items: { type: "string", minLength: 1 }, description: "component ids or names" },
    thermo: { type: "object", description: "the property method, as a flowsheet's thermo: { model, vapour, sets, mixing }; default NRTL with an ideal-gas vapour" },
    stream: { type: "object", description: "the fluid at its mean state in the tubes: flow_kmol_h or flow_kg_h by component, T_K and P_kPa; all liquid or all gas" },
    tubes: { type: "object", description: "D_i_m (inner diameter), D_o_m (optional), length_m (of one pass), per_pass (tubes side by side in one pass), passes (default 1), roughness_m (default 0, smooth)" },
    T_wall_K: { type: "number", description: "temperature of the tubes' inner surface; without it the change of the properties towards the wall is not counted" },
    properties: { type: "object", description: "measured values of the user in place of CHEPTA's: k_W_mK, mu_Pa_s, cp_J_kgK, rho_kg_m3, mu_wall_Pa_s. Ask for the measured viscosity when the result carries the warning WATER_MIXTURE_VISCOSITY" },
    user_data: USER_DATA } },
  run: input => {
    const userData = checkUserData(input.user_data ?? null), sys = flowsheetSystem({ components: input.components, thermo: input.thermo ?? { model: "NRTL" } }, userData);
    const value = tubeSide(sys, { stream: stream(sys, input.stream), tubes: input.tubes, T_wall_K: input.T_wall_K, properties: input.properties });
    return { value, qualifications: { notes: value.notes, warnings: value.warnings }, reproduction: systemReproduction(sys, userData) };
  },
});

// One exchanger with its tubes calculated or a typed U (proposals 0013 and 0031, step B2; docs/models/heat-exchangers.md).
const HX_SIDE = "{ stream, dP_kPa } with one outlet, T_out_K or VF_out, on one side only (stream: flow_kmol_h or flow_kg_h by component, T_K, P_kPa; components and thermo here when they differ from the request's); or { utility: { kind: \"steam\", P_kPa } | { kind: \"water\", T_in_K, T_out_K, P_kPa } | { kind: \"fluid\", T_K } | { kind: \"fluid\", T_in_K, T_out_K, cp_J_kgK } }; in rating water and a fluid give flow_kg_h in place of T_out_K";
registerCapability({
  name: "size_exchanger", summary: "Size a heat exchanger (area, tubes, length) for a duty or an outlet, or rate one that exists: the coefficient and the pressure drop inside the tubes are calculated, what holds the exchanger back and how unsure the size is are said", status: "available",
  input: { type: "object", additionalProperties: false, required: ["hot", "cold", "U"], properties: {
    components: { type: "array", items: { type: "string", minLength: 1 }, description: "component ids or names of the streams" },
    thermo: { type: "object", description: "the property method, as a flowsheet's thermo: { model, vapour, sets, mixing }; default NRTL with an ideal-gas vapour" },
    hot: { type: "object", description: `the hot side: ${HX_SIDE}` },
    cold: { type: "object", description: "the cold side, the same way" },
    duty_kW: { type: "number", description: "the heat exchanged, in place of an outlet" },
    dTmin_K: { type: "number", description: "the smallest temperature difference, in place of an outlet (two streams)" },
    rate: { type: "boolean", description: "true: the exchanger exists, find its duty; give the length of the tubes (length_m), or area_m2 with a typed U" },
    area_m2: { type: "number", description: "the area of an existing exchanger with a typed U" },
    U: { type: ["object", "number"], description: "calculated tubes: { film: { cold: { tubeSide: { tubes: { D_i_m, D_o_m, per_pass (tubes side by side in one pass), passes (in one shell), length_m (rate only), roughness_m }, h_two_phase_W_m2K (the user's coefficient where this fluid boils or condenses), dP: \"calculated\" (use the calculated pressure drop for the stream), properties }, Rf or RfId (dirt, m² K/W) }, hot: { h (the shell side's coefficient, W/(m² K): ask the user, CHEPTA has no method and never guess it), Rf or RfId }, wall: { material or k_W_mK } } }, with hot and cold exchanged when the hot fluid is in the tubes. Or a typed U: { value } or { service }" },
    arrangement: { type: "string", enum: ["counterflow", "cocurrent", "shell-and-tube", "crossflow-unmixed"], description: "default counterflow; \"shell-and-tube\" for 2, 4, 6 ... passes" },
    shells: { type: "integer", minimum: 1, description: "shells in series (shell-and-tube)" },
    user_data: USER_DATA } },
  run: input => {
    const userData = checkUserData(input.user_data ?? null), systems = [];
    const sys = (components, thermo) => {
      if (!components?.length) throw fail("BAD_INPUT", "Give the components of the streams.");
      const s = flowsheetSystem({ components, thermo: thermo ?? { model: "NRTL" } }, userData); systems.push(s); return s;
    };
    const side = s => {
      if (!s.stream) return s;
      const { components, thermo, stream: st, ...rest } = s, own = sys(components ?? input.components, thermo ?? input.thermo);
      return { ...rest, sys: own, stream: stream(own, st) };
    };
    const { duty_kW, dTmin_K, area_m2, U, arrangement, shells } = input, o = { hot: side(input.hot), cold: side(input.cold), U, arrangement, shells, duty_kW };
    const r = input.rate ? exchangerRating(null, { ...o, area_m2 }) : dTmin_K != null ? exchangerApproach(null, { ...o, dTmin_K }) : exchangerArea(null, o);
    const { outlets, ...value } = r;
    return { value, qualifications: { notes: r.notes, warnings: r.tubes?.warnings ?? [] }, ...(systems.length ? { reproduction: systemReproduction(systems[0], userData) } : {}) };
  },
});

// Official statistics as an indication (decision 2026-12-29-02): nothing of it enters a cost by itself.
registerCapability({
  name: "energy_prices", summary: "Prices of electricity and natural gas for industry by country, from official statistics: the last full year, the two years before, and two sizes of customer", status: "available",
  input: { type: "object", additionalProperties: false, properties: {
    what: { type: "string", enum: ["electricity", "gas"], description: "one energy; both without it" },
    country: { type: "string", minLength: 1, description: "a country by its English name or code, e.g. \"Germany\" or \"DE\"; all without it" } } },
  run: input => ({ value: energyPrices({ what: input.what ?? null, country: input.country ?? null }) }),
});

// W4 (proposal 0015, milestone M1): the size of a flash drum of a solved flowsheet (src/sizing/sizing.js)
const SIZE_OPTIONS = { type: "object", description: "options of the size; see docs/models/sizing.md" };
registerCapability({
  name: "size_drum", summary: "Size a flash drum of a flowsheet: the vapour-liquid drum and, with two liquids, the decanter", status: "available",
  input: { ...FLOWSHEET_INPUT, required: ["block"], properties: { ...FLOWSHEET_INPUT.properties,
    block: { type: "string", minLength: 1, description: "the id of a flash drum block" },
    drum: { ...SIZE_OPTIONS, description: "sizeDrum options: orientation, fraction, residence_min or holdup_m3, feedLine_m, K_m_s" },
    decanter: { ...SIZE_OPTIONS, description: "sizeDecanter options: orientation, dispersed, droplet_um, ratio, interface" } } },
  run: input => {
    const { flowsheet, userData } = flowsheetOf(input);
    const d = normalizeFlowsheet(flowsheet, userData);
    const b = (d.blocks ?? []).find(x => x.id === input.block);
    if (!b) throw fail("BAD_INPUT", `No block "${input.block}" in the flowsheet.`, { where: [{ field: "input.block" }] });
    if (b.type !== "flash") throw fail("BAD_INPUT", `Block ${b.id} is a ${b.type}; only a flash drum is sized here.`, { where: [{ field: "input.block", block: b.id }] });
    const { sys, result } = flowsheetRun(flowsheet, userData);
    const r = flashBlockResult(d, result, b.id, sys);
    const two = [r.outlets?.liquid, r.outlets?.liquid2].filter(Boolean).flatMap(s => s.phases).filter(p => p.type === "liquid" && p.F_kmol_h > 0).length === 2;
    const value = { block: b.id, ...rangeNotes(result) };
    if (r.outlets?.vapour?.F_kmol_h > 0) value.drum = sizeDrum(r, { ...(input.drum ?? {}), sys: r.sys });
    if (two) value.decanter = sizeDecanter(r, { ...(input.decanter ?? {}), sys: r.sys });
    if (!value.drum && !value.decanter) throw fail("BAD_INPUT", `Block ${b.id} holds one liquid and no vapour: there is nothing to separate, so no size.`, { where: [{ block: b.id }] });
    return { value, qualifications: { notes: [...(value.drum?.notes ?? []), ...(value.decanter?.notes ?? [])].map(n => ({ block: b.id, note: n })),
      sources: [...new Set([...(value.drum?.source ?? []), ...(value.decanter?.source ?? [])])] }, reproduction: systemReproduction(sys, userData) };
  },
});

// The column (proposal 0015, milestone M1: the shortcut mode; milestone M2a: the rigorous mode): a feed, the Column block
// and its two products, solved as a flowsheet (src/units/columns/column.js), so the numbers are the flowsheet's.
registerCapability({
  name: "solve_column", summary: "Solve a column: a distillation column by the shortcut (Fenske, Underwood, Gilliland) for a light and a heavy key, or rigorously (MESH on every stage, Newton's method); an absorber or a stripper rigorously", status: "available",
  input: { type: "object", additionalProperties: false, required: ["components", "feed", "column"],
    properties: {
      components: { type: "array", items: { type: "string", minLength: 1 }, description: "component ids or names" },
      thermo: { type: "object", description: "the property method, as a flowsheet's thermo: { model, vapour, sets, mixing }; default NRTL with an ideal-gas vapour" },
      feed: { type: "object", description: "the feed, as a Feed block's specification: flow_kmol_h (or flow_kg_h) and two of T_K, P_kPa, VF, or P_kPa with H_kW (total enthalpy flow, kW) or S_kW_K (total entropy flow, kW/K) or h_J_mol / s_J_molK (per mole); an absorber's or stripper's liquid, which enters the top stage" },
      gas_feed: { type: "object", description: "optional: a second feed, as a Feed block's specification: the gas of an absorber or the stripping gas (live steam) of a stripper, which enters the bottom stage; the outlets then carry the gas leaving the top (distillate) and the liquid leaving the bottom (bottoms)" },
      column: { type: "object", description: "the Column block's specification. mode \"shortcut\" (default): light_key, heavy_key, recovery_light_key_in_distillate, recovery_heavy_key_in_bottoms, reflux_ratio or reflux_over_minimum, condenser (\"total\" or \"partial\"), P_kPa (the top pressure; default the feed's), and optionally dP_kPa (the pressure drop from the condenser to the reboiler) or P_bottom_kPa (the bottom pressure), not both: the distillate and the condenser at the top, the bottoms and the reboiler at the bottom, q and the relative volatilities at the feed's pressure held within that range (decision 2026-12-09-11; the result gives P_top_kPa, P_bottom_kPa, dP_kPa, P_feed_kPa). mode \"rigorous\": stages (the condenser and the reboiler counted, 1 the condenser), feed_stage, condenser (\"total\", \"partial\", \"decanter\" or \"vapour_liquid\": a vapour and a liquid distillate, with one of condenser_T_K, vapour_distillate_kmol_h, vapour_share, the reflux ratio then over the liquid distillate, distillate_kmol_h the whole distillate, and the vapour returned as vapour_distillate; product \"vapour_distillate\" in a design specification), P_kPa, and two of reflux_ratio, boilup_ratio, distillate_kmol_h, bottoms_kmol_h, condenser_duty_kW, reboiler_duty_kW (one, not the reflux or the condenser duty, with a decanter); in place of any of them a design specification, which the solver meets by finding the reflux ratio, the distillate flow or the boil-up ratio left open: specifications [{ kind: \"purity\", product: \"distillate\" | \"bottoms\" | \"side_draw\", component, value, basis: \"mole\" (default) | \"mass\" }, { kind: \"recovery\", product, component, value (the share of the component's feed) }, { kind: \"component_flow\", product, component, flow_kmol_h | flow_kg_h }, { kind: \"stage_temperature\", stage, T_K }], or the short forms distillate_purity and bottoms_purity { component, value, basis }; a specification no column can meet (beyond an azeotrope, too few stages, a reflux below the minimum) is refused with what the column reaches and what would make it feasible, and checks.columns lists each specification as asked and as reached; side_draws [{ stage, phase: \"liquid\" | \"vapour\", flow_kmol_h }] (stages between the condenser and the reboiler; without flow_kmol_h the flow is found, for one more specification), returned as side_draws; phases \"VL\" (default) or \"VLL\" (look for two liquids on the stages; activity models); reflux_liquid \"light\" or \"heavy\" (the decanter's refluxed liquid); two_liquid_stage \"split\" (default) or \"smooth\" (with \"VLL\": the smooth two-liquid stage, proposal 0024); feed_second_liquid \"stages\" (default), \"top\" or \"bottom\" (a feed's small second liquid onto the stages, or around them into the distillate or the bottoms) and feed_second_liquid_limit (0.01 of the column's feed in mol: above it the warning FEED_TWO_LIQUIDS, a decanter first, and no bypass); method { model, vapour, sets, prefer, mixing }: the column's own property method, with the P-H boundary at its streams; optional sizing (rigorous mode): { tray_spacing_m (0.6), design_fraction (0.8 of flooding), diameter_m (a given column checked instead of sized), net_area_fraction (0.9), hole_area_ratio (0.1), hole_diameter_mm (5), foaming_factor (1), tray (\"sieve\", \"valve\", \"bubble-cap\"), K_chart_m_s (your own reading of Fair's chart, in place of CHEPTA's) }: the diameter by Fair's method, the fraction of flooding of every tray, FLOODING and WEEPING; see docs/models/sizing.md. configuration \"absorber\" or \"stripper\" (rigorous, no condenser; docs/models/columns.md): stages (all equilibrium stages, 1 the top), feed_stage (default 1 for the feed and N for gas_feed), reboiler \"none\" (default) or \"partial\" (a stripper's, with one of boilup_ratio, bottoms_kmol_h, reboiler_duty_kW, distillate_kmol_h), stage_duties_kW [{ stage, duty_kW }] (heat added; adiabatic otherwise), P_kPa, method, sizing; with an activity model and water, the gases with a Henry's law constant in water dissolve by Henry's law (proposal 0017); another component above its critical temperature, Peng-Robinson or SRK with a light gas and a polar liquid without their k_ij, sour water and amines are refused (docs/METHOD_SELECTION.md). With ions (thermo or method { model: \"PITZER\" or \"ENRTL\" }; components stay whole: HCl, NaOH, CO2): rigorous only (no shortcut, second liquid or decanter); every stage of the profile has aqueous { pH, ionic_strength_mol_kg, water_activity, saturated }, with stage_ions true also ions_mol_kg; the state has gas_removed [{ component, gas_in_kmol_h, gas_out_kmol_h, removed_percent, gas_out_ppm_dry }], stripped [{ component, liquid_in_kmol_h, liquid_out_kmol_h, stripped_percent, liquid_out_mg_kg }] and base_in_liquid { carried_by, forms [{ ion, name, percent }], free_hydroxide_percent }; warnings SATURATED (a salt would crystallise on a stage: crystals in a column are not calculated) and SLOW_REACTION (CO2: equilibrium stages take up far more than real ones)" },
      user_data: USER_DATA,
    } },
  run: input => {
    const gas = input.gas_feed != null;
    // one product for each side draw (the Column block refuses side_draws that are not a list)
    const side = Array.isArray(input.column?.side_draws) ? input.column.side_draws.map((_, k) => k + 1) : [];
    // the vapour + liquid condenser's vapour distillate (proposal 0026): its own product
    const vap = input.column?.condenser === "vapour_liquid";
    const flowsheet = { components: input.components, thermo: input.thermo ?? { model: "NRTL", vapour: "ideal" },
      blocks: [{ id: "F1", type: "feed", spec: input.feed }, ...(gas ? [{ id: "F2", type: "feed", spec: input.gas_feed }] : []), { id: "C1", type: "column", spec: input.column },
        { id: "P1", type: "product" }, { id: "P2", type: "product" }, ...side.map(k => ({ id: `P${k + 2}`, type: "product" })), ...(vap ? [{ id: "PV", type: "product" }] : [])],
      streams: [{ id: "FEED", from: "F1.out", to: "C1.in" }, ...(gas ? [{ id: "GAS_FEED", from: "F2.out", to: "C1.in" }] : []),
        { id: "DISTILLATE", from: "C1.distillate", to: "P1.in" }, { id: "BOTTOMS", from: "C1.bottoms", to: "P2.in" },
        ...side.map(k => ({ id: `SIDE_${k}`, from: "C1.side", to: `P${k + 2}.in` })), ...(vap ? [{ id: "VAPOUR_DISTILLATE", from: "C1.vapour_distillate", to: "PV.in" }] : [])] };
    const r = solvedFlowsheet(flowsheet, checkUserData(input.user_data ?? null));
    const c = r.value.blocks.C1;
    return { ...r, value: { ...rangeNotes(r.value), feed: r.value.streams.FEED, ...(gas ? { gas_feed: r.value.streams.GAS_FEED } : {}), distillate: r.value.streams.DISTILLATE, ...(vap ? { vapour_distillate: r.value.streams.VAPOUR_DISTILLATE } : {}), bottoms: r.value.streams.BOTTOMS,
      ...(side.length ? { side_draws: side.map(k => r.value.streams[`SIDE_${k}`]) } : {}),
      column: { ...c.state, duty_kW: c.duty_kW, notes: c.notes, warnings: c.warnings ?? [], profile: c.profile, ...(c.sizing ? { sizing: c.sizing } : {}) } } };
  },
});

// The membrane (proposal 0015, milestone M3, step 9): a feed, the Membrane block and its two products, solved as a
// flowsheet (src/units/membrane.js), so the numbers are the flowsheet's; with a target, the area found is in the value.
registerCapability({
  name: "solve_membrane", summary: "Solve a gas-permeation membrane (solution-diffusion, co- or counter-current cells): the permeate and the retentate for an area, or the area for a stage cut or a recovery", status: "available",
  input: { type: "object", additionalProperties: false, required: ["components", "feed", "membrane"],
    properties: {
      components: { type: "array", items: { type: "string", minLength: 1 }, description: "component ids or names" },
      thermo: { type: "object", description: "the property method, as a flowsheet's thermo: { model, vapour, sets, mixing }; default Peng-Robinson (a gas); mixing \"MHV1\" with model PR or SRK is PR / SRK + gE (MHV1), for a gas with a polar liquid" },
      feed: { type: "object", description: "the feed, as a Feed block's specification: flow_kmol_h (or flow_kg_h) and two of T_K, P_kPa, VF, or P_kPa with H_kW (total enthalpy flow, kW) or S_kW_K (total entropy flow, kW/K) or h_J_mol / s_J_molK (per mole); it must be all gas" },
      membrane: { type: "object", description: "the Membrane block's specification: permeances { component: value } for every component (0 for one that does not pass; your values, with their source: CHEPTA has no databank of permeances), permeance_unit (\"mol/(m2 s Pa)\" default, \"mol/(m2 s bar)\" or \"GPU\"), permeate_P_kPa, flow (\"counter-current\" default or \"co-current\"), cells (1 to 200, default 20), and one of A_m2, stage_cut (permeate over feed) or recovery { component: fraction into the permeate }; fibre { inner_diameter_m, length_m } (optional): the number of hollow fibres" },
      user_data: USER_DATA,
    } },
  run: input => {
    const flowsheet = { components: input.components, thermo: input.thermo ?? { model: "PR" },
      blocks: [{ id: "F1", type: "feed", spec: input.feed }, { id: "MB1", type: "membrane", spec: input.membrane },
        { id: "P1", type: "product" }, { id: "P2", type: "product" }],
      streams: [{ id: "FEED", from: "F1.out", to: "MB1.in" }, { id: "PERMEATE", from: "MB1.permeate", to: "P1.in" }, { id: "RETENTATE", from: "MB1.retentate", to: "P2.in" }] };
    const r = solvedFlowsheet(flowsheet, checkUserData(input.user_data ?? null));
    const m = r.value.blocks.MB1;
    return { ...r, value: { ...rangeNotes(r.value), feed: r.value.streams.FEED, permeate: r.value.streams.PERMEATE, retentate: r.value.streams.RETENTATE,
      membrane: { ...m.state, duty_kW: m.duty_kW, notes: m.notes, warnings: m.warnings ?? [], profile: m.profile, sizing: m.sizing } } };
  },
});

// The extraction (proposal 0015, milestone M3, step 8): a feed, a solvent, the Extraction block and its two products,
// solved as a flowsheet (src/units/extraction.js), so the numbers are the flowsheet's.
registerCapability({
  name: "solve_extraction", summary: "Solve a countercurrent liquid-liquid extraction of equilibrium stages: the extract and the raffinate, with every stage's two liquids", status: "available",
  input: { type: "object", additionalProperties: false, required: ["components", "feed", "solvent", "extraction"],
    properties: {
      components: { type: "array", items: { type: "string", minLength: 1 }, description: "component ids or names" },
      thermo: { type: "object", description: "the flowsheet's property method, { model, vapour, sets, mixing }; default NRTL. The block's liquid method defaults to its model, with the sets fitted jointly to a ternary's tie lines where they exist" },
      feed: { type: "object", description: "the feed (it enters stage 1), as a Feed block's specification: flow_kmol_h (or flow_kg_h) and two of T_K, P_kPa, VF, or P_kPa with H_kW (total enthalpy flow, kW) or S_kW_K (total entropy flow, kW/K) or h_J_mol / s_J_molK (per mole); it must be liquid" },
      solvent: { type: "object", description: "the solvent (it enters the last stage), as a Feed block's specification; it must be liquid" },
      extraction: { type: "object", description: "the Extraction block's specification: stages (1 to 100), T_K (the stages' temperature; default the feed's), P_kPa (the outlets'; default the feed's), method { model, sets, prefer } (optional: the block's own liquid method)" },
      user_data: USER_DATA,
    } },
  run: input => {
    const flowsheet = { components: input.components, thermo: input.thermo ?? { model: "NRTL" },
      blocks: [{ id: "F1", type: "feed", spec: input.feed }, { id: "F2", type: "feed", spec: input.solvent },
        { id: "EX1", type: "extraction", spec: input.extraction }, { id: "P1", type: "product" }, { id: "P2", type: "product" }],
      streams: [{ id: "FEED", from: "F1.out", to: "EX1.feed" }, { id: "SOLVENT", from: "F2.out", to: "EX1.solvent" },
        { id: "EXTRACT", from: "EX1.extract", to: "P1.in" }, { id: "RAFFINATE", from: "EX1.raffinate", to: "P2.in" }] };
    const r = solvedFlowsheet(flowsheet, checkUserData(input.user_data ?? null));
    const x = r.value.blocks.EX1;
    return { ...r, value: { ...rangeNotes(r.value), feed: r.value.streams.FEED, solvent: r.value.streams.SOLVENT, extract: r.value.streams.EXTRACT, raffinate: r.value.streams.RAFFINATE,
      extraction: { ...x.state, duty_kW: x.duty_kW, notes: x.notes, warnings: x.warnings ?? [], profile: x.profile } } };
  },
});

// The evaporator (proposal 0015, milestone M3, step 10): a feed, the Evaporator block and its three products, solved as
// a flowsheet (src/units/evaporator.js), so the numbers are the flowsheet's; with a product concentration, the steam
// found is in the value.
registerCapability({
  name: "solve_evaporator", summary: "Solve a single- or multiple-effect evaporator (forward feed, each effect a heater and a flash heated by the vapour of the one before): the steam, the steam economy, each effect's duty, temperature and boiling-point rise, for the steam or a product concentration", status: "available",
  input: { type: "object", additionalProperties: false, required: ["components", "feed", "evaporator"],
    properties: {
      components: { type: "array", items: { type: "string", minLength: 1 }, description: "component ids or names" },
      thermo: { type: "object", description: "the property method, as a flowsheet's thermo: { model, vapour, sets, mixing }; default Modified UNIFAC 2.0 (an aqueous solution of a nonvolatile solute; docs/METHOD_SELECTION.md)" },
      feed: { type: "object", description: "the feed, as a Feed block's specification: flow_kmol_h (or flow_kg_h) and two of T_K, P_kPa, VF, or P_kPa with H_kW (total enthalpy flow, kW) or S_kW_K (total entropy flow, kW/K) or h_J_mol / s_J_molK (per mole)" },
      evaporator: { type: "object", description: "the Evaporator block's specification: P_kPa (one pressure per effect, falling), the saturated heating steam steam_P_kPa or steam_T_K, and one of steam_kg_h or product_mass_fraction { component: mass fraction in the product }; U_W_m2K (optional, one value or one per effect): each effect's area" },
      user_data: USER_DATA,
    } },
  run: input => {
    const flowsheet = { components: input.components, thermo: input.thermo ?? { model: "MOD-UNIFAC-2" },
      blocks: [{ id: "F1", type: "feed", spec: input.feed }, { id: "EV1", type: "evaporator", spec: input.evaporator },
        { id: "P1", type: "product" }, { id: "P2", type: "product" }, { id: "P3", type: "product" }],
      streams: [{ id: "FEED", from: "F1.out", to: "EV1.in" }, { id: "PRODUCT", from: "EV1.product", to: "P1.in" }, { id: "VAPOUR", from: "EV1.vapour", to: "P2.in" },
        { id: "CONDENSATE", from: "EV1.condensate", to: "P3.in" }] };
    const r = solvedFlowsheet(flowsheet, checkUserData(input.user_data ?? null));
    const e = r.value.blocks.EV1;
    return { ...r, value: { ...rangeNotes(r.value), feed: r.value.streams.FEED, product: r.value.streams.PRODUCT, vapour: r.value.streams.VAPOUR, condensate: r.value.streams.CONDENSATE,
      evaporator: { ...e.state, duty_kW: e.duty_kW, notes: e.notes, warnings: e.warnings ?? [], profile: e.profile, sizing: e.sizing } } };
  },
});

// The crystallizer (proposal 0015, milestone M3, step 10): a feed, the Crystallizer block and its products, solved as a
// flowsheet (src/units/crystallizer.js), so the numbers are the flowsheet's.
registerCapability({
  name: "solve_crystallizer", summary: "Solve a cooling or evaporative crystallizer: a pure solid, or the crystals of salts in water, in equilibrium with the mother liquor, the yield, the crystals, the mother liquor, the vapour and the duty", status: "available",
  input: { type: "object", additionalProperties: false, required: ["components", "feed", "crystallizer"],
    properties: {
      components: { type: "array", items: { type: "string", minLength: 1 }, description: "component ids or names" },
      thermo: { type: "object", description: "the property method, as a flowsheet's thermo: { model, vapour, sets, mixing }; default NRTL (with the sets fitted to measured solubilities where they exist); an activity model is needed, or { model: \"PITZER\" } or { model: \"ENRTL\" } for salts in water" },
      feed: { type: "object", description: "the feed, as a Feed block's specification: flow_kmol_h (or flow_kg_h) and two of T_K, P_kPa, VF, or P_kPa with H_kW (total enthalpy flow, kW) or S_kW_K (total entropy flow, kW/K) or h_J_mol / s_J_molK (per mole); a liquid solution" },
      crystallizer: { type: "object", description: "the Crystallizer block's specification: solute (the component that crystallizes; it needs melting data, or a crystal of a salt), and T_K (cooling; P_kPa optional, default the feed's) or evaporated_kg_h (the vapour's mass flow) with one of T_K or P_kPa (evaporative)" },
      user_data: USER_DATA,
    } },
  run: input => {
    const evap = Number(input.crystallizer?.evaporated_kg_h) > 0;
    const flowsheet = { components: input.components, thermo: input.thermo ?? { model: "NRTL" },
      blocks: [{ id: "F1", type: "feed", spec: input.feed }, { id: "CR1", type: "crystallizer", spec: input.crystallizer },
        { id: "P1", type: "product" }, { id: "P2", type: "product" }, ...(evap ? [{ id: "P3", type: "product" }] : [])],
      streams: [{ id: "FEED", from: "F1.out", to: "CR1.in" }, { id: "CRYSTALS", from: "CR1.crystals", to: "P1.in" }, { id: "MOTHER_LIQUOR", from: "CR1.liquor", to: "P2.in" },
        ...(evap ? [{ id: "VAPOUR", from: "CR1.vapour", to: "P3.in" }] : [])] };
    const r = solvedFlowsheet(flowsheet, checkUserData(input.user_data ?? null));
    const c = r.value.blocks.CR1;
    return { ...r, value: { ...rangeNotes(r.value), feed: r.value.streams.FEED, crystals: r.value.streams.CRYSTALS, mother_liquor: r.value.streams.MOTHER_LIQUOR, ...(evap ? { vapour: r.value.streams.VAPOUR } : {}),
      crystallizer: { ...c.state, duty_kW: c.duty_kW, notes: c.notes, warnings: c.warnings ?? [] } } };
  },
});

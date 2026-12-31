/**
 * Blocks (unit operations; layer 4; proposal 0006, step 2; roadmap A6).
 *
 * Every block type is registered with the same shape (ARCHITECTURE.md, layer 4):
 *
 *   registerUnit({
 *     type: "heater", label: "Heater / cooler", duty: true,   // duty: the block has an energy stream
 *     inlets:  [{ port: "in" }],                       // { port, min?, max? }: several streams on
 *     outlets: [{ port: "out" }],                      //   one port when max > 1
 *     specKeys: ["T_K", "duty_kW", ...],               // the keys its spec may hold (the authoring contract)
 *     checkSpec(spec, ctx) → spec,                     // normalized, or a BAD_INPUT error naming the problem
 *     solve({ sys, inlets, spec, outletCount }) → { outlets: { port: stream | stream[] }, duty_kW, notes }
 *   })
 *
 * and is calculated with runUnit(type, { sys, inlets, spec, outletCount }), which checks the
 * ports and the specification, runs the block, and checks its balances. A key of the spec that is not in the type's
 * specKeys is refused (BAD_INPUT naming it and the known keys; proposal 0015, W8, the authoring contract), so that a
 * misspelt or invented key is never ignored without a word. Its checks:
 *  - material: every component's flow in = flow out to 1e-9 relative (a failure is a bug in
 *    the block and throws);
 *  - energy: the enthalpy flows in + duty = out, reported (`balance.energy_kW` is the
 *    difference, zero to rounding for the blocks here).
 *
 * The first blocks: feed, mixer, splitter, separator (component splitter), flash (drum),
 * heater (heater / cooler), product. They are steady-state material and energy balances
 * around the flash and the stream of layers 2 and 3; nothing here is a correlation.
 *
 * Proposal 0013 adds (steps 3-5):
 *  - the heater's optional `sizing` ({ utility, U, arrangement, shells, zones }): the area and the utility's
 *    consumption by the zone method of src/units/heat-exchange.js; it is not a specification (it changes no outlet).
 *    Rating (step 8): `A_m2` with the sizing (a utility, U; water or a fluid with its flow_kg_h) is the heater's
 *    specification instead of its outlet: the outlet follows from the area;
 *    With U.film.process.tubeSide or U.film.utility.tubeSide (./exchanger-tubes.js) the coefficient and the pressure drop in the
 *    tubes are calculated; dP: "calculated" there lets that drop replace the one given;
 *  - "hx", a heat exchanger between two process streams (inlets and outlets hot and cold), adiabatic overall: one
 *    specification, an outlet temperature or vapour fraction of either side, the duty, or the minimum approach dTmin_K;
 *  - "valve": an adiabatic pressure drop (a P-H flash at the inlet enthalpy);
 *  - "pump": a liquid to a higher pressure, power = V dP / efficiency, V the inlet's liquid volume flow from the
 *    liquid-density records of its components (ideal mixing: the molar volumes add up); a solid rides along and does
 *    not enter the power (as DWSIM's pump), with the warning SLURRY; a component without a liquid density at a mole
 *    fraction of at most PUMP_DILUTE in the liquid is left out of the volume, with the warning DENSITY_MISSING; the outlet from the energy balance,
 *    H_out = H_in + power. The efficiency defaults to 0.75, the low end of the "target pump efficiencies ... in the
 *    range from 75 to 85 percent" of R. Evans, R. E. Sneed and J. H. Hunt, Pumping plant performance, N.C. Cooperative
 *    Extension AG-452-6 (1996, revised 2024), https://content.ces.ncsu.edu/pumping-plant-performance (free to read);
 *    the U.S. Department of Energy's Improving Pumping System Performance: A Sourcebook for Industry, 2nd ed. (2006),
 *    https://www.energy.gov/sites/prod/files/2014/05/f16/pump.pdf (a public-domain work of the U.S. government), p. 7:
 *    "Efficiencies range widely, from 35% to more than 90%". The person's own efficiency replaces it.
 *  - "compressor" and "expander" (proposal 0013, step 6): a gas to a higher or lower pressure along the isentropic path,
 *    then the efficiency: the isentropic outlet is the P-S flash at the inlet's entropy (src/equilibrium/flash.js, the
 *    entropy of src/thermo/enthalpy.js), w_s = h_s - h_in, and the real work w = w_s / eta (compressor) or eta w_s
 *    (expander, negative: power out); outlet from the enthalpy balance, H_out = H_in + power. Outlet: the pressure P_kPa,
 *    the change dP_kPa or the pressure ratio `ratio` (outlet over inlet). The efficiencies default to typical values of
 *    the U.S. National Energy Technology Laboratory's Quality Guidelines for Energy System Studies: Process Modeling
 *    Design Parameters, NETL-PUB-22478 (June 2019),
 *    https://netl.doe.gov/projects/files/QualityGuidelinesforEnergySystemStudiesProcessModelingDesignParameters_062819.pdf
 *    (a work of the U.S. government, public domain): compressor 0.75, the lower of its single-stage syngas recycle
 *    compressors' isentropic efficiencies (84 %, Exhibit 4-8, p. 23; 75 %, Exhibit 5-7, p. 47); expander 0.80, its
 *    boiler feed water pump turbine's isentropic efficiency (Exhibit 4-3, p. 17; its steam turbines: 85-93.5 %). Both
 *    take a gas: an inlet with liquid is refused. The person's own efficiency replaces them.
 * A block's `energy` kind is "heat" (a duty) or "work" (a pump's, compressor's or expander's power); `dutySpec`: its duty can be given, so an
 * energy stream can go into it (src/flowsheet/flowsheet.js).
 * Reactors (proposal 0010, step 3; src/units/reactors.js) are registered with `reactive: "elements"` (the conversion
 * reactor: the reactions balance every element) or `reactive: "mass"` (the yield reactor: the yields close the mass,
 * and the element balance is reported). Their solve returns `reaction`: { generation (kmol/h per component), heat_kW
 * (Σ ξ ΔrH on the basis of the stream enthalpies), extents, conversions, notes }. runUnit then checks, instead of
 * each component's flow: in + generation = out, and the elements (or the mass) of the generation; the energy balance
 * is H_in + duty = H_out + heat_kW. The reactions of the flowsheet reach the blocks in `reactions`.
 * Unit v2 (proposal 0015, section 9, contract 2): besides its outlets, a block's solve may return `profile` (a list of
 * stages or points, the shape of the plug-flow reactor's), `warnings` (each { code, message, stage?, remedy }, the
 * code one of WARNING_CODES: DRY_STAGE, FLOODING, WEEPING, VOLATILITY_VARIES, METHOD_RANGE), `sizing` (the dimensions it computed and their basis) and
 * `method` (its own property method, when it has one); runUnit passes them on. A block that returns none of them is
 * unchanged.
 * Own method (the maintainer, 2026-12-29; ./own-method.js): every unit that calculates a fluid takes the key `method`, a property
 * method of its own. runUnit builds the border around the unit: the unit itself only sees another `sys`. `ownMethod` of a
 * registered unit: "border" (the default), "self" (it reads the key itself: column, extraction), null (nothing to calculate:
 * splitter, product); `methodSides`: it may take one per side and gets them in `sides` (the exchanger).
 * Units: K, kPa, kmol/h, kW.
 */
import { fail, isCheptaError } from "../util/errors.js";
import { stream, withMethod, componentFlows, scaleStream, phaseStream, phasesStream, solidPicks, hasCrystals } from "../stream/stream.js";
import { twoLiquidStatements } from "../thermo/two-liquids.js";
import { findComponent, componentRecord } from "../thermo/components.js";
import { parseFormula } from "../thermo/formula.js";
import { pure } from "../thermo/pure.js";
import { unitMethod, enterMethod, leaveMethod, passedMethod, sameMethod, ownExtrapolations, methodReport } from "./own-method.js";
import { exchangerArea, exchangerApproach, exchangerRating, ARRANGEMENTS } from "./heat-exchange.js";
import { solutionWarnings } from "./flow-properties.js";
import { isIonMethod } from "../thermo/method-scope.js";
import { checkStrong, dilutionWarnings } from "./strong-feeds.js";   // strong acid and caustic, heat only
import { usesTubes, wantsDrop, dropGiven, namedSides, tubeRoute, settleDrop } from "./exchanger-tubes.js";   // the tube side calculated (proposal 0031, step B2)

const UNITS = new Map();

/** Register a block type (see the file header). Replacing a type needs { replace: true }. */
export function registerUnit(def, { replace = false } = {}) {
  if (!def || typeof def.type !== "string" || !/^[a-z][a-z0-9-]*$/.test(def.type)) throw fail("BAD_INPUT", "registerUnit: type must be a lower-case name such as \"heater\".");
  if (UNITS.has(def.type) && !replace) throw fail("BAD_INPUT", `registerUnit: "${def.type}" is already registered.`);
  if (typeof def.solve !== "function") throw fail("BAD_INPUT", `registerUnit: "${def.type}" needs a solve function.`);
  const ports = list => (list ?? []).map(p => ({ port: p.port, min: p.min ?? 1, max: p.max ?? 1, optional: !!p.optional, label: p.label ?? p.port }));
  if (def.specKeys != null && !(Array.isArray(def.specKeys) && def.specKeys.every(k => typeof k === "string"))) throw fail("BAD_INPUT", `registerUnit: "${def.type}": specKeys must be a list of key names.`);
  if (def.reactive != null && !["elements", "mass"].includes(def.reactive)) throw fail("BAD_INPUT", `registerUnit: "${def.type}": reactive must be "elements" or "mass".`);
  // a type that lists no keys, or lists `method` itself, reads its own specification
  const ownMethod = def.ownMethod !== undefined ? def.ownMethod : def.specKeys && !def.specKeys.includes("method") ? "border" : "self";
  if (![null, "border", "self"].includes(ownMethod)) throw fail("BAD_INPUT", `registerUnit: "${def.type}": ownMethod must be "border", "self" or null.`);
  UNITS.set(def.type, Object.freeze({ ...def, ownMethod, specKeys: def.specKeys ? Object.freeze([...def.specKeys, ...(ownMethod === "border" ? ["method"] : [])]) : null, label: def.label ?? def.type, inlets: ports(def.inlets), outlets: ports(def.outlets),
    energy: def.energy ?? (def.duty ? "heat" : null), dutySpec: !!def.dutySpec, reactive: def.reactive ?? null }));
}

/** A registered block type, or a BAD_INPUT error listing the known ones. */
export function unitType(type) {
  const u = UNITS.get(type);
  if (!u) throw fail("BAD_INPUT", `Unknown block type "${type}". Known: ${[...UNITS.keys()].join(", ")}.`);
  return u;
}

/** A BAD_INPUT error for a spec key the block type does not know (null when every key is known, or the type was
 *  registered without specKeys). */
export function unknownSpecKey(u, spec) {
  if (!u.specKeys || !spec || typeof spec !== "object" || Array.isArray(spec)) return null;
  const bad = Object.keys(spec).filter(k => !u.specKeys.includes(k));
  if (!bad.length) return null;
  return fail("BAD_INPUT", `${u.label}: unknown specification key${bad.length > 1 ? "s" : ""} ${bad.map(k => `"${k}"`).join(", ")}. Known: ${u.specKeys.join(", ") || "none (this block takes no specification)"}.`,
    { unknown: bad, known: [...u.specKeys] });
}

/** The registered block types, in registration order. */
export const unitTypes = () => [...UNITS.values()];

const num = (v, what, { min = -Infinity, positive = false } = {}) => {
  const x = Number(v);
  if (!Number.isFinite(x) || (positive && !(x > 0)) || x < min) {
    throw fail("BAD_INPUT", `${what} must be ${positive ? "a positive number" : min > -Infinity ? `a number of at least ${min}` : "a number"} (got ${JSON.stringify(v)}).`);
  }
  return x;
};
const asList = v => (v == null ? [] : Array.isArray(v) ? v : [v]);

/**
 * Split fractions over n outlets: numbers between 0 and 1, at most one "rest" (what the
 * others leave), adding up to 1 within 1e-9.
 */
export function splitFractions(fr, n, what) {
  if (!Array.isArray(fr)) throw fail("BAD_INPUT", `${what}: give one fraction per outlet as a list, e.g. [0.8, "rest"].`);
  if (fr.length !== n) throw fail("BAD_INPUT", `${what}: ${fr.length} fraction${fr.length === 1 ? "" : "s"} for ${n} outlets.`);
  const rest = fr.map((v, i) => (v === "rest" ? i : -1)).filter(i => i >= 0);
  if (rest.length > 1) throw fail("BAD_INPUT", `${what}: only one outlet can take "rest".`);
  const vals = fr.map((v, i) => (v === "rest" ? 0 : num(v, `${what}, outlet ${i + 1}`, { min: 0 })));
  vals.forEach((v, i) => { if (v > 1) throw fail("BAD_INPUT", `${what}, outlet ${i + 1}: a fraction cannot be above 1 (got ${v}).`); });
  const sum = vals.reduce((a, v) => a + v, 0);
  if (rest.length) {
    if (sum > 1 + 1e-9) throw fail("BAD_INPUT", `${what}: the fractions add up to ${+sum.toPrecision(6)} before "rest"; they must leave something (at most 1).`);
    vals[rest[0]] = Math.max(0, 1 - sum);
  } else if (Math.abs(sum - 1) > 1e-9) {
    throw fail("BAD_INPUT", `${what}: the fractions add up to ${+sum.toPrecision(6)}; they must add up to 1 (or give one outlet "rest").`);
  }
  return vals;
}

/** The conditions of a flash specification: two of T_K, P_kPa, VF and (with an inlet) duty_kW. */
function flashConditions(spec, what, { duty = true } = {}) {
  const has = k => spec[k] !== undefined && spec[k] !== null;
  const keys = ["T_K", "P_kPa", "VF", ...(duty ? ["duty_kW"] : [])].filter(has);
  const kind = keys.slice().sort().join("+");
  const KINDS = ["P_kPa+T_K", "P_kPa+VF", "T_K+VF", ...(duty ? ["P_kPa+duty_kW"] : [])];
  if (!KINDS.includes(kind)) {
    throw fail("BAD_INPUT", `${what}: give ${duty ? "T_K and P_kPa, P_kPa and duty_kW, P_kPa and VF, or T_K and VF" : "T_K and P_kPa, P_kPa and VF, or T_K and VF"} (got ${keys.join(", ") || "none"}).`);
  }
  const out = {};
  if (has("T_K")) out.T_K = num(spec.T_K, `${what}: T_K`, { positive: true });
  if (has("P_kPa")) out.P_kPa = num(spec.P_kPa, `${what}: P_kPa`, { positive: true });
  if (has("VF")) { out.VF = num(spec.VF, `${what}: VF`, { min: 0 }); if (out.VF > 1) throw fail("BAD_INPUT", `${what}: VF must be between 0 and 1 (got ${spec.VF}).`); }
  if (has("duty_kW")) out.duty_kW = num(spec.duty_kW, `${what}: duty_kW`);
  return out;
}

/** The outlet stream of a block that brings `flows` with enthalpy flow H_in to the given conditions. */
function outletAt(sys, flows, H_in_kW, c, id) {
  const spec = { id, flow_kmol_h: flows };
  if (c.duty_kW != null) return stream(sys, { ...spec, P_kPa: c.P_kPa, H_kW: H_in_kW + c.duty_kW });
  return stream(sys, { ...spec, ...c });
}

const sumFlows = (sys, list) => list.reduce((acc, s) => acc.map((v, i) => v + s.flows[i]), new Array(sys.n).fill(0));
const sumH = list => list.reduce((a, s) => a + (s.H_kW ?? 0), 0);

/**
 * Several inlet streams as one: flows added, adiabatic (the enthalpy flows added, a P-H flash),
 * at P_kPa or the lowest pressure of the inlets that carry flow (an empty recycle at its start
 * does not count). One inlet is returned as it is. Used by the mixer and by every block that
 * takes several inlets (they mix them first, as desktop simulators do).
 */
function mixed(sys, ins, P_kPa = null) {
  const notes = [];
  if (ins.length === 1 && P_kPa == null) return { stream: ins[0], notes };
  const flows = sumFlows(sys, ins);
  const flowing = ins.filter(s => s.F_kmol_h > 0);
  const Ps = (flowing.length ? flowing : ins).map(s => s.P_kPa).filter(p => p != null);
  const P = P_kPa ?? Math.min(...Ps);
  if (P_kPa != null && Ps.some(p => p < P_kPa)) notes.push(`The outlet pressure (${P_kPa} kPa) is above an inlet pressure (${Math.min(...Ps)} kPa): a real mixer needs a pump or compressor on that inlet.`);
  const F = flows.reduce((a, v) => a + v, 0);
  // without flow: the first inlet's temperature
  const out = F > 0 ? stream(sys, { flow_kmol_h: flows, P_kPa: P, H_kW: sumH(ins) })
    : stream(sys, { flow_kmol_h: flows, T_K: ins.find(s => s.T_K != null)?.T_K ?? 298.15, P_kPa: P });
  return { stream: out, notes };
}

// ---------------------------------------------------------------------------------------
// The first blocks

/**
 * A feed's state (release 0.6.4; the maintainer, 2026-12-02: follow other simulators, whose material streams take
 * T-P, P-H, P-S, P-VF and T-VF: DWSIM "Material Stream", OMChemSim streams). The two the flashes already had (T and P,
 * P and VF, T and VF) and now P with an enthalpy or an entropy, given as the TOTAL of the flow (H_kW in kW, the key a
 * stream reports; S_kW_K in kW/K) or per mole (h_J_mol in J/mol, s_J_molK in J/(mol K), the keys of a stream's phases and
 * of the properties, and the "specific" value of the other simulators). One of the four, with P_kPa and nothing else;
 * the molar value is turned into the total with the feed's flow, so the flash sees one number.
 */
const FEED_ENERGY = ["H_kW", "h_J_mol", "S_kW_K", "s_J_molK"];
function feedState(spec, flows) {
  const has = k => spec[k] !== undefined && spec[k] !== null;
  const given = FEED_ENERGY.filter(has);
  if (!given.length) return flashConditions(spec, "Feed", { duty: false });
  const others = ["T_K", "P_kPa", "VF"].filter(has);
  if (given.length > 1) throw fail("BAD_INPUT", `Feed: give one of H_kW (total enthalpy flow), h_J_mol (per mole), S_kW_K (total entropy flow) or s_J_molK (per mole), not ${given.join(" and ")}.`);
  if (!others.includes("P_kPa") || others.length > 1) throw fail("BAD_INPUT", `Feed: ${given[0]} goes with the pressure only: give P_kPa and ${given[0]}, nothing else of T_K and VF (got ${[...others, ...given].join(", ")}).`);
  const F = flows.reduce((a, v) => a + v, 0);
  const key = given[0], v = num(spec[key], `Feed: ${key}`);
  const molar = key === "h_J_mol" || key === "s_J_molK";
  if (molar && !(F > 0)) throw fail("BAD_INPUT", `Feed: ${key} is per mole, and the feed has no flow; give the total ${key === "h_J_mol" ? "H_kW" : "S_kW_K"} (0 for an empty feed).`);
  const total = molar ? v * F / 3600 : v;            // J/mol × kmol/h = kW × 3600
  return { P_kPa: num(spec.P_kPa, "Feed: P_kPa", { positive: true }), ...(key[0].toLowerCase() === "h" ? { H_kW: total } : { S_kW_K: total }) };
}

registerUnit({
  type: "feed", label: "Feed", inlets: [], outlets: [{ port: "out" }],
  specKeys: ["flow_kmol_h", "flow_kg_h", "T_K", "P_kPa", "VF", ...FEED_ENERGY],
  checkSpec(spec, { sys }) {
    if (spec.flow_kmol_h == null && spec.flow_kg_h == null) throw fail("BAD_INPUT", "Feed: give the flows, flow_kmol_h or flow_kg_h, e.g. { water: 60, ethanol: 40 }.");
    if (spec.flow_kmol_h != null && spec.flow_kg_h != null) throw fail("BAD_INPUT", "Feed: give flow_kmol_h or flow_kg_h, not both.");
    const flows = spec.flow_kg_h != null ? componentFlows(sys, spec.flow_kg_h, "kg/h") : componentFlows(sys, spec.flow_kmol_h);
    return { flows, ...feedState(spec, flows) };
  },
  solve({ sys, spec }) {
    const { flows, ...c } = spec;
    return { outlets: { out: stream(sys, { flow_kmol_h: flows, ...c }) }, duty_kW: 0 };
  },
});

registerUnit({
  type: "mixer", label: "Mixer", inlets: [{ port: "in", min: 1, max: Infinity }], outlets: [{ port: "out" }],
  specKeys: ["P_kPa"],
  checkSpec(spec) {
    return spec.P_kPa == null ? {} : { P_kPa: num(spec.P_kPa, "Mixer: P_kPa", { positive: true }) };
  },
  solve({ sys, inlets, spec }) {
    const { stream: out, notes } = mixed(sys, inlets.in, spec.P_kPa), warnings = dilutionWarnings(sys, inlets.in, out);
    return { outlets: { out }, duty_kW: 0, notes, ...(warnings.length ? { warnings } : {}) };
  },
});

/**
 * A splitter's outlets by flow (CHEPTA-Lab's request 7, 2026-11-13): `flow_kmol_h` or `flow_kg_h`, one total flow per
 * outlet, exactly one of them "rest" (it takes what the others leave). The outlets keep the inlet's composition and state,
 * so a flow is the fraction flow / inlet flow of every component (the same scaling as the fractions). Negative flows, and
 * flows that add up to more than the inlet, are refused (BAD_INPUT). Inside a recycle loop, before it has converged, the
 * inlet may be short of the asked flow (the first pass starts from an empty tear stream): the flowsheet then calls the
 * block with `iterating`, the asked outlets share the whole inlet in proportion and the "rest" outlet gets none, and the
 * state says `limited`; the solver refuses a loop that converges so (src/flowsheet/flowsheet.js).
 */
function splitFlows(fl, n, what) {
  if (!Array.isArray(fl)) throw fail("BAD_INPUT", `${what}: give one total flow per outlet as a list, one of them "rest", e.g. [12, "rest"] (not the flows per component).`);
  if (fl.length !== n) throw fail("BAD_INPUT", `${what}: ${fl.length} flow${fl.length === 1 ? "" : "s"} for ${n} outlets.`);
  const rest = fl.map((v, i) => (v === "rest" ? i : -1)).filter(i => i >= 0);
  if (rest.length !== 1) throw fail("BAD_INPUT", `${what}: exactly one outlet takes "rest" (what the others leave of the inlet); got ${rest.length}.`);
  const vals = fl.map((v, i) => (v === "rest" ? 0 : num(v, `${what}, outlet ${i + 1}`, { min: 0 })));
  return { flows: vals, rest: rest[0] };
}

const SPLIT_SPECS = ["fractions", "flow_kmol_h", "flow_kg_h"];

registerUnit({
  type: "splitter", label: "Splitter", ownMethod: null, inlets: [{ port: "in", min: 1, max: Infinity }], outlets: [{ port: "out", min: 2, max: Infinity }],
  specKeys: SPLIT_SPECS,
  checkSpec(spec, { outletCount }) {
    const given = SPLIT_SPECS.filter(k => spec[k] != null);
    if (given.length > 1) throw fail("BAD_INPUT", `Splitter: give one of fractions, flow_kmol_h or flow_kg_h (got ${given.join(" and ")}).`);
    if (given[0] === "flow_kmol_h" || given[0] === "flow_kg_h") {
      const unit = given[0] === "flow_kg_h" ? "kg/h" : "kmol/h";
      const v = spec[given[0]];
      return { by: unit, ...splitFlows(typeof v === "object" && !Array.isArray(v) ? v : asList(v), outletCount, `Splitter: ${given[0]}`) };
    }
    return { fractions: splitFractions(asList(spec.fractions), outletCount, "Splitter: fractions") };
  },
  solve({ sys, inlets, spec, iterating }) {
    const s = mixed(sys, inlets.in).stream;   // several inlets: mixed first
    if (!spec.by) return { outlets: { out: spec.fractions.map(f => scaleStream(s, f)) }, duty_kW: 0 };
    const kg = spec.by === "kg/h";
    const total = kg ? s.mass_kg_h : s.F_kmol_h;
    const asked = spec.flows.reduce((a, v) => a + v, 0);
    const fmt = v => +v.toPrecision(6);
    let fractions, limited = false;
    if (asked > total * (1 + 1e-9) + 1e-12) {
      if (!iterating) {
        throw fail("BAD_INPUT", `Splitter: the outlets asked take ${fmt(asked)} ${spec.by}, more than the inlet's ${fmt(total)} ${spec.by}; lower the asked flow${spec.flows.filter(v => v > 0).length > 1 ? "s" : ""} or give fractions.`,
          { asked, available: total, unit: spec.by });
      }
      // a loop that has not converged yet: share the inlet in proportion, the "rest" outlet empty (refused if it converges so)
      limited = true;
      fractions = spec.flows.map(v => v / asked);
    } else {
      fractions = spec.flows.map(v => (total > 0 ? v / Math.max(total, asked) : 0));
      fractions[spec.rest] = Math.max(0, 1 - fractions.reduce((a, v) => a + v, 0));
    }
    return { outlets: { out: fractions.map(f => scaleStream(s, f)) }, duty_kW: 0,
      state: { by: spec.by, asked: spec.flows.map((v, i) => (i === spec.rest ? "rest" : v)), inlet: total, fractions, ...(limited ? { limited: true } : {}) } };
  },
});

registerUnit({
  type: "separator", label: "Component separator", duty: true, inlets: [{ port: "in", min: 1, max: Infinity }], outlets: [{ port: "out", min: 2, max: Infinity }],
  specKeys: ["fractions", "outlets"],
  checkSpec(spec, { sys, outletCount }) {
    const fr = spec.fractions;
    if (!fr || typeof fr !== "object" || Array.isArray(fr)) throw fail("BAD_INPUT", "Component separator: give the split fractions per component, e.g. { fractions: { ethanol: [0.95, \"rest\"], water: [0.02, \"rest\"] } }.");
    const byId = new Map();
    for (const [key, v] of Object.entries(fr)) {
      let id;
      try { id = findComponent(key, sys.userData); } catch (e) { throw fail("BAD_INPUT", `Component separator: ${e.message}`); }
      const i = sys.ids.indexOf(id);
      if (i < 0) throw fail("BAD_INPUT", `Component separator: ${key} is not a component of this system (${sys.ids.join(", ")}).`);
      byId.set(sys.ids[i], splitFractions(asList(v), outletCount, `Component separator: fractions of ${sys.names[i]}`));
    }
    const missing = sys.ids.filter(id => !byId.has(id));
    if (missing.length) throw fail("BAD_INPUT", `Component separator: give split fractions for every component; missing: ${missing.map(id => sys.names[sys.ids.indexOf(id)]).join(", ")}.`);
    const conds = asList(spec.outlets);
    if (conds.length && conds.length !== outletCount) throw fail("BAD_INPUT", `Component separator: ${conds.length} outlet conditions for ${outletCount} outlets.`);
    return {
      fractions: sys.ids.map(id => byId.get(id)),   // [component][outlet]
      outlets: conds.map((c, k) => (c == null ? null : flashConditions(c, `Component separator, outlet ${k + 1}`, { duty: false }))),
    };
  },
  solve({ sys, inlets, spec, outletCount }) {
    const s = mixed(sys, inlets.in).stream;   // several inlets: mixed first
    const outs = [];
    for (let k = 0; k < outletCount; k++) {
      const flows = s.flows.map((v, i) => v * spec.fractions[i][k]);
      const c = spec.outlets[k] ?? { T_K: s.T_K, P_kPa: s.P_kPa };   // default: the inlet's T and P
      outs.push(stream(sys, { flow_kmol_h: flows, ...c }));
    }
    // the duty that closes the energy balance of the black-box separation
    return { outlets: { out: outs }, duty_kW: sumH(outs) - (s.H_kW ?? 0) };
  },
});

registerUnit({
  type: "flash", label: "Flash drum", duty: true, dutySpec: true, inlets: [{ port: "in", min: 1, max: Infinity }],
  outlets: [{ port: "vapour" }, { port: "liquid" }, { port: "liquid2", optional: true, label: "second liquid" }],
  specKeys: ["T_K", "P_kPa", "VF", "duty_kW"],
  checkSpec(spec) { return flashConditions(spec, "Flash drum"); },
  solve({ sys, inlets, spec, outletCount }) {
    const ins = inlets.in;
    const all = outletAt(sys, sumFlows(sys, ins), sumH(ins), spec);
    const notes = [];
    const liquids = all.phases.filter(p => p.type === "liquid").length;
    if (liquids > 1 && outletCount < 3) notes.push("The drum holds two liquids; connect the liquid2 outlet to take the second one apart (now both leave by liquid).");
    const outlets = { vapour: phaseStream(all, "vapour") };
    // an inert solid (src/equilibrium/inert-solids.js) leaves with the liquid, as a slurry; a separator after the
    // drum can take it out (a filter)
    const solid = all.phases.some(p => p.type === "solid") ? solidPicks(all) : null;
    if (solid) {
      if (liquids > 1 && outletCount < 3) {
        outlets.liquid = phasesStream(all, [["liquid", 0], ["liquid", 1], ...solid]);
      } else {
        outlets.liquid = phasesStream(all, [["liquid", 0], ...solid]);
        if (outletCount >= 3) outlets.liquid2 = phaseStream(all, "liquid", 1);
      }
      if (liquids > 0 || all.phases.some(p => p.type === "vapour")) notes.push(all.phases.some(p => p.type === "solid" && p.equilibrium) ? "The crystals leave with the liquid outlet, as a slurry (a Crystallizer separates them)." : "The inert solid leaves with the liquid outlet.");
    } else if (liquids > 1 && outletCount < 3) {
      const l1 = phaseStream(all, "liquid", 0), l2 = phaseStream(all, "liquid", 1);
      outlets.liquid = stream(sys, { flow_kmol_h: l1.flows.map((v, i) => v + l2.flows[i]), T_K: all.T_K, P_kPa: all.P_kPa });
    } else {
      outlets.liquid = phaseStream(all, "liquid", 0);
      if (outletCount >= 3) outlets.liquid2 = phaseStream(all, "liquid", 1);
    }
    const out = Object.values(outlets);
    // what stands behind the two liquids (proposal 0019, section 3): measured, predicted only, or contradicted
    const liq = all.phases.filter(p => p.type === "liquid");
    const arr = p => (Array.isArray(p.composition) ? p.composition : sys.ids.map(id => p.composition?.[id] ?? 0));
    const two = liq.length === 2 && sys.kind !== "eos" && sys.ids ? twoLiquidStatements(sys, arr(liq[0]), arr(liq[1]), all.T_K, all.P_kPa) : [];
    const warnings = two.filter(t => t.two_liquids !== "measured").map(t => ({ code: "TWO_LIQUIDS", message: t.message,
      ...(t.two_liquids === "predicted-contradicted" ? { remedy: "Choose another parameter set (Library) or another model for this pair." } : {}) }));
    notes.push(...two.filter(t => t.two_liquids === "measured").map(t => t.message));
    return { outlets, duty_kW: sumH(out) - sumH(ins), notes, ...(warnings.length ? { warnings } : {}),
      state: { T_K: all.T_K, P_kPa: all.P_kPa, VF: all.VF, ...(two.length ? { two_liquids: two.map(({ message, ...q }) => q) } : {}) } };
  },
});

registerUnit({
  type: "heater", label: "Heater / cooler", duty: true, dutySpec: true, inlets: [{ port: "in", min: 1, max: Infinity }], outlets: [{ port: "out" }],
  // design: the specification a rated heater came from, kept by the workbench to go back to (not used here)
  specKeys: ["T_K", "duty_kW", "VF", "A_m2", "P_kPa", "dP_kPa", "sizing", "design"],
  checkSpec(spec) {
    // the outlet: T_K, duty_kW or VF, at P_kPa or the inlet pressure minus dP_kPa; or T_K and VF
    const has = k => spec[k] !== undefined && spec[k] !== null;
    const given = ["T_K", "duty_kW", "VF", "A_m2"].filter(has);
    const TVF = given.length === 2 && has("T_K") && has("VF");
    if (!(given.length === 1 || TVF)) throw fail("BAD_INPUT", `Heater: give the outlet temperature T_K, the duty duty_kW or the vapour fraction VF (or T_K and VF together), or the area A_m2 of an existing exchanger with its sizing (rating) (got ${given.join(", ") || "none"}).`);
    if (has("P_kPa") && has("dP_kPa")) throw fail("BAD_INPUT", "Heater: give the outlet pressure P_kPa or the pressure drop dP_kPa, not both.");
    if (TVF && (has("P_kPa") || has("dP_kPa"))) throw fail("BAD_INPUT", "Heater: T_K and VF fix the outlet pressure; leave out P_kPa and dP_kPa.");
    const c = {};
    if (has("T_K")) c.T_K = num(spec.T_K, "Heater: T_K", { positive: true });
    if (has("duty_kW")) c.duty_kW = num(spec.duty_kW, "Heater: duty_kW");
    if (has("VF")) { c.VF = num(spec.VF, "Heater: VF", { min: 0 }); if (c.VF > 1) throw fail("BAD_INPUT", `Heater: VF must be between 0 and 1 (got ${spec.VF}).`); }
    if (has("P_kPa")) c.P_kPa = num(spec.P_kPa, "Heater: P_kPa", { positive: true });
    if (has("A_m2")) {
      c.A_m2 = num(spec.A_m2, "Heater: A_m2", { positive: true });
      const z = spec.sizing;
      if (!z?.utility || z.utility.kind === "electric" || z.U == null) throw fail("BAD_INPUT", "Heater: rating an exchanger of a given area (A_m2) needs its sizing: a utility (steam, water or a fluid) and U.");
    }
    const sizing = checkSizing(spec.sizing, "Heater");
    checkTubes(sizing?.U, has("A_m2"), "Heater");
    if (wantsDrop(sizing?.U) && (has("P_kPa") || TVF)) throw fail("BAD_INPUT", "Heater: the calculated pressure drop of the tubes sets the outlet pressure: leave out P_kPa (and VF beside T_K), or keep the drop only shown (dP: \"given\").");
    return { ...c, dP_kPa: has("dP_kPa") ? num(spec.dP_kPa, "Heater: dP_kPa", { min: 0 }) : 0, sizing };
  },
  solve({ sys, inlets, spec, iterating, restart }) {
    const s = mixed(sys, inlets.in).stream;   // several inlets: mixed first
    const { dP_kPa, sizing, ...c } = spec, run = usesTubes(sizing?.U) ? { iterating, start: restart ?? undefined } : {};
    if (c.A_m2 != null) return rateHeater(sys, s, c.P_kPa != null ? s.P_kPa - c.P_kPa : dP_kPa, c.A_m2, sizing, run);
    if (wantsDrop(sizing?.U) && s.F_kmol_h > 0) return settleDrop(x => {
      const r = designHeater(sys, s, { ...c, P_kPa: s.P_kPa - x }, x, { ...sizing, U: dropGiven(sizing.U) }, run), t = r.sizing.tubes;
      if (t && t.side !== (r.duty_kW > 0 ? "cold" : "hot")) throw fail("BAD_INPUT", "Heater: the utility is in the tubes: its pressure drop is shown, but it cannot replace the stream's. Leave dP: \"calculated\" out.");
      return { value: r, tubes: t ?? { dP_kPa: { total: 0 } } };   // no duty: nothing is sized, nothing lost
    }, s.P_kPa, { start: restart?.dP_kPa, iterating });
    return designHeater(sys, s, c, dP_kPa, sizing, run);
  },
});

/** The heater with an outlet specification c; dP_kPa: the pressure drop. */
function designHeater(sys, s, c, dP_kPa, sizing, run = {}) {
  c = { ...c };
  if (c.P_kPa == null && !(c.T_K != null && c.VF != null)) c.P_kPa = s.P_kPa - dP_kPa;   // T and VF fix P themselves
  if (c.P_kPa != null && !(c.P_kPa > 0)) throw fail("BAD_INPUT", `Heater: the pressure drop (${dP_kPa} kPa) is larger than the inlet pressure (${s.P_kPa} kPa).`);
  const out = outletAt(sys, s.flows, s.H_kW ?? 0, c);
  const duty = (out.H_kW ?? 0) - (s.H_kW ?? 0);
  const size = sizing ? sizeHeater(sys, s, out, duty, sizing, run) : null;
  return { outlets: { out }, duty_kW: duty, ...(size ? { sizing: size, ...tubeWarnings(size), ...tubeRun(size, Math.abs(duty)) } : {}) };
}

registerUnit({
  type: "product", label: "Product", ownMethod: null, crystals: true, inlets: [{ port: "in" }], outlets: [],
  specKeys: [],
  checkSpec() { return {}; },
  solve() { return { outlets: {}, duty_kW: 0 }; },
});

/**
 * The heater's optional sizing: { utility: { kind: "steam" | "water" | "fluid" | "electric", ... }, U, arrangement,
 * shells, zones } (src/units/heat-exchange.js). Checked here, used after the outlet is known.
 */
function checkSizing(z, who) {
  if (z == null) return null;
  if (typeof z !== "object" || Array.isArray(z)) throw fail("BAD_INPUT", `${who}: sizing must be an object such as { utility: { kind: "steam", P_kPa: 500 }, U: { service: "steam-water-oil" } }.`);
  const known = ["utility", "U", "arrangement", "shells", "zones"];
  const bad = Object.keys(z).filter(k => !known.includes(k));
  if (bad.length) throw fail("BAD_INPUT", `${who}: sizing: unknown key${bad.length > 1 ? "s" : ""} ${bad.join(", ")}. Known: ${known.join(", ")}.`);
  if (!z.utility || typeof z.utility !== "object") throw fail("BAD_INPUT", `${who}: sizing needs a utility, e.g. { kind: "steam", P_kPa: 500 }, { kind: "water", T_in_K, T_out_K } or { kind: "electric" }.`);
  if (!["steam", "water", "fluid", "electric"].includes(z.utility.kind)) throw fail("BAD_INPUT", `${who}: sizing: unknown utility "${z.utility.kind}". Known: steam, water, fluid, electric.`);
  if (z.arrangement != null && !ARRANGEMENTS.includes(z.arrangement)) throw fail("BAD_INPUT", `${who}: sizing: unknown arrangement "${z.arrangement}". Known: ${ARRANGEMENTS.join(", ")}.`);
  return JSON.parse(JSON.stringify(z));
}

/** A U with a calculated tube side, checked before anything is solved: the length of the tubes goes with a given area, and only with it. */
function checkTubes(U, rated, who) {
  if (!usesTubes(U)) return;
  const r = tubeRoute(namedSides(U, true));
  if (rated && r.length_m == null) throw fail("BAD_INPUT", `${who}: rating with calculated tubes needs their length (tubes.length_m).`);
  if (!rated && r.length_m != null) throw fail("BAD_INPUT", `${who}: the length of the tubes follows from the duty: leave tubes.length_m out, or rate the exchanger with its area A_m2.`);
}

/** The area and utility of a heater (or cooler) from its inlet, outlet and duty. */
function sizeHeater(sys, inlet, out, duty, z, run = {}) {
  if (Math.abs(duty) < 1e-9) return { note: "No duty: nothing to size." };
  if (z.utility.kind === "electric") {
    if (duty < 0) throw fail("BAD_INPUT", "Heater: electric heating cannot cool; choose water or a fluid of your own.");
    return { utility: { kind: "electric", power_kW: duty }, area_m2: null, note: "Electric heating: the power is the duty; no heat-transfer area." };
  }
  const proc = { stream: inlet, dP_kPa: Math.max(0, inlet.P_kPa - out.P_kPa) };
  const hx = exchangerArea(sys, {
    ...run, duty_kW: Math.abs(duty), U: namedSides(z.U, duty > 0) ?? undefined, arrangement: z.arrangement, shells: z.shells, zones: z.zones,
    ...(duty > 0 ? { hot: { utility: z.utility }, cold: proc } : { hot: proc, cold: { utility: z.utility } }),
  });
  return summary(hx);
}

/**
 * A heater rated (proposal 0013, step 8): the area, U and the utility give the outlet. The utility heats when it enters
 * hotter than the process stream (steam always heats), else it cools.
 */
function rateHeater(sys, inlet, dP, A, z, run = {}) {
  // no flow (an empty recycle at its start): nothing is exchanged
  if (!(inlet.F_kmol_h > 0)) return { outlets: { out: stream(sys, { flow_kmol_h: inlet.flows, T_K: inlet.T_K ?? 298.15, P_kPa: Math.max(1e-3, (inlet.P_kPa ?? 101.325) - dP) }) }, duty_kW: 0, notes: ["No flow: nothing is exchanged."] };
  if (!(dP >= 0 && inlet.P_kPa - dP > 0)) throw fail("BAD_INPUT", `Heater: the outlet pressure must lie between 0 and the inlet pressure (${inlet.P_kPa} kPa).`);
  const ut = z.utility, Tu = ut.kind === "steam" ? Infinity : ut.T_K ?? ut.T_in_K;
  const heat = Tu > inlet.T_K;
  const proc = { stream: inlet, dP_kPa: dP }, util = { utility: ut };
  const hx = exchangerRating(sys, { ...run, area_m2: A, U: namedSides(z.U, heat), arrangement: z.arrangement, shells: z.shells, zones: z.zones,
    ...(heat ? { hot: util, cold: proc } : { hot: proc, cold: util }) });
  const out = heat ? hx.outlets.cold : hx.outlets.hot;
  return { outlets: { out }, duty_kW: (out.H_kW ?? 0) - (inlet.H_kW ?? 0), sizing: summary(hx), ...tubeWarnings(hx), ...tubeRun(hx, hx.duty_kW) };
}

/**
 * Calculated tubes inside a flowsheet run: where the next calculation of the block may start (restart), and, inside a recycle that has not converged, a state
 * that holds only on the way (./exchanger-tubes.js): the flowsheet refuses a loop that converges so (state.passing).
 */
const tubeRun = (z, duty_kW, state) => {
  if (!z?.tubes) return {};
  return { restart: { tubes: true, duty_kW, dP_kPa: z.tubes.dP_kPa?.total ?? 0 }, ...(z.tubes.passing ? { state: { ...state, passing: z.tubes.passing } } : {}) };
};

/** The warnings of the calculated tubes go with the block's; records outside their range are gathered by the caller. */
const tubeWarnings = r => { const w = (r.tubes?.warnings ?? []).filter(x => x.code !== "OUT_OF_RANGE"); return w.length ? { warnings: w.map(({ code, message }) => ({ code, message })) } : {}; };

/** What a block reports of a sizing (exchangerArea without its streams). */
const summary = hx => ({
  duty_kW: hx.duty_kW, area_m2: hx.area_m2, U_W_m2K: hx.U_W_m2K, U_how: hx.U_how, UA_kW_K: hx.UA_kW_K, dT_mean_K: hx.dT_mean_K,
  dT_min_K: hx.dT_min_K, dT_min_zones_K: hx.dT_min_zones_K, pinch: hx.pinch, F: hx.F, arrangement: hx.arrangement, shells: hx.shells, zones: hx.zones, hot: hx.hot, cold: hx.cold, notes: hx.notes,
  ...(hx.hot.kind !== "process" ? { utility: hx.hot } : hx.cold.kind !== "process" ? { utility: hx.cold } : {}),
  ...(hx.rating ? { rating: hx.rating } : {}),
  // a minimum approach: whether its duty came from the first guess or the search (decision 2026-12-01-01)
  ...(hx.approach ? { approach: hx.approach } : {}),
  ...(hx.tubes ? { tubes: hx.tubes } : {}),
});

// ---------------------------------------------------------------------------------------
// Proposal 0013: heat exchanger (two streams), valve, pump

// A_m2: rating (proposal 0013, step 8): the area of an existing exchanger, with U; the outlets follow
const HX_SPECS = ["T_hot_out_K", "T_cold_out_K", "VF_hot_out", "VF_cold_out", "duty_kW", "dTmin_K", "A_m2"];

registerUnit({
  type: "hx", label: "Heat exchanger", methodSides: true, inlets: [{ port: "hot", label: "hot" }, { port: "cold", label: "cold" }],
  outlets: [{ port: "hot", label: "hot" }, { port: "cold", label: "cold" }],
  // design: the specification a rated exchanger came from, kept by the workbench to go back to (not used here)
  specKeys: [...HX_SPECS, "dP_hot_kPa", "dP_cold_kPa", "U", "arrangement", "shells", "zones", "design"],
  checkSpec(spec) {
    const has = k => spec[k] !== undefined && spec[k] !== null;
    const given = HX_SPECS.filter(has);
    if (given.length !== 1) throw fail("BAD_INPUT", `Heat exchanger: give one of the hot outlet T_hot_out_K, the cold outlet T_cold_out_K, a vapour fraction VF_hot_out or VF_cold_out, the duty duty_kW, the minimum approach dTmin_K, or the area A_m2 of an existing exchanger (rating, with U) (got ${given.join(", ") || "none"}).`);
    const c = { kind: given[0] };
    const k = given[0];
    if (k.startsWith("VF")) { c.value = num(spec[k], `Heat exchanger: ${k}`, { min: 0 }); if (c.value > 1) throw fail("BAD_INPUT", `Heat exchanger: ${k} must be between 0 and 1 (got ${spec[k]}).`); }
    else c.value = num(spec[k], `Heat exchanger: ${k}`, { positive: true });
    for (const d of ["dP_hot_kPa", "dP_cold_kPa"]) c[d] = has(d) ? num(spec[d], `Heat exchanger: ${d}`, { min: 0 }) : 0;
    c.sizing = spec.U != null || spec.arrangement != null ? { U: spec.U, arrangement: spec.arrangement, shells: spec.shells, zones: spec.zones } : { zones: spec.zones };
    if (c.sizing.arrangement != null && !ARRANGEMENTS.includes(c.sizing.arrangement)) throw fail("BAD_INPUT", `Heat exchanger: unknown arrangement "${c.sizing.arrangement}". Known: ${ARRANGEMENTS.join(", ")}.`);
    if (k === "A_m2" && spec.U == null) throw fail("BAD_INPUT", "Heat exchanger: rating an exchanger of a given area (A_m2) needs U: a service, film coefficients or a value.");
    if (usesTubes(spec.U) && (spec.U.film.process || spec.U.film.utility)) throw fail("BAD_INPUT", "Heat exchanger: name the two sides hot and cold.");
    checkTubes(spec.U, k === "A_m2", "Heat exchanger");
    return c;
  },
  solve({ sys, inlets, spec, sides, iterating, restart }) {
    const hot = inlets.hot[0], cold = inlets.cold[0];
    const sh = sides?.hot ?? sys, sc = sides?.cold ?? sys;   // each side in a method of its own, where it has one
    // a side without flow (an empty recycle at its start): nothing is exchanged, the streams pass at their outlet pressures
    if (!(hot.F_kmol_h > 0) || !(cold.F_kmol_h > 0)) {
      const pass = (sys, s, dP) => (s.F_kmol_h > 0 ? stream(sys, { flow_kmol_h: s.flows, P_kPa: s.P_kPa - dP, H_kW: s.H_kW }) : stream(sys, { flow_kmol_h: s.flows, T_K: s.T_K ?? 298.15, P_kPa: (s.P_kPa ?? 101.325) - dP }));
      return { outlets: { hot: pass(sh, hot, spec.dP_hot_kPa), cold: pass(sc, cold, spec.dP_cold_kPa) }, duty_kW: 0,
        notes: [`The ${!(hot.F_kmol_h > 0) ? "hot" : "cold"} side has no flow: nothing is exchanged.`], state: { duty_kW: 0 } };
    }
    const base = q => ({
      ...spec.sizing, ...(usesTubes(spec.sizing.U) ? { iterating, start: restart ?? undefined } : {}), ...(q != null ? { duty_kW: q } : {}),
      hot: { stream: hot, ...(sides ? { sys: sh } : {}), dP_kPa: spec.dP_hot_kPa, ...(spec.kind === "T_hot_out_K" ? { T_out_K: spec.value } : spec.kind === "VF_hot_out" ? { VF_out: spec.value } : {}) },
      cold: { stream: cold, ...(sides ? { sys: sc } : {}), dP_kPa: spec.dP_cold_kPa, ...(spec.kind === "T_cold_out_K" ? { T_out_K: spec.value } : spec.kind === "VF_cold_out" ? { VF_out: spec.value } : {}) },
    });
    if (!(hot.T_K > cold.T_K)) throw fail("BAD_INPUT", `Heat exchanger: the hot inlet (${+(hot.T_K - 273.15).toFixed(2)} °C) must be hotter than the cold inlet (${+(cold.T_K - 273.15).toFixed(2)} °C); swap the streams.`);
    let hx;
    if (spec.kind === "duty_kW") hx = exchangerArea(sys, base(spec.value));
    else if (spec.kind === "dTmin_K") hx = exchangerApproach(sys, { ...base(null), dTmin_K: spec.value });
    else if (spec.kind === "A_m2") hx = exchangerRating(sys, { ...base(null), area_m2: spec.value });
    else hx = exchangerArea(sys, base(null));
    return { outlets: { hot: hx.outlets.hot, cold: hx.outlets.cold }, duty_kW: 0, sizing: summary(hx), state: { duty_kW: hx.duty_kW }, ...tubeWarnings(hx), ...tubeRun(hx, hx.duty_kW, { duty_kW: hx.duty_kW }) };
  },
});

registerUnit({
  type: "valve", label: "Valve", inlets: [{ port: "in" }], outlets: [{ port: "out" }],
  specKeys: ["P_kPa", "dP_kPa"],
  checkSpec(spec) { return pressureSpec(spec, "Valve"); },
  solve({ sys, inlets, spec }) {
    const s = inlets.in[0];
    const P = spec.P_kPa ?? s.P_kPa - spec.dP_kPa;
    if (!(P > 0)) throw fail("BAD_INPUT", `Valve: the pressure drop (${spec.dP_kPa} kPa) is larger than the inlet pressure (${s.P_kPa} kPa).`);
    if (P > s.P_kPa + 1e-9) throw fail("BAD_INPUT", `Valve: the outlet pressure (${P} kPa) is above the inlet pressure (${s.P_kPa} kPa); a valve only lowers the pressure (a pump or compressor raises it).`);
    const out = s.F_kmol_h > 0 ? stream(sys, { flow_kmol_h: s.flows, P_kPa: P, H_kW: s.H_kW }) : stream(sys, { flow_kmol_h: s.flows, T_K: s.T_K, P_kPa: P });
    const notes = out.VF != null && s.VF != null && out.VF > s.VF + 1e-6 ? [`Part of the liquid flashes across the valve: vapour fraction ${+s.VF.toFixed(4)} to ${+out.VF.toFixed(4)}.`] : [];
    // an ideal gas keeps its temperature through a throttle (no Joule-Thomson effect): said when a vapour is throttled
    // with an activity model's ideal-gas vapour, as real gases cool (or warm)
    if (sys.kind !== "eos" && (sys.vapour ?? "ideal") === "ideal" && (s.VF ?? 0) > 1e-9) {
      notes.push("The vapour is an ideal gas in this method, so it does not cool across the valve (no Joule-Thomson effect); for a gas, choose Peng–Robinson or SRK, or a Peng–Robinson or SRK vapour.");
    }
    return { outlets: { out }, duty_kW: 0, notes };
  },
});

/** A component without a liquid density is left out of the pump's volume up to this mole fraction in the liquid (the
 * maintainer, 2026-11-06: "a stated approximation with a warning"; this project's choice of limit). */
export const PUMP_DILUTE = 0.01;

/** The pump's typical efficiency (see the file header): the low end of the NC State Extension's target range. */
export const PUMP_EFFICIENCY = 0.75;

registerUnit({
  type: "pump", label: "Pump", duty: true, energy: "work", inlets: [{ port: "in" }], outlets: [{ port: "out" }],
  specKeys: ["P_kPa", "dP_kPa", "efficiency"],
  checkSpec(spec) {
    const c = pressureSpec(spec, "Pump");
    const eta = spec.efficiency == null ? PUMP_EFFICIENCY : num(spec.efficiency, "Pump: efficiency", { positive: true });
    if (eta > 1) throw fail("BAD_INPUT", `Pump: the efficiency is a fraction, at most 1 (got ${spec.efficiency}); 75 % is 0.75.`);
    return { ...c, efficiency: eta, typical: spec.efficiency == null };
  },
  solve({ sys, inlets, spec }) {
    const s = inlets.in[0];
    const P = spec.P_kPa ?? s.P_kPa + spec.dP_kPa;
    if (!(P >= s.P_kPa)) throw fail("BAD_INPUT", `Pump: the outlet pressure (${P} kPa) is below the inlet pressure (${s.P_kPa} kPa); a pump raises the pressure (a valve lowers it).`);
    if (!(s.F_kmol_h > 0)) return { outlets: { out: stream(sys, { flow_kmol_h: s.flows, T_K: s.T_K, P_kPa: P }) }, duty_kW: 0, notes: ["No flow: no power."] };
    if (s.VF == null || s.VF > 1e-6 || s.phases.some(p => p.type === "vapour" && p.fraction > 1e-6)) {
      throw fail("BAD_INPUT", `Pump: a pump needs a liquid; its inlet has a vapour fraction of ${+(s.VF ?? 1).toFixed(4)}. Cool or condense it first, or use a compressor for a gas.`);
    }
    // volume flow of the liquid, m³/s: the molar volumes of the components add up (their liquid-density records). Only
    // the liquid phase counts: solids ride along and do not enter the power, as in DWSIM's pump (the maintainer,
    // 2026-11-06; Pump.vb, branch "windows", lines 686-687, the overall liquid phase's density and volume flow)
    const T = s.T_K;
    const liquids = s.phases.filter(p => p.type === "liquid" && p.fraction > 0);
    const nL = s.components.map((_, i) => liquids.reduce((a, p) => a + s.F_kmol_h * p.fraction * p.composition[i], 0));
    const FL = nL.reduce((a, v) => a + v, 0);
    const solid = s.phases.some(p => p.type === "solid" && p.fraction > 1e-12);
    if (!(FL > 0)) throw fail("BAD_INPUT", "Pump: the inlet has no liquid (only solid); a pump needs a liquid to carry it.");
    let V = 0;
    const left = [], x = nL.map(v => v / FL), salty = sys.solution?.(T, x);   // water with salts, acids or caustic: src/thermo/electrolyte/solution.js
    if (salty) V = FL * x.reduce((a, v, i) => a + v * sys.MW[i], 0) / salty.rho / 3600; else s.components.forEach((id, i) => {
      const n = nL[i];
      if (!(n > 0)) return;
      const c = pure(id, { userData: sys.userData });
      let rho;
      try { rho = c.property("liquidDensity", T); } catch (e) {
        // a dilute component without a liquid density (dissolved terephthalic acid in water): left out of the volume,
        // a stated approximation (the maintainer, 2026-11-06); its volume share is about its mole fraction
        if (n / FL <= PUMP_DILUTE) { left.push({ name: c.name, x: n / FL, why: e.message.split(" (searched")[0].replace(/\.$/, "") }); return; }
        e.message = `Pump: the volume flow needs the liquid density of ${c.name}: ${e.message}`; throw e;
      }
      V += n * c.MW / rho / 3600;   // kmol/h × kg/kmol / (kg/m³) / (s/h)
    });
    const W = V * (P - s.P_kPa) / spec.efficiency;   // m³/s × kPa = kW
    const out = stream(sys, { flow_kmol_h: s.flows, P_kPa: P, H_kW: s.H_kW + W });
    const vol = `Volume flow ${+(V * 3600).toPrecision(5)} m³/h from ${salty ? `the density of the solution, ${salty.rho.toFixed(0)} kg/m³` : "the liquid densities"}${solid ? " (the liquid only; the solid rides along)" : ""}.`;
    const notes = [spec.typical ? `Efficiency ${spec.efficiency * 100} % (a typical value; give the pump's own). ${vol}` : vol];
    const warnings = solutionWarnings(salty?.notes, ["rho"]);
    if (solid) warnings.push({ code: "SLURRY", message: "The inlet carries a solid: the power uses the liquid's density and volume flow only, and ignores the slurry's rheology (its viscosity and settling), which can raise the power of a real slurry pump.", remedy: "Check the power with the pump supplier's slurry data." });
    for (const l of left) warnings.push({ code: "DENSITY_MISSING", message: `${l.name} (mole fraction ${+l.x.toPrecision(3)} in the liquid) has no liquid density here (${l.why}); it is left out of the liquid volume, an approximation of about its mole fraction in the power.`, remedy: `Give a liquid density of ${l.name} in My data.` });
    return { outlets: { out }, duty_kW: W, notes, ...(warnings.length ? { warnings } : {}), state: { power_kW: W, efficiency: spec.efficiency, volume_m3_h: V * 3600, dP_kPa: P - s.P_kPa, ...(salty ? { density_kg_m3: salty.rho } : {}) } };
  },
});

/** Typical isentropic efficiencies of the compressor and the expander (see the file header, NETL 2019). */
export const COMPRESSOR_EFFICIENCY = 0.75;
export const EXPANDER_EFFICIENCY = 0.8;
const TURBO = { compressor: { label: "Compressor", up: true, eta: COMPRESSOR_EFFICIENCY }, expander: { label: "Expander", up: false, eta: EXPANDER_EFFICIENCY } };

for (const [type, t] of Object.entries(TURBO)) {
  registerUnit({
    type, label: t.label, duty: true, energy: "work", inlets: [{ port: "in" }], outlets: [{ port: "out" }],
    specKeys: ["P_kPa", "dP_kPa", "ratio", "efficiency"],
    checkSpec(spec) {
      const has = k => spec[k] !== undefined && spec[k] !== null;
      const given = ["P_kPa", "dP_kPa", "ratio"].filter(has);
      if (given.length !== 1) throw fail("BAD_INPUT", `${t.label}: give one of the outlet pressure P_kPa, the pressure ${t.up ? "rise" : "drop"} dP_kPa or the pressure ratio (outlet over inlet) (got ${given.join(", ") || "none"}).`);
      const c = { [given[0]]: num(spec[given[0]], `${t.label}: ${given[0]}`, given[0] === "dP_kPa" ? { min: 0 } : { positive: true }) };
      if (c.ratio != null && (t.up ? c.ratio < 1 : c.ratio > 1)) throw fail("BAD_INPUT", `${t.label}: the pressure ratio is the outlet over the inlet pressure, so it is ${t.up ? "at least" : "at most"} 1 (got ${spec.ratio}).`);
      const eta = spec.efficiency == null ? t.eta : num(spec.efficiency, `${t.label}: efficiency`, { positive: true });
      if (eta > 1) throw fail("BAD_INPUT", `${t.label}: the efficiency is a fraction, at most 1 (got ${spec.efficiency}); 75 % is 0.75.`);
      return { ...c, efficiency: eta, typical: spec.efficiency == null };
    },
    solve({ sys, inlets, spec }) {
      const s = inlets.in[0];
      const P = spec.P_kPa ?? (spec.ratio != null ? s.P_kPa * spec.ratio : t.up ? s.P_kPa + spec.dP_kPa : s.P_kPa - spec.dP_kPa);
      if (!(P > 0)) throw fail("BAD_INPUT", `${t.label}: the pressure drop (${spec.dP_kPa} kPa) is larger than the inlet pressure (${s.P_kPa} kPa).`);
      if (t.up ? P < s.P_kPa - 1e-9 : P > s.P_kPa + 1e-9) {
        throw fail("BAD_INPUT", `${t.label}: the outlet pressure (${+P.toPrecision(6)} kPa) is ${t.up ? "below" : "above"} the inlet pressure (${s.P_kPa} kPa); ${t.up ? "a compressor raises the pressure (an expander or a valve lowers it)" : "an expander lowers the pressure (a compressor raises it)"}.`);
      }
      if (!(s.F_kmol_h > 0)) return { outlets: { out: stream(sys, { flow_kmol_h: s.flows, T_K: s.T_K, P_kPa: P }) }, duty_kW: 0, notes: ["No flow: no power."] };
      const liquid = s.phases.filter(p => p.type !== "vapour").reduce((a, p) => a + p.fraction, 0);
      if (liquid > 1e-6) {
        throw fail("BAD_INPUT", `${t.label}: ${t.up ? "a compressor" : "an expander"} takes a gas; its inlet is ${+(liquid * 100).toPrecision(3)} % liquid (vapour fraction ${+(s.VF ?? 0).toFixed(4)}). Heat it or separate the liquid first${t.up ? ", or use a pump for a liquid" : ""}.`);
      }
      // the inlet's molar entropy, from its phases (one vapour here)
      let s1 = 0;
      for (const p of s.phases) s1 += p.fraction * sys.phase(p.type, s.T_K, s.P_kPa, p.composition, { entropy: true }).s_J_molK;
      const iso = sys.flash({ z: s.z, P, S: s1 });
      const ws = iso.H_J_mol - s.h_J_mol;                       // J/mol
      const w = t.up ? ws / spec.efficiency : spec.efficiency * ws;
      const W = w * s.F_kmol_h / 3600;                          // kmol/h × J/mol = kW × 3600
      const out = stream(sys, { flow_kmol_h: s.flows, P_kPa: P, H_kW: s.H_kW + W });
      const notes = [];
      if (spec.typical) notes.push(`Isentropic efficiency ${spec.efficiency * 100} % (a typical value; give the machine's own).`);
      if (iso.VF < 1 - 1e-6) notes.push(`Liquid forms along the isentropic path (vapour fraction ${+iso.VF.toFixed(4)} at ${+(iso.T - 273.15).toFixed(2)} °C)${out.VF != null && out.VF < 1 - 1e-6 ? `, and at the outlet (vapour fraction ${+out.VF.toFixed(4)})` : ""}: a real machine may not take it.`);
      if (sys.kind !== "eos" && (sys.vapour ?? "ideal") === "ideal") notes.push("The vapour is an ideal gas in this method; for a gas at pressure, choose Peng–Robinson or SRK, or a Peng–Robinson or SRK vapour.");
      return {
        outlets: { out }, duty_kW: W, notes,
        state: { power_kW: W, efficiency: spec.efficiency, isentropic_T_K: iso.T, isentropic_VF: iso.VF, isentropic_power_kW: ws * s.F_kmol_h / 3600, ratio: P / s.P_kPa, dP_kPa: P - s.P_kPa },
      };
    },
  });
}

/** One of P_kPa (outlet) or dP_kPa (the change) for a valve or a pump. */
function pressureSpec(spec, who) {
  const has = k => spec[k] !== undefined && spec[k] !== null;
  if (has("P_kPa") === has("dP_kPa")) throw fail("BAD_INPUT", `${who}: give the outlet pressure P_kPa or the pressure ${who === "Valve" ? "drop" : "rise"} dP_kPa (one of them).`);
  return has("P_kPa") ? { P_kPa: num(spec.P_kPa, `${who}: P_kPa`, { positive: true }) } : { dP_kPa: num(spec.dP_kPa, `${who}: dP_kPa`, { min: 0 }) };
}



// ---------------------------------------------------------------------------------------
// Degrees of freedom: how many specifications each block needs, how many are given, and what
// is missing or too much. Optional values with a default (a mixer's outlet pressure, a heater's
// pressure drop, a separator's outlet conditions) are not counted: the default fills them.

const hasKey = (spec, k) => spec?.[k] !== undefined && spec?.[k] !== null && spec?.[k] !== "";
const listOf = keys => keys.length === 1 ? keys[0] : `${keys.slice(0, -1).join(", ")} or ${keys[keys.length - 1]}`;

/** Two of `keys` (a flash state); `what` names them for the person. */
function twoOf(spec, keys, what) {
  const given = keys.filter(k => hasKey(spec, k));
  return {
    needed: 2, given: Math.min(given.length, 2) + Math.max(0, given.length - 2),
    missing: given.length < 2 ? [`${2 - given.length === 2 ? "two" : "one more"} of ${listOf(keys)} (${what})`] : [],
    extra: given.length > 2 ? [`only two of ${listOf(keys)} can be given (now ${given.join(", ")})`] : [],
  };
}

/** Fractions over n outlets: one value per outlet ("rest" for one of them); n - 1 are independent. */
function fractionsDof(fr, n, what, noun = "split fraction") {
  const list = Array.isArray(fr) ? fr : fr == null ? [] : [fr];
  const numbers = list.filter(v => v !== "rest" && v !== "" && v != null).length;
  if (list.length < n) {
    const k = n - list.length;
    return { needed: n - 1, given: Math.min(numbers, n - 1), extra: [],
      missing: [`${list.length ? `${k} more ` : ""}${noun}${n - (list.length ? list.length : 0) === 1 ? "" : "s"} for ${what} (one value per outlet, one ${noun === "split fraction" ? "may be" : "must be"} "rest")`] };
  }
  if (list.length > n) return { needed: n - 1, given: numbers, missing: [], extra: [`${what}: ${list.length} ${noun === "split fraction" ? "fraction" : "flow"}s for ${n} outlets`] };
  // one per outlet: the sum to 1 (or "rest") fixes the last; the specification check tests the sum
  return { needed: n - 1, given: n - 1, missing: [], extra: [] };
}

const DOF = {
  feed(spec, { sys }) {
    const n = sys?.n ?? 0;
    const flows = hasKey(spec, "flow_kmol_h") || hasKey(spec, "flow_kg_h");
    const en = FEED_ENERGY.filter(k => hasKey(spec, k));
    // P with an enthalpy or an entropy (one of four keys): two given, the pair checked by the feed's checkSpec
    const st = en.length ? { given: Math.min(1, en.length) + (hasKey(spec, "P_kPa") ? 1 : 0) + ["T_K", "VF"].filter(k => hasKey(spec, k)).length,
      missing: hasKey(spec, "P_kPa") ? [] : [`the pressure P_kPa (with ${en[0]})`],
      extra: [...(en.length > 1 ? [`only one of ${listOf(FEED_ENERGY)} can be given (now ${en.join(", ")})`] : []), ...["T_K", "VF"].filter(k => hasKey(spec, k)).map(k => `${k} cannot go with ${en[0]}: give P_kPa and ${en[0]}`)] }
      : twoOf(spec, ["T_K", "P_kPa", "VF"], "the feed's state");
    return {
      needed: n + 2, given: (flows ? n : 0) + st.given,
      missing: [...(flows ? [] : [`the flows of the ${n} components (flow_kmol_h or flow_kg_h)`]), ...st.missing],
      extra: [...(hasKey(spec, "flow_kmol_h") && hasKey(spec, "flow_kg_h") ? ["flow_kmol_h and flow_kg_h: give one"] : []), ...st.extra],
    };
  },
  mixer: () => ({ needed: 0, given: 0, missing: [], extra: [] }),
  splitter(spec, { outletCount }) {
    const given = SPLIT_SPECS.filter(k => hasKey(spec, k));
    if (given.length > 1) return { needed: outletCount - 1, given: outletCount - 1, missing: [], extra: [`give one of fractions, flow_kmol_h or flow_kg_h (now ${given.join(" and ")})`] };
    return fractionsDof(spec?.[given[0] ?? "fractions"], outletCount, "the outlets", given[0] && given[0] !== "fractions" ? "flow" : "split fraction");
  },
  separator(spec, { sys, outletCount }) {
    const fr = spec?.fractions && typeof spec.fractions === "object" && !Array.isArray(spec.fractions) ? spec.fractions : {};
    const out = { needed: 0, given: 0, missing: [], extra: [] };
    for (const [i, id] of (sys?.ids ?? []).entries()) {
      const key = Object.keys(fr).find(k => { try { return findComponent(k, sys.userData) === id; } catch { return false; } });
      const d = fractionsDof(key == null ? null : fr[key], outletCount, sys.names[i]);
      out.needed += d.needed; out.given += d.given; out.missing.push(...d.missing); out.extra.push(...d.extra);
    }
    return out;
  },
  flash: spec => twoOf(spec, ["T_K", "P_kPa", "VF", "duty_kW"], "the drum's conditions"),
  heater(spec) {
    const given = ["T_K", "duty_kW", "VF", "A_m2"].filter(k => hasKey(spec, k));
    const TVF = given.length === 2 && given.includes("T_K") && given.includes("VF");
    const extra = given.length > 1 && !TVF ? [`give one of T_K, duty_kW or VF, or the area A_m2 for rating (now ${given.join(", ")})`] : [];
    if (hasKey(spec, "P_kPa") && hasKey(spec, "dP_kPa")) extra.push("P_kPa and dP_kPa: give one");
    if (TVF && (hasKey(spec, "P_kPa") || hasKey(spec, "dP_kPa"))) extra.push("T_K and VF fix the pressure: leave out P_kPa and dP_kPa");
    return {
      needed: TVF ? 2 : 1, given: given.length + (extra.length && !TVF ? 0 : 0),
      missing: given.length ? [] : ["the outlet temperature T_K, the duty duty_kW, the vapour fraction VF, or the area A_m2 (rating)"], extra,
    };
  },
  product: () => ({ needed: 0, given: 0, missing: [], extra: [] }),
  hx(spec) {
    const given = HX_SPECS.filter(k => hasKey(spec, k));
    return { needed: 1, given: Math.min(1, given.length) + Math.max(0, given.length - 1),
      missing: given.length ? [] : ["one of the hot or cold outlet temperature, a vapour fraction, the duty, the minimum approach dTmin_K or the area A_m2 (rating)"],
      extra: given.length > 1 ? [`give one of them (now ${given.join(", ")})`] : [] };
  },
  valve: spec => onePressure(spec, "drop"),
  pump: spec => onePressure(spec, "rise"),
  compressor: spec => turboPressure(spec, "rise"),
  expander: spec => turboPressure(spec, "drop"),
};

function turboPressure(spec, word) {
  const given = ["P_kPa", "dP_kPa", "ratio"].filter(k => hasKey(spec, k));
  return { needed: 1, given: given.length, missing: given.length ? [] : [`the outlet pressure P_kPa, the pressure ${word} dP_kPa or the pressure ratio`],
    extra: given.length > 1 ? [`give one of them (now ${given.join(", ")})`] : [] };
}

function onePressure(spec, word) {
  const P = hasKey(spec, "P_kPa"), dP = hasKey(spec, "dP_kPa");
  return { needed: 1, given: (P ? 1 : 0) + (dP ? 1 : 0), missing: P || dP ? [] : [`the outlet pressure P_kPa or the pressure ${word} dP_kPa`],
    extra: P && dP ? ["P_kPa and dP_kPa: give one"] : [] };
}

/**
 * The degrees of freedom of one block: { needed, given, missing, extra, ok, status, message }.
 * `status` is "ok" (fully specified and the values pass the block's checks), "missing" (under-
 * specified), "extra" (over-specified) or "invalid" (the count is right but a value is wrong;
 * `message` says which). Block types registered without a count are checked by their
 * specification check only.
 */
export function specStatus(type, spec = {}, { sys, outletCount, reactions } = {}) {
  const u = unitType(type);
  const multi = u.outlets.find(p => p.max > 1);
  const n = outletCount ?? (multi ? multi.min : u.outlets.filter(p => !p.optional).length);
  const d = (u.dof ?? DOF[type])?.(spec ?? {}, { sys, outletCount: n, reactions }) ?? { needed: null, given: null, missing: [], extra: [] };
  const unknown = unknownSpecKey(u, spec);
  if (unknown) return { ...d, ok: false, status: "invalid", message: unknown.message };
  let status = d.missing.length ? "missing" : d.extra.length ? "extra" : "ok", message = "";
  if (status === "ok" && sys && (u.checkSpec || spec?.method != null)) {
    try {
      const own = unitMethod(u, sys, spec?.method);   // a method that cannot describe the components is found here, before the solve
      u.checkSpec?.(unitSpec(u, spec ?? {}), { sys: own?.sys ?? sys, outletCount: n, reactions });
    } catch (e) { status = "invalid"; message = e.message; }
  }
  if (status === "missing") message = `${u.label}: ${d.missing.length === 1 ? "missing" : `${d.missing.length} specifications missing`}: ${d.missing.join("; ")}.`;
  if (status === "extra") message = `${u.label}: too many specifications: ${d.extra.join("; ")}.`;
  return { ...d, ok: status === "ok", status, message };
}

/** A unit's specification without its own method, which the border around it reads. */
function unitSpec(u, spec) {
  if (u.ownMethod !== "border" || spec.method === undefined) return spec;
  const { method: _m, ...rest } = spec;
  return rest;
}

// ---------------------------------------------------------------------------------------

/**
 * Calculate one block.
 * @param {string} type     a registered block type
 * @param {object} args
 * @param {object} args.sys          the property package (system)
 * @param {object} [args.inlets]     { port: stream | stream[] }
 * @param {object} [args.spec]       the block's specification
 * @param {number} [args.outletCount]  streams on the block's multi-stream outlet port (splitter,
 *   separator: default 2), or the number of outlet ports used (flash: 2, or 3 with liquid2)
 * @param {object[]} [args.reactions]  the flowsheet's reactions (src/reactions/reaction.js), for the reactors
 * @param {boolean} [args.iterating]  the block is calculated inside a recycle loop that has not converged yet: a splitter
 *   by flow then shares a short inlet instead of refusing it (the flowsheet refuses a loop that converges so)
 * restart: the block's own last answer in the same flowsheet run (proposal 0027, (a)), passed to its solve; a block
 * may return one as `restart` (not enumerable).
 * @returns {{type:string, outlets:object, duty_kW:number, balance:{material:number, energy_kW:number},
 *   notes:string[], state?:object, reaction?:object, sizing?:object, profile?:object[], warnings?:object[], method?:object}}
 */
export function runUnit(type, args = {}) {
  try { return calculate(type, args); } catch (e) { throw otherIonMethod(type, args, e); }
}
/**
 * Too strong for Pitzer (acid, caustic, salts), and electrolyte NRTL can calculate this very unit: the message says so first. It is tried, not guessed, so it is never
 * promised where it fails too.
 */
function otherIonMethod(type, args, e) {
  const own = args?.spec?.method, model = own?.model ?? own?.hot?.model ?? own?.cold?.model ?? args?.sys?.model;
  if (!isCheptaError(e) || !["OUT_OF_RANGE", "NOT_AVAILABLE", "NO_CONVERGENCE"].includes(e.code) || !/strong|concentrated/.test(e.message) || String(model).toUpperCase() !== "PITZER" || !unitType(type).ownMethod) return e;
  const label = `${unitType(type).label}: `, bare = m => (m.startsWith(label) ? m.slice(label.length) : m);
  let other = null;
  try { calculate(type, { ...args, spec: { ...args.spec, method: { model: "ENRTL" } }, restart: null }); } catch (e2) {
    // it fails too: for its strength, or a pair of ions without numbers (then it is no way out), or for something else that the user can change
    if (!isCheptaError(e2)) throw e2;
    if (!["OUT_OF_RANGE", "NO_CONVERGENCE", "BAD_INPUT"].includes(e2.code) || /strong|concentrated/.test(e2.message)) return e;
    other = bare(e2.message);
  }
  e.message = other ? `${label}choose Electrolyte NRTL in this unit: it takes this strength, Pitzer does not. One more thing to change there: ${other}`
    : `${label}choose Electrolyte NRTL in this unit: it calculates this case, Pitzer does not. The reason: ${bare(e.message)}`;
  e.details = { ...(e.details ?? {}), method_that_works: "ENRTL" };
  return e;
}
function calculate(type, { sys, inlets = {}, spec = {}, outletCount, reactions = [], iterating = false, restart = null } = {}) {
  const u = unitType(type);
  if (!sys || typeof sys.flash !== "function") throw fail("BAD_INPUT", `${u.label}: a system (property package) is needed.`);
  if (spec == null || typeof spec !== "object" || Array.isArray(spec)) throw fail("BAD_INPUT", `${u.label}: the specification must be an object.`);
  const unknown = unknownSpecKey(u, spec);
  if (unknown) throw unknown;
  const multiOut = u.outlets.find(p => p.max > 1);
  const n = outletCount ?? (multiOut ? multiOut.min : u.outlets.filter(p => !p.optional).length);
  if (multiOut && n < multiOut.min) throw fail("BAD_INPUT", `${u.label}: at least ${multiOut.min} outlets (got ${n}).`);
  // inlets: each port as a list of streams of this system
  for (const k of Object.keys(inlets)) if (!u.inlets.some(p => p.port === k)) throw fail("BAD_INPUT", `${u.label}: no inlet port "${k}". Ports: ${u.inlets.map(p => p.port).join(", ") || "none"}.`);
  const ins = {};
  for (const p of u.inlets) {
    const list = asList(inlets[p.port]);
    if (list.length < p.min) throw fail("BAD_INPUT", `${u.label}: the ${p.label} port needs ${p.min === 1 ? "a stream" : `at least ${p.min} streams`} (got ${list.length}).`);
    if (list.length > p.max) throw fail("BAD_INPUT", `${u.label}: the ${p.label} port takes ${p.max === 1 ? "one stream" : `at most ${p.max} streams`} (got ${list.length}).`);
    for (const s of list) {
      if (!s || !Array.isArray(s.flows) || s.flows.length !== sys.n || s.components.some((id, i) => id !== sys.ids[i])) {
        throw fail("BAD_INPUT", `${u.label}: an inlet stream${s?.id ? ` (${s.id})` : ""} does not belong to this system (${sys.ids.join(", ")}).`);
      }
    }
    ins[p.port] = list;
  }
  // the method the unit calculates with, its own or the flowsheet's: an inlet written in another one is taken into it (./own-method.js)
  // (a unit that calculates no fluid works in its inlets' method and passes it on; a column or an extraction reads an inlet in its own method itself)
  const own = unitMethod(u, sys, spec.method), given = unitSpec(u, spec);
  const passed = u.ownMethod === null ? passedMethod(sys, Object.values(ins).flat().map(s => s.method ?? null)) : null, usys = own?.sys ?? passed?.sys ?? sys;
  const reads = u.ownMethod === "self" && spec.method && (type !== "column" || spec.mode === "rigorous" || ["absorber", "stripper"].includes(spec.configuration)) ? spec.method : null;
  const entered = enterMethod(u, sys, own, ins, s => !!passed?.method || (!!reads && !!s.method && sameMethod(sys, s.method, reads)));
  // crystals in equilibrium (stream v2, the crystallizer's solid outlet): the property package has no solid phase, so a
  // block that recalculates its inlets would melt them; only a block registered with crystals: true takes them, unless the
  // flowsheet names the solid in thermo.solids
  // a system whose flash holds that solid (thermo.solids; src/equilibrium/solid-flash.js) takes them everywhere
  const held = (s, at) => s.phases.filter(p => p.type === "solid" && p.equilibrium).every(p => (p.crystal && at.holdsCrystals) || p.composition.every((v, k) => !(v > 0) || at.solids?.includes(sys.ids[k])));
  if (!u.crystals && Object.entries(entered.inlets).some(([p, l]) => l.some(s => hasCrystals(s) && !held(s, own ? own.of(p).sys : usys)))) {
    throw fail("NOT_AVAILABLE", `${u.label}: an inlet carries crystals from a crystallizer; this block would recalculate the stream as a fluid and melt them (the property methods have no solid phase yet). Send the crystals to a Product, or name the component in the flowsheet's solids (Method: solids in equilibrium), so that every block keeps it as a solid.`);
  }
  checkStrong(u, entered.inlets, usys, isIonMethod(reads?.model) ? String(reads.model).toUpperCase() : null);
  const s = u.checkSpec ? u.checkSpec(given, { sys: usys, outletCount: n, reactions }) : given;
  let r = u.solve({ sys: usys, inlets: entered.inlets, spec: s, outletCount: n, reactions, iterating, ...(own?.sides ? { sides: { hot: own.of("hot").sys, cold: own.of("cold").sys } } : {}), ...(restart ? { restart } : {}) });
  if (u.ownMethod !== "self") r = withOwnMethod(u, sys, own, entered, passed ? { ...r, outlets: Object.fromEntries(Object.entries(r.outlets).map(([p, v]) => [p, asList(v).map(st => withMethod(st, passed.method))])) } : r, passed);
  else if (entered.boundary.length) r = { ...r, state: { ...(r.state ?? {}), boundary: [...entered.boundary, ...(r.state?.boundary ?? [])] }, ...(r.restart ? { restart: r.restart } : {}) };
  const outs = Object.values(r.outlets).flatMap(asList);
  const inList = Object.values(ins).flat();
  // material balance per component (a feed creates its flow; a product takes it out of the flowsheet); a reactor:
  // in + generation = out, and the generation balances the elements (or the mass)
  let material = 0;
  // crystals of a salt whose ions came with other salts (NaCl from NaOH + HCl): the outlets name it, with the same atoms; that counts like a reaction without heat
  const exchange = !u.reactive && type !== "feed" && type !== "product" && usys.kind === "ions" ? exchanged(sys, inList, outs) : null;
  const gen = u.reactive ? r.reaction.generation : exchange;
  if (type !== "feed" && type !== "product") {
    const fin = sumFlows(sys, inList), fout = sumFlows(sys, outs);
    const scale = Math.max(1e-30, fin.reduce((a, v) => a + v, 0));
    material = Math.max(0, ...fin.map((v, i) => Math.abs(v + (gen ? gen[i] : 0) - fout[i]) / scale));
    if (material > 1e-9) throw new Error(`Internal: ${u.label} does not close its material balance (relative error ${material.toExponential(2)}). Please report this.`);
  }
  let elements = null;
  if (u.reactive) {
    // with ions a mixture may be written again with other salts: what rounding leaves of a component that is not there is no generation
    const all = sumFlows(sys, inList), trace = usys.kind === "ions" ? 1e-13 * all.reduce((a, v) => a + v, 0) : 0;
    elements = generationBalance(sys, trace ? gen.map(v => (Math.abs(v) > trace ? v : 0)) : gen, all);
    const bad = u.reactive === "elements" ? Object.entries(elements.relative).filter(([, d]) => d > 1e-9) : elements.mass > (trace ? 1e-6 : 1e-9) ? [["mass", elements.mass]] : [];   // (the molar masses of salts are rounded, and the mixture may be written with others)
    if (bad.length) throw new Error(`Internal: ${u.label} does not close its ${u.reactive === "elements" ? "element" : "mass"} balance (${bad.map(([k, d]) => `${k} ${d.toExponential(2)}`).join(", ")}). Please report this.`);
  }
  const energy_kW = type === "feed" || type === "product" ? 0 : sumH(inList) + r.duty_kW - sumH(outs) - (u.reactive ? r.reaction.heat_kW : 0);
  const out = { type, outlets: r.outlets, duty_kW: r.duty_kW, balance: { material, energy_kW, ...(elements ? { elements: elements.relative, mass: elements.mass } : {}) },
    notes: [...(r.notes ?? []), ...(r.reaction?.water?.density_warning ? [r.reaction.water.density_warning] : [])], ...(r.state ? { state: r.state } : {}), ...(r.sizing ? { sizing: r.sizing } : {}), ...(u.reactive ? { reaction: r.reaction } : {}),
    ...(r.profile ? { profile: r.profile } : {}), ...(r.warnings?.length ? { warnings: checkWarnings(u, r.warnings) } : {}), ...(r.method ? { method: r.method } : {}),
    // records used outside their range in the block's own method (src/util/ranges.js; a column with its own method)
    ...(r.extrapolations?.length ? { extrapolations: r.extrapolations } : {}), ...(exchange ? { exchange } : {}) };
  // what the block's next calculation in the same flowsheet run may start from (proposal 0027, (a); the rigorous
  // column's profile): not part of the answer, so not enumerable
  if (r.restart) Object.defineProperty(out, "restart", { value: r.restart, enumerable: false });
  return out;
}

/** A unit's answer with the method of its outlets, and what happened to the inlets that came in another method. */
function withOwnMethod(u, sys, own, entered, r, passed) {
  const outlets = passed ? r.outlets : leaveMethod(own, r.outlets), boundary = entered.boundary;
  if (!own) return { ...r, outlets, ...(boundary.length ? { state: { ...(r.state ?? {}), boundary } } : {}) };
  const said = methodReport(sys, own), seen = o => Object.entries(o).flatMap(([port, v]) => asList(v).map(st => [port, st]));
  const out = ownExtrapolations(own, [...seen(entered.inlets), ...seen(r.outlets)]);
  return { ...r, outlets, notes: [...(r.notes ?? []), said.note], state: { ...(r.state ?? {}), method: own.method, boundary }, method: said.method,
    ...(out.length || r.extrapolations?.length ? { extrapolations: [...(r.extrapolations ?? []), ...out] } : {}) };
}

/** The warning codes a block may return (proposal 0015, section 9, contract 2); a block adds its own code here. */
export const WARNING_CODES = ["DRY_STAGE", "FLOODING", "WEEPING", "VOLATILITY_VARIES", "CONDENSATION", "SECOND_SOLID", "SLURRY", "DENSITY_MISSING", "METHOD_RANGE", "METHOD_SPLIT", "FLOW_TRANSITION", "FITTINGS_LAMINAR",
  "TWO_PHASE_VISCOUS", "TWO_PHASE_ELEVATION", "FEED_VAPOUR", "WATER_MIXTURE_VISCOSITY", "SOLUTION_PROPERTIES",
  // the inside of an exchanger's tubes (proposal 0031, step B2)
  "TRACE_LEFT_OUT", "LOW_PRESSURE_TRANSPORT", "VELOCITY_LOW", "VELOCITY_HIGH", "GAS_EXPANDS", "CONDENSES_AT_WALL", "BOILS_AT_WALL", "PASSES", "TUBE_LENGTH",
  // two liquids predicted only, or contradicted by one-liquid measurements (proposal 0019, section 3)
  "TWO_LIQUIDS",
  // a column feed that holds a second liquid above the column's limit: a decanter first (proposal 0024, (a))
  "FEED_TWO_LIQUIDS",
  // diluting strong acid or caustic boils the water, or nearly (./strong-feeds.js)
  "NEAR_BOILING",
  // columns with ions (./columns/ion-results.js): a salt above its solubility on a stage; CO2, which is slow, on equilibrium stages
  "SATURATED", "SLOW_REACTION"];

/** A block's warnings: each { code, message, stage?, remedy? }, its code one of WARNING_CODES (a bug otherwise). */
function checkWarnings(u, list) {
  return list.map(w => {
    if (!w || !WARNING_CODES.includes(w.code) || typeof w.message !== "string") throw new Error(`Internal: ${u.label} returned a warning without a known code and a message (${JSON.stringify(w)}). Please report this.`);
    return { code: w.code, message: w.message, ...(w.stage != null ? { stage: w.stage } : {}), ...(w.remedy ? { remedy: w.remedy } : {}) };
  });
}

/**
 * What a unit with salts changed in the writing of its mixture, kmol/h per component, or null: outlets minus inlets, only where every element balances.
 */
function exchanged(sys, ins, outs) {
  const fin = sumFlows(sys, ins), gen = sumFlows(sys, outs).map((v, i) => v - fin[i]), scale = fin.reduce((a, v) => a + v, 0);
  if (!gen.some(v => Math.abs(v) > 1e-9 * scale)) return null;
  const { relative } = generationBalance(sys, gen.map(v => (Math.abs(v) > 1e-13 * scale ? v : 0)), fin);
  return Object.values(relative).every(d => d < 1e-9) ? gen : null;
}

/** The atoms of a component of the system ({C: 2, H: 6, O: 1}), or null without a formula CHEPTA can read. */
export function componentAtoms(sys, i) {
  try { return parseFormula(componentRecord(sys.ids[i], sys.userData).formula ?? ""); } catch { return null; }
}

/**
 * The elements and the mass of a reactor's generation (kmol/h per component), relative to what comes in: an element
 * created or destroyed shows up here. A component without a formula CHEPTA can read must not change.
 * @returns {{relative: Object<string, number>, mass: number}}
 */
export function generationBalance(sys, gen, fin) {
  const net = {}, scale = {};
  let mass = 0, massIn = 0;
  gen.forEach((g, i) => {
    mass += g * sys.MW[i]; massIn += fin[i] * sys.MW[i];
    const atoms = componentAtoms(sys, i);
    if (g !== 0 && !atoms) throw fail("MISSING_DATA", `${sys.names[i]} has no formula CHEPTA can read, so it cannot react.`);
    for (const [el, k] of Object.entries(atoms ?? {})) {
      net[el] = (net[el] ?? 0) + g * k;
      scale[el] = (scale[el] ?? 0) + fin[i] * k;
    }
  });
  const relative = Object.fromEntries(Object.entries(net).map(([el, d]) => [el, Math.abs(d) / Math.max(scale[el] ?? 0, 1e-30)]));
  return { relative, mass: Math.abs(mass) / Math.max(massIn, 1e-30) };
}

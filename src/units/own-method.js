/**
 * A unit's own property method, and the border around it (layer 4; proposal 0015, Part I, section 3, for the column; the
 * maintainer, 2026-12-29: "every unit should have its own property method"; docs/models/flowsheet.md).
 *
 *   spec.method = { model: "PR" }                       // as a flowsheet's thermo: model, vapour, sets, prefer, mixing
 *   spec.method = { hot: { model: "PR" } }              // the exchanger between two streams: a method for one side, or for each
 *
 * A stream belongs to the method of the unit it leaves, with its temperature and its phases (the maintainer, 2026-12-30: the stream table shows
 * the temperature of that unit). Where that is not the flowsheet's method, the stream carries it (`method`). Then:
 *  - a unit takes its inlets into the method it calculates with, its own or the flowsheet's. An inlet that is in that method already is taken as it
 *    is; any other keeps its component flows, its pressure and its enthalpy flow, and its temperature is found by a P-H flash in the receiving
 *    method. Two methods do not give one enthalpy at the same T and P (their departure and excess enthalpies differ), so keeping T would create
 *    or lose heat. The change of temperature is reported by the receiving unit (`state.boundary`);
 *  - what leaves stays in the unit's method;
 *  - a temperature in the unit's specification is the temperature in the unit's own method;
 *  - a state the receiving method cannot represent is refused, with the stream and the reason.
 *
 * runUnit (./units.js) does this around every unit, so no unit knows of it. Three kinds of unit differ (`ownMethod`):
 *  - the column and the extraction carry their own path from before ("self"): the column uses the functions here;
 *  - a splitter and a product calculate no fluid (null): a splitter passes the method of its inlet on. A feed does calculate: its T and P mean an
 *    enthalpy only with a method.
 *
 * A method that comes out the same as the flowsheet's (the same model, vapour and parameters) has no border, and the
 * unit's answer is the one without it, to the last digit.
 */
import { fail } from "../util/errors.js";
import { quietly, strictRanges } from "../util/ranges.js";
import { setsInput } from "../thermo/library.js";
import { stream, hasCrystals, withMethod } from "../stream/stream.js";
import { system } from "../system.js";
import { cannotDescribe, METHOD_SCOPE, methodScope } from "../thermo/method-scope.js";

/** The keys of a unit's own property method, as a flowsheet's thermo. */
export const METHOD_KEYS = ["model", "vapour", "sets", "prefer", "mixing"];
const fmt = v => +Number(v).toPrecision(4);
const isEos = model => ["PR", "SRK"].includes(String(model).toUpperCase());
const isIons = model => String(model).toUpperCase() === "PITZER";

/** A unit's own property method, checked: { model, vapour?, sets?, prefer?, mixing? }, as a flowsheet's thermo. `who` names the unit. */
export function checkMethod(m0, who = "Column") {
  let m = m0;
  if (!m || typeof m !== "object" || Array.isArray(m)) throw fail("BAD_INPUT", `${who}: method must be an object such as { model: "NRTL", vapour: "ideal" } (got ${JSON.stringify(m)}).`);
  const bad = Object.keys(m).filter(k => !METHOD_KEYS.includes(k));
  if (bad.length) throw fail("BAD_INPUT", `${who}: method: unknown key${bad.length > 1 ? "s" : ""} ${bad.join(", ")}. Known: ${METHOD_KEYS.join(", ")}.`);
  if (typeof m.model !== "string" || !m.model) throw fail("BAD_INPUT", `${who}: method needs a model (NRTL, UNIQUAC, WILSON, MOD-UNIFAC-2, ideal, PITZER, PR or SRK).`);
  const msets = setsInput(m.sets, `${who}: method.sets`), { sets: _s, ...rest } = m;
  m = msets ? { ...rest, sets: msets } : rest;
  if (m.mixing != null) {
    if (String(m.mixing).toUpperCase() !== "MHV1") throw fail("BAD_INPUT", `${who}: method.mixing "${m.mixing}" is not a mixing rule of CHEPTA. Use "MHV1" (PR or SRK + gE (MHV1)), or leave it out.`);
    if (!isEos(m.model)) throw fail("BAD_INPUT", `${who}: method.mixing "MHV1" goes with model "PR" or "SRK"; model "${m.model}" has none.`);
    return { ...m, mixing: "MHV1" };
  }
  return { ...m };
}

/**
 * A system of the flowsheet's components with a unit's own method: its model, vapour, parameter sets and preferences,
 * and the flowsheet's user data. `solids`: also the flowsheet's solids in equilibrium, where the method can hold them.
 */
export function methodSystem(sys, m, { who = "Column", solids = false } = {}) {
  const eos = isEos(m.model);
  try {
    return system({ components: sys.ids, model: m.model, ...(eos || m.vapour == null ? {} : { vapour: m.vapour }), ...(m.mixing ? { mixing: m.mixing } : {}), ...(m.sets ? { sets: m.sets } : {}),
      ...(m.prefer ? { prefer: m.prefer } : {}), ...(solids && !eos && !isIons(m.model) && sys.solids?.length ? { solids: sys.solids } : {}), ...(isIons(m.model) && sys.saltSolids ? { solids: sys.saltSolids } : {}), ...(sys.userData ? { userData: sys.userData } : {}) });
  } catch (e) {
    throw fail(e.code ?? "BAD_INPUT", `${who}: its own property method (${m.model}): ${e.message}`, e.details);
  }
}
export const methodName = m => isIons(m.model) ? METHOD_SCOPE.PITZER.label : `${m.model}${m.mixing ? " + gE (MHV1)" : ""}${m.vapour && !isEos(m.model) ? ` with ${m.vapour === "ideal" ? "an ideal-gas" : `a ${m.vapour}`} vapour` : ""}`;

/**
 * The P-H border between two property methods: the stream keeps its component flows, its pressure and its enthalpy
 * flow, and its temperature is found by a P-H flash in the receiving method. A state the receiving method cannot
 * represent (no P-H solution, a phase it cannot have) is refused with the reason.
 */
export function crossBoundary(to, flows, P, H_kW, what, toName, { who = "Column", unit = "the column" } = {}) {
  try {
    return stream(to, { flow_kmol_h: flows, P_kPa: P, H_kW });
  } catch (e) {
    throw fail(e.code ?? "NO_CONVERGENCE", `${who}: ${what} cannot cross into ${toName} with its enthalpy kept (${fmt(H_kW)} kW at ${fmt(P)} kPa): ${e.message} The receiving method cannot represent this state; choose another method for ${unit}, or change the stream.`,
      { stream: what });
  }
}

/** Refuse a stream that a unit's own method has no model for (src/thermo/method-scope.js), naming the component and what to do. */
export function refuseUndescribed(sys, s, method, who, what) {
  const no = cannotDescribe(method.model, sys, s.flows);
  if (no) throw fail("NOT_AVAILABLE", `${who}: ${methodName(method)}, its own property method, cannot describe ${what}: ${no.reason}. What to do: ${no.remedy}.`, { stream: s.id ?? what, component: no.id });
}

/** What decides a system's numbers: its models and the parameters of each pair (not how they were chosen). */
const signature = s => JSON.stringify([s.model, s.kind ?? null, s.vapour ?? null, s.info?.mixing ?? null, s.info?.vapour ?? null, s.solids ?? null,
  [...(s.info?.pairs ?? []), ...(s.info?.vapourPairs ?? [])].map(p => [p.pair, p.set ?? null, p.tier ?? null, p.kij ?? null, p.kij_b_K ?? null, p.estimated?.params ?? null, p.source ?? null]), s.info?.missingPairs ?? null]);

// a recycle calculates a unit many times: its system is built once per flowsheet system, method and range policy
const built = new WeakMap();
function ownSystem(sys, method, who) {
  if (!built.has(sys)) built.set(sys, new Map());
  const known = built.get(sys), key = JSON.stringify([method, strictRanges()]);
  if (known.has(key)) return known.get(key);
  const scope = methodScope(method.model);
  if (scope && !scope.built) throw fail("NOT_AVAILABLE", `${who}: ${scope.label} is not available as a unit's property method yet (docs/METHOD_SELECTION.md, rule 5).`);
  const own = quietly(() => methodSystem(sys, method, { who, solids: true }));
  const mark = signature(own), r = { sys: own, method, mark, same: mark === signature(sys) };
  known.set(key, r);
  return r;
}

/** The method a stream is written in, ready to use: the one it carries, else the flowsheet's (method null). */
const writtenIn = (sys, method) => { const o = method ? ownSystem(sys, method, "Stream") : null; return o && !o.same ? o : { sys, method: null, same: true, mark: null }; };
/** Are two methods (null: the flowsheet's) the same for the numbers? */
export const sameMethod = (sys, a, b) => { const x = writtenIn(sys, a), y = writtenIn(sys, b); return x.mark === y.mark; };
/** The system a stream is written in. */
export const streamSystem = (sys, st) => writtenIn(sys, st.method).sys;

const SIDES = ["hot", "cold"];
/** The methods in a `method` key: one for the whole unit (side null), or those of the exchanger's sides. */
export function methodParts(method) {
  if (!method || typeof method !== "object") return [];
  return SIDES.some(k => k in method) ? SIDES.filter(k => method[k]).map(side => ({ side, method: method[side] })) : [{ side: null, method }];
}

/**
 * The own method of a unit, ready to use, or null where it has none: { of(port) → { sys, method, same }, sys, same, method }.
 * @param {object} u     the unit type; `methodSides`: it takes one per side, its ports being the sides
 */
export function unitMethod(u, sys, method) {
  if (u.ownMethod !== "border" || method == null || method === "") return null;
  const who = u.label, isObj = typeof method === "object" && !Array.isArray(method);
  if (isObj && SIDES.some(k => k in method)) {
    if (!u.methodSides) throw fail("BAD_INPUT", `${who}: a method for the hot and the cold side is the heat exchanger's; give this unit one, e.g. method: { model: "PR" }.`);
    const bad = Object.keys(method).filter(k => !SIDES.includes(k));
    if (bad.length) throw fail("BAD_INPUT", `${who}: method: ${bad.join(", ")} cannot stand beside hot and cold; put it inside the side it belongs to.`);
    const sides = Object.fromEntries(SIDES.filter(k => method[k] != null).map(k => [k, ownSystem(sys, checkMethod(method[k], `${who}, ${k} side`), who)]));
    if (!Object.keys(sides).length) return null;
    const none = { sys, same: true, method: null };
    return { of: port => sides[port] ?? none, sys, sides: true, same: Object.values(sides).every(s => s.same), method: Object.fromEntries(Object.entries(sides).map(([k, s]) => [k, s.method])) };
  }
  const one = ownSystem(sys, checkMethod(method, who), who);
  return { of: () => one, sys: one.sys, sides: false, same: one.same, method: one.method };
}

/**
 * The system a block calculates with: its own method's, else the flowsheet's. For everything that calculates with a block's streams
 * after the solve (heat targets, cost, sizes). A stream is saved in the method of the unit it leaves: take it in with intoBlock.
 * @param {object} u  its unit type; port: the side of an exchanger
 */
export function blockSystem(u, sys, spec, port = null) {
  if (u.type === "column" && spec?.method) return methodSystem(sys, spec.method);
  return unitMethod(u, sys, spec?.method)?.of(port).sys ?? sys;
}
/** A solved stream in a block's system (blockSystem), its enthalpy kept; the same stream where it is written in that method already. */
export function intoBlock(own, sys, st) {
  if (!(st.F_kmol_h > 0)) return st;
  const at = streamSystem(sys, st);
  return at === own || signature(at) === signature(own) ? st : stream(own, { flow_kmol_h: st.flows, P_kPa: st.P_kPa, H_kW: st.H_kW });
}

const holds = (sys, st) => st.phases.filter(p => p.type === "solid" && p.equilibrium).every(p => (p.crystal && sys.holdsCrystals) || p.composition.every((v, k) => !(v > 0) || sys.solids?.includes(sys.ids[k])));
const inletName = (s, port, many, k) => (s.id ? `the inlet ${s.id}` : many ? `inlet ${k + 1} (${port})` : `the ${port === "in" ? "" : `${port} `}inlet`);

/**
 * The inlets of a unit in the method it calculates with (`own`, else the flowsheet's): { inlets, boundary }. Only an inlet that is written in
 * another method is converted; `boundary` lists those, each with the method it comes in (`from`). `keep`: an inlet that the unit takes as it is.
 */
export function enterMethod(u, sys, own, ins, keep = () => false) {
  const boundary = [], inlets = {};
  for (const [port, list] of Object.entries(ins)) {
    const o = own?.of(port), to = o && !o.same ? o : writtenIn(sys, null);
    inlets[port] = list.map((s, k) => {
      if (keep(s)) return s;
      const from = writtenIn(sys, s.method);
      if (!(s.F_kmol_h > 0)) return from.mark === to.mark ? s : withMethod(s, null);
      const what = inletName(s, port, list.length > 1, k);
      if (to.method) refuseUndescribed(sys, s, to.method, u.label, what);
      if (from.mark === to.mark) return s;
      if (!to.method) refuseUndescribed(sys, s, { model: sys.model }, u.label, what);
      const name = to.method ? `its own method (${methodName(to.method)})` : `the flowsheet's method (${sys.info?.method ?? sys.model})`;
      if (hasCrystals(s) && !holds(to.sys, s)) {
        if (u.crystals) return withMethod(s, null);   // it reads the flows and the enthalpy only (the crystallizer)
        throw fail("NOT_AVAILABLE", `${u.label}: ${what} carries crystals, and ${to.method ? `${methodName(to.method)}, its own property method,` : name} has no solid: they would melt. Choose an activity model such as NRTL for this unit and name the component among the flowsheet's solids, or take the crystals out before it.`, { stream: s.id ?? what });
      }
      const c = crossBoundary(to.sys, s.flows, s.P_kPa, s.H_kW, what, name, { who: u.label, unit: "this unit" });
      boundary.push({ stream: s.id ?? what, port, k, into: "unit", from: from.method ?? { model: sys.model }, P_kPa: s.P_kPa, H_kW: s.H_kW, T_before_K: s.T_K, T_after_K: c.T_K, dT_K: c.T_K - s.T_K, VF_before: s.VF, VF_after: c.VF });
      return c;
    });
  }
  return { inlets, boundary };
}

/**
 * The method a unit that calculates no fluid (a splitter) works in: that of its inlets where they all have one method, else the flowsheet's.
 * An inlet without flow counts too, so that a recycle does not change the method on its way.
 */
export function passedMethod(sys, methods) {
  const [first, ...rest] = methods;
  return methods.length && rest.every(m => sameMethod(sys, m, first)) ? writtenIn(sys, first) : writtenIn(sys, null);
}

/** The outlets of a unit, each written in the unit's own method (none: the flowsheet's). */
export function leaveMethod(own, outs) {
  const one = (s, port) => { const o = own?.of(port); return s ? withMethod(s, o && !o.same ? o.method : null) : s; };
  return Object.fromEntries(Object.entries(outs).map(([port, got]) => [port, Array.isArray(got) ? got.map(s => one(s, port)) : one(got, port)]));
}

/** The records of a unit's own method used outside their range, at its inlets and outlets in that method. */
export function ownExtrapolations(own, streams) {
  return streams.flatMap(([port, s]) => {
    const o = own.of(port);
    if (o.same || !(s?.F_kmol_h > 0) || !Number.isFinite(s.T_K) || typeof o.sys.extrapolations !== "function") return [];
    const here = new Set(o.sys.names.filter((_, i) => s.flows[i] > 0));
    return o.sys.extrapolations(s.T_K).filter(n => n.component == null || (o.sys.names.includes(n.component) ? here.has(n.component) : n.component.split(" + ").every(c => here.has(c) || !o.sys.names.includes(c))));
  });
}

const KEPT = "P-H: at an inlet that comes in another method, component flows, pressure and enthalpy flow kept; the temperature found by a P-H flash in the receiving method";
/** What a unit's answer says of its own method: { method, note }. */
export function methodReport(sys, own) {
  const flowsheet = sys.info?.method ?? sys.model;
  const words = methodParts(own.method).map(p => `${methodName(p.method)}${p.side ? ` on the ${p.side} side` : ""}`).join(" and ");
  if (own.same) return { method: { ...own.method, flowsheet_model: flowsheet, same_as_flowsheet: true }, note: `This unit has its own property method, ${words}: the same as the flowsheet's.` };
  return { method: { ...own.method, flowsheet_model: flowsheet, boundary: KEPT },
    note: `This unit calculates with its own property method, ${words}; the flowsheet uses ${flowsheet}. Its temperatures, and those of the streams that leave it, are in that method. An inlet that comes in another method keeps its flows, its pressure and its enthalpy, so its temperature changes (state.boundary).` };
}

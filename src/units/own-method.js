/**
 * A unit's own property method, and the border around it (layer 4; proposal 0015, Part I, section 3, for the column; the
 * maintainer, 2026-12-29: "every unit should have its own property method"; docs/models/flowsheet.md).
 *
 *   spec.method = { model: "PR" }                       // as a flowsheet's thermo: model, vapour, sets, prefer, mixing
 *   spec.method = { hot: { model: "PR" } }              // the exchanger between two streams: a method for one side, or for each
 *
 * Every stream of a flowsheet is in the flowsheet's method. Around a unit with its own method:
 *  - a stream that enters is taken into the unit's method, the unit calculates, and what leaves is taken back;
 *  - at each border the component flows, the pressure and the enthalpy flow are kept and the temperature is found (a P-H flash in
 *    the receiving method). Two methods do not give one enthalpy at the same T and P (their departure and excess enthalpies differ),
 *    so keeping T would create or lose heat. The change of temperature is reported (`state.boundary`);
 *  - a temperature in the unit's specification is the temperature in the unit's own method;
 *  - a state the receiving method cannot represent is refused, with the stream and the reason.
 *
 * runUnit (./units.js) does this around every unit, so no unit knows of it. Three kinds of unit differ (`ownMethod`):
 *  - the column and the extraction carry their own path from before ("self"): the column uses the functions here;
 *  - a splitter and a product calculate no fluid (null). A feed does: its T and P mean an enthalpy only with a method.
 *
 * A method that comes out the same as the flowsheet's (the same model, vapour and parameters) has no border, and the
 * unit's answer is the one without it, to the last digit.
 */
import { fail } from "../util/errors.js";
import { quietly, strictRanges } from "../util/ranges.js";
import { setsInput } from "../thermo/library.js";
import { stream, hasCrystals } from "../stream/stream.js";
import { system } from "../system.js";
import { cannotDescribe, methodScope } from "../thermo/method-scope.js";

/** The keys of a unit's own property method, as a flowsheet's thermo. */
export const METHOD_KEYS = ["model", "vapour", "sets", "prefer", "mixing"];
const fmt = v => +Number(v).toPrecision(4);
const isEos = model => ["PR", "SRK"].includes(String(model).toUpperCase());

/** A unit's own property method, checked: { model, vapour?, sets?, prefer?, mixing? }, as a flowsheet's thermo. `who` names the unit. */
export function checkMethod(m0, who = "Column") {
  let m = m0;
  if (!m || typeof m !== "object" || Array.isArray(m)) throw fail("BAD_INPUT", `${who}: method must be an object such as { model: "NRTL", vapour: "ideal" } (got ${JSON.stringify(m)}).`);
  const bad = Object.keys(m).filter(k => !METHOD_KEYS.includes(k));
  if (bad.length) throw fail("BAD_INPUT", `${who}: method: unknown key${bad.length > 1 ? "s" : ""} ${bad.join(", ")}. Known: ${METHOD_KEYS.join(", ")}.`);
  if (typeof m.model !== "string" || !m.model) throw fail("BAD_INPUT", `${who}: method needs a model (NRTL, UNIQUAC, WILSON, MOD-UNIFAC-2, ideal, PR or SRK).`);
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
      ...(m.prefer ? { prefer: m.prefer } : {}), ...(solids && !eos && sys.solids?.length ? { solids: sys.solids } : {}), ...(sys.userData ? { userData: sys.userData } : {}) });
  } catch (e) {
    throw fail(e.code ?? "BAD_INPUT", `${who}: its own property method (${m.model}): ${e.message}`, e.details);
  }
}
export const methodName = m => `${m.model}${m.mixing ? " + gE (MHV1)" : ""}${m.vapour && !isEos(m.model) ? ` with ${m.vapour === "ideal" ? "an ideal-gas" : `a ${m.vapour}`} vapour` : ""}`;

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
  const r = { sys: own, method, same: signature(own) === signature(sys) };
  known.set(key, r);
  return r;
}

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
 * after the solve (heat targets, cost, sizes). Streams are saved in the flowsheet's method: take them in with intoBlock.
 * @param {object} u  its unit type; port: the side of an exchanger
 */
export function blockSystem(u, sys, spec, port = null) {
  if (u.type === "column" && spec?.method) return methodSystem(sys, spec.method);
  return unitMethod(u, sys, spec?.method)?.of(port).sys ?? sys;
}
/** A solved stream in a block's system (blockSystem), its enthalpy kept; the same stream where the system is the flowsheet's. */
export const intoBlock = (own, sys, st) => (own === sys || !(st.F_kmol_h > 0) ? st : stream(own, { flow_kmol_h: st.flows, P_kPa: st.P_kPa, H_kW: st.H_kW }));

const holds = (sys, st) => st.phases.filter(p => p.type === "solid" && p.equilibrium).every(p => p.composition.every((v, k) => !(v > 0) || sys.solids?.includes(sys.ids[k])));
const inletName = (s, port, many, k) => (s.id ? `the inlet ${s.id}` : many ? `inlet ${k + 1} (${port})` : `the ${port === "in" ? "" : `${port} `}inlet`);

/** The inlets of a unit in its own method: { inlets, boundary }. */
export function enterMethod(u, sys, own, ins) {
  const boundary = [], inlets = {};
  for (const [port, list] of Object.entries(ins)) {
    const o = own.of(port);
    inlets[port] = list.map((s, k) => {
      if (o.same || !(s.F_kmol_h > 0)) return s;
      const what = inletName(s, port, list.length > 1, k);
      refuseUndescribed(sys, s, o.method, u.label, what);
      if (hasCrystals(s) && !holds(o.sys, s)) {
        if (u.crystals) return s;   // it reads the flows and the enthalpy only (the crystallizer)
        throw fail("NOT_AVAILABLE", `${u.label}: ${what} carries crystals, and ${methodName(o.method)}, its own property method, has no solid: they would melt. Choose an activity model such as NRTL for this unit and name the component among the flowsheet's solids, or take the crystals out before it.`, { stream: s.id ?? what });
      }
      const c = crossBoundary(o.sys, s.flows, s.P_kPa, s.H_kW, what, `its own method (${methodName(o.method)})`, { who: u.label, unit: "this unit" });
      boundary.push({ stream: s.id ?? what, port, k, into: "unit", P_kPa: s.P_kPa, H_kW: s.H_kW, T_before_K: s.T_K, T_after_K: c.T_K, dT_K: c.T_K - s.T_K, VF_before: s.VF, VF_after: c.VF });
      return c;
    });
  }
  return { inlets, boundary };
}

/** The outlets of a unit taken back into the flowsheet's method: { outlets, boundary }. */
export function leaveMethod(u, sys, own, outs) {
  const boundary = [], outlets = {}, back = `the flowsheet's method (${sys.info?.method ?? sys.model})`;
  const one = (s, port, k, many) => {
    const o = own.of(port);
    if (!s || o.same || !(s.F_kmol_h > 0)) return s;
    // crystals that the flowsheet's method has no solid for go on as they are (to a product or a crystallizer: runUnit)
    if (hasCrystals(s) && !holds(sys, s)) return s;
    const what = many ? `outlet ${k + 1} (${port})` : port === "out" ? "the outlet" : `the outlet "${port}"`;
    const c = crossBoundary(sys, s.flows, s.P_kPa, s.H_kW, what, back, { who: u.label, unit: "this unit" });
    boundary.push({ stream: what, port, k, into: "flowsheet", P_kPa: s.P_kPa, H_kW: c.H_kW, T_before_K: s.T_K, T_after_K: c.T_K, dT_K: c.T_K - s.T_K, VF_before: s.VF, VF_after: c.VF });
    return c;
  };
  for (const [port, got] of Object.entries(outs)) outlets[port] = Array.isArray(got) ? got.map((s, k) => one(s, port, k, true)) : one(got, port, 0, false);
  return { outlets, boundary };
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

const KEPT = "P-H: component flows, pressure and enthalpy flow kept; the temperature found by a P-H flash in the receiving method";
/** What a unit's answer says of its own method: { state, method, note }. */
export function methodReport(sys, own, boundary) {
  const flowsheet = sys.info?.method ?? sys.model;
  const words = methodParts(own.method).map(p => `${methodName(p.method)}${p.side ? ` on the ${p.side} side` : ""}`).join(" and ");
  if (own.same) return { state: { method: own.method, boundary: [] }, method: { ...own.method, flowsheet_model: flowsheet, same_as_flowsheet: true }, note: `This unit has its own property method, ${words}: the same as the flowsheet's, so nothing changes at its border.` };
  return { state: { method: own.method, boundary }, method: { ...own.method, flowsheet_model: flowsheet, boundary: KEPT },
    note: `This unit calculates with its own property method, ${words}; the flowsheet uses ${flowsheet}. A temperature in its specification is meant in its own method. Where a stream crosses, the flows, the pressure and the enthalpy are kept, so its temperature changes (state.boundary).` };
}

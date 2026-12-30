/**
 * Does a method have to refuse what will reach its unit? Answered before the solve, where it can be known (layer 5; the maintainer,
 * 2026-12-29: every unit may have its own property method).
 *
 *   undescribed(sys, { blocks, edges })  → Map(block id → message); its `notYet`: the blocks that cannot use their method at all yet, said before their form is filled
 *
 * What a method can describe is said in one place, src/thermo/method-scope.js. Here only what surely arrives is followed: a feed's
 * components, through the units that let everything pass (mixer, heater, exchanger, valve, pump, compressor, expander, pipe, splitter).
 * Behind a drum, a column or a reactor nothing is sure, and the border itself refuses during the solve (src/units/own-method.js).
 */
import { componentFlows } from "../stream/stream.js";
import { cannotDescribe, methodScope, unitNotYet } from "../thermo/method-scope.js";
import { methodParts, methodName } from "../units/own-method.js";

const PASS = new Set(["mixer", "heater", "valve", "pump", "compressor", "expander", "pipe", "splitter"]);

/** What surely arrives in each stream: Map(stream id → { v: amounts, known: "flows" | "shares" | "present" }). */
function arrivals(sys, blocks, edges) {
  const at = new Map(), of = ids => (ids ?? []).map(id => at.get(id));
  const join = list => {
    const got = list.filter(Boolean);
    if (!got.length) return null;
    if (list.length === 1) return got[0];
    const all = got.length === list.length && got.every(g => g.known === "flows");
    return { v: sys.ids.map((_, i) => got.reduce((a, g) => a + (all ? g.v[i] : g.v[i] > 0 ? 1 : 0), 0)), known: all ? "flows" : "present" };
  };
  for (let round = 0, moved = true; moved && round <= edges.length; round++) {
    moved = false;
    for (const b of blocks.values()) {
      const put = (ids, got) => { for (const id of ids ?? []) if (got && !at.has(id)) { at.set(id, got); moved = true; } };
      if (b.type === "feed") {
        const kg = b.spec.flow_kg_h != null, flows = kg ? b.spec.flow_kg_h : b.spec.flow_kmol_h;
        try { if (flows != null) put(b.outs.out, { v: componentFlows(sys, flows, kg ? "kg/h" : "kmol/h"), known: "flows" }); } catch { /* the feed's own check says what is wrong */ }
      } else if (b.type === "hx") {
        for (const side of ["hot", "cold"]) put(b.outs[side], join(of(b.ins[side])));
      } else if (PASS.has(b.type)) {
        const got = join(of(b.ins.in));
        put(b.outs.out, got && b.type === "splitter" && got.known === "flows" ? { ...got, known: "shares" } : got);
      }
    }
  }
  return at;
}

/** The units whose method cannot describe a stream that surely reaches them, each with its message. */
export function undescribed(sys, { blocks, edges }) {
  const out = new Map(), late_ = out.notYet = new Set(), own = b => methodParts(b.spec?.method).filter(p => p.method?.model);
  // nothing to look for: no salt among the components, and no unit with a method for salts
  if (!sys?.electrolyte?.some(Boolean) && methodScope(sys?.model)?.kind !== "ions in water" && ![...blocks.values()].some(b => own(b).some(p => methodScope(p.method.model)?.kind === "ions in water"))) return out;
  const at = arrivals(sys, blocks, edges);
  for (const b of blocks.values()) {
    if (b.unit.ownMethod === null) continue;   // a splitter and a product calculate nothing: the stream passes as it is
    const parts = own(b), late = unitNotYet(parts.find(p => p.side == null)?.method.model ?? sys.model, b.type);
    if (late) { late_.add(b.id); out.set(b.id, `${b.unit.label} ${b.id}: ${late.reason}. What to do: ${late.remedy}.`); continue; }
    for (const [port, ids] of Object.entries(b.ins)) {
      const method = parts.find(p => p.side == null || p.side === port)?.method ?? null;
      for (const id of ids) {
        const got = at.get(id);
        if (!got || out.has(b.id)) continue;
        const no = cannotDescribe(method?.model ?? sys.model, sys, got.v, { amountsKnown: got.known !== "present" });
        if (no) out.set(b.id, `${b.unit.label} ${b.id}: ${method ? `${methodName(method)}, its own property method,` : `the flowsheet's property method (${sys.info?.method ?? sys.model})`} cannot describe stream ${id}: ${no.reason}. What to do: ${no.remedy}.`);
      }
    }
  }
  return out;
}

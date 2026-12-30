/**
 * Every place where a solved flowsheet is heated or cooled from outside a stream (layer 5; proposal 0031, step A2): one list, read by the
 * heat targets (./heat-targets.js), by the utilities of the cost engine (src/cost/utilities.js) and by the Results panel (boughtHeat, below), so that
 * they never differ on a duty.
 *
 *   heatDuties(doc, result) → [{ id, block, type, part, service, duty_kW, T, joined?, stage?, k?, tubes? }]
 *
 *   id        the name used in the machine list and the utilities: "E1", "T1-condenser", "T1-reboiler", "T1-pumparound1", "T1-stage4", "CR1-cooler"
 *   part      "main" (the block's one duty), "condenser", "reboiler", "pumparound", "stage"
 *   duty_kW   + heats the process, - cools it, as the block reports it; duties of exactly zero are left out
 *   T         { in, out } of the process side as the machine list takes them (K; a vessel's contents are at its outlet); null without flow
 *   joined    the energy stream that brings the heat from, or takes it to, another block: no utility is used
 *
 * An exchanger between two streams (hx) has no duty of its own and is not in the list; pumps, compressors and expanders take work, not heat.
 * `doc` is the flowsheet document (blocks, streams, energyStreams), `result` its solution.
 */
const NOT_HEAT = ["feed", "product", "mixer", "splitter", "valve", "hx", "pump", "compressor", "expander"];
const sum = v => v.reduce((a, b) => a + b, 0);

/** The flowing streams at a block's inlets ("to") or outlets ("from"), of one port or of all. */
export const flowingStreams = (doc, result, id, side, port = null) => (doc.streams ?? []).filter(s => { const [b, p] = s[side].split("."); return b === id && (port == null || p === port); })
  .map(s => result.streams[s.id]).filter(s => s?.F_kmol_h > 0);

/**
 * The temperature of a stream as the block itself has it. A block with its own property method reports at its border the temperature on its own side
 * (state.boundary, src/units/own-method.js); the stream table holds the flowsheet's. side: "to" an inlet, "from" an outlet of the block.
 */
export function ownTemperature(r, s, side) {
  const q = r?.state?.boundary?.find(x => x.stream === s.id && x.port != null && x.into === (side === "to" ? "unit" : "flowsheet"));
  return q ? (side === "to" ? q.T_after_K : q.T_before_K) : s.T_K;
}

/** The process temperatures of a block with one duty: a vessel's contents are at its outlet. */
function ends(doc, result, b, r) {
  const ins = flowingStreams(doc, result, b.id, "to"), outs = flowingStreams(doc, result, b.id, "from"), hold = !["heater", "flash", "extraction"].includes(b.type);
  if (!ins.length || !outs.length) return null;
  const T_out = ownTemperature(r, outs[0], "from"), out = ["flash", "extraction"].includes(b.type) ? r.state?.T_K ?? T_out : T_out, F = sum(ins.map(s => s.F_kmol_h));
  return { in: hold ? out : b.type === "extraction" ? flowingStreams(doc, result, b.id, "to", "feed")[0]?.T_K ?? out : sum(ins.map(s => s.F_kmol_h * ownTemperature(r, s, "to"))) / F, out };
}

export function heatDuties(doc, result) {
  const list = [], joined = new Map();
  // two blocks joined by an energy stream exchange their heat
  for (const e of doc.energyStreams ?? []) if (e.from != null && e.to != null) for (const x of [e.from, e.to]) joined.set(String(x).split(".")[0], e.id);
  for (const b of doc.blocks) {
    const r = result.blocks[b.id];
    if (!r || NOT_HEAT.includes(b.type)) continue;
    const add = (id, part, service, duty_kW, T, more = {}) => { if (duty_kW) list.push({ id, block: b.id, type: b.type, part, service, duty_kW, T, ...(joined.has(b.id) ? { joined: joined.get(b.id) } : {}), ...more }); };
    if (b.type === "column") {
      const st = r.state ?? {}, Tt = st.T_distillate_K ?? st.T_top_K, Tb = st.T_bottoms_K ?? st.T_bottom_K;
      if (st.condenser !== "none") add(`${b.id}-condenser`, "condenser", "overhead condenser", -(st.condenser_kW ?? 0), { in: Tt, out: st.subcooling_K ? st.distillate_T_K ?? Tt : Tt });
      add(`${b.id}-reboiler`, "reboiler", "reboiler", st.reboiler_kW ?? 0, { in: Tb, out: Tb });
      (st.pumparounds ?? []).forEach((p, k) => add(`${b.id}-pumparound${k + 1}`, "pumparound", "cools a pumparound", p.duty_kW, { in: p.T_drawn_K, out: p.return_T_K }, { k }));
      for (const q of st.stage_duties_kW ?? b.spec?.stage_duties_kW ?? []) {
        const T = (r.profile ?? []).find(s => s.stage === q.stage)?.T_K;
        add(`${b.id}-stage${q.stage}`, "stage", "heats or cools a stage", q.duty_kW, { in: T, out: T }, { stage: q.stage });
      }
      continue;
    }
    const Q = r.duty_kW ?? 0, side = Q > 0 ? "heater" : "cooler", tubes = b.type === "pfr" && r.reaction?.kinetic?.tubes > 1;
    if (b.type === "evaporator") { add(`${b.id}-effect1`, "main", "steam of the first effect", Q, ends(doc, result, b, r)); continue; }
    const own = b.type === "heater";
    add(own || tubes || ["pipe", "separator", "membrane"].includes(b.type) ? b.id : `${b.id}-${side}`, "main", own ? side : `${Q > 0 ? "heats" : "cools"} the ${b.type.replace(/-/g, " ")}`, Q, ends(doc, result, b, r), tubes ? { tubes: true } : {});
  }
  return list;
}

const ROUND_OFF_KW = 1e-6;   // a duty below 1 mW is a solver's round-off (an adiabatic drum), not heat

/**
 * The heating and cooling a plant buys: the duties of the list that no other block gives or takes, heating and cooling added up each on its own side.
 *   → { heating_kW, cooling_kW, duties }   both positive; heating_kW - cooling_kW is the net heat over the plant's boundary, as in its energy balance
 */
export function boughtHeat(doc, result) {
  const duties = heatDuties(doc, result).filter(d => d.joined == null && Math.abs(d.duty_kW) > ROUND_OFF_KW);
  return { heating_kW: sum(duties.map(d => Math.max(d.duty_kW, 0))), cooling_kW: sum(duties.map(d => Math.max(-d.duty_kW, 0))), duties };
}

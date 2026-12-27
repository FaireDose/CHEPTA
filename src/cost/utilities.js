/**
 * Which utility every duty of a solved flowsheet needs, and how much of it (roadmap E3; proposal 0032, section 5). No price here.
 *
 *   flowsheetUtilities(project, result, { assumptions, machines, fired_heater_efficiency, raise_steam })
 *     → { uses: [{ id, block, service, utility, duty_kW, T_K | T_in_K, T_out_K, amounts, how }], raised: [...], undecided: [...], notes: [...] }
 *
 * The choice is the one of the machine list (src/cost/sizes.js, utilityExchanger): the lowest steam level of the plant that is 10 K hotter, else steam 25 K above the
 * process, else a fired heater; cooling water, then chilled water, then brine. The same assumptions, the same ids of machines ("T1-condenser"), so a change made
 * there holds here. test/cost-operating.test.js compares the two choices over a grid and on flowsheets.
 *
 * Amounts: steam = Q / heat of condensation; water = Q / (its enthalpy out - in), both by IAPWS-IF97 (src/thermo/iapws/steam.js); fuel = Q / efficiency.
 * amounts holds what a price can be for, each per hour: { GJ, kg, m3 }.
 *
 * Heat is never counted twice: two blocks joined by an energy stream, exchangers between streams and the later effects of an evaporator need no utility.
 */
import { normalizeFlowsheet } from "../flowsheet/document.js";
import { checkUserData } from "../thermo/user-data.js";
import { steam, steamSat } from "../thermo/iapws/steam.js";
import { ASSUMPTIONS, degC, lmtd, sig } from "./sizes.js";
import { WATERS } from "./operating-settings.js";

/** Below 1 kW there is no exchanger in the machine list, and no utility here. */
const NO_DUTY_kW = 1;
const TC_WATER = 647.096;       // K, IAPWS: above it no steam condenses
const BOILS_K = 373.15;         // steam below 100 °C would need a vacuum system: not offered as a credit (own choice)
const P_WATER_kPa = 101.325;    // for the enthalpy and density of cooling water: its pressure hardly matters (own choice)
const isObj = v => v != null && typeof v === "object" && !Array.isArray(v);
const sum = v => v.reduce((a, b) => a + b, 0);

/** The utility for a duty (kW, + heats the process) between two process temperatures: { utility, T_K } or { utility, T_in_K, T_out_K }, or { undecided }. */
export function chooseUtility({ duty_kW, T_in_K, T_out_K, fired = false }, get) {
  const near = get("min_approach_K") - 1e-6;
  if (duty_kW > 0) {
    if (fired) return { utility: "fuel", why: "a fired heater, your choice" };
    const hottest = Math.max(T_in_K, T_out_K), own = get("steam_K");
    const level = own ?? [...get("steam_levels_K")].sort((a, b) => a - b).find(T => T - hottest >= near), T_K = level ?? hottest + get("steam_approach_K");
    if (own == null && T_K >= TC_WATER) return { utility: "fuel", why: `no steam condenses hot enough for ${degC(hottest)}` };
    if (!(T_K > hottest)) return { undecided: `your steam of ${degC(T_K)} is not hotter than the process (${degC(hottest)})` };
    if (T_K >= TC_WATER) return { undecided: `no steam condenses at ${degC(T_K)}` };
    return { utility: "steam", T_K, why: own != null ? "your steam" : level != null ? "the lowest steam level of the plant that is hot enough" : `${sig(get("steam_approach_K"))} K above the process: no steam levels are given` };
  }
  const own = get("coolant_K"), all = own ? [["own fluid", own]] : [["cooling water", get("cooling_water_K")], ["chilled water", get("chilled_water_K")], ["brine", get("brine_K")]];
  const found = all.find(([, [i, o]]) => (own || T_out_K - i >= near) && lmtd(T_in_K, T_out_K, i, o) != null);
  if (!found) return { undecided: own ? `your coolant (${degC(own[0])} to ${degC(own[1])}) is not colder than the process` : `no coolant of the list is cold enough for ${degC(T_out_K)}: give the refrigerant's temperatures (coolant_K)` };
  return { utility: found[0], T_in_K: found[1][0], T_out_K: found[1][1], why: own ? "your coolant" : `for a process outlet of ${degC(T_out_K)}` };
}

/** What a duty of Q kW takes of a utility, per hour: { GJ, kg, m3 }; only what is known. */
export function utilityAmounts(Q_kW, u, efficiency = null) {
  const kJ = Q_kW * 3600, GJ = kJ / 1e6;
  if (u.utility === "steam") return { GJ, kg: kJ / steamSat({ T_K: u.T_K }).hfg_kJ_kg };
  if (u.utility === "fuel") return efficiency ? { GJ: GJ / efficiency } : {};
  if (WATERS.includes(u.utility)) {
    const a = steam(u.T_in_K, P_WATER_kPa), kg = kJ / Math.abs(steam(u.T_out_K, P_WATER_kPa).h_kJ_kg - a.h_kJ_kg);
    return { GJ, kg, m3: kg / a.rho_kg_m3 };
  }
  return { GJ };
}

/** The level of steam that a hot unit can raise: at least the smallest approach below its coldest temperature. null when it is too cold. */
export function raisedSteam(coldest_K, get) {
  const near = get("min_approach_K") - 1e-6, levels = get("steam_levels_K");
  const T = levels.length ? [...levels].sort((a, b) => b - a).find(L => coldest_K - L >= near) : coldest_K - get("steam_approach_K");
  return T != null && T >= BOILS_K && T < TC_WATER ? T : null;
}

export function flowsheetUtilities(project, result, { assumptions: plant = {}, machines: over = {}, fired_heater_efficiency: efficiency = null, raise_steam = false } = {}) {
  const isProject = isObj(project) && ("flowsheet" in project || "fugacity_project" in project), userData = checkUserData(isProject ? project.user_data ?? null : null);
  const doc = normalizeFlowsheet(isProject ? project.flowsheet : project, userData);
  const uses = [], raised = [], undecided = [], notes = [], hotUnits = [];
  const getOf = id => key => over[id]?.assume?.[key] ?? plant[key] ?? ASSUMPTIONS[key]?.value ?? null;
  const flowing = (id, side, port) => doc.streams.filter(s => { const [b, p] = s[side].split("."); return b === id && (port == null || p === port); }).map(s => result.streams[s.id]).filter(s => s?.F_kmol_h > 0);
  const wants = id => raise_steam === true || (Array.isArray(raise_steam) && raise_steam.includes(id));
  // two blocks joined by an energy stream exchange their heat
  const joined = new Set((doc.energyStreams ?? []).filter(e => e.from != null && e.to != null).flatMap(e => [e.from, e.to].map(x => String(x).split(".")[0])));

  const add = (head, Q, u) => {
    if (u.undecided) { undecided.push({ ...head, duty_kW: Q, reason: u.undecided }); return; }
    if (u.utility === "fuel" && !efficiency) undecided.push({ ...head, duty_kW: Q, utility: "fuel", field: "fired_heater_efficiency", reason: "the share of the fuel's heat that reaches the process is not given (fired_heater_efficiency)" });
    const { why, ...rest } = u;
    uses.push({ ...head, ...rest, duty_kW: Math.abs(Q), amounts: utilityAmounts(Math.abs(Q), u, efficiency), how: why });
  };
  /** One duty of a block; T: { in, out } of the process. `boils`: cooled by water that boils outside its tubes, as the machine list assumes. */
  function duty(id, block, service, Q, T, { boils = false } = {}) {
    if (!(Math.abs(Q) >= NO_DUTY_kW)) return;
    const head = { id, block, service }, get = getOf(id);
    if (Q < 0) {
      const coldest = Math.min(T.in, T.out), level = raisedSteam(coldest, get);
      if (wants(id) || wants(block)) {
        if (level != null) { raised.push({ ...head, utility: "steam", T_K: level, duty_kW: -Q, amounts: utilityAmounts(-Q, { utility: "steam", T_K: level }), how: `steam raised by the hot unit, counted as income because you say so; the process stays above ${degC(coldest)}` }); return; }
        if (raise_steam !== true) undecided.push({ ...head, duty_kW: Q, credit: true, reason: `it cannot raise steam: its coldest point, ${degC(coldest)}, is too cold${get("steam_levels_K").length ? " for the plant's steam levels" : ""}` });
      }
      if (boils) { notes.push(`${id}: ${sig(-Q)} kW leave through the tubes to boiling water. Neither a cost nor an income is counted; with raise_steam the steam becomes an income.`); return; }
      if (level != null && !Array.isArray(raise_steam)) hotUnits.push(id);
    }
    add(head, Q, chooseUtility({ duty_kW: Q, T_in_K: T.in, T_out_K: T.out, fired: over[id]?.kind === "fired heater" }, get));
  }
  /** The process temperatures of a block with one duty, as in the machine list: a vessel's contents are at its outlet. */
  function ends(b, r) {
    const ins = flowing(b.id, "to"), outs = flowing(b.id, "from"), hold = !["heater", "flash", "extraction"].includes(b.type);
    if (!ins.length || !outs.length) return null;
    const out = ["flash", "extraction"].includes(b.type) ? r.state?.T_K ?? outs[0].T_K : outs[0].T_K, F = sum(ins.map(s => s.F_kmol_h));
    return { in: hold ? out : b.type === "extraction" ? flowing(b.id, "to", "feed")[0]?.T_K ?? out : sum(ins.map(s => s.F_kmol_h * s.T_K)) / F, out };
  }

  for (const b of doc.blocks) {
    const r = result.blocks[b.id], Q = r?.duty_kW ?? 0, side = Q > 0 ? "heater" : "cooler";
    if (!r || ["feed", "product", "mixer", "splitter", "valve", "hx", "pump", "compressor", "expander"].includes(b.type)) continue;
    if (joined.has(b.id)) continue;
    if (b.type === "pipe") { if (Math.abs(Q) >= NO_DUTY_kW) notes.push(`${b.id}: ${sig(Math.abs(Q))} kW pass the pipe's wall; no utility is counted.`); continue; }
    if (b.type === "column") {
      const st = r.state ?? {}, prof = r.profile ?? [], Tt = st.T_distillate_K ?? st.T_top_K, Tb = st.T_bottoms_K ?? st.T_bottom_K;
      if (st.condenser !== "none" && st.condenser_kW > 0) duty(`${b.id}-condenser`, b.id, "overhead condenser", -st.condenser_kW, { in: Tt, out: st.subcooling_K ? st.distillate_T_K ?? Tt : Tt });
      if (st.reboiler_kW > 0) duty(`${b.id}-reboiler`, b.id, "reboiler", st.reboiler_kW, { in: Tb, out: Tb });
      (st.pumparounds ?? []).forEach((p, k) => duty(`${b.id}-pumparound${k + 1}`, b.id, "cools a pumparound", p.duty_kW, { in: p.T_drawn_K, out: p.return_T_K }));
      for (const q of st.stage_duties_kW ?? b.spec?.stage_duties_kW ?? []) { const T = prof.find(s => s.stage === q.stage)?.T_K; duty(`${b.id}-stage${q.stage}`, b.id, "heats or cools a stage", q.duty_kW, { in: T, out: T }); }
      continue;
    }
    if (b.type === "evaporator") {
      if (r.state?.steam_kg_h > 0) uses.push({ id: `${b.id}-effect1`, block: b.id, service: "steam of the first effect", utility: "steam", T_K: r.state.steam_T_K, duty_kW: Q, amounts: { GJ: Q * 0.0036, kg: r.state.steam_kg_h }, how: "the steam of the block" });
      notes.push(`${b.id}: the cooling water of the last effect's condenser and the power of its vacuum and pumps are not in the simulation, so not counted.`);
      continue;
    }
    if (!(Math.abs(Q) >= NO_DUTY_kW)) continue;
    const T = ends(b, r), z = r.sizing?.utility;
    if (b.type === "heater" && z) {          // the block names its own utility
      const head = { id: b.id, block: b.id, service: Q > 0 ? "heater" : "cooler" }, why = "chosen in the block", waters = getOf(b.id);
      if (z.kind === "electric") uses.push({ ...head, utility: "electricity", duty_kW: Q, amounts: { GJ: Q * 0.0036 }, how: "electric heating, chosen in the block" });
      else if (z.kind === "steam") add(head, Q, { utility: "steam", T_K: z.T_in_K, why });
      else if (z.kind === "water") add(head, Q, { utility: Q > 0 ? "hot water" : z.T_in_K >= (waters("cooling_water_K")[0] + waters("chilled_water_K")[0]) / 2 ? "cooling water" : "chilled water", T_in_K: z.T_in_K, T_out_K: z.T_out_K, why });
      else add(head, Q, { utility: "own fluid", T_in_K: z.T_in_K, T_out_K: z.T_out_K, why });
      continue;
    }
    if (!T || ["separator", "membrane"].includes(b.type)) { undecided.push({ id: b.id, block: b.id, service: b.type, duty_kW: Q, reason: T ? `a ${b.type} is not an exchanger: say what heats or cools it, or draw a heater or cooler` : "the block has no flow" }); continue; }
    const main = b.type === "heater", tubes = b.type === "pfr" && r.reaction?.kinetic?.tubes > 1;
    duty(main || tubes ? b.id : `${b.id}-${side}`, b.id, main ? side : `${Q > 0 ? "heats" : "cools"} the ${b.type.replace(/-/g, " ")}`, Q, T, { boils: tubes });
  }
  if (hotUnits.length) notes.push(`${hotUnits.join(", ")} ${hotUnits.length > 1 ? "are" : "is"} hot enough to raise steam. That is not counted; with raise_steam it becomes an income in place of the cooling.`);
  return { uses, raised, undecided, notes };
}

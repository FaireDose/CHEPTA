/**
 * From a solved flowsheet to a list of machines with sizes (roadmap E1; proposal 0032; docs/models/machines.md).
 * No price is calculated here.
 *
 *   listMachines(project, result, options) → { machines, missing, no_machine, warnings }
 *
 *  - project: a project file ({ flowsheet, user_data, cost }) or a flowsheet document; result: solveFlowsheet's answer;
 *  - machines: every machine (src/cost/machine.js), those without a size included, each with its assumptions in words;
 *  - missing: the machines without a size, { id, block, part, kind, reason }: never counted as zero;
 *  - no_machine: the blocks that are not a machine of their own, { block, type, reason }: nothing is left out silently;
 *  - warnings: [{ code, id, message }].
 *
 * options: { material, exchanger_material      the plant's materials; without them the list proposes one and marks it
 *            assumptions: { key: value },      plant-wide, the keys of ASSUMPTIONS (src/cost/sizes.js)
 *            machines: { "<id>": { kind, size: {...}, pressure_bar, vacuum, material, number, spare, own_price,
 *                                  assume: { key: value }, leave_out: true, ... } } }      (OVERRIDES, src/cost/section.js)
 * The project's "cost" section holds the same settings; an option goes before it, field by field.
 * The id of a block's main machine is the block's id; its other machines add their part: "T1-condenser". So an id does not
 * change when another block is added, and an override stays with its machine.
 *
 * The rules and their sources are in src/cost/sizes.js; drums, decanters and column diameters come from src/sizing/.
 */
import { fail, CheptaError } from "../util/errors.js";
import { mixtureConductivity, wilke } from "../units/kinetic-reactors.js";
import { pure, R } from "../thermo/pure.js";
import { checkUserData } from "../thermo/user-data.js";
import { normalizeFlowsheet, flowsheetSystem } from "../flowsheet/document.js";
import { drumGeometry, sizeDecanter, columnDiameter } from "../sizing/sizing.js";
import { trayHydraulics } from "../units/columns/hydraulics.js";
import { blockSystem, intoBlock } from "../units/own-method.js";
import { unitType } from "../units/units.js";
import { steamSat } from "../thermo/iapws/steam.js";
import { MACHINE_KINDS, EXCHANGER_KINDS, MIXED, NO_MATERIAL, checkMachine, checkSize, lackingSizes } from "./machine.js";
import { itemMachines } from "./items.js";
import { reference, sizeName, sizeWords, splitReferences } from "./words.js";
import { checkCostSection, checkSettings, mergeSettings } from "./section.js";
import { ASSUMPTIONS, FAR, cite, HYDROGEN_RICH, OPEN_TANK_BAR, TC_WATER, designPressure, hydrogenFilm, USUAL_METHANOL_1_H, VOLUME_FLOW_NORMAL, degC, halfFull, processExchanger, sig, stirredTank, trayStack, tubeReactor, utilityExchanger, vesselShape } from "./sizes.js";

const ATM = 1.01325, G = 9.80665;
/** A duty below this is the rest of an isothermal balance, not an exchanger (own choice of this list). */
const NO_DUTY_kW = 1;
/** Below 95 kPa a machine is under vacuum; the five plants count 100 kPa as ordinary pressure (own choice of this list). */
const VACUUM_kPa = 95;
/** The tallest column that the five plants keep as one shell is 39.4 m; the one of 76 m is taken as two. */
const TALL_m = 40;
/** A component without a liquid density (a dissolved gas) may be left out up to this mole fraction (own choice of this list). */
const DISSOLVED = 0.1;
const REACTORS = ["conversion-reactor", "yield-reactor", "equilibrium-reactor", "gibbs-reactor", "cstr", "pfr"];
const NO_MACHINE = {
  feed: "A feed is not a machine. Its storage tank is not in the list: add it as a cost item.",
  product: "A product is not a machine. Its storage tank is not in the list: add it as a cost item.",
  mixer: "Two pipes that meet: part of the piping.", splitter: "A pipe that branches: part of the piping.",
  valve: "Valves are part of the piping, which the plant factor holds.",
  pipe: "Piping is held by the plant factor. A long pipeline outside the plant is not: add it as a cost item.",
};

const isObj = v => v != null && typeof v === "object" && !Array.isArray(v);
const gauge = P_kPa => Math.max(0, P_kPa / 100 - ATM);
const sum = v => v.reduce((x, y) => x + y, 0);
const bad = (m, d) => fail("BAD_INPUT", m, d);
/** A machine whose size is not known: the message says why and what to give. */
const miss = m => fail("MISSING_DATA", m);
const nameOf = id => id.replace(/-/g, " ");

/** What listMachines takes; the other settings of a cost section (phase, reactors) are for the prices. */
export const LIST_OPTIONS = Object.freeze(["material", "exchanger_material", "assumptions", "machines"]);
export function listMachines(project, result, options = {}) {
  const isProject = isObj(project) && ("flowsheet" in project || "fugacity_project" in project);
  if (!isObj(options)) throw bad("listMachines: the options must be an object.");
  const strange = Object.keys(options).filter(k => !LIST_OPTIONS.includes(k));
  if (strange.length) throw bad(`listMachines: unknown option "${strange[0]}". Known: ${LIST_OPTIONS.join(", ")}.`);
  checkSettings(options, "listMachines");
  // what the project file keeps (its "cost" section), with the options of this call over it
  const saved = isProject ? checkCostSection(project.cost) : null, set = mergeSettings(saved, options);
  const plant = set.assumptions ?? {}, over = set.machines ?? {};
  const userData = checkUserData(isProject ? project.user_data ?? null : null);
  const doc = normalizeFlowsheet(isProject ? project.flowsheet : project, userData);
  if (doc.blocks.length && !(isObj(result) && isObj(result.blocks) && isObj(result.streams))) throw bad("listMachines: give the solved flowsheet's result, with its blocks and streams.");

  const machines = [], no_machine = [], warnings = [], heavier = [];      // heavier: exchangers with hydrogen-rich gas whose U is made for heavier gas
  const warn = (code, id, message) => { const { text, references } = splitReferences(message); warnings.push({ code, id, message: text, ...(references.length ? { references } : {}) }); };
  let system;
  const sys = () => (system ??= flowsheetSystem(doc, userData));

  // ------------------------------------------------------------ streams and fluids
  const ends = { from: new Map(), to: new Map() };
  for (const s of doc.streams) for (const side of ["from", "to"]) {
    const [b, port] = String(s[side] ?? "").split(".");
    if (!ends[side].has(b)) ends[side].set(b, []);
    if (result.streams[s.id]) ends[side].get(b).push({ port, ...result.streams[s.id] });
  }
  /** The property method a block calculates with: its own (src/units/own-method.js), else the flowsheet's. */
  const sysOf = (id, port = null) => { const b = doc.blocks.find(x => x.id === id); return b?.spec?.method ? blockSystem(unitType(b.type), sys(), b.spec, port) : sys(); };
  // a block with its own method: its streams in that method, each with it (`own`), so that temperatures and densities are the block's
  const inOwn = new Map();
  const asBlock = (id, side, s) => {
    const key = `${id} ${side} ${s.id}`;
    if (["extraction", "splitter", "product"].includes(blockOf.get(id)?.type)) return s;
    if (!inOwn.has(key)) { const own = sysOf(id, s.port); inOwn.set(key, own === sys() && !s.method ? s : { port: s.port, ...intoBlock(own, sys(), s), id: s.id, own }); }
    return inOwn.get(key);
  };
  const anyOwn = doc.blocks.some(b => b.spec?.method) || Object.values(result.streams).some(s => s?.method);
  const flowing = (id, side, port) => (ends[side].get(id) ?? []).filter(s => s.F_kmol_h > 0 && (port == null || s.port === port)).map(s => (anyOwn ? asBlock(id, side, s) : s));
  const inlets = (id, port) => flowing(id, "to", port), outlets = (id, port) => flowing(id, "from", port);
  const total = streams => { const n = sys().ids.map((_, i) => sum(streams.map(s => s.flows[i]))), F = sum(n); return { F, z: n.map(v => v / F) }; };
  const share = (z, id) => { const i = sys().ids.indexOf(id); return i < 0 ? 0 : z[i]; };
  const massShare = (z, id) => { const i = sys().ids.indexOf(id), M = sum(z.map((v, j) => v * sys().MW[j])); return i < 0 ? 0 : z[i] * sys().MW[i] / M; };
  const vapourRho = (T, P, z, own = sys()) => sum(z.map((v, i) => v * own.MW[i])) * P / ((own.phase("vapour", T, P, z).Z ?? 1) * R * T);
  /** kg/m³ and kg/kmol of a liquid from the pure liquids' records, volumes adding up; dissolved gases left out. */
  function liquid(x, T, own = sys()) {
    let v = 0, m = 0, out = 0; const names = [];
    const salty = x.some((v_, i) => v_ > 0 && own.electrolyte?.[i]) ? own.solution?.(T, x) : null;   // water with salts, acids or caustic
    if (salty) return { rho: salty.rho, M: sum(x.map((xi, i) => xi * sys().MW[i])), left: [] };
    x.forEach((xi, i) => {
      if (!(xi > 1e-12)) return;
      const M = sys().MW[i];
      try { v += xi * M / pure(sys().ids[i], { userData }).property("liquidDensity", T); m += xi * M; }
      catch (e) { if (!(e instanceof CheptaError)) throw e; out += xi; if (xi > 1e-6) names.push(nameOf(sys().ids[i])); }
    });
    if (!(v > 0) || out > DISSOLVED * sum(x)) throw miss(`the liquid's density is not known (${names.join(", ")} has no liquid density at ${degC(T)}).`);
    return { rho: m / v, M: sum(x.map((xi, i) => xi * sys().MW[i])), left: names };
  }
  const leftOut = d => (d.left.length ? [`${d.left.join(", ")} dissolved in the liquid is left out of its volume (no liquid density).`] : []);
  /** The liquid of streams: { kg_h, m3_h, solid, left }. */
  function liquids(streams) {
    const r = { kg_h: 0, m3_h: 0, solid: false, left: [] };
    for (const s of streams) for (const p of s.phases ?? []) {
      const F = p.F_kmol_h ?? s.F_kmol_h * p.fraction;
      if (p.type === "solid" && F > 1e-12) r.solid = true;
      if (p.type !== "liquid" || !(F > 0)) continue;
      const d = liquid(compOf(p.composition), s.T_K, s.own), kg = F * d.M;
      r.kg_h += kg; r.m3_h += kg / d.rho; r.left.push(...d.left.filter(n => !r.left.includes(n)));
    }
    return r;
  }
  const compOf = c => (Array.isArray(c) ? c : sys().ids.map(id => c?.[id] ?? 0));
  function vapours(streams) {
    const r = { kg_h: 0, m3_h: 0, kmol_h: 0 };
    for (const s of streams) for (const p of s.phases ?? []) {
      const F = p.F_kmol_h ?? s.F_kmol_h * p.fraction;
      if (p.type !== "vapour" || !(F > 0)) continue;
      const y = compOf(p.composition), kg = F * sum(y.map((v, i) => v * sys().MW[i]));
      r.kg_h += kg; r.kmol_h += F; r.m3_h += kg / vapourRho(s.T_K, s.P_kPa, y, s.own);
    }
    return r;
  }
  /**
   * The film of a gas from its own properties at T (K) and P (kPa), as an ideal gas mixture: { film }, or { lacks } naming the components without a record.
   * Only for hydrogen-rich gas under pressure (HYDROGEN_RICH); {} for every other gas.
   */
  function ownFilm(z, T, P) {
    if (!(share(z, "hydrogen") >= HYDROGEN_RICH.share && P >= HYDROGEN_RICH.P_kPa)) return {};
    const at = z.map((v, i) => i).filter(i => z[i] > 1e-9), y = at.map(i => z[i]), M = at.map(i => sys().MW[i]), lacks = new Set(), rows = {};
    for (const name of ["vapourViscosity", "vapourThermalConductivity", "idealGasHeatCapacity"]) rows[name] = at.map(i => {
      try { return pure(sys().ids[i], { userData }).property(name, T); } catch (e) { if (!(e instanceof CheptaError)) throw e; lacks.add(nameOf(sys().ids[i])); return null; }
    });
    if (lacks.size) return { lacks: [...lacks] };
    const Mm = sum(y.map((v, i) => v * M[i])), mu = rows.vapourViscosity;
    return { film: hydrogenFilm({ rho: Mm * P / (R * T), mu: wilke(y, mu, M), k: mixtureConductivity(y, rows.vapourThermalConductivity, mu, M), cp: 1000 * sum(y.map((v, i) => v * rows.idealGasHeatCapacity[i])) / Mm }) };
  }
  const mostly = z => (massShare(z, "water") >= 0.5 ? "water" : "organic");
  const vf = streams => { const v = sum(streams.map(s => s.F_kmol_h * (s.VF ?? 0))), F = sum(streams.map(s => s.F_kmol_h)); return F > 0 ? v / F : 0; };
  /** What a block's fluid is for the exchanger that heats (duty > 0) or cools it: temperatures, side, pressure. */
  function fluid(id, duty, { hold = false, T_out = null, port = null, T_in = null } = {}) {
    const ins = inlets(id, port), outs = outlets(id, port);
    if (!ins.length || !outs.length) throw miss("the block has no flow.");
    const F = sum(ins.map(s => s.F_kmol_h)), { z } = total(ins);
    const To = T_out ?? outs[0].T_K, Ti = hold ? To : T_in ?? sum(ins.map(s => s.F_kmol_h * s.T_K)) / F;
    const P = Math.max(...ins.map(s => s.P_kPa), ...outs.map(s => s.P_kPa)), a = vf(ins), b = vf(outs), w = mostly(z);
    const gasAt = Math.max(Ti, To), h2 = share(z, "hydrogen");
    let side, own = {};
    if (duty > 0 && a < 0.5 && b > a + 0.02) side = `boiling ${w}`;
    else if (duty < 0 && b < 0.5 && a > b + 0.02) side = w === "water" ? "condensing steam" : "condensing organic";
    else if ((a + b) / 2 >= 0.5) { own = ownFilm(z, (Ti + To) / 2, P); side = { gas: vapourRho(gasAt, P, z, ins[0].own), ...(own.film > 0 ? { film: own.film } : {}) }; }
    else side = w === "water" ? "water" : "organic liquid";
    const gas = typeof side === "object";
    return { T_in_K: Ti, T_out_K: To, side, P_kPa: P, hydrogen: gas && duty < 0 && h2 >= 0.5 && b < a - 1e-3, h2: gas ? h2 : 0, lacks: own.lacks };
  }

  // ------------------------------------------------------------ one machine
  const blockOf = new Map(doc.blocks.map(b => [b.id, b]));
  /** Acids in a block: the five plants propose stainless steel for acetic acid; here for every component named an acid. */
  const acids = id => [...new Set([...inlets(id), ...outlets(id)].flatMap(s => sys().ids.filter((c, i) => /(^|-)acid$/.test(c) && s.flows[i] > 1e-6 * s.F_kmol_h)))];

  function propose(kind, id, T_K) {
    const hx = EXCHANGER_KINDS.includes(kind), hot = T_K != null && T_K > ASSUMPTIONS.stainless_tubes_above_K.value;
    if (hot) return [hx ? "stainless" : "alloy", `${degC(T_K)}; the five published plants need a heat-resistant material above 500 °C`];
    const acid = acids(id);
    if (acid.length) return [hx ? MIXED : "stainless", `${acid.map(nameOf).join(", ")} is in it, as in the ethyl and butyl acetate plants${hx ? "; the process runs in the tubes" : ""}`];
    return ["carbon steel", "no acid and no temperature above 500 °C; corrosion was not checked"];
  }
  /**
   * Add one machine. head: { id, block, part, kind, service }; build(get, kind) returns { size, P_kPa (highest operating
   * pressure, absolute) or pressure_bar, P_low_kPa, T_K, assumptions, number, spare, ... }, or throws why it cannot.
   */
  function add(head, build) {
    const o = over[head.id] ?? {}, own = o.assume ?? {};
    if (machines.some(m => m.id === head.id)) throw bad(`Two machines would be called ${head.id}: rename the block ${head.block}.`);
    if (o.leave_out) { no_machine.push({ block: head.block, type: blockOf.get(head.block)?.type, id: head.id, reason: `${head.id} is left out by you.` }); return null; }
    const changed = new Set();
    const get = key => {
      const mine = own[key] ?? plant[key];
      if (mine !== undefined && key in ASSUMPTIONS) changed.add(key);
      return mine ?? ASSUMPTIONS[key]?.value ?? null;
    };
    let got, missing, kind = o.kind ?? head.kind;
    try { got = build(get, kind); } catch (e) {
      if (!(e instanceof CheptaError)) throw e;
      got = { ...(e.known ?? {}) };
      missing = `Not sized: ${e.message}${/give|choose/i.test(e.message) ? "" : " Give the size, or your own price."}`;
    }
    const { size: sized = {}, sides, P_kPa, P_low_kPa, T_K, assumptions = [], pressure_bar, ...rest } = got;
    kind = o.kind ?? got.kind ?? head.kind;
    const said = [...assumptions];
    for (const k of changed) said.push(`Changed by you: ${ASSUMPTIONS[k].text} = ${[own[k] ?? plant[k]].flat().join(" to ")}${ASSUMPTIONS[k].unit ? ` ${ASSUMPTIONS[k].unit}` : ""}.`);
    // the size: the fields of the kind (a changed kind keeps the ones it shares), then the user's
    const size = Object.fromEntries(Object.entries(sized).filter(([k]) => kind === "other" || k in MACHINE_KINDS[kind]));
    if (o.size) {
      checkSize(kind, o.size, head.id, { free: kind === "other" });
      const vessel = MACHINE_KINDS[kind].diameter_m && MACHINE_KINDS[kind].length_m;
      if (vessel && o.size.volume_m3 != null && o.size.diameter_m == null && o.size.length_m == null) {
        const f = size.volume_m3 > 0 ? Math.cbrt(o.size.volume_m3 / size.volume_m3) : null;
        const shape = f ? { diameter_m: size.diameter_m * f, length_m: size.length_m * f } : vesselShape(o.size.volume_m3, get("vessel_LD"));
        Object.assign(size, { diameter_m: shape.diameter_m, length_m: shape.length_m });
        said.push(f ? "Diameter and length follow your volume in the same proportion." : `Length ${get("vessel_LD")} times the diameter (${cite("vessel_LD")}).`);
      }
      // a reactor with tubes: more tubes, area or volume means more of the same tubes in a wider shell
      const more = kind === "tubular reactor" ? ["tubes", "area_m2", "volume_m3"].find(k => o.size[k] != null && size[k] > 0) : null;
      if (more) {
        const f = o.size[more] / size[more];
        for (const [k, n] of [["tubes", 1], ["area_m2", 1], ["volume_m3", 1], ["shell_diameter_m", 0.5]]) if (size[k] > 0) size[k] *= f ** n;
        said.push("Tubes, area, volume and shell follow your number in proportion.");
      }
      for (const [k, v] of Object.entries(o.size)) { const w = sizeWords({ kind }, k), first = w.name.charAt(0).toUpperCase() + w.name.slice(1); said.push(`${first} ${v === true ? "yes" : v === false ? "no" : v}${w.unit ? ` ${w.unit}` : ""}: given by you${sized[k] != null ? ` (calculated: ${typeof sized[k] === "number" ? sig(sized[k]) : sized[k]})` : ""}.`); };
      Object.assign(size, o.size);
    }
    const lacking = lackingSizes(kind, size);
    if (!lacking.length && (kind !== "other" || o.size)) missing = undefined;
    else if (missing === undefined && lacking.length) missing = `Not sized: a ${kind} needs its ${lacking.map(k => sizeName({ kind }, k)).join(", ")}. Give it, or your own price.`;
    if (o.own_price) missing = undefined;
    // design pressure and vacuum
    let bar = pressure_bar ?? null, vacuum = false, lowSide = null;
    const design = kPa => (kPa >= VACUUM_kPa ? designPressure(gauge(kPa), get) : 0);      // a vacuum stays a vacuum
    if (P_kPa != null) {
      vacuum = (P_low_kPa ?? P_kPa) < VACUUM_kPa;
      if (vacuum && sides && "p_shell_bar" in MACHINE_KINDS[kind]) { const low = ["shell", "tube"].filter(k => sides[k] != null && sides[k] < VACUUM_kPa); lowSide = low.length === 2 ? "both" : low[0] === "tube" ? "tubes" : low[0] ?? null; }
      const open = ["stirred tank", "storage tank"].includes(kind) && !vacuum && gauge(P_kPa) <= OPEN_TANK_BAR;
      bar = open ? gauge(P_kPa) : design(P_kPa);
      const share = 100 * get("pressure_margin_share"), least = get("pressure_margin_bar");
      if (o.pressure_bar == null) said.push(open ? "A tank without pressure, open to the air through a vent: nothing is added to its operating pressure."
        : bar === 0 && vacuum ? "Designed for vacuum." : `Design pressure ${sig(bar)} bar above atmosphere = highest operating pressure, ${sig(gauge(P_kPa))} bar${bar > gauge(P_kPa) ? `, + ${sig(share)} %, at least ${sig(least)} bar (${cite("pressure_margin_bar")})` : ", nothing added"}${!vacuum ? "" : lowSide === "tubes" ? "; the tubes are under vacuum" : lowSide === "shell" ? "; the shell is under vacuum" : "; also designed for vacuum"}.`);
    }
    const outlet = kind === "pump" && P_kPa != null ? { outlet_bar: gauge(P_kPa) } : {};
    if (outlet.outlet_bar != null) said.push(`The price goes by the pressure at the outlet, ${sig(outlet.outlet_bar)} bar above atmosphere, as the prices of pumps are printed.`);
    // the two sides of an exchanger: each its own design pressure, null where it is not known
    if (sides && "p_shell_bar" in MACHINE_KINDS[kind]) for (const [k, kPa] of [["p_shell_bar", sides.shell], ["p_tube_bar", sides.tube]]) if (o.size?.[k] === undefined) size[k] = o.pressure_bar ?? (kPa == null ? null : design(kPa));
    if (o.pressure_bar != null) said.push(`Design pressure: given by you${P_kPa != null ? ` (operating: ${sig(gauge(P_kPa))} bar)` : ""}${sides && "p_shell_bar" in MACHINE_KINDS[kind] ? ", for both sides" : ""}.`);
    // the material: the user's, else a proposal that says so
    const hx = EXCHANGER_KINDS.includes(kind), none = NO_MATERIAL.includes(kind);
    const fromPlant = hx ? set.exchanger_material ?? set.material : set.material;
    let material = o.material ?? (none ? null : fromPlant ?? null), material_assumed;
    if (material == null && !none) {
      const [m, why] = propose(kind, head.block, T_K);
      material = m; material_assumed = true;
      said.push(`Material: ${m} is a proposal, not your choice (${why}). Please confirm it.`);
    }
    if (kind === "fired heater" && size.tubes === "stainless" && material_assumed) material = "stainless";
    // how sure the area is: only for the calculated one
    const area = o.size?.area_m2 == null && hx ? rest : {};
    if (area.hydrogen) heavier.push(head.id);
    const m = checkMachine({ ...head, kind, size, pressure_bar: o.pressure_bar ?? bar, vacuum: o.vacuum ?? vacuum, material, ...(material_assumed ? { material_assumed } : {}),
      number: o.number ?? rest.number ?? 1, spare: o.spare ?? rest.spare ?? 0, simulated: true, assumptions: said,
      ...outlet, ...(lowSide && (o.vacuum ?? vacuum) ? { vacuum_side: lowSide } : {}), ...(area.size_factor ? { size_label: area.size_label, size_factor: area.size_factor } : {}), ...Object.fromEntries(["name", "driver", "drives", "electric_kW"].filter(k => rest[k] != null).map(k => [k, rest[k]])),
      ...Object.fromEntries(["phase", "built_on_site", "own_includes"].filter(k => o[k] != null).map(k => [k, o[k]])),
      ...(kind === "other" && rest.name == null ? { name: head.service ?? head.part ?? head.id } : {}),
      ...(o.own_price ? { own_price: o.own_price } : {}), ...(missing ? { missing } : {}) });
    machines.push(m);
    return m;
  }

  // ------------------------------------------------------------ exchangers for a duty
  /** Two blocks joined by an energy stream are one exchanger: from block → { other, role }. */
  const joined = new Map();
  for (const e of doc.energyStreams ?? []) {
    const p = String(e.from ?? "").split(".")[0], q = String(e.to ?? "").split(".")[0];
    if (blockOf.has(p) && blockOf.has(q)) { joined.set(p, { other: q, role: "hot" }); joined.set(q, { other: p, role: "cold" }); }
  }
  const HOLD = [...REACTORS, "crystallizer"];   // their contents are at the outlet temperature
  const fluidOf = (id, duty) => {
    const t = blockOf.get(id).type;
    return fluid(id, duty, { hold: HOLD.includes(t), ...(t === "flash" ? { T_out: result.blocks[id].state?.T_K } : {}), ...(t === "extraction" ? { T_out: result.blocks[id].state?.T_K, T_in: inlets(id, "feed")[0]?.T_K } : {}) });
  };
  /**
   * What is said of an area with hydrogen-rich gas, and how sure it is. x: the exchanger as sized; sides: its process sides. A user's U or area, or the
   * block's own area, never come here with ownFilm or h2.
   */
  function hydrogenWords(x, sides, get) {
    if (get("U_W_m2K") != null) return {};
    const old = sides.filter(f => f.h2 >= HYDROGEN_RICH.share && !f.hydrogen && !(f.side.film > 0));
    for (const f of old) x.assumptions.push(`The gas is rich in hydrogen, and U is made for heavier gas: such areas mostly come out far too large. ${f.lacks ? `Its own film cannot be calculated: ${f.lacks.join(", ")} has no viscosity, conductivity or heat capacity as a gas at that temperature.` : `Its own film is used only from ${HYDROGEN_RICH.P_kPa / 100} bar.`} Give your own U if you have one.`);
    if (x.ownFilm) x.assumptions.push(`The gas film is calculated from the gas's own properties, because the gas is rich in hydrogen. This size is rough: with the rule 9 of 12 published exchangers came out inside a factor of 2, one fewer than the goal.${reference("decision 2026-12-26-09")} Condensation in the gas is not counted.`);
    return x.ownFilm ? { size_label: "rough", size_factor: [0.5, 2] } : old.length ? { hydrogen: true } : {};
  }
  /** Which side is in the tubes, where the block calculated them (proposal 0031, step B2), and the words for it. */
  const inTubes = v => (v ? { side: v.side, said: `In the tubes: ${v.fluid}, as given in the block: ${v.tubes} tubes, ${sig(v.length_m)} m long. The coefficient of the shell side is the user's.` } : null);
  function utilitySizes(u, q, f, get, tubes = null) {
    const how = hydrogenWords(u, [f], get);
    if (u.P_utility_kPa == null) u.assumptions.push("The pressure of the coolant (or of your steam) is not known, so the shell has no design pressure of its own.");
    const swapped = tubes && tubes.side !== (q > 0 ? "cold" : "hot");   // the utility in the tubes
    u.assumptions.push(tubes ? inTubes(tubes).said : "The process is taken in the tubes, the utility in the shell.");
    return { size: { area_m2: u.area_m2, duty_kW: Math.abs(q) }, sides: swapped ? { shell: f.P_kPa, tube: u.P_utility_kPa ?? null } : { shell: u.P_utility_kPa ?? null, tube: f.P_kPa }, ...how,
      P_kPa: Math.max(f.P_kPa, u.P_utility_kPa ?? 0), P_low_kPa: f.P_kPa, T_K: Math.max(f.T_in_K, f.T_out_K), assumptions: u.assumptions };
  }
  const fired = (q, T, P, get, why) => {
    const hot = T > get("stainless_tubes_above_K");
    return { kind: "fired heater", size: { duty_kW: q, tubes: hot ? "stainless" : "plain" }, P_kPa: P, T_K: T, assumptions: [why,
      `Tubes: ${hot ? "stainless" : "plain"}, a proposal: the process reaches ${degC(T)} (${cite("stainless_tubes_above_K")}).`] };
  };
  /** The size of an exchanger with a utility; f: the process side. A user's "fired heater" gives a fired heater. */
  function withUtility(q, f, get, kind) {
    const hottest = Math.max(f.T_in_K, f.T_out_K);
    if (kind === "fired heater") {
      if (!(q > 0)) throw miss("a fired heater cannot cool: choose another kind.");
      return fired(q, hottest, f.P_kPa, get, `Duty from the simulation, ${sig(q)} kW.`);
    }
    const u = utilityExchanger({ duty_kW: q, ...f }, get);
    if (u.fired) return fired(q, hottest, f.P_kPa, get, `A fired heater, because no steam condenses hot enough for ${degC(u.hottest)}. Duty from the simulation, ${sig(q)} kW.`);
    return utilitySizes(u, q, f, get);
  }
  /** The heating or cooling of a block; the block's own `sizing` first. Nothing below NO_DUTY_kW. */
  function duty(id, q, { main = false, service }) {
    const pair = joined.get(id), machineId = main ? id : `${id}-${q > 0 ? "heater" : "cooler"}`, part = main ? undefined : q > 0 ? "heater" : "cooler";
    if (!(Math.abs(q) >= NO_DUTY_kW)) { if (main) no_machine.push({ block: id, type: blockOf.get(id).type, reason: `Its duty is ${sig(q)} kW: nothing to heat or cool.` }); return; }
    if (pair?.role === "hot") { if (main) no_machine.push({ block: id, type: blockOf.get(id).type, reason: `Its heat goes to ${pair.other}: one exchanger, listed there.` }); return; }
    const head = { id: machineId, block: id, ...(part ? { part } : {}), kind: "heat exchanger", service };
    if (pair) {
      add({ ...head, service: `${service}, with the heat of ${pair.other}` }, get => {
        const hot = fluidOf(pair.other, -1), cold = fluidOf(id, 1), x = processExchanger({ duty_kW: q, hot, cold }, get);
        return between(x, q, hot, cold, get);
      });
      return;
    }
    const z = result.blocks[id].sizing, spec = blockOf.get(id).spec ?? {};
    add(head, (get, kind) => {
      if (main && z?.utility?.kind === "electric") return { kind: "other", name: "electric heater", size: { power_kW: q }, ...pressures(id), assumptions: ["Electric heating, chosen in the block: priced only by your own price."] };
      const f = fluidOf(id, q);
      if (main && z?.area_m2 > 0 && get("U_W_m2K") == null && kind !== "fired heater") {
        const u = z.utility ?? {};
        return utilitySizes({ area_m2: z.area_m2, P_utility_kPa: u.P_kPa ?? null, assumptions: [`Area from the block's own sizing${spec.A_m2 != null ? " (your area)" : ""}: U = ${sig(z.U_W_m2K)} W/(m² K) (${z.U_how}), ${z.arrangement}.`, ...(u.kind === "steam" ? [`Steam of the block: ${degC(u.T_in_K)}.`] : [])] }, q, { ...f, h2: 0 }, get, z.tubes);
      }
      const got = withUtility(q, f, get, kind);
      if (q < 0 && REACTORS.includes(blockOf.get(id).type)) got.assumptions.push("A hot reactor often raises steam instead of heating cooling water: the temperature difference is then smaller and the area larger. Give the temperatures of the coolant and U if so.");
      return got;
    });
  }
  /** An exchanger between two process streams: the higher pressure in the tubes. */
  function between(x, q, hot, cold, get, tubes = null) {
    const tube = tubes ? (tubes.side === "hot" ? hot : cold) : hot.P_kPa >= cold.P_kPa ? hot : cold, shell = tube === hot ? cold : hot;
    const how = hydrogenWords(x, [hot, cold], get);
    x.assumptions.push(tubes ? inTubes(tubes).said : `The ${tube === hot ? "hot" : "cold"} side is taken in the tubes, because its pressure is higher (CHEPTA's own choice).`);
    return { size: { area_m2: x.area_m2, duty_kW: q }, sides: { shell: shell.P_kPa, tube: tube.P_kPa }, ...how, P_kPa: Math.max(tube.P_kPa, shell.P_kPa), P_low_kPa: Math.min(tube.P_kPa, shell.P_kPa), T_K: hot.T_in_K, assumptions: x.assumptions };
  }
  const pressures = id => { const p = [...inlets(id), ...outlets(id)].map(s => s.P_kPa); return p.length ? { P_kPa: Math.max(...p) } : {}; };
  const pumpSize = (m3_h, dP_kPa, rho, eta) => ({ flow_m3_h: m3_h, head_m: dP_kPa * 1000 / (rho * G), shaft_kW: m3_h / 3600 * dP_kPa / eta, density_kg_m3: rho });
  const spares = get => ({ spare: get("pump_spares"), said: `Spare units standing by: ${get("pump_spares")} (${cite("pump_spares")}). The pump's motor is not a machine of its own here.` });

  // ------------------------------------------------------------ the blocks
  function flash(b, r) {
    const T = r.state?.T_K, P = r.state?.P_kPa;
    add({ id: b.id, block: b.id, kind: "drum", service: "vapour-liquid drum" }, get => {
      const v = vapours(outlets(b.id, "vapour")), liq = [...outlets(b.id, "liquid"), ...outlets(b.id, "liquid2")], l = liquids(liq);
      const base = { P_kPa: P, T_K: T }, said = leftOut(l);
      if (l.solid) throw Object.assign(miss("the liquid carries a solid, and no rule here sizes a drum for a slurry. Give its volume."), { known: base });
      if (!(l.m3_h > 0)) throw Object.assign(miss("the drum has no liquid, so no rule sizes it. Give its volume."), { known: base });
      const two = liq.flatMap(s => s.phases).filter(p => p.type === "liquid" && (p.F_kmol_h ?? 1) > 0).length === 2;
      let size;
      if (v.kg_h > 0) {
        const { dimensions: d, notes } = drumGeometry({ WL_kg_s: l.kg_h / 3600, WV_kg_s: v.kg_h / 3600, rhoL: l.kg_h / l.m3_h, rhoV: v.kg_h / v.m3_h }, { fraction: get("drum_fraction"), residence_min: get("drum_min") });
        size = { volume_m3: d.volume_m3, diameter_m: d.D_m, length_m: d.H_m };
        said.unshift(`Upright drum: ${100 * get("drum_fraction")} % of the permitted vapour velocity, ${get("drum_min")} min of liquid (${cite("drum_min")}).`);
        said.push(...notes);
        if (d.HD > 5) warn("DRUM_SHAPE", b.id, `${b.id} comes out ${sig(d.HD, 2)} times as tall as it is wide: with so little vapour a lying drum is usual. Its volume, ${sig(d.volume_m3)} m³, is only a first guess.`);
      } else if (!two) {
        size = vesselShape(halfFull(l.m3_h, get("reflux_min")), get("vessel_LD"));
        said.unshift(`No vapour: a feed drum with ${get("reflux_min")} min of ${sig(l.m3_h)} m³/h, half full (${cite("reflux_min")}).`);
      }
      if (two) {
        const byPort = { vapour: outlets(b.id, "vapour")[0], liquid: outlets(b.id, "liquid")[0], liquid2: outlets(b.id, "liquid2")[0] };
        const { dimensions: d } = sizeDecanter({ type: "flash", state: r.state, outlets: byPort }, { sys: sysOf(b.id) });
        if (!size || d.volume_m3 > size.volume_m3) size = { volume_m3: d.volume_m3, diameter_m: d.D_m, length_m: d.H_m };
        said.push(`Two liquids: the settling of drops of 150 µm needs ${sig(d.volume_m3)} m³${reference("src/sizing/sizing.js")}; the larger of the two volumes is taken.`);
      }
      return { ...base, size, assumptions: said };
    });
    duty(b.id, r.duty_kW ?? 0, { service: "heats or cools the drum's feed" });
  }

  function hx(b, r) {
    const q = r.state?.duty_kW ?? r.sizing?.duty_kW ?? 0;
    if (!(q >= NO_DUTY_kW)) { no_machine.push({ block: b.id, type: b.type, reason: `Its duty is ${sig(q)} kW: nothing is exchanged.` }); return; }
    add({ id: b.id, block: b.id, kind: "heat exchanger", service: "exchanger between two process streams" }, get => {
      const hot = fluid(b.id, -1, { port: "hot" }), cold = fluid(b.id, 1, { port: "cold" }), z = r.sizing ?? {};
      if (z.area_m2 > 0 && get("U_W_m2K") == null) return between({ area_m2: z.area_m2, assumptions: [`Area from the block's own sizing: U = ${sig(z.U_W_m2K)} W/(m² K) (${z.U_how}), ${z.arrangement}.`] }, q, { ...hot, h2: 0 }, { ...cold, h2: 0 }, get, z.tubes);
      return between(processExchanger({ duty_kW: q, hot, cold, dT_K: z.dT_mean_K ?? null }, get), q, hot, cold, get);
    });
  }

  function pump(b, r) {
    add({ id: b.id, block: b.id, kind: "pump", service: "pump" }, get => {
      const s = r.state ?? {}, out = pressures(b.id), sp = spares(get);
      if (!(s.volume_m3_h > 0)) throw miss("the pump has no flow.");
      const flow = { flow_m3_h: s.volume_m3_h };
      if (!(s.dP_kPa > 0)) throw Object.assign(miss("the simulation gives the pump no pressure rise. Give its head and its shaft power."), { known: { size: flow, ...out, spare: sp.spare, assumptions: [sp.said] } });
      const l = liquids(inlets(b.id));
      return { size: { ...flow, head_m: s.dP_kPa * 1000 / (l.kg_h / l.m3_h * G), shaft_kW: s.power_kW, density_kg_m3: l.kg_h / l.m3_h }, ...out, T_K: inlets(b.id)[0]?.T_K, spare: sp.spare,
        assumptions: [`Flow, pressure rise and power from the simulation (efficiency ${sig(100 * s.efficiency)} %).`, sp.said, ...leftOut(l)] };
    });
  }

  /** The two gases whose machines have prices of their own: "air" (nitrogen with 15 to 25 % oxygen, 2 % of anything else) and "steam". */
  const gasName = z => {
    const o2 = share(z, "oxygen"), dry = o2 + share(z, "nitrogen") + share(z, "argon");
    return dry >= 0.98 && o2 >= 0.15 && o2 <= 0.25 ? "air" : share(z, "water") >= 0.99 ? "steam" : null;
  };
  function gasMachine(b, r) {
    const up = b.type === "compressor", kW = Math.abs(r.state?.power_kW ?? 0), driver = over[b.id]?.assume?.driver ?? "motor";
    const main = add({ id: b.id, block: b.id, kind: up ? "compressor" : "turbine", service: up ? "compressor" : "expander" }, get => {
      const [i] = inlets(b.id), [o] = outlets(b.id);
      if (!i || !(kW > 0)) throw miss("the machine has no flow or no change of pressure. Give its size.");
      const p = { P_kPa: Math.max(i.P_kPa, o.P_kPa), P_low_kPa: Math.min(i.P_kPa, o.P_kPa), T_K: Math.max(i.T_K, o.T_K) };
      const power = `Shaft power from the simulation (isentropic efficiency ${sig(100 * r.state.efficiency)} %).`;
      const { z } = total([i]);
      const gas = gasName(z) ?? z.map((v, k) => [v, nameOf(sys().ids[k])]).filter(([v]) => v >= 0.05).sort((x, y) => y[0] - x[0]).map(([v, n]) => (v > 0.99 ? n : `${n} ${sig(100 * v, 2)} %`)).join(", ");
      if (!up) return { size: { shaft_kW: kW, gas }, ...p, assumptions: [power, "One unit. A generator is not a machine of its own here."] };
      const blower = o.P_kPa <= 110;
      return { kind: blower ? "blower" : "compressor", size: { shaft_kW: kW, flow_m3_h: vapours([i]).m3_h, p_in_bar_abs: i.P_kPa / 100, p_out_bar_abs: o.P_kPa / 100, gas }, ...p, driver,
        assumptions: [power, driver === "motor" ? `Driven by an electric motor, assumed; it is listed as ${b.id}-motor.` : driver === "turbine" ? `Driven by a turbine, your choice; it is listed as ${b.id}-turbine.` : "Without its driver, your choice.",
          ...(blower ? ["A blower: it leaves at 1.1 bar absolute or less, like the air blower of the methanol plant."] : [])] };
    });
    const shaft_kW = main?.size.shaft_kW;   // the user's shaft power, if they changed it
    if (!up || !(shaft_kW > 0) || driver === "none") return;
    add({ id: `${b.id}-${driver}`, block: b.id, part: driver, kind: driver, service: `drives ${b.id}` }, get => {
      if (driver === "turbine") return { size: { shaft_kW, gas: "steam" }, drives: b.id, assumptions: ["The compressor's shaft power. A steam turbine is taken; its steam pressure is not known."] };
      return { size: { shaft_kW }, drives: b.id, number: main.number, spare: main.spare, electric_kW: shaft_kW / get("motor_efficiency"),
        assumptions: [`Power at the shaft; the electricity is this / ${get("motor_efficiency")} (${cite("motor_efficiency")}).`, "Check the price of the compressor: if it holds the motor already, do not count this line twice."] };
    });
  }

  function reactor(b, r) {
    const kin = r.reaction?.kinetic ?? {}, outs = outlets(b.id), wet = outs.some(s => (s.phases ?? []).some(p => p.type === "liquid" && p.fraction > 0.02));
    let volume = null;
    if (b.type === "pfr") {
      add({ id: b.id, block: b.id, kind: "tubular reactor", service: "plug-flow reactor" }, get => {
        if (!(kin.L_m > 0 && kin.D_m > 0)) throw miss("the tubes are not in the result.");
        const t = tubeReactor(kin, get), T = outs[0]?.T_K, P = pressures(b.id), wall = get("tube_wall_m");
        volume = kin.V_m3;
        const bundle = kin.tubes > 1 ? { tubes: t.each, tube_od_m: kin.D_m + 2 * wall, tube_wall_m: wall, tube_length_m: kin.L_m } : {};
        // cooled by water that boils outside the tubes: at most at the reactor's temperature, which gives the steam pressure
        const steam = kin.tubes > 1 && r.duty_kW < 0 && T < TC_WATER ? steamSat({ T_K: T }).P_kPa : null;
        return { size: { ...t.size, ...bundle }, sides: { shell: steam, tube: P.P_kPa }, number: t.shells, ...P, T_K: T, assumptions: [
          ...(steam != null ? [`Cooled by water that boils in the shell, assumed, at ${degC(T)} at most: ${sig(steam / 100)} bar absolute.`] : kin.tubes > 1 ? ["What flows in the shell is not known: its pressure is empty."] : []), `${sig(kin.tubes)} tube${kin.tubes > 1 ? "s" : ""} of ${sig(1000 * kin.D_m)} mm inside and ${sig(kin.L_m)} m, as simulated.`,
          kin.tubes > 1 ? `Shells of at most ${get("reactor_shell_m")} m, ${sig(t.each)} tubes in each, tube wall ${1000 * get("tube_wall_m")} mm (${cite("reactor_shell_m")}).` : "One pipe, without a shell.", "Catalyst is not in the list."] };
      });
    } else {
      add({ id: b.id, block: b.id, kind: b.type === "cstr" && wet ? "stirred tank" : "reactor vessel", service: `${nameOf(b.type)}` }, (get, kind) => {
        const base = { ...pressures(b.id), T_K: outs[0]?.T_K }, time = get("residence_s"), said = [];
        let V = kin.V_m3 ?? null;
        if (V != null) said.push(`Volume ${sig(V)} m³, as simulated.`);
        if (time != null) {
          V = (liquids(outs).m3_h + vapours(outs).m3_h) / 3600 * time;
          said.splice(0, 1, `Volume ${sig(V)} m³ = ${sig(time)} s (given by you) of the volume flow at the outlet.`);
        }
        if (!(V > 0)) throw Object.assign(miss(b.type === "cstr" ? "the reactor is given by its catalyst, not by its volume. Give the volume, or a residence time." : `a ${nameOf(b.type)} calculates the balance and no volume. Give the volume, or a residence time.`), { known: base });
        volume = V;
        if (kind === "stirred tank") {
          const solid = kin.W_kg != null || outs.some(s => (s.phases ?? []).some(p => p.type === "solid" && p.fraction > 1e-9)), k = get("mixer_kW_m3") ?? (solid ? 0.2 : 0.1);
          return { ...base, size: stirredTank(V, k, get), assumptions: [...said, `Tank ${100 * get("tank_fill")} % full (${cite("tank_fill")}).`,
            `Mixer: ${k} kW per m³ of liquid${get("mixer_kW_m3") != null ? "" : `, ${solid ? "solids in suspension" : "blending"} (${cite("mixer_kW_m3")})`}, 10 % for the gland, 20 % drive loss.`] };
        }
        return { ...base, size: vesselShape(V, get("vessel_LD")), assumptions: [...said, `Length ${get("vessel_LD")} times the diameter (${cite("vessel_LD")}).`, "Catalyst, lining and internals are not in the list."] };
      });
    }
    const listed = machines.find(m => m.id === b.id), mine = listed?.size.volume_m3;
    // a tubular reactor for methanol: what it makes, for the comparison with the usual size (price half)
    const t_day = made(r, "methanol") * methanolMW() * 24 / 1000;
    if (listed?.kind === "tubular reactor" && makesMethanol(r) && listed.size.methanol_t_day == null) {
      listed.size.methanol_t_day = t_day;
      listed.assumptions.push(`It makes ${sig(t_day)} t of methanol a day by the reactor's balance: compared with reactors of the usual size.`);
    }
    if (over[b.id]?.size?.volume_m3 != null) volume = mine * listed.number * (listed.kind === "stirred tank" ? over[b.id].assume?.tank_fill ?? plant.tank_fill ?? ASSUMPTIONS.tank_fill.value : 1);
    reactorSize(b, r, volume);
    if (b.type === "pfr" && kin.tubes > 1) {
      const m = machines.find(x => x.id === b.id);
      if (m && Math.abs(r.duty_kW ?? 0) >= NO_DUTY_kW) m.assumptions.push(`The heat, ${sig(Math.abs(r.duty_kW))} kW, passes the tube walls: no other exchanger is listed.`);
    } else duty(b.id, r.duty_kW ?? 0, { service: "heats or cools the reactor" });
  }
  /** kmol/h of a component that a reactor makes (negative: uses). */
  const made = (r, id) => { const i = sys().ids.indexOf(id); return i < 0 ? 0 : r.reaction?.generation?.[i] ?? 0; };
  const makesMethanol = r => made(r, "methanol") > 0 && made(r, "hydrogen") < 0;
  const methanolMW = () => sys().MW[sys().ids.indexOf("methanol")] ?? 0;
  /** The warning on a reactor far from the usual size: gas (0 °C, 1 atm) per hour and volume. */
  function reactorSize(b, r, volume) {
    const F = vapours(inlets(b.id)).kmol_h, methanol = makesMethanol(r), given = over[b.id]?.assume?.usual_space_velocity_1_h;
    const usual = given ?? (methanol ? USUAL_METHANOL_1_H : null), m = machines.find(x => x.id === b.id);
    if (!m || !(volume > 0)) return;
    if (usual == null || !(F > 0)) { m.assumptions.push("The size is not compared with a usual one: none is recorded for this reaction."); return; }
    const sv = F * VOLUME_FLOW_NORMAL / volume, ratio = usual / sv;
    m.assumptions.push(`Gas load ${sig(sv)} m³ (0 °C, 1 atm) per hour and m³; usual: ${sig(usual)} (${given ? "given by you" : `Lurgi design${reference("decision 2026-12-25-16")}`}).`);
    if (ratio > FAR || ratio < 1 / FAR) {
      warn("REACTOR_SIZE", b.id, `${b.id} is about ${sig(ratio > 1 ? ratio : 1 / ratio, 2)} times ${ratio > 1 ? "larger" : "smaller"} than usual for its gas (${sig(sv)} instead of ${sig(usual)} m³ of gas per hour and m³). Check the reactor before you use its price${methanol ? "; gas of carbon dioxide and hydrogen needs somewhat more than the usual gas" : ""}.`);
    }
  }

  function column(b, r) {
    const st = r.state ?? {}, prof = r.profile ?? [], id = b.id, first = prof[0], short = st.mode === "shortcut";
    const Pt = st.P_top_kPa ?? first?.P_kPa ?? st.P_kPa, Pb = st.P_bottom_kPa ?? prof.at(-1)?.P_kPa ?? st.P_kPa, Tt = st.T_distillate_K ?? st.T_top_K, Tb = st.T_bottoms_K ?? st.T_bottom_K;
    const condenser = st.condenser !== "none" && st.condenser_kW > 0, reboiler = st.reboiler_kW > 0;
    const vec = o => sys().ids.map(c => Number(o?.[c] ?? 0));
    add({ id, block: id, kind: "tray column", service: "column" }, (get, kind) => {
      const base = { P_kPa: Pb, P_low_kPa: Pt, T_K: Math.max(Tb, Tt) }, spec = { tray_spacing_m: get("tray_spacing_m"), design_fraction: get("design_fraction") };
      const said = [];
      let D = r.sizing?.dimensions?.D_m;
      if (D > 0) said.push("Diameter from the block's own sizing.");
      else {
        D = diameter(b, r, spec, short, said);
        said.push(`Diameter: ${100 * spec.design_fraction} % of flooding on the tray that needs the largest area (Fair's chart; ${cite("design_fraction")}${reference("src/sizing/sizing.js")}).`);
      }
      if (kind === "packed column") {
        const h = get("packed_height_m");
        if (!(h > 0)) throw Object.assign(miss("a packed column needs the height of its packing. Give that height."), { known: { ...base, size: { diameter_m: D }, assumptions: said } });
        said.push(`${sig(h)} m of packing, given by you, + ${get("column_ends_m")} m (${cite("column_ends_m")}). The diameter is that of a tray column.`);
        return { ...base, size: { diameter_m: D, height_m: h + get("column_ends_m"), packing_m3: Math.PI / 4 * D * D * h }, assumptions: said };
      }
      const ends = (st.condenser === "none" ? 0 : 1) + (st.reboiler_kW != null ? 1 : 0), shells = over[id]?.number ?? 1, t = trayStack({ stages: st.stages, ends, shells }, get);
      said.push(`${t.all} trays = (${st.stages} stages − ${ends} for the condenser and the reboiler) / ${get("tray_efficiency")} (${cite("tray_efficiency")}).`,
        `Height = ${t.trays} × ${get("tray_spacing_m")} m + ${get("column_ends_m")} m${shells > 1 ? `, in each of ${shells} shells one after the other (your choice)` : ""}.`);
      if (short) said.push("From a shortcut column: its two ends only, not every tray.");
      if (t.height_m > TALL_m) warn("TALL_COLUMN", id, `${id} would be ${sig(t.height_m)} m tall. In the five published plants the tallest single shell is 39 m and a column of 76 m was taken as two shells: set the number to 2 if you want that.`);
      return { ...base, size: { diameter_m: D, height_m: t.height_m, trays: t.trays }, assumptions: said };
    });
    const dist = outlets(id, "distillate");
    const reflux = () => { const x = vec(first?.x), d = liquid(x, first?.T_K ?? Tt); return { m3_h: first.L_kmol_h * d.M / d.rho, left: d.left }; };
    /** Reflux and liquid distillate, m³/h, and the density. */
    const overhead = () => {
      if (!(first?.L_kmol_h > 0)) throw miss("the reflux is not in the result.");
      const a = reflux(), d = liquids(dist), kg = first.L_kmol_h * sum(vec(first.x).map((v, i) => v * sys().MW[i])) + d.kg_h;
      return { m3_h: a.m3_h + d.m3_h, rho: kg / (a.m3_h + d.m3_h), left: a.left, liquid: d.m3_h > 0 };
    };
    if (condenser) {
      const z = () => (dist.length || outlets(id, "vapour_distillate").length ? total([...dist, ...outlets(id, "vapour_distillate")]).z : vec(first.x));
      add({ id: `${id}-condenser`, block: id, part: "condenser", kind: "condenser", service: "overhead condenser" }, (get, kind) => {
        const side = mostly(z()) === "water" ? "condensing steam" : "condensing organic", f = { T_in_K: Tt, T_out_K: st.subcooling_K ? st.distillate_T_K ?? Tt : Tt, side, P_kPa: Pt, h2: 0 };
        return withUtility(-st.condenser_kW, f, get, kind);
      });
      const decanter = st.condenser === "decanter";
      add({ id: `${id}-reflux-drum`, block: id, part: decanter ? "decanter" : "reflux drum", kind: "drum", service: decanter ? "separates the two liquids of the condensate" : "holds the reflux" }, get => {
        const o = overhead(), min = get(decanter ? "settler_min" : "reflux_min");
        return { size: vesselShape(decanter ? o.m3_h / 60 * min : halfFull(o.m3_h, min), get("vessel_LD")), P_kPa: Pt, T_K: Tt, assumptions: [
          `${min} min of ${sig(o.m3_h)} m³/h (reflux${o.liquid ? " and liquid distillate" : ""})${decanter ? ", full" : ", half full"} (${ASSUMPTIONS[decanter ? "settler_min" : "reflux_min"].source}).`,
          `Length ${get("vessel_LD")} times the diameter (${cite("vessel_LD")}).`, ...leftOut(o)] };
      });
      add({ id: `${id}-reflux-pump`, block: id, part: "reflux pump", kind: "pump", service: "returns the reflux" }, get => {
        const o = overhead(), bar = get("reflux_pump_bar"), sp = spares(get);
        return { size: pumpSize(o.m3_h, 100 * bar, o.rho, 0.75), P_kPa: Pt + 100 * bar, T_K: Tt, spare: sp.spare, assumptions: [
          `${sig(o.m3_h)} m³/h (reflux${o.liquid ? " and liquid distillate" : ""}), pressure rise ${bar} bar (${cite("reflux_pump_bar")}), efficiency 75 % (the pump block's typical value).`, sp.said, ...leftOut(o)] };
      });
    }
    if (reboiler) {
      add({ id: `${id}-reboiler`, block: id, part: "reboiler", kind: "heat exchanger", service: "reboiler" }, (get, kind) => {
        const zb = total(outlets(id, "bottoms")).z, f = { T_in_K: Tb, T_out_K: Tb, side: `boiling ${mostly(zb)}`, P_kPa: Pb, h2: 0 }, got = withUtility(st.reboiler_kW, f, get, kind);
        if (kind === "heat exchanger" && got.kind == null) got.assumptions.push("A thermosiphon is assumed, not a kettle, as in the five published plants; choose \"kettle reboiler\" if it is one.");
        return got;
      });
    }
    (st.pumparounds ?? []).forEach((p, k) => {
      const at = prof.find(s => s.stage === p.from_stage), n = `${k + 1}`, x = vec(at?.x);
      if (Math.abs(p.duty_kW) >= NO_DUTY_kW) add({ id: `${id}-pumparound${n}`, block: id, part: `pumparound ${n}`, kind: "heat exchanger", service: "cools a pumparound" }, (get, kind) =>
        withUtility(p.duty_kW, { T_in_K: p.T_drawn_K, T_out_K: p.return_T_K, side: mostly(x) === "water" ? "water" : "organic liquid", P_kPa: at.P_kPa, h2: 0 }, get, kind));
      add({ id: `${id}-pumparound${n}-pump`, block: id, part: `pumparound ${n} pump`, kind: "pump", service: "drives a pumparound" }, get => {
        const d = liquid(x, p.T_drawn_K), bar = get("reflux_pump_bar"), sp = spares(get);
        return { size: pumpSize(p.flow_kmol_h * d.M / d.rho, 100 * bar, d.rho, 0.75), P_kPa: at.P_kPa + 100 * bar, T_K: p.T_drawn_K, spare: sp.spare, assumptions: [`Pressure rise ${bar} bar, taken as for a reflux pump; efficiency 75 %.`, sp.said, ...leftOut(d)] };
      });
    });
    const side = st.stage_duties_kW ?? (b.spec?.stage_duties_kW ?? []);
    for (const q of side) if (Math.abs(q.duty_kW) >= NO_DUTY_kW) {
      const at = prof.find(s => s.stage === q.stage);
      add({ id: `${id}-stage${q.stage}`, block: id, part: `stage ${q.stage} ${q.duty_kW > 0 ? "heater" : "cooler"}`, kind: "heat exchanger", service: "heats or cools a stage" }, (get, kind) =>
        withUtility(q.duty_kW, { T_in_K: at.T_K, T_out_K: at.T_K, side: q.duty_kW > 0 ? `boiling ${mostly(vec(at.x))}` : mostly(vec(at.x)) === "water" ? "condensing steam" : "condensing organic", P_kPa: at.P_kPa, h2: 0 }, get, kind));
    }
  }
  /** The diameter: columnDiameter on the profile; with a dissolved gas left out where it has no density; the shortcut's two ends. */
  function diameter(b, r, spec, short, said) {
    const own = r.state?.method, vec = o => sys().ids.map(c => Number(o?.[c] ?? 0));
    if (!short) {
      const s = own ? flowsheetSystem({ ...doc, thermo: Object.fromEntries(["model", "vapour", "mixing", "sets", "prefer"].filter(k => own[k] != null).map(k => [k, own[k]])) }, userData) : sys();
      try { return columnDiameter(r, { sys: s, ...spec }).dimensions.D_m; } catch (e) { if (!(e instanceof CheptaError) || !["MISSING_DATA", "OUT_OF_RANGE"].includes(e.code)) throw e; }
    }
    const tray = (stage, T, P, L, V, x, y) => {
      const d = liquid(x, T), M = z => sum(z.map((v, i) => v * sys().MW[i]));
      for (const n of d.left) if (!said.some(t => t.startsWith(n))) said.push(`${n} dissolved in the liquid is left out of its density and surface tension.`);
      let v = 0, root = 0;
      x.forEach((xi, i) => {
        if (!(xi > 1e-12)) return;
        const c = pure(sys().ids[i], { userData });
        try { const vi = xi * sys().MW[i] / c.property("liquidDensity", T); root += vi * Math.sqrt(c.property("surfaceTension", T)); v += vi; } catch (e) { if (!(e instanceof CheptaError)) throw e; }
      });
      if (!(root > 0)) throw miss("the liquid's surface tension is not known. Give the diameter.");
      return { stage, WL_kg_s: L * d.M / 3600, WV_kg_s: V * M(y) / 3600, rhoL: d.rho, rhoV: vapourRho(T, P, y), sigma_N_m: (root / v) ** 2 };
    };
    if (!short) return trayHydraulics(r.profile.filter(s => s.name !== "condenser" && s.name !== "reboiler").map(s => tray(s.stage, s.T_K, s.P_kPa, s.L_kmol_h, s.V_kmol_h, vec(s.x), vec(s.y))), spec).dimensions.D_m;
    const st = r.state, V = (st.R + 1) * st.D_kmol_h, [d] = outlets(b.id, "distillate"), [w] = outlets(b.id, "bottoms"), Vb = r.profile.at(-1).V_kmol_h;
    return trayHydraulics([tray(1, d.T_K, st.P_top_kPa, st.R * st.D_kmol_h, V, d.z, d.z), tray(2, w.T_K, st.P_bottom_kPa, Vb + st.B_kmol_h, Vb, w.z, w.z)], spec).dimensions.D_m;
  }

  function membrane(b, r) {
    add({ id: b.id, block: b.id, kind: "membrane", service: "gas membrane" }, () => {
      if (!(r.state?.A_m2 > 0)) throw miss("the membrane's area is not in the result.");
      return { size: { area_m2: r.state.A_m2 }, P_kPa: r.state.P_feed_kPa, T_K: r.state.T_K, assumptions: ["Area from the simulation. Housings and the pretreatment of the gas are not in the list.",
        ...(Math.abs(r.duty_kW ?? 0) >= NO_DUTY_kW ? [`${sig(r.duty_kW)} kW keep it at one temperature in the simulation; no exchanger is listed for it.`] : [])] };
    });
  }

  function evaporator(b, r) {
    const st = r.state ?? {}, acidSide = acids(b.id);
    (r.profile ?? []).forEach((e, k) => {
      const n = e.effect ?? k + 1, Ps = k === 0 ? st.steam_P_kPa : r.profile[k - 1].P_kPa;
      add({ id: `${b.id}-effect${n}`, block: b.id, part: `effect ${n} heating surface`, kind: "heat exchanger", service: "boils the solution" }, get => {
        const given = e.A_m2 > 0 && get("U_W_m2K") == null;
        const x = given ? { area_m2: e.A_m2, assumptions: [`Area from the block: U = ${sig(e.U_W_m2K)} W/(m² K), your value.`] }
          : processExchanger({ duty_kW: e.duty_kW, hot: { side: "condensing steam" }, cold: { side: "boiling" }, dT_K: e.dT_K }, get);
        x.assumptions.push(`${k === 0 ? "Heated by steam" : `Heated by the vapour of effect ${n - 1}`}; the solution is taken in the tubes.`);
        return { size: { area_m2: x.area_m2, duty_kW: e.duty_kW }, sides: { shell: Ps, tube: e.P_kPa }, P_kPa: Math.max(Ps, e.P_kPa), P_low_kPa: Math.min(Ps, e.P_kPa), T_K: e.T_K, assumptions: x.assumptions };
      });
      add({ id: `${b.id}-effect${n}-drum`, block: b.id, part: `effect ${n} separator`, kind: "drum", service: "separates vapour and solution" }, get => {
        const w = sys().ids.map(c => e.liquid_mass_fractions?.[c] ?? 0), mol = w.map((v, i) => v / sys().MW[i]), l = liquid(mol.map(v => v / sum(mol)), e.T_K), water = sys().ids.map(c => (c === "water" ? 1 : 0));
        if (!(e.vapour_kg_h > 0)) throw miss("the effect makes no vapour.");
        const { dimensions: d } = drumGeometry({ WL_kg_s: e.liquid_kg_h / 3600, WV_kg_s: e.vapour_kg_h / 3600, rhoL: l.rho, rhoV: vapourRho(e.T_K, e.P_kPa, water, sysOf(b.id)) }, { fraction: get("drum_fraction"), residence_min: get("drum_min") });
        return { size: { volume_m3: d.volume_m3, diameter_m: d.D_m, length_m: d.H_m }, P_kPa: e.P_kPa, T_K: e.T_K, assumptions: [`Upright drum: ${100 * get("drum_fraction")} % of the permitted vapour velocity, ${get("drum_min")} min of liquid (${cite("drum_min")}).`,
          ...(l.left.length ? [`${l.left.join(", ")} has no liquid density: the solution is taken with the density of the rest.`] : [])] };
      });
    });
    if (!(r.profile ?? []).length) add({ id: b.id, block: b.id, kind: "heat exchanger", service: "evaporator" }, () => { throw miss("the effects are not in the result. Give the area."); });
    if (acidSide.length || r.profile?.length) warn("NOT_IN_BLOCK", b.id, `${b.id}: the condenser of the last effect's vapour and the pumps between the effects are not in the simulation, so not in the list. Add them as cost items.`);
  }

  function extraction(b, r) {
    add({ id: b.id, block: b.id, part: "settlers", kind: "drum", service: "extraction, one settler per stage" }, get => {
      const l = liquids(inlets(b.id)), min = get("settler_min"), v = l.m3_h / 60 * min;
      if (!(v > 0 && r.state?.stages > 0)) throw miss("the extraction has no flow or no stages.");
      return { size: vesselShape(v, get("vessel_LD")), number: r.state.stages, P_kPa: r.state.P_kPa, T_K: r.state.T_K, assumptions: [
        `One settler for each of the ${r.state.stages} equilibrium stages, ${min} min of ${sig(l.m3_h)} m³/h (${cite("settler_min")}).`, "The mixers of the stages are not in the list; an extraction column would be another machine.", ...leftOut(l)] };
    });
    duty(b.id, r.duty_kW ?? 0, { service: "heats or cools the extraction" });
  }

  function crystallizer(b, r) {
    add({ id: b.id, block: b.id, kind: "stirred tank", service: "crystallizer" }, get => {
      const base = { P_kPa: r.state?.P_kPa, T_K: r.state?.T_K }, t = get("residence_s");
      if (!(t > 0)) throw Object.assign(miss("no accepted residence time of a crystallizer is recorded. Give a residence time, or the volume and the power of the mixer."), { known: base });
      const l = liquids(inlets(b.id)), V = l.m3_h / 3600 * t, k = get("mixer_kW_m3") ?? 0.2;
      return { ...base, size: stirredTank(V, k, get), assumptions: [`${sig(t)} s (given by you) of ${sig(l.m3_h)} m³/h of feed; tank ${100 * get("tank_fill")} % full (${cite("tank_fill")}).`,
        `Mixer: ${k} kW per m³${get("mixer_kW_m3") != null ? "" : `, solids in suspension (${cite("mixer_kW_m3")})`}, 10 % for the gland, 20 % drive loss.`, "The filter or centrifuge for the crystals is not in the list: add it as a cost item.", ...leftOut(l)] };
    });
    duty(b.id, r.duty_kW ?? 0, { service: "heats or cools the crystallizer" });
  }

  const BUILD = { flash, hx, pump, compressor: gasMachine, expander: gasMachine, column, membrane, evaporator, extraction, crystallizer, ...Object.fromEntries(REACTORS.map(t => [t, reactor])),
    heater: (b, r) => duty(b.id, r.duty_kW ?? 0, { main: true, service: (r.duty_kW ?? 0) > 0 ? "heater" : "cooler" }) };
  for (const b of doc.blocks) {
    if (NO_MACHINE[b.type]) { no_machine.push({ block: b.id, type: b.type, reason: NO_MACHINE[b.type] }); continue; }
    const r = result.blocks[b.id];
    if (r && BUILD[b.type]) { BUILD[b.type](b, r); continue; }
    const why = !r ? "the block is not calculated: solve the flowsheet first, or give the machine and its size."
      : b.type === "separator" ? "a component separator is a balance, not a machine. Say which machine does it and give its size, or your own price."
        : `CHEPTA does not know which machine a "${b.type}" is. Say which one and give its size, or your own price.`;
    add({ id: b.id, block: b.id, kind: "other", service: b.type }, () => { throw miss(why); });
  }

  // ------------------------------------------------------------ cost items, and what holds for the whole list
  if (isProject) for (const m of itemMachines(project.cost)) {
    if (machines.some(x => x.id === m.id)) throw bad(`cost.items: ${m.id} is also the id of a machine of the flowsheet; give the item another id.`);
    if (over[m.id]) throw bad(`machines, ${m.id}: it is a cost item; change it in cost.items.`);
    machines.push(m);
  }
  const known = new Set([...machines.map(m => m.id), ...no_machine.map(n => n.id)]), lost = Object.keys(over).filter(id => !known.has(id));
  const asked_now = lost.filter(id => options.machines && Object.hasOwn(options.machines, id)), old = lost.filter(id => !asked_now.includes(id));
  if (asked_now.length) throw bad(`machines: no machine is called ${asked_now.map(i => `"${i}"`).join(", ")}. The list has: ${machines.map(m => m.id).join(", ") || "none"}.`);
  // saved in the project for a block that is gone, or has another machine now: said, never a crash
  if (old.length) warn("OLD_CHANGE", null, `The project keeps changes for ${old.join(", ")}, but the flowsheet has no such machine now: they are not used.`);
  const low = machines.filter(m => m.simulated && m.vacuum);
  if (low.length) warn("VACUUM", null, `${low.map(m => m.id).join(", ")} run${low.length > 1 ? "" : "s"} under vacuum. The ejectors or vacuum pumps are not in the simulation: add them as cost items.`);
  // an area from calculated tubes does not come from a typical U: the block says how unsure it is
  const fromTubes = m => m.assumptions?.some(a => /^In the tubes: .*as given in the block/.test(a));
  if (machines.some(m => m.simulated && !m.missing && EXCHANGER_KINDS.includes(m.kind) && !fromTubes(m))) warn("EXCHANGER_AREA", null, `An exchanger's area from a typical U can be wrong by a factor of 2, which changes its price by 0.57 to 2 times.${reference("decision 2026-12-25-11")} Give your own U or area where you have one.`);
  const rich = machines.filter(m => m.size_label === "rough" && EXCHANGER_KINDS.includes(m.kind)).map(m => m.id), one = ids => ids.length === 1;
  if (rich.length) warn("HYDROGEN_AREA", null, `The area of ${rich.join(", ")} is rough, because the gas is rich in hydrogen: with the rule used, 9 of 12 published exchangers came out inside a factor of 2.${reference("decision 2026-12-26-09")} The range of ${one(rich) ? "its price is" : "their prices is"} wider for it. If ${one(rich) ? "the area looks" : "an area looks"} too large, look at the temperature difference inside the exchanger too: where it is small the area grows, and no better U changes that, only the process. Give your own U or area where you have one.`);
  if (heavier.length) warn("HYDROGEN_AREA", null, `The area of ${heavier.join(", ")} is probably far too large, and so ${one(heavier) ? "is its price" : "are their prices"}: the gas is rich in hydrogen, and the U used is made for heavier gas. A small temperature difference inside the exchanger can be a second reason. Give your own U or area.`);
  const asked = machines.filter(m => m.material_assumed);
  if (asked.length) warn("MATERIAL", null, `The material of ${asked.length} machine${asked.length > 1 ? "s" : ""} is a proposal, not your choice: ${asked.map(m => m.id).join(", ")}. Please confirm or change it.`);
  // the references of all these texts stand in a field of their own
  for (const m of machines) {
    const said = m.assumptions.map(splitReferences), why = m.missing ? splitReferences(m.missing) : null, all = [...new Set([...said, ...(why ? [why] : [])].flatMap(t => t.references))];
    m.assumptions = said.map(t => t.text);
    if (why) m.missing = why.text;
    if (all.length) m.references = all;
  }
  const missing = machines.filter(m => m.missing).map(m => ({ id: m.id, block: m.block, ...(m.part ? { part: m.part } : {}), kind: m.kind, reason: m.missing }));
  return { machines, missing, no_machine, warnings };
}

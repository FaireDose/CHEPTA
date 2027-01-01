/**
 * The solved flowsheet as an Excel workbook (.xlsx) with formulas (proposal 0006, export).
 *
 * What Excel can calculate is written as formulas, from inputs in blue that the person may
 * change; what needs the thermodynamic model is written as values calculated by CHEPTA, in
 * grey italics:
 *  - formulas: feed flows (from the Inputs sheet), mixer and heater outlet flows (sums of the
 *    inlets), splitter outlets (inlet × fraction; the "rest" fraction is 1 minus the others; a splitter given by flow
 *    gets the fractions CHEPTA solved, as values),
 *    component separator outlets (inlet of each component × its fraction), total and mass
 *    flows, mole fractions, the duty of each energy stream (enthalpy flows out minus in) and
 *    the overall material balance. A recycle through these blocks is a circular reference; the
 *    workbook turns on iterative calculation so Excel solves it.
 *  - values from CHEPTA: flash drum outlets (phase equilibrium), every temperature, pressure,
 *    vapour fraction and enthalpy flow. After changing an input, run the flowsheet again in
 *    CHEPTA to update these.
 * Units: kmol/h, kg/h, K, kPa, kW.
 *
 * Concept model ({ concept: true }, the "Excel concept model" button): the flash drums become
 * formulas too, as a concept-design approximation that Excel recalculates when an input changes.
 * Each drum gets a section on the "Flash models" sheet:
 *  - K_i = γ_i · Psat_i(T) / P (modified Raoult's law), with Psat from the component's vapour-
 *    pressure record written as an Excel formula, ln(P/Pa) = A + B/T + C ln T + D T^E (DIPPR 101),
 *    and γ_i held constant at the value that reproduces CHEPTA's solution (K_i P / Psat_i: the
 *    activity coefficient, with the vapour non-ideality of the method folded in). A component with
 *    no vapour pressure at T (above its critical temperature or outside its record) gets a
 *    constant K_i instead.
 *  - The vapour fraction from the Rachford-Rice equation Σ z_i (K_i − 1) / (1 + VF (K_i − 1)) = 0
 *    (Rachford and Rice, J. Petrol. Technol. 4 (1952) 19; VF = 0 below the bubble point, 1 above the
 *    dew point): solved by 50 bisection rows (no macro, no circular reference).
 *  - A recycle is solved in the workbook, not by the spreadsheet's iterative calculation (a long
 *    chain inside a circular reference stops LibreOffice's iteration before it converges; checked):
 *    the "Recycle passes" sheet repeats the flowsheet's formulas 40 times, each pass starting from
 *    the tear streams of the one before, by direct substitution for two passes and then bounded
 *    Wegstein, as CHEPTA's Wegstein option does; the Streams sheet takes the tear streams of the last pass.
 *    The workbook has no circular reference.
 *  - Outlet flows: vapour_i = F_i VF K_i / (1 + VF (K_i − 1)), liquid_i = F_i − vapour_i.
 * At the conditions CHEPTA solved, the workbook gives CHEPTA's flows; away from them it holds
 * γ constant (no composition or temperature dependence) and T and P fixed (a drum specified by its
 * vapour fraction or duty keeps the temperature CHEPTA found). A drum with two liquid phases is
 * written as fixed split fractions per component. Temperatures of other streams, enthalpies and
 * duties stay values from CHEPTA.
 */
import { isIonMethod, methodScope } from "../thermo/method-scope.js";
import { heatOnly } from "../thermo/electrolyte/strong.js";
import { tubeTables } from "./exchanger-tubes-view.js";
import { xlsx, ref, colName } from "./xlsx.js";
import { pure } from "../thermo/pure.js";
import { unitType } from "../units/units.js";
import { findComponent, componentRecord, isElectrolyte } from "../thermo/components.js";
import { flowsheetSystem } from "../flowsheet/document.js";
import { columnSheet } from "./column-excel.js";
import { heatSides } from "./heat-panel.js";
import { ionRows, ionsOfStreams } from "./ion-screens.js";
import { blockSystem, methodParts, methodName } from "../units/own-method.js";

/** A unit's own property method in words ("PR", or "PR on the hot side"), or null. */
const ownWords = b => methodParts(b.spec?.method).filter(p => p.method.model).map(p => `${methodName(p.method)}${p.side ? ` on the ${p.side} side` : ""}`).join(", ") || null;
const portOf = end => { const i = end.lastIndexOf("."); return { block: end.slice(0, i), port: end.slice(i + 1) }; };
const val = v => ({ v, s: "value" });
const inp = v => ({ v, s: "input" });
const F = (f, v) => ({ f, v });

/**
 * The workbook's sheets for a flowsheet document and its solution (runFlowsheet).
 * @returns {{sheets:object[], notes:string[]}}
 */
export function flowsheetSheets(fs, res, { version = "", names = {}, concept = false, userData = null } = {}) {
  // userData: the project's own data, checked (proposal 0012); its components and records are used as in the solve
  const comps = fs.components, n = comps.length, own = { userData };
  const nameOf = id => names[id] ?? (isElectrolyte(id) ? componentRecord(id) : pure(id, own)).name ?? id;
  const blocks = new Map(fs.blocks.map(b => [b.id, b]));
  const streams = fs.streams.filter(s => res.streams[s.id]);

  // ---- Inputs sheet: components with molar masses, then each block's inputs
  const I = [];
  const at = (r, c) => `Inputs!${ref(r, c)}`;
  I.push([{ v: "Inputs", s: "head" }], ["Blue: inputs you can change. Grey italics: calculated by CHEPTA. Black: formulas."], []);
  I.push([{ v: "Component", s: "bold" }, { v: "Id", s: "bold" }, { v: "Molar mass, g/mol", s: "bold" }]);
  const mwRow0 = I.length;
  comps.forEach(c => I.push([nameOf(c), c, val((isElectrolyte(c) ? componentRecord(c) : pure(c, own)).MW)]));
  const mwRange = `Inputs!$C$${mwRow0 + 1}:$C$${mwRow0 + n}`;
  const methodText = `${isIonMethod(fs.thermo.model) ? methodScope(fs.thermo.model).label : fs.thermo.model}${["PR", "SRK"].includes(fs.thermo.model) || isIonMethod(fs.thermo.model) ? "" : `, ${fs.thermo.vapour ?? "ideal"} vapour`}`;
  I.push([], [{ v: "Method", s: "bold" }, methodText], []);
  const feedCell = {}, fracCell = {}, sepCell = {}, convCell = {};
  const reactionsById = new Map((fs.reactions ?? []).map(r => [r.id, r]));
  for (const b of fs.blocks) {
    const spec = b.spec ?? {};
    if (b.type === "feed") {
      const fst = fs.streams.find(s => s.from === `${b.id}.out`);
      I.push([{ v: fst ? `Feed stream ${fst.label || fst.id}` : `Feed ${b.label || b.id}`, s: "bold" }, { v: spec.flow_kg_h ? "kg/h (converted to kmol/h in Streams)" : "kmol/h", s: "bold" }]);
      feedCell[b.id] = {};
      const mass = spec.flow_kg_h != null, flows = (mass ? spec.flow_kg_h : spec.flow_kmol_h) ?? {};
      comps.forEach((c, i) => { feedCell[b.id][c] = { r: I.length, mass, i }; I.push([nameOf(c), null, inp(Number(flows[c] ?? 0))]); });
      for (const [k, label] of [["T_K", "Temperature, K"], ["P_kPa", "Pressure, kPa"], ["VF", "Vapour fraction"], ["H_kW", "Enthalpy flow, kW"], ["h_J_mol", "Molar enthalpy, J/mol"], ["S_kW_K", "Entropy flow, kW/K"], ["s_J_molK", "Molar entropy, J/(mol K)"]]) if (spec[k] != null) I.push([label, null, inp(spec[k])]);
      I.push([]);
    } else if (b.type === "splitter") {
      const outs = fs.streams.filter(s => s.from === `${b.id}.out`);
      // by flow (flow_kmol_h / flow_kg_h): the fractions CHEPTA found for the asked flows, as values (run CHEPTA again
      // after changing an input: Excel keeps the fractions, not the flows)
      const solved = Array.isArray(spec.fractions) ? null : res.blocks[b.id]?.state?.fractions ?? null;
      I.push([{ v: `Splitter ${b.label || b.id}: fraction of the flow to each outlet${solved ? ` (from the asked ${res.blocks[b.id].state.by}, as CHEPTA solved it)` : ""}`, s: "bold" }]);
      const r0 = I.length, fr = solved ?? (Array.isArray(spec.fractions) ? spec.fractions : []);
      fracCell[b.id] = outs.map((s, k) => ref(r0 + k, 2));
      outs.forEach((s, k) => {
        const others = outs.map((_, j) => j).filter(j => j !== k && fr[j] !== "rest").map(j => ref(r0 + j, 2));
        I.push([`to ${s.label || s.id}`, null, solved ? val(fr[k]) : fr[k] === "rest" ? F(`1-${others.length ? `SUM(${others.join(",")})` : "0"}`) : inp(Number(fr[k] ?? 0))]);
      });
      I.push([]);
    } else if (b.type === "separator") {
      const outs = fs.streams.filter(s => s.from === `${b.id}.out`);
      I.push([{ v: `Component separator ${b.label || b.id}: fraction of each component to each outlet`, s: "bold" }, null, ...outs.map(s => ({ v: `to ${s.label || s.id}`, s: "bold" }))]);
      sepCell[b.id] = {};
      for (const c of comps) {
        const key = Object.keys(spec.fractions ?? {}).find(k => { try { return findComponent(k, userData) === c; } catch { return false; } });
        const r = I.length, fr = key == null ? [] : spec.fractions[key];
        sepCell[b.id][c] = outs.map((_, k) => ref(r, 2 + k));
        I.push([nameOf(c), null, ...outs.map((_, k) => {
          if (fr[k] !== "rest") return inp(Number(fr[k] ?? 0));
          const others = outs.map((_, j) => j).filter(j => j !== k && fr[j] !== "rest").map(j => ref(r, 2 + j));
          return F(`1-${others.length ? `SUM(${others.join(",")})` : "0"}`);
        })]);
      }
      I.push([]);
    } else if (res.blocks[b.id]?.reaction?.water) {
      // salts, acids and caustic: the ions are solved in CHEPTA, so the outlet flows are values
      const q = res.blocks[b.id].reaction, w = q.water;
      I.push([{ v: `${unitType(b.type).label} ${b.label || b.id}`, s: "bold" }, "(solved in CHEPTA with its ions: its outlet flows are values; change it there)"]);
      for (const [id, xi] of Object.entries(q.extents_kmol_h ?? {})) I.push([`${reactionsById.get(id)?.name || id}: extent, kmol/h`, null, val(xi)]);
      for (const [text, v] of [["Reactor volume, m3", q.kinetic?.V_m3], ["Residence time, s", q.kinetic?.residence_s], ["pH", w.pH], ["Density of the solution, kg/m3", w.density_kg_m3], ["Viscosity of the solution, mPa s", w.viscosity_Pa_s == null ? null : 1000 * w.viscosity_Pa_s], ["Gas, kg/h", w.gas_kg_h || null],
        ...w.crystals.map(c => [`Crystals of ${c.crystal}, kg/h`, c.kg_h])]) if (v != null) I.push([text, null, val(v)]);
      I.push([]);
    } else if (b.type === "conversion-reactor") {
      // the conversion of each reaction's key: an input; the outlet flows are formulas of it (proposal 0010, step 7)
      I.push([{ v: `Conversion reactor ${b.label || b.id}: conversion of each reaction's key (${spec.order === "series" ? "in series" : "in parallel"})`, s: "bold" }]);
      convCell[b.id] = (spec.reactions ?? []).map(e => {
        const r = reactionsById.get(e.reaction);
        const row = I.length;
        I.push([`${r?.name || e.reaction}: conversion of ${nameOf(e.key)}`, null, inp(Number(e.conversion ?? 0))]);
        return { r, key: comps.indexOf(e.key), cell: at(row, 2) };
      });
      I.push([]);
    } else if ((b.type === "equilibrium-reactor" || b.type === "gibbs-reactor") && res.blocks[b.id]?.reaction?.equilibrium) {
      // chemical equilibrium is not a spreadsheet formula: its outlet flows are values from CHEPTA, listed with K here
      const q = res.blocks[b.id].reaction;
      I.push([{ v: `Equilibrium reactor ${b.label || b.id}`, s: "bold" }, "(solved in CHEPTA: its outlet flows are values; change the reactions there)"]);
      for (const [id, xi] of Object.entries(q.extents_kmol_h)) {
        const e = q.equilibrium.reactions[id], r = reactionsById.get(id) ?? q.generated?.find(g => g.id === id);
        I.push([`${r?.name || id}: K at ${+e.T_K.toPrecision(6)} K`, null, val(e.K)], [`${r?.name || id}: extent, kmol/h`, null, val(xi)]);
      }
      I.push([]);
    } else if ((b.type === "cstr" || b.type === "pfr") && res.blocks[b.id]?.reaction?.kinetic) {
      // kinetics are integrated in CHEPTA, not in the sheet: the outlet flows are values, with each extent here
      const q = res.blocks[b.id].reaction;
      I.push([{ v: `${unitType(b.type).label} ${b.label || b.id}`, s: "bold" }, "(solved in CHEPTA from the reactions' kinetics: its outlet flows are values; change it there)"]);
      for (const [id, xi] of Object.entries(q.extents_kmol_h)) I.push([`${reactionsById.get(id)?.name || id}: extent, kmol/h`, null, val(xi)]);
      if (q.kinetic.V_m3 != null) I.push(["Reactor volume, m3", null, val(q.kinetic.V_m3)]);
      I.push([]);
    } else if (b.type === "column" && res.blocks[b.id]?.state) {
      // a column is solved in CHEPTA: its outlets are values; its inputs, results and profile are on its own sheet
      I.push([{ v: `Column ${b.label || b.id}`, s: "bold" }, "(solved in CHEPTA: its outlet flows are values; its inputs, results and profile are on its own sheet)"], []);
    } else if (["flash", "heater", "mixer"].includes(b.type) && Object.keys(spec).length) {
      I.push([{ v: `${unitType(b.type).label} ${b.label || b.id}`, s: "bold" }, concept && b.type === "flash"
        ? "(as specified in CHEPTA; in this workbook change T and P on the Flash models sheet)" : "(used by CHEPTA; change it there)"]);
      for (const [k, v] of Object.entries(spec)) if (k !== "method") I.push([k, null, val(v)]);
      if (ownWords(b)) I.push(["property method of its own", null, val(ownWords(b))]);
      I.push([]);
    }
  }

  // ---- Streams sheet: one column per stream
  const col = new Map(streams.map((s, k) => [s.id, 2 + k]));
  // the property method of each stream, where one is not the flowsheet's (src/units/own-method.js)
  const marked = streams.some(s => res.streams[s.id].method), R = { from: 1, to: 2, T: 3, P: 4, VF: 5, ...(marked ? { method: 6 } : {}), flow0: marked ? 7 : 6 };
  R.total = R.flow0 + n; R.mass = R.total + 1; R.H = R.mass + 1; R.x0 = R.H + 1;
  const S = [];
  S[0] = [{ v: "Streams", s: "head" }, null, ...streams.map(s => ({ v: s.label || s.id, s: "bold" }))];
  S[R.from] = ["From", null, ...streams.map(s => s.from.replace(".", " "))];
  S[R.to] = ["To", null, ...streams.map(s => { const t = portOf(s.to); return blocks.get(t.block)?.type === "product" ? "product" : `${t.block} ${t.port}`; })];
  const flowRef = (sid, i) => `${colName(col.get(sid))}${R.flow0 + i + 1}`;
  // concept model: the drums as formulas on the "Flash models" sheet
  const flash = concept ? conceptFlashes(fs, res, { comps, nameOf, flowRef, userData, inlets: bid => fs.streams.filter(s => s.to === `${bid}.in` && col.has(s.id)).map(s => s.id) }) : null;
  const fromFlash = s => (flash ? flash.cond[portOf(s.from).block] : null);
  const cond = (s, k, key) => (res.streams[s.id][k] == null ? null
    : fromFlash(s) ? F(fromFlash(s)[key], res.streams[s.id][k]) : val(res.streams[s.id][k]));
  S[R.T] = ["Temperature", "K", ...streams.map(s => cond(s, "T_K", "T"))];
  S[R.P] = ["Pressure", "kPa", ...streams.map(s => cond(s, "P_kPa", "P"))];
  S[R.VF] = ["Vapour fraction", "mol/mol", ...streams.map(s => (res.streams[s.id].VF == null ? null : val(res.streams[s.id].VF)))];
  if (marked) S[R.method] = ["Property method", null, ...streams.map(s => (res.streams[s.id].method ? methodName(res.streams[s.id].method) : "flowsheet"))];
  const inletsOf = (bid, port = "in") => fs.streams.filter(s => s.to === `${bid}.${port}` && col.has(s.id)).map(s => s.id);
  /** The formula of component i's flow in stream s, with refOf(sid, i) giving the cells of the other streams and
   *  drum(s, i) the formula of a flash drum outlet (null: a value from CHEPTA). */
  const flowFormula = (s, i, refOf, drum) => {
    const c = comps[i];
    const { block: bid } = portOf(s.from), b = blocks.get(bid);
    const ins = inletsOf(bid), sumIn = ins.length > 1 ? `(${ins.map(x => refOf(x, i)).join("+")})` : refOf(ins[0], i);
    if (b.type === "feed") { const fc = feedCell[bid][c]; return fc.mass ? `${at(fc.r, 2)}/${at(mwRow0 + i, 2)}` : at(fc.r, 2); }
    if (res.blocks[bid]?.exchange) return drum(s, i);   // salts that formed from others (NaOH + HCl gives NaCl): the flows are values
    if (["mixer", "heater", "valve", "pump", "pipe", "compressor", "expander"].includes(b.type)) return ins.map(x => refOf(x, i)).join("+");
    // a heat exchanger: each side's outlet carries that side's inlet (proposal 0013)
    if (b.type === "hx") return inletsOf(bid, portOf(s.from).port).map(x => refOf(x, i)).join("+");
    if (b.type === "splitter") { const k = fs.streams.filter(x => x.from === `${bid}.out`).findIndex(x => x.id === s.id); return `${sumIn}*Inputs!${fracCell[bid][k]}`; }
    if (b.type === "separator") { const k = fs.streams.filter(x => x.from === `${bid}.out`).findIndex(x => x.id === s.id); return `${sumIn}*Inputs!${sepCell[bid][c][k]}`; }
    if (b.type === "conversion-reactor" && convCell[bid]) {
      // out = in + Σ ν ξ, with ξ = X × (the key's inlet flow, or in series what the reactions before left) / −ν_key
      const inflow = j => `(${ins.map(x => refOf(x, j)).join("+")})`;
      const steps = convCell[bid].filter(st => st.r && st.key >= 0);
      const xi = [];
      for (const st of steps) {
        const nuKey = st.r.stoichiometry[comps[st.key]];
        const before = b.spec.order === "series" ? xi.map((x, q) => { const nu = steps[q].r.stoichiometry[comps[st.key]]; return nu ? `+(${nu})*${x}` : ""; }).join("") : "";
        xi.push(`(${st.cell}*(${inflow(st.key)}${before})/${-nuKey})`);
      }
      return inflow(i) + steps.map((st, k) => { const nu = st.r.stoichiometry[c]; return nu ? `+(${nu})*${xi[k]}` : ""; }).join("");
    }
    return drum(s, i);   // flash drum outlets: the concept model, or null (phase equilibrium, from CHEPTA)
  };
  // concept model with recycles: the tear streams are solved by explicit passes (no circular reference)
  const passes = flash && res.loops.length ? recyclePasses({ fs, res, comps, nameOf, streams, flowFormula, flash, inletsOf }) : null;
  comps.forEach((c, i) => {
    S[R.flow0 + i] = [`Flow ${nameOf(c)}`, "kmol/h", ...streams.map(s => {
      const v = res.streams[s.id].flows[i];
      if (passes?.final[s.id]) return F(passes.final[s.id][i], v);   // a tear stream: the last recycle pass
      const f = flowFormula(s, i, flowRef, (st, k) => flash?.cell[st.id]?.[k] ?? null);
      return f == null ? val(v) : F(f, v);
    })];
  });
  const range = cid => `${colName(cid)}${R.flow0 + 1}:${colName(cid)}${R.flow0 + n}`;
  S[R.total] = ["Molar flow", "kmol/h", ...streams.map(s => F(`SUM(${range(col.get(s.id))})`, res.streams[s.id].F_kmol_h))];
  S[R.mass] = ["Mass flow", "kg/h", ...streams.map(s => F(`SUMPRODUCT(${range(col.get(s.id))},${mwRange})`, res.streams[s.id].mass_kg_h))];
  S[R.H] = ["Enthalpy flow", "kW", ...streams.map(s => val(res.streams[s.id].H_kW ?? 0))];
  comps.forEach((c, i) => {
    S[R.x0 + i] = [`Mole fraction ${nameOf(c)}`, "mol/mol", ...streams.map(s => {
      const cl = colName(col.get(s.id)), st = res.streams[s.id];
      return F(`IF(${cl}${R.total + 1}>0,${cl}${R.flow0 + i + 1}/${cl}${R.total + 1},0)`, st.F_kmol_h > 0 ? st.z[i] : 0);
    })];
  });
  if (streams.some(s => res.streams[s.id].phases?.some(p => p.aqueous?.pH != null))) S.push(["pH of the liquid", null, ...streams.map(s => { const v = res.streams[s.id].phases?.find(p => p.aqueous)?.aqueous.pH; return v == null ? null : val(v); })]);
  const salty = streams.map(s => (q => (q?.density_kg_m3 != null ? q : null))(res.streams[s.id].phases?.find(p => p.aqueous)?.aqueous));
  if (salty.some(Boolean)) S.push(["Density of the liquid", "kg/m3", ...salty.map(q => (q ? val(q.density_kg_m3) : null))], ["Viscosity of the liquid", "mPa s", ...salty.map(q => (q ? val(1000 * q.viscosity_Pa_s) : null))], ["Heat conductivity of the liquid", "W/(m K)", ...salty.map(q => (q ? val(q.conductivity_W_mK) : null))]);
  const unsure = salty.map(q => [...(q?.property_notes ?? []), q?.conductivity_note].filter(Boolean).join(" ") || null);
  if (unsure.some(Boolean)) S.push(["What of these is an estimate", null, ...unsure]);
  if (streams.some(s => heatOnly(res.streams[s.id]))) S.push(["Strong solution, heat only (no boiling, pH, fumes)", "% by mass", ...streams.map(s => heatOnly(res.streams[s.id])?.percent ?? null)]);

  // the ions of each stream, its ionic strength and the nearest crystal: values from CHEPTA
  for (const [label, unit, list, kind] of ionRows(streams.map(s => s.id), ionsOfStreams(fs, res, userData))) S.push([label, unit || null, ...list.map(v => (v == null ? null : kind === "text" ? v : val(v)))]);

  // the crystals of salts in each stream, one row per crystal: from CHEPTA
  const crystals = [...new Set(streams.flatMap(s => (res.streams[s.id].phases ?? []).filter(p => p.crystal && p.fraction > 0).map(p => p.crystal)))];
  const massOf = comps.map(c => (crystals.length ? componentRecord(c, userData).MW : 0));
  for (const id of crystals) S.push([`Crystals ${id}`, "kg/h", ...streams.map(s => val((res.streams[s.id].phases ?? []).filter(p => p.crystal === id)
    .reduce((a, p) => a + p.fraction * res.streams[s.id].F_kmol_h * p.composition.reduce((q, x, i) => q + x * massOf[i], 0), 0)))]);

  // ---- Energy and balances
  const E = [[{ v: "Energy streams and balances", s: "head" }], [], [{ v: "Energy stream", s: "bold" }, { v: "Block", s: "bold" }, { v: "Duty, kW (+ heat in)", s: "bold" }, { v: "Formula", s: "bold" }]];
  const Hcell = sid => `Streams!${colName(col.get(sid))}${R.H + 1}`;
  for (const q of Object.values(res.energy ?? {})) {
    const ins = fs.streams.filter(s => portOf(s.to).block === q.block && col.has(s.id)).map(s => s.id);
    const outs = fs.streams.filter(s => portOf(s.from).block === q.block && col.has(s.id)).map(s => s.id);
    // a reactor: plus the heat of its reactions at 298.15 K, a value from CHEPTA (the enthalpies are against each ideal gas there)
    const heat = res.blocks[q.block]?.reaction?.heat_kW;
    E.push([q.id, q.block, F(`${outs.map(Hcell).join("+") || "0"}-(${ins.map(Hcell).join("+") || "0"})${heat != null ? `+(${+heat.toPrecision(12)})` : ""}`, q.duty_kW),
      heat != null ? "enthalpy flows out minus in, plus the heat of the reactions at 298.15 K (from CHEPTA)" : "enthalpy flows out minus in"]);
  }
  // as the plant buys them: a column's reboiler and condenser each on its own side (the duties above are net over a block)
  const sides = heatSides(fs, res);
  if (sides.rows.length) {
    E.push([], [{ v: "Heating and cooling, one by one", s: "bold" }, { v: "Block", s: "bold" }, { v: "Heating, kW", s: "bold" }, { v: "Cooling, kW", s: "bold" }]);
    const from = E.length + 1;
    for (const r of sides.rows) E.push([r.name, r.block, r.duty_kW > 0 ? val(r.duty_kW) : null, r.duty_kW < 0 ? val(-r.duty_kW) : null]);
    const to = E.length;
    E.push(["Together", null, F(`SUM(C${from}:C${to})`, sides.heating_kW), F(`SUM(D${from}:D${to})`, sides.cooling_kW)]);
  }
  const reactors = fs.blocks.filter(b => res.blocks[b.id]?.reaction);
  E.push([], [{ v: reactors.length ? "Material balance: feeds plus what the reactors make, minus products" : "Material balance: feeds minus products", s: "bold" }, { v: "kmol/h", s: "bold" }]);
  const feedsOut = streams.filter(s => blocks.get(portOf(s.from).block)?.type === "feed").map(s => s.id);
  const prodIn = streams.filter(s => blocks.get(portOf(s.to).block)?.type === "product").map(s => s.id);
  comps.forEach((c, i) => {
    // what a reactor makes: its outlets minus its inlets
    const gen = reactors.map(b => {
      const io = side => fs.streams.filter(s => portOf(side === "out" ? s.from : s.to).block === b.id && col.has(s.id)).map(s => `Streams!${flowRef(s.id, i)}`).join("+") || "0";
      return `+(${io("out")})-(${io("in")})`;
    }).join("");
    const f = `${feedsOut.map(x => `Streams!${flowRef(x, i)}`).join("+") || "0"}${gen}-(${prodIn.map(x => `Streams!${flowRef(x, i)}`).join("+") || "0"})`;
    E.push([nameOf(c), null, F(f, res.balance.material_kmol_h[c] ?? 0)]);
  });

  const tubed = fs.blocks.filter(b => res.blocks[b.id]?.sizing?.tubes);
  // ---- About
  const loops = res.loops.length ? res.loops.map(l => `${l.tears.join(", ")} (${l.iterations} iterations in CHEPTA)`).join("; ") : "none";
  const A = [
    [{ v: "About this workbook", s: "head" }],
    [`Exported from the CHEPTA workbench ${version}`.trim()],
    [`Components: ${comps.map(nameOf).join(", ")}. Method: ${fs.thermo.model}.${fs.blocks.some(ownWords) ? ` Units with a property method of their own: ${fs.blocks.filter(ownWords).map(b => `${b.label || b.id} (${ownWords(b)})`).join(", ")}. A stream is in the method of the unit it leaves.` : ""}`],
    [`Recycles (tear streams): ${loops}.`],
    [],
    [{ v: "Colours", s: "bold" }],
    ...(concept ? [
      [inp("Blue"), "Inputs you can change: feed flows, split fractions, separator fractions; each drum's temperature, pressure and activity coefficients (Flash models)."],
      ["Black", "Formulas: every flow, including the flash drum outlets (concept model); totals; mass flows; mole fractions; duties; the material balance."],
      [val("Grey italics"), "Calculated by CHEPTA: vapour-pressure coefficients (from its databank), the temperatures of streams that do not leave a drum, vapour fractions of the streams, enthalpy flows and duties."],
      [],
      [{ v: "Concept model of the flash drums", s: "bold" }],
      ["Each drum on the Flash models sheet: K = γ · Psat(T) / P with the vapour pressure as a formula (DIPPR 101) and γ held at the value that reproduces CHEPTA's solution; the vapour fraction from the Rachford-Rice equation, solved by the bisection rows under each drum; vapour flow = F · VF · K / (1 + VF (K − 1)), liquid = F − vapour."],
      ["At the conditions CHEPTA solved, this gives CHEPTA's flows. Away from them it is an approximation, as in a concept design: γ does not change with composition or temperature, and T and P stay as entered (a drum specified by vapour fraction or duty keeps the temperature CHEPTA found). A component above its critical temperature has a constant K. A drum with two liquids is fixed split fractions."],
      ["For final numbers (and for enthalpies and duties after a change), run the flowsheet in CHEPTA again."],
      [],
      [{ v: "What updates in Excel", s: "bold" }],
      ["Change a blue input and the formulas update. A recycle is a circular reference: iterative calculation is switched on in this workbook, so Excel solves it."],
    ] : [
      [inp("Blue"), "Inputs you can change: feed flows, split fractions, separator fractions."],
      ["Black", "Formulas: feed, mixer, heater, splitter and separator flows; totals; mass flows; mole fractions; duties; the material balance."],
      [val("Grey italics"), "Calculated by CHEPTA with the thermodynamic model: flash drum and column outlets, temperatures, pressures, vapour fractions and enthalpy flows; each column's profile on its own sheet."],
      [],
      [{ v: "What updates in Excel", s: "bold" }],
      ["Change a blue input and the formulas update. A recycle through mixers, splitters, separators and heaters is a circular reference: iterative calculation is switched on in this workbook, so Excel solves it."],
      ["Flash drum outlets, temperatures and enthalpies cannot be Excel formulas (they need phase equilibrium): after changing inputs, run the flowsheet again in CHEPTA for them, or use the concept-model export."],
    ]),
    ["Model predictions, not measurements; the parameter sources are listed in CHEPTA."],
    ["This workbook is yours: CHEPTA claims no rights in the files and results you create with it."],
  ];
  return {
    // the concept model has no circular reference (recycles are solved by the passes); the other export needs iteration
    circular: !concept,
    sheets: [
      { name: "Streams", rows: S, cols: [26, 10, ...streams.map(() => 13)], freeze: [1, 2] },
      { name: "Inputs", rows: I, cols: [34, 14, 14, ...Array(8).fill(12)] },
      ...(flash?.rows.length ? [{ name: "Flash models", rows: flash.rows, cols: [26, 13, 11, 13, 13, 13, 13, 9, 11, 11, 12, 11, 11, 13, 13] }] : []),
      ...(passes ? [{ name: "Recycle passes", rows: passes.rows, cols: [26, 10, ...Array(40).fill(13)] }] : []),
      { name: "Energy and balances", rows: E, cols: [26, 10, 20, 30] },
      // each column's inputs, results and profile (proposal 0015, M2b)
      ...fs.blocks.filter(b => b.type === "column" && res.blocks[b.id]?.state).map(b => columnSheet(b, res.blocks[b.id], { comps, nameOf, model: methodText })),
      // exchangers with calculated tubes (proposal 0031, step B2)
      ...(tubed.length ? [{ name: "Exchanger tubes", rows: tubed.flatMap(b => tubeTables(res.blocks[b.id].sizing.tubes, b.label || b.id).flatMap(t => [[{ v: t.title, s: "head" }], t.columns.map(c => ({ v: c.unit ? `${c.label}, ${c.unit}` : c.label, s: "bold" })), ...t.rows, []])), cols: [44, 22, 22, 18, 40, 60, 16, 12, 16] }] : []),
      // records used outside their range (the maintainer, 2026-11-13): one row each, the short form and the whole text
      ...(res.extrapolations?.length ? [{ name: "Warnings", rows: [[{ v: "Records used outside their range", s: "head" }],
        ["Each record is continued beyond the range of its data and the result carries a warning. This is an extrapolation, not data."], [],
        [{ v: "Warning", s: "bold" }, { v: "In full", s: "bold" }],
        ...res.extrapolations.map(e => [e.short, e.message])], cols: [60, 140] }] : []),
      { name: "About", rows: A, cols: [16, 110] },
    ],
  };
}

/**
 * The "Flash models" sheet of the concept model: one section per flash drum (see the header).
 * @returns {{rows:Array, cell:Object<string,string[]>, cond:Object<string,{T:string,P:string}>}}
 *   cell[streamId][i]: the formula reference of component i's flow in that drum outlet;
 *   cond[blockId]: references of the drum's temperature and pressure
 */
function conceptFlashes(fs, res, { comps, nameOf, flowRef, inlets, userData = null }) {
  const n = comps.length, rows = [], cell = {}, cond = {};
  const drum = {};   // per drum: K cells (or fraction cells for two liquids) and the outlet streams, for the recycle passes
  const X = (r, c) => `'Flash models'!${ref(r, c)}`;
  const abs = (r, c) => `$${colName(c)}$${r + 1}`;
  const drums = fs.blocks.filter(b => b.type === "flash" && res.blocks[b.id]?.state);
  const XA = (r, c) => `'Flash models'!${abs(r, c)}`;
  if (!drums.length) return { rows, cell, cond, drum };
  let sys = null;
  try { sys = flowsheetSystem(fs, userData); } catch { /* γ falls back to 1 below */ }
  const eos = ["PR", "SRK"].includes(fs.thermo.model);

  rows.push([{ v: "Flash models (concept design)", s: "head" }],
    ["K = γ · Psat(T) / P; Psat in kPa from ln(P/Pa) = A + B/T + C ln T + D T^E; γ held at the value that reproduces CHEPTA's solution. VF from Rachford-Rice, Σ z (K − 1) / (1 + VF (K − 1)) = 0, solved by the bisection rows. See the About sheet."], []);
  for (const b of drums) {
    const st = res.blocks[b.id].state, outs = fs.streams.filter(s => s.from.startsWith(`${b.id}.`) && res.streams[s.id]);
    const port = p => outs.find(s => s.from === `${b.id}.${p}`);
    const V = port("vapour"), L = port("liquid"), L2 = port("liquid2");
    const ins = inlets(b.id);
    const spec = b.spec ?? {}, tp = spec.T_K != null && spec.P_kPa != null;
    rows.push([{ v: `Flash drum ${b.label || b.id}`, s: "bold" }, tp ? "specified by temperature and pressure"
      : `specified by ${Object.keys(spec).join(" and ")} in CHEPTA: the temperature it found is held here`]);
    const rT = rows.length;
    rows.push(["Temperature, K", inp(st.T_K)]);
    rows.push(["Pressure, kPa", inp(st.P_kPa)]);
    const T = abs(rT, 1), P = abs(rT + 1, 1);
    cond[b.id] = { T: X(rT, 1), P: X(rT + 1, 1) };
    const inFlow = i => (ins.length ? ins.map(x => `Streams!${flowRef(x, i)}`).join("+") : "0");
    const liq2 = L2 && res.streams[L2.id].F_kmol_h > 1e-12;
    if (liq2) {
      // two liquids: fixed split fractions per component, from CHEPTA's solution
      rows.push(["Two liquid phases: written as fixed split fractions (inputs) from CHEPTA's solution."]);
      rows.push([{ v: "Component", s: "bold" }, { v: "Inlet, kmol/h", s: "bold" }, ...[V, L, L2].map(s => ({ v: s ? `to ${s.label || s.id}` : "", s: "bold" })),
        ...[V, L, L2].map(s => ({ v: s ? `${s.label || s.id}, kmol/h` : "", s: "bold" }))]);
      comps.forEach((c, i) => {
        const r = rows.length, tot = [V, L, L2].reduce((a, s) => a + (s ? res.streams[s.id].flows[i] : 0), 0);
        rows.push([nameOf(c), F(inFlow(i), tot), ...[V, L, L2].map(s => (s ? inp(tot > 0 ? res.streams[s.id].flows[i] / tot : 0) : null)),
          ...[V, L, L2].map((s, k) => (s ? F(`${ref(r, 1)}*${ref(r, 2 + k)}`, res.streams[s.id].flows[i]) : null))]);
        [V, L, L2].forEach((s, k) => { if (s) { (cell[s.id] ??= [])[i] = X(r, 5 + k); ((drum[b.id] ??= { split: {} }).split[s.id] ??= [])[i] = XA(r, 2 + k); } });
      });
      rows.push([]);
      continue;
    }
    // K-values: modified Raoult with γ that reproduces the solution, or a constant K
    const two = V && L && res.streams[V.id].F_kmol_h > 1e-12 && res.streams[L.id].F_kmol_h > 1e-12;
    const zIn = comps.map((_, i) => { const f = [V, L].reduce((a, s) => a + (s ? res.streams[s.id].flows[i] : 0), 0); return f; });
    const Ftot = zIn.reduce((a, b2) => a + b2, 0) || 1;
    const z = zIn.map(f => f / Ftot);
    let gz = null;
    if (!two && sys?.gammas) { try { gz = blockSystem(unitType("flash"), sys, b.spec).gammas(z, st.T_K); } catch { gz = null; } }
    rows.push([{ v: "Component", s: "bold" }, { v: "Inlet, kmol/h", s: "bold" }, { v: "z", s: "bold" }, ...["A", "B", "C", "D", "E"].map(v => ({ v, s: "bold" })),
      { v: "Psat, kPa", s: "bold" }, { v: "γ", s: "bold" }, { v: "K", s: "bold" }, { v: "x (liquid)", s: "bold" }, { v: "y (vapour)", s: "bold" },
      { v: V ? `${V.label || V.id}, kmol/h` : "vapour, kmol/h", s: "bold" }, { v: L ? `${L.label || L.id}, kmol/h` : "liquid, kmol/h", s: "bold" }]);
    const r0 = rows.length, rVF = r0 + n + 1;
    const VF = abs(rVF, 1);
    const zR = `${abs(r0, 2)}:${abs(r0 + n - 1, 2)}`, KR = `${abs(r0, 10)}:${abs(r0 + n - 1, 10)}`;
    comps.forEach((c, i) => {
      // the vapour-pressure record the activity-model flash uses (DIPPR 101 for every component, water included)
      const r = r0 + i, p = isElectrolyte(c) ? {} : pure(c, { userData }), rec = componentRecord(c, userData).vapourPressure, co = rec;
      const usePsat = rec?.equation === "DIPPR101" && st.T_K < (p.Tc_K ?? Infinity) && st.T_K >= (rec.Tmin_K ?? 0) - 1e-9 && st.T_K <= (rec.Tmax_K ?? Infinity) + 1e-9;
      const xS = two ? res.streams[L.id].z[i] : null, yS = two ? res.streams[V.id].z[i] : null;
      let Ksol = two && xS > 1e-14 ? yS / xS : null;
      const psat = usePsat ? Math.exp(co.A + co.B / st.T_K + co.C * Math.log(st.T_K) + co.D * st.T_K ** co.E) / 1000 : null;
      if (Ksol == null) {
        if (usePsat) Ksol = (gz ? gz[i] : 1) * psat / st.P_kPa;
        // Wilson's estimate; without critical constants (critical.js) none: the stream is single-phase here, K shown as 1
        else Ksol = Number.isFinite(p.Pc_kPa) ? (p.Pc_kPa / st.P_kPa) * Math.exp(5.373 * (1 + p.omega) * (1 - p.Tc_K / st.T_K)) : 1;
      }
      const g = usePsat ? Ksol * st.P_kPa / psat : null;
      const K = Ksol;
      const xv = z[i] / (1 + st.VF * (K - 1));
      rows.push([
        nameOf(c), F(inFlow(i), zIn[i]), F(`IF(SUM($B$${r0 + 1}:$B$${r0 + n})>0,B${r + 1}/SUM($B$${r0 + 1}:$B$${r0 + n}),0)`, z[i]),
        ...(usePsat ? ["A", "B", "C", "D", "E"].map(k => val(co[k])) : [null, null, null, null, null]),
        usePsat ? F(`EXP(D${r + 1}+E${r + 1}/${T}+F${r + 1}*LN(${T})+G${r + 1}*${T}^H${r + 1})/1000`, psat) : "no Psat at T",
        usePsat ? inp(g) : null,
        usePsat ? F(`J${r + 1}*I${r + 1}/${P}`, K) : inp(K),
        F(`C${r + 1}/(1+${VF}*(K${r + 1}-1))`, xv),
        F(`K${r + 1}*L${r + 1}`, K * xv),
        F(`B${r + 1}*${VF}*K${r + 1}/(1+${VF}*(K${r + 1}-1))`, V ? res.streams[V.id].flows[i] : zIn[i] * st.VF),
        F(`B${r + 1}-N${r + 1}`, L ? res.streams[L.id].flows[i] : zIn[i] * (1 - st.VF)),
      ]);
      if (V) (cell[V.id] ??= [])[i] = X(r, 13);
      (drum[b.id] ??= { V: V?.id, L: L?.id, K: [], KR: `'Flash models'!${KR}` }).K[i] = XA(r, 10);
      if (L) (cell[L.id] ??= [])[i] = X(r, 14);
    });
    rows.push(["Total", F(`SUM(B${r0 + 1}:B${r0 + n})`, Ftot), null, null, null, null, null, null, null, null, null, null, null,
      F(`SUM(N${r0 + 1}:N${r0 + n})`, Ftot * st.VF), F(`SUM(O${r0 + 1}:O${r0 + n})`, Ftot * (1 - st.VF))]);
    // Rachford-Rice: g(VF) = Σ z (K − 1) / (1 + VF (K − 1)), decreasing in VF
    const g = v => `SUMPRODUCT(${zR},(${KR}-1)/(1+${v}*(${KR}-1)))`;
    const g0 = abs(rVF + 1, 1), g1 = abs(rVF + 1, 3);
    const eosNote = eos ? "(an equation-of-state method: γ here also carries the liquid fugacity)" : "";
    const rB = rVF + 3, N = 50;
    rows.push(["Vapour fraction VF", F(`IF(${g0}<=0,0,IF(${g1}>=0,1,${abs(rB + N - 1, 3)}))`, st.VF), eosNote]);
    rows.push(["g(0) = Σ z (K − 1)", F(`SUMPRODUCT(${zR},${KR}-1)`, null), "g(1) = Σ z (K − 1) / K", F(`SUMPRODUCT(${zR},(${KR}-1)/${KR})`, null),
      "VF = 0 if g(0) ≤ 0 (below the bubble point), 1 if g(1) ≥ 0 (above the dew point)"]);
    rows.push([{ v: "Bisection", s: "bold" }, { v: "low", s: "bold" }, { v: "high", s: "bold" }, { v: "middle", s: "bold" }, { v: "g(middle)", s: "bold" }]);
    for (let k = 0; k < N; k++) {
      const r = rB + k;
      const lo = k === 0 ? 0 : F(`IF(E${r}>0,D${r},B${r})`), hi = k === 0 ? 1 : F(`IF(E${r}>0,C${r},D${r})`);
      rows.push([`step ${k + 1}`, lo, hi, F(`(B${r + 1}+C${r + 1})/2`), F(g(`D${r + 1}`))]);
    }
    rows.push([]);
  }
  return { rows, cell, cond, drum };
}

/**
 * The "Recycle passes" sheet of the concept model: the flowsheet's flow formulas repeated PASSES times. In each pass the
 * tear streams are inputs (pass 1: CHEPTA's solution; passes 2-3: the tear streams computed in the pass before,
 * direct substitution; then bounded Wegstein, q = s / (s − 1) in [−5, 0], s from the last two passes, as CHEPTA's
 * solver), every other stream is computed from them, and each drum's vapour fraction is solved by bisection rows.
 * @returns {{rows:Array, final:Object<string,string[]>}} final[tearId][i]: the tear stream as computed in the last pass
 */
const PASSES = 40;
function recyclePasses({ fs, res, comps, nameOf, streams, flowFormula, flash, inletsOf }) {
  const n = comps.length, rows = [];
  const tears = [...new Set(res.loops.flatMap(l => l.tears))].filter(t => streams.some(s => s.id === t));
  const drums = Object.keys(flash.drum);
  const ids = streams.map(s => s.id);
  // columns: A label, B unit, then the streams, then per tear: computed and q, then per drum: its inlet
  const cS = new Map(ids.map((id, k) => [id, 2 + k]));
  const cG = new Map(tears.map((t, k) => [t, 2 + ids.length + 2 * k]));
  const cQ = new Map(tears.map((t, k) => [t, 3 + ids.length + 2 * k]));
  const cIn = new Map(drums.map((d, k) => [d, 2 + ids.length + 2 * tears.length + k]));
  const N = 50;
  const blockRows = n + 2 + drums.reduce((a, d) => a + (flash.drum[d].K ? 3 + N : 0), 0) + 1;
  const top = 5;
  const P = p => top + p * blockRows;                 // first row of pass p (0-based)
  const cellOf = (p, c, i) => ref(P(p) + 1 + i, c);    // component i in column c of pass p
  const fmt = (p, i) => (sid, k) => cellOf(p, cS.get(sid), k);
  const last = PASSES - 1;
  rows.push([{ v: "Recycle passes (concept model)", s: "head" }],
    [`The recycle is solved here by ${PASSES} passes through the flowsheet: tear stream${tears.length > 1 ? "s" : ""} ${tears.join(", ")}. Pass 1 starts from CHEPTA's solution; passes 2 and 3 take the tear streams computed in the pass before; later passes use bounded Wegstein (q = s / (s − 1), between −5 and 0), as CHEPTA's Wegstein option (CHEPTA's default, Broyden's method, needs matrix updates a workbook does not show well). The Streams sheet takes the last pass.`],
    ["Largest relative change of the tear streams in the last pass", F(`MAX(${tears.map(t => cellOf(last, cQ.get(t), n)).join(",")})`, 0),
      "converged when this is about 1E-9 or less; if not, the recycle needs more passes than this workbook has (run it in CHEPTA)"], [], []);
  for (let p = 0; p < PASSES; p++) {
    const R0 = P(p);
    rows[R0] = [{ v: `Pass ${p + 1}`, s: "bold" }, "kmol/h", ...ids.map(id => ({ v: tears.includes(id) ? `${id} (tear, in)` : id, s: "bold" })),
      ...tears.flatMap(t => [{ v: `${t} computed`, s: "bold" }, { v: `q ${t}`, s: "bold" }]), ...drums.map(d => ({ v: `${d} inlet`, s: "bold" }))];
    // the drums' vapour fractions in this pass (bisection), placed below the flows
    const vf = {};
    let r = R0 + n + 2;
    for (const d of drums) {
      const D = flash.drum[d];
      if (!D.K) continue;
      const Fin = `${ref(R0 + 1, cIn.get(d))}:${ref(R0 + n, cIn.get(d))}`.replace(/([A-Z]+)(\d+)/g, "$$$1$$$2");
      const g = v => `SUMPRODUCT(${Fin},(${D.KR}-1)/(1+${v}*(${D.KR}-1)))`;   // proportional to Rachford-Rice
      const rVF = r, rB = r + 2;
      vf[d] = ref(rVF, 1);
      rows[rVF] = [`${d}: vapour fraction`, F(`IF(${ref(rVF + 1, 1)}<=0,0,IF(${ref(rVF + 1, 3)}>=0,1,${ref(rB + N - 1, 3)}))`)];
      rows[rVF + 1] = ["g(0)", F(`SUMPRODUCT(${Fin},${D.KR}-1)`), "g(1)", F(`SUMPRODUCT(${Fin},(${D.KR}-1)/${D.KR})`)];
      for (let k = 0; k < N; k++) {
        const rr = rB + k;
        rows[rr] = [`bisection ${k + 1}`, k === 0 ? 0 : F(`IF(E${rr}>0,D${rr},B${rr})`), k === 0 ? 1 : F(`IF(E${rr}>0,C${rr},D${rr})`),
          F(`(B${rr + 1}+C${rr + 1})/2`), F(g(`D${rr + 1}`))];
      }
      r = rB + N;
    }
    const drumOut = (s, i) => {
      const d = portOf(s.from).block, D = flash.drum[d];
      if (!D) return null;
      const Fi = cellOf(p, cIn.get(d), i);
      if (!D.K) return `${Fi}*${D.split[s.id][i]}`;
      const V = vf[d], K = D.K[i];
      return s.id === D.V ? `${Fi}*${V}*${K}/(1+${V}*(${K}-1))` : `${Fi}*(1-${V})/(1+${V}*(${K}-1))`;
    };
    comps.forEach((c, i) => {
      const row = [nameOf(c), null];
      for (const s of streams) {
        let cellv;
        if (tears.includes(s.id)) {
          const v0 = res.streams[s.id].flows[i];
          if (p === 0) cellv = val(v0);
          else if (p <= 2) cellv = F(cellOf(p - 1, cG.get(s.id), i), v0);
          else {
            const q = cellOf(p - 1, cQ.get(s.id), i), x = cellOf(p - 1, cS.get(s.id), i), g = cellOf(p - 1, cG.get(s.id), i);
            cellv = F(`MAX(0,${q}*${x}+(1-${q})*${g})`, v0);
          }
        } else {
          const f = flowFormula(s, i, fmt(p, i), drumOut);
          cellv = f == null ? val(res.streams[s.id].flows[i]) : F(f, res.streams[s.id].flows[i]);
        }
        row[cS.get(s.id)] = cellv;
      }
      for (const t of tears) {
        const s = streams.find(x => x.id === t);
        row[cG.get(t)] = F(flowFormula(s, i, fmt(p, i), drumOut) ?? "0", res.streams[t].flows[i]);
        if (p >= 1) {
          // q for the next pass, from this pass and the one before (s = Δg / Δx)
          const x1 = cellOf(p, cS.get(t), i), x0 = cellOf(p - 1, cS.get(t), i), g1 = cellOf(p, cG.get(t), i), g0 = cellOf(p - 1, cG.get(t), i);
          const sl = `((${g1}-${g0})/(${x1}-${x0}))`;
          row[cQ.get(t)] = F(`IF(ABS(${x1}-${x0})<1E-12,0,IF(ABS(${sl}-1)<1E-12,-5,MIN(0,MAX(-5,${sl}/(${sl}-1)))))`, 0);
        }
      }
      for (const d of drums) {
        const ins = inletsOf(d);
        row[cIn.get(d)] = F(ins.length ? ins.map(x => cellOf(p, cS.get(x), i)).join("+") : "0");
      }
      rows[R0 + 1 + i] = row;
    });
    // the relative change of each tear stream in this pass: max |computed − in| / total computed flow
    const rc = [ "relative change", null];
    for (const t of tears) {
      const gR = `${ref(R0 + 1, cG.get(t))}:${ref(R0 + n, cG.get(t))}`, xR = `${ref(R0 + 1, cS.get(t))}:${ref(R0 + n, cS.get(t))}`;
      rc[cQ.get(t)] = F(`IF(SUM(${gR})>0,SUMPRODUCT(MAX(ABS(${gR}-${xR})))/SUM(${gR}),0)`, 0);
    }
    rows[R0 + 1 + n] = rc;
  }
  const final = Object.fromEntries(tears.map(t => [t, comps.map((_, i) => `'Recycle passes'!${cellOf(last, cG.get(t), i)}`)]));
  return { rows: Array.from({ length: rows.length }, (_, k) => rows[k] ?? []), final };
}

/** The .xlsx bytes of a solved flowsheet. */
export function flowsheetXlsx(fs, res, opts) {
  const w = flowsheetSheets(fs, res, opts);
  return xlsx(w.sheets, { iterate: w.circular });
}

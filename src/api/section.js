/**
 * A section of a flowsheet as a request of its own (release 0.6.4; decision 2026-12-01-02; docs/models/tools.md,
 * "A section of a plant"). It turns a plant's solve_flowsheet request and its saved result into the request of a few
 * chosen blocks, so that a unit that fails or is slow inside a plant can be run, shared and fixed as a small case. It
 * changes no result and calculates nothing new about the plant: it only rewires the request.
 *
 *   buildSection(request, { blocks, result | boundaries, state }) → { request, cuts }
 *   compareSection(original, replay, built) → { streams_compared, differences }   (none when the replay reproduces it)
 *
 * What it does:
 *   - keeps the chosen blocks and the streams between them;
 *   - a stream cut on its way in becomes a boundary feed, at the state of that stream in the saved result (state "TP":
 *     T_K and P_kPa; state "PH": P_kPa and H_kW, made as a feed at the saved T-P followed by a heater whose duty brings
 *     it to the saved enthalpy, since a feed block takes T, P or VF but no enthalpy), or at a cited state from a
 *     boundaries file ({ material: { <stream>: { source, spec } }, energy: { <energy stream>: { source, duty_kW } } });
 *   - a stream cut on its way out ends in a boundary product; the stream keeps its id, so the two results compare;
 *   - an energy stream from a block outside into a chosen block becomes an energy feed of the duty it carried; an
 *     energy feed into a chosen block (an external duty) is kept; heat from a chosen block to a block outside is
 *     dropped (the block's own duty is still reported);
 *   - a tear flag (and its guess) is kept only on a stream that still closes a cycle of the section;
 *   - the saved result must be the successful result of this very request: its input hash (src/api/hash.js) is checked;
 *   - design specifications and sensitivity tables are refused: they couple blocks to a target elsewhere; fix the
 *     varied value at the plant's converged one first.
 * The replay check (compareSection) compares every stream of the section that the plant has (T, P, H, VF, component
 * flows, phases) and the duties of the chosen blocks and kept energy streams, each to 1e-8 absolute + 1e-7 relative.
 */
import { fail } from "../util/errors.js";
import { hash64 } from "./hash.js";
import { readProject } from "../ui/project.js";
import { flowsheetRun } from "../flowsheet/document.js";

export const SECTION_TOLERANCE = Object.freeze({ abs: 1e-8, rel: 1e-7 });

const isObj = v => v !== null && typeof v === "object" && !Array.isArray(v);
const blockOf = end => String(end).split(".")[0];
const bad = (message, details) => { throw fail("BAD_INPUT", message, details); };

/** The original request as { capability, input }, the flowsheet document and the user's data. A project file
 *  (fugacity_project) is read as `chepta run` reads it: { capability: "solve_flowsheet", input: { project } }. */
export function sectionSource(request) {
  if (isObj(request) && "fugacity_project" in request) request = { capability: "solve_flowsheet", input: { project: request } };
  if (!isObj(request) || request.capability !== "solve_flowsheet" || !isObj(request.input))
    bad("A section is cut from a solve_flowsheet request ({ \"capability\": \"solve_flowsheet\", \"input\": { \"flowsheet\" or \"project\" } }) or a project file.");
  const input = request.input;
  let flowsheet, userData = input.user_data ?? null;
  if (input.flowsheet != null && input.project == null) flowsheet = input.flowsheet;
  else if (input.project != null && input.flowsheet == null) {
    let doc;
    try { doc = readProject(input.project); } catch (e) { bad(e.message); }
    flowsheet = doc.flowsheet;
    userData = input.user_data ?? doc.user_data ?? null;
  } else bad("The request needs either input.flowsheet or input.project (one of them).");
  if (!isObj(flowsheet) || !Array.isArray(flowsheet.blocks) || !Array.isArray(flowsheet.streams)) bad("The request's flowsheet has no blocks and streams.");
  return { request, flowsheet, userData };
}

/** Refuse what couples the section to blocks outside it. */
function refuseCoupled(fs, input) {
  if (Array.isArray(fs.designSpecs) ? fs.designSpecs.length : fs.designSpecs != null)
    bad(`The flowsheet has design specifications (${(fs.designSpecs ?? []).map(d => d?.id).filter(Boolean).join(", ") || "designSpecs"}): a section cannot keep them, because each couples a varied block to a target that may lie outside the section. Make a variant of the plant with each varied value fixed at its converged value (the result's value.designSpecs), solve it, and cut the section from that.`);
  for (const where of [fs, input]) if (where?.sensitivity != null)
    bad("The request has a sensitivity table: a section is cut from one operating point. Remove the sensitivity table, solve that point, and cut the section from it.");
}

/** A boundary feed's state from the saved result's stream, or from the cited boundaries file. */
function boundaryState(id, { result, boundaries, state }) {
  if (boundaries) {
    const e = boundaries.material?.[id];
    if (!isObj(e) || typeof e.source !== "string" || !e.source.trim() || !isObj(e.spec))
      bad(`Boundaries: stream ${id} is cut on its way into the section; give material.${id} with a source (the paper, page, table) and a spec (flow_kmol_h and the state).`);
    const s = e.spec;
    if (s.H_kW != null) {
      if (!Number.isFinite(s.H_kW) || !Number.isFinite(s.P_kPa) || !Number.isFinite(s.T_K) || !isObj(s.flow_kmol_h))
        bad(`Boundaries: material.${id} gives H_kW; a P-H boundary needs flow_kmol_h, P_kPa, H_kW and T_K (the temperature the boundary feed starts at; a heater then brings it to H_kW).`);
      return { ph: true, flow_kmol_h: s.flow_kmol_h, T_K: s.T_K, P_kPa: s.P_kPa, H_kW: s.H_kW, source: e.source };
    }
    return { ph: false, spec: s, source: e.source };
  }
  const s = result.value?.streams?.[id];
  if (!isObj(s) || !isObj(s.flow_kmol_h) || !Number.isFinite(s.P_kPa) || !Number.isFinite(s.T_K) || (state === "PH" && !Number.isFinite(s.H_kW)))
    bad(`The saved result has no complete state for stream ${id} (flow_kmol_h, T_K, P_kPa${state === "PH" ? ", H_kW" : ""}).`);
  const source = `the saved result, stream ${id} (${state === "PH" ? "P-H" : "T-P"})`;
  if (state === "PH") return { ph: true, flow_kmol_h: { ...s.flow_kmol_h }, T_K: s.T_K, P_kPa: s.P_kPa, H_kW: s.H_kW, source };
  return { ph: false, spec: { flow_kmol_h: { ...s.flow_kmol_h }, T_K: s.T_K, P_kPa: s.P_kPa }, source };
}

/**
 * Build the section's request.
 * @param {object} request   the plant's solve_flowsheet request (or a project file)
 * @param {object} options   blocks: the ids to keep; result: the plant's saved full result (its hash is checked);
 *                           boundaries: a cited boundaries file instead of the result; state: "TP" (default) or "PH"
 * @returns {{ request: object, cuts: { feeds: object[], products: object[], energy: object[], tears_removed: string[] } }}
 */
export function buildSection(request, { blocks, result = null, boundaries = null, state = "TP" } = {}) {
  const src = sectionSource(request);
  const fs = src.flowsheet, input = src.request.input;
  refuseCoupled(fs, input);
  if (!Array.isArray(blocks) || !blocks.length) bad("Name at least one block of the section (--block ID).");
  if (!["TP", "PH"].includes(state)) bad(`The boundary state is TP or PH (got ${JSON.stringify(state)}).`);
  if (Boolean(result) === Boolean(boundaries)) bad("Give the plant's saved result or a boundaries file (one of them).");
  if (result) {
    if (!isObj(result) || result.chepta_result === undefined) bad("The result file is not a CHEPTA result (it has no \"chepta_result\").");
    if (result.capability !== "solve_flowsheet" || result.outcome !== "ok")
      bad(`The saved result is not a successful solve_flowsheet result (capability ${result.capability}, outcome ${result.outcome}): a section's feeds come from a converged plant.`);
    const want = hash64({ capability: src.request.capability, input });
    const got = result.reproduction?.input_hash;
    if (got !== want)
      bad(`The saved result is not the result of this request: its input hash is ${got ?? "missing"}, the request's is ${want}. Use the result that this very request file produced (any change to the request changes its hash).`);
  }
  if (boundaries && !isObj(boundaries)) bad("The boundaries file must hold an object { material, energy }.");

  const ids = new Set(blocks);
  const byId = new Map(fs.blocks.map(b => [b?.id, b]));
  const unknown = [...ids].filter(id => !byId.has(id));
  if (unknown.length) bad(`No block ${unknown.join(", ")} in the flowsheet (blocks: ${[...byId.keys()].join(", ")}).`);

  const used = new Set([...byId.keys(), ...fs.streams.map(s => s?.id), ...(fs.energyStreams ?? []).map(q => q?.id)]);
  const fresh = prefix => { let n = 1; while (used.has(`${prefix}${n}`)) n++; used.add(`${prefix}${n}`); return `${prefix}${n}`; };
  const freshStream = base => { let id = base, n = 1; while (used.has(id)) id = `${base}${++n}`; used.add(id); return id; };

  const outBlocks = fs.blocks.filter(b => ids.has(b.id)).map(b => ({ ...b }));
  const streams = [];
  const cuts = { feeds: [], products: [], energy: [], tears_removed: [] };
  const ph = [];
  for (const edge of fs.streams) {
    const from = blockOf(edge.from), to = blockOf(edge.to);
    const inFrom = ids.has(from), inTo = ids.has(to);
    if (inFrom && inTo) { streams.push({ ...edge }); continue; }
    if (!inFrom && !inTo) continue;
    const cut = { ...edge };
    delete cut.tear; delete cut.guess;
    if (inTo) {
      const st = boundaryState(edge.id, { result, boundaries, state });
      const feed = fresh("BoundaryFeed");
      if (st.ph) {
        // a feed at the given T-P, then a heater to the saved enthalpy at the saved pressure (its duty set below)
        const heater = fresh("BoundaryHeater");
        const link = freshStream(`${edge.id}-boundary`);
        outBlocks.push({ id: feed, type: "feed", spec: { flow_kmol_h: st.flow_kmol_h, T_K: st.T_K, P_kPa: st.P_kPa } });
        const hb = { id: heater, type: "heater", spec: { P_kPa: st.P_kPa, duty_kW: 0 } };
        outBlocks.push(hb);
        streams.push({ id: link, from: `${feed}.out`, to: `${heater}.in` });
        cut.from = `${heater}.out`;
        ph.push({ feed, heater: hb, H_kW: st.H_kW });
        cuts.feeds.push({ stream: edge.id, block: feed, heater, state: "PH", source: st.source });
      } else {
        outBlocks.push({ id: feed, type: "feed", spec: st.spec });
        cut.from = `${feed}.out`;
        cuts.feeds.push({ stream: edge.id, block: feed, state: boundaries ? "cited" : "TP", source: st.source });
      }
      if (edge.tear) cuts.tears_removed.push(edge.id);
    } else {
      const product = fresh("BoundaryProduct");
      outBlocks.push({ id: product, type: "product" });
      cut.to = `${product}.in`;
      cuts.products.push({ stream: edge.id, block: product });
      if (edge.tear) cuts.tears_removed.push(edge.id);
    }
    streams.push(cut);
  }

  const energyStreams = [];
  for (const q of fs.energyStreams ?? []) {
    if (!ids.has(q.to)) { if (q.from != null && ids.has(q.from)) cuts.energy.push({ energy: q.id, dropped: true, note: `heat from ${q.from} to ${q.to} (outside): ${q.from} reports its own duty` }); continue; }
    if (q.from == null || ids.has(q.from)) { energyStreams.push({ ...q }); continue; }
    let duty, source;
    if (result) { duty = result.value?.energy?.[q.id]?.duty_kW; source = `the saved result, energy stream ${q.id}`; }
    else {
      const e = boundaries.energy?.[q.id];
      duty = e?.duty_kW; source = e?.source;
      if (typeof source !== "string" || !source.trim()) bad(`Boundaries: energy stream ${q.id} comes from ${q.from}, outside the section; give energy.${q.id} with a source and its duty_kW (heat into ${q.to}).`);
    }
    if (!Number.isFinite(duty)) bad(`No duty for energy stream ${q.id} (from ${q.from}, outside the section, to ${q.to}).`);
    const kept = { ...q, duty_kW: duty };
    delete kept.from; delete kept.tear; delete kept.guess;
    energyStreams.push(kept);
    cuts.energy.push({ energy: q.id, duty_kW: duty, source });
  }

  // a tear flag stays only on a stream that still closes a cycle of the section
  const links = [...streams.map(s => [blockOf(s.from), blockOf(s.to)]), ...energyStreams.filter(q => q.from != null).map(q => [q.from, q.to])];
  const reaches = (start, end) => {
    const stack = [start], seen = new Set();
    while (stack.length) {
      const here = stack.pop();
      if (here === end) return true;
      if (seen.has(here)) continue;
      seen.add(here);
      for (const [a, b] of links) if (a === here) stack.push(b);
    }
    return false;
  };
  for (const edge of [...streams, ...energyStreams]) {
    if (edge.tear && !(edge.from != null && reaches(blockOf(edge.to), blockOf(edge.from)))) {
      delete edge.tear; delete edge.guess;
      cuts.tears_removed.push(edge.id);
    }
  }

  const section = { ...fs, blocks: outBlocks, streams };
  delete section.designSpecs; delete section.sensitivity;
  if (fs.energyStreams != null || energyStreams.length) section.energyStreams = energyStreams;
  if (!energyStreams.length) delete section.energyStreams;

  // P-H boundaries: the heater's duty is the saved enthalpy less the feed's at its T-P, by the same property package
  if (ph.length) {
    const mini = { components: fs.components, thermo: fs.thermo, ...(fs.solver ? { solver: fs.solver } : {}),
      blocks: [...ph.map(p => outBlocks.find(b => b.id === p.feed)), ...ph.map(p => ({ id: `${p.feed}-end`, type: "product" }))],
      streams: ph.map(p => ({ id: `${p.feed}-H`, from: `${p.feed}.out`, to: `${p.feed}-end.in` })) };
    const { result: r } = flowsheetRun(mini, src.userData);
    for (const p of ph) {
      const H0 = r.streams[`${p.feed}-H`].H_kW;
      p.heater.spec.duty_kW = p.H_kW - H0;
      cuts.feeds.find(f => f.block === p.feed).heater_duty_kW = p.heater.spec.duty_kW;
    }
  }

  const input2 = { flowsheet: section };
  if (src.userData != null) input2.user_data = src.userData;
  for (const [k, v] of Object.entries(input)) if (!["flowsheet", "project", "user_data", "sensitivity"].includes(k)) input2[k] = v;
  const out = { capability: "solve_flowsheet", input: input2 };
  if (src.request.limits != null) out.limits = src.request.limits;
  return { request: out, cuts };
}

const close = (a, b, { abs, rel } = SECTION_TOLERANCE) => Math.abs(a - b) <= abs + rel * Math.max(Math.abs(a), Math.abs(b));

/**
 * The differences between the plant's result and the section's replay: every stream of the section that the plant
 * has (T_K, P_kPa, H_kW, VF, each component flow, the phases: their number, type, fraction and composition), the
 * duty of each chosen block and of each kept energy stream. Returns { streams_compared, differences }, each difference
 * { at, original, replay }; no differences: the section reproduces the plant within 1e-8 absolute + 1e-7 relative.
 */
export function compareSection(original, replay, { request, blocks }, tol = SECTION_TOLERANCE) {
  const diffs = [];
  const num = (a, b, at) => {
    if (a == null && b == null) return;
    if (!(Number.isFinite(a) && Number.isFinite(b) && close(a, b, tol))) diffs.push({ at, original: a ?? null, replay: b ?? null });
  };
  const O = original?.value ?? {}, R = replay?.value ?? {};
  const fs = request.input.flowsheet;
  let streams = 0;
  for (const { id } of fs.streams) {
    const a = O.streams?.[id], b = R.streams?.[id];
    if (!a) continue;                       // a stream the section adds (a P-H boundary's link)
    streams++;
    if (!b) { diffs.push({ at: `streams.${id}`, original: "present", replay: "missing" }); continue; }
    for (const k of ["T_K", "P_kPa", "H_kW", "VF"]) num(a[k], b[k], `streams.${id}.${k}`);
    for (const c of new Set([...Object.keys(a.flow_kmol_h ?? {}), ...Object.keys(b.flow_kmol_h ?? {})]))
      num(a.flow_kmol_h?.[c] ?? 0, b.flow_kmol_h?.[c] ?? 0, `streams.${id}.flow_kmol_h.${c}`);
    const pa = Array.isArray(a.phases) ? a.phases : null, pb = Array.isArray(b.phases) ? b.phases : null;
    if (!pa && !pb) continue;
    if (!pa || !pb || pa.length !== pb.length) { diffs.push({ at: `streams.${id}.phases`, original: pa ? pa.length : null, replay: pb ? pb.length : null }); continue; }
    pa.forEach((p, i) => {
      const q = pb[i];
      if (p?.type !== q?.type) diffs.push({ at: `streams.${id}.phases[${i}].type`, original: p?.type ?? null, replay: q?.type ?? null });
      num(p?.fraction, q?.fraction, `streams.${id}.phases[${i}].fraction`);
      const ca = p?.composition ?? [], cb = q?.composition ?? [];
      for (let j = 0; j < Math.max(ca.length, cb.length); j++) num(ca[j], cb[j], `streams.${id}.phases[${i}].composition[${j}]`);
    });
  }
  for (const id of blocks) num(O.blocks?.[id]?.duty_kW, R.blocks?.[id]?.duty_kW, `blocks.${id}.duty_kW`);
  for (const q of fs.energyStreams ?? []) num(O.energy?.[q.id]?.duty_kW, R.energy?.[q.id]?.duty_kW, `energy.${q.id}.duty_kW`);
  return { streams_compared: streams, differences: diffs };
}

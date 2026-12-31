/**
 * The MCP server's protocol (proposal 0015, section 9, contract 6; roadmap G1; milestone M1, W8): the tools of a local
 * Model Context Protocol server are the dispatcher's available capabilities. bin/chepta-mcp.mjs connects it to the
 * standard streams; it runs each call in a Node worker thread (src/runtime/node-worker.js).
 *
 * Written against the MCP specification, https://modelcontextprotocol.io/specification/2026-07-28 (read 2026-10-29):
 *   - revision 2026-07-28 ("modern"): every request carries its version and the client's capabilities in
 *     params._meta ("io.modelcontextprotocol/protocolVersion", ".../clientCapabilities"); server/discover; results carry
 *     resultType "complete" and the server's name in _meta; an unsupported version is error -32022 with the supported
 *     ones; a request without the required _meta is -32602;
 *   - revisions 2025-11-25 and 2025-06-18 ("legacy"): the initialize handshake, for hosts that still open with it (the
 *     specification's "dual-era" server, section "Backward Compatibility with Initialization-Based Versions").
 * No SDK: JSON-RPC over newline-delimited standard streams needs a few dozen lines, and CHEPTA keeps no runtime
 * dependency (the SDK would bring a schema library and an HTTP stack the stdio server does not use).
 *
 * Tools: name = the capability's name, inputSchema = its input schema (src/api/schema.js, a subset of JSON Schema
 * 2020-12), annotations.readOnlyHint = readOnly. Capabilities listed as "unsupported" are not offered as tools (the
 * "capabilities" tool lists them, with where they are planned). A call is the request { capability: name, input:
 * arguments, limits: { time_ms } }; its result is the dispatcher's result as structuredContent, with a short summary and
 * the same JSON as text (the specification asks for the text copy, for hosts that read only text). An outcome other
 * than "ok" is a tool execution error (isError: true) whose text is the dispatcher's message and its `where`; an unknown
 * tool or malformed arguments object is a protocol error (-32602). notifications/cancelled ends the call's worker.
 */
import pkg from "../../package.json" with { type: "json" };
import { capabilities } from "./dispatcher.js";
import { phText, titrationText } from "../equilibrium/ph.js";
import { flashSolutionText } from "../equilibrium/solution-flash.js";
import { crystallisationText } from "../equilibrium/salt-solubility.js";
import { heatTargetsText } from "../flowsheet/heat-report.js";
import { tubeSideText } from "../units/tube-side.js";
import { exchangerTubesText } from "../units/exchanger-tubes.js";
import { heatNetworkText } from "../flowsheet/heat-network-report.js";
import { addUtilities } from "../cost/heat-utilities-report.js";
import { costSummary } from "../cost/report.js";
import { energyPricesText } from "../cost/energy-prices.js";

export const MCP_MODERN = Object.freeze(["2026-07-28"]);
export const MCP_LEGACY = Object.freeze(["2025-11-25", "2025-06-18"]);
const SUPPORTED = [...MCP_MODERN, ...MCP_LEGACY];
const SERVER_INFO = Object.freeze({ name: "chepta", title: "CHEPTA process simulator", version: pkg.version });
const META = { "io.modelcontextprotocol/serverInfo": SERVER_INFO };
const PV = "io.modelcontextprotocol/protocolVersion", CC = "io.modelcontextprotocol/clientCapabilities";

export const MCP_INSTRUCTIONS = [
  "CHEPTA is an open-source chemical process simulator. Use its tools for numbers instead of computing thermodynamics or balances yourself.",
  "solve_flowsheet takes a project file (.chepta.json) as input.project, or a flowsheet document as input.flowsheet; check_project and flowsheet_status check one without solving.",
  "To hold a product's purity, a flow or a temperature, add a design specification to the flowsheet (designSpecs: vary one input within required bounds, target one quantity) instead of trying values by hand; a target out of reach is refused with its value at both bounds.",
  "heat_targets says how much heating and cooling a flowsheet needs at least, beside what it uses now. It is a limit from the temperatures of the streams, not a design: say with which smallest temperature difference it was calculated and what was left out (value.notes), and check a change of the flowsheet by solving it again. Without options it uses the settings that the user saved in the project (heatIntegration); value.notes says so.",
  "heat_network calculates a design of exchangers between the streams that heat_targets lists. Call it without a network first, then place exchangers one by one: join hot streams above the pinch with cold ones above it, and below it the same; read what is still to be heated and cooled, the closest approach and the largest duty each exchanger could take, change the design and try again. When an exchanger is refused, the message names it and says why. Without a network it takes the design that the user drew and saved in the project (value.notes says so, value.unplaced what cannot work any more), else today's exchangers. It is a study: the flowsheet does not change, and cost, distance, safety and start-up are not in it.",
  "Both heat tools take the utilities of the site (utilities: \"usual\" to start, or the user's own steam levels, cooling water and refrigeration) and then say in value.utilities how much of each is needed at least, which one every heater and cooler takes, and the cost of a year beside today's plant. CHEPTA has no default prices: ask the user for them, or let the user choose official gas and electricity prices with energy_prices. Never call the least cost a design.",
  "cost_flowsheet estimates what the machines of a project cost; ask for form \"summary\" first. Always give the range with the price, say which machines have no price (the total is then a least value) and which materials are proposals the user must confirm, and never fill a gap with a price of your own. A price list of the user stays in the request: do not copy it anywhere. With operating it also gives the cost of running the plant and the cost per kg of product: ask the user for the main product and every price, never fill one in yourself, say first what is missing, and name a suggested price as an official statistic the user agreed to. The simple cost per kg leaves out income tax, building time and start-up; to compare with a published study, which mostly counts them, use the method \"after tax\" and give both numbers.",
  "size_exchanger sizes or rates one heat exchanger with the tube side calculated; in a flowsheet the same U goes into a Heat exchanger block (spec.U, sides hot and cold) or a Heater block (spec.sizing.U, sides process and utility). The coefficient of the shell side and the dirt are the user's: ask for them, never guess, and give the range that value.tubes.uncertain shows for them with the area. Say what holds the exchanger back (value.tubes.resistances).",
  "solution_ph gives the pH and the ions of a water solution, titration_curve the pH while acid or base is added. Give the warnings with the pH, above all pairs of ions without numbers or with estimated ones, and say that a pH meter can differ in strong solutions.",
  "flash_solution gives the boiling point, vapour pressure or flash of a salt solution. In a flowsheet, salts, acids and caustic (NaCl, NaOH, HCl) are components and need the method \"PITZER\" (accurate to medium strength) or \"ENRTL\" (electrolyte NRTL, for strong acid and caustic), for the whole flowsheet or for the units they pass (method: { model: \"PITZER\" }); columns cannot take them yet. Reactors can: fast reactions between ions (neutralisation, CO2 from carbonate and acid, crystals) happen by themselves in every unit and must not be written; a neutralisation tank is a cstr with reactions [] and a volume. Write only slow reactions, with phase \"aqueous\", with whole substances or ions (\"OH-\", \"H+\", \"acetate ion\"); rates in mol/(m3 s) from concentrations C in mol/m3 or activities a. Never take a rate constant from memory: ask the user or cite the source. For a pH, use a design specification with the target quantity pH. Heats of dilution and neutralisation are calculated: a mixer gives the temperature. Crystals of the salts fall out where the solution is saturated, with or without water in them; name them with their amount, and pass on which crystals are not looked for (warnings). For \"when does it crystallise\" use salt_crystals. Also pass on what a strong stream cannot do with \"PITZER\" (with \"ENRTL\" these are calculated, but 98 % H2SO4): commercial acid and caustic (98 % H2SO4, 50 % NaOH, 37 % HCl, 65 % HNO3, 45 % KOH) may be a feed alone in water, with their heat only (no boiling, pH or fumes); mix them with water or another stream before a drum or an evaporator, and warn when a mixer comes near boiling.",
  "Every result has an outcome. Only \"ok\" carries numbers. \"missing_data\" means the data are not in CHEPTA: say so and never estimate the value; \"invalid_input\" names the fields or blocks to fix (error.where).",
  "Report the warnings and notes (qualifications) and the method and parameter sets (reproduction) with the numbers. A converged result is not a result validated against data.",
  "When you change a project for the user, show the change as a proposal, kept apart from their file until they apply it.",
].join(" ");

/** The tools: one per available capability, in the dispatcher's order. */
export function mcpTools() {
  return capabilities().filter(c => c.status === "available").map(c => ({
    name: c.name, title: c.summary,
    description: `${c.summary}. The result is CHEPTA's result object: outcome, value, checks, qualifications (warnings, parameter tiers) and reproduction (version, method, hashes).`,
    inputSchema: c.input?.type === "object" ? c.input : { type: "object", ...(c.input ?? {}) },
    annotations: { title: c.summary, readOnlyHint: c.readOnly !== false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }));
}

const fmt = v => (typeof v === "number" ? Number(v.toPrecision(4)).toString() : String(v));

/** A reactor with ions in one line. */
function reactorInWater(id, b) {
  const q = b.reaction, w = q.water, X = Object.entries(q.keyConversion ?? {}).filter(([, x]) => x > 0);
  return `Reactor ${id}: ${[w.pH != null ? `pH ${fmt(w.pH)}` : "", w.density_kg_m3 ? `solution ${fmt(w.density_kg_m3)} kg/m³` : "", w.viscosity_Pa_s ? `${fmt(1000 * w.viscosity_Pa_s)} mPa s` : "", q.kinetic?.residence_s ? `${fmt(q.kinetic.residence_s)} s in it` : "",
    ...X.map(([c, x]) => `${fmt(100 * x)} % of ${c} converted`), w.gas_kg_h > 0 ? `gas ${fmt(w.gas_kg_h)} kg/h` : "", ...w.crystals.map(c => `crystals of ${c.crystal} ${fmt(c.kg_h)} kg/h`), b.duty_kW != null ? `duty ${fmt(b.duty_kW)} kW` : ""].filter(Boolean).join(", ")}.`;
}

/** A short summary of a result, for the text of a tool's answer. */
export function resultSummary(r) {
  if (r.outcome !== "ok") {
    const where = (r.error?.where ?? []).map(w => [w.block && `block ${w.block}`, w.field, w.message].filter(Boolean).join(": ")).filter(Boolean);
    return `${r.capability}: ${r.outcome}${r.error?.code ? ` (${r.error.code})` : ""}. ${r.error?.message ?? ""}${where.length ? `\nWhere: ${where.join("; ")}` : ""}`;
  }
  if (r.capability === "solve_flowsheet") {
    const v = r.value, q = r.qualifications ?? {}, m = r.reproduction?.method ?? {};
    const lines = [`solve_flowsheet: ok. ${Object.keys(v.streams ?? {}).length} streams, ${Object.keys(v.blocks ?? {}).length} blocks; method ${m.model ?? "?"}${m.vapour ? ` (vapour ${m.vapour})` : ""}.`,
      `Balances: material ${fmt(r.checks?.material_kmol_h)} kmol/h, energy ${fmt(r.checks?.energy_kW)} kW${r.checks?.loops?.length ? `; ${r.checks.loops.length} recycle loop(s)` : ""}.`];
    const streams = Object.values(v.streams ?? {});
    for (const st of streams.slice(0, 12)) lines.push(`Stream ${st.name ?? st.id}: ${fmt(st.F_kmol_h)} kmol/h, ${fmt(st.T_K)} K, ${fmt(st.P_kPa)} kPa, vapour fraction ${fmt(st.VF)}${(q => `${q?.pH == null ? "" : `, pH ${fmt(q.pH)}`}${q?.density_kg_m3 == null ? "" : `, liquid ${fmt(q.density_kg_m3)} kg/m³ and ${fmt(1000 * q.viscosity_Pa_s)} mPa s${q.property_notes ? " (partly an estimate)" : ""}`}`)(st.phases?.find(x => x.aqueous)?.aqueous)}.`);
    for (const [id, b] of Object.entries(v.blocks ?? {})) if (b.reaction?.water) lines.push(reactorInWater(id, b));
    for (const p of q.pairs ?? []) lines.push(`Pair ${[].concat(p.pair).join(" + ")}: set ${p.set ?? "?"}, tier ${p.tier ?? "?"}.`);
    if (q.missing_pairs?.length) lines.push(`Pairs without parameters: ${q.missing_pairs.map(p => [].concat(p).join(" + ")).join(", ")}.`);
    for (const e of q.estimated_pairs ?? []) lines.push(`Warning: ${e.message}`);
    for (const [id, b] of Object.entries(v.blocks ?? {})) if (b.sizing?.tubes) lines.push(`Exchanger ${id}: ${fmt(b.sizing.area_m2)} m². ${exchangerTubesText({ ...b.sizing.tubes, warnings: [] })}`);
    for (const w of q.warnings ?? []) lines.push(`Warning (${w.block}): ${w.message}`);
    for (const d of v.designSpecs ?? []) lines.push(`Design specification ${d.id}: ${d.target.quantity}${d.target.component ? ` of ${d.target.component}` : ""} of ${d.target.stream ?? d.target.block} ${fmt(d.target.reached)} (asked ${fmt(d.target.asked)}), ${d.varied.block} ${d.varied.key}${d.varied.component ? ` (${d.varied.component})` : ""}${d.varied.index != null ? ` [${d.varied.index}]` : ""} = ${fmt(d.varied.value)}; ${d.solves} solves.`);
    if (streams.length > 12) lines.push(`(${streams.length - 12} more streams in value.streams)`);
    if (q.notes?.length) lines.push(`${q.notes.length} note(s) from the blocks (qualifications.notes).`);
    return lines.join("\n");
  }
  if (r.capability === "heat_targets") return [`heat_targets: ok. ${addUtilities(heatTargetsText(r.value), r.value)}`, ...(r.qualifications?.warnings ?? []).map(w => `Warning from the simulation (${w.block}): ${w.message}`)].join("\n");
  if (r.capability === "tube_side") return `tube_side: ok. ${tubeSideText(r.value)}`;
  if (r.capability === "size_exchanger") {
    const v = r.value;
    return `size_exchanger: ok. ${fmt(v.duty_kW)} kW, ${v.area_m2 == null ? "no area (no U)" : `${fmt(v.area_m2)} m²`}${v.U_W_m2K ? `, U ${fmt(v.U_W_m2K)} W/(m² K) (${v.U_how})` : ""}. Hot ${fmt(v.hot.T_in_K)} to ${fmt(v.hot.T_out_K)} K, cold ${fmt(v.cold.T_in_K)} to ${fmt(v.cold.T_out_K)} K, closest ${fmt(v.dT_min_K)} K.${v.tubes ? `\n${exchangerTubesText(v.tubes)}` : ""}`;
  }
  if (r.capability === "heat_network") return [`heat_network: ok.\n${addUtilities(heatNetworkText(r.value), r.value)}`, ...(r.qualifications?.warnings ?? []).map(w => `Warning from the simulation (${w.block}): ${w.message}`)].join("\n");
  if (r.capability === "cost_flowsheet") {
    const s = r.value.chepta_cost_summary ? r.value : costSummary(r.value);
    return [`cost_flowsheet: ok. ${s.text}`, ...s.missing.map(m => `${m.id}: ${m.reason} ${m.give}`), ...(s.operating ? [...s.operating.missing.map(m => `Running cost, missing: ${m.text} Give: ${m.give}.`), ...s.operating.warnings.map(w => `Warning: ${w.message}`)] : []), ...s.warnings.map(w => `Warning: ${w.message}`), ...(r.qualifications?.warnings ?? []).map(w => `Warning from the simulation (${w.block}): ${w.message}`)].join("\n");
  }
  if (r.capability === "energy_prices") {
    const rows = r.value.rows, one = k => (new Set(rows.map(x => x[k])).size === 1 ? rows[0][k] : null);
    return `energy_prices: ok. An indication for the user to choose from; never put one in unasked. A price is taken with its name, { "suggested": "<name>" }, in utilities.electricity or utilities.fuel of cost_flowsheet.\n${energyPricesText({ what: one("energy"), country: one("code") })}`;
  }
  if (r.capability === "flash_solution") return `flash_solution: ok. ${flashSolutionText(r.value)}`;
  if (r.capability === "salt_crystals") return `salt_crystals: ok. ${crystallisationText(r.value)}`;
  if (r.capability === "solution_ph") return `solution_ph: ok. ${phText(r.value)}`;
  if (r.capability === "titration_curve") return `titration_curve: ok. ${titrationText(r.value)}`;
  if (r.capability === "check_project") return `check_project: ${r.value?.ok ? "no problems" : `problems: ${(r.value?.problems ?? []).join(" ")}`}`;
  if (r.capability === "flowsheet_status") return `flowsheet_status: ${r.value?.ready ? "ready to solve" : `not ready: ${r.value?.message ?? ""}`}`;
  if (r.capability === "find_component") return `find_component: ${r.value.name} (id ${r.value.id}, CAS ${r.value.cas ?? "?"})`;
  if (r.capability === "component_info") return `component_info: ${r.value.name}, ${r.value.properties?.length ?? 0} property records`;
  return `${r.capability}: ok`;
}

/** The answer to tools/call for a dispatcher result. */
export function toolResult(r) {
  return { content: [{ type: "text", text: resultSummary(r) }, { type: "text", text: JSON.stringify(r) }], structuredContent: r, isError: r.outcome !== "ok" };
}

/**
 * A server: handle(message) takes one parsed JSON-RPC message; answers go out through send(message).
 * startRun(request) → { result: Promise, cancel() } runs a request (a worker thread in bin/chepta-mcp.mjs).
 */
export function createMcpServer({ startRun, send, timeMs = null }) {
  let legacy = null;   // the legacy revision agreed by initialize, if a host opened with it
  const inFlight = new Map();
  const key = id => `${typeof id}:${id}`;
  const error = (id, code, message, data) => send({ jsonrpc: "2.0", id, error: { code, message, ...(data !== undefined ? { data } : {}) } });

  function handle(msg) {
    if (Array.isArray(msg) || !msg || typeof msg !== "object" || msg.jsonrpc !== "2.0") return error(null, -32600, "Invalid request: one JSON-RPC 2.0 message per line.");
    if (msg.method === undefined) return;   // a response from the client: the server sends no requests
    const isRequest = msg.id !== undefined && msg.id !== null;
    if (!isRequest) {
      if (msg.method === "notifications/cancelled") {
        const h = inFlight.get(key(msg.params?.requestId));
        if (h) { inFlight.delete(key(msg.params.requestId)); h.cancel(msg.params?.reason ? `Cancelled by the host: ${msg.params.reason}` : "Cancelled by the host."); }
      }
      return;   // notifications/initialized and others: nothing to answer
    }
    const { id, method } = msg, params = msg.params ?? {};
    const meta = params._meta ?? {};
    let modern = false;
    if (method === "initialize") {
      const asked = params.protocolVersion;
      legacy = MCP_LEGACY.includes(asked) ? asked : MCP_LEGACY[0];
      return send({ jsonrpc: "2.0", id, result: { protocolVersion: legacy, capabilities: { tools: { listChanged: false } }, serverInfo: SERVER_INFO, instructions: MCP_INSTRUCTIONS } });
    }
    if (meta[PV] !== undefined) {
      if (!MCP_MODERN.includes(meta[PV])) return error(id, -32022, "Unsupported protocol version", { supported: SUPPORTED, requested: meta[PV] });
      if (meta[CC] === undefined) return error(id, -32602, `Invalid params: _meta["${CC}"] is required.`);
      modern = true;
    } else if (!legacy && method !== "ping") {
      return error(id, -32602, `Invalid params: _meta["${PV}"] is required (supported: ${MCP_MODERN.join(", ")}), or open with initialize (${MCP_LEGACY.join(", ")}).`);
    }
    const reply = result => send({ jsonrpc: "2.0", id, result: modern ? { resultType: "complete", ...result, _meta: META } : result });
    switch (method) {
      case "ping": return reply({});
      case "server/discover":
        if (!modern) return error(id, -32601, "Method not found: server/discover");
        return reply({ supportedVersions: SUPPORTED, capabilities: { tools: { listChanged: false } }, instructions: MCP_INSTRUCTIONS });
      case "tools/list": return reply({ tools: mcpTools() });
      case "tools/call": {
        const name = params.name;
        const tool = capabilities().find(c => c.name === name && c.status === "available");
        if (!tool) return error(id, -32602, `Unknown tool: ${name}. Tools: ${mcpTools().map(t => t.name).join(", ")}.`);
        const args = params.arguments ?? {};
        if (typeof args !== "object" || Array.isArray(args)) return error(id, -32602, "Invalid params: arguments must be an object.");
        const h = startRun({ capability: name, input: args, ...(timeMs ? { limits: { time_ms: timeMs } } : {}) });
        inFlight.set(key(id), h);
        return h.result.then(r => {
          if (inFlight.get(key(id)) !== h) return;   // cancelled: nothing more is sent for it
          inFlight.delete(key(id));
          reply(toolResult(r));
        });
      }
      default: return error(id, -32601, `Method not found: ${method}`);
    }
  }
  return { handle, inFlight };
}

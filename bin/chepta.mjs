#!/usr/bin/env node
/**
 * CHEPTA's command line (proposal 0015, section 9, contract 6; roadmap G1; milestone M1, W8). Every command is a
 * request to the dispatcher (src/api/dispatcher.js), run in a Node worker thread (src/runtime/node-worker.js) so that
 * the time limit can stop it; the result JSON is printed on standard output. Documented in docs/models/tools.md. The
 * section command builds a request (it runs one only with --verify).
 *
 *   npx chepta run project.chepta.json      solve a project's flowsheet (capability solve_flowsheet)
 *   npx chepta capabilities                 what CHEPTA can calculate through this interface
 *   npx chepta request request.json         any request: { "capability": ..., "input": { ... }, "limits": { ... } }
 *   npx chepta summary result.json          a short summary of a saved result (src/api/summary.js)
 *   npx chepta section --request R --result F --block ID ...   a section of a plant as a request (src/api/section.js)
 *   npx chepta cost project.chepta.json [options]   what the machines of a project cost, as a table (docs/COST_USE.md)
 *   npx chepta heat project.chepta.json [options]   the least heating and cooling a project needs, beside what it uses (docs/models/heat-exchangers.md)
 *   npx chepta ph NaOH=1 CO2=0.5 [options]   the pH of a solution, or a titration curve (docs/models/electrolytes.md)
 *   (a file name "-" reads standard input)
 *
 * Options: --time-ms N (limits.time_ms; default 60000), --compact (one line of JSON), --summary (run or request: write
 * the full result, unchanged, to a file and print only its short summary), --out FILE (with --summary: that file;
 * default next to the input, <input>.result.json), --input FILE (summary: the input file to name), --help, --version.
 * Exit code: the outcome, below; Ctrl+C cancels the run (outcome "cancelled").
 */
import { readFileSync, writeFileSync, realpathSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { summarizeResult } from "../src/api/summary.js";
import { buildSection, compareSection } from "../src/api/section.js";
import { flashSolutionText } from "../src/equilibrium/solution-flash.js";
import { crystallisationCsv, crystallisationText } from "../src/equilibrium/salt-solubility.js";
import { phText, titrationText, titrationCsv } from "../src/equilibrium/ph.js";
import { costText, costCsv } from "../src/cost/report.js";
import { heatTargetsText } from "../src/flowsheet/heat-report.js";
import { heatNetworkText } from "../src/flowsheet/heat-network-report.js";
import { addUtilities } from "../src/cost/heat-utilities-report.js";
import { operatingCsv } from "../src/cost/operating-report.js";
import { suggestedPrices } from "../src/cost/prices.js";
import { ENERGIES, energyPricesText } from "../src/cost/energy-prices.js";
import { readOwnPrices } from "../src/cost/own-prices.js";
import { BESIDE_IDS } from "../src/cost/beside.js";
import { saveCost } from "../src/cost/cost.js";
import { startNodeRun, closeNodeWorkers } from "../src/runtime/node-worker.js";
import pkg from "../package.json" with { type: "json" };

/** The exit code of each outcome; 1 is the command line's own error (arguments, a file that cannot be read). */
export const EXIT_CODES = Object.freeze({ ok: 0, invalid_input: 2, missing_data: 3, unsupported: 4, not_converged: 5, cancelled: 6, out_of_time: 7, error: 8 });

const HELP = `CHEPTA ${pkg.version}: the command line of the open-source process simulator.

Usage:
  chepta run <project.chepta.json>   solve the project's flowsheet
  chepta capabilities                list the capabilities
  chepta request <request.json>      run any request { "capability", "input", "limits" }
  chepta summary <result.json>       a short summary of a saved result
  chepta section --request <request.json> (--result <result.json> | --boundaries <file>)
                 --block ID [--block ID ...] [--state TP|PH] [--verify] [--out FILE]
                                     a section of a plant (the chosen blocks) as a
                                     request of its own; cut inlets become feeds at
                                     the saved (or cited) state, cut outlets products;
                                     --verify replays it and compares every stream
  chepta heat <project.chepta.json> [--dt-min K] [--leave-out ID,ID] [--take-in ID,ID]
                 [--format text|json] [--out FILE]
                                     how much heating and cooling the project needs at
                                     least (pinch analysis), beside what it uses now;
                                     --dt-min: the smallest temperature difference
                                     (default 10 K); --take-in: a reactor at one
                                     temperature, which is left out otherwise; what is
                                     not given comes from the project's saved settings
  chepta heat <project.chepta.json> --network <design.json>|saved|today [the options above]
                                     try a design of exchangers between the streams:
                                     what each does, what is still to be heated and
                                     cooled, and where heat could still be reused;
                                     saved: the design drawn on the Energy page and
                                     saved in the project;
                                     today: the exchangers the flowsheet has now
                 with [--utilities FILE|usual|none] [--operating-settings FILE] [--operating-prices FILE]
                                     the steam levels, cooling water and refrigeration of
                                     the site (JSON; "usual": a list to start from): the
                                     least of each, and the cost of a year with your prices
  chepta cost <project.chepta.json> [--phase solids|mixed|fluids]
                 [--reactors usual|as-drawn] [--prices FILE [--use-prices ID,ID|all]]
                 [--left-out PART,PART] [--operating [--operating-settings FILE] [--operating-prices FILE]]
                 [--format text|json|csv] [--out FILE] [--save FILE]
                                     what the machines of the project cost: sizes,
                                     prices with range and label, total, installed
                                     plant, and what is missing; --prices: your own
                                     price file (CSV or JSON), which is only read;
                                     --left-out: what stands beside the process and is
                                     not counted: boiler, cooling_tower, waste_water,
                                     electrical, control, storage, buildings;
                                     --operating: also the cost of running the plant and
                                     of a kg of product, with income tax and building
                                     time if the settings say "method": "after tax";
                                     its settings (JSON) are saved
                                     with --save, your private prices (JSON) never;
                                     --save: a copy of the project with these settings
                                     (never with the prices of your file)
  chepta cost --suggested-prices     prices of official statistics to choose by name
  chepta cost --energy-prices [electricity|gas] [--country NAME]
                                     electricity and gas for industry in 41 countries
                                     and regions, last year and before, as an indication
  chepta ph NAME=MOLALITY [NAME=MOLALITY ...] [--t-c 25] [--without ID,ID]
                 [--add NAME --to MOL [--steps 20] [--strength MOLALITY]]
                 [--format text|json|csv] [--out FILE]
                                     the pH and the ions of a solution, amounts in mol
                                     per kg of water: chepta ph NaOH=1 CO2=0.5
                                     --add: a titration curve, the pH while NAME is
                                     added up to MOL per kg of water, pure or as a
                                     solution of the given strength
  chepta flash NAME=MOLALITY [NAME=MOLALITY ...] with two of --t-c, --p-kpa, --vf
                 [--format text|json] [--out FILE]
                                     boiling point, vapour pressure or flash of a salt
                                     solution, with its pH and ions; the boiling point:
                                     chepta flash NaCl=5 --p-kpa 101.325 --vf 0
                                     Strong acid or caustic: add --model ENRTL (electrolyte NRTL), also for ph and crystals
  chepta crystals NAME=MOLALITY [NAME=MOLALITY ...] [--from C --to C --steps N] [--format csv]
                                     when a salt crystallises on cooling (100 to 0 C unless
                                     given): solubility, first crystals, which and how much
                                     chepta crystals Na2SO4=2
  ("-" as the file reads standard input)

Options:
  --time-ms N   stop the calculation after N milliseconds (default 60000, or longer if the flowsheet has a longer time limit saved)
  --compact     print the result on one line
  --summary     (run, request) write the full result, unchanged, to a file and
                print only a short summary of it; open the full file to accept
                a result or to diagnose a failure
  --out FILE    with --summary: the file of the full result
                (default: next to the input, <input>.result.json)
  --input FILE  (summary) the input file the result came from, to name it
  --help, --version

Exit codes: 0 ok, 2 invalid_input, 3 missing_data, 4 unsupported, 5 not_converged,
6 cancelled, 7 out_of_time, 8 error (a bug in CHEPTA), 1 the command line itself
(unknown command, a file that cannot be read or is not JSON).
`;

function usage(message) {
  process.stderr.write(`chepta: ${message}\nRun "chepta --help" for the usage.\n`);
  process.exit(1);
}

function readJson(file) {
  let text;
  try { text = readFileSync(file === "-" ? 0 : file, "utf8"); } catch (e) { usage(`cannot read ${file}: ${e.message}`); }
  try { return JSON.parse(text); } catch (e) { usage(`${file} is not JSON: ${e.message}`); }
}

const args = process.argv.slice(2);
if (args[0] === "section") await section(args.slice(1));
if (args[0] === "ph") await ph(args.slice(1));
if (args[0] === "flash") await flashText(args.slice(1));
if (args[0] === "crystals") await crystals(args.slice(1));
if (args[0] === "cost") await cost(args.slice(1));
if (args[0] === "heat") await heat(args.slice(1));

const opts = { compact: false, timeMs: null, summary: false, out: null, input: null };
const valueOf = (a, i) => (a.includes("=") ? a.slice(a.indexOf("=") + 1) : args[i]);
const rest = [];
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === "--help" || a === "-h") { process.stdout.write(HELP); process.exit(0); }
  else if (a === "--version" || a === "-v") { process.stdout.write(`${pkg.version}\n`); process.exit(0); }
  else if (a === "--compact") opts.compact = true;
  else if (a === "--summary") opts.summary = true;
  else if (a === "--out" || a.startsWith("--out=") || a === "--input" || a.startsWith("--input=")) {
    const v = valueOf(a, a.includes("=") ? i : ++i);
    if (!v) usage(`${a.split("=")[0]} needs a file name.`);
    opts[a.startsWith("--out") ? "out" : "input"] = v;
  }
  else if (a === "--time-ms" || a.startsWith("--time-ms=")) {
    const v = a.includes("=") ? a.split("=")[1] : args[++i];
    opts.timeMs = Number(v);
    if (!(Number.isFinite(opts.timeMs) && opts.timeMs > 0)) usage(`--time-ms needs a positive number of milliseconds (got ${JSON.stringify(v)}).`);
  } else if (a.startsWith("--")) usage(`unknown option ${a}.`);
  else rest.push(a);
}

const [command, file, ...extra] = rest;
if (extra.length) usage(`unexpected argument ${extra[0]}.`);
const format = r => `${JSON.stringify(r, null, opts.compact ? 0 : 2)}\n`;
/** The engine's git commit and whether its tracked files have local changes, read in CHEPTA's own folder (bin/..)
 *  and only when that folder is itself the top of a git clone of CHEPTA; null otherwise (never guessed). A CHEPTA
 *  inside another project's clone (a copy, a vendored folder, node_modules) gives null, not that project's commit. */
function engineCommit() {
  const root = fileURLToPath(new URL("..", import.meta.url));
  const git = a => execFileSync("git", a, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  const none = { commit: null, dirty: null };
  try {
    const top = git(["rev-parse", "--show-toplevel"]);
    if (!top || realpathSync(top) !== realpathSync(root)) return none;
    const own = JSON.parse(readFileSync(join(top, "package.json"), "utf8"));
    if (own?.name !== pkg.name) return none;
    const commit = git(["rev-parse", "HEAD"]) || null;
    if (!commit) return none;
    let dirty = null;
    try { dirty = git(["status", "--porcelain", "--untracked-files=no"]) !== ""; } catch { /* not known */ }
    return { commit, dirty };
  } catch { return none; }
}
if ((opts.out || opts.summary) && !["run", "request"].includes(command)) usage("--summary and --out go with run or request.");
if (opts.out && !opts.summary) usage("--out goes with --summary: chepta request request.json --summary --out full.json");
if (opts.input && command !== "summary") usage("--input goes with summary: chepta summary result.json --input request.json");
if (command === "summary") {
  if (!file) usage("summary needs a result file: chepta summary result.json");
  const saved = readJson(file);
  if (!saved || typeof saved !== "object" || saved.chepta_result === undefined) usage(`${file} is not a CHEPTA result (it has no "chepta_result").`);
  process.stdout.write(format(summarizeResult(saved, { inputFile: opts.input, resultFile: file === "-" ? null : file })));
  process.exit(0);
}

let request;
if (command === "run") {
  if (!file) usage("run needs a project file: chepta run project.chepta.json");
  request = { capability: "solve_flowsheet", input: { project: readJson(file) } };
} else if (command === "capabilities") {
  if (file) usage(`capabilities takes no file (got ${file}).`);
  request = { capability: "capabilities", input: {} };
} else if (command === "request") {
  if (!file) usage("request needs a request file: chepta request request.json");
  request = readJson(file);
  if (!request || typeof request !== "object" || Array.isArray(request)) usage(`${file} must hold one request object { "capability", "input", "limits" }.`);
} else if (!command) { process.stdout.write(HELP); process.exit(1); }
else usage(`unknown command "${command}".`);

if (opts.timeMs) request = { ...request, limits: { ...(request.limits ?? {}), time_ms: opts.timeMs } };

const h = startNodeRun(request);
process.once("SIGINT", () => h.cancel("Cancelled from the command line (Ctrl+C)."));
const result0 = await h.result;
closeNodeWorkers();
// the engine's commit and local-changes flag go into the result's reproduction block (decision 2026-12-11-01): the
// record survives in the saved result. Null when not known, as engineCommit() decides. Not in the input hash (that
// hashes the capability and the input only), so replays and section --verify are unaffected.
const engine = engineCommit();
const result = result0 && typeof result0 === "object" && result0.reproduction && typeof result0.reproduction === "object"
  ? { ...result0, reproduction: { ...result0.reproduction, engine_commit: engine.commit, engine_local_changes: engine.dirty } } : result0;
if (opts.summary) {
  // the full result, byte for byte what the command prints without --summary, to its file; the summary on stdout
  const out = opts.out ?? (file === "-" ? `chepta-${result.reproduction?.input_hash ?? "result"}.result.json` : `${file.replace(/\.json$/i, "")}.result.json`);
  if (out === file) usage(`--out ${out} is the input file; give another file for the full result.`);
  try { writeFileSync(out, format(result)); } catch (e) { usage(`cannot write ${out}: ${e.message}`); }
  process.stdout.write(format(summarizeResult(result, { inputFile: file === "-" ? null : file, resultFile: out, commit: engine.commit, dirty: engine.dirty })));
} else process.stdout.write(format(result));
process.exitCode = EXIT_CODES[result.outcome] ?? EXIT_CODES.error;

/**
 * chepta cost (src/cost/cost.js; docs/COST_USE.md): the capability cost_flowsheet, printed as a table, as the whole result (JSON) or as one line for
 * each machine (CSV). Exit code: the outcome's; 0 also when a machine has no price, which the table says.
 */
async function cost(argv) {
  let a, files;
  try {
    ({ values: a, positionals: files } = parseArgs({ args: argv, allowPositionals: true, options: {
      phase: { type: "string" }, reactors: { type: "string" }, prices: { type: "string" }, "use-prices": { type: "string" },
      "left-out": { type: "string" }, operating: { type: "boolean", default: false }, "operating-settings": { type: "string" }, "operating-prices": { type: "string" }, "suggested-prices": { type: "boolean", default: false }, "energy-prices": { type: "boolean", default: false }, country: { type: "string" },
      format: { type: "string", default: "text" }, out: { type: "string" }, save: { type: "string" }, "time-ms": { type: "string" }, compact: { type: "boolean", default: false }, help: { type: "boolean", short: "h" } } }));
  } catch (e) { usage(`cost: ${e.message}`); }
  if (a.help) { process.stdout.write(HELP); process.exit(0); }
  if (a["suggested-prices"]) {
    process.stdout.write(`Prices of official statistics. CHEPTA uses one only where you name it: { "suggested": "electricity-us-2025" }.\n\n${suggestedPrices().map(s => `${s.id.padEnd(22)} ${s.price} ${s.currency} per ${s.per}  ${s.what}; ${s.place}, ${s.year}; ${s.includes}`).join("\n")}\n`);
    process.exit(0);
  }
  if (a["energy-prices"]) {
    const what = files[0] ?? null;
    if (files.length > 1 || (what && !ENERGIES.includes(what))) usage("--energy-prices goes alone, or with electricity or gas.");
    try { process.stdout.write(energyPricesText({ what, country: a.country ?? null })); } catch (e) { usage(e.message); }
    process.exit(0);
  }
  if (a.country != null) usage("--country goes with --energy-prices.");
  if (files.length !== 1) usage("cost needs one project file: chepta cost project.chepta.json");
  const oneOf = (k, list) => { if (a[k] != null && !list.includes(a[k])) usage(`--${k} is ${list.join(" or ")} (got ${a[k]}).`); };
  oneOf("phase", ["solids", "mixed", "fluids"]); oneOf("reactors", ["usual", "as-drawn"]); oneOf("format", ["text", "json", "csv"]);
  if (a["use-prices"] != null && !a.prices) usage("--use-prices goes with --prices FILE.");
  if (a.prices === "-" && files[0] === "-") usage("only one file can come from standard input.");
  const time = a["time-ms"] == null ? null : Number(a["time-ms"]);
  if (time != null && !(Number.isFinite(time) && time > 0)) usage(`--time-ms needs a positive number of milliseconds (got ${JSON.stringify(a["time-ms"])}).`);
  for (const k of ["out", "save"]) if (a[k] && [files[0], a.prices, a["operating-settings"], a["operating-prices"]].includes(a[k])) usage(`--${k} ${a[k]} is an input file; give another file.`);
  if (a.out && a.out === a.save) usage("--out and --save need two files.");
  const project = readJson(files[0]), input = { project };
  if (a.phase) input.phase = a.phase;
  if (a.reactors) input.reactors = a.reactors === "usual" ? "usual" : "as drawn";
  if (a.prices) {
    try { input.own_prices = readFileSync(a.prices === "-" ? 0 : a.prices, "utf8"); } catch (e) { usage(`cannot read ${a.prices}: ${e.message}`); }
    // what is wrong in the file, in full, only on the screen of the person who gave it
    for (const e of readOwnPrices(input.own_prices).errors) process.stderr.write(`chepta cost: ${a.prices}: ${e.message}\n`);
    if (a["use-prices"]) input.use_own_prices = a["use-prices"] === "all" ? true : a["use-prices"].split(",").map(s => s.trim()).filter(Boolean);
  }
  if (a["left-out"]) {
    const parts = a["left-out"].split(",").map(s => s.trim().replace(/[ -]/g, "_")).filter(Boolean), strange = parts.find(p => !BESIDE_IDS.includes(p));
    if (strange) usage(`--left-out: unknown part "${strange}". Known: ${BESIDE_IDS.join(", ")}.`);
    input.beside = Object.fromEntries(parts.map(p => [p, "left out"]));
  }
  if (a.operating) input.operating = true;
  if (a["operating-settings"]) input.operating = readJson(a["operating-settings"]);
  if (a["operating-prices"]) input.operating_prices = readJson(a["operating-prices"]);
  const h = startNodeRun({ capability: "cost_flowsheet", input, ...(time ? { limits: { time_ms: time } } : {}) });
  process.once("SIGINT", () => h.cancel("Cancelled from the command line (Ctrl+C)."));
  const r = await h.result, engine = engineCommit();
  closeNodeWorkers();
  const write = (file, text) => { try { writeFileSync(file, text); } catch (e) { usage(`cannot write ${file}: ${e.message}`); } };
  const print = text => { if (a.out) write(a.out, text); else process.stdout.write(text); };
  if (a.format === "json") print(`${JSON.stringify({ ...r, reproduction: { ...r.reproduction, engine_commit: engine.commit, engine_local_changes: engine.dirty } }, null, a.compact ? 0 : 2)}\n`);
  else if (r.outcome === "ok") print(a.format === "csv" ? `${costCsv(r.value)}${r.value.operating ? `\r\n${operatingCsv(r.value.operating)}` : ""}` : costText(r.value));
  if (r.outcome !== "ok") { process.stderr.write(`chepta cost: ${r.outcome}: ${r.error?.message ?? ""}\n`); process.exitCode = EXIT_CODES[r.outcome] ?? EXIT_CODES.error; }
  else if (a.save) write(a.save, `${JSON.stringify(saveCost(project, r.value.cost_section), null, 2)}\n`);
  process.exit();
}

/** chepta heat (src/flowsheet/heat-targets.js): the capability heat_targets, or heat_network with --network (src/flowsheet/heat-network.js), printed in words and tables or as the whole result (JSON). Exit code: the outcome's. */
async function heat(argv) {
  let a, files;
  try {
    ({ values: a, positionals: files } = parseArgs({ args: argv, allowPositionals: true, options: { "dt-min": { type: "string" }, "leave-out": { type: "string" }, "take-in": { type: "string" }, network: { type: "string" }, utilities: { type: "string" }, "operating-settings": { type: "string" }, "operating-prices": { type: "string" },
      format: { type: "string", default: "text" }, out: { type: "string" }, "time-ms": { type: "string" }, compact: { type: "boolean", default: false }, help: { type: "boolean", short: "h" } } }));
  } catch (e) { usage(`heat: ${e.message}`); }
  if (a.help) { process.stdout.write(HELP); process.exit(0); }
  if (files.length !== 1) usage("heat needs one project file: chepta heat project.chepta.json");
  if (!["text", "json"].includes(a.format)) usage(`--format is text or json (got ${a.format}).`);
  if (a.out && a.out === files[0]) usage(`--out ${a.out} is the input file; give another file.`);
  const number = k => { const v = a[k] == null ? null : Number(a[k]); if (v != null && (a[k].trim() === "" || !Number.isFinite(v))) usage(`--${k} needs a number (got ${JSON.stringify(a[k])}).`); return v; };
  const list = k => a[k].split(",").map(s => s.trim()).filter(Boolean), dT = number("dt-min"), time = number("time-ms");
  if (time != null && !(time > 0)) usage(`--time-ms needs a positive number of milliseconds (got ${JSON.stringify(a["time-ms"])}).`);
  const input = { project: readJson(files[0]), ...(dT != null ? { dTmin_K: dT } : {}), ...(a["leave-out"] != null ? { exclude: list("leave-out") } : {}), ...(a["take-in"] != null ? { include: list("take-in") } : {}) };
  if (a.network != null) {
    // a design file: the network itself, or { "network": { ... } }; "saved" is the design saved in the project, "today" starts from the exchangers the flowsheet has
    if (a.out && a.out === a.network) usage(`--out ${a.out} is the design file; give another file.`);
    if (a.network === "today") input.network = "today";
    else if (a.network === "saved") { if (!input.project?.flowsheet?.heatIntegration?.network) usage("--network saved: this project holds no design of exchangers. Draw one on the Energy page, or give a design file."); }
    else { const d = readJson(a.network); input.network = d?.network ?? d; }
  }
  if (a.utilities != null) { const u = ["usual", "none"].includes(a.utilities) ? a.utilities : readJson(a.utilities); input.utilities = u?.utilities ?? u; }
  if (a["operating-settings"]) input.operating = readJson(a["operating-settings"]);
  if (a["operating-prices"]) input.operating_prices = readJson(a["operating-prices"]);
  const capability = a.network != null ? "heat_network" : "heat_targets", h = startNodeRun({ capability, input, ...(time ? { limits: { time_ms: time } } : {}) });
  process.once("SIGINT", () => h.cancel("Cancelled from the command line (Ctrl+C)."));
  const r = await h.result, engine = engineCommit();
  closeNodeWorkers();
  const text = a.format === "json" ? `${JSON.stringify({ ...r, reproduction: { ...r.reproduction, engine_commit: engine.commit, engine_local_changes: engine.dirty } }, null, a.compact ? 0 : 2)}\n` : r.outcome === "ok" ? addUtilities((a.network != null ? heatNetworkText : heatTargetsText)(r.value), r.value) : "";
  if (a.out) { try { writeFileSync(a.out, text); } catch (e) { usage(`cannot write ${a.out}: ${e.message}`); } } else process.stdout.write(text);
  if (r.outcome !== "ok") process.stderr.write(`chepta heat: ${r.outcome}: ${r.error?.message ?? ""}\n`);
  process.exitCode = EXIT_CODES[r.outcome] ?? EXIT_CODES.error;
  process.exit();
}

/** --model PITZER or ENRTL of the commands for solutions. */
function ionModel(a) { if (a.model == null) return {}; const model = String(a.model).toUpperCase(); if (!["PITZER", "ENRTL"].includes(model)) usage(`--model is PITZER or ENRTL (got ${a.model}).`); return { model }; }
/** chepta ph (src/equilibrium/ph.js): the capability solution_ph, or titration_curve with --add. Exit code: the outcome's. */
async function ph(argv) {
  let a, given;
  try {
    ({ values: a, positionals: given } = parseArgs({ args: argv, allowPositionals: true, options: { model: { type: "string" }, "t-c": { type: "string" }, without: { type: "string" }, add: { type: "string" }, to: { type: "string" }, steps: { type: "string" }, strength: { type: "string" },
      format: { type: "string", default: "text" }, out: { type: "string" }, "time-ms": { type: "string" }, compact: { type: "boolean", default: false }, help: { type: "boolean", short: "h" } } }));
  } catch (e) { usage(`ph: ${e.message}`); }
  if (a.help) { process.stdout.write(HELP); process.exit(0); }
  const number = (text, what) => { const v = Number(text); if (String(text).trim() === "" || !Number.isFinite(v)) usage(`ph: ${what} needs a number (got ${JSON.stringify(text)}).`); return v; };
  const solution = {};
  for (const g of given) {
    const k = g.lastIndexOf("=");
    if (k < 1) usage(`ph: write each substance as NAME=MOLALITY, for example NaOH=1 (got ${g}).`);
    const name = g.slice(0, k).trim();
    if (Object.hasOwn(solution, name)) usage(`ph: ${name} is given twice.`);
    solution[name] = number(g.slice(k + 1), name);
  }
  if (!given.length) usage("ph needs a solution: chepta ph NaOH=1 CO2=0.5");
  if (!["text", "json", "csv"].includes(a.format)) usage(`--format is text, json or csv (got ${a.format}).`);
  if (a.format === "csv" && a.add == null) usage("--format csv goes with --add (a titration curve).");
  if (a.add == null) for (const k of ["to", "steps", "strength"]) if (a[k] != null) usage(`--${k} goes with --add.`);
  if (a.add != null && a.to == null) usage("--add needs --to: the largest amount added, mol per kg of water at the start.");
  const time = a["time-ms"] == null ? null : number(a["time-ms"], "--time-ms");
  if (time != null && !(time > 0)) usage("--time-ms needs a positive number of milliseconds.");
  const common = { ...ionModel(a), ...(a["t-c"] != null ? { T_K: number(a["t-c"], "--t-c") + 273.15 } : {}), ...(a.without ? { without: a.without.split(",").map(s => s.trim()).filter(Boolean) } : {}) };
  const request = a.add == null ? { capability: "solution_ph", input: { molality: solution, ...common } }
    : { capability: "titration_curve", input: { solution, add: a.add, to: number(a.to, "--to"), ...(a.steps != null ? { steps: number(a.steps, "--steps") } : {}), ...(a.strength != null ? { strength_mol_kg: number(a.strength, "--strength") } : {}), ...common } };
  const h = startNodeRun({ ...request, ...(time ? { limits: { time_ms: time } } : {}) });
  process.once("SIGINT", () => h.cancel("Cancelled from the command line (Ctrl+C)."));
  const r = await h.result, engine = engineCommit();
  closeNodeWorkers();
  const text = a.format === "json" ? `${JSON.stringify({ ...r, reproduction: { ...r.reproduction, engine_commit: engine.commit, engine_local_changes: engine.dirty } }, null, a.compact ? 0 : 2)}\n`
    : r.outcome !== "ok" ? "" : a.format === "csv" ? titrationCsv(r.value) : a.add != null ? titrationText(r.value) : phText(r.value);
  if (a.out) { try { writeFileSync(a.out, text); } catch (e) { usage(`cannot write ${a.out}: ${e.message}`); } } else process.stdout.write(text);
  if (r.outcome !== "ok") process.stderr.write(`chepta ph: ${r.outcome}: ${r.error?.message ?? ""}\n`);
  process.exitCode = EXIT_CODES[r.outcome] ?? EXIT_CODES.error;
  process.exit();
}

/** chepta crystals (src/equilibrium/salt-solubility.js): the capability salt_crystals. Exit code: the outcome's. */
async function crystals(argv) {
  let a, given;
  try {
    ({ values: a, positionals: given } = parseArgs({ args: argv, allowPositionals: true, options: { model: { type: "string" }, from: { type: "string" }, to: { type: "string" }, steps: { type: "string" },
      format: { type: "string", default: "text" }, out: { type: "string" }, compact: { type: "boolean", default: false }, help: { type: "boolean", short: "h" } } }));
  } catch (e) { usage(`crystals: ${e.message}`); }
  if (a.help) { process.stdout.write(HELP); process.exit(0); }
  const number = (text, what) => { const v = Number(text); if (String(text).trim() === "" || !Number.isFinite(v)) usage(`crystals: ${what} needs a number (got ${JSON.stringify(text)}).`); return v; };
  const molality = {};
  for (const g of given) {
    const k = g.lastIndexOf("="), name = (k < 0 ? g : g.slice(0, k)).trim();   // a salt without an amount: its solubility, shown with 1 mol/kg
    if (!name || Object.hasOwn(molality, name)) usage(`crystals: write each salt once as NAME=MOLALITY, for example Na2SO4=2 (got ${g}).`);
    molality[name] = k < 0 ? 1 : number(g.slice(k + 1), name);
  }
  if (!given.length) usage("crystals needs a solution: chepta crystals Na2SO4=2");
  if (!["text", "json", "csv"].includes(a.format)) usage(`--format is text, json or csv (got ${a.format}).`);
  const input = { molality, ...ionModel(a), ...(a.from != null ? { T_from_K: number(a.from, "--from") + 273.15 } : {}), ...(a.to != null ? { T_to_K: number(a.to, "--to") + 273.15 } : {}), ...(a.steps != null ? { steps: number(a.steps, "--steps") } : {}) };
  const h = startNodeRun({ capability: "salt_crystals", input }), r = await h.result, engine = engineCommit();
  closeNodeWorkers();
  const text = a.format === "json" ? `${JSON.stringify({ ...r, reproduction: { ...r.reproduction, engine_commit: engine.commit, engine_local_changes: engine.dirty } }, null, a.compact ? 0 : 2)}\n` : r.outcome !== "ok" ? "" : a.format === "csv" ? crystallisationCsv(r.value) : crystallisationText(r.value);
  if (a.out) { try { writeFileSync(a.out, text); } catch (e) { usage(`cannot write ${a.out}: ${e.message}`); } } else process.stdout.write(text);
  if (r.outcome !== "ok") process.stderr.write(`chepta crystals: ${r.outcome}: ${r.error?.message ?? ""}\n`);
  process.exitCode = EXIT_CODES[r.outcome] ?? EXIT_CODES.error;
  process.exit();
}

/** chepta flash (src/equilibrium/solution-flash.js): the capability flash_solution. Exit code: the outcome's. */
async function flashText(argv) {
  let a, given;
  try {
    ({ values: a, positionals: given } = parseArgs({ args: argv, allowPositionals: true, options: { model: { type: "string" }, "t-c": { type: "string" }, "p-kpa": { type: "string" }, vf: { type: "string" },
      format: { type: "string", default: "text" }, out: { type: "string" }, compact: { type: "boolean", default: false }, help: { type: "boolean", short: "h" } } }));
  } catch (e) { usage(`flash: ${e.message}`); }
  if (a.help) { process.stdout.write(HELP); process.exit(0); }
  const number = (text, what) => { const v = Number(text); if (String(text).trim() === "" || !Number.isFinite(v)) usage(`flash: ${what} needs a number (got ${JSON.stringify(text)}).`); return v; };
  const molality = {};
  for (const g of given) {
    const k = g.lastIndexOf("=");
    if (k < 1) usage(`flash: write each substance as NAME=MOLALITY, for example NaCl=5 (got ${g}).`);
    const name = g.slice(0, k).trim();
    if (Object.hasOwn(molality, name)) usage(`flash: ${name} is given twice.`);
    molality[name] = number(g.slice(k + 1), name);
  }
  if (!["text", "json"].includes(a.format)) usage(`--format is text or json (got ${a.format}).`);
  const input = { molality, ...ionModel(a), ...(a["t-c"] != null ? { T_K: number(a["t-c"], "--t-c") + 273.15 } : {}), ...(a["p-kpa"] != null ? { P_kPa: number(a["p-kpa"], "--p-kpa") } : {}), ...(a.vf != null ? { VF: number(a.vf, "--vf") } : {}) };
  const h = startNodeRun({ capability: "flash_solution", input }), r = await h.result, engine = engineCommit();
  closeNodeWorkers();
  const text = a.format === "json" ? `${JSON.stringify({ ...r, reproduction: { ...r.reproduction, engine_commit: engine.commit, engine_local_changes: engine.dirty } }, null, a.compact ? 0 : 2)}\n` : r.outcome === "ok" ? flashSolutionText(r.value) : "";
  if (a.out) { try { writeFileSync(a.out, text); } catch (e) { usage(`cannot write ${a.out}: ${e.message}`); } } else process.stdout.write(text);
  if (r.outcome !== "ok") process.stderr.write(`chepta flash: ${r.outcome}: ${r.error?.message ?? ""}\n`);
  process.exitCode = EXIT_CODES[r.outcome] ?? EXIT_CODES.error;
  process.exit();
}

/**
 * chepta section (src/api/section.js; docs/models/tools.md, "A section of a plant"): the request of the chosen blocks
 * on standard output (or --out FILE); with --verify, the section is run (with --time-ms) and every stream compared with
 * the saved result. Exit code: 0 done (and, with --verify, reproduced); 2 the section cannot be made (invalid_input)
 * or the replay differs from the plant; the replay's own outcome code when it does not succeed; 1 the arguments.
 */
async function section(argv) {
  let a;
  try {
    ({ values: a } = parseArgs({ args: argv, allowPositionals: false, options: {
      request: { type: "string" }, result: { type: "string" }, boundaries: { type: "string" }, block: { type: "string", multiple: true },
      state: { type: "string", default: "TP" }, verify: { type: "boolean", default: false }, out: { type: "string" },
      "time-ms": { type: "string" }, compact: { type: "boolean", default: false }, help: { type: "boolean", short: "h" } } }));
  } catch (e) { usage(`section: ${e.message}`); }
  if (a.help) { process.stdout.write(HELP); process.exit(0); }
  if (!a.request) usage("section needs --request FILE (the plant's solve_flowsheet request or project file).");
  if (Boolean(a.result) === Boolean(a.boundaries)) usage("section needs --result FILE (the plant's saved full result) or --boundaries FILE (cited inlet states), one of them.");
  if (!a.block?.length) usage("section needs at least one --block ID.");
  if (!["TP", "PH"].includes(a.state)) usage(`--state is TP or PH (got ${a.state}).`);
  if (a.verify && !a.result) usage("--verify compares with the plant's saved result: give --result.");
  const timeMs = a["time-ms"] == null ? null : Number(a["time-ms"]);
  if (timeMs != null && !(Number.isFinite(timeMs) && timeMs > 0)) usage(`--time-ms needs a positive number of milliseconds (got ${JSON.stringify(a["time-ms"])}).`);
  const request = readJson(a.request), result = a.result ? readJson(a.result) : null, boundaries = a.boundaries ? readJson(a.boundaries) : null;
  let built;
  try { built = buildSection(request, { blocks: a.block, result, boundaries, state: a.state }); }
  catch (e) { process.stderr.write(`chepta section: ${e.message}\n`); process.exit(EXIT_CODES.invalid_input); }
  const text = `${JSON.stringify(built.request, null, a.compact ? 0 : 2)}\n`;
  const c = built.cuts;
  process.stderr.write(`chepta section: blocks ${a.block.join(", ")}; ${c.feeds.length} boundary feed(s)${c.feeds.length ? ` (${c.feeds.map(f => `${f.stream} ${f.state}`).join(", ")})` : ""}, ${c.products.length} boundary product(s)${c.energy.length ? `, energy ${c.energy.map(q => q.energy).join(", ")}` : ""}${c.tears_removed.length ? `; tear flags removed: ${c.tears_removed.join(", ")}` : ""}.\n`);
  if (a.out) { try { writeFileSync(a.out, text); } catch (e) { usage(`cannot write ${a.out}: ${e.message}`); } }
  else process.stdout.write(text);
  if (!a.verify) process.exit(0);
  const run = timeMs ? { ...built.request, limits: { ...(built.request.limits ?? {}), time_ms: timeMs } } : built.request;
  const h = startNodeRun(run);
  process.once("SIGINT", () => h.cancel("Cancelled from the command line (Ctrl+C)."));
  const replay = await h.result;
  closeNodeWorkers();
  if (replay.outcome !== "ok") {
    process.stderr.write(`chepta section: the replay did not succeed: ${replay.outcome}${replay.error?.message ? `: ${replay.error.message}` : ""}\n`);
    process.exit(EXIT_CODES[replay.outcome] ?? EXIT_CODES.error);
  }
  const { streams_compared, differences } = compareSection(result, replay, { request: built.request, blocks: a.block });
  if (differences.length) {
    process.stderr.write(`chepta section: the replay differs from the plant in ${differences.length} value(s) (tolerance 1e-8 absolute + 1e-7 relative); check the boundary states:\n`);
    for (const d of differences.slice(0, 50)) process.stderr.write(`  ${d.at}: plant ${d.original}, section ${d.replay}\n`);
    if (differences.length > 50) process.stderr.write(`  ... and ${differences.length - 50} more\n`);
    process.exit(2);
  }
  process.stderr.write(`chepta section: verified: ${streams_compared} stream(s) and the duties of the chosen blocks match the plant's result.\n`);
  process.exit(0);
}

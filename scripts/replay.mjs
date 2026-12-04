#!/usr/bin/env node
/**
 * The release replay (decision 2026-12-03-01; docs/RELEASE_REPLAY.md). Run at release prep, NOT part of `npm test`:
 * a small list of public requests of this repository is replayed through the ordinary command line (bin/chepta.mjs
 * request ... --summary, and chepta section ... --verify), each with a time limit, and checked for its outcome, a
 * key number within a stated tolerance and closed balances. A recycle case that fails with the accelerated method
 * (Broyden, the default) is run again with direct substitution as the control, and both are reported. The cheap
 * recycle cases are run both ways every time (A/B). Everything is archived: the requests as run, the full results,
 * the summaries, replay.json and replay.md, with the engine's commit and whether its tree had local changes.
 *
 *   npm run replay [-- --out DIR] [-- --only NAME[,NAME]] [-- --compare DIR]
 *
 * --out DIR      where to write (default: replay/<UTC date and time> in this clone, git-ignored)
 * --only NAMES   run only these cases (comma separated; --list shows the names)
 * --compare DIR  also report the differences from an earlier replay's replay.json (DIR or the file)
 * Exit code: 0 every case passed its check; 1 a case failed (or a bad argument); the table is printed either way.
 * The method follows the outside review of 2026-11 (replay a unit, a section and a closed recycle plant through the
 * ordinary command line, same request and method, A/B, direct substitution as the control, archive the result).
 */
import { spawnSync, execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync, existsSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const CLI = join(ROOT, "bin", "chepta.mjs");
const readJson = f => JSON.parse(readFileSync(f, "utf8"));
const clone = v => JSON.parse(JSON.stringify(v));
const pkg = readJson(join(ROOT, "package.json"));

// ---------- the cases ------------------------------------------------------------------------------------------------
// Each case: what it checks; the public request (a path in this repository); how long it may take (ms); the expected
// outcome (and error code); checks of numbers { label, get(full result) -> number, expected, abs | rel } (the first
// one is the key number); recycle: true when the control with direct substitution applies; ab: true to run the
// control every time (cheap cases), and then the two answers must agree.
const FIX = readJson(join(ROOT, "validation/fixtures/flowsheet-suite.json"));
const CAVETT = FIX.cases.find(c => c.kind === "cavett");
const CAVETT_PUB = readJson(join(ROOT, "validation/data/flowsheets/cavett_rosen2005.json"));
const CAVETT_FEED = CAVETT.flowsheet.blocks.filter(b => b.type === "feed").reduce((a, b) => a + b.spec.flow_kmol_h.reduce((s, v) => s + v, 0), 0);
const ci = n => CAVETT.components.indexOf(n);

const stream = (r, id) => { const s = r.value?.streams?.[id]; if (!s) throw new Error(`stream ${id} is not in the result`); return s; };
const compFlow = (r, id, comp) => stream(r, id).flow_kmol_h[comp];
const sumComp = (r, ids, comp) => ids.reduce((a, id) => a + compFlow(r, id, comp), 0);
const setSolver = (req, solver) => {
  const q = clone(req), fs = q.input.flowsheet ?? q.input.project?.flowsheet;
  fs.solver = { ...(fs.solver ?? {}), ...solver };
  return q;
};

const CASES = [
  {
    name: "analytic-recycle", kind: "limiting case, recycle",
    what: "Mixer + splitter 50 % recycle: at steady state the recycle equals the feed (R = F r/(1-r) = 100 kmol/h) and the product equals the feed; both convergence methods agree.",
    request: "validation/data/replay/analytic-recycle.request.json", timeMs: 30000, recycle: true, ab: true,
    checks: [
      { label: "recycle S3 flow, kmol/h (analytic F r/(1-r))", get: r => stream(r, "S3").F_kmol_h, expected: 100, abs: 1e-5 },
      { label: "product S4 flow, kmol/h (= feed)", get: r => stream(r, "S4").F_kmol_h, expected: 100, abs: 1e-5 },
    ],
  },
  {
    name: "cavett-rosen2005", kind: "open published example, recycle, PR",
    what: "Cavett problem (Cavett 1963; Rosen, CACHE News 2005; docs/FLOWSHEET_TESTS.md): P1 propane against the independent thermo reference of the flowsheet suite (2e-5 of the feed) and against VMGSim's published value (10 %, the tolerance of the suite); direct substitution must give the same answer.",
    request: "validation/data/replay/cavett-rosen2005.request.json", timeMs: 120000, recycle: true, ab: true,
    checks: [
      { label: "P1 propane, kmol/h (thermo reference, 2e-5 of feed)", get: r => compFlow(r, "P1", "propane"), expected: CAVETT.streams_kmol_h.P1[ci("propane")], abs: 2e-5 * CAVETT_FEED },
      { label: "P1 propane, kmol/h (VMGSim APR, 10 %)", get: r => compFlow(r, "P1", "propane"), expected: CAVETT_PUB.products.P1["VMGSim APR"][ci("propane")], rel: 0.1 },
      { label: "P2 n-butane, kmol/h (VMGSim APR, 10 %)", get: r => compFlow(r, "P2", "n-butane"), expected: CAVETT_PUB.products.P2["VMGSim APR"][ci("n-butane")], rel: 0.1 },
    ],
  },
  {
    name: "refusal-strict-ranges", kind: "expected refusal",
    what: "A loop in the strict range mode must be refused for the records it uses outside their ranges (invalid_input, OUT_OF_RANGE), not reported as a convergence failure (CHEPTA-Lab request 17).",
    request: "validation/data/columns/lab-requests-main-415da41/R17-strict-loop-not-converged.request.json", timeMs: 60000,
    expect: { outcome: "invalid_input", code: "OUT_OF_RANGE" }, checks: [],
  },
  {
    name: "unit-ph-flash-pr", kind: "unit",
    what: "A heater of duty 0 on H2 + CO2 + water (Peng-Robinson, k_ij): an adiabatic P-H flash must give back the feed temperature, 306.15 K (CHEPTA-Lab's control of finding M7).",
    request: "validation/data/lab-requests-063-mhv1/mini-ph-H2-CO2-H2O-pr.request.json", timeMs: 60000,
    checks: [{ label: "outlet T, K (adiabatic: feed 306.15 K)", get: r => stream(r, "S2").T_K, expected: 306.15, abs: 0.01 }],
  },
  {
    name: "column-mhv1-bottoms-4581", kind: "column, PR + MHV1",
    what: "The methanol column of Campos et al. 2022 as Lab asked it (30 stages, 100 kPa, condenser 326.15 K, R 2, bottoms 4581 kmol/h): distillate = feed - bottoms and the condenser temperature as asked.",
    request: "validation/data/columns/lab-requests-0.6.3/col-mhv1-B4581.request.json", timeMs: 180000,
    checks: [
      { label: "distillate total, kmol/h (9412 - 4581)", get: r => stream(r, "31-MEOH").F_kmol_h + stream(r, "32").F_kmol_h, expected: 9412 - 4581, abs: 1e-3 },
      { label: "liquid distillate T, K (condenser 326.15)", get: r => stream(r, "31-MEOH").T_K, expected: 326.15, abs: 0.01 },
    ],
  },
  {
    name: "section-cavett-verify", kind: "section + --verify",
    what: "A section (AD1, FL1, FL2) cut with `chepta section` from the saved result of the Cavett plant solved to a tight loop tolerance (1e-13), then replayed with --verify: every stream and duty reproduces to 1e-8 absolute + 1e-7 relative.",
    request: "validation/data/replay/cavett-rosen2005.request.json", timeMs: 120000, section: { blocks: ["AD1", "FL1", "FL2"], plantSolver: { tolerance: 1e-13, maxIterations: 200 } },
    checks: [{ label: "differences between section and plant (count)", expected: 0, abs: 0 }],
  },
  {
    name: "plant-pr-closed-recycle", kind: "closed recycle plant, PR (+ MHV1 column)",
    what: "CHEPTA-Lab's closed CO2-to-methanol plant (Campos et al. 2022; compressors, a reactor, a rigorous column, five tear streams) on the default accelerated method; it stopped with NO_CONVERGENCE on earlier code (decisions 2026-11-26-09 and 2026-12-02-03), the kind of failure only a plant shows. The methanol in the products equals the methanol the reactors make, and the methanol product leaves the column at its condenser temperature.",
    request: "validation/data/columns/lab-requests-0.6.3/plant-vl-boilup.request.json", timeMs: 420000, recycle: true,
    checks: [
      { label: "methanol in the products / generated by the reactors", get: r => sumComp(r, ["44-PURGE", "45-PURGE", "30-WATER", "31-MEOH"], "methanol") / r.value.balance.generation_kmol_h.methanol, expected: 1, abs: 1e-4 },
      { label: "31-MEOH T, K (condenser 326.15)", get: r => stream(r, "31-MEOH").T_K, expected: 326.15, abs: 0.01 },
    ],
  },
];

// ---------- running through the command line ----------------------------------------------------------------------------
function cli(args, timeMs) {
  const t0 = process.hrtime.bigint();
  const p = spawnSync(process.execPath, [CLI, ...args], { cwd: ROOT, encoding: "utf8", timeout: timeMs + 60000, maxBuffer: 1 << 28 });
  return { code: p.status, signal: p.signal, stdout: p.stdout ?? "", stderr: p.stderr ?? "", wall_s: Number(process.hrtime.bigint() - t0) / 1e9 };
}

/** One request through `chepta request ... --summary`; returns what the replay records. */
function runRequest(dir, label, request, timeMs, c) {
  const reqFile = join(dir, `${label}.request.json`), full = join(dir, `${label}.result.json`), sumFile = join(dir, `${label}.summary.json`);
  writeFileSync(reqFile, JSON.stringify(request, null, 2) + "\n");
  const p = cli(["request", reqFile, "--summary", "--out", full, "--time-ms", String(timeMs)], timeMs);
  let summary = null, result = null;
  try { summary = JSON.parse(p.stdout); writeFileSync(sumFile, JSON.stringify(summary, null, 2) + "\n"); } catch { /* reported below */ }
  try { result = readJson(full); } catch { /* none written */ }
  const rec = { label, request_file: reqFile, result_file: result ? full : null, summary_file: summary ? sumFile : null, exit_code: p.code, wall_s: round(p.wall_s, 2) };
  if (!summary) return { ...rec, outcome: p.signal ? `killed (${p.signal})` : "no_summary", stderr: p.stderr.slice(0, 2000), checks: [], balance: null };
  const ext = result?.value?.extrapolations ?? [];
  const warnings = (summary.qualifications?.warnings?.length ?? 0) + (summary.range_warnings?.flowsheet?.length ?? 0)
    + (summary.range_warnings?.streams?.count ?? 0) + (summary.other_warnings?.length ?? 0);
  Object.assign(rec, {
    outcome: summary.outcome, error: summary.error ? { code: summary.error.code, message: summary.error.message } : null,
    engine_ms: round(summary.elapsed_ms, 1), input_hash: summary.which?.input_hash ?? null, loops: summary.loops ?? null,
    warnings_count: warnings, extrapolations_count: ext.length, extrapolations: ext.map(e => (typeof e?.message === "string" ? e.message : e)),
    engine: summary.which?.engine ?? null,
  });
  rec.balance = judgeBalance(summary, c);
  rec.checks = result && summary.outcome === "ok" ? runChecks(result, c.checks) : [];
  return rec;
}

function round(v, d) { return v == null ? null : Math.round(v * 10 ** d) / 10 ** d; }

function judgeBalance(summary, c) {
  const b = summary.balance;
  if (summary.outcome !== "ok" || !b) return null;
  const energyTol = c.energyTol_kW ?? 0.1;
  const mat = b.material_kmol_h, en = b.energy_kW, lim = b.balance_limit_kmol_h;
  const closed = Math.abs(mat) <= lim && Math.abs(en) <= energyTol;
  return { material_kmol_h: mat, energy_kW: en, limit_kmol_h: lim, energy_tol_kW: energyTol, closed };
}

function judgeCheck(label, got, expected, tol) {
  const limit = tol.rel != null ? tol.rel * Math.abs(expected) : tol.abs;
  const ok = Number.isFinite(got) && Math.abs(got - expected) <= limit;
  return { label, got, expected, tolerance: tol.rel != null ? `${round(tol.rel * 100, 6)} % relative` : `${Number(tol.abs.toPrecision(3))} absolute`, limit, ok };
}
function runChecks(result, checks) {
  return checks.map(k => { try { return judgeCheck(k.label, k.get(result), k.expected, k); } catch (e) { return { label: k.label, got: null, expected: k.expected, ok: false, error: e.message }; } });
}

/** A section case: the plant (patched) once, then `chepta section ... --verify`. */
function runSection(dir, c) {
  const base = readJson(join(ROOT, c.request));
  const plantReq = c.section.plantSolver ? setSolver(base, c.section.plantSolver) : base;
  const plant = runRequest(dir, "plant", plantReq, c.timeMs, { checks: [] });
  if (plant.outcome !== "ok") return { ...plant, label: "section", outcome: `plant ${plant.outcome}`, checks: [{ label: c.checks[0].label, got: null, expected: 0, ok: false }] };
  const args = ["section", "--request", plant.request_file, "--result", plant.result_file, ...c.section.blocks.flatMap(b => ["--block", b]), "--verify", "--out", join(dir, "section.request.json"), "--time-ms", String(c.timeMs)];
  const p = cli(args, c.timeMs);
  const diffs = /differs from the plant in (\d+) value/.exec(p.stderr);
  const verified = /verified: (\d+) stream/.exec(p.stderr);
  const n = diffs ? Number(diffs[1]) : verified ? 0 : null;
  writeFileSync(join(dir, "section.stderr.txt"), p.stderr);
  const ext = plant.extrapolations ?? [];
  return {
    label: "section", plant: { outcome: plant.outcome, wall_s: plant.wall_s, input_hash: plant.input_hash, result_file: plant.result_file },
    request_file: join(dir, "section.request.json"), exit_code: p.code, wall_s: round(plant.wall_s + p.wall_s, 2), section_wall_s: round(p.wall_s, 2),
    outcome: p.code === 0 && verified ? "verified" : p.code === 2 ? "differs" : `exit ${p.code}`,
    streams_compared: verified ? Number(verified[1]) : null, stderr: p.stderr.slice(-1500),
    warnings_count: plant.warnings_count, extrapolations_count: ext.length, extrapolations: ext, balance: plant.balance,
    engine: plant.engine, checks: n == null ? [{ label: c.checks[0].label, got: null, expected: 0, ok: false }] : [judgeCheck(c.checks[0].label, n, 0, c.checks[0])],
  };
}

function judgeRun(run, c) {
  const expect = c.section ? { outcome: "verified" } : c.expect ?? { outcome: "ok" };
  const reasons = [];
  if (run.outcome !== expect.outcome) reasons.push(`outcome ${run.outcome}, expected ${expect.outcome}`);
  if (expect.code && run.error?.code !== expect.code) reasons.push(`error code ${run.error?.code ?? "none"}, expected ${expect.code}`);
  for (const k of run.checks) if (!k.ok) reasons.push(`${k.label}: got ${k.got}, expected ${k.expected} (${k.tolerance ?? ""})${k.error ? ` ${k.error}` : ""}`);
  if (expect.outcome === "ok" && run.outcome === "ok" && run.balance && !run.balance.closed) reasons.push("balances not closed");
  return reasons;
}

function runCase(outDir, c) {
  const dir = join(outDir, c.name);
  mkdirSync(dir, { recursive: true });
  const t0 = Date.now();
  const rec = { name: c.name, kind: c.kind, what: c.what, request: c.request, time_limit_ms: c.timeMs, expected: c.section ? { outcome: "verified" } : c.expect ?? { outcome: "ok" } };
  rec.accelerated = c.section ? runSection(dir, c) : runRequest(dir, "accelerated", JSON.parse(readFileSync(join(ROOT, c.request), "utf8")), c.timeMs, c);
  rec.reasons = judgeRun(rec.accelerated, c);
  // direct substitution as the control: when the accelerated run fails, and every time for the cheap A/B cases
  if (c.recycle && (rec.reasons.length || c.ab)) {
    const orig = readJson(join(ROOT, c.request)), fsOf = orig.input.flowsheet ?? orig.input.project?.flowsheet;
    // direct substitution converges linearly: it gets at least 500 iterations (Cavett needs 221), the time limit is the same
    const control = runRequest(dir, "control-direct", setSolver(orig, { method: "direct", maxIterations: Math.max(500, fsOf.solver?.maxIterations ?? 0) }), c.timeMs, c);
    rec.control = { method: "direct substitution", ...control, reasons: judgeRun(control, c) };
    if (c.ab && !rec.reasons.length) {
      const a = rec.accelerated.checks[0]?.got, d = control.checks[0]?.got;
      if (control.outcome !== "ok") rec.reasons.push(`A/B: direct substitution gave ${control.outcome}`);
      else if (a != null && d != null && Math.abs(a - d) > 1e-4 * Math.max(1, Math.abs(a))) rec.reasons.push(`A/B: key number ${a} (accelerated) vs ${d} (direct)`);
      else rec.control.ab_agrees = true;
    }
  }
  rec.pass = rec.reasons.length === 0;
  rec.case_wall_s = round((Date.now() - t0) / 1000, 1);
  return rec;
}

// ---------- the report -----------------------------------------------------------------------------------------------
const fmt = v => (v == null ? "–" : Math.abs(v) >= 1e4 || (v !== 0 && Math.abs(v) < 1e-3) ? v.toExponential(3) : String(round(v, 4)));
function keyText(rec) {
  const k = rec.accelerated.checks[0];
  if (!k) return rec.expected.outcome !== "ok" ? `refusal ${rec.accelerated.error?.code ?? rec.accelerated.outcome}` : "–";
  return `${fmt(k.got)} vs ${fmt(k.expected)} (${k.tolerance}) ${k.ok ? "✓" : "✗"}`;
}
function controlText(rec) {
  if (!rec.control) return "–";
  const c = rec.control;
  return `direct: ${c.outcome}${c.checks?.[0] ? ` ${fmt(c.checks[0].got)}` : ""}${c.ab_agrees ? " (agrees)" : ""}, ${c.wall_s} s`;
}
function balanceText(b) { return b ? `${b.closed ? "closed" : "OPEN"} (${b.material_kmol_h.toExponential(1)} kmol/h, ${b.energy_kW.toExponential(1)} kW)` : "–"; }

function markdown(rep) {
  const L = [];
  const e = rep.engine;
  L.push(`# CHEPTA release replay`, "",
    `Engine ${e.library}, commit ${e.commit ?? "unknown"}, local changes: ${e.local_changes == null ? "unknown" : e.local_changes ? "YES" : "no"}; Node ${rep.node}; ${rep.started_utc}; total ${rep.total_s} s.`, "",
    `Result: ${rep.passed}/${rep.cases.length} cases passed.`, "",
    "| Case | Outcome | Time (s) | Key number vs expected | Balances | Warnings | Extrapolations | Control | Result |",
    "|---|---|---|---|---|---|---|---|---|");
  for (const r of rep.cases) {
    const a = r.accelerated;
    L.push(`| ${r.name} | ${a.outcome} | ${a.wall_s} | ${keyText(r)} | ${balanceText(a.balance)} | ${a.warnings_count ?? "–"} | ${a.extrapolations_count ?? "–"} | ${controlText(r)} | ${r.pass ? "pass" : "**FAIL**"} |`);
  }
  const fails = rep.cases.filter(r => !r.pass);
  if (fails.length) { L.push("", "## Failures", ""); for (const r of fails) for (const why of r.reasons) L.push(`- **${r.name}**: ${why}${r.control ? ` (control, direct substitution: ${r.control.outcome})` : ""}`); }
  if (rep.compare) {
    L.push("", `## Compared with ${rep.compare.with} (commit ${rep.compare.earlier_commit ?? "unknown"})`, "");
    if (!rep.compare.differences.length) L.push("No differences in outcome, key numbers, balances, warning and extrapolation counts; no case more than 1.5 times slower.");
    for (const d of rep.compare.differences) L.push(`- **${d.case}**: ${d.what}`);
  }
  L.push("", "What each case checks:", "");
  for (const r of rep.cases) L.push(`- **${r.name}** (${r.kind}; ${r.request}): ${r.what}`);
  return L.join("\n") + "\n";
}

function compareWith(rep, ref) {
  const earlier = statSync(ref).isDirectory() ? join(ref, "replay.json") : ref;
  const old = readJson(earlier), diffs = [];
  const byName = Object.fromEntries(old.cases.map(c => [c.name, c]));
  for (const r of rep.cases) {
    const o = byName[r.name];
    if (!o) { diffs.push({ case: r.name, what: "new case, not in the earlier replay" }); continue; }
    const a = r.accelerated, b = o.accelerated;
    if (o.pass !== r.pass) diffs.push({ case: r.name, what: `${o.pass ? "passed" : "failed"} before, ${r.pass ? "passes" : "fails"} now` });
    if (a.outcome !== b.outcome) diffs.push({ case: r.name, what: `outcome ${b.outcome} -> ${a.outcome}` });
    (a.checks ?? []).forEach((k, i) => {
      const ok = b.checks?.[i]?.got;
      if (ok != null && k.got != null && Math.abs(k.got - ok) > 1e-6 * Math.max(1, Math.abs(ok))) diffs.push({ case: r.name, what: `key number "${k.label}": ${fmt(ok)} -> ${fmt(k.got)}` });
    });
    if ((o.accelerated.balance?.closed ?? null) !== (a.balance?.closed ?? null)) diffs.push({ case: r.name, what: `balances closed ${b.balance?.closed ?? "n/a"} -> ${a.balance?.closed ?? "n/a"}` });
    if (a.warnings_count !== b.warnings_count) diffs.push({ case: r.name, what: `warnings ${b.warnings_count} -> ${a.warnings_count}` });
    if (a.extrapolations_count !== b.extrapolations_count) diffs.push({ case: r.name, what: `extrapolations ${b.extrapolations_count} -> ${a.extrapolations_count}` });
    if (a.input_hash && b.input_hash && a.input_hash !== b.input_hash) diffs.push({ case: r.name, what: `input hash ${b.input_hash} -> ${a.input_hash} (the request changed)` });
    if (a.wall_s > 1.5 * b.wall_s && a.wall_s - b.wall_s > 5) diffs.push({ case: r.name, what: `slower: ${b.wall_s} s -> ${a.wall_s} s` });
    if ((o.control?.outcome ?? null) !== (r.control?.outcome ?? null)) diffs.push({ case: r.name, what: `control (direct substitution) ${o.control?.outcome ?? "not run"} -> ${r.control?.outcome ?? "not run"}` });
  }
  for (const o of old.cases) if (!rep.cases.some(r => r.name === o.name)) diffs.push({ case: o.name, what: "in the earlier replay, not in this one (or not selected)" });
  return { with: earlier, earlier_commit: old.engine?.commit ?? null, earlier_local_changes: old.engine?.local_changes ?? null, differences: diffs };
}

function engineInfo() {
  const git = a => execFileSync("git", a, { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  let commit = null, dirty = null;
  try { commit = git(["rev-parse", "HEAD"]); dirty = git(["status", "--porcelain", "--untracked-files=no"]) !== ""; } catch { /* not a clone */ }
  return { library: pkg.version, commit, local_changes: dirty };
}

// ---------- main -------------------------------------------------------------------------------------------------------
let args;
try {
  ({ values: args } = parseArgs({ options: { out: { type: "string" }, only: { type: "string" }, compare: { type: "string" }, list: { type: "boolean", default: false }, help: { type: "boolean", short: "h" } }, allowPositionals: false }));
} catch (e) { process.stderr.write(`replay: ${e.message}\n`); process.exit(1); }
if (args.help) { process.stdout.write("npm run replay -- [--out DIR] [--only NAME[,NAME]] [--compare DIR] [--list]\n"); process.exit(0); }
if (args.list) { for (const c of CASES) process.stdout.write(`${c.name}\t${c.kind}\n`); process.exit(0); }
const only = args.only ? args.only.split(",").map(s => s.trim()).filter(Boolean) : null;
if (only) for (const n of only) if (!CASES.some(c => c.name === n)) { process.stderr.write(`replay: unknown case "${n}" (--list shows the names)\n`); process.exit(1); }
if (args.compare && !existsSync(args.compare)) { process.stderr.write(`replay: --compare ${args.compare} does not exist\n`); process.exit(1); }

const started = new Date();
const stamp = started.toISOString().replace(/[:]/g, "").replace(/\..+$/, "");
const outDir = resolve(args.out ?? join(ROOT, "replay", stamp));
mkdirSync(outDir, { recursive: true });
const engine = engineInfo();
process.stderr.write(`replay: ${CASES.filter(c => !only || only.includes(c.name)).length} case(s) into ${outDir}\n`);

const t0 = Date.now(), results = [];
for (const c of CASES) {
  if (only && !only.includes(c.name)) continue;
  process.stderr.write(`replay: ${c.name} ...\n`);
  const r = runCase(outDir, c);
  process.stderr.write(`replay: ${c.name}: ${r.pass ? "pass" : "FAIL"} (${r.case_wall_s} s)\n`);
  results.push(r);
}
const rep = {
  chepta_replay: 1, started_utc: started.toISOString(), total_s: round((Date.now() - t0) / 1000, 1), engine, node: process.version,
  command: `npm run replay${only ? ` -- --only ${only.join(",")}` : ""}`, out_dir: outDir,
  cases: results, passed: results.filter(r => r.pass).length,
};
if (args.compare) rep.compare = compareWith(rep, resolve(args.compare));
writeFileSync(join(outDir, "replay.json"), JSON.stringify(rep, null, 2) + "\n");
const md = markdown(rep);
writeFileSync(join(outDir, "replay.md"), md);
process.stdout.write(md);
process.exit(rep.passed === results.length ? 0 : 1);

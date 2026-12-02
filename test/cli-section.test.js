// `chepta section` (release 0.6.4; decision 2026-12-01-02; src/api/section.js; docs/models/tools.md, "A section of a
// plant"): a section of a solved plant as a request of its own, its boundary feeds at the saved state (T-P or P-H) or
// at a cited one, and the replay check. Checked here: a section that keeps the recycle loop and one that cuts it (the
// tear flag kept only on a remaining cycle), a result whose input hash does not match, a design specification refused,
// P-H boundaries (from the result and cited), an energy stream from a block outside made an energy feed, --verify
// passing on a real section and failing (exit 2) on a changed result, and a stream without phases compared.
// The commit of the run summary (the Lab report of 2026-12-01): read in CHEPTA's own folder, never in the caller's.
// Methods (docs/METHOD_SELECTION.md, rule 1 and the polar-liquid rule): ethanol + water near 1 atm, polar liquids at
// low pressure: NRTL with an ideal-gas vapour, as in examples/flowsheet-recycle.chepta.json. The design-spec example
// (ethyl acetate) is used only for its refusal, before any calculation.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync, execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdtempSync, cpSync, mkdirSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { run } from "../src/api/dispatcher.js";
import { buildSection, compareSection } from "../src/api/section.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const CLI = join(ROOT, "bin", "chepta.mjs");
const dir = mkdtempSync(join(tmpdir(), "chepta-section-"));
const file = (name, obj) => { const f = join(dir, name); writeFileSync(f, JSON.stringify(obj)); return f; };
const cli = (args, { cwd = ROOT, cmd = CLI } = {}) => {
  const p = spawnSync(process.execPath, [cmd, ...args], { cwd, encoding: "utf8", timeout: 120000 });
  return { code: p.status, out: p.stdout, err: p.stderr };
};

// the recycle example with its recycle stream S5 marked as the tear: F1 → M1 → V1 → (vapour) P1; (liquid) SP1 → S5 back
// to M1, S6 to P2
const project = JSON.parse(readFileSync(join(ROOT, "examples", "flowsheet-recycle.chepta.json"), "utf8"));
project.flowsheet.streams.find(s => s.id === "S5").tear = true;
const request = { capability: "solve_flowsheet", input: { project } };
const plant = run(request);
const requestFile = file("plant.request.json", request), resultFile = file("plant.result.json", plant);
const sectionOf = (blocks, opts = {}) => buildSection(request, { blocks, result: plant, ...opts });
const close = (a, b) => Math.abs(a - b) <= 1e-8 + 1e-7 * Math.max(Math.abs(a), Math.abs(b));

test("the plant solves (the reference the sections are compared with)", () => {
  assert.equal(plant.outcome, "ok", plant.error?.message);
  assert.ok(plant.value.streams.S5.F_kmol_h > 0);
});

test("a section that keeps the loop: the tear stays, S1 becomes a boundary feed at its saved T-P, and it reproduces the plant", () => {
  const { request: sec, cuts } = sectionOf(["M1", "V1", "SP1"]);
  const fs = sec.input.flowsheet;
  assert.deepEqual(fs.blocks.map(b => b.id).sort(), ["BoundaryFeed1", "BoundaryProduct1", "BoundaryProduct2", "M1", "SP1", "V1"]);
  assert.equal(fs.streams.find(s => s.id === "S5").tear, true);
  assert.deepEqual(cuts.tears_removed, []);
  const feed = fs.blocks.find(b => b.id === "BoundaryFeed1");
  assert.equal(fs.streams.find(s => s.id === "S1").from, "BoundaryFeed1.out");
  assert.equal(feed.spec.T_K, plant.value.streams.S1.T_K);
  assert.deepEqual(feed.spec.flow_kmol_h, plant.value.streams.S1.flow_kmol_h);
  assert.deepEqual(cuts.products.map(p => p.stream).sort(), ["S3", "S6"]);
  const replay = run(sec);
  assert.equal(replay.outcome, "ok", replay.error?.message);
  const cmp = compareSection(plant, replay, { request: sec, blocks: ["M1", "V1", "SP1"] });
  assert.deepEqual(cmp.differences, []);
  assert.equal(cmp.streams_compared, 6);
});

test("a section that cuts the loop: the recycle S5 ends in a product and loses its tear flag; the loop's state is fed in", () => {
  const { request: sec, cuts } = sectionOf(["V1", "SP1"]);
  const fs = sec.input.flowsheet;
  const s5 = fs.streams.find(s => s.id === "S5");
  assert.match(s5.to, /^BoundaryProduct\d+\.in$/);
  assert.equal(s5.tear, undefined);
  assert.deepEqual(cuts.tears_removed, ["S5"]);
  assert.ok(!fs.streams.some(s => s.tear));
  // S2 (M1 → V1) carries the converged recycle, so V1 sees the plant's feed
  assert.equal(fs.blocks.find(b => b.id === cuts.feeds[0].block).spec.T_K, plant.value.streams.S2.T_K);
  const replay = run(sec);
  assert.deepEqual(compareSection(plant, replay, { request: sec, blocks: ["V1", "SP1"] }).differences, []);
});

test("a tear flag on a stream left without a cycle is removed; the cited boundaries are used as given", () => {
  // the tear on S2 (M1 → V1) instead: in the section M1 + V1 the loop is open, so S2's flag goes
  const p2 = structuredClone(project);
  for (const s of p2.flowsheet.streams) { delete s.tear; if (s.id === "S2") { s.tear = true; s.guess = { T_K: 330 }; } }
  const spec = { flow_kmol_h: { ethanol: 7, water: 79 }, T_K: 360, P_kPa: 101.325 };
  const b = { material: { S1: { source: "a cited table", spec: { flow_kmol_h: { ethanol: 30, water: 70 }, T_K: 298.15, P_kPa: 101.325 } }, S5: { source: "a cited table", spec } } };
  const { request: sec, cuts } = buildSection({ capability: "solve_flowsheet", input: { project: p2 } }, { blocks: ["M1", "V1"], boundaries: b });
  const s2 = sec.input.flowsheet.streams.find(s => s.id === "S2");
  assert.equal(s2.tear, undefined);
  assert.equal(s2.guess, undefined);
  assert.deepEqual(cuts.tears_removed, ["S2"]);
  assert.deepEqual(sec.input.flowsheet.blocks.find(x => x.id === cuts.feeds.find(f => f.stream === "S5").block).spec, spec);
  assert.ok(cuts.feeds.every(f => f.source === "a cited table" && f.state === "cited"));
  // a cut inlet without a cited state, or without its source, is refused
  assert.throws(() => buildSection({ capability: "solve_flowsheet", input: { project: p2 } }, { blocks: ["M1", "V1"], boundaries: { material: { S1: b.material.S1 } } }), /stream S5 is cut on its way into the section; give material\.S5 with a source/);
  assert.throws(() => buildSection({ capability: "solve_flowsheet", input: { project: p2 } }, { blocks: ["M1", "V1"], boundaries: { material: { ...b.material, S1: { spec } } } }), /material\.S1 with a source/);
});

test("a saved result of another request is refused: its input hash does not match", () => {
  const changed = structuredClone(request);
  changed.input.project.flowsheet.blocks.find(b => b.id === "V1").spec.T_K = 361;
  assert.throws(() => buildSection(changed, { blocks: ["V1"], result: plant }), e => e.code === "BAD_INPUT" && /input hash is [0-9a-f]{16}, the request's is [0-9a-f]{16}/.test(e.message));
  const r = cli(["section", "--request", file("changed.json", changed), "--result", resultFile, "--block", "V1"]);
  assert.equal(r.code, 2);
  assert.match(r.err, /not the result of this request/);
  assert.equal(r.out, "");
  // nor is a failed result
  assert.throws(() => buildSection(request, { blocks: ["V1"], result: { ...plant, outcome: "not_converged" } }), /not a successful solve_flowsheet result/);
});

test("design specifications and sensitivity tables are refused, with what to do instead", () => {
  const ds = JSON.parse(readFileSync(join(ROOT, "examples", "design-spec-ethyl-acetate.chepta.json"), "utf8"));
  const id = ds.flowsheet.blocks[0].id;
  assert.throws(() => buildSection(ds, { blocks: [id], boundaries: {} }), /design specifications .*fixed at its converged value/);
  const r = cli(["section", "--request", join(ROOT, "examples", "design-spec-ethyl-acetate.chepta.json"), "--boundaries", file("empty.json", {}), "--block", id]);
  assert.equal(r.code, 2);
  assert.match(r.err, /design specifications/);
  const sens = { capability: "solve_flowsheet", input: { flowsheet: { ...project.flowsheet, sensitivity: [{ vary: "V1.T_K" }] } } };
  assert.throws(() => buildSection(sens, { blocks: ["V1"], boundaries: {} }), /sensitivity table/);
});

test("P-H boundaries: a feed given by P and H_kW (no heater, since 0.6.4); from the result and cited", () => {
  const { request: sec, cuts } = sectionOf(["V1", "SP1"], { state: "PH" });
  const f = cuts.feeds[0];
  assert.equal(f.state, "PH");
  assert.ok(!("heater" in f), "no heater: the feed takes the enthalpy");
  assert.ok(!sec.input.flowsheet.blocks.some(b => b.type === "heater" && /^BoundaryHeater/.test(b.id)));
  const feed = sec.input.flowsheet.blocks.find(b => b.id === f.block);
  assert.equal(feed.type, "feed");
  assert.deepEqual(Object.keys(feed.spec).sort(), ["H_kW", "P_kPa", "flow_kmol_h"]);
  assert.equal(feed.spec.P_kPa, plant.value.streams.S2.P_kPa);
  assert.equal(feed.spec.H_kW, plant.value.streams.S2.H_kW);
  assert.equal(sec.input.flowsheet.streams.find(s => s.id === "S2").from, `${f.block}.out`);
  const replay = run(sec);
  assert.equal(replay.outcome, "ok", replay.error?.message);
  assert.ok(close(replay.value.streams.S2.H_kW, plant.value.streams.S2.H_kW));
  assert.deepEqual(compareSection(plant, replay, { request: sec, blocks: ["V1", "SP1"] }).differences, []);
  // cited: the plant's pressure and enthalpy of S2
  const s2 = plant.value.streams.S2;
  const b = { material: { S2: { source: "a cited table", spec: { flow_kmol_h: s2.flow_kmol_h, P_kPa: s2.P_kPa, H_kW: s2.H_kW } } } };
  const cited = buildSection(request, { blocks: ["V1"], boundaries: b, state: "PH" });
  const r2 = run(cited.request);
  assert.equal(r2.outcome, "ok", r2.error?.message);
  assert.ok(close(r2.value.streams.S2.H_kW, s2.H_kW));
  assert.ok(Math.abs(r2.value.streams.S2.T_K - s2.T_K) < 1e-6);
  // a cited temperature with the enthalpy is one specification too many: the feed refuses it
  b.material.S2.spec.T_K = 300;
  const over = run(buildSection(request, { blocks: ["V1"], boundaries: b }).request);
  assert.notEqual(over.outcome, "ok");
  assert.match(JSON.stringify(over), /T_K cannot go with H_kW/);
});

test("an energy stream from a block outside becomes an energy feed of the duty it carried; heat sent outside is dropped", () => {
  // E1 cools F1's stream to 320 K and its heat Q1 goes into E2, which heats F2's stream (as in test/energy-streams.test.js)
  const feed = (id, T_K, flow) => ({ id, type: "feed", spec: { flow_kmol_h: flow, T_K, P_kPa: 101.325 } });
  const fs = { components: ["water", "ethanol"], thermo: { model: "NRTL", vapour: "ideal" },
    blocks: [feed("F1", 360, { water: 60, ethanol: 40 }), { id: "E1", type: "heater", spec: { T_K: 320 } }, { id: "P1", type: "product" },
      feed("F2", 290, { water: 80, ethanol: 20 }), { id: "E2", type: "heater", spec: {} }, { id: "P2", type: "product" }],
    streams: [{ id: "S1", from: "F1.out", to: "E1.in" }, { id: "S2", from: "E1.out", to: "P1.in" },
      { id: "S3", from: "F2.out", to: "E2.in" }, { id: "S4", from: "E2.out", to: "P2.in" }],
    energyStreams: [{ id: "Q1", from: "E1", to: "E2" }] };
  const req = { capability: "solve_flowsheet", input: { flowsheet: fs } };
  const full = run(req);
  assert.equal(full.outcome, "ok", full.error?.message);
  const { request: sec, cuts } = buildSection(req, { blocks: ["E2"], result: full });
  assert.deepEqual(sec.input.flowsheet.energyStreams, [{ id: "Q1", to: "E2", duty_kW: full.value.energy.Q1.duty_kW }]);
  assert.equal(cuts.energy[0].energy, "Q1");
  const replay = run(sec);
  assert.equal(replay.outcome, "ok", replay.error?.message);
  assert.deepEqual(compareSection(full, replay, { request: sec, blocks: ["E2"] }).differences, []);
  // the other side: E1 alone keeps its own duty (reported as Q-E1), Q1 is dropped
  const other = buildSection(req, { blocks: ["E1"], result: full });
  assert.equal(other.request.input.flowsheet.energyStreams, undefined);
  assert.equal(other.cuts.energy[0].dropped, true);
  const r1 = run(other.request);
  assert.deepEqual(compareSection(full, r1, { request: other.request, blocks: ["E1"] }).differences, []);
});

test("--verify replays a real section and passes; a changed saved stream makes it fail with exit 2", () => {
  const out = join(dir, "section.json");
  const ok = cli(["section", "--request", requestFile, "--result", resultFile, "--block", "V1", "--block", "SP1", "--verify", "--out", out]);
  assert.equal(ok.code, 0, ok.err);
  assert.match(ok.err, /verified: 5 stream\(s\)/);
  assert.equal(ok.out, "");
  const sec = JSON.parse(readFileSync(out, "utf8"));
  assert.equal(sec.capability, "solve_flowsheet");
  // the section's request on stdout without --out, and it runs as an ordinary request
  const printed = cli(["section", "--request", requestFile, "--result", resultFile, "--block", "V1", "--block", "SP1"]);
  assert.equal(printed.code, 0, printed.err);
  assert.deepEqual(JSON.parse(printed.out), sec);
  // the same hash, a different number: the plant's vapour product off by 0.01 K
  const tampered = structuredClone(plant);
  tampered.value.streams.S3.T_K += 0.01;
  const bad = cli(["section", "--request", requestFile, "--result", file("tampered.json", tampered), "--block", "V1", "--block", "SP1", "--verify", "--out", join(dir, "s2.json")]);
  assert.equal(bad.code, 2, bad.err);
  assert.match(bad.err, /differs from the plant in 1 value.*\n\s+streams\.S3\.T_K: plant /);
  // the arguments
  assert.equal(cli(["section", "--request", requestFile, "--block", "V1"]).code, 1);
  assert.equal(cli(["section", "--request", requestFile, "--result", resultFile]).code, 1);
  assert.equal(cli(["section", "--request", requestFile, "--boundaries", file("b.json", {}), "--block", "V1", "--verify"]).code, 1);
  assert.equal(cli(["section", "--request", requestFile, "--result", resultFile, "--block", "V1", "--state", "HS"]).code, 1);
  const unknown = cli(["section", "--request", requestFile, "--result", resultFile, "--block", "X9"]);
  assert.equal(unknown.code, 2);
  assert.match(unknown.err, /No block X9 in the flowsheet/);
});

test("a stream without phases is compared without a crash; a missing phase list on one side is a difference", () => {
  const sec = { input: { flowsheet: { streams: [{ id: "S1" }] } } };
  const s = { T_K: 300, P_kPa: 100, H_kW: -5, VF: 0, flow_kmol_h: { water: 1 } };
  const res = st => ({ value: { streams: { S1: st }, blocks: {} } });
  assert.deepEqual(compareSection(res(s), res({ ...s }), { request: sec, blocks: [] }).differences, []);
  const d = compareSection(res(s), res({ ...s, phases: [{ type: "liquid", fraction: 1, composition: [1] }] }), { request: sec, blocks: [] }).differences;
  assert.deepEqual(d, [{ at: "streams.S1.phases", original: null, replay: 1 }]);
});

test("the run summary's commit is CHEPTA's own, read in CHEPTA's folder, not the caller's; null for a copy inside another clone", () => {
  const git = (cwd, a) => execFileSync("git", a, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  const gitInit = d => { git(d, ["init", "-q"]); git(d, ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-q", "--allow-empty", "-m", "other"]); return git(d, ["rev-parse", "HEAD"]); };
  // the caller: another project, a git clone with its own commit
  const caller = mkdtempSync(join(tmpdir(), "chepta-caller-"));
  const callerCommit = gitInit(caller);
  let own = null;
  try { if (realpathSync(git(ROOT, ["rev-parse", "--show-toplevel"])) === realpathSync(ROOT)) own = git(ROOT, ["rev-parse", "HEAD"]); } catch { /* not a clone */ }
  const req = file("caps.json", { capability: "capabilities", input: {} });
  const summary = (cmd, cwd) => {
    const r = cli(["request", req, "--summary", "--out", join(dir, `caps-${Math.random()}.json`)], { cwd, cmd });
    assert.equal(r.code, 0, r.err);
    return JSON.parse(r.out).which.engine;
  };
  const e = summary(CLI, caller);
  assert.equal(e.commit, own, "CHEPTA's commit (null when this checkout is not a clone)");
  assert.notEqual(e.commit, callerCommit);
  if (own === null) assert.equal(e.local_changes, null);
  // a copy of CHEPTA inside the caller's clone (vendored, not a clone of its own): no commit, not the caller's
  const vendored = join(caller, "vendor", "chepta");
  mkdirSync(vendored, { recursive: true });
  for (const d of ["bin", "src"]) cpSync(join(ROOT, d), join(vendored, d), { recursive: true });
  cpSync(join(ROOT, "package.json"), join(vendored, "package.json"));
  const v = summary(join(vendored, "bin", "chepta.mjs"), caller);
  assert.equal(v.commit, null);
  assert.equal(v.local_changes, null);
});

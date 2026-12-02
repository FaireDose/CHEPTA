// validation/python/fit_job.py (release 0.6.4; decision 2026-12-01-02; docs/DATA_RULES.md, section 13): its listing
// mode on a pair CHEPTA has (ethanol + water, NRTL), without the network and without fitting; the sets and the
// ThermoML index hits are read here independently from src/data/binaries.json and validation/data/vle/. Its help and
// listing say that a run is an experiment, not a data change, and the fitter's flags it uses are the ones
// fit_parameters.py reads. Skipped where python3 is not installed; the fit definitions need numpy and scipy, and
// without them the listing says so (both cases are checked).
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SCRIPT = join(ROOT, "validation", "python", "fit_job.py");
const hasPython = spawnSync("python3", ["--version"]).status === 0;
const job = args => spawnSync("python3", [SCRIPT, ...args], { cwd: ROOT, encoding: "utf8", timeout: 120000 });
const json = f => JSON.parse(readFileSync(join(ROOT, f), "utf8"));

test("the fitter flags fit_job.py passes are the ones fit_parameters.py reads", () => {
  const src = readFileSync(SCRIPT, "utf8");
  const flags = [...src.match(/FITTER_FLAGS = \(([^)]*)\)/)[1].matchAll(/"(--[a-z-]+)"/g)].map(m => m[1]);
  assert.deepEqual(flags.sort(), ["--models", "--only", "--write"]);
  const fitter = readFileSync(join(ROOT, "validation", "python", "fit_parameters.py"), "utf8");
  const main = fitter.slice(fitter.lastIndexOf('if __name__ == "__main__":'));
  for (const f of flags) assert.ok(main.includes(`"${f}"`), `fit_parameters.py reads ${f}`);
  // the call itself: one model, the pair, written in the clone
  assert.match(src, /"validation\/python\/fit_parameters\.py", "--models", a\.model, "--only", key, "--write"\]/);
});

test("fit_job.py lists a pair's sets, index hits and fit definitions, and says a run is an experiment", { skip: !hasPython && "python3 is not installed" }, () => {
  const help = job(["--help"]);
  assert.equal(help.status, 0, help.stderr);
  assert.match(help.stdout.replace(/\s+/g, " "), /THIS IS AN EXPERIMENT, NOT A DATA CHANGE.*other scripts of DATA_RULES section 9/);
  assert.match(help.stdout, /--replay-time-ms/);

  const r = job(["--pair", "ethanol", "water", "--model", "NRTL", "--temperature-k", "350", "--pressure-kpa", "101.325"]);
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.match(out.note, /nothing was fitted.*an experiment, not a data change/);
  assert.deepEqual(out.pair, ["ethanol", "water"]);
  // the sets, as binaries.json has them
  const sets = json("src/data/binaries.json").pairs.filter(p => p.model === "NRTL" && new Set([p.i, p.j, "ethanol", "water"]).size === 2);
  assert.ok(sets.length > 0);
  assert.deepEqual(out.installed_sets.map(s => s.set), sets.map(s => s.set));
  for (const s of out.installed_sets) {
    const rec = sets.find(x => x.set === s.set);
    assert.equal(s.T_in_recorded_range, rec.T_range_K ? rec.T_range_K[0] <= 350 && 350 <= rec.T_range_K[1] : null);
  }
  // the DOIs of both ThermoML indexes
  const dois = new Set();
  for (const f of ["index.json", "archive_index.json"]) {
    const p = join("validation", "data", "vle", f);
    if (!existsSync(join(ROOT, p))) continue;
    for (const [k, refs] of Object.entries(json(p).pairs)) if (k.split("+").sort().join("+") === "ethanol+water") for (const x of refs) dois.add(x.doi);
  }
  assert.deepEqual(out.indexed_dois, [...dois].sort());
  // the fit definitions: from the fitter where numpy and scipy are installed, else a note that says why not
  if (out.fit_definitions === null) {
    assert.match(out.fit_definitions_note, /requirements\.txt/);
    assert.equal(out.available_fit, null);
  } else {
    assert.ok(out.fit_definitions.length > 0);
    assert.ok(out.fit_definitions.some(d => d.models.includes("NRTL") && d.training_files.length > 0));
    assert.equal(out.available_fit, true);
  }
});

test("fit_job.py refuses a component CHEPTA does not have, and the run options without --run", { skip: !hasPython && "python3 is not installed" }, () => {
  const r = job(["--pair", "ethanol", "no-such-component", "--model", "NRTL"]);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /no-such-component not in CHEPTA: propose to add it/);
  const s = job(["--pair", "ethanol", "water", "--model", "NRTL", "--request", "x.json"]);
  assert.equal(s.status, 2);
  assert.match(s.stderr, /--request and --prepare-data need --run/);
});

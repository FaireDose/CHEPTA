// The energy balance of a whole flowsheet (version 0.7.1): a recycle at its boiling point keeps its phase, and an answer whose energy does not close says so.
import { test } from "node:test";
import assert from "node:assert/strict";
import { system, solveFlowsheet } from "../src/index.js";
import { energyWarning } from "../src/flowsheet/flowsheet.js";

test("a boiling recycle (a returned distillate) keeps its heat of evaporation with every solver", () => {
  // before 0.7.1 the default solver gave a reboiler of 8,493 kW and an energy balance off by 909 kW, without a word
  const run = method => solveFlowsheet(system({ components: ["1-butanol", "water"], model: "NRTL" }), { solver: { method },
    blocks: [{ id: "F", type: "feed", spec: { flow_kmol_h: { "1-butanol": 180, water: 180 }, T_K: 350, P_kPa: 101.325 } }, { id: "M", type: "mixer" },
      { id: "C", type: "column", spec: { mode: "rigorous", stages: 6, feed_stage: 3, phases: "VLL", reflux_ratio: 2, bottoms_kmol_h: 180 } },
      { id: "X", type: "splitter", spec: { fractions: [0.3, "rest"] } }, { id: "A", type: "product" }, { id: "B", type: "product" }],
    streams: [{ id: "S1", from: "F.out", to: "M.in" }, { id: "S2", from: "M.out", to: "C.in" }, { id: "S3", from: "C.distillate", to: "X.in" },
      { id: "S4", from: "X.out", to: "M.in", tear: true }, { id: "S5", from: "X.out", to: "A.in" }, { id: "S6", from: "C.bottoms", to: "B.in" }] });
  const direct = run("direct");
  for (const method of ["broyden", "wegstein"]) {
    const r = run(method);
    assert.ok(Math.abs(r.balance.energy_kW) < 0.1, `${method}: ${r.balance.energy_kW} kW`);
    assert.ok(Math.abs(r.blocks.C.state.reboiler_kW - direct.blocks.C.state.reboiler_kW) < 0.5, `${method}: ${r.blocks.C.state.reboiler_kW} against ${direct.blocks.C.state.reboiler_kW} kW`);
    assert.equal(r.balance.warnings, undefined);
  }
});

test("an energy balance that does not close is a warning, with the kW and the limit", () => {
  const ends = { feeds: [{ H_kW: 1000 }], products: [{ H_kW: 2000 }], duties: [9000, -7000] };   // sum of the sizes 19,000 kW, limit 19 kW
  assert.equal(energyWarning({ ...ends, gap: 18 }), null);
  const w = energyWarning({ ...ends, gap: -909 });
  assert.equal(w.code, "ENERGY_BALANCE"); assert.equal(w.energy_kW, -909); assert.ok(Math.abs(w.limit_kW - 19) < 1e-9);
  assert.match(w.message, /does not close: 909 kW missing/);
  assert.equal(energyWarning({ ...ends, gap: 100, tolerance: 0.01 }), null, "a looser balance tolerance counts here too");
  assert.equal(energyWarning({ ...ends, products: [{ H_kW: null }], gap: 500 }), null, "without an enthalpy nothing can be said");
  assert.equal(energyWarning({ ...ends, products: [], gap: 500 }), null);
});

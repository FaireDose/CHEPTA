// Finding T3-3 (CHEPTA-Lab; decision docs/decisions/2026-12-09-11-shortcut-pressure-drop.md): the shortcut column with
// a pressure drop, as a top pressure P_kPa with dP_kPa or P_bottom_kPa. Against the independent reference
// validation/python/reference_shortcut_pressure.py (fixture validation/fixtures/shortcut-pressure-drop.json): the
// distillate at the top pressure, the bottoms at the bottom pressure (its bubble point read off the vapour-pressure
// curves), the relative volatilities of Fenske and Underwood at the feed's pressure held within the column's range.
//
// The method: benzene + toluene is nonpolar below a reduced temperature of 0.75, where docs/METHOD_SELECTION.md rule 6
// gives Peng-Robinson; the reference cases use the ideal solution (Raoult's law) on purpose, since the reference
// evaluates the same vapour-pressure records, and for this pair the bubble points of Raoult's law and Peng-Robinson
// are within 0.45 K (METHOD_SELECTION, rule 6, heuristic 8). The last solve below runs on Peng-Robinson, as the rule says.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { run } from "../src/api/dispatcher.js";

const fixture = JSON.parse(readFileSync(new URL("../validation/fixtures/shortcut-pressure-drop.json", import.meta.url)));
const BASE = { components: fixture.components, thermo: { model: "ideal" },
  column: { light_key: "benzene", heavy_key: "toluene", ...fixture.column } };
const solve = (column, feedP = 101.325, extra = {}) => run({ capability: "solve_column", input: { ...BASE, ...extra,
  feed: { flow_kmol_h: fixture.feed_kmol_h, P_kPa: feedP, VF: 0 }, column: { ...BASE.column, ...column } } });
const ok = r => { assert.equal(r.outcome, "ok", r.error?.message); return r.value; };
// the bubble points are solved to rounding on both sides; 1e-7 relative covers the two root finders
const close = (u, v, what, rel = 1e-7) => assert.ok(Math.abs(u - v) <= rel * Math.max(1, Math.abs(v)), `${what}: ${u} vs ${v}`);

test("shortcut, no pressure drop: dP_kPa 0 and P_bottom_kPa = P_kPa give the result without them, to every digit", () => {
  const plain = ok(solve({ P_kPa: 101.325 }));
  for (const extra of [{ dP_kPa: 0 }, { P_bottom_kPa: 101.325 }]) {
    const v = ok(solve({ P_kPa: 101.325, ...extra }));
    assert.deepEqual(v.distillate, plain.distillate);
    assert.deepEqual(v.bottoms, plain.bottoms);
    assert.deepEqual(v.column, plain.column);
  }
  // and without P_kPa (the top at the feed's pressure)
  assert.deepEqual(ok(solve({ dP_kPa: 0 })).column, ok(solve({})).column);
  assert.equal(plain.column.P_bottom_kPa, 101.325);
  assert.equal(plain.column.dP_kPa, 0);
});

for (const ref of fixture.cases) {
  test(`shortcut with a pressure profile (${ref.id}): as reference_shortcut_pressure.py`, () => {
    const column = ref.P_bottom_kPa > ref.P_top_kPa ? { P_kPa: ref.P_top_kPa, dP_kPa: ref.P_bottom_kPa - ref.P_top_kPa } : { P_kPa: ref.P_top_kPa };
    const c = ok(solve(column, ref.feed_P_kPa)).column;
    close(c.P_top_kPa, ref.P_top_kPa, "P_top"); close(c.P_bottom_kPa, ref.P_bottom_kPa, "P_bottom"); close(c.P_feed_kPa, ref.P_feed_kPa, "P_feed");
    close(c.T_distillate_K, ref.T_distillate_K, "T of the distillate");
    close(c.T_bottoms_K, ref.T_bottoms_K, "T of the bottoms");
    for (const k of ["N_min", "R_min", "R", "N"]) close(c[k], ref[k], k);
    close(c.alpha.benzene, ref.alpha.benzene, "alpha of benzene");
    // the profile carries the pressures
    assert.deepEqual(c.profile.map(s => s.P_kPa), [ref.P_top_kPa, ref.P_feed_kPa, ref.P_bottom_kPa]);
  });
}

test("shortcut, 30 kPa drop: the bottoms are hotter by the rise of the vapour-pressure curve, the reboiler duty higher, the top unchanged", () => {
  const ref0 = fixture.cases.find(c => c.id === "no-drop"), ref = fixture.cases.find(c => c.id === "drop-30");
  const a = ok(solve({ P_kPa: 101.325 })), b = ok(solve({ P_kPa: 101.325, P_bottom_kPa: 131.325 }));
  // the rise read off the curves (reference): the bubble point of the same bottoms at 131.325 and at 101.325 kPa
  close(b.column.T_bottoms_K - a.column.T_bottoms_K, ref.bottoms_rise_K, "the bottoms' temperature rise", 1e-6);
  close(a.column.T_bottoms_K, ref0.T_bottoms_K, "T of the bottoms without the drop");
  assert.ok(ref.bottoms_rise_K > 5, `rise ${ref.bottoms_rise_K} K`);
  // the top, the stages and the condenser do not change (the feed is at the top pressure)
  assert.equal(b.column.condenser_kW, a.column.condenser_kW);
  assert.equal(b.column.N, a.column.N);
  assert.equal(b.distillate.T_K, a.distillate.T_K);
  // the bottoms leave at the bottom pressure, hotter, so the reboiler supplies more (the energy balance)
  assert.equal(b.bottoms.P_kPa, 131.325);
  assert.ok(b.column.reboiler_kW > a.column.reboiler_kW);
  close(b.column.reboiler_kW, b.distillate.H_kW + b.bottoms.H_kW + b.column.condenser_kW - b.feed.H_kW, "the reboiler's energy balance", 1e-9);
  assert.ok(b.column.notes.some(n => /Pressure drop 30 kPa/.test(n)));
});

test("shortcut: a feed above the bottom pressure is taken at the bottom pressure (the column's range)", () => {
  const c = ok(solve({ P_kPa: 101.325, dP_kPa: 30 }, 150)).column;
  assert.equal(c.P_feed_kPa, 131.325);
  // a liquid at its bubble point at 150 kPa partly flashes when it enters at 131.325 kPa: q below 1
  assert.ok(c.q < 1, `q ${c.q}`);
});

test("shortcut, pressure drop: inconsistent input is refused (BAD_INPUT), and the rigorous column refuses the keys", () => {
  const refused = (r, code, re) => { assert.equal(r.outcome, "invalid_input"); assert.equal(r.error.code, code); assert.match(r.error.message, re); };
  refused(solve({ P_kPa: 101.325, dP_kPa: 30, P_bottom_kPa: 131.325 }), "BAD_INPUT", /dP_kPa or the bottom pressure P_bottom_kPa, not both/);
  refused(solve({ P_kPa: 101.325, P_bottom_kPa: 90 }), "BAD_INPUT", /P_bottom_kPa \(90 kPa\) is below the top pressure P_kPa \(101\.325 kPa\)/);
  refused(solve({ P_kPa: 101.325, dP_kPa: -5 }), "BAD_INPUT", /dP_kPa.*must be a number of 0 or more/);
  refused(solve({ P_kPa: 101.325, dP_kPa: "thirty" }), "BAD_INPUT", /dP_kPa/);
  refused(solve({ P_kPa: 101.325, P_bottom_kPa: 0 }), "BAD_INPUT", /P_bottom_kPa must be a positive number/);
  // without P_kPa the top is the feed's pressure: a bottom below it is found at the solve
  const r = solve({ P_bottom_kPa: 90 });
  assert.notEqual(r.outcome, "ok");
  assert.equal(r.error.code, "BAD_INPUT");
  assert.match(r.error.message, /below the top pressure \(101\.325 kPa, the feed's/);
  refused(solve({ mode: "rigorous", stages: 12, feed_stage: 6, reflux_ratio: 2, distillate_kmol_h: 50, dP_kPa: 30 }), "BAD_INPUT", /shortcut column only/);
});

test("shortcut, 30 kPa drop on Peng-Robinson (the method for benzene + toluene): the bottoms are hotter, the reboiler duty higher", () => {
  const pr = { thermo: { model: "PR" } };
  const a = ok(solve({ P_kPa: 101.325 }, 101.325, pr)), b = ok(solve({ P_kPa: 101.325, dP_kPa: 30 }, 101.325, pr));
  const rise = b.column.T_bottoms_K - a.column.T_bottoms_K, ref = fixture.cases.find(c => c.id === "drop-30").bottoms_rise_K;
  // the same vapour-pressure physics: within 0.5 K of Raoult's law's rise
  assert.ok(Math.abs(rise - ref) < 0.5, `PR rise ${rise} K, Raoult's ${ref} K`);
  assert.ok(b.column.reboiler_kW > a.column.reboiler_kW);
});

test("project files: a shortcut column with a pressure drop is written in format 14, read back, and refused by format 13 naming format 14", async () => {
  const { projectOf, readProject, stateFromProject } = await import("../src/ui/project.js");
  const { initialState } = await import("../src/ui/app-logic.js");
  const fs = { components: ["benzene", "toluene"], thermo: { model: "PR" },
    blocks: [{ id: "F", type: "feed", spec: { flow_kmol_h: { benzene: 50, toluene: 50 }, P_kPa: 101.325, VF: 0 } },
      { id: "C", type: "column", spec: { light_key: "benzene", heavy_key: "toluene", recovery_light_key_in_distillate: 0.99, recovery_heavy_key_in_bottoms: 0.99, reflux_over_minimum: 1.3, P_kPa: 101.325, dP_kPa: 30 } },
      { id: "D", type: "product" }, { id: "B", type: "product" }],
    streams: [{ id: "f", from: "F.out", to: "C.in" }, { id: "d", from: "C.distillate", to: "D.in" }, { id: "b", from: "C.bottoms", to: "B.in" }] };
  const doc = projectOf(initialState({ components: [], flowsheet: fs }), { version: "test", now: new Date("2026-12-09T00:00:00Z") });
  assert.equal(doc.fugacity_project, 14);
  const back = stateFromProject(readProject(JSON.parse(JSON.stringify(doc)))).flowsheet;
  assert.equal(back.blocks.find(b => b.id === "C").spec.dP_kPa, 30);
  assert.throws(() => readProject({ ...doc, fugacity_project: 13 }), /pressure drop \(dP_kPa or P_bottom_kPa\) needs format 14 \(this file says format 13\)/);
  // without it the format is unchanged
  const plain = { ...fs, blocks: fs.blocks.map(b => (b.id === "C" ? { ...b, spec: { ...b.spec, dP_kPa: undefined } } : b)) };
  assert.ok(projectOf(initialState({ components: [], flowsheet: plain }), { version: "test" }).fugacity_project < 14);
});

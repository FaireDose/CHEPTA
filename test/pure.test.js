// Pure-component properties: correlation equations and the pure() interface.
import { test } from "node:test";
import assert from "node:assert/strict";
import { evaluate } from "../src/thermo/correlations.js";
import { pure, listComponents, system, withRangePolicy, collectExtrapolations } from "../src/index.js";

// Expected values computed independently with the open-source `chemicals` library
// (chemicals.dippr EQ100-EQ107), with the same arbitrary coefficients, at T = 350 K.
const CASES = [
  ["DIPPR100", { A: 1, B: 2e-3, C: 3e-6, D: 4e-9, E: 5e-12 }, undefined, 2.31403125],
  ["DIPPR101", { A: 70, B: -7000, C: -6, D: 4e-6, E: 2 }, undefined, 4603838.974579646],
  ["DIPPR102", { A: 1e-6, B: 0.5, C: 300, D: 1000 }, undefined, 1.0029606780739778e-05],
  ["DIPPR104", { A: 0.1, B: -50, C: -1e6, D: -1e18, E: -1e20 }, undefined, -0.0718902848015544],
  ["DIPPR105", { A: 1.2, B: 0.27, C: 600, D: 0.28 }, undefined, 12.383209879373544],
  ["DIPPR106", { A: 5e7, B: 0.4, C: 0.1, D: 0.05, E: 0.01 }, 600, 32921752.452741615],
  ["DIPPR107", { A: 33000, B: 25000, C: 1500, D: 12000, E: 700 }, undefined, 36739.32583752347],
];

test("DIPPR correlations match the chemicals library", () => {
  for (const [equation, coefficients, Tc_K, want] of CASES) {
    const got = evaluate({ equation, coefficients, Tc_K }, 350);
    assert.ok(Math.abs(got / want - 1) < 1e-12, `${equation}: ${got} vs ${want}`);
  }
});

// The maintainer, 2026-11-13: outside its range a correlation is continued with a note, and refused in the strict range
// mode (this test changed from "correlations refuse temperatures outside their range"); test/extrapolation.test.js
// checks each continuation form against an independent calculation.
test("correlations outside their range: continued with a note; the strict mode refuses", () => {
  const rec = { equation: "DIPPR100", coefficients: { A: 1, B: 0.01 }, Tmin_K: 300, Tmax_K: 400, units: "J/mol/K" };
  const got = collectExtrapolations(() => evaluate(rec, 450, { component: "X", property: "Liquid heat capacity" }));
  assert.ok(Math.abs(got.value - 5.5) < 1e-9);   // linear from the end: 1 + 0.01 x 450, the same line here
  assert.match(got.extrapolations[0].message, /^X: liquid heat capacity at 450 K is 50 K above its range \(300-400 K\)/);
  assert.throws(() => withRangePolicy({ strictRanges: true }, () => evaluate(rec, 450)), /outside the range/);
  assert.equal(evaluate({ ...rec, coefficients: { A: 1 } }, 450, { extrapolate: true }), 1);
});

test("pure() vapour pressure and boiling point agree with the VLE data", () => {
  // a liquid without an open vapour pressure (2026-10-20) has none to compare: test/no-vapour-pressure.test.js
  for (const c of listComponents().filter(c => c.activity && !c.noVapourPressure)) {
    const p = pure(c.id);
    if (p.nonvolatile) continue;   // no vapour pressure (proposal 0009, step 5): test/nonvolatile.test.js
    const tb = p.tsat(101.325);
    assert.ok(Math.abs(tb - p.Tb_K) < 0.2, `${c.name}: ${tb.toFixed(2)} vs ${p.Tb_K}`);
    assert.ok(Math.abs(p.psat(tb) / 101.325 - 1) < 1e-9);
  }
});

test("every component has critical constants and an acentric factor, or says why not", () => {
  // 161 since 2026-10-20: D-xylose and cis,cis-muconic acid (proposal 0009, batch 4; identity from PubChem); 171 with
  // the ten held for want of an open vapour pressure (glycerol carbonate has one; nine have none); 174 with
  // neopentane, helium and methylcyclohexane (2026-10-21, the natural gases of the phase-envelope examples); 177 with
  // biphenyl, p-terphenyl and cumene hydroperoxide (2026-10-28, Rawlings and Ekerdt's worked examples); 178 with
  // triethylene glycol (2026-12-02, the ethylene glycol plant of Shehata et al. 2024; registry batch 13)
  assert.equal(listComponents().length, 178);
  for (const c of listComponents()) {
    const p = pure(c.id);
    assert.ok(Number.isFinite(p.MW), `${c.name} MW`);
    // proposal 0009: a component with no measured critical constants in the open sources (src/thermo/critical.js)
    // has none (not estimated), with the sources searched
    if (p.critical) {
      for (const k of ["Tc_K", "Pc_kPa", "omega"]) assert.equal(p[k], null, `${c.name} ${k}`);
      assert.equal(p.critical.available, false);
      assert.ok(p.critical.searched.length >= 3, `${c.name}: sources searched`);
    } else {
      for (const k of ["Tc_K", "Pc_kPa", "omega"]) assert.ok(Number.isFinite(p[k]), `${c.name} ${k}`);
    }
    // a normal boiling point, except for carbon dioxide, which has no liquid at 1 atm (it sublimes), and a component
    // whose measured vapour pressures stop below 101.325 kPa, which says so (TbNote; tetrahydrofurfuryl alcohol)
    // (a nonvolatile component, lactic acid, has no vapour pressure and so no normal boiling point; its TbNote says why)
    if (c.id === "carbon-dioxide") assert.equal(p.Tb_K, null);
    else if (p.nonvolatile) { assert.equal(p.Tb_K, null); assert.match(p.TbNote, /nonvolatile/, c.name); }
    // a liquid without an open vapour pressure (2026-10-20) has no normal boiling point, and says why
    else if (c.noVapourPressure) { assert.equal(p.Tb_K, null); assert.match(p.TbNote, /no open liquid vapour pressure/, c.name); }
    else if (p.TbNote) { assert.equal(p.Tb_K, null); assert.ok(p.psat(p.record("vapourPressure").Tmax_K) < 101.325, c.name); }
    else assert.ok(Number.isFinite(p.Tb_K), `${c.name} Tb_K`);
  }
});

test("missing data is reported, not guessed", () => {
  const p = pure("oxygen");
  // Since the v0.2 property data every property of oxygen has a record; asking for the liquid
  // viscosity above the critical point (outside the record's range) must still throw, not extrapolate: there is no
  // liquid there (2026-11-13: a physically impossible state refuses in both range modes)
  assert.throws(() => p.property("liquidViscosity", 300), e => e.code === "OUT_OF_RANGE" && /critical temperature.*no liquid/.test(e.message));
  assert.throws(() => p.property("density", 80), /Unknown property/);
  const s = pure("water").props(300, 101.325);
  assert.equal(s.phase, "liquid");
  for (const [k, v] of Object.entries(s)) if (v === null) assert.ok(s.notes.length > 0, k);
});

test("a liquid without UNIQUAC r and q works with NRTL and the ideal solution, and UNIQUAC says why it cannot", () => {
  // dichloromethane and 2-methoxyethanol are built from measured data: no open source gives their r and q yet
  for (const id of ["dichloromethane", "2-methoxyethanol"]) {
    const c = listComponents().find(x => x.id === id);
    assert.equal(c.activity, true, id);
    assert.equal(c.uniquac, false, id);
  }
  const s = system({ components: ["dichloromethane", "methanol"], model: "NRTL" });
  assert.ok(Number.isFinite(s.bubbleT([0.5, 0.5], 101.325).T));
  assert.ok(Number.isFinite(system({ components: ["2-methoxyethanol", "water"], model: "ideal" }).bubbleT([0.5, 0.5], 101.325).T));
  assert.throws(() => system({ components: ["dichloromethane", "methanol"], model: "UNIQUAC" }), /Dichloromethane has no UNIQUAC r and q/);
  // gases stay with the equations of state; every component with r and q is an activity-model component
  assert.equal(listComponents().find(c => c.id === "methane").activity, false);
  assert.ok(listComponents().filter(c => c.uniquac).every(c => c.activity));
});

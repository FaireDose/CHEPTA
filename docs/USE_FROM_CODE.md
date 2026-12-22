# Use CHEPTA from code or in a web page

For programmers. To use CHEPTA without code, open the [workbench](https://fairedose.github.io/CHEPTA/) or
[use it in your AI chat](https://fairedose.github.io/CHEPTA/install). The command line and the MCP server are in
[models/tools.md](models/tools.md).

In any web page:

```html
<div id="app"></div>
<script src="https://cdn.jsdelivr.net/npm/chepta@0.6.4/dist/chepta.js"></script>
<script>
  CHEPTA.app("#app", { start: "ternary", components: ["methanol", "acetone", "chloroform"] });
  // or a single view: CHEPTA.mount("#app", { components: ["water", "acetic acid", "ethylene glycol"] });
</script>
```

From code (K, kPa, mole fractions):

```js
const s = CHEPTA.system({ components: ["water", "acetic acid"], model: "UNIQUAC" });
s.bubbleT([0.5, 0.5], 101.325);   // { T: 376.36, y: [0.645, 0.355], gamma: [1.306, 1.164] }
s.dewT([0.5, 0.5], 101.325);      // { T: 378.91, x: [0.333, 0.667], gamma, ... } 
// activity model for the liquid, Peng-Robinson or SRK for the vapour
CHEPTA.system({ components: ["ethanol", "water"], model: "NRTL", vapour: "PR" }).bubbleT([0.5, 0.5], 1500);
// mixture enthalpy, J/mol, reference ideal gas at 298.15 K
CHEPTA.system({ components: ["ethanol", "water"], model: "NRTL" }).enthalpy("liquid", 350, 101.325, [0.5, 0.5]);
// flash: { z, T, P }, { z, P, H }, { z, P, VF } or { z, T, VF }; feed conditions add the heat duty
CHEPTA.system({ components: ["ethanol", "water"], model: "NRTL" })
  .flash({ z: [0.4, 0.6], T: 355, P: 101.325 }, { feed: { T: 298.15, P: 101.325 } });
// { T, P, VF: 0.479, H_J_mol, phases: [{ type, fraction, composition, h_J_mol }, ...], duty_J_mol: 24582, warnings, sources }
// two liquids: water + ethyl acetate boil at their three-phase point, 343.76 K (NRTL)
CHEPTA.system({ components: ["water", "ethyl acetate"], model: "NRTL" }).flash({ z: [0.5, 0.5], P: 101.325, VF: 0.2 });
// phases: vapour 0.2, liquid "Ethyl acetate-rich" 0.450, liquid "Water-rich" 0.350
s.azeotropes(101.325);            // [{ x, T, type }]
// errors carry a code: BAD_INPUT, OUT_OF_RANGE, MISSING_DATA, NO_CONVERGENCE, PHASE_SPLIT, NOT_AVAILABLE
try { s.bubbleT([0.5, 0.5, 0], 101.325); } catch (e) { e.code; }   // "BAD_INPUT"

CHEPTA.pure("water").tsat(101.325);         // 373.1243 K (IAPWS-IF97)
CHEPTA.pure("benzene").props(298.15, 101.325); // { phase, rho_kg_m3, cp_J_molK, h_J_mol, mu_Pa_s, k_W_mK, sources, notes }
CHEPTA.steam(573.15, 1000);                 // { region: 2, h_kJ_kg: 3051.7, v_m3_kg: 0.25798, ... }

// your own data (tier "user"), for this call only: a record the databank lacks, your own components and pairs
const mine = { properties: { "lactic acid": { liquidDensity: { equation: "DIPPR100", coefficients: { A: 0, B: 0 },
  units: "kg/m3", Tmin_K: 290, Tmax_K: 360, source: { name: "own measurement" } } } } };   // your numbers here
CHEPTA.pure("lactic acid", { userData: mine }).property("liquidDensity", 300);
CHEPTA.userDataDoc(mine, { title: "Our lab data" });   // a My data file; a project keeps its own copy as "user_data"

const g = CHEPTA.system({ components: ["methane", "ethane"], model: "PR" });
g.bubbleP([0.3, 0.7], 200);                   // { P: 1618.1, y: [0.862, 0.138], stability, warnings }
CHEPTA.gasSolubility("oxygen", 298.15, 21.2); // mole fraction in water, 4.86e-6
```

Property explorer in a page:

```html
<script>
  CHEPTA.mountProperties("#app", { component: "water", property: "enthalpy", pressures_kPa: [100, 1000] });
</script>
```

More in [`examples/`](../examples) and [ai/instructions/use-chepta.md](../ai/instructions/use-chepta.md).

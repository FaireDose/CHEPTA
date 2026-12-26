"""Prices the machines of validation/data/cost/other-programs-machines.json with BioSTEAM and IDAES (decision 2026-12-26-03, part B) and saves
what the programs return in other-programs-runs.json. NOT part of the checks: it needs `pip install biosteam==2.56.2 idaes-pse==2.14.0`.
The table is built from the saved file by other_programs.py, which needs the standard library only.

The programs are called, nothing is copied from them. Each price is in the program's own base money (its index at the formula's year), so that
the way to 2025 stays visible. Sizes: five-plants-equipment.json.
    python validation/python/other_programs_run.py
"""
import json
import math
import warnings
from importlib.metadata import version
from pathlib import Path

COST = Path(__file__).resolve().parents[1] / "data" / "cost"
load = lambda name: json.loads((COST / name).read_text())
MACHINES = load("other-programs-machines.json")["machines"]
ITEMS = {(i["plant"], i["item"]): i for i in load("five-plants-equipment.json")["items"]}
FT, PSI, HP = 0.3048, 6.894757, 0.7456999                                    # m, kPa, kW
RHO = 1000.0                                                                 # kg/m3, pump liquids: our own simplification
PUMP_EFFICIENCY = 0.75                                                       # as in COST_METHOD.md, section 17


def shape(m3, d=None, h=None):
    """Diameter and length, m: printed, else three diameters long with 2:1 ends, as in COST_METHOD.md, section 9."""
    if d:
        return d, h
    d = (m3 / (3 * math.pi / 4 + math.pi / 12)) ** (1 / 3)
    return d, 3 * d


def machine(m):
    i = ITEMS[m["plant"], m["item"]]
    return {**i, "id": m["id"], **m["extra"], "dimensions": i.get("dimensions") or {}}


# ---------------------------------------------------------------- BioSTEAM

def biosteam_prices(rows):
    import biosteam as bst
    from biosteam.units import design_tools as dt
    from biosteam.units.compressor import Compressor
    bst.settings.set_thermo(["Water"], cache=True)
    bst.CE = 567                                                             # the index of the formulas: dollars of 2013
    ss = "Stainless steel 316"

    class Vessel(dt.PressureVessel, bst.Unit):
        _N_ins = _N_outs = 1

        def _run(self):
            self.outs[0].copy_like(self.ins[0])

    def purchase(u):
        F = lambda d, k: d.get(k, 1.0)
        return sum(c * F(u.F_D, k) * F(u.F_P, k) * F(u.F_M, k) for k, c in u.baseline_purchase_costs.items())

    def vessel(i, d, h, material, vertical=True):
        feed = bst.Stream(None, Water=1, T=i["temperature_C"] + 273.15, P=i["pressure_bar"] * 1e5, units="kmol/hr")
        u = Vessel(None, ins=feed)
        u.vessel_material = material
        u.vessel_type = "Vertical" if vertical else "Horizontal"
        u._run()
        u._design_and_cost_pressure_vessel(i["pressure_bar"] * 100 / PSI, d / FT, h / FT)
        return u, purchase(u)

    def column(i):
        d, h, n = (i["dimensions"][k] for k in ("diameter_m", "height_m", "trays"))
        material = ss if "stainless" in i["material"] else "Carbon steel"
        s, m = dt.vessel_material_properties(None, material, None, i["temperature_C"] + 273.15)
        t = dt.compute_tower_wall_thickness(i["pressure_bar"] * 100 / PSI, d / FT, h / FT, S=s, M=m)
        w = dt.compute_tower_weight(d / FT, h / FT, t, dt.material_densities_lb_per_in3[material])
        trays = dt.compute_purchase_cost_of_trays(n, d / FT) * dt.tray_material_factor_functions[material](d / FT)
        shell = dt.compute_empty_tower_cost(w) * dt.pressure_vessel_material_factors[material]
        ladders = dt.compute_plaform_ladder_cost(d / FT, h / FT)
        return shell + trays + ladders, {"wall_in": t, "weight_lb": w, "shell": shell, "trays": trays, "platforms and ladders": ladders}

    def one(i):
        kind, size = i["kind"], i["size"]
        if kind == "pump":
            feed = bst.Stream(None, Water=size * 997.0, units="kg/hr", T=298.15, P=max(i["pressure_bar"] - i["dp_bar"], 1.0) * 1e5)
            u = bst.Pump(None, ins=feed, P=feed.P + i["dp_bar"] * 1e5, pump_type="Default", material="Cast steel")
            u.simulate()
            n = u.parallel["self"]
            return purchase(u) * n, {"pumps in parallel": n, "includes": "motor"}
        if kind in ("reboiler", "condenser", "heat exchanger"):
            material = "Carbon steel/stainles steel" if "stainless tubes" in i["material"] else "Carbon steel/carbon steel"      # spelled so in the program
            u = bst.HXutility(None, ins=bst.Stream(None, Water=1), T=300, material=material, heat_exchanger_type="Floating head")
            u.isfurnace = False
            u.design_results.update({"Area": size / FT ** 2, "Operating pressure": i["pressure_bar"] * 100 / PSI, "Total tube length": 20})
            u._cost()
            return purchase(u), {"type": "Floating head"}
        if kind == "tray column":
            return column(i)
        if kind == "drum":
            d, h = shape(size, i["dimensions"].get("diameter_m"), i["dimensions"].get("height_m"))
            standing = i["id"] == "drum-FLASH3"
            u, c = vessel(i, d, h, ss if "stainless" in i["material"] else "Carbon steel", standing)
            return c, {"wall_in": u.design_results["Wall thickness"], "weight_lb": u.design_results["Weight"], "position": u.vessel_type}
        if kind == "fired heater":
            from biosteam.units.heat_exchange import compute_furnace_purchase_cost
            return float(compute_furnace_purchase_cost(size * 1e6 * 3.412142, bst.CE)), {"note": "no factor for material or pressure in this program"}
        if kind == "compressor":
            name = "Centrifugal" if size > 3000 else "Reciprocating"
            a = Compressor.baseline_cost_algorithms[name]
            return float(a.cost(size / HP)) * bst.CE / a.CE, {"type": name, "power limits of the program, hp": list(a.hp_bounds)}
        if kind == "motor":
            return float(dt.electric_motor_cost(size / HP)), {}
        if kind == "stirred reactor":
            d, h = shape(size)
            u, c = vessel(i, d, h, ss)
            kw = 0.985 * 0.8 * size                                          # the program's own mixing power and filling
            mixer = float(dt.compute_closed_vessel_turbine_purchase_cost(kw / HP))
            return c + mixer, {"wall_in": u.design_results["Wall thickness"], "vessel": c, "mixer": mixer, "mixer_kW": kw}

    out = {}
    for i in rows:
        with warnings.catch_warnings(record=True) as w:
            warnings.simplefilter("always")
            price, more = one(i)
        out[i["id"]] = {"price": float(price), "warnings": sorted({str(x.message) for x in w if "Design" in x.category.__name__ or "Cost" in x.category.__name__}),
                        **{k: (float(v) if hasattr(v, "dtype") else v) for k, v in more.items()}}
    return out


# ---------------------------------------------------------------- IDAES

def idaes_prices(rows, walls):
    import idaes.logger  # noqa: F401
    from idaes.core import FlowsheetBlock, UnitModelBlock, UnitModelCostingBlock
    from idaes.models.costing import SSLW as z
    from pyomo.common.config import ConfigValue
    from pyomo.environ import Block, ConcreteModel, Constraint, Param, Var, units as u, value
    from pyomo.core.expr.visitor import identify_variables
    from pyomo.util.calc_var_value import calculate_variable_from_constraint
    S = z.SSLWCostingData

    def solve(block):
        """The equations are a chain: each time solve the one with a single unknown."""
        left = list(block.component_data_objects(Constraint, active=True))
        known = {id(v) for v in block.component_data_objects(Var) if v.fixed}
        while left:
            for c in left:
                free = [v for v in identify_variables(c.body, include_fixed=False) if id(v) not in known]
                if len(free) == 1:
                    calculate_variable_from_constraint(free[0], c)
                    known.add(id(free[0]))
                    left.remove(c)
                    break
            else:
                raise RuntimeError("the equations are not a chain")

    def cost(method, build, **options):
        m = ConcreteModel()
        m.fs = FlowsheetBlock()
        m.fs.costing = z.SSLWCosting()
        m.fs.unit = UnitModelBlock()
        build(m.fs.unit, m.fs)
        m.fs.unit.costing = UnitModelCostingBlock(flowsheet_costing_block=m.fs.costing, costing_method=method, costing_method_arguments=options)
        c = m.fs.unit.costing
        solve(c)
        return float(value(u.convert(c.capital_cost, to_units=u.USD_CE500))), c

    def inlet(b, fs, name, kpa):
        b.add_component(name, Block())
        side = b.component(name)
        side.properties_in = Block(fs.time)
        side.properties_in[0].pressure = Param(initialize=kpa, units=u.kPa)
        return side.properties_in[0]

    def one(i):
        kind, size, kpa = i["kind"], i["size"], (i["pressure_bar"] or 1) * 100
        stainless = "stainless" in i["material"]
        if kind == "pump":
            def build(b, fs):
                b.config.declare("compressor", ConfigValue(default=True))
                b.work_mechanical = Param([0], initialize=size / 36 * i["dp_bar"] / PUMP_EFFICIENCY, units=u.kW)
                b.deltaP = Param([0], initialize=i["dp_bar"] * 100, units=u.kPa)
                p = inlet(b, fs, "control_volume", kpa)
                p.dens_mass = Param(initialize=RHO, units=u.kg / u.m ** 3)
                p.flow_vol = Param(initialize=size / 3600, units=u.m ** 3 / u.s)
            # type factor by the program's own list: 1.4 is its default, 2.2 its highest, for several stages
            f = 2.2 if i["dp_bar"] > 20 else 1.4
            c, _ = cost(S.cost_pump, build, pump_type=z.PumpType.Centrifugal, material_type=z.PumpMaterial.CastSteel, pump_type_factor=f)
            return c, {"type factor": f, "includes": "motor"}
        if kind in ("reboiler", "condenser", "heat exchanger"):
            def build(b, fs):
                b.area = Param(initialize=size, units=u.m ** 2)
                inlet(b, fs, "hot_side", kpa)
            c, _ = cost(S.cost_heat_exchanger, build, hx_type=z.HXType.floating_head, tube_length=z.HXTubeLength.TwentyFoot,
                        material_type=z.HXMaterial.CarbonSteelStainlessSteel if "stainless tubes" in i["material"] else z.HXMaterial.CarbonSteelCarbonSteel)
            return c, {"type": "Floating head"}
        if kind in ("tray column", "drum", "stirred reactor"):
            d, h = shape(size, i["dimensions"].get("diameter_m"), i["dimensions"].get("height_m")) if kind != "stirred reactor" else shape(size)

            def build(b, fs):
                b.diameter = Param(initialize=d, units=u.m)
                b.length = Param(initialize=h, units=u.m)
            more = {}
            if kind == "tray column":
                more = {"weight_limit": 2, "number_of_trays": i["dimensions"]["trays"], "tray_type": z.TrayType.Sieve,
                        "tray_material": z.TrayMaterial.StainlessSteel316 if stainless else z.TrayMaterial.CarbonSteel}
            standing = kind != "drum" or i["id"] == "drum-FLASH3"
            c, b = cost(S.cost_vessel, build, vertical=standing, material_type=z.VesselMaterial.StainlessSteel316 if stainless else z.VesselMaterial.CarbonSteel,
                        shell_thickness=walls[i["id"]] * u.inch, **more)
            return c, {"wall_in, from BioSTEAM: this program does not calculate one": walls[i["id"]], "weight_lb": float(value(b.weight)),
                       **({"note": "the vessel alone: the program has no mixer"} if kind == "stirred reactor" else {})}
        if kind == "fired heater":
            def build(b, fs):
                b.heat_duty = Param([0], initialize=size * 1000, units=u.kW)
                inlet(b, fs, "control_volume", kpa)
            m = z.HeaterMaterial.StainlessSteel if "alloy" in i["material"] else z.HeaterMaterial.CarbonSteel
            return cost(S.cost_fired_heater, build, material_type=m, heat_source=z.HeaterSource.Fuel)[0], {"material": str(m)}
        if kind == "compressor":
            def build(b, fs):
                b.config.declare("compressor", ConfigValue(default=True))
                b.config.declare("thermodynamic_assumption", ConfigValue(default=z.ThermodynamicAssumption.isentropic))
                b.work_mechanical = Param([0], initialize=size, units=u.kW)
            t = z.CompressorType.Centrifugal if size > 3000 else z.CompressorType.Reciprocating
            return cost(S.cost_compressor, build, compressor_type=t, material_type=z.CompressorMaterial.CarbonSteel)[0], {"type": str(t), "includes": "motor"}
        return None, {"note": "no method in this program"}

    out = {}
    for i in rows:
        price, more = one(i)
        out[i["id"]] = {"price": price, **more}
    return out


PROBE = {"id": "exchanger-27270-70bar", "plant": "methanol", "item": "HE4", "extra": {}}      # not one of the seventeen: 25 times beyond the
#                                                                              formulas' largest size, to see what the programs do outside their limits


def main():
    rows = [machine(m) for m in MACHINES]
    probe = [machine(PROBE)]
    b = biosteam_prices(rows)
    i = idaes_prices(rows, {k: v["wall_in"] for k, v in b.items() if "wall_in" in v})
    data = {"_about": "What BioSTEAM and IDAES return for the machines of other-programs-machines.json, in the money of each program's formulas. "
                      "Written by validation/python/other_programs_run.py. Comparison only (kind E): never a price record, never used by a rule.",
            "programs": {"BioSTEAM": {"version": version("biosteam"), "money": "dollars at index 567", "year": 2013, "book": "Seider and others, 4th edition"},
                         "IDAES": {"version": version("idaes-pse"), "money": "dollars at index 500", "year": 2006, "book": "Seider and others, 3rd edition"}},
            "prices": {"BioSTEAM": b, "IDAES": i},
            "probe": {"what": "exchanger HE4 of the methanol plant, 27,270 m2, far outside the size of the formulas; added after the list, not compared",
                      "BioSTEAM": biosteam_prices(probe), "IDAES": idaes_prices(probe, {})}}
    (COST / "other-programs-runs.json").write_text(json.dumps(json.loads(json.dumps(data), parse_float=lambda x: float(f"{float(x):.6g}")), indent=1, ensure_ascii=False) + "\n")


if __name__ == "__main__":
    main()

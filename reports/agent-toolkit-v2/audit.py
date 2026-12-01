"""Check transcribed stream compositions and balances with printed rounding intervals."""
import argparse
from decimal import Decimal, InvalidOperation
from common import emit, load, run

D = Decimal
ZERO = (D(0), D(0))
FLOW = {"kmol/h": ("mole", D(1)), "mol/h": ("mole", D(".001")),
        "kg/h": ("mass", D(1)), "t/h": ("mass", D(1000))}


def decimal(value):
    try:
        n = D(str(value))
    except InvalidOperation as error:
        raise ValueError(f"invalid decimal: {value}") from error
    if not n.is_finite():
        raise ValueError("expected finite decimal")
    return n


def interval(value, cap=None):
    if isinstance(value, dict):
        x = decimal(value["value"])
        e = decimal(value["plus_minus"])
    else:
        if not isinstance(value, str):
            raise ValueError("supply printed digits as a string, or value and plus_minus")
        x = decimal(value)
        e = D(10) ** x.as_tuple().exponent / 2
        if cap is not None:
            e = min(e, cap)
    if e < 0 or x < 0:
        raise ValueError("negative value or rounding bound")
    return x, e


def add(a, b):
    return a[0] + b[0], a[1] + b[1]


def scale(a, factor):
    return a[0] * factor, a[1] * abs(factor)


def shehata(table, recipe):
    if table.get("source_id") != "shehata-2024":
        raise ValueError("this adapter requires the Shehata 2024 Lab transcription")
    rows = []
    for s in table["streams"]:
        if s["in_table_3"]:
            rows.append({"id": s["stream"], "flow": s["molar_as_printed"], "unit": "kmol/h",
                         "basis": "mole", "fractions": s["mole_fraction_as_printed"],
                         "source": table["locator"]})
    return {**recipe, "streams": rows}


def audit(doc, verbose=False):
    cap = doc.get("fraction_rounding_cap")
    cap = None if cap is None else decimal(cap)
    if cap is not None and cap <= 0:
        raise ValueError("fraction rounding cap must be positive")
    components = doc["components"]
    flows, sources, totals, findings = {}, {}, {}, []
    count = 0

    def check(label, item, unit, value, source):
        nonlocal count
        count += 1
        residual, bound = value
        passed = abs(residual) <= bound
        if verbose or not passed:
            findings.append({"item": item, "check": label, "residual": str(residual),
                             "rounding_bound": str(bound), "unit": unit,
                             "within_rounding": passed, "source": source})

    for row in doc["streams"]:
        sid, basis = row["id"], row["basis"]
        if sid in flows or not row["source"]:
            raise ValueError(f"duplicate stream or missing locator: {sid}")
        if set(row["fractions"]) != set(components) or not components:
            raise ValueError(f"{sid}: supply every component fraction, including explicit zeros")
        flow_basis, factor = FLOW[row["unit"]]
        if flow_basis != basis:
            raise ValueError(f"{sid}: convert composition to the total's basis before auditing")
        f, ef = scale(interval(row["flow"]), factor)
        totals[sid] = (flow_basis, (f, ef))
        total, components_out = ZERO, {}
        for comp, printed in row["fractions"].items():
            x, ex = interval(printed, cap)
            if x > 1:
                raise ValueError(f"{sid}/{comp}: fraction exceeds 1")
            total = add(total, (x, ex))
            component_flow = (f*x, f*ex + x*ef + ef*ex)
            if basis == "mass":
                mw = decimal(components[comp]["mw_kg_kmol"])
                if mw <= 0:
                    raise ValueError("molar mass must be positive")
                component_flow = scale(component_flow, 1/mw)
            components_out[comp] = component_flow
        check("fraction sum minus one", sid, "fraction", (total[0]-1, total[1]), row["source"])
        flows[sid], sources[sid] = components_out, row["source"]
    for block in doc["blocks"]:
        ends = block["in"] + block["out"]
        if not block["in"] or not block["out"] or len(set(ends)) != len(ends):
            raise ValueError(f"{block['id']}: invalid stream connections")
        source = {sid: sources[sid] for sid in ends}
        residuals = {}
        for comp in components:
            residual = ZERO
            for side, sign in (("in", -1), ("out", 1)):
                for sid in block[side]:
                    residual = add(residual, scale(flows[sid][comp], sign))
            residuals[comp] = residual
        if block["kind"] == "nonreacting":
            bases = {totals[s][0] for s in ends}
            if len(bases) == 1:
                total = ZERO
                for s in ends:
                    total = add(total, scale(totals[s][1], 1 if s in block["out"] else -1))
                check("total", block["id"], "kg/h" if bases == {"mass"} else "kmol/h", total, source)
            for comp, residual in residuals.items():
                check(comp, block["id"], "kmol/h", residual, source)
        elif block["kind"] == "reacting":
            atoms = {}
            for comp, residual in residuals.items():
                formula = components[comp]["atoms"]
                if not formula:
                    raise ValueError(f"missing elemental formula for {comp}")
                for element, n in formula.items():
                    if type(n) is not int or n <= 0:
                        raise ValueError(f"invalid atom count for {comp}")
                    atoms[element] = add(atoms.get(element, ZERO), scale(residual, n))
            for element, residual in atoms.items():
                check(element, block["id"], "kmol atoms/h", residual, source)
        else:
            raise ValueError("block kind must be reacting or nonreacting")
    comparisons = []
    for item in doc.get("removal_claims", []):
        if not item.get("source"):
            raise ValueError("missing source of removal claim")
        c = item["component"]
        feed, outlet = item["feed"], item["remaining"]
        f, df = flows[feed][c]
        o, do = flows[outlet][c]
        if f <= df:
            raise ValueError("removal fraction undefined within feed rounding interval")
        comparisons.append({"item": item["id"], "unit": "percent", "derived": float(100*(1-o/f)),
                            "rounding_range": [float(100*(1-(o+do)/(f-df))),
                                               float(100*(1-max(D(0),o-do)/(f+df)))],
                            "reported_as_printed": item["reported_as_printed"], "claim_source": item["source"],
                            "table_sources": [sources[feed], sources[outlet]]})
    return {"removal_comparisons": comparisons, "checks": count, "outside_rounding": sum(not f["within_rounding"] for f in findings),
            "rows": findings}


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("recipe")
    p.add_argument("--shehata-streams", help="supply streams from CHEPTA-Lab's Shehata Table 3")
    p.add_argument("--all", action="store_true")
    a = p.parse_args()
    doc = load(a.recipe)
    report = audit(shehata(load(a.shehata_streams), doc) if a.shehata_streams else doc, a.all)
    emit(report)
    return int(bool(report["outside_rounding"]))


if __name__ == "__main__":
    run(main)

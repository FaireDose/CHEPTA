#!/usr/bin/env python3
"""Plot CHEPTA's saved zone temperatures and its separately refined minimum approach."""
import argparse
import json
from pathlib import Path


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("result", type=Path)
    p.add_argument("--block", default="HE5")
    p.add_argument("--out", type=Path, required=True)
    args = p.parse_args()
    if args.out.exists():
        p.error("--out must be a new plot file")
    try:
        import matplotlib
        matplotlib.use("Agg")
        import matplotlib.pyplot as plt
    except ImportError:
        p.error("install matplotlib for this optional plot command")
    try:
        data = json.loads(args.result.read_bytes())
        hx = data["value"]["blocks"][args.block]["sizing"]
        zones, pinch = hx["zones"], hx["pinch"]
        if not zones or hx["arrangement"] != "counterflow":
            p.error("a counterflow exchanger with a saved zone profile is required")
        q = [zones[0]["q0_kW"]/1000] + [z["q1_kW"]/1000 for z in zones]
        hot = [zones[0]["Th0_K"]] + [z["Th1_K"] for z in zones]
        cold = [zones[0]["Tc0_K"]] + [z["Tc1_K"] for z in zones]
        q_min = pinch["q_kW"]/1000
    except (KeyError, OSError, ValueError, TypeError) as exc:
        p.error(f"cannot read the saved exchanger profile: {exc}")
    diff = [h-c for h,c in zip(hot,cold)]
    fig, (left, right) = plt.subplots(1, 2, figsize=(10, 4.25), layout="constrained")
    for ax in (left, right):
        ax.spines[["top", "right"]].set_visible(False)
        ax.grid(axis="y", color="#dbe3e5", linewidth=.7)
        ax.set_axisbelow(True)
        ax.set_xlabel("Heat released from hot inlet (MW)")
    left.plot(q, hot, ".-", color="#a84420", label="Hot stream")
    left.plot(q, cold, ".-", color="#176b82", label="Cold stream")
    left.axvline(q_min, color="#6c6577", linewidth=1, linestyle=":")
    left.set(ylabel="Temperature (K)", title="Temperatures along the exchanger")
    left.legend(frameon=False)
    # Keep the exact reported pinch separate from the sampled zone boundaries.
    nearest = sorted(sorted(range(len(q)), key=lambda i: abs(q[i]-q_min))[:5])
    right.scatter([q[i] for i in nearest], [diff[i] for i in nearest], color="#176b82",
                  label=f"Zone boundaries (minimum {min(diff):.3f} K)")
    right.scatter(q_min, hx["dT_min_K"], marker="D", color="#a84420",
                  label=f"Refined pinch ({hx['dT_min_K']:.3f} K)")
    right.set(ylabel="Hot minus cold temperature (K)", title="Closer to the limiting approach")
    right.margins(x=.12, y=.18)
    right.legend(frameon=False, loc="best", fontsize=9)
    fig.suptitle(f"{args.block}   |   Counterflow heat exchanger", fontsize=15)
    fig.savefig(args.out, dpi=150)
    plt.close(fig)


if __name__ == "__main__":
    main()

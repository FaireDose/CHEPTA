import math
import unittest

import numpy as np
from engines.design import (
    bracketed_spec,
    continue_design,
    kinetic_pfr,
    optimize_design,
    packed_absorber,
    pinch_targets,
    tube_rating,
)
from engines.thermo import two_liquid_candidate


class DesignTests(unittest.TestCase):
    def test_inverse_monotone(self):
        r = bracketed_spec(lambda x: x * x, (1, 4), 5, 1e-8)
        self.assertAlmostEqual(r["setting"], math.sqrt(5))

    def test_jump_refused(self):
        with self.assertRaisesRegex(ValueError, "jump"):
            bracketed_spec(lambda x: 1 if x > 0.5 else -1, (0, 1), 0, 1e-7)

    def test_unreachable_refused(self):
        with self.assertRaises(ValueError):
            bracketed_spec(lambda x: x * x, (1, 4), 25, 1e-7)

    def test_coupled_plant(self):
        # Nonreacting A and inert B. Separator recovery for recycle is 0.9 and 0.8.
        # Unknowns include the purge. End spec fixes B inventory at four mol/s.
        def eq(x, t):
            a, b, purge = x
            return [
                a - (1 - purge) * 0.9 * (10 + a),
                b - (1 - purge) * 0.8 * (2 + b),
                b - (2 + 2 * t),
            ]

        r = continue_design(eq, [15, 2, 0.375], ([0, 0, 0], [150, 100, 1]), [10, 2, 2])
        self.assertTrue(np.allclose(r["x"], [30, 4, 1 / 6], rtol=1e-7))
        self.assertEqual(r["history"][-1]["progress"], 1.0)

    def test_duplicate_equations_refused(self):
        with self.assertRaisesRegex(ValueError, "rank"):
            continue_design(
                lambda x, t: [x[0] - 1, 2 * (x[0] - 1)],
                [1, 1],
                ([0, 0], [2, 2]),
                [1, 2],
            )

    def test_unreachable_continuation_refused(self):
        with self.assertRaises(ValueError):
            continue_design(lambda x, t: [x[0] - 1 - 3 * t], [1], ([0], [2]), [1])

    def test_absorber_equal_capacity_solution(self):
        # For G=L and m=1, Y-X is constant and clean solvent gives Yout=Yin/(1+NTU).
        r = packed_absorber(3, 2, 2, 2, 4, 4, 1, 0.02)
        self.assertAlmostEqual(r["gas_out"], 0.02 / 7, places=10)
        self.assertAlmostEqual(r["balance_mol_s"], 0, places=12)

    def test_absorber_no_driving_force(self):
        r = packed_absorber(8, 3, 5, 4, 2, 3, 2, 0.04, 0.02)
        self.assertAlmostEqual(r["transfer_mol_s"], 0)

    def test_bdf_parallel_time_scales(self):
        # A->B->C with k1/k2=1000, unit volumetric throughput.
        r = kinetic_pfr(
            [[-1, 0], [1, -1], [0, 1]], lambda v, f: [1000 * f[0], f[1]], [1, 0, 0], 2
        )
        b = 1000 / 999 * (math.exp(-2) - math.exp(-2000))
        self.assertTrue(np.allclose(r["outlet_mol_s"], [0, b, 1 - b], atol=2e-8))
        self.assertAlmostEqual(sum(r["outlet_mol_s"]), 1)

    def test_pfr_impossible_rate_refused(self):
        with self.assertRaisesRegex(ValueError, "physical profile"):
            kinetic_pfr([[-1], [1]], lambda v, f: [2], [1, 0], 1)

    def test_network_published_example(self):
        # Northwestern worked example. Derive duty from Cp and temperatures:
        # stream 2 gives 30*(150-60)=2700 kW. The displayed heat-load cell says 1800.
        streams = [
            (453.15, 313.15, 5600, "hot"),
            (423.15, 333.15, 2700, "hot"),
            (303.15, 453.15, 9000, "cold"),
            (353.15, 433.15, 1600, "cold"),
        ]
        r = pinch_targets(streams, 20)
        self.assertAlmostEqual(r["hot_utility_kW"], 2900)
        self.assertAlmostEqual(r["cold_utility_kW"], 600)
        self.assertAlmostEqual(r["balance_kW"], 0)

    def test_latent_duty_above_and_below_pinch(self):
        r = pinch_targets([(400, 400, 20, "hot"), (390, 390, 25, "cold")], 10)
        self.assertEqual((r["hot_utility_kW"], r["cold_utility_kW"]), (5, 0))
        r = pinch_targets([(395, 395, 20, "hot"), (390, 390, 25, "cold")], 10)
        self.assertEqual((r["hot_utility_kW"], r["cold_utility_kW"]), (25, 20))

    def test_tube_reference(self):
        # ht.conv_internal.turbulent_Gnielinski documented example.
        r = tube_rating(0.1, 10, 1, 1000, 0.001, 1, 1200, darcy_factor=0.0185)
        self.assertAlmostEqual(r["Nu"], 254.62682749359632)
        self.assertAlmostEqual(r["delta_P_Pa"], 925)
        s = tube_rating(0.1, 10, 1, 1000, 0.001, 1, 1200)
        f = s["Darcy_f"]
        self.assertAlmostEqual(
            1 / math.sqrt(f) + 2 * math.log10(2.51 / (1e5 * math.sqrt(f))), 0
        )

    def test_tube_laminar_refused(self):
        with self.assertRaisesRegex(ValueError, "envelope"):
            tube_rating(0.1, 10, 0.001, 1000, 0.001, 1, 1200)

    def test_constrained_design_uses_packed_column(self):
        # Fixed flows, minimise height subject to outlet; exact minimum is H=1.5 m.
        def margin(x):
            r = packed_absorber(x[0], 2, 2, 2, 4, 4, 1, 0.02)
            return [(0.005 - r["gas_out"]) / 0.005]

        r = optimize_design(lambda x: x[0], margin, [3], [(0.1, 10)])
        self.assertAlmostEqual(r["x"][0], 1.5, places=6)

    def test_infeasible_optimization(self):
        with self.assertRaises(ValueError):
            optimize_design(lambda x: x[0] ** 2, lambda x: [x[0] - 3], [1], [(0, 2)])

    def test_two_liquid_input_and_stable_parent(self):
        with self.assertRaises(ValueError):
            two_liquid_candidate(None, [1, -0.1], 300, 100)
        with self.assertRaisesRegex(ValueError, "No unstable parent"):
            two_liquid_candidate(
                lambda **r: dict(stable=True, trial=None), [0.4, 0.6], 300, 100
            )

import unittest
from math import exp

from engines.studies import calibration, tank_transient


class Studies(unittest.TestCase):
    def test_constant_level_wash_in(self):
        r = tank_transient(2, 1, 1, 0, 1, 1, 4)
        self.assertAlmostEqual(r["level_m"][-1], 1)
        self.assertAlmostEqual(r["fraction"][-1], 1 - exp(-2), places=8)

    def test_draining_stops(self):
        with self.assertRaisesRegex(ValueError, "dry"):
            tank_transient(1, 1, 1, 0.2, 0, 0, 3)

    def test_check_bias_not_fitted_away(self):
        fit = [("study-A", x, 2 * x, 0.1) for x in (1, 2, 3)]
        check = [("study-B", 4, 8.5, 0.1)]
        r = calibration(lambda p, x: p[0] * x, fit, check, [1], ([0], [5]))
        self.assertAlmostEqual(r["parameters"][0], 2)
        self.assertAlmostEqual(r["check_standardized_rms"], 5)

    def test_shared_study_rejected(self):
        rows = [("A", 1, 2, 1)]
        with self.assertRaisesRegex(ValueError, "share"):
            calibration(lambda p, x: p[0] * x, rows, rows, [1], ([0], [5]))

    def test_singular_fit_rejected(self):
        with self.assertRaisesRegex(ValueError, "unidentifiable"):
            calibration(
                lambda p, x: p[0] * x,
                [("A", 1, 2, 1)],
                [("B", 2, 4, 1)],
                [1, 1],
                ([0, 0], [5, 5]),
            )

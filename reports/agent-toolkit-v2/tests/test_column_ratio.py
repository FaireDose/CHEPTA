import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from column_ratio_probe import derive


def model():
    return {"capability":"solve_flowsheet", "input":{"flowsheet":{
        "blocks":[{"id":"F","type":"feed","spec":{"flow_kmol_h":{"a":3,"b":7}}},
                  {"id":"C","type":"column","spec":{"mode":"rigorous","reflux_ratio":2,
                   "specifications":[{"kind":"flow_ratio","numerator":"bottoms","denominator":"feed","value":0.4}]}},
                  {"id":"B","type":"product"}],
        "streams":[{"id":"i","from":"F.out","to":"C.in"},{"id":"b","from":"C.bottoms","to":"B.in"}]}}}


class ColumnRatioProbe(unittest.TestCase):
    def test_fixed_feed_equivalence(self):
        d = model()
        self.assertEqual(derive(d, "C"), ("i", "b", 0.4, 4.0))
        self.assertEqual(d["input"]["flowsheet"]["blocks"][1]["spec"],
                         {"mode":"rigorous","reflux_ratio":2,"bottoms_kmol_h":4.0})

    def test_refuses_zero_feed(self):
        d = model()
        d["input"]["flowsheet"]["blocks"][0]["spec"]["flow_kmol_h"] = {"a":0}
        with self.assertRaisesRegex(ValueError, "feed must be positive"):
            derive(d, "C")

    def test_refuses_connected_plant(self):
        d = model()
        d["input"]["flowsheet"]["blocks"][0]["type"] = "mixer"
        with self.assertRaisesRegex(ValueError, "isolated"):
            derive(d, "C")

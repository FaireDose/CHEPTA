"""Offline checks. Set CHEPTA and LAB to local checkout paths to enable real-case coverage."""
import json
import os
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from audit import audit, shehata
from common import load
from unknowns import solve

CHEPTA, LAB = os.environ.get("CHEPTA"), os.environ.get("LAB")


class ToolChecks(unittest.TestCase):
    def test_flow_basis_and_rounding(self):
        doc = load(ROOT/"examples/audit.json")
        self.assertEqual(audit(doc)["outside_rounding"], 0)
        doc["streams"][1]["basis"] = "mole"
        with self.assertRaises(ValueError):
            audit(doc)

    def test_reacting_elements(self):
        doc = {"components":{"A":{"atoms":{"X":2}},"B":{"atoms":{"X":1}}},
               "blocks":[{"id":"R","kind":"reacting","in":["i"],"out":["o"]}]}
        doc["streams"] = [{"id":k,"flow":f,"basis":"mole","unit":"kmol/h","fractions":z,"source":"synthetic"}
                          for k,f,z in [("i","1.000",{"A":"1.000","B":"0.000"}),
                                        ("o","2.000",{"A":"0.000","B":"1.000"})]]
        self.assertEqual(audit(doc)["outside_rounding"], 0)

    def test_unknown_ranges_conflict_and_independent_observation(self):
        doc = load(ROOT/"examples/unknowns.json")
        self.assertAlmostEqual(solve(doc)["variables"]["bottoms"]["max"],100)
        obs = {"id":"meter","unit":"kmol/h","coefficients":{"distillate":1},"value":30,"source":"synthetic"}
        doc["observations"].append(obs)
        self.assertAlmostEqual(solve(doc)["variables"]["bottoms"]["min"],70)
        doc["observations"].append(dict(obs, id="other", value=45))
        self.assertEqual(set(solve(doc)["conflicting_observations_with_bounds"]), {"meter","other"})

    def test_paper_screen(self):
        proc = subprocess.run([sys.executable, str(ROOT/"screen_paper.py"), str(ROOT/"examples/paper.txt")],
                              check=True,capture_output=True,text=True)
        data=json.loads(proc.stdout)["documents"][0]
        self.assertEqual(data["leads"]["stream_tables"][0]["labels"],["Table 1"])

    @unittest.skipUnless(LAB, "set LAB to CHEPTA-Lab checkout")
    def test_real_glycol_audit(self):
        table = load(Path(LAB)/"cases/ethylene-glycol-shehata-2024/streams.json")
        result = audit(shehata(table, load(ROOT/"examples/shehata.json")))
        self.assertEqual(result["outside_rounding"],5)
        self.assertAlmostEqual(result["removal_comparisons"][0]["derived"],29.798,places=3)
        self.assertTrue(any(r["check"]=="total" and float(r["residual"])==3 for r in result["rows"]))

    @unittest.skipUnless(CHEPTA and LAB, "set CHEPTA and LAB for actual plant replay")
    def test_real_section_and_hash_mismatch(self):
        folder = Path(LAB)/"cases/methanol-co2-campos-2022/results-chepta-0.6.3"
        cmd = ["node",str(ROOT/"section.mjs"),"--chepta",CHEPTA,"--request",
               str(folder/"plant-pr-B4581.request.json"),"--block","FLASH3","--verify","--result"]
        proc = subprocess.run(cmd+[str(folder/"plant-pr-B4581.output.json")],check=True,capture_output=True,text=True)
        self.assertEqual(len(json.loads(proc.stdout)["input"]["flowsheet"]["streams"]),3)
        proc = subprocess.run(cmd+[str(folder/"u-flash3-mhv1.output.json")],capture_output=True,text=True)
        self.assertEqual(proc.returncode,2)
        self.assertIn("hash", proc.stderr)

    @unittest.skipUnless(CHEPTA, "set CHEPTA for paper boundary replay")
    def test_paper_boundary(self):
        proc = subprocess.run(["node",str(ROOT/"section.mjs"),"--chepta",CHEPTA,"--block","V",
                               "--request",str(ROOT/"examples/flash.request.json"),
                               "--boundaries",str(ROOT/"examples/boundaries.json")],check=True,capture_output=True)
        replay=subprocess.run(["node",str(Path(CHEPTA)/"bin/chepta.mjs"),"request","-"],
                              input=proc.stdout,check=True,capture_output=True)
        self.assertEqual(json.loads(replay.stdout)["outcome"],"ok")


if __name__ == "__main__":
    unittest.main()

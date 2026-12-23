# A stabiliser given its condenser temperature and a reflux ratio

`cr2-stabiliser-condenser-temperature.request.json`: the request CHEPTA-Lab reported (CR-2, on 73ed65a): benzene + toluene
with a little hydrogen and methane on SRK, 10 stages at 280 kPa, partial condenser at 311.15 K, reflux ratio 0.5. It was
refused as impossible (`OUT_OF_RANGE`, "no distillate flow gives it") although a distillate of 0.6515 kmol/h does. It is an
input, not measured data. Reference: `validation/python/reference_condenser_temperature.py` (fixture
`validation/fixtures/condenser-temperature.json`); test: `test/columns-condenser-search.test.js`; decision:
[2026-12-22-06](../../../../docs/decisions/2026-12-22-06-condenser-temperature-search.md).

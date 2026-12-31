"""
The CHEPTA Library (proposal 0003), step 1: one list of sources, src/data/sources.json,
and records that point to it by id.

    python validation/python/make_sources.py           # update the files
    python validation/python/make_sources.py --check   # exit 1 if a file would change

What it does (only standard library; safe to run again, it changes nothing the second time):

1. Sources. Every distinct source once, with an id. Entries already in sources.json are kept
   as they are (a person may have corrected them by hand); only their "files" list (the
   repository files that cite them) is recomputed. New entries come from
     - SEEDS below: sources cited in free text (ChemSep, CoolProp, IAPWS, ...); every field
       is copied from the repository file named in the comment next to it;
     - the "source" blocks of validation/data/**/*.json (citation, doi, open_copy, access):
       authors, title, journal and year are split out of the citation text, so a person
       should check them (the pull request lists them).
   Nothing is looked up or typed from memory: a field that the repository does not state is
   left out.
2. Records. Every parameter record gets "source_ids" (the ids of the sources named in its
   text "source", which stays) and, for pair parameters, a "set" name and "default":
     - src/data/binaries.json: the "replaced" entries of the refitted pairs become ordinary
       records with "default": false right after the current set; a "T_range_K" is also
       stored as "valid": {"T_K": [...]};
     - src/data/kij.json: "set", "default", "source_ids", "valid"; the "replaced" entry
       (tested in test/eos.test.js) stays where it is and gets "set" and "source_ids";
     - src/data/henry.json: "set", "default", "source_ids" (inserted into the hand-formatted
       file without reformatting it);
     - src/data/components.json: "source_ids" on vapour-pressure, UNIQUAC, association, fusion and
       property records, "constants_source_ids" and "omega_source_ids" next to the text;
     - src/data/known-issues.json: "source_ids".
   A record whose text matches no source stops the script with a list (fail loudly).
3. src/data/LICENSES.md: the table between the "sources table" markers is generated from
   sources.json; the text around it (and the license texts) is kept.

Scripts that rewrite these data files (fit_parameters.py, fit_properties.py,
eos_kij_from_chemsep.py, eos_fit_kij.py) drop or do not know these fields; run this script
after them. fit_parameters.py keeps the non-default sets.
"""
import json
from collections import Counter
import re
import sys
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "src" / "data"
VAL = ROOT / "validation" / "data"
SOURCES_FILE = DATA / "sources.json"
LICENSES_FILE = DATA / "LICENSES.md"

KINDS = ["standard", "open-source library", "databank", "thermoml", "open-access article",
         "free supplement", "free copy", "open thesis", "free book", "course notes", "handbook via open compilation"]

# ------------------------------------------------------------------------------------------
# Sources cited in free text. Each field is copied from the file named in the comment.
SEEDS = {
    # src/data/LICENSES.md (ChemSep row); src/data/binaries.json ("ChemSep NRTL databank (via the
    # open-source thermo library)", "DECHEMA-based"); AGENTS.md (link to the thermo library)
    "chemsep-ipd": {
        "title": "ChemSep interaction parameter files for NRTL, UNIQUAC and Wilson",
        "authors": "Harry Kooijman, Ross Taylor",
        "kind": "databank",
        "url": "https://github.com/CalebBell/thermo",
        "access": "Open: Artistic License 2.0 (Copyright Harry Kooijman and Ross Taylor)",
        "license": "Artistic License 2.0",
        "via": "the open-source thermo library",
        "note": "DECHEMA-based (as stated in binaries.json for water + acetic acid).",
    },
    # src/data/kij.json "source" block (name, copy_used, license)
    "chemsep-eos-ipd": {
        "title": "ChemSep interaction parameter files pr.ipd and srk.ipd (DECHEMA Peng-Robinson / Soave-Redlich-Kwong EOS data)",
        "authors": "library created by A. L. Dill (1996) and J. A. Clark (2014), updated by H. Kooijman",
        "kind": "databank",
        "url": "https://github.com/DanWBR/dwsim/tree/windows/DWSIM.Thermodynamics/Assets/ChemSepIPD",
        "access": "Open: Artistic License 2.0, Copyright Harry Kooijman and Ross Taylor",
        "license": "Artistic License 2.0",
        "via": "DWSIM",
    },
    # src/data/components.json property records ("Kooijman and Taylor, ChemSep v8.3, chemsep1.xml
    # (2021), via https://github.com/DanWBR/dwsim (DWSIM.Thermodynamics/Assets/Databases)");
    # src/data/LICENSES.md (UNIQUAC r and q row)
    "chemsep-8.3": {
        "title": "ChemSep pure-component database v8.3 (chemsep1.xml)",
        "authors": "Harry Kooijman, Ross Taylor",
        "year": 2021,
        "kind": "databank",
        "url": "https://github.com/DanWBR/dwsim",
        "access": "Open: Artistic License 2.0",
        "license": "Artistic License 2.0",
        "via": "DWSIM (DWSIM.Thermodynamics/Assets/Databases)",
    },
    # validation/python/fit_properties.py (CHEMSEP2_REF): the compounds not in chemsep1.xml (N-methyl-2-pyrrolidone)
    "chemsep-8.31-2": {
        "title": "ChemSep pure component data 2, v8.31 (chemsep2.xml)",
        "authors": "Harry Kooijman, Ross Taylor",
        "year": 2022,
        "kind": "databank",
        "url": "https://github.com/DanWBR/dwsim",
        "access": "Open: Artistic License 2.0",
        "license": "Artistic License 2.0",
        "via": "DWSIM (DWSIM.Thermodynamics/Assets/Databases)",
    },
    # validation/python/chemsep_solids.py: the solid densities (the maintainer, 2026-11-06: "import the ChemSep 8.32 solid
    # densities as they are, with the version stated per record")
    "chemsep-8.32": {
        "title": "ChemSep pure-component database of ChemSep Lite 8.32 (chemsep1.xml, created 2022-08-30)",
        "authors": "Harry Kooijman, Ross Taylor",
        "year": 2022,
        "kind": "databank",
        "url": "https://github.com/CalebBell/chemicals/blob/master/chemicals/Misc/ChemSep8.32.xml",
        "access": "Open: Artistic License 2.0",
        "license": "Artistic License 2.0",
        "via": "the chemicals library (chemicals/Misc/ChemSep8.32.xml, chemicals 1.5.2)",
    },
    # validation/data/iapws/coolprop_grid.json "source"; src/data/LICENSES.md (CoolProp rows)
    "coolprop": {
        "title": "CoolProp 8.0.0",
        "authors": "Bell, Wronski, Quoilin, Lemort",
        "kind": "open-source library",
        "url": "https://github.com/CoolProp/CoolProp",
        "access": "Open source, MIT",
        "license": "MIT",
        "reference": "Bell, Wronski, Quoilin, Lemort, Ind. Eng. Chem. Res. 53 (2014) 2498",
        "note": "Values from the reference equations of state cited in each record (for example IAPWS-95 for water).",
        "files": ["validation/data/eos/coolprop_reference.json", "validation/report/reference/"],
    },
    # src/data/LICENSES.md (vapour-pressure row: "open-source thermo library (MIT)"); AGENTS.md (link)
    "thermo-library": {
        "title": "thermo, open-source chemical engineering library",
        "kind": "open-source library",
        "url": "https://github.com/CalebBell/thermo",
        "access": "Open source, MIT",
        "license": "MIT",
    },
    # validation/data/pure/measured/webbook.json "source"; src/data/LICENSES.md (WebBook rows)
    "nist-webbook": {
        "title": "NIST Chemistry WebBook, NIST Standard Reference Database 69",
        "kind": "databank",
        "url": "https://webbook.nist.gov/chemistry/",
        "access": "Free to read online (NIST); an allowed source under AGENTS.md rule 1",
        "note": "Values cited per record, not redistributed as a database.",
        "files": ["validation/report/reference/", "validation/data/pure/fusion/webbook_fusion.json", "validation/data/reactions/liquid_formation_webbook.json"],
    },
    # validation/python/formation_data.py (CODATA, CODATA_URL): the reference values of the combustion cycle and the
    # entropies of the elements
    "codata-key-values": {
        "title": "CODATA Key Values for Thermodynamics",
        "authors": "J. D. Cox, D. D. Wagman, V. A. Medvedev",
        "year": 1989,
        "kind": "standard",
        "url": "https://www.codata.info/resources/databases/key1.html",
        "access": "Free to read online (CODATA); the table states: use of these recommended, internally consistent values is encouraged",
        "note": "Hemisphere Publishing Corp., New York, 1989; standard pressure 1 bar.",
    },
    # validation/python/pubchem.py docstring: the identity (formula, structure, CAS) of D-xylose and cis,cis-muconic acid
    "pubchem": {
        "title": "PubChem (compound records: formula, SMILES, InChI)",
        "authors": "National Library of Medicine, National Center for Biotechnology Information",
        "kind": "databank",
        "url": "https://pubchem.ncbi.nlm.nih.gov/",
        "access": "Free to read online; computed descriptors created by NCBI are in the public domain (NCBI policies, https://www.ncbi.nlm.nih.gov/home/about/policies/); deposited material keeps its depositors' terms",
        "note": "Used for the identity of components that the chemicals library files under another stereo form; the "
                "records are stored in validation/data/pure/identity/.",
        "files": ["validation/python/pubchem.py", "validation/data/pure/identity/"],
    },
    # validation/python/thermoml_read.py docstring ("the archive is public, NIST open license"); the
    # pure-component values of validation/python/measured_components.py (proposal 0008, Part B)
    "nist-thermoml-archive": {
        "title": "NIST TRC ThermoML Archive (pure-component data sets of the cited articles)",
        "authors": "NIST Thermodynamics Research Center",
        "kind": "databank",
        "url": "https://trc.nist.gov/ThermoML/",
        "access": "Open: the archive is public, NIST open license (the articles themselves may be subscription-only)",
        "note": "Values cited per article in each record and in validation/data/pure/measured/thermoml_<id>.json.",
        "files": ["validation/data/pure/measured/", "validation/data/sle/"],
    },
    # src/thermo/iapws/if97.js header; src/data/LICENSES.md (IAPWS row)
    "iapws-r7-97": {
        "title": "IAPWS R7-97(2012), Revised Release on the IAPWS Industrial Formulation 1997 for the Thermodynamic Properties of Water and Steam",
        "authors": "International Association for the Properties of Water and Steam",
        "year": 2012,
        "kind": "standard",
        "url": "https://iapws.org/technical-guidance/release/IF97-Rev",
        "access": "Published international standard, free from IAPWS and intended for implementation; equations and coefficients reproduced with citation",
        "files": ["src/thermo/iapws/if97.js", "src/thermo/iapws/steam.js"],
    },
    # src/thermo/iapws/transport.js header
    "iapws-r12-08": {
        "title": "IAPWS R12-08, Release on the IAPWS Formulation 2008 for the Viscosity of Ordinary Water Substance",
        "authors": "International Association for the Properties of Water and Steam",
        "year": 2008,
        "kind": "standard",
        "url": "https://iapws.org/technical-guidance/release/viscosity",
        "access": "Published international standard, free from IAPWS and intended for implementation; equations and coefficients reproduced with citation",
        "files": ["src/thermo/iapws/transport.js"],
    },
    # src/thermo/iapws/transport.js header
    "iapws-r15-11": {
        "title": "IAPWS R15-11, Release on the IAPWS Formulation 2011 for the Thermal Conductivity of Ordinary Water Substance",
        "authors": "International Association for the Properties of Water and Steam",
        "year": 2011,
        "kind": "standard",
        "url": "https://iapws.org/technical-guidance/release/ThCond",
        "access": "Published international standard, free from IAPWS and intended for implementation; equations and coefficients reproduced with citation",
        "files": ["src/thermo/iapws/transport.js"],
    },
    # src/data/heat-transfer.json "source" block (citation, open_copy, access); src/units/heat-exchange.js header
    "lienhard-ahtt-6": {
        "title": "A Heat Transfer Textbook, 6th edition, version 6.00 (19 April 2024)",
        "authors": "J. H. Lienhard V and J. H. Lienhard IV",
        "year": 2024,
        "published": "Phlogiston Press, Cambridge, Massachusetts",
        "kind": "free book",
        "url": "https://ahtt.mit.edu/wp-content/uploads/2024/04/AHTTv600.pdf",
        "access": "Free book: free to download from https://ahtt.mit.edu/ (\"the authors grant you the right to download and print it for your personal use or for non-profit instructional use\", title page verso); its numbers are taken, cited by table and page, not its text or figures (the maintainer, 2026-10-20)",
        "files": ["src/data/heat-transfer.json", "src/units/heat-exchange.js", "src/units/tube-side.js"],
    },
    # src/thermo/liquid-conductivity.js and src/units/tube-side.js headers (proposal 0031, step B1)
    "ramos-pallares-2017-thesis": {
        "title": "The Viscosity and Thermal Conductivity of Heavy Oils and Solvents, PhD thesis",
        "authors": "F. Ramos-Pallares",
        "year": 2017,
        "published": "University of Calgary",
        "kind": "open thesis",
        "doi": "10.11575/PRISM/28417",
        "url": "https://www.ucalgary.ca/eng/ENCH/AER/theses/2017%20PhD%20Thesis%20Francisco%20Ramos%20Pallares.pdf",
        "access": "Open thesis, free to read on the university's site",
        "note": "Li's rule (1976) for the thermal conductivity of liquid mixtures, eqs. (2.76)-(2.77), and the power law, eq. (2.75), p. 50.",
        "files": ["src/thermo/liquid-conductivity.js", "validation/liquid_transport_check.mjs"],
    },
    "le-2026-conductivity-mixtures": {
        "title": "Combined machine learning approaches to predict the thermal conductivity of liquid mixtures",
        "authors": "T. T. Le, C. Nieto-Draghi, V. Lachet, F. D. Sofos, T. E. Karakasidis, B. Creton",
        "year": 2026,
        "published": "Science and Technology for Energy Transition 81 (2026) 15",
        "kind": "open-access article",
        "doi": "10.2516/stet/2026012",
        "url": "https://doi.org/10.2516/stet/2026012",
        "access": "Open access, CC BY 4.0",
        "note": "Eqs. (1)-(2): the rules of Filippov and of Jamieson and Irving, compared with Li's; not used by the engine.",
        "files": ["validation/liquid_transport_check.mjs"],
    },
    "thermoml-bulk-liquid-conductivity": {
        "title": "ThermoML/Data Archive, bulk file ThermoML.v2020-09-30.tgz: measured thermal conductivities and viscosities of liquid mixtures",
        "authors": "National Institute of Standards and Technology",
        "kind": "thermoml",
        "doi": "10.18434/mds2-2422",
        "url": "https://data.nist.gov/od/ds/mds2-2422/ThermoML.v2020-09-30.tgz",
        "access": "NIST open license",
        "note": "Each set names its article; used to compare mixing rules, never fitted.",
        "files": ["validation/data/transport/liquid_conductivity.json"],
    },
    # src/data/liquid-viscosity.json, validation/data/transport/liquid_viscosity.json (docs/decisions/2026-12-30-04-liquid-mixture-viscosity.md)
    "thermoml-bulk-liquid-viscosity": {
        "title": "ThermoML/Data Archive, bulk file ThermoML.v2020-09-30.tgz: measured viscosities of liquid mixtures",
        "authors": "National Institute of Standards and Technology",
        "kind": "thermoml",
        "doi": "10.18434/mds2-2422",
        "url": "https://data.nist.gov/od/ds/mds2-2422/ThermoML.v2020-09-30.tgz",
        "access": "NIST open license",
        "note": "Each set names its article by DOI; the excess viscosities of 240 pairs are fitted to them.",
        "files": ["src/data/liquid-viscosity.json", "validation/data/transport/liquid_viscosity.json"],
    },
    "howard-1958-acetone-water": {
        "title": "The viscosity of acetone-water solutions up to their normal boiling points",
        "authors": "K. S. Howard, R. A. McAllister",
        "year": 1958,
        "published": "A.I.Ch.E. Journal 4 (1958) 362-366",
        "kind": "free copy",
        "doi": "10.1002/aic.690040326",
        "url": "https://texashistory.unt.edu/ark:/67531/metapth1202959/",
        "access": "Reprint as Lamar State College of Technology Research Series, Paper No. 15, free to read on The Portal to Texas History",
        "note": "Table 1, p. 365.",
        "files": ["src/data/liquid-viscosity.json", "validation/data/transport/liquid_viscosity.json"],
    },
    "koohyar-2012-acids-water": {
        "title": "Investigation on thermodynamic properties for binary systems of water + formic, acetic, trichloroacetic, lactic, and citric acid at T = 292.15 K and atmospheric pressure",
        "authors": "F. Koohyar, H. Ghasemnejad-Bosra, M. Sharifirad",
        "year": 2012,
        "published": "Studia UBB Chemia 57(4) (2012) 217-231",
        "kind": "open-access article",
        "url": "https://studia.reviste.ubbcluj.ro/index.php/chemia/issue/download/769/2349",
        "access": "Free to read on the journal's site",
        "note": "Table 1, pp. 219-220: formic and acetic acid.",
        "files": ["src/data/liquid-viscosity.json", "validation/data/transport/liquid_viscosity.json"],
    },
    "ornok-2024-viscosity-models": {
        "title": "Viscosity for Some Organic Binary Liquid Systems: A Theoretical Study on Correlative Modeling",
        "authors": "H. M. Ornok, M. N. Ullah, M. M. H. Rocky, F. I. Chowdhury, S. Akhtar",
        "year": 2024,
        "published": "J. Appl. Sci. Process Eng. 11(2) (2024) 153",
        "kind": "open-access article",
        "doi": "10.33736/jaspe.6493.2024",
        "url": "https://publisher.unimas.my/ojs/index.php/JASPE/article/view/6493",
        "access": "Open access, CC BY-NC-SA 4.0; one equation is taken, cited, not its text",
        "note": "The Grunberg-Nissan equation, eq. (1). No numbers taken.",
        "files": ["src/thermo/liquid-viscosity.js"],
    },
    "majstorovic-2016-thesis": {
        "title": "Experimental measuring and modelling of thermodynamic properties of multicomponent liquid mixtures of esters and alcohols present in vine production, PhD thesis (in Serbian)",
        "authors": "D. Majstorovic",
        "year": 2016,
        "published": "University of Belgrade",
        "kind": "open thesis",
        "url": "https://phaidrabg.bg.ac.rs/open/o:15768",
        "access": "Open thesis, free to read in the university's repository",
        "note": "ASOG-VISCO, eqs. (6.14)-(6.20), Tables 6.4 and 6.5, pp. 85-87: compared, not used by the engine.",
        "files": ["validation/liquid_viscosity_rules.mjs"],
    },
    "gervasi-2020-aiomfac-visc": {
        "title": "A predictive group-contribution model for the viscosity of aqueous organic aerosol",
        "authors": "N. R. Gervasi, D. O. Topping, A. Zuend",
        "year": 2020,
        "published": "Atmos. Chem. Phys. 20 (2020) 2987-3008",
        "kind": "open-access article",
        "doi": "10.5194/acp-20-2987-2020",
        "url": "https://acp.copernicus.org/articles/20/2987/2020/acp-20-2987-2020.pdf",
        "access": "Open access, CC BY 4.0",
        "note": "Eqs. (1)-(9), pp. 2989-2991: compared, not used by the engine.",
        "files": ["validation/liquid_viscosity_rules.mjs"],
    },
    "karunarathne-2019-eyring-nrtl": {
        "title": "Applicability of NRTL Model for Prediction of the Viscosity of Alkanolamine + Water Mixtures",
        "authors": "S. S. Karunarathne, L. E. Oi",
        "year": 2019,
        "published": "Proceedings of SIMS 60 (2019)",
        "kind": "open-access article",
        "doi": "10.3384/ecp2017073",
        "url": "https://ep.liu.se/ecp/170/011/ecp19170011.pdf",
        "access": "Open access, free to read at Linkoping University Electronic Press",
        "note": "Eyring's equation with an excess energy, eqs. (1)-(3): compared, not used by the engine.",
        "files": ["validation/liquid_viscosity_rules.mjs"],
    },
    "deng-2021-glycol-conductivity": {
        "title": "Thermal Conductivity of 1,2-Ethanediol and 1,2-Propanediol Binary Aqueous Solutions at Temperature from 253 K to 373 K",
        "authors": "C. Deng, K. Zhang",
        "year": 2021,
        "published": "Int. J. Thermophys. (2021)",
        "kind": "free copy",
        "doi": "10.1007/s10765-021-02837-6",
        "url": "https://arxiv.org/pdf/1711.07189",
        "access": "The authors' manuscript, free to read on arXiv",
        "note": "Tables 5 and 6; a test of Li's rule, never fitted.",
        "files": ["validation/data/transport/liquid_conductivity.json"],
    },
    "ogiwara-1982-alcohols": {
        "title": "Thermal conductivities of liquid alcohols and their binary mixtures",
        "authors": "K. Ogiwara, Y. Arai, S. Saito",
        "year": 1982,
        "published": "J. Chem. Eng. Japan 15 (1982) 335-342",
        "kind": "open-access article",
        "doi": "10.1252/jcej.15.335",
        "url": "https://www.jstage.jst.go.jp/article/jcej1968/15/5/15_5_335/_pdf",
        "access": "Free to read on J-STAGE",
        "note": "Tables 3 to 6; a test of Li's rule, never fitted.",
        "files": ["validation/data/transport/liquid_conductivity.json"],
    },
    "ogiwara-1985-hydrocarbons-alcohols": {
        "title": "Thermal conductivities of liquids and their mixtures for hydrocarbons and alcohols",
        "authors": "K. Ogiwara, Y. Arai, S. Saito",
        "year": 1985,
        "published": "J. Chem. Eng. Japan 18 (1985) 273",
        "kind": "open-access article",
        "doi": "10.1252/jcej.18.273",
        "url": "https://www.jstage.jst.go.jp/article/jcej1968/18/3/18_3_273/_pdf",
        "access": "Free to read on J-STAGE",
        "note": "Table 1; a test of Li's rule, never fitted.",
        "files": ["validation/data/transport/liquid_conductivity.json"],
    },
    "nptel-exchanger-design": {
        "title": "Chemical Engineering Design II, module 1: process design of heat exchangers",
        "authors": "NPTEL (Indian Institutes of Technology and Indian Institute of Science)",
        "kind": "course notes",
        "url": "https://archive.nptel.ac.in/content/storage2/courses/103103027/pdf/mod1.pdf",
        "access": "Free course, CC BY-NC-SA (stated on nptel.ac.in); one number is taken, cited, not its text",
        "note": "Step 6, p. 14: a liquid slower than 1 m/s in the tubes asks for more passes.",
        "files": ["src/units/tube-side.js"],
    },
    "army-tm-5-811-6": {
        "title": "Electric Power Plant Design, Technical Manual TM 5-811-6",
        "authors": "U.S. Department of the Army",
        "year": 1984,
        "kind": "free book",
        "url": "https://armypubs.army.mil/epubs/DR_pubs/DR_a/pdf/web/tm5_811_6.pdf",
        "access": "A work of the U.S. government: \"public property and not subject to copyright\" (its title page)",
        "note": "Water velocities in condenser tubes: text p. 3-35 and Table 3-12, p. 3-36.",
        "files": ["src/units/tube-side.js"],
    },
    # src/units/heat-exchange.js header (Lamé, § 80, eqns. (22)-(23), the Internet Archive copy)
    "lame-1852": {
        "title": "Leçons sur la théorie mathématique de l'élasticité des corps solides",
        "authors": "G. Lamé",
        "year": 1852,
        "kind": "free book",
        "url": "https://archive.org/details/leonssurlathori05lamgoog",
        "access": "Public domain (1852); scanned copy on the Internet Archive",
        "files": ["src/units/heat-exchange.js"],
    },
    # src/units/units.js header (the pump's typical efficiency)
    "ncsu-ag-452-6": {
        "title": "Pumping plant performance, N.C. Cooperative Extension AG-452-6 (1996, revised 2024)",
        "authors": "R. Evans, R. E. Sneed, J. H. Hunt",
        "year": 1996,
        "kind": "open-access article",
        "url": "https://content.ces.ncsu.edu/pumping-plant-performance",
        "access": "Free to read online (N.C. Cooperative Extension); one number is taken, cited, not its text",
        "files": ["src/units/units.js"],
    },
    # src/units/units.js header (the range of pump efficiencies)
    "doe-pumping-2006": {
        "title": "Improving Pumping System Performance: A Sourcebook for Industry, 2nd edition",
        "authors": "U.S. Department of Energy, Industrial Technologies Program, and the Hydraulic Institute",
        "year": 2006,
        "kind": "free book",
        "url": "https://www.energy.gov/sites/prod/files/2014/05/f16/pump.pdf",
        "access": "A work of the U.S. government, free to read (DOE/GO-102006-2079)",
        "files": ["src/units/units.js"],
    },
    # src/thermo/henry.js header; src/data/henry.json; src/data/LICENSES.md (Henry row)
    "iapws-g7-04": {
        "title": "IAPWS G7-04, Guideline on the Henry's constant and vapor-liquid distribution constant for gases in H2O and D2O at high temperatures",
        "authors": "International Association for the Properties of Water and Steam",
        "year": 2004,
        "kind": "standard",
        "url": "http://www.iapws.org",
        "access": "IAPWS: publication in whole or in part allowed with attribution to IAPWS",
        "files": ["src/thermo/henry.js"],
    },
    # src/data/henry.json (water vapour pressure: "transcribed from the open-source iapws Python
    # package 1.5.5"); src/thermo/iapws/if97.js (link); validation/python/make_iapws_fixtures.py (GPL-3.0)
    "iapws-python": {
        "title": "iapws Python package 1.5.5",
        "kind": "open-source library",
        "url": "https://github.com/jjgomera/iapws",
        "access": "Open source, GPL-3.0",
        "license": "GPL-3.0",
        "note": "Implements the IAPWS releases and guidelines; used to transcribe and cross-check coefficients of the standards, which are cited themselves.",
    },
    # validation/python/reference_fug.py (docstring): the equation forms of the shortcut column (proposal 0015, W7)
    "dwsim-shortcut-column": {
        "title": "DWSIM shortcut column (Fenske, Underwood, Gilliland in Eduljee's form), source file ShortcutColumn.vb",
        "authors": "D. Medeiros and contributors",
        "kind": "open-source library",
        "url": "https://github.com/DanWBR/dwsim/blob/windows/DWSIM.UnitOperations/UnitOperations/ShortcutColumn.vb",
        "access": "Open source, GPL-3.0 (read 2026-10-29)",
        "license": "GPL-3.0",
        "note": "The forms of the Fenske, Underwood and Gilliland (Eduljee) equations and of the feed-stage rule, read in the code; "
                "CHEPTA's reference is written anew from the equations. No numbers taken.",
        "files": ["validation/python/reference_fug.py"],
    },
    # the complete benchmark column of milestone M2a (validation/data/columns/B2-chemsep-benzene-toluene.json, W7)
    "kooijman-taylor-2006-chemsep-book": {
        "title": "The ChemSep Book, 2nd edition",
        "authors": "H. A. Kooijman, R. Taylor",
        "year": 2006,
        "kind": "free book",
        "url": "http://www.chemsep.org/downloads/docs/book2.pdf",
        "access": "Public domain ('This publication is public domain', p. 2 of the PDF); read 2026-10-29",
        "license": "Public domain",
        "note": "Section 1.2, the benzene + toluene column, and its results in section 1.3 (Figures 1.18 to 1.21, pp. 19-20): "
                "the setup and the published stage temperatures, flows and compositions, transcribed into the benchmark case. "
                "Section 1.3.3, pp. 26-31 (eqs. 1.8 to 1.17): the McCabe-Thiele construction of the Column workspace. "
                "Section 1.6.7, 'Absorber Design', Table 1.4 (pp. 42-43; read 2026-10-30): the ammonia absorber's gas and its "
                "K-value and enthalpy polynomials, transcribed into the absorber cases H2 and H3 (the book prints no solution).",
        "files": ["src/ui/column-mccabe.js", "validation/data/columns/B2-chemsep-benzene-toluene.json",
                  "validation/data/columns/absorber-stripper/cases.json", "src/thermo/activity/wilson.js"],
    },
    # predicted liquid heat capacities (validation/python/predict_cp.py, proposal 0009 step 5)
    # the solubility of CO2 in water against the Henry components (validation/data/henry/co2_water_carroll1991.json,
    # proposal 0017)
    "carroll1991-co2-water": {
        "title": "The Solubility of Carbon Dioxide in Water at Low Pressure",
        "authors": "J. J. Carroll, J. D. Slupsky, A. E. Mather",
        "year": 1991,
        "published": "J. Phys. Chem. Ref. Data 20 (1991) 1201-1209",
        "doi": "10.1063/1.555900",
        "kind": "open-access article",
        "url": "https://srd.nist.gov/JPCRD/jpcrd427.pdf",
        "access": "Free to read: reprint hosted by NIST (Standard Reference Data); read 2026-11-04",
        "license": "Copyright the U.S. Secretary of Commerce, assigned to AIP and ACS; free to read",
        "note": "Table 3, p. 1208: the solubility of CO2 in water at total pressures of 101.325 and 500 kPa, 10 to 80 degC, "
                "calculated by the authors from their Henry's-law correlation of about 100 measured investigations; "
                "transcribed as printed. A check of CHEPTA's Henry components (IAPWS G7-04), not a parameter source.",
        "files": ["validation/data/henry/co2_water_carroll1991.json"],
    },
    "ruzicka-domalski-1993": {
        "title": "Estimation of the Heat Capacities of Organic Liquids as a Function of Temperature using Group "
                 "Additivity. I. Hydrocarbon Compounds; II. Compounds of Carbon, Hydrogen, Halogens, Nitrogen, Oxygen, and Sulfur",
        "authors": "V. Ruzicka Jr., E. S. Domalski",
        "year": 1993,
        "published": "J. Phys. Chem. Ref. Data 22 (1993) 597-618 and 619-657",
        "doi": "10.1063/1.555924",
        "kind": "open-access article",
        "url": "https://srd.nist.gov/jpcrdreprint/1.555924.pdf",
        "access": "Free to read: reprints hosted by NIST (Standard Reference Data), part I at https://srd.nist.gov/jpcrdreprint/1.555923.pdf",
        "license": "Copyright AIP for NIST; free to read",
        "note": "Group parameters transcribed from the page images into validation/data/gc/ruzicka_domalski_1993.json; tier predicted.",
    },
    # the dimerization constant of formic acid (validation/python/dimerization.py)
    "chao-zwolinski-1978": {
        "title": "Ideal gas thermodynamic properties of methanoic and ethanoic acids",
        "authors": "J. Chao, B. J. Zwolinski",
        "year": 1978,
        "published": "J. Phys. Chem. Ref. Data 7 (1978) 363-377",
        "doi": "10.1063/1.555571",
        "kind": "open-access article",
        "url": "https://srd.nist.gov/jpcrdreprint/1.555571.pdf",
        "access": "Free to read: reprint hosted by NIST (Standard Reference Data)",
        "license": "Copyright AIP for NIST; free to read",
        "note": "Dimerization constants of formic acid, Table 8, transcribed into validation/data/association/formic-acid_chao1978.json; matched by the authors to the measured vapour densities of Coolidge (1928).",
    },
    # src/data/henry.json (ethylene); src/data/LICENSES.md
    "sander2023-henry": {
        "title": "Compilation of Henry's law constants (version 5.0.0) for water as solvent",
        "authors": "R. Sander",
        "year": 2023,
        "published": "Atmos. Chem. Phys. 23 (2023) 10901-12440",
        "kind": "open-access article",
        "doi": "10.5194/acp-23-10901-2023",
        "url": "https://henrys-law.org/henry/casrn/74-85-1",
        "access": "Open access, CC BY 4.0",
        "license": "CC BY 4.0",
    },
    # validation/data/azeotropes_101kPa.json and water_ethyl-acetate_azeotrope_101kPa.json "source";
    # src/data/LICENSES.md (azeotrope rows)
    "wikipedia-azeotrope-tables": {
        "title": "Azeotrope tables (Wikipedia)",
        "kind": "handbook via open compilation",
        "url": "https://en.wikipedia.org/wiki/Azeotrope_tables",
        "access": "Open (CC BY-SA text; handbook values)",
        "license": "CC BY-SA",
        "original": "Lange's Handbook of Chemistry (10th ed., 1961) and the CRC Handbook of Chemistry and Physics (44th ed., 1962)",
        "note": "Secondary compilation. Used as test references, and as one weighted fit target for water + ethyl acetate because no open finite-concentration VLE data for that pair was found; to be replaced by open primary data.",
    },
    # validation/data/water_ethylene_glycol_760mmHg.json "source"
    "wikipedia-ethylene-glycol-data": {
        "title": "Ethylene glycol (data page), Wikipedia: vapor-liquid equilibrium table for ethylene glycol/water at 760 mmHg",
        "kind": "handbook via open compilation",
        "url": "https://en.wikipedia.org/wiki/Ethylene_glycol_(data_page)",
        "access": "Open (CC BY-SA text; the numbers are compiled experimental data)",
        "license": "CC BY-SA",
        "note": "Secondary compilation with visible scatter. To be replaced by an open primary source.",
    },
    # src/equilibrium/envelope.js (the equations of the phase-envelope continuation, as its code writes them)
    "thermopack": {
        "title": "thermopack: thermodynamic model library, src/saturation.f90 (sat_fun_newton) and src/saturation_curve.f90 (newton_extrapolate)",
        "authors": "SINTEF Energy Research and the thermotools contributors",
        "kind": "open-source library",
        "url": "https://github.com/thermotools/thermopack",
        "access": "Open: Apache License 2.0",
        "license": "Apache License 2.0",
        "note": "Cited for the equations of the phase-envelope continuation in ln K, ln T, ln P (after Michelsen 1980); no numbers taken.",
    },
    # src/units/units.js (the compressor's and expander's typical isentropic efficiencies)
    "netl-qgess-2019": {
        "title": "Quality Guidelines for Energy System Studies: Process Modeling Design Parameters, NETL-PUB-22478 (June 2019)",
        "authors": "U.S. Department of Energy, National Energy Technology Laboratory",
        "kind": "free book",
        "url": "https://netl.doe.gov/projects/files/QualityGuidelinesforEnergySystemStudiesProcessModelingDesignParameters_062819.pdf",
        "access": "Free to read; a work of the U.S. government (public domain)",
        "license": "Public domain (U.S. government work)",
        "note": "Typical isentropic efficiencies: single-stage syngas recycle compressors 84 % (Exhibit 4-8, p. 23) and 75 % (Exhibit 5-7, p. 47), the lower taken for the compressor; boiler feed water pump turbine 80 % (Exhibit 4-3, p. 17) for the expander.",
    },
    # src/sizing/sizing.js header (the vertical drum: the K fit, the heights, the security factor 0.85)
    "fermeglia-flash-2021": {
        "title": "Single stage thermal separation: flash (Separation Processes course slides, 22 March 2021), slides 81-88: flash drum design",
        "authors": "M. Fermeglia, Department of Engineering and Architecture, University of Trieste",
        "year": 2021,
        "kind": "course notes",
        "url": "https://moodle2.units.it/pluginfile.php/389467/mod_resource/content/3/01_Flash.pdf",
        "access": "Free to read on the University of Trieste's course site; its equations and constants are taken, cited by slide, not its text or figures",
        "note": "The K fit of slide 83 (A to E), checked against the chart of the same slide read by pixel position (within 7 %, test/sizing.test.js).",
        "files": ["src/sizing/sizing.js", "validation/python/reference_sizing.py"],
    },
    # src/units/columns/engine.js (TURNDOWN) and src/units/columns/hydraulics.js (Fair's method, the column diameter)
    "fermeglia-staged-2021": {
        "title": "Staged column design (Separation Processes course slides, 19 April 2021): slides 28 and 35-54, tray geometry, Fair's method for the flooding velocity and its chart, the column diameter, Table 6.2 (turndown)",
        "authors": "M. Fermeglia, Department of Engineering and Architecture, University of Trieste",
        "year": 2021,
        "kind": "course notes",
        "url": "https://moodle2.units.it/pluginfile.php/395399/mod_resource/content/1/09_StagedColumnDesign.pdf",
        "access": "Free to read on the University of Trieste's course site; its equations and constants are taken, cited by slide, and values read off its chart, not its text or figures",
        "note": "Slide 37: Fair's chart of K_n,fl (m/s) against the flow parameter for tray spacings 0.15-0.9 m, READ OFF THE GRAPH by pixel position (validation/data/sizing/fair_chart_fermeglia2021.json); slide 38: u_n,fl = K_n,fl K1 K2 K3 K4 sqrt((rho_l - rho_v)/rho_v), K1 = (sigma/20)^0.2, K2 = (10 Ah/Aa)^0.44 below Ah/Aa = 0.1, K3 = 0.9 above 6 mm holes; slide 39: K5 = 0.8 to start; slide 44: A_net = eta pi D^2/4, eta 0.85-0.95; slides 45-47: the worked example (n-hexane, 24 in trays, D = 11.03 ft); slide 50: the operating fraction of flooding typically 0.65 to 0.90; slide 54 (Table 6.2, reproduced from a textbook the slide does not name): turndown ratios, sieve trays 2, valve trays 4, bubble-cap trays 5. Read 2026-10-29 and 2026-10-30.",
        "files": ["src/units/columns/engine.js", "src/units/columns/hydraulics.js", "validation/python/reference_column_diameter.py", "test/column-hydraulics.test.js"],
    },
    # the open worked example of acetic acid dehydration (validation/data/columns/acid/cases.json, cases K2 and K4)
    "pirola-2013-acetic-acid-distillation": {
        "title": "Heterogeneous distillation of the system water-acetic acid-p-xylene: study of its fluid phase equilibria, micro-pilot column experimental results and computer simulation, Chemical Engineering Transactions 32, 1897-1902",
        "authors": "C. Pirola, F. Galli, C. L. Bianchi, G. Carvoli",
        "year": 2013,
        "kind": "open-access article",
        "doi": "10.3303/CET1332317",
        "url": "https://www.aidic.it/cet/13/32/317.pdf",
        "access": "Free to read on the publisher's site (Chemical Engineering Transactions, an open-access journal of AIDIC; copyright 2013 AIDIC Servizi S.r.l.); read 2026-11-11",
        "note": "Section 4 and Table 3, p. 1901: the direct distillation column T1 of water + acetic acid without entrainer, simulated by the authors "
                "with PRO/II (Lyngby modified UNIFAC, Hayden-O'Connell): 8 ideal stages, 26.62 kmol/h of an equimolar feed, reflux ratio 5.7, "
                "distillate 17.7 kmol/h with x(acetic acid) 0.26, residue 8.9 kmol/h with x(water) 0.02. A simulation's results, compared as an "
                "agreement between two property methods; not measured data, and nothing is fitted to them.",
        "files": ["validation/data/columns/acid/cases.json", "test/columns-acid.test.js"],
    },
    # src/units/membrane.js (the Membrane block) and src/sizing/sizing.js (membraneArea)
    "aziaba-2022-membrane": {
        "title": "Design of a gas permeation and pervaporation membrane model for an open source process simulation tool",
        "authors": "K. Aziaba, C. Jordan, B. Haddadi, M. Harasek",
        "year": 2022,
        "kind": "open-access article",
        "citation": "Membranes 12 (2022) 1186",
        "doi": "10.3390/membranes12121186",
        "url": "https://europepmc.org/article/PMC/PMC9784710",
        "access": "Open access, CC BY 4.0; read in its full text at Europe PMC (PMC9784710)",
        "license": "CC BY 4.0",
        "note": "Equations (1)-(3) (the local flux, the area of a hollow-fibre module, the stage cut), the assumptions of section 1.3 and the cells of section 4.1.3; Table 1, the inputs of test cases 2 (Sada et al. 1992, CO2, O2, N2) and 3 (Chowdhury et al. 2005, H2, N2, CH4, Ar), used as printed. Its comparisons are figures only, not used as numbers. Read 2026-11-03.",
        "files": ["src/units/membrane.js", "src/sizing/sizing.js", "validation/python/reference_membrane.py", "test/membrane.test.js", "examples/membrane-co2.chepta.json"],
    },
    "binous-2006-gas-permeation": {
        "title": "Gas permeation computations with Mathematica",
        "authors": "H. Binous",
        "year": 2006,
        "kind": "open-access article",
        "citation": "Chemical Engineering Education 40 (2006) 140-144",
        "url": "https://journals.flvc.org/cee/article/view/122538",
        "access": "Free to read on the journal's archive (Florida Virtual Campus)",
        "note": "Worked examples: the ternary mixture by complete mixing (p. 140-141) and oxygen from air by complete mixing, cross flow, counter-current and co-current flow (p. 141-144), with the areas and compositions it prints (from Geankoplis's examples 13.4-2 and 13.5-1, whose book is not open and not used). Read 2026-11-03.",
        "files": ["validation/python/reference_membrane.py", "test/membrane.test.js"],
    },
    # src/units/columns/hydraulics.js (the liquid's surface tension on a tray)
    "chemicals-surface-tension-mixture": {
        "title": "chemicals.interface.Winterfeld_Scriven_Davis, the first-ranked rule of thermo's SurfaceTensionMixture (chemicals 1.5.2, thermo 0.6.1)",
        "authors": "C. Bell and contributors",
        "kind": "open-source library",
        "url": "https://github.com/CalebBell/chemicals/blob/master/chemicals/interface.py",
        "access": "Open source, MIT",
        "license": "MIT",
        "note": "sigma = sum_i sum_j (x_i V_i)(x_j V_j) sqrt(sigma_i sigma_j) / V^2, V = sum x_i V_i (Winterfeld, Scriven and Davis, AIChE J. 24 (1978) 1010, paywalled and not used); the library states it for nonaqueous mixtures (3-4 % AARD on 107 binaries). Its docstring example (0.02496738845043982 N/m) is a test. Read 2026-10-30.",
        "files": ["src/units/columns/hydraulics.js", "validation/python/reference_column_diameter.py"],
    },
    # src/sizing/sizing.js header (the K fit in ft/s, h_v and h_f with the feed line, the 2 min residence time)
    "ou-che4253-flash": {
        "title": "ChE 4253 Design I: Flash drum design (2013) and Flash and tray design examples (2018)",
        "authors": "M. Bagajewicz, School of Chemical, Biological and Materials Engineering, University of Oklahoma",
        "year": 2018,
        "kind": "course notes",
        "url": "https://www.ou.edu/class/che-design/Design&Safety-2018/Flash%20and%20Column%20Design%20Exercises.pdf",
        "access": "Free to read on the University of Oklahoma's course site (also https://ou.edu/class/che-design/design%201-2013/Flash%20Design.pdf); its rules and worked example are cited, not its text",
        "note": "The worked example takes log10 in place of ln in the K fit (K = 0.2365 instead of 0.347 ft/s) and 0.30103 m per ft; test/sizing.test.js reproduces its arithmetic and says so.",
        "files": ["src/sizing/sizing.js", "test/sizing.test.js"],
    },
    # src/sizing/sizing.js header (the horizontal drum)
    "coker-ogj-1993": {
        "title": "Computer program enhances guidelines for gas-liquid separator designs",
        "authors": "A. K. Coker",
        "year": 1993,
        "published": "Oil & Gas Journal, 10 May 1993",
        "kind": "open-access article",
        "url": "https://www.ogj.com/home/article/17222980/computer-program-enhances-guidelines-for-gas-liquid-separator-designs",
        "access": "Free to read on the publisher's site (ogj.com); three rules are taken, quoted, not its text",
        "note": "K_H = 1.25 K_V; the vapour in 15-25 % of the cross-section (20 % taken); a vapour space of at least 20 % of D or 12 in; the procedure starts from L/D = 3.",
        "files": ["src/sizing/sizing.js"],
    },
    # src/sizing/sizing.js header (the decanter)
    "albayati-decanters": {
        "title": "Liquid-liquid separators (lecture notes)",
        "authors": "S. D. Al-Bayati, Biochemical Engineering Department, Al-Khwarizmi College of Engineering, University of Baghdad",
        "kind": "course notes",
        "url": "https://uomus.edu.iq/img/lectures21/MUCLecture_2024_4232530.pdf",
        "access": "Free to read on a university site (uomus.edu.iq); its equations, design values and worked examples are cited, not its text",
        "note": "Stokes' law with 150 um drops, capped at 4e-3 m/s; the interface width of a horizontal vessel; the dispersion band 10 % of the height; examples 1 and 2 (test/sizing.test.js; example 2 writes the inlet flow as 2.932e-3 m3/s where its numbers give 8.49e-3).",
        "files": ["src/sizing/sizing.js", "test/sizing.test.js"],
    },
    # the flash of salt solutions (proposal 0035, step E4)
    "ineel-2003-pitzer-acids": {"title": "Thermodynamic Phase and Chemical Equilibrium at 0-110 degC for the H+-K+-Na+-Cl--H2O System up to 16 Molal and the HNO3-H2O System up to 20 Molal Using an Association-Based Pitzer Model Compatible with ASPEN Plus", "authors": "T. T. Nichols, D. D. Taylor", "published": "report INEEL/EXT-03-01167, Idaho National Engineering and Environmental Laboratory (2003)", "year": 2003, "kind": "free copy", "doi": "10.2172/819868", "url": "https://www.osti.gov/servlets/purl/819868", "access": "U.S. government report, free to read", "note": "The pressures of HNO3 over boiling acid that it quotes (Ellis and Thwaites 1957, Table 17) are fitted; its other measured values are tests only. Its constant of HCl (eqn 13) was used until step E5.", "files": ["validation/data/electrolytes/solubility_measured.json", "src/data/ion-gases.json", "validation/data/electrolytes/flash_measured.json"]},
    "thermoml-archive": {"title": "ThermoML/Data Archive", "authors": "National Institute of Standards and Technology", "published": "ThermoML.v2020-09-30.tgz", "year": 2020, "kind": "thermoml", "doi": "10.18434/mds2-2422", "url": "https://data.nist.gov/od/ds/mds2-2422/ThermoML.v2020-09-30.tgz", "access": "NIST open license", "note": "Heat capacities, densities, viscosities and heat conductivities of salt solutions; each set names its article in the file.", "files": ["validation/data/electrolytes/solution_properties_thermoml.json", "validation/data/electrolytes/solution_properties_left_out.json", "validation/data/electrolytes/solution_properties_tests.json", "src/data/solution-properties.json", "validation/data/electrolytes/solubility_measured.json", "validation/data/electrolytes/heats_measured.json", "src/data/ions.json"]},
    "arvidsson-2021-flue-gas": {"title": "Modelling and Evaluation of a Waste Incineration Flue Gas Treatment Process", "authors": "S. Arvidsson", "published": "Thesis, Department of Chemical Engineering, Lund University, with Sysav Industri AB (2021)", "year": 2021, "kind": "open thesis", "url": "https://lup.lub.lu.se/student-papers/record/9073569/file/9073570.pdf", "access": "Free to read (Lund University student papers)", "note": "Printed report of an HCl scrubber simulated with another program (electrolyte NRTL, 10 stages): a check of columns with ions, in no fit.", "files": ["validation/data/electrolytes/ion_columns_published.json"]},
    "norsund-2023-sulfite-scrubbers": {"title": "Sulfite Oxidation in Wet Flue Gas Scrubbers", "authors": "D. Norsund", "published": "Master's thesis, Department of Space, Earth and Environment, Chalmers University of Technology (2023)", "year": 2023, "kind": "open thesis", "url": "https://odr.chalmers.se/bitstreams/386e18ab-9c02-42c6-846a-99820e4f3153/download", "access": "Free to read (Chalmers Open Digital Repository)", "note": "Two caustic scrubbers for SO2 simulated with another program: a check of columns with ions, in no fit.", "files": ["validation/data/electrolytes/ion_columns_published.json"]},
    "wickramanayake-1992-ammonia-stripping": {"title": "Water Quality and Scale Evaluation of Ammonia Removal from Wastewater by Steam Stripping", "authors": "G. B. Wickramanayake and others", "published": "Project summary EPA/600/S2-91/046, U.S. Environmental Protection Agency (1992)", "year": 1992, "kind": "standard", "url": "https://nepis.epa.gov/Exe/ZyPDF.cgi/30003U4A.PDF?Dockey=30003U4A.PDF", "access": "A work of the U.S. government, free to read", "note": "Measured removal of ammonia in a packed column: a check of columns with ions, in no fit.", "files": ["validation/data/electrolytes/ion_columns_published.json"]},
    "laggis-1974-nitric-acid": {"title": "Pilot Plant Nitric Acid Recovery by Distillation of Condensate Waste", "authors": "E. G. Laggis", "published": "Oak Ridge Y-12 Plant, Union Carbide, for the U.S. Atomic Energy Commission (1974), OSTI 4274301", "year": 1974, "kind": "standard", "url": "https://www.osti.gov/servlets/purl/4274301", "access": "A report for the U.S. government, free to read (OSTI)", "note": "Measured nitric acid distillation: a check of columns with ions, in no fit.", "files": ["validation/data/electrolytes/ion_columns_published.json"]},
    "tsai-2010-structured-packing": {"title": "Mass Transfer Area of Structured Packing", "authors": "R. E. Tsai", "published": "Dissertation, University of Texas at Austin (2010)", "year": 2010, "kind": "open thesis", "url": "https://sites.utexas.edu/rochelle/files/2015/02/Mass_Transfer_Area_of_Structured_Packing.pdf", "access": "Free to read (University of Texas)", "note": "Measured CO2 uptake of 0.1 mol/L caustic in a packed column: why equilibrium stages take up too much CO2.", "files": ["validation/data/electrolytes/ion_columns_published.json"]},
    "parker-1965": {"title": "Thermal Properties of Aqueous Uni-univalent Electrolytes", "authors": "V. B. Parker", "published": "NSRDS-NBS 2, National Bureau of Standards (1965)", "year": 1965, "kind": "standard", "url": "https://nvlpubs.nist.gov/nistpubs/Legacy/NSRDS/nbsnsrds2.pdf", "access": "A work of the U.S. government, free to read", "note": "Heats of dilution, heat capacities and heats of neutralisation of 1:1 electrolytes; the temperature terms of the ion pairs are fitted to them.", "files": ["validation/data/electrolytes/heats_measured.json", "src/data/pitzer.json", "src/data/ions.json", "validation/data/electrolytes/strong_solutions.json", "src/data/strong-solutions.json"]},
    "rogers-pitzer-1981": {"title": "High temperature thermodynamic properties of aqueous sodium sulfate solutions", "authors": "P. S. Z. Rogers, K. S. Pitzer", "published": "Lawrence Berkeley Laboratory (1981)", "year": 1981, "kind": "free copy", "url": "https://escholarship.org/uc/item/0h16k3xc", "access": "Report of a U.S. government laboratory, free to read at eScholarship and CORE", "note": "Measured heat capacities, 31 to 202 degC (Table I), read in the text of the report held by CORE.", "files": ["validation/data/electrolytes/heats_measured.json", "src/data/ions.json"]},
    "craig-vinal-1940": {"title": "Thermodynamic properties of sulfuric-acid solutions and their relation to the electromotive force and heat of reaction of the lead storage battery", "authors": "D. N. Craig, G. W. Vinal", "published": "J. Research Natl. Bur. Standards 24 (1940) 475-490", "year": 1940, "kind": "free copy", "url": "https://nvlpubs.nist.gov/nistpubs/jres/24/jresv24n4p475_A1b.pdf", "access": "A work of the U.S. government, free to read", "note": "Heat of dilution and heat capacity of sulfuric acid; tests only.", "files": ["validation/data/electrolytes/heats_measured.json"]},
    "openstax-chemistry-2e": {"title": "Chemistry 2e, section 5.2, example 5.5", "authors": "P. Flowers, K. Theopold, R. Langley, W. R. Robinson", "published": "OpenStax (2019)", "kind": "free book", "url": "https://openstax.org/books/chemistry-2e/pages/5-2-calorimetry", "access": "CC BY 4.0", "note": "Neutralisation in a cup, 22.0 to 28.9 degC; a test only.", "files": ["test/electrolyte-heats.test.js"]},
    "haas-1976-brine": {"title": "Physical Properties of the Coexisting Phases and Thermochemical Properties of the H2O Component in Boiling NaCl Solutions", "authors": "J. L. Haas, Jr.", "published": "U.S. Geological Survey Bulletin 1421-A (1976)", "year": 1976, "kind": "free copy", "url": "https://pubs.usgs.gov/bul/1421a/report.pdf", "access": "U.S. government report, free to read", "note": "Tests only.", "files": ["validation/data/electrolytes/salt_crystals_checks.json", "validation/data/electrolytes/flash_measured.json"]},
    "paranjpe-1918": {"title": "The Vapour Pressures of Concentrated Solutions", "authors": "G. R. Paranjpe", "published": "J. Indian Inst. Sci. 2 (1918) 59-72", "year": 1918, "kind": "open-access article", "url": "https://journal.iisc.ac.in/index.php/iisc/article/download/1588/4648", "access": "Free on the journal's own site", "note": "KOH, NaOH and CaCl2, 0 to 40 degC; tests only, read by eye.", "files": ["validation/data/electrolytes/flash_measured.json"]},
    "gmitro-1963-sulfuric": {"title": "Vapor-Liquid Equilibria for Aqueous Sulfuric Acid", "authors": "J. I. Gmitro, T. Vermeulen", "published": "report UCRL-10886, Lawrence Radiation Laboratory (1963)", "year": 1963, "kind": "free copy", "url": "https://www.osti.gov/servlets/purl/876220", "access": "U.S. government report, free to read", "note": "Vapour pressures: tests only. Partial heat capacities of Table IV: fitted. Table III (Giauque and others 1960), 30 to 100 %: the heat of strong sulfuric acid. Read by eye.", "files": ["validation/data/electrolytes/flash_measured.json", "validation/data/electrolytes/heats_measured.json", "validation/data/electrolytes/strong_solutions.json", "src/data/pitzer.json", "src/data/strong-solutions.json"]},
    "bmi-1329-hydroxides": {"title": "Solubility of Lithium Hydroxide in Water and Vapor Pressure of Solutions of Lithium Hydroxide above 220 F", "authors": "E. F. Stephan, P. D. Miller", "published": "report BMI-1329, Battelle Memorial Institute (1959)", "year": 1959, "kind": "free copy", "url": "https://www.osti.gov/servlets/purl/4255134", "access": "U.S. government report, free to read", "note": "Its Table 6 has NaOH from the International Critical Tables; tests only.", "files": ["validation/data/electrolytes/flash_measured.json"]},
    # crystals of salts (proposal 0035, step E8)
    "potter-clynne-1978": {"title": "Solubility of highly soluble salts in aqueous media, Part 1, NaCl, KCl, CaCl2, Na2SO4, and K2SO4 solubilities to 100 degC", "authors": "R. W. Potter II, M. A. Clynne", "published": "J. Research U.S. Geol. Survey 6 (1978) 701-705", "year": 1978, "kind": "free copy", "url": "https://pubs.usgs.gov/journal/1978/vol6issue6/report.pdf", "access": "A work of the U.S. government, free to read", "note": "Table 1, page 703 (PDF page 11).", "files": ["validation/data/electrolytes/solubility_measured.json", "src/data/salt-crystals.json"]},
    "seidell-1919": {"title": "Solubilities of inorganic and organic compounds, 2nd edition", "authors": "A. Seidell", "published": "D. Van Nostrand, New York (1919)", "year": 1919, "kind": "free book", "url": "https://archive.org/details/solubilinorganic00seidrich", "access": "Public domain (published 1919)", "note": "Solubilities of salts, read by eye from the page pictures; the pages stand in the file.", "files": ["validation/data/electrolytes/solubility_measured.json", "src/data/salt-crystals.json"]},
    "rezazadeh-2021": {"title": "Solubility and freezing points of disodium terephthalate in water-ethylene glycol mixtures", "authors": "A. Rezazadeh, K. Thomsen, H. N. Gavala, I. V. Skiadas, P. L. Fosbol", "published": "J. Chem. Eng. Data (2021)", "year": 2021, "kind": "free copy", "doi": "10.1021/acs.jced.1c00052", "url": "https://orbit.dtu.dk/en/publications/02c3175d-1d2e-4764-8e95-078ea4af3d92", "access": "Peer-reviewed manuscript, free to read at the Technical University of Denmark", "note": "Solubility in water with caustic, Tables 5 and 6.", "files": ["validation/data/electrolytes/organic_disodium_terephthalate.json", "src/data/salt-crystals.json"]},
    "watertap-1.2.0": {"title": "WaterTAP 1.2.0, example sim_simple_crystallizer.py", "authors": "The Regents of the University of California and others", "published": "Python package (2024)", "year": 2024, "kind": "open-source library", "url": "https://pypi.org/project/watertap/1.2.0/", "access": "BSD license", "note": "An evaporating NaCl crystallizer: four results of its own test, for comparison only.", "files": ["validation/data/electrolytes/salt_crystals_checks.json"]},
    # strong acids and caustic as feeds (decision 2026-12-30-13)
    "ict-1928-vol3": {"title": "International Critical Tables of Numerical Data, Physics, Chemistry and Technology, volume III", "authors": "National Research Council (E. W. Washburn, ed.)", "published": "McGraw-Hill (1928)", "year": 1928, "kind": "free book", "url": "https://archive.org/details/international-critical-tables_1928_3", "access": "Published in the USA in 1928: public domain there since 2024; full text on the Internet Archive", "note": "Densities of water with 71 salts, acids and bases (pages 54 to 90) and vapour pressures of H2SO4, HCl, HNO3, NaOH and KOH, read by eye. The Pitzer method uses the vapour pressures only to refuse or warn near boiling; a few fix the temperature terms of electrolyte NRTL, the others test it.", "files": ["src/data/enrtl.json", "validation/data/electrolytes/strong_pressures.json", "validation/data/electrolytes/strong_solutions.json", "src/data/strong-solutions.json", "validation/data/electrolytes/densities_measured.json", "validation/data/electrolytes/solution_densities_ict.json", "src/data/solution-properties.json"]},
    "ict-1930-vol7": {"title": "International Critical Tables of Numerical Data, Physics, Chemistry and Technology, volume VII", "authors": "National Research Council (E. W. Washburn, ed.)", "published": "McGraw-Hill (1930)", "year": 1930, "kind": "free book", "url": "https://archive.org/details/international-critical-tables_1930_7", "access": "Published in the USA in 1930: public domain there since 2026; full text on the Internet Archive", "note": "Rate constants of ethyl acetate with NaOH in water, page 130, read by eye; for the example and the tests.", "files": ["validation/data/electrolytes/ion_reactions.json", "examples/saponification-tank-tube.chepta.json"]},
    "wijayarathne-2014-saponification": {"title": "Aspen Plus Simulation of Saponification of Ethyl Acetate in the Presence of Sodium Hydroxide in a Plug Flow Reactor", "authors": "U. P. L. Wijayarathne, K. C. Wasalathilake", "published": "World Academy of Science, Engineering and Technology, International Journal of Chemical and Molecular Engineering 8(10) (2014) 1090-1093", "year": 2014, "kind": "open-access article", "doi": "10.5281/zenodo.1096288", "url": "https://doi.org/10.5281/zenodo.1096288", "access": "Open access, CC BY 4.0 (Zenodo)", "note": "Measured conversion in a tube at 30 to 45 degC (Table II); a test only.", "files": ["validation/data/electrolytes/ion_reactions.json"]},
    "ict-1929-vol5": {"title": "International Critical Tables of Numerical Data, Physics, Chemistry and Technology, volume V", "authors": "National Research Council (E. W. Washburn, ed.)", "published": "McGraw-Hill (1929)", "year": 1929, "kind": "free book", "url": "https://archive.org/details/international-critical-tables_1929_5", "access": "Published in the USA in 1929: public domain there since 2025; full text on the Internet Archive", "note": "Viscosities of water with salts, acids, bases and organic molecules (pages 12 to 21) and heat conductivities (page 229), read by eye. Heat capacities (page 115): the assumption for KOH, and a check.", "files": ["validation/data/electrolytes/strong_solutions.json", "validation/data/electrolytes/solution_viscosities_ict.json", "validation/data/electrolytes/solution_conductivities_ict.json", "src/data/solution-properties.json"]},
    "erdahl-1972-caustic": {"title": "Density, Viscosity, and Electrical Conductance of Sodium and Potassium Hydroxide in Concentrated Aqueous Solution", "authors": "W. L. Erdahl", "published": "South Dakota State University (1972)", "year": 1972, "kind": "open thesis", "url": "https://openprairie.sdstate.edu/etd/4686", "access": "Free to read in the university's repository; its text also at CORE (record 345017643)", "note": "Densities and viscosities of NaOH, KOH and both together, 25 to 75 degC (Tables 1 to 20).", "files": ["validation/data/electrolytes/solution_properties_caustic.json", "src/data/solution-properties.json"]},
    "bousfield-lowry-1905-naoh": {"title": "The Electrical Conductivity and other Properties of Sodium Hydroxide in Aqueous Solution, as Elucidating the Mechanism of Conduction", "authors": "W. R. Bousfield, T. M. Lowry", "published": "Phil. Trans. R. Soc. A 204 (1905) 253-322", "year": 1905, "kind": "free book", "doi": "10.1098/rsta.1905.0007", "url": "https://archive.org/details/philtrans09883480", "access": "Public domain (published 1905)", "note": "Viscosity of NaOH to 50 % at 18 degC, Table XIV, page 292, read by eye.", "files": ["validation/data/electrolytes/solution_properties_caustic.json", "src/data/solution-properties.json"]},
    "thomsen-1908": {"title": "Thermochemistry", "authors": "J. Thomsen", "published": "Longmans, Green and Co., London (1908)", "year": 1908, "kind": "free book", "url": "https://archive.org/details/b2805135x", "access": "Public domain; full text on the Internet Archive", "note": "Heats of dilution and of neutralisation (Table 11) at 18 degC; tests only, read by eye.", "files": ["validation/data/electrolytes/ion_reactions.json", "validation/data/electrolytes/strong_solutions.json", "validation/fixtures/strong_feeds.json"]},
    "barton-2007-caustic": {"title": "Heat of Dilution Calculation for 19 Molar Sodium Hydroxide with Water for Use in 241-S-112", "authors": "W. B. Barton", "published": "report RPP-CALC-32668, CH2M HILL Hanford Group (2007)", "year": 2007, "kind": "free copy", "url": "https://www.osti.gov/servlets/purl/899902", "access": "U.S. government contractor report, approved for public release", "note": "50 % caustic diluted to 20 %, quoted there from a producer's chart; a test only.", "files": ["validation/data/electrolytes/strong_solutions.json", "validation/fixtures/strong_feeds.json"]},
    # sodium sulfite and bisulfite with SO2 (decision 2026-12-31-06)
    "morgan-1960-sulfite": {"title": "A thermodynamic study of the system sodium sulfite - sodium bisulfite - water at 25 degC", "authors": "R. S. Morgan", "published": "doctoral dissertation, The Institute of Paper Chemistry, Appleton, Wisconsin (1960)", "year": 1960, "kind": "open thesis", "url": "https://hdl.handle.net/1853/5736", "access": "Free to read in the repository of the Georgia Institute of Technology", "note": "Tables I, III, IV and XI, read by eye: activity of water over Na2SO3 and NaHSO3 and densities of NaHSO3 are fitted; pH and pressures of SO2 are tests. Table II (the 1 to 1 mixture) contradicts the other sets and is left out.", "files": ["validation/data/electrolytes/sulfite_measured.json", "src/data/pitzer.json", "src/data/enrtl.json", "src/data/solution-properties.json"]},
    "reason-2001-wellman-lord": {"title": "Re-evaluation of the background to the Wellman-Lord process", "authors": "A. J. Reason", "published": "MSc thesis, University of Durham (2001)", "year": 2001, "kind": "open thesis", "url": "https://etheses.durham.ac.uk/id/eprint/3804/", "access": "Free to read, for study and research", "note": "Pressures of SO2 over sodium sulfite with bisulfite, 38 to 66 degC; Table 13 prints the values measured by Johnstone, Read and Blankmeyer (Ind. Eng. Chem. 30 (1938) 101), 35 to 90 degC. About half of each is fitted, the rest are tests.", "files": ["validation/data/electrolytes/sulfite_measured.json", "src/data/pitzer.json", "src/data/enrtl.json"]},
    "iupac-sds-26-sulfites": {"title": "Sulfites, Selenites and Tellurites (Solubility Data Series, volume 26)", "authors": "M. R. Masson, H. D. Lutz, B. Engelen (eds.)", "published": "IUPAC, Pergamon Press (1986)", "year": 1986, "kind": "free copy", "url": "https://srdata.nist.gov/solubility/IUPAC/SDS-26/SDS-26.pdf", "access": "Free to read: the copy of the National Institute of Standards and Technology", "note": "Freezing points and solubilities of Na2SO3 and Na2S2O5, alone and together; one laboratory for each is fitted, the others are tests.", "files": ["validation/data/electrolytes/sulfite_measured.json", "src/data/pitzer.json", "src/data/enrtl.json", "src/data/salt-crystals.json"]},
    "iupac-sds-12-so2": {"title": "Sulfur Dioxide, Chlorine, Fluorine and Chlorine Oxides (Solubility Data Series, volume 12)", "authors": "C. L. Young (ed.)", "published": "IUPAC, Pergamon Press (1983)", "year": 1983, "kind": "free copy", "url": "https://srdata.nist.gov/solubility/IUPAC/SDS-12/SDS-12.pdf", "access": "Free to read: the copy of the National Institute of Standards and Technology", "note": "SO2 in solutions of Na2SO4, KCl, NaCl, (NH4)2SO4 and HCl: every second value is fitted; in NaHSO3: tests only.", "files": ["validation/data/electrolytes/sulfite_measured.json", "src/data/pitzer.json"]},
    "goldberg-parker-1985-so2": {"title": "Thermodynamics of Solution of SO2(g) in Water and of Aqueous Sulfur Dioxide Solutions", "authors": "R. N. Goldberg, V. B. Parker", "published": "J. Res. Natl. Bur. Stand. 90 (1985) 341-358", "year": 1985, "kind": "standard", "doi": "10.6028/jres.090.024", "url": "https://nvlpubs.nist.gov/nistpubs/jres/090/jresv90n5p341_A1b.pdf", "access": "U.S. government work, free to read", "note": "Constant and heat of SO2 between gas and water, activity coefficients of H+ with HSO3-, heat of dissolving Na2SO3 (measured by Vanderzee).", "files": ["src/data/ion-gases.json", "src/data/pitzer.json", "src/data/enrtl.json", "src/data/salt-crystals.json"]},
    # src/thermo/electrolyte/, src/data/ions.json, src/data/pitzer.json (proposal 0035, steps E1 and E2)
    "nbs-tables-1982": {
        "title": "The NBS tables of chemical thermodynamic properties",
        "authors": "D. D. Wagman, W. H. Evans, V. B. Parker, R. H. Schumm, I. Halow, S. M. Bailey, K. L. Churney, R. L. Nuttall",
        "published": "J. Phys. Chem. Ref. Data 11, Supplement 2 (1982)",
        "year": 1982,
        "kind": "standard",
        "url": "https://srd.nist.gov/JPCRD/jpcrdS2Vol11.pdf",
        "access": "Free to read: NIST's own copy of the journal supplement",
        "note": "Formation data of ions and salts, read by eye from the scanned pages.",
        "files": ["validation/data/electrolytes/solids_nbs1982.json", "src/data/salt-crystals.json", "validation/data/electrolytes/nbs1982.json", "src/data/ions.json", "src/data/ion-gases.json", "validation/data/electrolytes/strong_solutions.json", "src/data/strong-solutions.json"],
    },
    "goldberg-2002-ionization": {
        "title": "Thermodynamic quantities for the ionization reactions of buffers",
        "authors": "R. N. Goldberg, N. Kishore, R. M. Lennen",
        "published": "J. Phys. Chem. Ref. Data 31 (2002) 231-370",
        "year": 2002,
        "kind": "standard",
        "doi": "10.1063/1.1416902",
        "url": "https://srd.nist.gov/jpcrdreprint/1.1416902.pdf",
        "access": "Free to read: the NIST reprint of the journal",
        "files": ["validation/data/electrolytes/dissociation_goldberg2002.json", "src/data/ions.json", "src/data/ion-gases.json"],
    },
    "nist-srd-46": {
        "title": "NIST Critically Selected Stability Constants of Metal Complexes Database, NIST Standard Reference Database 46, Version 8.0",
        "authors": "R. M. Smith, A. E. Martell, R. J. Motekaitis",
        "published": "National Institute of Standards and Technology",
        "kind": "databank",
        "doi": "10.18434/M32154",
        "url": "https://data.nist.gov/od/id/mds2-2154",
        "access": "Open: NIST open license",
        "note": "Constants and heats of protonation of organic acids and bases. Its SQL tables were made by a third party and come without warranty: each constant is checked with its own heat and entropy.",
        "files": ["validation/data/electrolytes/organic_srd46.json", "src/data/ions.json"],
    },
    "mendonca-2001-benzoate": {
        "title": "Determination of Pitzer parameters for sodium benzoate at 298.15 K",
        "authors": "A. Mendonca, M. Vaz, M. I. A. Ferra",
        "published": "Portugaliae Electrochimica Acta 19 (2001) 73-82",
        "year": 2001,
        "kind": "open-access article",
        "doi": "10.4152/pea.200101073",
        "url": "https://doi.org/10.4152/pea.200101073",
        "access": "Open access (the journal is free to read); its site refuses programs, so only the abstract was read, which prints the two numbers used",
        "files": ["src/data/pitzer.json", "validation/python/organic_ions.py"],
    },
    "nist-srm-185i": {
        "title": "Certificate of Analysis, Standard Reference Material 185i, Potassium Hydrogen Phthalate, pH Standard",
        "authors": "National Institute of Standards and Technology",
        "kind": "standard",
        "url": "https://tsapps.nist.gov/srmext/certificates/185i.pdf",
        "access": "A work of the U.S. government, free to read",
        "note": "Certified pH of 0.05 mol/kg, 5 to 50 degC; a test, never fitted.",
        "files": ["validation/data/electrolytes/organic_buffer_ph.json"],
    },
    "usgs-phreeqc-pitzer": {
        "title": "pitzer.dat, database file of PHREEQC version 3.8.6-17100",
        "authors": "U.S. Geological Survey",
        "kind": "databank",
        "url": "https://water.usgs.gov/water-resources/software/PHREEQC/index.html",
        "access": "USGS User Rights Notice: use, copy, modify and distribute without fee, with the notice and a statement of the changes (below)",
        "license": "USGS User Rights Notice",
        "note": "Changed by CHEPTA: only the terms between CHEPTA's ions, as JSON; two terms replaced by those of WRI 88-4153, five pairs refitted at 25 degC, the temperature terms of others fitted to measured heats; the original numbers are kept beside them. The Chebyshev coefficients and the constants of water's permittivity are from the program's source code. The volumes of dissolved CO2 and H2S are from its equation.",
        "files": ["src/data/solution-properties.json", "src/data/pitzer.json", "src/data/ions.json", "src/thermo/electrolyte/pitzer.js", "src/thermo/electrolyte/water.js"],
    },
    "usgs-wri-88-4153": {
        "title": "A computer program incorporating Pitzer's equations for calculation of geochemical reactions in brines, Water-Resources Investigations Report 88-4153",
        "authors": "L. N. Plummer, D. L. Parkhurst, G. W. Fleming, S. A. Dunkle",
        "published": "U.S. Geological Survey (1988)",
        "year": 1988,
        "kind": "free book",
        "doi": "10.3133/wri884153",
        "url": "https://pubs.usgs.gov/wri/1988/4153/report.pdf",
        "access": "A work of the U.S. government, free to read",
        "note": "The equations; the numbers of Na+ with HCO3- (Attachment B); the range of 0 to 60 degC (page 6).",
        "files": ["src/data/pitzer.json", "src/thermo/electrolyte/pitzer.js"],
    },
    "akula-2022-enrtl": {
        "title": "A modified electrolyte non-random two-liquid model with analytical expression for excess enthalpy: Application to the MEA-H2O-CO2 system",
        "authors": "P. T. Akula, A. Lee, J. C. Eslick, D. Bhattacharyya, D. C. Miller",
        "published": "AIChE J. (2022), accepted manuscript",
        "year": 2022,
        "kind": "free copy",
        "doi": "10.1002/aic.17935",
        "url": "https://www.osti.gov/servlets/purl/1963954",
        "access": "Accepted manuscript, free by the U.S. public-access rule (OSTI 1963954)",
        "note": "The equations of the symmetric electrolyte NRTL model (appendices), and 8 and -4 for a pair without numbers.",
        "files": ["src/data/enrtl.json", "src/thermo/electrolyte/enrtl.js", "src/thermo/electrolyte/enrtl-alcohol.js"],
    },
    "wang-2022-hydration": {
        "title": "Bridging atomistic simulations and thermodynamic hydration models of aqueous electrolyte solutions",
        "authors": "X. Wang, S. L. Clegg, D. Di Tommaso",
        "published": "J. Chem. Phys. 156 (2022) 024502; free copy arXiv:2111.04848",
        "year": 2022,
        "kind": "free copy",
        "doi": "10.1063/5.0074970",
        "url": "https://arxiv.org/pdf/2111.04848",
        "access": "Free copy on arXiv",
        "note": "Hydration with identical places (Schoenert's model), eqns 9 and 10.",
        "files": ["src/thermo/electrolyte/enrtl.js"],
    },
    "greenspan-1977": {
        "title": "Humidity Fixed Points of Binary Saturated Aqueous Solutions",
        "authors": "L. Greenspan",
        "published": "J. Res. Nat. Bur. Stand. 81A (1977) 89-96",
        "year": 1977,
        "kind": "standard",
        "url": "https://nvlpubs.nist.gov/nistpubs/jres/81A/jresv81An1p89_A1b.pdf",
        "access": "A work of the U.S. government, free to read",
        "files": ["validation/data/electrolytes/strong_pressures.json"],
    },
    "hamer-wu-1972": {
        "title": "Osmotic coefficients and mean activity coefficients of uni-univalent electrolytes in water at 25 degC",
        "authors": "W. J. Hamer, Y.-C. Wu",
        "published": "J. Phys. Chem. Ref. Data 1 (1972) 1047-1100",
        "year": 1972,
        "kind": "standard",
        "doi": "10.1063/1.3253108",
        "url": "https://srd.nist.gov/jpcrdreprint/1.3253108.pdf",
        "access": "Free to read: the NIST reprint of the journal",
        "files": ["src/data/enrtl.json", "validation/data/electrolytes/strong_activity_25C.json", "validation/data/electrolytes/activity_25C.json", "validation/data/electrolytes/organic_activity_25C.json", "src/data/pitzer.json"],
    },
    "goldberg-1981-uni-bivalent": {
        "title": "Evaluated activity and osmotic coefficients for aqueous solutions: thirty-six uni-bivalent electrolytes",
        "authors": "R. N. Goldberg",
        "published": "J. Phys. Chem. Ref. Data 10 (1981) 671-764",
        "year": 1981,
        "kind": "standard",
        "doi": "10.1063/1.555646",
        "url": "https://srd.nist.gov/jpcrdreprint/1.555646.pdf",
        "access": "Free to read: the NIST reprint of the journal",
        "files": ["src/data/enrtl.json", "validation/data/electrolytes/activity_25C.json", "validation/data/electrolytes/organic_activity_25C.json", "src/data/pitzer.json"],
    },
    "goldberg-nuttall-1978": {
        "title": "Evaluated activity and osmotic coefficients for aqueous solutions: the alkaline earth metal halides",
        "authors": "R. N. Goldberg, R. L. Nuttall",
        "published": "J. Phys. Chem. Ref. Data 7 (1978) 263-310",
        "year": 1978,
        "kind": "standard",
        "doi": "10.1063/1.555569",
        "url": "https://srd.nist.gov/jpcrdreprint/1.555569.pdf",
        "access": "Free to read: the NIST reprint of the journal",
        "files": ["src/data/enrtl.json", "validation/data/electrolytes/activity_25C.json"],
    },
    "staples-nuttall-1977": {
        "title": "The activity and osmotic coefficients of aqueous calcium chloride at 298.15 K",
        "authors": "B. R. Staples, R. L. Nuttall",
        "published": "J. Phys. Chem. Ref. Data 6 (1977) 385-408",
        "year": 1977,
        "kind": "standard",
        "doi": "10.1063/1.555551",
        "url": "https://srd.nist.gov/jpcrdreprint/1.555551.pdf",
        "access": "Free to read: the NIST reprint of the journal",
        "files": ["src/data/enrtl.json", "validation/data/electrolytes/strong_activity_25C.json", "validation/data/electrolytes/activity_25C.json"],
    },
    "staples-1981-sulfuric": {
        "title": "Activity and osmotic coefficients of aqueous sulfuric acid at 298.15 K",
        "authors": "B. R. Staples",
        "published": "J. Phys. Chem. Ref. Data 10 (1981) 779-798",
        "year": 1981,
        "kind": "standard",
        "doi": "10.1063/1.555648",
        "url": "https://srd.nist.gov/jpcrdreprint/1.555648.pdf",
        "access": "Free to read: the NIST reprint of the journal",
        "files": ["src/data/enrtl.json", "validation/data/electrolytes/strong_activity_25C.json", "validation/data/electrolytes/activity_25C.json"],
    },
    "pitzer-1984-nacl": {
        "title": "Thermodynamic properties of aqueous sodium chloride solutions",
        "authors": "K. S. Pitzer, J. C. Peiper, R. H. Busey",
        "published": "J. Phys. Chem. Ref. Data 13 (1984) 1-102",
        "year": 1984,
        "kind": "standard",
        "doi": "10.1063/1.555709",
        "url": "https://srd.nist.gov/jpcrdreprint/1.555709.pdf",
        "access": "Free to read: the NIST reprint of the journal",
        "files": ["validation/data/electrolytes/nacl_temperature.json", "validation/data/electrolytes/heats_measured.json", "src/data/ions.json"],
    },
    "in-drift-salts-2003": {
        "title": "In-Drift Precipitates/Salts Model, ANL-EBS-MD-000045 REV 01",
        "authors": "Bechtel SAIC Company for the U.S. Department of Energy",
        "published": "October 2003",
        "year": 2003,
        "kind": "free book",
        "doi": "10.2172/828239",
        "url": "https://www.osti.gov/servlets/purl/828239",
        "access": "U.S. government report, free to read (OSTI)",
        "note": "Osmotic coefficients of (NH4)2SO4, Na2CO3, NaHCO3 and MgSO4 it quotes from named articles (Tables I-15, I-22, I-24, I-25).",
        "files": ["src/data/enrtl.json", "validation/data/electrolytes/activity_25C.json", "src/data/pitzer.json"],
    },
    "rard-2004-mg-nitrate": {
        "title": "Review of the thermodynamic properties of Mg(NO3)2(aq) and their representation with the standard and extended ion-interaction (Pitzer) models at 298.15 K",
        "authors": "J. A. Rard, A. M. Wijesinghe, T. J. Wolery",
        "published": "J. Chem. Eng. Data 49 (2004) 1127-1140",
        "year": 2004,
        "kind": "free copy",
        "doi": "10.1021/je049868l",
        "url": "https://digital.library.unt.edu/ark:/67531/metadc1412956/m2/1/high_res_d/15014071.pdf",
        "access": "Preprint of a U.S. national laboratory (UCRL-JRNL-203290), free to read (UNT Digital Library)",
        "files": ["src/data/enrtl.json", "validation/data/electrolytes/activity_25C.json", "src/data/pitzer.json"],
    },
    "thermoml-electrolytes": {
        "title": "ThermoML/Data Archive, bulk file ThermoML.v2020-09-30.tgz: measured sets of salts in water",
        "authors": "National Institute of Standards and Technology",
        "kind": "thermoml",
        "doi": "10.18434/mds2-2422",
        "url": "https://data.nist.gov/od/ds/mds2-2422/ThermoML.v2020-09-30.tgz",
        "access": "NIST open license",
        "note": "Each set names its article; used to test the ion model, never fitted.",
        "files": ["validation/data/electrolytes/thermoml_sets.json"],
    },
    "iapws-r11-24": {
        "title": "IAPWS R11-24, Revised Release on the Ionization Constant of H2O",
        "authors": "International Association for the Properties of Water and Steam",
        "year": 2024,
        "kind": "standard",
        "url": "https://iapws.org/technical-guidance/release/Ionization",
        "access": "IAPWS: publication in whole or in part allowed with attribution to IAPWS",
        "note": "Checks the dissociation constant of water.",
        "files": ["test/electrolytes.test.js"],
    },
    "nist-srm-186g": {
        "title": "Certificate of Analysis, Standard Reference Material 186g, pH Standards (potassium dihydrogen phosphate, disodium hydrogen phosphate)",
        "authors": "National Institute of Standards and Technology",
        "kind": "standard",
        "url": "https://tsapps.nist.gov/srmext/certificates/186g.pdf",
        "access": "A work of the U.S. government, free to read",
        "note": "Measured pH of two phosphate buffers, 5 to 50 degC; a test, never fitted.",
        "files": ["validation/data/electrolytes/buffers_ph.json"],
    },
    "nist-srm-191d": {
        "title": "Certificate of Analysis, Standard Reference Material 191d, pH Standards (sodium bicarbonate, sodium carbonate)",
        "authors": "National Institute of Standards and Technology",
        "year": 2025,
        "kind": "standard",
        "url": "https://tsapps.nist.gov/srmext/certificates/191D.pdf",
        "access": "A work of the U.S. government, free to read",
        "note": "Measured pH of the carbonate buffer, 10 to 35 degC; a test, never fitted.",
        "files": ["validation/data/electrolytes/buffers_ph.json"],
    },
    "bates-1962-ph": {
        "title": "Revised standard values for pH measurements from 0 to 95 degC",
        "authors": "R. G. Bates",
        "published": "J. Res. Natl. Bur. Stand. 66A (1962) 179-184",
        "year": 1962,
        "kind": "standard",
        "url": "https://nvlpubs.nist.gov/nistpubs/jres/66A/jresv66An2p179_A1b.pdf",
        "access": "Free to read: NIST's own copy; a work of the U.S. government",
        "note": "Table 2, the acidity function of the two phosphate buffers; a test, never fitted.",
        "files": ["validation/data/electrolytes/buffers_ph.json"],
    },
    "bates-1942-ph": {
        "title": "Provisional pH values for certain standard buffer solutions",
        "authors": "R. G. Bates, W. J. Hamer, G. G. Manov, S. F. Acree",
        "published": "J. Res. Natl. Bur. Stand. 29 (1942) 183-190",
        "year": 1942,
        "kind": "standard",
        "url": "https://nvlpubs.nist.gov/nistpubs/jres/29/jresv29n3p183_A1b.pdf",
        "access": "Free to read: NIST's own copy; a work of the U.S. government",
        "note": "Table 1, seven phosphate mixtures at 20 to 30 degC, stated accuracy 0.02; a test, never fitted.",
        "files": ["validation/data/electrolytes/buffers_ph.json"],
    },
}


# validation files whose source is one of the seeds (matched by url)
SEED_BY_URL = {v["url"]: k for k, v in SEEDS.items()}
SEED_BY_URL["https://webbook.nist.gov/chemistry/"] = "nist-webbook"
SEED_BY_FILE = {"validation/data/iapws/coolprop_grid.json": "coolprop"}


def ascii_fold(s):
    return unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode()


def parse_citation(c):
    """Split 'A. Author, B. Author, Title, Journal 1 (2000) 1-2' into authors, title, published, year."""
    parts = [p.strip() for p in c.split(", ")]
    authors = []
    while parts and re.match(r"^(?:[A-Z]\.\s?-?)+(?:[a-z]+ [A-Z]\. )?[A-Z]", parts[0]) and len(parts[0].split()) <= 5:
        authors.append(parts.pop(0))
    jidx = max((k for k, p in enumerate(parts) if re.search(r"\(\d{4}\)", p)), default=None)
    if not authors or jidx is None or jidx == 0:
        raise ValueError(f"cannot split citation: {c}")
    title = ", ".join(parts[:jidx])
    published = ", ".join(parts[jidx:])
    year = int(re.search(r"\((\d{4})\)", published).group(1))
    return authors, title, published, year


# salts in water with methanol or ethanol: many sets in one file, each with its citation (validation/python/salts_with_alcohol_data.py)
def mixed_solvent_sources():
    d, fitted, out = json.loads((VAL / "electrolytes/salts_with_alcohol.json").read_text()), (DATA / "enrtl-alcohol.json").read_text(), {}
    initials = r"(?:-?[A-Z]\.[ -]*)+$"
    for key, c in d["sources"].items():
        sid, archive, parts = f"mixed-solvent-{key}", "trc.nist.gov/ThermoML" in c["open_copy"], c["citation"].split(", ")
        if archive:   # "Surname, A. B., Surname, C., title, journal"; some records give first names
            who, short = [], bool(re.match(initials, parts[1]))
            while re.match(initials, parts[1]) if short else len(parts[0].split()) == 1:
                who.append(f"{parts[1]} {parts[0]}"); parts = parts[2:]
            text = ", ".join(parts)
            title, published = re.match(r"(.*), ([^,]*\(\d{4}\)[^,]*)$", text).groups()
            year = int(re.search(r"\((\d{4})\)", published).group(1))
            who = ", ".join(who)
        else:
            who, title, published, year = parse_citation(c["citation"])
            who = ", ".join(who)
        out[sid] = {"title": title, "authors": who, "published": published, "year": year, "kind": "thermoml" if archive else "open-access article", "doi": c["doi"], "url": c["open_copy"], "access": c["access"],
                    **({"via": "the NIST TRC ThermoML Archive"} if archive else {}), "note": f"Salts in water with methanol or ethanol: {c['tables']}.",
                    "files": ["validation/data/electrolytes/salts_with_alcohol.json"] + (["src/data/enrtl-alcohol.json"] if f'"{sid}"' in fitted else [])}
    return out


SEEDS.update(mixed_solvent_sources())
SEEDS["mixed-solvent-permittivity"] = {
    "title": "Dielectric properties of methanol mixtures with ethanol, isomers of propanol, and butanol", "authors": "A. Chmielewska, M. Zurada, K. Klimaszewski, A. Bald", "published": "J. Chem. Eng. Data 54 (2009) 801-806", "year": 2009,
    "kind": "thermoml", "doi": "10.1021/je800593p", "url": "https://trc.nist.gov/ThermoML/10.1021/je800593p.html", "access": "NIST TRC ThermoML Archive, open data", "via": "the NIST TRC ThermoML Archive",
    "note": "Relative permittivity of methanol and ethanol, 15 to 35 degC.", "files": ["src/data/enrtl-alcohol.json"]}
SEEDS["mixed-solvent-permittivity-water"] = {
    "title": "Measurement and modelling of static dielectric constants of aqueous solutions of methanol, ethanol and acetic acid at T = 293.15 K and 91.3 kPa", "authors": "M. Mohsen-Nia, H. Amiri", "published": "J. Chem. Thermodyn. 57 (2013) 67-70", "year": 2013,
    "kind": "thermoml", "doi": "10.1016/j.jct.2012.08.009", "url": "https://trc.nist.gov/ThermoML/10.1016/j.jct.2012.08.009.html", "access": "NIST TRC ThermoML Archive, open data", "via": "the NIST TRC ThermoML Archive",
    "note": "Relative permittivity of water with methanol and with ethanol at 20 degC: a check of the average by mass, not fitted.", "files": ["src/data/enrtl-alcohol.json"]}


def validation_sources():
    """Sources of validation/data/**/*.json: (id, entry, file) for each file with a source block."""
    out = []
    for f in sorted(VAL.rglob("*.json")):
        rel = f.relative_to(ROOT).as_posix()
        if rel.startswith("validation/data/searches/"):
            continue   # search records and sets held for the maintainer: no record cites them yet
        if rel.startswith("validation/data/cost/"):
            continue   # cost records: their sources are in validation/data/cost/sources.json and, by hand, in LICENSES.md
        d = json.loads(f.read_text())
        src = d.get("source") if isinstance(d, dict) else None
        if not isinstance(src, dict) and isinstance(d, dict) and isinstance(d.get("records"), list) and d["records"]:
            # a file of several records (validation/data/two_liquids/lle/*.json, proposal 0019): the first is taken as
            # its "source" and the others as its two_liquids records, so that every record is cited
            src = d["records"][0]
            d = dict(d, two_liquids={"records": d["records"][1:], "access": src.get("access", "")})
        if not isinstance(src, dict):
            continue
        # the file's own source, and the records of its two liquids (vle_batch.py, "two_liquids"; 2026-11-04)
        tl = d.get("two_liquids") if isinstance(d.get("two_liquids"), dict) else {}
        extra = [dict(r, access=tl.get("access", src.get("access", ""))) for r in tl.get("records", [])
                 if r.get("doi") != src.get("doi")]
        for own, src in [(True, src)] + [(False, r) for r in extra]:
            url = (src.get("open_copy") or src.get("url") or "").split(" (")[0].strip()
            if rel in SEED_BY_FILE and own:
                out.append((SEED_BY_FILE[rel], None, rel))
                continue
            if url in SEED_BY_URL:
                out.append((SEED_BY_URL[url], None, rel))
                continue
            authors, title, published, year = parse_citation(src["citation"])
            surname = re.sub(r"[^a-z]", "", ascii_fold(authors[0].split()[-1]).lower())
            comps = d.get("components")
            if comps:
                slug = "-".join(comps)
            else:  # from the file name, without the author-year and pressure tokens
                slug = "-".join(w for w in f.stem.lower().split("_") if not re.match(r"^[a-z]+\d{4}$|^\d+(kpa|mmhg)$", w)).replace("_", "-")
            sid = f"{surname}{year}-{slug}"
            thermoml = "trc.nist.gov/ThermoML" in url
            entry = {
                "title": title,
                "authors": ", ".join(authors),
                "year": year,
                "published": published,
                # "free supplement": a paywalled article whose supplementary information, which holds the numbers, is free
                # to read (Lomba et al. 2011, Green Chem.)
                "kind": "thermoml" if thermoml else ("open-access article" if re.search(r"open access", src.get("access", ""), re.I)
                                                     else "free supplement" if re.search(r"supplementary information[^.;]*free to read", src.get("access", ""), re.I)
                                                     # "free copy": a preprint or the authors' manuscript, free to read (proposal
                                                     # 0014, step 1; Bogatishcheva et al. 2026 and Nikitin et al. 2023 on SSRN)
                                                     else "free copy" if re.search(r"(preprint|manuscript)[^.;]*free to read", src.get("access", ""), re.I)
                                                     # "open thesis": a thesis free to read in its university's repository
                                                     # (Buchholz 2018, the lactide melt; 2026-10-27)
                                                     else "open thesis" if re.search(r"open thesis", src.get("access", ""), re.I)
                                                     else None),
                "doi": src.get("doi") or None,
                "url": url,
                "access": src["access"].rstrip("."),
            }
            if thermoml:
                entry["via"] = "the NIST TRC ThermoML Archive"
            if entry["kind"] is None:
                raise ValueError(f"{rel}: cannot tell the kind of source from its access text")
            out.append((sid, {k: v for k, v in entry.items() if v is not None}, rel))
    # one article, several data files (e.g. the binary sets of one paper): one source. Its id
    # is the one already in sources.json, else the first file's.
    known = json.loads(SOURCES_FILE.read_text())["sources"] if SOURCES_FILE.exists() else {}
    by_url = {}
    for sid, entry, rel in out:
        if entry is not None:
            by_url.setdefault(entry["url"], []).append(sid)
    keep = {url: next((i for i in ids if i in known), ids[0]) for url, ids in by_url.items()}
    return [(sid if entry is None else keep[entry["url"]], entry, rel) for sid, entry, rel in out]


# ------------------------------------------------------------------------------------------
# Text of a record -> source ids


def text_rules(val):
    """(regex, id) pairs: the ChemSep / CoolProp / ... wording, and for every validation source
    its first author's surname followed by its year in parentheses, and its file name."""
    rules = [
        (r"ChemSep (?:NRTL|UNIQUAC|Wilson) databank|ChemSep UNIQUAC T-x-y", "chemsep-ipd"),
        (r"ChemSep (?:pr|srk)\.ipd", "chemsep-eos-ipd"),
        (r"ChemSep (?:pure-component database )?v8\.3(?!1)", "chemsep-8.3"),
        (r"ChemSep (?:pure-component database )?v8\.31|ChemSep v8\.31 pure component data 2", "chemsep-8.31-2"),
        (r"CoolProp 8\.0\.0", "coolprop"),
        (r"open-source thermo library", "thermo-library"),
        (r"NIST Chemistry WebBook", "nist-webbook"),
        (r"NIST TRC ThermoML Archive", "nist-thermoml-archive"),
        (r"PubChem CID", "pubchem"),
        (r"IAPWS G7-04", "iapws-g7-04"),
        (r"iapws Python package", "iapws-python"),
        (r"Sander, Compilation of Henry's law constants", "sander2023-henry"),
        (r"Wikipedia 'Azeotrope tables'|Azeotrope tables, Wikipedia", "wikipedia-azeotrope-tables"),
        (r"Wikipedia ethylene glycol data page", "wikipedia-ethylene-glycol-data"),
        (r"Ruzicka and Domalski 1993", "ruzicka-domalski-1993"),
        (r"J\. Chao, B\. J\. Zwolinski", "chao-zwolinski-1978"),
    ]
    first = lambda entry: ascii_fold(entry["authors"].split(", ")[0].split()[-1])  # noqa: E731
    shared = Counter((first(e), e["year"]) for sid, e in {sid: e for sid, e, _ in val if e is not None}.items())
    for sid, entry, rel in val:
        if entry is None:
            continue
        surname = first(entry)
        if shared[(surname, entry["year"])] > 1:
            # two sources of the same first author and year (Andreeva 2021: an article and a thesis): the first word of
            # the journal or the university must stand between the name and the year as well
            word = re.escape(entry["published"].split()[0])
            rules.append((rf"\b{re.escape(surname)}\b[^()]{{0,140}}{word}[^()]{{0,80}}\({entry['year']}\)", sid))
        else:
            rules.append((rf"\b{re.escape(surname)}\b[^()]{{0,140}}\({entry['year']}\)", sid))
        rules.append((re.escape(Path(rel).name), sid))
    return rules


# a source reached through another one: the other one is its "via", not a second source
VIA = {"chemsep-ipd": "thermo-library"}


def ids_in(text, rules):
    """Source ids named in a text, in order of first appearance."""
    hits = []
    folded = ascii_fold(text)  # the rules fold the authors' names (Türck -> Turck); fold the text the same way
    for pattern, sid in rules:
        m = re.search(pattern, text) or re.search(pattern, folded)
        if m:
            hits.append((m.start(), sid))
    out = []
    for _, sid in sorted(hits):
        if sid not in out:
            out.append(sid)
    for sid, via in VIA.items():
        if sid in out and via in out:
            out.remove(via)
    return out


def src_text(src):
    """The text of a record's source that names where the numbers come from. For structured
    sources only name, reference, file and data: their "chain" and "notes" also name sources
    that were looked at and had no data."""
    if isinstance(src, str):
        return src
    parts = []
    for k in ("name", "reference", "file", "data"):
        v = src.get(k)
        if v:
            parts.append(" ".join(v) if isinstance(v, list) else str(v))
    return " ".join(parts)


# ------------------------------------------------------------------------------------------
# Records


def with_keys_after(rec, after, new):
    """A copy of rec with the keys of `new` placed right after key `after` (others in order)."""
    out = {}
    for k, v in rec.items():
        if k in new:
            continue
        out[k] = v
        if k == after:
            out.update(new)
    for k, v in new.items():
        out.setdefault(k, v)
    return out


def set_name(rec_tier, sids, text):
    data = [s for s in sids if s not in ("chemsep-ipd", "chemsep-eos-ipd", "thermo-library")]
    if rec_tier == "fitted" and data:
        name = "fitted-" + data[0].split("-")[0]
        return name + ("-etal" if len(data) >= 3 else "")
    if "ChemSep UNIQUAC T-x-y" in text:
        return "chemsep-uniquac-curve"
    if sids == ["chemsep-ipd"] or sids == ["chemsep-eos-ipd"]:
        return "chemsep"
    raise ValueError(f"no set name for a {rec_tier} record citing {sids}: {text[:120]}")


def annotate_pair(rec, rules, unmapped, where, default):
    text = src_text(rec["source"])
    sids = rec.get("source_ids") or ids_in(text, rules)
    if not sids:
        unmapped.append(f"{where}: {text[:160]}")
        return rec
    head = {"set": rec.get("set") or set_name(rec.get("tier", "databank"), sids, text), "default": rec.get("default", default)}
    rec = with_keys_after(rec, "j", head) if "j" in rec else {**head, **rec}
    rec = with_keys_after(rec, "source", {"source_ids": sids})
    rng = rec.get("T_range_K") or (rec["source"].get("T_range_K") if isinstance(rec["source"], dict) else None)
    if rng and "valid" not in rec:
        rec["valid"] = {"T_K": rng}
    return rec


def two_liquid_ids(rec):
    """Source ids of the records whose two liquids a fitted set used (the "two_liquids" block of the data file its source
    names; vle_batch.py, 2026-11-04), by DOI."""
    text = src_text(rec.get("source", ""))
    known = json.loads(SOURCES_FILE.read_text())["sources"] if SOURCES_FILE.exists() else {}
    by_doi = {e.get("doi"): k for k, e in known.items() if e.get("doi")}
    ids = []
    for name in re.findall(r"validation/data/(vle/[^\s;),]+\.json)", text):
        p = VAL / name
        if p.exists():
            tl = json.loads(p.read_text()).get("two_liquids") or {}
            ids += [by_doi[r["doi"]] for r in tl.get("records", []) if r.get("doi") in by_doi]
    return ids


def annotate_binaries(doc, rules, unmapped):
    out = []
    for p in doc["pairs"]:
        old = p.get("replaced")
        cur = {k: v for k, v in p.items() if k != "replaced"}
        cur = annotate_pair(cur, rules, unmapped, f"binaries {p['model']} {p['i']}-{p['j']}", True)
        extra = [k for k in two_liquid_ids(cur) if k not in cur.get("source_ids", [])]
        if extra and "source_ids" in cur:
            ids = cur["source_ids"]
            cur["source_ids"] = ids[:-1] + extra + ids[-1:] if ids and ids[-1] == "nist-thermoml-archive" else ids + extra
        out.append(cur)
        if old:
            alt = {"model": p["model"], "i": old.get("i", p["i"]), "j": old.get("j", p["j"])}
            alt.update({k: v for k, v in old.items() if k not in ("i", "j")})
            out.append(annotate_pair(alt, rules, unmapped, f"binaries {p['model']} {p['i']}-{p['j']} (replaced)", False))
    doc["pairs"] = out
    return doc


def annotate_kij(doc, rules, unmapped):
    out = []
    for p in doc["pairs"]:
        where = f"kij {p['model']} {p['i']}-{p['j']}"
        q = annotate_pair(p, rules, unmapped, where, True)
        if q.get("replaced"):
            r = q["replaced"]
            text = src_text(r["source"])
            sids = r.get("source_ids") or ids_in(text, rules)
            if not sids:
                unmapped.append(f"{where} (replaced): {text[:160]}")
            else:
                head = {"set": r.get("set") or set_name(r.get("tier", "databank"), sids, text), "default": False}
                r = {**head, **{k: v for k, v in r.items() if k not in head}}
                r = with_keys_after(r, "source", {"source_ids": sids})
                q["replaced"] = r
        out.append(q)
    doc["pairs"] = out
    return doc


def annotate_henry_text(text, rules, unmapped):
    """Insert set/default/source_ids into the hand-formatted henry.json without reformatting."""
    doc = json.loads(text)
    for p in doc["pairs"]:
        if "source_ids" in p:
            continue
        sids = ids_in(p["source"], rules)
        if not sids:
            unmapped.append(f"henry {p['gas']}: {p['source'][:160]}")
            continue
        name = "iapws-g7-04" if sids[0] == "iapws-g7-04" else sids[0].split("-")[0]
        ins = f'"set": "{name}", "default": true, "source_ids": {json.dumps(sids)},'
        pat = re.compile(r'(\{\s*\n(\s*)"gas": "' + re.escape(p["gas"]) + r'",[^\n]*\n)')
        text, n = pat.subn(lambda m: m.group(1) + m.group(2) + ins + "\n", text, count=1)
        assert n == 1, p["gas"]
    vp = doc["solvents"]["water"]["vapourPressure"]
    if "source_ids" not in vp:
        sids = ids_in(vp["source"], rules)
        if not sids:
            unmapped.append("henry water vapour pressure")
        else:
            text, n = re.subn(r'(\n(\s*)"source": "IAPWS G7-04 \(2004\), Guideline[^\n]*")\n',
                              lambda m: m.group(1) + ",\n" + m.group(2) + f'"source_ids": {json.dumps(sids)}\n', text, count=1)
            assert n == 1
    json.loads(text)  # still valid
    return text


PROPERTY_SOURCE_KEYS = ("vapourPressure", "uniquac", "association", "fusion", "formation")


def annotate_components(doc, rules, unmapped):
    for cid, c in doc["components"].items():
        for key in PROPERTY_SOURCE_KEYS:
            r = c.get(key)
            if isinstance(r, dict) and "source" in r and "source_ids" not in r:
                sids = ids_in(src_text(r["source"]), rules)
                if not sids:
                    unmapped.append(f"components {cid}.{key}: {src_text(r['source'])[:160]}")
                    continue
                c[key] = with_keys_after(r, "source", {"source_ids": sids})
        for name, r in (c.get("properties") or {}).items():
            if "source" in r and "source_ids" not in r:
                sids = ids_in(src_text(r["source"]), rules)
                if not sids:
                    unmapped.append(f"components {cid}.properties.{name}: {src_text(r['source'])[:160]}")
                    continue
                c["properties"][name] = with_keys_after(r, "source", {"source_ids": sids})
        for field in ("constants_source", "omega_source"):
            if field in c and f"{field}_ids" not in c:
                sids = ids_in(c[field], rules)
                if not sids:
                    unmapped.append(f"components {cid}.{field}: {c[field][:160]}")
                    continue
                doc["components"][cid] = c = with_keys_after(c, field, {f"{field}_ids": sids})
    return doc


def annotate_known_issues(doc, rules, unmapped):
    out = []
    for k in doc["issues"]:
        if "source_ids" not in k:
            sids = ids_in(k["reference"], rules)
            if not sids:
                unmapped.append(f"known-issues {k['model']} {k['components']}: {k['reference']}")
            else:
                k = with_keys_after(k, "reference", {"source_ids": sids})
        out.append(k)
    doc["issues"] = out
    return doc


# ------------------------------------------------------------------------------------------
# Who uses each source (for LICENSES.md; the engine computes the same at run time)

PROPERTY_LABELS = {"vapourPressure": "vapour pressure", "uniquac": "UNIQUAC r and q", "association": "vapour association",
                   "fusion": "melting temperature and enthalpy of fusion", "formation": "enthalpy and Gibbs energy of formation",
                   "constants_source": "critical constants and normal boiling point", "omega_source": "acentric factor"}


def uses(binaries, kij, henry, components, issues):
    u = {}
    add = lambda sid, what: u.setdefault(sid, []).append(what)
    for p in binaries["pairs"]:
        for s in p.get("source_ids", []):
            add(s, ("pair", p["model"], p.get("default", True)))
    for p in kij["pairs"]:
        for s in p.get("source_ids", []):
            add(s, ("kij", p["model"], True))
        for s in (p.get("replaced") or {}).get("source_ids", []):
            add(s, ("kij", p["model"], False))
    for p in henry["pairs"]:
        for s in p.get("source_ids", []):
            add(s, ("henry", p["gas"], True))
    for s in henry["solvents"]["water"]["vapourPressure"].get("source_ids", []):
        add(s, ("henry-solvent", "water", True))
    for cid, c in components["components"].items():
        for key in PROPERTY_SOURCE_KEYS:
            for s in (c.get(key) or {}).get("source_ids", []):
                add(s, ("component", PROPERTY_LABELS[key], cid))
        for name, r in (c.get("properties") or {}).items():
            for s in r.get("source_ids", []):
                add(s, ("component", re.sub(r"([A-Z])", lambda m: " " + m.group(1).lower(), name), cid))
        for field in ("constants_source", "omega_source"):
            for s in c.get(f"{field}_ids", []):
                add(s, ("component", PROPERTY_LABELS[field], cid))
    for k in issues["issues"]:
        for s in k.get("source_ids", []):
            add(s, ("issue", k["model"], True))
    return u


def used_for(entry, items):
    parts = []
    pairs = [i for i in items if i[0] == "pair"]
    if pairs:
        d = sum(1 for i in pairs if i[2])
        models = sorted({i[1] for i in pairs})
        parts.append(f"{len(pairs)} {'/'.join(models)} parameter set{'s' if len(pairs) != 1 else ''}"
                     + (f" ({d} default, {len(pairs) - d} alternative)" if d != len(pairs) else ""))
    kij = [i for i in items if i[0] == "kij"]
    if kij:
        d = sum(1 for i in kij if i[2])
        parts.append(f"{len(kij)} k_ij ({', '.join(sorted({i[1] for i in kij}))})" + (f", {len(kij) - d} of them alternative" if d != len(kij) else ""))
    henry = [i[1] for i in items if i[0] == "henry"]
    if henry:
        parts.append("Henry's law constants of " + ", ".join(henry))
    if any(i[0] == "henry-solvent" for i in items):
        parts.append("water vapour pressure of the Henry's law equations")
    comp = [i for i in items if i[0] == "component"]
    if comp:
        props = sorted({i[1] for i in comp})
        parts.append(f"{len(comp)} pure-component record{'s' if len(comp) != 1 else ''} ({', '.join(props)}) of {len({i[2] for i in comp})} component{'s' if len({i[2] for i in comp}) != 1 else ''}")
    if any(i[0] == "issue" for i in items):
        parts.append("known-deviation notes")
    files = entry.get("files", [])
    if files:
        parts.append(", ".join(f"`{f}`" for f in files))
    return "; ".join(parts) or "not used yet"


def md_escape(s):
    return str(s).replace("|", "\\|")


def licenses_table(sources, u):
    rows = ["| Source | Kind | Used for | Why it is open |", "|---|---|---|---|"]
    order = {k: n for n, k in enumerate(KINDS)}
    for sid, e in sorted(sources.items(), key=lambda kv: (order.get(kv[1]["kind"], 99), kv[0])):
        name = e["title"]
        if e.get("authors"):
            name = f"{e['authors']}, {name}"
        if e.get("published"):
            name += f", {e['published']}"
        elif e.get("year"):
            name += f" ({e['year']})"
        link = e.get("url") or (f"https://doi.org/{e['doi']}" if e.get("doi") else "")
        cell = f"{md_escape(name)} ([link]({link}))" + (f", via {md_escape(e['via'])}" if e.get("via") else "") + f"<br>`{sid}`"
        why = md_escape(e["access"]) + (f". {md_escape(e['note'])}" if e.get("note") else "")
        rows.append(f"| {cell} | {e['kind']} | {md_escape(used_for(e, u.get(sid, [])))} | {why} |")
    return "\n".join(rows)


START = "<!-- sources table: generated by validation/python/make_sources.py from sources.json; do not edit by hand -->"
END = "<!-- end of sources table -->"


def licenses_md(old, table):
    if START in old:
        head, rest = old.split(START, 1)
        tail = rest.split(END, 1)[1]
        return head + START + "\n" + table + "\n" + END + tail
    # first run: replace the hand-written table (header row to the first blank line)
    lines = old.split("\n")
    a = next(k for k, l in enumerate(lines) if l.startswith("| Data | Source | License |"))
    b = next(k for k in range(a, len(lines)) if not lines[k].startswith("|"))
    intro = [
        "Every source is listed once in [`sources.json`](sources.json), with an id; parameter records",
        "refer to it in `source_ids` (their text `source` stays). The table below is generated from",
        "that file. Parameters fitted for CHEPTA (tier `fitted`, with `validation/python/`) are",
        "MIT-licensed like the code; the data they were fitted to keeps the terms of its source.",
        "",
    ]
    return "\n".join(lines[:a] + intro + [START, table, END] + lines[b:])


# ------------------------------------------------------------------------------------------


def dump(obj, indent, ascii_):
    return json.dumps(obj, indent=indent, ensure_ascii=ascii_) + "\n"


def main(check):
    val = validation_sources()
    rules = text_rules(val)
    unmapped = []

    files = {
        "binaries": (DATA / "binaries.json", 2, True),
        "kij": (DATA / "kij.json", 1, False),
        "components": (DATA / "components.json", 2, False),
        "issues": (DATA / "known-issues.json", 2, False),
    }
    docs = {k: json.loads(f.read_text()) for k, (f, _, _) in files.items()}
    docs["binaries"] = annotate_binaries(docs["binaries"], rules, unmapped)
    docs["kij"] = annotate_kij(docs["kij"], rules, unmapped)
    docs["components"] = annotate_components(docs["components"], rules, unmapped)
    docs["issues"] = annotate_known_issues(docs["issues"], rules, unmapped)
    henry_text = annotate_henry_text((DATA / "henry.json").read_text(), rules, unmapped)
    if unmapped:
        sys.exit("No source found for:\n  " + "\n  ".join(unmapped))

    # sources: existing entries kept; new ones from the seeds and the validation files
    old = json.loads(SOURCES_FILE.read_text()) if SOURCES_FILE.exists() else {"sources": {}}
    sources = dict(old["sources"])
    for sid, seed in SEEDS.items():
        sources.setdefault(sid, {k: v for k, v in seed.items() if k != "files"})
    cited = {}
    for sid, entry, rel in val:
        cited.setdefault(sid, []).append(rel)
        if sid not in sources:
            sources[sid] = dict(SEEDS[sid]) if entry is None else entry
    used = uses(docs["binaries"], docs["kij"], json.loads(henry_text), docs["components"], docs["issues"])
    for sid in used:
        if sid not in sources:
            if sid not in SEEDS:
                sys.exit(f"source id {sid} is used but has no entry")
            sources[sid] = dict(SEEDS[sid])
    for sid, e in sources.items():
        seed_files = SEEDS.get(sid, {}).get("files", [])
        f = sorted(set(seed_files) | set(cited.get(sid, [])))
        e.pop("files", None)
        if f:
            e["files"] = f
        if e.get("kind") not in KINDS:
            sys.exit(f"source {sid}: kind {e.get('kind')!r} is not one of {KINDS}")
        if not e.get("access") or not (e.get("url") or e.get("doi")):
            sys.exit(f"source {sid}: needs access and a link")
    unused = [s for s in sources if s not in used and not sources[s].get("files")]
    if unused:
        print("sources not used by any record or file:", ", ".join(unused))
    sources = dict(sorted(sources.items()))
    out_sources = {
        "_about": "The CHEPTA Library (proposal 0003): every source once, with an id. Records in the other data files refer to it in `source_ids`. kind: " + ", ".join(KINDS) + ". url: where anyone can read the numbers (the open copy); doi: the original publication; access: why it is open; via: the open copy the numbers were taken from, when it is not the source itself; files: repository files (code, validation data) that use the source besides the data records. Made by validation/python/make_sources.py; entries can be corrected by hand (the script keeps them).",
        "sources": sources,
    }

    outputs = {SOURCES_FILE: dump(out_sources, 2, False), DATA / "henry.json": henry_text}
    for k, (f, ind, asc) in files.items():
        outputs[f] = dump(docs[k], ind, asc)
    outputs[LICENSES_FILE] = licenses_md(LICENSES_FILE.read_text(), licenses_table(sources, used))

    changed = [f for f, t in outputs.items() if not f.exists() or f.read_text() != t]
    if check:
        if changed:
            sys.exit("out of date: " + ", ".join(str(f.relative_to(ROOT)) for f in changed) + " (run validation/python/make_sources.py)")
        print("sources and records are up to date")
        return
    for f in changed:
        f.write_text(outputs[f])
        print("wrote", f.relative_to(ROOT))
    kinds = {}
    for e in sources.values():
        kinds[e["kind"]] = kinds.get(e["kind"], 0) + 1
    print(f"{len(sources)} sources:", ", ".join(f"{n} {k}" for k, n in sorted(kinds.items())))


if __name__ == "__main__":
    main("--check" in sys.argv)

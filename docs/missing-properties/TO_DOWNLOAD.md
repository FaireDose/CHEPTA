# Files to download by hand

The maintainer asked for this list on 2026-10-25 and asked to make it clear on 2026-10-29. These documents are free to read, but their servers refuse scripts, so an assistant cannot open them.

**What to do:**

1. Open the link in your browser.
2. If the page asks you to pay or log in, skip that document: it is not open (docs/DATA_RULES.md, section 1).
3. Otherwise, download the PDF.
4. Upload the PDF in the chat, with its number from this list.

The assistant then reads it, takes the values it holds under DATA_RULES.md, and asks you to check them against the PDF. When a document is done it moves to "Done" at the end of this file, with what it gave.

| # | Document | Link | What to look for | Unlocks |
|---|---|---|---|---|
| 1 | Gowda, MEng thesis, Stellenbosch University (2018): phase equilibrium of limonene and other aromatics | https://scholar.sun.ac.za/handle/10019.1/103666 (the PDF is on that page) | Table 8.12: pure limonene, boiling temperatures at 40-101.4 kPa | limonene's vapour-pressure curve up to 1 atm (held for your decision; MISSING_PROPERTIES_2026-10-28-2.md) |
| 2 | EUR 2282 (Euratom, 1965): thermal conductivity of the saturated vapours of benzene, biphenyl and the terphenyls | http://aei.pitt.edu/61065/1/2282.pdf | the p-terphenyl tables; any density, vapour pressure or critical data it quotes, with their source | p-terphenyl (Rawlings and Ekerdt, Example 4.5) |
| 3 | Z. Naturforsch. B 28 (1973): electrical conductivity of o-, m- and p-terphenyl | https://doi.org/10.1515/znb-1973-5-621 | the density of the molten terphenyls | p-terphenyl's liquid density |
| 4 | J. Sci. Instrum. 35 (1958) 307: a viscometer for organic liquids at high temperature | https://doi.org/10.1088/0950-7671/35/8/307 | viscosities of the terphenyls | p-terphenyl's liquid viscosity |
| 5 | Turk. J. Eng. Environ. Sci. 25 (2001): esterification of acetic acid with ethanol on Amberlyst-15 | https://aj.tubitak.gov.tr/engineering/issues/muh-01-25-6/muh-25-6-2-0001-12.pdf | the rate equation and its constants (k, activation energy, K) | the esterification kinetics example (proposal 0010, step 8) |
| 6 | Su, Zheng, Suga, Watanabe, J. Supercrit. Fluids 218 (2024) 106497: solubility of terephthalic acid in water under hydrothermal conditions (open access, CC BY-NC-ND, on the publisher's site) | https://doi.org/10.1016/j.supflu.2024.106497 | the table of measured solubilities, 423.15-623.15 K at 10 and 20 MPa, and its comparison with earlier data | which of the two archive sets of TPA in water is right (Takebayashi 2012, used now, or Sunsandee 2013, 50 times lower; docs/decisions/2026-11-05-02-solids-everywhere.md), and TPA's curve up to 623 K |
| 7 | Hydraulic Institute, "What types of pumps are used in the mining industry?" (Pumps & Systems, the Hydraulic Institute's FAQ; free to read) | https://www.pumpsandsystems.com/what-types-pumps-are-used-mining-industry | any solids limit for centrifugal slurry pumps (a solids fraction by weight or volume), and what it is based on | a pumped slurry's warning: today the pump warns on every slurry without a number (the maintainer, 2026-11-06; docs/decisions/2026-11-05-04-slurry-and-curves.md). The server refused scripts (403) |
| 10 | Haase and Lorenz, Z. Naturforsch. A 40 (1985), doi 10.1515/zna-1985-0915: enthalpies of mixing of carboxylic acids and alcohols (OpenAlex lists it as open; to a script the publisher's server gave an HTML page, 2026-12-09) | https://doi.org/10.1515/zna-1985-0915 | whether it measured acetic acid + 1-butanol (n-butanol); if so, the table of excess (mixing) enthalpies with its temperature, and the licence or free-access statement on the page | a second, independent excess-enthalpy check of the acetic acid + 1-butanol sets fitted to Grob 2004, ideally at a temperature other than Golikova's 313.15 K, which would test the temperature dependence (the maintainer accepted the row, 2026-12-09; docs/decisions/2026-12-09-10-acid-butanol-grob.md) |
| 11 | Lach and others, J. Solution Chem. (2015): a new Pitzer parameterization for NaOH in water, NaOH + NaCl and NaOH + LiOH; free manuscript on HAL (a robot check refused the script, 2026-12-29) | https://hal.science/hal-01315435v1 | measured values for NaOH mixed with NaCl or LiOH (activity, solubility) | a check of the refitted NaOH and LiOH pairs in mixtures (docs/decisions/2026-12-29-03-ions-and-pitzer.md) |
| 12 | Mendonca, Vaz, Ferra, Port. Electrochim. Acta 19 (2001) 73-82: Pitzer numbers of sodium benzoate; the journal is free, its site refused the script (403, 2026-12-29) | https://doi.org/10.4152/pea.200101073 (also http://hdl.handle.net/10400.6/12319) | the largest concentration measured, the uncertainty, and the table of activity coefficients | today only the two numbers of the abstract are used, to 1 mol/kg (docs/decisions/2026-12-29-07-organic-acids-as-ions.md) |
| 13 | Solubility and freezing points of disodium terephthalate in water and ethylene glycol, J. Chem. Eng. Data (2021), doi 10.1021/acs.jced.1c00052; free manuscript at the Technical University of Denmark (refused the script, 403, 2026-12-29) | https://orbit.dtu.dk/en/publications/02c3175d-1d2e-4764-8e95-078ea4af3d92 | the freezing points of disodium terephthalate in water without glycol, and the solubilities in water and in NaOH | freezing points give the water activity: they would replace the estimate for disodium terephthalate by a fit, and test it for the salts of FDCA and adipic acid; later the crystallizer |

## For your decision, not a download

- **Glycolic acid, enthalpy of formation:** the value is in a copy on ResearchGate. Decide whether a ResearchGate copy counts as open: it is open only if the authors put it there legally, for example an accepted manuscript.

## Paywalled, no free copy found

Listed so they are not searched again. Do not download them for use: a paywalled article may be read to check a number, but it is never cited and its numbers are never used (DATA_RULES.md, section 1). Their free supplements were checked on 2026-10-29 with `open_copy.py --supplements`:

| Article | Gap | Free supplement |
|---|---|---|
| Nikitin et al., Fluid Phase Equilib. (2022), doi:10.1016/j.fluid.2022.113523 | alpha-angelica lactone: critical point, heat capacity | yes (mmc1.pdf); read on 2026-10-27 |
| doi:10.1021/es302276t | levoglucosan | yes (figshare, CC BY-NC 4.0); read on 2026-10-27 |
| doi:10.1021/je980119b | levoglucosan | none |
| doi:10.1134/S0036024410080054 | glycolic acid: formation | no script route; check the article page |
| doi:10.1016/j.jct.2018.07.029 | methyl lactate: formation | yes (mmc1.docx); read on 2026-10-27 (the value is held: it is marked "this work" without saying how it was obtained) |
| Clague and Bernstein (1969) | propionic and butyric acid: dimerization | none found |
| Epshtein, Durynina and Pashinkin, Zh. Prikl. Khim. 37 (1964) 2543 | levoglucosan: liquid vapour pressure | none found |
| Muñoz and Krähenbühl, J. Chem. Eng. Data 46 (2001) 120, doi:10.1021/je000033u (not in the ThermoML Archive) | acetic acid + 1-butanol: isobaric VLE at 26.65 and 53.33 kPa | none (figshare); checked 2026-12-03 |
| Fluid Phase Equilib. (2020) 112518, doi:10.1016/j.fluid.2020.112518 (after the archive's bulk file) | 1,4-butanediol + water: isothermal VLE at 353-373 K | none (no mmc file); checked 2026-12-03 |
| Petit and Ter-Minassian (1974), as the NIST WebBook names it, no DOI found | 1,4-butanediol: liquid heat capacity 297-470 K | not searched (no DOI) |
| Grigor'ev, Yanin et al. (1979), as the NIST WebBook names it, no DOI found | 1-butanol: liquid heat capacity 303-462 K | not searched (no DOI) |
| Martin and Andon, J. Chem. Thermodyn. (1982), as the NIST WebBook names it, no DOI found | acetic acid: liquid heat capacity 13-450 K | not searched (no DOI) |

## Done

| # | Document | Read | What it gave |
|---|---|---|---|
| 9 | Seo, Yim, Kang, Lim, Korean J. Chem. Eng. 41 (2024) 1457-1466, doi 10.1007/s11814-024-00039-y (CC BY-NC 3.0 by the Korean Institute of Chemical Engineers' page) | downloaded free by the maintainer from the Springer page; Table 3 transcribed by the coordinating session, 2026-12-03 | water + 1,4-butanediol T-x-y at 101, 80, 60 and 40 kPa (validation/data/water_bdo_seo2024_*.json). No set written: no NRTL or UNIQUAC fit meets the limits of DATA_RULES section 5, and the temperature-dependent ones predict two liquids inside the data; held for the maintainer (docs/decisions/2026-12-03-02-butyl-acetate-pairs.md). Water + 2,3-butanediol (Table 2) not used: the levo (R,R) form, not CHEPTA's 2,3-butanediol |
| 8 | Privat and Jaubert, "The state of the art of cubic equations of state with temperature-dependent binary interaction coefficients: From correlation to prediction", Fluid Phase Equilib. 567 (2023) 113697, doi 10.1016/j.fluid.2022.113697 (open access, CC BY 4.0, stated on p. 1) | read by the maintainer and the coordinating session, 2026-11-07 (pp. 1-3 and 6-8) | Eq. (15), p. 6: the k_ij(T) family behind k_ij = a + b/T (docs/decisions/2026-11-06-01); section 3.4 and eqs. (25)-(27), p. 8: k_ij(T) falls short for polar and associating mixtures and water traces, and EoS/gE rules such as MHV1 are equivalent to a k_ij(T, z): the case for proposal 0018 |

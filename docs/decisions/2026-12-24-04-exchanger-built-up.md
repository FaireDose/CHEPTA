# 2026-12-24-04: the built-up price of a shell-and-tube exchanger

Branch `claude/cost-exchanger-built-up-c2c`. Records and scripts only, nothing in `src/`.

## Part 1: written before the first run

This part was committed before the new method was run on any price. Later changes are listed in Part 2 with both results.

### The target

The maintainer, 2026-12-24: "improve the built-up exchanger price", to ±60 %.

- A shown price of 100 means a real price from 40 to 160: calculated over real, less one, from −37.5 % to +150 %.
- **Pass: at least 8 of 10 real prices inside,** counted on the prices kept aside. The share within ±30 % and the median
  error (without its sign) are reported as well.
- No factor is fitted to make prices agree. A gap that remains is shown as a gap.

### What is already known, and what is kept aside

- **The 13 published US prices cannot be a blind test.** Their prices, and the errors of the old route on each, are printed in
  decision 2026-12-24-02 and were read before this method was written.
- **The 33 ordinary Ukrainian contract prices** have not been tried with a built-up route. While this was written, their sizes,
  materials and designs were read with the price fields removed. Known from decision 2026-12-24-03: the lowest, median and
  highest price of each kind, the prices of `ua24-hx-200` and `ua18-hx-96`, and one bid of the tender of `ua21-hx-22p5`.
- **Kept aside by a fixed rule, whole buyers only:** the three buyers of which a price was seen (33126849, 30019775, 03342250) are
  open. The other buyers are put in the order of the SHA-256 of their register code, and taken until half of the 33 prices
  are kept. This gives 17 prices of 8 buyers:
  `ua17-hx-53p9`, `ua18-hx-53p9`, `ua19-hx-53p9`, `ua21-hx-56p8`, `ua25-hx-125`, `ua21-hx-0p83`, `ua23-hx-37`, `ua24-hx-37`,
  `ua25-hx-37`, `ua26-hx-31`, `ua23-hx-53p9`, `ua25-hx-20p6b`, `ua25-hx-28p5b`, `ua22-hx-20p6`, `ua25-hx-140`,
  `ua21-hx-13p8`, `ua21-hx-76p8`.
- The other 16 are open: they show blunders while the script is written. The script refuses to use a price that is kept
  aside until its constant `FROZEN` is set, in a commit of its own.
- The two modules of 160 bar hold pipework and instruments. They are shown, not judged.

### The method

> price = material at the price a small shop pays + shop hours × what the trade earns per production hour

It is the way the trade's own accounts add up: value of shipments = cost of materials + value added. So wages, supervision,
engineering, sales, overhead and profit are all inside the second term, and none is added a second time.

1. **Weight.** The geometry of decision 2026-12-24-02 (walls, tube sheets, flanges, covers, channels, baffles). New: nozzles and
   supports 15 % on shell and channels, as for the vessels there; discs are cut from squares, so their plate is 4/π heavier.
2. **Material price.** Eurostat trade value per kg of the year, by kind: tubes, plate up to 10 mm, plate above 10 mm, flanges.
   Then the metal merchant's margin, US Census, wholesale of metals, 2022: 18.2 % of sales. Bolts: 2.1 % of all material (Census
   2022, materials of boiler and exchanger makers).
3. **Hours for the tubes.** From the exchanger maker Foster Wheeler (Lockheed for the US Department of Energy, 1978, Appendix H,
   labour and overhead at 15 $ per hour). Table H-17 for each joint, each drilled hole and each foot of weld. What is left of the
   total hours per tube (Tables H-3 and H-10, slope of labour against number of tubes) is cutting, insertion, handling and
   testing. Tube ends are rolled; near 3,000 psig they are also welded.
4. **Hours for the body.** From the real prices of ordinary US vessels: price less plate, against weight, divided by the US shop
   rate. Stainless bodies use the stainless vessels. This holds rolling, welding, nozzles, inspection, test and papers of a
   vessel. Walls above 25 mm get the seam hours of Table H-17 on top, in proportion to the square of the wall.
5. **Shop rate, US.** Census 2022, NAICS 332410: value added 3,179.3 M$ / 28.9 M production hours = 110.0 $ per hour, moved with the
   hourly earnings in fabricated metal products (BLS).
6. **Shop rate, Ukraine.** State Statistics Service, activity 25.3, each year: value added / hours of all employees. To make it the
   same quantity as the US one, two US shares are used: production workers among all employees, and bought services in value added.
   After 2024 it moves with the hourly wage in machine building.
7. **The hours are the same in both countries.** Only the shop rate, and the year of the material price, differ.

Assumed where the source prints nothing: US units as in 2026-12-24-02; Ukrainian water heaters and oil coolers have brass tubes of
16 x 1 mm, other units carbon steel tubes; 3 m long; steam-water heaters are complete units, "sections" have no channels and covers.

Compared but never used inside: Roma Tre's times (Caputo and others 2016), and the labour formulas of TRW for the US Department of
Energy (1978), fitted to one maker's estimates for shells of 18 ft and more.

## Part 2: the runs, in their order

1. **Open prices, first run of the script, nothing changed after it.** Ukraine, open: 15 of 16 inside, 10 of 16 within ±30 %, median
   error 21 %. US, ordinary (prices known before): 4 of 5 inside, median error 33 %. US, near 3,000 psig: 0 of 6, median error 64 %.
2. **The method was frozen as it was,** in the commit that sets `FROZEN`. No kept-aside price had been read by the script before.

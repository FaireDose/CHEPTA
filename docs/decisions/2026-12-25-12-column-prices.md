# 2026-12-25-12: prices of distillation columns

Branch `claude/cost-columns-c2n`. Records, scripts and rules only, nothing in `src/`.

## Part 1: written before the comparison

Committed before any column price was compared with a calculated one. **Known before:** all prices below, read during the search; the weights by the
formula (option `--weights` reads no price); and from decision 2026-12-25-01 that the published formula reads 44 and 58 % too high on the two US tray columns.

**Which prices count.** Only a maker's quote or a paid purchase, for a column up to 8 m wide. The same goods count once, and a paid price goes before a quote. A source that mixes
quotes with other data and does not say which is which is "unclear": shown, not counted.

**Known now: only four such prices from four sources.** The rule asks for five. So there will be **no verdict**, whatever comes out.

**Route 1, the method proposed.** Price = shell + internals.

- **Weight of the shell:** as printed; else section 9 of [COST_METHOD.md](../COST_METHOD.md) with the printed width, height, wall and design pressure.
- **Price of the shell:** the accepted line of section 22 for stainless steel, 1,033 × W^0.6478 from the weight of a 45 m³ tank (3,763 kg) up, below that 1,821 × W^0.5361. None of the four columns is in these
  lines, so nothing has to be left out. Shown beside it: the same without NREL's tanks, because one contractor (Harris Group) stands behind them and behind one of the columns.
- **Carbon steel:** half of stainless (EPA: 1.6 to 2.3 times, middle 2.0).
- **Packing with its internals:** volume of the bed × the mean of Bechtel's real bids. Where no bed height is printed, half the height.
- **Trays:** Guthrie's published formula (section 17). There is no real price of a tray of useful size, so this part cannot be tested.

**Route 2.** The real columns of the other sources, each moved with weight^0.86 (section 21), geometric mean, the tested source left out.

**Route 3.** Guthrie's published formula for the shell too.

**Seen in the weights, before any comparison:** Pritchard 1981 prints weights. For its four columns up to 2 bar the wall formula gives only 36 to 48 % of them, for the two at 27 bar 93 and 94 %. Wind, skirt and
ladders are not in the formula. Route 1 stays as it is. **Route 1b** is shown beside it: calculated weight × 2.3 for columns below 10 bar without a printed weight or wall (2.3 = geometric mean of the four).

**Also shown, in no verdict:** the two columns of Wooley 1999 (the contractor's own database), the unclear prices, and the estimates of programs and textbooks. Above 21 bar no price is given.

**Pass** would be: calculated over real, less one, between −37.5 and +150 % for at least 8 of 10, at least 5 prices from 2 sources. **Nothing is changed after the result is seen.**

/**
 * Money over the years: the formulas of the US Environmental Protection Agency's cost manual (J. L. Sorrels and T. G. Walton, EPA Air Pollution Control
 * Cost Manual, 7th edition, Section 1, Chapter 2, November 2017; work of the US Government), equations 2.7 to 2.8a and section 2.5.4.1. docs/COST_METHOD.md.
 *
 *  - years are whole numbers, money flows at the end of each year, the plant is paid at the start (year 0); no taxes, no inflation (all in today's money);
 *  - EPA prints its equation 2.6 with the recovery factor inside the sum; its text and its Table 2.6 use the plain discount factor 1/(1+i)^t, as here.
 */
import { fail } from "../util/errors.js";

const check = (i, n) => {
  if (!(typeof i === "number" && Number.isFinite(i) && i >= 0 && i < 1)) throw fail("BAD_INPUT", `The interest is a share of a year from 0 to below 1, such as 0.1 for 10 % (got ${JSON.stringify(i)}).`);
  if (!(Number.isInteger(n) && n >= 1 && n <= 100)) throw fail("BAD_INPUT", `The years must be a whole number from 1 to 100 (got ${JSON.stringify(n)}).`);
};

/** 1 / (1+i)^t: what one dollar of year t is worth today. */
export const discountFactor = (i, t) => (1 + i) ** -t;

/** Capital recovery factor, equation 2.8a: the equal yearly payment for each dollar spent at the start. */
export function capitalRecoveryFactor(i, n) {
  check(i, n);
  return i === 0 ? 1 / n : i * (1 + i) ** n / ((1 + i) ** n - 1);
}

/** Net present value of [year 0, year 1, ...], section 2.5.4.1. */
export function netPresentValue(flows, i) {
  check(i, 1);
  return flows.reduce((s, x, t) => s + x * discountFactor(i, t), 0);
}

/** Simple payback: the plant's cost over what is left of the income each year; null when nothing is left. */
export const paybackYears = (plant, left_per_year) => (left_per_year > 0 ? plant / left_per_year : null);

/** The yearly cost of the money in a plant and in its stocks. The stocks' money comes back at the end, so only its interest counts. */
export function capitalCharge({ plant, stock = 0 }, i, n) {
  return plant * capitalRecoveryFactor(i, n) + stock * i;
}

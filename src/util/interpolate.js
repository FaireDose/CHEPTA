/**
 * A smooth function of one variable that is slow to calculate, replaced by polynomials (Chebyshev nodes, barycentric form; J.-P. Berrut and
 * L. N. Trefethen, SIAM Review 46 (2004) 501, free copy: https://people.maths.ox.ac.uk/trefethen/barycentric.pdf). Each piece is made when it is first needed.
 * With 10 K pieces and 9 nodes the properties of water come out within 1e-10 of the function itself (test/electrolyte-flash.test.js).
 *
 *   const f = pieces(T => slow(T), { from: 273.15, to: 473.15, width: 10 });   f(300)     outside from..to the function itself is called
 */
const N = 8;
const X = Array.from({ length: N + 1 }, (_, k) => Math.cos(Math.PI * k / N));
const W = X.map((_, k) => (k % 2 ? -1 : 1) * (k === 0 || k === N ? 0.5 : 1));

export function pieces(fn, { from, to, width }) {
  const made = new Map();
  return x => {
    if (!(x >= from && x <= to)) return fn(x);
    const p = Math.min(Math.floor((x - from) / width), Math.ceil((to - from) / width) - 1), a = from + p * width, mid = a + width / 2;
    let v = made.get(p);
    if (!v) made.set(p, v = X.map(t => fn(mid + t * width / 2)));
    const t = (x - mid) / (width / 2);
    let num = 0, den = 0;
    for (let k = 0; k <= N; k++) {
      const d = t - X[k];
      if (d === 0) return v[k];
      const w = W[k] / d;
      num += w * v[k]; den += w;
    }
    return num / den;
  };
}

/**
 * One mixture with ions, written with other whole components: NaOH + HCl or NaCl + water, NaCl + KNO3 or KCl + NaNO3. What no fast reaction changes (elements,
 * charge) stays the same, so the solution, its enthalpy and its pH stay the same (proposal 0035, steps E7 and E8). A crystal or a slow reaction takes a
 * component away that the feed may hold in another form: then the amounts are written again, with the least change, so that none is negative.
 */
export const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };

/** Solve A x = b (A is changed); null when singular. */
export function linear(A, b, tiny = 1e-300) {
  const n = b.length;
  b = Array.from(b);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let i = c + 1; i < n; i++) if (Math.abs(A[i][c]) > Math.abs(A[p][c])) p = i;
    if (!(Math.abs(A[p][c]) > tiny)) return null;
    [A[p], A[c]] = [A[c], A[p]]; [b[p], b[c]] = [b[c], b[p]];
    for (let i = c + 1; i < n; i++) { const f = A[i][c] / A[c][c]; if (f) { for (let j = c; j < n; j++) A[i][j] -= f * A[c][j]; b[i] -= f * b[c]; } }
  }
  for (let i = n - 1; i >= 0; i--) { for (let j = i + 1; j < n; j++) b[i] -= A[i][j] * b[j]; b[i] /= A[i][i]; }
  return b.every(Number.isFinite) ? b : null;
}
/** Orthonormal vectors that A maps to zero (A: rows by n). */
function nullSpace(A, n) {
  const rows = [], reduce = (v, basis) => { for (let pass = 0; pass < 2; pass++) for (const b of basis) { const d = dot(v, b); for (let i = 0; i < n; i++) v[i] -= d * b[i]; } return Math.sqrt(dot(v, v)); };
  for (const r of A) { const v = Array.from(r), size = Math.sqrt(dot(v, v)); if (!(size > 0)) continue; const left = reduce(v, rows); if (left > 1e-9 * size) rows.push(v.map(x => x / left)); }
  const out = [];
  for (let i = 0; i < n && out.length < n - rows.length; i++) { const v = new Array(n).fill(0); v[i] = 1; const left = reduce(v, [...rows, ...out]); if (left > 1e-6) out.push(v.map(x => x / left)); }
  return out;
}
/** Every choice of `size` of the numbers 0..n-1. */
export function* choices(n, size, from = 0, head = []) {
  if (head.length === size) { yield head; return; }
  for (let i = from; i < n; i++) yield* choices(n, size, i + 1, [...head, i]);
}

/**
 * The shortest t with G t >= h (G: rows), or null when there is none: least distance programming by nonnegative least squares (C. L. Lawson and
 * R. J. Hanson, Solving Least Squares Problems, SIAM 1995, chapter 23, algorithms NNLS and LDP).
 */
export function leastDistance(G, h) {
  const m = G.length, d = G[0].length, big = Math.max(...h.map(Math.abs), 1e-300), E = G.map((g, i) => [...g, h[i] / big]);   // E: the columns
  const on = new Array(m).fill(false), u = new Array(m).fill(0);
  const residual = () => { const r = new Array(d + 1).fill(0); r[d] = 1; for (let i = 0; i < m; i++) if (u[i]) for (let k = 0; k <= d; k++) r[k] -= u[i] * E[i][k]; return r; };
  for (let round = 0; round < 6 * m + 20; round++) {
    const r = residual(), w = E.map(e => dot(e, r));
    let q = -1;
    for (let i = 0; i < m; i++) if (!on[i] && w[i] > 1e-12 && (q < 0 || w[i] > w[q])) q = i;
    if (q < 0) break;
    on[q] = true;
    for (let inner = 0; inner <= m; inner++) {
      const P = E.map((_, i) => i).filter(i => on[i]), z = linear(P.map(i => P.map(j => dot(E[i], E[j]))), P.map(i => E[i][d]), 1e-14);
      if (!z) { on[q] = false; u[q] = 0; w[q] = 0; break; }
      if (z.every(v => v > 0)) { P.forEach((i, k) => { u[i] = z[k]; }); break; }
      let a = 1;
      P.forEach((i, k) => { if (z[k] <= 0) a = Math.min(a, u[i] / (u[i] - z[k] || 1e-300)); });
      P.forEach((i, k) => { u[i] += a * (z[k] - u[i]); if (u[i] <= 1e-14) { u[i] = 0; on[i] = false; } });
    }
  }
  const r = residual(), size = dot(r, r);   // r = f - E u
  if (!(size > 1e-20) || !(r[d] > 1e-10)) return null;
  // the same answer without the rounding of the search: the rows that hold it, met exactly
  const P = E.map((_, i) => i).filter(i => u[i] > 0), y = linear(P.map(i => P.map(j => dot(G[i], G[j]))), P.map(i => h[i]), 1e-14);
  return y ? G[0].map((_, k) => P.reduce((a, i, q) => a + G[i][k] * y[q], 0)) : r.slice(0, d).map(v => -v / r[d] * big);
}

const known = new WeakMap();
/** @param {object} liq  a liquid of src/thermo/electrolyte/liquid.js */
export function wholeComponents(liq) {
  if (known.has(liq)) return known.get(liq);
  const { ids, n, iw, roles } = liq, zero = () => new Array(n).fill(0);
  let ways = null;
  const exchange = () => {
    if (ways) return ways;
    const list = ids.map((_, i) => i).filter(i => i !== iw && roles[i].dissolves);
    const sys = list.length ? liq.solverFor(list).sys : null;
    // columns: the components; "other" molecules take no part
    const rows = sys ? sys.conserved.map((r, k) => { const v = zero(); list.forEach((i, c) => { v[i] = r[c]; }); if (k === sys.conserved.length - 1) v[iw] = 1; return v; }) : [zero().map((_, i) => (i === iw ? 1 : 0))];
    ids.forEach((_, i) => { if (i !== iw && !roles[i].dissolves) { const v = zero(); v[i] = 1; rows.push(v); } });
    return (ways = { sys, rows, free: nullSpace(rows, n) });
  };
  /** The amounts nearest to l0 with the same atoms and charges and none below its floor; null when there are none. */
  function settle(l0, floor = null) {
    const low = i => floor?.[i] ?? 0;
    let ok = true;
    for (let i = 0; i < n; i++) if (l0[i] < low(i)) { if (l0[i] > low(i) - 1e-15) continue; ok = false; break; }
    if (ok) return l0.map((v, i) => Math.max(v, low(i)));
    const Z = exchange().free, d = Z.length;
    if (!d) return null;
    let best = null, size = Infinity;
    const rows = l0.map((_, i) => Z.map(z => z[i])), at = l0.map((_, i) => i).filter(i => dot(rows[i], rows[i]) > 1e-20);
    if (l0.some((v, i) => v < low(i) - 1e-15 && !at.includes(i))) return null;
    if (d > 4) {   // too many choices to try them all
      const t = leastDistance(at.map(i => rows[i]), at.map(i => low(i) - l0[i])), l = t && l0.map((v, i) => v + dot(rows[i], t));
      return l && l.every((v, i) => v >= low(i) - 1e-11 * (1 + Math.abs(l0[i]))) ? polish(l, l0, low) : null;
    }
    for (let k = 1; k <= d; k++) for (const pick of choices(at.length, k)) {
      const S = pick.map(q => at[q]), y = linear(S.map(i => S.map(j => dot(rows[i], rows[j]))), S.map(i => low(i) - l0[i]), 1e-14);
      if (!y) continue;
      const t = Z.map((_, q) => S.reduce((a, i, r) => a + rows[i][q] * y[r], 0)), s = dot(t, t);
      if (s >= size) continue;
      const l = l0.map((v, i) => v + dot(rows[i], t));
      if (l.every((v, i) => v >= low(i) - 1e-13 * (1 + Math.abs(l0[i])))) { best = l.map((v, i) => Math.max(v, low(i))); size = s; }
    }
    return best;
  }
  /** l with nothing below its floor and, to the last digits, the same atoms and charges as l0: what clamping took is given back where there is room. */
  function polish(l, l0, low = () => 0) {
    const Z = exchange().free;
    l = l.map((v, i) => Math.max(v, low(i)));
    for (let pass = 0; pass < 4; pass++) {
      const d = l0.map((v, i) => v - l[i]);
      for (const z of Z) { const a = dot(z, d); for (let i = 0; i < n; i++) d[i] -= a * z[i]; }   // only what the exchange cannot explain
      l = l.map((v, i) => Math.max(v + d[i], low(i)));
    }
    return l;
  }
  const out = { exchange, settle, polish };
  known.set(liq, out);
  return out;
}

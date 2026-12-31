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
  const out = { exchange, settle };
  known.set(liq, out);
  return out;
}

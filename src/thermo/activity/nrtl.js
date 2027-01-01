const T_REF = 350;   // K
/**
 * a_ij + b_ij / T + c_ij ln T of NRTL (tau), UNIQUAC and Wilson (the exponent): null where no pair has a c, else T => (i, j) => value.
 * A pair with a c is evaluated from 350 K, a' + b (1/T - 1/350) + c ln(T/350): the same number without the cancelling of large terms, whose
 * rounding would show in the heat of mixing (a difference over 0.02 K). The pairs without c stay a + b / T.
 */
export function withLnT({ a, b, c }) {
  if (!c?.some(row => row.some(v => v !== 0))) return null;
  const at = a.map((row, i) => row.map((v, j) => v + b[i][j] / T_REF + c[i][j] * Math.log(T_REF)));
  return T => { const u = 1 / T - 1 / T_REF, w = Math.log(T / T_REF); return (i, j) => (c[i][j] ? at[i][j] + b[i][j] * u + c[i][j] * w : a[i][j] + b[i][j] / T); };
}

/**
 * NRTL activity coefficients.
 * tau_ij = a_ij + b_ij / T + c_ij ln T (T in K),  G_ij = exp(-alpha_ij tau_ij)
 * The c term is optional (decision 2027-01-01-01): one of the temperature terms of the open thermo library's NRTL (tau = A + B/T +
 * E ln T + F T + G/T^2 + H T^2; https://thermo.readthedocs.io/thermo.nrtl.html). Without it the result is a + b / T to the last digit.
 *
 * @param {{a:number[][], b:number[][], alpha:number[][], c?:number[][]}} p  n x n matrices
 * @returns {(x:number[], T:number)=>number[]}  returns activity coefficients gamma_i
 */
export function nrtl(p) {
  const n = p.a.length, more = withLnT(p);
  return function gammas(x, T) {
    const exponent = more?.(T);
    const tau = [], G = [];
    for (let i = 0; i < n; i++) {
      tau.push([]); G.push([]);
      for (let j = 0; j < n; j++) {
        const t = exponent ? exponent(i, j) : p.a[i][j] + p.b[i][j] / T;
        tau[i].push(t);
        G[i].push(Math.exp(-p.alpha[i][j] * t));
      }
    }
    // column sums: S_j = sum_k x_k G_kj,  C_j = sum_k x_k tau_kj G_kj
    const S = new Array(n).fill(0), C = new Array(n).fill(0);
    for (let j = 0; j < n; j++) {
      for (let k = 0; k < n; k++) { S[j] += x[k] * G[k][j]; C[j] += x[k] * tau[k][j] * G[k][j]; }
    }
    const g = new Array(n);
    for (let i = 0; i < n; i++) {
      let s = C[i] / S[i];
      for (let j = 0; j < n; j++) s += x[j] * G[i][j] / S[j] * (tau[i][j] - C[j] / S[j]);
      g[i] = Math.exp(s);
    }
    return g;
  };
}

/**
 * The matrix c_ij of the ln T terms of NRTL, UNIQUAC and Wilson, or null where no pair has one.
 * @param {number[][]} [c]
 */
export const temperatureTerm = c => (c?.some(row => row.some(v => v !== 0)) ? c : null);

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
  const n = p.a.length, c = temperatureTerm(p.c);
  return function gammas(x, T) {
    const lnT = c && Math.log(T);
    const tau = [], G = [];
    for (let i = 0; i < n; i++) {
      tau.push([]); G.push([]);
      for (let j = 0; j < n; j++) {
        let t = p.a[i][j] + p.b[i][j] / T;
        if (c && c[i][j]) t += c[i][j] * lnT;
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

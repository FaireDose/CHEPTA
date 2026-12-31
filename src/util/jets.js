/**
 * Numbers that carry their exact first and second derivatives (forward differentiation, second order): a formula written once with these gives its gradient and its
 * matrix of second derivatives without rounding error. For small sets of variables; memory is taken from one block, given back by reset().
 *
 *   const J = jets(3); J.reset();
 *   const x = J.variable(2, 0), y = J.variable(5, 1), f = J.log(J.mul(x, y));   J.value(f), J.d(f, 0), J.dd(f, 0, 1)
 */
export function jets(n, room = 400) {
  const size = 1 + n + (n * (n + 1)) / 2;
  let mem = new Float64Array(size * room), used = 0;
  const at = (i, j) => (i >= j ? 1 + n + (i * (i + 1)) / 2 + j : 1 + n + (j * (j + 1)) / 2 + i);
  const take = () => {
    if ((used + 1) * size > mem.length) { const more = new Float64Array(mem.length * 2); more.set(mem); mem = more; }
    return used++ * size;
  };
  const zero = () => { const r = take(); mem.fill(0, r, r + size); return r; };
  /** f(a) from the value and the first and second derivative of f at a. */
  const chain = (a, f0, f1, f2) => {
    const r = take();
    mem[r] = f0;
    for (let i = 1; i <= n; i++) mem[r + i] = f1 * mem[a + i];
    for (let i = 0, k = 1 + n; i < n; i++) { const g = f2 * mem[a + 1 + i]; for (let j = 0; j <= i; j++, k++) mem[r + k] = f1 * mem[a + k] + g * mem[a + 1 + j]; }
    return r;
  };
  const J = {
    n, reset() { used = 0; },
    value: a => mem[a], d: (a, i) => mem[a + 1 + i], dd: (a, i, j) => mem[a + at(i, j)],
    constant(v) { const r = zero(); mem[r] = v; return r; },
    /** place i among the variables; i < 0: a constant */
    variable(v, i) { const r = zero(); mem[r] = v; if (i >= 0) mem[r + 1 + i] = 1; return r; },
    /** a function of the variable i alone: value, slope, second derivative */
    of(v, d, dd, i) { const r = zero(); mem[r] = v; if (i >= 0) { mem[r + 1 + i] = d; mem[r + at(i, i)] = dd; } return r; },
    /** sum of c_k a_k: J.sum(a1, c1, a2, c2, ...) */
    sum(...q) { const r = zero(); for (let k = 0; k < q.length; k += 2) { const a = q[k], c = q[k + 1]; for (let i = 0; i < size; i++) mem[r + i] += c * mem[a + i]; } return r; },
    add(a, b) { const r = take(); for (let i = 0; i < size; i++) mem[r + i] = mem[a + i] + mem[b + i]; return r; },
    /** a += c b, in place */
    into(a, b, c = 1) { for (let i = 0; i < size; i++) mem[a + i] += c * mem[b + i]; return a; },
    scale(a, c) { const r = take(); for (let i = 0; i < size; i++) mem[r + i] = c * mem[a + i]; return r; },
    mul(a, b) {
      const r = take(), u = mem[a], v = mem[b];
      mem[r] = u * v;
      for (let i = 1; i <= n; i++) mem[r + i] = u * mem[b + i] + v * mem[a + i];
      for (let i = 0, k = 1 + n; i < n; i++) { const p = mem[a + 1 + i], q = mem[b + 1 + i]; for (let j = 0; j <= i; j++, k++) mem[r + k] = u * mem[b + k] + v * mem[a + k] + p * mem[b + 1 + j] + q * mem[a + 1 + j]; }
      return r;
    },
    inverse(a) { const v = 1 / mem[a]; return chain(a, v, -v * v, 2 * v * v * v); },
    div: (a, b) => J.mul(a, J.inverse(b)),
    log(a) { const v = 1 / mem[a]; return chain(a, Math.log(mem[a]), v, -v * v); },
    exp(a) { const v = Math.exp(mem[a]); return chain(a, v, v, v); },
    power(a, p) { const x = mem[a], v = x ** p; return chain(a, v, p * v / x, p * (p - 1) * v / (x * x)); },
  };
  return J;
}

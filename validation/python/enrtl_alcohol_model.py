"""Electrolyte NRTL for salts in water with methanol or ethanol, for many solutions at once (proposal 0035, step E11, second part). Used by enrtl_alcohol_fit.py; the
engine has its own code (src/thermo/electrolyte/enrtl-alcohol.js) and reference_enrtl_alcohol.py checks both on another road.

One function, the excess Gibbs energy over R T of w mol of free water, n_s of the alcohols and n_i of the ions, X_i = n_i |z_i|; all else is a derivative of it (complex step):

    G = sum_m n_m S_m/D_m + sum_i X_i U_i/V_i - sum_i X_i (g_iw tau_iw + tau_wi) - (4 A J/rho) ln(1 + rho sqrt(J/N)) + sum_i n_i z_i^2 L/(2 r) (1/eps - 1/eps_w)
    centre molecule m: D_m = sum_m' n_m' G_m'm + sum_i X_i g_im, S_m the same with each term times its tau;  centre ion i: V_i = sum_m n_m g_mi + E, U_i = sum_m n_m g_mi tau_mi
    g of an ion with a molecule: the mean over the opposite ions, weighted by their charge E;  tau = -ln(g)/0.2;  between molecules the NRTL pair of CHEPTA with its own alpha
    A = A_water sqrt(V_w/V) (eps_w/eps)^1.5;  V: mean molar volume, eps: mean by mass of the free solvents;  L = e^2/(4 pi eps0 k T)
Without salt G is the NRTL equation; without alcohol it is that of enrtl_model.py. Water bound to the cations as there: the free water is found from the activity of water.
"""
import json
import math
from pathlib import Path

import numpy as np

from enrtl_model import AL, H, MW, R, RHO, T0, TRACE, at, slope_dh   # noqa: F401

ROOT = Path(__file__).resolve().parents[2]
M = {"methanol": 0.0320419, "ethanol": 0.0460684}
BETA = {"methanol": 0.7, "ethanol": 0.3}   # water's activity in the salt-free mixture is near n_w/(n_w + BETA n_s)
KAPPA = {"Ca+2": 0.2}   # how well alcohol takes a place on this cation, against water's; 1 for every other
L_BJ = 1.671008e-3 * 1e8   # e^2/k in Angstrom K, the same number as in src/thermo/electrolyte/water.js


def polynomial(p, T):
    p = list(p) + [0, 0]
    return p[0] + p[1] * (1 / T - 1 / T0) + p[2] * np.log(T / T0)


class Solvents:
    """what the solvents bring: permittivity, volume, the NRTL pairs"""

    def __init__(self, eps, volume, nrtl):
        self.eps, self.volume, self.nrtl = eps, volume, nrtl   # eps[name](T), volume[name](T) m3/mol, nrtl[(i, j)] = (a, b, c, alpha): tau = a + b/T + c ln T


class Mixed:
    def __init__(self, ids, z, pairs, solvents, names, alcohol, radius):
        """pairs: the numbers in water {(c, a): {tau_wca, tau_caw, N, lnK}}; alcohol: {(name, c, a): {"tau_sca", "tau_cas"}}; radius: {ion: Angstrom}"""
        self.ids, self.z, self.s, self.names = ids, np.array(z, float), solvents, names
        self.c = [i for i, q in enumerate(z) if q > 0]
        self.a = [i for i, q in enumerate(z) if q < 0]
        self.p = {(c, a): pairs.get((ids[c], ids[a]), TRACE) for c in self.c for a in self.a}
        self.q = {(k, c, a): alcohol[names[k], ids[c], ids[a]] for k in range(len(names)) for c in self.c for a in self.a}
        self.r = [radius[i] for i in ids]
        self.bound = [k for k, v in self.p.items() if v.get("N")]

    def terms(self, T):
        t = np.atleast_1d(T)
        real = [float(x) for x in np.real(t)]
        v = np.array([slope_dh(x) for x in real])
        A = (v[:, 0] + 1j * np.imag(t) * v[:, 1]) / np.sqrt(MW)
        S = self.s
        return {"A": A, "eps": [S.eps["water"](t)] + [S.eps[n](t) for n in self.names], "vol": [S.volume["water"](t)] + [S.volume[n](t) for n in self.names]}

    def G(self, T, nm, n, t):
        """nm: [free water, alcohols...], n: ions"""
        z, X = self.z, [v * abs(q) for v, q in zip(n, self.z)]
        K = len(nm)
        name = ["water"] + self.names
        tau, g = {}, {}
        for i in range(K):
            for j in range(K):
                if i == j:
                    tau[i, j], g[i, j] = 0, 1
                else:
                    a, b, c, al = self.s.nrtl[name[i], name[j]]
                    tau[i, j] = a + b / T + c * np.log(T)
                    g[i, j] = np.exp(-al * tau[i, j])
        gw = {}
        for k, v in self.p.items():
            gw[0, k] = (np.exp(-AL * at(v["tau_wca"], T)), np.exp(-AL * at(v["tau_caw"], T)))
            for m in range(1, K):
                q = self.q[(m - 1,) + k]
                gw[m, k] = (np.exp(-AL * at(q["tau_sca"], T)), np.exp(-AL * at(q["tau_cas"], T)))
        D = [sum(nm[i] * g[i, m] for i in range(K)) for m in range(K)]
        S = [sum(nm[i] * g[i, m] * tau[i, m] for i in range(K)) for m in range(K)]
        out = 0
        for own, other in ((self.c, self.a), (self.a, self.c)):
            E = sum(X[j] for j in other)
            for i in own:
                keys = [(i, j) if own is self.c else (j, i) for j in other]
                V, U = E, 0
                for m in range(K):
                    a = sum(X[j] * gw[m, q][0] for j, q in zip(other, keys)) / E
                    b = sum(X[j] * gw[m, q][1] for j, q in zip(other, keys)) / E
                    ta, tb = -np.log(a) / AL, -np.log(b) / AL
                    V, U = V + nm[m] * a, U + nm[m] * a * ta
                    D[m], S[m] = D[m] + X[i] * b, S[m] + X[i] * b * tb
                    if m == 0:
                        out = out - X[i] * (b * tb + ta)
                out = out + X[i] * U / V
        out = out + sum(nm[m] * S[m] / D[m] for m in range(K))
        N, J = sum(nm) + sum(n), sum(v * q * q for v, q in zip(n, z)) / 2
        mass = [nm[0] * MW] + [nm[m] * M[self.names[m - 1]] for m in range(1, K)]
        eps = sum(m * e for m, e in zip(mass, t["eps"])) / sum(mass)
        vol = sum(m * v for m, v in zip(nm, t["vol"])) / sum(nm)
        A = t["A"] * np.sqrt(t["vol"][0] / vol) * (t["eps"][0] / eps)**1.5
        out = out - 4 * A * J / RHO * np.log(1 + RHO * np.sqrt(J / N))
        out = out + sum(v * q * q / rr for v, q, rr in zip(n, z, self.r)) * L_BJ / (2 * T) * (1 / eps - 1 / t["eps"][0])
        E, tot = sum(X[j] for j in self.a), sum(mass)
        for (k, c, a), q in self.q.items():
            if q.get("t1"):
                w = mass[k + 1] / tot
                out = out + X[c] * X[a] / E * w * (at(q["t1"], T) + at(q.get("t2", [0]), T) * mass[0] / tot + at(q.get("u", [0]), T) * X[c] * X[a] / E / N)
        return out

    def mu_water(self, T, nm, n, t):
        q = [nm[0] + 1j * H] + list(nm[1:])
        return np.imag(self.G(T, q, n, t)) / H + np.log(np.real(nm[0]) / np.real(sum(nm) + sum(n)))

    def places(self, T, n):
        E = sum(n[a] * abs(self.z[a]) for a in self.a)
        return [(n[c] * n[a] * abs(self.z[a]) / E * self.p[c, a]["N"], np.exp(at(self.p[c, a]["lnK"], T)), KAPPA.get(self.ids[c], 1)) for c, a in self.bound]

    def alcohol_share(self, water, ns):
        """0 in water, 1 in dry alcohol: how far the alcohol takes the places on the cations"""
        b = sum(BETA[s] * v for s, v in zip(self.names, ns))
        return b / (water + b)

    def bind(self, T, water, ns, n, aw):
        q = self.alcohol_share(water, ns)
        return -sum(v * np.log((1 + K * (aw + k * q)) / (1 + K)) for v, K, k in self.places(T, n)) if self.bound else 0

    def state(self, T, water, ns, n):
        """moles in; returns them as arrays, the free water and ln a_w as the free liquid has it"""
        n = [np.asarray(v, complex) for v in n]
        ns = [np.asarray(v, complex) for v in ns]
        T = np.broadcast_to(np.asarray(T, float), n[0].shape).astype(complex)
        w0 = np.broadcast_to(np.asarray(water, float), n[0].shape).astype(complex)
        t = self.terms(T)
        if not self.bound:
            return T, n, ns, t, w0, w0, self.mu_water(T, [w0] + ns, n, t)
        P = [(np.real(v), np.real(K), k) for v, K, k in self.places(T, n)]
        W, most, q = np.real(w0), sum(p[0] for p in P), np.real(self.alcohol_share(w0, ns))
        lo, hi, w = np.maximum(W - most, W * 1e-9), W.copy(), np.maximum(W - 0.8 * most, 0.2 * W)

        def f(w):
            aw = np.exp(self.mu_water(T, [w + 0j] + ns, n, t))
            return w - W + sum(v * K * aw / (1 + K * (aw + k * q)) for v, K, k in P)
        for _ in range(60):
            v = f(w)
            hi, lo = np.where(v > 0, w, hi), np.where(v <= 0, w, lo)
            step = w - v / ((f(w * (1 + 1e-6)) - v) / (w * 1e-6))
            step = np.where((step > lo) & (step < hi), step, (lo + hi) / 2)
            done = np.max(np.abs(step - w) / w) < 1e-11
            w = step
            if done:
                break
        return T, n, ns, t, w0, w + 0j, self.mu_water(T, [w + 0j] + ns, n, t)

    def activities(self, T, water, ns, n):
        """ln a_w, ln a of each alcohol (pure liquid = 1), ln(m gamma) of each ion (mol per kg of all water, as src/thermo/electrolyte/enrtl.js)"""
        T, n, ns, t, W, w, la = self.state(T, water, ns, n)
        aw, N, out = np.exp(la), np.real(w + sum(ns) + sum(n)), []

        def slope(dw, k, i):
            v = [x + (1j * H if j == k else 0) for j, x in enumerate(ns)]
            q = [x + (1j * H if j == i else 0) for j, x in enumerate(n)]
            return np.imag(self.G(T, [w + dw] + v, q, t) + self.bind(T, W + dw, v, q, aw)) / H
        la = slope(1j * H, None, None) + np.log(np.real(w) / N)
        for k in range(len(ns)):
            out.append(slope(0, k, None) + np.log(np.real(ns[k]) / N))
        return la, out, [slope(0, None, i) + np.log(np.real(n[i]) / N / MW) for i in range(len(n))]

    def heat(self, T, water, ns, n):
        """excess enthalpy, J for the amounts given: without the ions at infinite dilution in water and the pure liquids"""
        T, n, ns, t, W, w, la = self.state(T, water, ns, n)
        q = T + 1j * H
        return -R * np.real(T)**2 * np.imag(self.G(q, [w] + ns, n, self.terms(q)) + self.bind(q, W, ns, n, np.exp(la))) / H


def engine_pairs():
    d = json.loads((ROOT / "src/data/enrtl.json").read_text())
    return {(p["cation"], p["anion"]): {"tau_wca": p["tau_wca"], "tau_caw": p["tau_caw"], **({"N": p["bound_water"]["N"], "lnK": p["bound_water"]["lnK"]} if p.get("bound_water") else {})} for p in d["pairs"]}


def nrtl_pairs():
    b = json.loads((ROOT / "src/data/binaries.json").read_text())["pairs"]
    out = {}
    for p in b:
        if p["model"] == "NRTL" and p["default"] and {p["i"], p["j"]} <= {"water", "methanol", "ethanol"}:
            out[p["i"], p["j"]] = (p["a_ij"], p["b_ij"], p.get("c_ij", 0), p["alpha"])
            out[p["j"], p["i"]] = (p["a_ji"], p["b_ji"], p.get("c_ji", 0), p["alpha"])
    return out

"""The electrolyte NRTL model with bound water, for many solutions at once (proposal 0035, step E11). Used by enrtl_fit.py; the engine has its own
code (src/thermo/electrolyte/enrtl.js) and reference_enrtl.py checks both with the published equations.

One function, the Gibbs energy of the solution over R T, and every other quantity is a derivative of it (complex step, exact):

    G = G_lc - G_inf - 4 A_x J / rho ln(1 + rho sqrt(J / N)) + N ln(n_w / N)          n_w: water that is not bound; J = 1/2 sum n z^2; N: all moles
    G_lc: the local composition term of Song and Chen (2009), X = n |z|, mixing by the charge fractions of the ions; G_inf: its limit in much water
Bound water: the cation of a pair (c, a) has N_ca places for water, each filled in the share K a_w / (1 + K a_w) (Schoenert's model with identical
places, as printed in Wang, Clegg and Di Tommaso 2022, arXiv:2111.04848, eqns 9 and 10):
    G_total(n_water, n) = G(n_water - bound, n) - sum n_c Y_a N_ca ln((1 + K a_w) / (1 + K))         stationary in the bound water
A number changes with temperature as p = p0 + p1 (1/T - 1/T0) + p2 ln(T/T0).
"""
import sys
from functools import lru_cache
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from electrolyte_heats import slopes   # noqa: E402
from reference_pitzer import MW, R, T0, a_phi   # noqa: E402

RHO, AL, H = 14.9, 0.2, 1e-30
TRACE = {"tau_wca": [8.0], "tau_caw": [-4.0]}   # a pair without numbers (Akula et al. 2022, the usual default)
KEYS = ("tau_wca", "tau_caw", "lnK")


@lru_cache(None)
def slope_dh(T):
    return a_phi(T), slopes(T)[0]


def at(p, T):
    p = list(p) + [0, 0]
    return p[0] + p[1] * (1 / T - 1 / T0) + p[2] * np.log(T / T0)


class Model:
    """ids and charges of the ions; pairs {(cation, anion): {tau_wca, tau_caw, N, lnK}}, each number a list [p0, p1, p2] but N"""

    def __init__(self, ids, z, pairs):
        self.ids, self.z = ids, np.array(z, float)
        self.c = [i for i, q in enumerate(z) if q > 0]
        self.a = [i for i, q in enumerate(z) if q < 0]
        self.p = {(c, a): pairs.get((ids[c], ids[a]), TRACE) for c in self.c for a in self.a}
        self.bound = [k for k, v in self.p.items() if v.get("N")]

    def dh(self, T):
        t = np.atleast_1d(T)
        v = np.array([slope_dh(float(x.real)) for x in t])
        return (v[:, 0] + 1j * np.imag(t) * v[:, 1]) / np.sqrt(MW)

    def G(self, T, w, n, A):
        X = [v * abs(q) for v, q in zip(n, self.z)]
        out, D, S = 0, w, 0
        g = {k: (np.exp(-AL * at(v["tau_wca"], T)), np.exp(-AL * at(v["tau_caw"], T))) for k, v in self.p.items()}
        for own, other in ((self.c, self.a), (self.a, self.c)):
            E = sum(X[j] for j in other)
            for i in own:
                k = [(i, j) if own is self.c else (j, i) for j in other]
                gw = sum(X[j] * g[q][0] for j, q in zip(other, k)) / E
                gs = sum(X[j] * g[q][1] for j, q in zip(other, k)) / E
                tw, ts = -np.log(gw) / AL, -np.log(gs) / AL
                D, S = D + X[i] * gs, S + X[i] * gs * ts
                out = out + X[i] * w * gw * tw / (w * gw + E) - X[i] * (gs * ts + tw)
        N, J = w + sum(n), sum(v * q * q for v, q in zip(n, self.z)) / 2
        return out + w * S / D - 4 * A * J / RHO * np.log(1 + RHO * np.sqrt(J / N)) + N * np.log(w / N)

    def water(self, T, w, n, A):
        return np.imag(self.G(T, w + 1j * H, n, A)) / H - np.real(sum(n) / w)

    def places(self, T, n):
        E = sum(n[a] * abs(self.z[a]) for a in self.a)
        return [(n[c] * n[a] * abs(self.z[a]) / E * self.p[c, a]["N"], np.exp(at(self.p[c, a]["lnK"], T))) for c, a in self.bound]

    def bind(self, T, n, aw):
        return -sum(v * np.log((1 + K * aw) / (1 + K)) for v, K in self.places(T, n)) if self.bound else 0

    def state(self, T, m):
        """free water per kg of water and ln a_w at molalities m (one array for each ion)"""
        n = [np.asarray(v, complex) for v in m]
        T = np.broadcast_to(np.asarray(T, float), n[0].shape).astype(complex)
        A, n0 = self.dh(T), 1 / MW
        w = np.full(n[0].shape, n0)
        if self.bound:
            P = [(np.real(v), np.real(K)) for v, K in self.places(T, n)]

            def f(b):
                aw = np.exp(self.water(T, n0 - b, n, A))
                return b - sum(v * K * aw / (1 + K * aw) for v, K in P)
            lo, hi = np.zeros_like(w), np.minimum(sum(v for v, _ in P), n0 * (1 - 1e-6))
            fl, fh = f(lo), f(hi)
            for k in range(60):
                b = (lo * fh - hi * fl) / (fh - fl) if k % 3 else (lo + hi) / 2
                fb = f(b)
                up = fb > 0
                hi, fh, lo, fl = np.where(up, b, hi), np.where(up, fb, fh), np.where(up, lo, b), np.where(up, fl, fb)
                if np.max(np.abs(fb)) < 1e-10:
                    break
            w = n0 - b
        return T, n, A, w, self.water(T, w, n, A)

    def activities(self, T, m):
        """ln a_w and ln gamma of each ion (molality scale)"""
        T, n, A, w, la = self.state(T, m)
        lg = []
        for i in range(len(n)):
            q = [v + (1j * H if k == i else 0) for k, v in enumerate(n)]
            lg.append(1 + np.imag(self.G(T, w, q, A) + self.bind(T, q, np.exp(la))) / H + np.log(1 / MW / w))
        return la, lg

    def heat(self, T, m):
        """enthalpy of the solution without that at infinite dilution, J per kg of water"""
        T, n, A, w, la = self.state(T, m)
        t = T + 1j * H
        return -R * np.real(T)**2 * np.imag(self.G(t, w, n, self.dh(t)) + self.bind(t, n, np.exp(la))) / H

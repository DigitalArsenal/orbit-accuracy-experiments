"""Containment, coverage and likelihood of an error under one or two Gaussians with the reference's error added: harness/reference-aware-scoring.mjs, for many rows at once
(checked against it in evaluate.py). SCALE multiplies variances; it never multiplies the reference's error."""
import math, numpy as np
_erf = np.vectorize(math.erf, otypes=[float])
def _gammainc(a, x):
    if a == 0.5: return _erf(np.sqrt(x))
    if a == 1.0: return -np.expm1(-x)
    if a == 1.5: return _erf(np.sqrt(x)) - 2.0 * np.sqrt(x / np.pi) * np.exp(-x)
    raise ValueError(f'unsupported a={a}')
def parts(P, e, scales, R):
    """d2 and ln det for each component; P (n,3,3), e (n,3), scales (n,k), R (n,3) variances."""
    S = scales[:, :, None, None] * P[:, None] + (np.eye(3) * R[:, None, :])[:, None]; y = np.linalg.solve(S, np.broadcast_to(e[:, None, :, None], S.shape[:2] + (3, 1)))[..., 0]
    return (y * e[:, None, :]).sum(-1), np.linalg.slogdet(S)[1]
def score(P, e, weights, scales, R):
    d2, ld = parts(P, e, scales, R); d2 = np.maximum(d2, 1e-300); lw = np.log(weights) - .5 * ld
    g = lw - 1.5 * np.log(d2); g -= g.max(1, keepdims=True); g = np.exp(g); inside = (g * _gammainc(1.5, d2 / 2)).sum(1) / g.sum(1)
    q = lw - .5 * d2; top = q.max(1); nll = 1.5 * np.log(2 * np.pi) - top - np.log(np.exp(q - top[:, None]).sum(1))
    total = (weights * scales).sum(1, keepdims=True); d, _ = parts(P, e, total, R); return inside, nll, d[:, 0]
def seen(P, e, weights, scales, R, use):
    """The same on the axes that the reference can judge: `use` (n,3) marks them, the others are integrated out. A row without any is NaN."""
    inside, nll = np.full(len(e), np.nan), np.full(len(e), np.nan)
    for mask in {tuple(u) for u in use.tolist()}:
        k = [i for i in range(3) if mask[i]]; m = (use == np.array(mask)).all(1); n = len(k)
        if not n: continue
        Q = P[m][:, k][:, :, k]; E = e[m][:, k]; S = scales[m][:, :, None, None] * Q[:, None] + (np.eye(n) * R[m][:, k][:, None, :])[:, None]
        y = np.linalg.solve(S, np.broadcast_to(E[:, None, :, None], S.shape[:2] + (n, 1)))[..., 0]; d2 = np.maximum((y * E[:, None, :]).sum(-1), 1e-300); lw = np.log(weights[m]) - .5 * np.linalg.slogdet(S)[1]
        g = lw - n / 2 * np.log(d2); g = np.exp(g - g.max(1, keepdims=True)); inside[m] = (g * _gammainc(n / 2, d2 / 2)).sum(1) / g.sum(1); q = lw - .5 * d2; top = q.max(1); nll[m] = n / 2 * np.log(2 * np.pi) - top - np.log(np.exp(q - top[:, None]).sum(1))
    return inside, nll

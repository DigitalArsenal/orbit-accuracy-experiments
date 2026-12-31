"""The exported calibrator in Python: the reference the C, WebAssembly and JavaScript builds are held to. It reads the model's JSON (train.py) and nothing else.
Every sum is in the same order in all four, so they agree to rounding of exp and ln alone."""
import json, math
import numpy as np
def leaf(tree, x):
    i = 0
    while i >= 0: i = tree['l'][i] if x[tree['f'][i]] <= tree['t'][i] else tree['r'][i]
    return tree['v'][-i - 1]
def forest(trees, x, base):
    s = base
    for t in trees: s += leaf(t, x)
    return s
def form(g, x): return g + ' one' if g in ('low', 'mid') and x[5] == 0 else g  # a record of a single fit has sizes of its own
def lead_group(d): return 0 if d < 0.5 else 1 if d < 2.5 else 2
def calibrate(M, x):
    """-> p (Starlink leaves its path), stretch of each axis (along, normal, radial), weights and SCALE of two components, SCALE of the single Gaussian."""
    g = int(x[4]); star = g < 2; name = M['kinds'][g]; q = lead_group(x[0])
    p = 1 / (1 + math.exp(-forest(M['A']['trees'], x, M['A']['base']))) if star else 0.
    D = [1., 1., 1.]
    for k in range(3):
        if M['learned'][form(name, x)][k]:
            B = M['B']['starlink' if star else 'public'][k]; D[k] = math.exp(min(max(forest(B['trees'], x, B['base']), M['clip'][0]), M['clip'][1]))
    m = M['mixture'][name]; c = M['conformal'][name][q]; w2 = min(max(c['m'] * (m['a'] + m['b'] * p), M['w2'][0]), M['w2'][1])
    return p, D, (1 - w2, w2), (c['s1'], c['s2']), c['one']
def apply(P, D): d = np.asarray(D); return P * d[:, None] * d[None, :]
def load(f): return json.load(open(f))

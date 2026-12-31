"""One row an object and day: what the model reads (known at the cutoff), the stated covariance, the error and the reference's own error.
Axes everywhere: along the velocity, normal to the orbit, outward; meters. Statistics only, no orbit is computed here."""
import json, glob, math, os, datetime as dt
import numpy as np
DAY = 86400.; RE = 6378.137; MISSING = -9999.
FEATURES = ['lead_days', 'ln_sigma_along', 'ln_sigma_normal', 'ln_sigma_radial', 'kind', 'two_fits', 'height_km', 'perigee_km', 'eccentricity', 'inclination', 'ln_bterm', 'input_age_days',
            'ln_fit_rms_km', 'height_change_km', 'height_net_km', 'height_slope_km_day', 'usual_height_spread_m', 'usual_height_offset_m', 'earlier_sets', 'ln_decay', 'fits_apart',
            'sets_drift', 'sets_normal', 'sets_radial', 'recent_ap', 'forecast_ap_max', 'ap_jump', 'f107']
KINDS = {'held': 0, 'moving': 1, 'low': 2, 'mid': 3}
REF = {'file': (0., 0., 0.), 'supgp': (400., 145., 120.), 'later sgp4': (605., 159., 114.), 'sets low': (350., 81., 81.), 'sets mid': (0., 49., 35.)}  # along, normal, radial, m rms

def axes(s):
    r, v = np.asarray(s[:3], float), np.asarray(s[3:6], float); t = v / np.linalg.norm(v); n = np.cross(r, v); n /= np.linalg.norm(n); return np.array([t, n, np.cross(t, n)])
def tri(l): return np.array([[l[0], l[1], l[3]], [l[1], l[2], l[4]], [l[3], l[4], l[5]]], float)
def ln(x, floor=1e-9): return MISSING if x is None else math.log(max(abs(x), floor))
def val(x): return MISSING if x is None or (isinstance(x, float) and not math.isfinite(x)) else float(x)
def group(kind): return {'trajectory': 'moving', 'trajectory, height held': 'held', 'low': 'low', 'low, one fit': 'low', 'mid': 'mid', 'mid, two fits': 'mid', 'mid, old set': 'mid'}.get(kind)

def features(g, lead, sigma, *, a, e, inc, bterm=None, age=None, rms=None, two=False, file=None, held=None, history=None, facts=None, weather=None):
    """The model's one input vector, in the order of FEATURES. Weather only for public sets, drag term only for Starlink (PLAN.md)."""
    star = g in ('held', 'moving'); f, h, c, w = file or {}, held or {}, facts or {}, weather or {}
    x = [lead, *[ln(s) for s in sigma], KINDS[g], -1. if star else float(two), a - RE, a * (1 - e) - RE, e, inc, ln(bterm) if star else MISSING, val(age), ln(rms, 1e-4)]
    x += [val(f.get(k)) if star else MISSING for k in ('change', 'net', 'slope')] + [val(h.get(k)) if g == 'held' else MISSING for k in ('spreadM', 'aboveM')]
    x += [MISSING] * 6 if star else [val(history), ln(c.get('decay'), 1.), *[val(c.get(k)) for k in ('spread', 'drift', 'normal', 'radial')]]
    return x + ([MISSING] * 4 if star else [val(w.get(k)) for k in ('recentAp', 'forecastApMax', 'apJump', 'f107')])

def read(files):
    for f in files:
        for l in open(f):
            if l.endswith('\n'): yield json.loads(l)

def row(g, x, d, sigma_P, e, how, case, norad, cutoff, weight, extra=None):
    return dict(g=g, x=x, d=d, P=sigma_P, e=e, ref=how, case=case, norad=norad, cutoff=cutoff, date=dt.datetime.fromtimestamp(cutoff, dt.timezone.utc).strftime('%Y-%m-%d'), w=weight, **(extra or {}))

def forecasts(files, refs, facts=None, leads=8):
    """Rows of forecast.mjs against the references of refer.mjs. The stated covariance is the record's own at the middle mark."""
    R = {(r['case'], r['d']): r for r in read(refs) if r.get('r')}; out = []; lost = {}
    def miss(why): lost[why] = lost.get(why, 0) + 1
    for q in read(files):
        if q.get('error'): miss('no forecast'); continue
        c = q.get('covariance') or {}; g = group(c.get('kind')) or ('moving' if q['kind'] == 'starlink' and c.get('refused') else None)
        if not g: miss('no measured size: ' + str(c.get('refused') or c.get('kind'))[:40]); continue
        if isinstance(q['days'], dict): miss('not flown'); continue
        el = q['el']; file = q.get('file') or (facts or {}).get(q['case'])
        for D in q['days']:
            r = R.get((q['case'], D['d']))
            if D['d'] >= leads: continue
            if 'P' not in D: miss('no covariance'); continue
            if not r: miss('no reference'); continue
            P = tri(D['P']); s = np.sqrt(np.diag(P)); A = axes(D['s'][3]); e = A @ (1000 * (np.array(D['s'][3][:3]) - np.array(r['r'][3]))); how = 'sets ' + g if r['how'] == 'sets' else r['how']
            x = features(g, D['d'], s, a=el['a'], e=el['e'], inc=el['inc'], bterm=el.get('bterm'), age=(q['cutoff'] - q['made']) / DAY if q.get('made') else q.get('setAge'), rms=q['rmsKm'],
                         two=q.get('recipe') != 'one' and c.get('kind') in ('low', 'mid, two fits'), file=file, held=q.get('held'), history=c.get('history'), facts=c.get('facts'), weather=q.get('weather'))
            out.append(row(g, x, D['d'], P, e, how, q['case'], q['norad'], q['cutoff'], q.get('weight', 1), dict(a=float(np.linalg.norm(D['s'][3][:3])) * 1e3, file=file, refused=bool(c.get('refused')), kind=c.get('kind'), refAge=r.get('age'))))
    return out, lost

def stored_low(root, weather):
    """The back-tests of the 0.7.27 recipe under 600 km (200 dates): errors at the marks against later public sets, with the covariance the record stated."""
    out = []; lost = {}
    for study in ('low-last', 'low-fresh'):
        for q in read(sorted(glob.glob(f'{root}/{study}/N/lab-job@*.jsonl'))):
            c = (q.get('fit') or {}).get('covariance') or {}
            if not q.get('W') or 'P' not in (q.get('cov') or {}) or group(c.get('kind')) != 'low': lost['no error or size'] = lost.get('no error or size', 0) + 1; continue
            s = q['set']; a = (398600.4418 / (float(s['n']) * 2 * math.pi / DAY) ** 2) ** (1 / 3); day = dt.datetime.fromtimestamp(q['cutoff'], dt.timezone.utc).strftime('%Y-%m-%d'); w = weather(f'{root}/{study}/env-sub/{day}/environment.json', q['cutoff'])
            for d in range(8):
                l = q['cov']['P'][6 * d:6 * d + 6]; e = q['W'][d][12] if q['W'][d] else None
                if len(l) < 6 or l[0] is None or e is None or e[0] is None: continue
                A = axes(q['cov']['pv'][6 * d:6 * d + 6]); P = A @ (1e6 * tri(l)) @ A.T; e = np.array(e, float)
                x = features('low', d, np.sqrt(np.diag(P)), a=a, e=float(s['e']), inc=float(s['inc']), age=s['age'] / DAY, rms=q['fit']['rmsM'] / 1000, two=c['kind'] == 'low', history=c.get('history'), facts=c.get('facts'), weather=w)
                out.append(row('low', x, d, P, e, 'later sgp4', f"{study}-{q['i']}", q['norad'], q['cutoff'], 1, dict(a=a * 1e3, kind=c['kind'])))
    return out, lost

def weather_of(path, cutoff, cache={}):
    """As lib/facts.mjs weatherOf."""
    if path not in cache: j = json.load(open(path)); cache[path] = j.get('data', j)
    j = cache[path]; day = math.floor(cutoff / DAY + 40587); W = j['weather']; past = [w for w in W if w['mjd'] <= min(day - 1, j.get('lastMeasuredMjd', 1e9))][-3:]; ahead = [w for w in W if day <= w['mjd'] <= day + 6]
    r = sum(w['ap'] for w in past) / len(past); m = max(w['ap'] for w in ahead); return dict(recentAp=r, forecastApMax=m, apJump=m - r, f107=past[-1].get('f107'))

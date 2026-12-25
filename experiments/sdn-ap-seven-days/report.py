#!/usr/bin/env python3
"""Writes results/sdn-ap-seven-days/README.md from metrics.json and manifest.json. Every number on the page comes from there."""
import datetime,json,os
HERE=os.path.dirname(os.path.abspath(__file__)); OUT=os.path.join(HERE,'../../results/sdn-ap-seven-days'); M=json.load(open(OUT+'/metrics.json')); F=json.load(open(OUT+'/manifest.json')); C=json.load(open(HERE+'/config.json'))
CREDIT={s['id']:s['credit'] for s in json.load(open(HERE+'/../../data/licenses.json'))['sources']}
pct=lambda v:'–' if v is None else f'{100*v:.0f}'; km=lambda v:'–' if v is None else f'{v/1000:.0f}' if v>=100000 else f'{v/1000:.1f}' if v>=10000 else f'{v/1000:.2f}' if v>=100 else f'{v/1000:.3f}'; cap=lambda s:s[0].upper()+s[1:]
day=lambda s:datetime.datetime.fromtimestamp(s,datetime.timezone.utc).strftime('%Y-%m-%d'); L=[]; add=L.append
def head(first,last=()): add('| '+' | '.join([*first,*[f'Day {d}' for d in C['days']],*last])+' |'); add('|'+' --- |'*len(first)+' ---: |'*(8+len(last)))
def row(first,values,last=()): add('| '+' | '.join([*map(str,first),*values,*map(str,last)])+' |')
P={p['id']:p for p in M['precise']}; low,mid,high,geo,new=(P[k] for k in('low','mid','high','geo','mid-new')); G=M['geosynchronous']; O=M['otherHigh']; S=M['starlink']; two=next(r for r in M['laterPublicSets'] if r['group']=='600 to 2,000 km')
B=M['below600']; W=M['between']; E=M['eccentric']; sets={o['group']:o for o in M['operatorSets']}; pre={o['group']:o for o in M['predictions']}; K=S['newAgainstOperatorSet']; ops=M['operators']
least=lambda t,a=0:min(x for x in t['closer'][a:] if x is not None); most=lambda t,a=0:max(x for x in t['closer'][a:] if x is not None); share=lambda t:f"{100*t['closerMean']:.0f} %"
add(f"""# SDN-AP against SGP4 on days 0 to 7

Someone holds the newest element set of the moment and predicts seven days ahead with SDN-AP and with SGP4. Which one is closer to where the object really is?

- **Against precise orbits** of {sum(P[k]['days']['satellites'] for k in('low','mid','high','geo'))} satellites, SDN-AP is closer in more than half of the cases on every day from 0 to 7, in all four orbit groups: {share(low['days'])} of the cases under 600 km, {share(mid['days'])} from 600 to 2,000 km, {share(high['days'])} over 2,000 km and {share(geo['days'])} at geosynchronous height.
- **For randomly drawn debris, rocket bodies and satellites** without precise orbits it is closer in {share(W['days'])} of the cases from 600 to 2,000 km, {share(E['all']['days'])} on eccentric orbits and {share(B['days'])} under 600 km. There the lead is small, and against later element sets it is behind on days 0 and 1.
- **The stated uncertainty** holds {100*min(P[k]['uncertainty']['inside95'] for k in('low','mid','high','geo')):.0f} to {100*max(P[k]['uncertainty']['inside95'] for k in('low','mid','high','geo')):.0f} % of the errors against precise orbits and {100*W['uncertainty']['inside95']:.0f} to {100*E['all']['uncertainty']['inside95']:.0f} % for random objects, where it states 95 %.

It does not win every case. Section 5 lists where it falls short.

**Closer** means: the share of cases in which the SDN-AP position has the smaller error, root mean square within an hour of the day mark. In sections 1 to 3 both sides start from the same newest public set, in section 4 SDN-AP starts from the operator's own data. **Installed** is the version of the daily catalogs from 2026-12-24 on. **New** is `space-data-network-modules#661`, not merged when this was written. Plan and rules, with the time each was written: [PLAN.md](../../experiments/sdn-ap-seven-days/PLAN.md).

## 1. Satellites with precise orbits

Share of cases in which SDN-AP is closer than SGP4, in %:
""")
names=[(low,'installed'),(mid,'installed'),(new,'new'),(high,'installed'),(geo,'installed')]
head(('Orbits','Version','Satellites','Dates'),('Mean',))
for p,v in names: t=p['days']; row((cap(p['group']),v,t['satellites'],t['dates']),[pct(x) for x in t['closer']],(pct(t['closerMean']),))
N=M['navigation']; add('| *Both versions on the same satellites, one date:* |'+' |'*12)
for v in('installed','new'): t=N[v]; row(('Over 2,000 km, navigation and laser satellites',v,t['satellites'],t['dates']),[pct(x) for x in t['closer']],(pct(t['closerMean']),))
add('\nPosition error in km, median and 90 % limit:\n'); head(('Orbits','','Error'))
for p,v in names:
    for a,label in (('sgp4','SGP4'),('ap','SDN-AP, '+v)):
        if a=='ap' or p is not new:
            for k,n in (('median','median'),('limit90','90 %')): row((cap(p['group']),label,n),[km(x) for x in p['days'][a][k]])
for label,v in (('SGP4',N['new']['sgp4']),('SDN-AP, installed',N['installed']['before']),('SDN-AP, new',N['new']['ap'])):
    for k,n in (('median','median'),('limit90','90 %')): row((f"Over 2,000 km, {day(N['window'][0])}",label,n),[km(x) for x in v[k]])
add(f"""
## 2. The stated uncertainty

The rule: 93 to 97 % of the errors inside the stated 95 % region, mean d²/3 from 0.8 to 1.25 (1 is right, less is too wide), and at least 90 % inside on every day. Inside, in %:
""")
head(('Orbits','Version','Samples'),('Days 0–7','Mean d²/3','Rule'))
def unc(name,v,q): row((name,v,f"{q['samples']:,}"),[pct(x) for x in q['inside95ByDay']],(f"{100*q['inside95']:.1f}",f"{q['meanD2Over3']:.2f}",'met' if q['passed'] else 'not met'))
for p,v in names: unc(cap(p['group'])+', precise orbits',v,p['uncertainty'])
unc('Random objects under 600 km, debris and rocket bodies with two or more earlier sets','installed',B['uncertaintyPassive']); unc('Random objects, 600 to 2,000 km','installed',W['uncertainty'])
for k in('perigee under 1,000 km','perigee over 1,000 km'): unc('Random objects, eccentric, '+k,'installed',E[k]['uncertainty'])
b=mid['uncertaintyBefore']; n=new['uncertainty']; bu=B['uncertainty']
add(f"""
- Cutoffs count from June 2023 on, except under 600 km, where all count. Before that the public sets of some satellites were several times worse: from 600 to 2,000 km only {100*b['inside95']:.0f} % of the errors lay inside.
- The new version's sizes were chosen on one half of the cases. The row shows the other half, {n['dates']} dates from {day(n['window'][0])} to {day(n['window'][1])}. Their growth with time was raised after a look at random objects, as PLAN.md states.
- Under 600 km a few of the {bu['satellites']} random objects with a stated uncertainty ran off by far more than stated: {100*bu['inside95']:.1f} % of all errors lie inside, but the mean d²/3 of all is {bu['meanD2Over3']:.1f}.
- For random objects under 600 km the reference's own error is added to the stated one, and height counts along the curve of the orbit. On eccentric orbits all 24 points of a turn count, on {E['perigee under 1,000 km']['objectDaysWithUncertainty']} and {E['perigee over 1,000 km']['objectDaysWithUncertainty']} days of an object.
- Records carry the label Calibrated only from 600 to 2,000 km and on eccentric orbits with a perigee under 1,000 km. Under 600 km the rule is met for satellites with precise orbits but not for random objects. At geosynchronous height it is met on nine satellites of two navigation systems only. So neither carries the label.

## 3. Randomly drawn objects

Here the reference is made from element sets published after the cutoff. It is less certain than a precise orbit. Closer than SGP4, in %:
""")
head(('Objects','Version','Objects seen','Dates'),('Mean',))
def line(name,v,t): row((name,v,t['satellites'],t['dates']),[pct(x) for x in t['closer']],(pct(t['closerMean']),))
line('Under 600 km (a)','installed',B['days']); line('600 to 2,000 km (b)','installed',W['days']); line('Eccentric, perigee under 1,000 km (b)','installed',E['perigee under 1,000 km']['days']); line('Eccentric, perigee over 1,000 km (b)','installed',E['perigee over 1,000 km']['days'])
add('| *Installed and new version on the same objects:* |'+' |'*12); line('600 to 2,000 km (c)','installed',two['installed']); line('600 to 2,000 km (c)','new',two['new']); line('Geosynchronous (d)','installed',G['installed']); line('Geosynchronous (d)','new',G['new']); line('Other high orbits (d)','installed',O['installed']); line('Other high orbits (d)','new',O['new'])
add('\nMedian position error, in km:\n'); head(('Objects','Error'))
def sizes(name,arms):
    for label,v in arms: row((name,label),[km(x) for x in v['median']])
sizes('Under 600 km (a)',(('SGP4',B['days']['sgp4']),('SDN-AP, installed',B['days']['ap']))); sizes('600 to 2,000 km (b)',(('SGP4',W['days']['sgp4']),('SDN-AP, installed',W['days']['ap'])))
for k in('perigee under 1,000 km','perigee over 1,000 km'): sizes(f'Eccentric, {k} (b)',(('SGP4',E[k]['days']['sgp4']),('SDN-AP, installed',E[k]['days']['ap'])))
for name,t in(('600 to 2,000 km (c)',two),('Geosynchronous (d)',G),('Other high orbits (d)',O)): sizes(name,(('SGP4',t['new']['sgp4']),('SDN-AP, installed',t['installed']['before']),('SDN-AP, new',t['new']['ap'])))
add(f"""
How the reference was made:

- (a) the two later sets nearest to each day mark, flown with SGP4. They share SGP4's own error, so this reference leans to SGP4 on days 0 and 1: against precise orbits SDN-AP is closer in {pct(low['days']['closer'][0])} and {pct(low['days']['closer'][1])} % of the cases on those days.
- (b) a numerical orbit through the later sets, made with the full-force module and not with SDN-AP. A day counts where the orbits through either half of the sets agree to 500 m, for eccentric orbits to 1 km.
- (c) an SDN-AP orbit fitted to the later sets of the day before and after each mark, two dates. It has SDN-AP's force model, so it may lean to SDN-AP.
- (d) one SDN-AP orbit fitted to the public sets from 14 days before to 21 days after the cutoff, two dates. It has SDN-AP's force model and shares the sets before the cutoff with the new version, so these figures may flatter the new version. A check against later sets alone is still to be made. Objects whose orbit misses its own sets by 8 km or more are left out: {G['leftOut']} geosynchronous cases, {G['leftOutSatellites']} of them satellites, and {O['leftOut']} other. Those that keep their place with burns are therefore mostly not in this figure.

With two dates a mean share is good to about 5 points.

## 4. Satellites with data from their operator

Closer than SGP4 on the newest public set, in %:
""")
head(('Satellites','Record made from','Version','Seen'),('Mean',))
def op(name,source,v,t): row((name,source,v,t['satellites']),[pct(x) for x in t['closer']],(pct(t['closerMean']),))
op('Starlink',"SpaceX's own file",'installed',S['installed']); op('Starlink',"SpaceX's own file",'new',S['new'])
for g in('OneWeb','Kuiper','GPS and GLONASS'): op(g,"CelesTrak's sets of the operator's data",'installed',sets[g]['days'])
op('Other operators and space stations',"CelesTrak's sets of the operator's data",'installed',sets['others']['days'])
op('Passive laser satellites',"the laser stations' prediction",'installed',pre['passive satellites']['days']); op('Observation satellites from 600 km on',"the laser stations' prediction",'installed',pre['observation satellites']['days'])
add('\nMedian position error, in km:\n'); head(('Satellites','Error'))
sizes('Starlink',(('SGP4, public set',S['new']['sgp4']),("SGP4, CelesTrak's set of SpaceX's data",K['sgp4Operator']),('SDN-AP, installed',S['installed']['before']),('SDN-AP, new',S['new']['ap'])))
for g in('OneWeb','Kuiper','GPS and GLONASS','others'): sizes({'others':'Other operators and space stations'}.get(g,g),(('SGP4, public set',sets[g]['days']['public']),("SGP4, CelesTrak's set of the operator's data",sets[g]['againstOperatorSet']['set']),('SDN-AP, installed',sets[g]['days']['ap'])))
for g,n_ in(('passive satellites','Passive laser satellites'),('observation satellites','Observation satellites from 600 km on')): sizes(n_,(('SGP4, public set',pre[g]['days']['sgp4']),('SDN-AP, installed',pre[g]['days']['ap'])))
u6=pre['under 600 km']['days']
add(f"""
The Starlink rows hold all satellites of the test. On the half that had no part in choosing the arc the mean is {share(S['checkHalf']['installed'])} for the installed and {share(S['checkHalf']['new'])} for the new version, {S['checkHalf']['new']['satellites']} satellites.

The reference is a precise orbit for GPS, GLONASS and the satellites with laser predictions, and later sets of the same operator for the others. For satellites under 600 km a record from the laser stations' prediction was closer than SGP4 in {share(u6)} of the cases, and from day 2 on it was further off than the one from public sets. So they keep that one.

**Halfway between two records (new version).** The operator's sets know its plans, the public ones where the satellite has been. The new version takes the orbit halfway between the two records where that is closer than SGP4 in at least as many cases, against both kinds of later sets:

| Satellites | Compared with | Seen | Operator's record alone, closer than SGP4 | Halfway record | Error, halfway to operator's alone (95 % range) |
| --- | --- | ---: | ---: | ---: | ---: |""")
for o in ops: q=o['halfwayOverOperator']; add(f"| {cap(o['group'])} | {o['against']} | {o['halfway']['satellites']} | {pct(o['operator']['closerMean'])} % | {pct(o['halfway']['closerMean'])} % | {q['geometricMean']:.2f} ({q['range'][0]:.2f} to {q['range'][1]:.2f}) |")
su=S['uncertainty']; kp=next(o for o in ops if o['group']=='Kuiper'); few=[o for o in ops if o['group'].startswith('under')]
add(f"""
Iridium did not meet that condition and keeps the operator's record.

## 5. Where it falls short

- **Under 600 km.** The error comes mostly from drag, which depends on the Sun's activity in the coming days. From day 2 on SDN-AP is closer in {pct(least(low['days'],2))} to {pct(most(low['days'],2))} % of the cases with precise orbits and in {pct(least(B['days'],2))} to {pct(most(B['days'],2))} % for random objects. Median errors on day 7: {km(low['days']['ap']['median'][7])} km against SGP4's {km(low['days']['sgp4']['median'][7])}, and {km(B['days']['ap']['median'][7])} against {km(B['days']['sgp4']['median'][7])} for random objects. The new version changes nothing there.
- **Small operators.** With the installed version records made from operators' sets are closer than SGP4 on the public set in only {share(sets['others']['days'])} of the cases. With the new version it is {share(few[0]['halfway'])} against later public sets and {share(few[1]['halfway'])} against later sets of the operator, for satellites under 2,000 km.
- **Kuiper.** Closer in {share(sets['Kuiper']['days'])} of the cases. The halfway record wins more of them, but its errors are not smaller.
- **Starlink on day 0.** SGP4 on CelesTrak's newest set of SpaceX's data is better at first, with a median of {km(K['sgp4Operator']['median'][0])} km against {km(K['ap']['median'][0])}. On day 1 it is {km(K['sgp4Operator']['median'][1])} against {km(K['ap']['median'][1])} km.
- **Starlink's uncertainty.** {pct(su['inside95ByDay'][5])} and {pct(su['inside95ByDay'][6])} % of the errors lie inside the stated 95 % region on days 5 and 6. Many of these satellites change their orbit, and later changes are not known ahead.
- **Over 2,000 km** the uncertainty is wider than needed: {100*high['uncertainty']['inside95']:.1f} % inside, mean d²/3 {high['uncertainty']['meanD2Over3']:.2f}.
- **High orbits, new version.** The figures for random objects rest on a reference that shares sets with it (section 3, d). Against the precise orbits of navigation satellites its errors are smaller in the median, but it is closer than SGP4 no more often than the installed one ({share(N['new'])} against {share(N['installed'])}).
- **Geosynchronous, installed version.** Behind SGP4 from day 4 on for random objects ({pct(max(G['installed']['closer'][4:]))} to {pct(min(G['installed']['closer'][4:]))} % closer). The new version is ahead on every day.
- **Burns.** A burn after the cutoff spoils every forecast. Days after a known burn are left out in section 1. In sections 3 and 4 nobody marked them.

## 6. What was known when

- **Element sets:** those received before the cutoff at 12:00 UTC (Starlink: 20:00 and 04:00 UTC). Operators' files and sets: likewise.
- **Space weather:** measured values through one or two days before the cutoff, as GFZ lists them today, then the forecast issued before the cutoff, then the last 27 days repeated.
- **Precise orbits and later sets** were published after the cutoff and serve only as the reference.
- **Kind of result:** forecasts for past dates, made again in December 2026. None was made in real time.

## 7. Data and scripts

Only aggregates are shown. No element set, single case or satellite number is published here. ESA data and the information analysed from it are marked as ESA asks: © ESA 2026; Data provided by the European Space Agency (ESA).
""")
for i in C['sources']: add('- '+CREDIT[i])
add(f"""
Every source and its terms: [docs/data-licenses.md](../../docs/data-licenses.md).

`python3 experiments/sdn-ap-seven-days/score.py LOOKS NEW STARLINK CHECKS` makes [metrics.json](metrics.json) and [manifest.json](manifest.json) with the SHA-256 of all {len(F['inputsSha256'])} input files, and `report.py` makes this page. SDN-AP 0.7.27, fit module `{C['versions']['fitWasmSha256'][:16]}…`, evaluator `{C['versions']['evaluatorWasmSha256'][:16]}…`.""")
open(OUT+'/README.md','w').write('\n'.join(L)+'\n'); print(len('\n'.join(L)),'characters')

#!/usr/bin/env python3
"""Scores the stored cases of PLAN.md and writes results/sdn-ap-seven-days/metrics.json and manifest.json: aggregates only.
   python3 score.py LOOKS NEW STARLINK CHECKS
LOOKS holds the folders of the cases with precise orbits, NEW those of the later version, STARLINK the Starlink cases and
CHECKS those of the checks on random objects and on predictions. Standard library only. No element set, satellite number or single case is written."""
import bisect,collections,datetime,fnmatch,glob,gzip,hashlib,json,math,os,random,subprocess,sys
HERE=os.path.dirname(os.path.abspath(__file__)); OUT=os.path.join(HERE,'../../results/sdn-ap-seven-days'); LOOKS,NEW,STARLINK,CHECKS=ROOTS=[os.path.abspath(p) for p in sys.argv[1:5]]
C=json.load(open(HERE+'/config.json')); DAYS=C['days']; D=86400; MU=398600.4418; used={}
def text(p):
    b=open(p,'rb').read(); used[os.path.relpath(p,next(r for r in ROOTS if p.startswith(r+'/')))]=hashlib.sha256(b).hexdigest(); return (gzip.decompress(b) if p.endswith('.gz') else b).decode()
rows=lambda p:[json.loads(l) for l in text(p).split('\n') if l]
load=lambda p:json.loads(text(p))
def files(root,pattern):
    f=sorted(glob.glob(glob.escape(root)+'/'+pattern)); assert f,(root,pattern); return f
utc=lambda s:datetime.datetime.fromisoformat(s.replace('Z','+00:00')).timestamp()
def quantile(v,q):   # linear between the ordered values
    s=sorted(v); x=q*(len(s)-1); k=int(x); return s[k]+(s[min(k+1,len(s)-1)]-s[k])*(x-k)
mean=lambda v:sum(v)/len(v)
def span(values,keys):   # 95 % range of a mean when whole dates are drawn again
    g=collections.defaultdict(list)
    for v,k in zip(values,keys): g[k].append(v)
    a=[(len(v),sum(v)) for v in g.values()]; r=random.Random(C['bootstrap']['seed']); out=[]
    for _ in range(C['bootstrap']['draws']):
        p=[a[r.randrange(len(a))] for _ in a]; out.append(sum(x[1] for x in p)/sum(x[0] for x in p))
    return [quantile(out,.025),quantile(out,.975)]
rms=lambda v:math.sqrt(mean([sum(x*x for x in e) for e in v]))
cross=lambda a,b:[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
dot=lambda a,b:sum(x*y for x,y in zip(a,b))
unit=lambda a:[x/math.sqrt(dot(a,a)) for x in a]
def statistic(P,pv,e):   # e' inv(P) e: e along the orbit, normal to it and across both, in m; P in km2, inertial
    M=[[P[0],P[1],P[3]],[P[1],P[2],P[4]],[P[3],P[4],P[5]]]; t=unit(pv[3:]); n=unit(cross(pv[:3],pv[3:])); A=[t,n,cross(t,n)]
    return normalized([[1e6*dot(a,[dot(M[i],b) for i in range(3)]) for b in A] for a in A],e)
def normalized(S,e):   # e' inv(S) e, S symmetric
    d=lambda i,j,k,l:S[i][k]*S[j][l]-S[i][l]*S[j][k]
    I=[[d(1,2,1,2),-d(0,2,1,2),d(0,1,1,2)],[-d(1,2,0,2),d(0,2,0,2),-d(0,1,0,2)],[d(1,2,0,1),-d(0,2,0,1),d(0,1,0,1)]]; det=S[0][0]*I[0][0]+S[0][1]*I[1][0]+S[0][2]*I[2][0]
    return dot(e,[dot(r,e) for r in I])/det
def group(r):
    a=(MU/(r['set']['n']*2*math.pi/D)**2)**(1/3); m=a-6378.137; p=a*(1-r['set']['e'])-6378.137
    return 'under 600 km' if m<600 else '600 to 2,000 km' if p<2000 else 'over 2,000 km' if m<34000 else 'geosynchronous'
def table(T,arms):   # T: one entry a case and day, with the error of each arm in m
    out={'samples':[],'closer':[],'closerRange':[],**{a:{'median':[],'limit90':[]} for a in arms}}
    for d in DAYS:
        x=[t for t in T if t['day']==d]; out['samples'].append(len(x))
        if not x:
            for v in (out['closer'],out['closerRange'],*[out[a][k] for a in arms for k in('median','limit90')]): v.append(None)
            continue
        near=[float(t[arms[1]]<t[arms[0]]) for t in x]; out['closer'].append(mean(near)); out['closerRange'].append(span(near,[t['date'] for t in x]))
        for a in arms: out[a]['median'].append(quantile([t[a] for t in x],.5)); out[a]['limit90'].append(quantile([t[a] for t in x],.9))
    out['closerMean']=mean([x for x in out['closer'] if x is not None]); out['satellites']=len({t['sat'] for t in T}); out['dates']=len({t['date'] for t in T}); return out
def region(T):   # 7.8147: 95 % of a chi-square with three degrees of freedom
    if not T: return None
    inside=[float(t['d2']<7.8147) for t in T]; day=[[i for i,t in zip(inside,T) if t['day']==d] for d in DAYS]; m=mean([t['d2'] for t in T])/3; c=mean(inside); R=C['rule']
    return {'samples':len(T),'satellites':len({t['sat'] for t in T}),'dates':len({t['date'] for t in T}),'inside95':c,'inside95Range':span(inside,[t['date'] for t in T]),'meanD2Over3':m,'inside95ByDay':[mean(x) if x else None for x in day],
            'window':[min(t['date'] for t in T),max(t['date'] for t in T)],'passed':R['inside95'][0]<=c<=R['inside95'][1] and R['meanD2Over3'][0]<=m<=R['meanD2Over3'][1] and all(not x or mean(x)>=R['inside95EveryDay'] for x in day)}
def precise(g):
    H=f"{LOOKS}/{g['folder']}"; root=NEW if g.get('root')=='new' else H; flags={w:{int(k):v for k,v in load(f'{H}/flags{w}.json').items()} for w in('-2_3','0_5','2_7')}
    own=H+'/maneuvers.json'; burns={int(k):v for k,v in load(own if os.path.exists(own) else LOOKS+'/precise-7d-cov/maneuvers/maneuvers.json').items()}
    out=set(load(H+'/exclude.json')) if os.path.exists(H+'/exclude.json') else set(); cases={}; last=set()
    for q in g['cases']:
        for f in files(root,q):
            for r in rows(f):
                if 'S' in r and r['i'] not in out: cases[r['i']]=r; last.add(r['i']) if q in g.get('uncertaintyCases',[]) else last.discard(r['i'])
    def usable(r,d):   # no known burn from two days before the newest set on, and a precise orbit without steps
        f=[flags[w].get(r['i']) for w in ['-2_3']+(['0_5'] if d>3 else [])+(['2_7'] if d>5 else [])]
        if r['norad'] not in burns: return all(x=='ok' for x in f)
        return not any(x in('bad precise orbit','not assessed',None) for x in f) and not any(b[0]<=r['cutoff']+(d+.05)*D and b[1]>=r['cutoff']-r['set']['age']-2*D for b in burns[r['norad']])
    T=[]; n=gross=missing=0
    for r in cases.values():
        if group(r)!=g['group']: continue
        n+=1; first=True; bad=False
        if 'W' not in r: missing+=1; continue
        c=r['fit'].get('covariance') or {}; cov=r.get('cov') or {}
        for d in DAYS:
            if not r['t'][d] or not usable(r,d): continue
            k=min(range(len(r['t'][d])),key=lambda j:abs(r['t'][d][j]-D*d))
            if abs(r['t'][d][k]-D*d)>900 or r['S'][d][k] is None or r['W'][d] is None or r['W'][d][k] is None: continue
            hour=list(zip(r['S'][d],r['W'][d]))
            if len(hour)<4 or any(x is None or y is None for x,y in hour): continue
            if first: first=False; bad=math.sqrt(dot(r['S'][d][k],r['S'][d][k]))>C['grossPublicSetM']; gross+=bad
            if bad: continue
            t=dict(day=d,date=r['cutoff'],sat=r['norad'],sgp4=rms([x for x,_ in hour]),ap=rms([y for _,y in hour]),i=r['i'])
            if cov.get('P') and None not in cov['P'][6*d:6*d+6] and c and 'refused' not in c and c.get('history',0)>1: t['d2']=statistic(cov['P'][6*d:6*d+6],cov['pv'][6*d:6*d+6],r['W'][d][k])
            T.append(t)
    since=utc(g['uncertaintyFrom']) if g.get('uncertaintyFrom') else 0; Y=[t for t in T if 'd2' in t and (not last or t['i'] in last)]
    return {**{k:g[k] for k in('id','group','version')},'cases':n,'withoutRecord':missing,'grossPublicSets':gross,'days':table(T,('sgp4','ap')),'uncertainty':region([t for t in Y if t['date']>=since]),'uncertaintyBefore':region([t for t in Y if t['date']<since])}
def flown(P,a): v=P[a]; w=len(v)//56; return [v[w*k:w*k+3] for k in range(56)]
def hour(v,least):   # root mean square of the position errors around a day mark, m
    return rms(v) if len(v)>=least and all(e and None not in e for e in v) else None
def below600():   # two checks of 100 dates each: one debris, one rocket body and one satellite a date, against an orbit through the later sets
    P=[e for e in load(LOOKS+'/low-debris-90/reference-proof.json') if all(q=='ok' for q in e[4]) and e[5] is not None]; own=[mean([e[6][j]**2 for e in P]) for j in range(3)]; T=[]; Y=[]   # own: the reference's error, m2
    for home,name in(('low-fresh','fresh'),('low-last','last')):
        ref={r['i']:r['apart'] for r in load(f'{CHECKS}/{home}/reference.json')}; cov={o['i']:o['C'] for f in files(CHECKS,f'drag-index/cov/{name}-?.jsonl') for o in rows(f) if 'C' in o}
        for r in [r for f in files(CHECKS,home+'/N/lab-job@*.jsonl') for r in rows(f)]:
            if 'W' not in r: continue
            c=r['fit'].get('covariance') or {}; a=1000*(MU/(r['set']['n']*2*math.pi/D)**2)**(1/3)
            for d in DAYS:
                x,y=hour(r['S'][d],25),hour(r['W'][d],25)
                if not ref[r['i']][d] or x is None or y is None: continue
                t=dict(day=d,date=r['cutoff'],sat=(home,r['i']),sgp4=x,ap=y); T.append(t); C3=cov.get(r['i'])
                if C3 and all(isinstance(v,(int,float)) and math.isfinite(v) for q in C3[d] for v in q):
                    e=list(r['W'][d][12]); e[2]+=e[0]**2/(2*a); t['d2']=normalized([[C3[d][i][j]+(own[i] if i==j else 0) for j in range(3)] for i in range(3)],e)   # height along the curve of the orbit
                    if r['fam']!='PAYLOAD' and (c.get('history') or 0)>1 and c.get('kind')=='low': Y.append(t)
    return {'days':table(T,('sgp4','ap')),'uncertainty':region([t for t in T if 'd2' in t]),'uncertaintyPassive':region(Y)}
def between():   # random objects from 600 to 2,000 km at 14 dates, against a numerical orbit through the later sets whose halves agree to 500 m
    H=LOOKS+'/ordinary-7d-second'; ref={r['i']:r['ways']['local'] for r in rows(H+'/ordinary-ref-local-low-0of1.jsonl')}; T=[]; seen=set()
    for r in [r for q in('part','help') for f in files(H,f'lab-job@{q}?-0of1.jsonl') for r in rows(f)]:
        if 'W' not in r or r['i'] in seen or group(r)!='600 to 2,000 km': continue
        seen.add(r['i']); cov=r.get('cov') or {}; c=r['fit'].get('covariance') or {}
        for d in DAYS:
            g=(ref.get(r['i']) or [None]*8)[d]; x,y=hour(r['S'][d],4),hour(r['W'][d],4)
            if not g or g.get('apart') is None or g['apart']>500 or (r['i'],d)==(230,2) or x is None or y is None: continue
            t=dict(day=d,date=r['cutoff'],sat=r['norad'],sgp4=x,ap=y); T.append(t); k=min(range(len(r['t'][d])),key=lambda j:abs(r['t'][d][j]-D*d))
            if cov.get('P') and None not in cov['P'][6*d:6*d+6] and c and 'refused' not in c and c.get('history',0)>1: t['d2']=statistic(cov['P'][6*d:6*d+6],cov['pv'][6*d:6*d+6],r['W'][d][k])
    return {'days':table(T,('sgp4','ap')),'uncertainty':region([t for t in T if 'd2' in t])}
def eccentric():   # eccentricity over 0.05: the half not used for the sizes, against a numerical orbit through the later sets whose halves agree to 1 km
    H=CHECKS+'/eccentric'; cases={c['i']:c for c in load(H+'/cases.json') if c['part']=='b'}; read=lambda n:{r['i']:r for f in files(H,f'out/{n}-[0-9]*.jsonl') for r in rows(f) if r['i'] in cases}; A,ref=read('final-b'),read('ref'); out={}
    for name,pick in(('all',lambda g:True),('perigee under 1,000 km',lambda g:g!='perigee over 1,000 km'),('perigee over 1,000 km',lambda g:g=='perigee over 1,000 km')):
        T=[]; Y=[]
        for i,r in A.items():
            c=(r.get('fit') or {}).get('cov') or {}
            for d,(x,y) in enumerate(zip(r.get('days') or [],(ref.get(i) or {}).get('days') or [])):
                if not pick(cases[i]['grp']) or not y or 'r' not in y or 'W' not in x or y['apart'] is None or y['apart']>1000: continue
                e=lambda a:[[1000*(p-q) for p,q in zip(v[:3],w)] for v,w in zip(x[a][:24],y['r'][:24])]; w=e('W'); t=dict(day=d,date=cases[i]['cutoff'],sat=i,sgp4=rms(e('S')),ap=rms(w)); T.append(t)
                if x.get('V') and not c.get('refused') and c.get('kind') in('eccentric','eccentric high'): Y+=[dict(t,d2=normalized([[v[0],v[1],v[3]],[v[1],v[2],v[4]],[v[3],v[4],v[5]]],q)) for v,q in zip(x['V'][:24],w)]
        out[name]={'days':table(T,('sgp4','ap')),'uncertainty':region(Y),'objectDaysWithUncertainty':len({(t['sat'],t['day']) for t in Y})}
    return out
def operatorSets():   # records from CelesTrak's sets of operators' trajectories: the half that was opened once
    R=rows(LOOKS+'/operator-7d/out/z-confirm.jsonl'); out=[]
    for g in sorted({r['group'] for r in R}):
        T=[dict(day=int(d),date=r['cutoff'],sat=r['i'],public=x['P'][0],set=x['S'][0],ap=x['Z'][0]) for r in R if r['group']==g for d,x in r['days'].items() if all(x.get(a) and x[a][0] is not None for a in('P','S','Z'))]
        if T: out.append({'group':g,'reference':sorted({r['ref'] for r in R if r['group']==g}),'days':table(T,('public','ap')),'againstOperatorSet':table(T,('set','ap'))})
    return out
def predictions():   # records from the laser stations' own predictions: the half of the cutoffs scored once, against precise orbits
    pick={(p['norad'],p['cutoff']):p['sat'] for p in load(CHECKS+'/laser/pick.json')}; E={}; S={}; miss={}
    for n in('p5c','p3c','job','even'):
        for r in [r for f in files(CHECKS,f'laser/seven/lab-{n}@check*.jsonl') for r in rows(f)]:
            if 'fit' not in r: continue
            k=(r['norad'],r['cutoff']); miss[n,k]=r['fit'].get('rmsM'); some=lambda v:(lambda q:rms(q) if q else None)([e for e in v if e and None not in e])
            if 'W' in r: E[n,k]=[some(r['W'][d]) for d in DAYS]
            if 'S' in r: S[k]=[some(r['S'][d]) for d in DAYS]
    low={'swarma','swarmb','swarmc','gracefo1','gracefo2','terrasarx','tandemx'}; seen={'swot','saral','cryosat2','hy2c','hy2d'}; T=collections.defaultdict(list)
    for k,s in S.items():
        way=(('p5c',60),('p3c',None),('job',None)) if pick[k] in low else (('p5c',30),('p3c',30),('even',None)) if pick[k] in seen else (('even',None),); e=next((E[n,k] for n,most in way if (n,k) in E and (most is None or miss[n,k]<=most)),None)
        g='under 600 km' if pick[k] in low else 'observation satellites' if pick[k] in seen else 'passive satellites'
        for d in DAYS if e else ():
            if e[d] is not None and s[d] is not None: T[g].append(dict(day=d,date=k[1],sat=k[0],sgp4=s[d],ap=e[d]))
    return [{'group':g,'days':table(T[g],('sgp4','ap'))} for g in('passive satellites','observation satellites','under 600 km')]
def later():   # random objects against an orbit through later public sets: at each day mark, the sets of a day before and after it
    before={r['i']:r for f in files(NEW,'all/run/r-*.jsonl') for r in rows(f)}; ref={r['i']:r['Ls'] for f in files(NEW,'smooth/all/r-*.jsonl') for r in rows(f)}; new=[r for q in('thin/mid-*.jsonl','thin/public-*.jsonl') for f in files(NEW,q) for r in rows(f)]; out=[]
    for fam,name in(('low','under 600 km'),('mid','600 to 2,000 km'),('eccentric','eccentric')):
        T=[]
        for r in new:
            b=before[r['i']]
            if r['fam']!=fam or 'W' not in r['P'] or 'W' not in b['P'] or not ref.get(r['i']): continue
            S,B,A=flown(b['P'],'S'),flown(b['P'],'W'),flown(r['P'],'W')
            for d in DAYS:
                if not ref[r['i']][d]: continue
                x=[ref[r['i']][d][3*k:3*k+3] for k in range(7)]; e=lambda p:1000*rms([[a-c for a,c in zip(p[7*d+k],x[k])] for k in range(7)]); T.append(dict(day=d,date=b['cutoff'],sat=b['norad'],sgp4=e(S),before=e(B),ap=e(A)))
        if T: out.append({'group':name,'installed':table(T,('sgp4','before')),'new':table(T,('sgp4','ap'))})
    return out
def month(folder):   # high orbits against one orbit through the public sets of five weeks around the cutoff
    T=[]; left=active=0
    for f in files(NEW,folder+'/run/r-*.jsonl'):
        for r in rows(f):
            P=r['P']
            if 'R2' not in P or not all(a in P for a in('S','before','now')) or (r['note'].get('r2') or [0,99])[1]>=8: left+=1; active+=r.get('type')=='PAYLOAD'; continue
            for d in DAYS: e=lambda a:1000*rms([[P[a][6*k+q]-P['R2'][6*k+q] for q in range(3)] for k in range(5*d,5*d+5)]); T.append(dict(day=d,date=r['cutoff'],sat=r['norad'],sgp4=e('S'),before=e('before'),ap=e('now')))
    return {'leftOut':left,'leftOutSatellites':active,'installed':table(T,('sgp4','before')),'new':table(T,('sgp4','ap'))}
def navigation():   # navigation and laser satellites over 2,000 km on one date, both versions, against precise orbits
    T={r['i']:r['rows'] for f in files(NEW,'precise/truth-*of4.jsonl') for r in rows(f)}; out=[]
    def at(a,t):   # cubic between two states of the precise orbit, at most 301 s apart
        k=bisect.bisect_right([x[0] for x in a],t)-1
        if k<0 or k>=len(a)-1 or a[k+1][0]-a[k][0]>301: return None
        p,q=a[k],a[k+1]; h=q[0]-p[0]; u=(t-p[0])/h; return [(2*u**3-3*u**2+1)*p[j]+(u**3-2*u**2+u)*h*p[j+3]+(3*u**2-2*u**3)*q[j]+(u**3-u**2)*h*q[j+3] for j in(1,2,3)]
    for r in [r for q in('long/precise/r-*.jsonl','long/precise2/r-*.jsonl') for f in files(NEW,q) for r in rows(f)]:
        if r['i'] not in T or 'C14' not in r['P']: continue
        for d in DAYS:
            x=[at(T[r['i']],r['cutoff']+d*D+900*(j-3)) for j in range(7)]
            if None in x: continue
            e=lambda a:1000*rms([[p-q for p,q in zip(flown(r['P'],a)[7*d+j],x[j])] for j in range(7)]); out.append(dict(day=d,date=r['cutoff'],sat=r['norad'],sgp4=e('S'),before=e('L0'),ap=e('C14')))
    return {'installed':table(out,('sgp4','before')),'new':table(out,('sgp4','ap')),'window':[min(t['date'] for t in out),max(t['date'] for t in out)]}
def starlink():   # records from SpaceX's own files against CelesTrak's later sets of the operator
    T=[]
    for m in('noon1','noon2'):
        for q in('try','confirm'):
            for r in rows(f'{STARLINK}/{m}/out/held-{q}.jsonl'):
                for d,x in r['days'].items():
                    if all(a in x for a in('P','T0','H24')): T.append(dict(day=int(d),date=m,half=q,sat=(m,r['i']),sgp4=x['P'][0],sgp4Operator=x['S'][0] if 'S' in x else None,before=x['T0'][0],ap=x['H24'][0],d2=x['H24'][4] if len(x['H24'])>4 else None))
    Y=[t for t in T if t['half']=='confirm']   # had no part in choosing the arc
    return {'installed':table(T,('sgp4','before')),'new':table(T,('sgp4','ap')),'checkHalf':{'installed':table(Y,('sgp4','before')),'new':table(Y,('sgp4','ap'))},'newAgainstOperatorSet':table([t for t in T if t['sgp4Operator'] is not None],('sgp4Operator','ap')),'uncertainty':region([t for t in T if t['d2'] is not None])}
def operators():   # satellites with sets of their operator, against later public sets and later sets of the operator
    E=load(NEW+'/ops/both-errors.json'); out=[]; name=lambda e:'geosynchronous' if e['h']>30000 else 'about 8,000 km' if e['h']>2000 else {'kuiper':'Kuiper','iridium':'Iridium'}.get(e['fam'],'under 2,000 km, others')
    for g in('Kuiper','Iridium','under 2,000 km, others','about 8,000 km','geosynchronous'):
        for ref,what in(('L','later public sets'),('Q','later sets of the operator')):
            T=[dict(day=e['d'],date=e['c'],sat=e['norad'],sgp4=e['S'],operator=e['A'],halfway=e['M'],d2=e['d2']) for e in E if name(e)==g and e['ref']==ref and 'A' in e and e['both']]
            ratio=[math.log(t['halfway']/t['operator']) for t in T]; out.append({'group':g,'against':what,'operator':table(T,('sgp4','operator')),'halfway':table(T,('sgp4','halfway')),'halfwayOverOperator':{'geometricMean':math.exp(mean(ratio)),'range':[math.exp(x) for x in span(ratio,[t['sat'] for t in T])]},'inside95Halfway':mean([float(t['d2']<7.8147) for t in T])})
    return out
M={'schema':'sdn-ap-seven-days-results/1','issue':C['issue'],'precise':[precise(g) for g in C['precise']],'below600':below600(),'between':between(),'eccentric':eccentric(),'operatorSets':operatorSets(),'predictions':predictions(),'laterPublicSets':later(),'navigation':navigation(),'geosynchronous':month('geo'),'otherHigh':month('high'),'starlink':starlink(),'operators':operators()}
os.makedirs(OUT,exist_ok=True); short=lambda v:round(v,4) if isinstance(v,float) else [short(x) for x in v] if isinstance(v,list) else {k:short(x) for k,x in v.items()} if isinstance(v,dict) else v
json.dump(short(M),open(OUT+'/metrics.json','w'),indent=1); own={f:hashlib.sha256(open(f'{HERE}/{f}','rb').read()).hexdigest() for f in sorted(os.listdir(HERE)) if f.endswith(('.py','.json','.md'))}
json.dump({'command':'score.py LOOKS NEW STARLINK CHECKS','repositoryCommit':subprocess.run(['git','-C',HERE,'rev-parse','HEAD'],capture_output=True,text=True).stdout.strip(),'python':sys.version.split()[0],'scripts':own,'inputsSha256':dict(sorted(used.items()))},open(OUT+'/manifest.json','w'),indent=1)
print('inputs',len(used))

# OpenStreetMap JSON -> compact local metres for the whole city (x east, y north). Writes data.json
import json, math, re, collections
O=(121.0386,14.5845); K=(107750,110600); L_=lambda la,lo:((lo-O[0])*K[0],(la-O[1])*K[1])
x0,y0=L_(14.5648,121.0143); x1,y1=L_(14.6042,121.0629); BOX=(round(x0),round(y0),round(x1),round(y1))
J=lambda f:json.load(open(f,encoding='utf8'))['elements']; BL=J('a.json')+J('b.json'); C=J('c.json')+J('d.json')
xy=lambda g:[L_(p['lat'],p['lon']) for p in g]
def num(v):
    m=re.match(r'\s*([\d.]+)',str(v or '')); return float(m[1]) if m else 0
def rings(e):
    if e['type']=='way': return [xy(e['geometry'])]
    S=[xy(m['geometry']) for m in e.get('members',[]) if m.get('geometry') and m['role']!='inner']; R=[]; q=lambda p:(round(p[0],1),round(p[1],1))
    while S:
        r=S.pop(0); go=True
        while go and q(r[0])!=q(r[-1]):
            go=False
            for i,s in enumerate(S):
                a,b=q(s[0]),q(s[-1])
                if a==q(r[-1]): r=r+s[1:]
                elif b==q(r[-1]): r=r+s[::-1][1:]
                elif b==q(r[0]): r=s[:-1]+r
                elif a==q(r[0]): r=s[::-1][:-1]+r
                else: continue
                S.pop(i); go=True; break
        R.append(r)
    return R
area=lambda P:sum(P[i-1][0]*P[i][1]-P[i][0]*P[i-1][1] for i in range(len(P)))/2
def rect(P):
    b=None
    for i in range(len(P)):
        q=P[i-1]; a=math.atan2(P[i][1]-q[1],P[i][0]-q[0]); c,s=math.cos(a),math.sin(a); u=[p[0]*c+p[1]*s for p in P]; v=[p[1]*c-p[0]*s for p in P]; A=(max(u)-min(u))*(max(v)-min(v))
        if b is None or A<b[0]: b=(A,[(U*c-V*s,U*s+V*c) for U,V in((min(u),min(v)),(max(u),min(v)),(max(u),max(v)),(min(u),max(v)))])
    return b[1]
rnd=lambda n:(math.sin(n*127.1+3.7)*43758.5453)%1
flat=lambda P:[round(v*10) for p in P for v in p]
def pip(P,x,y):
    c=False; j=len(P)-1
    for i in range(len(P)):
        if (P[i][1]>y)!=(P[j][1]>y) and x<(P[j][0]-P[i][0])*(y-P[i][1])/(P[j][1]-P[i][1])+P[i][0]: c=not c
        j=i
    return c
city=max(rings(next(e for e in C if e['type']=='relation' and e['id']==2284209)),key=lambda r:abs(area(r)))
BOX=(math.floor(min(p[0] for p in city))-6,math.floor(min(p[1] for p in city))-6,math.ceil(max(p[0] for p in city))+6,math.ceil(max(p[1] for p in city))+6)
EG=[(city[i-1],city[i]) for i in range(1,len(city))]
def clip(P,f=1):   # keep only the parts of a line inside the city; points are tuples of any length, f scales x,y to metres
    out=[]; cur=[]; ins=lambda p:pip(city,p[0]*f,p[1]*f)
    for i in range(1,len(P)):
        a,b=P[i-1],P[i]; ax,ay,bx,by=a[0]*f,a[1]*f,b[0]*f,b[1]*f; T=[0,1]
        for (cx,cy),(dx,dy) in EG:
            if max(cx,dx)<min(ax,bx) or min(cx,dx)>max(ax,bx) or max(cy,dy)<min(ay,by) or min(cy,dy)>max(ay,by): continue
            q=(bx-ax)*(dy-cy)-(by-ay)*(dx-cx)
            if abs(q)<1e-9: continue
            t=((cx-ax)*(dy-cy)-(cy-ay)*(dx-cx))/q; u=((cx-ax)*(by-ay)-(cy-ay)*(bx-ax))/q
            if 0<t<1 and 0<=u<=1: T.append(t)
        T.sort(); at=lambda t:tuple(m+(n-m)*t for m,n in zip(a,b))
        for t0,t1 in zip(T,T[1:]):
            if t1-t0<1e-6: continue
            if ins(at((t0+t1)/2)):
                if not cur: cur=[at(t0)]
                cur.append(at(t1))
            elif cur: out.append(cur); cur=[]
    if cur: out.append(cur)
    return out
# 40 m cells: 2 inside the city, 1 close to it, 0 far
G=40; cell={}
def zone(x,y):
    k=(int(x//G),int(y//G))
    if k not in cell:
        cx,cy=(k[0]+.5)*G,(k[1]+.5)*G
        cell[k]=2 if any(pip(city,cx+a,cy+b) for a in(-20,0,20) for b in(-20,0,20)) else 0
    return cell[k]
out=[]; names=[]; known=inside=0
for e in BL+[e for e in C if e['type']=='relation' and 'building' in e.get('tags',{})]:
    t=e.get('tags',{})
    if t.get('building') in(None,'roof','construction','no') or t.get('railway')=='station' or num(t.get('min_height'))>3 or num(t.get('building:min_level'))>1: continue
    for P in rings(e):
        if len(P)>3 and P[0]==P[-1]: P=P[:-1]
        if len(P)<3: continue
        a=area(P)
        if a<0: P=P[::-1]; a=-a
        cx=sum(p[0] for p in P)/len(P); cy=sum(p[1] for p in P)/len(P)
        if not(BOX[0]<cx<BOX[2] and BOX[1]<cy<BOX[3]): continue
        if not pip(city,cx,cy): continue
        z=2; lv=num(t.get('building:levels')); h=num(t.get('height')); ok=bool(h or lv); th=h or lv*3.4
        if a<(9 if z==2 else 28) or (z==0 and th<38 and a<130): continue
        if z==0 and len(P)>4: P=rect(P)
        n=e['id']%100003; r=rnd(n); v=t['building']; nm=t.get('name','')
        shed=v in('industrial','warehouse','hangar','service') or (a>1800 and not ok)
        if not lv: lv=round(h/3.5) if h else 2 if shed else (1+(r>.3)+(r>.82) if a<200 else 2+(r>.35)+(r>.8) if a<700 else 3+(r>.6))
        lv=max(1,lv); h=h or (7.5+3*r if shed else lv*3.1+.6)
        office=v in('commercial','office','retail') or re.search(r'Cybergate|Plaza|Corporate|Gateway Place|Center|NEX|Quad|Globe|Pointe|Building|Mega Tower|GLAS|Jollibee',nm)
        k=(3 if office else 2) if h>27 else 4 if shed and not ok else 1 if a>260 or lv>=4 or office else 0
        if len(P)>14:
            Q=[P[0]]
            for p in P[1:]:
                if math.dist(p,Q[-1])>.8: Q.append(p)
            if len(Q)>3: P=Q
        inside+=z==2; known+=ok and z==2
        out.append([k,round(h*10),int(lv),int(z==2),n%997]+flat(P))
        if nm and z==2: names.append([nm,round(cx),round(cy),round(h),0,round(max(math.dist(p,(cx,cy)) for p in P))])
# ---- roads with a height at every point ----
RW={'trunk':0,'motorway':0,'trunk_link':1,'primary':1,'secondary':1,'secondary_link':1,'primary_link':1,'motorway_link':1,'tertiary':2,'tertiary_link':2,'residential':3,'unclassified':3,'living_street':3,'busway':4,'service':5,'footway':6,'pedestrian':6,'path':6}
W={}; at=collections.defaultdict(list)
for e in C:
    t=e.get('tags',{}); c=RW.get(t.get('highway'))
    if c is None or e['type']!='way' or not e.get('geometry') or e['id'] in W or t.get('area')=='yes': continue
    P=xy(e['geometry']); m=P[len(P)//2]
    if not any(BOX[0]-60<p[0]<BOX[2]+60 and BOX[1]-60<p[1]<BOX[3]+60 for p in P): continue
    if c>4 and not any(zone(*p) for p in P): continue
    ln=sum(math.dist(P[i-1],P[i]) for i in range(1,len(P))); H=0
    if c<5:
        if t.get('tunnel')=='yes': H=-5.6 if c<3 or c==4 else 0
        elif t.get('bridge') and t.get('bridge')!='no': H=max(1,num(t.get('layer')) or 1)*6.2 if (ln>45 or num(t.get('layer'))>1) and c!=3 else 0
    w=dict(id=e['id'],c=c,t=t,P=P,N=e['nodes'],H=H,ln=ln,Y=[H]*len(P)); W[e['id']]=w
    if c<5: at[w['N'][0]].append(w); at[w['N'][-1]].append(w)
# finer points where a road climbs, then ease down over 85 m from each end of a bridge or tunnel
def dens(w):
    if w.get('d'): return
    w['d']=1; P,Y=[w['P'][0]],[w['Y'][0]]
    for i in range(1,len(w['P'])):
        a,b=w['P'][i-1],w['P'][i]; n=max(1,int(math.dist(a,b)//9))
        for k in range(1,n+1): P.append((a[0]+(b[0]-a[0])*k/n,a[1]+(b[1]-a[1])*k/n)); Y.append(w['Y'][i])
    w['P'],w['Y']=P,Y
ang=lambda a,b:abs((a-b+math.pi)%(2*math.pi)-math.pi)
def head(w,node,out_):   # direction leaving node along w
    P=w['P'] if w['N'][0]==node else w['P'][::-1]; q=P[min(2,len(P)-1)]; return math.atan2(q[1]-P[0][1],q[0]-P[0][0])
R=85
for s in [w for w in W.values() if w['H']]:
    for node in(s['N'][0],s['N'][-1]):
        if any(o is not s and o['H']*s['H']>0 for o in at[node]): continue
        cur,nd,d,n=s,node,0,0
        while d<R and n<12:
            n+=1; dr=head(cur,nd,1)+math.pi; best=None
            for o in at[nd]:
                if o is cur or o['H'] or o['c']==3 and cur['c']<2: continue
                g=ang(head(o,nd,1),dr)
                if g<.75 and (best is None or g<best[0]): best=(g,o)
            if not best: break
            o=best[1]; dens(o); f=o['N'][0]==nd; idx=range(len(o['P'])) if f else range(len(o['P'])-1,-1,-1); pv=None
            for i in idx:
                if pv is not None: d+=math.dist(o['P'][i],o['P'][pv])
                pv=i; q=max(0,1-d/R); y=s['H']*q*q*(3-2*q)
                if abs(y)>abs(o['Y'][i]): o['Y'][i]=y
            nd=o['N'][-1] if f else o['N'][0]; cur=o
roads=[]; elev=[]; ramps=[]
for w in W.values():
    t,c=w['t'],w['c']; L=int(num(t.get('lanes'))); one=t.get('oneway')=='yes' or c==4; wd={0:3.4*(L or 3)+1.2,1:3.4*(L or 2)+.8,2:7.5,3:6 if zone(*w['P'][0]) else 6,4:3.6,5:4,6:1.9}[c]; w['w']=wd; w['one']=one; w['L']=L or(3 if c==0 else 2 if c<3 else 1)
    if w['c']<5 and not any(zone(*p) for p in w['P']): continue
    kind=lambda i:0 if abs(w['Y'][i])<.35 else 1 if w['Y'][i]>0 else -1
    i=0; n=len(w['P'])
    while i<n-1:
        k=kind(i) or kind(i+1); j=i+1
        while j<n-1 and (kind(j) or kind(j+1))==k: j+=1
        P=w['P'][i:j+1]; Y=w['Y'][i:j+1]; Z=[] if k==0 else [[round(v*10) for p in c for v in p] for c in clip([(p[0],p[1],y) for p,y in zip(P,Y)])]
        if k==0: roads.append([c,round(wd*10),int(one),L]+flat(P))
        elif k==1: elev+=[[c,round(wd*10)]+z for z in Z]
        elif not w['H']: ramps+=[[c,round(wd*10)]+z for z in Z]
        i=j
# ---- traffic ----
seg=[]
for w in W.values():
    if w['c']>2 and w['c']!=4 or 'link' in w['t'].get('highway'): continue
    Q=[(p[0],p[1],y) for p,y in zip(w['P'],w['Y'])]
    if w['one']: seg.append(dict(a=w['N'][0],b=w['N'][-1],c=w['c'],L=w['L'],o=0,Q=Q))
    else:
        l=max(1,w['L']//2)
        for r in(0,1): seg.append(dict(a=w['N'][-r],b=w['N'][r-1],c=w['c'],L=l,o=round(w['w']*2.5),Q=Q[::-1] if r else Q))
by=collections.defaultdict(list); [by[s['a']].append(s) for s in seg]; used=set(); traffic=[]
incoming=collections.Counter(s['b'] for s in seg)
for s in sorted(seg,key=lambda s:incoming[s['a']]>0):
    if id(s) in used: continue
    used.add(id(s)); Q=list(s['Q']); cur=s
    while True:
        d=math.atan2(Q[-1][1]-Q[-2][1],Q[-1][0]-Q[-2][0]); b=None
        for o in by[cur['b']]:
            if id(o) in used or o['b']==cur['a'] or (o['c']==4)!=(s['c']==4) or o['o'] and not s['o'] or s['o'] and not o['o']: continue
            g=ang(math.atan2(o['Q'][1][1]-o['Q'][0][1],o['Q'][1][0]-o['Q'][0][0]),d)
            if g<.7 and(b is None or g<b[0]): b=(g,o)
        if not b: break
        cur=b[1]; used.add(id(cur)); Q+=cur['Q'][1:]
    for Q in clip(Q):
        if sum(math.dist(Q[i-1][:2],Q[i][:2]) for i in range(1,len(Q)))>70: traffic.append([s['c'],s['L'],s['o'],[round(v*10) for p in Q for v in p]])
# ---- rail: layer 2 is the viaduct, layer 1 climbs, no layer is ground ----
RR=[]; ya=collections.defaultdict(list)
for e in C:
    t=e.get('tags',{})
    if e['type']=='way' and t.get('railway') in('light_rail','subway') and t.get('name'):
        l=num(t.get('layer')); w=dict(a=e['nodes'][0],b=e['nodes'][-1],P=xy(e['geometry']),l=l); RR.append(w)
        for n in(w['a'],w['b']): ya[n].append(l)
rail=[]
def lev(n,l): v=[x for x in ya[n] if x!=1]; return 9*(sum(v)/len(v))/2 if v else 4.5
for w in RR:
    P=w['P']; D=[0]
    for i in range(1,len(P)): D.append(D[-1]+math.dist(P[i-1],P[i]))
    if w['l']==1: A,B=lev(w['a'],1),lev(w['b'],1)
    else: A=B=4.5*min(w['l'],2)
    w['Q']=[(p[0],p[1],A+(B-A)*(lambda f:f*f*(3-2*f))(d/(D[-1] or 1))) for p,d in zip(P,D)]
while RR:
    s=RR.pop(0); go=True
    while go:
        go=False
        for i,o in enumerate(RR):
            if o['a']==s['b']: s['Q']+=o['Q'][1:]; s['b']=o['b']
            elif o['b']==s['a']: s['Q']=o['Q'][:-1]+s['Q']; s['a']=o['a']
            else: continue
            RR.pop(i); go=True; break
    rail+=[[round(v*10) for p in c for v in p] for c in clip(s['Q'])]
golf=[]; GK=dict(rough=0,fairway=1,tee=2,green=2,bunker=3,water_hazard=4,lateral_water_hazard=4)
green=[]; water=[]; creek=[]; pool=[]; trees=[]; stations=[]; seen=set()
near=lambda P:any(BOX[0]-200<p[0]<BOX[2]+200 and BOX[1]-200<p[1]<BOX[3]+200 for p in P)
for e in C:
    t=e.get('tags',{}); i=(e['type'],e['id'])
    if i in seen: continue
    seen.add(i)
    if e['type']=='node':
        p=L_(e['lat'],e['lon'])
        if t.get('natural')=='tree': trees+=flat([p])
        elif t.get('place') in('quarter','neighbourhood','suburb') and zone(*p)==2 and not re.match(r'^(Block|Purok|Sitio|\d)',t.get('name','')): names.append([t['name'],round(p[0]),round(p[1]),0,2])
        elif t.get('name') and t.get('amenity') and zone(*p)==2: names.append([t['name'],round(p[0]),round(p[1]),0,1])
        continue
    if t.get('golf') in GK and e['type']=='way' and len(e['geometry'])>3: golf.append([GK[t['golf']]]+flat(xy(e['geometry'])))
    if t.get('natural')in('wood','scrub') and e['type']=='way': green.append([2]+flat(xy(e['geometry'])))
    if t.get('natural')=='water': water+=[flat(r) for r in rings(e) if len(r)>3 and near(r)]
    elif t.get('leisure') in('park','garden','golf_course') or t.get('landuse') in('grass','cemetery','recreation_ground'): green+=[[int(t.get('leisure')=='golf_course')]+flat(r) for r in rings(e) if near(r) and len(r)>2]
    elif t.get('leisure')=='swimming_pool' and e['type']=='way': pool+=[flat(r) for r in rings(e) if near(r)]
    elif t.get('waterway') in('stream','drain') and t.get('tunnel')!='culvert' and near(xy(e['geometry'])): creek.append(flat(xy(e['geometry'])))
    if t.get('railway')=='station' and e['type']!='node' and rings(e) and t.get('name') not in [q[0] for q in stations]:
        P=max(rings(e),key=lambda r:abs(area(r))); m=(sum(p[0] for p in P)/len(P),sum(p[1] for p in P)/len(P)); q=min(((math.dist(m,(r[i]/10,r[i+1]/10)),r[i+2]/10) for r in rail for i in range(0,len(r),3)),default=(0,0))
        if any(pip(city,*p) for p in P): stations.append([t['name'],round(q[1]*10)]+flat(P)); any(pip(city,*p) for p in P) and names.append([t['name']+' Station (MRT-3)',round(m[0]),round(m[1]),20,3])
# Shaw Boulevard station is only a point on the map: estimate a 130 x 22 m building over the tracks
p=L_(14.5810649,121.0534794); pts_=sorted((math.dist(p,(r[i]/10,r[i+1]/10)),j,r[i]/10,r[i+1]/10,r[i+2]/10,i) for j,r in enumerate(rail) for i in range(0,len(r),3)); f=pts_[0]; r=rail[f[1]]; i=min(max(f[5],3),len(r)-6); dx,dy=(r[i+3]-r[i-3]),(r[i+4]-r[i-2]); l=math.hypot(dx,dy); dx/=l; dy/=l
stations.append(['Shaw Boulevard',round(f[4]*10)]+flat([(p[0]+dx*u-dy*v,p[1]+dy*u+dx*v) for u,v in((-65,-11),(65,-11),(65,11),(-65,11))])); names.append(['Shaw Boulevard Station (MRT-3)',round(p[0]),round(p[1]),20,3]); print('shaw',f[:5])
# street names: one label per name every 420 m, and one search entry
lab=[]; best={}
for w in sorted(W.values(),key=lambda w:-w['ln']):
    n=w['t'].get('name')
    if not n or w['c']>3 : continue
    m=w['P'][len(w['P'])//2]
    if zone(*m)!=2 or w['H']<0: continue
    if n not in best: best[n]=1; names.append([n,round(m[0]),round(m[1]),0,4])
    if w['ln']>45 and not any(l[0]==n and math.dist(l[1:3],m)<420 for l in lab): lab.append([n,round(m[0]),round(m[1]),w['c'],round(max(w['Y']))])
u=set(); names=[n for n in names if not((n[0],n[1]//60,n[2]//60) in u or u.add((n[0],n[1]//60,n[2]//60)))]
names=[n for n in names if n[4]==3 or pip(city,n[1],n[2])]; lab=[l for l in lab if pip(city,l[1],l[2])]; trees=[v for i in range(0,len(trees),2) if pip(city,trees[i]/10,trees[i+1]/10) for v in trees[i:i+2]]
WR=[[(w[i]/10,w[i+1]/10) for i in range(0,len(w),2)] for w in water]; WR=[w for w in WR if any(zone(*p) for p in w) or any(pip(w,*p) for p in city)]; water=[flat(w) for w in WR]
bank=[]
for w in WR:
    if w[0]!=w[-1]: w=w+[w[0]]
    if area(w)<0: w=w[::-1]
    bank+=[flat(c) for c in clip(w)]
creek=[flat(c) for w in creek for c in clip([(w[i]/10,w[i+1]/10) for i in range(0,len(w),2)])]
# the cut side of the model: its top is street level, or water level where the border crosses a river
if area(city)<0: city=city[::-1]
wt=lambda p:any(pip(w,*p) for w in WR); rim=[]; last=None
for a,b in zip(city,city[1:]):
    n=max(1,round(math.dist(a,b)/2.5))
    for i in range(n):
        p,q=[(a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t) for t in(i/n,(i+1)/n)]; k=int(wt(((p[0]+q[0])/2,(p[1]+q[1])/2)))
        if k!=last or i==0: 
            if k==last: rim[-1].append(q)
            else: rim.append([k,p,q])
            last=k
        else: rim[-1][-1]=q
rim=[[r[0]]+flat(r[1:]) for r in rim]
golf.sort(key=lambda g:g[0]); D=dict(rim=rim,bank=bank,golf=golf,box=BOX,b=out,roads=roads,elev=elev,ramps=ramps,traffic=traffic,rail=rail,green=green,water=water,creek=creek,pool=pool,trees=trees,stations=stations,city=flat(city),names=names,streets=lab)
json.dump(D,open('data.json','w',encoding='utf8'),separators=(',',':'),ensure_ascii=False)
print('box',BOX,'buildings',len(out),'in city',inside,'known heights',known,'verts',sum(len(b)-5 for b in out)//2,'kinds',collections.Counter(b[0] for b in out)); print({k:len(v) for k,v in D.items()}); print('city km2',round(abs(area(city))/1e6,2),'stations',[(s[0],s[1]) for s in stations],'rail',[(len(r)//3,max(r[2::3])) for r in rail],'traffic km',round(sum(math.dist((q[i],q[i+1]),(q[i+3],q[i+4])) for *_,q in traffic for i in range(0,len(q)-3,3))/1e4))
print('box',BOX,'water share of border',round(sum(math.dist(r[i:i+2],r[i+2:i+4]) for r in rim if r[0] for i in range(1,len(r)-3,2))/sum(math.dist(r[i:i+2],r[i+2:i+4]) for r in rim for i in range(1,len(r)-3,2)),2),[n for n in names if n[4]==3],[round(sum(math.dist((r[i],r[i+1]),(r[i+3],r[i+4])) for i in range(0,len(r)-3,3))/10) for r in rail])

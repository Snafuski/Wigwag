# Lead-in curves at a bare crossing (Mike Bravo and Bravo), one on each corner, on the pavement that is there for them. python mb_curves.py <airport.json in> <out>; not twice on the same file.
import json,math,sys
from shapely.geometry import Polygon,LineString,Point
from shapely.ops import unary_union
src,out=sys.argv[1:3]; m=json.load(open(src)); N=m['graph']['nodes']; E=m['graph']['edges']; J=276; assert N[J]==[-4531.0,44.0] or [round(x) for x in N[J]]==[-4531,44],N[J]
def poly(a):
    if a and isinstance(a[0][0],(int,float)): return Polygon(a).buffer(0)
    return Polygon(a[0],a[1:]).buffer(0)
pave=unary_union([poly(a) for a in m['pavement']+m['aprons']])
P=lambda e:(e[4] if len(e)>4 and e[4] else [N[e[0]],N[e[1]]])
L=lambda p:sum(math.dist(p[i-1],p[i]) for i in range(1,len(p)))
adj=lambda n:[i for i,e in enumerate(E) if n in e[:2] and e[3]=='twy']
out_=lambda i,n:P(E[i]) if E[i][0]==n else P(E[i])[::-1]
def walk(name,first):          # the arm: edges in order from J
    arm=[];n=J;i=first
    while True:
        p=out_(i,n);arm.append((i,n,p));n=E[i][1] if E[i][0]==n else E[i][0]
        nx=[k for k in adj(n) if k not in(i,1506) and E[k][2]==name]
        h=lambda q:math.atan2(q[1][0]-q[0][0],q[1][1]-q[0][1])
        nx=[k for k in nx if math.cos(h(out_(k,n))-math.atan2(p[-1][0]-p[-2][0],p[-1][1]-p[-2][1]))>0.8]
        if len(arm)>5 or not nx: return arm
        i=max(nx,key=lambda k:len(P(E[k])))      # Bravo itself, not the straight piece to Papa beside it
arms={}
def find():
    for i in adj(J):
        if E[i][2] not in('MB','B') or len([1])<1: continue
        p=out_(i,J); q=next((x for x in p if math.dist(x,p[0])>25),p[-1]); a=math.degrees(math.atan2(q[0]-p[0][0],q[1]-p[0][1]))%360
        k=('N' if a<90 or a>270 else 'S') if E[i][2]=='MB' else ('W' if 200<a<360 else 'E'); arms[k]=(E[i][2],i)
find()
print(arms)
def at(k,d):
    for i,n,p in walk(*arms[k]):
        if d<=L(p):
            for s in range(1,len(p)):
                q=math.dist(p[s-1],p[s])
                if d<=q: u=d/q; return i,n,[p[s-1][0]+(p[s][0]-p[s-1][0])*u,p[s-1][1]+(p[s][1]-p[s-1][1])*u],[(p[s][0]-p[s-1][0])/q,(p[s][1]-p[s-1][1])/q]
                d-=q
        d-=L(p)
def curve(a,b,da,db):
    _,_,p,u=at(a,da);_,_,q,v=at(b,db);t=math.pi-math.acos(max(-1,min(1,u[0]*v[0]+u[1]*v[1])));f=0.62
    c1=[p[0]-u[0]*da*f,p[1]-u[1]*da*f];c2=[q[0]-v[0]*db*f,q[1]-v[1]*db*f];n=16
    c=[[(1-s)**3*p[k]+3*(1-s)**2*s*c1[k]+3*(1-s)*s*s*c2[k]+s**3*q[k] for k in(0,1)] for s in[i/n for i in range(n+1)]]
    def rad(x,y,z):
        a,b,c=math.dist(x,y),math.dist(y,z),math.dist(x,z);ar=abs((y[0]-x[0])*(z[1]-x[1])-(z[0]-x[0])*(y[1]-x[1]))/2;return 1e9 if ar<1e-6 else a*b*c/4/ar
    return c,min(rad(*c[i-1:i+2]) for i in range(1,n)),math.degrees(t)
def split(k,d):
    find();i,n,p,u=at(k,d);e=E[i]
    for z in e[:2]:
        if math.dist(N[z],p)<8: return z
    p=[round(p[0],1),round(p[1],1)];n0=len(N);N.append(p);pts=P(e);acc=0
    if e[0]!=n: d0=None
    line=LineString(pts);s=line.project(Point(p));a=[];b=[]
    for q in pts:
        (a if acc_(pts,q)<s-0.5 else b if acc_(pts,q)>s+0.5 else a[:0]).append(q)
    E[i]=[e[0],n0,e[2],e[3],a+[p]]+e[5:];E.append([n0,e[1],e[2],e[3],[p]+b]+e[5:]);return n0
def acc_(pts,q):
    s=0
    for k in range(len(pts)):
        if pts[k] is q:return s
        s+=math.dist(pts[k],pts[k+1])
plan=[]      # corner, where it leaves the one and joins the other, feet from the crossing. On the runway's side it has to start past the hold line, close to Bravo
for a,b,da,db in (('S','E',65,150),('N','W',110,110),('S','W',65,110),('N','E',100,150)):
    c,R,t=curve(a,b,da,db);room=min(pave.boundary.distance(Point(q)) for q in c);assert room>=30 and all(pave.contains(Point(q)) for q in c),(a,b,room)
    print('corner',a,b,da,db,'radius',round(R),'turn',round(t),'to the edge',round(room));plan.append((a,b,da,db,c))
for a,b,d1,d2,c in plan:
    n1=split(a,d1);n2=split(b,d2);c=[[round(x,1),round(y,1)] for x,y in c];c[0]=N[n1];c[-1]=N[n2];E.append([n1,n2,'MB','twy',c])
open(out,'w').write(json.dumps(m,separators=(',',':')) if json.dumps(json.load(open(src)),separators=(',',':'))==open(src).read().strip() else json.dumps(m))

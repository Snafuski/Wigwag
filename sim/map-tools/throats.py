# The ramp entries A10 and A11 of Terminal 4: the lane through the middle of the opening between the two grass islands, square to A,
# and onto A on a curve each way (it ran over the grass on the north side of each and met A with a kink).
#   python3 nav/throats.py in.json out.json
import sys,json,math,numpy as np
from shapely.geometry import LineString,Point
A=json.load(open(sys.argv[1]));N=A['graph']['nodes'];E=A['graph']['edges'];r1=lambda p:[round(float(p[0]),1),round(float(p[1]),1)]
def move(n,p):
    N[n]=r1(p)
    for e in E:
        if e[0]==n:e[4][0]=r1(p)
        if e[1]==n:e[4][-1]=r1(p)
def near(p):return min(range(len(N)),key=lambda k:math.dist(N[k],p))
def split(name,p):          # a junction on the taxiway at p
    i=min((k for k,e in enumerate(E) if e[2]==name and e[3]=='twy'),key=lambda k:LineString(E[k][4]).distance(Point(p)));e=E[i];l=LineString(e[4]);s=l.project(Point(p))
    if s<12:return e[0]
    if l.length-s<12:return e[1]
    q=l.interpolate(s);c=[q.x,q.y];n=len(N);N.append(r1(c));k=[l.project(Point(x)) for x in e[4]]
    a=[x for x,d in zip(e[4],k) if d<s-1]+[r1(c)];b=[r1(c)]+[x for x,d in zip(e[4],k) if d>s+1]
    E.append([n,e[1],e[2],e[3],b]+e[5:]);e[1]=n;e[4]=a;return n
def curve(a,c,b,n=12):return [r1((1-u)**2*np.array(a)+2*(1-u)*u*np.array(c)+u*u*np.array(b)) for u in np.linspace(0,1,n+1)]
def throat(name,centre,moves,last,elbow,old,back,out):
    for p,q in moves:move(near(p),q)
    J=None;al=min((e for e in E if e[2]=='A' and e[3]=='twy'),key=lambda e:LineString(e[4]).distance(Point(centre)));d=np.array(al[4][-1],float)-np.array(al[4][0],float);d/=np.linalg.norm(d)
    if d[1]<0:d=-d
    ax=np.array([d[1],-d[0]]);w=np.array(centre)-np.array(al[4][0]);t=-(w@ax)            # along the axis from the middle of the opening to A
    J=np.array(centre)+ax*t;S=J-ax*back;s=near(elbow);move(s,S)
    for e in E:                                                                  # the old kinked link
        if e[2]==name and e[3]=='lane' and s in e[:2]:e[3]='void';e[2]=''
    for sg in(1,-1):
        n=split('A',J+d*sg*out);E.append([s,n,name,'lane',curve(S,J,N[n])])
    lane=[e for e in E if s in e[:2] and near(last)in e[:2] and e[3]=='lane'][0];p0=np.array(N[near(last)]);C=np.array(centre)-ax*20
    pts=curve(p0,C,S);lane[4]=pts if lane[0]!=s else pts[::-1]
    print(name,'opening',r1(centre),'meets A at',r1(J),'curves from',r1(S))
throat('A10',(511,-782),[((563,-671),(497,-650)),((593,-723),(497,-712))],(497,-712),(649,-822),None,125,130)
throat('A11',(59,-1540),[((70,-1405),(15,-1405)),((135,-1481),(26,-1478))],(26,-1478),(221,-1582),None,120,125)
# A8's link to the west side of the ramp: it cut the corner of the island
a,b=near((1077,228)),near((1224,313))
for e in E:
    if e[3]=='lane' and {e[0],e[1]}=={a,b}:
        c=curve(N[a],(1098,402),N[b]);e[4]=c if e[0]==a else c[::-1];print('A8 link moved off the grass')
json.dump(A,open(sys.argv[2],'w'),separators=(',',':'))

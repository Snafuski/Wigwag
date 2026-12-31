import os; os.chdir(os.path.dirname(os.path.abspath(__file__)))
# The Kennedy Tower cockpit for MSFS 2024: writes the finished Community folder (the compiled model format, no SDK).
import json,struct,os,shutil,time,re
import numpy as np
N='wigwag-kennedy-tower';OUT=f'../../desktop/windows/MSFS Community folder/{N}';A=f'{OUT}/SimObjects/Airplanes/Wigwag_Kennedy_Tower'
if os.path.isdir(OUT): shutil.rmtree(OUT)
for d in('model','panel','texture'): os.makedirs(f'{A}/{d}')
w=lambda p,t:(os.makedirs(os.path.dirname(p),exist_ok=True),open(p,'w',newline='\r\n').write(t))
# ---- the model
room=json.load(open('room.json'));vb=bytearray();ib=bytearray();acc=[];meshes=[];nodes=[];mats=[];lo=np.full(3,1e9);hi=-lo
def i8(a): return np.clip(np.round(a*127),-127,127).astype('<i1')
def add(name,mat,P,Nn,U):
    global lo,hi
    n=len(P); T=np.cross(np.tile([0.,1,0],(n,1)),Nn); bad=np.linalg.norm(T,axis=1)<1e-3; T[bad]=[1,0,0]; T/=np.linalg.norm(T,axis=1)[:,None]
    rec=np.zeros(n,dtype=[('p','<f4',3),('t','<i1',4),('n','<i1',4),('u','<f2',2),('v','<f2',2),('c','<f2',4)]); assert rec.itemsize==36
    rec['p']=P;rec['t'][:,:3]=i8(T);rec['t'][:,3]=127;rec['n'][:,:3]=i8(Nn);rec['u']=U;rec['v']=U;rec['c']=1
    q,inv=np.unique(rec,return_inverse=True);inv=inv.reshape(-1); assert len(q)<65535
    idx=inv.reshape(-1,3)[:,::-1].astype('<u2')      # the sim's own files hold the opposite winding
    o=len(vb);vb.extend(q.tobytes());oi=len(ib);ib.extend(idx.tobytes()); mn,mx=q['p'].min(0),q['p'].max(0);lo=np.minimum(lo,mn);hi=np.maximum(hi,mx);b=len(acc)
    def ac(off,ct,ty,k,**x): d={'bufferView':0};off and d.update(byteOffset=off); d.update(componentType=ct,count=len(q),**x,type=ty,name=f'{name}_vertices#0_{k}'); acc.append(d)
    ac(o,5126,'VEC3','POSITION',min=[float(v) for v in mn],max=[float(v) for v in mx]);ac(o+12,5120,'VEC4','TANGENT');ac(o+16,5120,'VEC4','NORMAL');ac(o+20,5122,'VEC2','TEXCOORD_0');ac(o+24,5122,'VEC2','TEXCOORD_1');ac(o+28,5123,'VEC4','COLOR_0')
    d={'bufferView':1};oi and d.update(byteOffset=oi);d.update(componentType=5123,count=idx.size,type='SCALAR',name=f'{name}_indices#0');acc.append(d)
    meshes.append({'primitives':[{'attributes':{'COLOR_0':b+5,'NORMAL':b+2,'POSITION':b,'TANGENT':b+1,'TEXCOORD_0':b+3,'TEXCOORD_1':b+4},'indices':b+6,'material':mat,'mode':4,'extras':{'ASOBO_primitive':{'PrimitiveCount':idx.size//3,'VertexType':'VTX','VertexVersion':2}}}],'name':name})
    nodes.append({'translation':[0.0,0.0,0.0],'rotation':[0.0,0.0,0.0,1.0],'scale':[1.0,1.0,1.0],'mesh':len(meshes)-1,'name':name})
for i,(k,v) in enumerate(room.items()):
    P=np.array(v['p']).reshape(-1,3);Q=np.array(v['n']).reshape(-1,3);U=np.array(v['u']).reshape(-1,2)
    P=np.stack([-P[:,0],P[:,2],P[:,1]],1);Q=np.stack([-Q[:,0],Q[:,2],Q[:,1]],1)      # room: right, ahead, up; the sim: left, up, ahead
    if k=='SCREEN': mats.append({'name':'$WIGWAG_ASDEX','emissiveFactor':[1.0,1.0,1.0],'pbrMetallicRoughness':{'baseColorFactor':[0.0,0.0,0.0,1.0]}});nm='WIGWAG_Screen_ASDEX'
    else:
        m={'name':f'WIGWAG_{i}','doubleSided':True,'pbrMetallicRoughness':{'baseColorFactor':[round(c,4) for c in v['c']]+[1.0],'metallicFactor':float(v['me']),'roughnessFactor':float(v['r'])}}
        if v['em']: m['emissiveFactor']=[round(c,4) for c in v['c']]
        mats.append(m);nm=f'CAB_{i}'
    # the sim draws triangles that face you: a face whose winding disagrees with its normal is turned round
    for s in range(0,len(P),60000):
        p,q,u=P[s:s+60000].reshape(-1,3,3).copy(),Q[s:s+60000].reshape(-1,3,3).copy(),U[s:s+60000].reshape(-1,3,2).copy();f=np.cross(p[:,1]-p[:,0],p[:,2]-p[:,0]);turn=(f*q.mean(1)).sum(1)<0
        for a in(p,q,u):a[turn]=a[turn][:,::-1]
        add(nm+(f'_{s}' if s else ''),len(mats)-1,p.reshape(-1,3),q.reshape(-1,3),u.reshape(-1,2))
while len(ib)%4: ib.append(0)
G=dict(accessors=acc,asset={'generator':'Wigwag','version':'2.0','extensions':{'ASOBO_asset_optimized':{'BoundingBoxMax':[float(x) for x in hi],'BoundingBoxMin':[float(x) for x in lo],'MajorVersion':4,'MinorVersion':2},'ASOBO_normal_map_convention':{'tangent_space_convention':'DirectX'}}},bufferViews=[{'buffer':0,'byteLength':len(vb),'byteStride':36,'target':34962,'name':'BufferViewVertexND'},{'buffer':0,'byteLength':len(ib),'byteOffset':len(vb),'target':34963,'name':'BufferViewIndex'}],extensionsUsed=['ASOBO_normal_map_convention','ASOBO_asset_optimized'],materials=mats,meshes=meshes,nodes=nodes,scene=0,scenes=[{'nodes':list(range(len(nodes)))}],buffers=[{'byteLength':len(vb)+len(ib),'uri':'KENNEDY_TOWER.bin'}])
json.dump(G,open(f'{A}/model/KENNEDY_TOWER.gltf','w'),separators=(',',':'));open(f'{A}/model/KENNEDY_TOWER.bin','wb').write(vb+ib)
for f,g in(('KENNEDY_TOWER','{5D1F0B0E-7A0B-4C55-9B5C-3B0A5E2C7F01}'),('KENNEDY_TOWER_INTERIOR','{5D1F0B0E-7A0B-4C55-9B5C-3B0A5E2C7F02}')): w(f'{A}/model/{f}.xml',f'<?xml version="1.0" encoding="utf-8"?>\n<ModelInfo guid="{g}" version="1.1">\n\t<LODS>\n\t\t<LOD minSize="0" ModelFile="KENNEDY_TOWER.gltf"/>\n\t</LODS>\n</ModelInfo>\n')
w(f'{A}/model/model.cfg','[model.options]\nwithExterior_showInterior=false\nwithExterior_showInterior_hideFirstLod=false\nwithInterior_forceFirstLod=true\nwithInterior_showExterior=false\n\n[models]\nnormal=KENNEDY_TOWER.xml\ninterior=KENNEDY_TOWER_INTERIOR.xml\n')
# ---- the screen
w(f'{A}/panel/panel.cfg','[VERSION]\nmajor=1\nminor=0\n\n[VCockpit01]\nsize_mm=1640,1000\npixel_size=1640,1000\ntexture=$WIGWAG_ASDEX\nhtmlgauge00=Wigwag/Screen/WigwagScreen.html?Index=1, 0,0,1640,1000\n')
H=f'{OUT}/html_ui/Pages/VCockpit/Instruments/Wigwag/Screen'
w(f'{H}/WigwagScreen.html','''<link rel="stylesheet" href="/SCSS/common.css" />
<link rel="stylesheet" href="WigwagScreen.css" />
<script type="text/html" id="WIGWAG_SCREEN">
    <div id="Mainframe">
        <img id="WwA" /><img id="WwB" />
        <div id="WwNote">Start Wigwag on this computer</div>
        <div id="WwTop"></div>
    </div>
</script>
<script type="text/html" import-script="/Pages/VCockpit/Instruments/Shared/BaseInstrument.js"></script>
<script type="text/html" import-script="/Pages/VCockpit/Instruments/Wigwag/Screen/WigwagScreen.js"></script>
''')
w(f'{H}/WigwagScreen.css','''wigwag-screen, #Mainframe { position: absolute; left: 0; top: 0; width: 100%; height: 100%; background: #000; overflow: hidden; }
#Mainframe img { position: absolute; left: 0; top: 0; width: 100%; height: 100%; visibility: hidden; }
#WwNote { position: absolute; left: 0; top: 46%; width: 100%; text-align: center; color: #4ede4e; font-size: 40px; font-family: monospace; }
#WwTop { position: absolute; left: 0; top: 0; width: 100%; height: 100%; }
''')
w(f'{H}/WigwagScreen.js','''// One screen of the Kennedy Tower cab. Wigwag, on this same computer, draws the display; this shows it and sends back what the mouse does on it.
var WIGWAG = "http://127.0.0.1:8043";
class WigwagScreen extends BaseInstrument {
    get templateID() { return "WIGWAG_SCREEN"; }
    get isInteractive() { return true; }
    connectedCallback() {
        super.connectedCallback();
        var self = this, q = function (i) { return document.getElementById(i); };
        this.screen = "asdex"; this.front = q("WwA"); this.back = q("WwB"); this.note = q("WwNote"); this.busy = 0; this.n = 0; this.good = 0; this.down = false; this.moved = 0;
        [this.front, this.back].forEach(function (im) {
            im.onload = function () { if (im !== self.back || !im.naturalWidth) return; im.style.visibility = "visible"; self.front.style.visibility = "hidden"; self.back = self.front; self.front = im; self.busy = 0; self.good = Date.now(); self.note.style.display = "none"; };
            im.onerror = function () { self.busy = 0; };
        });
        var top = q("WwTop"), send = function (t, e, d) {
            var r = top.getBoundingClientRect(), x = (e.clientX - r.left) / (r.width || 1640), y = (e.clientY - r.top) / (r.height || 1000), h = new XMLHttpRequest();
            try { h.open("POST", WIGWAG + "/mouse"); h.setRequestHeader("content-type", "application/json"); h.setRequestHeader("x-wigwag", "1"); h.send(JSON.stringify({ id: self.screen, t: t, x: x, y: y, b: e.button || 0, d: d || 0 })); } catch (err) { }
        };
        top.addEventListener("mousedown", function (e) { self.down = true; send("down", e); });
        top.addEventListener("mouseup", function (e) { self.down = false; send("up", e); });
        top.addEventListener("mousemove", function (e) { var now = Date.now(); if (!self.down || now - self.moved < 60) return; self.moved = now; send("move", e); });
        top.addEventListener("wheel", function (e) { send("wheel", e, e.deltaY || (e.wheelDelta ? -e.wheelDelta : 0)); });
        this.clock = setInterval(function () { self.next(); }, 200);
    }
    next() {
        var now = Date.now(); if (this.busy && now - this.busy < 3000) return; this.busy = now; this.back.src = WIGWAG + "/screen/" + this.screen + "?" + (++this.n);
        if (now - this.good > 6000) { this.front.style.visibility = this.back.style.visibility = "hidden"; this.note.style.display = "block"; }
    }
    disconnectedCallback() { clearInterval(this.clock); super.disconnectedCallback(); }
}
registerInstrument("wigwag-screen", WigwagScreen);
''')
# ---- the "aircraft"
FT=3.28084;seat=(-0.2,2.75,1.5);X=lambda p:(p[0]-seat[0],p[2]-seat[2],p[1]-seat[1])
cam=lambda i,t,g,sub,item,xyz,pbh,z=.45:f'''
[CAMERADEFINITION.{i}]
Title = "{t}"
Guid = "{{{g}}}"
UITitle = "{t}"
Description = ""
Origin = "Virtual Cockpit"
MomentumEffect = 0
SnapPbhAdjust = "Swivel"
SnapPbhReturn = 0
PanPbhAdjust = "Swivel"
PanPbhReturn = 0
Track = "None"
ShowAxis = "YES"
AllowZoom = 1
InitialZoom = {z}
SmoothZoomTime = 2
ZoomPanScalar = 1
ShowWeather = 1
XyzAdjust = 1
ShowLensFlare = 0
Category = "Cockpit"
SubCategory = "{sub}"
SubCategoryItem = "{item}"
PitchPanRate = 20
HeadingPanRate = 60
InitialXyz = {xyz[0]:.3f}, {xyz[1]:.3f}, {xyz[2]:.3f}
InitialPbh = {pbh[0]}, 0, {pbh[1]}
NodesToHide = ""
ClipMode = "Minimum"
BoundingBoxRadius = 0.1
'''
gid=lambda n:f'9A4C6E10-52D7-4B8E-8F30-7C11D2A5E0{n:02X}'
w(f'{A}/cameras.cfg',f'[VERSION]\nmajor = 1\nminor = 0\n\n[VIEWS]\neyepoint = {seat[1]*FT:.3f}, {seat[0]*FT:.3f}, {seat[2]*FT:.3f}\n'+''.join([cam(0,'Local',gid(1),'Pilot','DefaultPilot',(0,0,0),(10,0)),cam(1,'Ground',gid(2),'Instrument','Instrument01',X((-1.75,1.75,1.5)),(10,-45)),cam(2,'Local 2',gid(3),'Instrument','Instrument02',X((1.75,1.75,1.5)),(10,45)),cam(3,'Back of the cab',gid(4),'Instrument','Instrument03',X((.25,-.9,1.75)),(5,0)),cam(4,'ASDE-X',gid(5),'Instrument','Instrument04',X((-.72,3.95,1.62)),(48,-12.4),.7),cam(5,'Left window',gid(6),'Quickview','Quickview1',X((-2.5,0.3,1.68)),(9,-90)),cam(6,'Rear',gid(7),'Quickview','Quickview2',X((0,-2.6,1.68)),(9,180)),cam(7,'Right window',gid(8),'Quickview','Quickview3',X((2.5,0.3,1.68)),(9,90))]))
w(f'{A}/aircraft.cfg','''[VERSION]
major = 1
minor = 0

[GENERAL]
atc_type = "Wigwag"
atc_model = "Tower"
Category = "airplane"
pilot = ""
copilot = ""
instructor = ""
icao_type_designator = "TOWR"
icao_manufacturer = "WIGWAG"
icao_model = "Kennedy Tower"
icao_engine_type = "Piston"
icao_engine_count = 1
icao_WTC = "L"

[PILOT]
pilot = ""
copilot = ""
instructor = ""

[SERVICES]
FUELTRUCK = 0
BAGGAGE_LOADER = 0
CATERING_TRUCK = 0
BOARDING_RAMP = 0
GROUND_POWER_UNIT = 0
PUSHBACK = 0
SMALL_PUSHBACK = 0
MARSHALLER = 0
JETWAY = 0

[FLTSIM.0]
title = "Wigwag Kennedy Tower"
model = ""
panel = ""
sound = ""
texture = ""
kb_checklists = ""
kb_reference = ""
description = "The tower cab at Kennedy, for Wigwag. Start it at Kennedy with Wigwag running."
wip_indicator = 2
ui_manufacturer = "Wigwag"
ui_type = "Kennedy Tower"
ui_variation = "JFK"
ui_typerole = "Control tower"
ui_createdby = "Wigwag"
ui_thumbnailfile = ""
ui_certified_ceiling = 1000
ui_max_range = 1
ui_autonomy = 1
ui_fuel_burn_rate = 1
atc_id = "TOWER"
atc_id_enable = 0
atc_airline = ""
atc_flight_number = ""
atc_heavy = 0
atc_parking_types = "RAMP,GATE"
atc_parking_codes = ""
isAirTraffic = 0
isUserSelectable = 1
''')
fm=open('base/flight_model.cfg').read()
def st(k,v,s): 
    r,n=re.subn(rf'(?m)^{re.escape(k)}\s*=.*$',f'{k} = {v}',s); assert n==1,(k,n); return r
fm=st('max_gross_weight',3000,fm);fm=st('empty_weight',2500,fm);fm=st('station_load.0','0, 0, 0, 0, TT:MENU.PAYLOAD.PILOT, 1',fm);fm=st('static_cg_height',0.3,fm);fm=st('max_number_of_points',4,fm)
fm=re.sub(r'(?m)^point\.\d+\s*=.*\n','',fm);fm=re.sub(r'(?m)^(max_number_of_points.*)$',lambda m:m[1]+'\n'+'\n'.join(f'point.{i} = 1, {a}, {b}, -0.4, 15000, 0, 1, 0, 0.1, 2, 1, 0, 0, {2+(b>0)}, 0, 999, 2' for i,(a,b) in enumerate([(12,-12),(12,12),(-12,-12),(-12,12)])),fm)
hd='; From The Flying Brick by Tor Lillqvist (MIT licence, see LICENSE-FlyingBrick.txt), changed for Wigwag\n'
w(f'{A}/flight_model.cfg',hd+fm)
for f in('engines','cockpit','systems','ai','gameplay','target_performance'): w(f'{A}/{f}.cfg',hd+open(f'base/{f}.cfg').read())
w(f'{A}/texture/texture.cfg','[fltsim]\nfallback.1=..\\..\\..\\..\\texture\n')
shutil.copy('thumbnail.jpg',f'{A}/texture/thumbnail.jpg');shutil.copy('thumbnail_small.jpg',f'{A}/texture/thumbnail_small.jpg');shutil.copy('FlyingBrick-LICENSE.txt',f'{OUT}/LICENSE-FlyingBrick.txt')
L=[]
for r,_,fs in os.walk(OUT):
    for f in fs: p=os.path.join(r,f);L.append(dict(path=os.path.relpath(p,OUT),size=os.path.getsize(p),date=int((time.time()+11644473600)*1e7)))
L.sort(key=lambda e:e['path'].lower());w(f'{OUT}/layout.json',json.dumps({'content':L},indent=2))
w(f'{OUT}/manifest.json',json.dumps(dict(dependencies=[],content_type='AIRCRAFT',title='Kennedy Tower',manufacturer='Wigwag',creator='Wigwag',package_version='0.1.0',minimum_game_version='1.12.12',release_notes=dict(neutral=dict(LastUpdate='',OlderHistory='')),total_package_size='%020d'%sum(e['size'] for e in L)),indent=2))
print(len(meshes),'meshes',len(vb)//36,'vertices',sum(m['primitives'][0]['extras']['ASOBO_primitive']['PrimitiveCount'] for m in meshes),'triangles',[round(x,2) for x in lo],[round(x,2) for x in hi],len(L),'files')

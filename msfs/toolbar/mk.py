import re,struct,sys,json,os,io
import xml.etree.ElementTree as ET
src=open('spb2xml/TextDecode.Data.cs',encoding='utf-8-sig').read()
S={int(a,16):[int(x,16) for x in b.split(',') if x.strip()] for a,b in re.findall(r'S\[0x(\w+)\] = new byte\[\] \{([^}]*)\}',src)}
enc=lambda s:bytes(S[ord(c)][i%250] for i,c in enumerate(s+'\0'))
I=lambda *v:struct.pack('<%di'%len(v),*v)
T=lambda k,s:(lambda e:I(k,len(e))+e)(enc(s))
B='/tmp/msfs2020-toolbar-window-template/maximus-ingamepanels-custom/'
ref=open(B+'InGamePanels/maximus-ingamepanels-custom.spb','rb').read(); HEAD=ref[:0x186]
def make(xml):
    r=ET.fromstring(open(xml,'rb').read().replace(b'Windows-1252',b'utf-8'));p=r.find('InGamePanels.InGamePanelDefinition').attrib;f=lambda k,n:I(k)+struct.pack('<f',float(p[n]))
    assert p['resizeDirections']=='Both' and p['buttonVisible']=='true'
    d=T(6,p['id'])+T(7,p['Name'])+T(8,p['url'])+I(9,3)+f(10,'minWidth')+f(11,'minHeight')+f(12,'defaultWidth')+f(13,'defaultHeight')+f(14,'defaultTop')+f(15,'defaultRight')+T(16,p['icon'])+I(17,1)
    inner=lambda n:I(5,n)+d
    b=T(2,'InGamePanels')+I(3)+I(1,0)+T(4,r.find('Filename').text)
    return b,d
n=0
for x,s in [(B+'Build/PackageSources/maximus-ingamepanels-custom.xml',B+'InGamePanels/maximus-ingamepanels-custom.spb'),('Shot-Director/package/spb-project/PackageSources/InGamePanel_ShotDirector.xml','Shot-Director/package/InGamePanels/InGamePanel_ShotDirector.spb'),('msfs2020-toolbar-fseconomy/maximus-ingamepanels-fseconomy/Build/PackageSources/maximus-ingamepanels-fseconomy.xml','msfs2020-toolbar-fseconomy/maximus-ingamepanels-fseconomy/InGamePanels/maximus-ingamepanels-fseconomy.spb')]:
    g=open(s,'rb').read();b,d=make(x);k=g.find(d);j=g.find(b)
    print(len(g),'b at',hex(j),'d at',hex(k),'between',g[j+len(b):k].hex(),'inner',struct.unpack('<i',g[k-4:k])[0]-len(d),'outer',struct.unpack('<i',g[0x18a:0x18e])[0]-(len(g)-0x18e),'pre',g[0x186:0x18e].hex(),'tail',g[k+len(d):].hex())
def spb(xml,fn=None):
    r=ET.fromstring(open(xml,'rb').read().replace(b'Windows-1252',b'utf-8'));_,d=make(xml);d+=I(0)
    b=T(2,'InGamePanels')+I(3)+I(1,0)+T(4,fn or r.find('Filename').text)+I(5,len(d))+d+I(0)
    return HEAD+I(1,len(b))+b
for x,s in [(B+'Build/PackageSources/maximus-ingamepanels-custom.xml',B+'InGamePanels/maximus-ingamepanels-custom.spb'),('Shot-Director/package/spb-project/PackageSources/InGamePanel_ShotDirector.xml','Shot-Director/package/InGamePanels/InGamePanel_ShotDirector.spb'),('msfs2020-toolbar-fseconomy/maximus-ingamepanels-fseconomy/Build/PackageSources/maximus-ingamepanels-fseconomy.xml','msfs2020-toolbar-fseconomy/maximus-ingamepanels-fseconomy/InGamePanels/maximus-ingamepanels-fseconomy.spb')]:
    print('SAME' if spb(x,os.path.basename(s))==open(s,'rb').read() else 'DIFFERENT',os.path.basename(s))
import shutil,time
K='/home/claude/macapp/kits/Wigwag windows/MSFS toolbar/';N='wigwag-ingamepanels-tower'
SRC='/home/claude/macapp/toolbar-src'
if not os.path.exists(SRC): shutil.move(K+'src',SRC)
for f in('install-toolbar.cmd','install-toolbar.ps1'):
    if os.path.exists(K+f): shutil.move(K+f,SRC+'/'+f)
O=K+N; os.makedirs(O+'/InGamePanels',exist_ok=True)
open(O+'/InGamePanels/InGamePanel_WigwagTower.spb','wb').write(spb(SRC+'/PackageSources/InGamePanels/InGamePanel_WigwagTower.xml'))
shutil.copytree(SRC+'/html_ui',O+'/html_ui',dirs_exist_ok=True); os.makedirs(O+f'/ContentInfo/{N}',exist_ok=True); shutil.copy(SRC+f'/PackageDefinitions/{N}/ContentInfo/Thumbnail.jpg',O+f'/ContentInfo/{N}/')
L=[]
for r,_,fs in os.walk(O):
    for f in fs:
        p=os.path.join(r,f);q=os.path.relpath(p,O).replace(os.sep,'/')
        if q not in('manifest.json','layout.json'):L.append(dict(path=q,size=os.path.getsize(p),date=int((time.time()+11644473600)*1e7)))
L.sort(key=lambda e:e['path'].lower()); open(O+'/layout.json','w',newline='\r\n').write(json.dumps({'content':L},indent=2))
t=sum(e['size'] for e in L)
open(O+'/manifest.json','w',newline='\r\n').write(json.dumps(dict(dependencies=[],content_type='MISC',title='Wigwag Tower',manufacturer='',creator='Wigwag',package_version='1.0.0',minimum_game_version='1.0.0',release_notes=dict(neutral=dict(LastUpdate='',OlderHistory='')),total_package_size='%020d'%t),indent=2))
open(K+'README.txt','w',newline='\r\n').write('''The Wigwag button in the MSFS 2024 toolbar

  1. Close MSFS.
  2. Copy the folder wigwag-ingamepanels-tower into your MSFS 2024 Community folder. Copy the folder itself, so that
     Community\\wigwag-ingamepanels-tower\\manifest.json exists.
  3. Start Wigwag, start MSFS, load a flight, and press the tower in the toolbar.

The SDK is not needed. To remove the button, delete the folder.
Where Community is: MSFS 2024, Options, General, Developers shows it when Developer Mode is on. Otherwise open UserCfg.opt (Steam:
%APPDATA%\\Microsoft Flight Simulator 2024; Store: %LOCALAPPDATA%\\Packages\\Microsoft.Limitless_8wekyb3d8bbwe\\LocalCache) in Notepad:
Community is inside the folder named on the line InstalledPackagesPath. It is where the iniBuilds and FSLTL folders are.
''')
print(json.dumps(L,indent=0))

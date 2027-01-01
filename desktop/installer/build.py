# Makes kits/Wigwag-Setup.exe out of the Windows kit. It needs the Mono C# compiler (mcs), which is there on Linux and macOS; the program runs on the .NET Framework of Windows.
# The downloads and their checksums are those of build-windows.ps1, so there is one list of them.
import json, os, re, struct, subprocess, sys, tempfile, zipfile
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE)); SIZES = {'electron': 158598101, 'sherpa': 8245609, 'kokoro': 349894751}
ps = open(ROOT + '/desktop/windows/build-windows.ps1', encoding='utf8').read(); pk = json.load(open(ROOT + '/desktop/app/package.json'))
V = dict(re.findall(r"\$(EV|SV) = '([^']+)'", ps)); assert V['EV'] == pk['shell'], f"package.json says shell {pk['shell']}, build-windows.ps1 has Electron {V['EV']}"
L = []
for what, file, url, sha in re.findall(r"what = '([^(']+?) \([^']*';\s*file = ['\"]([^'\"]+)['\"];\s*url = ['\"]([^'\"]+)['\"];\s*sha = '([0-9a-f]{64})'", ps):
    for k, v in V.items(): file, url = file.replace('$' + k, v), url.replace('$' + k, v)
    L.append('|'.join([{'app shell': 'app', 'voice model': 'pilot voices'}.get(what, what), file, str(next(n for k, n in SIZES.items() if file.startswith(k))), sha, url]))
assert len(L) == 3 and not any('$' in x for x in L), L
def png(path, size):
    out = subprocess.run(['convert', path, '-resize', f'{size}x{size}', 'png32:-'], capture_output=True, check=True).stdout; return out
with tempfile.TemporaryDirectory() as T:
    art = ROOT + '/desktop/app/wig-a.png'; sizes = [16, 20, 24, 32, 40, 48, 64, 128, 256]; pics = [png(art, s) for s in sizes]; at = 6 + 16 * len(pics); ico = struct.pack('<HHH', 0, 1, len(pics))
    for s, d in zip(sizes, pics): ico += struct.pack('<BBBBHHII', s % 256, s % 256, 0, 0, 1, 32, len(d), at); at += len(d)
    open(T + '/wigwag.ico', 'wb').write(ico + b''.join(pics)); open(T + '/wigwag.png', 'wb').write(png(art, 256)); open(T + '/downloads.txt', 'w').write('\n'.join(L)); open(T + '/version.txt', 'w').write(pk['version'])
    v4 = '.'.join((pk['version'].split('.') + ['0'] * 4)[:4]); open(T + '/Info.cs', 'w').write(f'[assembly: System.Reflection.AssemblyTitle("Wigwag Setup")][assembly: System.Reflection.AssemblyProduct("Wigwag")][assembly: System.Reflection.AssemblyCompany("Snafuski")][assembly: System.Reflection.AssemblyVersion("{v4}")][assembly: System.Reflection.AssemblyFileVersion("{v4}")]\n')
    kit = ROOT + '/kits/Wigwag windows.zip'; assert any(n.endswith('/app/main.js') for n in zipfile.ZipFile(kit).namelist()); out = ROOT + '/kits/Wigwag-Setup.exe'
    subprocess.run(['mcs', '-sdk:4.7.2-api', '-target:winexe', '-platform:x64', '-optimize', '-nologo', '-out:' + out, f'-win32icon:{T}/wigwag.ico', f'-win32manifest:{HERE}/app.manifest', *[f'-resource:{p},{n}' for p, n in [(kit, 'kit.zip'), *[(f'{T}/{n}', n) for n in ('wigwag.ico', 'wigwag.png', 'downloads.txt', 'version.txt')]]], '-r:System.Windows.Forms,System.Drawing,System.IO.Compression,System.Core', HERE + '/Work.cs', HERE + '/Setup.cs', T + '/Info.cs'], check=True)
print('Installer: kits/Wigwag-Setup.exe', os.path.getsize(out) >> 20, 'MB, version', pk['version'])

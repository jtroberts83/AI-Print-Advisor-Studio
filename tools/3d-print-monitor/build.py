"""Build 3D Print Monitor: a ready-to-run Windows folder and zip.

    python tools/3d-print-monitor/build.py --electron <Electron's official Windows build, unzipped>
        --ws <the ws package: a folder or the npm .tgz> --out <folder> [--rcedit <rcedit.exe>] [--no-zip]

Electron: electron-v45.x-win32-x64.zip from github.com/electron/electron/releases (unzipped).
ws: https://registry.npmjs.org/ws/-/ws-8.23.1.tgz (the only library it needs).
rcedit (github.com/electron/rcedit) sets the program's icon, name and version; without it the program keeps
Electron's icon.

Layout, like AI 3D Print Advisor Studio's: "3D Print Monitor.exe" (a small launcher, tools/launcher/Launcher.cs,
compiled with the C# compiler that ships with Windows) next to an "app" folder with Electron and the monitor.
"""
import argparse
import json
import os
import shutil
import subprocess
import tarfile
import tempfile
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(HERE))
TITLE = '3D Print Monitor'
EXE = TITLE + '.exe'
APP_FILES = ['main.js', 'preload.js', 'package.json', 'README.md', 'THIRD-PARTY-NOTICES.md', 'src', 'renderer']
CSC = os.path.join(os.environ.get('WINDIR', r'C:\Windows'), 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe')


def add_ws(src, app):
    dst = os.path.join(app, 'node_modules', 'ws')
    if os.path.isdir(src):
        shutil.copytree(src, dst)
    else:
        with tarfile.open(src) as t:
            for m in t.getmembers():
                if not m.name.startswith('package/') or not (m.isfile() or m.isdir()):
                    continue
                rel = m.name[len('package/'):]
                if not rel or '..' in rel.split('/'):
                    continue
                target = os.path.join(dst, rel)
                if m.isdir():
                    os.makedirs(target, exist_ok=True); continue
                os.makedirs(os.path.dirname(target), exist_ok=True)
                with t.extractfile(m) as f, open(target, 'wb') as o:
                    o.write(f.read())
    print('Bundled ws', json.load(open(os.path.join(dst, 'package.json')))['version'])


def build_launcher(csc, dst, version):
    tmp = tempfile.mkdtemp(prefix='launcher-')
    info = os.path.join(tmp, 'LauncherInfo.cs')
    q = json.dumps
    open(info, 'w', encoding='utf-8').write(
        'using System.Reflection;\n'
        f'[assembly: AssemblyTitle({q(TITLE)})] [assembly: AssemblyProduct({q(TITLE)})]\n'
        '[assembly: AssemblyCompany("3D Print Monitor (open source)")]\n'
        '[assembly: AssemblyCopyright("AGPL-3.0, github.com/jtroberts83/AI-Print-Advisor-Studio")]\n'
        f'[assembly: AssemblyVersion({q(version)})] [assembly: AssemblyFileVersion({q(version)})]\n'
        f'static class LauncherInfo {{ public const string Title = {q(TITLE)}; public const string Target = {q(EXE)}; }}\n')
    subprocess.run([csc, '/nologo', '/target:winexe', '/optimize+', '/platform:anycpu', f'/out:{dst}',
                    f'/win32icon:{os.path.join(HERE, "build", "icon.ico")}', '/r:System.Windows.Forms.dll',
                    os.path.join(REPO, 'tools', 'launcher', 'Launcher.cs'), info], check=True)
    shutil.rmtree(tmp, ignore_errors=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--electron', required=True)
    ap.add_argument('--ws', required=True)
    ap.add_argument('--out', required=True)
    ap.add_argument('--rcedit')
    ap.add_argument('--csc', default=CSC)
    ap.add_argument('--no-zip', action='store_true')
    args = ap.parse_args()
    version = json.load(open(os.path.join(HERE, 'package.json')))['version']
    name = '3D-Print-Monitor-win-x64'
    top = os.path.join(args.out, name)
    if os.path.exists(top):
        shutil.rmtree(top)
    out = os.path.join(top, 'app')
    shutil.copytree(args.electron, out, ignore=shutil.ignore_patterns('default_app.asar'))
    os.rename(os.path.join(out, 'electron.exe'), os.path.join(out, EXE))
    app = os.path.join(out, 'resources', 'app')
    os.makedirs(app)
    for f in APP_FILES:
        s = os.path.join(HERE, f)
        if os.path.isdir(s):
            shutil.copytree(s, os.path.join(app, f))
        else:
            shutil.copy(s, os.path.join(app, f))
    shutil.copy(os.path.join(REPO, 'LICENSE'), os.path.join(app, 'LICENSE'))
    add_ws(args.ws, app)
    if args.rcedit:
        subprocess.run([args.rcedit, os.path.join(out, EXE), '--set-icon', os.path.join(HERE, 'build', 'icon.ico'),
                        '--set-version-string', 'FileDescription', TITLE, '--set-version-string', 'ProductName', TITLE,
                        '--set-version-string', 'CompanyName', '3D Print Monitor (open source)',
                        '--set-version-string', 'LegalCopyright', 'AGPL-3.0, github.com/jtroberts83/AI-Print-Advisor-Studio',
                        '--set-version-string', 'OriginalFilename', EXE, '--set-version-string', 'InternalName', TITLE,
                        '--set-file-version', version, '--set-product-version', version], check=True)
    build_launcher(args.csc, os.path.join(top, EXE), version)
    shutil.copy(os.path.join(HERE, 'README.md'), os.path.join(top, 'README.md'))
    print('Built', top)
    if not args.no_zip:
        z = top + '.zip'
        if os.path.exists(z):
            os.remove(z)
        with zipfile.ZipFile(z, 'w', zipfile.ZIP_DEFLATED) as zf:
            for root, _, files in os.walk(top):
                for f in files:
                    p = os.path.join(root, f)
                    zf.write(p, os.path.relpath(p, top))
        print('Zipped', z, f'{os.path.getsize(z) / 1048576:.0f} MB')


if __name__ == '__main__':
    main()

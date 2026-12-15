"""Build the runtime inventory and, optionally, a fresh ReadAfar installation ZIP."""
from pathlib import Path
import argparse
import hashlib
import json
import re
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

ROOT = Path(__file__).resolve().parent.parent
INDEX = 'update-files.json'
FIXED = ('app.mjs','index.html','manifest.json','open.js','theme.js','style.css',
         '安装与使用.html','CREDITS.txt','data/words.tsv')


def collect(root):
    manifest = json.loads((root/'manifest.json').read_text(encoding='utf-8-sig'))
    version = manifest['version']
    if manifest['name'] != 'ReadAfar' or not re.fullmatch(r'\d+\.\d+\.\d+(?:\.\d+)?', version):
        raise ValueError('unexpected product or version')
    names = list(FIXED)
    for folder, pattern in [('lib', r'[a-z][a-z0-9_-]*\.mjs'), ('assets', r'[a-z][a-z0-9_-]*\.(png|jpg)')]:
        for item in sorted((root/folder).iterdir()):
            if not re.fullmatch(pattern, item.name):
                raise ValueError(f'check unexpected runtime path: {item}')
            names.append(folder + '/' + item.name)
    files = {}
    for name in names:
        item = root/name
        if item.resolve() != item.absolute() or not 0 < item.stat().st_size <= 8*1024**2:
            raise ValueError(f'check path or size: {name}')
        files[name] = item.read_bytes()
    if len(files) > 127 or sum(map(len,files.values())) > 15*1024**2:
        raise ValueError('runtime exceeds update limits')
    index = {'format':1, 'version':version,
             'files':{k:hashlib.sha256(v).hexdigest() for k,v in files.items()}}
    files[INDEX] = (json.dumps(index,ensure_ascii=False,indent=2)+'\n').encode()
    return version, files


def write_package(path, files):
    # This deliberately emits only the bounded ZIP subset the extension accepts.
    with ZipFile(path,'x',allowZip64=False) as archive:
        for name,data in files.items():
            entry = ZipInfo(name)
            entry.create_system = 3
            entry.external_attr = 0o100644 << 16
            archive.writestr(entry, data, compress_type=ZIP_DEFLATED, compresslevel=9)
    with ZipFile(path) as archive:
        if archive.testzip() or path.stat().st_size > 8*1024**2:
            raise ValueError('invalid package or compressed size exceeded')


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--index',action='store_true',help='Refresh runtime inventory in the source tree')
    parser.add_argument('--out',type=Path,help='Build a new ZIP here, never overwrite an existing release')
    args=parser.parse_args()
    version,files=collect(ROOT)
    index=ROOT/INDEX
    if args.index:
        index.write_bytes(files[INDEX])
    if not index.is_file() or index.read_bytes()!=files[INDEX]:
        raise SystemExit('Runtime changed. Review source then run with --index before packaging.')
    print(f'OK ReadAfar {version}, {len(files)} files')
    if args.out:
        args.out.mkdir(parents=True,exist_ok=True)
        out=args.out/f'ReadAfar-v{version}.zip'
        write_package(out,files)
        print(out,hashlib.sha256(out.read_bytes()).hexdigest())

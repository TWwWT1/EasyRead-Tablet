"""从当前安装版复制独立测试程序，只打包程序文件。"""
import argparse
import json
import shutil
import subprocess
import tempfile
from pathlib import Path

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('installed', type=Path)
    parser.add_argument('asar_cli', type=Path)
    args = parser.parse_args()
    repo = Path(__file__).resolve().parents[1]
    output = repo / 'windows-test' / 'EasyRead'
    output.mkdir(parents=True, exist_ok=True)
    for source in args.installed.iterdir():
        if source.name in ('EasyRead.exe','LICENSE.electron.txt','LICENSES.chromium.html','vk_swiftshader_icd.json') or source.suffix in ('.bin','.dll','.dat','.pak'):
            shutil.copy2(source, output/source.name)
    shutil.copytree(args.installed/'locales', output/'locales', dirs_exist_ok=True)
    resources = output/'resources'
    shutil.copytree(args.installed/'resources/backend', resources/'backend', dirs_exist_ok=True)
    with tempfile.TemporaryDirectory() as temp:
        app = Path(temp)/'app'
        def asar(*args_):
            subprocess.run(['node',args.asar_cli,*args_],check=True)
        asar('extract',args.installed/'resources/app.asar',app)
        for name in ['main.cjs','preload.cjs','interactive-reader.cjs','interactive-page.js']:
            shutil.copy2(repo/'electron'/name, app/'electron'/name)
        manifest = app/'package.json'
        info = json.loads(manifest.read_text(encoding='utf8'))
        info.update(name='easyread-tablet-test', productName='EasyRead Tablet Test')
        manifest.write_text(json.dumps(info,ensure_ascii=False),encoding='utf8')
        asar('pack',app,resources/'app.asar')
    target = resources/'backend/_internal/easyread/web/js'
    for name in ['tabs-interactive.js','reader/progress.js','reader/pdf-original.js']:
        shutil.copy2(repo/'easyread/web/js'/name,target/name)

if __name__ == '__main__':
    main()

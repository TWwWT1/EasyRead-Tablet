"""用 Android SDK 和 JDK 生成可在平板侧载的测试 APK。"""
import argparse
import hashlib
import os
from pathlib import Path
import shutil
import subprocess
import urllib.request
import zipfile

src=Path(__file__).resolve().parent
repo=src.parent
def build(sdk,buildtools,jdk,platform,zxing,out):
    suffix='.exe' if os.name=='nt' else ''
    def tool(root,n,batch=False):
        return str(root/(n+('.bat' if batch and os.name=='nt' else suffix)))
    env=dict(os.environ,JAVA_HOME=str(jdk))
    env['PATH']=str(jdk/'bin')+os.pathsep+env['PATH']
    def run(*args):
        subprocess.run([str(arg) for arg in args],env=env,check=True)
    out.mkdir(parents=True,exist_ok=True)
    import tempfile
    with tempfile.TemporaryDirectory(dir=out) as tmp:
        w=Path(tmp);assets=w/'assets';shutil.copytree(src/'app/src/main/assets',assets)
        web=repo/'easyread/web'
        for f in ['favicon.svg','css/base.css','css/library.css','css/reader-chat.css','css/webpage.css','css/reader.css','css/sentences.css','js/reader/render.js','js/reader/sentences.js','js/common/util.js','js/common/markup.js','js/reader/pdf-forms.mjs','js/reader/pdf-sandbox-worker.mjs','js/reader/pdf-regions.js','js/reader/pdf-original.js']:
            path=assets/'web'/f;path.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(web/f,path)
        for vendor in ('pdfjs-6.5.438','katex'):
            shutil.copytree(web/'vendor'/vendor,assets/'web/vendor'/vendor)
        if not zxing.is_file():
            zxing.parent.mkdir(parents=True,exist_ok=True)
            urllib.request.urlretrieve('https://repo.maven.apache.org/maven2/com/google/zxing/core/3.5.3/core-3.5.3.jar',zxing)
        assert hashlib.sha256(zxing.read_bytes()).hexdigest()=='8d8064c1636fdaef7189dd9055c7d59950a8940a12f2293956446ec3c109fd82'
        jar=platform/'android.jar';classes=w/'classes';classes.mkdir()
        run(tool(jdk/'bin','javac'),'-encoding','UTF-8','-source','8','-target','8','-classpath',str(jar)+os.pathsep+str(zxing),'-d',classes,*sorted((src/'app/src/main/java').rglob('*.java')))
        run(tool(jdk/'bin','jar'),'cf',w/'app.jar','-C',classes,'.')
        run(tool(buildtools,'d8',True),'--min-api','28','--lib',jar,'--output',w,w/'app.jar',zxing)
        raw=w/'raw.apk'
        resources=w/'resources.zip'
        run(tool(buildtools,'aapt2'),'compile','--dir',src/'app/src/main/res','-o',resources)
        run(tool(buildtools,'aapt2'),'link','-o',raw,'-I',jar,'--manifest',src/'app/src/main/AndroidManifest.xml','-A',assets,resources)
        assembled=w/'assembled.apk'
        with zipfile.ZipFile(raw) as resources, zipfile.ZipFile(assembled,'w') as archive:
            for item in resources.infolist():
                archive.writestr(item.filename,resources.read(item),compress_type=item.compress_type)
            archive.write(w/'classes.dex','classes.dex',compress_type=zipfile.ZIP_DEFLATED)
        run(tool(buildtools,'zipalign'),'-f','4',assembled,w/'aligned.apk')
        key=Path.home()/'.android'/'easyread-tablet-debug.p12';key.parent.mkdir(parents=True,exist_ok=True)
        if not key.exists():
            run(tool(jdk/'bin','keytool'),'-genkeypair','-alias','tablet','-keyalg','RSA','-keysize','2048','-validity','3650','-keystore',key,'-storepass','android','-keypass','android','-dname','CN=EasyRead Local Tablet Test')
        target=out/'EasyRead-Tablet.apk'
        run(tool(buildtools,'apksigner',True),'sign','--ks',key,'--ks-pass','pass:android','--out',target,w/'aligned.apk')
        run(tool(buildtools,'apksigner',True),'verify','--verbose',target)
        print(target)
if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('--sdk',type=Path,default=Path(os.environ.get('ANDROID_HOME','.')))
    p.add_argument('--build-tools',type=Path);p.add_argument('--platform',type=Path)
    p.add_argument('--jdk',type=Path,default=Path(os.environ.get('JAVA_HOME','.')))
    p.add_argument('--zxing',type=Path,default=src/'build/zxing-core-3.5.3.jar')
    p.add_argument('--out',type=Path,default=src/'build')
    a=p.parse_args();build(a.sdk,a.build_tools or a.sdk/'build-tools/35.0.0',a.jdk,a.platform or a.sdk/'platforms/android-35',a.zxing,a.out)

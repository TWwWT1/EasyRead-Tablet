"""用 APK 同一份 Java 网络和书架实现连接真实配对服务。"""
import argparse
import json
import os
import subprocess
import tempfile
from pathlib import Path
from urllib.parse import parse_qs, urlsplit
from .companion import Companion

def main():
    p=argparse.ArgumentParser()
    p.add_argument('--jdk',type=Path,required=True)
    p.add_argument('--json-jar',type=Path,required=True)
    a=p.parse_args()
    jdk=a.jdk.resolve()/'bin'
    jar=a.json_jar.resolve()
    android=Path(__file__).resolve().parents[1]/'android'
    src=android/'app/src/main/java/org/easyread/tablet'
    with tempfile.TemporaryDirectory() as temp:
        root=Path(temp)
        book='aabbccddeeff'
        folder=root/'library'/book
        folder.mkdir(parents=True)
        (folder/'source.html').write_text('<article>Hello</article>')
        (folder/'paper.json').write_text('{"meta":{"source_type":"web"},"blocks":[]}')
        server=Companion(root/'state',folder.parent,root/'cache',port=0)
        try:
            server.share([book])
            code=parse_qs(urlsplit(server.pairing()).query)['code'][0]
            subprocess.run([jdk/'javac','-encoding','UTF-8','-d',root,'-cp',jar,src/'Connection.java',src/'Shelf.java',*list((android/'tests/host').rglob('*.java'))],check=True)
            subprocess.run([jdk/'java','-Dfile.encoding=UTF-8','-cp',str(root)+os.pathsep+str(jar),'org.easyread.tablet.CheckTransfer',str(root)],input=json.dumps(dict(base=server.base,pin=server.pin,id=book,code=code))+'\n',text=True,check=True)
        finally:server.close()

if __name__=='__main__':main()

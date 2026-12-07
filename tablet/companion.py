"""只向已配对的平板提供使用者选中的文献和进度。"""
import hashlib
import hmac
import io
import ipaddress
import json
import math
import re
import secrets
import shutil
import ssl
import tempfile
import threading
import time
import zipfile
from datetime import datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlencode, urlsplit

from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.x509.oid import NameOID

from easyread.library.store import Workspace, apply_ops, dir_lock, now_iso, read_json, write_json_atomic

from tablet.annotations import annotations

MAX_BOOK = 700 * 1024 * 1024
ID = re.compile(r'[0-9a-f]{12}')
def encoded(value):
    return json.dumps(value, ensure_ascii=False, separators=(',', ':'), sort_keys=True).encode()

def current(ws):
    pos = (ws.load('reader') or {}).get('progress') or {}
    return {'version': hashlib.sha256(encoded(pos)).hexdigest(), 'position': pos}

def set_position(ws, body):
    pos = body['position']
    block = pos['block']
    if not isinstance(block, str) or not 0 < len(block) <= 160:
        raise ValueError('无效的阅读段落')
    op = {'op':'progress', 'block':block}
    for key in ('off','ratio'):
        value = pos[key]
        if type(value) not in (float,int) or not math.isfinite(value) or not 0 <= value <= 1:
            raise ValueError('无效的阅读位置')
        op[key] = value
    with dir_lock(ws.root):
        remote = current(ws)
        if all(remote['position'].get(k) == op[k] for k in ('block','ratio','off')):
            return 200, remote
        if body.get('version') != remote['version']:
            return 409, remote
        reader = ws.load('reader') or {}
        op['at'] = now_iso()
        # 桌面旧记录可能含有超前的时间。版本已匹配，此次手动阅读应当生效。
        reader['progress'] = {}
        apply_ops(reader,[op])
        ws._journal([op],'android-tablet')
        ws._snapshot()
        write_json_atomic(ws.reader_path, reader)
        return 200, current(ws)

def write_bundle(output, ws, cache):
    paper = ws.load('paper')
    if not paper: raise ValueError('文献没有正文')
    meta = paper['meta'].copy()
    meta.pop('source_pdf_path', None)
    paper = dict(paper, meta=meta)
    total = 0
    with zipfile.ZipFile(output, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=1) as z:
        def add(path, name, base=None):
            nonlocal total
            if base is not None and not path.resolve().is_relative_to(base.resolve()):
                raise ValueError('资源路径无效')
            size = path.stat().st_size
            total += size
            if total > MAX_BOOK: raise ValueError('单篇文献超过传输上限')
            z.write(path, name, compress_type=zipfile.ZIP_STORED)
        z.writestr('paper.json', encoded(paper))
        z.writestr('layout.json', encoded(ws.load('layout') or {}))
        z.writestr('progress.json', encoded(current(ws)))
        if meta.get('source_type') == 'web':
            add(ws.root/'source.html','source.html',ws.root)
            folder=cache/ws.id
            manifest=read_json(folder/'index.json',{}) or {}
            table=manifest.get('files',{})
            origin=meta.get('live_url') or meta.get('url')
            if manifest.get('source')==origin and origin in table and len(table)<=3000:
                included=set()
                for item in table.values():
                    blob=item.get('blob')
                    if blob and re.fullmatch('[0-9a-f]{64}',blob) and blob not in included:
                        add(folder/blob,'archive/'+blob,folder)
                        included.add(blob)
                z.writestr('archive/index.json',encoded({'source':origin,'files':table}))
        else:
            add(ws.source_pdf,'source.pdf')
        for folder in ('pages','figures'):
            base=ws.root/folder
            if base.is_dir():
                for p in base.iterdir():
                    if p.suffix.lower() in ('.webp','.png','.jpg','.jpeg','.svg','.gif','.avif') and p.is_file():
                        add(p,folder+'/'+p.name,base)

def revision(ws, cache):
    files = [ws.root/'paper.json', ws.root/'layout.json', ws.root/'source.html', cache/ws.id/'index.json']
    if not (ws.root/'source.html').is_file():
        files.append(ws.source_pdf)
    for name in ('pages','figures'):
        folder = ws.root/name
        if folder.is_dir():
            files.extend(sorted(folder.iterdir()))
    digest = hashlib.sha256()
    for f in files:
        if f and f.is_file():
            stat = f.stat()
            digest.update(encoded([f.name,stat.st_size,stat.st_mtime_ns]))
    return digest.hexdigest()


def tls_identity(home):
    from cryptography.x509 import CertificateBuilder
    home.mkdir(parents=True,exist_ok=True)
    pem = home/'identity.pem'
    if not pem.exists():
        key=ec.generate_private_key(ec.SECP256R1())
        name=x509.Name([x509.NameAttribute(NameOID.COMMON_NAME,'EasyRead Tablet')])
        now=datetime.now(timezone.utc)
        cert=(CertificateBuilder().subject_name(name).issuer_name(name).public_key(key.public_key())
              .serial_number(x509.random_serial_number()).not_valid_before(now-timedelta(days=1))
              .not_valid_after(now+timedelta(days=3650)).sign(key,hashes.SHA256()))
        data=cert.public_bytes(serialization.Encoding.PEM)+key.private_bytes(serialization.Encoding.PEM,serialization.PrivateFormat.PKCS8,serialization.NoEncryption())
        with pem.open('xb') as out: out.write(data)
    cert=x509.load_pem_x509_certificate(pem.read_bytes().split(b'-----END CERTIFICATE-----')[0]+b'-----END CERTIFICATE-----')
    ctx=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    ctx.minimum_version=ssl.TLSVersion.TLSv1_2
    ctx.load_cert_chain(str(pem))
    return ctx,cert.fingerprint(hashes.SHA256()).hex()

class Companion:
    def __init__(self, home, library, cache, host='127.0.0.1', port=18769):
        self.library,self.cache,self.home=map(Path,(library,cache,home))
        if not ipaddress.ip_address(host).is_private: raise ValueError('请选择本地网络地址')
        self.guard=threading.RLock()
        self.allowed=set()
        self.code=None
        self.tokens=read_json(self.home/'devices.json',[]) or []
        context,self.pin=tls_identity(self.home)
        self.http=ThreadingHTTPServer((host,port),Handler)
        self.http.service=self
        self.http.socket=context.wrap_socket(self.http.socket,server_side=True)
        self.base='https://'+host+':'+str(self.http.server_port)
        threading.Thread(target=self.http.serve_forever,daemon=True).start()

    def share(self, ids):
        with self.guard: self.allowed={x for x in ids if ID.fullmatch(x)}

    def pairing(self):
        with self.guard:
            self.code=secrets.token_urlsafe(24)
            self.expires=time.monotonic()+300
            return 'easyread-tablet://pair?'+urlencode({'url':self.base,'pin':self.pin,'code':self.code})

    def exchange(self, code):
        with self.guard:
            if not self.code or time.monotonic()>self.expires or not hmac.compare_digest(self.code,code):
                raise PermissionError('配对码已失效，请重新扫码')
            token=secrets.token_urlsafe(32)
            self.tokens.append(hashlib.sha256(token.encode()).hexdigest())
            write_json_atomic(self.home/'devices.json',self.tokens)
            self.code=None
            return token

    def close(self):
        self.http.shutdown()
        self.http.server_close()

class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args): pass
    def setup(self):
        super().setup()
        self.connection.settimeout(45)
    def send_json(self,status,obj):
        data=encoded(obj)
        self.send_response(status)
        self.send_header('Content-Type','application/json; charset=utf-8')
        self.send_header('Content-Length',str(len(data)))
        self.send_header('Cache-Control','no-store')
        self.end_headers()
        self.wfile.write(data)
    def dispatch(self):
        svc=self.server.service
        path=urlsplit(self.path).path
        body={}
        if self.command=='POST':
            size=int(self.headers.get('Content-Length',0))
            if not 0<size<=(524288 if path.endswith("/annotations") else 8192): raise ValueError('请求过长或缺少内容')
            body=json.loads(self.rfile.read(size))
            if not isinstance(body,dict):raise ValueError('格式错误')
        if path=='/pair' and self.command=='POST':
            return self.send_json(200,{'token':svc.exchange(str(body.get('code','')))})
        token=self.headers.get('Authorization','').removeprefix('Bearer ')
        if hashlib.sha256(token.encode()).hexdigest() not in svc.tokens: raise PermissionError('需要重新配对')
        if path=='/library' and self.command=='GET':
            rows=[]
            for book in sorted(svc.allowed):
                ws=Workspace(svc.library/book)
                meta=(ws.load('paper') or {}).get('meta') or {}
                row={'id':book,'title':meta.get('title_zh') or meta.get('title_en') or book}
                try:row['revision']=revision(ws,svc.cache)
                except (OSError,ValueError):row['error']='电脑上的原文件不可读，请检查源文件'
                rows.append(row)
            return self.send_json(200,{'books':rows})
        m=re.fullmatch(r'/books/([0-9a-f]{12})/(bundle|progress|annotations)',path)
        if not m or m[1] not in svc.allowed: return self.send_json(404,{'error':'文献未共享'})
        ws=Workspace(svc.library/m[1])
        if m[2]=='annotations':
            return self.send_json(200, annotations(ws,body))
        if m[2]=='progress':
            return self.send_json(*(set_position(ws,body) if self.command=='POST' else (200,current(ws))))
        if self.command!='GET':return self.send_json(405,{})
        with tempfile.TemporaryFile() as out:
            version=revision(ws,svc.cache)
            write_bundle(out,ws,svc.cache)
            if version!=revision(ws,svc.cache):return self.send_json(409,{'error':'文献正在更新，请重试'})
            self.send_response(200)
            self.send_header('X-EasyRead-Revision',version)
            self.send_header('Content-Type','application/zip')
            self.send_header('Content-Length',str(out.tell()))
            self.end_headers()
            out.seek(0)
            shutil.copyfileobj(out,self.wfile)
    def handle_request(self):
        try: self.dispatch()
        except PermissionError as e:self.send_json(403,{'error':str(e)})
        except (KeyError,TypeError,ValueError) as e:self.send_json(400,{'error':str(e)[:120]})
        except (ConnectionError,ssl.SSLError):pass
        except OSError:self.send_json(503,{'error':'无法读取文献或保存进度'})
    do_GET=do_POST=handle_request

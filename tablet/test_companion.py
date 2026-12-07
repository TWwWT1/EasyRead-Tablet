"""以真实 HTTPS 请求验证配对、共享选择和跨端冲突。"""
import hashlib
import http.client
import io
import json
import ssl
import tempfile
import unittest
import zipfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from .companion import Companion, Workspace, current

class PairingTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        root = Path(self.temp.name)
        self.book = 'abcdef123456'
        self.ws = Workspace(root/'library'/self.book)
        self.ws.root.mkdir(parents=True)
        (self.ws.root/'paper.json').write_text(json.dumps({'meta':{'source_type':'web','title_en':'Example'},'blocks':[]}))
        (self.ws.root/'source.html').write_text('<p>Hello</p>')
        (self.ws.root/'reader.json').write_text(json.dumps({'notes':{'private':'test'}}))
        self.server = Companion(root/'identity',root/'library',root/'cache',port=0)
        self.addCleanup(self.temp.cleanup)
        self.addCleanup(self.server.close)
        self.server.share([self.book])
        self.code = parse_qs(urlsplit(self.server.pairing()).query)['code'][0]
        self.token = ''

    def req(self, route, value=None):
        conn=http.client.HTTPSConnection('127.0.0.1',self.server.http.server_port,context=ssl._create_unverified_context(),timeout=4)
        try:
            conn.connect()
            self.assertEqual(hashlib.sha256(conn.sock.getpeercert(binary_form=True)).hexdigest(), self.server.pin)
            conn.request('GET' if value is None else 'POST',route,body=None if value is None else json.dumps(value),headers={'Authorization':'Bearer '+self.token})
            r=conn.getresponse()
            body=r.read()
            return r.status, body if r.getheader('Content-Type')=='application/zip' else json.loads(body)
        finally:
            conn.close()

    def pair(self):
        status,result=self.req('/pair',{'code':self.code})
        self.assertEqual(status,200)
        self.token=result['token']

    def test_pair_and_share(self):
        self.assertEqual(self.req('/library')[0],403)
        self.assertEqual(self.req('/pair',{'code':'wrong'})[0],403)
        self.pair()
        self.assertEqual(self.req('/pair',{'code':self.code})[0],403)
        book, = self.req('/library')[1]['books']
        self.assertEqual(book['id'],self.book)
        self.assertEqual(book['title'],'Example')
        self.assertRegex(book['revision'],r'^[a-f0-9]{64}$')
        before=book['revision']
        (self.ws.root/'source.html').write_text('<p>Updated</p>')
        self.assertNotEqual(before,self.req('/library')[1]['books'][0]['revision'])
        data=self.req('/books/'+self.book+'/bundle')[1]
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            self.assertEqual(set(z.namelist()),{'paper.json','layout.json','source.html','progress.json'})
        self.server.share([])
        self.assertEqual(self.req('/books/'+self.book+'/progress')[0],404)

    def test_bidirectional_annotations_and_retry(self):
        self.pair()
        path='/books/'+self.book+'/annotations'
        patch={'anchor':'p1','key':'p1','quote':'Example','kind':'note','body':'平板批注','color':'blue','deleted':False}
        create={'id':'my-note','base':'','patch':patch}
        def send(change):
            code,out=self.req(path,{'changes':[change]})
            self.assertEqual(code,200)
            return out
        saved=send(create)
        self.assertEqual(saved['conflicts'],[])
        self.assertEqual(send(create)['conflicts'],[])
        base=saved['notes'][0]['version']
        reader=self.ws.load('reader')
        reader['notes']['my-note'].update(body='电脑修改',media_refs=['preserve'])
        self.ws.reader_path.write_text(json.dumps(reader),encoding='utf8')
        edit={'id':'my-note','base':base,'patch':{'body':'离线修改'}}
        self.assertEqual(send(edit)['conflicts'],['my-note'])
        edit['base']=self.req(path)[1]['notes'][0]['version']
        current=send(edit)['notes'][0]
        self.assertEqual(current['body'],'离线修改')
        self.assertEqual(self.ws.load('reader')['notes']['my-note']['media_refs'],['preserve'])
        delete={'id':'my-note','base':current['version'],'patch':{'deleted':True}}
        self.assertTrue(send(delete)['notes'][0]['deleted'])
        self.server.share([])
        self.assertEqual(self.req(path)[0],404)

    def test_paper_note_and_concurrent_edit(self):
        self.pair()
        path='/books/'+self.book+'/annotations'
        op={'id':'@paper','base':'','patch':{'body':'来自平板'}}
        out=self.req(path,{'changes':[op]})[1]
        self.assertEqual(self.ws.load('reader')['paper_note']['body'],'来自平板')
        self.assertEqual(out['notes'][0]['id'],'@paper')
        op['patch']={'body':'旧版本修改'}
        self.assertEqual(self.req(path,{'changes':[op]})[1]['conflicts'],['@paper'])
        op['base']=out['notes'][0]['version'];op['patch']={'deleted':True}
        self.assertTrue(self.req(path,{'changes':[op]})[1]['notes'][0]['deleted'])

    def test_competing_positions_and_idempotent_retry(self):
        self.pair()
        path='/books/'+self.book+'/progress'
        base=self.req(path)[1]['version']
        def update(n):
            return self.req(path,{'version':base,'position':{'block':f'p{n}','off':0.4,'ratio':0.5}})
        with ThreadPoolExecutor(2) as pool:
            results=list(pool.map(update,[1,2]))
        self.assertEqual(sorted(x[0] for x in results),[200,409])
        winner=next(data for code,data in results if code==200)
        self.assertEqual(current(self.ws),winner)
        self.assertEqual(self.req(path,{'version':base,'position':winner['position']})[0],200)
        self.assertEqual(self.ws.load('reader')['notes'],{'private':'test'})

if __name__=='__main__':
    unittest.main()

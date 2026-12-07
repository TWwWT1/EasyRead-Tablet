"""在触屏尺寸的 Chromium 中回放 APK 的阅读资源，只使用本地文献。"""
import argparse
import json
import mimetypes
import tempfile
import zipfile
from pathlib import Path
from urllib.parse import urlsplit, unquote
from playwright.sync_api import sync_playwright
from .companion import Workspace, write_bundle

HOME = 'https://reader.easyread.invalid'
repo = Path(__file__).resolve().parents[1]

def run(browser, apk, args, name, book):
    with tempfile.TemporaryDirectory() as tmp:
        directory = Path(tmp)
        with tempfile.TemporaryFile() as stream:
            write_bundle(stream, Workspace(args.library/book), args.cache)
            with zipfile.ZipFile(stream) as z:
                z.extractall(directory)
        paper = json.loads((directory/'paper.json').read_bytes())
        arc = directory/'archive/index.json'
        manifest = json.loads(arc.read_bytes()) if arc.exists() else {}
        start = manifest.get('source') or (HOME+'/book/source.html' if (directory/'source.html').exists() else HOME+'/tablet/read.html')
        context = browser.new_context(viewport={'width':1100,'height':720},has_touch=True, service_workers='block')
        page = context.new_page()
        errors=[]
        page.on('pageerror',lambda error: errors.append(str(error)))
        def route(req):
            url=req.request.url.split('#')[0]
            path=unquote(urlsplit(url).path)
            try:
                mime=mimetypes.guess_type(path)[0] or 'application/octet-stream'
                if url.startswith(HOME+'/book/'):
                    data=(directory/path[6:]).read_bytes()
                elif url.startswith(HOME+'/'):
                    data=apk.read('assets'+path)
                else:
                    item=manifest['files'][url]
                    for _ in range(6):
                        if 'redirect' not in item:break
                        item=manifest['files'][item['redirect']]
                    data=(directory/'archive'/item['blob']).read_bytes()
                    mime=item.get('headers',{}).get('content-type',mime)
                if path.endswith(('.js','.mjs')):mime='text/javascript'
                if path.endswith('.wasm'):mime='application/wasm'
                req.fulfill(body=data,content_type=mime,headers={'Access-Control-Allow-Origin':'*'})
            except (KeyError,OSError):req.fulfill(status=404,body='')
        context.route('**/*',route)
        try:
            page.goto(start,wait_until='domcontentloaded',timeout=45000)
            cfg={'blocks':paper['blocks'],'labels':paper.get('web_visible',{}).get('zh',{}),'mode':'translation'}
            page.evaluate(apk.read('assets/tablet/article.js').decode(),cfg)
            if name=='PDF':
                field=page.locator('input[name="available-date"]')
                field.wait_for(timeout=20000)
                translations=page.locator('.pdf-page-translation')
                assert translations.count()>0 and any('请' in text for text in translations.all_text_contents())
                for value,expect in [('02/31/2025',''),('02/28/2025','02/28/2025')]:
                    field.focus();field.fill(value);page.locator('input[name="first-name"]').click()
                    page.wait_for_function("v=>document.querySelector('input[name=available-date]').value===v",arg=expect,timeout=4500)
                page.evaluate("easyreadTablet.language('original')")
                translations.first.wait_for(state='hidden')
                page.set_viewport_size({'width':720,'height':1100})
                page.evaluate("easyreadTablet.language('both')")
                page.wait_for_function("document.querySelector('[data-pdf-side=en]') && document.querySelector('[data-pdf-side=zh]')")
                assert field.input_value()=='02/28/2025'
                return {'译文区域':translations.count(),'无效日期回退':True,'切换方向及双语后日期':field.input_value()}
            page.wait_for_function("document.querySelector('[data-er-block]')",timeout=20000)
            row=page.evaluate("""()=>{for(const p of document.querySelectorAll('[data-er-block]')){if(/[\\u3400-\\u9fff]/.test(p.innerText)&&p.innerText.length>3&&p.innerText.length<180){const r=new Range();r.selectNodeContents(p);getSelection().removeAllRanges();getSelection().addRange(r);return easyreadTablet.selected()}}}""")
            assert row and row['quote']
            page.evaluate("m=>easyreadTablet.mark(m)",row)
            assert page.evaluate("CSS.highlights.get('easyread-tablet-mark').size")>=1
            page.evaluate("easyreadTablet.language('original')")
            page.evaluate("easyreadTablet.language('both')")
            if name=='Playbook':
                assert manifest
                control=page.locator('#a')
                control.wait_for(timeout=20000)
                before=control.input_value()
                page.evaluate("getSelection().removeAllRanges()")
                graph=page.locator('#graph svg').first
                markup=graph.inner_html()
                box=control.evaluate("""e=>{e.scrollIntoView({block:'center',behavior:'instant'});const b=e.getBoundingClientRect();if(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)!==e)throw Error('滑块被遮挡');return b.toJSON()}""")
                device=context.new_cdp_session(page)
                page.evaluate("""()=>{window.touchTrace=[];for(const t of ['touchstart','touchend','input'])addEventListener(t,e=>touchTrace.push([t,e.target.id,e.target.tagName]),true)}""")
                for event,fraction in [('touchStart',.22),('touchMove',.4),('touchMove',.55),('touchMove',.72),('touchEnd',.72)]:
                    points=[] if event=='touchEnd' else [{'x':box['x']+box['width']*fraction,'y':box['y']+box['height']/2}]
                    device.send('Input.dispatchTouchEvent',{'type':event,'touchPoints':points})
                    page.wait_for_timeout(45)
                if before==control.input_value():
                    print('触控诊断',page.evaluate("""()=>({events:touchTrace,box:document.querySelector('#a').getBoundingClientRect().toJSON(),viewport:visualViewport.scale,slider:document.querySelector('#a').value,width:innerWidth})"""),box,flush=True)
                page.wait_for_function("v=>document.querySelector('#a_input').value!==v",arg=before,timeout=3500)
                after=control.input_value()
                assert before!=after and markup!=graph.inner_html(),(before,after)
                assert page.locator('#a_input').input_value()==after
            page.mouse.move(400,400);page.mouse.wheel(0,860);page.wait_for_timeout(350)
            pos=page.evaluate("easyreadTablet.position()")
            assert pos and pos['ratio']>0,pos
            return {'选区':row['quote'][:30],'高亮':True,'进度':pos,'滑块':after if name=='Playbook' else None,'本地资源条目':len(manifest.get('files',{}))}
        except Exception:
            print('页面诊断',name,errors[:4],page.locator('body').inner_text()[:190],flush=True)
            raise
        finally:context.close()

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--library',type=Path,required=True)
    parser.add_argument('--cache',type=Path,required=True)
    parser.add_argument('--chrome',required=True)
    parser.add_argument('--only',choices=['普通网页','Playbook','PDF'])
    a=parser.parse_args()
    with sync_playwright() as p, zipfile.ZipFile(repo/'android/build/EasyRead-Tablet.apk') as apk:
        browser=p.chromium.launch(executable_path=a.chrome)
        for name,book in [('普通网页','ab468837d42f'),('PDF','49efcdc31e72'),('Playbook','81df8ede55f0')]:
            if not a.only or a.only==name:print(name,json.dumps(run(browser,apk,a,name,book),ensure_ascii=False),flush=True)
        browser.close()

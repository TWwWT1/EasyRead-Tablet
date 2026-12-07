(async()=>{
  const get=async name=>{const r=await fetch('/book/'+name);if(!r.ok)throw Error(name);return r.json()};
  const paper=await get('paper.json'), layout=await get('layout.json');
  const blocks=paper.blocks||[], root=document.querySelector('main');
  if(paper.meta.source_type==='web'){
    const html=await (await fetch('/book/source.html')).text();
    const source=new DOMParser().parseFromString(html,'text/html');
    for(const bad of source.querySelectorAll('script,iframe,object,embed,form,base,link,meta,style'))bad.remove();
    // 静态正文只采用已清理的节点。离线互动原页由独立页面加载。
    for(const el of source.querySelectorAll('*')){
      for(const a of [...el.attributes])if(a.name.startsWith('on')||a.name==='srcdoc')el.removeAttribute(a.name);
    }
    root.replaceChildren(...source.body.childNodes);
    for(const b of blocks)if(b.type==='figure'&&/^figures\/[\w.-]+$/.test(b.src||'')){
      const host=document.getElementById(b.id)||document.querySelector('[data-easyread-id="'+CSS.escape(b.id)+'"]');
      const img=host?.matches('img')?host:host?.querySelector('img');if(img)img.src='/book/'+b.src;
    }
    return;
  }
  document.body.classList.add('pdf');
  let mode='original';
  const byId=Object.fromEntries(blocks.map(b=>[b.id,b]));
  const PR=window.PR={state:{paper,layout},blockById:byId,store:{mode:'tablet'},blockKeys:b=>[b.id],isEnKey:()=>false,
    textFor:id=>byId[id]?.zh||byId[id]?.items?.map(i=>i.zh).filter(Boolean).join(' ')||'',
    originalFirst:()=>window.tabletOriginalFirst!==false,readingView:()=>mode,pdfUrl:()=>'/book/source.pdf',esc:s=>s,toast:msg=>{const hint=document.createElement('div');hint.className='pdf-format';hint.setAttribute('role','alert');hint.textContent=msg;root.prepend(hint);setTimeout(()=>hint.remove(),6000)},
    emit:()=>{},on:()=>{},t:s=>s,showInlinePdfPage:n=>document.getElementById('orig-'+n)?.scrollIntoView(),openPage:n=>document.getElementById('orig-'+n)?.scrollIntoView()};
  PR.esc=s=>{const node=document.createElement('span');node.textContent=String(s??'');return node.innerHTML.replace(/"/g,'&quot;').replace(/'/g,'&#39;')};
  await new Promise((ok,no)=>{const s=document.createElement('script');s.src='/web/js/common/markup.js';s.onload=ok;s.onerror=no;document.head.append(s)});
  for(const file of ['pdf-regions.js','pdf-original.js'])await new Promise((ok,no)=>{const s=document.createElement('script');s.src='/web/js/reader/'+file;s.onload=ok;s.onerror=no;document.head.append(s)});
  const lib=await import('/web/vendor/pdfjs-6.5.438/pdf.min.mjs');lib.GlobalWorkerOptions.workerSrc='/web/vendor/pdfjs-6.5.438/pdf.worker.min.mjs';
  // 表单层和原页绘制共用同一个 PDF 实例，翻页不会丢弃控件状态。
  const pdf=await (PR.tabletPdfDocument=lib.getDocument({url:'/book/source.pdf',isEvalSupported:false}).promise);
  const pageState=new WeakMap();
  function release(host){
    const canvas=host.querySelector(':scope > canvas');
    if(canvas){canvas.width=0;canvas.height=0;canvas.remove()}
  }
  const observer=new IntersectionObserver(entries=>{
    for(const {target:host,isIntersecting} of entries){
      const state=pageState.get(host)||{busy:false,visible:false};
      pageState.set(host,state);state.visible=isIntersecting;
      if(state.busy)continue;
      if(!isIntersecting){release(host);continue}
      if(host.querySelector(':scope > canvas'))continue;
      state.busy=true;
      draw(host).catch(err=>{release(host);PR.toast('第 '+host.dataset.pdfPage+' 页加载失败：'+err.message)})
        .finally(()=>{state.busy=false;if(!state.visible)release(host)});
    }
  },{rootMargin:'200px'});
  async function draw(host){
    const n=+host.dataset.pdfPage,pg=await pdf.getPage(n),v=pg.getViewport({scale:1});
    const info={n,w:v.width,h:v.height};host.style.aspectRatio=v.width+'/'+v.height;
    const c=document.createElement('canvas');host.prepend(c);
    const scale=Math.min(2,Math.max(.7,host.clientWidth/v.width*devicePixelRatio),Math.sqrt(2800000/(v.width*v.height)));
    const vp=pg.getViewport({scale});c.width=Math.ceil(vp.width);c.height=Math.ceil(vp.height);
    await pg.render({canvasContext:c.getContext('2d'),viewport:vp,annotationMode:lib.AnnotationMode.ENABLE_FORMS}).promise;
    // 移出屏幕后释放位图，保留表单和文本层，返回同一页时继续编辑。
    if(host.querySelector('.native-text'))return;
    const layer=document.createElement('div');layer.className='native-text';layer.style.width=v.width+'px';layer.style.height=v.height+'px';host.append(layer);
    const content=await pg.getTextContent();
    for(const item of content.items){if(!item.str)continue;const m=lib.Util.transform(v.transform,item.transform);
      const size=Math.hypot(m[2],m[3]);const span=document.createElement('span');span.textContent=item.str;
      Object.assign(span.style,{left:m[4]+'px',top:(m[5]-size*.84)+'px',fontSize:size+'px'});layer.append(span)}
    new ResizeObserver(()=>layer.style.transform='scale('+host.clientWidth/v.width+')').observe(host);
    PR.attachPdfOriginal(host,info);
  }
  const bar=document.createElement('nav');bar.className='pdf-bar';
  bar.innerHTML='<button type="button" aria-label="上一页">‹</button><span></span><button type="button" aria-label="下一页">›</button><button type="button" aria-label="缩小">−</button><output>100%</output><button type="button" aria-label="放大">＋</button><button type="button">适合宽度</button>';
  document.body.prepend(bar);
  let page=1,zoom=100;
  const pageText=bar.querySelector('span'),buttons=bar.querySelectorAll('button');
  function show(n){n=Math.max(1,Math.min(pdf.numPages,n));window.easyreadTablet?.manualNavigation();document.getElementById('orig-'+n)?.scrollIntoView()}
  buttons[0].onclick=()=>show(page-1);buttons[1].onclick=()=>show(page+1);
  const size=(k,save=true)=>{zoom=Math.max(50,Math.min(200,k));document.documentElement.style.setProperty('--pdf-width',zoom+'%');bar.querySelector('output').textContent=zoom+'%';if(save)localStorage.setItem('easyread-pdf-zoom',String(zoom))};
  buttons[2].onclick=()=>size(zoom-15);buttons[3].onclick=()=>size(zoom+15);buttons[4].onclick=()=>size(100);
  size(Number(localStorage.getItem('easyread-pdf-zoom'))||parseInt(document.documentElement.style.getPropertyValue('--pdf-width'))||100,false);
  function pageNumber(){page=Number(document.elementFromPoint(innerWidth/2,innerHeight*.3)?.closest('[data-pdf-page]')?.dataset.pdfPage||page);pageText.textContent='第 '+page+' / '+pdf.numPages+' 页'}
  addEventListener('scroll',pageNumber,{passive:true});pageNumber();window.tabletPdfZoom=()=>size(Number(localStorage.getItem('easyread-pdf-zoom'))||100,false);
  window.tabletPdfMode=m=>{mode=m;PR.refreshPdfLanguage()};
  window.tabletPdfMode(window.tabletReadingMode||'original');
  for(let n=1;n<=pdf.numPages;n++){const h=document.createElement('section');h.className='orig-page';h.id='orig-'+n;h.dataset.pdfPage=n;h.dataset.erBlock=h.id;
    const page=paper.meta.pages?.find(p=>p.n===n);h.style.aspectRatio=page?.w&&page?.h?page.w+'/'+page.h:'0.71';root.append(h);observer.observe(h)}
})().catch(e=>document.querySelector('main').append('文献加载失败：'+e.message));

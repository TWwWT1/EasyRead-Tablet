(config=>{
  if(window.easyreadTablet)return;
  const text=s=>(s||'').trim().replace(/\s+/g,' '), rows=new Map(), byRun=new Map(), byBlock=new Map();
  const source=new WeakMap(), rendered=new WeakMap(), tracked=new Set(), work=[], anchors=new Map(), marks=new Map();
  function saved(p){return p&&(p.block||Number.isFinite(p.ratio))?p:null}
  let mode=config.mode||'translation',timer=0,scrolled=false,touched=false,restore=saved(config.position),attempts=0;
  let scrollUntil=0;
  window.tabletReadingMode=mode;
  for(const b of config.blocks||[]){byBlock.set(b.id,b);for(const r of b.web_runs||[]){const row={...r,block:b.id};byRun.set(r.id,row);if(!rows.has(text(r.en)))rows.set(text(r.en),row)}}
  for(const [en,zh] of Object.entries(config.labels||{}))if(!rows.has(text(en)))rows.set(text(en),{en,zh});
  if(location.origin==='https://reader.easyread.invalid'&&location.pathname==='/book/source.html'){
    const images=[...document.images].filter(img=>{
      if(+img.getAttribute('width')>0 && +img.getAttribute('width')<=150)return false;
      for(let p=img;p;p=p.parentElement)if(p.hidden||p.getAttribute('aria-hidden')==='true'||/display\s*:\s*none|visibility\s*:\s*hidden/i.test(p.getAttribute('style')||''))return false;
      return true;
    });
    (config.blocks||[]).filter(b=>b.type==='figure').forEach((b,i)=>{
      if(images[i]&&/^figures\/[a-zA-Z0-9_.-]+$/.test(b.src||'')){images[i].removeAttribute('srcset');images[i].src='/book/'+b.src}
    });
  }
  const flow=location.origin==='https://reader.easyread.invalid'&&location.pathname==='/tablet/flow.html';
  const pdf=location.origin==='https://reader.easyread.invalid'&&location.pathname==='/tablet/read.html';
  const settings=config.appearance||{};
  const history=[],lookup=id=>anchors.get(id)||document.getElementById('b-'+id)||document.getElementById(id);
  const skip='script,style,textarea,input,select,[contenteditable=true],[data-pdf-page],.katex,.MathJax';
  const liveRanges=new Map();
  let lastSelection=null;
  function content(n,row){
    const src=source.get(n), newText=!row.zh||mode==='original'?src:mode==='both'&&text(src)!==text(row.zh)?(settings.order==='zh'?row.zh+' / '+src:src+' / '+row.zh):row.zh;
    rendered.set(n,newText);
    if(n.data!==newText)n.data=newText;
  }
  function visit(n){
    if(flow||pdf)return;
    const el=n.parentElement;if(!el||el.closest(skip))return;
    const orig=source.get(n)??n.data;
    const row=byRun.get(el.closest('[data-easyread-run]')?.dataset.easyreadRun)||rows.get(text(orig));
    if(!row)return;
    if(row.block){
      const block=el.closest('p,h1,h2,h3,h4,li,figcaption,td,blockquote')||el;
      if(!block.dataset.erBlock)block.dataset.erBlock=row.block;
      if(!anchors.has(row.block))anchors.set(row.block,block);
    }
    source.set(n,orig);tracked.add(n);content(n,row);
  }
  function slice(){
    timer=0;const stop=performance.now()+5;
    while(work.length&&performance.now()<stop){const w=work[0],n=w.nextNode();if(n)visit(n);else work.shift()}
    if(work.length)timer=setTimeout(slice,12);
    else {applyMarks();tryRestore()}
  }
  function scan(el){
    if(flow||pdf){if(!timer)timer=setTimeout(()=>{timer=0;applyMarks();tryRestore()},120);return}
    if(el.nodeType===3){visit(el);return}
    if(el.nodeType!==1||el.matches(skip))return;
    work.push(document.createTreeWalker(el,NodeFilter.SHOW_TEXT));
    if(!timer)timer=setTimeout(slice,0);
  }
  function atLine(){
    for(let x of [.5,.3,.65]){
      let el=document.elementFromPoint(innerWidth*x,innerHeight*.3);
      let row=el?.closest('[data-er-block],[data-pdf-page]');
      if(!row && el)row=el.querySelector?.('[data-er-block]');
      if(row){const region=pdf&&el?.closest('[data-block-id]');if(region){const r=region.getBoundingClientRect();return {block:region.dataset.blockId,page:Number(row.dataset.pdfPage),off:Math.max(0,Math.min(1,(innerHeight*.3-r.top)/Math.max(1,r.height))),ratio:Math.max(0,Math.min(1,scrollY/Math.max(1,document.documentElement.scrollHeight-innerHeight)))}}const r=row.getBoundingClientRect();return {page:Number(row.dataset.pdfPage||byBlock.get(row.dataset.erBlock)?.page||1),block:row.dataset.erBlock||'orig-'+row.dataset.pdfPage,off:Math.max(0,Math.min(1,(innerHeight*.3-r.top)/Math.max(1,r.height))),ratio:Math.max(0,Math.min(1,scrollY/Math.max(1,document.documentElement.scrollHeight-innerHeight)))}}
    }
    return {block:'head',off:0,ratio:Math.max(0,Math.min(1,scrollY/Math.max(1,document.documentElement.scrollHeight-innerHeight)))};
  }
  function tryRestore(){
    if(!restore||touched)return;
    const id=restore.block||'head';
    let el=id==='head'&&restore.ratio>0?null:lookup(id);
    const page=Number(restore.page||byBlock.get(id)?.page||(/^orig-(\d+)$/.exec(id)||[])[1]||1);
    if(!el&&pdf)el=document.querySelector('[data-block-id="'+CSS.escape(id)+'"]')||lookup('orig-'+page);
    if(!el&&flow&&id.startsWith('orig-'))el=lookup((config.blocks||[]).find(b=>b.page===page)?.id);
    if(el){const r=el.getBoundingClientRect();if(r.height===0)return;scrollTo(0,scrollY+r.top+r.height*(restore.off||0)-innerHeight*.3);restore=null}
    else if(++attempts>14){scrollTo(0,(restore.ratio||0)*Math.max(0,document.documentElement.scrollHeight-innerHeight));restore=null}
  }
  function selected(){
    const sel=getSelection();if(!sel?.rangeCount||sel.isCollapsed)return null;
    const range=sel.getRangeAt(0), node=range.startContainer;
    if(document.activeElement?.matches('input,textarea,[contenteditable=true]'))return null;
    const el=(node.nodeType===1?node:node.parentElement)?.closest('[data-er-block],[data-pdf-page]');
    const rect=range.getBoundingClientRect(),element=node.nodeType===1?node:node.parentElement;
    let block=el?.dataset.erBlock||el?.id||atLine().block;
    const region=element?.closest('[data-block-id]')?.dataset.blockId;
    const row=byBlock.get(region)||byRun.get(element?.closest('[data-easyread-run]')?.dataset.easyreadRun)||rows.get(text(source.get(node)||node.textContent))||byBlock.get(block);
    if(region&&byBlock.has(region))block=region;
    const owner=element?.closest('.zh,.en'),key=owner?.dataset.key||owner?.previousElementSibling?.dataset.key||block;
    const data={key,side:owner?.matches('.en,.en-main')?'en':mode==='original'?'en':'zh',quote:sel.toString().slice(0,4000),block,original:(row?.en||'').slice(0,8000),translation:(row?.zh||'').slice(0,8000),
      x:(rect.left+rect.width/2)/innerWidth,top:rect.top/innerHeight,bottom:rect.bottom/innerHeight};
    if(owner&&owner.contains(range.endContainer)){
      const before=range.cloneRange();before.selectNodeContents(owner);before.setEnd(range.startContainer,range.startOffset);
      data.start=before.toString().length;data.prefix=owner.textContent.slice(Math.max(0,data.start-32),data.start);
      data.suffix=owner.textContent.slice(data.start+data.quote.length,data.start+data.quote.length+32);
    }
    lastSelection={...data,range:range.cloneRange()};
    return data;
  }
  function applyMarks(){
    if(!globalThis.CSS?.highlights)return;
    const groups=new Map();
    for(const mark of marks.values()){
      const color=['yellow','green','blue','pink'].includes(mark.color)?mark.color:'yellow';
      const group=(mark.style==='underline'?'ul':'hl')+'-'+color;
      if(!groups.has(group))groups.set(group,[]);
      const values=groups.get(group);
      const key=mark.block+'|'+mark.quote, live=liveRanges.get(key);
      if(!flow&&live?.startContainer.isConnected && live.toString()===mark.quote){values.push(live);continue}
      if(mark.unmarked||!mark.quote)continue;
      const host=lookup(mark.block)||(pdf&&document.querySelector('[data-block-id="'+CSS.escape(mark.block)+'"]'));
      const keyed=host?.querySelector('.zh[data-key="'+CSS.escape(mark.key||mark.block)+'"]');
      const root=(keyed&&mark.side==='en'?keyed.parentElement.querySelector('.en')||keyed:keyed)||host||document.body;
      if(!root)continue;
      const w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);let acc='', nodes=[];
      while(w.nextNode()){const n=w.currentNode;if(!n.parentElement||n.parentElement.closest('script,style,[hidden]'))continue;nodes.push([n,acc.length]);acc+=n.data;if(acc.length>300000)break}
      let i=Number.isInteger(mark.start)&&acc.startsWith(mark.quote,mark.start)?mark.start:acc.indexOf(mark.quote),end=i+mark.quote.length;
      if(i<0){
        const packed=acc.replace(/\s+/gu,''),needle=mark.quote.replace(/\s+/gu,'');
        const match=packed.indexOf(needle);if(match<0||!needle)continue;
        let count=0;for(let j=0;j<acc.length;j++){if(/\s/u.test(acc[j]))continue;if(count===match)i=j;if(++count===match+needle.length){end=j+1;break}}
      }
      const s=nodes.find(([n,k])=>k+n.length>i),e=nodes.find(([n,k])=>k+n.length>=end);
      if(s&&e){const r=new Range();r.setStart(s[0],i-s[1]);r.setEnd(e[0],end-e[1]);values.push(r);liveRanges.set(key,r);
        const peer=root.parentElement?.classList.contains('language-pair')?[...root.parentElement.children].find(c=>c!==root):null;
        if(peer){
          const hits=[...root.querySelectorAll('.snt')].filter(n=>r.intersectsNode(n)).map(n=>n.dataset.s);
          for(const target of hits.length?[...peer.querySelectorAll('.snt')].filter(n=>hits.includes(n.dataset.s)):[peer]){
            const mirror=new Range();mirror.selectNodeContents(target);
            const g='ul-'+color;if(!groups.has(g))groups.set(g,[]);groups.get(g).push(mirror);
          }
        }}
    }
    for(const key of paint.keys()){
      const name='easyread-'+key;
      if(groups.has(key))CSS.highlights.set(name,new Highlight(...groups.get(key)));else CSS.highlights.delete(name);
    }
  }
  const paint=new Map();
  for(const [color,fill,line] of [['yellow','#ecc45c66','#d9a42a'],['green','#7eb57657','#5b9a52'],['blue','#6ea0d652','#4a82c3'],['pink','#e25c5c42','#d0473f']]){
    paint.set('hl-'+color,'background-color:'+fill);paint.set('ul-'+color,'text-decoration:underline solid '+line);
  }
  const css=document.createElement('style');
  css.textContent=Array.from(paint,([key,rule])=>'::highlight(easyread-'+key+'){'+rule+'}').join('');
  css.textContent+='::highlight(tablet-search){background:#e6b955;color:#211a11}';document.head.append(css);
  function remember(){history.push(atLine());if(history.length>40)history.shift()}
  addEventListener('click',ev=>{if(ev.target.closest?.('a[href^="#"]'))remember()},true);
  let query='', results=[], cursor=-1;
  function search(q,delta){
    if(q!==query||delta===0){
      query=q;results=[];cursor=-1;
      const needle=q.trim().toLocaleLowerCase();
      if(needle)for(const b of byBlock.values()){
        const entries=[b,...(Array.isArray(b.items)?b.items:[])];
        const fields=['en','zh','caption_en','caption_zh','image_en','image_zh','tex'];
        for(const item of entries)for(const k of fields){
          const str=item[k];if(typeof str!=='string')continue;
          const lower=str.toLocaleLowerCase();
          for(let i=lower.indexOf(needle);i>=0;i=lower.indexOf(needle,i+needle.length))
            results.push({id:b.id,page:b.page||1,side:k.endsWith('en')?'en':'zh',at:i,snippet:str.slice(Math.max(0,i-16),i+needle.length+28)});
        }
      }
      if(q)remember();
    }
    CSS.highlights?.delete('tablet-search');
    if(!results.length)return {count:0,index:0};
    cursor=(cursor+(delta<0?-1:1)+results.length)%results.length;
    const hit=results[cursor];this.restore({block:hit.id,page:hit.page});
    const host=lookup(hit.id)||lookup('orig-'+hit.page);
    if(host){
      const nodes=document.createTreeWalker(host,NodeFilter.SHOW_TEXT);
      let remaining=results.slice(0,cursor).filter(v=>v.id===hit.id&&v.side===hit.side).length;
      while(nodes.nextNode()){
        const n=nodes.currentNode;if(!n.parentElement?.getClientRects().length)continue;
        const str=n.data.toLocaleLowerCase(),needle=q.trim().toLocaleLowerCase();
        let found=false;
        for(let i=str.indexOf(needle);i>=0;i=str.indexOf(needle,i+needle.length)){
          if(remaining-->0)continue;const range=new Range();range.setStart(n,i);range.setEnd(n,i+needle.length);
          CSS.highlights?.set('tablet-search',new Highlight(range));n.parentElement.scrollIntoView({block:'center'});found=true;break;
        }
        if(found)break;
      }
    }
    return {count:results.length,index:cursor+1,snippet:hit.snippet};
  }
  const headings=()=>Array.from(document.querySelectorAll('h1,h2,h3,[data-pdf-page]')).filter(el=>el.getClientRects().length);
  function setMarks(items){marks.clear();for(const m of items){if(m.unmarked)continue;
    const parts=Array.isArray(m.parts)&&m.parts.length?m.parts:[m];parts.forEach((p,i)=>{const part={...m,...p,block:p.anchor||m.block};marks.set((m.id||m.block+'|'+m.quote)+':'+i,part)})}}
  setMarks(config.marks||[]);
  window.easyreadTablet={
    locationNow:atLine,search,manualNavigation(){remember();scrolled=true;touched=true;restore=null},
    remember,
    goBack(){if(!history.length)return false;this.restore(history.pop());return true},
    jump(p){remember();this.restore(p);scrolled=true},
    follow(p){if((atLine().page||1)!==Number(p.page||1))this.restore(p)},
    appearance(p){Object.assign(settings,p);document.body.dataset.order=settings.order||'en';
      if(flow||pdf)document.documentElement.dataset.theme=settings.dark?'dark':'light';
      else{
        let dark=document.getElementById('easyread-tablet-night');
        if(!dark){dark=document.createElement('style');dark.id='easyread-tablet-night';document.head.append(dark)}
        dark.textContent=settings.dark?'html{filter:invert(.9) hue-rotate(180deg);background:white}img,video,canvas,svg{filter:invert(1) hue-rotate(180deg)}':'';
      }
      if(flow){
        document.body.classList.toggle('font-sans',settings.font==='sans');
        const style=document.documentElement.style;
        style.setProperty('--fs',(settings.size||21)+'px');style.setProperty('--lh',String(settings.line||1.9));
        style.setProperty('--measure',(settings.width||35)+'em');
      }
      if(pdf){window.tabletOriginalFirst=settings.order!=='zh';this.pageZoom(settings.zoom);window.tabletPdfMode?.(mode);
        window.tabletPdfFollow=settings.follow!==false;}
      if(!flow&&!pdf&&mode==='both')for(const n of tracked)if(n.isConnected)visit(n);
    },
    position(){if(!scrolled||document.hidden||innerHeight<=0)return null;scrolled=false;return atLine()},
    selected,
    replaceMarks(items){
      setMarks(items);
      for(const key of liveRanges.keys())if(!marks.has(key))liveRanges.delete(key);
      applyMarks();
    },
    pageZoom(percent){
      if(location.origin!=='https://reader.easyread.invalid'||location.pathname!=='/tablet/read.html'||![85,100,115,130,150].includes(percent))return;
      document.documentElement.style.setProperty('--pdf-width',percent+'%');window.tabletPdfZoom?.(percent);
    },
    contents(){return headings().slice(0,800).map(el=>el.dataset.pdfPage?'第 '+el.dataset.pdfPage+' 页':el.textContent.trim().slice(0,120))},
    goTo(index){remember();headings()[index]?.scrollIntoView({block:'start'});touched=true;scrolled=true},
    mark(m){const key=m.block+'|'+m.quote;marks.set(key,m);if(lastSelection?.block===m.block&&lastSelection.quote===m.quote)liveRanges.set(key,lastSelection.range);applyMarks()},
    language(m){mode=m;document.body.dataset.mode=m;document.body.classList.toggle('mode-bi',m==='both');window.tabletReadingMode=m;window.tabletPdfMode?.(m);for(const n of tracked){if(n.isConnected)visit(n);else tracked.delete(n)}applyMarks()},
    resumeIfIdle(p){if(!touched){restore=saved(p);attempts=0;tryRestore()}},
    restore(p){restore=saved(p);scrolled=false;scrollUntil=0;touched=false;attempts=0;tryRestore()}
  };
  for(const ev of ['pointerdown','touchstart','touchmove','wheel','keydown'])addEventListener(ev,e=>{
    if(!e.isTrusted)return;
    touched=true;restore=null;
    if(ev==='touchmove'||ev==='wheel'||(ev==='keydown'&&['ArrowUp','ArrowDown','PageUp','PageDown','Home','End',' '].includes(e.key)))
      scrollUntil=performance.now()+1600;
  },{passive:true,capture:true});
  // 键盘收起、旋转和恢复进度也会产生滚动事件，只有读者滚动时才覆盖已同步的位置。
  addEventListener('scroll',()=>{if(performance.now()<scrollUntil){scrolled=true;scrollUntil=performance.now()+350}},{passive:true});
  new MutationObserver(list=>{for(const m of list){
    if(m.type==='characterData'){
      const node=m.target;
      if(rendered.get(node)===node.data)continue;
      source.delete(node);rendered.delete(node);tracked.delete(node);scan(node);
    }else for(const n of m.addedNodes)scan(n);
  }})
    .observe(document.body,{childList:true,subtree:true,characterData:true});
  window.easyreadTablet.appearance(settings);
  document.body.dataset.mode=mode;
  document.addEventListener('tablet-flow-ready',()=>{applyMarks();tryRestore()});
  scan(document.body);let ticks=0;const settle=setInterval(()=>{tryRestore();if(++ticks>18)clearInterval(settle)},220);
})

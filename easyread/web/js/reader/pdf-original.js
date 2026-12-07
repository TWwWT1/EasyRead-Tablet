/* Original page images, translated text at PDF coordinates, and PDF form widgets. */
(function (PR) {
  "use strict";
  const states = new Map();
  let loading, checked = false, pending = false;
  async function openPdf() {
    const lib = await import("/web/vendor/pdfjs-6.5.438/pdf.min.mjs");
    lib.GlobalWorkerOptions.workerSrc = "/web/vendor/pdfjs-6.5.438/pdf.worker.min.mjs";
    const pdf = await (PR.tabletPdfDocument || lib.getDocument({url: PR.pdfUrl(1).split("#")[0], isEvalSupported: false}).promise);
    const fields=await pdf.getFieldObjects();
    const {formEvents}=await import("./pdf-forms.mjs");
    const context={lib,pdf,fields,eventBus:null};
    context.eventBus=await formEvents(pdf,fields,message=>PR.toast(PR.esc(message)),()=>{
      context.eventBus=null;
      for(const state of states.values())if(state.pdf===pdf){
        state.controls?.remove();state.controls=null;state.attached=false;
        if(state.visible)void activate(state);
      }
    }).catch(()=>null);
    return context;
  }
  const source = () => loading ||= openPdf().catch(error => { loading = null; throw error; });
  function go(state, number) {
    if (!Number.isInteger(number) || number < 1 || number > state.pdf.numPages) return;
    if (state.host.closest("#pageview")) PR.openPage(number);
    else {
      const target = document.getElementById("orig-" + number);
      if (target) target.scrollIntoView({block:"start"});
      else PR.showInlinePdfPage(number);
    }
  }
  function links(state) {
    return {
      getDestinationHash: () => "#orig-" + state.page.n,
      getAnchorUrl: () => "#orig-" + state.page.n,
      async goToDestination(dest) {
        const coords = typeof dest === "string" ? await state.pdf.getDestination(dest) : dest;
        if (Array.isArray(coords)) go(state, 1 + (Number.isInteger(coords[0]) ? coords[0] : await state.pdf.getPageIndex(coords[0])));
      },
      executeNamedAction(name) {
        const n = state.page.n;
        go(state, {FirstPage:1, LastPage:state.pdf.numPages, PrevPage:n-1, NextPage:n+1}[name]);
      },
      addLinkAttributes(link, url) {
        if (!/^(https?:|mailto:)/i.test(url)) return;
        link.href = url; link.target = "_blank"; link.rel = "noopener noreferrer";
      }
    };
  }

  const normalized = text => String(text || "").trim().replace(/\s+/g, " ").toLowerCase();
  function lineIndex(items, viewport, styles) {
    const lines = new Map();
    for (const item of items) {
      const key = normalized(item.str);
      if (!key) continue;
      if (lines.has(key)) { lines.set(key, null); continue; }
      const [, b, c, d, x, y] = item.transform;
      if (b || c || d <= 0 || viewport.rotation) continue;
      const metrics = styles[item.fontName] || {};
      const lo = y + (metrics.descent ?? -.22) * item.height;
      const hi = y + (metrics.ascent ?? .85) * item.height;
      const [left, top] = viewport.convertToViewportPoint(x, hi);
      const [right, bottom] = viewport.convertToViewportPoint(x + item.width, lo);
      lines.set(key, [left/viewport.width, top/viewport.height, right/viewport.width, bottom/viewport.height]);
    }
    return lines;
  }
  function textBoxes(state) {
    const rows = [];
    for (const block of PR.state.paper.blocks || []) {
      const loc = PR.state.layout?.[block.id];
      if (block.page !== state.page.n && !loc?.regions?.some(r=>r.page===state.page.n)) continue;
      if (!["para","heading","list","quote","footnote"].includes(block.type)) continue;
      const parts = PR.blockKeys(block).filter(k => !PR.isEnKey(k));
      const translated = parts.map(k => PR.textFor(k)).filter(Boolean).join(" ");
      const original = block.en || block.items?.map(item => item.en).join(" ") || "";
      if (!translated || !original || original === translated) continue;
      if (loc?.regions?.length > 1) {
        for (const part of PR.pdfRegionParts(original,translated,loc.regions,state.page.n)) rows.push({block,...part});
        continue;
      }
      let box = state.lines?.get(normalized(original));
      if (!box) {
        if (!loc || loc.page !== state.page.n) continue;
        box = loc.regions?.[0]?.box || loc.box;
      }
      if (box?.length === 4 && box.every(Number.isFinite) && box[2] > box[0] && box[3] > box[1]) rows.push({block, original, translated, box});
    }
    return rows;
  }
  function hideWidgetPlaceholders(span) {
    const walker=document.createTreeWalker(span,NodeFilter.SHOW_TEXT);
    const nodes=[];
    for(let n;(n=walker.nextNode());)if(/[☐□]/u.test(n.data))nodes.push(n);
    for(const node of nodes){
      const fragment=document.createDocumentFragment();
      for(const part of node.data.split(/(☐|□(?:[□ –-]*□)?)/u)){
        if(!part)continue;
        if(!/^[☐□]/u.test(part)){fragment.append(part);continue;}
        const token=document.createElement("span");token.hidden=true;token.textContent=part;fragment.append(token);
      }
      node.replaceWith(fragment);
    }
  }
  function paint(state) {
    const mode = PR.readingView();
    state.text.hidden = mode === "original";
    if (state.text.hidden || !state.visible) return;
    const rows = textBoxes(state);
    const signature = JSON.stringify([mode, PR.originalFirst(), !!state.widgets?.length, rows.map(r => [r.block.id,r.original,r.translated,r.box])]);
    if (signature === state.signature) return;
    state.signature = signature;
    const elements = [];
    const {w, h} = state.page;
    for (const {block, original, translated, enStart=0, zhStart=0, box:[x,y,right,bottom]} of rows) {
      const el = document.createElement("span");
      const width = (right-x)*w, height = (bottom-y)*h;
      el.className = "pdf-page-translation";
      el.dataset.blockId = block.id;
      el.style.cssText = "left:"+x*w+"px;top:"+y*h+"px;width:"+width+"px;height:"+height+"px";
      const value = mode !== "both" ? translated : (PR.originalFirst() ? [original,translated] : [translated,original]).join("\n");
      const sides = mode !== "both" ? ["zh"] : PR.originalFirst() ? ["en","zh"] : ["zh","en"];
      for (const side of sides) {
        if (el.firstChild) el.append("\n");
        const span = document.createElement("span"); span.dataset.pdfSide = side;
        span.dataset.pdfOffset = String(side === "en" ? enStart : zhStart);
        span.innerHTML = PR.md(side === "en" ? original : translated);
        if(/[☐□]/u.test(span.textContent) && state.widgets?.some(b=>b[2]>=x-.025 && b[0]<=right+.025 && b[3]>=y-.018 && b[1]<=bottom+.018))hideWidgetPlaceholders(span);
        el.append(span);
      }
      el.title = PR.plain(value);
      elements.push(el);
    }
    state.text.replaceChildren(...elements);
    PR.emit("pdf-text-ready");
    // Fit in PDF points once. Resizing/zooming scales text and fields together.
    const sizes=elements.map(el=>({el,lo:1,hi:Math.min(30,parseFloat(el.style.height)/1.12)}));
    for(let i=0;i<7;i++){
      for(const row of sizes)row.el.style.fontSize=(row.lo+row.hi)/2+"px";
      for(const row of sizes){
        const {el}=row, size=(row.lo+row.hi)/2;
        if(el.scrollHeight<=el.clientHeight+1 && el.scrollWidth<=el.clientWidth+1)row.lo=size;
        else row.hi=size;
      }
    }
    for(const {el,lo} of sizes)el.style.fontSize=lo+"px";
  }
  async function activate(state) {
    paint(state);
    if (state.attaching || state.attached) return;
    state.attaching = true;
    try {
      const {lib, pdf, fields, eventBus} = await source();
      const pg = await pdf.getPage(state.page.n);
      const viewport = pg.getViewport({scale:1});
      const [annots, content] = await Promise.all([pg.getAnnotations(), pg.getTextContent().catch(() => ({items:[], styles:{}}))]);
      if (!state.host.isConnected) return;
      state.pdf = pdf; state.lines = lineIndex(content.items, viewport, content.styles);
      state.widgets=annots.filter(a=>a.subtype==="Widget" && a.rect).map(a=>{
        const [x,y]=viewport.convertToViewportPoint(a.rect[0],a.rect[1]);
        const [xx,yy]=viewport.convertToViewportPoint(a.rect[2],a.rect[3]);
        return [Math.min(x,xx)/viewport.width,Math.min(y,yy)/viewport.height,Math.max(x,xx)/viewport.width,Math.max(y,yy)/viewport.height];
      });
      paint(state);
      const annotations = annots.filter(a => a.subtype === "Widget" || (a.subtype === "Link" && (a.dest || a.url || a.action)));
      if (annotations.length) {
        const controls = document.createElement("div");
        controls.className = "pdf-controls"; state.host.append(controls);
        const rotation = viewport.rotation;
        controls.dataset.rotation = rotation;
        const layer = new lib.AnnotationLayer({div:controls, page:pg, viewport:viewport.clone({dontFlip:true}),
          linkService:{...links(state),eventBus}, annotationStorage:pdf.annotationStorage});
        // Keep the document's text field and let its format/keystroke rules own the date string.
        const widgets=annotations.map(a=>eventBus && a.datetimeType ? {...a,datetimeType:null} : a);
        await layer.render({annotations:widgets, fieldObjects:fields, renderForms:true, enableScripting:!!eventBus, hasJSActions:!!eventBus, enableAnnotationEditing:false});
        controls.style.width = (rotation % 180 ? state.page.h : state.page.w)+"px";
        controls.style.height = (rotation % 180 ? state.page.w : state.page.h)+"px";
        state.controls = controls;
        scale(state);
      }
      state.attached = true;
    } catch (error) { console.warn("PDF original page", error.message); }
    finally { state.attaching = false; }
  }
  function scale(state) {
    const factor = state.host.clientWidth/state.page.w;
    state.text.style.transform = "scale("+factor+")";
    if (state.controls) {
      const angle = Number(state.controls.dataset.rotation);
      const offset = {90:"translateY(-100%)",180:"translate(-100%,-100%)",270:"translateX(-100%)"}[angle] || "";
      state.controls.style.transform = "scale("+factor+") rotate("+angle+"deg) "+offset;
    }
  }
  const resize = new ResizeObserver(entries => entries.forEach(({target}) => { const state=states.get(target); if (state) scale(state); }));
  const nearby = new IntersectionObserver(entries => entries.forEach(({target,isIntersecting}) => {
    const state=states.get(target);
    if (state) { state.visible=isIntersecting; if (isIntersecting) void activate(state); }
  }), {rootMargin:"240px"});
  PR.attachPdfOriginal = (host, page) => {
    if (states.has(host)) return;
    const text=document.createElement("div");
    text.className="pdf-original-text"; text.style.width=page.w+"px"; text.style.height=page.h+"px";
    host.append(text);
    host.dataset.pdfPage = page.n;
    states.set(host,{host,page,text}); resize.observe(host); nearby.observe(host);
  };
  PR.refreshPdfLanguage = () => {
    if (pending || !states.size) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      for (const state of states.values()) if (state.visible) paint(state);
    });
  };
  PR.pdfBlockAnchor = id => {
    if (!PR.pdfOriginalDocument) return null;
    const page = document.getElementById("orig-" + PR.blockById[id]?.page);
    return page?.querySelector('.pdf-original-text:not([hidden]) [data-block-id="' + CSS.escape(id) + '"]') || page;
  };
  let expanded;
  PR.showInlinePdfPage = (number, blockId, toggle = false) => {
    const page = PR.state.paper.meta?.pages?.find(p => p.n === number);
    if (!page || PR.store.mode !== "server") return false;
    const old = document.getElementById("orig-" + number);
    if (old) {
      if (toggle && old.classList.contains("inline-pdf-page")) { old.remove(); expanded = null; PR.emit("pdf-page-removed"); }
      else old.scrollIntoView({block:"start"});
      return true;
    }
    PR.finishPaperChunks?.();
    const block = PR.blockById[blockId] || PR.state.paper.blocks.find(b => b.page === number);
    const anchor = block && document.getElementById("b-" + block.id);
    if (!anchor) return false;
    const previous = document.querySelector(".inline-pdf-page");
    if (previous) { previous.remove(); PR.emit("pdf-page-removed"); }
    anchor.insertAdjacentHTML("afterend", PR.originalPageHtml(page));
    const node = anchor.nextElementSibling;
    node.classList.add("inline-pdf-page");
    PR.attachPdfText(node, node.querySelector("img"), number);
    expanded = {number, blockId:block.id};
    node.scrollIntoView({block:"start"});
    return true;
  };
  PR.on("remote", changed => { if (changed.includes("layout")) PR.refreshPdfLanguage(); });
  function prune() {
    for (const [host] of states) if (!host.isConnected) {
      states.delete(host); resize.unobserve(host); nearby.unobserve(host);
    }
  }
  PR.on("pdf-page-removed", prune);
  PR.on("rendered", async () => {
    prune();
    if (expanded && !PR.pdfOriginalDocument && !document.querySelector(".inline-pdf-page")) {
      const y = scrollY;
      PR.showInlinePdfPage(expanded.number, expanded.blockId);
      window.scrollTo({top:y, behavior:"instant"});
    }
    if (checked || PR.store.mode !== "server" || PR.state.paper?.meta?.source_type === "web") return;
    checked = true;
    try {
      const info = await PR.api("/api/p/"+PR.pid+"/pdf-forms");
      if (info.fillable) {
        await source();
        PR.pdfOriginalDocument = true;
        document.body.classList.add("pdf-native");
        PR.rerenderKeepingPlace();
      }
    } catch { /* Keep the normal reader when the source is unavailable. */ }
  });
})(window.PR);

/* Original pages retain the ordinary quote anchors and the original document's inputs. */
(function (PR) {
  "use strict";
  const selector = "[data-pdf-side], .pdf-text-content";
  const pageOf = el => Number(el.closest("[data-pdf-page]")?.dataset.pdfPage);
  const asElement = node => node?.nodeType === 1 ? node : node?.parentElement;
  const pageBlocks = page => (PR.state.paper.blocks || []).filter(b => b.page === page);
  const en = b => b?.en || b?.items?.map(it => it.en).join(" ") || "";
  const zh = b => b && PR.blockKeys(b).map(k => PR.textFor(k)).join(" ");
  const groups = new Map();
  let marks = [], pending = false;

  PR.readPdfSelection = () => {
    const sel = getSelection();
    if (!sel?.rangeCount || sel.isCollapsed || document.activeElement?.closest(".pdf-controls")) return null;
    const range = sel.getRangeAt(0), first = asElement(range.startContainer)?.closest(selector);
    if (!first) return null;
    const end = asElement(range.endContainer)?.closest(selector);
    if (!end) return null;
    const raw = first.matches(".pdf-text-content");
    const set = first === end ? [first] : [...document.querySelectorAll(raw ? ".pdf-text-content" : "[data-pdf-side]")].filter(el =>
      !el.closest("[hidden]") && first.closest("#pageview") === el.closest("#pageview") && el.dataset.pdfSide === first.dataset.pdfSide && range.intersectsNode(el));
    const parts = [];
    for (const el of set) {
      const page = pageOf(el), side = el.dataset.pdfSide || "en";
      const id = el.closest("[data-block-id]")?.dataset.blockId;
      const part = PR.selectionPart(el, range, id || "head", id || "pdf-page-"+page, side);
      if (!part) continue;
      part.start += Number(el.dataset.pdfOffset || 0);
      if (raw) {
        const blocks = pageBlocks(page), matches = blocks.filter(b => en(b).includes(part.quote));
        if (matches.length === 1 && en(matches[0]).indexOf(part.quote) === en(matches[0]).lastIndexOf(part.quote)) {
          part.anchor = part.key = matches[0].id;
          part.start = en(matches[0]).indexOf(part.quote);
        } else part.anchor = blocks[0]?.id || "head";
      }
      parts.push(part);
    }
    if (!parts.length || parts.length > 20) return null;
    return {...parts[0], ...(parts.length > 1 ? {parts,quote:parts.map(p=>p.quote).join("\n")} : {}),
      rect:range.getBoundingClientRect(), originalSurface:true, sourceText:en(PR.blockById[parts[0].anchor])};
  };

  PR.resolveOriginalHighlight = p => {
    if (!document.body.classList.contains("web-inline") && !document.querySelector("[data-pdf-page]")) return null;
    const b = PR.blockById[p.anchor], side=p.side || "zh";
    let text;
    if (p.key?.startsWith("live-")) text = PR.liveSelectionText?.(p.key,side);
    else if (p.key?.startsWith("pdf-page-")) {
      const layer = document.querySelector('[data-pdf-page="'+Number(p.key.slice(9))+'"] .pdf-text-content');
      text = layer && PR.fullText(layer);
    } else if (b?.web_runs) text = b.web_runs.map(r => side === "en" ? r.en : r.zh ?? r.en).join("");
    else if (b) text = side === "en" ? en(b) : zh(b);
    if (!text) return null;
    const start = findOffset(text,p);
    if (start < 0) return null;
    const group = (p.key || p.anchor) + "/" + side;
    if (!groups.has(group)) groups.set(group,document.createElement("span"));
    return {part:p,el:groups.get(group),text,start,end:start+p.quote.length};
  };
  function findOffset(text, part) {
    if (Number.isInteger(part.start) && text.slice(part.start,part.start+part.quote.length) === part.quote) return part.start;
    let best = -1, score = -1;
    for (let i=text.indexOf(part.quote);i>=0;i=text.indexOf(part.quote,i+1)) {
      let weight=0;
      if (part.prefix && text.slice(0,i).endsWith(part.prefix.slice(-12))) weight++;
      if (part.suffix && text.slice(i+part.quote.length).startsWith(part.suffix.slice(0,12))) weight++;
      if (weight>score) {best=i;score=weight;}
    }
    return best;
  }
  function index(root) {
    const w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT,{acceptNode:n=>n.parentElement.closest(".katex-mathml,.stale-tag,button,.num") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT});
    const nodes=[]; let text="";
    for(let n;(n=w.nextNode());) { nodes.push({node:n,at:text.length}); text+=n.data; }
    return {nodes,text};
  }
  function paint() {
    pending=false;
    if (!CSS.highlights) return;
    const rendered = new Map();
    marks=[];
    const notes=PR.myNotes().filter(n=>n.quote && !n.unmarked);
    if (notes.length) for (const el of document.querySelectorAll(selector)) {
      if (!el.closest("[data-pdf-page]") || el.closest("[hidden]")) continue;
      const raw=el.matches(".pdf-text-content"), pg=pageOf(el), block=el.closest("[data-block-id]")?.dataset.blockId;
      let idx;
      for (const note of notes) for (const p of note.parts?.length ? note.parts : [note]) {
        if (!p.quote || (p.side || "zh") !== (el.dataset.pdfSide || "en")) continue;
        if (raw ? p.key !== "pdf-page-"+pg && PR.blockById[p.anchor]?.page !== pg : p.anchor !== block) continue;
        idx ||= index(el);
        const offset=Number(el.dataset.pdfOffset || 0), local=p.start-offset;
        let start=findOffset(idx.text,{...p,start:local}), end=start+p.quote.length;
        if(start<0 && !raw && Number.isInteger(local)){
          // A mark created in continuous text can straddle the new column or page boundary.
          start=Math.max(0,local);end=Math.min(idx.text.length,local+p.quote.length);
          if(start>=end || idx.text.slice(start,end)!==p.quote.slice(start-local,end-local))continue;
        }else if(start<0)continue;
        const a=idx.nodes.find(t=>t.at+t.node.length>start), b=idx.nodes.find(t=>t.at+t.node.length>=end);
        if (!a || !b) continue;
        const range=document.createRange();range.setStart(a.node,start-a.at);range.setEnd(b.node,end-b.at);
        const name="er-pdf-"+(note.color || "yellow")+(note.style === "underline" ? "-u":"");
        if (!rendered.has(name)) rendered.set(name,new Highlight());
        rendered.get(name).add(range);marks.push({id:note.id,range});
      }
    }
    for (const c of ["yellow","green","blue","pink"]) for (const tail of ["","-u"]) {
      const name="er-pdf-"+c+tail;
      if (rendered.has(name)) CSS.highlights.set(name,rendered.get(name)); else CSS.highlights.delete(name);
    }
  }
  PR.revealPdfMark = note => {
    const match = marks.find(m => m.id === note.id && !m.range.startContainer.parentElement?.closest("[hidden]"));
    if (!match) return false;
    match.range.startContainer.parentElement.scrollIntoView({block:"center"});
    return true;
  };
  function schedule() {
    if (!pending && PR.state.paper?.meta?.source_type !== "web") {pending=true;requestAnimationFrame(paint);}
  }
  for (const ev of ["pdf-text-ready","original-marks","pdf-page-removed","rendered"]) PR.on(ev,schedule);
  document.addEventListener("click", event => {
    if (!marks.length || !event.target.closest?.("[data-pdf-page]") || event.target.closest(".pdf-controls") || !getSelection()?.isCollapsed) return;
    const hit=marks.find(m=>[...m.range.getClientRects()].some(r=>r.left<=event.clientX && r.right>=event.clientX && r.top<=event.clientY && r.bottom>=event.clientY));
    const note=hit && PR.myNotes().find(n=>n.id===hit.id);
    if (!note) return;
    event.stopPropagation();
    if (note.kind !== "highlight" && !PR.notesPanelOpen()) PR.toggleNotesPanel(true);
    PR.noteMarkClick(hit.range,note);
  },true);
})(window.PR);

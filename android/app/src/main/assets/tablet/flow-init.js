window.PR={
  state:{reader:{},job:{}}, store:{mode:'tablet'}, target:'zh',canAsk:()=>false,
  t:(s,values={})=>s.replace(/\{(\w+)\}/g,(m,k)=>values[k]??m),
  imageUrl:path=>/^(pages|figures)\/[\w.-]+$/.test(path)?'/book/'+path:'',
  updatePaperHtml:(el,html)=>{el.innerHTML=html}
};

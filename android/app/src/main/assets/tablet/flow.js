(async()=>{
  const response=await fetch('/book/paper.json');
  if(!response.ok)throw Error('未找到本地正文');
  PR.state.paper=await response.json();
  PR.renderPaper();
  for(const el of document.querySelectorAll('[data-id]'))el.dataset.erBlock=el.dataset.id;
  // 双语使用桌面版生成的同一对段落，保留选区、句子编号和引用锚点。
  const heads=document.querySelectorAll('.en-title');
  for(const en of heads){const zh=en.parentElement;const title=zh.cloneNode(false);
    title.removeAttribute('data-key');title.className='en heading-en';title.append(en);zh.after(title)}
  for(const en of document.querySelectorAll('.en')){
    const zh=en.previousElementSibling;if(!zh?.classList.contains('zh'))continue;
    const pair=document.createElement('div');pair.className='language-pair';zh.before(pair);pair.append(zh,en);
  }
  document.dispatchEvent(new Event('tablet-flow-ready'));
})().catch(e=>{document.getElementById('paper').textContent='正文加载失败：'+e.message});

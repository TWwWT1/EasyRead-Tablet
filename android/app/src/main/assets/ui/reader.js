drawIcons();
window.render=m=>{
  document.querySelector('.bar-title').textContent=m.title||'';
  document.documentElement.dataset.theme=m.dark?'dark':'light';
  const views=document.querySelectorAll('.layouts button');
  document.body.classList.toggle('pdf-book',!!m.pdf);
  views[0].textContent=m.pdf?(m.compare?'收起 PDF':'PDF 原页'):'网页排版';
  views[0].dataset.value=m.pdf&&!m.flow?'flow':'original';
  if(m.pdf&&!m.flow&&!m.compare)views[0].textContent='返回正文';
  for(const [i,button] of views.entries()){const on=i===Number(!!m.flow);button.classList.toggle('on',on);button.setAttribute('aria-pressed',String(on));}
  document.querySelector('.compact-layout').textContent=(m.flow?'EasyRead':m.pdf?'PDF 原页':'网页排版')+' ⇄';
  const follow=document.querySelector('.follow');follow.hidden=!m.compare;follow.textContent=(m.follow?'☑ ':'☐ ')+'跟随';
  document.querySelector('[data-action=dock]').setAttribute('aria-expanded',String(!!m.drawer));
  for(const b of document.querySelectorAll('.languages button')){
    const on=b.dataset.value===m.lang;b.classList.toggle('on',on);b.setAttribute('aria-pressed',String(on));
  }
};

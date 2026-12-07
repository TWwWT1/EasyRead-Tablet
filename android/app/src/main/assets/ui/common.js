"use strict";
window.PR={t:s=>s};
function action(cmd,value=''){location.href='easyread-ui://action?'+new URLSearchParams({cmd,value})}
function drawIcons(){
  document.querySelectorAll('[data-icon]').forEach(el=>el.innerHTML=PR.icon(el.dataset.icon));
}
document.addEventListener('click',event=>{
  const b=event.target.closest('button[data-action]');
  if(b)action(b.dataset.action,b.dataset.value||'');
});

drawIcons();window.render=m=>{
  const has=!!m.question;
  document.querySelector('.ch-empty').hidden=has;
  document.querySelectorAll('.cm').forEach(el=>el.hidden=!has);
  document.querySelector('.bubble').textContent=m.question||'';
  document.querySelector('.cm.ai .body').innerHTML=PR.mdBlocks(m.answer||(has?'等待 Termux 返回…':''));
};

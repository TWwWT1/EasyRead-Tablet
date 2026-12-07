"use strict";
const $=s=>document.querySelector(s), esc=PR.esc;
let books=[],selected='',filter='全部',loaded=false;
const filters=['全部','网页','PDF'];
function title(b){return b.zh||b.title}
function nav(open){
  document.body.classList.toggle('nav-open',open);
  $('.shade').hidden=!open;$('#navToggle').setAttribute('aria-expanded',String(open));
}
function chooseFilter(value){filter=value;selected='';nav(false);paint()}
function showDetails(id){selected=id;nav(false);paint();$('.detail').scrollTop=0}
function thumb(b){return '<span class="thumb blank">'+PR.icon(b.kind==='PDF'?'pdf':'page')+'</span>'}
function paint(){
  const query=$('#query').value.toLocaleLowerCase().trim();
  $('.side').innerHTML='<h3>分类</h3>'+filters.map((f,i)=>'<button data-filter="'+f+'" class="'+(f===filter?'on':'')+'">'+PR.icon(['book','page','pdf'][i])+'<span>'+f+'</span><span class="n">'+books.filter(b=>i===0||b.kind===f).length+'</span></button>').join('');
  const recent=books.filter(b=>b.opened).sort((a,b)=>b.opened-a.opened).slice(0,5);
  if(recent.length)$('.side').insertAdjacentHTML('beforeend','<h3>最近阅读</h3>'+recent.map(b=>'<button data-open="'+esc(b.id)+'">'+PR.icon('book')+'<span>'+esc(title(b))+'</span></button>').join(''));
  const matches=books.filter(b=>(filter==='全部'||b.kind===filter)&&[title(b),b.title,b.author].some(s=>s?.toLocaleLowerCase().includes(query)));
  const sort=$('#sort').value;
  matches.sort((a,b)=>(sort==='recent'?b.opened-a.opened:sort==='download'?b.downloaded-a.downloaded:0)||title(a).localeCompare(title(b),'zh-CN'));
  $('#title').textContent=query?'搜索结果':filter;$('.count').textContent=matches.length+' 篇';
  $('.list').innerHTML=matches.map(b=>'<button class="row '+(selected===b.id?'on':'')+'" data-id="'+esc(b.id)+'">'+thumb(b)+'<span><span class="t1">'+esc(title(b))+'</span>'+(b.zh&&b.title!==b.zh?'<span class="t2" lang="en">'+esc(b.title)+'</span>':'')+'<span class="t3"><span class="chip">'+esc(b.kind)+'</span>'+esc(b.author||b.host)+'　'+esc(b.download||'')+'</span></span></button>').join('');
  if(!matches.length)$('.list').innerHTML='<div class="empty-state"><div class="big">'+(query?'没有匹配的文献':loaded?'暂无文献':'正在读取文献库…')+'</div>'+(!books.length&&loaded?'<button class="btn accent" data-action="download">下载文献</button>':'')+'</div>';
  const b=matches.find(item=>item.id===selected);
  $('.lib').classList.toggle('has-detail',!!b);$('.detail').hidden=!b;
  if(b){
    $('.detail').innerHTML='<div class="detail-inner"><div class="detail-head"><button class="btn icon" id="closeDetail" aria-label="关闭详情">'+PR.icon('x')+'</button></div><div class="cover">'+thumb(b)+'<div class="actions"><button class="btn accent" data-open="'+esc(b.id)+'">'+PR.icon('book')+'开始阅读</button></div></div><h2 class="title-main">'+esc(title(b))+'</h2>'+(b.zh&&b.zh!==b.title?'<p class="title-sub" lang="en">'+esc(b.title)+'</p>':'')+'<div class="kv"><span>类型</span><span>'+esc(b.kind)+'</span>'+(b.author?'<span>作者</span><span>'+esc(b.author)+'</span>':'')+(b.host?'<span>来源</span><span>'+esc(b.host)+'</span>':'')+'<span>本机文献</span><span>'+esc(b.download||'')+'</span><span>阅读版式</span><span>'+esc(b.layout)+'</span></div></div>';
  }
}
drawIcons();$('#navToggle').onclick=()=>nav(!document.body.classList.contains('nav-open'));$('.shade').onclick=()=>nav(false);
$('#query').oninput=()=>{selected='';paint()};$('#sort').onchange=()=>{paint();action('sort',$('#sort').value)};
document.addEventListener('click',e=>{
  const target=e.target.closest('button');if(!target)return;
  if(target.dataset.filter)chooseFilter(target.dataset.filter);
  if(target.dataset.id)showDetails(target.dataset.id);
  if(target.id==='closeDetail'){selected='';paint()}
  if(target.dataset.open)action('open',target.dataset.open);
});
window.back=()=>{if(document.body.classList.contains('nav-open'))nav(false);else if(selected){selected='';paint()}else if($('#query').value){$('#query').value='';paint()}else return false;return true};
window.libraryViewState=()=>({filter,selected,query:$('#query').value.slice(0,1000),scroll:$('.main').scrollTop});
window.render=m=>{
  if(!m.books){paint();return}
  const restore=!loaded&&m.state;
  books=m.books;loaded=true;
  if(m.sort)$('#sort').value=m.sort;
  if(restore){
    filter=filters.includes(m.state.filter)?m.state.filter:'全部';
    selected=m.state.selected||'';$('#query').value=m.state.query||'';
  }
  paint();if(restore)$('.main').scrollTop=m.state.scroll||0;
};

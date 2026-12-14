import { sources } from './publishers.mjs';
import { $, el, icon } from './dom.mjs';

const key='folio.favorites';
export function bookmark(item) {
  if (!item || !Object.hasOwn(sources,item.source) || typeof item.title!=='string' ||
      !item.title.trim() || item.title.length>280 || !/^\d{4}-\d\d-\d\d$/.test(item.day)) return null;
  try {
    const u=new URL(item.url);
    if (u.protocol!=='https:' || u.port || u.username || u.password || !sources[item.source].hosts.includes(u.hostname)) return null;
    u.hash=''; u.search='';
    // Explicitly copy only these four fields, never responses or reading state.
    return {url:u.href,source:item.source,day:item.day,title:item.title};
  } catch { return null; }
}
function read() {
  const data=JSON.parse(localStorage.getItem(key) || '[]');
  if (!Array.isArray(data)) throw Error('收藏格式不正确');
  return new Map(data.map(bookmark).filter(Boolean).map(item=>[item.url,item]));
}
let saved=new Map(), current=null, restore=false, position=0, timer;
function paint(button,item) {
  const on=saved.has(item.url);
  const label=on?'取消收藏':'收藏文章';
  button.setAttribute('aria-pressed',String(on));
  button.setAttribute('aria-label',label+' · '+item.title);
  button.title=label;
}
function notice(message) {
  const box=$('save-note');
  box.textContent=message;
  if (!box.matches(':popover-open')) box.showPopover();
  clearTimeout(timer);
  timer=setTimeout(()=>box.hidePopover(),1800);
}
function change(item,button) {
  const record=bookmark(item);
  if (!record) return;
  const remove=button.getAttribute('aria-pressed')==='true';
  const active=$('favorites').open;
  const index=active?[...$('fav-list').querySelectorAll('button.star')].indexOf(button):-1;
  try {
    const latest=read();
    latest.delete(record.url);
    const next=remove ? latest : new Map([[record.url,record],...latest]);
    if (next.size) localStorage.setItem(key,JSON.stringify([...next.values()]));
    else localStorage.removeItem(key);
    saved=next;
  } catch {
    notice('未能保存更改，请检查本机存储空间');
    return;
  }
  sync();
  if (index>=0) {
    const buttons=$('fav-list').querySelectorAll('button.star');
    (buttons[Math.min(index,buttons.length-1)] || $('favorites').querySelector('[data-close]')).focus({preventScroll:true});
  }
  notice(remove?'已取消收藏':'已加入收藏');
}
export function makeStar(item) {
  const btn=el('button','star');
  btn.append(icon('favorite'));
  btn.dataset.url=item.url;
  btn.onclick=()=>change(item,btn);
  paint(btn,item);
  return btn;
}
export function readerStar(item) {
  current=bookmark(item);
  const btn=$('save-current');
  btn.hidden=!current;
  if (current) paint(btn,current);
  else {
    btn.removeAttribute('aria-label');
    btn.removeAttribute('title');
    btn.removeAttribute('aria-pressed');
  }
}
let open,download;
function draw() {
  const list=$('fav-list');
  list.replaceChildren();
  $('fav-empty').hidden=saved.size>0;
  for(const item of saved.values()) {
    const row=el('li','saved-row');
    const read=el('button','read-saved');
    const title=el('span','story-title',item.title);
    title.lang='en';
    read.append(title,el('span','source',sources[item.source].name+'　·　'+item.day));
    read.onclick=()=>{
      position=list.scrollTop;
      restore=true;
      $('favorites').close();
      open({...item,topic:'收藏'},$('open-favorites'));
    };
    const save=el('button','iconbtn download-saved');
    save.append(icon('download'));
    save.title='下载 Word 文档';
    save.setAttribute('aria-label','下载 Word 文档 · '+item.title);
    save.onclick=()=>download(item);
    row.append(read,save,makeStar(item));
    list.append(row);
  }
}
function sync() {
  $('fav-count').textContent=saved.size ? String(saved.size) : '';
  $('open-favorites').setAttribute('aria-label','我的收藏，共 '+saved.size+' 篇');
  for(const btn of document.querySelectorAll('#stories .star')) {
    paint(btn,{url:btn.dataset.url,title:btn.closest('li').querySelector('.story-title').textContent});
  }
  if (current) paint($('save-current'),current);
  if ($('favorites').open) draw();
}
function show(scroll=0) {
  draw();
  $('favorites').showModal();
  $('fav-list').scrollTop=scroll;
}
export function restoreFavorites() {
  if (!restore) return;
  restore=false;
  show(position);
}
export function initFavorites(openReader,openDownload) {
  download=openDownload;
  open=openReader;
  const reload=()=>{
    try { saved=read(); }
    catch { notice('暂时无法读取本机收藏'); }
    sync();
  };
  reload();
  $('save-current').onclick=()=>{ if (current) change(current,$('save-current')); };
  $('open-favorites').onclick=()=>show();
  addEventListener('storage',e=>{ if (e.key===key || e.key===null) reload(); });
}

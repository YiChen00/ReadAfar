import { sources } from './publishers.mjs';
import { $, el, icon } from './dom.mjs';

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
export const kinds={
  article:{title:'文章',key:'folio.favorites',tip:'点文章标题旁或阅读工具栏里的星标，收藏文章。'},
  word:{title:'单词',key:'readafar.words',tip:'点英文单词，再点释义卡片里的星标，收藏单词。'},
  sentence:{title:'句子',key:'readafar.sentences',tip:'点英文句子左侧的星标，收藏句子。'}
};
const identity=(type,item)=>type==='article'?item.url:type==='word'?item.text.toLowerCase():item.text;
const empty=()=>({items:new Map(),groups:new Map()});
const store=Object.fromEntries(Object.keys(kinds).map(k=>[k,empty()]));
const filter={article:'*',word:'*',sentence:'*'};
let kind='article',current=null,term=null,open,download,timer,restore=false,position=0;
let editing=null;

export function groupName(raw,groups,except) {
  const name=raw.trim().replace(/\s+/g,' ');
  if (!name || name.length>32) throw Error('请输入 1 至 32 个字符的分组名。');
  if (['全部','全部分组','未分组'].includes(name)) throw Error('该名称已用于系统分组，请换一个名称。');
  for (const [id,other] of groups) {
    if (id!==except && name.toLowerCase()===other.toLowerCase()) throw Error('这个分类已有同名分组。');
  }
  return name;
}

export function unpack(type,raw) {
  const parsed=JSON.parse(raw ?? '[]');
  // Version 1.0.0 saved article metadata as an array. Read it without rewriting on startup.
  const data=Array.isArray(parsed)?{items:parsed,groups:[]}:parsed;
  if (!Array.isArray(data?.items) || !Array.isArray(data.groups)) throw Error('收藏数据无法识别，已停止写入。');
  const db=empty();
  for (const g of data.groups) {
    if (!g || typeof g.id!=='string' || !g.id || g.id==='*' || typeof g.name!=='string') throw Error('分组数据无法识别。');
    db.groups.set(g.id,g.name);
  }
  for (const obj of data.items) {
    const item=type==='article'?bookmark(obj):typeof obj?.text==='string' && obj.text.trim()?
      {text:obj.text,gloss:typeof obj.gloss==='string'?obj.gloss:''}:null;
    if (!item) continue;
    if (db.groups.has(obj.group)) item.group=obj.group;
    db.items.set(identity(type,item),item);
  }
  return db;
}
function read(type) {
  return unpack(type,localStorage.getItem(kinds[type].key));
}
export function favoriteData(db) {
  const groups=Array.from(db.groups,([id,name])=>({id,name}));
  return {groups,items:[...db.items.values()]};
}
export function encodeFavorites(db) {
  const data=favoriteData(db);
  return data.groups.length ? JSON.stringify(data) : data.items.length ? JSON.stringify(data.items) : null;
}
function commit(type,edit) {
  try {
    const db=read(type);
    edit(db);
    const key=kinds[type].key, value=encodeFavorites(db);
    if (value===null) localStorage.removeItem(key);
    else localStorage.setItem(key,value);
    store[type]=db;
    return true;
  } catch(err) {
    const msg=err instanceof DOMException?'无法写入收藏，请检查本机存储空间。':err.message;
    if ($('favorites').open) $('fav-error').textContent=msg;
    else notice(msg);
    return false;
  }
}
function notice(message) {
  const box=$('save-note');
  box.textContent=message;
  if (!box.matches(':popover-open')) box.showPopover();
  clearTimeout(timer);
  timer=setTimeout(()=>box.hidePopover(),1800);
}
function paint(btn,type,id) {
  const on=store[type].items.has(id);
  const label=(on?'取消收藏':'收藏')+kinds[type].title;
  btn.setAttribute('aria-pressed',String(on));
  btn.title=label;
  btn.setAttribute('aria-label',label+(btn.dataset.context?' · '+btn.dataset.context:''));
}
function star(type,item,context,onClick) {
  const btn=el('button','star');
  btn.type='button';
  btn.append(icon('favorite'));
  btn.dataset.context=context;
  btn.onclick=onClick;
  paint(btn,type,identity(type,item));
  return btn;
}
function change(type,item,button) {
  const id=identity(type,item);
  const remove=button.getAttribute('aria-pressed')==='true';
  const row=button.closest('.saved-row');
  const index=row?[...$('fav-list').children].indexOf(row):-1;
  if (!commit(type,db=>{
    if (remove) db.items.delete(id);
    else if (!db.items.has(id)) db.items=new Map([[id,item],...db.items]);
  })) return;
  sync();
  if (row) {
    const buttons=$('fav-list').querySelectorAll('button.star');
    (buttons[Math.min(index,buttons.length-1)] || $('fav-group')).focus({preventScroll:true});
  }
  notice(remove?'已取消收藏':'已收藏'+kinds[type].title);
}
export function makeStar(item) {
  const record=bookmark(item);
  const btn=star('article',record || item,item.title,()=>{if (record) change('article',record,btn);});
  btn.dataset.url=record?.url || item.url;
  btn.disabled=!record;
  return btn;
}
export function readerStar(item) {
  current=bookmark(item);
  const btn=$('save-current');
  btn.hidden=!current;
  if (current) {
    btn.dataset.context=current.title;
    paint(btn,'article',current.url);
  } else {
    delete btn.dataset.context;
    for (const key of ['aria-label','title','aria-pressed']) btn.removeAttribute(key);
  }
}
export function sentenceStar(text,getTranslation) {
  const btn=star('sentence',{text},text.slice(0,55),e=>{
    e.stopPropagation();
    change('sentence',{text,gloss:getTranslation() || ''},btn);
  });
  btn.classList.add('sentence-star');
  return btn;
}
export function wordStar(text,gloss) {
  term=text?{text,gloss:gloss || ''}:null;
  const btn=$('save-word');
  btn.disabled=!term || gloss===undefined;
  if (term) {
    btn.dataset.context=text;
    paint(btn,'word',identity('word',term));
  } else delete btn.dataset.context;
}
function options(select,selected,all=false) {
  select.replaceChildren();
  if (all) select.add(new Option('全部分组','*'));
  select.add(new Option('未分组',''));
  for (const [id,name] of store[kind].groups) select.add(new Option(name,id));
  select.value=selected;
  select.title=select.selectedOptions[0]?.text || '';
}
function savedRow(type,id,item) {
  const row=el('li','saved-row');
  const article=type==='article';
  const content=el(article?'button':'div',article?'read-saved':'saved-content');
  const title=el('span','story-title',article?item.title:item.text);
  title.lang='en';
  content.append(title);
  const actions=el('div','fav-actions');
  const move=el('select','move-fav');
  move.setAttribute('aria-label','移动到分组 · '+title.textContent.slice(0,65));
  options(move,item.group || '');
  move.onchange=()=>{
    const dest=move.value;
    if (!commit(type,db=>{
      const entry=db.items.get(id);
      if (!entry || (dest && !db.groups.has(dest))) throw Error('该收藏或分组已被修改，请重新选择。');
      if (dest) entry.group=dest;
      else delete entry.group;
    })) {move.value=item.group || '';return;}
    $('fav-error').textContent='';
    const index=[...$('fav-list').children].indexOf(row);
    sync();
    ($('fav-list').querySelectorAll('.move-fav')[index] || $('fav-group')).focus({preventScroll:true});
    notice('已移至「'+(store[type].groups.get(dest) || '未分组')+'」');
  };
  actions.append(move);
  if (article) {
    content.append(el('span','source',sources[item.source].name+'　·　'+item.day));
    content.onclick=()=>{
      position=$('fav-list').scrollTop;
      restore=true;
      $('favorites').close();
      open({...item,topic:'收藏'},$('open-favorites'));
    };
    const save=el('button','iconbtn download-saved');
    save.append(icon('download'));
    save.title='下载 Word 文档';
    save.setAttribute('aria-label','下载 Word 文档 · '+item.title);
    save.onclick=()=>download(item);
    actions.append(save,makeStar(item));
  } else {
    if (item.gloss) content.append(el('p','saved-gloss',item.gloss));
    const unsave=star(type,item,item.text.slice(0,55),()=>change(type,item,unsave));
    actions.append(unsave);
  }
  row.append(content,actions);
  return row;
}
function draw() {
  const list=$('fav-list'),db=store[kind];
  if (filter[kind] && !db.groups.has(filter[kind])) filter[kind]='*';
  const group=filter[kind];
  for (const button of $('fav-kinds').children) {
    button.setAttribute('aria-pressed',String(button.dataset.kind===kind));
    button.querySelector('span').textContent=store[button.dataset.kind].items.size;
  }
  options($('fav-group'),group,true);
  $('group-rename').hidden=$('group-delete').hidden=!db.groups.has(group);
  const rows=[];
  for (const [id,item] of db.items) {
    if (group==='*' || (item.group || '')===group) rows.push(savedRow(kind,id,item));
  }
  list.replaceChildren(...rows);
  $('fav-empty').hidden=!!rows.length;
  $('fav-empty').querySelector('p').textContent=group==='*'?kinds[kind].tip:group?
    '这个分组还没有内容。切换到「全部分组」，用条目旁的下拉框移入收藏。':'没有未分组的收藏。';
}
function sync() {
  const count=Object.values(store).reduce((n,d)=>n+d.items.size,0);
  $('fav-count').textContent=count?String(count):'';
  $('open-favorites').setAttribute('aria-label','我的收藏，共 '+count+' 条');
  for (const btn of document.querySelectorAll('#stories .star')) paint(btn,'article',btn.dataset.url);
  if (current) paint($('save-current'),'article',current.url);
  if (term) paint($('save-word'),'word',identity('word',term));
  for (const btn of document.querySelectorAll('.sentence-star')) paint(btn,'sentence',btn.closest('.pair').querySelector('.en').textContent);
  if ($('favorites').open) draw();
}
function show(scroll=0) {
  editGroup(null);
  draw();
  $('favorites').showModal();
  $('fav-list').scrollTop=scroll;
}
export function restoreFavorites() {
  if (!restore) return;
  restore=false;
  show(position);
}
function editGroup(action) {
  $('fav-error').textContent='';
  editing=action?{action,type:kind,id:filter[kind]}:null;
  $('group-form').hidden=!action;
  if (!action) return;
  const remove=action==='delete',name=store[kind].groups.get(filter[kind]);
  const input=$('group-name');
  input.hidden=remove;
  input.value=action==='rename'?name:'';
  $('delete-hint').hidden=!remove;
  $('delete-hint').textContent=remove?'删除「'+name+'」？组内收藏将移回「未分组」。':'';
  $('group-ok').textContent=remove?'确认删除':action==='create'?'创建':'保存';
  (remove?$('group-cancel'):input).focus();
  if (!remove) input.select();
}
function submit(e) {
  e.preventDefault();
  if (!editing) return;
  const {action,type,id}=editing;
  let selected=id;
  if (!commit(type,db=>{
    if (action!=='create' && !db.groups.has(id)) throw Error('这个分组已被删除。');
    if (action==='delete') {
      db.groups.delete(id);
      for (const item of db.items.values()) if (item.group===id) delete item.group;
      selected='*';
    } else {
      const label=groupName($('group-name').value,db.groups,action==='rename'?id:null);
      if (action==='create') selected=crypto.randomUUID();
      db.groups.set(selected,label);
    }
  })) return;
  filter[type]=selected;
  editGroup(null);
  draw();
  $('fav-group').focus();
}
export function reloadFavorites() {
  try { for (const type in kinds) store[type]=read(type); }
  catch { notice('暂时无法读取本机收藏'); }
  sync();
}
export function initFavorites(openReader,openDownload) {
  download=openDownload;
  open=openReader;
  reloadFavorites();
  $('save-current').onclick=()=>{if(current) change('article',current,$('save-current'));};
  $('save-word').onclick=()=>{if(term) change('word',term,$('save-word'));};
  $('open-favorites').onclick=()=>{filter[kind]='*';show();};
  for (const btn of $('fav-kinds').children) btn.onclick=()=>{
    kind=btn.dataset.kind;
    filter[kind]='*';
    editGroup(null);draw();$('fav-list').scrollTop=0;
  };
  $('fav-group').onchange=e=>{
    filter[kind]=e.target.value;
    editGroup(null);draw();$('fav-list').scrollTop=0;
  };
  for (const action of ['create','rename','delete']) $('group-'+action).onclick=()=>editGroup(action);
  $('group-cancel').onclick=()=>{editGroup(null);$('fav-group').focus();};
  $('group-form').onsubmit=submit;
  $('favorites').addEventListener('cancel',e=>{
    if (editing) {e.preventDefault();editGroup(null);$('fav-group').focus();}
  });
  addEventListener('storage',e=>{
    if (e.key===null || Object.values(kinds).some(k=>k.key===e.key)) reloadFavorites();
  });
}

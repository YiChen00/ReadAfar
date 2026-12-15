import {$} from './dom.mjs';
import {save} from './download.mjs';
import {unpack,groupName,kinds,encodeFavorites,favoriteData,reloadFavorites} from './favorites.mjs';

const types=Object.keys(kinds),format='ReadAfar.favorites',maxBytes=16*1024*1024;
const invalid='备份内容不完整或格式不正确，请选择由 ReadAfar 导出的 JSON 文件。';

function validated(type,value) {
  const data=Array.isArray(value)?{groups:[],items:value}:value;
  if (!Array.isArray(data?.groups) || !Array.isArray(data.items)) throw Error(invalid);
  // unpack() sanitizes saved fields, including links. Do not silently drop invalid backup records.
  const db=unpack(type,JSON.stringify(data));
  if (data.groups.length!==db.groups.size || data.items.length!==db.items.size) throw Error(invalid);
  const names=new Set();
  for (const [id,name] of db.groups) {
    const clean=groupName(name,[]);
    if (id.length>128 || clean!==name || names.has(clean.toLowerCase())) throw Error(invalid);
    names.add(clean.toLowerCase());
  }
  for (const item of data.items) {
    if (item.group!==undefined && !db.groups.has(item.group)) throw Error(invalid);
    if (type==='article') {
      if (typeof item.source!=='string' || typeof item.day!=='string' || typeof item.url!=='string') throw Error(invalid);
    } else if (typeof item.gloss!=='string') throw Error(invalid);
  }
  return db;
}
function readLocal(type,raw) {
  try { return validated(type,JSON.parse(raw ?? '[]')); }
  catch { throw Error('本机的'+kinds[type].title+'收藏无法完整读取，已停止操作。'); }
}
export function makeBackup(storage) {
  const data={};
  for (const type of types) data[type]=favoriteData(readLocal(type,storage.getItem(kinds[type].key)));
  return JSON.stringify({format,schema:1,createdAt:new Date().toISOString(),data});
}
export function parseBackup(raw) {
  try {
    const file=JSON.parse(raw);
    if (file?.format!==format || file.schema!==1) throw Error(invalid);
    return Object.fromEntries(types.map(t=>[t,validated(t,file.data[t])]));
  } catch { throw Error(invalid); }
}
function merge(db,imported) {
  const names=new Map(Array.from(db.groups,([id,name])=>[name.toLowerCase(),id]));
  const remap=new Map();
  for (const [id,name] of imported.groups) {
    const target=names.get(name.toLowerCase()) || (db.groups.has(id)?crypto.randomUUID():id);
    if (!db.groups.has(target)) db.groups.set(target,name);
    remap.set(id,target);
  }
  for (const [id,item] of imported.items) {
    if (db.items.has(id)) continue;
    db.items.set(id,item.group?{...item,group:remap.get(item.group)}:{...item});
  }
}
export function mergeBackup(storage,imported) {
  // Plan using current storage at confirmation time, including edits made after the preview.
  const changes=[];
  let added=0,groups=0;
  for (const type of types) {
    const key=kinds[type].key, before=storage.getItem(key), db=readLocal(type,before);
    const size=db.items.size, count=db.groups.size;
    merge(db,imported[type]);
    if (db.items.size===size && db.groups.size===count) continue;
    added+=db.items.size-size;
    groups+=db.groups.size-count;
    changes.push({key,before,after:encodeFavorites(db)});
  }
  const written=[];
  try {
    for (const change of changes) {
      storage.setItem(change.key,change.after);
      written.push(change);
    }
  } catch {
    for (const {key,before} of written.reverse()) {
      if (before===null) storage.removeItem(key);
      else storage.setItem(key,before);
    }
    throw Error('导入未完成，已撤销本次写入。请检查本机存储空间。');
  }
  return {added,groups};
}

export function initBackup() {
  const dialog=$('backup'),status=$('backup-status'),file=$('backup-file'),preview=$('restore-preview');
  let pending=null,token=0;
  function reset() {
    token++;
    pending=null;
    file.value='';
    preview.hidden=true;
    status.textContent='';
    $('restore-counts').textContent='';
  }
  function exportFile(note) {
    try {
      const blob=new Blob([makeBackup(localStorage)],{type:'application/json'});
      if (blob.size>maxBytes) throw Error('备份超过 16 MB，请检查收藏数据。');
      save(blob,'ReadAfar-收藏-'+new Date().toISOString().slice(0,10)+'.json');
      note.textContent='已请求下载，请在浏览器下载记录中确认保存。';
    } catch(e) { note.textContent=e.message; }
  }
  $('fav-backup').onclick=$('show-backup').onclick=()=>{
    reset();
    dialog.showModal();
  };
  dialog.onclose=reset;
  $('backup-first').onclick=()=>exportFile($('backup-result'));
  $('export-backup').onclick=()=>{reset();exportFile(status);};
  $('choose-backup').onclick=()=>{reset();file.click();};
  file.onchange=async()=>{
    const selected=file.files[0];
    reset();
    if (!selected) return;
    const request=token;
    status.textContent='正在读取备份…';
    try {
      if (selected.size>maxBytes) throw Error('请选择不超过 16 MB 的备份文件。');
      const raw=await selected.text();
      if (request!==token || !dialog.open) return;
      pending=parseBackup(raw);
      status.textContent='备份文件 · '+selected.name;
      $('restore-counts').textContent=types.map(t=>kinds[t].title+' '+pending[t].items.size).join('　')+
        '　分组 '+types.reduce((sum,t)=>sum+pending[t].groups.size,0);
      preview.hidden=false;
      $('confirm-restore').focus();
    } catch(e) { if (request===token) status.textContent=e.message; }
  };
  $('cancel-restore').onclick=()=>{reset();$('choose-backup').focus();};
  $('confirm-restore').onclick=()=>{
    if (!pending) return;
    try {
      const {added,groups}=mergeBackup(localStorage,pending);
      reset();
      reloadFavorites();
      status.textContent='合并完成，新增 '+added+' 条收藏、'+groups+' 个分组。';
    } catch(e) { status.textContent=e.message; }
  };
}


import {makeBackup,mergeBackup,parseBackup} from './backup.mjs';
import {downloadPackage,hash} from './update-package.mjs';
import {identify,planChanges,commit,rollback} from './update-files.mjs';
import {readRecord,storeRecord,finishInstall} from './update-state.mjs';

const favoriteKeys=['folio.favorites','readafar.words','readafar.sentences'];
const preferences=['folio.theme','folio.palette','readafar.autoCheck','readafar.reminder'];
const keys=[...favoriteKeys,...preferences];
const capture=storage=>Object.fromEntries(keys.map(key=>[key,storage.getItem(key)]));
export const lockName='ReadAfar.install';
export function snapshot(storage) {
  const raw=capture(storage);
  // Validate without rewriting old arrays, changing group IDs or dropping unknown fields.
  const json=makeBackup({getItem:key=>raw[key]});
  parseBackup(json);
  return {raw,json};
}
export function protectData(storage,saved) {
  const parsed=parseBackup(saved.json);
  const changed=keys.filter(key=>saved.raw[key]!==null && storage.getItem(key)!==saved.raw[key]);
  if (!changed.length) return false;
  // A missing collection is restored byte for byte. On a concurrent change
  // merge only absent entries, never replace more recent settings or translations.
  for (const key of changed) {
    if (storage.getItem(key)===null) storage.setItem(key,saved.raw[key]);
  }
  if (changed.some(k=>favoriteKeys.includes(k))) mergeBackup(storage,parsed);
  return true;
}
async function singleTab() {
  const tabs=await chrome.runtime.getContexts({contextTypes:['TAB']});
  if (tabs.length>1) throw Error('请先保存阅读进度，并关闭其他 ReadAfar 标签页。');
}
async function verifySnapshot(record) {
  await storeRecord('pending',record);
  const copy=await readRecord('pending');
  if (copy?.token!==record.token || JSON.stringify(copy.snapshot)!==JSON.stringify(record.snapshot) ||
      copy.changes.length!==record.changes.length) throw Error('更新前备份未能通过校验，已停止更新。');
  for (const {before,oldHash} of copy.changes) {
    if (before!==null && await hash(before)!==oldHash) throw Error('原文件备份校验失败。');
  }
}

export async function install(root,version,asset,report) {
  return navigator.locks.request(lockName,{ifAvailable:true},async lock=>{
    if (!lock || await readRecord('pending')) throw Error('另一次更新尚未完成，请重新打开 ReadAfar 查看。');
    const current=chrome.runtime.getManifest();
    await singleTab();
    report('正在核对安装文件夹…');
    if ((await chrome.management.getSelf()).installType!=='development')
      throw Error('自动覆盖只适用于在 Edge 中加载的解压缩扩展。');
    await identify(root,[current.version]);
    // Saving the handle is an optimization. Edge may require a fresh grant later.
    await storeRecord('folder',root).catch(()=>{});
    report('正在下载正式版，校验安装包和文件清单…');
    const files=await downloadPackage(version,current,fetch,asset);
    const changes=await planChanges(root,files,current.version);
    await singleTab();
    report('正在本机备份收藏、分组、设置和原文件…');
    const pending={id:chrome.runtime.id,token:crypto.randomUUID(),at:Date.now(),
      from:current.version,to:version,changes,snapshot:snapshot(localStorage)};
    try { await verifySnapshot(pending); }
    catch(e) {
      await storeRecord('pending',undefined).catch(()=>{});
      throw Error('未能在本机保存并核实备份，未覆盖任何文件。请检查可用空间。');
    }
    try {
      await commit(root,files,changes,(n,total)=>report('正在更新文件 '+n+' / '+total+'，请勿关闭页面。'));
      await singleTab();
      if (JSON.stringify(capture(localStorage))!==JSON.stringify(pending.snapshot.raw))
        throw Error('更新期间收藏或设置发生变化。');
    } catch(e) {
      report('更新中止，正在还原原文件…');
      await rollback(root,changes);
      await storeRecord('pending',undefined);
      const reason=e.name==='Error'?e.message:'Edge 未能写入文件。';
      throw Error(reason+' 已还原原文件，收藏未更改。');
    }
    report('更新文件已核对，正在重新加载 ReadAfar…');
    chrome.runtime.reload();
  });
}

// Recovery is possible even after Edge was closed during a series of writes.
// The manifest is always last; no successful reload is assumed until the next start.
export async function checkInstalled() {
  if (!globalThis.chrome?.runtime?.id || !globalThis.indexedDB || !navigator.locks) return null;
  return navigator.locks.request(lockName,{ifAvailable:true},async lock=>{
    if (!lock) return null;
    const pending=await readRecord('pending');
    if (!pending || pending.id!==chrome.runtime.id) return null;
    const version=chrome.runtime.getManifest().version;
    if (version!==pending.to) return {incomplete:true,text:'上次更新中断，原文件和收藏备份仍在本机。'};
    for (const {name,newHash} of pending.changes) {
      const res=await fetch(chrome.runtime.getURL(name),{cache:'no-store'});
      if (!res.ok || await hash(await res.arrayBuffer())!==newHash)
        return {incomplete:true,text:'新版文件未通过复核，请先恢复上次更新。'};
    }
    const restored=protectData(localStorage,pending.snapshot);
    await finishInstall(pending);
    return {restored,text:'已更新至 v'+version+'，收藏、分组和设置已'+(restored?'恢复。':'保留。')};
  });
}
export async function undoInterrupted(root) {
  return navigator.locks.request(lockName,{ifAvailable:true},async lock=>{
    if (!lock) throw Error('另一个页面正在处理更新。');
    const pending=await readRecord('pending');
    if (!pending || pending.id!==chrome.runtime.id) throw Error('没有待恢复的更新，请重新打开插件。');
    await singleTab();
    await identify(root,[pending.from,pending.to]);
    await rollback(root,pending.changes);
    protectData(localStorage,pending.snapshot);
    await storeRecord('pending',undefined);
    chrome.runtime.reload();
  });
}

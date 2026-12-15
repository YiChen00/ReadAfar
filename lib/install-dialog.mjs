import {$} from './dom.mjs';
import {install,undoInterrupted} from './installer.mjs';
import {sources} from './update-package.mjs';
import {readRecord} from './update-state.mjs';
import {save} from './download.mjs';

const mode={mode:'readwrite'};
const picker=()=>window.showDirectoryPicker({id:'readafar-install',...mode});
function message(e) {
  if (e.name==='AbortError') return '操作已取消，或 Edge 中止了请求。请检查权限和网络后重试。';
  if (e.name==='NotAllowedError' || e.name==='SecurityError') return '文件夹访问未获许可，请重新选择原安装文件夹并授权。';
  if (e.name==='NotFoundError') return '找不到原文件，请重新选择原安装文件夹。';
  return e.name==='Error'?e.message:'暂时无法完成更新，请检查网络、目录权限及可用空间。';
}
export function initInstallDialog(receipt,show) {
  const dialog=$('install-update'),button=$('auto-install'),manual=$('manual-install');
  const busy=()=>dialog.getAttribute('aria-busy')==='true';
  let root=null,version,asset,serial=0,repairing=false;
  const report=text=>{ $('install-status').textContent=text; };
  function setBusy(working) {
    dialog.setAttribute('aria-busy',String(working));
    for (const b of dialog.querySelectorAll('button')) b.disabled=working;
  }
  dialog.addEventListener('cancel',e=>{if(busy()) e.preventDefault();});
  dialog.addEventListener('close',()=>{serial++;});
  window.addEventListener('beforeunload',e=>{
    if (busy() || repairing) {e.preventDefault();e.returnValue=true;}
  });
  function notice(text,repair) {
    const banner=$('install-notice'),action=banner.querySelector('button');
    banner.querySelector('span').textContent=text;
    action.textContent=repair?'查看恢复选项':'知道了';
    action.onclick=repair?show:()=>{banner.hidden=true;};
    banner.hidden=false;
    $('repair').hidden=!repair;
    if (repair) $('start-update').disabled=true;
  }
  if (receipt) notice(receipt.text,receipt.incomplete===true);

  const exportOld=$('previous-backup');
  const previous=async()=>await readRecord('pending') || await readRecord('previous');
  const refreshBackup=()=>previous().then(copy=>{exportOld.hidden=!copy?.snapshot?.json;}).catch(()=>{});
  $('backup').addEventListener('toggle',()=>{if ($('backup').open) void refreshBackup();});
  exportOld.onclick=async()=>{
    try {
      const copy=await previous();
      if (!copy) throw Error();
      save(new Blob([copy.snapshot.json],{type:'application/json'}),'ReadAfar-更新前-v'+copy.from+'.json');
    } catch { $('backup-status').textContent='无法读取上次备份，请先导出当前收藏。'; }
  };
  $('repair-install').onclick=async()=>{
    if (repairing) return;
    repairing=true;
    $('repair-install').disabled=true;
    $('repair-status').textContent='请选择原安装文件夹。';
    try {
      const chosen=await picker();
      $('repair-status').textContent='正在恢复原文件，请勿关闭页面。';
      await undoInterrupted(chosen);
    } catch(e) { $('repair-status').textContent=message(e); }
    finally { repairing=false;$('repair-install').disabled=false; }
  };
  function folderUI(handle) {
    root=handle;
    $('folder-name').textContent=root?'安装文件夹 · '+root.name:'选择原安装文件夹';
    $('folder-tip').textContent=root?'安装前会再次核对路径。你可以在浏览器中撤销文件夹授权。':
      '选择 Edge 加载时使用的文件夹，里面应直接包含 manifest.json。';
    $('change-folder').hidden=!root;
    button.textContent=root?'确认更新':'选择安装文件夹';
  }
  async function choose() {
    if (busy()) return;
    report('');
    setBusy(true);
    try {
      const picked=await picker();
      if (await picked.queryPermission(mode)!=='granted') throw Error('未获得文件夹读写权限。');
      folderUI(picked);
    } catch(e) {report(message(e));}
    finally {setBusy(false);}
  }
  $('change-folder').onclick=choose;
  button.onclick=async()=>{
    if (busy()) return;
    if (!root) return choose();
    setBusy(true);
    try {
      if (await root.queryPermission(mode)!=='granted') {
        if (await root.requestPermission(mode)!=='granted') throw Error('未获得原文件夹的读写权限。');
        if (!await chrome.permissions.contains({origins:sources})) {
          report('目录已授权，请再点一次「确认更新」允许下载。');
          return;
        }
      }
      if (!await chrome.permissions.contains({origins:sources}) && !await chrome.permissions.request({origins:sources}))
        throw Error('未授权从 GitHub 下载安装包。你仍可以手动更新。');
      await install(root,version,asset,report);
    } catch(e) {
      report(message(e));
      if (await readRecord('pending').catch(()=>null)) {
        button.hidden=true;
        notice('更新未完成，原文件备份已保留。',true);
      }
    } finally { setBusy(false); }
  };
  async function start(info,verified) {
    const id=++serial;
    version=info.version;
    asset=verified;
    $('install-heading').textContent='更新至 v'+version;
    $('package-name').textContent=info.file;
    $('download-update').href=info.url;
    $('backup-result').textContent='';
    report('');
    const supported=typeof window.showDirectoryPicker==='function' && typeof chrome.runtime.getContexts==='function' &&
      !!navigator.locks && !!window.indexedDB && !!chrome.management?.getSelf;
    const disabled=!supported || !verified;
    $('automatic').hidden=button.hidden=manual.open=disabled;
    folderUI(null);
    button.disabled=true;
    dialog.showModal();
    if (disabled) {
      report(!verified?'此版本没有完整的下载校验信息，请手动更新。':'当前浏览器不支持原地写入，请手动更新。');
      return;
    }
    const saved=await readRecord('folder').catch(()=>null);
    if (id!==serial || !dialog.open) return;
    folderUI(saved?.kind==='directory'?saved:null);
    button.disabled=false;
  }
  return {start,busy};
}

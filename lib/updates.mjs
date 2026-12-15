import {$} from './dom.mjs';
import {initInstallDialog} from './install-dialog.mjs';
import {checkDue,fetchRelease,isNewer,packageInfo,repository,shouldNotify} from './releases.mjs';

const cacheKey='readafar.updates', reminderKey='readafar.reminder', autoKey='readafar.autoCheck';
function read(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}
function write(key,value) {
  try { localStorage.setItem(key,JSON.stringify(value)); return true; }
  catch { return false; }
}
function cached() {
  const data=read(cacheKey),state={};
  if (Number.isSafeInteger(data?.failed)) state.failed=data.failed;
  if (Number.isSafeInteger(data?.checked) && packageInfo(data.release?.tag) &&
      typeof data.release.notes==='string' && typeof data.release.matched==='boolean') {
    state.checked=data.checked;
    state.release=data.release;
  }
  return state;
}
function readableNotes(text) {
  // Render as plain text, including when the author uses Markdown or HTML.
  const notes=text.slice(0,4000).replace(/^#{1,6}\s+/gm,'').replace(/^[-*] /gm,'• ')
    .replace(/\*\*|\x60/g,'').trim();
  return notes ? notes.slice(0,1200)+(notes.length>1200?'…':'') : '本次更新的详细说明见 GitHub 发行页。';
}
export function initUpdates(receipt) {
  const installed=globalThis.chrome?.runtime?.getManifest?.().version;
  if (!installed) {
    $('show-updates').hidden=true;
    return;
  }
  const dialog=$('updates'), badge=$('update-badge'), auto=$('auto-check'), check=$('check-now');
  let state=cached(),reminder=read(reminderKey),busy=false,manualError='',selection=null;
  const installer=initInstallDialog(receipt,show);
  $('installed-version').textContent='v'+installed;
  auto.checked=read(autoKey)!==false;

  function render() {
    const release=state.release, info=packageInfo(release?.tag);
    const available=!!info && isNewer(info.version,installed);
    const notify=available && shouldNotify(info.version,reminder,Date.now());
    const label=available?'v'+info.version:'';
    badge.hidden=!notify;
    badge.querySelector('span').textContent=notify?'新版 '+label:'';
    $('settings').classList.toggle('has-update',notify);
    $('settings').title=notify?'阅读设置 · 可更新至 '+label:'阅读设置';
    $('settings').setAttribute('aria-label',$('settings').title);
    $('update-label').textContent=available?label+' 可用':'v'+installed;
    $('show-updates').classList.toggle('has-update',notify);
    $('new-release').hidden=!available;
    $('release-page').href=available?info.page:repository+'/releases/latest';
    if (available) {
      $('release-heading').textContent='ReadAfar '+label;
      $('release-notes').textContent=readableNotes(release.notes);
      $('asset-hint').hidden=release.matched;
      $('start-update').hidden=!release.matched;
      $('start-update').disabled=busy || !$('repair').hidden;
    }
    check.disabled=busy;
    const last=state.checked?new Date(state.checked).toLocaleString('zh-CN',{hour12:false}):'';
    const status=available?'发现新版本':info?.version===installed?'已是最新正式版':'暂无更高版本';
    $('check-result').textContent=busy?'正在检查更新…':manualError ||
      (state.failed ? (last?'暂时无法检查，显示上次结果 · '+last:'暂时无法检查，请稍后重试。') :
       last?status+' · '+last:'点「检查更新」查询最新正式版。');
  }
  function show() {
    render();
    if (!dialog.open) dialog.showModal();
  }
  $('show-updates').onclick=badge.onclick=show;
  $('start-update').onclick=()=>{
    if (!state.release?.matched || busy || !$('repair').hidden) return;
    const info=packageInfo(state.release.tag);
    if (!info || !isNewer(info.version,installed)) return;
    selection=info.version;
    void installer.start(info,state.release.asset);
  };
  function dismiss(later) {
    const info=packageInfo(state.release?.tag);
    if (!info) return;
    reminder={version:info.version,until:later?Date.now()+24*3600000:0};
    if (!write(reminderKey,reminder)) {
      manualError='无法保存提醒设置，请检查本机存储空间。';
      render();
      return;
    }
    dialog.close();
    render();
  }
  $('skip-version').onclick=()=>dismiss(false);
  $('remind-later').onclick=()=>dismiss(true);

  async function run(manual,opening) {
    // Re-read under the lock so tabs opened together share the first successful check.
    const saved=cached();
    if (Math.max(saved.checked || 0,saved.failed || 0)>=Math.max(state.checked || 0,state.failed || 0)) state=saved;
    if (!manual && (!auto.checked || read(autoKey)===false || !checkDue(state,Date.now(),opening))) return;
    manualError='';
    try {
      const release=await fetchRelease();
      state={checked:Date.now(),release};
    } catch (e) {
      state={...state,failed:Date.now()};
      if (manual) manualError=(e.name==='Error'?e.message:'连接 GitHub 失败，请检查网络或稍后重试。')+
        (state.release?' 下方保留上次查到的版本信息。':'');
    }
    write(cacheKey,state);
  }
  async function checkRelease(manual=false,opening=false) {
    if (busy || installer.busy() || (!manual && (!auto.checked || document.hidden || !checkDue(state,Date.now(),opening)))) return;
    busy=true;
    render();
    try {
      if (navigator.locks) await navigator.locks.request(cacheKey,()=>run(manual,opening));
      else await run(manual,opening);
    } catch {
      if (manual) manualError='检查失败，请稍后再试。';
    } finally {
      busy=false;
      render();
    }
  }
  check.onclick=()=>checkRelease(true);
  auto.onchange=()=>{
    if (!write(autoKey,auto.checked)) {
      auto.checked=!auto.checked;
      manualError='无法保存设置，请检查本机存储空间。';
      render();
    } else if (auto.checked) void checkRelease(false,true);
  };
  addEventListener('storage',e=>{
    if (e.key!==null && ![cacheKey,reminderKey,autoKey].includes(e.key)) return;
    state=cached();
    reminder=read(reminderKey);
    auto.checked=read(autoKey)!==false;
    manualError='';
    if (!installer.busy() && $('install-update').open && (packageInfo(state.release?.tag)?.version!==selection || !state.release?.matched)) {
      $('install-update').close();
    }
    render();
  });
  function tick(opening) {
    if (document.hidden) return;
    if (badge.hidden && reminder?.until && Date.now()>=reminder.until && packageInfo(state.release?.tag)?.version===reminder.version) render();
    void checkRelease(false,opening);
  }
  document.addEventListener('visibilitychange',()=>tick(true));
  setInterval(()=>tick(false),60000);
  render();
  tick(true);
}


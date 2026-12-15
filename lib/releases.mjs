// The extension never executes remote code or follows URLs supplied in release notes.
export const repository='https://github.com/YiChen00/ReadAfar';
export const endpoint='https://api.github.com/repos/YiChen00/ReadAfar/releases/latest';
const hour=3600000;

function versionParts(version) {
  if (typeof version!=='string' || !/^(?:0|[1-9]\d{0,4})(?:\.(?:0|[1-9]\d{0,4})){2,3}$/.test(version)) return null;
  const parts=version.split('.').map(Number);
  return parts.every(n=>n<=65535) ? parts : null;
}
export function isNewer(candidate,installed) {
  const a=versionParts(candidate),b=versionParts(installed);
  if (!a || !b) return false;
  for (let i=0;i<4;i++) {
    const delta=(a[i] || 0)-(b[i] || 0);
    if (delta) return delta>0;
  }
  return false;
}
export function packageInfo(tag) {
  if (typeof tag!=='string') return null;
  const version=tag.replace(/^v/,'');
  if (!versionParts(version)) return null;
  const file='ReadAfar-v'+version+'.zip';
  return {
    version,file,page:repository+'/releases/tag/'+tag,
    url:repository+'/releases/download/'+tag+'/'+file
  };
}
export function readRelease(raw) {
  const info=packageInfo(raw?.tag_name);
  if (!info || raw.draft!==false || raw.prerelease!==false || !Array.isArray(raw.assets)) {
    throw Error('无法识别正式版信息，请前往 GitHub 发行页核对。');
  }
  const assets=raw.assets.filter(a=>a?.state==='uploaded' && a.name===info.file &&
    a.browser_download_url===info.url && Number.isSafeInteger(a.size) && a.size>0);
  const matched=assets.length===1;
  const notes=typeof raw.body==='string'?raw.body.trim().slice(0,4000):'';
  const release={tag:raw.tag_name,notes,matched};
  const a=assets[0];
  if (matched && Number.isSafeInteger(a.id) && a.id>0 && typeof a.digest==='string' && /^sha256:[a-f0-9]{64}$/.test(a.digest)) {
    release.asset={id:a.id,size:a.size,hash:a.digest.slice(7)};
  }
  return release;
}
export async function fetchRelease(request=fetch) {
  const res=await request(endpoint,{
    headers:{Accept:'application/vnd.github+json'},credentials:'omit',cache:'no-store',
    redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(9000)
  });
  if ([403,429].includes(res.status)) throw Error('GitHub 暂时限制了请求，请稍后再试。');
  if (res.status===404) throw Error('未找到公开的正式版，请前往 GitHub 发行页核对。');
  if (!res.ok) throw Error('GitHub 暂时无法提供版本信息，请稍后再试。');
  return readRelease(await res.json());
}
export function checkDue({checked,failed},now,opening=false) {
  // A failed request has its own shorter retry interval. Never replace a good release with a failure.
  if (failed && failed<=now) return now-failed>=hour;
  if (!checked || checked>now || now-checked>=12*hour) return true;
  return opening && new Date(checked).toDateString()!==new Date(now).toDateString();
}
export function shouldNotify(version,reminder,now) {
  return reminder?.version!==version || (reminder.until!==0 && !(reminder.until>now));
}


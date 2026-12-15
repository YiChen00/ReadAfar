// Only the fixed HTTPS release API and its official asset CDN are used.
// No code is evaluated from the network. Bytes are validated before any disk changes.
import {endpoint,fetchRelease,isNewer,packageInfo} from './releases.mjs';

export const sources=['https://api.github.com/*','https://release-assets.githubusercontent.com/*'];
const assets=endpoint.slice(0,-'latest'.length)+'assets/';
const limit=8*1024*1024;
const decoder=new TextDecoder('utf-8',{fatal:true});
export const indexName='update-files.json';
export const parse=bytes=>JSON.parse(decoder.decode(bytes));
export async function hash(bytes) {
  const result=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
  return Array.from(result,n=>n.toString(16).padStart(2,'0')).join('');
}
const roots=['open.js','theme.js','app.mjs','index.html','style.css','CREDITS.txt','安装与使用.html','manifest.json','data/words.tsv'];
export function validPath(name) {
  return roots.includes(name) || (name.length<=96 && !/\/(?:con|prn|aux|nul|com\d|lpt\d)\./i.test(name) &&
    /^(?:lib\/[a-z][a-z0-9_-]*\.mjs|assets\/[a-z][a-z0-9_-]*\.(?:png|jpg))$/.test(name));
}
export function inventory(bytes,version) {
  const idx=parse(bytes);
  if (idx?.format!==1 || idx.version!==version || !idx.files || Array.isArray(idx.files)) throw Error('更新清单版本不符。');
  const files=Object.entries(idx.files);
  if (files.length>127 || files.some(([n,h])=>!validPath(n)||typeof h!=='string'||!/^[a-f0-9]{64}$/.test(h)) ||
      [...roots,'lib/installer.mjs','lib/update-state.mjs','lib/update-files.mjs','lib/update-package.mjs',
       'lib/updates.mjs','lib/favorites.mjs','lib/backup.mjs','assets/icon128.png'].some(n=>!Object.hasOwn(idx.files,n))) {
    throw Error('更新清单含有未知路径或缺少必要文件。');
  }
  return idx.files;
}

async function bounded(stream,size) {
  if (!stream || !Number.isSafeInteger(size) || size<1 || size>limit) throw Error('安装包大小异常。');
  const data=new Uint8Array(size),reader=stream.getReader();
  let offset=0;
  try {
    while (true) {
      const {value,done}=await reader.read();
      if (done) break;
      if (value.byteLength>size-offset) throw Error('文件超出声明大小。');
      data.set(value,offset);
      offset+=value.byteLength;
    }
    if (offset!==size) throw Error('文件下载或解压不完整。');
    return data;
  } finally { await reader.cancel().catch(()=>{}); }
}

// Read only the simple, single-disk ZIP emitted by checks/build.py. No extract-to-path,
// links, unbounded inflation, descriptors, comments, ZIP64 or nested archives.
export async function unpackZip(bytes) {
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const u16=i=>view.getUint16(i,true),u32=i=>view.getUint32(i,true);
  const end=bytes.length-22,files=new Map();
  function guard(ok) { if (!ok) throw Error('安装包格式或路径不正确，已停止更新。'); }
  guard(end>=0 && bytes.length<=limit && u32(end)===0x06054b50 && !u32(end+4) && !u16(end+20));
  const count=u16(end+10),central=u32(end+16);
  guard(count>0 && count<=128 && count===u16(end+8) && central+u32(end+12)===end);
  let pos=central,total=0,offset=0;
  for (let i=0;i<count;i++) {
    guard(pos+46<=end && u32(pos)===0x02014b50);
    const flags=u16(pos+8),method=u16(pos+10),size=u32(pos+24),packed=u32(pos+20),len=u16(pos+28);
    const type=(u32(pos+38)>>>16)&0xf000;
    total+=size;
    guard((type===0 || type===0x8000) && !(u32(pos+38)&0x10) && (flags&~0x800)===0 &&
      (method===0 || method===8) && size>0 && size<=limit && total<=2*limit && len>0 && len<=160 &&
      !u32(pos+30) && !u16(pos+34) && pos+46+len<=end && u32(pos+42)===offset);
    const name=decoder.decode(bytes.subarray(pos+46,pos+46+len));
    guard((name===indexName || validPath(name)) && !files.has(name));
    const start=offset+30+len;
    guard(start+packed<=central && u32(offset)===0x04034b50 && u16(offset+6)===flags &&
      u16(offset+8)===method && u32(offset+14)===u32(pos+16) && u32(offset+18)===packed &&
      u32(offset+22)===size && u16(offset+26)===len && !u16(offset+28) &&
      decoder.decode(bytes.subarray(offset+30,start))===name);
    const content=bytes.subarray(start,start+packed);
    const data=method===0 ? content : await bounded(new Blob([content]).stream()
      .pipeThrough(new DecompressionStream('deflate-raw')),size);
    guard(data.length===size);
    files.set(name,data);
    pos+=46+len;
    offset=start+packed;
  }
  guard(offset===central && pos===end && files.has(indexName));
  return files;
}

export async function verifyPackage(bytes,asset,version,current) {
  if (bytes.length!==asset.size || await hash(bytes)!==asset.hash) throw Error('安装包 SHA-256 校验失败，未写入文件。');
  const files=await unpackZip(bytes);
  const next=inventory(files.get(indexName),version);
  if (Object.keys(next).length+1!==files.size) throw Error('安装包与文件清单不符。');
  for (const [name,digest] of Object.entries(next)) {
    if (!files.has(name) || await hash(files.get(name))!==digest) throw Error('安装包中的文件校验未通过。');
  }
  const manifest=parse(files.get('manifest.json'));
  // Unattended permission or identity changes are not supported, even for a valid ZIP.
  // Edge returns manifest keys in canonical order, not the order in the ZIP.
  const canonical=(_,v)=>v && typeof v==='object' && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])) : v;
  const policy=({version,description,version_name,...rest})=>JSON.stringify(rest,canonical);
  if (manifest.name!=='ReadAfar' || manifest.manifest_version!==3 || manifest.version!==version ||
      !isNewer(version,current.version) || policy(manifest)!==policy(current)) {
    throw Error('新版变更了扩展配置或权限，需先到发行页核对后手动更新。');
  }
  return files;
}

export async function downloadPackage(selection,current,request=fetch,expectedAsset) {
  // Local cache and the dialog are hints only. Recheck version, asset identity and digest.
  const release=await fetchRelease(request);
  const info=packageInfo(release.tag),asset=release.asset;
  if (!release.matched || !asset || info?.version!==selection || !isNewer(selection,current.version))
    throw Error('正式版已变更或缺少校验值，请重新检查更新。');
  if (expectedAsset && ['id','size','hash'].some(key=>asset[key]!==expectedAsset[key]))
    throw Error('安装包在确认后发生了变化，请重新检查更新。');
  if (asset.size>limit) throw Error('安装包过大，请前往发行页核对。');
  const url=assets+asset.id;
  const res=await request(url,{headers:{Accept:'application/octet-stream'},credentials:'omit',cache:'no-store',
    referrerPolicy:'no-referrer',redirect:'follow',signal:AbortSignal.timeout(60000)});
  if (res.status!==200 || (res.url!==url && new URL(res.url).origin!=='https://release-assets.githubusercontent.com'))
    throw Error('无法从 GitHub 获取正式安装包，请稍后重试。');
  return verifyPackage(await bounded(res.body,asset.size),asset,selection,current);
}

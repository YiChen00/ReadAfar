import {hash,indexName,inventory,parse,validPath} from './update-package.mjs';

async function location(root,name) {
  if (name!==indexName && !validPath(name)) throw Error('未知的安装路径。');
  const parts=name.split('/');
  return parts.length===1?[root,name]:[await root.getDirectoryHandle(parts[0]),parts[1]];
}
async function read(root,name) {
  const [parent,leaf]=await location(root,name);
  try {
    const file=await (await parent.getFileHandle(leaf)).getFile();
    if (file.size>8*1024*1024) throw Error('文件过大，请核对原安装目录。');
    return new Uint8Array(await file.arrayBuffer());
  } catch(e) {
    if (e.name==='NotFoundError') return null;
    throw e;
  }
}
async function write(handle,content) {
  const stream=await handle.createWritable();
  try {
    await stream.write(content);
    await stream.close();
  } catch(e) {
    await stream.abort().catch(()=>{});
    throw e;
  }
}
async function replace(root,name,content,digest) {
  const [parent,leaf]=await location(root,name);
  await write(await parent.getFileHandle(leaf,{create:true}),content);
  if (await hash(await read(root,name))!==digest) throw Error('写入后的文件与安装包不符。');
}
async function digestAt(root,name) {
  const bytes=await read(root,name);
  return bytes===null?null:hash(bytes);
}

// A second copy can have the very same manifest. Prove the chosen folder is
// actually served by this extension ID before accepting it, then remove the nonce.
export async function identify(root,versions) {
  const fail='请选择 Edge 实际加载的 ReadAfar 文件夹，里面应直接包含 manifest.json。';
  const data=await read(root,'manifest.json');
  if (!data) throw Error(fail);
  const m=parse(data);
  if (m.name!=='ReadAfar' || m.manifest_version!==3 || !versions.includes(m.version)) throw Error(fail);
  const marker='readafar-'+crypto.randomUUID()+'.txt',token=crypto.randomUUID();
  const probe=await root.getFileHandle(marker,{create:true});
  try {
    await write(probe,token);
    let found=false;
    try {
      const response=await fetch(chrome.runtime.getURL(marker),{cache:'no-store'});
      found=response.ok && await response.text()===token;
    } catch { /* A different copy is not the active extension. */ }
    if (!found) throw Error(fail);
  } finally { await root.removeEntry(marker); }
}

// The installed inventory protects local changes. Never delete extra files or touch
// existing untracked paths. Write the version-bearing manifest last.
export async function planChanges(root,files,version) {
  const raw=await read(root,indexName);
  if (!raw) throw Error('当前目录没有更新清单，请确认已完整安装支持自动更新的版本。');
  const previous=inventory(raw,version);
  const changes=[];
  const tracked=Object.keys(previous);
  if (tracked.some(name=>!files.has(name))) throw Error('安装包缺少原有组件，已停止更新。');
  const ordered=[...files.keys()].filter(n=>n!==indexName && n!=='manifest.json').concat(indexName,'manifest.json');
  for (const name of ordered) {
    const before=await read(root,name);
    const oldHash=before===null?null:await hash(before),newHash=await hash(files.get(name));
    const expected=name===indexName?await hash(raw):previous[name]??null;
    if (oldHash!==expected) throw Error('检测到本地改动，已停止覆盖。请先保留或核对 '+name+'。');
    if (oldHash!==newHash) changes.push({name,before,oldHash,newHash});
  }
  if (changes.at(-1)?.name!=='manifest.json') throw Error('安装清单未更新。');
  return changes;
}

export async function rollback(root,changes) {
  const errors=[];
  for (const {name,before,oldHash,newHash} of [...changes].reverse()) {
    try {
      const current=await digestAt(root,name);
      if (current===oldHash) continue;
      // Do not undo an external edit made after the operation began.
      if (current!==newHash && !(before===null && current===await hash(new Uint8Array()))) throw Error();
      if (before===null) {
        const [parent,leaf]=await location(root,name);
        await parent.removeEntry(leaf);
      } else {
        if (await hash(before)!==oldHash) throw Error();
        await replace(root,name,before,oldHash);
      }
    } catch { errors.push(name); }
  }
  if (errors.length) throw Error('未能完整还原文件，请保留原目录并重试恢复。涉及 '+errors.join('、'));
}

export async function commit(root,files,changes,progress) {
  for (const [i,{name,oldHash,newHash}] of changes.entries()) {
    if (await digestAt(root,name)!==oldHash) throw Error('更新期间文件发生变化，已停止覆盖。');
    await replace(root,name,files.get(name),newHash);
    progress(i+1,changes.length);
  }
}

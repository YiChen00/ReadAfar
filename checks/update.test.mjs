import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {crc32} from 'node:zlib';
import {downloadPackage,hash,indexName,inventory,unpackZip,validPath,verifyPackage} from '../lib/update-package.mjs';
import {snapshot,protectData} from '../lib/installer.mjs';
import {planChanges} from '../lib/update-files.mjs';
import {endpoint,packageInfo,readRelease} from '../lib/releases.mjs';

const read=name=>readFileSync(new URL('../'+name,import.meta.url));
const current=JSON.parse(read('manifest.json')),version='3.2.1';
const index=inventory(read(indexName),current.version);
const data=new Map(Object.keys(index).map(k=>[k,read(k)]));
data.set(indexName,read(indexName));
const json=o=>Buffer.from(JSON.stringify(o));
const info=packageInfo('v'+version);
const asset={id:11,name:info.file,browser_download_url:info.url,state:'uploaded',digest:'sha256:'+'a'.repeat(64),size:4000};
const api={tag_name:'v'+version,draft:false,prerelease:false,assets:[asset]};
test('GitHub auto-install requires an exact, unique release and SHA-256, with no untrusted URL',()=>{
  assert.equal(readRelease(api).asset.hash,'a'.repeat(64));
  assert.equal(readRelease({...api,assets:[asset,asset]}).matched,false);
  for(const change of [{id:-1},{id:'n'},{digest:undefined},{digest:'sha256:bad'},{name:'update.zip'},
    {browser_download_url:info.url+'?x'},{state:'new'}])
    assert.equal(readRelease({...api,assets:[{...asset,...change}]}).asset,undefined);
});
test('checked-in inventory matches every installed byte and excludes non-runtime paths',async()=>{
  for(const [name,digest] of Object.entries(index)) assert.equal(await hash(data.get(name)),digest,name);
  for(const name of ['../x','foo/../open.js','lib\\test.mjs','lib/../a.mjs','/index.html','assets/C:xx.jpg',
    'lib/con.mjs','lib/COM1.mjs','lib/a.mjs:run','checks/edge-check.cjs','a.exe','README.md','docs/abc.txt',
    'lib/a.MJS','.git/config','profile.json','data/backup.json']) assert.equal(validPath(name),false,name);
});

function memory(seed) {
  const db=new Map(Object.entries(seed));
  return {db,getItem:k=>db.get(k)??null,setItem:(k,v)=>db.set(k,v),removeItem:k=>db.delete(k)};
}
const original={
  'folio.favorites':JSON.stringify([{source:'bbc',title:'Old Article',url:'https://www.bbc.com/news/item',day:'2026-12-14'}]),
  'readafar.words':JSON.stringify({groups:[{id:'abc',name:'Set'}],items:[{text:'learn',gloss:'学习',group:'abc'}]}),
  'readafar.sentences':JSON.stringify([{text:'I read.',gloss:'我阅读。'}]),
  'folio.theme':'night','folio.palette':'slate','readafar.autoCheck':'false','readafar.reminder':'{"version":"1.2.0","until":0}'
};
test('update snapshots keep legacy data and preferences but omit API credentials and unrelated data',()=>{
  const s=memory({...original,key:'PRIVATE','readafar.updates':'PRIVATE'}),saved=snapshot(s);
  assert.doesNotMatch(JSON.stringify(saved),/PRIVATE/);
  assert.equal(protectData(s,saved),false);
  const restored=memory({});
  assert.equal(protectData(restored,saved),true);
  assert.deepEqual(Object.fromEntries(restored.db),original);
  assert.throws(()=>snapshot(memory({...original,'readafar.words':'?'})),/收藏/);
});
test('restore merges missing records without overwriting newer user changes',()=>{
  const saved=snapshot(memory(original));
  const latest=memory({'folio.theme':'day','readafar.words':JSON.stringify([{text:'read',gloss:'阅读'}])});
  protectData(latest,saved);
  assert.equal(latest.getItem('folio.theme'),'day');
  const words=JSON.parse(latest.getItem('readafar.words'));
  assert.deepEqual(words.items.map(w=>w.text),['read','learn']);
  assert.equal(words.groups[0].name,'Set');
});

// Small stored ZIP writer for intentionally invalid archives, independent from build.py.
function zip(entries) {
  const body=[],central=[];
  let offset=0;
  for (const [name,bytes] of entries) {
    const n=Buffer.from(name),h=Buffer.alloc(30),record=Buffer.alloc(46);
    h.writeUInt32LE(0x04034b50);h.writeUInt16LE(20,4);h.writeUInt16LE(0x800,6);
    h.writeUInt32LE(crc32(bytes),14);h.writeUInt32LE(bytes.length,18);h.writeUInt32LE(bytes.length,22);
    h.writeUInt16LE(n.length,26);
    record.writeUInt32LE(0x02014b50);h.copy(record,6,4,30);record.writeUInt32LE(offset,42);
    body.push(h,n,bytes);central.push(record,n);
    offset+=h.length+n.length+bytes.length;
  }
  const end=Buffer.alloc(22),dir=Buffer.concat(central);
  end.writeUInt32LE(0x06054b50);end.writeUInt16LE(entries.length,8);end.writeUInt16LE(entries.length,10);
  end.writeUInt32LE(dir.length,12);end.writeUInt32LE(offset,16);
  return Buffer.concat([...body,dir,end]);
}
async function fixture(extra={}) {
  const next=new Map(data);
  next.set('manifest.json',json({...current,version,...extra}));
  next.set(indexName,json({format:1,version,files:{...index,'manifest.json':await hash(next.get('manifest.json'))}}));
  return next;
}
async function check(next) {
  const bytes=zip([...next]);
  return verifyPackage(bytes,{size:bytes.length,hash:await hash(bytes)},version,current);
}
test('reject traversal, duplicate paths, ZIP bombs, links, corrupt headers and truncation',async()=>{
  const entry=[indexName,Buffer.from('{}')];
  for(const name of ['../x','lib/a\\b.mjs','hidden.ps1',indexName])
    await assert.rejects(unpackZip(zip([entry,[name,Buffer.from('1')]])));
  for (const edit of [(b,c)=>b.writeUInt32LE(0xa0000000,c+38),(b,c)=>b.writeUInt32LE(0xffffffff,c+24),
    b=>b.writeUInt32LE(0,0),b=>b[31]^=1]) {
    const bytes=zip([entry]);edit(bytes,bytes.readUInt32LE(bytes.length-6));
    await assert.rejects(unpackZip(bytes));
  }
  await assert.rejects(unpackZip(new Uint8Array(9)));
});
test('valid runtime accepted, permission, identity and installed-version changes rejected',async()=>{
  assert.ok((await check(await fixture())).has('manifest.json'));
  for (const bad of [{name:'Other'},{permissions:['tabs']},{key:'new'},{version:current.version},
    {background:{service_worker:'other.js'}},{content_scripts:[]}]){
    await assert.rejects(check(await fixture(bad)),/权限/);
  }
  const bad=await fixture();bad.set('app.mjs',Buffer.from('test'));
  await assert.rejects(check(bad),/校验/);
});
test('local modifications, missing entries and new file collisions stop a write plan',async()=>{
  function fake(db,parent='') {
    return {async getDirectoryHandle(name){return fake(db,name+'/')},async getFileHandle(name){
      const value=db.get(parent+name);
      if(!value)throw new DOMException('missing','NotFoundError');
      return {getFile:()=>new Blob([value])};
    }};
  }
  const next=await fixture();
  assert.deepEqual((await planChanges(fake(data),next,current.version)).map(x=>x.name),[indexName,'manifest.json']);
  const mod=new Map(data);mod.set('style.css',Buffer.from('user style'));
  await assert.rejects(planChanges(fake(mod),next,current.version),/改动/);
  mod.set('style.css',data.get('style.css'));mod.set('lib/new.mjs',Buffer.from('mine'));
  next.set('lib/new.mjs',Buffer.from('release'));
  await assert.rejects(planChanges(fake(mod),next,current.version),/改动/);
  next.delete('index.html');
  await assert.rejects(planChanges(fake(data),next,current.version),/缺少/);
});
test('re-fetch official metadata before write and stop on changed versions, bad origin or length',async()=>{
  let requests=0;
  const request=async(url,params)=>{
    requests++;
    assert.equal(params.credentials,'omit');
    if (url===endpoint) return Response.json(api);
    assert.equal(url,endpoint.replace('latest','assets/11'));
    return {status:200,url:'https://not-github.invalid/z'};
  };
  await assert.rejects(downloadPackage('1.4.0',current,request),/变更/);
  assert.equal(requests,1);
  await assert.rejects(downloadPackage(version,current,request,{...readRelease(api).asset,id:12}),/变化/);
  assert.equal(requests,2);
  await assert.rejects(downloadPackage(version,current,request),/GitHub/);
  await assert.rejects(downloadPackage(version,current,async url=>url===endpoint?Response.json(api):
    {status:200,url,body:new Blob(['short']).stream()}),/不完整/);
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {checkDue,endpoint,fetchRelease,isNewer,packageInfo,readRelease,shouldNotify} from '../lib/releases.mjs';
import {makeBackup,mergeBackup,parseBackup} from '../lib/backup.mjs';
import {unpack} from '../lib/favorites.mjs';

const info=packageInfo('v1.10.0');
const asset={name:info.file,state:'uploaded',size:562900,browser_download_url:info.url};
const release={tag_name:'v1.10.0',draft:false,prerelease:false,body:'## Hello',assets:[asset]};
test('stable release versions compare numerically, with optional fourth component',()=>{
  assert.ok(isNewer('1.10.0','1.9.9'));
  assert.ok(isNewer('2.0.0','1.99.0'));
  assert.ok(isNewer('1.2.0.1','1.2.0'));
  for(const v of ['1.2.0','1.2.0.0','1.1.11','2.3.0-beta','99.0','65536.0.1','2.00.0','2.1.0/other',null])
    assert.equal(isNewer(v,'1.2.0'),false);
  assert.equal(packageInfo('v2.0.0?x'),null);
});
test('only published full releases and exact uploaded assets from this repository qualify',()=>{
  assert.deepEqual(readRelease(release),{tag:'v1.10.0',notes:'## Hello',matched:true});
  for(const changes of [{prerelease:true},{draft:true},{tag_name:'v2.0.0-rc1'},{tag_name:'../2.0.0'},{assets:null}])
    assert.throws(()=>readRelease({...release,...changes}));
  for(const changes of [{name:'ReadAfar-GitHub-v1.10.0.zip'},{state:'open'},{size:0},
    {browser_download_url:info.url+'?redirect'},{browser_download_url:info.url.replace('YiChen00','other')}])
    assert.equal(readRelease({...release,assets:[{...asset,...changes}]}).matched,false);
  assert.equal(readRelease({...release,assets:[],body:'X'.repeat(5000)}).notes.length,4000);
});
test('requests omit credentials, body, referrer and cache, fail closed on HTTP errors',async()=>{
  const r=await fetchRelease(async (url,options)=>{
    assert.equal(url,endpoint);
    assert.equal(url,'https://api.github.com/repos/YiChen00/ReadAfar/releases/latest');
    assert.equal(options.credentials,'omit');
    assert.equal(options.cache,'no-store');
    assert.equal(options.referrerPolicy,'no-referrer');
    assert.equal(options.redirect,'error');
    assert.equal(options.body,undefined);
    assert.deepEqual(Object.keys(options.headers),['Accept']);
    return Response.json(release);
  });
  assert.ok(r.matched);
  for(const status of [403,404,429,500]) await assert.rejects(fetchRelease(async()=>new Response('',{status})));
});
test('first open on a new date, 12h checks, failure cooldown and skipped or postponed versions',()=>{
  const now=new Date(2026,11,16,0,15).getTime(), hour=3600000;
  assert.equal(checkDue({},now),true);
  assert.equal(checkDue({checked:now-hour},now,true),true);
  assert.equal(checkDue({checked:now-hour},now,false),false);
  assert.equal(checkDue({checked:now-12*hour},now),true);
  assert.equal(checkDue({checked:now-1},now,true),false);
  assert.equal(checkDue({failed:now-3000},now,true),false);
  assert.ok(checkDue({failed:now-hour,checked:now-2*hour},now));
  for(const until of [0,now+1]){
    const rem={version:'1.3.0',until};
    assert.equal(shouldNotify('1.3.0',rem,now),false);
    assert.ok(shouldNotify('1.3.1',rem,now));
  }
  assert.ok(shouldNotify('1.3.0',{version:'1.3.0',until:now},now));
});

function memory(data={}) {
  const m=new Map(Object.entries(data));
  return {m,getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};
}
const article={source:'bbc',title:'Hello world',url:'https://www.bbc.com/news/1234',day:'2026-12-15'};
const source=memory({
  'folio.favorites':JSON.stringify([{...article,body:'PRIVATE',url:article.url+'?secret#fragment'}]),
  'readafar.words':JSON.stringify({groups:[{id:'a',name:'This Week'},{id:'b',name:'Exam'}],
    items:[{text:'read',gloss:'阅读',group:'a'},{text:'learn',gloss:'学习',group:'b'}]}),
  'readafar.sentences':JSON.stringify([{text:'We love to read.',gloss:'我们喜欢阅读。'}]),
  'folio.palette':'sepia','readafar.updates':'PRIVATE','unrelated':'secret'
});
test('favorite backup round trips old articles, groups and translations, with no extra data',()=>{
  const raw=makeBackup(source), target=memory();
  assert.doesNotMatch(raw,/secret|PRIVATE|fragment|sepia/);
  const data=parseBackup(raw);
  assert.deepEqual(mergeBackup(target,data),{added:4,groups:2});
  assert.deepEqual(mergeBackup(target,data),{added:0,groups:0});
  assert.deepEqual(JSON.parse(makeBackup(target)).data,JSON.parse(raw).data);
  assert.deepEqual(JSON.parse(target.getItem('folio.favorites')),[article]);
});
test('merge preserves local duplicates, matches group names and remaps conflicting IDs',()=>{
  const target=memory({'readafar.words':JSON.stringify({
    groups:[{id:'x',name:'this week'},{id:'b',name:'School'}],items:[{text:'READ',gloss:'本地',group:'b'}]
  })});
  const parsed=parseBackup(makeBackup(source));
  parsed.word.items.set('hello',{text:'hello',gloss:'你好',group:'a'});
  mergeBackup(target,parsed);
  const words=unpack('word',target.getItem('readafar.words'));
  assert.equal(words.groups.size,3);
  assert.equal(words.items.get('read').gloss,'本地');
  assert.equal(words.items.get('read').group,'b');
  assert.equal(words.items.get('hello').group,'x');
  assert.equal(words.groups.get(words.items.get('learn').group),'Exam');
  assert.notEqual(words.items.get('learn').group,'b');
});
test('malformed, hostile or ambiguous backups fail before storage writes',()=>{
  for(const mutate of [
    b=>b.schema=9,b=>delete b.data.sentence,b=>b.data.article.items[0].url='https://www.bbc.com.invalid/',
    b=>b.data.word.items[0].group='missing',b=>b.data.word.items.push(b.data.word.items[0]),
    b=>b.data.word.groups[1].name='this week',b=>b.data.word.groups[0].id='*',
    b=>b.data.word.items[1].text=null,b=>b.data.sentence.items[0].gloss={}
  ]) {
    const file=JSON.parse(makeBackup(source));
    mutate(file);
    assert.throws(()=>parseBackup(JSON.stringify(file)));
  }
  assert.throws(()=>parseBackup('{'));
  const corrupt=memory({'readafar.words':'?'});
  assert.throws(()=>mergeBackup(corrupt,parseBackup(makeBackup(source))));
  assert.equal(corrupt.m.size,1);
});
test('out-of-space midway through merge restores all previous storage keys and values',()=>{
  const target=memory({'readafar.words':'[{"text":"original","gloss":"原文"}]','folio.theme':'day'});
  const before=new Map(target.m);
  target.setItem=(k,v)=>{if(k==='readafar.sentences')throw Error('quota');target.m.set(k,v);};
  assert.throws(()=>mergeBackup(target,parseBackup(makeBackup(source))),/撤销/);
  assert.deepEqual(target.m,before);
});


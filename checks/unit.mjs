import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const base=fs.existsSync(new URL('../manifest.json',import.meta.url))?'../':'../ReadAfar/';
const {offsetDay,ymd,localDay,sentences,words,countWords,lookup}=await import(base+'lib/text.mjs');
const {archives,interleave,sources}=await import(base+'lib/sources.mjs');
const {publicationDay,indexHosts}=await import(base+'lib/publishers.mjs');
const {bookmark}=await import(base+'lib/favorites.mjs');
const {splitBytes,translateBatch}=await import(base+'lib/translate.mjs');

const read=rel=>fs.readFileSync(new URL(rel,import.meta.url),'utf-8');
const dict=new Map(read(base+'data/words.tsv').trim().split(/\r?\n/).map(line=>line.split('\t')));
const json=JSON.parse(read(base+'manifest.json'));

test('narrow manifest, no storage or browsing history permissions',()=>{
 assert.equal(json.manifest_version,3);
 const declared=new Set(Object.values(sources).flatMap(pub=>[...indexHosts(pub)]).map(host=>'https://'+host+'/*'));
 assert.deepEqual(new Set(json.host_permissions),declared);
 assert.equal(json.host_permissions.some(host=>host.includes('*.')),false);
 for(const site of declared)assert.ok(json.content_security_policy.extension_pages.includes(site.slice(0,-2)));
 assert.deepEqual(json.optional_host_permissions,['https://api.mymemory.translated.net/*',
   'https://api.cognitive.microsofttranslator.com/*','https://api.github.com/*','https://release-assets.githubusercontent.com/*']);
 const github=json.content_security_policy.extension_pages.split(/\s+/).filter(v=>v.includes('github'));
 assert.deepEqual(github,['https://api.github.com/repos/YiChen00/ReadAfar/releases/latest',
   'https://api.github.com/repos/YiChen00/ReadAfar/releases/assets/','https://release-assets.githubusercontent.com']);
 assert.equal(json.permissions,undefined);
 assert.equal(json.content_scripts,undefined);
 for(const i of Object.values(json.icons))assert.ok(fs.statSync(new URL(base+i,import.meta.url)).size>180);
});
test('publisher day preserved over leap days, DST, and year transitions',()=>{
 for(const day of ['2024-02-29','2026-03-08','2025-11-02','2025-12-31']) {
  assert.equal(ymd(localDay(day)),day);
  assert.equal(offsetDay(offsetDay(day,1),-1),day);
 }
 assert.equal(offsetDay('2024-03-01',-1),'2024-02-29');
 assert.equal(offsetDay('2025-12-31',1),'2026-01-01');
 const jobs=archives('2025-03-04','2026-12-14').map(x=>x.url);
 assert.ok(jobs.includes('https://www.theguardian.com/science/2025/mar/04/all'));
 assert.ok(jobs.includes('https://www.livescience.com/archive/2025/03'));
 assert.ok(jobs.includes('https://www.independent.co.uk/archive/2025-03-04'));
 assert.equal(new Set(jobs).size,11);
});
test('title and URL deduplication while balancing publications',()=>{
 const all=[['guardian','t1','u1'],['guardian','t2','u2'],['live','t3','u3'],['indy','t4','u4'],['indy','T3?','u5'],['indy','t6','u4']].map(([source,title,url],i)=>({source,title,url,priority:10-i}));
 assert.deepEqual(interleave(all).map(x=>x.url),['u1','u3','u4','u2']);
});
test('initials, titles, decimals, contractions and paragraph boundaries',()=>{
 assert.deepEqual(sentences(['Dr. A. Lee saw 3.14 times as much rain. They agreed.',"U.S. cities also changed. It's clear!"]),['Dr. A. Lee saw 3.14 times as much rain.','They agreed.','U.S. cities also changed.',"It's clear!"]);
 assert.equal(countWords("It's an evidence-based plan."),4);
});
test('long articles remain a continuous sequence of sentences',()=>{
 const paragraphs=Array.from({length:200},(_,i)=>'In paragraph '+i+' students discussed the results. A new sentence followed.');
 const output=sentences(paragraphs);
 assert.equal(output.length,400);
 assert.equal(output.join(' '),paragraphs.join(' '));
});
test('dictionary coverage and inflections',()=>{
 assert.equal(dict.size,14588);
 for(const word of 'Research students are reading a book.'.match(words))assert.ok(lookup(dict,word),word);
 for(const word of ['haven’t','children','students','worked','cities','running','largest','earlier','school-based'])assert.ok(lookup(dict,word),word);
 assert.equal(lookup(dict,'xyzzynonword'),null);
});
test('UTF-8 chunking respects the MyMemory request byte limit',()=>{
 const s='An example of a very long reading sentence — where é and ä appear together. '.repeat(24)+'界'.repeat(720);
 const chunks=splitBytes(s);
 assert.ok(chunks.every(line=>Buffer.byteLength(line)<=485));
 assert.equal(chunks.join('').replace(/\s/g,''),s.replace(/\s/g,''));
});
test('pre-cancelled translation sends nothing',async()=>{
 const c=new AbortController();c.abort();
 await assert.rejects(translateBatch(['Do not send.'],{mode:'memory'},c.signal),{name:'AbortError'});
});
test('stop when the number of responses differs from the request',async()=>{
 const saved=globalThis.fetch;
 try {
  globalThis.fetch=async()=>Response.json([{translations:[{text:'一条'}]}]);
  await assert.rejects(translateBatch(['A line.','Another line.'],{mode:'azure',key:'test-only'},new AbortController().signal),/句数/);
 } finally { globalThis.fetch=saved; }
});

test('21 publications, bounded feed dates and metadata-only WordPress queries',()=>{
 const day='2026-12-14', jobs=archives(day,day);
 assert.equal(Object.keys(sources).length,21);
 assert.deepEqual(new Set(jobs.map(j=>j.source)),new Set(Object.keys(sources)));
 assert.equal(jobs.length,new Set(jobs.map(j=>j.url)).size);
 for(const j of jobs){
   const url=new URL(j.url);
   assert.ok(json.host_permissions.includes(url.origin+'/*'));
   if(j.type==='wordpress') assert.equal(url.searchParams.get('_fields'),'date,title,link,word_count,wordCount');
 }
 assert.ok(archives('2026-11-15',day).some(j=>j.source==='bbc'));
 assert.ok(!archives('2026-11-14',day).some(j=>j.type==='feed'));
 assert.ok(archives('2024-02-29',day).some(j=>j.url.includes('/2024/02/29/')));
});
test('use the local publication day, including midnight and daylight saving',()=>{
 assert.equal(publicationDay('2026-04-05T00:12:00Z','America/New_York'),'2026-04-04');
 assert.equal(publicationDay('Mon, 15 Jun 2026 23:42:00 GMT','Europe/London'),'2026-06-16');
 assert.equal(publicationDay('2026-12-14T02:03:04','America/New_York'),'2026-12-14');
 assert.equal(publicationDay('not a date','Europe/London'),'');
});
test('star records strip all text, tracking, credentials and non-publisher hosts',()=>{
 const b={source:'bbc',day:'2026-12-14',title:'A story about language and culture',url:'https://www.bbc.com/news/1234'};
 assert.deepEqual(bookmark({...b,url:b.url+'?utm_source=test#abc',paras:['secret'],translation:'secret'}),b);
 for(const url of ['https://www.bbc.com.attacker.example/news','https://user@www.bbc.com/path','javascript:void(0)','http://www.bbc.com/']) assert.equal(bookmark({...b,url}),null);
 assert.equal(bookmark({...b,source:'paste'}),null);
});

const {makeWord,wordName}=await import(base+'lib/word.mjs');
const {translateAll}=await import(base+'lib/download.mjs');
test('Word export rejects missing translations and escapes XML and unsafe filenames',async()=>{
 const item={title:'<a>/b?* "c" : d',day:'2026-11-23',lines:['One & two <three>\0','The end.']};
 assert.throws(()=>makeWord({...item,translations:['一']}),/缺少/);
 assert.throws(()=>makeWord({...item,translations:['一','  ']}),/缺少/);
 const blob=makeWord(item),text=await blob.text();
 assert.ok(text.includes('One &amp; two &lt;three&gt;</w:t>') && text.includes('word/document.xml'));
 assert.ok(!/[<>:"/\\|?*]/.test(wordName(item,false)));
});
test('bilingual export reuses existing aligned answers and stops on cancellation or failure',async()=>{
 const called=[],engine={mode:'edge',session:{async translate(s){called.push(s);return '译文'+s;}}};
 const c=new AbortController(),items=['One','Two','Three'];
 const out=await translateAll(items,new Map([[1,'已有']]),engine,c.signal,()=>{});
 assert.deepEqual(called,['One','Three']);
 assert.deepEqual(out,['译文One','已有','译文Three']);
 engine.session.translate=async()=>{throw Error('quota');};
 await assert.rejects(translateAll(items,null,engine,c.signal,()=>{}),/quota/);
 c.abort();
 await assert.rejects(translateAll(items,null,engine,c.signal,()=>{}),{name:'AbortError'});
});

const {wordRange,inRange}=await import(base+'lib/lengths.mjs');
const {publishedWords}=await import(base+'lib/sources.mjs');
test('inclusive custom English word bounds, blank fields, invalid inputs and unknown counts',()=>{
  assert.equal(wordRange('',''),null);
  assert.equal(wordRange('0',''),null);
  assert.ok(inRange(undefined,null));
  for(const n of [300,301,499,500]) assert.ok(inRange(n,wordRange('300','500')));
  for(const n of [0,-1,299,501,null,undefined,NaN,Infinity]) assert.ok(!inRange(n,wordRange('300','500')));
  assert.ok(inRange(550,wordRange('550','550')));
  assert.ok(inRange(10000,wordRange('501','')));
  assert.ok(inRange(1,wordRange('',300)));
  assert.ok(!inRange(undefined,wordRange('',500)));
  for(const [lo,hi] of [['501','500'],['-20','100'],['','0'],['3.5','6'],['1e3',''],['0','4.0'],['1','9007199254740992']])
    assert.throws(()=>wordRange(lo,hi));
});
test('publisher word counts accept whole positive numbers, never infer from reading time or junk',()=>{
  for(const v of ['1,258',' 1258 ',1258]) assert.equal(publishedWords(v),1258);
  for(const v of ['',undefined,'3 min read',0,'0','-2','1,0','3.5',NaN,{},'500+','12 KB'])
    assert.equal(publishedWords(v),undefined);
});

test('manifest and toolbar share fixed icons, with support entirely local until link activation',()=>{
 assert.deepEqual(json.action.default_icon,json.icons);
 for(const [px,file] of Object.entries(json.icons)){
   const png=fs.readFileSync(new URL(base+file,import.meta.url));
   assert.equal(png.readUInt32BE(16),Number(px));
   assert.equal(png.readUInt32BE(20),Number(px));
   assert.equal(png[25],2,'opaque RGB');
 }
 const markup=read(base+'index.html');
 assert.doesNotMatch(markup,/landscape|assets\/mark|<img[^>]*src="https?:/);
 assert.doesNotMatch(read(base+'theme.js'),/setIcon|brand-mark|app-icon/);
 assert.doesNotMatch(read(base+'open.js'),/setIcon/);
 assert.match(markup,/<section id="reader-support"[^>]* hidden>/);
 assert.ok(markup.indexOf('id="reader-support"')<markup.indexOf('id="shelf"'));
 for(const file of ['alipay.jpg','wechat.jpg']){
   const bytes=fs.readFileSync(new URL(base+'assets/'+file,import.meta.url));
   assert.equal(bytes.readUInt16BE(0),0xffd8);
 }
});

test('toolbar uses icon-only actions and one native radio group for three reading modes',()=>{
 const markup=read(base+'index.html');
 const header=markup.split('<header class="bar">')[1].split('</header>')[0];
 const tools=[...header.matchAll(/<button [^>]*class="iconbtn tool-action"[^>]*>(.*?)<\/button>/g)];
 assert.equal(tools.length,3);
 for(const [i,match] of tools.entries()){
   const name=['粘贴英文','阅读设置','读者支持'][i];
   assert.ok(match[0].includes('title="'+name+'"') && match[0].includes('aria-label="'+name+'"'));
   assert.equal(match[1].replace(/<[^>]*>/g,'').trim(),'');
 }
 const options=[...markup.matchAll(/<input type="radio" name="reading-mode"[^>]*value="([^"]+)"( checked)?>/g)];
 assert.deepEqual(options.map(m=>m[1]),['english','assist','parallel']);
 assert.deepEqual(options.filter(m=>m[2]).map(m=>m[1]),['parallel']);
 assert.doesNotMatch(markup,/id="toggle"/);
});

test('ReadAfar 1.2.1 identity and Word fallback for self-supplied English',async()=>{
 assert.deepEqual([json.name,json.short_name,json.action.default_title,json.version],
   ['ReadAfar','ReadAfar','ReadAfar','1.2.1']);
 const markup=read(base+'index.html');
 assert.match(markup,/<title>ReadAfar<\/title>/);
 assert.match(markup,/拾一页文字，见一方世界/);
 assert.match(markup,/做「ReadAfar」的时候/);
 assert.ok(read(base+'安装与使用.html').includes('ReadAfar-v'+json.version+'.zip'));
 const sample={title:'Reading notes',lines:['This is an example.']};
 assert.equal(wordName(sample,false),'ReadAfar - Reading notes - 英文.docx');
 assert.ok((await makeWord(sample).text()).includes('>ReadAfar</w:t>'));
});

const {unpack,groupName}=await import(base+'lib/favorites.mjs');
test('old article list remains readable and extra data is not persisted',()=>{
 const old={source:'guardian',url:'https://www.theguardian.com/education/example',day:'2025-03-12',title:'Example',body:'Not stored'};
 const db=unpack('article',JSON.stringify([old]));
 assert.equal(db.items.size,1);
 assert.deepEqual(Object.keys(db.items.get(old.url)).sort(),['day','source','title','url']);
 assert.equal(db.groups.size,0);
 assert.throws(()=>unpack('article','{'));
});
test('group names are trimmed, distinct within type, and cannot use reserved labels',()=>{
 const groups=new Map([['id','Test']]);
 for(const s of ['','  ','未分组','全部分组',' test ','x'.repeat(33)])assert.throws(()=>groupName(s,groups));
 assert.equal(groupName('  New    Group  ',groups),'New Group');
 assert.equal(groupName('Test',groups,'id'),'Test');
 assert.equal(unpack('word','[{"text":"Word"},{"text":"word"}]').items.size,1);
});

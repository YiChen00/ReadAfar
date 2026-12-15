import {initDownload} from './lib/download.mjs';
import {initBackup} from './lib/backup.mjs';
import {initUpdates} from './lib/updates.mjs';
import {checkInstalled} from './lib/installer.mjs';
import {initFavorites,readerStar,restoreFavorites,sentenceStar,wordStar} from './lib/favorites.mjs';
import { $, el, icon } from './lib/dom.mjs';
import { initCatalog } from './lib/catalog.mjs';
import { loadBody, sources } from './lib/sources.mjs';
import { words, countWords, lookup, sentences } from './lib/text.mjs';
import { askOrigin, connectLocal, localStatus, services, translateBatch } from './lib/translate.mjs';
import { followReading } from './lib/reading.mjs';

const dictionary=fetch('data/words.tsv').then(r=>r.text())
  .then(t=>new Map(t.trim().split(/\r?\n/).map(l=>l.split('\t')))).catch(()=>new Map());
let size=1;
const readingMode=()=>$('reading-modes').querySelector('input:checked').value;
let engine={mode:'edge'}, device, initializing, reader=null, translation, wordRequest, selectedWord;
let restoreY=0, previousFocus, engineVersion=0;
const receipt=await checkInstalled().catch(()=>({incomplete:true,text:'暂时无法核对上次更新。请保留原目录，在版本更新中检查备份。'}));
if (receipt?.restored) window.dispatchEvent(new StorageEvent('storage',{key:null}));
const openDownload=initDownload({getReader:()=>reader,getEngine:()=>engine,settings});
initFavorites(openReader,openDownload);
const catalog=initCatalog(openReader);
initBackup();
initUpdates(receipt);
const support=$('reader-support'), supportButton=$('support-toggle');
let beforeSupport=0;
function foldSupport(returnToReading=true) {
  if (support.hidden) return;
  const pastPanel=window.scrollY-support.offsetHeight;
  support.hidden=true;
  supportButton.setAttribute('aria-expanded','false');
  // If the reader has scrolled on past the letter, keep the current article in place.
  const target=pastPanel>=0 ? pastPanel : (returnToReading ? beforeSupport : 0);
  window.scrollTo(0,target);
  if (returnToReading) supportButton.focus({preventScroll:true});
}
supportButton.onclick=()=>{
  if (!support.hidden) return foldSupport();
  closeWord();
  beforeSupport=window.scrollY;
  support.hidden=false;
  supportButton.setAttribute('aria-expanded','true');
  window.scrollTo(0,0);
};
$('support-fold').onclick=()=>foldSupport();
function status(text, retry=false, action=false) {
  $('translate-note').hidden=!text;
  $('message').textContent=text || '';
  $('retry-translate').hidden=!retry;
  $('engine-link').hidden=!action;
}
function closeWord() {
  wordRequest?.abort();
  wordRequest=null;
  selectedWord?.classList.remove('selected-word');
  selectedWord=null;
  wordStar(null);
  $('definition').hidden=true;
  $('term').textContent=$('gloss').textContent=$('basis').textContent='';
}
function forget() {
  readerStar(null);
  $('export-current').hidden=true;
  translation?.abort();
  translation=null;
  reader?.controller.abort();
  reader=null;
  closeWord();
  for (const id of ['headline','byline','stats','load-note','pairs']) $(id).replaceChildren();
  $('external').removeAttribute('href');
  $('external').hidden=$('reader-end').hidden=true;
  status('');
}
function leaveReader() {
  if (!reader) return;
  foldSupport(false);
  forget();
  $('reader').hidden=true;
  $('shelf').hidden=false;
  catalog.show();
  window.scrollTo(0,restoreY);
  if (previousFocus?.isConnected) previousFocus.focus({preventScroll:true});
  else if (previousFocus?.dataset?.index) document.querySelectorAll('.read')[+previousFocus.dataset.index]?.focus({preventScroll:true});
  previousFocus=null;
  restoreFavorites();
}
function back() {
  if (history.state?.reading) history.back();
  else leaveReader();
}
history.scrollRestoration='manual';
window.onpopstate=()=>leaveReader();
window.addEventListener('pagehide',()=>{
  forget(); catalog.stop(); engine.session?.destroy();
  engine={mode:'edge'}; $('input').value=$('key').value=$('region').value='';
});
window.addEventListener('pageshow',e=>{if (e.persisted) location.reload();});
window.addEventListener('keydown',e=>{
  if (e.key!=='Escape' || document.querySelector('dialog[open],#palette:popover-open')) return;
  if (!$('definition').hidden) closeWord();
  else if (!support.hidden) foldSupport();
  else if (reader) back();
});
$('back').onclick=$('back-bottom').onclick=back;
function openReader(item,focus) {
  foldSupport(false);
  if (!reader) {
    restoreY=window.scrollY;
    previousFocus=focus;
    if (focus?.matches('.read')) focus.dataset.index=[...document.querySelectorAll('.read')].indexOf(focus);
    history.pushState({reading:true},'');
  }
  forget();
  catalog.hide();
  readerStar(item);
  $('shelf').hidden=true;
  $('reader').hidden=false;
  window.scrollTo(0,0);
  const r=reader={controller:new AbortController(), item, lines:[], answers:new Map(), answerVersion:engineVersion, author:'',
    pending:new Map(), failed:new Set()};
  $('byline').textContent=item.source==='paste'?'自选文本':sources[item.source].name+'   /   '+item.topic+'   /   '+item.day;
  putWords($('headline'),item.title);
  $('headline').focus({preventScroll:true});
  if (item.source==='paste') {
    r.lines=item.lines;
    renderArticle();
  } else {
    $('external').href=item.url;$('external').hidden=false;
    $('load-note').textContent='正在从原刊读取正文…';
    loadBody(item,r.controller.signal).then(({paras,author})=>{
      if (reader!==r) return;
      r.author=author;
      r.lines=sentences(paras);
      if (!r.lines.length) throw Error('没有找到可阅读的英文段落。');
      renderArticle();
    }).catch(err=>{
      if (reader!==r) return;
      $('load-note').replaceChildren(el('p','',err.message));
      const retry=el('button','btn','重新读取');
      retry.onclick=()=>openReader(item);
      const paste=el('button','btn','粘贴英文');
      paste.onclick=()=>$('paste').click();
      $('load-note').append(retry,paste);
    });
  }
}
function putWords(en,s) {
  en.replaceChildren();
  let last=0;
  for(const m of s.matchAll(words)) {
    if (m.index>last) en.append(s.slice(last,m.index));
    const span=el('span','word',m[0]);
    span.tabIndex=-1;
    span.setAttribute('role','button');
    span.setAttribute('aria-label','查词 '+m[0]);
    en.append(span);last=m.index+m[0].length;
  }
  en.append(s.slice(last));
  const first=en.querySelector('.word');
  if (first) first.tabIndex=0;
}
function sentenceNode(s,n) {
  const pair=el('section','pair');
  const en=el('p','en');
  en.lang='en';
  putWords(en,s);
  const cn=el('p','cn');
  cn.id='translation-'+n;
  const reveal=el('button','reveal-line','译');
  reveal.type='button';
  reveal.dataset.line=n;
  reveal.setAttribute('aria-controls',cn.id);
  reveal.append(icon('down'));
  setReveal(reveal,false);
  const margin=el('div','sentence-margin');
  const r=reader;
  margin.append(el('span','line-no',String(n+1).padStart(2,'0')),sentenceStar(s,()=>r.answers.get(n)));
  pair.append(margin,en,reveal,cn);
  return pair;
}
function renderArticle() {
  translation?.abort();
  closeWord();
  const {lines, author}=reader;
  $('load-note').replaceChildren();
  const wordsInArticle=countWords(lines.join(' '));
  catalog.measured(reader.item,wordsInArticle);
  const meta=[author,wordsInArticle+' 词',lines.length+' 句','点击英文单词查释义'].filter(Boolean);
  $('stats').replaceChildren(...meta.map((part,i)=>el('span',null,(i?'   ·   ':'')+part)));
  const fragment=document.createDocumentFragment();
  lines.forEach((line,i)=>fragment.append(sentenceNode(line,i)));
  $('pairs').replaceChildren(fragment);
  $('export-current').hidden=false;
  $('reader-end').hidden=false;
  window.scrollTo(0,0);
  updateTranslation();
}
// Keep the top visible sentence in place when the font or the translation setting changes.
function preserveLine(fn) {
  const top=document.querySelector('.reading-tools').getBoundingClientRect().bottom;
  const nodes=$('pairs').children;
  let lo=0,hi=nodes.length;
  while(lo<hi){
    const mid=(lo+hi)>>>1;
    if(nodes[mid].getBoundingClientRect().bottom<=top) lo=mid+1;
    else hi=mid;
  }
  const anchor=nodes[lo];
  const y=anchor?.getBoundingClientRect().top;
  fn();
  if (anchor && y<=top+30) window.scrollBy(0,anchor.getBoundingClientRect().top-y);
}
function font(delta) {
  size=Math.max(0,Math.min(3,size+delta));
  preserveLine(()=>{ $('pairs').dataset.size=size; });
  $('smaller').disabled=size===0;$('larger').disabled=size===3;
  closeWord();
}
$('smaller').onclick=()=>font(-1);
$('larger').onclick=()=>font(1);
$('reading-modes').onchange=()=>{
  closeWord();
  preserveLine(updateTranslation);
};
$('retry-translate').onclick=()=>updateTranslation();

function setReveal(button,open) {
  button.setAttribute('aria-expanded',String(open));
  button.title=(open?'收起':'显示')+'第 '+(Number(button.dataset.line)+1)+' 句中文';
  button.setAttribute('aria-label',button.title);
}
function toggleLine(button) {
  const i=Number(button.dataset.line);
  const row=button.nextElementSibling;
  const open=row.hidden;
  setReveal(button,open);
  row.hidden=!open;
  if (open) {
    void translateLine(reader,i,row);
  } else {
    reader.pending.get(i)?.abort();
    reader.pending.delete(i);
    row.classList.remove('translating');
    reader.failed.delete(i);
    if (!reader.failed.size && !reader.pending.size) status('');
  }
}

async function readyForTranslation(signal) {
  if (engine.mode==='edge' && !engine.session) {
    status('正在检测本机翻译…');
    await initializing;
    if (signal.aborted) return false;
    if (!engine.session) {
      status(device ? '首次使用需准备 Edge 本机模型。':'此设备暂不能本机英译中。可开启在线翻译，或先读英文。',false,true);
      return false;
    }
    status('');
  }
  return !signal.aborted;
}

// An assisted line has its own cancellation signal. Closing one never cancels another.
async function translateLine(r,i,row) {
  if (r.answers.has(i) || r.pending.has(i)) return;
  const task=new AbortController();
  const signal=AbortSignal.any([translation.signal,task.signal]);
  r.pending.set(i,task);
  row.classList.add('translating');
  try {
    if (!await readyForTranslation(signal)) {
      if (!signal.aborted) r.failed.add(i);
      return;
    }
    signal.throwIfAborted();
    const [answer]=await translateBatch([r.lines[i]],engine,signal);
    if (signal.aborted) return;
    r.answers.set(i,answer);
    row.textContent=answer;
    placeWord();
  } catch (err) {
    if (signal.aborted) return;
    r.failed.add(i);
    status(err.message || '本句翻译失败。',true,true);
  } finally {
    if (r.pending.get(i)===task) {
      r.pending.delete(i);
      row.classList.remove('translating');
    }
  }
}

async function updateTranslation() {
  translation?.abort();
  status('');
  const mode=readingMode(), r=reader;
  $('pairs').dataset.reading=mode;
  if (!r?.lines.length) return;
  const rows=[...$('pairs').querySelectorAll('.cn')];
  r.pending.clear();
  r.failed.clear();
  if (r.answerVersion!==engineVersion) {
    r.answers.clear(); r.answerVersion=engineVersion;
    for (const row of rows) row.replaceChildren();
  }
  for (const row of rows) {
    const button=row.previousElementSibling;
    // Retain the current disclosures on retry, but never across reading modes.
    if (mode!=='assist' && button.getAttribute('aria-expanded')==='true') setReveal(button,false);
    row.hidden=mode==='english' || (mode==='assist' && button.getAttribute('aria-expanded')!=='true');
    row.classList.remove('translating');
  }
  if (mode==='english' || r.answers.size===r.lines.length) return;
  translation=new AbortController();
  const {signal}=translation;
  if (mode==='assist') {
    // Only previously opened lines need to restart after a retry or engine change.
    rows.forEach((row,i)=>{if (!row.hidden) void translateLine(r,i,row);});
    return;
  }
  if (!await readyForTranslation(signal) || signal.aborted) return;
  followReading({
    lines:r.lines, rows, answers:r.answers, engine, signal,
    onChange:placeWord,
    onError:err=>status(err.message || '部分句子翻译失败。',true,true)
  });
}
function placeWord() {
  if (!selectedWord || $('definition').hidden) return;
  const rect=selectedWord.getBoundingClientRect(), panel=$('definition');
  const x=Math.max(12,Math.min(rect.x+rect.width/2-panel.offsetWidth/2,innerWidth-panel.offsetWidth-15));
  const below=rect.bottom+10;
  const y=below+panel.offsetHeight+10<innerHeight ? below : Math.max(10,rect.top-panel.offsetHeight-9);
  panel.style.left=x+'px';panel.style.top=y+'px';
}
async function define(word) {
  if (word===selectedWord) {closeWord();return;}
  closeWord();
  wordRequest=new AbortController();
  const {signal}=wordRequest, term=word.textContent;
  selectedWord=word;
  word.classList.add('selected-word');
  $('definition').hidden=false;
  $('retry-word').hidden=true;
  wordStar(term);
  $('term').textContent=term;$('gloss').textContent='查询中…';
  placeWord();
  const dict=await dictionary;
  if (signal.aborted) return;
  const match=lookup(dict,term);
  if (match) {
    $('gloss').textContent=match.definition;
    $('basis').textContent=(term.toLowerCase()!==match.word?'原形参考 '+match.word+'   ·   ':'')+'本地词表';
  } else {
    try {
      if (engine.mode==='edge' && !engine.session) await initializing;
      if (signal.aborted) return;
      if (engine.mode==='edge' && !engine.session) throw Error('本地词表未收录。可启用翻译后再点一次。');
      const [meaning]=await translateBatch([term],engine,signal);
      if (signal.aborted) return;
      $('gloss').textContent=meaning.toLowerCase()===term.toLowerCase()?'未找到中文释义，可能是专名或缩写。':meaning;
      $('basis').textContent=services[engine.mode]+' · 单词机译';
    } catch(err) {
      if (signal.aborted) return;
      $('gloss').textContent=err.message;
      $('retry-word').hidden=false;
    }
  }
  if (signal.aborted) return;
  wordStar(term,$('basis').textContent ? $('gloss').textContent : '');
  placeWord();
}
$('headline').onclick=$('pairs').onclick=e=>{
  if (e.target.closest('.sentence-star')) return;
  const reveal=e.target.closest('.reveal-line');
  if (!reveal && window.getSelection()?.toString()) return;
  const word=e.target.closest('.word');
  if (word) { void define(word); return; }
  const pair=e.target.closest('.pair');
  if (pair && reader && readingMode()==='assist') {
    closeWord();
    toggleLine(reveal || pair.querySelector('.reveal-line'));
  }
};
$('headline').onkeydown=$('pairs').onkeydown=e=>{
  const t=e.target;
  if (!t.matches('.word')) return;
  if (['Enter',' '].includes(e.key)) {e.preventDefault();void define(t);}
  if (['ArrowRight','ArrowLeft'].includes(e.key)) {
    const n=e.key==='ArrowRight'?t.nextElementSibling:t.previousElementSibling;
    if(n){e.preventDefault();t.tabIndex=-1;n.tabIndex=0;n.focus();closeWord();}
  }
};
$('close-def').onclick=closeWord;
window.addEventListener('resize',placeWord);
window.addEventListener('scroll',closeWord,{passive:true});
document.addEventListener('pointerdown',e=>{if(!e.target.closest('#definition,.word')) closeWord();});

function updateChoices() {
  const mode=document.querySelector('[name=engine]:checked').value;
  $('device').textContent=device ? (device.status==='available'?'本机已就绪，英文在本机处理。':'首次使用需由 Edge 下载语言模型。'):'当前设备或 Edge 版本暂不可用。';
  $('azure-fields').hidden=mode!=='azure';
  $('apply').textContent=mode==='edge' ? (!device?'仅用本地词表':device.status!=='available'?'下载并启用':'使用本机翻译') : '同意并启用在线翻译';
  $('apply').disabled=false;
  $('config-result').textContent='';
  $('config-info').textContent=mode==='edge'?'不向在线翻译服务发送内容。':'中英对照会发送可见及相邻的句子，逐句辅助只发送手动展开的句子。纯英文暂停句子翻译。服务商可能保留请求记录。';
}
async function settings() {
  closeWord();
  document.querySelector('[name=engine][value="'+engine.mode+'"]').checked=true;
  $('region').value=engine.region || '';
  $('key').placeholder=engine.key?'留空沿用本页当前密钥':'订阅密钥，仅本页内存使用';
  updateChoices();
  $('config').showModal();
  const d=await localStatus();
  if ($('config').open && !$('config').classList.contains('working')) {
    device=d;
    updateChoices();
  }
}
$('choices').onchange=updateChoices;
$('settings').onclick=$('engine-link').onclick=$('retry-word').onclick=settings;
let setupToken=0;
$('config').onclose=()=>{
  setupToken++;
  $('key').value='';$('region').value='';
  $('config').classList.remove('working');
  $('choices').disabled=false;
};
$('apply').onclick=async()=>{
  const mode=document.querySelector('[name=engine]:checked').value;
  const next={mode},token=++setupToken;
  $('config').classList.add('working');
  $('apply').disabled=$('choices').disabled=true;
  $('config-result').textContent='正在准备翻译服务…';
  try {
    if (mode==='edge') {
      if (device) next.session=engine.session || await connectLocal(device.pair,n=>{
        if (token===setupToken) $('config-result').textContent='正在下载模型 '+n+'%';
      });
    } else {
      if (mode==='azure') {
        next.key=$('key').value.trim() || engine.key;
        next.region=$('region').value.trim();
        if (!next.key || !/^[!-~]+$/.test(next.key) || !/^[a-z0-9-]*$/i.test(next.region)) throw Error('请检查密钥和区域。');
      }
      await askOrigin(mode);
    }
    if (token!==setupToken) { if (next.session!==engine.session) next.session?.destroy();return; }
    translation?.abort();closeWord();
    if (engine.session!==next.session) engine.session?.destroy();
    engine=next;engineVersion++;
    if (engine.mode==='edge' && !engine.session) $('mode-english').checked=true;
    $('config').close();
    updateTranslation();
  } catch(e) {
    if (token!==setupToken) return;
    $('config-result').textContent=mode==='edge'?'本机模型暂不可用，请检查 Edge 或选择在线翻译。':e.message;
    $('config').classList.remove('working');
    $('apply').disabled=$('choices').disabled=false;
  }
};
initializing=(async()=>{
  device=await localStatus();
  if (device?.status!=='available' || engineVersion>0) return;
  try {
    const session=await connectLocal(device.pair,()=>{});
    if (engineVersion===0 && !engine.session) engine.session=session;
    else session.destroy();
  } catch { /* Retry with a user gesture in the settings dialog. */ }
})();

for(const b of document.querySelectorAll('[data-close]')) b.onclick=()=>b.closest('dialog').close();
$('paste-empty').onclick=()=>$('paste').click();
$('explain').onclick=()=>$('about').showModal();
$('paste').onclick=()=>{
  closeWord();
  $('import-tip').textContent=engine.mode==='edge'?'仅粘贴有权使用的内容。关闭窗口后输入框即清空。':
    '已启用 '+services[engine.mode]+'。中英对照会发送可见及相邻的句子，逐句辅助只发送手动展开的句子。请勿粘贴敏感内容。';
  $('import-note').textContent='';
  $('import').showModal();
  $('input').focus();
};
$('import').onclose=()=>{ $('input').value=''; $('import-note').textContent=''; };
$('input').oninput=()=>{
  $('import-note').textContent=countWords($('input').value)+' 词'+($('input').value.length>=45000?' · 已达 45,000 字符上限，请确认文本完整。':'');
};
$('start').onclick=()=>{
  const lines=sentences($('input').value.split(/\r?\n\s*\r?\n/));
  if (!lines.length) {$('import-note').textContent='请输入英文内容。';return;}
  $('import').close();
  openReader({source:'paste',title:'自选英文',lines},$('paste'));
};

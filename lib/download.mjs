import {$} from './dom.mjs';
import {loadBody,sources} from './sources.mjs';
import {sentences} from './text.mjs';
import {translateBatch,services} from './translate.mjs';
import {makeWord,wordName} from './word.mjs';

export function save(blob,filename) {
  const link=document.createElement('a');
  const url=URL.createObjectURL(blob);
  link.href=url;
  link.download=filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Allow the browser to take ownership of the download before revoking the URL.
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}
export async function translateAll(lines,answers,engine,signal,progress) {
  const output=lines.map((_,i)=>answers?.get(i));
  const missing=[];
  for(let i=0;i<output.length;i++) if(!output[i]) missing.push(i);
  const batch=engine.mode==='azure'?5:1;
  for(let i=0;i<missing.length;i+=batch) {
    signal.throwIfAborted();
    progress(lines.length-missing.length+i,lines.length);
    const indexes=missing.slice(i,i+batch);
    const translated=await translateBatch(indexes.map(n=>lines[n]),engine,signal);
    signal.throwIfAborted();
    indexes.forEach((n,k)=>output[n]=translated[k]);
  }
  signal.throwIfAborted();
  return output;
}

export function initDownload({getReader,getEngine,settings}) {
  const dialog=$('download'), progress=$('download-status'), start=$('download-start');
  let target=null, active=null;
  const both=()=>$('download-both').checked;
  function setWorking(state) {
    $('download-options').disabled=start.disabled=$('download-settings').disabled=state;
    $('download-caption').textContent=state?'准备中…':'下载 Word';
  }
  function describe() {
    const service=getEngine();
    $('download-settings').hidden=!both();
    $('download-info').textContent=!both() ? '仅导出英文原文，不调用翻译服务。' :
      service.mode==='edge' ? (service.session?'使用 Edge 本机翻译，逐句导出全文。':'本机翻译尚未就绪，请先选择翻译方式。') :
      '将把尚未翻译的英文句子发送至 '+services[service.mode]+'，可能消耗额度或产生费用。';
    progress.textContent='';
  }
  function clear() {
    active?.abort();
    active=null;
    target=null;
    $('download-title').textContent=progress.textContent='';
    setWorking(false);
  }
  function open(item) {
    if(!item || dialog.open) return;
    target=item;
    $('download-title').textContent=item.title;
    $('download-en').checked=true;
    describe();
    dialog.showModal();
  }
  $('export-current').onclick=()=>open(getReader()?.item);
  $('download-options').onchange=describe;
  $('download-settings').onclick=settings;
  $('config').addEventListener('close',()=>{ if(dialog.open) describe(); });
  dialog.addEventListener('cancel',()=>active?.abort());
  dialog.addEventListener('close',()=>{if(!dialog.open) clear();});
  $('download-cancel').onclick=()=>{ clear();dialog.close(); };
  addEventListener('pagehide',clear);
  start.onclick=async()=>{
    if (!target || active) return;
    const controller=active=new AbortController();
    const {signal}=controller;
    const item=target, bilingual=both(), engine=getEngine();
    setWorking(true);
    try {
      if (bilingual && engine.mode==='edge' && !engine.session)
        throw Error('请先启用本机或在线翻译，或改为仅英文。');
      const reader=getReader();
      const current=reader?.item===item?reader:null;
      let lines=current?.lines,author=current?.author;
      if (!lines?.length) {
        progress.textContent='正在读取原刊正文…';
        const article=await loadBody(item,signal);
        lines=sentences(article.paras);
        author=article.author;
      }
      signal.throwIfAborted();
      if (!lines.length) throw Error('未找到可导出的英文。');
      const translations=bilingual ? await translateAll(lines,current?.answers,engine,signal,(done,total)=>{
        progress.textContent='正在翻译全文　'+done+' / '+total+' 句';
      }) : undefined;
      signal.throwIfAborted();
      if (!dialog.open) return;
      progress.textContent='正在生成 Word 文件…';
      const publisher=sources[item.source]?.name || 'ReadAfar';
      const document=makeWord({...item,publisher,author,lines,translations});
      save(document,wordName(item,bilingual));
      dialog.close();
    } catch(error) {
      if (!signal.aborted) progress.textContent=error.message || '下载未完成，请稍后重试。';
    } finally {
      if (active===controller) {
        active=null;
        setWorking(false);
      }
    }
  };
  return open;
}

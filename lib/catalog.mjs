import {initLengths} from './lengths.mjs';
import {makeStar} from './favorites.mjs';
import { $, el, icon } from './dom.mjs';
import { ymd, localDay, offsetDay } from './text.mjs';
import { sources, archives, loadIndex, interleave } from './sources.mjs';

import { recentDays } from './publishers.mjs';

export function initCatalog(open) {
  let day=ymd(), live=true, view=localDay(day), selected='all', all=[], jobs=[], pending=0;
  let controller, last=0, visible=true, queue=[];
  const lengths=initLengths(render);
  const extra=$('more-source');
  const shortcuts=['guardian','indy','live'];
  function syncLabel() {
    const useMenu=selected!=='all' && !shortcuts.includes(selected);
    $('more-label').textContent=useMenu?sources[selected].label:'更多外刊';
    extra.parentElement.classList.toggle('selected',useMenu);
    extra.value=selected;
    extra.title=selected==='all'?'按外刊筛选':sources[selected].name;
    for (const btn of document.querySelectorAll('[data-source]'))
      btn.setAttribute('aria-pressed',String(btn.dataset.source===selected));
  }
  for (const [id,pub] of Object.entries(sources).sort((a,b)=>b[1].rank-a[1].rank)) {
    const suffix=pub.archive?'':' · 近期';
    extra.add(new Option(pub.name+'　'+pub.label+suffix,id));
  }
  extra.onchange=()=>setSource(extra.value);
  function drawCalendar() {
    const now=ymd(), d=localDay(day);
    $('day').max=now;
    $('day').value=day;
    $('today-label').textContent=d.toLocaleDateString('zh-CN',{year:'numeric',month:'long',day:'numeric'})+'  星期'+'日一二三四五六'[d.getDay()];
    $('next-day').disabled=day>=now;
    const y=view.getFullYear(),m=view.getMonth();
    $('month-label').textContent=y+' 年 '+(m+1)+' 月';
    $('next-month').disabled=ymd(new Date(y,m+1,1))>now;
    $('prev-month').disabled=y<=1900 && m===0;
    $('previous-day').disabled=day<='1900-01-01';
    const grid=$('grid');
    grid.replaceChildren();
    const offset=(new Date(y,m,1).getDay()+6)%7;
    const len=new Date(y,m+1,0).getDate();
    for(let i=1-offset;i<=Math.ceil((len+offset)/7)*7-offset;i++) {
      const date=new Date(y,m,i,12),key=ymd(date);
      const btn=el('button',date.getMonth()===m?'':'adjacent',date.getDate());
      btn.disabled=key>now || key<'1900-01-01';
      btn.setAttribute('aria-label',key);
      btn.setAttribute('aria-pressed',String(key===day));
      if (key===now) btn.setAttribute('aria-current','date');
      btn.onclick=()=>choose(key);
      grid.append(btn);
    }
  }
  function shiftMonth(n) {
    view=new Date(view.getFullYear(),view.getMonth()+n,1,12);
    drawCalendar();
  }
  function choose(key) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || key>ymd() || key<'1900-01-01' || ymd(localDay(key))!==key) {
      drawCalendar();return;
    }
    live=key===ymd();
    view=localDay(key);
    if (key!==day) {
      day=key;
      $('topic').value='';
      update();
    } else drawCalendar();
  }
  function asRow(item,index) {
    const li=el('li','story');
    const button=el('button','read');
    const left=el('span','number',String(index+1).padStart(2,'0'));
    const main=el('span','main-col');
    const title=el('span','story-title',item.title);
    title.lang='en';
    const line=el('span','source');
    const badge=el('span','badge '+item.source);
    badge.append(icon(shortcuts.includes(item.source)?item.source:'book'));
    line.append(badge,
      el('span','publication',sources[item.source].name),el('span','dot','·'),el('span','subject',item.topic));
    const n=lengths.value(item);
    if (n) {
      const size=el('span','story-words',n+' 词');
      size.title=lengths.measured(item)?'按可读英文正文统计':'原刊标注的词数';
      line.append(el('span','dot','·'),size);
    }
    main.append(title,line);
    const arrow=el('span','go');arrow.append(icon('arrow'));
    button.append(left,main,arrow);
    button.dataset.url=item.url;
    button.onclick=()=>open(item,button);
    li.append(button,makeStar(item));
    return li;
  }
  // Once the reader interacts, keep already presented results in place for this date.
  const list=$('stories');
  let readingList=false;
  function lockOrder(e) {
    if (e.target.closest('.story')) readingList=true;
  }
  list.addEventListener('pointerover',lockOrder);
  list.addEventListener('focusin',lockOrder);
  function mergeResults() {
    const ranked=interleave(jobs.flatMap(j=>j.items || []));
    if (!readingList && !(list.matches(':hover') && list.querySelector('.story'))) return ranked;
    readingList=true;
    const seen=new Set(all.map(item=>item.url));
    const titles=new Set(all.map(item=>item.title.toLowerCase().replace(/[^a-z0-9]/g,'')));
    return all.concat(ranked.filter(item=>!seen.has(item.url) &&
      !titles.has(item.title.toLowerCase().replace(/[^a-z0-9]/g,''))));
  }
  function updateRows(items) {
    const old=new Map([...list.querySelectorAll('.story')].map(row=>[row.firstElementChild.dataset.url,row]));
    for (const stub of list.querySelectorAll('.skeleton')) stub.remove();
    let cursor=list.firstElementChild;
    items.forEach((item,index)=>{
      let row=old.get(item.url);
      old.delete(item.url);
      const signature=JSON.stringify([item.title,item.topic,item.source,lengths.value(item),lengths.measured(item)]);
      if (!row || row.signature!==signature) {
        const next=asRow(item,index);
        next.signature=signature;
        if (row) {
          if (cursor===row) cursor=next;
          row.replaceWith(next);
        }
        row=next;
      }
      const number=row.querySelector('.number'),label=String(index+1).padStart(2,'0');
      if (number.textContent!==label) number.textContent=label;
      if (row!==cursor) list.insertBefore(row,cursor);
      cursor=row.nextElementSibling;
    });
    for (const row of old.values()) row.remove();
  }
  function render() {
    if (!visible) return;
    const current=selected==='all'?jobs:jobs.filter(j=>j.source===selected);
    const busy=current.some(j=>!j.items && !j.error);
    const faults=current.filter(j=>j.error);
    const topic=$('topic').value;
    const pool=all.filter(item=>(selected==='all' || item.source===selected) && (!topic || item.topic===topic));
    const {matches:filtered,limited,scanning,missing}=lengths.filter(pool,busy);
    $('total').textContent=all.length ? String(all.length) : '';
    const active=document.activeElement;
    const focused=list.contains(active)?active.dataset.url:null;
    const focusSelector=active.classList.contains('star')?'.star':'.read';
    updateRows(filtered);
    if (focused) [...list.querySelectorAll(focusSelector)].find(b=>b.dataset.url===focused)?.focus({preventScroll:true});
    $('refresh').classList.toggle('spinning',pending>0);
    $('index-status').textContent=busy ? '正在获取外刊目录…' : '';
    if ((busy || scanning) && !filtered.length) {
      for (let n=0;n<4;n++) $('stories').append(el('li','skeleton'));
    }
    $('errors').hidden=busy || !faults.length;
    $('errors').querySelector('summary').textContent='有 '+faults.length+' 个目录未能读取，查看详情';
    $('error-items').replaceChildren(...faults.map(j=>{
      const line=el('div');
      const link=el('a',null,sources[j.source].label+(j.topic?' · '+j.topic:'')+' ↗');
      link.href=j.url;link.target='_blank';link.rel='noopener noreferrer';
      line.append(link,'　'+j.error);
      return line;
    }));
    $('empty').hidden=!!(filtered.length || busy || scanning);
    if (!$('empty').hidden) {
      const outside=!current.length;
      const failed=!outside && faults.length===current.length;
      const byLength=limited && pool.length>0;
      const filteredOut=!!topic && current.some(job=>job.items?.length);
      const recent=selected!=='all' && !sources[selected].archive;
      let message='当天暂无匹配的文章', tip='各刊按当地时间更新，可查看前一天或稍后刷新。';
      if (outside) {
        message='这家外刊仅提供近期目录';
        tip='仅查询最近 '+recentDays+' 天，实际能查到的天数取决于原刊。可选择其他外刊或回到今天。';
      } else if (failed) {
        message='暂时无法连接'+(selected==='all'?'外刊':sources[selected].label);
        tip='请检查网络和扩展的站点权限。也可以粘贴英文直接阅读。';
      } else if (byLength) {
        message=missing===pool.length?'暂时没有可核对的词数':'未找到符合词数范围的文章';
        tip=missing?'点击上方「选择文章统计」，可核对未标词数的文章。':'试试放宽上下限，或清除词数限制。';
      } else if (filteredOut) {
        message='没有符合筛选条件的文章';
        tip='清除主题筛选，查看当天其他文章。';
      } else if (recent) tip='近期订阅中没有找到当天的匹配条目。订阅可能只保留了最近几次更新。';
      $('empty-title').textContent=message;
      $('empty-tip').textContent=tip;
      const retry=failed || day<='1900-01-01';
      $('recover').textContent=outside?'回到今天':byLength?'调整词数范围':filteredOut?'清除筛选':retry?'重新连接':'查看前一天';
      $('recover').onclick=()=>{
        if (outside) choose(ymd());
        else if (byLength) lengths.open();
        else if (filteredOut) { $('topic').value=''; render(); }
        else if (retry) update();
        else choose(offsetDay(day,-1));
      };
    }
  }
  function prioritize() {
    if (selected!=='all') queue.sort((a,b)=>Number(b.source===selected)-Number(a.source===selected));
  }
  function setSource(k) {
    lengths.cancel();
    selected=k;
    syncLabel();
    prioritize();
    render();
  }
  function update() {
    lengths.resetDay();
    controller?.abort();
    controller=new AbortController();
    const {signal}=controller;
    last=Date.now();
    readingList=false;
    all=[];jobs=archives(day);pending=jobs.length;
    drawCalendar();
    render();
    // A failure or a slow response from one channel must not block the other sources.
    queue=[...jobs];
    prioritize();
    async function run() {
      while(queue.length && !signal.aborted) {
        const job=queue.shift();
        try { job.items=await loadIndex(job, signal); }
        catch(err) { if (!signal.aborted) job.error=err.message; }
        if (signal.aborted) return;
        pending--;
        all=mergeResults();
        render();
      }
    }
    for(let t=0;t<6;t++) void run();
  }
  function check() {
    if (!visible || document.hidden || $('word-dialog').open || $('word-limit').disabled) return;
    if (live && day!==ymd()) choose(ymd());
    else if (live && Date.now()-last>=30*60*1000) update();
    else if ($('day').max!==ymd()) drawCalendar();
  }
  $('day').min='1900-01-01';
  $('day').onchange=e=>choose(e.target.value);
  $('date-launch').onclick=$('month-label').onclick=()=>{
    try { $('day').showPicker(); } catch { $('day').click(); }
  };
  $('prev-month').onclick=()=>shiftMonth(-1);
  $('next-month').onclick=()=>shiftMonth(1);
  $('previous-day').onclick=()=>choose(offsetDay(day,-1));
  $('next-day').onclick=()=>choose(offsetDay(day,1));
  $('today').onclick=()=>choose(ymd());
  $('refresh').onclick=update;
  for(const b of document.querySelectorAll('[data-source]')) b.onclick=()=>setSource(b.dataset.source);
  for(const topic of ['教育','环境','科技','健康','社会','科学','心理','商业','职场','文化','生活']) $('topic').add(new Option(topic,topic));
  $('topic').onchange=()=>{lengths.cancel();render();};
  syncLabel();
  setInterval(check,60000);
  document.addEventListener('visibilitychange',check);
  window.addEventListener('pageshow',check);
  update();
  return {
    measured(item,n){
      if (item.day===day && item.url) lengths.record(item,n);
    },
    hide(){ visible=false;lengths.cancel(); },
    show(){ visible=true;check();render(); },
    stop(){ lengths.cancel();controller?.abort(); }
  };
}

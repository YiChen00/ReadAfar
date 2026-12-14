import { $, el } from './dom.mjs';
import { countWords, sentences } from './text.mjs';
import { loadBody, sources } from './sources.mjs';

export function wordRange(low,high) {
  function bound(input,minimum) {
    const s=String(input ?? '').trim();
    if (!s) return null;
    const n=Number(s);
    if (!/^\d+$/.test(s) || !Number.isSafeInteger(n) || n<minimum)
      throw Error('请输入整数。最少词数可填 0，最多词数应大于 0。');
    return n;
  }
  const min=bound(low,0) || null, max=bound(high,1);
  if (min && max && min>max) throw Error('最少词数不能大于最多词数。');
  return min || max ? {min,max} : null;
}
export function inRange(n,range) {
  if (!range) return true;
  return Number.isSafeInteger(n) && n>0 && n>=(range.min ?? 1) && n<=(range.max ?? Infinity);
}
function caption(range) {
  if (!range) return '词数不限';
  const {min,max}=range;
  if (!min) return '≤ '+max+' 词';
  if (!max) return '≥ '+min+' 词';
  return min===max ? min+' 词' : min+'–'+max+' 词';
}

// The only retained result of a measurement is an integer for this day's URL.
// Use the same sentence boundaries, exclusions and tokenizer as the reader.
async function measure(item,signal) {
  const {paras}=await loadBody(item,signal);
  signal.throwIfAborted();
  const n=countWords(sentences(paras).join(' '));
  if (!n) throw Error('无法取得正文词数');
  return n;
}

export function initLengths(refresh) {
  const dialog=$('word-dialog'), low=$('word-min'), high=$('word-max');
  const choices=$('measure-list'), selectAll=$('measure-all'), trigger=$('word-limit');
  const counts=new Map(), failed=new Set();
  let range=null, task=null, pool=[], candidates=[], selection=new Set(), loading=false;
  const value=item=>counts.get(item.url) ?? item.wordCount;
  const unknown=()=>pool.filter(item=>!value(item));
  function record(item,n) {
    if (Number.isSafeInteger(n) && n>0) {
      counts.set(item.url,n);
      failed.delete(item.url);
    }
  }
  function cancel() {
    task?.controller.abort();
    task=null;
  }
  function resetDay() {
    cancel();
    counts.clear();
    failed.clear();
    pool=[];
    if (dialog.open) dialog.close();
  }
  async function start(items) {
    if (!items.length) {refresh();return;}
    const job=task={controller:new AbortController(),done:0,total:items.length};
    const signal=job.controller.signal;
    refresh();
    // Work on a fixed, explicitly selected set. New directory arrivals are never added.
    const queues=new Map();
    for (const item of items) {
      if (!queues.has(item.source)) queues.set(item.source,[]);
      queues.get(item.source).push(item);
    }
    const groups=[...queues.values()];
    async function run() {
      while (groups.length && !signal.aborted) {
        const group=groups.shift();
        for (const item of group) {
          if (signal.aborted) return;
          try {
            const n=await measure(item,signal);
            if (signal.aborted) return;
            record(item,n);
          } catch {
            if (signal.aborted) return;
            failed.add(item.url);
          }
          job.done++;
          refresh();
        }
      }
    }
    await Promise.all(Array.from({length:Math.min(groups.length,3)},run));
    if (task===job) {task=null;refresh();}
  }
  function reflectSelection() {
    const total=candidates.length, n=selection.size;
    selectAll.checked=!!total && n===total;
    selectAll.indeterminate=n>0 && n<total;
    $('measure-all-text').textContent=n && n<total ? '已选 '+n+' / '+total+' 篇' : '全选未标词数的 '+total+' 篇';
    $('word-apply').textContent=n ? '统计并筛选（'+n+'）' : '应用筛选';
  }
  function showTitles(expanded) {
    $('pick-titles').setAttribute('aria-expanded',String(expanded));
    $('pick-titles').textContent=expanded?'收起列表':'逐篇选择';
    choices.hidden=!expanded;
  }
  function coverage() {
    const next=unknown();
    $('word-coverage').textContent='当前 '+pool.length+' 篇，已有 '+(pool.length-next.length)+' 篇可按词数筛选。'+(loading?'目录更新中…':'');
    $('unmeasured').hidden=next.length===0;
    if (candidates.length===next.length && next.every((it,i)=>it.url===candidates[i].url)) return;
    candidates=next;
    selection=new Set(next.filter(it=>selection.has(it.url)).map(it=>it.url));
    const top=choices.scrollTop;
    choices.replaceChildren(...next.map(item=>{
      const label=el('label'),box=el('input'),title=el('span',null,item.title);
      box.type='checkbox';
      box.checked=selection.has(item.url);
      box.onchange=()=>{
        if (box.checked) selection.add(item.url);
        else selection.delete(item.url);
        reflectSelection();
      };
      const note=el('small',null,sources[item.source].name+(failed.has(item.url)?' · 上次未能读取':''));
      title.append(note);
      label.append(box,title);
      return label;
    }));
    choices.scrollTop=top;
    reflectSelection();
  }
  function presets() {
    $('word-error').textContent='';
    for(const button of document.querySelectorAll('#word-presets button'))
      button.setAttribute('aria-pressed',String(button.dataset.range===low.value+','+high.value));
  }
  function open(expanded=false) {
    if (task) return;
    low.value=range?.min ?? '';
    high.value=range?.max ?? '';
    candidates=[];selection.clear();choices.replaceChildren();
    presets();
    showTitles(expanded);
    coverage();
    reflectSelection();
    dialog.showModal();
    if (expanded && candidates.length) selectAll.focus();
    else low.focus();
  }
  function clear() {
    cancel();
    range=null;
    if (dialog.open) dialog.close();
    refresh();
    trigger.focus({preventScroll:true});
  }
  trigger.onclick=()=>open();
  $('word-reset').onclick=$('length-clear').onclick=clear;
  $('length-check').onclick=()=>open(true);
  $('length-stop').onclick=()=>{cancel();refresh();trigger.focus({preventScroll:true});};
  $('pick-titles').onclick=()=>showTitles(choices.hidden);
  selectAll.onchange=()=>{
    selection=selectAll.checked?new Set(candidates.map(item=>item.url)):new Set();
    for(const box of choices.querySelectorAll('input')) box.checked=selectAll.checked;
    reflectSelection();
  };
  for(const button of document.querySelectorAll('#word-presets button')) button.onclick=()=>{
    [low.value,high.value]=button.dataset.range.split(',');
    presets();
  };
  low.oninput=high.oninput=presets;
  $('word-form').onsubmit=e=>{
    e.preventDefault();
    let bounds;
    try {
      if (low.validity.badInput || high.validity.badInput) throw Error('请填写有效的英文词数。');
      bounds=wordRange(low.value,high.value);
    } catch(err) {
      $('word-error').textContent=err.message;
      return;
    }
    // Snapshot first. Neither switching filters nor a late feed can expand consent.
    const chosen=candidates.filter(item=>selection.has(item.url) && !value(item));
    range=bounds;
    dialog.close();
    void start(chosen);
  };
  dialog.addEventListener('close',()=>{
    if (!dialog.open) {candidates=[];selection.clear();choices.replaceChildren();}
  });
  function filter(items,busy) {
    pool=items;
    loading=busy;
    if (dialog.open) coverage();
    const matches=pool.filter(item=>inRange(value(item),range));
    const missing=unknown(), errors=missing.filter(item=>failed.has(item.url)).length;
    trigger.disabled=!!task;
    trigger.classList.toggle('limited',!!range);
    $('limit-text').textContent=caption(range);
    trigger.title=range?'筛选英文词数 · '+caption(range):'筛选英文词数';
    $('length-results').hidden=!range && !task && !errors;
    const report=[];
    if (task) report.push('正在统计 '+task.done+' / '+task.total+' 篇');
    if (range) report.push('符合 '+matches.length+' 篇');
    if (!task && missing.length>errors) report.push((missing.length-errors)+' 篇词数未知');
    if (errors) report.push(errors+' 篇未能读取');
    $('length-summary').textContent=report.join(' · ');
    $('length-check').hidden=!!task || !missing.length;
    $('length-stop').hidden=!task;
    $('length-clear').hidden=!range;
    return {matches, scanning:!!task, limited:!!range, missing:missing.length};
  }
  return {filter, record, value, cancel, resetDay, clear, open, measured:item=>counts.has(item.url)};
}

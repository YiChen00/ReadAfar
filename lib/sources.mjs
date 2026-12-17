import {extractArticle} from './article.mjs';
import { clean, MONTHS, two } from './text.mjs';

import {sources, archives, publicationDay, indexHosts} from './publishers.mjs';
export {sources, archives};

function allowedUrl(raw, base, source, index=false) {
  if (!raw || /^(?:#|\?)/.test(raw.trim())) return null;
  try {
    const u = new URL(raw, base);
    if (u.protocol !== 'https:' || u.username || u.password || u.port || !(index ? indexHosts(sources[source]).has(u.hostname) : sources[source].hosts.includes(u.hostname))) return null;
    u.hash = ''; u.search = '';
    return u;
  } catch { return null; }
}
function parseInert(html) {
  // The contents of a detached template have no browsing context. Never attach them to the UI.
  const template = document.createElement('template');
  template.innerHTML = html;
  return template.content;
}
const labels = [
  ['心理', /\b(?:psychology|psychological|psychologists?|emotions?|relationships?|moods?|mindfulness|personality|self-esteem|cognitive|motivation|empathy|happiness)\b/i],
  ['职场', /\b(?:workplace|leadership|manager|managers|management|employees?|careers?|coworkers?|hiring|employers?|productivity|burnout|remote work)\b/i],
  ['商业', /\b(?:business|economy|economics|economic|trade|retail|markets?|finance|investing|financial|inflation|industries|companies|entrepreneurs?)\b/i],
  ['文化', /\b(?:books?|authors?|culture|cultural|artists?|literature|libraries|history|music|museums?)\b/i],
  ['教育', /\b(?:student|students|education|schools?|teaching|university|universities|college|classroom|teachers?|learning|pupils?)\b/i],
  ['环境', /\b(?:global warming|planet earth|climate|energy|renewable|environment|wildlife|pollution|plastic|carbon|ecology|conservation|oceans?|forests?|sustainable|biodiversity|habitat|earth|recycling)\b/i],
  ['健康', /\b(?:health|disease|medicine|diet|healthy|brain|fitness|nutrition|exercise|mental|wellbeing|wellness|sleep|psychology|loneliness|cancer|doctors?|stress|anxiety|ageing|dementia|obesity)\b/i],
  ['科技', /\b(?:technology|digital|tech|robots?|smartphones?|artificial intelligence|AI|devices|internet|computing|automation|social media|software|innovation)\b/i],
  ['社会', /\b(?:society|human behavior|jobs?|workers?|workplace|equality|inequality|employment|families|parenting|housing|volunteering|communities|transport|childhood|poverty|wages|commuting|consumers?|living costs)\b/i],
  ['科学', /\b(?:sciences?|scientists?|discover(?:y|ed)|research(?:ers)?|study|animals?|plants?|space|archaeology|evolution|physics|chemistry|biology|astronomy|mammals?|ocean|dinosaurs?)\b/i],
];
const excluded = /\b(?:podcast|video|pictures|in photos|live updates|live blog|as it happened|quiz|crossword|puzzles?|prize draw|lottery|deals?|coupon|discount|best prices?|shop now|on sale|buying guide|review|gossip|horoscope|obituary|newsletter|the briefing|football|royal family|watch live|tv tonight)\b/i;
// Only trust fields explicitly describing words. Reading time, byte lengths,
// titles, teasers and descriptions do not establish the length of the article.
export function publishedWords(raw) {
  if (!['number','string'].includes(typeof raw)) return undefined;
  const value=String(raw).trim();
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(value)) return undefined;
  const n=Number(value.replaceAll(',',''));
  return Number.isSafeInteger(n) && n>0 ? n : undefined;
}
function taggedCount(node) {
  if (!node) return undefined;
  const field=node.matches('[itemprop~="wordCount"],[data-word-count],[data-wordcount]')?
    node:node.querySelector('[itemprop~="wordCount"],[data-word-count],[data-wordcount]');
  if(!field) return undefined;
  return publishedWords(field.getAttribute('data-word-count') || field.getAttribute('data-wordcount') ||
    field.getAttribute('content') || field.textContent);
}
function entry(a, job, words) {
  const u = allowedUrl(a.getAttribute('href'),job.url,job.source);
  if (!u) return null;
  const path = u.pathname;
  if (/\/(?:video|gallery|pictures|galleries|audio|podcasts?|live|interactive|sport|shopping|indybest|extras|tv|premium|gossip|comics|quizzes|buying-guides|deals|reviews)\//i.test(path)) return null;
  if (path==='/' || (/\/archive\//.test(path) && job.source!=='atlantic')) return null;
  if (job.type==='nytimes' && (!path.startsWith('/'+job.day.replaceAll('-','/')+'/') || !path.endsWith('.html'))) return null;
  if (job.source === 'guardian') {
    if (!path.replace(/\/0?(\d)\/(?=[^/]+\/?$)/,'/0$1/').includes(job.stamp) || !/\/[\w%-]+\/?$/.test(path) || /\/all\/?$/.test(path)) return null;
  }
  if (job.source === 'indy' && !/\/[^/]+-[a-z]?\d{5,}\.html$/i.test(path)) return null;
  if (job.source === 'live' && !/\/[^/]{11,}\/?$/.test(path)) return null;
  const heading = a.querySelector('h2,h3,h4') || a.closest('h2,h3,h4');
  let title = clean(heading?.textContent) || clean(a.getAttribute('aria-label')) || clean(a.textContent) || clean(a.title);
  if (!title) title = clean(a.closest('li,article')?.querySelector('h2,h3,h4')?.textContent);
  title = title.replace(/^Read (?:more about|more:|article:)\s*/i,'').replace(/\s*\|\s*(?:The Guardian|The Independent|Live Science)$/i,'');
  if (title.length < 14 || title.length > 280 || excluded.test(title) || excluded.test(path.replaceAll(/[-/]/g,' ')) || /^(?:watch|listen|live|pictures|AP photos)\b/i.test(title)) return null;
  const subject = path.replaceAll(/[-/]/g,' ') + ' ' + title;
  const topic = (['psychology','bps'].includes(job.source) && '心理') || labels.find(([_,re])=>re.test(title))?.[0] || labels.find(([_,re])=>re.test(subject))?.[0] || job.topic || (job.source==='live' ? '科学' : '');
  if (!topic && !['indy','nyt'].includes(job.source)) return null;
  const priority = (/^(?:why|can|could|what|how|is|are|when|does|should|where|will|do)\b/i.test(title) ? 4 : 0)
    + (/\b(?:research|evidence|study|scientists|explain|finds|reveals|survey|according|learn|suggests)\b/i.test(title) ? 2 : 0)
    + (title.length < 105 ? 1 : 0);
  const wordCount=publishedWords(words) ?? taggedCount(a) ?? taggedCount(a.closest('article,li'));
  return {source:job.source, url:u.href, title, topic:topic||'社会', day:job.day, priority, wordCount};
}
function dayLabel(value,monthName,year) {
  const str=clean(value).replace(/(\d)(?:st|nd|rd|th)\b/gi,'$1').replace(/,/g,'');
  const m=monthName.slice(0,3)+'(?:'+monthName.slice(3)+')?';
  const match=str.match(new RegExp('^(?:'+m+'\\s+(\\d{1,2})|(\\d{1,2})\\s+'+m+')(?:\\s+'+year+')?$','i'));
  return match ? +(match[1]||match[2]) : 0;
}
function dayLinks(root,job) {
  // Live Science lists articles under ordinal day labels within a month.
  const [year,month,dd] = job.day.split('-');
  const monthName = MONTHS[+month-1];
  const shown = clean(root.querySelector('title')?.textContent);
  if (shown && /archive/i.test(shown) && /\b20\d\d\b/.test(shown) && !shown.toLowerCase().includes((monthName+' '+year).toLowerCase())) throw Error('归档月份不匹配');
  const parse=value=>dayLabel(value,monthName,year);
  let date = 0, recognized = false;
  const links = [];
  const groups=root.querySelectorAll('.archive__item--heading');
  if (groups.length) {
    for (const heading of groups) {
      const num=parse(heading.textContent);
      if (!num) continue;
      recognized=true;
      if (num===+dd) {
        for(let sibling=heading.nextElementSibling;sibling && !sibling.matches('.archive__item--heading');sibling=sibling.nextElementSibling) {
          if (sibling.matches('a[href]')) links.push(sibling);
          links.push(...sibling.querySelectorAll('a[href]'));
        }
      }
    }
    if (links.length) return links;
  }
  for (const el of root.querySelectorAll('li,dt,h2,h3,h4,strong,span,time,div,p,a[href]')) {
    if (el.matches('a[href]')) {
      if (date === +dd) links.push(el);
      continue;
    }
    if (el.childElementCount>3) continue;
    const m = parse(el.textContent) || parse(el.firstChild?.nodeValue);
    if (m) { date=m; recognized = true; }
  }
  if (!recognized) throw Error('未识别到日期分组');
  return links;
}
// A directory entry contains only a title, url and classification. Feed
// descriptions and content:encoded are never passed to the reading view.
function textItem(link,title,job,wordCount) {
  if (typeof link!=='string' || typeof title!=='string') return null;
  const a=document.createElement('a');
  a.setAttribute('href',link.trim().replace(/^http:\/\//i,'https://'));
  a.textContent=parseInert(title).textContent;
  return entry(a,job,wordCount);
}
function distinct(items) {
  const found=new Map();
  for (const item of items) if (item && !found.has(item.url)) found.set(item.url,item);
  return [...found.values()];
}
function syndication(xml,job) {
  // Refuse DTDs. Native XML parsing understands Atom namespaces and CDATA.
  if (/<!DOCTYPE/i.test(xml)) throw Error('来源没有返回订阅目录');
  const doc=new DOMParser().parseFromString(xml,'application/xml');
  if (doc.querySelector('parsererror') || !['rss','feed','RDF'].includes(doc.documentElement.localName))
    throw Error('未能识别 RSS 或 Atom 目录');
  const nodes=Array.from(doc.getElementsByTagNameNS('*',doc.documentElement.localName==='feed'?'entry':'item'));
  const result=[];
  let dated=0, matched=0, valid=0;
  for (const node of nodes) {
    const fields=[...node.children];
    const value=name=>clean(fields.find(x=>x.localName===name)?.textContent);
    const alternate=fields.filter(x=>x.localName==='link' && (!x.hasAttribute('rel') || x.getAttribute('rel')==='alternate'));
    // Some RSS feeds put a tracker in <link> but retain the publisher URL in
    // guid or origLink. Never request a tracker to discover its destination.
    const choices=[value('origLink'),...alternate.map(x=>x.getAttribute('href')||clean(x.textContent)),value('guid'),value('id')];
    const href=choices.map(x=>plainLink(x,job)).find(Boolean);
    const pathDay=href?.split(/[?#]/,1)[0].match(/\/(20\d\d)\/(\d\d)\/(\d\d)\//)?.slice(1).join('-');
    // Ignore last-build and modified timestamps. A change to a story does
    // not make its original publication date change.
    const day=pathDay || publicationDay(value('published') || value('pubDate') || value('date'),sources[job.source].zone);
    if (!day) continue;
    dated++;
    if (day!==job.day) continue;
    matched++;
    if (!href) continue;
    valid++;
    const tag=fields.find(x=>/^word[-_]?count$/i.test(x.localName));
    result.push(textItem(href,value('title'),job,tag?.textContent));
  }
  if (nodes.length && !dated) throw Error('订阅没有提供可核实的发布日期');
  if (matched && !valid) throw Error('未找到原刊直达链接');
  return distinct(result);
}
function plainLink(value,job) {
  const raw=clean(value).replace(/^http:\/\//i,'https://');
  if (!/^(?:https:\/\/|\/)/i.test(raw)) return null;
  const url=allowedUrl(raw,job.url,job.source);
  return url && url.pathname!=='/' ? url.href : null;
}
function wordPress(json,job) {
  let rows;
  try { rows=JSON.parse(json); } catch { throw Error('未收到日期目录'); }
  if (!Array.isArray(rows)) throw Error('来源没有提供日期目录');
  return distinct(rows.filter(x=>x?.date?.slice(0,10)===job.day)
    .map(x=>textItem(x.link,x.title?.rendered,job,x.word_count ?? x.wordCount)));
}
function cardDate(box,zone) {
  const time=box.querySelector('time[datetime],[itemprop="datePublished"][content]');
  const iso=time?.getAttribute('datetime') || time?.getAttribute('content');
  if (iso) return publicationDay(iso,zone);
  const text=clean((box.querySelector('time,.date,.published-date') || box).textContent);
  const found=text.match(/\b(20\d\d-\d\d-\d\d)\b/);
  if (found) return found[1];
  const match=text.match(/\b(\d{1,2})\s+([a-z]{3,9})\s*,?\s*(20\d{2})\b/i) ||
    text.match(/\b([a-z]{3,9})\s+(\d{1,2}),?\s+(20\d{2})\b/i);
  if (!match) return '';
  const firstIsMonth=Number.isNaN(Number(match[1]));
  const monthName=firstIsMonth?match[1]:match[2];
  const month=MONTHS.findIndex(m=>m.toLowerCase().startsWith(monthName.slice(0,3).toLowerCase()))+1;
  const day=firstIsMonth?match[2]:match[1];
  return month?[match[3],two(month),two(+day)].join('-'):'';
}
function datedCards(root,job) {
  const result=[];
  const path=job.source==='bps'?/^\/research-digest\/[^/]+/:/^\/20\d\d\/\d\d\/[^/]+/;
  let dated=0;
  for(const link of root.querySelectorAll('a[href]')) {
    const url=allowedUrl(link.getAttribute('href'),job.url,job.source);
    if (!url || !path.test(url.pathname)) continue;
    for(let box=link,level=0;box && level<7;level++,box=box.parentElement) {
      if (box.matches('main,body,ul,ol') || box.querySelectorAll('time').length>1) break;
      const related=[...box.querySelectorAll('a[href]')].map(a=>allowedUrl(a.getAttribute('href'),job.url,job.source))
        .filter(u=>u && path.test(u.pathname));
      if (related.some(u=>u.pathname!==url.pathname)) break;
      const day=cardDate(box,sources[job.source].zone);
      if (!day) continue;
      dated++;
      if (day===job.day) {
        const title=clean(box.querySelector('h2,h3,h4')?.textContent) || clean(link.textContent);
        result.push(textItem(url.href,title,job,taggedCount(box)));
      }
      break;
    }
  }
  if (!dated) throw Error('未识别到带发布日期的条目');
  return distinct(result);
}

export function parseArchive(html, job) {
  if (job.type==='feed') return syndication(html,job);
  if (job.type==='wordpress') return wordPress(html,job);
  const root = parseInert(html);
  root.querySelectorAll('script,style,iframe,noscript,nav,footer,aside,svg,form').forEach(n=>n.remove());
  if (job.source==='indy') {
    const h1 = clean(root.querySelector('h1')?.textContent);
    const [y,m,d] = job.day.split('-');
    if (h1 && /archive/i.test(h1) && /\d{4}/.test(h1) &&
        dayLabel(h1.replace(/^.*?archive\s*[:–—-]?\s*(?:for\s+)?/i,''),MONTHS[+m-1],y)!==+d &&
        !h1.includes(job.day)) throw Error('归档日期不匹配');
  }
  if (root.querySelector('title')?.textContent.match(/just a moment|captcha|access denied|request blocked|attention required/i)) throw Error('来源需要浏览器验证');
  if (job.type==='cards') return datedCards(root,job);
  const links = job.type==='month' || job.source==='live' ? dayLinks(root,job) : root.querySelectorAll('a[href]');
  const found = new Map();
  for (const a of links) {
    const item = entry(a,job);
    if (!item) continue;
    const prior = found.get(item.url);
    if (!prior || prior.title.length > item.title.length) {
      item.wordCount ??= prior?.wordCount;
      found.set(item.url,item);
    } else prior.wordCount ??= item.wordCount;
  }
  if (job.type!=='month' && !links.length && !root.querySelector('h1,h2')) throw Error('未识别到目录');
  return [...found.values()];
}

// Within each round, favour recommended publications without hiding smaller ones.
export function interleave(list) {
  const seenTitles = new Set(), seenUrls = new Set(), bySource = new Map(Object.keys(sources).sort((a,b)=>sources[b].rank-sources[a].rank).map(k=>[k,[]]));
  for (const item of [...list].sort((a,b)=>b.priority-a.priority || a.title.localeCompare(b.title,'en'))) {
    const key = item.title.toLowerCase().replace(/[^a-z0-9]/g,'');
    if (seenUrls.has(item.url) || seenTitles.has(key)) continue;
    seenTitles.add(key); seenUrls.add(item.url);
    bySource.get(item.source).push(item);
  }
  const result=[];
  for (let i=0;result.length<seenUrls.size;i++) {
    for (const group of bySource.values()) if (group[i]) result.push(group[i]);
  }
  return result;
}

export function parseArticle(html,source,info) {
  return extractArticle(parseInert(html),source,info);
}

async function requestPage(job, signal, isIndex) {
  signal.throwIfAborted();
  const combined = AbortSignal.any([signal,AbortSignal.timeout(isIndex?11000:25000)]);
  // Retry a transient article failure once within the original timeout. Never
  // retry denials, rate limits, invalid pages or user cancellations.
  for(let attempt=0;;attempt++) {
    try {
      const response=await fetch(job.url,{credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',signal:combined});
      if (isIndex && response.status===404 && ['guardian','indy','month'].includes(job.type)) return null;
      if (!isIndex && !attempt && [502,503,504].includes(response.status) && !response.headers.get('Retry-After')) {
        await response.body?.cancel().catch(()=>{});
      } else {
        if ([401,403].includes(response.status)) throw Error('原刊限制访问（HTTP '+response.status+'），请打开原文查看。');
        if (response.status===429) throw Error('原刊暂时限制请求频率（HTTP 429），请稍后重试。');
        if (!response.ok) throw Error('来源返回 HTTP '+response.status);
        const url=allowedUrl(response.url,job.url,job.source,isIndex);
        if (!url) throw Error('来源地址异常');
        if (isIndex && job.type!=='feed' && url.pathname.replace(/\/$/,'')!==new URL(job.url).pathname.replace(/\/$/,'')) {
          throw Error('来源重定向至其他日期或栏目');
        }
        if (!isIndex && /^\/(?:(?:login|signin|subscribe|register|account|consent)(?:\/.*)?)?$/i.test(url.pathname))
          throw Error('原文跳转到了首页或账户页，请前往原刊查看。');
        if (+response.headers.get('Content-Length')>12_000_000) throw Error('页面过大');
        const html=await response.text();
        if (html.length>12_000_000) throw Error('页面过大');
        return {html,url:url.href};
      }
    } catch (e) {
      signal.throwIfAborted();
      if (combined.aborted) throw Error('连接超时');
      if (!(e instanceof TypeError)) throw e;
      if (attempt || isIndex) throw Error('无法连接，检查网络或站点权限');
    }
    await new Promise(resolve=>setTimeout(resolve,350));
    signal.throwIfAborted();
  }
}

export async function loadIndex(job, signal) {
  let result;
  try {
    const page = await requestPage(job, signal, true);
    signal.throwIfAborted();
    result=page===null?[]:parseArchive(page.html,job);
    if (result.length || !job.fallback) return result;
  } catch (err) {
    signal.throwIfAborted();
    if (!job.fallback) throw err;
    result=err;
  }
  const backup={...job.fallback,day:job.day,source:job.source};
  try { return await loadIndex(backup,signal); }
  catch {
    signal.throwIfAborted();
    if (Array.isArray(result)) return result;
    throw Error(result.message+'，备用目录也未能读取');
  }
}
export async function loadBody(item, signal) {
  if (!allowedUrl(item.url, item.url, item.source)) throw Error('原刊链接无效');
  const {html,url} = await requestPage(item, signal, false);
  signal.throwIfAborted();
  return parseArticle(html,item.source,{...item,finalUrl:url});
}

import { clean, countWords, MONTHS, two } from './text.mjs';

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
    if (!path.includes(job.stamp) || !/\/[\w%-]+\/?$/.test(path) || /\/all\/?$/.test(path)) return null;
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
  if (!topic) return null;
  const priority = (/^(?:why|can|could|what|how|is|are|when|does|should|where|will|do)\b/i.test(title) ? 4 : 0)
    + (/\b(?:research|evidence|study|scientists|explain|finds|reveals|survey|according|learn|suggests)\b/i.test(title) ? 2 : 0)
    + (title.length < 105 ? 1 : 0);
  const wordCount=publishedWords(words) ?? taggedCount(a) ?? taggedCount(a.closest('article,li'));
  return {source:job.source, url:u.href, title, topic, day:job.day, priority, wordCount};
}
function dayLinks(root,job) {
  // Live Science lists articles under ordinal day labels within a month.
  const [year,month,dd] = job.day.split('-');
  const monthName = MONTHS[+month-1];
  const shown = clean(root.querySelector('title')?.textContent);
  if (shown && /archive/i.test(shown) && /\b20\d\d\b/.test(shown) && !shown.toLowerCase().includes((monthName+' '+year).toLowerCase())) throw Error('归档月份不匹配');
  const pattern = new RegExp('^'+monthName+'\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+'+year+')?$','i');
  let date = 0, recognized = false;
  const links = [];
  const groups=root.querySelectorAll('.archive__item--heading');
  if (groups.length) {
    for (const heading of groups) {
      const match=clean(heading.textContent).match(pattern);
      if (!match) continue;
      recognized=true;
      if (+match[1]===+dd && heading.nextElementSibling) {
        links.push(...heading.nextElementSibling.querySelectorAll('a[href]'));
      }
    }
    if (recognized) return links;
  }
  for (const el of root.querySelectorAll('li,dt,h2,h3,h4,strong,span,time,div,p,a[href]')) {
    if (el.matches('a[href]')) {
      if (date === +dd) links.push(el);
      continue;
    }
    if (el.childElementCount>3) continue;
    const m = clean(el.textContent).match(pattern) || clean(el.firstChild?.nodeValue).match(pattern);
    if (m) { date=+m[1]; recognized = true; }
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
    const alternate=fields.find(x=>x.localName==='link' && (!x.hasAttribute('rel') || x.getAttribute('rel')==='alternate'));
    const href=value('origLink') || alternate?.getAttribute('href') || clean(alternate?.textContent) || value('guid');
    const pathDay=href.split(/[?#]/,1)[0].match(/\/(20\d\d)\/(\d\d)\/(\d\d)\//)?.slice(1).join('-');
    // Ignore last-build and modified timestamps. A change to a story does
    // not make its original publication date change.
    const day=pathDay || publicationDay(value('published') || value('pubDate') || value('date'),sources[job.source].zone);
    if (!day) continue;
    dated++;
    if (day!==job.day) continue;
    matched++;
    if (!allowedUrl(href.replace(/^http:\/\//i,'https://'),job.url,job.source)) continue;
    valid++;
    const tag=fields.find(x=>/^word[-_]?count$/i.test(x.localName));
    result.push(textItem(href,value('title'),job,tag?.textContent));
  }
  if (nodes.length && !dated) throw Error('订阅没有提供可核实的发布日期');
  if (matched && !valid) throw Error('未找到原刊直达链接');
  return distinct(result);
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
        !h1.replaceAll(',','').toLowerCase().includes([MONTHS[+m-1],Number(d),y].join(' ').toLowerCase()) &&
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

const nonContent = /^(?:Related\b|Read (?:more|also)\b|More (?:from|on)\b|You may (?:also )?like\b|Sign (?:up|in)\b|Subscribe\b|Support (?:us|the Guardian)\b|Skip (?:past|to)\b|Join (?:us|our)\b|Watch (?:now|live)\b|Topics\b|Photograph:|Image credit:|Explore more on|Share (?:on|this)|Follow us\b|Register (?:now|for)|Please (?:refresh|enter|sign)|Thank you for registering|We may earn|When you purchase through|Get (?:the|our) (?:latest|free)|From (?:reproductive rights|Westminster)|Your support helps|As your White House correspondent|Independent journalism|This article was amended|This is an extract|Reporting by|Additional reporting|Our (?:free|weekly|daily) newsletter)\b/i;
export function parseArticle(html, source) {
  const root = parseInert(html);
  const restricted = [...root.querySelectorAll('script[type="application/ld+json"]')].some(s=>/"isAccessibleForFree"\s*:\s*"?false\b/i.test(s.textContent));
  if (restricted || root.querySelector('[itemprop="isAccessibleForFree" i][content="false" i], [data-paywall="true"]'))
    throw Error('来源标注了阅读限制，请前往原刊查看。');
  if (root.querySelector('[data-testid="paywall"],[data-access="subscriber-only"],[data-subscriber-only="true"]') ||
      /(?:subscribe|sign in|log in) to (?:continue reading|read (?:this|the full) article)|this article is (?:only )?for subscribers/i.test(clean(root.querySelector('article,main')?.textContent)))
    throw Error('这篇文章有阅读限制，请前往原刊查看。');
  root.querySelectorAll('script,style,nav,footer,aside,form,button,iframe,figure,figcaption,noscript,svg,video,header,dialog,template,blockquote.twitter-tweet,[hidden],[aria-hidden="true"],[role="complementary"],[role="navigation"],[data-component="newsletter-signup"],[data-component="rich-link"],[class*="newsletter" i],[class*="advertis" i],[class*="sidebar" i],[class*="related-" i],[class*="caption" i],[class*="paywall" i],[class*="contribution" i],[class*="read-more" i],[class*="recommended" i],[data-testid*="promo" i]').forEach(n=>n.remove());
  const author = clean(root.querySelector('meta[name="author" i]')?.content || root.querySelector('[rel=author],[itemprop=author],.byline')?.textContent).slice(0,95);
  const selectors = {
    guardian:['.article-body-commercial-selector','[data-gu-name="body"]','.content__article-body','#maincontent'],
    conversation:['.article-body','.article__body','[itemprop="articleBody"]'],
    psychology:['.field-name-body','.field--name-body','.blog-entry__body'],
    daily:['#story_text','#storytext'],
    bbc:['[data-component="text-block"]','[data-testid="text-block"]'],
    npr:['#storytext','.storytext'],
    economist:['.article__body','.article__body-text'],
    sciam:['.article-body','[data-testid="article-body"]'],
    atlantic:['.article-body','[class*="ArticleBody"]'],
    hbr:['.article-body','.article-content','.article-body-content'],
    bps:['.field--name-body','.field--name-field-body','.prose'],
    week:['#article-body','.text-copy'],
    nyt:['section[name="articleBody"]','[data-testid="article-body"]'],
    science:['.article__body','.article__main','.core-section'],
    forbes:['.article-body','.body-container','.article-body-container'],
    live:['#article-body','.text-copy','.article-body'],
    indy:['#articleContent #main','.main-wrapper #main','#main-content #article-body','#article-body','#main-content [data-component="text-block"]','.article-body','[data-testid="article-body"]']
  };
  for (const selector of [...(selectors[source] || []),'[itemprop="articleBody"]','.entry-content','#article-body','.article-body','.article__body','.article-content','.post-content','[data-testid="article-body"]','.story-body','article','main','#main-content','[role="main"]']) {
    const parts = [...root.querySelectorAll(selector)];
    const seen = new Set(), paras = [];
    for (const node of parts) {
      for (const p of node.querySelectorAll('p')) {
        const line = clean(p.textContent);
        if (!line || seen.has(line) || nonContent.test(line) || line.length>5500 ||
            /thanks for (?:signing|subscribing)|your inbox|unsubscribe|our privacy policy|please (?:register|subscribe|log in) to (?:read|continue)|the independent (?:is trusted|relies on)|the independent is on the ground|donation allows us/i.test(line) ||
            countWords(line)<2 || (p.children.length && clean(p.querySelector('a')?.textContent)===line)) continue;
        seen.add(line);
        paras.push(line);
      }
    }
    if (paras.length >= 2 && countWords(paras.join(' ')) >= 55) return {paras, author};
  }
  throw Error('没有识别出可公开阅读的连续段落。可打开原刊，或粘贴有权使用的英文。');
}

async function requestPage(job, signal, isIndex) {
  const combined = AbortSignal.any([signal,AbortSignal.timeout(isIndex?11000:25000)]);
  let response;
  try {
    response = await fetch(job.url, {credentials:'omit', cache:'no-store', referrerPolicy:'no-referrer', signal:combined});
  } catch (e) {
    if (signal.aborted) throw signal.reason;
    throw Error(combined.aborted ? '连接超时' : '无法连接，检查网络或站点权限');
  }
  if (isIndex && response.status===404 && ['guardian','indy','month'].includes(job.type)) return null;
  if (!response.ok) throw Error('来源返回 HTTP '+response.status);
  const url = allowedUrl(response.url,job.url,job.source,isIndex);
  if (!url) throw Error('来源地址异常');
  if (isIndex && job.type!=='feed' && url.pathname.replace(/\/$/,'')!==new URL(job.url).pathname.replace(/\/$/,'')) {
    throw Error('来源重定向至其他日期或栏目');
  }
  if (+response.headers.get('Content-Length')>12_000_000) throw Error('页面过大');
  const html = await response.text();
  if (html.length>12_000_000) throw Error('页面过大');
  return html;
}

export async function loadIndex(job, signal) {
  try {
    const html = await requestPage(job, signal, true);
    signal.throwIfAborted();
    return html===null ? [] : parseArchive(html, job);
  } catch (err) {
    signal.throwIfAborted();
    if (!job.fallback) throw err;
    const backup={...job.fallback,day:job.day,source:job.source};
    try { return await loadIndex(backup,signal); }
    catch (fallbackError) {
      signal.throwIfAborted();
      throw Error(err.message+'，备用目录也未能读取');
    }
  }
}
export async function loadBody(item, signal) {
  if (!allowedUrl(item.url, item.url, item.source)) throw Error('原刊链接无效');
  const html = await requestPage(item, signal, false);
  signal.throwIfAborted();
  return parseArticle(html,item.source);
}

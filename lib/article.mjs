import {clean,countWords,sentences} from './text.mjs';

// Choose a story before looking for text. Selectors are in decreasing order of
// specificity. Never pool paragraphs from all <article>s on a rolling news page.
const bodies={
  guardian:['.article-body-commercial-selector','[data-gu-name="body"]','.content__article-body','#maincontent'],
  conversation:['.article-body','.article__body','[itemprop~="articleBody"]'],
  psychology:['.field-name-body','.field--name-body','.blog-entry__body','.blog-entry__content'],
  daily:['#story_text','#storytext'],
  bbc:['[data-component="text-block"],[data-testid="text-block"]','.ssrcss-article'],
  npr:['#storytext','.storytext'],
  economist:['.article__body','.article__body-text','[data-testid="article-text"]'],
  sciam:['.article-body','[data-testid="article-body"]','[data-testid="article-content"]'],
  atlantic:['.article-body','[class*="ArticleBody"]'],
  quartz:['.js_post-content','[data-testid="post-content"]','.post-content'],
  hbr:['.article-body','.article-content','.article-body-content','#article-content'],
  bps:['.field--name-body','.field--name-field-body','.prose'],
  week:['#article-body','.text-copy'],
  nyt:['section[name="articleBody"]','[data-testid="article-body"]'],
  science:['.article__body','.article__main','.core-section'],
  forbes:['.article-body','.body-container','.article-body-container'],
  live:['#article-body','.text-copy','.article-body'],
  indy:['#articleContent #main','.main-wrapper #main','#main-content #article-body','#article-body',
    '#main-content [data-component="text-block"]','.article-body','[data-testid="article-body"]','#articleContent'],
  popsci:['.wp-block-post-content','.entry-content','.post-content'],
  discover:['.article-body','[data-testid="article-content"]','.article__content'],
  digest:['.entry-content','.article-content','.wp-block-post-content']
};
const common=['[itemprop~="articleBody"]','[data-component="article-body"]','[data-testid="article-body"]',
  '#article-body','.article-body','.article__body','.article-content','.article__content','.story-body',
  '.entry-content','.post-content','.wp-block-post-content','.story-content','[data-module="ArticleBody"]'];
const typed='article,[itemtype$="/Article"],[itemtype$="/NewsArticle"],[role="article"]';
const main='main,#main-content,[role="main"]';
const heading='h1,h2,h3,h4,h5,h6,[role="heading"]';
const challenge=/just a moment|captcha|access denied|request blocked|attention required|verify (?:that )?you are human|robot check|enable javascript and cookies to continue/i;
const gate=/(?:subscribe|sign in|log in|register|create (?:a|an) (?:free )?account) (?:now |for free )?to (?:continue|keep reading|finish reading|unlock (?:this|the)|read (?:on|more|this (?:article|story)|the (?:full|rest)))|(?:this (?:article|story|content) is |available )?(?:only (?:available )?(?:for|to) subscribers|exclusive to subscribers)|you(?:’|')ve reached (?:your|the) (?:monthly |free )?(?:article )?limit/i;
const restricted='来源标注了阅读限制，请前往原刊查看。';
const mismatch='页面已跳转或标题与所选文章不符，请打开原文核对。';
const plain=x=>typeof x==='string'?clean(x):'';
const fold=x=>plain(x).toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
function similar(a,b) {
  const x=fold(a),y=fold(b);
  if (!x || !y) return false;
  if (x===y || (Math.min(x.length,y.length)>12 && (x.includes(y)||y.includes(x)))) return true;
  const tokens=str=>new Set(str.split(' ').filter(w=>w.length>2&&!/^(the|and|with|for|that|are|how|why|can|from|this|what)$/.test(w)));
  const left=tokens(x),right=tokens(y);
  const hits=[...left].filter(w=>right.has(w)).length;
  return hits>=2 && hits>=.6*Math.min(left.size,right.size);
}
function sameStory(href,expected) {
  if (!plain(href)||!expected) return false;
  try {
    const a=new URL(href,expected),b=new URL(expected);
    const path=u=>u.pathname.replace(/\/(?:amp\/?)?$/,'');
    return a.hostname.replace(/^www\./,'')===b.hostname.replace(/^www\./,'') && path(a)===path(b);
  } catch {return false}
}
function metadata(root,info) {
  // Only inspect article nodes. ItemList, recommendations and application state
  // are never sources for body text. Keep explicit access limits fail-closed.
  const entries=[];
  function visit(node,depth=0) {
    if (!node || typeof node!=='object' || depth>6) return;
    if (Array.isArray(node)) {for(const child of node)visit(child,depth+1);return}
    const types=[node['@type']].flat();
    const article=types.some(x=>typeof x==='string'&&/(?:Article|NewsPosting|BlogPosting|ReportageNewsArticle)$/i.test(x));
    const addr=plain(node.url)||plain(node.mainEntityOfPage?.['@id'])||plain(node.mainEntityOfPage)||plain(node['@id']);
    const same=!!addr && !addr.startsWith('#') && (sameStory(addr,info.url)||sameStory(addr,info.finalUrl));
    const matchesTitle=similar(node.headline,info.title);
    const elsewhere=addr && info.url && !same && !matchesTitle;
    if ((article || !types[0] || types.includes('WebPage')) && !elsewhere &&
        (String(node.isAccessibleForFree).toLowerCase()==='false' ||
         [node.hasPart].flat().some(p=>String(p?.isAccessibleForFree).toLowerCase()==='false'))) throw Error(restricted);
    if (article && !elsewhere) entries.push({node,same,matchesTitle});
    visit(node['@graph'],depth+1);
    visit(node.mainEntity,depth+1);
  }
  for(const el of root.querySelectorAll('script[type^="application/ld+json" i]')) {
    const text=el.textContent.trim();
    let data;
    try{data=JSON.parse(text)}catch {
      if (/"isAccessibleForFree"\s*:\s*"?false\b/i.test(text)) throw Error(restricted);
      continue;
    }
    visit(data);
  }
  return entries;
}

const strip='script,style,nav,footer,aside,form,button,input,iframe,figure,figcaption,noscript,svg,video,audio,'+
  'dialog,template,picture,canvas,table,object,embed,[hidden],[inert],[aria-hidden="true" i],'+
  '[role="complementary"],[role="navigation"],[role="banner"],[role="dialog"],[role="contentinfo"],'+
  '[itemprop~="author"],[itemprop~="caption"],[itemprop~="datePublished"],[rel="author"],[role="doc-endnotes"]';
// Match component names, not arbitrary substrings like "ad" inside "reading".
const widget=/(?:^|[\s_-])(?:ad|ads|adslot|advert(?:isement|ising|orial)?|adverts|sponsor(?:ed)?|outbrain|taboola|newsletter(?:s)?|newsletter-signup|signup|sign-up|paywall|registration-wall|subscriptions?|subscribe|contributions?|donate|donation|related|recommended|recommendations?|recirc(?:ulation)?|read-?(?:more|next|also)|more-?(?:stories|articles|like-this|from)|you-may-like|rich-link|promo(?:tion|ted)?|rail|sidebar|popular|trending|most-?(?:read|viewed|popular)|next-article|story-card|article-card|teaser|card-list|crosslink|share|sharing|social|twitter-tweet|instagram-media|embed|pull-?quote|byline|author(?:s)?|bio|credits?|caption|standfirst|breadcrumb|masthead|comments?|commenting|copyright|cookie|tags|taxonomy|topics|references?|footnotes?|sources-list|key-points|essential-reads|find-a-therapist)(?:$|[\s_-])/i;
function prune(root) {
  root.querySelectorAll(strip).forEach(n=>n.remove());
  for(const e of root.querySelectorAll('[class],[id],[data-component],[data-gu-name],[data-testid],[data-module],[data-type],[aria-label],[style]')) {
    if (/(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*hidden)\b/i.test(e.getAttribute('style')||'')) {
      e.remove();continue;
    }
    // Do not edit prose because of a topic tag on a WordPress post or the
    // accessibility label of a link used as a word inside a sentence.
    if (e.matches('a') && e.closest('p,li,blockquote')) continue;
    const name=['class','id','data-component','data-gu-name','data-testid','data-module','data-type']
      .map(k=>e.getAttribute(k)||'').join(' ').replace(/([a-z])([A-Z])/g,'$1-$2');
    const label=e.matches('section,div,[role="region"]')?e.getAttribute('aria-label')||'':'';
    if (widget.test(name.replace(/\b(?:tag|category)-\S+/gi,'')) ||
        /^(?:related|recommended|share|advertisement|newsletter|more stories|read next|most popular)\b/i.test(label)) e.remove();
  }
}
const terminal=/^(?:story source|journal references?|cite this page|references|bibliography|further reading|about the authors?|author bio|more about|topics|explore more(?: on (?:this topic|these topics))?|join our commenting forum|most (?:viewed|popular|read)|trending(?: now)?|comments(?: \(\d+\))?|more from (?:the )?author|copyright(?: information)?)\s*[:：]?$/i;
const lead=/^(?:advertisement\b|sponsored (?:by|content)|read (?:more|also|next)\b|what to read next|related(?: articles?|stories|links|content|coverage|news|reading)?\s*[:：]|related (?:stories|articles|coverage|links|news)$|more (?:from|on this)\b|you (?:may|might) (?:also )?(?:like|enjoy)\b|recommended (?:for you|reading)|sign (?:up|in)\b|log in\b|subscribe\b|support (?:us|the guardian)\b|skip (?:past|to)\b|join (?:us|our|the conversation|thought-provoking conversations)\b|join (?:more than )?[\d,.]+\+? (?:other )?(?:readers|subscribers)|watch (?:now|live|full video)\b|latest videos from|share (?:on|this)\b|follow (?:us|the author)\b|register (?:now|for)\b|please (?:refresh|enter|sign|register|subscribe|log in)\b|thank you for registering|we may earn|when you purchase through|your support helps|independent journalism\b|as your white house correspondent|this article (?:was (?:amended|updated|first published|originally published)|previously stated)|(?:editor[’']?s? note|correction|reporting by|additional reporting)\b|this is an extract|want to bookmark|already a (?:member|subscriber)|become (?:a|an) (?:member|independent member|subscriber)|add .{1,35} as a preferred source|by submitting (?:your|this)|by (?:signing up|registering),? you|your newsletter sign-up|materials provided by|find a therapist\b|click here (?:for|to)|(?:article|story) continues (?:after|below)|original reporting and incisive analysis|escape your echo chamber\b|our (?:free|weekly|daily) newsletter)\b/i;
function isExtra(line) {
  return lead.test(line) || /^(?:related|read|source|newsletter|the week|also read|key points|discover more|advertising|share(?: article)?|reuse this content|full story)\s*[:：]?$/i.test(line) ||
    /^(?:a free (?:daily|weekly) email with|prefer the guardian on google|your source for the latest research news|you must confirm your public display name|please logout and then login)/i.test(line) ||
    /^(?:related|also read|source|credit|image|photo|photograph|illustration)\s*[:：]\s*/i.test(line) ||
    /(?:^|[.(\s])(?:photograph|image credit|photo credit|illustration|image|video credit):\s+.{1,180}\)?$/i.test(line) ||
    /(?:straight to your inbox|direct(?:ly)? to your inbox|unsubscribe|thanks for (?:signing|subscribing)|our privacy policy|the independent (?:is trusted|relies on|is on the ground)|donation allows us)/i.test(line) ||
    (/newsletter/i.test(line) && /sign[- ]?up|subscribe|delivered|newsletter (?:sign|from)|your inbox/i.test(line)) ||
    /^\s*(?:©|all rights reserved|(?:published|updated|last updated)\s*(?::|on\b|\d))| essential reads$/i.test(line);
}

// Keep inline markup as plain text. A paragraph can also be a leaf div, an
// unwrapped quote or a list item. Do not turn a whole layout div into one line.
const block='p,li,div,section,blockquote,[role="paragraph"],'+heading;
function paragraphs(nodes,title,author,mode) {
  const seen=new Set(),out=[];
  for (const node of nodes) {
    const elements=node.querySelectorAll(block);
    const candidates=node.matches('p,li,blockquote,[role="paragraph"]') || !elements.length?[node]:elements;
    for (const el of candidates) {
      if (el.matches('div,section,li,blockquote') && el.querySelector(block+',ul,ol')) continue;
      const line=clean(el.textContent);
      if (!line) continue;
      if (line.length<80 && terminal.test(line)) return out;
      if (el.matches(heading)) continue;
      if (mode==='loose' && !el.matches('p,blockquote,[role="paragraph"]')) continue;
      const links=[...el.querySelectorAll('a')];
      if (links.length && !/[\p{L}\p{N}]/u.test(links.reduce((s,a)=>s.replace(a.textContent,''),el.textContent))) continue;
      if (links.length && links.reduce((n,x)=>n+clean(x.textContent).length,0)>.84*line.length && (links.length>1 || !/[.!?]["'”’]?$/.test(line))) continue;
      if (el.matches('div,section') && !el.querySelector('br') && (countWords(line)<5 || !/[.!?]["'”’)]?$/.test(line))) continue;
      let chunks=[line];
      if (el.querySelector('br')) {
        const copy=el.cloneNode(true);
        copy.querySelectorAll('br').forEach(br=>br.replaceWith('\n'));
        chunks=copy.textContent.split(/\n\s*\n/);
      }
      for(const chunk of chunks) {
        const t=clean(chunk);
        if (!t || seen.has(t) || !countWords(t) || isExtra(t) ||
            t===title || t===author || (author && t==='By '+author)) continue;
        seen.add(t);
        if (t.length<=12000) out.push(t);
        else if (t.length<=500000) out.push(...sentences([t]).filter(s=>s.length<=12000));
      }
    }
  }
  return out;
}
function usable(paras,mode) {
  const n=countWords(paras.join(' '));
  if (mode==='loose') return paras.length>=2 && n>=40;
  if (mode==='body') return paras.length>=2 ? n>=16 : n>=28;
  return paras.length>=2 ? n>=24 : n>=40;
}
function chooseStory(root,info,selectors) {
  const stories=[...root.querySelectorAll(typed)].filter(x=>!x.parentElement?.closest(typed));
  if (!stories.length) return null;
  // Some sites use <article> only for the recommendation cards below a div-based story.
  if (stories.every(n=>!n.matches(selectors)&&!n.querySelector(selectors)) &&
      [...root.querySelectorAll(selectors)].some(n=>!n.closest(typed)&&!n.querySelector(typed))) {
    stories.forEach(n=>n.remove());
    return null;
  }
  if (stories.length===1) return stories[0];
  const scored=stories.map(node=>{
    const h=node.querySelector('h1,h2,[itemprop="headline"]');
    const url=node.getAttribute('itemid')||h?.querySelector('a')?.getAttribute('href')||node.querySelector('link[itemprop="url"]')?.getAttribute('href');
    const identity=sameStory(url,info.url)||similar(h?.textContent,info.title);
    const score=100*Number(identity)+30*Number(!!node.querySelector('h1'))+
      10*Number(node.matches(selectors)||!!node.querySelector(selectors))+Number(!!node.closest(main))+
      3*Number(node.querySelectorAll('p').length>=2);
    return {node,score};
  }).sort((a,b)=>b.score-a.score);
  if (scored[0].score===scored[1].score || scored[0].score<10) throw Error('无法确认页面中的哪篇是所选正文，请打开原文核对。');
  return scored[0].node;
}
function structured(entries,info,h1,author) {
  // Only an explicitly public, identified article can fill a missing HTML body.
  const matches=entries.filter(({node,same,matchesTitle})=>{
    if (String(node.isAccessibleForFree).toLowerCase()!=='true' || typeof node.articleBody!=='string') return false;
    if (info.url && (plain(node.url)||plain(node.mainEntityOfPage?.['@id'])) && !same) return false;
    return same || matchesTitle || similar(h1,node.headline);
  });
  if (matches.length!==1) return null;
  const data=matches[0].node;
  if (data.articleBody.length>500000 || gate.test(data.articleBody)) return null;
  const tpl=document.createElement('template');
  tpl.innerHTML=data.articleBody;
  if(tpl.content.querySelector('[data-paywall],[data-subscriber-only],[data-testid="paywall"]'))return null;
  prune(tpl.content);
  tpl.content.querySelectorAll('header,article').forEach(n=>n.remove());
  const el=tpl.content.ownerDocument.createElement('section');
  if (tpl.content.querySelector('p,div,li,blockquote')) el.append(tpl.content);
  else {
    tpl.content.querySelectorAll('br').forEach(br=>br.replaceWith('\n'));
    for (const line of tpl.content.textContent.split(/[\r\n]+/)) {
      const p=el.ownerDocument.createElement('p');
      p.textContent=line;el.append(p);
    }
  }
  const paras=paragraphs([el],info.title,author,'body');
  if (!usable(paras,'body')) return null;
  const by=[data.author].flat().map(x=>plain(x?.name)||plain(x)).filter(Boolean).join(', ');
  return {paras,author:author || by.slice(0,95)};
}

export function extractArticle(root,source,info={}) {
  if (challenge.test(root.querySelector('title')?.textContent||'') || root.querySelector('#challenge-form,#cf-challenge-running'))
    throw Error('来源需要浏览器验证，请打开原刊查看。');
  const entries=metadata(root,info);
  if (root.querySelector('[itemprop="isAccessibleForFree" i][content="false" i],[data-paywall="true"],[data-testid="paywall"],[data-access="subscriber-only"],[data-subscriber-only="true"]')) throw Error(restricted);
  root.querySelectorAll('script,noscript,style,template').forEach(el=>el.remove());
  const text=clean(root.textContent);
  if (gate.test(text)) throw Error(restricted);
  const metaAuthor=clean(root.querySelector('meta[name="author" i]')?.content);
  const h1=clean(root.querySelector('h1')?.textContent);
  const pageTitle=h1||clean(root.querySelector('meta[property="og:title"]')?.content);
  const canonical=root.querySelector('link[rel="canonical"]')?.getAttribute('href');
  const moved=info.finalUrl && !sameStory(info.url,info.finalUrl);
  if (info.url && (moved || canonical && !sameStory(canonical,info.url)) &&
      !similar(pageTitle,info.title) && !entries.some(x=>x.same && x.matchesTitle)) throw Error(mismatch);
  const articleAuthors=new WeakMap();
  for (const node of [root,...root.querySelectorAll(typed)]) {
    const by=node.querySelector('[rel=author],[itemprop=author],.byline');
    if (by) articleAuthors.set(node,clean(by.textContent));
  }
  prune(root);
  const selectors=[...new Set([...(bodies[source]||[]),...common])];
  const story=chooseStory(root,info,selectors.join(','));
  const author=(metaAuthor||articleAuthors.get(story||root)||'').slice(0,95);
  const scope=story||root;
  scope.querySelectorAll('header').forEach(n=>n.remove());
  // Nested article cards do not belong to the selected article.
  if (story) story.querySelectorAll('article,[role="article"]').forEach(n=>{
    if (n.matches('article') || n.querySelector(heading)) n.remove();
  });
  let explicit=false;
  for(const selector of selectors) {
    const matches=story?.matches(selector)?[story]:[...scope.querySelectorAll(selector)];
    if (!matches.length) continue;
    const parts=matches.filter(n=>!n.parentElement?.closest(selector) || n===story);
    if (!parts.length) continue;
    // These publishers deliver consecutive blocks, often one per paragraph.
    const grouped=/(?:text-block|article-text|article__body-text|section\[name="articleBody"\]|\.text-copy|\.core-section|\.body-container)/.test(selector);
    const groups=grouped?[parts]:parts.map(n=>[n]);
    for (const group of groups) {
      const paras=paragraphs(group,info.title||h1,author,'body');
      if (paras.length) explicit=true;
      if (usable(paras,'body')) return {paras,author};
    }
  }
  // An identified short body must not grow by borrowing adjacent page text.
  if (!explicit) {
    const outer=story || root.querySelector(main);
    const mode=story?'story':'loose';
    if (outer && (story || h1 || root.querySelector('meta[property="og:type"][content="article"]'))) {
      const paras=paragraphs([outer],info.title||h1,author,mode);
      if (usable(paras,mode)) return {paras,author};
    }
  }
  const fallback=structured(entries,info,h1,author);
  if (fallback) return fallback;
  throw Error('没有识别出可公开阅读的连续段落。可打开原刊，或粘贴有权使用的英文。');
}

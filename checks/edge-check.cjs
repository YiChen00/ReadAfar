// npm install --no-save playwright@1.62.1  |  node checks/edge-check.cjs
// Archive, article, release and translation responses are synthetic. No external requests.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
const folder=path.resolve(process.env.READAFAR_PATH || path.join(__dirname,'..',require('node:fs').existsSync(path.join(__dirname,'../manifest.json'))?'':'ReadAfar'));
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const monthNames='January February March April May June July August September October November December'.split(' ');
const sampleTitles={
  science:'Why do some memories last longer than others?',
  education:'How a little extra time outdoors can change the school day',
  environment:'Restoring a wetland can bring wildlife back into the city',
  technology:'What happens when students put their phones away?',
  society:'The changing role of public libraries in small communities'
};
const body=Array.from({length:24},(_,i)=>'<p>Students in group '+(i+1)+' read the same story aloud in the classroom. Their observations gave the researchers a new question to explore after the lesson.</p>').join('');
const doc=body=>'<html><head><meta name="author" content="Example Writer"></head><body><nav><a href="/miss">Other</a></nav><main><article><header><p>Ignore me</p></header><section id="article-body" class="article-body-commercial-selector"><aside><p>Do not show this.</p></aside><p>Sign up for more newsletters here.</p>'+body+'</section></article></main><script>throw 1</script><img src="https://www.livescience.com/forbidden.png"></body></html>';
const requests=[],errors=[];
const run=async()=>{
 const {pathToFileURL}=require('node:url');
 const {sources,archives}=await import(pathToFileURL(path.join(folder,'lib/publishers.mjs')).href);
 const day='2026-12-14',jobs=archives(day,day);
 const extras=jobs.filter(j=>!['live','indy','guardian'].includes(j.source));
 const ctx=await chromium.launchPersistentContext('',{channel:'msedge',headless:true,args:['--disable-extensions-except='+folder,'--load-extension='+folder],viewport:{width:1400,height:940}});
 try {
   const sw=ctx.serviceWorkers()[0]||await ctx.waitForEvent('serviceworker',{timeout:8500});
   const base=new URL('index.html',sw.url()).href;
   console.log('Edge',ctx.browser()?.version(), 'MV3 extension active');
   let offline=false,slow=false,failOne=false,requestCount=0,slowLine=false,failLine=false;
   const p=await ctx.newPage();
   await p.clock.setFixedTime(new Date(2026,11,14,18,0,0));
   p.setDefaultTimeout(5200);
   const snap=async name=>{if(process.env.READAFAR_CAPTURE)await p.screenshot({path:path.join(process.env.READAFAR_CAPTURE,name+'.png')});};
   p.on('pageerror',e=>errors.push(e.message));
   p.on('console',m=>{if(m.type()==='error' && !m.text().includes('Failed to load resource'))errors.push(m.text());});
   let hold=false,release;
   const held=new Promise(resolve=>release=resolve);
   await p.route('https://**/*',async route=>{
     if (hold && !route.request().url().includes('livescience.com/archive/')) await held;
     const req=route.request(),url=new URL(req.url()),routePath=url.pathname;
     const send=html=>route.fulfill({status:200,contentType:'text/html;charset=utf-8',body:html});
     const stop=type=>requests.push({type,routePath,href:req.url(),headers:req.headers()});
     if (offline) return route.abort();
     if (url.hostname==='api.github.com' && routePath==='/repos/YiChen00/ReadAfar/releases/latest') {
       return route.fulfill({headers:{'access-control-allow-origin':'*'},json:{
         tag_name:'v1.2.2',draft:false,prerelease:false,assets:[],body:''
       }});
     }
     if (routePath.startsWith('/sitemap/')) {
       stop('index');return send('<h1>Daily</h1><a href="/2018/09/03/story.html">Wrong day science news article</a>');
     }
     if (url.hostname==='theweek.com' && routePath.startsWith('/archive/') && !routePath.endsWith('2026/12')) {
       stop('index');return send('<h2>March 4th</h2><a href="/reviews/news">Video review</a>');
     }
     if (routePath.startsWith('/wp-json/') && !url.searchParams.get('before').startsWith('2026-12-15')) {
       stop('index');return route.fulfill({json:[]});
     }
     const secondary=extras.find(j=>j.fallback?.url===req.url());
     if (secondary) {
       stop('index');
       if (secondary.fallback.type==='feed') return send('<rss version="2.0"><channel></channel></rss>');
       return send('<article><h3><a href="/2026/12/previous">An older report on teaching</a></h3><time datetime="2026-12-02"></time></article>');
     }
     const job=extras.find(j=>j.url===req.url());
     if (job) {
       stop('index');
       const s=job.source, title='How research changes everyday decisions in class '+s;
       const dest='https://'+sources[s].hosts[0]+(s==='bps'?'/research-digest':'')+'/article-of-the-day-'+s;
       if (job.type==='wordpress') return route.fulfill({json:[
         {date:day+'T15:50:00',link:dest,title:{rendered:title},word_count:s==='popsci'?500:1100},
         {date:'2025-03-05T11:00:00',link:dest+'/old',title:{rendered:'A story published on the wrong day'}}]});
       if (job.type==='month') return send('<h2>December 14th</h2><a href="'+dest+'">'+title+'</a><h2>December 13th</h2><a href="'+dest+'/old">An earlier day that should not be listed</a>');
       if (job.type==='cards') return send('<article><a href="'+dest+'"><h3>'+title+'</h3></a><time datetime="'+day+'"></time></article>');
       if(s==='conversation') return send('<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>'+title+'</title><wordCount>700</wordCount><link href="'+dest+'" rel="alternate"/><published>2026-12-14T15:10:00Z</published><updated>2026-12-15T10:00:00Z</updated></entry><entry><title>This only has a modified time</title><updated>2026-12-14T15:10:00Z</updated><link href="'+dest+'/old"/></entry></feed>');
       return send('<rss version="2.0"><channel><item><title><![CDATA['+title+']]></title><link>'+dest+'?utm_source=test</link><pubDate>Mon, 14 Dec 2026 13:14:00 GMT</pubDate>'+(s==='daily'?'<word_count>1,200</word_count>':'')+'<description>PRIVATE EXCERPT</description></item>'+
        '<item><title>A previous day cannot be included</title><link>'+dest+'/old</link><pubDate>Sun, 13 Dec 2026 19:14:00 GMT</pubDate></item>'+
        '<item><title>Follow a suspicious link instead</title><link>https://outside.example/</link><pubDate>Mon, 14 Dec 2026 13:14:00 GMT</pubDate></item></channel></rss>');
     }
     if(routePath.includes('article-of-the-day-')){stop('article');return send(doc(body));}

     if (/\/all$/.test(routePath)) {
       stop('index');const channel=routePath.split('/')[1];
       if(slow)await delay(250);
       if (failOne && channel==='environment') return route.fulfill({status:503,body:'unavailable'});
       const article=routePath.slice(0,-3)+'our-story';
       return send('<main><h1>'+channel+'</h1><li><h3><a '+(channel==='education'?'data-word-count="300"':'')+' href="'+article+'">'+sampleTitles[channel]+'</a></h3>'+
        '<a href="'+article+'" aria-label="'+sampleTitles[channel]+'"></a></li><li><a href="https://not-a-publication.test/'+article+'">Should not appear in results</a></li>'+
        '<a href="/science/2011/mar/07/wrong">Completely different day</a><a href="'+article+'-podcast">Weekly podcast on the world</a><img src="https://www.livescience.com/forbidden.png"></main>');
     }
     if (routePath.startsWith('/archive/') && url.hostname.includes('livescience')){
       stop('index'); const [,,y,m]=routePath.split('/'),mon=monthNames[+m-1];
       return send('<title>All content Archive | '+mon+' '+y+' | Live Science</title><h2>'+mon+' '+y+'</h2><ul>'+
        Array.from({length:31},(_,i)=>'<li class="archive__item archive__item--heading">'+mon+' '+(i+1)+'th</li><li><ul class="archive__list archive__list--article"><li><a href="/human-behavior/psychology/play-'+(i+1)+'-every-day">Can learning a new language change how we pay attention?</a></li><li><a href="/animals/fish/unusual-color-'+(i+1)+'">A surprising way that fish find their way home</a></li></ul></li>').join('')+'</ul>');
     }
     if (routePath.startsWith('/archive/')) {
       stop('index');const [y,m,d]=routePath.split('/').at(-1).split('-');
       return send('<h1>Archive : '+monthNames[+m-1]+' '+(+d)+', '+y+'</h1><ul><li>12:37 <a href="/climate-change/city-trees-b2751289.html">How trees help cities stay cool in summer</a></li><li><a href="/news/health/not-free-b2700010.html">Scientists examine the links between exercise and sleep</a></li><li><a href="/news/culture/gossip-b2700019.html">All the biggest movie awards of the year</a></li></ul>');
     }
     if (routePath.includes('not-free')) {stop('article');return send('<script type="application/ld+json">{"isAccessibleForFree":false}</script>'+doc(body));}
     if (/our-story|\.html|play-|unusual-color/.test(routePath)) {
       stop('article');if(slow) await delay(260);
       if(url.hostname.includes('independent')) return send('<main><article id="articleContent"><p>Promotional material should not be present on the page.</p><div id="main">'+body+'</div></article></main>');
       return send(doc(body));
     }
     if (url.hostname==='api.mymemory.translated.net') {
       stop('memory'); requestCount++; const id=requestCount; await delay(slowLine?300:40);
       if(failLine){failLine=false;return route.fulfill({status:503,body:'unavailable'});}
       return route.fulfill({json:{responseStatus:200,responseData:{translatedText:'在线测试译文 '+id}}});
     }
     if (url.hostname==='api.cognitive.microsofttranslator.com') {
       stop('azure');const a=JSON.parse(req.postData());
       return route.fulfill({json:a.map(({Text},k)=>({translations:[{text:'译文 '+k+'（'+Text.length+' 个字符）'}]}))});
     }
     stop('unexpected');
     return route.abort();
   });
   const ready=async()=>{await p.waitForFunction(()=>!document.querySelector('#index-status').textContent)};
   const loc=s=>p.locator(s), click=s=>loc(s).first().click();
   const mode=async name=>{
     await click('#mode-'+name);
     assert.equal(await loc('#reading-modes :checked').count(),1);
     assert.equal(await loc('#reading-modes :checked').getAttribute('value'),name);
   };
   const read=async()=>{await click('.read');await loc('.en').first().waitFor()};
   const home=async()=>{await click('#back');await loc('#shelf').waitFor()};
   const download=async bilingual=>{
     const [file]=await Promise.all([p.waitForEvent('download'),click('#download-start')]);
     const filename=file.suggestedFilename();
     assert.ok(filename.endsWith((bilingual?'中英对照':'英文')+'.docx'));
     if(process.env.READAFAR_CAPTURE) await file.saveAs(path.join(process.env.READAFAR_CAPTURE,bilingual?'bilingual.docx':'english.docx'));
     const data=require('node:fs').readFileSync(await file.path());
     assert.equal(data.readUInt32LE(0),0x04034b50);
     assert.equal(data.readUInt32LE(data.length-22),0x06054b50);
     const xml=data.toString('utf8');
     assert.equal(xml.split('<w:p>').length-1,(bilingual?96:48)+4);
     assert.equal(xml.split('本地译文').length-1,bilingual?48:0);
     assert.ok(xml.includes('group 24') && !xml.includes('PRIVATE EXCERPT'));
     await loc('#download').waitFor({state:'hidden'});
   };
   const noStorage=async()=>assert.deepEqual(await p.evaluate(async()=>[Object.keys(localStorage).filter(k=>!['folio.theme','folio.palette','readafar.updates'].includes(k)).length,sessionStorage.length,(await indexedDB.databases()).length,(await caches.keys()).length]),[0,0,0,0]);
   async function contrast(){
     return await p.evaluate(()=>{
       const luma=rgb=>rgb.match(/[0-9.]+/g).slice(0,3).map(s=>{
         const c=+s/255;return c<=.04045?c/12.92:((c+.055)/1.055)**2.4;
       }).reduce((s,x,i)=>s+x*[.2126,.7152,.0722][i],0);
       const paper=luma(getComputedStyle(document.documentElement).backgroundColor);
       const title=luma(getComputedStyle(document.querySelector('.story-title')).color);
       return (Math.max(title,paper)+.05)/(Math.min(title,paper)+.05);
     });
   }
   // Assert computed paint, not only aria-pressed or a preference value.
   const swatches={
     editorial:['fafaf8','ffffff','a62932','262626'],
     sepia:['f5efe6','fcf8f0','795538','403831'],
     forest:['f7f5ef','fdfcf8','34594d','33332f'],
     slate:['f3f5f7','fcfdfe','496b91','344054'],
     night:['181b20','1e2228','8db5a5','d1d5db'],
     white:['ffffff','ffffff','34594d','292929']
   };
   const rgb=hex=>'rgb('+hex.match(/../g).map(v=>parseInt(v,16)).join(', ')+')';
   async function checkPalette(tone,inReader=false){
     const [page,surface,accent,body]=swatches[tone].map(rgb);
     const actual=await p.evaluate(inReader=>{
       const style=q=>getComputedStyle(document.querySelector(q));
       const bg=q=>style(q).backgroundColor;
       const ink=q=>style(q).color;
       return [bg('html'),bg('.bar'),bg('#grid [aria-pressed=true]'),ink('.kicker'),ink('.brand em'),
         ink('#support-toggle .ico'),bg('.reading'),bg('.reading-tools'),ink('#byline'),
         bg('#config'),bg('#favorites'),bg('#definition'),...(inReader?[ink('.en')]:[])];
     },inReader);
     assert.deepEqual(actual,[page,page,accent,accent,accent,accent,surface,page,accent,surface,surface,surface,...(inReader?[body]:[])],tone);
     assert.equal(await loc('[data-tone][aria-pressed=true]').getAttribute('data-tone'),tone);
     await loc('#brand-mark').evaluate(img=>img.decode());
     assert.equal(await loc('#brand-mark').getAttribute('src'),'assets/icon128.png');
     assert.equal(await loc('#app-icon').getAttribute('href'),'assets/icon32.png');
     assert.equal(await loc('#brand-mark').evaluate(img=>getComputedStyle(img).backgroundColor),'rgb(255, 255, 255)');
     assert.equal(await loc('.mast > :not(.mast-copy)').count(),0);
     assert.equal(await loc('.code-paper').first().evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(255, 255, 255)');
   }
   await p.goto(base);
   await ready();
   const manifest=await p.evaluate(()=>chrome.runtime.getManifest());
   assert.deepEqual([manifest.name,manifest.short_name,manifest.action.default_title,manifest.version],
     ['ReadAfar','ReadAfar','ReadAfar','1.2.2']);
   assert.equal(await p.title(),'ReadAfar');
   assert.equal(await loc('.brand').innerText(),'ReadAfar');
   assert.equal(await loc('.footer>span').first().innerText(),'ReadAfar');
   assert.equal(await loc('.brand em').evaluate(el=>getComputedStyle(el).fontStyle),'italic');
   console.log('PASS ReadAfar 1.2.2 installed, including tab title, wordmark, and toolbar name');
   await checkPalette('editorial');
   await snap('home');assert.ok((await contrast())>7);
   const supportButton='#settings + #support-toggle';
   const support='#reader-support';
   assert.deepEqual(await loc('.tools .tool-action').evaluateAll(actions=>actions.map(b=>[
     b.id,b.innerText.trim(),b.getAttribute('aria-label'),b.title,b.querySelector('svg').getBoundingClientRect().width>0
   ])),[
     ['paste','','粘贴英文','粘贴英文',true],
     ['settings','','阅读设置','阅读设置',true],
     ['support-toggle','','读者支持','读者支持',true]
   ]);
   assert.equal(await loc(supportButton).getAttribute('aria-controls'),'reader-support');
   assert.equal(await loc(supportButton).getAttribute('aria-expanded'),'false');
   assert.equal(await loc(support).isVisible(),false);
   const initialY=(await loc('.mast').boundingBox()).y;
   const tabCount=ctx.pages().length;
   await click(supportButton);
   assert.equal(ctx.pages().length,tabCount);
   assert.equal(await loc('dialog[open],:popover-open,[aria-modal=true]:visible').count(),0);
   assert.equal(await loc(supportButton).getAttribute('aria-expanded'),'true');
   const banner=await loc(support).boundingBox();
   assert.ok(banner.height>190 && banner.y>=initialY-1);
   assert.ok((await loc('.mast').boundingBox()).y>=banner.y+banner.height-1);
   assert.deepEqual(await loc('.support-letter h2,.support-letter p').allTextContents(),[
     '咦，你翻到这一页啦！',
     '做「ReadAfar」的时候，我偷偷许了一个愿，希望能把你的「今天又该学英语了」，变成「咦，这篇文章有点意思」。',
     '如果它偶尔做到了，不妨请我喝杯咖啡，给下一次更新续点灵感 ☕',
     '当然，你愿意常来翻翻，就是一件让我很开心的事。',
     '谢谢你，我们下一页见！'
   ]);
   const link=loc('#reader-support a');
   assert.equal(await link.getAttribute('href'),'https://afdian.com/a/CCking117');
   assert.equal(await link.getAttribute('rel'),'noopener noreferrer');
   assert.equal(await link.getAttribute('target'),'_blank');
   assert.deepEqual(await loc('.code-paper img').evaluateAll(images=>Promise.all(images.map(async im=>{
     await im.decode();
     return [im.getAttribute('src'),im.alt,im.naturalWidth,im.naturalHeight];
   }))), [ ['assets/alipay.jpg','支付宝收款码',1073,1073],['assets/wechat.jpg','微信收款码',360,360] ]);
   await click(supportButton);
   assert.equal(await loc(support).isVisible(),false);
   assert.equal((await loc('.mast').boundingBox()).y,initialY);
   console.log('PASS inline letter, local QR assets, external link and exact home layout on collapse');
   if(process.env.READAFAR_CAPTURE){
     const mast=await loc('.mast').boundingBox();
     await p.screenshot({path:path.join(process.env.READAFAR_CAPTURE,'ReadAfar-Classic.png'),
       clip:{x:0,y:0,width:1400,height:Math.ceil(mast.y+mast.height)}});
   }
   console.log('Titles',await loc('.story-title').count(), 'errors',await loc('#error-items').textContent());
   assert.equal(await loc('.read').count(),27);
   assert.equal(requests.filter(x=>x.type==='index').length,jobs.length);
   assert.equal(requests.length,jobs.length);
   await noStorage();
   assert.equal(await loc('.mast .kicker').textContent(),'拾一页文字，见一方世界');
   assert.doesNotMatch(await loc('#shelf').innerText(),/CET|四、六级/i);
   assert.equal(await loc('#tabs #open-favorites').count(),0);
   const cal=await loc('.calendar').boundingBox(),fav=await loc('#open-favorites').boundingBox(),about=await loc('#explain').boundingBox();
   assert.ok(fav.y>=cal.y+cal.height && fav.y+fav.height<=about.y);
   // Exercise real CSS reflow on the same catalogue, including a long unbroken word.
   const firstRow=await loc('.story').first().elementHandle();
   const stressTitle=loc('.story-title').nth(1);
   const oldTitle=await stressTitle.textContent();
   await stressTitle.evaluate(el=>el.textContent='Long headline '+ 'W'.repeat(80));
   for(const [width,columns] of [[320,1],[390,1],[768,1],[866,1],[1024,1],[1280,2],
     [1440,2],[1920,3],[2560,3],[3440,4],[3840,5],[1400,2]]){
     await p.setViewportSize({width,height:940});
     const metrics=await p.evaluate(()=>{
       const box=s=>document.querySelector(s).getBoundingClientRect();
       const rows=[...document.querySelectorAll('.story')];
       const first=rows[0].getBoundingClientRect();
       const firstLine=rows.filter(row=>row.getBoundingClientRect().top===first.top);
       const last=firstLine.at(-1).getBoundingClientRect();
       const fit=rows.every(row=>{
         const title=row.querySelector('.story-title'),star=row.querySelector('.star');
         return title.scrollWidth<=title.clientWidth+1 &&
           title.getBoundingClientRect().right<=star.getBoundingClientRect().left+1;
       });
       return {columns:firstLine.length,fit,full:box('#shelf').width>=.89*innerWidth,
         edges:Math.abs(last.right-box('.left').right)<1 && Math.abs(first.left-box('.top').left)<1,
         rail:box('.calendar').width>0,overflow:document.documentElement.scrollWidth>innerWidth};
     });
     assert.deepEqual(metrics,{columns,fit:true,full:true,edges:true,rail:width>=866,overflow:false},'catalogue layout '+width);
   }
   await stressTitle.evaluate((el,title)=>el.textContent=title,oldTitle);
   assert.ok(await firstRow.evaluate(row=>row===document.querySelector('.story')));
   console.log('PASS fluid catalogue, stable rows, long headlines and star clearance from 320 to 3840 CSS pixels');
   const readRow=loc('li.story .read').first();
   const rowY=(await readRow.boundingBox()).y;const titleY=(await readRow.locator('.story-title').boundingBox()).y;
   await readRow.hover();await delay(420);
   assert.equal((await readRow.boundingBox()).y,rowY);
   assert.ok((await readRow.locator('.story-title').boundingBox()).y<titleY-2);
   assert.ok(await loc('.story').first().evaluate(n=>{const s=getComputedStyle(n,'::before');return s.boxShadow!=='none' && Number(s.opacity)>0.9}));
   await snap('hover');
   await p.emulateMedia({reducedMotion:'reduce'});
   assert.equal((await readRow.boundingBox()).y,rowY);
   await p.mouse.move(0,0);
   await p.emulateMedia({reducedMotion:'no-preference'});
   const limits=async(lo,hi)=>{
     await click('#word-limit');
     await loc('#word-min').fill(lo);await loc('#word-max').fill(hi);
   };
   const applyLimit=async(lo,hi)=>{await limits(lo,hi);await click('#word-apply');};
   await limits('700','300');await click('#word-apply');
   assert.match(await loc('#word-error').innerText(),/最少词数不能大于/);
   await loc('#word-min').fill('300');await loc('#word-max').fill('500');await snap('limits');
   await click('#word-apply');
   assert.deepEqual((await loc('.story-words').allTextContents()).sort(),['300 词','500 词']);
   assert.equal(await loc('.story').count(),2);
   await snap('results');
   await click('[data-source=guardian]');assert.equal(await loc('.story').count(),1);
   await loc('#topic').selectOption('心理');assert.equal(await loc('.story').count(),0);
   await loc('#topic').selectOption('');await click('[data-source=all]');
   await applyLimit('1100','');assert.equal(await loc('.story').count(),2);
   await applyLimit('','700');assert.equal(await loc('.story').count(),3);
   await click('#length-clear');
   assert.equal(await loc('.story').count(),27);
   assert.equal(requests.length,jobs.length);
   console.log('PASS homepage, favorites order, hover lift and shadow, reduced motion, HTML/Atom/RSS/WordPress metadata filters, no article requests');
   assert.equal(await loc('html').getAttribute('data-theme'),'day');
   assert.equal(await loc('[data-length],[data-sample],#pager').count(),0);
   await click('[data-mode=night]');assert.ok((await contrast())>7);await snap('night');
   assert.equal(await loc('html').getAttribute('data-theme'),'night');
   assert.deepEqual(await p.evaluate(()=>{const data={...localStorage};delete data['readafar.updates'];return data;}),{'folio.theme':'night'});
   assert.equal(requests.length,jobs.length);
   assert.equal(await loc('html').getAttribute('data-palette'),'editorial');
   assert.ok((await loc('[data-mode],#palette-button').allTextContents()).every(s=>!s.trim()));
   assert.equal(await loc('#more-source option').count(),22);
   await click('#palette-button');await snap('palette');
   assert.equal(await loc('[data-tone]').count(),6);
   await click('[data-tone=sepia]');
   assert.equal(await loc('html').getAttribute('data-theme'),'night');
   await p.reload();await ready();
   assert.equal(await loc('html').getAttribute('data-palette'),'sepia');
   await click('#palette-button');await click('[data-tone=editorial]');
   for(const name of Object.keys(sources)){
     await loc('#more-source').selectOption(name);
     assert.ok((await loc('.read').count())>=1,name);
     assert.ok((await loc('.publication').allTextContents()).every(s=>s===sources[name].name),name);
   }
   await click('[data-source=all]');
   assert.equal(await loc('[data-mode=night]').getAttribute('aria-pressed'),'true');
   assert.equal(await p.evaluate(()=>getComputedStyle(document.documentElement).colorScheme),'dark');
   await click('[data-mode=day]');
   assert.equal(await p.evaluate(()=>localStorage.getItem('folio.theme')),'day');
   const beforeColours=requests.length;
   const sibling=await ctx.newPage();
   await sibling.route('https://**/*',r=>r.abort());
   await sibling.goto(base);
   await p.bringToFront();
   for(const tone of ['forest','sepia','slate','night','white','editorial']){
     await click('#palette-button');await click('[data-tone='+tone+']');
     await checkPalette(tone);
     await sibling.waitForFunction(t=>document.documentElement.dataset.palette===t,tone,{timeout:2800});
     assert.equal(await sibling.evaluate(()=>getComputedStyle(document.querySelector('.bar')).backgroundColor),rgb(swatches[tone][0]));
     await snap('theme-'+tone);
   }
   await sibling.close();
   await p.bringToFront();
   await click('[data-mode=night]');
   const dark=new Set();
   for(const tone of ['forest','sepia','slate','night','white','editorial']){
     await click('#palette-button');await click('[data-tone='+tone+']');
     assert.equal(await loc('html').getAttribute('data-theme'),'night');
     assert.ok(await contrast()>7,tone+' contrast');
     const color=await loc('.kicker').first().evaluate(n=>getComputedStyle(n).color);
     dark.add(color);
     assert.equal(await loc('[data-tone='+tone+'] .swatch i').evaluate(n=>getComputedStyle(n).backgroundColor),color);
     assert.equal(await loc('#grid [aria-pressed=true]').evaluate(n=>getComputedStyle(n).backgroundColor),color);
   }
   assert.equal(dark.size,6);
   await p.emulateMedia({colorScheme:'dark'});
   await click('#palette-button');await click('#auto-mode');await p.keyboard.press('Escape');
   assert.equal(await loc('html').getAttribute('data-theme'),'night');
   await p.emulateMedia({colorScheme:'light'});
   await p.waitForFunction(()=>document.documentElement.dataset.theme==='day');
   await checkPalette('editorial');
   await click('[data-mode=day]');
   assert.equal(beforeColours,requests.length);
   console.log('PASS six full-page themes, computed reader colors, dark contrast, system mode and multi-tab sync');
   await loc('#more-source').selectOption('bbc');
   const beforeSave=requests.length;
   await click('#stories .star');
   assert.equal(requests.length,beforeSave);
   const saved=await p.evaluate(()=>JSON.parse(localStorage.getItem('folio.favorites')));
   assert.deepEqual(Object.keys(saved[0]).sort(),['day','source','title','url']);
   assert.equal(saved[0].source,'bbc');
   await p.reload();await ready();
   assert.equal(await loc('#fav-count').textContent(),'1');
   await p.clock.setFixedTime(new Date(2026,11,15,0,1,0));
   await p.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
   await ready();assert.equal(await loc('#day').inputValue(),'2026-12-15');
   console.log('PASS new day refresh');
   await click('#previous-day');await ready();
   await loc('#day').fill('2025-03-04');await ready();
   await p.clock.setFixedTime(new Date(2026,11,16,0,1,0));
   await p.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
   assert.equal(await loc('#day').inputValue(),'2025-03-04');
   await click('#prev-month');await click('#next-month');
   await click('[aria-label="2025-03-03"]');await ready();
   assert.equal(await loc('#day').inputValue(),'2025-03-03');
   await click('#next-day');await ready();
   assert.equal(await loc('#day').inputValue(),'2025-03-04');
   await loc('#more-source').selectOption('bbc');
   assert.match(await loc('#empty-title').textContent(),/近期/);
   await click('[data-source=live]');
   assert.equal(await loc('.story').count(),2);
   await loc('#topic').selectOption({label:'教育'});
   assert.equal(await loc('.story').count(),1);
   await loc('#topic').selectOption('');
   assert.equal(requests.filter(x=>x.type==='article').length,0);
   await read();
   assert.match(requests.filter(x=>x.type==='article').at(-1).href,/play-4-/);
   assert.equal(await loc('.en').first().textContent(),'Students in group 1 read the same story aloud in the classroom.');
   await click('.en .word'); await p.waitForFunction(()=>document.querySelector('#basis').textContent.includes('本地'));
   assert.match(await loc('#gloss').textContent(),/学生/);
   assert.equal(requests.filter(x=>x.type==='article').length,1);
   await click('#close-def');
   assert.equal(await loc('.en').first().evaluate(el=>getComputedStyle(el).color),'rgb(38, 38, 38)');
   const beforePalette=requests.length;
   // Locator auto-scrolling can move the page before mousedown on a sticky header.
   const pressSupport=async()=>{
     const b=await loc(supportButton).boundingBox();
     await p.mouse.click(b.x+b.width/2,b.y+b.height/2);
   };
   await p.evaluate(()=>window.scrollTo(0,784));
   const articleY=await p.evaluate(()=>window.scrollY);
   assert.ok(articleY>500);
   await pressSupport();
   assert.equal(await p.evaluate(()=>window.scrollY),0);
   assert.ok((await loc('.reading-tools').boundingBox()).y>=(await loc(support).boundingBox()).height);
   await p.keyboard.press('Escape');
   assert.equal(await loc(support).isVisible(),false);
   assert.ok(await loc('#reader').isVisible());
   assert.equal(await p.evaluate(()=>window.scrollY),articleY);
   await pressSupport();
   await p.evaluate(()=>window.scrollTo(0,document.getElementById('reader-support').offsetHeight+360));
   await pressSupport();
   assert.equal(await p.evaluate(()=>window.scrollY),360);
   await p.evaluate(()=>window.scrollTo(0,0));
   console.log('PASS support in article, keyboard, restoration and reading past expanded content');
   assert.equal(await loc('#mode-parallel').isChecked(),true);
   assert.equal(await loc('#toggle').count(),0);
   assert.deepEqual(await loc('#reading-modes label span').allTextContents(),['纯英文','逐句辅助','中英对照']);
   await mode('assist');
   assert.equal(await loc('.reveal-line:visible').count(),48);
   assert.equal(await loc('.cn:visible').count(),0);
   assert.equal(await loc('#translate-note').isVisible(),false);
   for(const width of [320,361,390,426,480,550,600,601,650,651,800,801,950,980,1440,1920,2560]){
     await p.setViewportSize({width,height:820});
     assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth && document.querySelector('#external').getBoundingClientRect().right<=innerWidth),'Reader overflow '+width);
     assert.ok(await p.evaluate(()=>{
       const box=q=>document.querySelector(q).getBoundingClientRect(),bar=box('.reading-tools');
       const group=box('#reading-modes'),reveal=box('.reveal-line');
       return bar.width>=innerWidth*.89 && box('.reading').width<=1041 &&
         box('.sentence-star').right<=box('.en').left && group.bottom<=bar.bottom &&
         group.right<=bar.right+1 && box('#external').right<=bar.right+1 &&
         [...document.querySelectorAll('#reading-modes span')].every(n=>n.scrollWidth<=n.clientWidth+1) &&
         reveal.left>=box('.en').right && reveal.right<=box('.reading').right+1;
     }),'reader mode or disclosure overlap '+width);
     if(width===320)await snap('read320');
   }
   await p.setViewportSize({width:1400,height:940});
   await loc('#mode-assist').focus();await p.keyboard.press('ArrowLeft');
   assert.ok(await loc('#mode-english').isChecked());
   assert.equal(await loc('.reveal-line:visible').count(),0);
   await p.keyboard.press('ArrowRight');await p.keyboard.press('ArrowRight');
   assert.ok(await loc('#mode-parallel').isChecked());
   await snap('editorial');
   for(const tone of ['forest','slate','white','night','sepia','editorial']){
      await click('#palette-button');await click('[data-tone='+tone+']');
      assert.equal(await loc('html').getAttribute('data-palette'),tone);
      await checkPalette(tone,true);
      assert.equal(await loc('html').getAttribute('data-theme'),tone==='night'?'night':'day');
   }
   await click('#palette-button');await p.keyboard.press('Escape');
   assert.ok(await loc('#reader').isVisible());
   assert.equal(beforePalette,requests.length);
   await click('#save-current');
   assert.equal(await loc('#save-current').getAttribute('aria-pressed'),'true');
   await mode('english');
   assert.equal(await loc('#mode-english').isChecked(),true);
   assert.equal(await loc('.en').count(),48);
   assert.match(await loc('.en').nth(46).textContent(),/group 24/);
   await click('#back-bottom');await loc('#shelf').waitFor();
   assert.equal(await loc('.story-words').first().textContent(),'576 词');
   assert.equal(await loc('#stories .star').first().getAttribute('aria-pressed'),'true');
   await click('#open-favorites');await snap('saved');
   assert.equal(await loc('.read-saved').count(),2);
   await click('#fav-list .star');
   assert.equal(await loc('.read-saved').count(),1);
   const beforeDialog=requests.length;
   await click('.download-saved');
   assert.equal(requests.length,beforeDialog);
   assert.equal(await loc('#download-en').isChecked(),true);
   await click('#download-both');await click('#download-start');
   assert.match(await loc('#download-status').innerText(),/翻译/);
   assert.equal(requests.length,beforeDialog);
   await click('#download-en');await download(false);
   assert.equal(requests.length,beforeDialog+1);
   assert.equal(requests.at(-1).type,'article');
   await click('.read-saved');await loc('.en').first().waitFor();
   assert.match(await loc('#byline').textContent(),/BBC/);
   assert.equal(await loc('#save-current').getAttribute('aria-pressed'),'true');
   await click('#save-current');await home();
   assert.ok(await loc('#fav-empty').isVisible());
   await click('#favorites .x');
   await noStorage();
   console.log('PASS all 21 publishers, date bounds, 6 global palettes, cross-date favorites and removal');
   assert.equal(await loc('.pair').count(),0);
   assert.equal(await loc('#external').getAttribute('href'),null);
   await click('[data-source=indy]');await read();assert.match(await loc('.en').first().innerText(),/Students in group/);await home();
   await loc('.read').filter({hasText:'Scientists examine'}).click();
   await p.waitForFunction(()=>document.querySelector('#load-note').textContent.includes('阅读限制'));
   assert.equal(await loc('.pair').count(),0);await home();
   await click('[data-source=guardian]');await read();
   assert.match(await loc('#stats').textContent(),/48 句/);await home();
   slow=true;await click('.read');await home();await delay(360);slow=false;
   assert.equal(await loc('.pair').count(),0);
   console.log('PASS archive dates, filtering, lazy loads, all three parsers, restriction, continuous reading, cancel & erase');
   await click('[data-source=all]');
   await click('[data-mode=night]');
   await click('#settings');await snap('settings');await click('#config .x');
   await click('#paste');await loc('#input').fill('Dr. Lee measured 3.14 units. Another class repeated the experiment.');await click('#start');
   assert.equal(await loc('.en').count(),2);
   assert.ok(await loc('#save-current').isHidden());
   assert.equal(await loc('#mode-english').isChecked(),true);
   await mode('parallel');await home();assert.equal(await loc('#input').inputValue(),'');
   await p.setViewportSize({width:390,height:844}); await snap('narrow');
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   for(const width of [320,360,415,510,660,855,900,1024,1180,1366]) {
     await p.setViewportSize({width,height:790});
     assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'overflow '+width);
     await click('#palette-button');
     assert.ok(await loc('#palette').evaluate(el=>el.getBoundingClientRect().left>=0 && el.getBoundingClientRect().right<=innerWidth+1 && el.scrollWidth<=el.clientWidth),'picker '+width);
     assert.ok(await loc('.palette-grid button').evaluateAll(nodes=>nodes.every(n=>n.scrollWidth<=n.clientWidth)),'chip overflow '+width);
     if(width===320)await snap('picker320');
     await p.keyboard.press('Escape');
   }
   await p.setViewportSize({width:1280,height:900});
   await click('[data-mode=day]');
   failOne=true;await click('#refresh');await ready();assert.equal(await loc('.read').count(),8);assert.ok(await loc('#errors').isVisible());
   failOne=false;offline=true;await click('#refresh');await ready();await snap('offline');assert.ok(await loc('#empty').isVisible());
   offline=false;await click('#recover');await ready();
   console.log('PASS offline word lookup, EN/ZH, visibility, import, narrow screen, partial errors & reconnect');
   assert.deepEqual(requests.filter(x=>x.type==='unexpected'||x.type==='memory'||x.type==='azure'),[]);
   // Simulate an explicit permission grant in this isolated extension context only.
   await p.evaluate(()=>{chrome.permissions.request=async args=>args.origins.length===1;});
   await click('#settings');await click('[value=memory]');await click('#apply');
   await loc('#config').waitFor({state:'hidden'});
   await click('#paste');await loc('#input').fill('The class has time to reflect. A new example follows.');await click('#start');
   await p.waitForFunction(()=>[...document.querySelectorAll('.cn')].every(e=>e.textContent.includes('在线测试')));
   assert.equal(requestCount,2);
   await mode('english');await mode('parallel');await delay(125);
   assert.equal(requestCount,2);
   await home();
   await click('#paste');await loc('#input').fill('A new sentence. '.repeat(24));await click('#start');
   await p.waitForFunction(()=>document.querySelector('.cn')?.textContent.includes('在线测试'));
   await mode('english');
   await delay(160);const atHide=requestCount;await delay(180);
   assert.equal(requestCount,atHide);assert.ok(requestCount<26);
   await home();
   await click('#paste');await loc('#input').fill('Secret text in this test must never leave the page.');await click('#start');
   await delay(125);assert.equal(requestCount,atHide);await home();
   // An assisted session must not send surrounding sentences, even after a jump.
   const atAssist=requestCount;
   const openPaste=async text=>{await click('#paste');await loc('#input').fill(text);await click('#start');};
   const requestedSentence=()=>new URL(requests.filter(r=>r.type==='memory').at(-1).href).searchParams.get('q');
   await openPaste('Students learn about lakes. They also learn about plants. Here is a different sentence. A fourth example follows. A final example follows.');
   await mode('assist');
   await delay(120);
   assert.equal(requestCount,atAssist);
   assert.equal(await loc('.cn:visible').count(),0);
   await loc('.en .word').first().click();await p.waitForFunction(()=>document.querySelector('#gloss').textContent.includes('学生'));
   assert.equal(await loc('.reveal-line[aria-expanded="true"]').count(),0);
   assert.equal(requestCount,atAssist);
   await click('#close-def');
   const reveal=i=>loc('.reveal-line').nth(i);
   const zh=i=>loc('.cn').nth(i);
   await reveal(1).click();await zh(1).waitFor();
   await p.waitForFunction(()=>document.getElementById('translation-1').textContent.includes('在线测试'));
   assert.equal(requestCount,atAssist+1);
   assert.equal(requestedSentence(),'They also learn about plants.');
   assert.equal(await loc('.cn:visible').count(),1);
   assert.equal(await reveal(1).getAttribute('aria-expanded'),'true');
   assert.equal(await reveal(1).getAttribute('aria-controls'),'translation-1');
   await reveal(1).press('Enter');
   assert.ok(await zh(1).isHidden());
   await reveal(1).press('Space');
   assert.ok(await zh(1).isVisible());
   await loc('.line-no').first().click();
   await p.waitForFunction(()=>document.getElementById('translation-0').textContent.includes('在线测试'));
   assert.equal(requestedSentence(),'Students learn about lakes.');
   assert.equal(requestCount,atAssist+2);
   assert.equal(await loc('.cn:visible').count(),2);
   await reveal(0).click();assert.ok(await zh(0).isHidden() && await zh(1).isVisible());
   await mode('english');assert.equal(await loc('.cn:visible').count(),0);
   await mode('assist');assert.equal(await loc('.cn:visible').count(),0);
   await reveal(1).click();assert.equal(await loc('.cn:visible').count(),1);
   assert.equal(requestCount,atAssist+2);
   failLine=true;
   await reveal(2).click();
   await loc('#retry-translate').waitFor();
   assert.equal(requestedSentence(),'Here is a different sentence.');
   await click('#retry-translate');
   await p.waitForFunction(()=>document.getElementById('translation-2').textContent.includes('在线测试'));
   assert.equal(requestCount,atAssist+4);
   assert.equal(await loc('.cn:visible').count(),2);
   slowLine=true;
   await reveal(3).click();await delay(60);await reveal(3).click();
   await reveal(4).click();await delay(60);
   assert.equal(requestCount,atAssist+6);
   await mode('english');await delay(340);slowLine=false;
   assert.equal(await loc('.cn:visible,.translating').count(),0);
   assert.equal(await zh(3).textContent(),'');assert.equal(await zh(4).textContent(),'');
   await mode('parallel');
   await p.waitForFunction(()=>[...document.querySelectorAll('.cn')].every(e=>e.textContent.includes('在线测试')));
   assert.equal(requestCount,atAssist+8);
   assert.equal(await loc('.cn:visible').count(),5);
   await mode('assist');assert.equal(await loc('.cn:visible').count(),0);
   await reveal(2).click();assert.equal(await loc('.cn:visible').count(),1);
   await home();await read();
   assert.equal(await loc('#mode-assist').isChecked(),true);
   assert.equal(await loc('.cn:visible,.reveal-line[aria-expanded=true]').count(),0);
   await p.evaluate(()=>scrollTo(0,document.body.scrollHeight));await delay(100);
   assert.equal(requestCount,atAssist+8);
   await reveal(46).click();await p.waitForFunction(()=>document.getElementById('translation-46').textContent.includes('在线测试'));
   assert.match(requestedSentence(),/group 24/);
   assert.equal(requestCount,atAssist+9);
   assert.equal(await loc('.cn:visible').count(),1);
   console.log('PASS three exclusive modes, per-line reveal, cached repeats, lookup, keyboard, retry, cancellation, scrolling and cross-article reset');
   const azureBefore=requests.filter(q=>q.type==='azure').length;
   await click('#settings');await click('[value=azure]');await loc('#key').fill('test-placeholder');await click('#apply');
   await p.waitForFunction(()=>document.getElementById('translation-46').textContent.startsWith('译文 '));
   await delay(70);
   assert.equal(await loc('.cn:visible').count(),1);
   assert.equal(requests.filter(q=>q.type==='azure').length,azureBefore+1);
   assert.equal(await loc('#mode-assist').isChecked(),true);
   await mode('english');await home();
   await read();await mode('parallel');
   await p.waitForFunction(()=>document.querySelector('.cn')?.textContent.includes('译文'));
   await p.waitForFunction(()=>document.querySelector('#translate-note').hidden);
   await delay(180);
   const initial=await loc('.cn:not(:empty)').count();
   assert.ok(initial>0 && initial<24,'Expected viewport translation, got '+initial);
   await snap('read');
   await click('[data-mode=night]');
   await snap('read-night');
   const numBefore=requests.length;
   await loc('.en .word').first().click();
   await p.waitForFunction(()=>document.querySelector('#gloss').textContent.includes('学生'));
   await snap('word-night');
   await click('#close-def');
   await click('#larger');await click('#smaller');
   assert.equal(requests.length,numBefore);
   await p.evaluate(()=>window.scrollTo(0,document.body.scrollHeight));
   await p.waitForFunction(()=>document.querySelector('.pair:last-child .cn')?.textContent.includes('译文'));
   assert.equal(await loc('.cn').nth(22).textContent(),'');
   await mode('english');assert.equal(await loc('.cn').last().isVisible(),false);
   await mode('parallel');assert.equal(await loc('.cn').last().isVisible(),true);
   await click('[data-mode=day]');
   assert.equal(await loc('.pair').count(),48);
   console.log('PASS translating visible sentences, skipping distant sentences, switching in reader');
   await home();await noStorage();
   assert.equal(requests.filter(x=>x.type==='unexpected').length,0);
   assert.ok(requests.every(x=>!x.headers.cookie&&!x.headers.referer));
   console.log('PASS both simulated remote services, quota conservation, no cookies, no stored text');
   await p.evaluate(()=>{Object.defineProperty(window,'Translator',{configurable:true,value:{
     availability:async()=> 'available', create:async()=>({translate:async s=>'本地译文'+s.length,destroy(){}})
   }});});
   await click('#settings');await click('[value=edge]');await p.waitForFunction(()=>document.querySelector('#device').textContent.includes('就绪'));await click('#apply');
   const numRemote=requests.filter(x=>['memory','azure'].includes(x.type)).length;
   await read();
   await p.waitForFunction(()=>document.querySelector('.cn')?.textContent.includes('本地译文'));
   assert.equal(requests.filter(x=>['memory','azure'].includes(x.type)).length,numRemote);
   const beforeDoc=requests.length;
   await mode('assist');
   await reveal(23).click();await zh(23).waitFor();
   assert.equal(await loc('.cn:visible').count(),1);
   await click('#export-current');await click('#download-both');await snap('word-export');
   await download(true);
   assert.equal(requests.length,beforeDoc);
   assert.equal(await loc('#mode-assist').isChecked(),true);
   assert.ok(await zh(23).isVisible());
   assert.equal(await loc('.cn:visible').count(),1);
   await mode('parallel');
   console.log('PASS English .docx from Favorites and all 48 translated pairs from reader, preserving display choice');
   await home();
   console.log('PASS mocked local Edge translator and return to on-device mode');
   slow=true;await click('#previous-day');await click('#previous-day');slow=false;await ready();await delay(380);
   assert.equal(await loc('#day').inputValue(),'2025-03-02');
   await click('[data-source=guardian]');await read();assert.match(await loc('#external').getAttribute('href'),/2025\/mar\/02/);
   await home();console.log('PASS delayed archives cannot overwrite newer day');
   await click('[data-source=live]');
   const beforeStats=requests.length;
   await click('#word-limit');await click('[data-range=",500"]');await click('#word-apply');
   assert.equal(await loc('.story').count(),0);
   assert.match(await loc('#length-summary').textContent(),/2 篇词数未知/);
   assert.equal(requests.length,beforeStats);
   await click('#length-check');await loc('#word-min').fill('576');await loc('#word-max').fill('576');
   await loc('#measure-list input').first().check();await snap('one-title');
   assert.equal(requests.length,beforeStats);
   await click('#word-apply');await loc('.story-words').first().waitFor();
   assert.equal(requests.length,beforeStats+1);
   assert.equal(requests.at(-1).type,'article');
   assert.match(requests.at(-1).routePath,/play-2-/);
   assert.equal(await loc('.story-words').first().innerText(),'576 词');
   assert.equal(await loc('.story').count(),1);
   await click('#length-check');await click('#measure-all');await click('#word-apply');
   await loc('.story-words').nth(1).waitFor();
   assert.equal(requests.length,beforeStats+2);
   assert.equal(await loc('.story').count(),2);
   await click('#length-clear');
   await click('[data-source=indy]');await limits('1','600');await click('#measure-all');await click('#word-apply');
   await loc('#length-stop').waitFor({state:'hidden'});
   assert.match(await loc('#length-summary').innerText(),/1 篇未能读取/);
   assert.equal(await loc('.story').count(),1);
   await click('#length-clear');await click('[data-source=live]');
   await click('#previous-day');await ready();
   assert.equal(await loc('.story-words').count(),0);
   slow=true;
   await limits('100','800');await click('#measure-all');
   const startCancel=requests.length;
   await click('#word-apply');await click('#length-stop');await delay(390);
   assert.equal(requests.length,startCancel+1);
   assert.equal(await loc('.story-words').count(),0);
   assert.equal(await loc('.story').count(),0);
   slow=false;await click('#length-clear');await noStorage();
   for(const width of [320,340,341,360,361,390,410,411,440,441,500,501,540,541,650,651,866,980,1061,1210]){
     await p.setViewportSize({width,height:720});
     const motto=await loc('.mast .kicker').boundingBox();
     assert.ok(motto.x+motto.width<=width,'tagline overflow '+width);
     await click(supportButton);
     const layout=await p.evaluate(()=>{
       const box=q=>document.querySelector(q).getBoundingClientRect();
       const qr=[...document.querySelectorAll('.code-paper img')].map(im=>im.getBoundingClientRect());
       return {fits:document.documentElement.scrollWidth<=innerWidth && box('.brand').right<=box('.tools').left+1 &&
         box('.brand em').width>45 && box('.brand em').height>12 && box('.footer em').width>30 &&
         box('#support-toggle').right<=box('.top').right+1 && box('#support-toggle').height<=box('.bar').height &&
         box('#support-toggle').left>=box('#settings').right && box('#support-toggle').width>=30 &&
         [...document.querySelectorAll('.tools .tool-action')].every(b=>b.querySelector('.ico').getBoundingClientRect().width>=16 && !b.innerText.trim()) &&
         box('#support-title').top>=box('.bar').bottom && box('#shelf').top>=box('#reader-support').bottom-1,
         codes:qr.every(r=>r.width>=110 && Math.abs(r.width-r.height)<1 && r.left>=0 && r.right<=innerWidth) &&
         qr[0].right<qr[1].left && box('.support-link').right<=innerWidth};
     });
     assert.deepEqual(layout,{fits:true,codes:true},'support layout '+width);
     if(width<=650)await click('#support-fold');else await click(supportButton);
     assert.ok(!await loc(support).isVisible());
     if(width===320)await snap('motto320');
     await limits('300','1200');
     assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth &&
       document.querySelector('#word-dialog').scrollWidth<=document.querySelector('#word-dialog').clientWidth+1),'word dialog overflow '+width);
     if(width===320)await snap('word320');
     await click('#word-apply');
     assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth &&
       document.querySelector('.filters').getBoundingClientRect().right<=document.querySelector('.left').getBoundingClientRect().right+1),'word button overflow '+width);
     await click('#length-clear');
   }
   console.log('PASS explicit word counting by chosen title, select-all, protected article, date reset, cancellation and narrow windows');
   await p.setViewportSize({width:1320,height:870});
   await click('[data-source=all]');
   hold=true;
   await click('#previous-day');
   await loc('.story .read').first().waitFor();
   const entry=await loc('.story .read').first().elementHandle();
   await entry.hover();await delay(250);
   const before=await entry.boundingBox();
   release();await ready();await delay(250);
   assert.equal(await entry.evaluate(el=>el===document.querySelector('.read')),true);
   assert.equal((await entry.boundingBox()).y,before.y);
   assert.ok(await loc('.story').count()>2);
   await p.mouse.move(0,0);
   console.log('PASS hovered title and position remain fixed across late replies on a different day');
   // Check old articles, independent group namespaces, no network on explicit saves.
   const sample=await loc('#stories .read').first().evaluate(el=>({
     url:el.dataset.url, title:el.querySelector('.story-title').textContent
   }));
   await click('#stories .star');
   const oldArticles=await p.evaluate(()=>JSON.parse(localStorage.getItem('folio.favorites')));
   assert.equal(oldArticles[0].title,sample.title);
   assert.deepEqual(Object.keys(oldArticles[0]).sort(),['day','source','title','url']);
   await read();
   await mode('assist');
   await click('.reveal-line');
   await p.waitForFunction(()=>document.querySelector('.cn')?.textContent.includes('本地译文'));
   await click('.reveal-line');
   const firstSentence=await loc('.en').first().textContent();
   const countBeforeNotes=requests.length;
   await click('.sentence-star');
   assert.ok(await loc('.cn').first().isHidden());
   assert.equal(await loc('.sentence-star').first().getAttribute('aria-pressed'),'true');
   await click('.en .word');await p.waitForFunction(()=>document.querySelector('#gloss').textContent.includes('学生'));
   await click('#save-word');
   assert.equal(await loc('#save-word').getAttribute('aria-pressed'),'true');
   assert.equal(await loc('#fav-count').textContent(),'3');
   assert.equal(requests.length,countBeforeNotes);
   await click('#close-def');await home();
   const chooseType=type=>click('#fav-kinds [data-kind='+type+']');
   const selectGroup=value=>loc('#fav-group').selectOption(value);
   const groups={};
   await click('#open-favorites');
   for(const type of ['article','word','sentence']){
     await chooseType(type);
     assert.equal(await loc('.saved-row').count(),1);
     if(type==='word') assert.match(await loc('.saved-gloss').innerText(),/学生/);
     if(type==='sentence') {
       assert.equal(await loc('.saved-content .story-title').innerText(),firstSentence);
       assert.match(await loc('.saved-gloss').innerText(),/本地译文/);
     }
     assert.equal(await loc('#fav-group option').count(),2);
     await click('#group-create');await loc('#group-name').fill('  ');await click('#group-ok');
     await loc('#fav-error').waitFor();
     await loc('#group-name').fill('本周精读');await click('#group-ok');
     groups[type]=await loc('#fav-group').inputValue();
     assert.ok(await loc('#fav-empty').isVisible());
     await click('#group-create');await loc('#group-name').fill('本周精读');await click('#group-ok');
     assert.match(await loc('#fav-error').innerText(),/同名/);
     await click('#group-cancel');
     await selectGroup('*');await loc('.move-fav').selectOption(groups[type]);
     await selectGroup('');assert.equal(await loc('.saved-row').count(),0);
     await selectGroup(groups[type]);assert.equal(await loc('.saved-row').count(),1);
     await click('#group-rename');await loc('#group-name').fill('我的 '+type);await loc('#group-name').press('Enter');
     assert.equal(await loc('#fav-group option:checked').innerText(),'我的 '+type);
     await p.setViewportSize({width:320,height:695});
     assert.ok(await loc('#favorites').evaluate(d=>d.scrollWidth<=d.clientWidth+1),'narrow favorites '+type);
     await p.setViewportSize({width:1280,height:820});
   }
   assert.equal(new Set(Object.values(groups)).size,3);
   await click('#favorites .x');
   await p.reload();await ready();assert.equal(await loc('#fav-count').textContent(),'3');
   await click('#open-favorites');
   for (const type of ['article','word','sentence']){
     await chooseType(type);
     await selectGroup(groups[type]);
     assert.equal(await loc('.saved-row').count(),1);
     assert.equal(await loc('#fav-group option:checked').innerText(),'我的 '+type);
     await click('#group-delete');await click('#group-cancel');
     assert.equal(await loc('#fav-group option').count(),3);
     await click('#group-delete');await click('#group-ok');
     await selectGroup('');assert.equal(await loc('.saved-row').count(),1);
     await click('#fav-list .star');assert.equal(await loc('.saved-row').count(),0);
   }
   await click('#favorites .x');await noStorage();
   console.log('PASS word/meaning and sentence saves, legacy articles, three group types, rename, move, delete, reload and narrow layout');
   if(errors.length) console.log('Page errors',errors);
   assert.deepEqual(errors,[]);
 } finally {await ctx.close();}
};
run().catch(e=>{console.error(e);process.exitCode=1;});

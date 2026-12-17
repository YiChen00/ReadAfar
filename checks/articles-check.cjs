/* Exercise the actual MV3 modules in Edge. All text and responses here are fixtures.
   No live requests, publisher HTML, personal browser data or network permissions needed. */
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
const dir=path.resolve(process.env.READAFAR_PATH || path.join(__dirname,'..'));
async function run(){
  const ctx=await chromium.launchPersistentContext('',{channel:'msedge',headless:true,
    args:['--disable-extensions-except='+dir,'--load-extension='+dir]});
  try {
    const sw=ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker',{timeout:12000});
    const page=await ctx.newPage(),requests=[];
    await page.route('https://**/*',r=>{requests.push(r.request().url());return r.abort()});
    await page.goto(new URL('安装与使用.html',sw.url()).href);
    const result=await page.evaluate(async()=>{
      const {parseArticle,parseArchive,loadBody,loadIndex,sources,archives}=await import('./lib/sources.mjs');
      const title='Why are the birds returning to the lake?',url='https://www.livescience.com/animals/birds-returning-to-the-lake';
      const item={url,title,source:'live'},day='2025-03-04';
      const a='At the beginning of spring, local volunteers saw the first pair of small birds in a shallow lake near their town.';
      const b='Related research suggests that the return of native plants has given the birds a safe place to build their nests.';
      const c='The team will come back next winter to find out whether the young birds have survived the cold weather.';
      const lines=[a,b,c],body=lines.map(t=>'<p>'+t+'</p>').join('');
      const filler='<p>Another story about a different city, its transport system and its plans for a second railway line.</p>';
      const box=inside=>'<article><h1>'+title+'</h1><div id="article-body">'+inside+'</div></article>';
      const problems=[];let total=0;
      const check=(name,got,want)=>{
        total++;
        if(JSON.stringify(got)!==JSON.stringify(want))problems.push({name,got:JSON.stringify(got)?.slice(0,128)});
      };
      function read(name,html,want=lines,source='live',info=item) {
        let value;
        try {value=parseArticle(html,source,info).paras}
        catch(e) {value=want instanceof RegExp?want.test(e.message):e.message}
        check(name,value,want instanceof RegExp?true:want);
      }
      const wrappers={
        guardian:'class="article-body-commercial-selector"',live:'id="article-body"',indy:'id="articleContent"',
        conversation:'itemprop="articleBody"',psychology:'class="field--name-body"',daily:'id="story_text"',
        bbc:'data-component="text-block"',sciam:'data-testid="article-body"',npr:'id="storytext"',
        economist:'class="article__body"',atlantic:'class="ArticleBody_wrapper"',quartz:'class="js_post-content"',
        hbr:'class="article-body-content"',bps:'class="field--name-field-body"',popsci:'class="wp-block-post-content"',
        discover:'class="article-body"',nyt:'name="articleBody"',science:'class="article__main"',
        week:'class="text-copy"',forbes:'class="article-body-container"',digest:'class="entry-content"'
      };
      check('publisher coverage',Object.keys(sources).sort(),Object.keys(wrappers).sort());
      for(const [source,attr] of Object.entries(wrappers)){
        const inner=source==='indy'?'<div id="main">'+body+'</div>':body;
        const html='<main><article><h1>'+title+'</h1>'+filler+'<section '+attr+'>'+inner+'</section>'+
          '<section class="ad-slot">'+filler+'</section></article></main>';
        read('isolate '+source,html,lines,source,{title,url:'https://'+sources[source].hosts[0]+'/feature'});
      }
      read('select the correct article, not the longest',box(filler+body+filler).replace(title,'A very different story')+box(body));
      const withHeader=(name,by,html)=>'<article><header><h1>'+name+'</h1><span class="byline">'+by+'</span></header>'+
        '<div class="entry-content">'+html+'</div></article>';
      const multiple=withHeader('A different publication','Other author',body+filler)+withHeader(title,'Selected author',body);
      read('match article by header before removing title and byline',multiple);
      check('author comes from same article',parseArticle(multiple,'live',item).author,'Selected author');
      read('div body with external article card','<main><div class="article-body">'+body+'</div><article>'+filler+'</article></main>');
      read('share and topic footer',box('<p>Share</p>'+body+'<p>Explore more on these topics</p>'+filler),lines,'guardian');
      read('email promotion',box(body+'<p>A free daily email with selected headlines every evening.</p>'),lines,'week');
      read('WordPress tags and inline anchor remain readable','<article class="type-post tag-social-media"><div class="entry-content">'+
        body.replace('birds','<a class="related-link" href="/birds" aria-label="Related research">birds</a>')+'</div></article>',lines,'popsci');
      read('nested story and link cards',box('<p>'+a+'</p><article>'+filler+'</article>'+
        '<section data-component="related-content">'+filler+'</section><p>'+b+'</p>'+
        '<p>— <a href="/different">Another article about a different city</a></p><p>'+c+'</p>'));
      read('interleaved sign-up and video',box('<p>'+a+'</p><p>Join more than 350,000 subscribers and keep yourself informed.</p>'+
        '<p>Add us as a preferred source on Google</p><p>'+b+'</p><p>Latest Videos From The Week US</p>'+
        '<p>By submitting your information you agree to the Terms &amp; Conditions.</p><p>'+c+'</p>'),lines,'week');
      read('captions and author bio',box(body+'<p>(Image credit: Observatory)</p><p>Two small birds. Photograph: Photo Desk</p>'+
        '<div class="authorBio">'+filler+'</div><h3>Topics</h3>'+filler));
      read('science references',box(body+'<p><strong>Story Source:</strong></p><p>Materials provided by an academic institution.</p>'+filler),lines,'daily');
      read('in-text links, lists and final references',box('<p>'+a+'</p><ul><li>'+b+'</li><li>'+c+'</li></ul><h3>References</h3>'+filler),lines,'psychology');
      read('preserve normal text about subscription and email',box(body+'<p>We put the invitation in your inbox on Tuesday.</p>'),[...lines,'We put the invitation in your inbox on Tuesday.']);
      read('short story stays in its container','<article>'+filler+'<div class="article-body"><p>'+a+'</p><p>It worked.</p></div>'+filler+'</article>',[a,'It worked.']);
      read('div and br layout',box('<div>'+a+'<br><br>'+b+'</div><div>'+c+'</div>'));
      read('separate BBC blocks','<main><article>'+lines.map(t=>'<div data-component="text-block"><p>'+t+'</p></div>').join('')+'</article><article><div data-testid="text-block">'+filler+'</div></article></main>',lines,'bbc');
      read('ignore detached content and collapsed text',box(body+'<div hidden>'+filler+'</div><span style="display:none">'+filler+'</span>'+
        '<div data-testid="recommendations">'+filler+'</div><figure>'+filler+'</figure><script>throw 1</script>'));
      const ld=data=>'<script type="application/ld+json">'+JSON.stringify(data)+'</script>';
      const schema={'@type':'NewsArticle',url,headline:title,isAccessibleForFree:true,articleBody:lines.join('\n')};
      const miss=/连续段落|未能识别|无法确认|未找到|正文|不符/;
      read('public structured fallback',ld({'@graph':[{'@type':'WebPage'},schema]})+'<main><h1>'+title+'</h1></main>');
      read('public structured HTML fallback',ld({...schema,articleBody:body}));
      read('cannot use metadata alone without public flag',ld({...schema,isAccessibleForFree:undefined}),miss);
      read('ignore other stories in an item list',ld({'@type':'ItemList',itemListElement:[schema]}),miss);
      read('unrelated publication is marked subscriber-only',ld({'@graph':[{...schema,url:'https://www.livescience.com/other',headline:'A different article',isAccessibleForFree:false}]})+box(body));
      read('access on a section',ld({...schema,hasPart:{isAccessibleForFree:'false'}})+box(body),/阅读限制/);
      read('unparseable metadata cannot break good markup','<script type="application/ld+json">{</script>'+box(body));
      read('long public text with no paragraph marks',ld({...schema,articleBody:lines.join(' ').repeat(45).replaceAll('.At','. At')}),Array(45).fill(lines).flat());
      read('unrelated ld record',ld({...schema,url:'https://www.livescience.com/other',headline:'Different story'}),miss);
      read('do not use description or hidden state',ld({...schema,articleBody:undefined,description:body})+'<script id="__NEXT_DATA__">'+body+'</script>',miss);
      read('subscriber marker',ld({...schema,isAccessibleForFree:false})+box(body),/阅读限制/);
      read('do not fall back around a wall',ld(schema)+box('<p>Subscribe to continue reading</p>'),/阅读限制/);
      read('no card stitching','<main><h1>Latest</h1>'+[a,b,c].map(t=>'<article><h2>Unrelated</h2><p>'+t+'</p></article>').join('')+'</main>',miss);
      read('orphaned short teaser',box('<p>Read all about it.</p>')+'<main>'+body+'</main>',miss);
      read('challenge page','<title>Just a moment...</title><main>'+body+'</main>',/验证/);
      const jobFor=s=>archives(day,day).find(j=>j.source===s);
      const rss=(path,alt='')=>'<rss><channel><item><title>'+title+'</title><link>'+path+'</link>'+alt+
        '<pubDate>Tue, 04 Mar 2025 15:00:00 GMT</pubDate></item></channel></rss>';
      function index(name,source,input,want){
        try{check(name,parseArchive(input,jobFor(source)).map(x=>x.url),want)}
        catch(e){check(name,want instanceof RegExp?want.test(e.message):e.message,want instanceof RegExp?true:want)}
      }
      index('direct guid instead of tracking link','hbr',rss('https://tracking.example/news','<guid>https://hbr.org/2025/03/lake-story</guid>'),['https://hbr.org/2025/03/lake-story']);
      index('alternative archive layout','live','<h2>4 March 2025</h2><a href="'+url+'">'+title+'</a><h2>5 March 2025</h2><a href="'+url+'-old">'+title+'</a>',[url]);
      index('British date and no topic keyword','indy','<h1>Archive: 4 March 2025</h1><a href="/news/lake-b1234567.html">'+title+'</a>',['https://www.independent.co.uk/news/lake-b1234567.html']);
      index('untrusted URL rejected','daily',rss('https://www.sciencedaily.com.not.test/news'),/直达链接/);
      index('Guardian unpadded day','guardian','<a href="/science/2025/mar/4/lake">'+title+'</a>',['https://www.theguardian.com/science/2025/mar/4/lake']);
      index('mismatched day','indy','<h1>Archive: 04 March 2024</h1><a href="/news/lake-b1234567.html">'+title+'</a>',/日期不匹配/);
      index('feed link must not match an unrelated day','bbc',rss('https://www.bbc.com/news/2024/02/02/sample'),[]);
      const realFetch=window.fetch;
      async function route(name,task,answers,want,n){
        let calls=0,out;
        window.fetch=async target=>{
          const [status,data,where]=answers[Math.min(calls++,answers.length-1)];
          const res=new Response(data,{status});Object.defineProperty(res,'url',{value:where||target});return res;
        };
        try{out=await task(new AbortController().signal)}
        catch(e){out=want instanceof RegExp?want.test(e.message):e.message}
        finally{window.fetch=realFetch}
        check(name,[out,calls],[want instanceof RegExp?true:want,n]);
      }
      const load=async signal=>(await loadBody(item,signal)).paras;
      await route('temporary failure',load,[[503,''],[200,box(body)]],lines,2);
      await route('no retries for blocked requests',load,[[403,'']],/403|拒绝|限制/,1);
      await route('no retries for rate limited requests',load,[[429,'']],/429/,1);
      await route('abort before fetch',()=>load(AbortSignal.abort()),[],/aborted/i,0);
      await route('legitimate change to URL',load,[[200,box(body),'https://www.livescience.com/current/lake-new-title']],lines,1);
      await route('do not show a homepage',load,[[200,box(body),'https://www.livescience.com/']],/跳转|原文|地址|不符/,1);
      await route('wrong story redirect',load,[[200,box(body).replace(title,'The economics of local transport'),'https://www.livescience.com/other/story']],/跳转|原文|地址|不符/,1);
      const wp=jobFor('popsci'),post='https://www.popsci.com/science/birds-in-the-lake/';
      await route('empty WP list retries dated feed',async s=>(await loadIndex(wp,s)).map(x=>x.url),[[200,'[]'],[200,rss(post)]],[post],2);
      return {total,problems};
    });
    console.log('Edge',ctx.browser().version(),result.total-result.problems.length+'/'+result.total,'article checks passed');
    assert.deepEqual(requests,[]);
    if(result.problems.length) {console.log(JSON.stringify(result.problems));process.exitCode=1;}
  } finally {await ctx.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});

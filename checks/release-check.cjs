// Desktop Edge, a new temporary profile, and synthetic responses. No user profile or live requests.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const folder=path.resolve(process.env.READAFAR_PATH || path.join(__dirname,'..'));
const endpoint='https://api.github.com/repos/YiChen00/ReadAfar/releases/latest';
const repository='https://github.com/YiChen00/ReadAfar/releases';
function release(version) {
  const name='ReadAfar-v'+version+'.zip';
  return {
    tag_name:'v'+version,draft:false,prerelease:false,
    body:'## 新增功能\n- 收藏可导出到本机。\n- 适配小窗口和深色主题。\n\n### 体验优化\n- 更新提示不会打断你的阅读。',
    assets:[{state:'uploaded',size:1312,name,browser_download_url:repository+'/download/v'+version+'/'+name}]
  };
}
const run=async()=>{
  const ctx=await chromium.launchPersistentContext('',{channel:'msedge',headless:true,
    args:['--disable-extensions-except='+folder,'--load-extension='+folder],viewport:{width:1280,height:880}});
  try {
    ctx.setDefaultTimeout(7000);
    const sw=ctx.serviceWorkers()[0]||await ctx.waitForEvent('serviceworker',{timeout:10000});
    const base=new URL('index.html',sw.url()).href;
    const p=await ctx.newPage(),errors=[],calls=[],downloads=[];
    const loc=s=>p.locator(s),click=s=>loc(s).first().click(),seen=s=>loc(s).first().waitFor();
    const capture=async (name,selector)=>{
      if (!process.env.READAFAR_CAPTURE) return;
      const dest=path.join(process.env.READAFAR_CAPTURE,name+'.png');
      if(selector) await loc(selector).screenshot({path:dest}); else await p.screenshot({path:dest});
    };
    const idle=()=>p.waitForFunction(()=>!document.querySelector('#check-now').disabled);
    const check=async()=>{await click('#check-now');await idle();};
    let api=release('1.3.0'),status=200;
    const cors={'access-control-allow-origin':'*'};
    await ctx.route('https://**/*',route=>{
      const request=route.request(),url=request.url();
      if (url===endpoint) {
        calls.push([request.method(),request.headers().cookie,request.headers().referer,request.postData()]);
        return route.fulfill({status,headers:cors,json:api});
      }
      if (url.startsWith('https://github.com/')) {
        downloads.push(url);
        return route.fulfill({status:200,body:'test',contentType:'text/plain'});
      }
      return route.fulfill({status:200,body:'',contentType:'text/html'});
    });
    p.setDefaultTimeout(6500);
    p.on('pageerror',e=>errors.push(e.message));
    p.on('console',m=>{if(m.type()==='error' && !m.text().includes('Failed to load resource')) errors.push(m.text());});
    await p.goto(base);
    await seen('#update-badge');
    assert.deepEqual(calls,[['GET',undefined,undefined,null]]);
    assert.ok(await loc('#settings.has-update').isVisible());
    assert.equal(await loc('dialog[open]').count(),0);
    assert.equal((await loc('#update-badge').textContent()).trim(),'新版 v1.3.0');
    await capture('notice','.mast');
    await click('#settings');
    await capture('settings','#config');
    await click('#show-updates');
    assert.equal(await loc('#installed-version').innerText(),'v1.2.1');
    assert.equal(await loc('#release-heading').innerText(),'ReadAfar v1.3.0');
    await capture('release','#updates');
    const noOverflow=async selector=>assert.ok(await loc(selector).evaluate(e=>e.scrollWidth<=e.clientWidth+1),selector);
    await p.setViewportSize({width:320,height:650});
    await noOverflow('#updates');
    await capture('release-narrow','#updates');
    await click('#start-update');
    await noOverflow('#install-update');
    assert.deepEqual(downloads,[]);
    assert.equal(await loc('#download-update').getAttribute('href'),api.assets[0].browser_download_url);
    await capture('install-narrow','#install-update');
    await p.setViewportSize({width:1280,height:880});
    const [backup]=await Promise.all([p.waitForEvent('download'),click('#backup-first')]);
    assert.match(backup.suggestedFilename(),/^ReadAfar-收藏-.*\.json$/);
    assert.deepEqual(downloads,[]);
    // Edge may also open its own downloads hub. Only interact with the simulated release page.
    const [tab]=await Promise.all([ctx.waitForEvent('page',page=>page.url().startsWith(repository+'/download/')),click('#download-update')]);
    await tab.waitForLoadState();
    assert.deepEqual(downloads,[api.assets[0].browser_download_url]);
    await tab.close();
    await click('#install-update .x');
    await click('#remind-later');
    assert.equal(await loc('#update-badge').isVisible(),false);
    await click('#config .x');
    await p.reload(); await idle();
    assert.equal(calls.length,1);
    assert.equal(await loc('#settings.has-update').count(),0);
    console.log('PASS auto check, release notes, narrow layout, backup before explicit download and 24h reminder');
    await click('#settings');await click('#show-updates');
    await check();
    assert.equal(calls.length,2);
    await click('#skip-version');
    await p.reload(); await idle();
    assert.equal(await loc('#update-badge').isVisible(),false);
    const sibling=await ctx.newPage();
    await sibling.goto(base);
    await sibling.waitForFunction(()=>!document.querySelector('#check-now').disabled);
    assert.equal(calls.length,2);
    api=release('1.4.0');
    api.body='<img src="https://example.invalid"> **New**';
    api.assets[0].browser_download_url='https://example.invalid/wrong.zip';
    await click('#settings');await click('#show-updates');await check();
    assert.equal(await loc('#release-notes img').count(),0);
    assert.match(await loc('#release-notes').innerText(),/<img/);
    assert.equal(await loc('#start-update').isVisible(),false);
    assert.ok(await loc('#asset-hint').isVisible());
    assert.equal(await loc('#release-page').getAttribute('href'),repository+'/tag/v1.4.0');
    await sibling.locator('#update-badge').waitFor({timeout:3000});
    assert.match(await sibling.locator('#update-badge').innerText(),/1\.4\.0/);
    await sibling.close();
    status=429;
    await check();
    assert.match(await loc('#check-result').innerText(),/限制/);
    assert.equal(await loc('#release-heading').innerText(),'ReadAfar v1.4.0');
    status=200;api=release('1.2.1');await check();
    assert.match(await loc('#check-result').innerText(),/已是最新/);
    assert.equal(await loc('#new-release').isVisible(),false);
    await click('#auto-check');
    const count=calls.length;
    await p.evaluate(()=>localStorage.removeItem('readafar.updates'));
    await p.reload();await idle();
    assert.equal(calls.length,count);
    await click('#settings');await click('#show-updates');
    assert.equal(await loc('#auto-check').isChecked(),false);
    await check();assert.equal(calls.length,count+1);
    await click('#updates .x');await click('#config .x');
    console.log('PASS cached checks across tabs, skip by version, safe text, wrong asset, throttling, opt-out and manual checks');
    await p.evaluate(()=>{
      localStorage.setItem('folio.favorites',JSON.stringify([{url:'https://www.bbc.com/news/test',source:'bbc',title:'Science is fun',day:'2026-12-14'}]));
      localStorage.setItem('readafar.words',JSON.stringify({items:[{text:'class',gloss:'课堂',group:'g'}],groups:[{id:'g',name:'本周'}]}));
      localStorage.setItem('readafar.sentences',JSON.stringify([{text:'We love reading.',gloss:'我们爱阅读。'}]));
    });
    await p.reload();
    await click('#open-favorites');await click('#fav-backup');
    const [file]=await Promise.all([p.waitForEvent('download'),click('#export-backup')]);
    const buffer=fs.readFileSync(await file.path());
    assert.equal(JSON.parse(buffer).data.word.groups[0].name,'本周');
    assert.doesNotMatch(buffer.toString(),/readafar.updates|autoCheck|folio.palette/);
    const select=bytes=>loc('#backup-file').setInputFiles({name:'test.json',mimeType:'application/json',buffer:bytes});
    await p.evaluate(()=>{
      localStorage.removeItem('folio.favorites');localStorage.removeItem('readafar.words');
      localStorage.setItem('readafar.sentences',JSON.stringify([{text:'Another.',gloss:'另一个。'}]));
    });
    await p.reload();await click('#settings');await click('#show-backup');
    await select(Buffer.from('{"schema":1}'));
    await p.waitForFunction(()=>document.querySelector('#backup-status').textContent.includes('格式'));
    assert.equal(await loc('#confirm-restore').isVisible(),false);
    await select(buffer);await seen('#restore-preview');
    assert.equal(await loc('#fav-count').textContent(),'1');
    await click('#cancel-restore');assert.equal(await loc('#fav-count').textContent(),'1');
    await select(buffer);await seen('#restore-preview');
    await p.setViewportSize({width:320,height:660});
    await noOverflow('#backup');await capture('backup-narrow','#backup');
    await click('#confirm-restore');
    assert.equal(await loc('#fav-count').textContent(),'4');
    await select(buffer);await seen('#restore-preview');await click('#confirm-restore');
    assert.match(await loc('#backup-status').innerText(),/新增 0 条/);
    await click('#backup .x');await click('#config .x');
    await click('#open-favorites');await click('[data-kind=word]');
    assert.equal(await loc('.saved-gloss').innerText(),'课堂');
    assert.equal(await loc('.move-fav option:checked').innerText(),'本周');
    await click('#favorites .x');
    console.log('PASS JSON export, preview, cancel, invalid input, merge, replay, restored groups and translated words');
    await click('#paste');await loc('#input').fill('A reader can focus on this sentence without being interrupted.');await click('#start');
    await seen('#reader .en');
    await p.evaluate(()=>{
      localStorage.removeItem('readafar.updates');
      localStorage.removeItem('readafar.autoCheck');
    });
    api=release('2.0.0');
    const b=await ctx.newPage();
    await b.goto(base);await b.locator('#update-badge').waitFor({timeout:4000});
    await b.close();
    await seen('#settings.has-update');
    assert.equal(await loc('dialog[open]').count(),0);
    assert.ok(await loc('#reader').isVisible());
    assert.ok(await loc('#update-badge').isHidden());
    await click('#back');await seen('#update-badge');
    await noOverflow('body');
    await click('[data-mode=night]');await click('#update-badge');await noOverflow('#updates');
    await capture('release-dark','#updates');
    assert.deepEqual(errors,[]);
    console.log('PASS unobtrusive in-reader update, home badge on return, dark mode and 320 px viewport');
  } finally {await ctx.close();}
};
run().catch(e=>{console.error(e);process.exitCode=1;});

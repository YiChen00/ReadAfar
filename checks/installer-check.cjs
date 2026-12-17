// Run with a temporary unpacked extension and fresh Edge profile only.
// Mock the GitHub API and consent prompts. The selected test directory uses Edge's
// real File System Access streams (OPFS) mirrored into a throwaway unpacked copy.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs'),os=require('node:os');
const {createHash}=require('node:crypto'),{execFileSync}=require('node:child_process');
const src=path.resolve(__dirname,'..'),temp=fs.mkdtempSync(path.join(os.tmpdir(),'RA-installer-'));
const live=path.join(temp,'ReadAfar'),other=path.join(temp,'fixture');
const endpoint='https://api.github.com/repos/YiChen00/ReadAfar/releases/';
const digest=b=>createHash('sha256').update(b).digest('hex');
const index='update-files.json';
const names=[...Object.keys(JSON.parse(fs.readFileSync(path.join(src,index))).files),index];
const read=(root,name)=>fs.readFileSync(path.join(root,name));
const checksum=root=>Object.fromEntries(names.map(n=>[n,fs.existsSync(path.join(root,n))?digest(read(root,n)):null]));
const sample={
 'folio.favorites':JSON.stringify([{url:'https://www.bbc.com/news/sample',source:'bbc',day:'2026-12-14',title:'Sample'}]),
 'readafar.words':JSON.stringify({items:[{text:'learn',gloss:'学习',group:'one'}],groups:[{id:'one',name:'本周'}]}),
 'readafar.sentences':JSON.stringify({items:[{text:'I like it.',gloss:'我喜欢。',group:'two'}],groups:[{id:'two',name:'句子'}]}),
 'folio.theme':'night','folio.palette':'forest','readafar.autoCheck':'true'
};
async function run() {
  const py=process.env.PYTHON || 'python';
  execFileSync(py,['-B','checks/build.py'],{cwd:src});
  // Optional arguments exercise the actual transition from an archived ZIP
  // to the freshly built ZIP, including new files absent from the old release.
  const [from,to]=process.argv.slice(2);
  assert.equal(!!from,!!to,'supply both the previous and current ReadAfar ZIPs');
  if (from) {
    const {unpackZip,inventory,parse}=await import('../lib/update-package.mjs');
    const old=await unpackZip(fs.readFileSync(from));
    const previous=parse(old.get('manifest.json'));
    const files=inventory(old.get(index),previous.version);
    assert.equal(old.size,Object.keys(files).length+1);
    for(const [name,data] of old) {
      assert.ok(names.includes(name));
      if(name!==index)assert.equal(digest(data),files[name]);
      fs.mkdirSync(path.dirname(path.join(live,name)),{recursive:true});
      fs.writeFileSync(path.join(live,name),data);
    }
  }
  for (const target of from?[other]:[live,other]) {
    for (const name of names) {
      fs.mkdirSync(path.dirname(path.join(target,name)),{recursive:true});
      fs.copyFileSync(path.join(src,name),path.join(target,name));
    }
  }
  const m=JSON.parse(read(live,'manifest.json')),before=checksum(live);
  if (!from) {
    const next=m.version.split('.').map(Number);next[next.length-1]++;
    fs.writeFileSync(path.join(other,'manifest.json'),JSON.stringify({...m,version:next.join('.')},null,2));
    fs.appendFileSync(path.join(other,'style.css'),'\n/* update test */\n');
    fs.appendFileSync(path.join(other,'lib/text.mjs'),'\n// update test\n');
    fs.appendFileSync(path.join(other,'open.js'),'\n// update test\n');
    fs.appendFileSync(path.join(other,'安装与使用.html'),'\n<!-- update test -->\n');
    fs.mkdirSync(path.join(other,'checks'));
    fs.copyFileSync(path.join(src,'checks/build.py'),path.join(other,'checks/build.py'));
    execFileSync(py,['-B','checks/build.py','--index','--out',temp],{cwd:other});
  }
  const version=JSON.parse(read(other,'manifest.json')).version;
  const file='ReadAfar-v'+version+'.zip',zip=to?fs.readFileSync(to):read(temp,file);
  if (to) {
    const {verifyPackage}=await import('../lib/update-package.mjs');
    const packaged=await verifyPackage(zip,{hash:digest(zip),size:zip.length},version,m);
    for(const name of names)assert.equal(digest(packaged.get(name)),digest(read(other,name)),name);
  }
  const asset={state:'uploaded',size:zip.length,id:2468,digest:'sha256:'+digest(zip),name:file,
    browser_download_url:'https://github.com/YiChen00/ReadAfar/releases/download/v'+version+'/'+file};
  const release={tag_name:'v'+version,draft:false,prerelease:false,body:'Local fixture',assets:[asset]};
  const ctx=await chromium.launchPersistentContext('',{channel:'msedge',headless:true,
    args:['--disable-extensions-except='+live,'--load-extension='+live],viewport:{width:360,height:730}});
  try {
    ctx.setDefaultTimeout(8000);
    let downloads=0,wrong=false;
    const errors=[];
    await ctx.route('https://**/*',r=>{
      const url=r.request().url(),headers={'access-control-allow-origin':'*'};
      if(url===endpoint+'latest')return r.fulfill({status:200,headers,json:release});
      if(url===endpoint+'assets/'+asset.id) {
        downloads++;
        assert.equal(r.request().headers().accept,'application/octet-stream');
        return r.fulfill({status:200,headers,body:wrong?Buffer.alloc(zip.length):zip,contentType:'application/octet-stream'});
      }
      return r.fulfill({status:200,headers,body:'',contentType:'text/html'});
    });
    const sw=ctx.serviceWorkers()[0]||await ctx.waitForEvent('serviceworker');
    const base=new URL('index.html',sw.url()).href;
    let p=await ctx.newPage();
    p.on('pageerror',e=>errors.push(e.message));
    await p.goto(base);
    await p.evaluate(seed=>{for(const [k,v] of Object.entries(seed))localStorage.setItem(k,v)},sample);
    await p.reload();
    await p.locator('#update-badge').waitFor();
    const cli=sel=>p.locator(sel).click();
    const checkStorage=async page=>assert.deepEqual(await page.evaluate(keys=>
      Object.fromEntries(keys.map(key=>[key,localStorage.getItem(key)])),Object.keys(sample)),sample);
    async function attachFolder(reset) {
    // Restrict the bridge to known package files and the updater's own nonce.
    await p.exposeFunction('mirror', (name,base64)=>{
      const probe=/^readafar-[\da-f-]{36}\.txt$/.test(name);
      assert.ok(names.includes(name)||probe);
      const target=path.resolve(live,name);
      assert.ok(target.startsWith(live+path.sep));
      if(base64===null){assert.ok(probe||before[name]===null);fs.unlinkSync(target);return;}
      const data=Buffer.from(base64,'base64');
      if (!probe) assert.ok([before[name],digest(read(other,name))].includes(digest(data)));
      fs.writeFileSync(target,data);
    });
    await p.evaluate(async ({names,reset})=>{
      const disk=await navigator.storage.getDirectory(),root=await disk.getDirectoryHandle('ReadAfar',{create:true});
      for(const name of reset?names:[]){
        const parts=name.split('/'),leaf=parts.pop();
        const dir=parts.length?await root.getDirectoryHandle(parts[0],{create:true}):root;
        const f=await dir.getFileHandle(leaf,{create:true}),s=await f.createWritable();
        await s.write(await (await fetch(chrome.runtime.getURL(name))).arrayBuffer());
        await s.close();
      }
      window.allowDownload=false;
      window.badFolder=false;
      window.failOnce=false;
      window.showDirectoryPicker=async()=>root;
      chrome.permissions.contains=async()=>false;
      chrome.permissions.request=async({origins})=>window.allowDownload && origins.length===2;
      const create=FileSystemFileHandle.prototype.createWritable;
      FileSystemFileHandle.prototype.createWritable=async function(...args) {
        const name=(await root.resolve(this)).join('/');
        if (name==='manifest.json' && window.interrupt) {
          window.halted=true;
          return new Promise(()=>{});
        }
        if (name==='manifest.json' && window.failOnce) {
          window.failOnce=false;
          throw new DOMException('Test interruption','NotAllowedError');
        }
        const writer=await create.apply(this,args),close=writer.close.bind(writer);
        writer.close=async()=>{
          await close();
          if(window.badFolder)return;
          const b64=await new Promise(resolve=>{
            const reader=new FileReader();
            reader.onload=()=>resolve(reader.result.split(',')[1]);
            this.getFile().then(file=>reader.readAsDataURL(file));
          });
          await window.mirror(name,b64);
        };
        return writer;
      };
      const remove=FileSystemDirectoryHandle.prototype.removeEntry;
      FileSystemDirectoryHandle.prototype.removeEntry=async function(name,...rest){
        const parts=await root.resolve(this);
        await remove.call(this,name,...rest);
        if(!window.badFolder)await window.mirror([...parts,name].join('/'),null);
      };
    },{names:names.filter(n=>before[n]!==null),reset});
    }
    await attachFolder(true);
    await cli('#update-badge');await cli('#start-update');await cli('#auto-install');
    const status=async text=>p.waitForFunction(t=>document.getElementById('install-status').textContent.includes(t),text);
    const screenshot=async name=>{
      if(process.env.READAFAR_CAPTURE)await p.screenshot({path:path.join(process.env.READAFAR_CAPTURE,name+'.png')});
    };
    await screenshot('auto-ready');
    assert.ok(await p.locator('#install-update').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
    await cli('#auto-install');await status('未授权');
    assert.equal(downloads,0);
    await p.evaluate(()=>{window.allowDownload=true;window.badFolder=true});
    await cli('#auto-install');await status('实际加载');
    assert.equal(downloads,0);
    await p.evaluate(()=>{window.badFolder=false});
    wrong=true;
    await cli('#auto-install');await status('SHA-256');
    assert.deepEqual(checksum(live),before);
    console.log('PASS denied permission, wrong copy, corrupt download and narrow layout');
    wrong=false;
    const sibling=await ctx.newPage();await sibling.goto(base);
    await cli('#auto-install');await status('其他 ReadAfar');
    await sibling.close();
    await p.evaluate(()=>{window.failOnce=true});
    await cli('#auto-install');await status('已还原');
    await checkStorage(p);
    assert.deepEqual(checksum(live),before);
    assert.equal(await p.evaluate(async()=>!!(await (await import('./lib/update-state.mjs')).readRecord('pending'))),false);
    console.log('PASS multi-tab block, injected last-file write failure, true rollback and intact data');
    // Tear the page down while modified files are already on disk. No JS catch/finally
    // from the install can run. The next page must recover using only persisted state.
    await p.evaluate(()=>{window.interrupt=true});
    await cli('#auto-install');await p.waitForFunction(()=>window.halted);
    assert.notDeepEqual(checksum(live),before);
    await p.evaluate(()=>{localStorage.removeItem('readafar.words');localStorage.removeItem('folio.palette')});
    await p.close();
    p=await ctx.newPage();await p.goto(base);await attachFolder(false);
    await cli('#install-notice button');
    const reset=ctx.waitForEvent('serviceworker',{predicate:w=>w!==sw,timeout:9000});
    await cli('#repair-install');await reset;
    assert.deepEqual(checksum(live),before);
    p=await ctx.newPage();await p.goto(base);await attachFolder(false);
    await checkStorage(p);
    assert.equal(await p.locator('#fav-count').textContent(),'3');
    await p.evaluate(()=>{window.allowDownload=true});
    await cli('#update-badge');await cli('#start-update');
    await p.waitForFunction(()=> document.querySelector('#auto-install').textContent==='确认更新');
    console.log('PASS interrupted writes, relaunch, recovery of all files, missing collection and theme, remembered directory');
    const reopened=ctx.waitForEvent('page',{timeout:14000,predicate:page=>page.url()===base});
    await cli('#auto-install');
    const fresh=await reopened.catch(async e=>{
      console.error('Update result:',p.isClosed()?'closed':await p.locator('#install-status').innerText(),errors);
      throw e;
    });
    await fresh.locator('#install-notice').waitFor();
    assert.match(await fresh.locator('#install-notice').textContent(),/已保留/);
    await checkStorage(fresh);
    assert.equal(await fresh.evaluate(()=>chrome.runtime.getManifest().version),version);
    assert.deepEqual(checksum(live),checksum(other));
    assert.equal(await fresh.locator('#fav-count').textContent(),'3');
    assert.equal(await fresh.evaluate(async()=> (await (await import('./lib/update-state.mjs')).readRecord('folder')).kind),'directory');
    await fresh.click('#open-favorites');await fresh.click('#fav-backup');
    const [dl]=await Promise.all([fresh.waitForEvent('download'),fresh.click('#previous-backup')]);
    const backup=JSON.parse(fs.readFileSync(await dl.path()));
    assert.equal(backup.data.word.groups[0].name,'本周');
    assert.equal(backup.data.sentence.items[0].gloss,'我喜欢。');
    assert.deepEqual(errors,[]);
    console.log('PASS Edge '+ctx.browser().version()+': same extension ID, reload '+m.version+' => '+version+
      ', auto reopen, exact files, raw collections, groups, settings and optional prior backup export');
  }finally{await ctx.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{
  if(path.dirname(temp)===path.resolve(os.tmpdir()) && /^RA-installer-[a-zA-Z0-9]{6}$/.test(path.basename(temp)) &&
    !fs.lstatSync(temp).isSymbolicLink())fs.rmSync(temp,{recursive:true,force:true});
});

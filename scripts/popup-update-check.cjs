// Exercises the real popup scripts and CSS in Chromium with stubbed extension APIs.
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),pp=require('puppeteer-core');
const ext=path.resolve(__dirname,'../extension');
const version=require('../extension/manifest.json').version;
const popup=fs.readFileSync(path.join(ext,'popup.html'),'utf8').replace(/<script src="([^"]+)"><\/script>/g,(_,file)=>'<script>'+fs.readFileSync(path.join(ext,file),'utf8').replace(/<\/script/gi,'<\\/script')+'</script>');
(async()=>{
 const b=await pp.launch({headless:'shell',pipe:true,executablePath:process.env.CHROME_PATH,args:['--no-sandbox','--disable-dev-shm-usage','--single-process','--no-zygote']});
 try{
  for(const scenario of ['old','prerelease','noZip','error','new','manual','manual-error','manual-current','stale']){
   const page=await b.newPage();
   await page.setViewport({width:280,height:740});
   await page.evaluate(({scenario,version})=>{
    const tag=scenario==='old'?'1.14.6':'1.14.99';
    const data={language:'zh_CN',updateQaDraft:'intact'}, hooks={addListener(){},removeListener(){}};
    const meta=(v,noZip=false)=>({tag_name:'v'+v,draft:false,prerelease:scenario==='prerelease',assets:noZip?[]:[{name:'pagecraft-editor-'+v+'.zip',state:'uploaded',browser_download_url:'https://github.com/rizetngan/pagecraft-editor/releases/download/v'+v+'/pagecraft-editor-'+v+'.zip'}]});
    window.qaRequests=[];
    if(scenario.startsWith('manual'))data.pagecraftReleaseCheckV1={checkedAt:Date.now(),ok:true,release:meta(version)};
    window.fetch=async(url,opts)=>{
      window.qaRequests.push({url,cache:opts.cache});
      if(scenario.startsWith('manual'))await new Promise(r=>setTimeout(r,70));
      return {ok:!['error','manual-error'].includes(scenario),json:async()=>meta(scenario==='manual-current'?version:tag,scenario==='noZip')};
    };
    const extras={runtime:{getManifest:()=>({version:scenario==='stale'?'1.14.16':version}),getURL:v=>v},storage:{local:{get:async k=>typeof k==='string'?{[k]:data[k]}:{...data},set:async x=>Object.assign(data,x)},onChanged:hooks},tabs:{query:async()=>[{id:1,url:'https://chatgpt.com/c/mock'}],sendMessage:async()=>({ok:true,page:'chat',title:'测试',messages:1})},commands:{getAll:async()=>[]},downloads:{download:async o=>{window.qaDownload=o;return 99;}}};
    Object.assign(window.chrome??={},extras);
   },{scenario,version});
   await page.setContent(popup);
   if(scenario==='stale'){
    await page.waitForSelector('#warn:not([hidden])');
    assert.equal(await page.$('#checkUpdate'),null);
    assert.equal(await page.evaluate(()=>qaRequests.length),0);
    await page.close();continue;
   }
   if(scenario.startsWith('manual')){
    await page.waitForSelector('#checkUpdate');
    assert.equal(await page.evaluate(()=>qaRequests.length),0);
    await page.focus('#checkUpdate');
    await page.keyboard.press('Enter');
    await page.waitForSelector('#checkUpdate[aria-busy="true"]');
    await page.keyboard.press('Enter');
    await page.waitForSelector('#checkUpdate:not([aria-busy])');
    assert.deepEqual(await page.evaluate(()=>qaRequests.map(x=>x.cache)),['no-store']);
    assert.equal(await page.evaluate(()=>document.activeElement.id),'checkUpdate');
    assert.equal(await page.evaluate(()=>window.qaDownload),undefined);
    const feedback=await page.$eval('#msg',e=>e.textContent);
    assert.match(feedback,scenario==='manual-error'?/检查更新失败/:scenario==='manual-current'?/已是最新版/:/发现新版/);
    if(scenario!=='manual'){
      assert.equal(await page.$eval('#ver',e=>e.textContent),'v'+version);
      console.log('Popup: '+scenario+' passed');
      await page.close();continue;
    }
   }
   await page.waitForFunction(async()=>!!(await chrome.storage.local.get('pagecraftReleaseCheckV1')).pagecraftReleaseCheckV1);
   if(scenario!=='new'&&scenario!=='manual')assert.equal(await page.$eval('#ver',e=>e.textContent),'v'+version);
   else{
    await page.waitForSelector('button.xupdate');
    for(const dark of ['light','dark']){
     await page.emulateMediaFeatures([{name:'prefers-color-scheme',value:dark}]);
     for(const w of [240,280,360]){
      await page.setViewport({width:w,height:740});
      assert.ok(await page.$eval('#checkUpdate',e=>e.getBoundingClientRect().width>=24&&e.getBoundingClientRect().right<document.querySelector('#ver').getBoundingClientRect().left));
      assert.ok(await page.$eval('#ver',e=>e.textContent==='下载 v1.14.99'&&e.getBoundingClientRect().right<=innerWidth&&e.scrollWidth<=e.clientWidth&&e.scrollHeight<=e.clientHeight));
     }
    }
    await page.click('#ver');
    assert.equal(await page.evaluate(()=>window.qaDownload.url),'https://github.com/rizetngan/pagecraft-editor/releases/download/v1.14.99/pagecraft-editor-1.14.99.zip');
    assert.match(await page.$eval('#msg',e=>e.textContent),/已开始下载 ZIP/);
    assert.equal(await page.evaluate(async()=>(await chrome.storage.local.get('updateQaDraft')).updateQaDraft),'intact');
   }
   console.log('Popup: '+scenario+' passed');
   await page.close();
  }
 }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

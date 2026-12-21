// Browser test of the real popup, with extension APIs simulated at the boundary.
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),pp=require('puppeteer-core');
const ext=path.resolve(__dirname,'../extension');
const version=require('../extension/manifest.json').version;
const popup=fs.readFileSync(path.join(ext,'popup.html'),'utf8').replace(/<script src="([^"]+)"><\/script>/g,(_,file)=>'<script>'+fs.readFileSync(path.join(ext,file),'utf8').replace(/<\/script/gi,'<\\/script')+'</script>');
const key='pagecraftPendingUpdateV1',next='1.14.99',url='https://github.com/rizetngan/pagecraft-editor/releases/download/v'+next+'/pagecraft-editor-'+next+'.zip';
const on=sel=>sel+':not([hidden])';
const shown=sel=>sel+':not([hidden], [hidden] *)';
const open=async page=>{
  await page.waitForSelector(shown('#toggleUpdateGuide'));
  assert.equal(await page.$eval('#toggleUpdateGuide',e=>e.getAttribute('aria-expanded')),'false');
  assert.equal(await page.$(shown('#applyDownloadedUpdate')),null);
  await page.click('#toggleUpdateGuide');
  await page.waitForSelector(shown('#applyDownloadedUpdate'));
};
(async()=>{
 const b=await pp.launch({headless:'shell',pipe:true,executablePath:process.env.CHROME_PATH,args:['--no-sandbox','--disable-dev-shm-usage','--single-process','--no-zygote']});
 async function make(scenario,{saved={},loaded=version,state='in_progress',language='zh_CN'}={}){
   const page=await b.newPage();
   await page.setViewport({width:280,height:740});
   await page.evaluate(({scenario,key,version,next,url,saved,loaded,state,language})=>{
     const meta=(v,noZip=false)=>({tag_name:'v'+v,draft:false,prerelease:scenario==='prerelease',assets:noZip?[]:[{name:'pagecraft-editor-'+v+'.zip',state:'uploaded',browser_download_url:'https://github.com/rizetngan/pagecraft-editor/releases/download/v'+v+'/pagecraft-editor-'+v+'.zip'}]});
     const data={language,updateQaDraft:'intact',...saved};
     if(scenario.startsWith('manual'))data.pagecraftReleaseCheckV1={checkedAt:Date.now(),ok:true,release:meta(version)};
     window.qa={data,state,fetches:[],downloads:[],shown:[],tabs:[],reloads:0};
     window.fetch=async(_,opts)=>{
       qa.fetches.push(opts.cache);
       if(scenario.startsWith('manual'))await new Promise(r=>setTimeout(r,80));
       return {ok:!['error','manual-error'].includes(scenario),json:async()=>meta(scenario==='old'?'1.14.6':scenario==='manual-current'?version:next,scenario==='noZip')};
     };
     const hooks={addListener(){},removeListener(){}};
     const extras={
       runtime:{id:'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',getManifest:()=>({version:loaded}),getURL:v=>v,reload:()=>qa.reloads++},
       storage:{local:{get:async k=>typeof k==='string'?{[k]:data[k]}:{...data},set:async x=>Object.assign(data,x),remove:async k=>{delete data[k]}},onChanged:hooks},
       tabs:{query:async()=>[{id:1,url:'https://chatgpt.com/c/mock'}],sendMessage:async()=>({ok:true,page:'chat',title:'测试',messages:1,version:loaded}),create:async x=>qa.tabs.push(x.url)},
       commands:{getAll:async()=>[]},
       downloads:{download:async o=>{qa.downloads.push(o.url);if(scenario==='download-error')throw Error('download cancelled');qa.state='in_progress';return 99;},
         search:async({id})=>id===99&&qa.state!=='missing'?[{state:qa.state,url:data[key]?.version===version?meta(version).assets[0].browser_download_url:url,exists:qa.state!=='removed'}]:[],
         onChanged:{addListener(fn){qa.change=fn}},onErased:{addListener(fn){qa.erased=fn}},
         show:id=>qa.shown.push(id)},
     };
     Object.assign(window.chrome??={},extras);
   },{scenario,key,version,next,url,saved,loaded,state,language});
   await page.setContent(popup);
   return page;
 }
 async function state(page,value){await page.evaluate(value=>{qa.state=value;qa.change({id:99,state:{current:value}});},value);}
 async function noOverflow(page){
   for(const mode of ['light','dark']){
     await page.emulateMediaFeatures([{name:'prefers-color-scheme',value:mode}]);
     for(const w of [226,280,360]){
       await page.setViewport({width:w,height:520});
       assert.equal(await page.evaluate(()=>[...document.querySelectorAll('#updateSteps, #updateSteps button, #updateStatus, #checkUpdate, #ver')].filter(e=>e.getClientRects().length).every(e=>e.getBoundingClientRect().right<=innerWidth+1&&e.scrollWidth<=e.clientWidth+1&&e.scrollHeight<=e.clientHeight+1)),true);
     }
   }
 }
 try{
   for(const scenario of ['old','prerelease','noZip','error','new','manual','manual-error','manual-current','download-error']){
     const page=await make(scenario);
     if(scenario.startsWith('manual')){
       await page.waitForSelector('#checkUpdate');
       assert.deepEqual(await page.evaluate(()=>qa.fetches),[]);
       await page.focus('#checkUpdate');
       await page.keyboard.press('Enter');
       await page.waitForSelector('#checkUpdate[aria-busy="true"]');
       await page.keyboard.press('Enter');
       await page.waitForSelector('#checkUpdate:not([aria-busy])');
       assert.deepEqual(await page.evaluate(()=>qa.fetches),['no-store']);
       assert.equal(await page.evaluate(()=>document.activeElement.id),'checkUpdate');
       if(scenario!=='manual')assert.match(await page.$eval('#msg',e=>e.textContent),scenario==='manual-error'?/检查更新失败/:/已是最新版/);
     }
     if(['new','download-error'].includes(scenario)){
       await page.waitForSelector('button.xupdate');
       assert.deepEqual(await page.evaluate(()=>qa.downloads),[]); // never download on passive check
       await page.click('#ver');
     }
     if(scenario==='download-error'){
       await page.waitForFunction(()=>document.querySelector('#msg').textContent.includes('未能开始下载'));
       assert.equal(await page.$(on('#updateSteps')),null);
     }else if(['new','manual'].includes(scenario)){
       await page.waitForSelector(on('#updateSteps'));
       assert.match(await page.$eval('#updateStatus',e=>e.textContent),/正在下载/);
       assert.equal(await page.$(shown('#applyDownloadedUpdate')),null);
       assert.deepEqual(await page.evaluate(()=>qa.downloads),[url]);
       await state(page,'complete');
       await page.waitForSelector(shown('#toggleUpdateGuide'));
       assert.equal(await page.$eval('#updateStatus',e=>e.textContent),'新版已下载');
       await open(page);
       assert.match(await page.$eval('#keepUpdateSteps',e=>e.textContent),/覆盖原插件文件夹/);
       assert.equal(await page.$$eval('#keepUpdateSteps > li',li=>li.length),3);
       assert.equal(await page.$(shown('#freshUpdateSteps')),null);
       assert.equal(await page.$(shown('#freshUpdateSteps small')),null);
       await noOverflow(page);
       await page.click('#freshUpdate');
       await page.waitForSelector(shown('#freshUpdateSteps'));
       assert.equal(await page.$(shown('#keepUpdateSteps')),null);
       assert.equal(await page.$eval('#freshUpdate',e=>e.getAttribute('aria-pressed')),'true');
       assert.equal(await page.$$eval('#freshUpdateSteps > li',li=>li.length),3);
       assert.match(await page.$eval('#freshUpdateSteps li:nth-child(2) small',e=>e.textContent),/清除本地设置和草稿/);
       await page.click('#openUpdateManager');
       assert.deepEqual(await page.evaluate(()=>qa.tabs),['chrome://extensions/']);
       await page.click('#keepUpdate');
       await page.click('#toggleUpdateGuide');
       assert.equal(await page.$(shown('#keepUpdateSteps')),null);
       await open(page);
       assert.equal(await page.$eval('#ver',e=>e.textContent),'v'+version);
       await page.click('#checkUpdate');
       await page.waitForSelector('#checkUpdate:not([aria-busy])');
       assert.deepEqual(await page.evaluate(()=>qa.downloads),[url]); // do not create a duplicate ZIP
       await page.click('#showUpdateZip');
       await page.waitForFunction(()=>qa.shown.length===1);
       assert.deepEqual(await page.evaluate(()=>qa.shown),[99]);
       await page.click('#showUpdateFolder');
       assert.deepEqual(await page.evaluate(()=>qa.tabs),['chrome://extensions/','chrome://extensions/?id=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa']);
       const saved=await page.evaluate(k=>({[k]:qa.data[k]}),key);
       await page.close();
       const reopened=await make('new',{saved,state:'complete'});
       await open(reopened);
       assert.deepEqual(await reopened.evaluate(()=>qa.downloads),[]);
       await reopened.click('#applyDownloadedUpdate');
       await reopened.waitForFunction(()=>qa.reloads===1);
       const checked=await reopened.evaluate(k=>({[k]:qa.data[k]}),key);
       assert.equal(checked[key].attempted,true);
       assert.equal(await reopened.evaluate(()=>qa.data.updateQaDraft),'intact');
       await reopened.close();
       const wrong=await make('new',{saved:checked,state:'complete'});
       await wrong.waitForSelector(on('#updateSteps'));
       assert.match(await wrong.$eval('#updateStatus',e=>e.textContent),new RegExp('仍是 v'+version));
       await wrong.close();
       const verified=await make('old',{saved:{[key]:{...checked[key],version}},state:'complete'});
       await verified.waitForSelector(on('#updateSteps'));
       assert.equal(await verified.$eval('#updateStatus',e=>e.textContent),'已更新到 v'+version+'。');
       assert.equal(await verified.$(shown('#applyDownloadedUpdate')),null);
       await verified.waitForFunction(key=>!(key in qa.data),{},key);
       await verified.close();
       continue;
     }else{
       await page.waitForFunction(()=>!!qa.data.pagecraftReleaseCheckV1);
       assert.equal(await page.$eval('#ver',e=>e.textContent),'v'+version);
       assert.deepEqual(await page.evaluate(()=>qa.downloads),[]);
     }
     console.log('Popup: '+scenario+' passed');await page.close();
   }
   for (const locale of ['zh_CN','zh_TW','en','de','fr','ru','pt_BR','es','ja','ko']){
     const page=await make('new',{saved:{[key]:{id:99,version:next}},state:'complete',language:locale});
     await open(page);
     await noOverflow(page);
     await page.click('#freshUpdate');
     await noOverflow(page);
     if(process.env.PC_UPDATE_SHOT_DIR&&locale==='zh_CN'){
       await page.setViewport({width:360,height:600,deviceScaleFactor:3});
       const shot=async name=>{
         const height=await page.$eval('#updateSteps',e=>Math.ceil(e.getBoundingClientRect().bottom+4));
         await page.screenshot({path:path.resolve(process.env.PC_UPDATE_SHOT_DIR,name+'.png'),clip:{x:0,y:0,width:360,height}});
       };
       await shot('03-移除后重装');
       await page.click('#keepUpdate');
       await shot('02-覆盖更新');
       await page.click('#toggleUpdateGuide');
       await shot('01-默认收起');
     }
     await state(page,'interrupted');
     await page.waitForSelector('#updateGuide[hidden]');
     assert.equal(await page.$(shown('#showUpdateZip')),null);
     assert.notEqual(await page.$eval('#updateStatus',e=>e.textContent),'panel.updateMissing');
     console.log('Popup: '+locale+' persistent guide, overflow, interruption passed');
     await page.close();
   }
   const stale=await make('stale',{saved:{[key]:{id:99,version}},state:'complete',loaded:'1.14.19'});
   await open(stale);
   assert.equal(await stale.$('#checkUpdate'),null);
   assert.equal(await stale.$(on('#warn')),null);
   assert.equal(await stale.$eval('#ver',e=>e.textContent),'v1.14.19');
   assert.deepEqual(await stale.evaluate(()=>qa.fetches),[]);
   console.log('Popup: copied files but old loaded version passed');
   await stale.close();
 }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

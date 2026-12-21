// Exercises the real popup scripts and CSS in Chromium with stubbed extension APIs.
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),pp=require('puppeteer-core');
const ext=path.resolve(__dirname,'../extension');
const version=require('../extension/manifest.json').version;
const popup=fs.readFileSync(path.join(ext,'popup.html'),'utf8').replace(/<script src="([^"]+)"><\/script>/g,(_,file)=>'<script>'+fs.readFileSync(path.join(ext,file),'utf8').replace(/<\/script/gi,'<\\/script')+'</script>');
(async()=>{
 const b=await pp.launch({headless:'shell',pipe:true,executablePath:process.env.CHROME_PATH,args:['--no-sandbox','--disable-dev-shm-usage','--single-process','--no-zygote']});
 try{
  for(const scenario of ['old','prerelease','noZip','error','new']){
   const page=await b.newPage();
   await page.setViewport({width:280,height:740});
   await page.evaluate(({scenario,version})=>{
    const tag=scenario==='old'?'1.14.6':'1.14.99', name='pagecraft-editor-'+tag+'.zip';
    const data={language:'zh_CN',updateQaDraft:'intact'}, hooks={addListener(){},removeListener(){}};
    window.fetch=async()=>({ok:scenario!=='error',json:async()=>({tag_name:'v'+tag,draft:false,prerelease:scenario==='prerelease',assets:scenario==='noZip'?[]:[{name,state:'uploaded',browser_download_url:'https://github.com/rizetngan/pagecraft-editor/releases/download/v'+tag+'/'+name}]})});
    const extras={runtime:{getManifest:()=>({version}),getURL:v=>v},storage:{local:{get:async k=>typeof k==='string'?{[k]:data[k]}:{...data},set:async x=>Object.assign(data,x)},onChanged:hooks},tabs:{query:async()=>[{id:1,url:'https://chatgpt.com/c/mock'}],sendMessage:async()=>({ok:true,page:'chat',title:'测试',messages:1})},commands:{getAll:async()=>[]},downloads:{download:async o=>{window.qaDownload=o;return 99;}}};
    Object.assign(window.chrome??={},extras);
   },{scenario,version});
   await page.setContent(popup);
   await page.waitForFunction(async()=>!!(await chrome.storage.local.get('pagecraftReleaseCheckV1')).pagecraftReleaseCheckV1);
   if(scenario!=='new')assert.equal(await page.$eval('#ver',e=>e.textContent),'v'+version);
   else{
    await page.waitForSelector('button.xupdate');
    for(const dark of ['light','dark']){
     await page.emulateMediaFeatures([{name:'prefers-color-scheme',value:dark}]);
     for(const w of [280,360]){
      await page.setViewport({width:w,height:740});
      assert.ok(await page.$eval('#ver',e=>e.textContent==='更新到 v1.14.99'&&e.getBoundingClientRect().right<=innerWidth&&e.scrollWidth<=e.clientWidth&&e.scrollHeight<=e.clientHeight));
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

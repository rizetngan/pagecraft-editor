const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),puppeteer=require('puppeteer-core');
(async()=>{
 const pdir=process.env.PC_OPTIONS_SHOTS;if(pdir)fs.mkdirSync(pdir,{recursive:true});
 const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/chromium',headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  for(const [w,h,locale,theme,zoom] of [[1440,980,'zh_CN','light',1],[1440,980,'en','dark',1],[1440,980,'zh_CN','dark',1],[720,900,'zh_CN','dark',1],[420,820,'de','light',1],[320,760,'ru','dark',1],[720,900,'fr','light',1.35]]){
   const p=await browser.newPage();let errors=[];p.on('pageerror',e=>errors.push(e.message));
   await p.setViewport({width:w,height:h});
   await p.emulateMediaFeatures([{name:'prefers-color-scheme',value:theme}]);
   await p.evaluateOnNewDocument(({locale,v})=>{
     const setting={language:locale,exportKind:'zip',htmlForm:'single',saveAs:false,dockShow:true,learningFlow:'2'};
     window.__setting=setting;
     window.chrome={runtime:{getManifest:()=>({version:v}),getURL:f=>f},storage:{local:{get:async()=>({...setting}),set:async o=>Object.assign(setting,o),remove:async keys=>keys.forEach(k=>delete setting[k])},onChanged:{addListener(){}}},commands:{getAll:async()=>[{name:'toggle-sidebar',shortcut:'Alt+Shift+E'}]},tabs:{create:async()=>{},query:async()=>[]}};
   },{locale,v:JSON.parse(fs.readFileSync(path.resolve('extension/manifest.json'))).version});
   await p.goto('file://'+path.resolve('extension/options.html'));
   await p.waitForSelector('[data-group=exportDetails].open');
   if(zoom!==1)await p.evaluate(z=>document.body.style.zoom=z,zoom);
   const result=await p.evaluate(()=>{
    const expected=['saveAs',...ChatExportUI.groups.flatMap(g=>g.rows.map(r=>r.key))].sort();
    const actual=[...document.querySelectorAll('[data-row]')].map(r=>r.dataset.row).sort();
    const outer=[...document.querySelectorAll('.xrow:not([hidden]),.xrow input,.xrow button,.xrow select,.xrow .lab')].filter(e=>e.getClientRects().length).map(e=>[e,e.getBoundingClientRect()]).filter(([e,r])=>r.left<-1||r.right>innerWidth+1||(e.nodeName!=='SELECT'&&e.scrollWidth>e.clientWidth+3)).map(([e])=>e.id||e.dataset.row||e.textContent.trim().slice(0,18));
    const rect=key=>document.querySelector('#'+key).getBoundingClientRect();
    return {expected,actual,outer,scroll:document.documentElement.scrollWidth,w:innerWidth,title:document.title,header:getComputedStyle(document.querySelector('h1')).fontSize,rows:getComputedStyle(document.querySelector('.accb .lab b')).fontSize,layout:[rect('exportKind').right,rect('language').right,rect('dockShow').right]};
   });
   assert.deepEqual(errors,[]);assert.deepEqual(result.actual,result.expected);assert.deepEqual(result.outer,[]);assert.ok(result.scroll<=result.w+1,JSON.stringify(result));assert.equal(result.header,'18px');assert.equal(result.rows,'14px');
   if(w>=720&&zoom===1)assert.ok(Math.max(...result.layout)-Math.min(...result.layout)<2,JSON.stringify(result.layout));
   if(pdir)await p.screenshot({path:path.join(pdir,w+'-'+locale+'-'+theme+'-z'+zoom+'.png')});
   await p.click('#saveAs');assert.equal(await p.evaluate(()=>window.__setting.saveAs),true);await p.select('#exportKind','obsidian');assert.equal(await p.$eval('#saveAs',el=>el.disabled),true);await p.select('#exportKind','zip');await p.click('#htmlForm [data-v=folder]');assert.equal(await p.evaluate(()=>window.__setting.htmlForm),'folder');await p.click('[data-group=btns]>.acch');assert.equal(await p.$eval('[data-group=btns]>.accb',el=>el.hidden),true);
   await p.close();console.log('PASS',w,h,locale,theme,zoom,result.actual.length+' settings rows');
  }
 } finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

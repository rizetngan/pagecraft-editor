const assert=require('node:assert/strict'),path=require('node:path'),puppeteer=require('puppeteer-core');
const dir=path.resolve(__dirname,'../extension');
const files=['locales/en.js','locales/zh_CN.js','locales/de.js','i18n.js','settings.js','ui-kit.js','marked.min.js','fast-text.js','html-export.js','editor-workbench.js'];
const surface=name=>`[data-archive-owned="fast-text${name==='dock'?'-dock':''}"]`;
(async()=>{
 const browser=await puppeteer.launch({pipe:true,headless:'shell',executablePath:process.env.CHROME_PATH,args:['--no-sandbox','--disable-dev-shm-usage','--no-proxy-server']});
 try {
  const p=await browser.newPage(); const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.on("console",m=>{if(m.type()==="debug")console.log(m.text());});
  await p.setRequestInterception(true);
  p.on('request',r=>r.respond({status:200,contentType:'text/html',body:'<!doctype html><main><article data-message-id="a">Selected reply</article></main><form data-chatgpt-composer style="position:fixed;left:20%;bottom:36px;width:54%"><textarea id="prompt-textarea" style="width:85%;height:40px"></textarea><button type="submit">↑</button></form>'}));
  const click=(root,sel)=>p.evaluate((root,sel)=>document.querySelector(root).shadowRoot.querySelector(sel).click(),surface(root),sel);
  const fits=(root,sel)=>p.evaluate((root,sel)=>{
   const el=document.querySelector(root).shadowRoot.querySelector(sel),r=el.getBoundingClientRect();
   if(!(r.width>0&&r.left>=-1&&r.right<=innerWidth+1&&r.top>=-1&&r.bottom<=innerHeight+1&&el.scrollWidth<=el.clientWidth+2))console.debug(JSON.stringify({sel,r:r.toJSON(),vw:innerWidth,vh:innerHeight,sw:el.scrollWidth,cw:el.clientWidth,zoom:el.currentCSSZoom}));
   return r.width>0&&r.left>=-1&&r.right<=innerWidth+1&&r.top>=-1&&r.bottom<=innerHeight+1&&el.scrollWidth<=el.clientWidth+2;
  },surface(root),sel);
  for(const [width,height,locale,theme,zoom] of [[1360,800,'zh_CN','dark',1],[390,560,'zh_CN','light',1],[320,420,'de','dark',1.25]]){
   await p.setViewport({width,height});await p.goto('https://chatgpt.com/c/export-fixture');
   await p.evaluate(({locale,theme,zoom})=>{
    localStorage.setItem('chatExport.language',JSON.stringify(locale));
    document.documentElement.className=theme;document.documentElement.style.zoom=zoom;
    window.ChatExportResident=true;window.__downloads=[];
    window.fetch=async url=>({ok:true,json:async()=>url==='/api/auth/session'?{accessToken:'fake'}:{title:'Export demo',current_node:'a',mapping:{a:{parent:null,children:[],message:{id:'a',author:{role:'assistant'},content:{parts:['Selected reply']}}}}}});
    Object.assign(globalThis.chrome||=({}),{runtime:{sendMessage:async m=>{if(m.type==='archive:download')window.__downloads.push(m.filename);return {id:1};}}});
   },{locale,theme,zoom});
   for(const f of [...files,'fast-content.js'])await p.addScriptTag({path:path.join(dir,f)});
   await click('dock','[data-menu]');
   assert.ok(await fits('dock','#mSelect'),`dock menu ${width}px`);
   await click('dock','[data-kind="md"]');
   await p.waitForFunction(root=>!!document.querySelector(root).shadowRoot.querySelector('[data-kind="md"] .format-confirm').textContent,{},surface('dock'));
   assert.equal(await p.evaluate(()=>window.__downloads.length),0);
   await click('dock','[data-open="list"]');
   await p.waitForFunction(root=>document.querySelector(root).shadowRoot.querySelector('#list input'),{},surface('side'));
   assert.ok(await fits('side','#exportPill'),`buttons ${width}px`);
   await click('side','#chooseFormat');
   assert.ok(await fits('side','#exportFormats'),`one-time menu ${width}px`);
   await p.keyboard.press('Escape');
   await click('side','#export');
   await p.waitForFunction(()=>window.__downloads.length===1);
   assert.match((await p.evaluate(()=>window.__downloads))[0],/\.md$/);
   console.log(`PASS ${width}×${height} ${locale} ${theme} at ${zoom*100}%`);
  }
  assert.deepEqual(errors,[]);
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

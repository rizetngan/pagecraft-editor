const assert=require('node:assert/strict'),path=require('node:path'),puppeteer=require('puppeteer-core');
const runs=['locales/en.js','locales/zh_CN.js','i18n.js','marked.min.js','fast-text.js','settings.js','ui-kit.js','html-export.js','editor-workbench.js','fast-content.js'];
const root=path.resolve(__dirname,'../extension'), yes='[data-archive-owned="fast-text-dock"]',side='[data-archive-owned="fast-text"]';
(async()=>{
const browser=await puppeteer.launch({pipe:true,headless:'shell',executablePath:process.env.CHROME_PATH,args:['--no-sandbox','--disable-dev-shm-usage','--no-proxy-server']});
try{
 const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.setViewport({width:960,height:720});
 await page.setRequestInterception(true);
 page.on('request',r=>r.respond({status:200,contentType:'text/html',body:'<!doctype html><main><article data-message-id="a">Selected reply</article></main><form data-chatgpt-composer style="position:fixed;left:20%;bottom:36px;width:54%"><textarea id="prompt-textarea" style="width:85%;height:40px"></textarea><button type="button">↑</button></form>'}));
 async function mount(reuse){
   await page.goto('https://chatgpt.com/c/drag-fixture'+(reuse?'B':'A'));
   await page.evaluate(()=>{
     window.ChatExportResident=true;
     window.fetch=async url=>({ok:true,json:async()=>url==='/api/auth/session'?{accessToken:'fake'}:{title:'Fixture',current_node:'a',mapping:{a:{parent:null,children:[],message:{id:'a',author:{role:'assistant'},content:{parts:['Selected reply']}}}}}});
     Object.assign(globalThis.chrome||=({}),{storage:{local:{get:async k=>{const raw=sessionStorage.getItem(k);return {[k]:raw?JSON.parse(raw):null};},set:async x=>Object.entries(x).forEach(([k,v])=>sessionStorage.setItem(k,JSON.stringify(v)))},onChanged:{addListener(){}}},runtime:{sendMessage:async()=>({id:1})}});
   });
   for(const f of runs)await page.addScriptTag({path:path.join(root,f)});
 }
 const rect=(sel='#dSelect')=>page.evaluate((yes,sel)=>document.querySelector(yes).shadowRoot.querySelector(sel).getBoundingClientRect().toJSON(),yes,sel);
 const click=async sel=>{const r=await rect(sel);await page.mouse.click(r.x+r.width/2,r.y+r.height/2);};
 const saved=()=>page.evaluate(()=>JSON.parse(sessionStorage.getItem('pagecraftDockPlacement')));
 const hidden=()=>page.evaluate(s=>document.querySelector(s).hidden,side);
 await mount(false);
 const start=await rect(), x=start.x+start.width/2,y=start.y+start.height/2;
 await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(85,100,{steps:8});await page.mouse.up();
 assert.ok((await rect()).top<120);
 assert.equal(await hidden(),true);
 const p=await saved();assert.ok(p.x>=0&&p.x<=1&&p.y>=0&&p.y<.25);
 const dragged=await rect();
 // Let the normal composer resize/reposition callback run without reclaiming the manually placed launcher.
 await page.$eval('#prompt-textarea',e=>{e.style.height='81px';e.dispatchEvent(new Event('input',{bubbles:true}));});
 await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
 assert.ok(Math.abs((await rect()).top-dragged.top)<2);
 await click('#dSelect');assert.equal(await hidden(),false);
 await page.evaluate(s=>document.querySelector(s).shadowRoot.getElementById('close').click(),side);
 await mount(true);const restored=await rect();assert.ok(Math.abs(restored.x-dragged.x)<2&&Math.abs(restored.y-dragged.y)<2);
 await page.setViewport({width:320,height:350});
 await page.waitForFunction(root=>{const r=document.querySelector(root).shadowRoot.getElementById('dock').getBoundingClientRect();return r.left>=7&&r.right<=innerWidth&&r.top>=7&&r.bottom<=innerHeight;},{},yes);
 await page.evaluate(root=>document.querySelector(root).shadowRoot.getElementById('dSelect').focus(),yes);
 const beforeKey=await rect();
 await page.keyboard.down('Alt');await page.keyboard.press('ArrowRight');await page.keyboard.up('Alt');
 assert.ok((await rect()).left>=beforeKey.left+20);
 // Dragging can be canceled without touching a remembered position.
 const moved=await rect(), memo=await saved();
 await page.mouse.move(moved.x+10,moved.y+10);await page.mouse.down();await page.mouse.move(moved.x+17,moved.y+80,{steps:3});await page.keyboard.press('Escape');await page.mouse.up();
 assert.deepEqual(await saved(),memo);assert.ok(Math.abs((await rect()).top-moved.top)<2);assert.equal(await hidden(),true);
 await click('[data-menu]');
 await page.evaluate(root=>document.querySelector(root).shadowRoot.getElementById('dockAuto').click(),yes);
 assert.equal(await saved(),null);
 assert.ok((await rect()).top>200);
 assert.deepEqual(errors,[]);
 console.log('PASS pointer drag, click, composer resize, navigation restore, narrow viewport, keyboard, Escape, and reset');
}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

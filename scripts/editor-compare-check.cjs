const assert=require('node:assert/strict'),fs=require('node:fs'),http=require('node:http'),path=require('node:path'),puppeteer=require('puppeteer-core');
const scripts=['locales/en.js','i18n.js','marked.min.js','fast-text.js','dil-render.js','diagram-model.js','diagram-bridge.js','html-export.js','editor-workbench.js'];
const shell='<!doctype html><style>body{margin:0}#chat{height:calc(100vh - 62px);overflow:auto;padding:0 22px;box-sizing:border-box}.turn{padding:28px 0;border-bottom:1px solid #ddd}form{text-align:right;padding:8px 24px}</style><div id="chat">'+Array.from({length:20},(_,i)=>'<article class="turn" data-chatgpt-search-message-ids="m'+i+'">'+('Sample original turn '+i+' with enough words to wrap when both sides are open. ').repeat(10)+'</article>').join('')+'</div><form><textarea id="prompt-textarea"></textarea><button id="send" type="button">Send</button></form><script>window.chrome={runtime:{getURL:n=>location.origin+"/"+n}};</script>'+scripts.map(f=>'<script src="/'+f+'"></script>').join('');
const server=http.createServer((req,res)=>{
 const f=new URL(req.url,'http://localhost').pathname.slice(1);
 if(!f){res.setHeader('Content-Type','text/html;charset=utf-8');res.end(shell);return;}
 if(!/^(?:locales\/)?[\w.-]+$/.test(f)){res.writeHead(404).end();return;}
 try{res.setHeader('Content-Type',f.endsWith('.js')?'text/javascript':f.endsWith('.css')?'text/css':'text/html');res.end(fs.readFileSync(path.resolve(__dirname,'../extension',f)));}catch{res.writeHead(404).end();}
});
const graphSource=process.env.PC_GRAPH_SOURCE?fs.readFileSync(process.env.PC_GRAPH_SOURCE,'utf8'):'flowchart TB\nA["Company"] --> B["Product standard"]\nA --> C["Supply"]\nA --> D["After-sale service"]\nE["External team"] --> F["Content"]\nE --> G["Ads"]\nE --> H["Live sales"]\nB --> E\nC --> I["Orders"]\nD --> J["Activation"]\nF --> I\nG --> I\nH --> I';
(async()=>{
 await new Promise(done=>server.listen(0,'127.0.0.1',done));
 const browser=await puppeteer.launch({pipe:true,headless:'shell',executablePath:process.env.CHROME_PATH,args:['--no-sandbox','--no-proxy-server']});
 try{
  const page=await browser.newPage();await page.setViewport({width:1440,height:900});
  page.on('pageerror',error=>console.error(error.message));
  await page.goto('http://127.0.0.1:'+server.address().port);
  const fixture=await page.evaluate(async source=>{
   const original=await PageCraftDiagram.render(source,'dark');
   const model=PageCraftGraph.parse(source),native=await PageCraftDiagram.hydrate(source,'dark',model);
   const camera=decodeURIComponent(original.slice(original.indexOf(',')+1));
   return {native:!!native,edges:native?.edges.length,bends:native?.edges.some(e=>e.vertices.length>0),relative:native?.edges.some(e=>Math.abs(e.fromAt-.5)>.02),nativeSvg:camera.includes('data-points'),diff:native?.nodes[0].x!==model.nodes[0].x};
  },graphSource);
  assert.deepEqual(fixture,{native:true,edges:12,bends:true,relative:true,nativeSvg:true,diff:true});
  await page.evaluate(()=>{
   const R=ChatExportDilRender,E=ChatExportEditor,H=ChatExportHtml;
   const N=(type,children,props={})=>({type,props,children});
   const tree=N('card',[N('title',['Offline channels']),N('box',[N('text',['Brand awareness']),N('caption',['Share product value']),N('badge',['Reviewed'],{color:'success'}),N('unknown-module',['Editable fallback'])],{background:'#edf5fc'}),N('button',['Native state'])]);
   const dil={code:'DIL.render('+JSON.stringify(tree)+')'};
   const items=Array.from({length:20},(_,i)=>({id:'m'+i,role:'assistant',md:'Edited document m'+i}));
   Object.assign(items[0],{md:'\0CARD:0\0',dil,segments:[{kind:'card',tree}]});
   document.querySelector('#chat').scrollTop=500;
   window.pc=E.mount(E.createDraft({items,url:location.href}),{renderPreview:async d=>(await H.build({items:E.composeHtmlItems(d),editorPreview:true,theme:'dark',form:'single'})).html});
   window.s=()=>document.querySelector('[data-archive-owned="editor-workbench"]').shadowRoot;
  });
  const state=()=>page.evaluate(()=>[pc.mode,s().host.getBoundingClientRect().left,document.body.getBoundingClientRect().right,document.querySelector('#chat').scrollTop,document.querySelector('#send')===document.elementFromPoint(document.querySelector('#send').getBoundingClientRect().x+4,document.querySelector('#send').getBoundingClientRect().y+4)]);
  const split=await state();assert.equal(split[0],'split');assert.ok(Math.abs(split[1]-split[2])<2);assert.equal(split[4],true);
  const via=async action=>page.evaluate(action=>s().querySelector('.mode-group [data-action="mode-'+action+'"]').click(),action);
  await via('full');assert.deepEqual((await state()).slice(0,3),['full',0,1440]);
  await via('closed');const closed=await state();assert.equal(closed[0],'closed');assert.equal(closed[4],true);
  await page.evaluate(()=>s().querySelector('#reopen').click());
  const back=await state();assert.ok(Math.abs(back[3]-split[3])<=2);
  const line=await page.evaluate(()=>s().querySelector('#workspace-divider').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true,cancelable:true})));assert.equal(line,false);
  assert.ok((await state())[1]<split[1]-30);
  await page.setViewport({width:720,height:800});await page.waitForFunction(()=>Math.abs(s().host.getBoundingClientRect().left-document.body.getBoundingClientRect().right)<2);
  await page.setViewport({width:1440,height:900});
  const card=await page.waitForFrame(async f=>!!(await f.$('.dil-editor-text[data-dil-text-path]')),{timeout:15000});
  await card.evaluate(()=>{
   const select=value=>[...document.querySelectorAll('.dil-editor-text')].find(e=>e.textContent===value);
   select('Brand awareness').dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,shiftKey:true}));
   select('Share product value').dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,shiftKey:true}));
   [...document.querySelectorAll('[role=toolbar] button')].find(e=>e.textContent==='Center').click();
  });
  await page.waitForFunction(()=>pc.draft.items[0].dil.visualEdits?.length===2);
  assert.deepEqual(await card.$$eval('[data-pc-layout-type="text"],[data-pc-layout-type="caption"]',els=>els.map(e=>getComputedStyle(e).textAlign)),['center','center']);
  await via('closed');await page.evaluate(()=>s().querySelector('#reopen').click());
  assert.equal(await page.evaluate(()=>pc.draft.items[0].dil.visualEdits.length),2);
  const saved=await page.evaluate(async()=>{
   const h=await ChatExportHtml.build({items:ChatExportEditor.composeHtmlItems(pc.draft),form:'single',theme:'dark'});return h.html;
  });
  const out=await browser.newPage();await out.setContent(saved);
  const f=await out.waitForFrame(async f=>!!await f.$('#root .caption'));
  assert.equal(await f.$eval('#root .caption',e=>getComputedStyle(e).textAlign),'center');
  // Insert and reorder from the same nearby toolbar, then roll back the last edit.
  await card.evaluate(()=>{
   [...document.querySelectorAll('.dil-editor-text')].find(el=>el.textContent==='Share product value').dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,shiftKey:true}));
   const bar=document.querySelector('[role=toolbar]');
   [...bar.querySelectorAll('button')].find(e=>e.textContent==='+').click();
   const field=bar.querySelector('input[type=text]');field.value='Inserted review note';
   field.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
  });
  await page.waitForFunction(()=>pc.draft.items[0].dil.visualEdits.at(-1)?.action==='insert-text');
  await card.waitForFunction(()=>document.querySelector('#root').innerText.includes('Inserted review note'));
  await page.evaluate(()=>s().querySelector('[data-action=undo]').click());
  await page.waitForFunction(()=>pc.draft.items[0].dil.visualEdits.every(o=>o.action!=='insert-text'));
  await page.evaluate(()=>{
   s().querySelector('[data-action="message-select"][data-message-id="m9"]').click();
   s().querySelector('#original').click();
  });
  const positioned=await page.evaluate(()=>{const r=document.querySelector('[data-chatgpt-search-message-ids=m9]').getBoundingClientRect();return (r.top+r.bottom)/2;});
  assert.ok(Math.abs(positioned-(900-62)/2)<4,positioned);
  await page.evaluate(()=>pc.close());assert.equal(await page.evaluate(()=>document.body.getBoundingClientRect().right),1440);
  console.log('PASS: source coordinates and fan-out routes, three workspace modes, composer click target, original scroll/centering, resizable split, persisted multi-block alignment and clean offline HTML export.');
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;server.close();});

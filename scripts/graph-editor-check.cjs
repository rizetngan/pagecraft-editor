const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http'),puppeteer=require('puppeteer-core');
const base=path.resolve(__dirname,'../extension');
const output=process.argv[2], browserPath=process.env.CHROME_PATH;
const start=['```mermaid','flowchart TB','A["首款产品<br/>用户入口"] --> B["渠道一"]','A --> C["渠道二"]','B --> D["持续服务"]','C --> D','```'].join('\n');
const scripts=['locales/en.js','locales/zh_CN.js','i18n.js','marked.min.js','dil-render.js','html-export.js','diagram-model.js','diagram-bridge.js','editor-workbench.js'];
const mime={'.html':'text/html;charset=utf-8','.js':'text/javascript;charset=utf-8','.css':'text/css'};
const shell='<!doctype html><meta charset=utf-8>'+scripts.map(s=>'<script src="/'+s+'"></script>').join('')+'<script>window.chrome={runtime:{getURL:p=>new URL(p,location.href).href}};ChatExportI18n.setLocale("zh_CN");const initial='+JSON.stringify(start)+';const d=ChatExportEditor.createDraft({items:[{id:"demo",role:"assistant",md:initial}]});window.editor=ChatExportEditor.mount(d,{renderPreview:async (draft,id,offset)=>(await ChatExportHtml.build({items:ChatExportEditor.composeHtmlItems(draft),form:"single",theme:draft.theme,editorPreview:true,focusMessageId:id,focusMessageOffset:offset})).html});</script>';
const server=http.createServer((req,res)=>{
 const name=new URL(req.url,'http://localhost').pathname.slice(1);
 if(!name){res.setHeader('Content-Type',mime['.html']);res.end(shell);return;}
 if(!/^(?:locales\/)?[\w.-]+$/.test(name)){res.writeHead(404).end();return;}
 try{const file=path.join(base,name);res.setHeader('Content-Type',mime[path.extname(name)]||'text/plain');res.end(fs.readFileSync(file));}catch{res.writeHead(404).end();}
});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));console.log('Local test server ready');
 let browser;
 try{
  browser=await puppeteer.launch({pipe:true,headless:'shell',executablePath:browserPath,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--no-proxy-server']});
  console.log('Chromium started');const page=await browser.newPage();const errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.log(e.message);});
  page.on('console',m=>{if(m.type()==='error')console.log('Browser:',m.text().slice(0,200));});
  await page.setViewport({width:1280,height:820});await page.goto('http://127.0.0.1:'+server.address().port,{timeout:45000});console.log('PageCraft test page loaded');
  const preview=async()=>{for(let i=0;i<60;i++){const x=page.frames().find(f=>f.parentFrame()&&f.url()==='about:srcdoc');if(x&&await x.$('[data-pc-edit-diagram]'))return x;await new Promise(r=>setTimeout(r,100));}throw Error('Preview diagram button missing: '+JSON.stringify(errors));};
  const open=async ()=>{
   const frame=await preview();await frame.click('[data-pc-edit-diagram]');
   await page.waitForFunction(()=>document.querySelector('[data-archive-owned="editor-workbench"]')?.shadowRoot.querySelector('dialog[open] iframe'));
   const panel=await page.waitForFrame(f=>f.url().endsWith('/diagram-editor.html'));
   await panel.waitForSelector('[data-graph-ready="1"]',{timeout:15000});return panel;
  };
  async function box(elem){
   const local=await elem.evaluate(el=>{const r=el.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height};});
   const frame=await page.evaluate(()=>{const r=document.querySelector('[data-archive-owned="editor-workbench"]').shadowRoot.querySelector('dialog iframe').getBoundingClientRect();return {x:r.x,y:r.y};});
   return {...local,x:local.x+frame.x,y:local.y+frame.y};
  }
  if(!process.env.PC_CARD_ONLY){
  let panel=await open();console.log('Opened X6 editor');
  if(process.env.PC_DEBUG){
    await panel.evaluate(()=>{for(const k of ['click','dblclick','mousedown'])document.addEventListener(k,e=>console.log(k,e.clientX,e.clientY,e.target.outerHTML.slice(0,55)),true);});
    page.on('console',m=>{if(m.type()==='log')console.log(m.text());});
  }
  const count=()=>panel.$$eval('.x6-node',n=>n.length);
  assert.equal(await count(),4);
  const a=await panel.$('.x6-node[data-cell-id="A"]');assert.ok(a);if(process.env.PC_DEBUG){await page.screenshot({path:'/tmp/pc-x6-debug.png'});console.log(await a.evaluate(n=>{const b=n.getBoundingClientRect();return [b.x,b.y,b.width,b.height,document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)?.outerHTML.slice(0,240)]}));}
  const ar=await box(a);if(process.env.PC_DEBUG)console.log('Global click',ar);await page.mouse.click(ar.x+ar.width/2,ar.y+ar.height/2,{clickCount:1});await page.mouse.click(ar.x+ar.width/2,ar.y+ar.height/2,{clickCount:2});await panel.waitForSelector('textarea.node-input',{timeout:4000});await panel.$eval('textarea.node-input',el=>{el.value='新的首款产品';});await page.keyboard.press('Enter');
  await panel.waitForFunction(()=>document.querySelector('.x6-node[data-cell-id="A"]')?.textContent.includes('新的首款产品'),{timeout:6000});console.log('Node label edited');
  // Real drag gesture moves a node and keeps it connected.
  const b=await panel.$('.x6-node[data-cell-id="B"]'), bb=await box(b);
  await page.mouse.move(bb.x+bb.width/2,bb.y+bb.height/2);await page.mouse.down();
  await page.mouse.move(bb.x+bb.width/2-48,bb.y+bb.height/2+17,{steps:8});await page.mouse.up();
  assert.ok(Math.abs((await box(b)).x-bb.x)>12,'node dragged');
  const checkCount=async n=>panel.waitForFunction(n=>document.querySelectorAll('.x6-node').length===n,{timeout:6000},n);
  await panel.click('#add');await checkCount(5);await panel.click('#undo');await checkCount(4);
  await panel.click('#redo');await checkCount(5);
  console.log('Add, undo and redo checked');
  const newNode=await panel.$('.x6-node[data-cell-id^="NPC"]');assert.ok(newNode);
  const ports=await panel.$$eval('.x6-node[data-cell-id="D"] circle',p=>p.map(n=>({outer:n.outerHTML.slice(0,250)})));
  assert.ok(ports.length>=4,JSON.stringify(ports));
  const from=await panel.$('.x6-node[data-cell-id="D"] circle[port="bottom"]')||await panel.$('.x6-node[data-cell-id="D"] [port="bottom"] circle');
  const to=await panel.$('.x6-node[data-cell-id^="NPC"] circle[port="left"]')||await panel.$('.x6-node[data-cell-id^="NPC"] [port="left"] circle');
  assert.ok(from&&to,'ports usable');
  const f=await box(from), t=await box(to);
  await page.mouse.move(f.x+f.width/2,f.y+f.height/2);await page.mouse.down();await page.mouse.move(t.x+t.width/2,t.y+t.height/2,{steps:14});await page.mouse.up();
  await panel.waitForFunction(()=>document.querySelectorAll('.x6-edge').length===5,{timeout:5000});console.log('New line connected');
  if(output)await page.screenshot({path:output});
  await panel.click('#save');
  await page.waitForFunction(()=>editor.draft.blocksByMessage.demo[0].diagram?.nodes.length===5,{timeout:6000});
  const edited=await page.evaluate(()=>editor.draft.blocksByMessage.demo[0]);
  assert.equal(edited.diagram.nodes.length,5);assert.equal(edited.diagram.edges.length,5);
  assert.ok(edited.diagram.nodes.some(v=>v.label==='新的首款产品'));assert.equal(edited.diagramOriginalRaw,start);
  await (await preview()).waitForFunction(()=>decodeURIComponent(document.querySelector('.pc-diagram img').src).includes('新的首款产品'));
  const exported=await page.evaluate(async()=>{
   const h=await ChatExportHtml.build({items:ChatExportEditor.composeHtmlItems(editor.draft),form:'single',theme:'dark'});
   const doc=new DOMParser().parseFromString(h.html,'text/html');
   return decodeURIComponent(doc.querySelector('.pc-diagram img').src);
  });assert.match(exported,/新的首款产品/);assert.match(exported,/#102b46/);
  panel=await open();assert.equal(await count(),5);await panel.click('#cancel');
  panel=await open();
  await panel.select('#layout-preset','horizontal');await panel.click('#arrange');
  await panel.waitForFunction(()=>document.querySelector('#status').textContent.includes('排版预览'),{timeout:12000});
  await panel.click('#save');
  await page.waitForFunction(()=>editor.draft.blocksByMessage.demo[0].diagram?.dir==='LR');
  const organized=await page.evaluate(()=>editor.draft.blocksByMessage.demo[0].diagram);
  assert.deepEqual(organized.edges.map(e=>[e.source,e.target,e.label,e.direction]),edited.diagram.edges.map(e=>[e.source,e.target,e.label,e.direction]));
  assert.ok(organized.edges.some(e=>typeof e.fromAt==='number'),'ELK route ports stay on the diagram');
  panel=await open();await panel.click('#reset');await panel.click('#save');
  await page.waitForFunction(()=>!editor.draft.blocksByMessage.demo[0].diagram);
  assert.equal(await page.evaluate(()=>editor.draft.blocksByMessage.demo[0].raw),start);
  await (await preview()).waitForFunction(()=>decodeURIComponent(document.querySelector('.pc-diagram img').src).includes('data-points'));
  console.log('PASS: preview ELK arrangement, preserve relation semantics, restore the native source');
  console.log('PASS: real Chromium PageCraft preview entry, canvas editing, drag, connect, undo/redo, save/reopen and dark export');
  }
  const fixtures=[
   `flowchart TB\nA["首批用户"]\nA --> B["首单成本 -12 元"]\nA --> C["20% 转化"]\nC --> D["平均 6 个月"]\nD --> E["累计收入"]\nB --> F["累计净贡献"]\nE --> F`,
   `flowchart TB\nA["完成任务"] --> B["识别掌握程度"]\nB --> C{"当前状态"}\nC -->|"有缺口"| D["拆解训练"]\nC -->|"熟练"| E["减少重复"]\nC -->|"不稳固"| F["定期复查"]\nC -->|"有提升"| G["升级难度"]\nD --> H["继续学习"]\nE --> H\nF --> H\nG --> H\nH --> B`,
  ];
  await page.evaluate(fixtures=>{
   editor.close();
   const arrow=name=>({type:'icon',props:{name},children:[]});
   const txt=value=>({type:'text',props:{},children:[value]});
   const tree={type:'card',props:{},children:[
    {type:'row',props:{},children:[txt('选择商品'),arrow('arrow-right'),txt('完成支付')]},
    {type:'col',props:{},children:[txt('起点'),arrow('arrow-down'),txt('第二步')]},
    {type:'row',props:{},children:[arrow('ArrowDown')]},
    {type:'code-block',props:{value:fixtures[0]},children:[]},
    {type:'__chatgptClientDefinedWidget',props:{invocationId:'cycle'},children:[]},
    {type:'code-block',props:{language:'javascript',value:'console.log("ordinary code")'},children:[]}
   ]};
   const code='DIL.render('+JSON.stringify(tree)+')';
   const contentReferences=[{category:'code_block',data:{language:'mermaid',content:fixtures[1]}}];
   const dil={code,constants:{},clientDefinedWidgets:{cycle:{refIndex:0}},contentReferences};
   const evaluated=ChatExportDilRender.evaluate(dil,(code,scope)=>Function(...Object.keys(scope),code)(...Object.values(scope)));
   const d=ChatExportEditor.createDraft({items:[{id:'arrow',role:'assistant',md:String.fromCharCode(0)+'CARD:0'+String.fromCharCode(0),
    dil,contentReferences,segments:[{kind:'card',tree:evaluated}]}]});
   window.editor=ChatExportEditor.mount(d,{renderPreview:async draft=>(await ChatExportHtml.build({items:ChatExportEditor.composeHtmlItems(draft),editorPreview:true,theme:draft.theme,form:'single'})).html});
  },fixtures);
  let cardFrame;
  for(let i=0;i<140&&!cardFrame;i++){
   for(const f of page.frames())if(f.url()==='about:srcdoc'&&await f.$('#root .dil-diagram img')){cardFrame=f;break;}
   if(!cardFrame)await new Promise(r=>setTimeout(r,100));
  }
  assert.ok(cardFrame,'Mermaid appears in live DIL card');
  try{await cardFrame.waitForFunction(()=>[...document.querySelectorAll('.dil-diagram img')].filter(i=>i.naturalWidth>0).length===2,{timeout:5000});}
  catch(err){console.log(await cardFrame.evaluate(()=>[...document.querySelectorAll('figure,pre')].map(i=>[i.className,i.textContent.slice(0,160),i.querySelector('img')?.naturalWidth])));console.log(await page.evaluate(async source=>({fallback:(await PageCraftDiagram.render(source,'light'))?.slice(0,100),refs:editor.draft.items[0].contentReferences??null,arrows:ChatExportDilRender.cardDiagramSources(editor.draft.items[0].segments[0].tree).length}),fixtures[1]));throw err;}
  const graphButtons=await cardFrame.$$('[data-dil-graph-path]');assert.equal(graphButtons.length,2);
  await graphButtons[1].click();
  const nested=await page.waitForFrame(f=>f.url().endsWith('/diagram-editor.html'));
  await nested.waitForSelector('[data-graph-ready="1"]',{timeout:15000});
  await nested.click('#add');await nested.waitForFunction(()=>document.querySelectorAll('.x6-node').length===9);
  await nested.click('#save');
  await page.waitForFunction(()=>editor.draft.items[0].dil.visualEdits?.find(op=>op.type==='set-card-diagram')?.diagram?.nodes?.length===9,{timeout:12000});
  let fresh=null;
  for(let i=0;i<130&&!fresh;i++){
   for(const f of page.frames())if(f!==cardFrame&&f.url()==='about:srcdoc'&&await f.$('#root .dil-diagram img')){fresh=f;break;}
   if(!fresh)await new Promise(r=>setTimeout(r,100));
  }
  assert.ok(fresh,'preview rebuilt after card graph edit');
  cardFrame=fresh;
  await cardFrame.waitForFunction(()=>[...document.querySelectorAll('.dil-diagram img')].filter(i=>i.naturalWidth>0).length===2);
  assert.match(await cardFrame.$$eval('.dil-diagram pre code',codes=>codes[1].textContent),/NPC/);
  assert.doesNotMatch(await cardFrame.$$eval('.dil-diagram pre code',codes=>codes[0].textContent),/NPC/);
  console.log('PASS: card flowchart opens X6, persists edited graph, preserves adjacent graph');
  const diagrams=await cardFrame.$$eval('.dil-diagram img',imgs=>imgs.map(i=>decodeURIComponent(i.src)));
  assert.match(diagrams[0],/累计净贡献/);assert.match(diagrams[1],/拆解训练/);
  assert.equal((diagrams[1].match(/marker-end="url/g)||[]).length>=11,true,'cycle has its original branches and feedback line');
  assert.equal(await cardFrame.$eval('pre:not(details pre)',v=>v.innerText),'console.log("ordinary code")');
  const standalone='.pc-arrow .dil-arrow-edit', inline='.row .dil-arrow-edit';
  const selector=await cardFrame.$$eval(standalone,n=>n.map(e=>e.textContent.trim()));
  assert.equal(selector.filter(x=>x==='↓').length,2);
  const aligned=await cardFrame.$eval(standalone,e=>getComputedStyle(e.parentElement).textAlign);
  assert.equal(aligned,'center');
  await cardFrame.click(standalone);await page.keyboard.sendCharacter('⌄');
  await page.waitForFunction(()=>editor.draft.items[0].dil.visualEdits?.some(x=>x.type==='set-arrow-text'&&x.value==='⌄'),{timeout:6500});
  await cardFrame.click(inline);await page.keyboard.press('Backspace');await cardFrame.click('figure.dil-diagram summary');
  await page.waitForFunction(()=>editor.draft.items[0].dil.visualEdits?.some(x=>x.type==='set-arrow-text'&&x.value===''),{timeout:6500});
  await cardFrame.click('.pc-arrow summary');
  await cardFrame.select('[data-pc-arrow]','right');
  await page.waitForFunction(()=>editor.draft.items[0].dil.visualEdits?.at(-1)?.align==='right',{timeout:5000});
  const result=await page.evaluate(async()=>{
   const h=await ChatExportHtml.build({items:ChatExportEditor.composeHtmlItems(editor.draft),form:'single',theme:'dark'});
   const doc=new DOMParser().parseFromString(h.html,'text/html');
   const client=ChatExportDilRender.sandboxClient(document,new URL('/sandbox.html',location.href).href);
   const item=editor.draft.items[0], raster=await client.snapshot({...item.dil,contentReferences:item.contentReferences});
   client.close();
   let colored=0;
   if(raster.segments[0].png){
    const bmp=await createImageBitmap(new Blob([raster.segments[0].png],{type:'image/png'}));
    const canvas=new OffscreenCanvas(bmp.width,bmp.height), ctx=canvas.getContext('2d');ctx.drawImage(bmp,0,0);
    const rgba=ctx.getImageData(0,0,bmp.width,bmp.height).data;
    for(let i=0;i<rgba.length;i+=4)if(rgba[i]===239&&rgba[i+1]===245&&rgba[i+2]===252)colored++;
   }
   return {colored,images:[...doc.querySelectorAll('.dil-diagram img')].map(i=>decodeURIComponent(i.src)),raster:raster.segments[0].png?.byteLength,tree:raster.segments[0].tree,
    rasterError:raster.segments[0].error,arrows:doc.querySelectorAll('[data-dil-arrow-text]').length};
  });
  assert.equal(result.images.length,2);assert.match(result.images[0],/#0c2d4d/);assert.match(result.images[1],/#102b46/);
  assert.equal(result.arrows,0);assert.ok(result.raster>2000,result.rasterError);assert.ok(result.colored>2000,'the raster actually contains the diagram node fills');
  assert.ok(JSON.stringify(result.tree).includes('⌄'),'the print/ZIP tree also sees the arrow edit');
  console.log('PASS: DIL code widget and unlabeled flowchart, feedback line, ordinary code, direct arrow typing/deletion, centered at rest, HTML themes, print/ZIP raster');
 }finally{await browser?.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

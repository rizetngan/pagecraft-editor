const assert=require('node:assert/strict'),fs=require('node:fs'),http=require('node:http'),path=require('node:path'),puppeteer=require('puppeteer-core');
const scripts=['locales/en.js','i18n.js','marked.min.js','fast-text.js','dil-render.js','diagram-model.js','diagram-bridge.js','html-export.js','editor-workbench.js','pdf-export.js'];
const shell='<!doctype html><style>body{margin:0}#chat{height:calc(100vh - 62px);overflow:auto;padding:0 22px;box-sizing:border-box}.turn{padding:28px 0;border-bottom:1px solid #ddd}form{text-align:right;padding:8px 24px}</style><div id="chat">'+Array.from({length:20},(_,i)=>'<article class="turn" data-chatgpt-search-message-ids="m'+i+'">'+('Sample original turn '+i+' with enough words to wrap when both sides are open. ').repeat(10)+'</article>').join('')+'</div><form><textarea id="prompt-textarea"></textarea><button id="send" type="button">Send</button></form><script>window.chrome={runtime:{getURL:n=>location.origin+"/"+n}};</script>'+scripts.map(f=>'<script src="/'+f+'"></script>').join('');
const server=http.createServer((req,res)=>{
 const f=new URL(req.url,'http://localhost').pathname.slice(1);
 if(!f){res.setHeader('Content-Type','text/html;charset=utf-8');res.end(shell);return;}
 if(!/^(?:locales\/)?[\w.-]+$/.test(f)){res.writeHead(404).end();return;}
 try{res.setHeader('Content-Type',f.endsWith('.js')?'text/javascript':f.endsWith('.css')?'text/css':'text/html');res.end(fs.readFileSync(path.resolve(__dirname,'../extension',f)));}catch{res.writeHead(404).end();}
});
(async()=>{
 await new Promise(done=>server.listen(0,'127.0.0.1',done));
 const browser=await puppeteer.launch({pipe:true,headless:'shell',executablePath:process.env.CHROME_PATH,args:['--no-sandbox','--no-proxy-server']});
 try{
  const p=await browser.newPage();await p.setViewport({width:1600,height:1000});
  p.on('pageerror',e=>console.error(e));
  await p.goto('http://127.0.0.1:'+server.address().port);
  const result=await p.evaluate(async()=>{
   const D=PageCraftDiagram,E=ChatExportEditor,H=ChatExportHtml;
   const source='flowchart RL\nsubgraph Cluster\nA[Start] --> B{Decision}\nend\nB -->|Yes| C[Done]\nB --> D[Retry]\nD --> A';
   const raw='\x60\x60\x60mermaid\n'+source+'\n\x60\x60\x60';
   const turn={id:'m0',role:'assistant',md:raw+'\n\n'+raw};
   const rendered=await D.vectorFor(source,'light',null);
   const drawable=D.editableSvg(rendered.image,document),other=D.editableSvg(rendered.image,document);
   const exact=D.connectedNodes(drawable,rendered.topology);
   const unsafe='data:image/svg+xml;charset=utf-8,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg"><g onload="alert(1)"/></svg>');
   const a=document.querySelector('#chat').firstElementChild;a.dataset.messageId=turn.id;
   const snapshot=drawable.cloneNode(true);snapshot.setAttribute('data-mermaid-source',source);a.append(snapshot);
   const duplicateRejected=!D.captureNative(document,[turn]).has(turn.id);
   snapshot.remove();
   window.pc=E.mount(E.createDraft({items:[turn],url:location.href}),{renderPreview:async d=>(await H.build({items:E.composeHtmlItems(d),editorPreview:true,theme:'light',form:'single'})).html});
   window.ws=()=>document.querySelector('[data-archive-owned="editor-workbench"]').shadowRoot;
   return {connected:exact.size,isolated:drawable.id!==other.id,denied:!D.editableSvg(unsafe,document),duplicateRejected};
  });
  assert.deepEqual(result,{connected:4,isolated:true,denied:true,duplicateRejected:true});
  const preview=await p.waitForFrame(async f=>{try{return !!await f.$('[data-pc-edit-vector]')}catch{return false}},{timeout:20000});
  await preview.$$eval('[data-pc-edit-vector]',buttons=>buttons[1].click());
  await p.waitForFunction(()=>ws().querySelector('dialog svg .node'));
  if(process.env.PC_VECTOR_SHOT)await p.screenshot({path:process.env.PC_VECTOR_SHOT});
  const state=()=>p.evaluate(()=>Object.fromEntries([...ws().querySelectorAll('dialog svg path.flowchart-link')].map(el=>[el.getAttribute('data-id'),el.getAttribute('d')])));
  const before=await state();
  const where=await p.evaluate(()=>{
    const node=[...ws().querySelectorAll('dialog svg g.node')].find(x=>x.textContent.trim()==='Start');
    const r=node.querySelector('rect').getBoundingClientRect();return [r.x+8,r.y+r.height/2];
  });
  await p.keyboard.down('Alt');
  await p.mouse.move(...where);await p.mouse.down();await p.mouse.move(where[0]+24,where[1]+11,{steps:6});await p.mouse.up();
  await p.keyboard.up('Alt');
  assert.deepEqual(Object.keys(before),['L_A_B_0','L_B_C_0','L_B_D_0','L_D_A_0']);
  const after=await state();assert.deepEqual(Object.keys(before).filter(k=>before[k]!==after[k]),['L_A_B_0','L_D_A_0']);
  await p.evaluate(()=>[...ws().querySelectorAll('dialog button')].find(b=>b.textContent==='Undo').click());
  assert.deepEqual(await state(),before);
  await p.evaluate(()=>{
    const label=[...ws().querySelectorAll('dialog svg tspan')].find(x=>x.textContent==='Retry'&&!x.children.length);
    label.dispatchEvent(new MouseEvent('pointerdown',{bubbles:true,button:0}));
    const field=ws().querySelector('dialog label input');field.value='Try again';
    [...ws().querySelectorAll('dialog button')].find(b=>b.textContent==='Apply properties').click();
    [...ws().querySelectorAll('dialog button')].find(b=>b.textContent==='Add node').click();
  });
  await p.waitForFunction(()=>ws().querySelectorAll('dialog svg g.node').length===5);
  await p.evaluate(()=>{
    const btn=label=>[...ws().querySelectorAll('dialog button')].find(b=>b.textContent===label);
    btn('Connect from this node').click();
    const target=[...ws().querySelectorAll('dialog svg g.node')].find(x=>x.textContent.trim()==='Done');
    target.querySelector('.label-container').dispatchEvent(new MouseEvent('pointerdown',{bubbles:true,button:0}));
  });
  const expanded=await state();
  for(const [id,d] of Object.entries(before))assert.equal(expanded[id],d,'must not redraw an existing edge');
  assert.equal(Object.keys(expanded).length,5);
  await p.evaluate(()=>{
    [...ws().querySelectorAll('dialog button')].find(b=>b.textContent==='Apply').click();
  });
  await p.waitForFunction(()=>pc.draft.blocksByMessage.m0[1].vector);
  const exported=await p.evaluate(async()=>{
    const E=ChatExportEditor,H=ChatExportHtml,D=PageCraftDiagram,[item]=E.composeHtmlItems(pc.draft),one=item.editorBlocks[0],two=item.editorBlocks[1];
    const htmlInput={...item,md:D.markFence(one.raw,'pc-first-0001')+'\n\n'+D.markFence(two.raw,'pc-second-0002')};
    one.transportKey='pc-first-0001';two.transportKey='pc-second-0002';
    const html=await H.build({form:'single',items:[htmlInput],theme:'light'});
    const htmlDoc=new DOMParser().parseFromString(html.html,'text/html');
    const shows=img=>decodeURIComponent(img.src).includes('Try again');
    await ChatExportPdf.render({md:'# Test\n\n## ChatGPT\n\n'+htmlInput.md,diagrams:[two,one]},document);
    const pdf=[...document.querySelectorAll('#pdf-doc img')].map(shows);
    const shared=one.raw===two.raw&&!one.vector&&!!two.vector;
    return {shared,html:[...htmlDoc.querySelectorAll('img.pc-diagram-image')].map(shows),pdf};
  });
  assert.deepEqual(exported,{shared:true,html:[false,true],pdf:[false,true]});
  await p.waitForFunction(async()=> (await ChatExportEditor.latestDraft(location.href))?.blocksByMessage.m0?.[1]?.vector);
  const reopened=await p.evaluate(async()=>{
    const saved=await ChatExportEditor.latestDraft(location.href);
    const v=saved.blocksByMessage.m0[1].vector,D=PageCraftDiagram,svg=D.editableSvg(v.image,document);
    const clean=decodeURIComponent(v.image);
    return {label:clean.includes('Try again'),noFocusMarkup:!clean.includes('data-pcv-selected'),paths:D.connectedNodes(svg,v.topology).size};
  });
  assert.deepEqual(reopened,{label:true,noFocusMarkup:true,paths:5});
  console.log('PASS: reverse/group/feedback/branch structure, instance isolation and ambiguous native fallback, connected drag only updates its paths, undo, vector label edit plus add/connect and exact HTML/PDF output even with duplicate fences.');
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

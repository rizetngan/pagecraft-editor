const fs=require('fs'),http=require('http'),path=require('path'),assert=require('node:assert/strict');
const cwd=path.join(__dirname,'..'), puppeteer=require('puppeteer-core');
const files=['locales/en.js','i18n.js','marked.min.js','fast-text.js','dil-render.js','diagram-model.js','diagram-bridge.js','html-export.js','editor-workbench.js'];
const shell='<!doctype html><div id=original style="height:90vh;overflow:auto"><div style="height:1600px">Original chat</div></div><script>window.chrome={runtime:{getURL:n=>location.origin+"/"+n}}</script>'+files.map(n=>'<script src="/'+n+'"></script>').join('');
const server=http.createServer((req,res)=>{const f=new URL(req.url,'http://localhost').pathname.slice(1);if(!f)return res.end(shell);
 if(!/^(?:locales\/)?[\w.-]+$/.test(f))return res.writeHead(404).end();try{res.setHeader('Content-Type',f.endsWith('.js')?'text/javascript':'text/html');res.end(fs.readFileSync(path.join(cwd,'extension',f)));}catch{res.writeHead(404).end()}});
const sleep=n=>new Promise(r=>setTimeout(r,n));
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const b=await puppeteer.launch({pipe:true,headless:'shell',executablePath:process.env.CHROME_PATH,args:['--no-sandbox']});
try{
const run=async action=>{
const p=await b.newPage();p.setDefaultTimeout(6000);await p.setViewport({width:1750,height:880});await p.goto('http://127.0.0.1:'+server.address().port);
await p.evaluate(()=>{
 const E=ChatExportEditor,H=ChatExportHtml;const node={type:'card',props:{},children:[{type:'text',props:{},children:['Inline card text']}]};
 const paragraphs=Array.from({length:45},(_,i)=>'Block '+i+' · '+('Some original paragraphs for a lengthy example. ').repeat(10));
 paragraphs.splice(21,0,'\u0000CARD:0\u0000');
 const items=[{id:'q',role:'user',md:'A question'},{id:'a',role:'assistant',md:paragraphs.join('\n\n'),segments:[{kind:'card',tree:node}],dil:{code:'DIL.render('+JSON.stringify(node)+')'}},{id:'z',role:'assistant',md:'Another reply.'}];
 window.pc=E.mount(E.createDraft({items,url:location.href}),{renderPreview:async d=>(await H.build({form:'single',editorPreview:true,theme:d.theme,items:E.composeHtmlItems(d)})).html});
 window.sh=()=>document.querySelector('[data-archive-owned="editor-workbench"]').shadowRoot;
 window.ready=0;addEventListener('message',e=>{if(e.data?.type==='chat-export:preview-ready')window.ready++});
 window.act=(label,block)=>[...sh().querySelectorAll('[data-action="'+label+'"]')].find(e=>!block||e.dataset.blockId===block).click();
});
const frame=async()=>{for(let i=0;i<100;i++){for(const f of p.frames())try{if(await f.$('.editor-prose'))return f;}catch{} await sleep(50);}throw Error('not ready');};
let f=await frame();let ids=await p.evaluate(()=>({block:pc.draft.blocksByMessage.a[20].id,near:pc.draft.blocksByMessage.a[19].id,card:pc.draft.blocksByMessage.a.find(x=>x.kind==='card').id}));
const locate=async (id,offset)=>{await f.evaluate((a,y)=>{const e=document.querySelector('[data-editor-block-id="'+a+'"]');window.scrollTo(0,window.scrollY+e.getBoundingClientRect().top-y)},id,offset);await sleep(270);};
await locate(ids.block,-100);
if(action!=='toggle'&&action!=='width'&&action!=='theme'&&action!=='card-delete'){
 await p.evaluate(()=>act('toggle-editor'));
 await sleep(300);f=await frame();await locate(ids.block,-100);
}
const stat=async()=>{f=await frame();const v=await f.evaluate(id=>({y:Math.round(window.scrollY),anchor:Math.round(document.querySelector('[data-editor-block-id="'+id+'"]').getBoundingClientRect().top)}),ids.block);
return {...v,...await p.evaluate(()=>({ready,edit:sh().getElementById('blocks').scrollTop,orig:document.querySelector('#original').scrollTop}))};};
const before=await stat();
switch(action){
case 'theme':await p.evaluate(()=>act('theme-dark'));break;
case 'text-delete':await p.evaluate(id=>act('block-delete',id),ids.near);break;
case 'text-move':await p.evaluate(id=>act('block-up',id),ids.near);break;
case 'text-insert':await p.evaluate(()=>act('add-text'));break;
case 'card-delete':await f.evaluate(id=>document.querySelector('[data-editor-block-id="'+id+'"] [data-editor-remove-ui]').click(),ids.card);break;
case 'toggle':await p.evaluate(()=>act('toggle-editor'));break;
case 'width':await p.evaluate(()=>sh().getElementById('workspace-divider').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true,cancelable:true})));break;
case 'history':case 'side-typing':await p.evaluate(id=>{const e=sh().querySelector('textarea[data-block-id="'+id+'"]');e.value+=' X';e.dispatchEvent(new Event('input',{bubbles:true}));},ids.block);break;
}
const expect=async step=>{
  const after=await stat();
  assert.ok(Math.abs(after.anchor-before.anchor)<=2,action+'/'+step+': '+JSON.stringify({before,after}));
  assert.equal(after.orig,before.orig);
  if(['theme','card-delete','width','toggle'].includes(action))assert.equal(after.ready,before.ready);
  if(['text-delete','text-move','history','side-typing'].includes(action))assert.ok(after.edit>0,action+' editor should remain in the middle');
};
await sleep(1450);await expect('apply');
if(action==='theme'){
  await p.evaluate(()=>act('undo'));await sleep(600);await expect('theme undo');
  assert.equal(await p.evaluate(()=>pc.draft.theme),'light');
  await p.evaluate(()=>act('redo'));await sleep(600);await expect('theme redo');
  assert.equal(await p.evaluate(()=>pc.draft.theme),'dark');
}
if(action==='history'){
  await p.evaluate(()=>act('undo'));await sleep(850);await expect('undo');
  assert.ok(await p.evaluate(()=>!pc.draft.blocksByMessage.a[20].raw.endsWith(' X')));
  await p.evaluate(()=>act('redo'));await sleep(850);await expect('redo');
  assert.ok(await p.evaluate(()=>pc.draft.blocksByMessage.a[20].raw.endsWith(' X')));
}
console.log('PASS: '+action);await p.close();
};
for(const a of ['theme','text-delete','text-move','text-insert','card-delete','toggle','width','side-typing','history'])await run(a);
}finally{await b.close();server.close()}})().catch(e=>{console.error(e);process.exitCode=1;});

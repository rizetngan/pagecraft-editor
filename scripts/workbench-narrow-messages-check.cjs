const assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path'), http=require('node:http'), puppeteer=require('puppeteer-core');
const dir=path.resolve(__dirname,'../extension');
const scripts=['locales/en.js','i18n.js','marked.min.js','dil-render.js','diagram-model.js','diagram-bridge.js','html-export.js','editor-workbench.js'];
// Recreate the observed native app-frame width, scroll container and composer
// layout using synthetic content. No account or source conversation is touched.
const html=`<!doctype html><meta charset="utf-8"><style>
*{box-sizing:border-box}html,body{margin:0;height:100%;font:16px system-ui}#root{--codex-window-zoom:1}
[data-app-shell-frame]{display:flex;flex-direction:column;background:#f8f8f8}
[data-app-shell-workspace]{flex:1;display:flex;min-height:0;min-width:0}
[data-app-shell-left-panel-appearance]{width:270px;background:#eee;flex:none;padding:15px}
[data-app-shell-main-surface]{flex:1;min-width:0;display:flex;flex-direction:column}
header{padding:14px}.thread-scroll-container{min-height:0;flex:1;overflow:auto;position:relative}
article{padding:36px 18px;max-width:768px;margin:auto;border-bottom:1px solid #ddd}
.card{background:white;border:1px solid #ccc;border-radius:14px;padding:20px}
[data-thread-scroll-footer]{position:relative;padding:10px 14px;flex:none}
form{max-width:768px;border:1px solid #ccc;border-radius:20px;margin:0 auto;background:#fff;display:flex;gap:6px;padding:6px}
textarea{flex:1;min-width:0;resize:none;border:0;font:inherit}
@media(max-width:1000px){[data-app-shell-left-panel-appearance]{display:none}}
</style><div id="root"><div data-app-shell-frame data-app-shell-sidebar-open="true" style="width:calc(100vw / var(--codex-window-zoom) - var(--debug-panel-width, 0px));height:calc(100svh / var(--codex-window-zoom));zoom:var(--codex-window-zoom)"><div data-app-shell-workspace><aside data-app-shell-left-panel-appearance>ChatGPT<br>Chat history</aside><main data-app-shell-main-surface><header>Example conversation</header><div class="thread-scroll-container" role="region" aria-label="Conversation">${Array.from({length:16},(_,i)=>'<article data-chatgpt-search-message-ids="m'+i+'"><div class="card"><b>Original message '+i+'</b><p>'+('A synthetic reply with enough words to wrap. ').repeat(9)+'</p></div></article>').join('')}</div><div data-thread-scroll-footer><form><textarea class="ProseMirror" aria-label="Ask ChatGPT" placeholder="Ask ChatGPT"></textarea><button id="send" type="button">Send</button></form></div></main></div></div></div>`+
  scripts.map(f=>'<script src="/'+f+'"></script>').join('');
const server=http.createServer((req,res)=>{
  const f=new URL(req.url,'http://localhost').pathname.slice(1);
  if(!f){res.setHeader('content-type','text/html; charset=utf-8');res.end(html);return;}
  if(!/^(?:locales\/)?[\w.-]+$/.test(f)){res.writeHead(404).end();return;}
  try{res.setHeader('content-type',f.endsWith('.js')?'text/javascript':'text/html');res.end(fs.readFileSync(path.join(dir,f)));}
  catch{res.writeHead(404).end();}
});

(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await puppeteer.launch({pipe:true,headless:'shell',executablePath:process.env.CHROME_PATH,args:['--no-sandbox']});
 try{
  const p=await browser.newPage();await p.setViewport({width:960,height:740});await p.goto('http://127.0.0.1:'+server.address().port);
  await p.evaluate(()=>{
   const E=ChatExportEditor,H=ChatExportHtml;
   const items=Array.from({length:16},(_,i)=>({id:'m'+i,role:i%2?'assistant':'user',md:'## Message '+i+'\n\nAn existing editable message with one additional paragraph.'}));
   const draft=E.createDraft({url:location.href,title:'Editor: Pick a message',items});
   window.editor=E.mount(draft,{renderPreview:async d=>(await H.build({editorPreview:true,form:'single',items:E.composeHtmlItems(d)})).html});
   window.sh=document.querySelector('[data-archive-owned="editor-workbench"]').shadowRoot;
  });
  const get=()=>p.evaluate(()=>{
   const visible=s=>sh.querySelector(s).getClientRects().length>0;
   return {width:Math.round(sh.host.getBoundingClientRect().width),rail:visible('#message-rail'),toggle:visible('#compact-message-toggle'),editor:visible('.editor'),open:sh.querySelector('#compact-message-toggle').getAttribute('aria-expanded'),focus:sh.activeElement?.id||sh.activeElement?.dataset?.messageId||'',active:sh.querySelector('.msg-main[aria-current=true]')?.dataset.messageId,mode:editor.mode};
  });
  await p.click('pierce/#toggle-editor');let r=await get();assert.equal(r.mode,'split');assert.ok(r.width>=460&&r.width<=510,JSON.stringify(r));assert.equal(r.editor,true);assert.equal(r.toggle,true);assert.equal(r.rail,false);
  await p.evaluate(()=>{const text=sh.querySelector('#blocks textarea');text.value='Edited original draft text';text.dispatchEvent(new Event('input',{bubbles:true,composed:true}));});
  await p.click('pierce/#compact-message-toggle');r=await get();assert.equal(r.rail,true);assert.equal(r.open,'true');assert.equal(r.focus,'m0');assert.equal(r.active,'m0');
  await p.evaluate(()=>{sh.querySelector('#messages').scrollTop=300;});await new Promise(r=>setTimeout(r,250));assert.equal((await get()).active,'m0','chooser scrolling does not switch edit target');
  await p.keyboard.press('Escape');r=await get();assert.equal(r.open,'false');assert.equal(r.focus,'compact-message-toggle');assert.equal(r.editor,true);
  await p.keyboard.press('Enter');assert.equal((await get()).open,'true');
  if(process.env.PC_SPLIT_SHOT){await p.waitForFunction(()=>sh.querySelector('#preview-status').textContent==='');const e=await p.$('[data-archive-owned="editor-workbench"]');await e.screenshot({path:process.env.PC_SPLIT_SHOT});}
  await p.click('pierce/.msg-main[data-message-id=m2]');r=await get();assert.equal(r.active,'m2');assert.equal(r.open,'false');assert.equal(r.editor,true);assert.equal(r.focus,'compact-message-toggle');
  assert.ok(await p.evaluate(()=>editor.draft.blocksByMessage.m0.some(b=>b.raw==='Edited original draft text')),'switch preserves prior draft edit');
  await p.click('pierce/#compact-message-toggle');await p.click('pierce/#toggle-editor');r=await get();assert.equal(r.rail,true);assert.equal(r.toggle,false);assert.equal(r.editor,false);assert.equal(r.open,'false');
  await p.click('pierce/#toggle-editor');await p.click('pierce/#compact-message-toggle');
  await p.setViewport({width:1440,height:850});await p.waitForFunction(()=>!sh.querySelector('#compact-message-toggle').getClientRects().length);
  r=await get();assert.equal(r.rail,true);assert.equal(r.toggle,false);assert.equal(r.open,'false');assert.equal(r.editor,true);assert.equal(r.active,'m2');assert.equal(r.mode,'split');
  await p.click('pierce/[data-action=mode-full]');r=await get();assert.equal(r.mode,'full');assert.equal(r.editor,true);assert.equal(r.rail,true);assert.equal(r.toggle,false);
  console.log('PASS: 960x740 (workbench '+490+'px), keyboard open and Escape, scroll without switching, select without leaving edit, draft retained, wide/full rail reflow');
 }finally{await browser.close();server.close();}
})().catch(err=>{console.error(err);server.close();process.exitCode=1;});

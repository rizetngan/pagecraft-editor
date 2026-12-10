const assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path'), http=require('node:http'), puppeteer=require('puppeteer-core');
const dir=path.join(__dirname,'../extension');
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
@media(max-width:768px){[data-app-shell-left-panel-appearance]{display:none}}
</style><div id="root"><div data-app-shell-frame data-app-shell-sidebar-open="true" style="width:calc(100vw / var(--codex-window-zoom) - var(--debug-panel-width, 0px));height:calc(100svh / var(--codex-window-zoom));zoom:var(--codex-window-zoom)"><div data-app-shell-workspace><aside data-app-shell-left-panel-appearance>ChatGPT<br>Chat history</aside><main data-app-shell-main-surface><header>Example conversation</header><div class="thread-scroll-container" role="region" aria-label="Conversation">${Array.from({length:16},(_,i)=>'<article data-chatgpt-search-message-ids="m'+i+'"><div class="card"><b>Original message '+i+'</b><p>'+('A synthetic reply with enough words to wrap. ').repeat(9)+'</p></div></article>').join('')}</div><div data-thread-scroll-footer><form><textarea class="ProseMirror" aria-label="Ask ChatGPT" placeholder="Ask ChatGPT"></textarea><button id="send" type="button">Send</button></form></div></main></div></div></div>`+
  scripts.map(f=>'<script src="/'+f+'"></script>').join('');
const server=http.createServer((req,res)=>{
  const f=new URL(req.url,'http://localhost').pathname.slice(1);
  if(!f){res.setHeader('content-type','text/html; charset=utf-8');res.end(html);return;}
  if(!/^(?:locales\/)?[\w.-]+$/.test(f)){res.writeHead(404).end();return;}
  try{res.setHeader('content-type',f.endsWith('.js')?'text/javascript':'text/html');res.end(fs.readFileSync(f==='editor-workbench.js'&&process.env.PC_BASE_EDITOR?process.env.PC_BASE_EDITOR:path.join(dir,f)));}
  catch{res.writeHead(404).end();}
});
(async()=>{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const browser=await puppeteer.launch({pipe:true,headless:'shell',executablePath:process.env.CHROME_PATH,args:['--no-sandbox']});
  try{
    const p=await browser.newPage();await p.setViewport({width:1920,height:919});await p.goto('http://127.0.0.1:'+server.address().port);
    await p.evaluate(()=>{
      const E=ChatExportEditor,H=ChatExportHtml;
      document.querySelector('.thread-scroll-container').scrollTop=420;
      sessionStorage.setItem('pagecraft-editor-split-share','.546');
      window.sendClicks=0;document.getElementById('send').onclick=()=>{window.sendClicks++;};
      const draft=E.createDraft({url:location.href,items:[{id:'m4',role:'assistant',md:'## Edited copy\n\nThe original and the editor have separate widths.'}]});
      window.editor=E.mount(draft,{renderPreview:async d=>(await H.build({editorPreview:true,form:'single',items:E.composeHtmlItems(d)})).html});
    });
    const box=()=>p.evaluate(()=>{
      const shell=document.querySelector('[data-app-shell-frame]'),side=document.querySelector('aside'),ed=document.querySelector('[data-archive-owned="editor-workbench"]'),
        chat=document.querySelector('.thread-scroll-container'),msg=document.querySelector('[data-chatgpt-search-message-ids="m4"] .card'),
        form=document.querySelector('form'),send=document.getElementById('send'),s=send.getBoundingClientRect();
      const r=e=>Math.round(e.getBoundingClientRect().right);
      return {width:innerWidth,left:Math.round(ed.getBoundingClientRect().left),shell:r(shell),sidebar:r(side),chat:r(chat),card:r(msg),
        form:r(form),send:r(send),canClick:document.elementFromPoint(s.x+s.width/2,s.y+s.height/2)===send,
        srcWidth:shell.style.width,chatScroll:chat.scrollTop,mode:editor.mode};
    });
    const assertFits=(r,label)=>{
      assert.ok(Math.abs(r.shell-r.left)<=2,label+': shell aligns with divider '+JSON.stringify(r));
      for(const k of ['chat','card','form','send'])assert.ok(r[k]<=r.left+1,label+': '+k+' fits left pane '+JSON.stringify(r));
      assert.equal(r.canClick,true,label+' send stays clickable');
      assert.match(r.srcWidth,/100vw/,label+' inline app style unchanged');
    };
    assertFits(await box(),'1920 split');
    await p.click('#send');assert.equal(await p.evaluate(()=>window.sendClicks),1);
    if(process.env.PC_SPLIT_SHOT)await p.screenshot({path:process.env.PC_SPLIT_SHOT});
    await p.evaluate(()=>document.querySelector('[data-archive-owned="editor-workbench"]').shadowRoot.getElementById('workspace-divider').focus());
    await p.keyboard.press('ArrowLeft');assertFits(await box(),'divider keyboard resize');
    await p.evaluate(()=>{document.querySelector('#root').style.setProperty('--codex-window-zoom','.9');dispatchEvent(new Event('resize'));});
    assertFits(await box(),'native shell zoom');
    const settle=()=>p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    await p.setViewport({width:1100,height:850});await settle();assertFits(await box(),'1100 split with history');
    await p.setViewport({width:720,height:850});await settle();assertFits(await box(),'720 split without desktop history');
    await p.evaluate(()=>editor.setWorkspaceMode('full'));
    let state=await box();assert.equal(state.mode,'full');assert.ok(Math.abs(state.shell-state.width)<=2);
    await p.evaluate(()=>editor.setWorkspaceMode('closed'));
    state=await box();assert.equal(state.mode,'closed');assert.ok(Math.abs(state.shell-state.width)<=2);assert.equal(state.canClick,true);
    await p.evaluate(()=>editor.setWorkspaceMode('split'));assertFits(await box(),'reopened split');
    await p.evaluate(()=>editor.close());assert.equal(await p.$('style[data-archive-owned="editor-layout"]'),null);
    console.log('PASS: native viewport-sized ChatGPT shell, card and composer reflow at 1920/1100/720px, 90% app zoom, resize, three modes, and clean teardown.');
  }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

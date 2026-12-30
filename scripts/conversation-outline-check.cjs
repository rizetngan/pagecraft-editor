const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const puppeteer = require('puppeteer-core');
const js = ['locales/en.js','locales/zh_CN.js','i18n.js'].map(f=>fs.readFileSync(path.join(__dirname,'../extension',f),'utf8')).join('\n') + '\nChatExportI18n.setLocale("zh_CN");\n' + fs.readFileSync(path.join(__dirname,'../extension/conversation-outline.js'),'utf8');
const item = (id, role, body) => `<article data-turn-key="t-${id}" data-chatgpt-search-message-ids="${id}" data-turn="${role}"><div data-message-author-role="${role}" data-message-id="${id}"><div class="markdown">${body}</div></div></article>`;
const html = `<!doctype html><html lang="zh-CN" class="light"><style>
  html,body{margin:0;font:16px system-ui}main{height:calc(100dvh - 90px);overflow:auto;scroll-behavior:smooth}
  article{box-sizing:border-box;min-height:245px;padding:24px;max-width:760px;margin:auto;border-bottom:1px solid #ddd}
  footer{height:90px;display:flex;align-items:center;justify-content:center;gap:8px}
  textarea{width:60%;height:40px} #gap{height:560px}
</style><main id="native"><div style="display:none">${item('hidden','user','其他对话里的绝密句子')}</div>
  ${item('m1','user','复盘上个月的销售')}
  ${item('m2','assistant','预算方案：三种口径')}
  <div id="gap" data-virtualized-turn data-chatgpt-search-message-ids="past"></div>
  ${Array.from({length:5},(_, i)=>item('x'+i,'assistant','补充说明 '+i)).join('')}
  ${item('m3','user','复盘上个月的销售')}
  ${item('m4','assistant','复测建议')}
</main><footer><textarea id="prompt-textarea"></textarea><button id="send">发送</button></footer>
<script>
  window.requests=0; window.failReads=false; window.sendClicks=0;
  const lazy=location.pathname.endsWith('/lazy'),nearby=location.pathname.endsWith('/nearby');
  window.historyPages=0;
  document.querySelector('#send').onclick=()=>sendClicks++;
  const finishReads=()=>new Promise(resolve=>setTimeout(resolve,90));
  window.FastTextExporter={async loadConversation({id, signal}){
    requests++;
    await finishReads();
    if(signal.aborted||failReads)throw Error('failed');
    const messages = id==='other' ? [['b','user','第二个对话']] :
      [['m1','user','复盘上个月的销售'],['m2','assistant','预算方案：三种口径'],['past','assistant','历史里的隐藏段落'],...${JSON.stringify(Array.from({length:5},(_,i)=>['x'+i,'assistant','补充说明 '+i]))},['m3','user','复盘上个月的销售'],['m4','assistant','复测建议']];
    if(id==='sample')messages.splice(3,0,['missing','assistant','当前分支不可见的消息'],['photo-only','user','图片附件']);
    if(id==='nearby')return {messages:Array.from({length:30},(_,i)=>({id:'near'+i,role:'user',summary:'nearby '+i}))};
    if(id==='lazy')return {messages:[
      {id:'old-first',role:'assistant',summary:'两页之前的旧回复'},
      {id:'old-second',role:'user',summary:'较早的一页'},
      ...Array.from({length:5},(_,i)=>({id:'warm'+i,role:'assistant',summary:'近期消息 '+i}))
    ]};
    return {messages:messages.map(([id,role,summary])=>({id,role,summary}))};
  }};
  // Mimic the extension worker and ChatGPT's native target route. The
  // browser actually performs a new document navigation; the query is
  // removed before the content script runs, as in the live service.
  window.chrome={runtime:{async sendMessage(req){
    if(req.type==='outline:direct-prepare'){
      const url=new URL(location.href);url.searchParams.set('src','history_search');url.searchParams.set('messageId',req.id);
      sessionStorage.setItem('fixtureRoute',JSON.stringify({...req,expiresAt:Date.now()+90000}));
      return {code:'prepared',url:url.href};
    }
    if(req.type==='outline:direct-take'){
      const pending=JSON.parse(sessionStorage.getItem('fixtureRoute')||'null');
      sessionStorage.removeItem('fixtureRoute');
      return pending?{code:'ready',pending}:{code:'empty'};
    }
    if(req.type==='outline:direct-cancel'){sessionStorage.removeItem('fixtureRoute');return {code:'cancelled'};}
    if(req.type==='outline:direct-new-tab'){window.newTabRequest=req;return {code:'opened'};}
    return {code:'unsupported'};
  }}};
  const routeTarget=new URL(location.href).searchParams.get('messageId');
  const box=document.getElementById('native');
  window.jumps=[];
  const nativeScrollTo=box.scrollTo.bind(box);
  box.scrollTo=options=>{
    const turn=box.querySelector('article');
    jumps.push({top:options.top, behavior:options.behavior, masked:!!turn&&getComputedStyle(turn).opacity==='0',
      composerOpacity:getComputedStyle(document.querySelector('footer')).opacity});
    return nativeScrollTo(options);
  };
  if(lazy){
    box.replaceChildren();
    let loading=false;
    window.hydrateChat=()=>{
      box.innerHTML=${JSON.stringify(Array.from({length:5},(_,i)=>item('warm'+i,'assistant','近期消息 '+i)).join(''))};
      box.scrollTo({top:box.scrollHeight,behavior:'instant'});
      box.addEventListener('scroll',()=>{
        if(box.scrollTop>2||loading||historyPages>=2)return;
        loading=true;
        setTimeout(()=>{
          const n=historyPages++;
          const oldHeight=box.scrollHeight;
          box.insertAdjacentHTML('afterbegin',n===0?${JSON.stringify(item('old-second','user','较早的一页'))}:${JSON.stringify(item('old-first','assistant','两页之前的旧回复'))});
          box.scrollTo({top:box.scrollHeight-oldHeight,behavior:'instant'});
          loading=false;
          if(n===1)setTimeout(()=>{
            const spacer=document.createElement('div');
            spacer.style.height='155px';
            box.prepend(spacer);
            window.lateLayoutBeforeReveal=!!document.querySelector('[data-pagecraft-outline-locating]');
          },125);
        },historyPages===0?3700:1050);
      });
    };
  }
  box.addEventListener('scroll',()=>{
    const g=document.getElementById('gap');
    if(g&&g.getBoundingClientRect().top<box.clientHeight+120&&g.getBoundingClientRect().bottom>-120){
      g.outerHTML=${JSON.stringify(item('past','assistant','历史里的隐藏段落'))};
    }
  });
  if(nearby){
    const segment=document.createElement('div');segment.dataset.virtualizedTurnsBelow='';segment.style.cssText='position:relative;height:10500px';box.replaceChildren(segment);
    const mount=()=>{
      const i=Math.floor(box.scrollTop/350),a=Math.max(0,i-2),b=Math.min(30,i+5);
      segment.innerHTML=Array.from({length:b-a},(_,j)=>'<div data-virtualized-turn style="position:absolute;top:'+((a+j)*350)+'px;height:350px;width:100%"><article data-turn-key="near'+(a+j)+'" data-chatgpt-search-message-ids="near'+(a+j)+'" data-turn="user"><div data-message-author-role="user" data-message-id="near'+(a+j)+'"><div class="markdown">nearby '+(a+j)+'</div></div></article></div>').join('');
    };
    box.addEventListener('scroll',mount);
    nativeScrollTo({top:routeTarget?15*350:25*350,behavior:'instant'});mount();
  }
  if(routeTarget){
    const clean=new URL(location.href);clean.searchParams.delete('messageId');clean.searchParams.delete('src');history.replaceState({},'',clean);
    if(location.pathname.startsWith('/g/qa-project/c/'))setTimeout(()=>{history.replaceState({},'',location.pathname.replace('/g/qa-project/','/g/qa-project-display-slug/'));document.documentElement.dataset.fixtureCanonical='true';dispatchEvent(new Event('popstate'));},350);
    setTimeout(()=>{
      if(routeTarget==='past'){const g=document.getElementById('gap');if(g)g.outerHTML=${JSON.stringify(item('past','assistant','历史里的隐藏段落'))};}
      if(routeTarget==='photo-only'){
        const html='<article data-turn="user"><div data-chatgpt-search-unit-key="photo:0:user" data-chatgpt-search-message-ids="photo-only"><img width="80" height="80" alt="attachment" src="data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%2780%27 height=%2780%27/%3E"></div></article>';
        box.insertAdjacentHTML('afterbegin',html);
      }
      const q=CSS.escape(routeTarget);const el=box.querySelector('[data-message-id="'+q+'"],[data-chatgpt-search-message-ids="'+q+'"]');
      if(el)nativeScrollTo({top:Math.max(0,box.scrollTop+el.getBoundingClientRect().top-80),behavior:'instant'});
    },120);
  }
</script><script src="/outline.js"></script></html>`;
const server = http.createServer((req,res)=>{
  if(req.url==='/outline.js'){res.setHeader('Content-Type','text/javascript');res.end(js);}
  else{res.setHeader('Content-Type','text/html; charset=utf-8');res.end(html);}
});
const host='[data-archive-owned="conversation-outline"]';
const $ = suffix => host+' >>> '+suffix;
(async()=>{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const browser=await puppeteer.launch({pipe:true,headless:'shell',ignoreDefaultArgs:['--hide-scrollbars'],executablePath:process.env.CHROME_PATH,args:['--no-sandbox']});
  try {
    const page=await browser.newPage();
    page.setDefaultTimeout(9000);
    const waitInside=selector=>page.waitForFunction((h,q)=>!!document.querySelector(h)?.shadowRoot?.querySelector(q),{},host,selector);
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.setViewport({width:1280,height:820});
    await page.goto('http://127.0.0.1:'+server.address().port+'/c/sample');
    await page.evaluate(()=>{const n=document.querySelector('#native'); n.scrollTo({top:n.scrollHeight,behavior:'instant'});jumps.length=0;});
    // Narrow/short fits and overlay-scrollbar-independent sizing: use the
    // real shadow UI, and verify local wheel motion never scrolls the chat.
    await page.click($('#toggle'));
    await waitInside('[data-id="past"]');
    await page.waitForFunction(h=>!document.querySelector(h).shadowRoot.getElementById('more').hidden,{},host);
    const outlineBox=()=>page.$eval(host,h=>{
      const s=h.shadowRoot, r=s.getElementById('rows'), b=r.getBoundingClientRect();
      const panel=s.getElementById('panel').getBoundingClientRect();
      return {height:r.clientHeight, overflow:r.scrollHeight>r.clientHeight, bar:!s.getElementById('rail').hidden, thumb:parseInt(s.getElementById('thumb').style.height,10), thumbTop:parseInt(s.getElementById('thumb').style.top,10), full:[...r.children].filter(x=>x.getBoundingClientRect().bottom<=b.bottom).length,
        hint:s.getElementById('more').getBoundingClientRect().height>0, top:r.scrollTop, px:b.right-16, py:b.top+20, panelBottom:panel.bottom};
    });
    const wide=await outlineBox();
    assert.ok(wide.bar && wide.overflow && wide.hint && wide.thumb<wide.height,JSON.stringify(wide));
    const nativeBefore=await page.$eval('#native',e=>e.scrollTop);
    await page.mouse.move(wide.px,wide.py);await page.mouse.wheel({deltaY:30});
    await page.waitForFunction(h=>document.querySelector(h).shadowRoot.getElementById('rows').scrollTop>1,{},host);
    const afterWheel=await outlineBox();
    assert.equal(afterWheel.hint,false);assert.ok(afterWheel.thumbTop>0);assert.equal(await page.$eval('#native',e=>e.scrollTop),nativeBefore);
    const grip=await page.$eval(host,h=>{
      const s=h.shadowRoot, t=s.getElementById('thumb').getBoundingClientRect(), r=s.getElementById('rail').getBoundingClientRect();
      return {x:(t.right+t.left)/2,y:(t.top+t.bottom)/2,end:r.bottom-2};
    });
    await page.mouse.move(grip.x,grip.y);await page.mouse.down();await page.mouse.move(grip.x,grip.end,{steps:5});await page.mouse.up();
    assert.ok((await outlineBox()).top>afterWheel.top,'dragging the thumb scrolls only the list');
    assert.equal(await page.$eval('#native',e=>e.scrollTop),nativeBefore);
    await page.type($('#search'),'预算方案');
    assert.ok(!(await outlineBox()).hint && !(await outlineBox()).overflow && !(await outlineBox()).bar);
    await page.$eval($('#search'),e=>{e.value='';e.dispatchEvent(new Event('input'));});
    await page.setViewport({width:480,height:320,deviceScaleFactor:2});
    await page.waitForFunction(h=>document.querySelector(h).shadowRoot.getElementById('rows').clientHeight>=54,{},host);
    const short=await outlineBox();
    assert.ok(short.full>=1 && short.overflow && !short.hint && short.panelBottom<320,JSON.stringify(short));
    if(process.env.PC_OUTLINE_FIT_SHOT){
      await page.setViewport({width:680,height:650,deviceScaleFactor:2});
      await page.mouse.move(0,0);
      await page.click($('#toggle')); await page.click($('#toggle'));
      await page.waitForFunction(h=>{const s=document.querySelector(h).shadowRoot;return s.querySelector('#rows').clientHeight>145 && !s.querySelector('#rail').hidden && !s.querySelector('#progress').textContent.includes('正在读取');},{},host);
      const clip=await page.$eval(host,h=>{
        const p=h.shadowRoot.getElementById('panel').getBoundingClientRect();
        return {x:p.left-12,y:p.top-50,width:Math.min(innerWidth-p.left+12,p.width+24),height:p.height+62};
      });
      await page.screenshot({path:process.env.PC_OUTLINE_FIT_SHOT,clip});
    }
    await page.setViewport({width:1280,height:820});
    // Opening an expanded summary is separate from jumping, and restores
    // keyboard focus and the list to their previous positions.
    const fixtureLong = '本月销售复盘：先分开看新客和复购，再对照不同渠道的成交变化。短视频的互动量提升了，成交却集中在少数素材上，后续要拆开看开场、核心卖点和行动引导，避免把单次活动的波动当成长期趋势。下轮保留表现稳定的版本，小范围验证两个新卖点，记录曝光、加购和成交，再把结果补进素材台账。复盘时还要核对样本数，并补充对应的原始素材和上线时间。';
    await page.setViewport({width:360,height:740,deviceScaleFactor:2});
    await page.goto('http://127.0.0.1:'+server.address().port+'/c/sample');
    await page.evaluate(full=>{
      FastTextExporter.loadConversation=async()=>({messages:[
        {id:'m1',role:'user',summary:'复盘上个月的销售'},
        {id:'summary-sample',role:'assistant',summary:full},
        ...Array.from({length:7},(_,i)=>({id:'more'+i,role:'assistant',summary:'补充消息 '+i}))
      ]});
      window.jumps.length=0;
    },fixtureLong);
    await page.click($('#toggle'));
    await page.waitForSelector($('button[data-summary-id="summary-sample"]:not([hidden])'));
    const expanded=async()=>page.$eval(host,h=>h.shadowRoot.getElementById('summary-view').hidden===false);
    const capture=async suffix=>{
      if(!process.env.PC_SUMMARY_SHOT)return;
      const clip=await page.$eval(host,h=>{
        const p=h.shadowRoot.querySelector('#panel').getBoundingClientRect();
        return {x:p.left-8,y:p.top-49,width:p.width+16,height:p.height+57};
      });
      await page.screenshot({path:process.env.PC_SUMMARY_SHOT+'-'+suffix+'.png',clip});
    };
    await capture('list');
    await page.click($('button[data-summary-id="summary-sample"]'));
    assert.ok(await expanded());
    assert.equal(await page.$eval($('#summary-body'),e=>e.textContent),fixtureLong);
    assert.equal(await page.evaluate(()=>window.jumps.length),0);
    // At the short-window boundary, clipping must affect only incomplete
    // lines, and scrolling to the end must still reveal the last whole line.
    for (const [width,height,theme] of [[360,740,'light'],[320,280,'dark'],[320,220,'light']]) {
      await page.setViewport({width,height,deviceScaleFactor:2});
      await page.evaluate(theme=>document.documentElement.className=theme,theme);
      await page.waitForFunction((h,d)=>document.querySelector(h).classList.contains('dark')===d,{},host,theme==='dark');
      const measure = () => page.$eval(host,h=>{
        const s=h.shadowRoot,b=s.getElementById('summary-body'),p=s.getElementById('summary-text');
        const font=getComputedStyle(p);
        const start=parseFloat(p.style.getPropertyValue('--line-cut-start'))||0;
        const end=parseFloat(p.style.getPropertyValue('--line-cut-end'))||0;
        return {line:parseFloat(font.lineHeight),font:font.fontFamily,top:b.scrollTop,body:b.clientHeight,content:p.offsetHeight,extent:b.scrollHeight-b.clientHeight,start,end,
          raw:p.textContent,remaining:p.offsetHeight-start-end};
      });
      await page.$eval($('#summary-body'),b=>{b.scrollTop=0});
      const fresh=await measure();
      assert.ok(fresh.raw===fixtureLong&&fresh.font.includes('Microsoft YaHei'),JSON.stringify(fresh));
      assert.ok(fresh.remaining>=fresh.line&&fresh.body>=fresh.line,JSON.stringify(fresh));
      if(fresh.extent>0){
        await page.$eval($('#summary-body'),b=>{b.scrollTop=7});
        await page.waitForFunction(h=>parseFloat(document.querySelector(h).shadowRoot.getElementById('summary-text').style.getPropertyValue('--line-cut-start'))>0,{},host);
        const middle=await measure();
        assert.equal(middle.start%middle.line,0,JSON.stringify(middle));
        if(middle.end>0)assert.equal((middle.content-middle.end)%middle.line,0,JSON.stringify(middle));
        await page.$eval($('#summary-body'),b=>{b.scrollTop=b.scrollHeight});
        await page.waitForFunction(h=>parseFloat(document.querySelector(h).shadowRoot.getElementById('summary-text').style.getPropertyValue('--line-cut-end'))===0,{},host);
        assert.ok((await measure()).raw.endsWith('上线时间。'));
      }
    }
    await page.setViewport({width:360,height:740,deviceScaleFactor:2});await page.$eval($('#summary-body'),b=>{b.scrollTop=0});
    await capture('expanded');
    await page.keyboard.press('Escape');
    assert.equal(await expanded(),false);
    assert.equal(await page.$eval(host,h=>h.shadowRoot.activeElement?.dataset.summaryId),'summary-sample');
    assert.equal(await page.evaluate(()=>window.jumps.length),0);
    console.log('PASS: narrow directory, local scrolling, summary rendering and keyboard navigation.');
    // An already-mounted, uniquely proven target must not reload the page.
    // An unloaded target uses the native ID route and one-shot handoff.
    await page.setViewport({width:1280,height:820});
    const base='http://127.0.0.1:'+server.address().port+'/c/sample';
    await page.goto(base);await page.click($('#toggle'));await waitInside('[data-id="m2"]');
    await page.click($('button[data-role="assistant"]'));
    await page.type($('#search'),'预算方案');
    // Real incident: saved writing cards expose a pre-populated contenteditable
    // textbox inside a writing-block surface. It isn't an unsent draft.
    await page.evaluate(()=>{const w=document.createElement('div');w.dataset.oaiWritingBlockSurface='';w.innerHTML='<div contenteditable="true" role="textbox">已有的历史写作回答</div>';document.querySelector('#native article:not([hidden])')?.append(w);});
    const docBefore=await page.evaluate(()=>performance.timeOrigin);
    await page.click($('[data-id="m2"]'));
    await page.waitForFunction(h=>document.querySelector(h)?.shadowRoot.getElementById('status').dataset.result==='stable',{},host);
    assert.equal(await page.$eval($('#search'),e=>e.value),'预算方案');
    assert.equal(await page.$eval($('button[data-role="assistant"]'),e=>e.getAttribute('aria-pressed')),'true');
    assert.equal(await page.$eval($('[data-id="m2"]'),e=>e.getAttribute('aria-current')),'true');
    assert.equal(await page.evaluate(()=>sessionStorage.getItem('fixtureRoute')),null);
    assert.equal(await page.evaluate(()=>location.search),'');
    assert.equal(await page.evaluate(()=>performance.timeOrigin),docBefore);
    assert.equal(await page.$eval($('#status'),e=>e.dataset.motion),'mounted-direct');
    assert.equal(await page.$eval($('#open-protected'),e=>e.hidden),true);
    await page.$eval($('#search'),e=>{e.value='';e.dispatchEvent(new Event('input'))});
    await page.click($('button[data-role="all"]'));
    for(const id of ['past','photo-only','m1']){
      await waitInside('[data-id="'+id+'"]');await page.click($('[data-id="'+id+'"]'));
      await page.waitForFunction((h,id)=>document.querySelector(h)?.shadowRoot.querySelector('button[data-id="'+id+'"][aria-current=true]'),{},host,id);
      assert.equal(await page.$eval($('#status'),e=>e.dataset.result),'stable');
      assert.ok(await page.evaluate(id=>[...document.querySelectorAll('[data-pagecraft-outline-hit]')].some(e=>[e.getAttribute('data-message-id'),e.getAttribute('data-chatgpt-search-message-ids')].includes(id)),id));
    }
    console.log('PASS: exact mounted targets do not reload; native route for unloaded/attachment-only targets, one-shot restore and filter.');
    // A project route may be canonicalized in the same document while the native target hydrates.
    await page.goto('http://127.0.0.1:'+server.address().port+'/g/qa-project/c/sample');await page.click($('#toggle'));await waitInside('[data-id="photo-only"]');
    await page.click($('[data-id="photo-only"]'));
    await page.waitForFunction(h=>location.pathname.includes('qa-project-display-slug')&&document.querySelector(h)?.shadowRoot.querySelector('button[data-id="photo-only"][aria-current=true]'),{timeout:20000},host);
    assert.equal(await page.$eval($('#panel'),e=>e.hidden),false);
    assert.equal(await page.$eval($('#status'),e=>e.dataset.result),'stable');
    console.log('PASS: canonical project slug change does not close or cancel the exact conversation jump.');
    // Native route loaded the correct virtual segment but estimated the wrong
    // offset; only the bounded local correction may mount the exact target.
    await page.goto('http://127.0.0.1:'+server.address().port+'/c/nearby');await page.click($('#toggle'));await waitInside('[data-id="near22"]');
    await page.click($('[data-id="near22"]'));
    await page.waitForFunction(h=>document.querySelector(h)?.shadowRoot.getElementById('status').dataset.result==='stable',{timeout:20000},host);
    assert.equal(await page.$eval($('[data-id="near22"]'),e=>e.getAttribute('aria-current')),'true');
    assert.ok(Number(await page.$eval($('#status'),e=>e.dataset.localSteps))>0);
    assert.ok(Number(await page.$eval($('#status'),e=>e.dataset.localSteps))<=6);
    assert.equal(await page.evaluate(()=>historyPages),0);
    console.log('PASS: same native route corrects a nearby virtualized segment without history loads.');
    await page.goto(base);await page.click($('#toggle'));await waitInside('[data-id="m1"]');
    // Protect actual composer content, attachment-only drafts, and the
    // collapsed editor. Never change/submit any source content.
    await page.$eval('#prompt-textarea',e=>e.value='不可丢失的输入');
    await page.click($('[data-id="m1"]'));
    assert.equal(await page.$eval($('#open-protected'),e=>e.hidden),false);
    assert.equal(await page.$eval('#prompt-textarea',e=>e.value),'不可丢失的输入');
    assert.equal(await page.evaluate(()=>sessionStorage.getItem('fixtureRoute')),null);
    await page.click($('#open-protected'));
    await page.waitForFunction(()=>window.newTabRequest?.id==='m1');
    assert.equal(await page.$eval('#prompt-textarea',e=>e.value),'不可丢失的输入');
    assert.equal(await page.evaluate(()=>sendClicks),0);
    await page.$eval('#prompt-textarea',e=>e.value='');
    await page.evaluate(()=>{const e=document.createElement('div');e.dataset.archiveOwned='editor-workbench';e.dataset.mode='closed';document.body.append(e);});
    await page.click($('[data-id="m1"]'));
    assert.equal(await page.$eval($('#open-protected'),e=>e.hidden),false);
    assert.equal(await page.evaluate(()=>sessionStorage.getItem('fixtureRoute')),null);
    await page.evaluate(()=>document.querySelector('[data-archive-owned="editor-workbench"]').remove());
    await page.evaluate(()=>{const e=document.createElement('form');e.dataset.chatgptComposer='';const a=document.createElement('img');a.width=80;a.height=80;a.alt='upload';e.append(a);document.body.append(e);});
    await page.click($('[data-id="m1"]'));
    assert.equal(await page.$eval($('#open-protected'),e=>e.hidden),false);
    await page.evaluate(()=>document.querySelector('form[data-chatgpt-composer]').remove());
    console.log('PASS: drafts and collapsed editor/attachments are protected; same target route is offered in a separate tab.');
    // A real user edit inside a native writing block remains protected.
    await page.evaluate(()=>{const w=document.createElement('div');w.dataset.oaiWritingBlockSurface='';w.innerHTML='<div id="qa-writing-content" contenteditable="true" role="textbox">saved</div>';document.querySelector('#native').append(w);});
    await page.type('#qa-writing-content',' new draft');
    await page.click($('[data-id="m1"]'));
    assert.equal(await page.$eval($('#open-protected'),e=>e.hidden),false);
    assert.ok((await page.$eval('#qa-writing-content',e=>e.textContent)).includes('new draft'));
    await page.goto(base);await page.click($('#toggle'));await waitInside('[data-id="m1"]');
    await waitInside('[data-id="missing"]'); await page.click($('[data-id="missing"]'));
    await page.waitForFunction(h=>document.querySelector(h)?.shadowRoot.getElementById('status').dataset.result==='pending',{},host);
    await page.click($('#stop'));
    await new Promise(r=>setTimeout(r,300));
    assert.equal(await page.$eval($('#stop'),e=>e.hidden),true);
    assert.equal(await page.$('[data-pagecraft-outline-hit]'),null);
    await page.goto('http://127.0.0.1:'+server.address().port+'/share/sample');
    await page.click($('#toggle'));await waitInside('[data-id="m1"]');await page.click($('[data-id="m1"]'));
    assert.ok((await page.$eval($('#status'),e=>e.textContent)).includes('分享'));
    assert.equal(await page.evaluate(()=>sessionStorage.getItem('fixtureRoute')),null);
    assert.deepEqual(errors,[]);
    console.log('PASS: failed/cancelled and shared-page entries never loop or dispatch a different route.');
  } finally {await browser.close();server.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});

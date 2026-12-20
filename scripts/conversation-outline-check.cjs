const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const puppeteer = require('puppeteer-core');
const nativeJs = fs.readFileSync(path.join(__dirname,'../extension/outline-native.js'));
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
  const lazy=location.pathname.endsWith('/lazy');
  window.historyPages=0;
  document.querySelector('#send').onclick=()=>sendClicks++;
  const finishReads=()=>new Promise(resolve=>setTimeout(resolve,90));
  window.FastTextExporter={async loadConversation({id, signal}){
    requests++;
    await finishReads();
    if(signal.aborted||failReads)throw Error('failed');
    const messages = id==='other' ? [['b','user','第二个对话']] :
      [['m1','user','复盘上个月的销售'],['m2','assistant','预算方案：三种口径'],['past','assistant','历史里的隐藏段落'],...${JSON.stringify(Array.from({length:5},(_,i)=>['x'+i,'assistant','补充说明 '+i]))},['m3','user','复盘上个月的销售'],['m4','assistant','复测建议']];
    if(id==='sample')messages.splice(3,0,['missing','assistant','当前分支不可见的消息']);
    if(id==='lazy')return {messages:[
      {id:'old-first',role:'assistant',summary:'两页之前的旧回复'},
      {id:'old-second',role:'user',summary:'较早的一页'},
      ...Array.from({length:5},(_,i)=>({id:'warm'+i,role:'assistant',summary:'近期消息 '+i}))
    ]};
    return {messages:messages.map(([id,role,summary])=>({id,role,summary}))};
  }};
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
</script><script src="/native.js"></script><script src="/outline.js"></script></html>`;
const server = http.createServer((req,res)=>{
  if(req.url==='/native.js'){res.setHeader('Content-Type','text/javascript');res.end(nativeJs);}
  else if(req.url==='/outline.js'){res.setHeader('Content-Type','text/javascript');res.end(js);}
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
    // Re-start the existing end-to-end jump matrix with clean fixture state.
    await page.goto('http://127.0.0.1:'+server.address().port+'/c/sample');
    await page.evaluate(()=>{const n=document.querySelector('#native'); n.scrollTo({top:n.scrollHeight,behavior:'instant'});jumps.length=0;});
    const initial=await page.$eval('#native',e=>e.scrollTop);
    assert.equal(await page.evaluate(()=>requests),0);
    await page.$eval('#prompt-textarea',e=>e.value='不能丢失的草稿');
    await page.click('#send');
    await page.click($('#toggle'));
    await waitInside('[data-id="past"]').catch(async error=>{
      const observed=await page.$eval(host,h=>({toggle:h.shadowRoot.querySelector('#toggle').outerHTML,status:h.shadowRoot.querySelector('#status').textContent,rows:[...h.shadowRoot.querySelectorAll('#rows button[data-id]')].map(x=>x.dataset.id),url:location.href,requests:window.requests}));
      throw new Error(JSON.stringify({observed,errors}),{cause:error});
    });
    assert.equal(await page.$eval('#native',e=>e.scrollTop),initial,'opening outline never scrolls the message');
    assert.equal(await page.evaluate(()=>requests),1);
    // Panel glass is contained in the actual dialog, with even padding and opaque foreground controls.
    const appearance=async()=>page.$eval(host,h=>{
      const root=h.shadowRoot, panel=root.getElementById('panel'), style=getComputedStyle(panel);
      const bounds=panel.getBoundingClientRect(), search=root.getElementById('search').getBoundingClientRect();
      return {blur:style.backdropFilter, background:style.backgroundColor, color:style.color,
        clip:style.overflow, left:search.left-bounds.left, right:bounds.right-search.right};
    });
    const lightGlass=await appearance();
    const rowLayout=await page.$eval(host,h=>{
      const root=h.shadowRoot, first=root.querySelector('#rows button[data-id]');
      return {columns:getComputedStyle(first).gridTemplateColumns.split(' ').length,
        ordinal:first.querySelector('.ordinal')?.textContent,
        count:root.querySelector('#resultCount')?.textContent,
        headline:getComputedStyle(root.querySelector('h2')).fontSize,
        label:getComputedStyle(first.querySelector('.label')).fontSize};
    });
    assert.match(rowLayout.count,/条消息/);
    assert.deepEqual([rowLayout.columns,rowLayout.ordinal,rowLayout.headline,rowLayout.label],[3,'01','16px','14px']);

    assert.equal(lightGlass.blur,'blur(16px)');
    assert.match(lightGlass.background,/rgba\(255, 255, 255, 0\.68\)/);
    assert.equal(lightGlass.clip,'hidden');
    assert.ok(Math.abs(lightGlass.left-lightGlass.right)<1 && lightGlass.left<=16,JSON.stringify(lightGlass));
    await page.evaluate(()=>document.documentElement.className='dark');
    await page.waitForSelector(host+'.dark');
    const darkGlass=await appearance();
    assert.match(darkGlass.background,/rgba\(30, 30, 30, 0\.72\)/);
    assert.equal(darkGlass.blur,lightGlass.blur);
    assert.notEqual(darkGlass.color,lightGlass.color);
    await page.evaluate(()=>document.documentElement.className='light');
    await page.waitForFunction(sel=>!document.querySelector(sel).classList.contains('dark'),{},host);

    assert.equal(await page.$($('[data-id="hidden"]')),null);
    await page.click($('[data-role="user"]'));
    await page.type($('#search'),'复盘');
    assert.deepEqual(await page.$$($('#rows button[data-id]')).then(async hs=>Promise.all(hs.map(h=>h.evaluate(e=>e.dataset.id)))),['m1','m3']);
    await page.click($('[data-id="m3"]'));
    await page.waitForSelector('[data-message-id="m3"][data-pagecraft-outline-hit]');
    assert.equal(await page.$('[data-message-id="m1"][data-pagecraft-outline-hit]'),null);
    assert.ok(await page.$eval('[data-message-id="m3"]',e=>e.getBoundingClientRect().top < innerHeight-90));
    assert.equal(await page.$eval('#prompt-textarea',e=>e.value),'不能丢失的草稿');
    await page.click('#send');
    assert.equal(await page.evaluate(()=>sendClicks),2);
    await page.$eval($('#search'),e=>{e.value='';e.dispatchEvent(new Event('input'));});
    await page.click($('[data-role="all"]'));
    await page.evaluate(()=>{jumps.length=0;});
    await page.click($('[data-id="past"]'));
    await page.waitForSelector('[data-message-id="past"][data-pagecraft-outline-hit]');
    assert.equal(await page.$eval($('[data-id="past"]'),e=>e.getAttribute('aria-current')),'true');
    assert.equal(await page.$('#gap'),null);
    const jumps=await page.evaluate(()=>window.jumps);
    assert.equal(jumps.length,1,'exact placeholder is positioned once');
    assert.ok(jumps.every(j=>j.behavior==='instant'&&!j.masked&&j.composerOpacity==='1'),JSON.stringify(jumps));
    assert.equal(await page.$('[data-pagecraft-outline-locating]'),null);
    const beforeMissing=await page.$eval('#native',e=>e.scrollTop);
    await page.$eval($('[data-id="missing"]'),button=>button.click());
    await page.waitForFunction(sel=>document.querySelector(sel).shadowRoot.getElementById('status').textContent.includes('未能定位'),{},host).catch(async error=>{
      const debug=await page.$eval(host,el=>({status:el.shadowRoot.getElementById('status').textContent,jumps:window.jumps,mask:!!document.querySelector('[data-pagecraft-outline-locating]')}));
      throw new Error(JSON.stringify({debug,errors}),{cause:error});
    });
    assert.equal(await page.$eval('#native',e=>e.scrollTop),beforeMissing,'failed jump restores original position');
    assert.equal(await page.$('[data-pagecraft-outline-locating]'),null);
    await page.click($('#see-preview'));
    assert.equal(await page.$eval($('#excerpt pre'),e=>e.textContent),'当前分支不可见的消息');
    assert.equal(await page.$eval('#native',e=>e.scrollTop),beforeMissing,'preview never moves the original');
    await page.focus($('#search'));
    await page.keyboard.press('Escape');
    await page.click($('#toggle'));
    await page.evaluate(()=>{const n=document.querySelector('#native');n.scrollTo({top:n.scrollHeight,behavior:'instant'});jumps.length=0;});
    await page.click($('[data-id="m1"]'));
    await page.waitForSelector('[data-message-id="m1"][data-pagecraft-outline-hit]');
    assert.deepEqual(await page.evaluate(()=>jumps),[{top:0,behavior:'instant',masked:false,composerOpacity:'1'}],'mounted far-away turn teleports once even on a smooth-scroll page');
    await page.evaluate(()=>document.documentElement.className='dark');
    await page.waitForSelector(host+'.dark');
    await page.evaluate(args=>{document.querySelector('main').insertAdjacentHTML('beforeend',args);},item('m5','assistant','刚生成的回复'));
    await waitInside('[data-id="m5"]');
    await page.evaluate(html=>{
      const b=document.getElementById('native');
      b.style.overflowAnchor='none';
      b.insertAdjacentHTML('beforeend','<div id="growing-before" style="height:1000px"></div>'+html+'<div style="height:1800px"></div>');
    },item('reflow-target','user','Message after a late expanding response'));
    await waitInside('[data-id="reflow-target"]');
    await page.evaluate(()=>jumps.length=0);
    await page.click($('[data-id="reflow-target"]'));
    await page.evaluate(()=>setTimeout(()=>document.getElementById('growing-before').style.height='2500px',450));
    await page.waitForSelector('[data-message-id="reflow-target"][data-pagecraft-outline-hit]');
    assert.equal(await page.$eval($('#status'),el=>el.dataset.recovered),'true');
    assert.equal(await page.evaluate(()=>jumps.length),2,'one mounted move, one correction after a real layout shift');
    if(process.env.PC_OUTLINE_SHOT)await page.screenshot({path:process.env.PC_OUTLINE_SHOT});
    await page.focus($('#search'));
    await page.keyboard.press('Escape');
    assert.equal(await page.$eval($('#toggle'),e=>e.getAttribute('aria-expanded')),'false');
    await page.evaluate(()=>{const h=document.createElement('div'); h.dataset.archiveOwned='editor-workbench';h.dataset.mode='split';h.style.cssText='position:fixed;left:702px;right:0;top:0;bottom:0;pointer-events:none';document.documentElement.append(h);});
    await page.waitForFunction(sel=>document.querySelector(sel).getBoundingClientRect().right<=705,{},host);
    await page.evaluate(()=>document.querySelector('[data-archive-owned="editor-workbench"]').style.left='530px');
    await page.waitForFunction(sel=>document.querySelector(sel).getBoundingClientRect().right<=533,{},host);
    await page.evaluate(()=>document.querySelector('[data-archive-owned="editor-workbench"]').dataset.mode='full');
    await page.waitForFunction(sel=>document.querySelector(sel).hidden,{},host);
    await page.evaluate(()=>document.querySelector('[data-archive-owned="editor-workbench"]').remove());
    await page.waitForSelector($( '#toggle'),{visible:true});
    await page.click($('#toggle'));
    await page.evaluate(args=>{history.pushState({},'','/c/other');document.querySelector('main').innerHTML=args;},item('b','user','第二个对话'));
    await page.waitForFunction(sel=>document.querySelector(sel).shadowRoot.getElementById('panel').hidden,{},host);
    await page.evaluate(()=>failReads=true);
    await page.click($('#toggle'));
    await waitInside('[data-id="b"]');
    await page.waitForFunction(sel=>document.querySelector(sel).shadowRoot.getElementById('status').textContent.includes('只显示'),{},host);
    assert.equal(await page.$($('[data-id="m1"]')),null);
    await page.setViewport({width:390,height:760});
    assert.ok(await page.$eval($('#panel'),e=>e.getBoundingClientRect().left>0&&e.getBoundingClientRect().right<=innerWidth));
    await page.evaluate(()=>history.pushState({},'','/'));
    await page.waitForFunction(sel=>document.querySelector(sel).hidden,{},host);
    await page.setViewport({width:1280,height:820});
    await page.goto('http://127.0.0.1:'+server.address().port+'/c/lazy');
    await page.click($('#toggle'));
    await waitInside('[data-id="old-first"]');
    await page.$eval('#prompt-textarea',e=>e.value='等待加载时保留的草稿');
    assert.equal(await page.$('[data-message-id="old-first"]'),null);
    assert.equal(await page.$$eval('article',xs=>xs.length),0);
    await page.click($('[data-id="old-first"]'));
    await page.waitForFunction(sel=>document.querySelector(sel).shadowRoot.getElementById('status').textContent.includes('正在定位'),{},host);
    assert.equal(await page.$('[data-pagecraft-outline-locating]'),null,'initial render wait keeps the page untouched');
    await page.evaluate(()=>{setTimeout(()=>{window.hydrateChat();jumps.length=0;},700);});
    await page.waitForFunction(sel=>document.querySelector(sel).shadowRoot.getElementById('status').dataset.result==='unavailable',{},host);
    assert.equal(await page.evaluate(()=>historyPages),0,'no guessed edge seek without native identity');
    assert.deepEqual(await page.evaluate(()=>jumps),[]);
    assert.equal(await page.$eval('#prompt-textarea',e=>e.value),'等待加载时保留的草稿');
    await page.click('#send');
    assert.equal(await page.evaluate(()=>sendClicks),1);
    await page.goto('http://127.0.0.1:'+server.address().port+'/c/loop');
    await page.evaluate(({upper,lower})=>{
      const box=document.getElementById('native');
      box.innerHTML=upper+'<div id="cycle-a" style="height:300px"></div>'+
        '<div data-virtualized-turn data-chatgpt-search-message-ids="loop-target" style="height:220px"></div>'+
        '<div id="cycle-b" style="height:720px"></div>'+lower;
      window.FastTextExporter={async loadConversation(){return {messages:[
        {id:'before-loop',role:'assistant',summary:'上一个消息'},
        {id:'loop-target',role:'assistant',summary:'始终没有挂载的旧回合'},
        {id:'after-loop',role:'assistant',summary:'下一个消息'}
      ]};}};
      const a=document.querySelector('#cycle-a'),b=document.querySelector('#cycle-b');
      box.scrollTo({top:box.scrollHeight,behavior:'instant'});
      window.cycleStart=box.scrollTop;
      window.cycleWheels=0;
      window.jumps.length=0;
      box.addEventListener('wheel',()=>{
        // Emulate virtualization repeatedly redistributing the same space
        // above and below an exact-ID slot, without rendering its contents.
        const flip=++window.cycleWheels%2;
        a.style.height=flip?'720px':'300px';
        b.style.height=flip?'300px':'720px';
      });
    },{upper:item('before-loop','assistant','上一个消息'),lower:item('after-loop','assistant','下一个消息')});
    await page.click($('#toggle'));
    await waitInside('[data-id="loop-target"]');
    await page.$eval($('[data-id="loop-target"]'),btn=>{
      btn.click();
      const first=window.jumps.length;
      btn.click();
      if(window.jumps.length!==first)throw Error('same pending click restarted the seek');
    });
    await page.waitForFunction(sel=>document.querySelector(sel).shadowRoot.getElementById('status').textContent.includes('未能定位'),{timeout:6500},host);
    assert.equal(await page.evaluate(()=>cycleWheels),0,'never send artificial wheel events');
    assert.equal(await page.evaluate(()=>jumps.length),1,'exact slot is positioned once; no rollback scroll');
    assert.equal(await page.$('[data-pagecraft-outline-locating]'),null);
    assert.equal(await page.$('[data-pagecraft-outline-hit]'),null,'a placeholder is never marked as the target');
    const stoppedAt=await page.$eval('#native',box=>box.scrollTop);
    await page.$eval($('[data-id="loop-target"]'),btn=>btn.click());
    await page.waitForSelector($('#stop'),{visible:true});
    await page.click($('#stop'));
    assert.equal(await page.$('[data-pagecraft-outline-locating]'),null);
    assert.equal(await page.$eval($('#panel'),el=>el.hidden),false,'Stop cancels without closing the outline');
    assert.equal(await page.$eval('#native',box=>box.scrollTop),stoppedAt,'cancel does not send a rollback scroll');
    console.log('PASS: an exact but permanently unmounted placeholder receives a single instant movement, no wheel or rollback, and can be cancelled.');
    for (const [ambiguous,mirrored] of [[false,true],[true,true],[false,false]]) {
      await page.goto('http://127.0.0.1:'+server.address().port+'/c/adjacent');
      await page.evaluate(({ambiguous,mirrored})=>{
        const box=document.getElementById('native');
        const row=(id,html)=>'<div data-virtualized-turn><div data-turn-key="'+id+'">'+html+'</div></div>';
        const lead='<article style="height:2300px"><div data-message-id="lead" data-message-author-role="user"><div class="markdown">Previous known question</div></div><div data-message-id="lead-answer" data-message-author-role="assistant"><div class="markdown">Long preceding answer</div></div></article>';
        const goal='<article><div data-chatgpt-search-message-ids="adjacent-target"><div data-user-message-bubble>Exact newly mounted text</div></div></article>';
        if(mirrored)document.body.insertAdjacentHTML('beforeend','<div data-virtualized-turns-below style="display:none">'+row('lead',lead)+row('adjacent-target',goal)+'</div>');
        box.innerHTML='<div style="height:1400px"></div><div data-virtualized-turns-below>'+row('lead',lead)+(ambiguous?row('lead',lead):'')+'</div><div id="tail-adjacent" style="height:2000px"></div>';
        window.FastTextExporter={async loadConversation(){return {messages:[
          {id:'lead',role:'user',summary:'Previous'}, {id:'lead-answer',role:'assistant',summary:'Long'},
          {id:'adjacent-target',role:'user',summary:'Exact'}
        ]};}};
        box.addEventListener('scroll',()=>{
          if(box.scrollTop>=3400&&box.querySelector('#tail-adjacent')&&!box.querySelector('[data-chatgpt-search-message-ids="adjacent-target"]')){
            box.querySelector('#tail-adjacent').insertAdjacentHTML('beforebegin',row('adjacent-target',goal));
          }
        });
        window.jumps.length=0;
      },{ambiguous,mirrored});
      await page.click($('#toggle'));
      await waitInside('[data-id="adjacent-target"]');
      await page.click($('[data-id="adjacent-target"]'));
      if(!ambiguous) {
        await page.waitForSelector('[data-pagecraft-outline-hit][data-chatgpt-search-message-ids="adjacent-target"]');
        assert.equal(await page.$eval($('#status'),el=>el.dataset.motion),'adjacent-turn');
        assert.equal(await page.evaluate(()=>jumps.length),1,'use one measured movement, not a scroll search');
      } else {
        await page.waitForFunction(sel=>document.querySelector(sel).shadowRoot.getElementById('status').dataset.result==='unavailable',{},host);
        assert.equal(await page.evaluate(()=>jumps.length),0,'duplicate rendered neighbor cannot authorize a jump');
      }
    }
    console.log('PASS: hidden mirrored target leaps via the measured adjacent turn, not text or rank; duplicate anchors are refused.');
    for (const mode of ['progress','deep','stall','cancel']) {
      await page.goto('http://127.0.0.1:'+server.address().port+'/c/history-fixture');
      await page.evaluate(mode=>{
        const box=document.getElementById('native');
        const row=id=>'<div data-virtualized-turn><div data-turn-key="r'+id+'"><article data-message-id="r'+id+'"><div data-user-message-bubble>Message '+id+'</div></article></div></div>';
        const hostScroll=Element.prototype.scrollTo.bind(box);
        window.historyRanges=0;
        const install=range=>{box.innerHTML='<div style="height:1100px"></div>'+range.map(row).join('')+'<div style="height:1800px"></div>';hostScroll({top:1300,behavior:'instant'});};
        const ranges=mode==='deep'?[[24,25],[21,22],[18,19],[15,16],[12,13],[9,10],[6,7],[3,4],[0,1]]:[[3,4],[0,1]];
        install(mode==='deep'?[27,28]:[6,7]);
        let pending=false;
        box.addEventListener('scroll',()=>{
          if(mode==='stall'||box.scrollTop>1||pending||historyRanges>=ranges.length)return;
          pending=true;
          setTimeout(()=>{install(ranges[historyRanges++]);pending=false;},520);
        });
        window.FastTextExporter={async loadConversation(){return {messages:Array.from({length:mode==='deep'?29:8},(_,i)=>({id:'r'+i,role:'user',summary:'Message '+i}))};}};
        window.jumps.length=0;
      },mode);
      await page.click($('#toggle'));
      await waitInside('[data-id="r1"]');
      await page.click($('[data-id="r1"]'));
      if(mode==='progress'||mode==='deep') {
        const expected=mode==='deep'?9:2;
        await page.waitForSelector('[data-pagecraft-outline-hit][data-message-id="r1"]',{timeout:40000});
        assert.equal(await page.$eval($('#status'),el=>el.dataset.historySteps),String(expected));
        assert.equal(await page.evaluate(()=>historyRanges),expected);
      } else if(mode==='stall') {
        await page.waitForFunction(sel=>document.querySelector(sel).shadowRoot.getElementById('status').dataset.result==='unavailable',{},host);
        assert.equal(await page.evaluate(()=>jumps.length),1,'no retries without an advancing range');
      } else {
        await page.click($('#stop'));
        await new Promise(r=>setTimeout(r,1300));
        assert.equal(await page.evaluate(()=>jumps.length),1,'cancel forbids delayed progression');
        assert.equal(await page.$('[data-pagecraft-outline-hit]'),null);
      }
    }
    console.log('PASS: history loading advances only on new exact IDs, stalls once, and respects cancellation.');
    await page.goto('http://127.0.0.1:'+server.address().port+'/c/history-reprobe');
    await page.evaluate(()=>{
      const box=document.getElementById('native');
      const row=id=>'<div data-virtualized-turn><article data-message-id="'+id+'"><div data-user-message-bubble>'+id+'</div></article></div>';
      const spacer='<div style="height:1250px"></div>';
      const hostScroll=Element.prototype.scrollTo.bind(box);
      box.innerHTML=spacer+row('later')+spacer;
      hostScroll({top:1200,behavior:'instant'});
      let loaded=false;
      box.addEventListener('scroll',()=>{
        if(box.scrollTop>2||loaded)return;
        loaded=true;
        // The host restores the same later viewport while its native
        // list has gained the older row. No progress is visible in the DOM.
        hostScroll({top:1200,behavior:'instant'});
      });
      window.FastTextExporter={async loadConversation(){return {messages:['earlier','middle','later'].map(id=>({id,role:'user',summary:id}))};}};
      window.chrome={runtime:{async sendMessage(req){
        if(req.action==='probe')return {code:loaded?'available':'not-in-list'};
        box.innerHTML=spacer+row('earlier')+row('later')+spacer;
        hostScroll({top:1200,behavior:'instant'});
        return {code:'dispatched'};
      }}};
    });
    await page.click($('#toggle'));
    await waitInside('[data-id="earlier"]');
    await page.click($('[data-id="earlier"]'));
    await page.waitForSelector('[data-pagecraft-outline-hit][data-message-id="earlier"]',{timeout:16000});
    assert.equal(await page.$eval($('#status'),el=>el.dataset.historySteps),'1');
    assert.equal(await page.$eval($('#status'),el=>el.dataset.motion),'native');
    console.log('PASS: one exact native retry after pagination advances behind a restored later viewport.');
    await page.goto('http://127.0.0.1:'+server.address().port+'/c/native-did-not-mount');
    await page.evaluate(()=>{
      const box=document.getElementById('native'), spacer='<div style="height:1250px"></div>';
      const row=id=>'<div data-virtualized-turn><article data-message-id="'+id+'"><div data-user-message-bubble>'+id+'</div></article></div>';
      const hostScroll=Element.prototype.scrollTo.bind(box);
      box.innerHTML=spacer+row('earlier')+spacer;
      hostScroll({top:1150,behavior:'instant'});
      let dispatched=false;
      window.dispatches=0;
      box.addEventListener('scroll',()=>{
        if(dispatched && box.scrollTop<=2) {
          box.innerHTML=spacer+row('target')+row('earlier')+spacer;
          hostScroll({top:1150,behavior:'instant'});
        }
      });
      window.FastTextExporter={async loadConversation(){return {messages:['target','earlier'].map(id=>({id,role:'user',summary:id}))};}};
      window.chrome={runtime:{async sendMessage(req){
        if(req.action==='probe')return {code:'available'};
        dispatched=true; window.dispatches++;
        return {code:'dispatched'};
      }}};
    });
    await page.click($('#toggle'));
    await waitInside('[data-id="target"]');
    await page.click($('[data-id="target"]'));
    await page.waitForSelector('[data-pagecraft-outline-hit][data-message-id="target"]',{timeout:19000});
    assert.equal(await page.evaluate(()=>window.dispatches),1,'the native command must not be repeated');
    assert.equal(await page.$eval($('#status'),el=>el.dataset.historySteps),'1');
    console.log('PASS: a reported native jump that never mounts its target can use one proven history boundary.');
    await page.goto('http://127.0.0.1:'+server.address().port+'/c/pinned-newest');
    await page.evaluate(()=>{
      const box=document.getElementById('native');
      const row=id=>'<div data-virtualized-turn><article style="height:180px" data-message-id="'+id+'"><div data-user-message-bubble>'+id+'</div></article></div>';
      const lead='<div style="height:1250px"></div>', gap='<div style="height:9000px"></div>';
      const hostScroll=Element.prototype.scrollTo.bind(box);
      box.innerHTML=lead+row('before')+gap+row('pinned');
      hostScroll({top:1150,behavior:'instant'});
      let dispatched=false, mounted=false;
      box.addEventListener('scroll',()=>{
        if(dispatched && !mounted && box.scrollTop>1160) {
          mounted=true;box.innerHTML=lead+row('before')+row('target')+gap+row('pinned');
        }
      });
      window.FastTextExporter={async loadConversation(){return {messages:['before','target','pinned'].map(id=>({id,role:'user',summary:id}))};}};
      window.chrome={runtime:{async sendMessage(req){
        if(req.action==='probe')return {code:'available'};
        dispatched=true;return {code:'dispatched'};
      }}};
    });
    await page.click($('#toggle'));
    await waitInside('[data-id="target"]');
    await page.click($('[data-id="target"]'));
    await page.waitForSelector('[data-pagecraft-outline-hit][data-message-id="target"]',{timeout:19000});
    assert.equal(await page.$eval($('#status'),el=>el.dataset.historySteps),'1');
    console.log('PASS: a far pinned newest turn does not mask a gap next to the current viewport.');
    await page.goto('http://127.0.0.1:'+server.address().port+'/c/native-gap');
    await page.evaluate(()=>{
      const box=document.getElementById('native');
      const row=(id,label)=>'<div data-virtualized-turn><article data-message-id="'+id+'"><div data-user-message-bubble>'+label+'</div></article></div>';
      const mount=Element.prototype.scrollTo.bind(box);
      box.innerHTML='<article data-message-id="remote"><div data-user-message-bubble>Remote initial row</div></article><div style="height:2500px"></div>';
      window.FastTextExporter={async loadConversation(){return {messages:['remote','edge','gap-target','between','right'].map(id=>({id,role:'user',summary:id}))};}};
      window.chrome={runtime:{async sendMessage(req){
        if(req.action==='probe')return {code:'available'};
        box.innerHTML='<div style="height:1250px"></div><div data-chatgpt-conversation-selection-target data-thread-find-target>'+row('edge','Boundary')+
          row('right','Far live row').replace('data-virtualized-turn','data-virtualized-turn style="margin-top:2100px"')+'</div>';
        mount({top:700,behavior:'instant'});
        return {code:'dispatched'};
      }}};
      box.addEventListener('scroll',()=>{
        if(box.scrollTop>1330&&!box.querySelector('[data-message-id="gap-target"]')){
          box.querySelector('[data-message-id="right"]').closest('[data-virtualized-turn]').insertAdjacentHTML('beforebegin',row('gap-target','Exact revealed answer'));
        }
      });
      jumps.length=0;
    });
    await page.click($('#toggle'));
    await waitInside('[data-id="gap-target"]');
    await page.click($('[data-id="gap-target"]'));
    await page.waitForSelector('[data-pagecraft-outline-hit][data-message-id="gap-target"]');
    assert.equal(await page.$eval($('#status'),el=>el.dataset.mountBridge),'true');
    assert.equal(await page.evaluate(()=>jumps.length),1,'one measured move after native dispatch failed to mount the exact target');
    await page.goto('http://127.0.0.1:'+server.address().port+'/c/reasoning');
    await page.evaluate(()=>{
      const m=(id,channel,metadata)=>({id,author:{role:'assistant'},channel,metadata});
      window.FastTextExporter={async loadConversation(){return {
        raw:{mapping:{a:{message:m('process','commentary',{reasoning_status:'thinking',reasoning_start_time:12})},
          b:{message:m('final-answer','final',{reasoning_status:'done',reasoning_start_time:12})},
          c:{message:m('public-comment','commentary',{is_thinking_preamble_message:false})},
          d:{message:m('preamble','commentary',{is_thinking_preamble_message:true})},
          e:{message:m('flagged-final','final',{is_thinking_preamble_message:true})},
          f:{message:{id:'tool-image',author:{role:'tool'},channel:'commentary'}}}},
        messages:['process','final-answer','public-comment','preamble','flagged-final','tool-image'].map(id=>({id,role:'assistant',summary:id}))
      };}};
    });
    await page.click($('#toggle'));
    await waitInside('[data-id="final-answer"]');
    assert.equal(await page.$($('[data-id="process"]')),null,'reasoning disclosure is not a jumpable answer');
    assert.equal(await page.$($('[data-id="tool-image"]')),null,'an exported tool image is not a standalone directory reply');
    assert.equal(await page.$($('[data-id="preamble"]')),null,'an explicitly marked thinking preamble is not a reply');
    assert.ok(await page.$($('[data-id="flagged-final"]')),'final replies cannot be removed by the commentary filter');
    assert.ok(await page.$($('[data-id="public-comment"]')),'ordinary commentary is not removed');
    await page.goto('http://127.0.0.1:'+server.address().port+'/c/modern');
    await page.evaluate(()=>{
      const box=document.getElementById('native');
      box.innerHTML='<article data-virtualized-turn data-message-id="slot-only"><button>加载正文</button></article>'+
        '<article data-chatgpt-search-message-ids="new-question old-alternative"><div data-chatgpt-selection-message-id="new-question"><div data-user-message-bubble>新版问题</div></div></article>'+
        '<div style="height:1450px"></div>'+
        '<article data-virtualized-turn><div data-message-id="new-reply"><div data-chatgpt-assistant-response><div data-markdown-text-style="assistant-message">新版回答</div></div></div></article>';
      window.FastTextExporter={async loadConversation(){throw Error('DOM-only');}};
    });
    await page.click($('#toggle'));
    for(const [id,body] of [['new-reply','新版回答'],['new-question','新版问题']]) {
      await page.waitForSelector($('[data-id="'+id+'"]'));
      await page.click($('[data-id="'+id+'"]'));
      const hit=await page.waitForSelector('[data-pagecraft-outline-hit]');
      assert.equal(await hit.evaluate(el=>el.innerText.trim()),body);
      assert.equal(await page.$eval($('#status'),el=>el.dataset.result),'stable');
    }
    assert.equal(await page.$($('[data-id="slot-only"]')),null);
    assert.equal(await page.$($('[data-id="old-alternative"]')),null);
    console.log('PASS: modern question and reply resolve exact bodies; labelled slots and alternative branches do not.');
    for(const [remount,followBottom,sticky=false,docked=false,offscreen=false] of [[false,false],[true,false],[false,true],[false,false,true],[false,false,false,true],[false,false,false,false,true]]) {
      await page.goto('http://127.0.0.1:'+server.address().port+'/c/native-fixture');
      await page.evaluate(({lead, tail, exact, remount, followBottom, sticky, docked, offscreen})=>{
        const box=document.getElementById('native');
        box.innerHTML=lead+'<div id="insertion" style="height:900px"></div>'+tail;
        if(sticky)box.style.scrollPaddingTop='80px';
        const row1=box.firstElementChild, row3=box.lastElementChild;
        window.nativeCalls=[];
        const originalBottom=box.scrollHeight;
        box.addEventListener('wheel',()=>{
          // A second synthetic scroll can invalidate the native list's mounted
          // row. The plugin must not re-center a jump owned by the native list.
          box.querySelector('[data-message-id="target-native"]')?.closest('article')?.remove();
          box.scrollTo({top:originalBottom,behavior:'instant'});
        });
        window.FastTextExporter={async loadConversation(){return {messages:[
          {id:'before-native',role:'user',summary:'继续'},
          {id:'target-native',role:'user',summary:'继续',md:'继续（真正的目标）'},
          {id:'after-native',role:'user',summary:'继续'}
        ]};}};
        const entries=['before-native','target-native','after-native'].map(id=>({turnKey:'t-'+id,turn:{messageIds:[id]}}));
        const list={getRowElement(key){return box.querySelector('[data-turn-key="'+key+'"]');},
          async scrollToKey(key,resolve,options){
            window.nativeCalls.push(key);
            if(options.signal.aborted)return;
            await new Promise(r=>setTimeout(r,110));
            if(options.signal.aborted)return;
            const node=box.querySelector('#insertion');
            node.insertAdjacentHTML('afterend',exact);
            const row=list.getRowElement(key);
            const anchor=resolve(row);
            window.nativePicked=anchor.getAttribute('data-message-id');
            let viewport=box;
            if(remount) {
              viewport=box.cloneNode(false);
              box.replaceWith(viewport);
              viewport.append(...Array.from(box.childNodes));
              window.oldScrollerDetached=!box.isConnected;
            }
            viewport.scrollTo({top:offscreen?0:docked?viewport.scrollHeight:viewport.scrollTop+anchor.getBoundingClientRect().top,behavior:'instant'});
            if(followBottom) {
              window.lateGrowth=0;
              const nativeScroll=viewport.scrollTo.bind(viewport);
              nativeScroll({top:viewport.scrollHeight,behavior:'instant'});
              for(const delay of [200,480])setTimeout(()=>{
                const more=document.createElement('div');
                more.style.height='1600px';
                viewport.append(more);
                window.lateGrowth++;
                nativeScroll({top:viewport.scrollHeight,behavior:'instant'});
              },delay);
              // Return after the last host scroll, as the real adapter can.
              await new Promise(r=>setTimeout(r,1000));
            }

          }};
        const rootState={};
        const root={stateNode:rootState,child:{memoizedProps:{conversationId:'native-fixture',entries,turnListApi:list}}};
        rootState.current=root;
        // The actual project-chat failure exposed the list near the app
        // root, but its mounted row fibers were deeper than the walk budget.
        let deep = root;
        for(let depth=0;depth<230;depth++)deep={return:deep};
        row1.__reactFiber$fixture={return:deep};
        row3.__reactFiber$fixture={return:deep};
        document.body.__reactFiber$shell={return:root};
        // Mock only the Chrome message boundary; execute the actual bounded
        // page-world adapter on a React-shaped native fixture.
        window.chrome={runtime:{sendMessage:req=>window.pagecraftOutlineNative({
          path:req.path,chatId:'native-fixture',messageId:req.messageId,token:req.token,action:req.action})}};
        box.scrollTo({top:box.scrollHeight,behavior:'instant'});
      },{lead:item('before-native','user','继续'),tail:item('after-native','user','继续'),
        exact:item('target-native','user',sticky||docked?'<div style="height:1720px">继续</div>':'继续'),remount,followBottom,sticky,docked,offscreen});
      await page.$eval('#prompt-textarea',el=>el.value='直接定位时保留草稿');
      await page.click($('#toggle'));
      await waitInside('[data-id="target-native"]');
      assert.equal(await page.$('[data-message-id="target-native"]'),null,'exact ID not in DOM before native navigation');
      await page.click($('[data-id="target-native"]'));
      await page.waitForSelector('[data-message-id="target-native"][data-pagecraft-outline-hit]');
      assert.deepEqual(await page.evaluate(()=>window.nativeCalls),['t-target-native']);
      assert.equal(await page.evaluate(()=>window.nativePicked),'target-native');
      await new Promise(resolve=>setTimeout(resolve,1250));
      assert.ok(await page.$eval('[data-message-id="target-native"]',el=>{
        const rect=el.getBoundingClientRect(), box=document.getElementById('native');
        const pad=Number.parseFloat(getComputedStyle(box).scrollPaddingTop)||0;
        return rect.top>=pad-2 && rect.top+Math.min(18,rect.height)<=box.clientHeight;
      }),'native result remains on the exact message after the reveal');
      assert.equal(await page.$eval('#prompt-textarea',el=>el.value),'直接定位时保留草稿');
      assert.equal(await page.$('[data-message-id="before-native"][data-pagecraft-outline-hit]'),null);
      assert.equal(await page.$('[data-message-id="after-native"][data-pagecraft-outline-hit]'),null);
      assert.equal(!!(await page.evaluate(()=>window.oldScrollerDetached)),remount);
      assert.equal(await page.$eval($('[data-id="target-native"]'),el=>el.getAttribute('aria-current')),'true');
      assert.equal(await page.$eval($('#status'),el=>el.dataset.recovered),String(followBottom||sticky||docked||offscreen));
      if(followBottom) {
        assert.equal(await page.evaluate(()=>window.lateGrowth),2);
        const trace=await page.evaluate(()=>window.jumps);
        assert.equal(trace.length,6,'setup, native landing, three host bottom movements, one correction');
        assert.ok(trace.every(a=>!a.masked),'the transcript is never covered');
      }
      console.log('PASS: exact same-label native landing, remount='+remount+', bottom-follow='+followBottom+'.');
    }
    assert.deepEqual(errors,[]);
    console.log('PASS: initially unrendered conversation with no native identity remains untouched.');
    console.log('PASS: floating outline, filters and search, one instant jump, duplicate labels, hidden virtualized lookup and failure/cancel without rollback, untouched composer, dark mode, editor split/full, SPA navigation, and DOM fallback.');
  } finally {await browser.close();server.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});

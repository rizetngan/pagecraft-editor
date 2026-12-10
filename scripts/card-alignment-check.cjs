const assert=require('node:assert/strict'),path=require('node:path'),puppeteer=require('puppeteer-core');
const executablePath=process.env.CHROME_PATH||path.resolve(__dirname,'../../pagecraft-test-browser/chrome-headless-shell-linux64/chrome-headless-shell');
const renderer=path.resolve(__dirname,'../extension/dil-render.js');
const text=(content,props={})=>({type:'text',props,children:[content]});
const arrow={type:'icon',props:{name:'arrow-down'},children:[]};
const tree={type:'card',props:{},children:[text('first paragraph wraps only as usual'),{type:'box',props:{},children:[text('second paragraph'),text('third paragraph')]}, {type:'row',props:{},children:[text('row start'),text('→'),text('row end')]},text('↓',{textAlign:'left'}),arrow]};
(async()=>{
 const browser=await puppeteer.launch({pipe:true,headless:'shell',executablePath,args:['--no-sandbox','--disable-dev-shm-usage','--no-proxy-server']});
 try{
  const page=await browser.newPage();await page.setViewport({width:960,height:680});await page.setContent('<div id="root"></div>');await page.addScriptTag({path:renderer});
  await page.evaluate(tree=>{
   window.events=[];
   ChatExportDilRender.mountLive({card:0,frame:'fixture',editorPreview:true,dil:{code:'DIL.render('+JSON.stringify(tree)+')'}},document,{postMessage:m=>events.push(m)});
  },tree);
  const sels={block:'[data-pc-layout-handle]',panel:'[data-pc-layout-panel]',range:'[data-pc-range-handle]',rangePanel:'[data-pc-range-panel]'};
  const hidden=s=>page.$eval(s,e=>e.hidden);
  assert.equal(await page.$$eval('.row .pc-arrow',e=>e.length),0,'do not promote row connector to a full-width block');
  assert.deepEqual(await page.$$eval('.pc-arrow',els=>els.map(e=>getComputedStyle(e).textAlign)),['center','center']);
  const first='.dil-editor-text[data-dil-text-path="[0,0]"]', second='.dil-editor-text[data-dil-text-path="[1,0,0]"]';
  await page.hover(first);assert.equal(await hidden(sels.block),false);assert.equal(await hidden(sels.panel),true);
  await page.click(first);assert.equal(await hidden(sels.panel),true);
  assert.equal(await page.$eval(first,e=>e.getAttribute('contenteditable')),'plaintext-only');
  const composingStatus=await page.$eval(first,e=>{
   e.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true}));
   return document.querySelector('[data-pc-range-handle]').hidden&&document.querySelector('[data-pc-layout-handle]').hidden;
  });
  assert.equal(composingStatus,true);
  await page.$eval(first,e=>{e.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true}));e.blur();getSelection().removeAllRanges();});
  await page.hover(first);await page.click(sels.block);assert.equal(await hidden(sels.panel),false);
  await page.hover(second);await page.keyboard.down('Shift');await page.click(sels.block);await page.keyboard.up('Shift');
  assert.equal(await page.$$eval('[data-pc-layout-selected]',es=>es.length),2);
  await page.keyboard.press('Escape');assert.equal(await hidden(sels.panel),true);
  await page.evaluate(([first,second])=>{
   const start=document.querySelector(first).firstChild,end=document.querySelector(second).firstChild;
   const range=document.createRange();range.setStart(start,2);range.setEnd(end,5);
   getSelection().removeAllRanges();getSelection().addRange(range);
   end.parentElement.dispatchEvent(new PointerEvent('pointerup',{bubbles:true}));
  },[first,second]);
  await page.waitForFunction(s=>!document.querySelector(s).hidden,{},sels.range);
  assert.equal(await hidden(sels.rangePanel),true);
  await page.click(sels.range);
  assert.equal(await hidden(sels.rangePanel),false);
  await page.evaluate(sel=>[...document.querySelector(sel).querySelectorAll('button')].find(b=>b.textContent==='Center').click(),sels.rangePanel);
  const result=await page.evaluate(()=>({
   transactions:events.filter(e=>e.type==='dil:block-layout').map(e=>e.edits),
   leaves:[...document.querySelectorAll('p[data-pc-layout-type="text"]')].slice(0,3).map(e=>e.style.textAlign),
   structure:document.querySelectorAll('.card>div.box>p').length, 
  }));
  assert.equal(result.transactions.length,1);
  assert.deepEqual(result.transactions[0].map(o=>o.path),[[0],[1,0]]);
  assert.deepEqual(result.leaves,['center','center','']);
  assert.equal(result.structure,2);
  const arrowSelect='.pc-arrow:nth-last-child(2) select[data-pc-arrow]';
  await page.$eval(arrowSelect,el=>{el.value='right';el.dispatchEvent(new Event('change',{bubbles:true}));});
  assert.equal(await page.$eval('.pc-arrow:nth-last-child(2)',e=>getComputedStyle(e).textAlign),'right');
  console.log('PASS: Chromium block handle, Shift batch, IME protection, native range control, one text alignment transaction, standalone and row arrows.');
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});

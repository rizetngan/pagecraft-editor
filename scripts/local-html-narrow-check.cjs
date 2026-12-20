const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const root=path.join(__dirname,'../extension');
const ordinary=Buffer.from('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><style>body{padding:15px;font:16px/1.6 system-ui;color:#222}h1{font-size:22px}p{margin:12px 0}</style><body><h1>本地项目笔记</h1><p id="summary">先在预览中查看，选中正文后可以直接修改。</p><p>使用编辑工具管理选中的区块并保留草稿。</p><h2>这个用于回归测试的长目录标题应当全部显示而且能够自然换行在筛选结果中也能完整显示</h2></body></html>');
const file=process.env.HANDBOOK_FILE;
const payload=file||{name:'简历项目拆解学习手册_复杂场景编辑与使用说明_本地项目笔记验收版本_v1411.html',mimeType:'text/html',buffer:ordinary};
const original=file?fs.readFileSync(file):ordinary;
const server=http.createServer((req,res)=>{
  const name=path.basename(req.url.split('?')[0]);
  if(!['local-html.html','local-html.css','local-html-app.js'].includes(name)){res.writeHead(404).end();return;}
  res.setHeader('content-type',name.endsWith('.js')?'application/javascript':name.endsWith('.css')?'text/css':'text/html; charset=utf-8');res.end(fs.readFileSync(path.join(root,name)));
});
const shots=process.env.LOCAL_HTML_NARROW_SHOTS;
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_BIN,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
  for(const width of [320,720,761,1440]){
   const p=await browser.newPage({viewport:{width,height:650},acceptDownloads:true});
   const errors=[];p.on('pageerror',e=>errors.push(e.message));
   await p.goto('http://127.0.0.1:'+server.address().port+'/local-html.html');
   assert.equal(await p.locator('#close').isVisible(),false);
   await p.locator('#file').setInputFiles(payload);
   const frame=p.frameLocator('#preview');
   await frame.locator('[data-lh-node]').first().waitFor();
   const n=p.locator('#narrowMode'),a=p.locator('#canvas'),e=p.locator('#toolsPane');
   const close=p.locator('#close');
   async function save(){await p.locator('#output').click();const [download]=await Promise.all([p.waitForEvent('download'),p.locator('#save').click()]);return fs.readFileSync(await download.path());}
   assert.equal(await a.isVisible(),true);assert.equal(await e.isVisible(),false);
   const outline=p.locator('#outline');
   if(width<=920){
    assert.equal(await close.evaluate(x=>x.parentElement.id),'documentName');
    const nameBox=await p.locator('#fileName').boundingBox();
    assert(nameBox.height<85);if(!file)assert(nameBox.width>=190);
    const suffix=p.locator('.file-extension');
    assert.equal(await suffix.evaluate(x=>x.getClientRects().length),1);
   }
   if(width>=720){assert.equal(await outline.isVisible(),true);assert((await p.locator('#find').boundingBox()).width>145);}
   if(width===761&&shots)await p.screenshot({path:path.join(shots,'local-761-filename.png')});
   if(width<=760){
    assert.equal(await n.isVisible(),true);
    assert.equal(await close.evaluate(x=>x.parentElement.id),'documentName');
    const [nameBox,closeBox]=await Promise.all([p.locator('#fileName').boundingBox(),close.boundingBox()]);
    assert(closeBox.x>=nameBox.x+nameBox.width&&closeBox.x+closeBox.width<=width&&Math.abs(nameBox.y-closeBox.y)<=4);

    if(width===320){
      assert.equal(await outline.isVisible(),false);
      if(shots)await p.screenshot({path:path.join(shots,'local-320-preview.png')});
      await n.locator('#viewOutline').click();
      assert.equal(await a.isVisible(),false);assert.equal(await outline.isVisible(),true);
      assert.equal(await p.evaluate(()=>document.activeElement.id),'find');
      const search=p.locator('#find');assert((await search.boundingBox()).width>250);
      const first=outline.locator('.item').first();
      if(!file){
        const short=outline.getByRole('button',{name:'本地项目笔记',exact:true});
        const long=outline.getByRole('button',{name:/这个用于回归测试的长目录标题/});
        assert((await short.boundingBox()).height<(await long.boundingBox()).height);
        await search.fill('本地项目笔记');assert.equal(await outline.locator('.item').count(),1);await search.fill('');
      }
      if(shots)await p.screenshot({path:path.join(shots,'local-320-outline.png')});
      await first.click();
      assert.equal(await a.isVisible(),true);assert.equal(await outline.isVisible(),false);
      assert.equal(await n.locator('#viewPreview').getAttribute('aria-pressed'),'true');
      await p.setViewportSize({width:320,height:220});
      await p.locator('#preview').evaluate(x=>x.scrollIntoView({block:'start'}));
      assert(await p.evaluate(()=>{const f=document.querySelector('#preview').getBoundingClientRect();return scrollY>0&&f.height>=160&&f.y<100&&f.bottom>170;}));
      if(shots)await p.screenshot({path:path.join(shots,'local-320x220-preview-scroll.png')});
      await p.setViewportSize({width:320,height:650});await p.evaluate(()=>scrollTo(0,0));
    }
    const item=frame.locator('[data-lh-node]').first();await item.click();
    await n.locator('#viewEdit').click(); assert.equal(await a.isVisible(),false);assert.equal(await e.isVisible(),true);
    assert.equal(await n.locator('#viewEdit').getAttribute('aria-pressed'),'true');
    assert.equal(await p.locator('#remember').isVisible(),true);
    const [ol,eb]=await Promise.all([p.locator('#outline').boundingBox(),e.boundingBox()]);
    if(width===320)assert(ol===null&&eb.x===0&&eb.width===width,'editor uses the full content width');
    else assert(eb.x>=ol.x+ol.width-1&&eb.x+eb.width<=width,'editor occupies content column rather than overlaying preview/outline');
    if(width===320&&shots)await p.screenshot({path:path.join(shots,'local-320-edit.png'),clip:{x:0,y:0,width,height:645}});
    await p.locator('#locate').click();assert.equal(await a.isVisible(),true);assert.equal(await e.isVisible(),false);
    assert.equal(await p.evaluate(()=>document.activeElement.id),'viewPreview');
    assert.equal(await n.locator('#viewPreview').getAttribute('aria-pressed'),'true');
    await n.locator('#viewEdit').click();await p.locator('#hideEditor').click();
    assert.equal(await a.isVisible(),true);assert.equal(await e.isVisible(),false);
    assert.deepEqual(await save(),original);
    if(width===320&&!file){
      const summary=frame.locator('#summary');
      await summary.click();
      await summary.evaluate(node=>{const r=node.ownerDocument.createRange();r.selectNodeContents(node);const sel=node.ownerDocument.getSelection();sel.removeAllRanges();sel.addRange(r);});
      await p.keyboard.insertText('编辑后的草稿');
      await n.locator('#viewEdit').click();
      await p.locator('#remember').check();
      await p.locator('#status').getByText('草稿已保留在此浏览器。').waitFor();
      assert.match((await save()).toString(),/编辑后的草稿/);
    }
   }else{
    assert.equal(await n.isVisible(),false);assert.equal(await close.evaluate(x=>x.parentElement.id),width>920?'fileActions':'documentName');
    await p.locator('#toggleEditor').click();assert.equal(await a.isVisible(),true);assert.equal(await e.isVisible(),true);
    await p.setViewportSize({width:320,height:650});
    await n.waitFor({state:'visible'});
    assert.equal(await n.isVisible(),true);assert.equal(await close.evaluate(x=>x.parentElement.id),'documentName');
    assert.equal(await a.isVisible(),false);assert.equal(await e.isVisible(),true);
    await p.setViewportSize({width:1440,height:650});
    await n.waitFor({state:'hidden'});
    assert.equal(await a.isVisible(),true);assert.equal(await e.isVisible(),true);
   }
   await close.click(); assert.equal(await p.locator('#empty').isVisible(),true);
   assert.equal(await close.isVisible(),false);assert.equal(await n.isVisible(),false);
   if(width===320&&!file){
     await p.reload();await p.locator('#restore').click();await frame.locator('#summary').getByText('编辑后的草稿').waitFor();
     assert.equal(await n.locator('#viewPreview').getAttribute('aria-pressed'),'true');
     assert.equal(await p.locator('#remember').isChecked(),true);
   }
   assert.deepEqual(errors,[]);
   await p.close();
  }
  if(file)assert.deepEqual(fs.readFileSync(file),original);
  console.log('PASS: 320/720/761/1440 local layout, directory selection, short viewport, adjacent close, no-op export, locate, draft recovery and desktop split.');
 }finally{if(browser)await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

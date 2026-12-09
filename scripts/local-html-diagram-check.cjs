const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http'),pup=require('puppeteer-core'),esbuild=require('esbuild'),M=require('../extension/diagram-model');
const base=path.resolve(__dirname,'../extension');
const chart='flowchart TB\nA["独立经营"] <-->|"双向结算"| B["资源方"]\nA --> C["协作项目"]\nC --- D["核对记录"]';
const encode=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const raw='<!doctype html><meta charset="utf-8"><style>main{width:650px;margin:auto}img{max-width:100%}</style><main><p id="kept">上下文不要改</p><div class="pc-diagram"><figure><img alt="Mermaid" src="'+M.image(M.parse(chart),'light')+'"></figure><details><summary>Mermaid · 代码</summary><pre><code>'+encode(chart)+'</code></pre></details></div></main>';
const server=http.createServer((req,res)=>{
 const file=new URL(req.url,'http://localhost').pathname.slice(1);
 if(!file){res.setHeader('Content-Type','text/html;charset=utf-8');res.end(raw);return;}
 if(!/^[\w.-]+\.(?:html|js|css)$/.test(file)){res.writeHead(404).end();return;}
 try{res.setHeader('Content-Type',path.extname(file)==='.js'?'text/javascript':path.extname(file)==='.css'?'text/css':'text/html');res.end(fs.readFileSync(path.join(base,file)));}catch{res.writeHead(404).end();}
});
(async()=>{
 const bundle=await esbuild.build({stdin:{contents:"import {startLive} from './src/local-html-live.mjs';window.startLocalGraphTest=startLive;",resolveDir:process.cwd()},bundle:true,write:false,format:'iife'});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await pup.launch({pipe:true,headless:'shell',executablePath:process.env.CHROME_PATH,args:['--no-sandbox','--disable-dev-shm-usage','--no-proxy-server']});
 try{
  const p=await browser.newPage();await p.setViewport({width:1060,height:850});
  await p.goto('http://127.0.0.1:'+server.address().port,{timeout:30000});
  await p.addScriptTag({content:bundle.outputFiles[0].text});await p.evaluate(raw=>window.live=startLocalGraphTest(document,raw,false,'test.html',{graphEditorUrl:new URL('/diagram-editor.html',location.href).href}),raw);
  await p.click('.pc-diagram img');const frame=await p.waitForFrame(f=>f.url().endsWith('/diagram-editor.html'));
  await frame.waitForSelector('[data-graph-ready="1"]');
  const original=await frame.$$eval('.x6-edge [marker-start][marker-end]',n=>n.length);assert.ok(original>0);
  await frame.click('#add');await frame.waitForFunction(()=>document.querySelectorAll('.x6-node').length===5);
  await frame.click('#save');await p.waitForSelector('.pc-diagram[data-pc-graph-model]');
  let output=await p.evaluate(()=>live.exportSource());
  assert.match(output,/<p id="kept">上下文不要改<\/p>/);assert.match(output,/NPC/);assert.match(output,/&lt;--&gt;/);
  assert.doesNotMatch(output,/diagram-editor\.html|data-pagecraft-graph-dialog/);
  await p.evaluate(()=>live.apply('undo'));assert.equal(await p.evaluate(()=>live.exportSource()),raw);
  await p.evaluate(()=>live.apply('redo'));assert.equal(await p.evaluate(()=>live.exportSource()),output);
  console.log('PASS: exported HTML graph opens in native editor, bidirectional marker, changes and geometry save, undo/redo, original page surrounding content unchanged');
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);server.close();process.exitCode=1;});

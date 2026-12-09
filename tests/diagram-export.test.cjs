const assert = require('node:assert/strict');
const fs=require('node:fs');
const {test}=require('node:test');
const {JSDOM, VirtualConsole}=require('jsdom');
const read = name => fs.readFileSync(require.resolve('../extension/'+name),'utf8');
const fence = src => ['```mermaid',src,'```'].join('\n');
const graph='flowchart TB\nA["产品试用<br/>获得首次购买家庭"] --> B["选择方向"]\nB --> C["阅读"]\nB --> D["练习"]\nC --> E["回顾"]\nD --> E';
test('Mermaid vector, original code, offline formats and syntax fallback', {timeout:120000}, async () => {
 const messages=[];
 const dom=new JSDOM('<!doctype html><body></body>',{runScripts:'outside-only',pretendToBeVisual:true,virtualConsole:new VirtualConsole()});
 const w=dom.window;
 try {
  // JSDOM has no layout engine. Real sizes are exercised separately by diagram-check.cjs.
  w.SVGElement.prototype.getBBox=function(){return {x:0,y:0,width:Math.max(20,(this.textContent||'').length*14),height:Math.max(18,this.querySelectorAll?.('tspan')?.length*18||18)};};
  w.SVGElement.prototype.getComputedTextLength=function(){return (this.textContent||'').length*14;};
  w.TextEncoder=TextEncoder;w.TextDecoder=TextDecoder;
  w.postMessage=data=>{if(data?.type==='pagecraft-diagram-result')messages.shift()?.(data.svg);};
  w.eval(read('diagram-render.js'));
  let finished=Promise.resolve();
  function runtime(source, theme) {
   const result=finished.then(()=>new Promise(resolve=>{
    messages.push(resolve);
    w.dispatchEvent(new w.MessageEvent('message',{source:w,data:{type:'pagecraft-diagram-render',source,theme}}));
   }));
   finished=result.catch(()=>{});
   return result;
  }
  const svg=await runtime(graph,'light');
  assert.ok(svg,'renders valid Mermaid');
  for(const label of ['产品试用','选择方向','阅读','练习','回顾']) assert.ok(svg.includes(label),label);
  assert.equal((svg.match(/data-edge="true"/g)||[]).length || (svg.match(/edge-thickness-normal/g)||[]).length,5);
  const night = await runtime(graph,'dark');
  assert.ok(night, 'renders dark Mermaid');
  for (const [image, palette] of [[svg, ['#edf5fd','#163d63','#647b93']], [night, ['#0c2d4d','#b8ddff','#8b9eb4']]]) {
    const tree = new w.DOMParser().parseFromString(image,'image/svg+xml');
    const svgText = image.toLowerCase();
    for (const color of palette) assert.ok(svgText.includes(color), color);
    assert.ok(tree.querySelector('g.node rect[rx="13"]'), 'normal nodes are rounded');
    assert.ok(!svgText.includes('drop-shadow('), 'no baked-in shadow');
    const node = [...tree.querySelectorAll('g.node')].find(n => n.textContent.includes('产品试用'));
    assert.ok(node?.textContent.includes('获得首次购买家庭'), 'label text survives');
    assert.equal(tree.querySelectorAll('g.node').length, 5);
  }
  const invalid='flowchart ???';
  assert.equal(await runtime(invalid,'dark'),null);
  w.PageCraftDiagram={render:async (source,theme)=>source===graph?'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(theme==='dark'?night:svg):null};
  for(const name of ['locales/en.js','i18n.js','marked.min.js','dil-render.js','html-export.js','pdf-export.js']) w.eval(read(name));
  const item={id:'answer',role:'assistant',md:[fence(graph),fence(invalid),'```js\nconsole.log(1)\n```'].join('\n\n')};
  for(const mode of ['single','folder','preview']){
   const input={title:'Demo',form:mode==='folder'?'folder':'single',theme:mode==='folder'?'dark':'light',items:[item],assets:[]};
   if(mode==='preview'){input.editorPreview=true;input.items=[{...item,editorBlocks:[{id:'one',kind:'code',raw:fence(graph)},{id:'two',kind:'code',raw:fence(invalid)}]}];}
   const out=await w.ChatExportHtml.build(input);
   const d=new JSDOM(out.html).window;
   try {
    assert.equal(d.document.querySelectorAll('.pc-diagram img').length,1,mode);
    assert.ok(decodeURIComponent(d.document.querySelector('.pc-diagram img').src).includes(mode==='folder'?'#0c2d4d':'#edf5fd'), mode);
    assert.equal(d.document.querySelector('.pc-diagram code').textContent,graph,mode);
    assert.equal(d.document.querySelectorAll('code.language-mermaid')[1].textContent,invalid,mode);
    if(mode!=='preview')assert.equal(d.document.querySelector('code.language-js').textContent,'console.log(1)');
   } finally {d.close();}
  }
  // The PDF's iframe is a separate document in Chrome; a DOM test checks it picks the graph.
  const pending=w.ChatExportPdf.render({theme:'dark',md:'# Demo\n\n## ChatGPT\n\n'+item.md},w.document);
  for(let i=0;i<10&&!w.document.querySelector('img[alt="Mermaid"]');i++)await new Promise(r=>setTimeout(r,0));
  const image=w.document.querySelector('img[alt="Mermaid"]');
  assert.ok(image?.src.startsWith('data:image/svg+xml'), 'PDF inserts vector image');
  assert.ok(decodeURIComponent(image.src).includes('#0c2d4d'), 'PDF uses the selected theme');
  assert.match(w.document.querySelector('#pdf-doc pre code').textContent,/flowchart \?\?\?/);
  image.dispatchEvent(new w.Event('load'));
  await pending;
 } finally {w.close();}
});

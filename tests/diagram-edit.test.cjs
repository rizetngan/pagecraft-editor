const assert=require('node:assert/strict');
const {test}=require('node:test');
const {JSDOM}=require('jsdom');
const fs=require('node:fs');
const Graph=require('../extension/diagram-model');
const render=require('../extension/dil-render');
const fixture='flowchart TB\nA["首款图书<br/>开始"] --> B["达人矩阵"]\nA --> C["自营渠道"]\nA --> D["发行"]\nA --> E["学习合作"]\nB --> F["持续服务"]\nC --> F\nD --> F\nE --> F';
test('editable flowchart keeps all four branches, labels and layout after local save',()=>{
 const g=Graph.parse(fixture);
 assert.equal(g.nodes.length,6);assert.equal(g.edges.length,8);
 assert.equal(g.nodes[0].label,'首款图书\n开始');
 assert.equal(new Set(g.nodes.slice(1,5).map(n=>n.y)).size,1);
 g.nodes[1].label='更改「达人」 & <渠道>\n二行';
 g.nodes[1].x+=39;
 g.edges[0].vertices=[{x:251,y:149},{x:271,y:149}];
 const copy=Graph.clean(JSON.parse(JSON.stringify(g)));
 assert.deepEqual(copy,g);
 const svg=Graph.svg(copy,'dark');assert.ok(svg.includes('#102b46'));assert.ok(!svg.includes('<渠道>'));assert.match(svg,/251 149|251 142/);
 const roundtrip=Graph.parse(Graph.sourceOf(Graph.toFence(copy)));
 assert.equal(roundtrip.nodes[1].label,g.nodes[1].label);
 assert.equal(roundtrip.edges.length,g.edges.length);
 assert.ok(Graph.parse('flowchart TB\nA --> B\nB --> A').edges[1].vertices.length,'feedback edge is retained and routed outside the nodes');
 assert.equal(Graph.parse('flowchart TB\nsubgraph G\nA --> B\nend'),null,'unsupported subgraphs fall back');
 assert.equal(Graph.parse('sequenceDiagram\nA ->> B: hi'),null);
});
test('graph preview button, theme and persisted geometry share an export path',async()=>{
 const dom=new JSDOM('<!doctype html><body></body>',{runScripts:'outside-only'}),w=dom.window;
 try{
  for(const name of ['locales/en.js','i18n.js','marked.min.js','dil-render.js','diagram-model.js','html-export.js','editor-workbench.js'])
   w.eval(fs.readFileSync(require.resolve('../extension/'+name),'utf8'));
  const original=['```mermaid',fixture,'```'].join('\n'),draft=w.ChatExportEditor.createDraft({items:[{id:'m',role:'assistant',md:original}]});
  const block=draft.blocksByMessage.m[0],model=w.PageCraftGraph.parse(fixture);model.nodes[1].x+=170;model.nodes[1].label='已修改';
  block.diagram=model;block.diagramOriginalRaw=original;block.raw=w.PageCraftGraph.toFence(model);block.diagramSourceRaw=block.raw;
  const items=w.ChatExportEditor.composeHtmlItems(draft),img=w.PageCraftGraph.image(model,'dark');
  assert.equal(block.diagramOriginalRaw,original);
  for(const preview of [true,false]){
   const out=await w.ChatExportHtml.build({items,form:'single',theme:'dark',editorPreview:preview});
   const exported=new JSDOM(out.html);
   try{assert.equal(exported.window.document.querySelector('.pc-diagram img')?.src,img);assert.equal(!!exported.window.document.querySelector('[data-pc-edit-diagram]'),preview);}finally{exported.window.close();}
  }
  block.raw=original;assert.equal(w.ChatExportEditor.composeHtmlItems(draft)[0].editorBlocks[0].diagram,null);
 } finally {w.close();}
});
test('standalone arrow defaults to center and records explicit alignment independently',()=>{
 const tree={type:'box',props:{},children:[{type:'text',props:{},children:['intro ↓ text']},{type:'text',props:{textAlign:'left'},children:['↓']},{type:'col',props:{},children:[{type:'icon',props:{name:'arrow-down'},children:[]}]}]};
 const aligned=render.applyVisualEdits(tree,[{type:'set-arrow-align',path:[1],align:'right'}]);
 assert.match(render.toHtml(tree),/<p class="t flow-arrow">↓<\/p>/);
 const html=render.toHtml(aligned,{live:true,editorPreview:true});
 assert.match(html,/style="text-align:right"/);assert.match(html,/data-pc-arrow="\[1\]"/);
 assert.match(html,/data-pc-arrow="\[2\]"/);
 assert.equal(tree.children[1].props.pagecraftArrowAlign,undefined);
});
test('document preset refits a seven-stage horizontal flow without changing its relationships',()=>{
 const source=['flowchart LR','A["首购专项图书"] --> B["获取家长用户"]','B --> C["APP 学习服务"]','C --> D["私域智能体持续连接"]','D --> E["后续专项图书复购"]','D --> F["每月期刊＋数字会员"]','E --> G["长期家庭收入"]','F --> G','G --> H["长期经营利润与用户资产"]'].join('\n');
 const initial=Graph.parse(source), saved=Graph.clean(initial);
 assert.equal(initial.dir,'LR');
 assert.ok(Graph.bounds(initial).w>1000);
 const page=Graph.applyLayout(initial,'auto',720);
 assert.equal(page.dir,'TB');
 assert.ok(Graph.bounds(page).w<=720);
 assert.deepEqual(initial,saved,'selecting a new layout must not overwrite manually positioned input');
 const semantics=g=>g.edges.map(({id,source,target,label,style,direction})=>[id,source,target,label,style,direction]);
 assert.deepEqual(semantics(page),semantics(initial));
 assert.deepEqual(page.nodes.map(n=>n.label),initial.nodes.map(n=>n.label));
 assert.equal(Graph.applyLayout(page,'horizontal').dir,'LR');
 assert.equal(Graph.applyLayout(initial,'vertical').dir,'TB');
 assert.equal(Graph.applyLayout(Graph.parse('flowchart LR\nA --> B'),'auto',720).dir,'LR');
 assert.match(Graph.svg(page,'dark'),/#102b46/);
 assert.deepEqual(Graph.clean(JSON.parse(JSON.stringify(page))),page);
});
test('editing preserves labelled bidirectional and unarrowed connectors as single edges',()=>{
 const source='flowchart TB\nA["公司"] <-->|"市场化结算"| B["产业资源"]\nA---C["产品"]';
 const fence=String.fromCharCode(96).repeat(3);
 assert.equal(Graph.sourceOf(fence+'\n'+source+'\n'+fence),source);
 assert.equal(Graph.sourceOf(fence+'plaintext\n'+source+'\n'+fence),source);
 assert.equal(Graph.sourceOf(fence+'javascript\n'+source+'\n'+fence),null);
 const g=Graph.parse(source);
 assert.deepEqual(g.edges.map(e=>[e.source,e.target,e.label,e.direction]),[['A','B','市场化结算','both'],['A','C','','none']]);
 const layout=Graph.applyLayout(g,'horizontal');
 const svg=Graph.svg(layout,'dark');
 assert.equal((svg.match(/marker-start=/g)||[]).length,1);
 assert.equal((svg.match(/marker-end=/g)||[]).length,1);
 assert.match(svg,/orient="auto-start-reverse"/);
 const serialized=Graph.toFence(layout);
 assert.match(serialized,/A <-->\|市场化结算\| B/);
 assert.match(serialized,/A --- C/);
 assert.deepEqual(Graph.parse(Graph.sourceOf(serialized)).edges.map(e=>e.direction),['both','none']);
});

const assert=require('node:assert/strict');
const {test}=require('node:test');
const {JSDOM}=require('../scripts/i18n-env.cjs');
const {runExport}=require('../scripts/edge-harness.cjs');
const Editor=require('../extension/editor-workbench.js');
const {raw,setup,svgTheme,graph}=require('./theme-html-fixture.cjs');
test('standalone theme HTML uses the exact existing export pipeline: both entries, no impact on ZIP or normal HTML',async()=>{
 for(const direct of [true,false]){
  const r=await runExport(raw,{mode:'html-theme',direct,storage:{'chatExport.htmlForm':'"folder"'},setup,
   beforeEditorExport(draft){draft.theme='dark'}});
  assert.deepEqual(r.errors,[]);
  assert.match(r.filename||'',/\.light-dark\.html$/);
  assert.equal(r.files.size,0,'single HTML even with ZIP configured');
  const dom=new JSDOM(r.html,{runScripts:'outside-only'});
  try {
   const w=dom.window,d=w.document,data=JSON.parse(d.getElementById('export-data').textContent);
   const button=d.querySelector('.pc-export-theme'),img=d.querySelector('.pc-diagram img');
   assert.ok(button);assert.equal(data.switchableTheme,true);assert.equal(data.editorPreview,false);
   if(!direct)assert.equal(d.documentElement.dataset.theme,'dark');
   assert.equal(img.dataset.pcLight,svgTheme('light'));assert.equal(img.dataset.pcDark,svgTheme('dark'));
   const card=data.messages.find(m=>m.diagrams);
   assert.equal(card.diagrams.light[graph],svgTheme('light'));assert.equal(card.diagrams.dark[graph],svgTheme('dark'));
   assert.deepEqual([...d.querySelectorAll('.card-static img[data-pc-dark]')].map(i=>i.dataset.pcDark),[svgTheme('dark')]);
   assert.equal(d.querySelector('.pc-diagram details').open,false);
   d.querySelector('.pc-diagram details').open=true;
   w.eval([...d.scripts].find(s=>s.textContent.startsWith('(function pageController')).textContent);
   const start=d.documentElement.dataset.theme;
   button.click();assert.notEqual(d.documentElement.dataset.theme,start);
   assert.equal(img.src,svgTheme(d.documentElement.dataset.theme));
   button.click();assert.equal(d.documentElement.dataset.theme,start);assert.ok(d.querySelector('.pc-diagram details').open);
   assert.match(d.querySelector('main').textContent,/Demo body/);
  }finally{dom.window.close();}
 }
 for(const form of ['single','folder']){
  const regular=await runExport(raw,{html:form,setup});
  assert.match(regular.filename||'',form==='single'?/\.html$/:/\.html\.zip$/);
  const dom=new JSDOM(regular.html);
  try {
   const d=dom.window.document,data=JSON.parse(d.getElementById('export-data').textContent);
   assert.equal(d.querySelector('.pc-export-theme'),null);
   assert.equal(d.querySelector('img[data-pc-dark]'),null);
   assert.equal(data.switchableTheme,undefined);
  }finally{dom.window.close();}
 }
});
test('the real workbench menu offers the standalone theme format beside standard HTML',async()=>{
 const dom=new JSDOM('',{url:'https://chatgpt.com/c/theme-menu'});
 const doc=globalThis.document,media=globalThis.matchMedia;
 globalThis.document=dom.window.document;globalThis.matchMedia=()=>({matches:false});
 let editor;
 try{
  const draft=Editor.createDraft({title:'A',url:'https://chatgpt.com/c/theme-menu',items:[{id:'m',role:'assistant',md:'text'}]});
  let call;
  editor=Editor.mount(draft,{onExport:(kind,draft)=>{call={kind,draft}},renderPreview:async()=>''});
  const ui=dom.window.document.querySelector('[data-archive-owned="editor-workbench"]').shadowRoot;
  ui.querySelector('[data-action="export-toggle"]').click();
  assert.ok(ui.querySelector('[data-kind="html"]'));
  ui.querySelector('[data-kind="html-theme"]').click();
  assert.equal(call?.kind,'html-theme');
 }finally{editor?.close();globalThis.document=doc;globalThis.matchMedia=media;dom.window.close();}
});


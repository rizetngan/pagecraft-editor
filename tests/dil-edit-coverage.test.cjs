const {test}=require('node:test'),assert=require('node:assert/strict');
require('../scripts/i18n-env.cjs');
const R=require('../extension/dil-render.js');
const n=(type,props={},children=[])=>({type,props,children});
const tree=n('card',{},[
 n('text',{color:'success'},['约 ',73,' 万个']),
 n('pressable',{},[n('title',{},['可展开'])]),
 n('future-metric',{label:'试点进展',value:1302,items:[{label:'复核明细',value:46}],href:'https://example.com/'},[]),
 n('segmented-control',{options:['baseline',{value:8,label:'计划'}],value:'baseline'}),
 n('chart',{data:[{month:'首月',sales:-2}],xAxis:'month',series:[{dataKey:'sales',label:'净增长',color:'#168949'}]}),
 n('code-block',{value:'let n = 73'}),
]);
const field=(path,nodeType,keys,value,kind)=>({type:'set-display-prop',path,field:{nodeType,keys,kind},value});
test('numbers, interactive labels, known props and unknown metric captions expose stable preview text targets only',()=>{
 const preview=R.toHtml(tree,{editorPreview:true,live:true});
 assert.match(preview,/data-dil-text-path="\[0,1\]">73<\/span>/);
 assert.match(preview,/data-dil-text-path="\[1,0,0\]" data-dil-interactive-text="1"/);
 for(const label of ['试点进展','1302','复核明细','46','baseline','净增长','let n = 73'])assert.ok(preview.includes('>'+label+'</span>'),label);
 assert.doesNotMatch(R.toHtml(tree,{live:true}),/data-dil-text-(path|field)|pc-edit-fields/);
});
test('display edits update Markdown and HTML, preserve action keys, and do not alter source/style',()=>{
 const edited=R.applyVisualEdits(tree,[
  {type:'set-text-node',path:[0,1],value:'1,302'},
  field([2],'future-metric',['value'],'2,345 万'),
  field([2],'future-metric',['items',0,'label'],'已经复核'),
  field([3],'segmented-control',['options',0],'基线','option-label'),
  field([4],'chart',['data',0,'sales'],'-3.25','number'),
  field([4],'chart',['data',0,'sales'],'不应改变数值','number'),
  field([4],'chart',['series',0],'净变化','series-label'),
  field([4],'chart',['series',0,'color'],'red'),
  field([2],'future-metric',['href'],'https://not-used.example/'),
  field([5],'code-block',['value'],'let n = 84'),
 ]);
 assert.equal(tree.children[0].children[1],73);
 assert.equal(edited.children[0].props.color,'success');
 assert.deepEqual(edited.children[3].props.options[0],{value:'baseline',label:'基线'});
 assert.equal(edited.children[2].props.href,'https://example.com/');
 assert.equal(edited.children[4].props.series[0].color,'#168949');
 const html=R.toHtml(edited,{live:true}),markdown=R.toMarkdown(edited);
 for(const result of [html,markdown])for(const word of ['1,302','2,345 万','已经复核','基线','-3.25','净变化','let n = 84'])assert.ok(result.includes(word),word);
});
test('edits after moving a component are replayed in order rather than merged into an older path',()=>{
 const edited=R.applyVisualEdits(tree,[
  {type:'set-text-node',path:[0,1],value:'73 revised'},
  {type:'edit-card-sibling',path:[0],expectedType:'text',action:'move',to:1},
  {type:'set-text-node',path:[1,1],value:'80 revised'},
 ]);
 assert.equal(edited.children[0].type,'pressable');
 assert.equal(edited.children[1].children[1],'80 revised');
});
test('workbench records visual field edits as one undoable transaction and reuses it for both HTML exports',async()=>{
 const Editor=require('../extension/editor-workbench.js'),{JSDOM}=require('../scripts/i18n-env.cjs');
 const dom=new JSDOM('',{url:'https://chatgpt.com/c/field-test'}),saved=global.document;
 global.document=dom.window.document;
 const code='DIL.render('+JSON.stringify(tree)+')';
 const draft=Editor.createDraft({items:[{id:'field',role:'assistant',md:'\0CARD:0\0',dil:{code},segments:[{kind:'card',tree}]}]});
 let ui;
 try {
  const exported=[];ui=Editor.mount(draft,{onExport:(kind,d)=>exported.push([kind,JSON.parse(JSON.stringify(d.items[0].dil.visualEdits||[]))])});
  const sh=global.document.querySelector('[data-archive-owned="editor-workbench"]').shadowRoot,frame=sh.querySelector('#frame');
  const blockId=draft.blocksByMessage.field.find(b=>b.kind==='card').id;
  const send=(type,body={})=>dom.window.dispatchEvent(new dom.window.MessageEvent('message',{source:frame.contentWindow,data:{type:'chat-export:'+type,id:'field',blockId,...body}}));
  send('preview-ready');
  const op=field([2],'future-metric',['value'],'1,400');delete op.field.kind;
  send('dil-edit-text',{path:op.path,field:op.field,value:'1,4'});
  send('dil-edit-text',{path:op.path,field:op.field,value:op.value});
  send('dil-edit-text-blur');
  sh.querySelector('[data-kind="html"]').click();await Promise.resolve();assert.deepEqual(exported.pop(),['html',[op]]);
  sh.querySelector('[data-action="undo"]').click();
  sh.querySelector('[data-kind="html"]').click();await Promise.resolve();assert.deepEqual(exported.pop(),['html',[]]);
  sh.querySelector('[data-action="redo"]').click();
  sh.querySelector('[data-kind="html-theme"]').click();await Promise.resolve();assert.deepEqual(exported.pop(),['html-theme',[op]]);
  assert.equal(draft.items[0].dil.code,code);
 }finally{ui?.close();global.document=saved;dom.window.close();}
});

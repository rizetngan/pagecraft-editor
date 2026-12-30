const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),{JSDOM}=require('jsdom');
const dir=path.join(__dirname,'../extension'),manifest=require('../extension/manifest.json');
function service({inject=async()=>[] }={}){
 let installed,listener;const calls=[];
 const tabs=[{id:3,url:'https://chatgpt.com/c/test-chat'},{id:4,url:'https://chat.openai.com/c/other-chat'}];
 const chrome={runtime:{getManifest:()=>manifest,onInstalled:{addListener(fn){installed=fn}},onMessage:{addListener(fn){listener=fn}}},commands:{onCommand:{addListener(){}}},tabs:{query:async()=>tabs,get:async id=>tabs.find(t=>t.id===id)},scripting:{executeScript:async args=>{calls.push(JSON.parse(JSON.stringify(args)));return inject(args)}},storage:{local:{get:async()=>({})}}};
 const context=vm.createContext({chrome,URL,importScripts(...files){for(const file of files)vm.runInContext(fs.readFileSync(path.join(dir,file),'utf8'),context);}});
 vm.runInContext(fs.readFileSync(path.join(dir,'background.js'),'utf8'),context);
 return{calls,install:installed,send:(message,sender)=>new Promise(resolve=>{if(listener(message,sender,resolve)!==true)resolve(null)})};
}
const sender={tab:{id:3},url:'https://chatgpt.com/c/test-chat',frameId:0,documentId:'doc-3'};
test('extension upgrade injects MAIN bridge before isolated directory in existing ChatGPT tabs',async()=>{
 const s=service();await s.install();
 for(const id of [3,4]){
  const calls=s.calls.filter(c=>c.target.tabId===id);
  assert.equal(calls.length,2);assert.equal(calls[0].world,'MAIN');assert.deepEqual(calls[0].files,['outline-native-host.js']);
  assert.notEqual(calls[1].world,'MAIN');assert.ok(calls[1].files.includes('conversation-outline.js'));
 }
});
test('bridge recovery is bound to the exact active top-level document and fixed local bundle',async()=>{
 const s=service({inject:async()=>[{frameId:0,documentId:'doc-3'}]});
 assert.equal((await s.send({type:'outline:native-ensure',conversationId:'test-chat'},sender)).code,'ready');
 assert.deepEqual(s.calls,[{target:{tabId:3,documentIds:['doc-3']},files:['outline-native-host.js'],world:'MAIN'}]);
 for(const invalid of [{...sender,frameId:1},{...sender,documentId:undefined},{...sender,tab:{id:4}},{...sender,url:'https://example.com/c/test-chat'}]){
  const r=await s.send({type:'outline:native-ensure',conversationId:'test-chat'},invalid);assert.notEqual(r?.code,'ready');
 }
 assert.notEqual((await s.send({type:'outline:native-ensure',conversationId:'different'},sender)).code,'ready');
 assert.equal(s.calls.length,1);
});
test('failed injection is reported, not equivalent to success',async()=>{
 const s=service({inject:async()=>{throw Error('tab changed')}});const r=await s.send({type:'outline:native-ensure',conversationId:'test-chat'},sender);assert.equal(r.code,'unsupported');
});
test('already-open tab missing MAIN listener repairs once before read-only inspect; no page reload or repeated move',async()=>{
 const win=new JSDOM('<main><article data-virtualized-turn><div data-chatgpt-search-message-ids="msg">Hi</div></article></main>',{url:'https://chatgpt.com/c/test-chat',runScripts:'outside-only'}).window;
 try{
  const doc=win.document,row=doc.querySelector('article');row.getBoundingClientRect=()=>({height:100});let moves=0;const api={getRowElement:()=>row,scrollToKey:async()=>{moves++}};
  const component={memoizedProps:{conversationId:'test-chat',entries:[{turnKey:'key',turn:{messageIds:['msg']}}],turnListApi:api},return:null};const root={child:component};root.stateNode={current:root};component.return=root;row.__reactFiber$mock=component;
  doc.documentElement.setAttribute('data-pagecraft-outline-request','ticket');
  const s=service({inject:async()=>{win.eval(fs.readFileSync(path.join(dir,'outline-native-host.js'),'utf8'));return [{frameId:0,documentId:'doc-3'}]}});
  win.chrome={runtime:{sendMessage:m=>s.send(m,sender)}};win.eval(fs.readFileSync(path.join(dir,'outline-native-relay.js'),'utf8'));
  const args={document:doc,window:win,conversationId:'test-chat',messageId:'msg',requestId:'ticket',inspectOnly:true};
  const first=await win.PageCraftNativeRelay.relay(args);assert.equal(first.code,'ready');assert.equal(s.calls.length,1);assert.equal(moves,0);assert.equal(win.location.pathname,'/c/test-chat');
  const second=await win.PageCraftNativeRelay.relay({...args,inspectOnly:false});assert.equal(second.code,'dispatched');assert.equal(moves,1);assert.equal(s.calls.length,1);
 }finally{win.close()}
});
test('MAIN failure during upgrade cannot suppress existing editor/export injection',async()=>{
 const s=service({inject:async a=>{if(a.world==='MAIN')throw Error('unavailable');return []}});await s.install();
 assert.equal(s.calls.filter(c=>c.world==='MAIN').length,2);assert.equal(s.calls.filter(c=>c.world==='ISOLATED').length,2);
});
test('missing/mismatched document injection cannot report bridge ready',async()=>{
 for(const result of [[],[{frameId:1,documentId:'doc-3'}],[{frameId:0,documentId:'different-doc'}]]){
  const s=service({inject:async()=>result});assert.equal((await s.send({type:'outline:native-ensure',conversationId:'test-chat'},sender)).code,'unsupported');
 }
});
test('timed-out native mutations are never retried or repaired as read-only preflight',async()=>{
 const win=new JSDOM('<main/>',{url:'https://chatgpt.com/c/test-chat',runScripts:'outside-only'}).window;
 try{
  let requests=0,ensures=0;const later=win.setTimeout.bind(win);win.setTimeout=(fn,ms,...a)=>later(fn,Math.min(ms,20),...a);
  win.chrome={runtime:{sendMessage:async()=>{ensures++;return {code:'ready'}}}};win.document.addEventListener('pagecraft:native-host-request-v27speed',()=>requests++);win.eval(fs.readFileSync(path.join(dir,'outline-native-relay.js'),'utf8'));
  for(const operation of ['locate','page','align']){const r=await win.PageCraftNativeRelay.relay({document:win.document,window:win,conversationId:'test-chat',messageId:'msg',requestId:'ticket',inspectOnly:false,operation});assert.equal(r.reason,'main-world-bridge-timeout');}
  assert.equal(requests,3);assert.equal(ensures,0);
 }finally{win.close()}
});
test('user cancellation of missing bridge inspection neither installs host nor retries',async()=>{
 const win=new JSDOM('<main/>',{url:'https://chatgpt.com/c/test-chat',runScripts:'outside-only'}).window;
 try{let ensures=0,requests=0;win.chrome={runtime:{sendMessage:async()=>{ensures++;return {code:'ready'}}}};win.document.addEventListener('pagecraft:native-host-request-v27speed',()=>requests++);win.eval(fs.readFileSync(path.join(dir,'outline-native-relay.js'),'utf8'));const controller=new win.AbortController();const pending=win.PageCraftNativeRelay.relay({document:win.document,window:win,conversationId:'test-chat',messageId:'msg',requestId:'ticket',inspectOnly:true,signal:controller.signal});controller.abort();assert.equal((await pending).code,'cancelled');assert.equal(ensures,0);assert.equal(requests,1);}finally{win.close()}
});

const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
function service(){
  let listener,removed;const records=new Map(),tabs=new Map([[3,{id:3,windowId:7,index:4,url:'https://chatgpt.com/g/project/c/thread-42?model=foo&historySearchQuery=private'}]]),creates=[],updates=[];
  const chrome={runtime:{onInstalled:{addListener(){}},onMessage:{addListener(fn){listener=fn}}},commands:{onCommand:{addListener(){}}},
    tabs:{get:async id=>tabs.get(id),onRemoved:{addListener(fn){removed=fn}},create:async args=>{creates.push(args);const t={id:10,...args};tabs.set(10,t);return t;},update:async(id,args)=>{updates.push({id,args});Object.assign(tabs.get(id),args);return tabs.get(id)},remove:async id=>{tabs.delete(id)}},
    storage:{local:{get:async()=>({})},session:{get:async key=>({[key]:records.get(key)}),set:async values=>{for(const [k,v] of Object.entries(values))records.set(k,v);},remove:async k=>{records.delete(k)}}}};
  const dir=path.join(__dirname,'../extension');
  const context=vm.createContext({chrome,URL,importScripts(...files){for(const file of files)vm.runInContext(fs.readFileSync(path.join(dir,file),'utf8'),context);}});
  vm.runInContext(fs.readFileSync(path.join(dir,'background.js'),'utf8'),context);
  return {records,tabs,creates,updates,removed,send(message,sender){return new Promise(resolve=>{if(listener(message,sender,resolve)!==true)resolve(null)})}};
}
const src={tab:{id:3},frameId:0,documentId:'old-document',url:'https://chatgpt.com/c/old-spa-route'};
const input={path:'/g/project/c/thread-42',id:'target-id',token:'01234567-89ab-4cde-abcd-0123456789ab',role:'assistant',filter:'assistant',query:'find me',listY:123,body:'not allowed',draft:'never stored'};
test('native route pins exact same origin, actual SPA path and target; one-shot state on next document',async()=>{
  const s=service(),r=await s.send({type:'outline:direct-prepare',...input},src);
  assert.equal(r.code,'prepared');const u=new URL(r.url);
  assert.equal(u.origin,'https://chatgpt.com');assert.equal(u.pathname,input.path);assert.equal(u.searchParams.get('messageId'),input.id);assert.equal(u.searchParams.get('src'),'history_search');assert.equal(u.searchParams.get('model'),'foo');assert.equal(u.searchParams.has('historySearchQuery'),false);
  assert.equal(s.updates.length,0);const k='pagecraft-outline-direct:3';assert.equal(s.records.get(k).body,undefined);assert.equal(s.records.get(k).draft,undefined);
  assert.equal((await s.send({type:'outline:direct-take'},src)).code,'empty');assert.ok(s.records.has(k));
  const newDoc={...src,documentId:'new-document',url:'https://chatgpt.com'+input.path};const next=await s.send({type:'outline:direct-take'},newDoc);
  assert.equal(next.code,'ready');assert.equal(next.pending.id,input.id);assert.equal(next.pending.query,input.query);assert.equal(next.pending.listY,123);
  assert.equal((await s.send({type:'outline:direct-take'},newDoc)).code,'empty');
});
test('protected draft path creates a separate tab only, and stores state before navigating it',async()=>{
  const s=service(),r=await s.send({type:'outline:direct-new-tab',...input},src);
  assert.equal(r.code,'opened');assert.equal(s.creates[0].url,'about:blank');assert.equal(s.creates[0].openerTabId,3);assert.equal(s.creates[0].windowId,7);assert.equal(s.updates[0].id,10);
  assert.equal(s.tabs.get(3).url.includes('model=foo'),true);assert.equal(s.records.get('pagecraft-outline-direct:3'),undefined);
  assert.equal(s.records.get('pagecraft-outline-direct:10').id,input.id);
  const next=await s.send({type:'outline:direct-take'},{...src,tab:{id:10},documentId:'child-doc',url:s.tabs.get(10).url});assert.equal(next.code,'ready');
});
test('native route rejects wrong route, share, external source, subframe, invalid role/ID, expires, cancels and clears on tab close',async()=>{
  const s=service();for(const [mut,from] of [[{path:'/c/other'},src],[{path:'/share/thread-42'},src],[{id:'bad id'},src],[{role:'tool'},src],[{}, {...src,frameId:1}]]){
    const r=await s.send({type:'outline:direct-prepare',...input,...mut},from);assert.equal(r.code,'unsupported');
  }
  assert.equal(await s.send({type:'outline:direct-prepare',...input},{...src,url:'https://evil.example/'}),null);
  await s.send({type:'outline:direct-prepare',...input},src);
  const key='pagecraft-outline-direct:3';s.records.get(key).expiresAt=0;assert.equal((await s.send({type:'outline:direct-take'},{...src,documentId:'new'})).code,'empty');assert.equal(s.records.has(key),false);
  await s.send({type:'outline:direct-prepare',...input},src);await s.send({type:'outline:direct-cancel',token:'wrong'},src);assert.ok(s.records.has(key));
  await s.send({type:'outline:direct-cancel',token:input.token},src);assert.equal(s.records.has(key),false);
  await s.send({type:'outline:direct-prepare',...input},src);s.removed(3);assert.equal(s.records.has(key),false);
});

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

test('canonical project slug changes preserve the same conversation handoff, never another chat',async()=>{
  const s=service();
  const prepared=await s.send({type:'outline:direct-prepare',...input,path:'/c/thread-42'},src);
  assert.equal(prepared.code,'prepared');assert.equal(new URL(prepared.url).pathname,input.path);
  const canonical='/g/project-display-slug/c/thread-42';
  s.tabs.get(3).url='https://chatgpt.com'+canonical;
  assert.equal((await s.send({type:'outline:direct-take'},src)).code,'empty');
  const next=await s.send({type:'outline:direct-take'},{...src,documentId:'canonical-document',url:s.tabs.get(3).url});
  assert.equal(next.code,'ready');assert.equal(next.pending.id,input.id);
  await s.send({type:'outline:direct-prepare',...input,path:canonical},src);
  s.tabs.get(3).url='https://chatgpt.com/g/project-display-slug/c/different-thread';
  assert.equal((await s.send({type:'outline:direct-take'},{...src,documentId:'different-document',url:s.tabs.get(3).url})).code,'empty');
  assert.equal(s.records.has('pagecraft-outline-direct:3'),false);
});

test('local correction uses measured edge even if an adjacent native answer is more than 12 viewports tall',()=>{
  const source=fs.readFileSync(path.join(__dirname,'../extension/conversation-outline.js'),'utf8');
  const start=source.indexOf('  function correctNearby('),end=source.indexOf('  async function resumeDirect()',start);assert.ok(start>=0&&end>start);
  const status={dataset:{}},moves=[],box={},segment={};
  const fn=vm.runInNewContext(source.slice(start,end)+'\ncorrectNearby',{status,extent:()=>64127,teleport:(box,y)=>moves.push(y)});
  // Exact observed geometry from a 243-item real conversation: the adjacent
  // answer starts above the viewport and extends 18,633px, past the old clamp.
  const range={box,segment,wanted:240,lo:{order:237,turnTop:45642},hi:{order:238,turnBottom:64275},distance:2,top:84,bottom:64896,scroll:49393,height:903,extent:64127};
  const job={local:{count:3,box,segment,start:38414,seen:new Set(),trace:[]}};
  assert.equal(fn(job,range),true);assert.ok(moves[0]>38414+12*903);assert.ok(moves[0]<=64127);assert.equal(moves[0],64275-903*.35);
  assert.equal(fn(job,range),false,'same measured range cannot repeat');
  job.local.count=6;assert.equal(fn(job,{...range,scroll:50000}),false,'bounded correction budget');
});

test('file-only user unit requires a visible real document card, not a toolbar or empty placeholder',()=>{
  const {JSDOM}=require('jsdom');
  const source=fs.readFileSync(path.join(__dirname,'../extension/conversation-outline.js'),'utf8');
  const start=source.indexOf('  const owner ='),end=source.indexOf('  function sourceNodes()',start);
  assert.ok(start>=0&&end>start);
  const dom=new JSDOM('<!DOCTYPE html><main></main>',{url:'https://chatgpt.com/c/thread-42',runScripts:'outside-only'});
  const w=dom.window;Object.defineProperty(w.HTMLElement.prototype,'innerText',{configurable:true,get(){return this.textContent;}});
  w.Element.prototype.getBoundingClientRect=function(){return {width:320,height:66,top:80,bottom:146,left:0,right:320}};
  w.Element.prototype.getClientRects=function(){return this.closest('[hidden]')?[]:[this.getBoundingClientRect()]};
  w.eval('(()=>{'+source.slice(start,end)+';window.qaExactBody=exactBody;})();');
  const unit=(body,attr='data-chatgpt-search-unit-key="file-only:0:user"',ids='file-only')=>{
    w.document.querySelector('main').innerHTML='<article data-turn="user"><div data-chatgpt-search-message-ids="'+ids+'" '+attr+'>'+body+'</div></article>';
    return w.document.querySelector('[data-chatgpt-search-message-ids]');
  };
  const resource=(busy='false',cls='peer/resource-card',metadata='example.pdf PDF')=>`<span><button aria-busy="${busy}" aria-label="example.pdf" class="${cls}"><svg width="24" height="24"></svg></button><span>${metadata}</span></span>`;
  const valid=w.qaExactBody(unit(resource()),'file-only');assert.equal(valid.role,'user');assert.match(valid.label,/example.pdf/);
  assert.equal(w.qaExactBody(unit(resource('true')),'file-only'),null,'loading card is not content');
  assert.equal(w.qaExactBody(unit(resource('false','ordinary-action')),'file-only'),null,'toolbar-like arbitrary button is not content');
  assert.equal(w.qaExactBody(unit(resource('false','peer/resource-card','')),'file-only'),null,'file metadata must be visible');
  assert.equal(w.qaExactBody(unit('<div data-markdown-copy="exclude">'+resource()+'</div>'),'file-only'),null,'copy excluded toolbar cannot be promoted');
  assert.equal(w.qaExactBody(unit('<div hidden>'+resource()+'</div>'),'file-only'),null,'hidden resource cannot be promoted');
  assert.equal(w.qaExactBody(unit('<div data-chatgpt-search-message-ids="different-id">'+resource()+'</div>'),'file-only'),null,'another message resource cannot be promoted');
  assert.equal(w.qaExactBody(unit(resource(),'data-chatgpt-search-unit-key="file-only:0:assistant"'),'file-only'),null,'not a user unit');
  assert.equal(w.qaExactBody(unit(resource(),'data-chatgpt-search-unit-key="file-only:0:user"','file-only another-id'),'file-only'),null,'ambiguous native message ID is rejected');
  assert.equal(w.qaExactBody(unit('<div data-file-id="asset">example.pdf</div>'),'file-only').role,'user');
  assert.equal(w.qaExactBody(unit('<img src="data:image/svg+xml,%3Csvg/%3E" width="80" height="80">'),'file-only').role,'user','prior image-only behavior stays supported');
  dom.window.close();
});

function locationHarness({mode='native',mounted=true}={}){
  const source=fs.readFileSync(path.join(__dirname,'../extension/conversation-outline.js'),'utf8');
  const start=source.indexOf('  function verifyLocation('),end=source.indexOf('  async function jump(id',start);assert.ok(start>=0&&end>start);
  let now=100,id=0,pos=1000,bodyMounted=mounted,listener=null,result=null,resultAt=null;const pending=new Map(),moves=[];
  const schedule=(fn,ms)=>{pending.set(++id,{fn,time:now+ms});return id};
  const tick=ms=>{const until=now+ms;for(;;){const items=[...pending].filter(([,v])=>v.time<=until).sort((a,b)=>a[1].time-b[1].time);if(!items.length)break;const [key,v]=items[0];pending.delete(key);now=v.time;v.fn();}now=until;};
  const segment={},box={isConnected:true,scrollHeight:5000,clientHeight:900,addEventListener(type,fn){listener=fn},removeEventListener(type,fn){if(listener===fn)listener=null}},node={closest(){return segment},getBoundingClientRect(){return {top:80,height:100,width:500}}};
  const job={mode,id:'exact-message',role:'user',path:'/c/thread-42',controller:new AbortController(),adjusted:false};
  const ctx={locating:job,sameConversation:(a,b)=>a===b,path:()=>job.path,panel:{hidden:false},performance:{now:()=>now},target:()=>bodyMounted?node:null,scroller:()=>box,owns:()=>true,viewportTop:()=>0,position:()=>pos,extent:()=>4100,messageOnScreen:()=>bodyMounted,center:()=>1000,nearbyVirtualRange:()=>null,correctNearby:()=>false,teleport:(b,y)=>{moves.push(y);pos=y;bodyMounted=y===1000;},highlight(){},settleResult:(j,r)=>{result=r;resultAt=now;j.controller.abort()},setTimeout:schedule,clearTimeout:i=>pending.delete(i),requestAnimationFrame:fn=>schedule(fn,16),cancelAnimationFrame:i=>pending.delete(i)};
  const verify=vm.runInNewContext(source.slice(start,end)+'\nverifyLocation',ctx);verify(job);
  return {job,tick,moves,displace(){pos=700;bodyMounted=false;listener?.()},get state(){return {now,result,resultAt,bodyMounted,pending:pending.size}}};
}
test('late native viewport displacement is corrected against the previously proven same-extent anchor before final success',()=>{
  const h=locationHarness();h.tick(4500);assert.equal(h.state.result,null,'must not report stable before the native viewport quiet window');
  h.displace();h.tick(32);assert.deepEqual(h.moves,[1000]);assert.equal(h.state.bodyMounted,true);assert.equal(h.state.result,null);
  h.tick(7100);assert.equal(h.state.result,'stable');assert.ok(h.state.resultAt>=11500);assert.equal(h.state.pending,0);
});
test('an interrupted lookup never fights user scrolling and an unloaded target has a bounded arrival deadline',()=>{
  const a=locationHarness();a.tick(2000);a.job.controller.abort();a.displace();a.tick(10000);assert.deepEqual(a.moves,[]);assert.equal(a.state.result,null);assert.equal(a.state.pending,0);
  const b=locationHarness({mounted:false});b.tick(30200);assert.equal(b.state.result,'unavailable');assert.deepEqual(b.moves,[]);
});

test('one-shot directory handoff keeps only bounded displayed labels across the same conversation, never full bodies',async()=>{
  const s=service(),indexSnapshot=[{id:'first',role:'user',label:'x'.repeat(220),body:'private full content',fullLabel:'private full label'},{id:'target-id',role:'assistant',label:'reply',draft:'do not store'}];
  assert.equal((await s.send({type:'outline:direct-prepare',...input,indexSnapshot},src)).code,'prepared');
  const key='pagecraft-outline-direct:3',snapshot=s.records.get(key).indexSnapshot;
  assert.equal(snapshot.length,2);assert.equal(snapshot[0].label.length,150);assert.deepEqual(Object.keys(snapshot[0]).sort(),['id','label','role']);assert.deepEqual(Object.keys(snapshot[1]).sort(),['id','label','role']);
  s.tabs.get(3).url='https://chatgpt.com/g/project-display-slug/c/thread-42';
  const taken=await s.send({type:'outline:direct-take'},{...src,documentId:'new',url:s.tabs.get(3).url});assert.equal(taken.code,'ready');assert.equal(taken.pending.indexSnapshot.length,2);assert.equal(s.records.has(key),false);
  await s.send({type:'outline:direct-prepare',...input,indexSnapshot:[{id:'first',role:'user',label:'x'},{id:'first',role:'assistant',label:'invalid duplicate'}]},src);assert.equal(s.records.get(key).indexSnapshot,undefined);
});

test('failed or subset-only native index reads preserve the known same-chat directory; full refresh can replace it',async()=>{
  const source=fs.readFileSync(path.join(__dirname,'../extension/conversation-outline.js'),'utf8');
  const start=source.indexOf('  async function loadIndex('),end=source.indexOf('  function close(',start);assert.ok(start>=0&&end>start);
  const known=[{id:'first',role:'user',label:'first',fullLabel:'first',body:''},{id:'second',role:'assistant',label:'second',fullLabel:'second',body:''},{id:'third',role:'user',label:'third',fullLabel:'third',body:''}];
  let respond=()=>{throw Error('timeout')};const ctx={fetcher:null,index:known,state:null,route:()=>({id:'same'}),FastTextExporter:{loadConversation:()=>respond()},window:{fetch(){}},render(){},loading:'loading',partial:'partial',currentPath:'/c/same',AbortController,dom:new Map(),path:()=>'/c/same',sameConversation:(a,b)=>a===b,normalizeRole:r=>['user','assistant'].includes(r)?r:'',text:s=>String(s||''),processOnly:new Set(),nonAnswerRecordIds:()=>new Set(),setTimeout:()=>1,clearTimeout(){}};
  const fn=vm.runInNewContext(source.slice(start,end)+'\nloadIndex',ctx);
  await fn({preserveKnown:true});assert.equal(ctx.index.length,3);assert.equal(ctx.state,'partial');
  respond=()=>({messages:[{id:'second',role:'assistant',md:'fresh reply'}]});await fn({preserveKnown:true});assert.equal(ctx.index.length,3);assert.equal(ctx.index[1].body,'fresh reply');assert.equal(ctx.state,'partial');
  respond=()=>({messages:[{id:'first',role:'user',md:'full first'},{id:'second',role:'assistant',md:'full second'},{id:'third',role:'user',md:'full third'}]});await fn({preserveKnown:true});assert.equal(ctx.index.length,3);assert.equal(ctx.index[0].body,'full first');assert.equal(ctx.state,null);
  respond=()=>({messages:[{id:'new-branch',role:'user',md:'new'}]});await fn();assert.equal(ctx.index.length,1);assert.equal(ctx.index[0].id,'new-branch');
});

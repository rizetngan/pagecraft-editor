const {test}=require('node:test'),assert=require('node:assert/strict'),{JSDOM}=require('jsdom'),fs=require('fs');
const script=fs.readFileSync(require.resolve('../extension/outline-native-host.js'),'utf8');
function fixture(entries,extra=false){
 const win=new JSDOM('<main><article data-virtualized-turn><div data-chatgpt-search-message-ids="u1">Hi</div></article></main>',{url:'https://chatgpt.com/c/test-chat',runScripts:'outside-only'}).window;
 const doc=win.document;doc.documentElement.setAttribute('data-pagecraft-outline-request','ticket');
 const row=doc.querySelector('article');row.getBoundingClientRect=()=>({height:100});
 let calls=[];const api={getRowElement:()=>row,scrollToKey:async(key,resolve,opts)=>{calls.push({key,exact:resolve(row).getAttribute('data-chatgpt-search-message-ids'),align:opts.align});}};
 const component={memoizedProps:{conversationId:'test-chat',entries,turnListApi:api},return:null};
 const root={child:component};root.stateNode={current:root};component.return=root;
 if(extra){component.child={memoizedProps:{conversationId:'test-chat',entries:[...entries],turnListApi:{...api}},return:component};}
 row.__reactFiber$mock=component;win.eval(script+'; window.locateForTest=pagecraftNativeLocate;');
 const run=(id,opts={})=>win.locateForTest({conversationId:'test-chat',messageId:id,requestId:'ticket',...opts});
 return{win,doc,component,api,calls,run};
}
const e=(key,...ids)=>({turnKey:key,turn:{messageIds:ids}});
test('cold missing ID is not guessed or scrolled',async()=>{const f=fixture([e('a','u1')]);try{const r=await f.run('u9');assert.equal(r.code,'needs-hydration');assert.equal(f.calls.length,0);}finally{f.win.close();}});
test('exact loaded target gets one native call, not an acceptance claim',async()=>{const f=fixture([e('a','u1','a1'),e('b','u9','a9')]);try{assert.equal((await f.run('a9',{inspectOnly:true})).code,'ready');assert.equal(f.calls.length,0);const r=await f.run('a9');assert.equal(r.code,'dispatched');assert.equal(f.calls.length,1);assert.equal(f.calls[0].key,'b');}finally{f.win.close();}});
test('ambiguous active list and duplicate message identity fail closed',async()=>{for(const f of [fixture([e('a','u1'),e('b','u1')]),fixture([e('a','u1')],true)])try{assert.equal((await f.run('u1')).code,'unsupported');assert.equal(f.calls.length,0);}finally{f.win.close();}});
test('stale request token never moves page',async()=>{const f=fixture([e('a','u1')]);try{f.doc.documentElement.setAttribute('data-pagecraft-outline-request','other');assert.equal((await f.run('u1')).code,'cancelled');assert.equal(f.calls.length,0);}finally{f.win.close();}});
test('cancellation aborts pending native action',async()=>{const f=fixture([e('a','u1')]);try{let signal;f.api.scrollToKey=(_k,_r,opt)=>{signal=opt.signal;return new Promise(()=>{});};const promise=f.run('u1');await new Promise(r=>setTimeout(r,5));f.doc.documentElement.setAttribute('data-pagecraft-outline-request','other');assert.equal((await promise).code,'cancelled');assert.equal(signal.aborted,true);}finally{f.win.close();}});
test('declarative page-world relay returns metadata only; actual target key is unchanged',async()=>{const f=fixture([e('a','u1'),e('b','a9')]);try{const {relay}=require('../extension/outline-native-relay.js');const request={document:f.doc,window:f.win,conversationId:'test-chat',messageId:'a9',requestId:'ticket',inspectOnly:true};const r=await relay(request);assert.equal(r.code,'ready');assert.equal(r.entries,2);assert.deepEqual(Object.keys(r).sort(),['code','entries']);assert.equal(f.calls.length,0);const next=await relay({...request,inspectOnly:false});assert.equal(next.code,'dispatched');assert.equal(f.calls.length,1);assert.equal(f.calls[0].key,'b');}finally{f.win.close();}});

test('deep real-world fiber nesting beyond 380 levels reaches the current active root',async()=>{const f=fixture([e('a','u1'),e('b','a9')]);try{let x=f.component;for(let depth=0;depth<387;depth++)x={return:x};f.doc.querySelector('article').__reactFiber$mock=x;assert.equal((await f.run('a9',{inspectOnly:true})).code,'ready');assert.equal((await f.run('a9')).code,'dispatched');assert.equal(f.calls.length,1);}finally{f.win.close();}});
test('cyclic fiber ancestry fails closed without navigation',async()=>{const f=fixture([e('a','u1')]);try{const x={};x.return=x;f.doc.querySelector('article').__reactFiber$mock=x;assert.equal((await f.run('u1')).code,'unsupported');assert.equal(f.calls.length,0);}finally{f.win.close();}});

test('nearest shared conversation scope avoids enormous unrelated root sibling',async()=>{const f=fixture([e('a','u1'),e('b','a9')]);try{let giant={};let cur=giant;for(let i=0;i<40000;i++){cur.child={};cur=cur.child;}f.component.sibling=giant;assert.equal((await f.run('a9',{inspectOnly:true})).code,'ready');assert.equal((await f.run('a9')).code,'dispatched');assert.equal(f.calls.length,1);}finally{f.win.close();}});

 test('initialization coverage only reads IDs; earlier-page operation advances one native page',async()=>{const f=fixture([e('b','u9','a9')]);try{const opts={operation:'coverage',expectedIds:['u1','a1','u9','a9']};assert.equal((await f.run('u9',opts)).covered,2);assert.equal(f.calls.length,0);f.api.scrollToKey=async(key)=>{f.calls.push(key);f.component.memoizedProps.entries=[e('a','u1','a1'),e('b','u9','a9')];};const r=await f.run('u9',{...opts,operation:'page'});assert.equal(r.code,'complete');assert.equal(r.covered,4);assert.deepEqual(f.calls,['b']);assert.equal((await f.run('u9',{...opts,operation:'page'})).code,'complete');assert.equal(f.calls.length,1);}finally{f.win.close();}});
 test('history expansion observed even if native scroll Promise settles late',async()=>{const f=fixture([e('b','u9','a9')]);try{const opts={operation:'page',expectedIds:['u1','a1','u9','a9']};f.api.scrollToKey=async()=>{await new Promise(r=>setTimeout(r,100));f.component.memoizedProps.entries=[e('a','u1','a1'),e('b','u9','a9')];return new Promise(()=>{});};const r=await f.run('u9',opts);assert.equal(r.code,'complete');assert.equal(r.covered,4);assert.equal(r.reason,'expanded-during-native');}finally{f.win.close();}});
 test('history expansion observed after native Promise returns',async()=>{const f=fixture([e('b','u9','a9')]);try{const opts={operation:'page',expectedIds:['u1','a1','u9','a9']};f.api.scrollToKey=async()=>{setTimeout(()=>{f.component.memoizedProps.entries=[e('a','u1','a1'),e('b','u9','a9')];},1000);};const r=await f.run('u9',opts);assert.equal(r.code,'complete');assert.equal(r.covered,4);assert.equal(r.reason,'expanded-after-native');}finally{f.win.close();}});
 test('mixed committed and alternate React trees resolve only the current conversation list',async()=>{
  const f=fixture([e('b','u9','a9')]);try{
   const root=f.component.return,staleRoot={stateNode:root.stateNode,alternate:root};root.alternate=staleRoot;
   const stale={return:staleRoot,alternate:f.component,memoizedProps:{conversationId:'test-chat',entries:[e('old','u1')],turnListApi:f.api}};f.component.alternate=stale;staleRoot.child=stale;
   const second=f.doc.createElement('article');second.dataset.virtualizedTurn='true';second.getBoundingClientRect=()=>({height:100});second.__reactFiber$stale=stale;f.doc.querySelector('main').append(second);
   const r=await f.run('u9',{operation:'coverage',expectedIds:['u9','a9']});assert.equal(r.code,'complete');assert.equal(r.covered,2);assert.equal((await f.run('u1',{inspectOnly:true})).code,'needs-hydration');assert.equal(f.calls.length,0);
  }finally{f.win.close();}
 });

test('late recycled key is aligned only from two agreeing measured native neighbors',async()=>{
 const f=fixture([e('a','u1'),e('b','a1'),e('c','u9')]);
 try{
  const box=f.doc.querySelector('main'),one=f.doc.querySelector('article'),two=one.cloneNode(true);
  two.__reactFiber$mock=f.component;box.append(two);
  box.style.overflowY='auto';box.style.scrollPaddingTop='80px';
  Object.defineProperties(box,{scrollHeight:{value:3000},clientHeight:{value:700},scrollTop:{value:900,writable:true},clientTop:{value:0}});
  box.getBoundingClientRect=()=>({top:0,height:700});
  one.getBoundingClientRect=()=>({top:-300,height:500});
  two.getBoundingClientRect=()=>({top:212,height:800});
  const byKey={a:one,b:two};f.api.getRowElement=k=>byKey[k];
  f.api.getEntryGeometry=k=>({a:{startPx:600,endPx:1100},b:{startPx:1112,endPx:1912},c:{startPx:1924,endPx:2200}})[k];
  let moved=[];box.scrollTo=o=>moved.push(o.top);
  const r=await f.run('u9',{operation:'align'});assert.equal(r.code,'aligned');assert.deepEqual(moved,[1844]);assert.equal(f.calls.length,0);
  two.getBoundingClientRect=()=>({top:250,height:800});
  const rejected=await f.run('u9',{operation:'align'});assert.equal(rejected.code,'unsupported');assert.deepEqual(moved,[1844]);
 }finally{f.win.close();}
});

test('very long rendered replies do not consume the native structural list discovery budget',async()=>{
 const f=fixture([e('a','u1'),e('b','a9')]);
 try{
  const row=f.doc.querySelector('article'),scope={return:f.component.return},payload={stateNode:row,return:scope},controller=f.component;
  scope.child=payload;payload.sibling=controller;controller.return=scope;
  f.component.return=scope;scope.return.child=scope;
  let deep=payload;for(let i=0;i<40000;i++){deep.child={return:deep};deep=deep.child;}
  row.__reactFiber$mock=scope;
  assert.equal((await f.run('a9',{inspectOnly:true})).code,'ready');
  assert.equal((await f.run('a9')).code,'dispatched');assert.equal(f.calls.length,1);
 }finally{f.win.close();}
});

test('history paging must intersect physical top native sentinel, not just align the first virtual key',async()=>{
 const f=fixture([e('b','u9','a9')]);
 try{
  const doc=f.doc,box=doc.querySelector('main'),row=box.querySelector('article');let top=4000,edgeCalls=0;
  box.style.overflowY='auto';box.style.scrollPaddingTop='80px';
  Object.defineProperties(box,{scrollHeight:{value:6000},clientHeight:{value:700},scrollTop:{get:()=>top,set:v=>{top=v}}});
  box.getBoundingClientRect=()=>({top:0,bottom:700,width:1000,height:700});row.getBoundingClientRect=()=>({top:80,bottom:180,width:500,height:100});
  // The host can align the first key without exposing the earlier-page
  // sentinel (which lives *before* the virtual list). Resolving the native
  // promise by itself does not cause a history request.
  f.api.scrollToKey=async()=>{f.calls.push('first-key');top=160;};
  box.scrollTo=({top:pos})=>{edgeCalls++;top=pos;if(pos===0)f.component.memoizedProps.entries=[e('a','u1','a1'),e('b','u9','a9')]};
  const r=await f.run('u9',{operation:'page',expectedIds:['u1','a1','u9','a9']});
  assert.equal(r.code,'complete');assert.equal(r.covered,4);assert.equal(edgeCalls,1);assert.equal(f.calls.length,0);
 }finally{f.win.close()}
});

test('native history top is correct for a reverse-direction scroll root',async()=>{
 const f=fixture([e('b','u9','a9')]);
 try{
  const box=f.doc.querySelector('main'),row=box.querySelector('article');let moved=[];
  box.style.overflowY='auto';box.style.flexDirection='column-reverse';Object.defineProperties(box,{scrollHeight:{value:6000},clientHeight:{value:700},scrollTop:{value:0,writable:true}});
  row.getBoundingClientRect=()=>({top:80,height:100});box.scrollTo=o=>{moved.push(o.top);f.component.memoizedProps.entries=[e('a','u1','a1'),e('b','u9','a9')]};
  assert.equal((await f.run('u9',{operation:'page',expectedIds:['u1','a1','u9','a9']})).code,'complete');assert.deepEqual(moved,[-5300]);assert.equal(f.calls.length,0);
 }finally{f.win.close()}
});
test('new bridge does not accept a stale earlier protocol listener after same-document upgrade',async()=>{
 const f=fixture([e('a','u1'),e('b','a9')]);try{
  let stale=0;f.win.__pagecraftNativeHostBridge25=true;f.doc.addEventListener('pagecraft:native-host-request',()=>stale++);
  const {relay}=require('../extension/outline-native-relay.js');const result=await relay({document:f.doc,window:f.win,conversationId:'test-chat',messageId:'a9',requestId:'ticket',inspectOnly:true});assert.equal(result.code,'ready');assert.equal(stale,0);assert.equal(f.calls.length,0);assert.equal(f.win.__pagecraftNativeHostBridge27Speed,true);
 }finally{f.win.close()}
});

 test('stop-at-target never loads additional earlier pages once a unique requested id is covered',async()=>{
  const f=fixture([e('c','u9','a9')]);try{
    const opts={operation:'page',stopAtTarget:true,expectedIds:['u1','a1','u5','a5','u9','a9']};
    let calls=0;
    f.api.scrollToKey=async()=>{calls++;f.component.memoizedProps.entries=[e('b','u5','a5'),e('c','u9','a9')];};
    const before=await f.run('u9',opts);assert.equal(before.targetReady,true);assert.equal(before.covered,2);assert.equal(calls,0);
    const partial=await f.run('u5',opts);assert.equal(partial.targetReady,true);assert.equal(partial.code,'partial');assert.equal(partial.covered,4);assert.equal(calls,1);
    const already=await f.run('a5',opts);assert.equal(already.targetReady,true);assert.equal(calls,1);
  }finally{f.win.close();}
 });
 test('measure is read-only and rejects unmeasured target or disagreeing native row geometry',async()=>{
 const f=fixture([e('a','u1'),e('b','a1'),e('c','u9')]);
 try{
  const box=f.doc.querySelector('main'),one=f.doc.querySelector('article'),two=one.cloneNode(true);
  two.__reactFiber$mock=f.component;two.firstElementChild.setAttribute('data-chatgpt-search-message-ids','a1');box.append(two);
  box.style.overflowY='auto';box.style.scrollPaddingTop='80px';
  Object.defineProperties(box,{scrollHeight:{value:3000},clientHeight:{value:700},scrollTop:{value:900,writable:true},clientTop:{value:0}});
  box.getBoundingClientRect=()=>({top:0,height:700});
  one.getBoundingClientRect=()=>({top:-300,height:500});
  two.getBoundingClientRect=()=>({top:212,height:800});
  f.api.getRowElement=k=>({a:one,b:two})[k];
  f.api.getEntryGeometry=k=>({a:{startPx:600,endPx:1100},b:{startPx:1112,endPx:1912},c:{startPx:1924,endPx:2200}})[k];
  box.scrollTo=()=>{throw Error('measure must not move')};
  assert.equal((await f.run('a1',{operation:'measure',inspectOnly:true})).code,'measured');
  assert.equal((await f.run('u9',{operation:'measure',inspectOnly:true})).code,'unsupported');
  assert.equal((await f.run('a1',{operation:'measure',inspectOnly:false})).code,'unsupported');
  two.getBoundingClientRect=()=>({top:250,height:800});
  assert.equal((await f.run('a1',{operation:'measure',inspectOnly:true})).code,'unsupported');
  assert.equal(f.calls.length,0);
 }finally{f.win.close();}
 });

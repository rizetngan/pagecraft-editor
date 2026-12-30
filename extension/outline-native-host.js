/* PageCraft experimental host navigation. Only the active conversation's
 * already-loaded virtual list is queried. No history/API fetches, module
 * downloads, token access or global app state writes. This function is
 * self-contained because scripting.executeScript serializes it into MAIN. */
async function pagecraftNativeLocate({conversationId, messageId, requestId, inspectOnly=false, timeoutMs=9000, operation="locate", expectedIds=[], stopAtTarget=false}) {
  const owner='data-pagecraft-outline-request';
  const route=()=>location.pathname.match(/^\/(?:g\/[\w-]+\/)?c\/([\w-]+)\/?$/)?.[1];
  const valid=x=>typeof x==='string'&&/^[\w-]{1,128}$/.test(x);
  const active=()=>route()===conversationId&&document.documentElement.getAttribute(owner)===requestId;
  if(!valid(conversationId)||!valid(messageId)||!valid(requestId)||!active())return {code:'cancelled'};
  const attrs=['data-message-id','data-chatgpt-selection-message-id','data-chatgpt-search-message-ids'];
  const selector=attrs.map(a=>'['+a+']').join(',');
  const exact=node=>attrs.some(a=>(node.getAttribute(a)||'').split(/\s+/).includes(messageId));
  // Bind to the nearest shared component scope of the *mounted conversation*
  // rather than walking every React root, workspace, sidebar and hidden tree.
  // The real host uses hundreds of ancestor layers; a shallow fixed root
  // cutoff drops valid trees. Complete ancestry identifies the local scope,
  // which remains small even when full history is hydrated.
  const shellSelector='[data-virtualized-turn],[data-turn-key],[data-chatgpt-search-message-ids]';
  function findList(){
  const shells=Array.from(document.querySelectorAll(shellSelector)).filter(e=>e.getBoundingClientRect().height>0&&!e.closest('[hidden],[inert],[aria-hidden="true"],[data-archive-owned]')).slice(0,20);
  const chains=[];
  for(const el of shells){
    const prop=Object.keys(el).find(k=>k.startsWith('__reactFiber$')||k.startsWith('__reactInternalInstance$'));
    let node=prop&&el[prop];const chain=[],seen=new Set();
    while(node&&!seen.has(node)&&chain.length<1024){chain.push(node);seen.add(node);node=node.return;}
    if(!chain.length||node)continue;
    const root=chain.at(-1),current=root.stateNode?.current;
    // A mounted DOM node may retain either side of React's double-buffered
    // Fiber pair. Mixed generations have no reference-identical shared
    // ancestor, even though they belong to this exact conversation. Normalize
    // to the actually committed root before finding the local common scope.
    // A missing alternate is not guessed or borrowed from an unrelated tree.
    if(current&&root!==current){
      if(root.alternate!==current||chain.some(f=>!f.alternate))continue;
      chains.push(chain.map(f=>f.alternate));
    }else chains.push(chain);
  }
  if(!chains.length)return {code:'unsupported',reason:'no-visible-host-scope'};
  const first=chains[0],ancestor=first.findIndex(f=>chains.every(c=>c.includes(f)));
  if(ancestor<0)return {code:'unsupported',reason:'ambiguous-host-scope'};
  let candidates=[],visitedScopes=new Set();
  for(const offset of [0,4,12,32,64,128,256,512,1024]){
    let scope=first[Math.min(first.length-1,ancestor+offset)];
    if(!scope.return)scope=scope.stateNode?.current||scope;
    if(visitedScopes.has(scope))continue;visitedScopes.add(scope);
    // Traverse only the native conversation's structural fibers breadth first.
    // Rich replies can contain tens of thousands of rendered content fibers;
    // none is the list controller. Prune mounted message payload boundaries
    // rather than relaxing the safety limit or searching all application state.
    const queue=[scope],seen=new Set();candidates=[];let cursor=0;
    while(cursor<queue.length&&seen.size<30000){
      const f=queue[cursor++];if(!f||seen.has(f))continue;seen.add(f);
      if(f!==scope&&f.sibling)queue.push(f.sibling);
      const props=f.memoizedProps,api=props?.turnListApi;
      if(props?.conversationId===conversationId&&Array.isArray(props.entries)&&typeof api?.scrollToKey==='function'&&typeof api?.getRowElement==='function'&&
          !candidates.some(c=>c.api===api&&c.entries===props.entries))candidates.push({api,entries:props.entries});
      const dom=f.stateNode;
      if(dom instanceof Element&&dom.matches('[data-virtualized-turn],[data-turn-key],[data-chatgpt-search-message-ids]'))continue;
      if(f.child)queue.push(f.child);
    }
    if(cursor<queue.length)return {code:'unsupported',reason:'local-scope-too-large'};
    if(candidates.length>1)return {code:'unsupported',reason:'ambiguous-native-list'};
    if(candidates.length===1)break;
  }
  if(candidates.length!==1)return {code:'unsupported',reason:'no-unique-list'};
  return {list:candidates[0]};
  }
  const discovery=findList();if(!discovery.list)return discovery;
  const list=discovery.list;
  if(operation==='coverage'||operation==='page'){
    if(!Array.isArray(expectedIds)||expectedIds.length<1||expectedIds.length>2000||!expectedIds.every(valid)||new Set(expectedIds).size!==expectedIds.length)return {code:'unsupported',reason:'invalid-index'};
    const coverage=l=>{const ids=new Set(l.entries.flatMap(e=>e?.turn?.messageIds||[]));return expectedIds.filter(id=>ids.has(id)).length;};
    const snapshot=l=>{const covered=coverage(l),targetReady=l.entries.filter(e=>e?.turn?.messageIds?.includes(messageId)).length===1;return {code:covered===expectedIds.length?'complete':'partial',covered,entries:l.entries.length,targetReady};};
    const before=snapshot(list);if(operation==='coverage'||before.code==='complete'||(stopAtTarget&&before.targetReady))return before;
    const key=list.entries[0]?.turnKey;if(!valid(key))return {code:'unsupported',reason:'invalid-first-key'};
    // The host's earlier-history sentinel is located *before* the virtual
    // turns and observed against the native scroll container. Aligning the
    // first virtual row does not necessarily intersect that sentinel. Bind
    // the actual common scroll root through current native rows and reach
    // its physical start, exactly as a normal user scroll-to-top would.
    let root=null,ambiguous=false;
    for(const entry of list.entries){
      const row=list.api.getRowElement(entry.turnKey);if(!row?.isConnected)continue;
      let box=row.parentElement;
      while(box&&!(box.scrollHeight>box.clientHeight+1&&/auto|scroll/.test(getComputedStyle(box).overflowY)))box=box.parentElement;
      if(!box)continue;
      if(root&&root!==box){ambiguous=true;break;}root=box;
    }
    if(ambiguous)return {code:'unsupported',reason:'ambiguous-history-scroll-root',covered:before.covered,entries:before.entries};
    const goToStart=()=>{
      if(!root?.isConnected||!active())return false;
      const reverse=getComputedStyle(root).flexDirection==='column-reverse';
      root.scrollTo({top:reverse?-Math.max(0,root.scrollHeight-root.clientHeight):0,left:root.scrollLeft,behavior:'instant'});return true;
    };
    const ctl=new AbortController();let timer,observer;
    try{
      observer=new MutationObserver(()=>{if(!active())ctl.abort();});observer.observe(document.documentElement,{attributes:true,attributeFilter:[owner]});
      // Observe hydration concurrently with the native Promise. A host
      // Promise can settle after its list has already expanded, or the
      // list can expand several seconds after it settles; neither signal
      // alone is completion. Never dispatch a second request on timeout.
      let nativeDone=false,nativeRejected=false;
      // A document without a measurable native scroll root retains the
      // existing exact-key invocation; never invent a scroll container.
      Promise.resolve().then(()=>active()?(root?goToStart():list.api.scrollToKey(key,row=>row,{align:'top',signal:ctl.signal})):false).then(()=>{nativeDone=true;},()=>{nativeRejected=true;});
      timer=setTimeout(()=>ctl.abort(),26000);
      const deadline=performance.now()+25500;
      while(active()&&!ctl.signal.aborted&&performance.now()<deadline){
        await new Promise(r=>setTimeout(r,850));if(!active()||ctl.signal.aborted)break;
        const next=findList();if(!next.list)continue;
        const result=snapshot(next.list);
        if(result.covered>before.covered&&result.entries>before.entries&&next.list.entries[0]?.turnKey!==key)return {...result,reason:root?'expanded-at-native-edge':nativeDone?'expanded-after-native':'expanded-during-native'};
      }
      return {code:active()?'no-progress':'cancelled',reason:nativeRejected?'native-rejected':root?'native-edge-no-new-exact-ids':nativeDone?'no-new-exact-ids':'native-pending',covered:before.covered,entries:before.entries};
    }finally{clearTimeout(timer);observer?.disconnect();ctl.abort();}
  }
  const matches=list.entries.filter(e=>Array.isArray(e?.turn?.messageIds)&&e.turn.messageIds.includes(messageId));
  if(!matches.length)return {code:'needs-hydration',entries:list.entries.length};
  if(matches.length!==1||typeof matches[0].turnKey!=='string'||!matches[0].turnKey)return {code:'unsupported',reason:'ambiguous-key'};
  if(inspectOnly&&operation!=='measure')return {code:'ready',entries:list.entries.length};
  if(!active())return {code:'cancelled'};
  if(operation==='align'||operation==='measure'){
    if(operation==='measure'&&!inspectOnly)return {code:'unsupported',reason:'measure-read-only'};
    // A mounted neighbor's true geometry and the host's current key geometry
    // must agree on one scroll-coordinate mapping. Do not use a cached
    // estimated offset, an arbitrary neighbor index, or an unverified root.
    if(typeof list.api.getEntryGeometry!=='function')return {code:'unsupported',reason:'native-geometry-unavailable'};
    const target=list.api.getEntryGeometry(matches[0].turnKey);
    if(!Number.isFinite(target?.startPx)||!Number.isFinite(target?.endPx)||target.endPx<=target.startPx)return {code:'unsupported',reason:'invalid-key-geometry'};
    let root=null,offsets=[],targetMeasured=false;
    for(const e of list.entries){
      const row=list.api.getRowElement(e.turnKey),g=list.api.getEntryGeometry(e.turnKey);
      if(!row?.isConnected||!Number.isFinite(g?.startPx)||!Number.isFinite(g?.endPx))continue;
      const r=row.getBoundingClientRect();
      if(r.height<=0||Math.abs(r.height-(g.endPx-g.startPx))>4)continue;
      let box=row.parentElement;
      while(box&&!(box.scrollHeight>box.clientHeight+1&&/auto|scroll/.test(getComputedStyle(box).overflowY)))box=box.parentElement;
      if(!box)continue;
      if(root&&root!==box)return {code:'unsupported',reason:'ambiguous-geometry-root'};
      root=box;
      const extent=Math.max(0,box.scrollHeight-box.clientHeight),reverse=getComputedStyle(box).flexDirection==='column-reverse';
      offsets.push(r.top-box.getBoundingClientRect().top-box.clientTop+box.scrollTop+(reverse?extent:0)-g.startPx);
      if(e.turnKey===matches[0].turnKey&&(exact(row)||Array.from(row.querySelectorAll(selector)).some(exact)))targetMeasured=true;
    }
    if(!root?.isConnected||offsets.length<2||Math.max(...offsets)-Math.min(...offsets)>3)return {code:'unsupported',reason:'uncalibrated-geometry'};
    if(!active())return {code:'cancelled'};
    if(operation==='measure')return targetMeasured?{code:'measured',reason:'exact-native-geometry'}:{code:'unsupported',reason:'target-not-measured'};
    const extent=Math.max(0,root.scrollHeight-root.clientHeight),reverse=getComputedStyle(root).flexDirection==='column-reverse';
    const padding=parseFloat(getComputedStyle(root).scrollPaddingTop)||0;
    const aim=Math.max(0,Math.min(extent,target.startPx+offsets[0]-padding));
    const pos=root.scrollTop+(reverse?extent:0);
    if(Math.abs(aim-pos)<=2)return {code:'no-progress',reason:'already-at-key'};
    root.scrollTo({top:aim-(reverse?extent:0),left:root.scrollLeft,behavior:'instant'});
    return {code:'aligned',reason:'calibrated-native-key'};
  }
  // Match the original scroll root's sticky-header inset. Use actual
  // mounted rows, not an assumed screen size or an arbitrary offset.
  let viewportOffsetPx;
  for(const e of list.entries){
    let row=list.api.getRowElement(e.turnKey);
    if(!row?.isConnected)continue;
    for(let box=row.parentElement;box;box=box.parentElement){
      if(box.scrollHeight>box.clientHeight+1&&/auto|scroll/.test(getComputedStyle(box).overflowY)){
        const inset=parseFloat(getComputedStyle(box).scrollPaddingTop);
        if(Number.isFinite(inset)&&inset>0)viewportOffsetPx=inset;
        break;
      }
    }
    if(viewportOffsetPx!==undefined)break;
  }
  const controller=new AbortController();let timeout,observer;
  const cancelled=new Promise(resolve=>{
    controller.signal.addEventListener('abort',()=>resolve({code:active()?'timeout':'cancelled'}),{once:true});
    timeout=setTimeout(()=>controller.abort(),Math.max(1000,Math.min(12000,timeoutMs)));
    observer=new MutationObserver(()=>{if(!active())controller.abort();});
    observer.observe(document.documentElement,{attributes:true,attributeFilter:[owner]});
  });
  try{
    const work=Promise.resolve().then(()=>{
      if(!active()){controller.abort();return {code:'cancelled'};}
      return list.api.scrollToKey(matches[0].turnKey,row=>{
        if(!active()){controller.abort();return row;}
        return Array.from(row.querySelectorAll(selector)).find(exact)||row;
      },{align:'top',signal:controller.signal,...(viewportOffsetPx!==undefined?{viewportOffsetPx}:{})});
    }).then(()=>({code:active()&&!controller.signal.aborted?'dispatched':'cancelled'}),()=>({code:active()?'failed':'cancelled'}));
    return await Promise.race([work,cancelled]);
  } finally {clearTimeout(timeout);observer?.disconnect();}
}
if(typeof module==='object'&&module.exports)module.exports={pagecraftNativeLocate};

/* Normal Chrome MV3 declarative MAIN-world entry point. The page only gets
 * a narrow navigation relay; no extension API, storage, credentials or content
 * are shared through it. The isolated outline independently verifies landing. */
if(typeof document==='object'&&typeof window==='object'&&!globalThis.__pagecraftNativeHostBridge27Speed){
  globalThis.__pagecraftNativeHostBridge27Speed=true;
  document.addEventListener('pagecraft:native-host-request-v27speed',async event=>{
    let data;try{data=JSON.parse(event.detail);}catch{return;}
    if(!data||typeof data.requestId!=='string'||document.documentElement.getAttribute('data-pagecraft-outline-request')!==data.requestId)return;
    let result;try{result=await pagecraftNativeLocate(data);}catch{result={code:'failed'};}
    const safe={code:result.code,reason:result.reason,entries:result.entries,covered:result.covered,targetReady:result.targetReady};
    document.dispatchEvent(new CustomEvent('pagecraft:native-host-result-v27speed',{detail:JSON.stringify({requestId:data.requestId,callId:data.callId,result:safe})}));
  });
}

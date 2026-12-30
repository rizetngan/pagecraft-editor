// PageCraft in-page navigation PoC. No route writes, network requests, React
// private state, synthetic wheel events or third-party runtime dependency.
// Based on the documented separation of branch index and rendered viewport,
// independently implemented against message identities and measured geometry.
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.PageCraftVirtualSeek=api;
})(globalThis,()=>{
  'use strict';
  const finite=Number.isFinite;
  function validPoint(p){return Number.isInteger(p.rank)&&p.rank>=0&&finite(p.top)&&finite(p.bottom)&&p.bottom>=p.top;}
  function clamp(v,max){return Math.max(0,Math.min(max,v));}
  // Search brackets are valid only within the same coordinate generation.
  // An asynchronously resized or prepended list invalidates old coordinates.
  function plan(snapshot,target,history){
    const {extent,viewport,position,generation}=snapshot;
    if(![extent,viewport,position].every(finite)||extent<0||viewport<1)return {kind:'stop',reason:'missing-root'};
    const own=snapshot.points.filter(validPoint).sort((a,b)=>a.rank-b.rank);
    if(!own.length)return {kind:'wait',reason:'no-ranked-body'};
    const samples=history.generation===generation?history.points:[];
    const byRank=new Map(samples.filter(validPoint).map(p=>[p.rank,p]));
    own.forEach(p=>byRank.set(p.rank,p));
    const points=[...byRank.values()].sort((a,b)=>a.rank-b.rank);
    // Different roots, detached shells, stale branches and visual-order
    // conflicts are not safe interpolation evidence.
    if(points.some((p,i)=>i&&p.top<points[i-1].top-2))return {kind:'wait',reason:'inconsistent-coordinates',points:own};
    const exact=own.find(p=>p.rank===target&&p.exact);
    if(exact)return {kind:'align',top:clamp(exact.top-snapshot.inset,extent),points};
    const placeholder=snapshot.slot;
    if(placeholder&&finite(placeholder.top)&&placeholder.rank===target){
      return {kind:'move',reason:'verified-slot',top:clamp(placeholder.top-snapshot.inset,extent),points};
    }
    const lo=points.filter(p=>p.rank<target).at(-1),hi=points.find(p=>p.rank>target);
    if(lo&&hi){
      // Bracket by verified message positions, using midpoint in *rank* space
      // only inside those measured bounds. Force progress without blind
      // global proportional jumps or repeatedly scanning viewport by viewport.
      const left=lo.bottom-viewport*0.25,right=hi.top-viewport*0.25;
      if(right-left<2)return {kind:'wait',reason:'target-between-mounted-bodies',points};
      const ratio=(target-lo.rank)/(hi.rank-lo.rank);
      return {kind:'move',reason:'measured-bracket',top:clamp(left+(right-left)*Math.min(.85,Math.max(.15,ratio)),extent),points};
    }
    // There is no proof of a target's offset outside the current measured
    // bracket. Move to the actual edge of the existing list, which is how
    // the host mounts/paginates history. This is not success; inspect again
    // after the host's natural layout changes. No guessed message height.
    const edge=target<points[0].rank?0:extent;
    return {kind:'move',reason:edge===0?'earlier-edge':'later-edge',top:edge,points};
  }
  // An adapter owns the actual DOM, not this planner. Only one task at a
  // time; abort and route-change checks before all writes. Total budget is
  // fixed, and stagnant or oscillating ranges end rather than looping.
  async function seek({adapter,target,signal,deadlineMs=30000,maxMoves=16,quietMs=3000,maxCorrections=2}){
    const start=adapter.now(),history={generation:null,points:[]},visited=new Map();
    let moves=0,corrections=0,firstStable=null,stableSince=0,seenTarget=false;
    const alive=()=>!signal?.aborted&&adapter.active();
    const finish=(ok,reason)=>({ok,reason,moves,corrections,elapsed:adapter.now()-start});
    while(alive()&&adapter.now()-start<deadlineMs){
      const snap=adapter.snapshot();
      if(!snap)return finish(false,'missing-root');
      const body=snap.body;
      if(body?.exact&&body.visible){
        const stamp=body.stamp;
        if(stamp!==firstStable){firstStable=stamp;stableSince=adapter.now();}
        seenTarget=true;
        if(adapter.now()-stableSince>=quietMs)return finish(true,'exact-stable');
        await adapter.wait(120,signal);continue;
      }
      if(seenTarget){
        // A target that has appeared must not disappear and re-appear while
        // being called successful. Fail closed; live acceptance rejects
        // any visible-then-lost jump. No chasing the native page indefinitely.
        if(!body?.exact)return finish(false,'target-recycled-after-arrival');
        if(corrections>=maxCorrections)return finish(false,'unstable-after-arrival');
      }
      firstStable=null;
      const result=body?.exact
        ?{kind:'align',top:body.aim,points:snap.points,reason:'exact-body'}
        :plan(snap,target,history);
      if(result.kind==='stop')return finish(false,result.reason);
      if(result.points){history.generation=snap.generation;history.points=result.points;}
      if(result.kind==='wait'){
        await adapter.wait(250,signal);continue;
      }
      if(!finite(result.top))return finish(false,'invalid-offset');
      const key=[snap.generation,snap.signature,result.reason,Math.round(result.top)].join(':');
      const visits=visited.get(key)||0;
      if(visits>=2)return finish(false,'no-progress');
      visited.set(key,visits+1);
      const movesViewport=Math.abs(result.top-snap.position)>1;
      if(movesViewport&&moves>=maxMoves)return finish(false,'move-budget');
      if(!alive())break;
      if(seenTarget)corrections++;
      // Adapter may decide no write is required (already at pagination edge).
      // Wait for actual host changes; no duplicate network calls or events.
      if(movesViewport){adapter.move(result.top);moves++;}
      const edge=result.reason?.endsWith('-edge');
      const waitStart=adapter.now(), waitBudget=edge?4500:1300;
      // A cold history request may take several seconds. Observe actual
      // change without hammering the scroll root or dispatching more events.
      do {
        await adapter.wait(edge?300:160,signal);
        if(!alive())break;
        const changed=adapter.snapshot();
        if(!changed)break;
        const brackets=changed.points.some(p=>p.rank<target)&&
          [...changed.points,...history.points].some(p=>p.rank>target)||
          changed.points.some(p=>p.rank>target)&&history.points.some(p=>p.rank<target);
        if(changed.body?.exact||changed.generation!==snap.generation||
           (!edge&&changed.signature!==snap.signature)||(edge&&brackets))break;
      }while(adapter.now()-waitStart<waitBudget&&adapter.now()-start<deadlineMs);
    }
    return finish(false,alive()?'deadline':'cancelled');
  }
  return Object.freeze({plan,seek});
});

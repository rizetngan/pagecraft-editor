const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{JSDOM}=require('jsdom');
test('real outline button dispatches exact native IDs, preserves full index and draft',async()=>{
 const win=new JSDOM('<!doctype html><main id="thread" style="overflow-y:auto;height:800px"></main><textarea id="prompt-textarea">unsent text</textarea>',{url:'https://chatgpt.com/c/synthetic-poc',runScripts:'outside-only',pretendToBeVisual:true}).window;
 const {document}=win,root=document.querySelector('main'),count=70,origin=win.performance.timeOrigin;
 const h=Array.from({length:count},(_,i)=>i%11===0?2500:280+(i*137)%720),tops=[0];h.forEach(x=>tops.push(tops.at(-1)+x));
 let pos=tops.at(-1)-800,requests=0,moves=0,workerCalls=0,hydrated=true,searches=0,searchClicks=0;let displaced=false,displaceOn=null,uncoveredDisplacement=false,hostNotReady=2;
 const rect=(top,height,width=700)=>({top,bottom:top+height,x:0,y:top,left:0,right:width,width,height});
 Object.defineProperties(root,{clientHeight:{value:800},clientWidth:{value:1000},clientTop:{value:0},scrollHeight:{get:()=>tops.at(-1)},scrollTop:{get:()=>pos,set:v=>{pos=v}}});
 const mount=()=>{
   const frag=document.createDocumentFragment();
   for(let i=0;i<count;i++){
    if(tops[i]+h[i]<pos-1000||tops[i]>pos+1700)continue;
    const turn=document.createElement('article');turn.dataset.virtualizedTurn='true';turn.dataset.rank=String(i);
    turn.innerHTML='<div data-message-id="m'+i+'" data-message-author-role="'+(i%2?'assistant':'user')+'"><div class="markdown">repeat '+(i%3)+'</div>'+(i===55?'<canvas></canvas>':'')+'</div>';
    frag.append(turn);
   }
   root.replaceChildren(frag);
 };
 root.scrollTo=({top})=>{moves++;pos=Math.max(0,Math.min(tops.at(-1)-800,top));mount();root.dispatchEvent(new win.Event('scroll'));};
 win.HTMLElement.prototype.getBoundingClientRect=function(){const turn=this.closest('article[data-rank]');if(turn){const i=Number(turn.dataset.rank);return rect(tops[i]-pos,h[i]);}return this===root?rect(0,800,1000):rect(0,30,300)};
 win.HTMLElement.prototype.getClientRects=function(){return this.closest('[hidden]')?[]:[this.getBoundingClientRect()]};
 win.HTMLElement.prototype.checkVisibility=function(){return !this.closest('[hidden]')};
 Object.defineProperty(win.HTMLElement.prototype,'innerText',{get(){return this.textContent},configurable:true});
 win.ResizeObserver=class{observe(){}disconnect(){}};
 win.matchMedia=()=>({matches:false,addEventListener(){}});
 win.CSS={escape:x=>String(x)};
 Object.defineProperty(win,'innerHeight',{value:900});Object.defineProperty(win,'innerWidth',{value:1200});
 win.fetch=()=>{throw Error("unexpected network")};
 win.FastTextExporter={async loadConversation(){requests++;return {messages:Array.from({length:count},(_,i)=>({id:'m'+i,role:i%2?'assistant':'user',summary:i===2?'A unique search phrase for the first historical answer':'repeat '+(i%3)}))}}};
 win.chrome={runtime:{sendMessage(){throw Error('unexpected worker route')}}};
 document.addEventListener('pagecraft:native-host-request-v27speed',e=>{
   const m=JSON.parse(e.detail);workerCalls++;assert.equal(m.conversationId,'synthetic-poc');assert.equal(document.documentElement.getAttribute('data-pagecraft-outline-request'),m.requestId);
   let result;if(m.operation==='coverage')result={code:hydrated?'complete':'partial',covered:hydrated?count:5,entries:hydrated?count:5,targetReady:hydrated};
   else if(m.operation==='page'){searches++;hydrated=true;result={code:'complete',covered:count,entries:count,targetReady:true};}
   else if(m.operation==='measure')result={code:m.messageId==='m64'?'measured':'unsupported',reason:m.messageId==='m64'?'exact-native-geometry':'no-geometry'};
   else if(m.operation==='align')result={code:'unsupported',reason:'no-geometry'};
   else if(m.inspectOnly&&hostNotReady>0){hostNotReady--;result={code:'unsupported',reason:'no-visible-host-scope'};}
   else if(m.inspectOnly)result={code:hydrated?'ready':'needs-hydration'};
   else{const i=Number(m.messageId.slice(1));pos=tops[i];mount();result={code:'dispatched'};
   if(i===64)setTimeout(()=>{root.querySelector('[data-message-id=m64] .markdown')?.append(' late text');},1000);
   if(displaceOn===i&&!displaced){displaced=true;setTimeout(()=>{uncoveredDisplacement=!document.querySelector('[data-archive-owned=outline-positioning]');pos=tops[count-2];mount();},2400);}
 }
   document.dispatchEvent(new win.CustomEvent('pagecraft:native-host-result-v27speed',{detail:JSON.stringify({requestId:m.requestId,callId:m.callId,result})}));
 });
 const load=f=>win.eval(fs.readFileSync(path.join(__dirname,'../extension',f),'utf8'));
 const sleep=ms=>new Promise(r=>setTimeout(r,ms)),until=async(fn,limit=10000)=>{const t=Date.now();while(Date.now()-t<limit){if(fn())return;await sleep(60)}throw Error('timeout')};
 try{
   mount();for(const f of ['locales/en.js','i18n.js','outline-native-relay.js','outline-native-hydration.js','conversation-outline.js'])load(f);
   const shadow=document.querySelector('[data-archive-owned=conversation-outline]').shadowRoot;
   shadow.querySelector('#toggle').click();
   await until(()=>shadow.querySelectorAll('#rows button[data-id]').length===count);
   for(const i of [3,64,14]){
     const b=shadow.querySelector('#rows button[data-id=m'+i+']');const started=win.performance.now();b.click();
     await until(()=>shadow.querySelector('#status').dataset.result==='stable',10000);
     assert.equal(shadow.querySelector('#rows button[aria-current=true]').dataset.id,'m'+i);
     if(i===64){assert.equal(shadow.querySelector('#status').dataset.seekReason,'host-measured-stable');assert.ok(win.performance.now()-started>=2400&&win.performance.now()-started<4100,'late content mutation resets the short window but avoids fixed 4.5s waiting');}
     const node=root.querySelector('[data-message-id=m'+i+']');
     assert.ok(node&&node.getBoundingClientRect().top>=-2&&node.getBoundingClientRect().top<800);
     assert.equal(shadow.querySelectorAll('#rows button[data-id]').length,count);
     assert.equal(document.querySelector('#prompt-textarea').value,'unsent text');
     assert.equal(win.performance.timeOrigin,origin);assert.equal(win.location.pathname,'/c/synthetic-poc');
   }
   assert.equal(requests,1);assert.equal(workerCalls,11);assert.equal(moves,0);
   hydrated=false;
   // A cold jump with an active draft cannot open native search.
   shadow.querySelector('#rows button[data-id=m2]').click();
   await until(()=>shadow.querySelector('#status').dataset.result==='unavailable');
   assert.equal(shadow.querySelector('#status').dataset.seekReason,'protected-cold');
   assert.equal(workerCalls,12);assert.equal(document.querySelector('#prompt-textarea').value,'unsent text');
   // Once the composer clears, load only until the native target is available.
   document.querySelector('#prompt-textarea').value='';
   shadow.querySelector('#toggle').click();shadow.querySelector('#toggle').click();
   await until(()=>requests===2);await sleep(180);
   assert.equal(searches,0,'opening an unprotected cold outline must not preload history');
   assert.equal(workerCalls,12);
   shadow.querySelector('#rows button[data-id=m2]').click();
   await until(()=>shadow.querySelector('#status').dataset.result==='stable',15000);
   assert.equal(shadow.querySelector('#rows button[aria-current=true]').dataset.id,'m2');
   assert.equal(searches,1);assert.equal(searchClicks,0);assert.equal(workerCalls,17);assert.equal(moves,0);
   assert.equal(requests,2);assert.equal(shadow.querySelectorAll('#rows button[data-id]').length,count);
   assert.equal(win.performance.timeOrigin,origin);
   // Host accepts the exact jump then asynchronously recycles the target.
   // A verified second native dispatch may happen only behind the cover.
   displaceOn=55;
   shadow.querySelector('#rows button[data-id=m55]').click();
   await until(()=>document.querySelector('[data-archive-owned=outline-positioning]'));
   await until(()=>shadow.querySelector('#status').dataset.result==='stable',15000);
   assert.ok(displaced);assert.equal(uncoveredDisplacement,false);
   assert.equal(shadow.querySelector('#rows button[aria-current=true]').dataset.id,'m55');
   assert.ok(root.querySelector('[data-message-id=m55]'));assert.equal(document.querySelector('[data-archive-owned=outline-positioning]'),null);
   assert.equal(workerCalls,21);
   // Clicking an already-onscreen exact target requires inspection but no
   // scroll or stability delay. It must preserve the current reading position.
   const beforeVisible=win.performance.now(),beforeMoves=moves;
   shadow.querySelector('#rows button[data-id=m55]').click();
   await until(()=>shadow.querySelector('#status').dataset.seekReason==='already-visible',1000);
   assert.ok(win.performance.now()-beforeVisible<1000);assert.equal(moves,beforeMoves);
   // Cancellation removes the temporary cover and invalidates the route.
   shadow.querySelector('#rows button[data-id=m9]').click();
   await until(()=>document.querySelector('[data-archive-owned=outline-positioning]'));
   shadow.querySelector('#stop').click();
   assert.equal(document.querySelector('[data-archive-owned=outline-positioning]'),null);
   assert.equal(document.documentElement.hasAttribute('data-pagecraft-outline-request'),false);
 }finally{document.querySelector("[data-archive-owned=conversation-outline]")?.remove();await sleep(100);win.close();}
});

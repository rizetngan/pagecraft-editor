const assert=require('node:assert/strict'),{test}=require('node:test');
const fs=require('node:fs'),path=require('node:path');
const {plan,seek}=require('../extension/outline-virtual-seek.js');
function fixture({count=240,loaded=240,initial=null,delayed=750,refuse=false,loss=false}={}){
 let now=0,oldest=count-loaded,pos=0,version=0,scheduled=0,desired=-1,active=true,firstVisible=null,writes=[];
 const heights=Array.from({length:count},(_,i)=>i%23===0?18000:110+(i*317)%1200);
 const abs=[0];for(const h of heights)abs.push(abs.at(-1)+h);
 const total=()=>abs[count]-abs[oldest],extent=()=>Math.max(0,total()-800);
 pos=initial==null?extent():initial;
 const at=i=>abs[i]-abs[oldest];
 const ids=()=>Array.from({length:count-oldest},(_,i)=>i+oldest).filter(i=>at(i)+heights[i]>=pos-1200&&at(i)<=pos+2000);
 function snapshot(){
  const list=ids(),body=list.includes(desired)?{exact:true,visible:at(desired)>=pos&&at(desired)<pos+780,
    aim:Math.max(0,Math.min(extent(),at(desired)-80)),stamp:'v'+version+':'+pos}:null;
  if(body?.visible&&firstVisible===null)firstVisible=now;
  if(loss&&firstVisible!==null&&now-firstVisible>600){return {extent:extent(),viewport:800,position:pos,inset:80,points:[],slot:null,body:null,generation:String(version),signature:'gone'};}
  return {extent:extent(),viewport:800,position:pos,inset:80,points:list.map(rank=>({rank,top:at(rank),bottom:at(rank)+heights[rank],exact:true})),
   slot:null,body,generation:String(version),signature:list.join(',')};
 }
 const adapter={snapshot,active:()=>active,now:()=>now,move(t){
   writes.push(t);pos=Math.max(0,Math.min(extent(),t));
   if(pos===0&&oldest>0&&!scheduled&&!refuse)scheduled=now+delayed;
 },async wait(ms){now+=ms;if(scheduled&&now>=scheduled){
   const newOldest=Math.max(0,oldest-16),delta=abs[oldest]-abs[newOldest];
   oldest=newOldest;pos+=delta;version++;scheduled=0;
 }}};
 return {adapter,writes,select(i){desired=i;firstVisible=null},cancel(){active=false},get oldest(){return oldest}};
}
test('planner uses exact slot geometry rather than proportion of global message count',()=>{
 const p=plan({extent:65000,viewport:800,position:10000,inset:80,generation:1,points:[{rank:8,top:300,bottom:1000}],slot:{rank:97,top:53000}},97,{generation:null,points:[]});
 assert.equal(p.reason,'verified-slot');assert.equal(p.top,52920);
});
test('planner interpolates exclusively inside verified rank bracket; stale extent ignored',()=>{
 const snap={extent:50000,viewport:800,position:2000,inset:80,generation:'new',points:[{rank:1,top:100,bottom:400},{rank:9,top:10000,bottom:11000}],slot:null};
 assert.ok(plan(snap,5,{generation:'old',points:[{rank:5,top:99999,bottom:100000}]}).top<10000);
 assert.equal(plan({...snap,points:[{rank:1,top:5000,bottom:6000},{rank:9,top:100,bottom:200}]},5,{generation:null,points:[]}).reason,'inconsistent-coordinates');
});
test('already mounted exact destination align, no extra probing',async()=>{
 const f=fixture({count:240});f.select(239);
 const r=await seek({adapter:f.adapter,target:239,quietMs:480});assert.ok(r.ok,JSON.stringify(r));assert.ok(r.moves<=1);
});
test('240 irregular-height messages: distant first/last/middle alternation',async()=>{
 const f=fixture();for(const i of [2,220,16,185,59,230,1,116,75,239]){
   f.select(i);const r=await seek({adapter:f.adapter,target:i,quietMs:480,maxMoves:20});
   assert.ok(r.ok,JSON.stringify({i,...r}));assert.ok(r.moves<=20);
 }
});
test('cold pagination waits for natural extent updates; does not count partial DOM as full',async()=>{
 const f=fixture({loaded:32,delayed:1700});f.select(32);
 const r=await seek({adapter:f.adapter,target:32,maxMoves:20,deadlineMs:35000,quietMs:480});
 assert.ok(r.ok,JSON.stringify(r));assert.ok(f.oldest<=32);assert.ok(r.moves<=20);
});
test('unresponsive pagination stops after bounded same-window attempts',async()=>{
 const f=fixture({loaded:32,refuse:true});f.select(0);
 const r=await seek({adapter:f.adapter,target:0,quietMs:480});
 assert.equal(r.ok,false);assert.equal(r.reason,'no-progress');assert.ok(r.moves<=2);
});
test('target recycled after becoming visible is not success',async()=>{
 const f=fixture({loss:true});f.select(239);
 const r=await seek({adapter:f.adapter,target:239,quietMs:1200});
 assert.equal(r.ok,false);assert.equal(r.reason,'target-recycled-after-arrival');
});
test('route or user cancellation never writes again',async()=>{
 const f=fixture(),signal=new AbortController();f.select(4);
 const wait=f.adapter.wait;f.adapter.wait=async(ms)=>{await wait(ms);signal.abort();};
 const r=await seek({adapter:f.adapter,target:4,signal:signal.signal});assert.equal(r.reason,'cancelled');assert.equal(f.writes.length,1);
});
test('candidate button uses exact native host adapter, no document reload or guessed scrolling fallback',()=>{
 const src=fs.readFileSync(path.join(__dirname,'../extension/conversation-outline.js'),'utf8');
 const click=src.slice(src.indexOf('  async function jump(id'),src.indexOf('  // Native navigation can hydrate'));
 assert.match(click,/PageCraftNativeRelay/);assert.match(click,/initializeHistory/);assert.match(click,/target\(id,row.role\)/);assert.doesNotMatch(click,/location\.(assign|replace|reload)|engine.seek|fetch\(/);
 assert.doesNotMatch(src,/void resumeDirect\(\)/);
});
test('deterministic stress: 120 non-neighbouring hops, no false-positive body identity',async()=>{
 const f=fixture({count:400});let last=399,seed=1234567;
 for(let n=0;n<120;n++){
   seed=(Math.imul(seed,1664525)+1013904223)>>>0;
   const i=n%2?250+seed%150:seed%150;
   assert.ok(Math.abs(i-last)>=100);
   f.select(i);const r=await seek({adapter:f.adapter,target:i,quietMs:240,maxMoves:20,deadlineMs:35000});
   assert.ok(r.ok,JSON.stringify({i,last,n,...r}));last=i;
 }
});

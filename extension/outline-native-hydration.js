/* Independent cold-start adapter. One native search interaction is allowed
 * per click. A search result is selected ONLY by exact conversation and message
 * IDs; search text is never treated as evidence of the final message. */
(function(root){
'use strict';
const pathId=p=>String(p||'').match(/^\/(?:g\/[\w-]+\/)?c\/([\w-]+)\/?$/)?.[1]||'';
function queryPlan(rows,targetId){
 const target=rows.find(r=>r.id===targetId);if(!target)return null;
 const candidates=[target,...rows.filter(r=>r!==target&&r.role==='user'),...rows.filter(r=>r!==target&&r.role!=='user')];
 const labels=rows.map(r=>String(r.label||'').normalize('NFKC').toLowerCase());
 for(const row of candidates){
  const label=String(row.label||'').replace(/\s+/g,' ').trim();
  const fragments=label.split(/(?:\*{1,3}|`+|#{1,6}|[\u3002\uff01\uff1f\uff1b\n]|\s[-|]\s)/).map(x=>x.trim().replace(/^[-:\uff1a\s]+|[-:\uff1a\s]+$/g,''));
  const ranked=fragments.filter(x=>x.length>=12&&/[\p{L}\p{N}]/u.test(x)).map(x=>x.slice(0,46).trim()).sort((a,b)=>b.length-a.length);
  const query=ranked.find(q=>labels.filter(s=>s.includes(q.normalize('NFKC').toLowerCase())).length===1);
  if(query)return {seedId:row.id,query};
 }
 return null;
}
function exactLinks(doc,origin,conversationId,seedId){
 return Array.from(doc.querySelectorAll('a[role=option][href]')).filter(a=>{
  try{const u=new URL(a.getAttribute('href'),origin);return u.origin===origin&&pathId(u.pathname)===conversationId&&u.searchParams.get('messageId')===seedId&&u.searchParams.get('src')==='history_search'&&(!a.target||a.target==='_self');}catch{return false;}
 });
}
async function hydrate({document:doc,window:win,plan,conversationId,active,wait}){
 const visible=e=>!!e?.isConnected&&!!e.getBoundingClientRect().height&&!e.closest('[hidden],[inert],[aria-hidden="true"],[data-archive-owned]')&&win.getComputedStyle(e).visibility!=='hidden';
 const dialogs=()=>Array.from(doc.querySelectorAll('[role=dialog]')).filter(visible);
 const inputs=()=>Array.from(doc.querySelectorAll('input[role=combobox]')).filter(visible);
 const until=async(f,ms)=>{const deadline=win.performance.now()+ms;while(active()&&win.performance.now()<deadline){const x=f();if(x)return x;await wait(150);}return null;};
 if(!active()||!plan||dialogs().length||inputs().length)return {code:'blocked'};
 const open=Array.from(doc.querySelectorAll('button[aria-label],[role=button][aria-label]')).filter(e=>visible(e)&&['\u641c\u7d22','Search chats','Search'].includes(e.getAttribute('aria-label')));
 if(open.length!==1)return {code:'unsupported'};
 let createdDialog=null,input=null,clicked=false,userIntervened=false;
 const touch=e=>{if(e.isTrusted&&createdDialog?.contains(e.target))userIntervened=true;};
 doc.addEventListener('pointerdown',touch,true);doc.addEventListener('keydown',touch,true);
 try{
  const alive=()=>active()&&!userIntervened;
  open[0].click();
  input=await until(()=>{const found=inputs();return found.length===1&&dialogs().length===1&&dialogs()[0].contains(found[0])?found[0]:null;},3000);
  if(!input||!alive())return {code:'cancelled'};
  createdDialog=input.closest('[role=dialog]');
  if(input.value)return {code:'blocked'};
  const setter=Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype,'value')?.set;
  if(!setter)return {code:'unsupported'};
  setter.call(input,plan.query);input.dispatchEvent(new win.Event('input',{bubbles:true,composed:true}));
  const link=await until(()=>{if(!alive()||input.value!==plan.query)return null;const links=exactLinks(createdDialog,win.location.origin,conversationId,plan.seedId).filter(visible);return links.length===1?links[0]:null;},10000);
  if(!link||!alive())return {code:userIntervened?'cancelled':'no-exact-hit'};
  // Dispatch to the actual site's rendered link. If its router does not
  // intercept the click, cancel the browser's default full-document reload.
  let bubbleReached=false,hostPrevented=false;
  const guard=e=>{bubbleReached=true;hostPrevented=e.defaultPrevented;e.preventDefault();};
  win.addEventListener('click',guard,{once:true});
  try{link.dispatchEvent(new win.MouseEvent('click',{bubbles:true,cancelable:true,composed:true,button:0}));}finally{win.removeEventListener('click',guard);}
  clicked=true;
  if(!bubbleReached||!hostPrevented)return {code:'unverified-native-link'};
  const closed=await until(()=>!visible(createdDialog),10000);
  if(!closed||!alive()||pathId(win.location.pathname)!==conversationId)return {code:'cancelled'};
  return {code:'hydration-dispatched'};
 }finally{
  doc.removeEventListener('pointerdown',touch,true);doc.removeEventListener('keydown',touch,true);
  // Don't send Escape or close a dialog the user is interacting with. A
  // failed native search stays visible for the person to inspect/close.
 }
}
const api={queryPlan,exactLinks,hydrate};if(typeof module==='object'&&module.exports)module.exports=api;else root.PageCraftNativeHydration=api;
})(globalThis);

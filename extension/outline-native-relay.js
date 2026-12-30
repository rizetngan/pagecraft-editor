(function(root){'use strict';
function request({document:doc,window:win,conversationId,messageId,requestId,inspectOnly,operation="locate",expectedIds=[],stopAtTarget=false,signal}){
 return new Promise(resolve=>{
  if(signal?.aborted){resolve({code:'cancelled'});return;}
  const callId=win.crypto.randomUUID();let timer;
  function cleanup(){clearTimeout(timer);doc.removeEventListener('pagecraft:native-host-result-v27speed',receive);signal?.removeEventListener('abort',abort);}
  function end(result){cleanup();resolve(result);}
  function abort(){end({code:'cancelled'});}
  function receive(event){let data;try{data=JSON.parse(event.detail);}catch{return;}
   if(data?.requestId!==requestId||data.callId!==callId||typeof data.result?.code!=='string')return;
   end(data.result);
  }
  doc.addEventListener('pagecraft:native-host-result-v27speed',receive);signal?.addEventListener('abort',abort,{once:true});
  timer=setTimeout(()=>end({code:'unsupported',reason:'main-world-bridge-timeout'}),operation==="page"?29000:inspectOnly?3500:12500);
  doc.dispatchEvent(new win.CustomEvent('pagecraft:native-host-request-v27speed',{detail:JSON.stringify({conversationId,messageId,requestId,callId,inspectOnly:inspectOnly===true,operation,expectedIds,stopAtTarget})}));
 });
}
// Only a missing *read-only* response can trigger a single same-document
// bridge installation and repeat inspection. Never replay page/locate/align
// actions on timeout: the first native operation may still be in progress.
async function relay(args){
 const result=await request(args);
 if(args.inspectOnly!==true||result.reason!=='main-world-bridge-timeout'||args.signal?.aborted)return result;
 const runtime=root.chrome?.runtime;if(!runtime?.sendMessage)return result;
 let timer,abort;
 try{
  const ensured=await Promise.race([Promise.resolve().then(()=>runtime.sendMessage({type:'outline:native-ensure',conversationId:args.conversationId})),new Promise(resolve=>{
   timer=setTimeout(()=>resolve({code:'unsupported'}),5000);
   abort=()=>resolve({code:'cancelled'});args.signal?.addEventListener('abort',abort,{once:true});
  })]);
  if(args.signal?.aborted||ensured?.code==='cancelled')return {code:'cancelled'};
  if(ensured?.code!=='ready')return {code:'unsupported',reason:'main-world-bridge-injection-failed'};
  return request(args);
 }catch{return {code:args.signal?.aborted?'cancelled':'unsupported',reason:'main-world-bridge-injection-failed'};}
 finally{clearTimeout(timer);if(abort)args.signal?.removeEventListener('abort',abort);}
}
const api={relay};if(typeof module==='object'&&module.exports)module.exports=api;else root.PageCraftNativeRelay=api;
})(globalThis);

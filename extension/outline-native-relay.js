(function(root){'use strict';
function relay({document:doc,window:win,conversationId,messageId,requestId,inspectOnly,operation="locate",expectedIds=[],signal}){
 return new Promise(resolve=>{
  if(signal?.aborted){resolve({code:'cancelled'});return;}
  const callId=win.crypto.randomUUID();let timer;
  function cleanup(){clearTimeout(timer);doc.removeEventListener('pagecraft:native-host-result',receive);signal?.removeEventListener('abort',abort);}
  function end(result){cleanup();resolve(result);}
  function abort(){end({code:'cancelled'});}
  function receive(event){let data;try{data=JSON.parse(event.detail);}catch{return;}
   if(data?.requestId!==requestId||data.callId!==callId||typeof data.result?.code!=='string')return;
   end(data.result);
  }
  doc.addEventListener('pagecraft:native-host-result',receive);signal?.addEventListener('abort',abort,{once:true});
  timer=setTimeout(()=>end({code:'unsupported',reason:'main-world-bridge-timeout'}),operation==="page"?29000:inspectOnly?3500:12500);
  doc.dispatchEvent(new win.CustomEvent('pagecraft:native-host-request',{detail:JSON.stringify({conversationId,messageId,requestId,callId,inspectOnly:inspectOnly===true,operation,expectedIds})}));
 });
}
const api={relay};if(typeof module==='object'&&module.exports)module.exports=api;else root.PageCraftNativeRelay=api;
})(globalThis);

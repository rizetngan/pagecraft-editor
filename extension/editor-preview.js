(function(){
  'use strict';
  let active=document.querySelector('iframe'),staged=null;
  function activate(){
    if(!staged)return;
    const old=active;active=staged;staged=null;
    active.style.cssText='';active.removeAttribute('aria-hidden');old?.remove();
  }
  function stage(html){
    staged?.remove();
    staged=active.cloneNode(false);
    staged.setAttribute('aria-hidden','true');
    staged.style.cssText='position:absolute;inset:0;visibility:hidden;pointer-events:none';
    staged.srcdoc=html;document.body.append(staged);
  }
  window.addEventListener('message',event=>{
    const d=event.data;if(!d||typeof d.type!=='string')return;
    if(event.source===parent){
      if(d.type==='chat-export:preview-document'&&typeof d.html==='string'){stage(d.html);return;}
      if(d.type==='chat-export:activate-document'){activate();return;}
      if(d.type.startsWith('chat-export:')){
        if(d.type==='chat-export:capture-viewport')active?.contentWindow?.postMessage(d,'*');
        else if(d.type==='chat-export:set-theme'){
          active?.contentWindow?.postMessage(d,'*');staged?.contentWindow?.postMessage(d,'*');
        }else(staged||active)?.contentWindow?.postMessage(d,'*');
      }
      return;
    }
    if(staged&&event.source===staged.contentWindow&&['chat-export:preview-ready','chat-export:viewport-restored'].includes(d.type)){
      if(d.type==='chat-export:viewport-restored')activate();
      parent.postMessage(d,'*');return;
    }
    if(event.source===active?.contentWindow&&d.type.startsWith('chat-export:'))parent.postMessage(d,'*');
  });
  parent.postMessage({type:'chat-export:preview-host-ready'},'*');
})();

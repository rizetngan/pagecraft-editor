import '../extension/diagram-model.js';

export function mountLocalGraphs(doc,{layout,commit,flush,note,signal,editorUrl}){
 const M=globalThis.PageCraftGraph,win=doc.defaultView;
 const selectors='.pc-diagram > figure > img,figure.dil-diagram > img';
 let dialog=null,shutdown=null;
 const close=()=>shutdown?.();
 const style=doc.createElement('style');
 if(editorUrl){
  style.textContent=selectors.replaceAll(',',', ')+'{cursor:zoom-in!important}';
  doc.documentElement.append(style);
 }
 signal.addEventListener('abort',()=>{close();style.remove();},{once:true});
 function target(node){
  return editorUrl&&node?.closest?.(selectors)?.closest('.pc-diagram,figure.dil-diagram');
 }
 function open(figure){
  if(!figure||!flush())return false;
  const ref=layout.reference(figure),img=figure.querySelector('img'),code=figure.querySelector('details pre code');
  const source=code?.textContent?.trim(),original=M?.parse(source||'');
  if(!original||!ref?.loc||!img){note('此图没有可编辑的 Mermaid 流程图源码，保留原样。');return false;}
  let saved=null;try{const raw=figure.getAttribute('data-pc-graph-model');if(raw?.length<120000)saved=M.clean(JSON.parse(raw));}catch{}
  const graph=saved||original;
  const theme=doc.documentElement.dataset.theme==='dark'||doc.documentElement.classList.contains('dark')?'dark':'light';
  close();
  const box=doc.createElement('dialog'),frame=doc.createElement('iframe'),control=new win.AbortController();
  dialog=box;box.dataset.pagecraftGraphDialog='1';box.setAttribute('aria-label','编辑关系图');
  box.style.cssText='position:fixed;inset:0;margin:auto;padding:0;border:1px solid #8299ad;border-radius:13px;background:#171a21;width:min(1060px,calc(100vw - 32px));height:min(670px,calc(100vh - 30px));max-width:none;max-height:none;box-shadow:0 18px 65px #0005;overflow:hidden';
  frame.title='编辑关系图';frame.setAttribute('sandbox','allow-scripts');frame.style.cssText='display:block;width:100%;height:100%;border:0';
  function dismiss(){control.abort();if(dialog===box){dialog=null;shutdown=null;}box.remove();}
  shutdown=dismiss;
  signal.addEventListener('abort',dismiss,{once:true,signal:control.signal});
  box.addEventListener('cancel',e=>{e.preventDefault();dismiss();},{signal:control.signal});
  win.addEventListener('message',e=>{
    if(e.source!==frame.contentWindow||dialog!==box)return;
    if(e.data?.type==='pc-graph-cancel'){dismiss();return;}
    if(e.data?.type!=='pc-graph-apply'||!figure.isConnected||code.textContent.trim()!==source)return;
    const model=M.clean(e.data.graph),updated=model&&M.sourceOf(M.toFence(model)),image=model&&M.image(model,theme);
    if(!updated||!image)return;
    dismiss();
    commit([ref],()=>{
      figure.setAttribute('data-pc-graph-model',JSON.stringify(model));
      img.src=image;img.removeAttribute('srcset');code.textContent=updated;
    },'已更新关系图，另存副本即可保留。');
  },{signal:control.signal});
  frame.addEventListener('load',()=>frame.contentWindow?.postMessage({type:'pc-graph-init',graph,original,theme,locale:'zh-CN',documentWidth:Math.round(figure.getBoundingClientRect().width)},'*'),{once:true,signal:control.signal});
  frame.src=editorUrl;box.append(frame);doc.documentElement.append(box);
  try{box.showModal();}catch{dismiss();return false;}
  return true;
 }
 return {target,open};
}

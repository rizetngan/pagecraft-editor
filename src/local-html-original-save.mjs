// A file: URL gives us bytes, not a writable handle. Use the user's picker choice,
// match its name and opened bytes, and keep the handle only for this editing session.
export function makeOriginalSave(scope,raw,bom,name){
  const encode=text=>new TextEncoder().encode((bom?'\uFEFF':'')+text);
  let expected=encode(raw),handle=null;
  const supported=scope.location?.protocol==='file:'&&typeof scope.showOpenFilePicker==='function';
  const conflictMessage='原文件已在别处修改，本次没有覆盖。当前编辑仍保留，可点「另存 HTML」保存副本。';
  const conflict=(message=conflictMessage)=>Object.assign(Error(message),{conflict:true});
  async function unchanged(fileHandle){
    const file=await fileHandle.getFile();
    if(file.size!==expected.byteLength)return false;
    const bytes=new Uint8Array(await file.arrayBuffer());
    return bytes.length===expected.length&&bytes.every((v,i)=>v===expected[i]);
  }
  async function write(getSource){
    if(!supported)throw Error('当前浏览器不能直接写回原文件，请使用「另存 HTML」。');
    if(!handle){
      const [picked]=await scope.showOpenFilePicker({
        id:'pagecraft-original-html',multiple:false,
        types:[{description:'HTML',accept:{'text/html':['.html','.htm']}}],
        excludeAcceptAllOption:true
      });
      if(!picked||picked.name!==name)throw Error('请选择当前打开的原 HTML，本次没有写入文件。');
      if(!await unchanged(picked))throw conflict('所选文件内容与打开时不同，可能已被修改或选错了文件。本次没有覆盖，当前编辑可另存。');
      handle=picked;
    }else if(!await unchanged(handle))throw conflict();

    const permission={mode:'readwrite'};
    if(typeof handle.queryPermission==='function'&&await handle.queryPermission(permission)!=='granted'){
      try{if(await handle.requestPermission(permission)!=='granted')throw Error();}
      catch{throw Error('还没有原文件的写入权限。请再点一次「保存」并允许写入，或使用「另存 HTML」。');}
    }
    const next=encode(getSource());
    if(next.length===expected.length&&next.every((v,i)=>v===expected[i]))return false;

    const writer=await handle.createWritable({mode:'exclusive'});
    try{
      // Check again after opening the write stream, before committing any new bytes.
      if(!await unchanged(handle))throw conflict();
      await writer.write(next);
      if(!await unchanged(handle))throw conflict();
      await writer.close();
    }catch(error){
      try{await writer.abort();}catch{}
      throw error;
    }
    expected=next;
    return true;
  }
  return {supported,write,get bound(){return !!handle;}};
}

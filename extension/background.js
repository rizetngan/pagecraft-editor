// The words of its errors, in the language picked in the settings.
importScripts(...['en', 'zh_CN', 'zh_TW', 'ja', 'ko', 'es', 'pt_BR', 'fr', 'de', 'ru'].map(l => `locales/${l}.js`), 'i18n.js');
const I18n = globalThis.ChatExportI18n, t = I18n.t;
const allowed = url => /^https:\/\/(chatgpt\.com|chat\.openai\.com)\//.test(url || '');
// The panel lives in the page (manifest content_scripts) and the toolbar icon opens popup.html.
// Tabs opened before the extension was installed or reloaded have no script, or the old version's
// script cut off from the extension: they get the current one.
const contentFiles = () => chrome.runtime.getManifest().content_scripts[0].js;
const nativeHostFiles = () => ['outline-native-host.js'];
async function injectNativeHost(target) {
  return chrome.scripting.executeScript({target,files:nativeHostFiles(),world:'MAIN'});
}
// The manifest installs MAIN on newly loaded documents, not automatically
// on documents that were open before this extension was installed/updated.
// A read-only outline preflight may repair a missing bridge in precisely
// its originating top-level document, never in a different tab or route.
async function ensureNativeHost(message,sender) {
  if(sender.frameId!==0||!Number.isInteger(sender.tab?.id)||typeof sender.documentId!=='string'||!sender.documentId||!outlineId(message.conversationId))return {code:'unsupported'};
  try {
    const source=new URL(sender.url),tab=await chrome.tabs.get(sender.tab.id),live=new URL(tab?.url||'');
    if(!allowed(source.href)||!allowed(live.href)||source.origin!==live.origin||outlineConversation(live.pathname)!==message.conversationId)return {code:'unsupported'};
    const results=await injectNativeHost({tabId:sender.tab.id,documentIds:[sender.documentId]});
    if(!results?.some(r=>r.frameId===0&&r.documentId===sender.documentId))return {code:'unsupported'};
    return {code:'ready'};
  }catch{return {code:'unsupported'};}
}
// A target handoff survives one native document navigation, never stores a
// message body or composer draft, and is scoped to one extension session/tab.
const outlineKey = tabId => 'pagecraft-outline-direct:' + tabId;
const outlineConversation = pathname => String(pathname||'').match(/^\/(?:g\/[\w-]+\/)?c\/([\w-]+)\/?$/)?.[1]||'';
const outlinePath = pathname => !!outlineConversation(pathname);
const sameOutlineConversation = (a,b) => {const id=outlineConversation(a);return !!id&&id===outlineConversation(b);};
const outlineToken = value => typeof value === 'string' && /^[a-f0-9-]{36}$/.test(value);
const outlineId = value => typeof value === 'string' && /^[\w-]{1,128}$/.test(value);
// Compact, ephemeral directory labels only; never store full messages,
// summaries, attachments or drafts. Reject malformed/oversized snapshots.
function outlineIndexSnapshot(value){
  if(!Array.isArray(value)||!value.length||value.length>4000)return undefined;
  const seen=new Set(),snapshot=[];
  for(const row of value){
    if(!row||!outlineId(row.id)||!['user','assistant'].includes(row.role)||typeof row.label!=='string'||seen.has(row.id))return undefined;
    seen.add(row.id);snapshot.push({id:row.id,role:row.role,label:row.label.slice(0,150)});
  }
  return JSON.stringify(snapshot).length<=500000?snapshot:undefined;
}
async function outlineDirect(message,sender) {
  const store=chrome.storage.session;
  if(sender.frameId!==0 || !store || !Number.isInteger(sender.tab.id)) return {code:'unsupported'};
  const tabId=sender.tab.id, key=outlineKey(tabId);
  const liveTab=await chrome.tabs.get(tabId);
  const liveUrl=new URL(liveTab.url || sender.tab.url || sender.url);
  if(!allowed(liveUrl.href)||liveUrl.origin!==new URL(sender.url).origin) return {code:'unsupported'};
  if(message.type==='outline:direct-take'){
    const pending=(await store.get(key))[key];
    if(!pending)return {code:'empty'};
    if(pending.expiresAt<=Date.now()||pending.origin!==liveUrl.origin||!sameOutlineConversation(pending.path,liveUrl.pathname)){
      await store.remove(key);return {code:'empty'};
    }
    // The source content script (or duplicate same-document injection) may
    // not consume its own handoff before the browser has navigated.
    if(pending.sourceDocument && sender.documentId===pending.sourceDocument)return {code:'empty'};
    await store.remove(key);
    return {code:'ready',pending};
  }
  if(message.type==='outline:direct-cancel'){
    const pending=(await store.get(key))[key];
    if(pending?.token===message.token)await store.remove(key);
    return {code:'cancelled'};
  }
  if(!outlinePath(liveUrl.pathname)||!sameOutlineConversation(liveUrl.pathname,message.path)||
      !outlineId(message.id)||!outlineToken(message.token)||!['user','assistant'].includes(message.role))
    return {code:'unsupported'};
  const target=new URL(liveUrl.href);
  target.searchParams.delete('historySearchQuery');
  target.searchParams.set('src','history_search');
  target.searchParams.set('messageId',message.id);
  target.hash='';
  const pending={origin:liveUrl.origin,path:liveUrl.pathname,id:message.id,role:message.role,token:message.token,
    filter:['all','user','assistant'].includes(message.filter)?message.filter:'all',
    query:typeof message.query==='string'?message.query.slice(0,2048):'',
    listY:Number.isFinite(message.listY)?Math.max(0,Math.min(1000000,message.listY)):0,
    expiresAt:Date.now()+90000,sourceDocument:sender.documentId||null};
  const snapshot=outlineIndexSnapshot(message.indexSnapshot);
  if(snapshot)pending.indexSnapshot=snapshot;
  if(message.type==='outline:direct-prepare'){
    try{await store.set({[key]:pending});}
    catch(error){if(!pending.indexSnapshot)throw error;delete pending.indexSnapshot;await store.set({[key]:pending});}
    return {code:'prepared',url:target.href};
  }
  if(message.type==='outline:direct-new-tab'){
    // The original tab stays precisely as it was, including unsaved text,
    // pending file uploads, in-progress export or a collapsed editor.
    // An extension worker has no reliable current window. Bind the child
    // explicitly to the opener's window (also when several windows exist).
    const child=await chrome.tabs.create({url:'about:blank',windowId:liveTab.windowId,index:liveTab.index+1,openerTabId:tabId,active:false});
    const childKey=outlineKey(child.id);
    try {
      try{await store.set({[childKey]:{...pending,sourceDocument:null}});}
      catch(error){if(!pending.indexSnapshot)throw error;delete pending.indexSnapshot;await store.set({[childKey]:{...pending,sourceDocument:null}});}
      await chrome.tabs.update(child.id,{url:target.href,active:true});
      return {code:'opened'};
    } catch(error) {
      await store.remove(childKey).catch(()=>{});
      await chrome.tabs.remove(child.id).catch(()=>{});
      throw error;
    }
  }
  return {code:'unsupported'};
}
chrome.tabs?.onRemoved?.addListener(tabId=>{chrome.storage.session?.remove(outlineKey(tabId)).catch(()=>{});});

chrome.runtime.onInstalled.addListener(async () => {
  await Promise.all((await chrome.tabs.query({url:['https://chatgpt.com/*','https://chat.openai.com/*']})).filter(tab=>Number.isInteger(tab.id)&&allowed(tab.url)).map(async tab=>{
    const target={tabId:tab.id};
    // Sequence the two execution worlds. A MAIN injection failure must not
    // remove the editor/export UI; the outline can recover it on preflight.
    await injectNativeHost(target).catch(()=>{});
    await chrome.scripting.executeScript({target,files:contentFiles(),world:'ISOLATED'}).catch(()=>{});
  }));
});
// Alt+Shift+E (changeable in chrome://extensions/shortcuts) opens or closes the sidebar.
chrome.commands.onCommand.addListener(async command => {
  if (command !== 'toggle-sidebar') return;
  const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
  if (tab && allowed(tab.url)) chrome.tabs.sendMessage(tab.id, {type: 'panel:toggle'}).catch(() => {});
});
chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (!sender.tab || !allowed(sender.url)) return;
  (async () => {
    try {I18n.setLocale((await chrome.storage.local.get('language')).language);} catch {}
    if(message.type==='outline:native-ensure')return ensureNativeHost(message,sender);
    if (['outline:direct-prepare','outline:direct-take','outline:direct-cancel','outline:direct-new-tab'].includes(message.type)) return outlineDirect(message,sender);
    if (message.type === 'archive:download') {
      if (!message.url?.startsWith('blob:' + new URL(sender.url).origin + '/')) throw Error(t('bg.badDownload'));
      const filename=typeof message.filename==='string' && !/[\\/<>:"|?*\x00-\x1f]/.test(message.filename) && /\.(zip|md|json|html|docx|rtf)$/.test(message.filename) ? message.filename : 'conversation-archive.zip';
      return {id: await chrome.downloads.download({url: message.url, filename, saveAs: message.saveAs === true})};
    }
    // Images the server resolved for search results live on images.openai.com,
    // which the page cannot fetch cross-origin; only that host is allowed here.
    if (message.type === 'archive:image') {
      const url = new URL(message.url);
      if (url.protocol !== 'https:' || url.hostname !== 'images.openai.com') throw Error(t('bg.badImage'));
      const response = await fetch(url, {credentials: 'omit'});
      if (!response.ok) throw Error(`HTTP ${response.status}`);
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (bytes.length > 8 * 1024 * 1024) throw Error(t('bg.imageTooLarge'));
      let binary = '';
      for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return {type: response.headers.get('content-type') || '', data: btoa(binary)};
    }
    if (message.type === 'open:shortcuts') return {tab: (await chrome.tabs.create({url: 'chrome://extensions/shortcuts'})).id};
    // The keys Chrome really bound (a page script cannot ask chrome.commands itself).
    if (message.type === 'commands:get') return {commands: (await chrome.commands.getAll()).map(({name, shortcut}) => ({name, shortcut}))};
    // The explanation page behind the ⓘ of 折叠块等特殊标签, 图文卡片用 HTML and HTML 网页的形式.
    if (message.type === 'open:help') {
      if (!['prose-html', 'html-cards', 'html-form', 'learning-link'].includes(message.topic)) throw Error(t('bg.noHelp'));
      return {tab: (await chrome.tabs.create({url: chrome.runtime.getURL(`help.html#${message.topic}`)})).id};
    }
    // 保存到 Obsidian: the relay tab (obsidian.html) opens in the background beside this one and pulls
    // the export from it; it comes to the front itself when it needs a click.
    if (message.type === 'obsidian:open') {
      if (!/^[\w-]{8,64}$/.test(message.job || '')) throw Error(t('bg.badJob'));
      const url = chrome.runtime.getURL(`obsidian.html?tab=${sender.tab.id}&job=${message.job}`);
      return {id: (await chrome.tabs.create({url, index: sender.tab.index + 1, openerTabId: sender.tab.id, active: false})).id};
    }
    // 笔记文件夹 → 更改…: the same page, in front, without a job.
    if (message.type === 'obsidian:setup')
      return {id: (await chrome.tabs.create({url: chrome.runtime.getURL('obsidian.html?setup=1'), index: sender.tab.index + 1, openerTabId: sender.tab.id})).id};
    throw Error(t('bg.unknown'));
  })().then(result => reply(result), error => reply({error: error.message}));
  return true;
});

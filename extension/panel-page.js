// The toolbar panel (popup.html) and the settings tab (options.html): the same settings
// component; the panel also shows the current chat with one export button.
(async () => {
  const S=globalThis.ChatExportSettings,UI=globalThis.ChatExportUI,I18n=globalThis.ChatExportI18n,t=I18n.t,icon=UI.icon,esc=UI.esc;
  const popup=document.body.dataset.page==='popup',body=document.body,repo='https://github.com/rizetngan/pagecraft-editor';
  const store=S.open();await store.ready;
  // The page is drawn in the language picked; picking another draws it again.
  I18n.setLocale(store.values.language);document.documentElement.lang=I18n.tag;
  document.title=popup?'PageCraft Editor':t('panel.settingsTitle');
  document.head.insertAdjacentHTML('beforeend',`<style>${UI.css}${css()}</style>`);
  body.classList.add('cx');
  const scheme=matchMedia('(prefers-color-scheme: dark)'),theme=()=>body.classList.toggle('dark',scheme.matches);theme();scheme.addEventListener('change',theme);
  // The background and permissions change only when the extension is reloaded, the panel's files
  // whenever they change on disk: a different number means the extension was not reloaded.
  const loaded=chrome.runtime.getManifest().version,stale=loaded!==S.version;
  const ver=`<span class="xver${stale?' warn':''}" id="ver" tabindex="0" data-tip="${esc(stale?t('panel.staleTip',loaded,S.version):UI.TIPS.ver)}"><i></i>v${loaded}</span>`;
  const canCheck=popup&&!stale&&!!globalThis.PageCraftReleaseCheck;
  const checkLabel=esc(t('panel.checkUpdate'));
  const checkIcon='<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 7v5h-5M4 17v-5h5"/><path d="M4.6 9a8 8 0 0 1 13.2-2.8L20 9m-16 6 2.2 2.8A8 8 0 0 0 19.4 15"/></svg>';
  const versions=`<div class="xversions">${canCheck?`<button id="checkUpdate" class="xcheck" type="button" aria-label="${checkLabel}" title="${checkLabel}">${checkIcon}</button>`:''}${ver}</div>`;
  const warn=`<div class="xwarn" id="warn" hidden><span id="warnText"></span><button class="xb ghost sm" id="warnBtn" type="button"></button></div>`;
  const stepButton=(id,label,primary=false)=>`<button class="xb ${primary?'pri':'ghost'} sm" type="button" id="${id}">${esc(label)}</button>`;
  const updateSteps=popup?`<section class="xupgrade" id="updateSteps" aria-label="${esc(t('panel.updateGuideTitle'))}" hidden>
    <div class="xupgrade-head"><p id="updateStatus" role="status"></p><button type="button" id="toggleUpdateGuide" aria-expanded="false" aria-controls="updateGuide" hidden>${esc(t('panel.installMethods'))}<span aria-hidden="true"></span></button></div>
    <div class="xupgrade-guide" id="updateGuide" hidden>
      <div class="xupgrade-modes" role="group" aria-label="${esc(t('panel.installMethods'))}">
        <button type="button" id="keepUpdate" aria-pressed="true" aria-controls="keepUpdateSteps">${esc(t('panel.updateInPlace'))}</button>
        <button type="button" id="freshUpdate" aria-pressed="false" aria-controls="freshUpdateSteps">${esc(t('panel.updateFresh'))}</button>
      </div>
      <ol id="keepUpdateSteps" class="xupgrade-steps" aria-label="${esc(t('panel.updateInPlace'))}">
        <li><span>${esc(t('panel.updateFindFiles'))}</span><div class="xupgrade-actions">
          ${stepButton('showUpdateZip',t('panel.findUpdateZip'))}${stepButton('showUpdateFolder',t('panel.findUpdateFolder'))}</div>
          <small>${esc(t('panel.updateSourcePath'))}</small></li>
        <li><span>${esc(t('panel.updateReplaceFiles'))}</span></li>
        <li><div class="xupgrade-actions">${stepButton('applyDownloadedUpdate',t('panel.reloadExtension'),true)}</div></li>
      </ol>
      <ol id="freshUpdateSteps" class="xupgrade-steps" aria-label="${esc(t('panel.updateFresh'))}" hidden>
        <li><div class="xupgrade-actions">${stepButton('showFreshUpdateZip',t('panel.findUpdateZip'))}</div></li>
        <li><span>${esc(t('panel.updateRemoveOld'))}</span><small>${esc(t('panel.updateBackupFirst'))}</small>
          <div class="xupgrade-actions">${stepButton('openUpdateManager',t('panel.updateOpenManager'))}</div></li>
        <li><span>${esc(t('panel.updateDragZip'))}</span><small>${esc(t('panel.updateDeveloperMode'))}</small></li>
      </ol>
    </div></section>`:'';
  const form=repo;
  const foot=`<div class="xft">${popup?`<a id="openTab" href="#">${icon('ext')}${esc(t('panel.openTab'))}</a>`:''}<span class="grow"></span><a href="${esc(form)}" target="_blank" rel="noopener">${esc(t('panel.feedback'))}</a><a href="${repo}" target="_blank" rel="noopener">GitHub</a></div>`;
  body.innerHTML=popup
    ?`<div class="xhd"><div class="logo">${icon('logo')}</div><b>PageCraft Editor</b>${versions}</div>${warn}${updateSteps}<div class="xhero" id="hero"></div><div class="xmsg" id="msg" role="status" hidden></div><div id="settings"></div>${foot}`
    :`<main class="opt"><header class="opth"><h1>${esc(t('panel.settingsTitle'))}</h1>${ver}</header>${warn}<div class="xmsg" id="msg" role="status" hidden></div><div id="settings"></div>${foot}</main>`;
  const $=id=>document.getElementById(id);
  const say=(text,error=false)=>{const m=$('msg');m.hidden=!text;m.textContent=text||'';m.classList.toggle('err',error);};
  const warnWith=(text,button,action)=>{$('warn').hidden=false;$('warnText').innerHTML=text;$('warnBtn').textContent=button;$('warnBtn').onclick=action;};
  const bold=s=>`<b>${esc(s)}</b>`;
  if(stale)warnWith(t('panel.staleWarn',bold(loaded),bold(S.version)),t('panel.reloadExtension'),()=>chrome.runtime.reload());
  UI.attachTips(document,body);
  if(popup&&globalThis.PageCraftReleaseCheck){
    const options={storage:chrome.storage.local},refresh=$('checkUpdate'),key='pagecraftPendingUpdateV1';
    const savedBadge=$('ver'),guide=$('updateSteps'),status=$('updateStatus');
    const zip=$('showUpdateZip'),freshZip=$('showFreshUpdateZip'),folder=$('showUpdateFolder'),apply=$('applyDownloadedUpdate');
    const toggle=$('toggleUpdateGuide'),details=$('updateGuide'),keep=$('keepUpdate'),fresh=$('freshUpdate'),manager=$('openUpdateManager');
    const openGuide=open=>{details.hidden=!open;toggle.setAttribute('aria-expanded',String(open));};
    toggle.onclick=()=>openGuide(details.hidden);
    function selectMethod(reinstall){
      keep.setAttribute('aria-pressed',String(!reinstall));
      fresh.setAttribute('aria-pressed',String(reinstall));
      $('keepUpdateSteps').hidden=reinstall;
      $('freshUpdateSteps').hidden=!reinstall;
    }
    keep.onclick=()=>selectMethod(false);
    fresh.onclick=()=>selectMethod(true);
    const downloads=chrome.downloads;
    let offered=null,busy=false,pending=null,download=null,revision=0,reloading=false;
    const validVersion=v=>typeof v==='string'&&/^(?:0|[1-9]\d{0,4})(?:\.(?:0|[1-9]\d{0,4})){2}$/.test(v);
    function reached(v){
      if(!validVersion(v)||!validVersion(loaded))return false;
      const b=v.split('.').map(Number),d=loaded.split('.').map((n,i)=>Number(n)-b[i]).find(n=>n!==0);
      return d===undefined||d>0;
    }
    function drawSteps(){
      if(!pending){guide.hidden=true;return;}
      const version='v'+pending.version,done=reached(pending.version);
      const complete=download?.state==='complete'&&download.exists!==false;
      const waiting=download?.state==='in_progress';
      guide.hidden=false;
      status.textContent=t(done?'panel.updateApplied':pending.attempted?'panel.updateStillOld':complete?'panel.updateReady':waiting?'panel.updateDownloading':'panel.updateMissing',done?'v'+loaded:version,'v'+loaded);
      guide.classList.toggle('ready',complete&&!pending.attempted&&!done);
      toggle.hidden=done||(!complete&&!pending.attempted);
      zip.disabled=freshZip.disabled=!complete;
      if(toggle.hidden){openGuide(false);selectMethod(false);}
      if(stale&&!done&&!toggle.hidden)$('warn').hidden=true;
      renderRelease(offered);
    }
    async function inspect(saved=pending){
      const ticket=++revision;
      let item=null;
      if(saved&&!reached(saved.version))try{
        const [entry]=await downloads.search({id:saved.id});
        if(entry?.url==='https://github.com/rizetngan/pagecraft-editor/releases/download/v'+saved.version+'/pagecraft-editor-'+saved.version+'.zip')item=entry;
      }catch{}
      if(ticket!==revision)return;
      download=item;
      drawSteps();
    }
    const restore=options.storage.get(key).then(data=>{
      const record=data?.[key];
      if(validVersion(record?.version)&&Number.isInteger(record.id)&&record.id>=0){
        if(reached(record.version)&&!record.attempted)return options.storage.remove(key);
        pending=record;
        return inspect().then(()=>{if(reached(record.version))return options.storage.remove(key);});
      }
    }).catch(()=>{});
    downloads?.onChanged?.addListener(delta=>{
      if(pending?.id===delta.id&&(delta.state||delta.exists))void inspect();
    });
    downloads?.onErased?.addListener(id=>{if(pending?.id===id)void inspect();});
    zip.onclick=freshZip.onclick=async()=>{
      await inspect();
      if(zip.disabled)return;
      try{downloads.show(pending.id);}catch{say(t('panel.updateDownloadError'),true);}
    };
    async function openManagement(specific){
      try{await chrome.tabs.create({url:specific?'chrome://extensions/?id='+chrome.runtime.id:'chrome://extensions/'});}
      catch{say(t('panel.updateFolderError'),true);}
    }
    folder.onclick=()=>openManagement(true);
    manager.onclick=()=>openManagement(false);
    apply.onclick=async()=>{
      if(reloading||!pending)return;
      reloading=true;apply.disabled=true;
      try{
        pending={...pending,attempted:true};
        await options.storage.set({[key]:pending});
        chrome.runtime.reload();
      }catch{reloading=false;apply.disabled=false;say(t('panel.updateReloadError'),true);}
    };
    async function startDownload(release){
      if(pending?.version===release.version){
        await inspect();
        if(download?.state==='in_progress'||download?.state==='complete'&&download.exists!==false){say('');return;}
      }
      try{
        const id=await downloads.download({url:release.url,saveAs:false});
        if(!Number.isInteger(id)||id<0)throw Error('No download ID');
        pending={version:release.version,id,attempted:false};
        await options.storage.set({[key]:pending});
        await inspect();
        say('');
      }catch{say(t('panel.updateDownloadError'),true);}
    }
    function renderRelease(release){
      const badge=$('ver');
      offered=release;
      const alreadyDownloaded=pending?.version===release?.version&&download?.state==='complete'&&download.exists!==false;
      const available=release&&!alreadyDownloaded?release:null;
      if(available?badge.dataset.release===available.version:badge===savedBadge)return;
      let next=savedBadge;
      if(available){
        const button=document.createElement('button');
        button.id='ver';button.type='button';button.className='xver xupdate';button.dataset.release=available.version;
        button.textContent=t('panel.updateAvailable','v'+release.version);
        button.title=t('panel.updateTip','v'+loaded);
        button.onclick=async()=>{
          if(busy)return;
          busy=true;button.disabled=true;
          try{await restore;await startDownload(release);}
          finally{busy=false;button.disabled=false;}
        };
        next=button;
      }
      const focused=document.activeElement===badge;badge.replaceWith(next);
      if(focused)next.focus({preventScroll:true});
    }
    if(canCheck){
      const startup=PageCraftReleaseCheck.lookup(loaded,options).then(result=>{
        if(result.ok)renderRelease(result.release);
      }).catch(()=>{});
      refresh.onclick=async()=>{
        if(busy)return;
        busy=true;
        refresh.setAttribute('aria-disabled','true');refresh.setAttribute('aria-busy','true');
        say(t('panel.checkingUpdate'));
        try{
          await Promise.all([restore,startup]);
          const result=await PageCraftReleaseCheck.lookup(loaded,{...options,force:true});
          if(!result.ok)throw Error('Could not check the release');
          renderRelease(result.release);
          if(result.release)await startDownload(result.release);
          else say(t('panel.upToDate'));
        }catch{say(t('panel.checkUpdateError'),true);}
        finally{busy=false;refresh.removeAttribute('aria-disabled');refresh.removeAttribute('aria-busy');}
      };
    }
  }

  // The tab the panel was opened over, and its content script (added now if the tab predates the extension).
  let tab=null,summary=null;
  if(popup)[tab]=await chrome.tabs.query({active:true,currentWindow:true});
  function localFileUrl(value){
    try{const u=new URL(value);if(u.protocol!=='file:'||!(/\.html?$/i.test(u.pathname)))return null;u.hash='';u.search='';return u;}
    catch{return null;}
  }
  async function openLocalTab(){
    const [active]=await chrome.tabs.query({active:true,currentWindow:true});
    const u=localFileUrl(active?.url);
    if(!u||active.id!==tab?.id)throw Error(t('panel.localWrongTab'));
    if(!await chrome.extension.isAllowedFileSchemeAccess())throw Error(t('panel.localFilePermission'));
    // Chromium file URLs use XHR in the extension page, not fetch in the content script.
    const bytes=await new Promise((resolve,reject)=>{
      const request=new XMLHttpRequest();
      request.open('GET',u.href);request.responseType='arraybuffer';request.timeout=12000;
      const limit=20*1024*1024;
      request.onprogress=e=>{if(e.loaded>limit){reject(Error(t('panel.localFileSize')));request.abort();}};
      request.onerror=request.ontimeout=request.onabort=()=>reject(Error(t('panel.localReadFailed')));
      request.onload=()=>{
        if(!request.response||request.status!==0&&request.status!==200){reject(Error(t('panel.localReadFailed')));return;}
        const contents=new Uint8Array(request.response);
        if(contents.length>limit){reject(Error(t('panel.localFileSize')));return;}
        resolve(contents);
      };
      request.send();
    });
    let raw;try{raw=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{throw Error(t('panel.localFileEncoding'));}
    if(!raw.trim()||raw.includes('\0'))throw Error(t('panel.localReadFailed'));
    const [verify]=await chrome.tabs.query({active:true,currentWindow:true});
    if(verify?.id!==active.id||localFileUrl(verify.url)?.href!==u.href)throw Error(t('panel.localWrongTab'));
    await chrome.scripting.executeScript({target:{tabId:active.id},files:['local-html-live.js']});
    const out=await chrome.tabs.sendMessage(active.id,{type:'local-html:live',href:u.href,raw,bom:bytes[0]===239&&bytes[1]===187&&bytes[2]===191,name:decodeURIComponent(u.pathname.split('/').at(-1))},{frameId:0});
    if(!out?.ok)throw Error(out?.error||t('panel.localReadFailed'));
  }
  const chatTab=t=>/^https:\/\/(chatgpt\.com|chat\.openai\.com)\//.test(t?.url||'');
  async function call(message,target=tab){
    try{const r=await chrome.tabs.sendMessage(target.id,message);if(r!==undefined)return r;}catch{}
    await chrome.scripting.executeScript({target:{tabId:target.id},files:chrome.runtime.getManifest().content_scripts[0].js});
    return chrome.tabs.sendMessage(target.id,message);
  }
  // 导出原始 JSON from the settings tab goes to the ChatGPT tab used last.
  async function lastChatTab(){const tabs=await chrome.tabs.query({url:['https://chatgpt.com/*','https://chat.openai.com/*']});return tabs.sort((a,b)=>(b.lastAccessed||0)-(a.lastAccessed||0))[0]||null;}
  const actions={
    shortcut:()=>chrome.tabs.create({url:'chrome://extensions/shortcuts'}),
    // 笔记文件夹 → 更改…: obsidian.html keeps the folder, so the choice is made there.
    obsFolder:()=>chrome.tabs.create({url:chrome.runtime.getURL('obsidian.html?setup=1')}),
    reset:async()=>{await store.reset();say(t('panel.resetDone'));},
    raw:async()=>{const target=popup?(chatTab(tab)?tab:null):await lastChatTab();if(!target)return say(t('panel.needChat'),true);
      say(t('panel.rawRunning'));try{const r=await call({type:'panel:raw'},target);say(r?.status||r?.error||'',!!r?.error);}catch(e){say(e.message,true);}},
  };
  const panel=UI.mountSettings($('settings'),store,{action:name=>actions[name]?.(),help:topic=>chrome.tabs.create({url:chrome.runtime.getURL(`help.html#${topic}`)}),commands:()=>chrome.commands.getAll()},{open:popup?[]:[...UI.groups.map(g=>g.key),'exportDetails'],spacious:!popup});
  const shown=I18n.locale;store.onChange((v,changed)=>{if(changed.includes('language')&&I18n.setLocale(v.language)!==shown)location.reload();});

  if(!popup)return;
  $('openTab').onclick=e=>{e.preventDefault();chrome.runtime.openOptionsPage();window.close();};
  const localHtml=document.createElement('button');
  localHtml.className='xb ghost';
  localHtml.type='button';
  localHtml.textContent=t('panel.openLocalHtml');
  localHtml.addEventListener('click',async()=>{await chrome.tabs.create({url:chrome.runtime.getURL('local-html.html')});window.close();});
  const localRow=document.createElement('div');localRow.style.cssText='display:flex;align-items:center;flex-wrap:wrap;gap:6px;margin:9px 12px 0;';
  localRow.append(localHtml);$('hero').after(localRow);
  const live=document.createElement('button');live.type='button';live.className='xb pri';live.textContent=t('panel.editLocalTab');
  live.onclick=async()=>{
    live.disabled=true;say(t('panel.localReading'));
    try{await openLocalTab();window.close();}
    catch(e){say(e.message||t('panel.localReadFailed'),true);}
    finally{live.disabled=false;}
  };
  const guide=document.createElement('button');guide.type='button';guide.className='xb pri';guide.textContent=t('panel.localFileSettings');
  guide.onclick=()=>chrome.tabs.create({url:'chrome://extensions/?id='+chrome.runtime.id});
  let fileAccess=null;
  if(!chatTab(tab))try{fileAccess=await chrome.extension.isAllowedFileSchemeAccess();}catch{}
  const currentLocal=localFileUrl(tab?.url);
  if(currentLocal&&fileAccess) localRow.prepend(live);
  else if(!chatTab(tab)&&fileAccess===false) localRow.prepend(guide);
  const hero=$('hero');
  function drawHero(){
    if(currentLocal||(!chatTab(tab)&&fileAccess===false&&!tab?.url)){
      const hint=esc(t(fileAccess?'panel.localFileSaveHint':'panel.localFilePermission'));
      hero.innerHTML='<div class="xt">'+esc(t('panel.editLocalTab'))+'</div><div class="xm">'+hint+'</div>';
      return;
    }
    if(!chatTab(tab)||summary?.page==='other'){
      hero.innerHTML=`<div class="xk">${esc(t('panel.thisTab'))}</div><div class="xt">${esc(t('panel.notChat'))}</div><div class="xm">${esc(t('panel.notChatHint'))}</div><div class="xbtns"><button class="xb ghost" id="openChat" type="button">${icon('ext')}${esc(t('panel.openChatGPT'))}</button></div>`;
      $('openChat').onclick=()=>{if(chatTab(tab))chrome.tabs.update(tab.id,{url:'https://chatgpt.com/'});else chrome.tabs.create({url:'https://chatgpt.com/'});window.close();};return;}
    const k=store.values.exportKind,meta=!summary?t('panel.reading'):summary.ok?[t('count.messages',summary.messages),summary.cards&&t('count.cards',summary.cards),summary.images&&t('count.images',summary.images)].filter(Boolean).join(' · '):summary.status;
    // When one HTML file would carry many pictures and files, that line is instead the suggestion to
    // use ZIP, which switches when clicked: still one line, so the buttons below do not move.
    const big=!!summary?.ok&&k==='html'&&store.values.htmlForm==='single'&&summary.files>S.bigHtmlFiles;
    // The chat's title, then what it holds and, at the end of that line, the export kind (the same
    // default as 导出 ▾ beside the input box and 默认导出 in the settings).
    hero.innerHTML=`<div class="xt" id="chatTitle"></div><div class="xm row"><span class="${summary&&!summary.ok?'bad':''}" id="chatMeta">${big?`<button class="warnlink" id="useFolder" type="button"></button>`:''}</span><select class="ksel" id="kindSel" aria-label="${esc(t('panel.kindLabel'))}" title="${esc(t('panel.kindTip'))}">${UI.kindOptions.map(([v])=>`<option value="${v}">${esc(S.kinds[v].name)}</option>`).join('')}</select></div><div class="xbtns">${k==='obsidian'
      // Obsidian: the pill ◆ 保存 | 打开, as in the sidebar and beside the input box (保存到 Obsidian in
      // the tooltip; 打开: the note last saved from this chat). The full words do not fit beside 选择消息….
      ?`<span class="opill two"><button class="xb pri" id="export" type="button" title="${esc(S.kinds[k].verb)}">${icon('gem')}${esc(t('side.save'))}</button><button class="oopen" id="obsOpen" type="button" ${summary?.obsidianNote?'':'disabled'} title="${esc(summary?.obsidianNote?t('side.obsOpenTip'):t('panel.obsOpenFirst'))}">${icon('ext')}${esc(t('side.obsOpen'))}</button></span>`
      :`<button class="xb pri" id="export" type="button">${icon(UI.kindIcon[k])}${esc(S.kinds[k].verb)}</button>`}<button class="xb ghost" id="pick" type="button">${esc(t('panel.pick'))}</button></div>`;
    $('obsOpen')?.addEventListener('click',async()=>{try{await call({type:'panel:obsidianOpen'});window.close();}catch(e){say(e.message,true);}});
    $('chatTitle').textContent=summary?.title||tab.title||'ChatGPT';
    if(big){const b=$('useFolder');b.textContent=t('side.htmlBig');b.title=t('side.htmlBigTip',summary.files);b.onclick=()=>store.set({htmlForm:'folder'});}
    else $('chatMeta').textContent=meta;
    $('kindSel').value=k;$('kindSel').title=[$('kindSel').selectedOptions[0]?.textContent,t('panel.kindTip')].filter(Boolean).join(' · ');$('kindSel').onchange=()=>store.set({exportKind:$('kindSel').value});
    $('export').disabled=!summary;
    $('export').onclick=async()=>{const kind=store.values.exportKind;$('export').disabled=true;
      say(kind==='pdf'?t('panel.pdfRunning'):kind==='obsidian'?t('panel.obsidianRunning'):t('panel.exportRunning'));
      try{const r=await call({type:'panel:export',kind});if(r?.editorOpened){window.close();return;}if(kind!=='pdf'||r?.error)say(r?.status||'',!!r?.error);}catch(e){say(e.message,true);}finally{if($('export'))$('export').disabled=false;}};
    $('pick').onclick=async()=>{try{await call({type:'panel:open'});window.close();}catch(e){say(e.message,true);}};
  }
  store.onChange((v,changed)=>{if(changed.includes('exportKind')||changed.includes('htmlForm'))drawHero();});
  drawHero();
  if(chatTab(tab))try{
    summary=await call({type:'panel:summary'});
    if(summary?.error){say(summary.error,true);summary=null;}
    // The page keeps the script it loaded with; after a reload of the extension it needs a refresh.
    else if(summary&&summary.version!==loaded&&!stale)warnWith(t('panel.pageStale',bold(summary.version),bold(loaded)),t('panel.reloadPage'),()=>{chrome.tabs.reload(tab.id);window.close();});
    drawHero();panel.refresh();
  }catch(e){say(t('panel.cannotConnect',e.message),true);}

  function css(){return `
html,body{margin:0}
body.cx{background:var(--surface)}
/* Keep long localized selections readable without changing other fields. */
body[data-page=popup].cx .xrow:is([data-row=exportKind],[data-row=language])>select.fs{
  flex:0 1 auto;width:max-content;max-width:100%;
}
body[data-page=popup]{width:360px;max-width:100%}
.xhd{display:flex;align-items:center;gap:10px;padding:14px 16px 10px}
.xhd b{flex:1;min-width:0;overflow-wrap:anywhere;font-size:15px;font-weight:600}
.xversions{display:flex;align-items:center;justify-content:flex-end;gap:4px;min-width:0;flex:0 1 auto;max-width:61%}
.xversions .xver{min-width:0}
.cx .xcheck{display:grid;place-items:center;flex:none;width:28px;height:28px;padding:0;border:0;border-radius:8px;background:none;color:var(--muted);cursor:pointer}
.cx .xcheck .ic{width:15px;height:15px}
.cx .xcheck:hover{background:var(--bg);color:var(--text)}
.cx .xcheck:focus-visible{outline:2px solid var(--pri);outline-offset:1px}
.cx .xcheck[aria-busy=true]{cursor:wait}
.cx .xcheck[aria-busy=true] .ic{animation:pc-check-spin .8s linear infinite}
@keyframes pc-check-spin{to{transform:rotate(360deg)}}
@media(prefers-reduced-motion:reduce){.cx .xcheck[aria-busy=true] .ic{animation:none}}
.cx .xhd .xupdate{flex:0 1 auto;max-width:100%;border:1px solid var(--line);background:color-mix(in srgb,var(--pri) 12%,var(--surface));color:var(--text);font-size:12px;font-weight:600;font-family:inherit;line-height:1.35;white-space:normal;overflow-wrap:anywhere;text-align:center;cursor:pointer}
.cx .xhd .xupdate:hover{border-color:var(--pri)}
.cx .xhd .xupdate:focus-visible{outline:2px solid var(--pri);outline-offset:2px}
.cx .xhd .xupdate:disabled{cursor:wait}
.xupgrade{margin:0 12px 10px;border:1px solid var(--line);border-radius:12px}
.xupgrade[hidden],.xupgrade [hidden]{display:none}
.xupgrade-head{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:3px 8px;padding:5px 9px 5px 10px;color:var(--muted)}
.xupgrade.ready #updateStatus::before{content:'✓';margin-inline-end:5px}
.xupgrade-head p{margin:0;min-width:0;font-size:12px;line-height:1.45;overflow-wrap:anywhere}
.cx #toggleUpdateGuide{display:inline-flex;align-items:center;gap:7px;max-width:100%;min-height:28px;padding:3px 6px;border:0;border-radius:7px;background:none;color:var(--text);font-family:inherit;font-size:12px;font-weight:600;line-height:1.35;overflow-wrap:anywhere;text-align:start;cursor:pointer}
.cx #toggleUpdateGuide[hidden]{display:none}
#toggleUpdateGuide span{flex:none;width:6px;height:6px;margin:0 2px 3px 0;border:solid currentColor;border-width:0 1px 1px 0;transform:rotate(45deg)}
#toggleUpdateGuide[aria-expanded=true] span{margin-block:3px 0;transform:rotate(225deg)}
.cx #toggleUpdateGuide:hover,.xupgrade-modes button:hover{background:var(--bg)}
.cx .xupgrade button:focus-visible{outline:2px solid var(--pri);outline-offset:2px}
.xupgrade-guide{padding:8px 10px 10px;border-top:1px solid var(--line)}
.xupgrade-modes{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:3px;border:1px solid var(--line);border-radius:9px;padding:3px;background:var(--bg)}
.xupgrade-modes button{border:0;background:none;color:var(--muted);border-radius:6px;min-height:28px;padding:4px 5px;font:inherit;font-size:12px;line-height:1.35;overflow-wrap:anywhere;cursor:pointer}
.xupgrade-modes button[aria-pressed=true]{background:var(--surface);color:var(--text);font-weight:650;box-shadow:inset 0 0 0 1px var(--line)}
.xupgrade-steps{display:grid;gap:14px;list-style:none;counter-reset:upgrade-step;margin:10px 0 0;padding:0}
.xupgrade-steps li{position:relative;min-height:20px;padding-inline-start:27px;counter-increment:upgrade-step;overflow-wrap:anywhere;font-size:12px;line-height:1.45}
.xupgrade-steps li::before{content:counter(upgrade-step);position:absolute;inset-inline-start:0;inset-block-start:0;display:grid;place-items:center;width:19px;height:19px;border-radius:50%;border:1px solid var(--line);color:var(--muted);background:var(--surface);font-size:10px;line-height:1}
.xupgrade-steps li:not(:last-child)::after{content:'';position:absolute;inset-inline-start:7px;bottom:-9px;width:5px;height:5px;transform:rotate(45deg);border:solid var(--muted);border-width:0 1px 1px 0}
.xupgrade-steps small{display:block;margin:3px 0 0;font-size:11px;line-height:1.45;color:var(--muted)}
.xupgrade-actions{display:flex;flex-wrap:wrap;gap:5px;margin-top:4px}
.xupgrade-actions:first-child{margin-top:-3px}
.cx .xupgrade-actions .xb{min-width:0;max-width:100%;white-space:normal;height:auto;min-height:25px;overflow-wrap:anywhere;text-align:center;font-size:11.5px}
.xhero{margin:0 12px;padding:14px 14px 12px;border-radius:16px;background:var(--bg)}
.xk{font-size:11.5px;color:var(--muted);font-weight:500}
.xt{font-size:16px;font-weight:600;margin-top:2px;line-height:1.35;overflow-wrap:anywhere}
.xm{font-size:12px;color:var(--muted);margin-top:2px;white-space:pre-wrap;overflow-wrap:anywhere}
.xm.bad,.xm .bad{color:color-mix(in srgb,var(--err) 70%,var(--text))}
.xm.row{display:flex;align-items:center;flex-wrap:wrap;gap:6px 8px}
.xm.row>span{flex:1 1 7em;min-width:0}
.cx .warnlink{display:block;max-width:100%;border:0;background:none;padding:0;font:inherit;font-weight:600;color:color-mix(in srgb,var(--warn) 75%,var(--text));text-decoration:underline;text-underline-offset:3px;cursor:pointer;white-space:normal;overflow-wrap:anywhere;text-align:left}
.cx .warnlink:hover{color:var(--text)}
.ksel{flex:0 1 auto;min-width:0;max-width:100%;font:inherit;font-size:12px;font-weight:500;color:var(--pri-deep);background:color-mix(in srgb,var(--pri) 12%,var(--surface));border:0;border-radius:999px;padding:4px 8px;cursor:pointer}
.ksel option{background:var(--surface);color:var(--text)}
.xbtns{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}
.xbtns .opill{min-width:0;max-width:100%}
.xsec{margin-top:6px}
.xft{display:flex;align-items:center;flex-wrap:wrap;gap:7px 14px;padding:12px 16px;border-top:1px solid var(--line);font-size:12px;color:var(--muted);margin-top:10px}
.xft a{display:inline-flex;min-width:0;max-width:100%;overflow-wrap:anywhere;gap:4px;align-items:center;cursor:pointer;text-decoration:none;color:inherit}
.xft a:hover{color:var(--text)}
.xft .grow{flex:1}
.xft .ic{width:13px;height:13px}
/* The dedicated settings tab is a single reading surface, not a stack of cards.
   Keep these overrides out of the toolbar popup and the injected settings view. */
body[data-page=options].cx{background:var(--surface)}
.opt{max-width:720px;margin:clamp(22px,5vw,58px) auto;padding:0 clamp(16px,4vw,32px) 30px;container-type:inline-size}
.opth{display:grid;justify-items:start;gap:5px;margin-bottom:24px}
.opth h1{font-size:18px;font-weight:650;line-height:1.35;margin:0;overflow-wrap:anywhere}
.opt .opth .xver{border:0;background:none;padding:0;color:var(--muted);font-size:12px;line-height:1.5;font-weight:400}
.opt .opth .xver.warn{color:var(--warn)}
.opt .opth .xver i{display:none}
.opt .xwarn,.opt .xmsg{margin:0 0 16px}
.opt .xft{border-top:0;padding-inline:0}
.cx .opt .xset>.acc{margin:0;padding:20px 0 24px;border-top:1px solid var(--line);border-radius:0;background:none}
.cx .opt .xset>.acc:last-child{border-bottom:1px solid var(--line)}
.cx .opt .acc>.acch{min-height:0;padding:0 2px 0 0;background:none}
.cx .opt .acc>.acch .lab b{font-size:16px;font-weight:650;line-height:1.45}
.cx .opt .acc.open>.acch .val{display:none}
.cx .opt .acc.open .accb{padding:8px 0 0}
.cx .opt .acc.open .accb .xrow{padding:8px 0;min-height:57px;gap:8px 20px;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,210px)}
.cx .opt .acc.open .accb .xrow[hidden]{display:none}
.cx .opt .acc.open .accb .xrow .lab b{font-size:14px;line-height:1.5;font-weight:500}
.cx .opt .xrow .lab>.val{font-size:12px;line-height:1.5;margin-top:3px}
.cx .opt .acc.open .accb .xrow.dep{padding-inline-start:14px}
.cx .opt .acc.open .accb .xrow.head{margin:6px 0 0;border-radius:0;border-top:1px solid var(--line);background:none}
.cx .opt .acc.open .accb .xrow.head .lab b{font-weight:600}
.cx .opt .acc.open .accb .xrow.tree{margin-inline-start:4px;padding-inline-start:10px;border-inline-start:1px solid var(--line)}
.cx .opt .accb .xrow>:not(.lab){justify-self:end}
.cx .opt .accb .xrow>[type=checkbox]{width:36px;height:21px;border-width:1px;background:color-mix(in srgb,var(--text) 18%,var(--surface))}
.cx .opt .accb .xrow>[type=checkbox]:checked{background:var(--pri)}
.cx .opt .accb .xrow>[type=checkbox]::after{left:2px;top:2px;width:15px;height:15px;background:var(--surface);box-shadow:0 1px 2px #0003}
.cx .opt .accb .xrow>[type=checkbox]:checked::after{left:17px;background:var(--onpri)}
.cx .opt .accb select.fs{width:100%;max-width:unset;min-height:34px;padding:5px 9px;border-radius:8px;font-size:13px}
.cx .opt .accb .seg2{border:1px solid var(--line);border-radius:8px;background:var(--bg);padding:1px}
.cx .opt .accb #htmlForm{width:min(100%,184px)}
.cx .opt .accb .seg2 button{flex:1 1 auto;min-width:0;min-height:29px;padding:4px 10px;border-radius:6px;font-size:12px;line-height:1.35}
.cx .opt .accb .seg2 button.on{box-shadow:inset 0 0 0 1px var(--line)}
.cx .opt .accb .roles{justify-content:end}
.cx .opt [data-row=exportKind] .val,.cx .opt [data-row=htmlForm] .val,.cx .opt [data-row=language] .val{display:none}
@container (max-width:450px){
  .cx .opt .acc.open .accb .xrow{grid-template-columns:minmax(0,1fr) minmax(0,auto);gap:6px 12px}
  .cx .opt .acc.open .accb .xrow:has(>select,>.seg2,>.roles,>.rn){grid-template-columns:minmax(0,1fr)}
  .cx .opt .accb .xrow>select,.cx .opt .accb .xrow>.seg2,.cx .opt .accb .xrow>.roles,.cx .opt .accb .xrow>.rn{justify-self:start}
  .cx .opt .accb .roles{justify-content:start}
}
`;}
})();

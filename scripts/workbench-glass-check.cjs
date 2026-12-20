const assert=require('node:assert/strict'),path=require('node:path'),puppeteer=require('puppeteer-core');
const dir=path.resolve(__dirname,'../extension');
const launch={pipe:true,headless:'shell',executablePath:process.env.CHROME_PATH,args:['--no-sandbox','--disable-dev-shm-usage','--no-proxy-server']};
const files=['locales/en.js','i18n.js','settings.js','ui-kit.js','marked.min.js','fast-text.js','dil-render.js','html-export.js','editor-workbench.js'];
const synthetic='<!doctype html><main><article data-message-id="m1">Original answer</article></main><form data-chatgpt-composer style="position:fixed;left:20%;bottom:40px;width:55%"><textarea id="prompt-textarea" aria-label="Ask" style="width:100%;height:44px"></textarea></form>';
(async()=>{const browser=await puppeteer.launch(launch);
 try{
  for(const theme of ['light','dark']){
   const p=await browser.newPage();
   p.on('pageerror',error=>console.error(error.message));
   await p.setViewport({width:1360,height:810});
   await p.emulateMediaFeatures([{name:'prefers-color-scheme',value:theme}]);
   await p.setRequestInterception(true);
   p.on('request',r=>r.respond({status:200,contentType:'text/html',body:synthetic}));
   await p.goto('https://chatgpt.com/c/glass-fixture');
   for(const file of files)await p.addScriptTag({path:path.join(dir,file)});
   await p.evaluate(theme=>{
    document.documentElement.className=theme;
    window.ChatExportResident=true;
    Object.assign(globalThis.chrome||=({}),{runtime:{sendMessage:async()=>({}),getURL:f=>new URL(f,location.href).href,getManifest:()=>({version:'1.14.6'})}});
   },theme);
   await p.addScriptTag({path:path.join(dir,'fast-content.js')});
   const chromeSurface=await p.evaluate(()=>{
    const sidebar=document.querySelector('[data-archive-owned="fast-text"]');
    const dock=document.querySelector('[data-archive-owned="fast-text-dock"]');
    const shadow=sidebar.shadowRoot,dockShadow=dock.shadowRoot;
    dockShadow.querySelector('[data-menu]').click();
    const sidebarRule=shadow.querySelector('.sb'),menu=dockShadow.querySelector('.menu');
    sidebar.hidden=false;
    return {menuOpen:!menu.hidden,menu:getComputedStyle(menu).backdropFilter,menuBg:getComputedStyle(menu).backgroundColor,sidebar:getComputedStyle(sidebarRule).backgroundColor,scrollBlur:getComputedStyle(shadow.querySelector('#list')).backdropFilter};
   });
   assert.equal(chromeSurface.menuOpen,true);
   assert.equal(chromeSurface.menu,'blur(12px)');
   assert.match(chromeSurface.menuBg,/rgba/);
   assert.match(chromeSurface.sidebar,/^rgb\(/);
   assert.equal(chromeSurface.scrollBlur,'none');
   const workbench=await p.evaluate(()=>{
    document.querySelector('[data-archive-owned="fast-text"]').hidden=true;
    const E=ChatExportEditor,d=E.createDraft({url:location.href,items:[{id:'m1',role:'assistant',md:'## Example\n\nA separate copy.'}]});
    const editor=E.mount(d,{renderPreview:async()=>'<main>Preview fixture</main>'});
    const host=document.querySelector('[data-archive-owned="editor-workbench"]'),shadow=host.shadowRoot;
    const toggle=shadow.querySelector('[data-action="export-toggle"]');
    toggle.click();
    const surface=selector=>{const e=shadow.querySelector(selector),s=getComputedStyle(e);return {blur:s.backdropFilter,bg:s.backgroundColor,hidden:e.hidden}};
    return {theme:host.classList.contains('dark')?'dark':'light',menu:surface('#export-menu'),preview:surface('.preview'),editor:surface('.editor'),shell:surface('.shell'),original:document.querySelector('main article').textContent};
   });
   assert.equal(workbench.theme,theme);
   assert.equal(workbench.menu.blur,'blur(12px)');
   assert.equal(workbench.menu.hidden,false);
   for(const part of [workbench.preview,workbench.editor,workbench.shell]){assert.equal(part.blur,'none');assert.match(part.bg,/^rgb\(/);}
   assert.equal(workbench.original,'Original answer');
   console.log('PASS '+theme+': injected export menu and workbench use compact neutral translucent controls; reading panes stay opaque; original message unchanged.');
   await p.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

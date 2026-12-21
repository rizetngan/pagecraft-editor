const pp=require('puppeteer-core'),fs=require('node:fs/promises'),fileSync=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
(async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'pagecraft-original-save-check-')),name='Original page.html',file=path.join(dir,name);
 const raw='<!doctype html>\r\n<html><head><title>Test</title></head><body><main><p id="copy">Original text</p></main></body></html>\r\n';
 const encoded=s=>Buffer.from('\uFEFF'+s);
 await fs.writeFile(file,encoded(raw));
 const browser=await pp.launch({executablePath:process.env.CHROME_PATH,headless:'shell',args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const p=await browser.newPage();await p.setViewport({width:390,height:620});
  const errors=[],counts={close:0};p.on('pageerror',e=>errors.push(e.message));
  await p.exposeFunction('fixtureRead',async()=>Array.from(await fs.readFile(file)));
  await p.exposeFunction('fixtureWrite',async bytes=>{counts.close++;await fs.writeFile(file,Buffer.from(bytes));});
  await p.goto(pathToFileURL(file).href);
  // The native browser capability is present on file://. Substitute only the
  // user/system picker and permission return for unattended regression tests.
  assert.ok(await p.evaluate(()=>isSecureContext&&typeof showOpenFilePicker==='function'&&typeof FileSystemFileHandle.prototype.createWritable==='function'));
  await p.evaluate(({raw,name})=>{
   const native=Element.prototype.attachShadow;
   Element.prototype.attachShadow=function(o){return native.call(this,{...o,mode:'open'});};
   window.pickerCalls=0;
   window.showOpenFilePicker=async()=>{
    if(!navigator.userActivation.isActive)throw Error('Missing user activation');
    window.pickerCalls++;
    return [{name,getFile:async()=>new Blob([Uint8Array.from(await window.fixtureRead())]),
     queryPermission:async()=>'granted',createWritable:async()=>{let pending;
      return {write:async v=>{pending=[...v];},close:()=>window.fixtureWrite(pending),abort:async()=>{}};}}];
   };
   window.chrome={runtime:{id:'fixture-extension',onMessage:{addListener(cb){window.runEditor=()=>cb({type:'local-html:live',href:location.href,bom:true,name,raw},{id:'fixture-extension'},result=>{if(!result.ok)throw Error(result.error);});}}}};
  },{raw,name});
  await p.addScriptTag({path:path.resolve(__dirname,'../extension/local-html-live.js')});
  await p.evaluate(()=>window.runEditor());
  const clickAction=async k=>{
   const point=await p.evaluate(k=>{
    const el=[...document.documentElement.children].map(n=>n.shadowRoot?.querySelector('aside button[data-action="'+k+'"]')).find(Boolean);
    const r=el.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2];
   },k);
   await p.mouse.click(...point);
  };
  const status=()=>p.evaluate(()=>[...document.documentElement.children].map(n=>n.shadowRoot?.querySelector('aside [role="status"]')).find(Boolean)?.textContent);
  const setText=async(text)=>{
    await p.click('#copy');
    await p.$eval('#copy',n=>{const s=getSelection(),r=document.createRange();r.selectNodeContents(n);s.removeAllRanges();s.addRange(r);});
    await p.keyboard.sendCharacter(text);
  };
  await setText('First save');
  await clickAction('original');
  await p.waitForFunction(()=>[...document.documentElement.children].some(n=>n.shadowRoot?.querySelector('aside [role=status]')?.textContent==='已保存回原 HTML。'));
  assert.deepEqual(await fs.readFile(file),encoded(raw.replace('Original text','First save')));
  await setText('Second save');
  await clickAction('original');
  await p.waitForFunction(()=>[...document.documentElement.children].some(n=>n.shadowRoot?.querySelector('aside [role=status]')?.textContent==='已保存回原 HTML。'));
  assert.deepEqual(await fs.readFile(file),encoded(raw.replace('Original text','Second save')));
  assert.equal(await p.evaluate(()=>window.pickerCalls),1);
  assert.equal(counts.close,2);
  await fs.writeFile(file,encoded(raw.replace('Original text','External edit')));
  await setText('Editor changes still here');
  await clickAction('original');
  await p.waitForFunction(()=>[...document.documentElement.children].some(n=>n.shadowRoot?.querySelector('aside [role=status]')?.textContent.includes('本次没有覆盖')));
  assert.match(await status(),/原文件已在别处修改/);
  assert.equal(counts.close,2);
  assert.deepEqual(await fs.readFile(file),encoded(raw.replace('Original text','External edit')));
  assert.equal(await p.$eval('#copy',n=>n.textContent),'Editor changes still here');
  const dev=await p.createCDPSession(),downloads=path.join(dir,'downloads');
  await dev.send('Page.setDownloadBehavior',{behavior:'allow',downloadPath:downloads});
  await clickAction('save');
  const copy=path.join(downloads,'Original page-编辑副本.html');
  for(let i=0;i<60&&!fileSync.existsSync(copy);i++)await new Promise(r=>setTimeout(r,50));
  assert.deepEqual(await fs.readFile(copy),encoded(raw.replace('Original text','Editor changes still here')));
  assert.deepEqual(errors,[]);
  console.log('PASS: real toolbar click, original writes, retained permission, conflict warning, and separate HTML download');
 }finally{await browser.close();await fs.rm(dir,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});

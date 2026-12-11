'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const {pathToFileURL}=require('node:url');
const pp=require('puppeteer-core');
const {runExport}=require('./edge-harness.cjs');
const {raw,setup,svgTheme}=require('../tests/theme-html-fixture.cjs');

(async()=>{
 const executablePath=process.env.CHROME_PATH;
 if(!executablePath)throw Error('Set CHROME_PATH to a Chromium executable');
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'pc-themes-'));
 let browser;
 try {
  const r=await runExport(raw,{mode:'html-theme',beforeEditorExport:d=>{d.theme='dark';},setup});
  assert.match(r.filename,/\.light-dark\.html$/);
  const file=path.join(dir,r.filename);await fs.writeFile(file,r.html);
  browser=await pp.launch({headless:true,executablePath,args:['--no-sandbox','--disable-dev-shm-usage','--disable-background-networking']});
  const page=await browser.newPage(),requests=[];
  await page.setRequestInterception(true);
  page.on('request',req=>{if(/^https?:/i.test(req.url())){requests.push(req.url());req.abort();}else req.continue();});
  const url=pathToFileURL(file).href;await page.goto(url);
  const handle=await page.waitForSelector('.card-host.live iframe.card-frame');
  const card=await handle.contentFrame();
  await card.waitForSelector('button[data-on]');
  await card.click('button[data-on]');
  await card.waitForFunction(()=>document.getElementById('root').textContent.includes('Clicks: 1'));
  await card.evaluate(()=>{const box=document.querySelector('.pc-graph-fit input');box.click();window.originalImage=document.querySelector('.pc-diagram-image');window.originalButton=document.querySelector('button[data-on]');});
  await page.evaluate(()=>{document.querySelector('.pc-diagram details').open=true;document.querySelector('.pc-graph-fit input').click();window.originalFrame=document.querySelector('.card-frame');});
  for (const [before,after] of [['dark','light'],['light','dark']]) {
   assert.equal(await page.evaluate(()=>document.documentElement.dataset.theme),before);
   await page.click('.pc-export-theme');
   await card.waitForFunction(theme=>document.documentElement.dataset.theme===theme,{},after);
   assert.equal(await page.$eval('html',el=>el.dataset.theme),after);
   assert.equal(await page.$eval('.pc-diagram .pc-diagram-image',img=>img.getAttribute('src')),svgTheme(after));
   assert.equal(await card.$eval('.pc-diagram-image',img=>img.getAttribute('src')),svgTheme(after));
   assert.ok(await page.evaluate(()=>originalFrame===document.querySelector('.card-frame')&&document.querySelector('.pc-diagram details').open&&document.querySelector('.pc-graph-fit input').checked));
   assert.ok(await card.evaluate(()=>originalImage===document.querySelector('.pc-diagram-image')&&originalButton===document.querySelector('button[data-on]')&&document.querySelector('.pc-graph-fit input').checked));
   assert.match(await card.$eval('#root',el=>el.textContent),/Clicks: 1/);
  }
  assert.equal(page.url(),url);
  await card.click('button[data-on]');
  await card.waitForFunction(()=>document.getElementById('root').textContent.includes('Clicks: 2'));
  assert.deepEqual(requests,[]);
  await page.emulateMediaType('print');
  assert.equal(await page.$eval('.pc-export-theme',el=>getComputedStyle(el.closest('.pc-export-tools')).display),'none');
  console.log('PASS: offline standalone HTML, dark/light round-trip, both diagram locations, live card state and graph controls retained, print hides toggle');
 }finally{await browser?.close();await fs.rm(dir,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1});

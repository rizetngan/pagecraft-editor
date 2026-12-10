// Opt-in private test; the source document is read locally and never changed.
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url'),assert=require('node:assert/strict'),esbuild=require('esbuild');
(async()=>{
 const file=path.resolve(process.env.HANDBOOK_FILE),original=fs.readFileSync(file),raw=original.toString('utf8');
 const {inspect}=await import('../src/local-html-engine.mjs'),before=inspect(raw),project=before.data.projects[0];
 assert.equal(before.mode,'handbook');assert.equal(typeof project.step1_frameworkHtml,'string');
 const url=pathToFileURL(file).href;
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_BIN,headless:true,args:['--no-sandbox']});
 try{
  const context=await browser.newContext({acceptDownloads:true,serviceWorkers:'block'});
  await context.route('**/*',r=>r.request().url()===url||r.request().url().startsWith('data:')?r.continue():r.abort());
  const page=await context.newPage();page.setDefaultTimeout(6500);await page.goto(url);
  const bundled=await esbuild.build({stdin:{contents:'import {startLive} from "./src/local-html-live.mjs";window.testStartLive=startLive;',resolveDir:process.cwd()},bundle:true,write:false,format:'iife'});
  await page.addScriptTag({content:bundled.outputFiles[0].text});
  await page.evaluate(raw=>{window.testEditor=window.testStartLive(document,raw,false,'sample.html');},raw);
  await page.locator('#sidebarNav [data-nav=project][data-id='+JSON.stringify(project.id)+']').click();
  const title=page.locator('#mainContent .doc-title');
  await title.click();await page.keyboard.press('Home');await page.keyboard.insertText('QA · ');
  await page.evaluate(()=>window.testEditor.finish());
  const section=page.locator('.paper-sec:has(#sec-step1) .paper-sec-body :is(p,h3,h4)').filter({hasText:/\S/}).first();
  await section.click();await page.keyboard.press('Home');await page.keyboard.insertText('QA BODY · ');
  const [download]=await Promise.all([page.waitForEvent('download'),page.evaluate(()=>window.testEditor.apply('save'))]);
  const saved=fs.readFileSync(await download.path(),'utf8'),after=inspect(saved);
  assert.equal(after.data.projects[0].title,'QA · '+project.title);
  assert.match(after.data.projects[0].step1_frameworkHtml,/QA BODY/);
  assert.equal(after.data.projects[0].step2_diagHtml,project.step2_diagHtml);
  assert.deepEqual(after.data.projects[0].step4_output,project.step4_output);
  assert.equal(raw.slice(0,before.a),saved.slice(0,after.a));assert.equal(raw.slice(before.b),saved.slice(after.b));
  assert.deepEqual(fs.readFileSync(file),original);
  console.log('PASS: actual four-step handbook, in-place title and chapter editing, independent diagram and output unchanged, save-copy and original byte parity.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

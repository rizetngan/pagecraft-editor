const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const puppeteer = require('puppeteer-core');
const extension = path.resolve(__dirname, '../extension');
const chrome = [process.env.CHROME_PATH, '/usr/bin/chromium', '/usr/bin/google-chrome'].find(p => p && fs.existsSync(p));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pagecraft-diagram-check-'));
const graph = 'flowchart TB\nA["产品试用<br/>开始"] --> B["选择方向"]\nB --> C["阅读"]\nB --> D["练习"]\nC --> E["回顾"]\nD --> E';
const fence = source => ['```mermaid', source, '```'].join('\n');
(async () => {
 const browser = await puppeteer.launch({executablePath:chrome, headless:true, enableExtensions:[extension],
  args:['--no-sandbox','--disable-dev-shm-usage'], userDataDir:dir});
 try {
  const target = await browser.waitForTarget(t=>t.type()==='service_worker' && t.url().startsWith('chrome-extension://'),{timeout:10000});
  const base = target.url().replace(/background\.js.*/, '');
  const page = await browser.newPage();
  page.on('console', msg => {if(msg.type()==='error') console.log('browser:',msg.text());});
  await page.goto(base+'print.html');
  await page.addScriptTag({url:base+'html-export.js'});
  const output = await page.evaluate(async ({graph, md, invalid}) => {
    const items=[{id:'answer',role:'assistant',md:md+'\n\n'+invalid}];
    const base={title:'Generic demo',items,assets:[]};
    const single=await ChatExportHtml.build({...base,form:'single'});
    const folder=await ChatExportHtml.build({...base,form:'folder',theme:'dark'});
    const preview=await ChatExportHtml.build({...base,form:'single',editorPreview:true,
      items:[{...items[0],editorBlocks:[{id:'chart',kind:'code',raw:md},{id:'bad',kind:'code',raw:invalid}]}]});
    const markdown='# Generic demo\n\n## ChatGPT\n\n'+md+'\n\n'+invalid;
    const pdf=await ChatExportPdf.render({md:markdown},document);
    const fallback=document.querySelector('#pdf-doc pre code')?.textContent;
    const src = document.querySelector('#pdf-doc img[alt="Mermaid"]')?.getAttribute('src');
    return {single:single.html,folder:folder.html,preview:preview.html,pdf,fallback,src};
  }, {graph,md:fence(graph),invalid:fence('flowchart ???')});
  assert.match(output.src || '', /^data:image\/svg\+xml/);
  assert.ok(output.pdf.images.some(x => x.ok));
  assert.match(output.fallback || '', /flowchart \?\?\?/);
  const svg=decodeURIComponent(output.src.split(',')[1]);
  for(const label of ['产品试用','选择方向','阅读','练习','回顾']) assert.ok(svg.includes(label),label);
  assert.equal((svg.match(/class="edge-thickness/g)||[]).length,5);
  const pdfFile=path.join(dir,'diagram.pdf');
  await page.pdf({path:pdfFile,preferCSSPageSize:true});
  assert.ok(fs.statSync(pdfFile).size > 2000);
  for(const [mode, html] of Object.entries({single:output.single,folder:output.folder,preview:output.preview})) {
    const file=path.join(dir,mode+'.html');fs.writeFileSync(file,html);
    const offline=await browser.newPage();
    await offline.setOfflineMode(true);
    await offline.goto(pathToFileURL(file).href);
    const got=await offline.evaluate(async () => {
      const img=document.querySelector('.pc-diagram img');await img?.decode();
      return {w:img?.naturalWidth,code:document.querySelector('.pc-diagram pre code')?.textContent,count:document.querySelectorAll('.pc-diagram img').length,
        fallback:[...document.querySelectorAll('pre code')].at(-1)?.textContent};
    });
    assert.ok(got.w > 50, mode);
    assert.equal(got.count, 1, mode);
    assert.equal(got.code, graph, mode);
    assert.equal(got.fallback, 'flowchart ???', mode);
    await offline.close();
  }
  console.log('PASS: bundled Mermaid, five Chinese-label connections, offline HTML/ZIP preview, preserved source, invalid fallback and PDF');
 } finally {
  await browser.close();
  fs.rmSync(dir,{recursive:true,force:true});
 }
})().catch(e => {console.error(e);process.exitCode=1;});

const {strict:assert}=require('node:assert'),path=require('node:path'),puppeteer=require('puppeteer-core');
const executablePath=process.env.CHROME_PATH||path.resolve(__dirname,'../../pagecraft-test-browser/chrome-headless-shell-linux64/chrome-headless-shell');
(async()=>{
 const browser=await puppeteer.launch({pipe:true,headless:'shell',executablePath,args:['--no-sandbox','--disable-dev-shm-usage']});
 try {
  const page=await browser.newPage();await page.setViewport({width:1000,height:900});
  await page.setContent('<div id="root"></div>');
  await page.addScriptTag({path:path.resolve(__dirname,'../extension/dil-render.js')});
  await page.evaluate(()=>{
   window.events=[];
   const code='const [mode,setMode]=DIL.useState("a");const [open,setOpen]=DIL.useState(false);const j=__dil.jsx;DIL.render(j("card",{},j("text",{color:"success"},"约 ",73," 万个"),j("pressable",{onClick:()=>setOpen(!open)},j("title",{},"展示详情")),j("futureMetric",{label:"进度",value:1302}),j("segmented-control",{value:mode,onChange:setMode,options:["a",{value:"b",label:"阶段二"}]}),j("text",{},mode),j("chart",{data:[{name:"首月",n:-2}],xAxis:"name",series:[{dataKey:"n",label:"净变化"}]}),j("text",{},open?"详情可见":"详情已收起")));';
   window.init={card:0,frame:'fixture',editorPreview:true,dil:{code},text:{words:{'dil.editFields':'编辑字段','dil.chartData':'图表数据','dil.options':'选项：{0}'}}};
   ChatExportDilRender.mountLive(init,document,{postMessage:m=>events.push(m)});
  });
  const edit=async(selector,value,{alt=false}={})=>{
   if(alt)await page.keyboard.down('Alt');
   await page.click(selector);
   if(alt)await page.keyboard.up('Alt');
   assert.equal(await page.$eval(selector,e=>e.getAttribute('contenteditable')),'plaintext-only');
   await page.keyboard.sendCharacter(value);await page.keyboard.press('Enter');
  };
  const pathSel=p=>'[data-dil-text-path="'+JSON.stringify(p)+'"]';
  await edit(pathSel([0,1]),'84');
  await edit(pathSel([1,0,0]),'查看详情',{alt:true});
  assert.equal(await page.evaluate(()=>events.filter(e=>e.type==='dil:state').length),0,'Alt-click never toggles the disclosure');
  await page.click(pathSel([1,0,0]));await page.waitForFunction(()=>document.body.textContent.includes('详情可见'));
  const metric=await page.$$('.dil-unknown [data-dil-text-field]');
  assert.equal(metric.length,2);
  await edit('.dil-unknown [data-dil-text-field]:nth-of-type(2)','2,345');
  await page.click('.pc-edit-fields summary');
  await edit('.pc-edit-fields [data-dil-text-field]','阶段一');
  assert.equal(await page.$eval('.pc-edit-fields',e=>e.open),true);
  await page.click('.seg button:nth-child(2)');await page.waitForFunction(()=>document.querySelector('.seg button:nth-child(2)').getAttribute('aria-selected')==='true');
  await page.click('.chart-data summary');
  await edit('.chart-data td:nth-child(2) .dil-editor-text','-8.5');
  assert.equal(await page.$eval('.chart-data',e=>e.open),true);
  await edit('.chart-data td:nth-child(2) .dil-editor-text','bad numeric text');
  await page.waitForFunction(()=>document.querySelector('.chart-data td:nth-child(2)').textContent==='-8.5');
  const out=await page.evaluate(()=>{
   const tree=ChatExportDilRender.evaluate(init.dil,(code,scope)=>Function(...Object.keys(scope),code)(...Object.values(scope)));
   return {events,live:document.body.innerText,html:ChatExportDilRender.toHtml(tree,{live:true}),md:ChatExportDilRender.toMarkdown(tree)};
  });
  assert.equal(out.events.filter(e=>e.type==='dil:edit-text').length,5);
  for(const body of [out.live,out.html,out.md])for(const str of ['84','2,345','阶段一','-8.5'])assert.ok(body.includes(str),str);
  assert.match(out.html,/查看详情/);assert.doesNotMatch(out.html,/dil-editor-text/);
  console.log('PASS: browser KPI fields, clickable header, fallback props, selectable options, chart values, saved model and exports.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

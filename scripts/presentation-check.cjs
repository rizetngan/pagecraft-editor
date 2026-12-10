const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http'),puppeteer=require('puppeteer-core');
const root=path.join(__dirname,'../extension'), output=process.env.PC_PDF_TEST;
const n=(type,props,children=[])=>({type,props,children});
const text=(s,p={})=>n('text',p,[s]);
const title=s=>n('title',{size:'lg'},[s]);
const pcGraph='flowchart TB\nA["开始"] --> B{"判断"}\nB --> C["继续"]\nB --> D["复查"]\nC --> A';
const t=n('table',{},[
 n('table-row',{},[n('table-cell',{header:true},['指标']),n('table-cell',{header:true},['结果'])]),
 n('table-row',{},[n('table-cell',{},['首单']),n('table-cell',{align:'right'},['-¥530'])]),
]);
const tree=n('card',{},[title('可阅读的报告'),n('row',{},[
 n('box',{backgroundColor:'#edf4fa',padding:{top:3,right:4,bottom:2,left:5}},[title('收入路径 A'),text('售后继续服务'),n('badge',{color:'success'},['可继续'])]),
 n('box',{background:'surface-secondary',padding:3},[title('收入路径 B'),text('按月续费')])
]),n('divider',{}),n('chart',{data:[{label:'首月',orders:-20,trend:10},{label:'次月',orders:50,trend:30}],xAxis:'label',series:[{dataKey:'orders',label:'净订单（含负值）',type:'bar',color:'#a42b65'},{dataKey:'trend',label:'续费趋势',type:'line',color:'#23817b'}]}),t,n('code-block',{language:'mermaid',value:pcGraph}),n('some-new-widget',{label:'新组件文本可保留',backgroundColor:'#edf5fa'})]);
const scripts=['locales/en.js','locales/zh_CN.js','i18n.js','marked.min.js','dil-render.js','diagram-model.js','diagram-bridge.js','html-export.js','sandbox.js','pdf-export.js'];
const server=http.createServer((req,res)=>{
 const name=new URL(req.url,'http://localhost').pathname.slice(1);
 if(!name){res.setHeader('Content-Type','text/html;charset=utf-8');res.end('<!doctype html><meta charset=utf-8><body><script>window.chrome={runtime:{getURL:name=>new URL(name,location.href).href}};</script>'+scripts.map(f=>'<script src="/'+f+'"></script>').join(''));return;}
 if(!/^(?:locales\/)?[\w.-]+$/.test(name)){res.writeHead(404).end();return;}
 try{res.setHeader('Content-Type',name.endsWith('.js')?'text/javascript':name.endsWith('.css')?'text/css':'text/html');res.end(fs.readFileSync(path.join(root,name)));}catch{res.writeHead(404).end();}
});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const b=await puppeteer.launch({pipe:true,headless:'shell',executablePath:process.env.CHROME_PATH,args:['--no-sandbox','--disable-dev-shm-usage','--no-proxy-server']});
 try{
  const page=await b.newPage();
  const url='http://127.0.0.1:'+server.address().port;
  await page.goto(url,{timeout:15000});
  const pages=await page.evaluate(async tree=>{
   ChatExportI18n.setLocale('zh_CN');
   const item={id:'one',role:'assistant',md:'# 概述\n\n'+String.fromCharCode(0)+'CARD:0'+String.fromCharCode(0),dil:{code:'DIL.render('+JSON.stringify(tree)+')'},segments:[{kind:'card',tree}]};
   const light=await ChatExportHtml.build({items:[item],theme:'light',form:'single'});
   const dark=await ChatExportHtml.build({items:[item],theme:'dark',form:'single'});
   return {light:light.html,dark:dark.html};
  },tree);
  for(const [key,width] of [['light',1100],['dark',1100],['dark',420]]){
   const preview=await b.newPage();await preview.setViewport({width,height:900});await preview.setContent(pages[key]);
   const frame=await preview.waitForFrame(async f=>f!==preview.mainFrame()&&!!await f.$('#root .pc-chart'),{timeout:12000});
   const out=await frame.evaluate(()=>{
    const row=document.querySelector('.row'),a=row.firstElementChild,b=row.lastElementChild;
    const box=a.getBoundingClientRect(),right=b.getBoundingClientRect(),cs=getComputedStyle(a),by=q=>getComputedStyle(document.querySelector(q));
    return {color:by('.card').backgroundColor,panelInk:cs.color,widths:[box.width,right.width],badgeBg:by('.badge').backgroundColor,badgeInk:by('.badge').color,badgeWidth:document.querySelector('.badge').getBoundingClientRect().width,legendText:document.querySelector('.pc-chart-legend').innerText,
      colors:[...document.querySelectorAll('.pc-chart-chip')].map(s=>getComputedStyle(s).backgroundColor),
      dataText:document.querySelector('.dil-table-scroll').innerText, fallback:document.querySelector('.dil-unknown').innerText,
      margin:[cs.paddingTop,cs.paddingRight,cs.paddingBottom,cs.paddingLeft],stacked:right.top>box.bottom, rowW:row.getBoundingClientRect().width,
      plot:{line:!!document.querySelector('.pc-chart polyline'),bar:!!document.querySelector('.pc-chart svg rect')},
      overflow:document.documentElement.scrollWidth>innerWidth+3};
   });
   assert.deepEqual(out.margin,['12px','16px','8px','20px']);assert.equal(out.stacked,width===420);
   assert.equal(out.panelInk,'rgb(21, 32, 47)');assert.ok(Math.abs(out.widths[0]-out.widths[1])<25);assert.equal(out.overflow,false);assert.match(out.legendText,/净订单[\s\S]*续费趋势/);
   assert.deepEqual(out.colors,['rgb(164, 43, 101)','rgb(35, 129, 123)']);assert.deepEqual(out.plot,{line:true,bar:true});
   assert.match(out.dataText,/-¥530/);assert.match(out.fallback,/新组件文本可保留/);
   assert.match(out.color,key==='dark'?/32, 40, 51/:/255, 255, 255/);
   assert.match(out.badgeBg,key==='dark'?/32, 57, 45/:/4, 184, 76/);assert.ok(out.badgeWidth<100);if(key==='dark')assert.equal(out.badgeInk,'rgb(144, 221, 181)');
   await preview.close();
  }
  const raster=await page.evaluate(async tree=>{
    const client=ChatExportDilRender.sandboxClient(document,new URL('/sandbox.html',location.href).href,{timeout:15000});
    const dil={code:'DIL.render('+JSON.stringify(tree)+')'};
    const [light,dark]=await Promise.all([client.snapshot(dil,{theme:'light',width:688}),client.snapshot(dil,{theme:'dark',width:688})]);client.close();
    const read=async out=>{
      const segment=out.segments[0];if(!segment.png)return {error:segment.error};
      const img=await createImageBitmap(new Blob([segment.png],{type:'image/png'})),c=new OffscreenCanvas(img.width,img.height),ctx=c.getContext('2d');
      ctx.drawImage(img,0,0);const a=ctx.getImageData(0,0,img.width,img.height).data,colors={white:0,dark:0,lightDiagram:0,darkDiagram:0};
      for(let i=0;i<a.length;i+=4){
       const c=a[i]+','+a[i+1]+','+a[i+2];
       if(c==='255,255,255')colors.white++;
       if(c==='32,40,51')colors.dark++;
       if((c==='239,245,252'||c==='237,245,253'))colors.lightDiagram++;
       if((c==='16,43,70'||c==='12,45,77'))colors.darkDiagram++;
      }
      return {colors,p:out.presentation,png:segment.png.byteLength,w:segment.width};
    };
    const darkRaster=await read(dark);
    if(!darkRaster.error){
     const bytes=dark.segments[0].png;
     await ChatExportPdf.render({md:'# Print test\n\n## ChatGPT\n\n![卡片](assets/card-one.png)\n\n普通正文文字',theme:'dark',assets:[{path:'assets/card-one.png',blob:new Blob([bytes],{type:'image/png'}),width:dark.segments[0].width,height:dark.segments[0].height,kind:'card-image'}]},document);
     darkRaster.pdfImages=[...document.querySelectorAll('#pdf-doc img')].filter(i=>i.naturalWidth>0).length;
    }
    return {light:await read(light),dark:darkRaster};
  },tree);
  assert.equal(raster.dark.p?.theme,'dark',JSON.stringify(raster));assert.equal(raster.dark.p?.width,688);assert.ok(raster.light.colors.white>2000);
  assert.ok(raster.dark.colors.dark>2000);assert.ok(raster.light.colors.lightDiagram>500);assert.ok(raster.dark.colors.darkDiagram>500);assert.ok(raster.dark.pdfImages>=1);
  if(output){const pdf=await page.pdf({path:output,printBackground:true,preferCSSPageSize:true});assert.ok(pdf.length>4000);}
  console.log('PASS: offline light/dark HTML, wide/narrow reflow, explicit padding and series color, unknown widget fallback, dark/light themed card pixels, PDF print assets');
  if(process.env.PC_REPORT_SOURCE){
    const md=JSON.parse(fs.readFileSync(process.env.PC_REPORT_SOURCE,'utf8'));
    const report=await page.evaluate(async md=>{
      const h=await ChatExportHtml.build({items:[{id:'qa-private',role:'assistant',md}],theme:'dark',form:'single'});
      const doc=new DOMParser().parseFromString(h.html,'text/html');
      const graph=[...doc.querySelectorAll('.pc-diagram img')],tables=doc.querySelectorAll('.md table'),content=doc.querySelector('.md').textContent;
      return {images:graph.map(i=>decodeURIComponent(i.src)),tables:tables.length,content};
    },md);
    const count=[...md.matchAll(/\x60\x60\x60mermaid[ \t]*\n[\s\S]*?\x60\x60\x60/g)].length;
    const tables=[...md.matchAll(/^\|[ :|-]+\|$/gm)].length;
    assert.equal(report.images.length,count);assert.equal(report.tables,tables);
    for(const token of ['1,510','56.7%','长期家庭用户资产','APP 自适应学习系统'])assert.ok(report.content.includes(token),token);
    const cycle=report.images.find(src=>src.includes('隔一段时间自动复查'));
    assert.ok(cycle);assert.equal((cycle.match(/marker-end="url/g)||[]).length,11);
    console.log('PASS: whole representative report: '+count+' diagrams, '+tables+' tables, sample units and signs, four decision branches and feedback edge.');
  }
 }finally{await b.close();server.close();}
})().catch(e=>{console.error(e);server.close();process.exitCode=1;});

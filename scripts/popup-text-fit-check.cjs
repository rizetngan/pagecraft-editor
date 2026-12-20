const assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),http=require('http'),pp=require('puppeteer-core');
const base=process.env.PC_BASE||path.resolve(__dirname,'../extension'),manifest=require(base+'/manifest.json');
const srv=http.createServer((req,res)=>{let u=new URL(req.url,'http://localhost');let p=u.pathname.slice(1);

 if(!/^(?:locales\/)?[\w.-]+$/.test(p))return res.writeHead(404).end();
 try{res.setHeader('Content-Type',{'.js':'text/javascript;charset=utf-8','.css':'text/css','.html':'text/html;charset=utf-8'}[path.extname(p)]||'text/plain');res.end(fs.readFileSync(path.join(base,p)))}catch{res.writeHead(404).end()}});
(async()=>{await new Promise(r=>srv.listen(0,'127.0.0.1',r));const home='http://127.0.0.1:'+srv.address().port;
const b=await pp.launch({pipe:true,executablePath:process.env.CHROME_PATH,headless:'shell',args:['--no-sandbox','--disable-dev-shm-usage']});
try{const page=await b.newPage();page.setDefaultTimeout(8000);page.on('pageerror',e=>console.error(e.message));
await page.evaluateOnNewDocument(manifest=>{
 const local=new URL(location.href).searchParams.has('local');
 const hooks={addListener(){},removeListener(){}};window.chrome={runtime:{getManifest:()=>manifest,getURL:n=>new URL(n,location.href).href},storage:{local:{get:async()=>({language:localStorage.getItem('test-language')|| (new URL(location.href).searchParams.get('lang')||'zh_CN'),learningFlow:'2'}),set:async()=>{}},onChanged:hooks},tabs:{query:async()=>[{id:1,url:local?'file:///demo.html':'https://chatgpt.com/c/preview',title:'项目设计复盘'}],sendMessage:async()=>({ok:true,page:'chat',version:manifest.version,title:'项目设计复盘',messages:8,cards:2,images:1,files:0})},extension:{isAllowedFileSchemeAccess:async()=>true},commands:{getAll:async()=>[]}};
},manifest);
for(const language of ['zh_CN','de','en']){
 for(const width of [280,320,360,480]){
  for(const view of ['popup','options']){
   await page.setViewport({width,height:780}); await page.goto(home+'/'+view+'.html?lang='+language);
   await page.waitForSelector('.xrow');
   if(view==='popup')await page.$$eval('.acch',rows=>rows.forEach(r=>r.click()));
   const metrics=await page.evaluate(()=>{
    const doc=document.documentElement, candidates=[...document.querySelectorAll('.xrow .lab>span,.xrow .lab b,.xrow>button,.xbtns button,.xft>a,.xrow>.seg2,.xrow>.roles')].filter(x=>x.getClientRects().length&&x.textContent.trim());
    const visible=candidates.filter(e=>e.scrollWidth>e.clientWidth+2||e.getBoundingClientRect().right>innerWidth+1);
    const first=visible.slice(0,4).map(e=>e.textContent.trim());
    return {page:Math.max(0,doc.scrollWidth-innerWidth),truncated:visible.length,first};
   });
   console.log(JSON.stringify({language,width,view,...metrics}));
   if(process.env.PC_SHOT&&language==='zh_CN'&&width===320&&view==='options')await page.screenshot({path:process.env.PC_SHOT});
   if(view==='popup') {
    const chosen = await page.evaluate(()=>{
     const wanted={exportKind:['md','zip'],language:['auto']};
     const paint=document.createElement('canvas').getContext('2d'), clips=[];
     for(const [id,values] of Object.entries(wanted)){
      const e=document.getElementById(id),s=getComputedStyle(e);
      paint.font=[s.fontWeight,s.fontSize,s.fontFamily].join(' ');
      const space=e.clientWidth-parseFloat(s.paddingInlineStart)-parseFloat(s.paddingInlineEnd)-19;
      for(const option of e.options)if(values.includes(option.value)&&paint.measureText(option.textContent).width>space+1)clips.push(option.textContent);
     }
     return clips;
    });
    assert.deepEqual(chosen,[],JSON.stringify({language,width,view,chosen}));
    if(process.env.PC_POPUP_FIT_SHOTS&&language==='de'&&width===320){
     await page.select('#exportKind','md');
     for(const id of ['exportKind','language']){
      if(id==='language')await page.$eval('#language',e=>e.value='auto');
      await page.$eval('#'+id,e=>e.scrollIntoView({block:'center'}));
      await (await page.$('.xrow[data-row="'+id+'"]')).screenshot({path:process.env.PC_POPUP_FIT_SHOTS+'/popup-'+id+'-de.png'});
     }
    }
   }
   if(!process.env.PC_MEASURE_ONLY)assert.ok(!metrics.page&&!metrics.truncated,JSON.stringify({language,width,view,...metrics}));
  }
 }
}
}finally{await b.close();srv.close()}})().catch(e=>{console.error(e);srv.close();process.exitCode=1});

const assert=require('node:assert/strict'),fs=require('node:fs'),http=require('node:http'),path=require('node:path'),puppeteer=require('puppeteer-core');
const scripts=['locales/en.js','locales/zh_CN.js','i18n.js','marked.min.js','dil-render.js','diagram-model.js','diagram-bridge.js','html-export.js','pdf-export.js'];
const server=http.createServer((req,res)=>{
  const file=new URL(req.url,'http://localhost').pathname.slice(1);
  if(!file){res.setHeader('Content-Type','text/html;charset=utf-8');res.end('<!doctype html><body><script>window.chrome={runtime:{getURL:n=>new URL(n,location.href).href}}</script>'+scripts.map(n=>'<script src="/'+n+'"></script>').join(''));return;}
  if(!/^(?:locales\/)?[\w.-]+$/.test(file)){res.writeHead(404).end();return;}
  try{res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':'text/html');res.end(fs.readFileSync(path.join(__dirname,'../extension',file)));}catch{res.writeHead(404).end();}
});
(async()=>{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const browser=await puppeteer.launch({pipe:true,headless:'shell',executablePath:process.env.CHROME_PATH,args:['--no-sandbox','--no-proxy-server']});
  try{
    const p=await browser.newPage();await p.goto('http://127.0.0.1:'+server.address().port);
    const out=await p.evaluate(async ()=>{
      const D=PageCraftDiagram,H=ChatExportHtml,M=PageCraftGraph,R=ChatExportDilRender;
      document.documentElement.classList.add('dark');ChatExportI18n.setLocale('zh_CN');
      const source='flowchart LR\nA["现有内容"] --> B["原版视图"] --> C["保留走线"] --> D["选择性编辑"] --> E["导出"]';
      const raw='\x60\x60\x60mermaid\n'+source+'\n\x60\x60\x60',markdown='## 关系图\n\n'+raw+'\n\n继续阅读下文。';
      const make=(id,md=markdown)=>({id,role:'assistant',md});
      const one=make('one'),two=make('two'),dup=make('dup',raw+'\n\n'+raw),nested=make('card','\0CARD:0\0'),unscoped=make('not-associated');
      const tree={type:'card',props:{gap:5},children:[{type:'title',props:{},children:['大图卡片']},{type:'code-block',props:{language:'mermaid',value:source},children:[]}]};
      nested.dil={code:'DIL.render('+JSON.stringify(tree)+')'};nested.segments=[{kind:'card',tree}];
      const rendered=await D.render(source,'dark');
      const svg=()=>document.importNode(new DOMParser().parseFromString(decodeURIComponent(rendered.split(',').slice(1).join(',')),'image/svg+xml').documentElement,true);
      const add=(item,associate=true)=>{
        const turn=document.createElement('article'),component=document.createElement('div'),picture=svg();
        turn.dataset.messageId=item.id;
        if(associate){const pre=document.createElement('pre'),code=document.createElement('code');code.className='language-mermaid';code.textContent=source;pre.append(code);component.append(pre);}
        component.append(picture);turn.append(component);document.body.append(turn);
        picture.querySelector('g.node rect').style.fill='rgb(180, 33, 98)';
        // Live-DOM details that must not carry over into the offline image.
        picture.setAttribute('onload','window.invalidNativeCapture=1');
        const a=document.createElementNS('http://www.w3.org/2000/svg','image');a.setAttribute('href','https://invalid.example/asset.png');picture.append(a);
        const anim=document.createElementNS('http://www.w3.org/2000/svg','animate');anim.setAttribute('attributeName','href');picture.append(anim);
        return picture;
      };
      for(const item of [one,dup,nested])add(item);add(unscoped,false);
      const originals=D.captureNative(document,[one,two,dup,nested,unscoped]);
      const original=D.originalImage(originals.get('one'),source,'dark');
      const native=decodeURIComponent(original||'');
      one.nativeDiagrams=originals.get('one');nested.nativeDiagrams=originals.get('card');
      const originalGeometry=await D.hydrate(source,'dark',M.parse(source),one.nativeDiagrams);
      const light=await D.presentationImage({source,native:one.nativeDiagrams},'light');
      const reedited=M.parse(source);reedited.nodes[0].label='已编辑';
      const manual=await D.presentationImage({source,native:one.nativeDiagrams,model:reedited},'dark');
      const html=await H.build({form:'single',items:[{...one,editorBlocks:[{id:'graph',raw}]},nested],editorPreview:true,theme:'dark'});
      const folder=await H.build({form:'folder',items:[one],theme:'dark'});
      const printed=await ChatExportPdf.render({md:'# Test\n\n## ChatGPT\n\n'+markdown,theme:'dark',diagrams:[{raw,native:one.nativeDiagrams}]},document);
      const pdfImage=document.querySelector('#pdf-doc img');
      return {html:html.html,folder:folder.html,native,exact:originals.size,originalGeometry:!!originalGeometry,
        markerKept:/marker-end: url\((?:&quot;)?#/.test(native),differentMode:light!==original,
        edited:decodeURIComponent(manual).includes('已编辑'),pdfNative:pdfImage?.src===original,pdfVisible:printed.images[0]?.ok};
    });
    assert.equal(out.exact,2);assert.equal(out.originalGeometry,true);
    assert.match(out.native,/180, 33, 98/);assert.equal(out.markerKept,true);
    assert.doesNotMatch(out.native,/onload|invalid\.example|<animate/);
    assert.equal(out.differentMode,true);assert.equal(out.edited,true);assert.equal(out.pdfNative,true);assert.equal(out.pdfVisible,true);
    for(const [w,markup] of [[1120,out.folder],[570,out.html],[370,out.html]]) {
      const page=await browser.newPage();await page.setViewport({width:w,height:900});await page.setContent(markup);
      const state=()=>page.$eval('.pc-diagram-scroll',el=>({view:el.clientWidth,draw:el.firstElementChild.getBoundingClientRect().width,full:el.firstElementChild.naturalWidth,page:document.documentElement.scrollWidth,h:el.firstElementChild.getBoundingClientRect().height}));
      await page.waitForFunction(()=>document.querySelector('.pc-diagram-image')?.naturalWidth>0);
      const initial=await state();assert.equal(initial.draw,initial.full);assert.ok(initial.page<=w);
      if(w<600){
        await page.$eval('.pc-diagram-scroll',el=>{el.scrollLeft=80;});assert.ok(await page.$eval('.pc-diagram-scroll',el=>el.scrollLeft)>0);
        await page.click('.pc-diagram .pc-graph-fit input');assert.ok((await state()).draw<initial.draw);
        await page.emulateMediaType('print');assert.ok((await state()).draw<initial.draw);await page.emulateMediaType('screen');
        const frame=await page.waitForFrame(async f=>f!==page.mainFrame()&&!!await f.$('.dil-diagram .pc-diagram-scroll'));
        assert.equal(await frame.$eval('img.pc-diagram-image',e=>e.naturalWidth>0&&e.getBoundingClientRect().width===e.naturalWidth),true);
      }
      if(process.env.PC_LAYOUT_SHOTS)await page.screenshot({path:path.join(process.env.PC_LAYOUT_SHOTS,'pagecraft-native-'+w+'.png')});
      console.log(w,initial);
      await page.close();
    }
    console.log('PASS: exact message/source matching, native geometry and colors, safe image, edited graph precedence, alternate theme, narrow preview, HTML and PDF.');
  }finally{await browser.close();server.close();}
})().catch(err=>{console.error(err);server.close();process.exitCode=1;});

// Editable office documents from PageCraft's inert export snapshot, not the host DOM.
((root)=>{
  const DOCX='application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  const S='http://schemas.openxmlformats.org', R=S+'/officeDocument/2006/relationships';
  const XML='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const W=S+'/wordprocessingml/2006/main', D=S+'/drawingml/2006/main', PIC=S+'/drawingml/2006/picture';
  const omit='script,style,iframe,object,embed,video,audio,canvas,svg,button,textarea,input,select,template,nav,[hidden],[aria-hidden=true]';
  const blocks='div,section,article,main,header,aside,footer,p,h1,h2,h3,h4,h5,h6,ul,ol,pre,blockquote,table,figure,figcaption,details,summary,hr,dl,dt,dd';
  const clean=s=>String(s??'').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g,'').replace(/[\ud800-\udfff]/gu,'\uFFFD');
  const xml=s=>clean(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
  const attr=(e,k)=>e.getAttribute(k)||'';
  const web=s=>{try{const u=new URL(s);return /^(https?):$/.test(u.protocol)?u.href:'';}catch{return '';}};
  const tag=e=>e.localName;
  function hex(s){
    let m=/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(s||'');
    if(m)return (m[1].length===3?m[1].replace(/./g,c=>c+c):m[1]).toUpperCase();
    m=/^rgb\(\s*(\d{1,3}),\s*(\d{1,3}),\s*(\d{1,3})\s*\)$/i.exec(s||'');
    return m&&m.slice(1).every(n=>n<=255)?m.slice(1).map(n=>Number(n).toString(16).padStart(2,'0')).join('').toUpperCase():'';
  }
  function style(e,inherited={}){
    const g=tag(e),c=e.style||{},out={...inherited};
    if(g==='b'||g==='strong'||c.fontWeight==='bold'||Number(c.fontWeight)>=600)out.bold=true;
    if(g==='i'||g==='em'||c.fontStyle==='italic')out.italic=true;
    if(g==='u'||c.textDecoration?.includes('underline'))out.under=true;
    if(['s','del','strike'].includes(g)||c.textDecoration?.includes('line-through'))out.strike=true;
    if(['pre','code','kbd','samp'].includes(g))out.code=true;
    if(g==='sup'||g==='sub')out.vert=g;
    const color=hex(c.color);if(color)out.color=color;
    if(/^[\d.]+(px|pt)$/.test(c.fontSize||''))out.size=Math.min(144,Math.max(12,Math.round(parseFloat(c.fontSize)*(c.fontSize.endsWith('px')?1.5:2))));
    if(g==='a'){const href=web(attr(e,'href'));if(href)out.href=href;}
    return out;
  }
  function structure(doc,{title='',fallbackImage='[Image]',fallbackDiagram='[Diagram]'}={}){
    const byStyle=(paragraph,e,item={})=>{const a=e.style?.textAlign||attr(e,'align');
      return {...paragraph,align:['left','center','right','justify'].includes(a)?a:'',...item};};
    function inline(n,f,pre){
      if(n.nodeType===3){const text=pre?n.data:n.data.replace(/[\t\n\r\f ]+/g,' ');return text?[{text,...f}]:[];}
      if(n.nodeType!==1||n.matches(omit))return [];
      if(tag(n)==='br')return [{break:true}];
      if(tag(n)==='img')return [{image:attr(n,'src'),alt:attr(n,'alt')||fallbackImage,width:Number(attr(n,'width')),height:Number(attr(n,'height'))}];
      return [...n.childNodes].flatMap(ch=>inline(ch,style(n,f),pre));
    }
    const p=(e,runs,rest={})=>byStyle({type:'p',runs},e,rest);
    function contents(e,f={},ctx={}){
      let result=[],buffer=[];
      const flush=()=>{if(buffer.some(x=>x.break||x.image||x.text?.trim()))result.push(p(e,buffer,ctx));buffer=[];};
      for(const ch of e.childNodes){
        if(ch.nodeType===1&&ch.matches(blocks)&&!ch.matches(omit)){flush();result.push(...block(ch,f,ctx));}
        else buffer.push(...inline(ch,f,false));
      }
      flush();return result;
    }
    function block(e,parent={},ctx={}){
      const g=tag(e),f=style(e,parent);
      const runs=()=>[...e.childNodes].flatMap(ch=>inline(ch,f,g==='pre'));
      if(/^h[1-6]$/.test(g))return [p(e,runs(),{...ctx,level:Number(g[1])})];
      if(g==='pre')return [p(e,runs(),{...ctx,code:true})];
      if(['p','summary','dt','dd'].includes(g))return [p(e,runs(),ctx)];
      if(g==='hr')return [p(e,[],{...ctx,rule:true})];
      if(g==='blockquote')return contents(e,f,{...ctx,quote:true});
      if(g==='ol'||g==='ul'){
        let i=Number(attr(e,'start')||1)-1;
        return [...e.children].filter(li=>tag(li)==='li'&&!li.matches(omit)).flatMap(li=>{
          i=attr(li,'value')?Number(attr(li,'value')):i+1;
          const ll=Math.min(7,(ctx.depth??-1)+1);
          const pList=contents(li,style(li,f),{...ctx,depth:ll});
          if(!pList.length)return [p(li,[],{depth:ll,list:g,index:i})];
          if(pList[0].type==='p'&&!pList[0].list)Object.assign(pList[0],{list:g,index:i,depth:ll});
          else pList.unshift(p(li,[],{depth:ll,list:g,index:i}));
          return pList;
        });
      }
      if(g==='table'){
        const rows=Array.from(e.rows||[]).filter(row=>!row.matches(omit));
        const grids=rows.map(()=>[]);let cols=0;
        rows.forEach((row,y)=>Array.from(row.cells||[]).forEach(cell=>{
          let x=0;while(grids[y][x])x++;
          const span=Math.min(32,Math.max(1,cell.colSpan||1)), height=Math.min(rows.length-y,Math.max(1,cell.rowSpan||1));
          const entry={x,span,height,header:tag(cell)==='th',body:contents(cell,style(cell,f))};
          for(let j=0;j<height;j++)for(let k=0;k<span;k++)grids[y+j][x+k]=j?{...entry,continuation:true,body:[]}:entry;
          cols=Math.max(cols,x+span);
        }));
        return cols?[{type:g,cols,rows:grids.map(row=>{const c=[];for(let x=0;x<cols;){
          const entry=row[x]; if(entry&&entry.x===x){c.push(entry);x+=entry.span;}else{if(!entry)c.push({x,span:1,height:1,body:[]});x++;}}return c;})}]:[];
      }
      // Keep the rendered diagram and its editable source where present; annotations remain text.
      if(e.classList.contains('pc-diagram')&&!e.querySelector('img')&&!e.textContent.trim())return [p(e,[{text:fallbackDiagram}])];
      return contents(e,f,ctx);
    }
    const frame=doc.querySelector('.page > main')||doc.body;
    const header=doc.querySelector('.page > header.top');
    const after=doc.querySelector('.page > footer.notes');
    return [...(header?contents(header):title?[{type:'p',level:1,runs:[{text:title}]}]:[]),...contents(frame),...(after?contents(after):[])];
  }
  function relationships(list){return XML+'<Relationships xmlns="'+S+'/package/2006/relationships">'+list.map(({id,type,target,external})=>'<Relationship Id="'+xml(id)+'" Type="'+R+'/'+xml(type)+'" Target="'+xml(target)+'"'+(external?' TargetMode="External"':'')+'/>').join('')+'</Relationships>';}
  function dimensions(x,y){let w=x||480,h=y||300;const s=Math.min(1,560/w,660/h);return [Math.max(1,Math.round(w*s)),Math.max(1,Math.round(h*s))];}
  async function imageData(source,lookup,doc){
    let blob=lookup.get(source);
    if(!blob){
      const m=/^data:(image\/(?:png|jpeg|gif|webp|svg\+xml));base64,([A-Za-z\d+/=]+)$/i.exec(source);
      if(!m||m[2].length>24*1024*1024)return null;
      try{blob=new Blob([Uint8Array.from(atob(m[2]),x=>x.charCodeAt(0))],{type:m[1].toLowerCase()});}catch{return null;}
    }
    if(!blob||blob.size>18*1024*1024)return null;
    let bytes=new Uint8Array(await blob.arrayBuffer()),type;
    const starts=(...prefix)=>prefix.every((b,i)=>bytes[i]===b);
    if(starts(137,80,78,71,13,10,26,10)&&bytes.length>=24){
      const view=new DataView(bytes.buffer);return {bytes,type:'png',size:dimensions(view.getUint32(16),view.getUint32(20))};
    }
    if(starts(255,216,255)){
      // Read the JPEG frame size when available, before handing it to the document.
      for(let i=2;i+8<bytes.length&&bytes[i]===255;){
        const code=bytes[i+1],n=bytes[i+2]*256+bytes[i+3];if(n<2||i+2+n>bytes.length)break;
        if([192,193,194,195].includes(code))return {bytes,type:'jpeg',size:dimensions(bytes[i+7]*256+bytes[i+8],bytes[i+5]*256+bytes[i+6])};
        i+=2+n;
      }return {bytes,type:'jpeg',size:dimensions()};
    }
    if(!/^image\/(gif|webp|svg\+xml|png|jpeg)$/i.test(blob.type)||!root.Image||!URL.createObjectURL)return null;
    const url=URL.createObjectURL(blob);
    try{
      const img=new root.Image();const loaded=new Promise(resolve=>{img.onload=()=>resolve(true);img.onerror=()=>resolve(false);});
      let timer;img.src=url;const ok=await Promise.race([loaded,new Promise(resolve=>{timer=setTimeout(()=>resolve(false),2000);})]);clearTimeout(timer);
      if(!ok)return null;
      const [w,h]=dimensions(img.naturalWidth,img.naturalHeight),canvas=doc.createElement('canvas');
      const scale=2;canvas.width=w*scale;canvas.height=h*scale;canvas.getContext('2d').drawImage(img,0,0,w*scale,h*scale);
      bytes=Uint8Array.from(atob(canvas.toDataURL('image/png').split(',')[1]),x=>x.charCodeAt(0));
      type='png';return {bytes,type,size:[w,h]};
    }catch{return null;}finally{URL.revokeObjectURL(url);}
  }
  async function populate(items,assets,doc){
    const find=new Map(assets.map(a=>[a.path,a.blob]));
    const images=new Map();let total=0;
    async function visit(list){
      for(const item of list)if(item.type==='table'){
        for(const row of item.rows)for(const cell of row)await visit(cell.body);
      }else for(const run of item.runs)if(run.image){
        if(!images.has(run.image)){
          const picture=await imageData(run.image,find,doc).catch(()=>null);
          if(picture)total+=picture.bytes.length;
          images.set(run.image,total<=24*1024*1024?picture:null);
        }
        run.picture=images.get(run.image);
      }
    }await visit(items);
  }
  async function buildDocx(items,Zip){
    const zip=new Zip(),links=new Map(),rel=[{id:'rIdStyles',type:'styles',target:'styles.xml'},{id:'rIdNumbers',type:'numbering',target:'numbering.xml'}],pics=new Map(),nums=[];
    const add=(type,target,external=false)=>{const id='rId'+(rel.length+1);rel.push({id,type,target,external});return id;};
    let draw=0;
    const media=x=>{
      if(!pics.has(x)){const target='media/image'+(pics.size+1)+'.'+x.type;zip.file('word/'+target,x.bytes);pics.set(x,add('image',target));}
      return pics.get(x);
    };
    function run(x){
      if(x.break)return '<w:r><w:br/></w:r>';
      if(x.picture){
        const r=media(x.picture),[cx,cy]=x.picture.size.map(n=>n*9525),id=++draw;
        return '<w:r><w:drawing><wp:inline><wp:extent cx="'+cx+'" cy="'+cy+'"/><wp:docPr id="'+id+'" name="Picture '+id+'" descr="'+xml(x.alt)+'"/><a:graphic><a:graphicData uri="'+PIC+'"><pic:pic><pic:nvPicPr><pic:cNvPr id="0" name="Picture '+id+'"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="'+r+'"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="'+cx+'" cy="'+cy+'"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>';
      }
      const v=x.text??(x.image?'['+x.alt+']':'');
      const a=(x.code?'<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/>':'')+(x.bold?'<w:b/>':'')+(x.italic?'<w:i/>':'')+(x.strike?'<w:strike/>':'')+(x.color||x.href?'<w:color w:val="'+(x.color||'0563C1')+'"/>':'')+(x.size?'<w:sz w:val="'+x.size+'"/>':'')+(x.under||x.href?'<w:u w:val="single"/>':'')+(x.vert?'<w:vertAlign w:val="'+(x.vert==='sup'?'superscript':'subscript')+'"/>':'');
      const s='<w:r>'+(a?'<w:rPr>'+a+'</w:rPr>':'')+v.split(/\r?\n/).map(y=>'<w:t xml:space="preserve">'+xml(y)+'</w:t>').join('<w:br/>')+'</w:r>';
      if(!x.href)return s;
      if(!links.has(x.href))links.set(x.href,add('hyperlink',x.href,true));
      return '<w:hyperlink r:id="'+links.get(x.href)+'">'+s+'</w:hyperlink>';
    }
    function p(x){
      let a=x.level?'<w:pStyle w:val="Heading'+x.level+'"/>':'';
      if(x.list){const id=nums.push(x);a+='<w:numPr><w:ilvl w:val="'+x.depth+'"/><w:numId w:val="'+id+'"/></w:numPr>';}
      if(x.rule)a+='<w:pBdr><w:bottom w:val="single" w:sz="4" w:color="BAC1C8"/></w:pBdr>';
      if(x.quote||x.depth&&!x.list)a+='<w:ind w:left="'+(x.quote?360:x.depth*300)+'"/>';
      if(x.align)a+='<w:jc w:val="'+(x.align==='justify'?'both':x.align)+'"/>';
      return '<w:p>'+(a?'<w:pPr>'+a+'</w:pPr>':'')+x.runs.map(run).join('')+'</w:p>';
    }
    function block(x){
      if(x.type==='p')return p(x);
      const w=Math.floor(9000/x.cols);
      return '<w:tbl><w:tblPr><w:tblW w:w="9000" w:type="dxa"/><w:tblBorders>'+['top','left','bottom','right','insideH','insideV'].map(k=>'<w:'+k+' w:val="single" w:sz="4" w:color="C2CAD4"/>').join('')+'</w:tblBorders></w:tblPr><w:tblGrid>'+Array.from({length:x.cols},()=>'<w:gridCol w:w="'+w+'"/>').join('')+'</w:tblGrid>'+x.rows.map(row=>'<w:tr>'+row.map(c=>'<w:tc><w:tcPr><w:tcW w:w="'+w*c.span+'" w:type="dxa"/>'+(c.span>1?'<w:gridSpan w:val="'+c.span+'"/>':'')+(c.height>1?'<w:vMerge w:val="'+(c.continuation?'continue':'restart')+'"/>':'')+(c.header?'<w:shd w:fill="EDF1F5"/>':'')+'</w:tcPr>'+c.body.map(block).join('')+(!c.body.length||c.body.at(-1).type==='table'?'<w:p/>':'')+'</w:tc>').join('')+'</w:tr>').join('')+'</w:tbl>';
    }
    const body=items.map(block).join('');
    zip.file('[Content_Types].xml',XML+'<Types xmlns="'+S+'/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/>'+[['document','document.main'],['styles','styles'],['numbering','numbering']].map(([f,t])=>'<Override PartName="/word/'+f+'.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.'+t+'+xml"/>').join('')+'</Types>');
    zip.file('_rels/.rels',relationships([{id:'rId1',type:'officeDocument',target:'word/document.xml'}]));
    zip.file('word/_rels/document.xml.rels',relationships(rel));
    zip.file('word/document.xml',XML+'<w:document xmlns:w="'+W+'" xmlns:r="'+R+'" xmlns:wp="'+S+'/drawingml/2006/wordprocessingDrawing" xmlns:a="'+D+'" xmlns:pic="'+PIC+'"><w:body>'+body+'<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1300" w:right="1453" w:bottom="1300" w:left="1453" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>');
    zip.file('word/styles.xml',XML+'<w:styles xmlns:w="'+W+'"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Microsoft YaHei"/><w:sz w:val="22"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>'+[1,2,3,4,5,6].map(n=>'<w:style w:type="paragraph" w:styleId="Heading'+n+'"><w:name w:val="heading '+n+'"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:outlineLvl w:val="'+(n-1)+'"/></w:pPr><w:rPr><w:b/><w:sz w:val="'+(36-Math.min(4,n-1)*3)+'"/></w:rPr></w:style>').join('')+'</w:styles>');
    const numbering=[0,1].map(kind=>'<w:abstractNum w:abstractNumId="'+kind+'"><w:multiLevelType w:val="multilevel"/>'+Array.from({length:8},(_,n)=>'<w:lvl w:ilvl="'+n+'"><w:start w:val="1"/><w:numFmt w:val="'+(kind?'decimal':'bullet')+'"/><w:lvlText w:val="'+(kind?'%'+(n+1)+'.':'•')+'"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="'+(300*(n+1))+'" w:hanging="240"/></w:pPr></w:lvl>').join('')+'</w:abstractNum>').join('');
    zip.file('word/numbering.xml',XML+'<w:numbering xmlns:w="'+W+'">'+numbering+nums.map((n,i)=>'<w:num w:numId="'+(i+1)+'"><w:abstractNumId w:val="'+(n.list==='ol'?1:0)+'"/><w:lvlOverride w:ilvl="'+n.depth+'"><w:startOverride w:val="'+(Number.isInteger(n.index)&&n.index>=0?n.index:1)+'"/></w:lvlOverride></w:num>').join('')+'</w:numbering>');
    return zip.generateAsync({type:'uint8array',compression:'DEFLATE'});
  }
  const rtfEscape=s=>clean(s).split('').map(c=>{const i=c.charCodeAt(0);return /[\\{}]/.test(c)?'\\'+c:c==='\n'?'\\line ':c==='\t'?'\\tab ':c==='\r'?'':i<128?c:'\\u'+(i>32767?i-65536:i)+'?';}).join('');
  function buildRtf(items){
    const colors=new Map(), byteHex=Array.from({length:256},(_,v)=>v.toString(16).padStart(2,'0'));
    const col=x=>{if(!colors.has(x))colors.set(x,colors.size+1);return colors.get(x);};
    function run(x){
      if(x.break)return '\\line ';
      if(x.picture){
        const [w,h]=x.picture.size;
        const bytes=[];for(let i=0;i<x.picture.bytes.length;i+=4096){
          let line='';for(const b of x.picture.bytes.subarray(i,i+4096))line+=byteHex[b];bytes.push(line);
        }
        return '{\\pict\\'+(x.picture.type==='jpeg'?'jpegblip':'pngblip')+'\\picwgoal'+w*15+'\\pichgoal'+h*15+'\n'+bytes.join('\n')+'}';
      }
      const v=rtfEscape(x.text??(x.image?'['+x.alt+']':''));
      const f=[x.bold&&'\\b',x.italic&&'\\i',x.under&&'\\ul',x.strike&&'\\strike',x.code&&'\\f2',x.vert&&(x.vert==='sup'?'\\super':'\\sub'),x.size&&'\\fs'+x.size,x.color&&'\\cf'+col(x.color)].filter(Boolean).join('');
      const inline=f?'{'+f+' '+v+'}':v;
      return x.href?'{\\field{\\*\\fldinst HYPERLINK "'+rtfEscape(x.href.replace(/"/g,'%22'))+'"}{\\fldrslt{\\ul '+inline+'}}}':inline;
    }
    function p(x,cell=false){
      return '\\pard\\plain\\f0\\fs22'+(cell?'\\intbl':'')+({center:'\\qc',right:'\\qr',justify:'\\qj'}[x.align]||'')+
        (x.level?'\\sb180\\sa100\\b\\fs'+(36-Math.min(4,x.level-1)*3):'\\sa100')+
        (x.quote||x.list?'\\li'+(x.quote?360:(x.depth+1)*300):'')+
        (x.rule?'\\brdrb\\brdrs\\brdrw10':'')+' '+
        (x.list?(x.list==='ol'?x.index+'.':'\\u8226?')+'\\tab ':'')+x.runs.map(run).join('');
    }
    function block(x,inCell=false){
      if(x.type==='p')return p(x,inCell)+'\\par\n';
      // RTF readers differ on nested tables. Keep their contents and cell boundaries as text inside the outer table.
      if(inCell)return x.rows.map(row=>row.map(c=>c.body.map(b=>b.type==='p'?b.runs.map(run).join(''):block(b,true)).join(' ')).join(' | ')).join('\\line ');
      const width=Math.floor(9000/x.cols);
      return x.rows.map(row=>'\\trowd\\trgaph80'+row.map(c=>'\\clbrdrt\\brdrs\\clbrdrl\\brdrs\\clbrdrb\\brdrs\\clbrdrr\\brdrs'+(c.height>1?(c.continuation?'\\clvmrg':'\\clvmgf'):'')+'\\cellx'+((c.x+c.span)*width)).join('')+'\n'+row.map(c=>(c.body.length?c.body.map(b=>block(b,true)).join('').replace(/\\par\n$/,''):'\\pard\\intbl ')+'\\cell ').join('')+'\\row\n').join('');
    }
    const body=items.map(x=>block(x)).join('');
    const palette=[...colors.keys()].map(h=>'\\red'+parseInt(h.slice(0,2),16)+'\\green'+parseInt(h.slice(2,4),16)+'\\blue'+parseInt(h.slice(4),16)+';').join('');
    return '{\\rtf1\\ansi\\deff0\\uc1{\\fonttbl{\\f0 Calibri;}{\\f1 Microsoft YaHei;}{\\f2 Consolas;}}{\\colortbl;'+palette+'}\\paperw11906\\paperh16838\\margl1453\\margr1453\\margt1300\\margb1300\\f0\\fs22\n'+body+'}';
  }
  async function build(kind,{html,assets=[],document:doc=root.document,title,fallbackImage,fallbackDiagram,Zip=root.JSZip}){
    if(kind!=='docx'&&kind!=='rtf')throw new TypeError('Unsupported editable document format');
    // Template contents stay disconnected; no stylesheet, iframe or page script is executed.
    const t=doc.createElement('template');t.innerHTML=html;
    const facade={querySelector:q=>t.content.querySelector(q),body:t.content};
    const items=structure(facade,{title,fallbackImage,fallbackDiagram});
    await populate(items,assets,doc);
    return kind==='docx'?new Blob([await buildDocx(items,Zip)],{type:DOCX}):new Blob([buildRtf(items)],{type:'application/rtf'});
  }
  const api={build,structure};
  root.PageCraftOffice=api;
  if(typeof module==='object'&&module.exports)module.exports=api;
})(globalThis);

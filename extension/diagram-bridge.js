(function(root) {
  'use strict';
  // Only the diagram source and selected appearance cross this sandbox boundary.
  // A returned SVG is used as an image, never inserted as live markup.
  const cache = new Map(),waiting=[];
  let rendering=0;
  function next(){
    while(rendering<3&&waiting.length){
      const {source,theme,rendererUrl,resolve}=waiting.shift();rendering++;
      one(source,theme,rendererUrl).then(resolve,()=>resolve(null)).finally(()=>{rendering--;next();});
    }
  }
  function schedule(source,theme,rendererUrl){
    return new Promise(resolve=>{waiting.push({source,theme,rendererUrl,resolve});next();});
  }
  function one(source, theme, rendererUrl, vector=false) {
    const doc = root.document;
    if (!doc?.body || !rendererUrl || source.length > 30000) return Promise.resolve(null);
    return new Promise(resolve => {
      const frame = doc.createElement('iframe');
      frame.style.cssText = 'position:fixed;left:-20000px;top:0;width:1100px;height:900px;visibility:hidden;pointer-events:none';
      frame.setAttribute('aria-hidden', 'true');
      frame.setAttribute('sandbox', 'allow-scripts');
      const timeout = setTimeout(() => finish(null), 6000);
      function finish(value) {
        clearTimeout(timeout);
        root.removeEventListener('message', receive);
        frame.remove();
        resolve(value);
      }
      function receive(event) {
        if (event.source !== frame.contentWindow || event.data?.type !== 'pagecraft-diagram-result') return;
        const svg = vector?event.data.vector:event.data.svg;
        const image=typeof svg==='string'&&svg.length<=800000&&/^<svg[\s>]/.test(svg)?'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg):null;
        finish(vector?{image,topology:cleanTopology(event.data.topology)}:image);
      }
      root.addEventListener('message', receive);
      frame.addEventListener('load', () => frame.contentWindow?.postMessage({type:'pagecraft-diagram-render', source, theme, vector}, '*'), {once:true});
      frame.src = rendererUrl;
      doc.body.append(frame);
    });
  }
  function render(source, theme, rendererUrl=root.chrome?.runtime?.getURL?.('diagram-render.html')) {
    if (typeof source !== 'string' || !source.trim() || source.length > 30000) return Promise.resolve(null);
    const key = JSON.stringify([theme, source]);
    if (!cache.has(key)) {
      const entry = schedule(source, theme, rendererUrl).then(result => {
        if (!result && cache.get(key) === entry) cache.delete(key);
        return result;
      });
      cache.set(key, entry);
      if (cache.size > 64) cache.delete(cache.keys().next().value);
    }
    return cache.get(key);
  }
  async function renderAll(sources, theme, rendererUrl) {
    const entries=await Promise.all(sources.map(async data=>{
      const entry=typeof data==='string'?{key:data,source:data}:data;
      return [entry.key,await presentationImage(entry,theme,rendererUrl)];
    }));
    return Object.fromEntries(entries.filter(([,url])=>url));
  }
  const svgNS='http://www.w3.org/2000/svg',htmlNS='http://www.w3.org/1999/xhtml';
  const vectorTags=new Set('a svg g path rect circle ellipse line polyline polygon text tspan textPath defs marker linearGradient radialGradient stop clipPath mask pattern use title desc foreignObject symbol filter feDropShadow feGaussianBlur feOffset feBlend feComposite feMerge feMergeNode feFlood feColorMatrix'.split(' '));
  const labelTags=new Set('a div span p b strong em i br small sub sup'.split(' '));
  const attrs=new Set('id class x y x1 y1 x2 y2 dx dy d cx cy r rx ry width height points transform viewBox preserveAspectRatio pathLength rotate textLength lengthAdjust markerWidth markerHeight refX refY orient markerUnits gradientUnits gradientTransform offset fx fy fr spreadMethod clipPathUnits maskUnits maskContentUnits patternUnits patternContentUnits patternTransform startOffset data-id data-points data-pc-origin filterUnits primitiveUnits stdDeviation flood-color flood-opacity in in2 result mode operator type values k1 k2 k3 k4'.split(' '));
  const styles='display visibility opacity fill fill-opacity fill-rule stroke stroke-width stroke-opacity stroke-linecap stroke-linejoin stroke-miterlimit stroke-dasharray stroke-dashoffset text-anchor dominant-baseline alignment-baseline color font-family font-size font-weight font-style text-decoration white-space overflow-wrap line-height letter-spacing word-spacing paint-order vector-effect stop-color stop-opacity clip-path mask marker-start marker-mid marker-end filter flood-color flood-opacity'.split(' ');
  const labelStyles='background-color border-radius padding-top padding-right padding-bottom padding-left text-align vertical-align align-items justify-content flex-direction flex-wrap gap'.split(' ');
  const normalizeSource=source=>typeof source==='string'?source.replace(/\r\n?/g,'\n').trim():'';
  function unknownVisual(svg){
    return [...svg.querySelectorAll('*')].some(n=>n.localName!=='style'&&
      (n.namespaceURI===svgNS?!vectorTags.has(n.localName):n.namespaceURI!==htmlNS||!labelTags.has(n.localName)));
  }
  function copyVector(svg, strict=false) {
    const doc=svg.ownerDocument,win=doc.defaultView,view=(svg.getAttribute('viewBox')||'').trim().split(/[ ,]+/).map(Number);
    if(view.length!==4||!view.every(Number.isFinite)||view[2]<=0||view[3]<=0||view[2]>12000||view[3]>12000||svg.querySelectorAll('*').length>2200)return null;
    const stylesRef=new Set(['fill','stroke','clip-path','mask','filter','marker-start','marker-mid','marker-end']);
    const ref=value=>{
      const m=/^url\(["']?([^"')]+)["']?\)$/.exec(value);
      if(!m)return null;
      const n=m[1].indexOf('#');
      if(n<0||(n>0&&m[1].slice(0,n)!==doc.URL.split('#')[0])||!/^#[\w:.-]+$/.test(m[1].slice(n)))return null;
      return 'url('+m[1].slice(n)+')';
    };
    const copy=(node,label=false)=>{
      if(node.nodeType===3)return doc.createTextNode(node.nodeValue);
      if(node.nodeType!==1)return null;
      if(label?(node.namespaceURI!==htmlNS||!labelTags.has(node.localName)):(node.namespaceURI!==svgNS||!vectorTags.has(node.localName)))return null;
      const out=doc.createElementNS(label?htmlNS:svgNS,node.localName==='a'?(label?'span':'g'):node.localName);
      if(!label)for(const a of node.attributes) {
        if(a.name!=='data-pc-origin'&&attrs.has(a.name)&&a.value.length<16000)out.setAttribute(a.name,a.value);
        else if(['use','textPath'].includes(node.localName)&&(a.localName==='href')&&/^#[\w:.-]+$/.test(a.value))out.setAttribute('href',a.value);
      }
      const css=win.getComputedStyle(node);
      if(label||!['svg','defs','marker','clipPath','mask','pattern','symbol','linearGradient','radialGradient','title','desc','foreignObject'].includes(node.localName)||node===svg){
        for(const property of label?[...styles,...labelStyles]:styles){
          const value=css.getPropertyValue(property).trim();
          if(!value||value.length>250||/[;{}<>\\]/.test(value))continue;
          if(/url\s*\(/i.test(value)){const link=stylesRef.has(property)&&ref(value);if(link)out.style.setProperty(property,link);}
          else out.style.setProperty(property,value);
        }
      }
      for(const child of node.childNodes){const c=copy(child,label||node.localName==='foreignObject');if(c)out.append(c);}
      return out;
    };
    if(strict&&unknownVisual(svg))return null;
    const out=copy(svg);
    out.setAttribute('width',String(Math.ceil(view[2])));
    out.setAttribute('height',String(Math.ceil(view[3])));
    const xml=new win.XMLSerializer().serializeToString(out);
    return xml.length<=320000?'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(xml):null;
  }
  // Reuse only rendered vectors that explicitly identify an exact Mermaid source or
  // share a bounded, unambiguous component with that code. Never use message order to guess.
  function themeOf(doc){
    const mode=doc.documentElement;
    if(mode.dataset.theme==='dark'||mode.classList.contains('dark'))return 'dark';
    if(mode.dataset.theme==='light'||mode.classList.contains('light'))return 'light';
    const browser=doc.defaultView,scheme=browser.getComputedStyle(mode).colorScheme;
    return scheme==='dark'||(scheme!=='light'&&browser.matchMedia?.('(prefers-color-scheme: dark)').matches)?'dark':'light';
  }
  function captureNative(doc,items) {
    const messages=new Map(items.filter(m=>m.role!=='user').map(m=>[m.id,m])), snapshots=new Map();
    if(!messages.size)return snapshots;
    const R=root.ChatExportDilRender, G=root.PageCraftGraph, selector='svg[aria-roledescription][viewBox],svg[data-mermaid-source][viewBox],svg[id^="mermaid"][viewBox]';
    const theme=themeOf(doc);
    let bytes=0;
    for(const turn of doc.querySelectorAll('[data-message-id]')){
      const item=messages.get(turn.getAttribute('data-message-id'));if(!item||snapshots.has(item.id)||bytes>=1800000)continue;
      const known=new Map();
      const add=source=>{const key=normalizeSource(source);if(key)known.set(key,(known.get(key)||0)+1);};
      (function scan(n){
        if(Array.isArray(n)){n.forEach(scan);return;}
        if(!n||typeof n!=='object')return;
        if(n.type==='code-block')add(R.mermaidSource(n.props?.value,n.props?.language??n.props?.lang));
        scan(n.children);
      })((item.segments||[]).filter(s=>s.kind==='card').map(s=>s.tree));
      const md=String(item.md||'');
      if(root.marked?.lexer&&root.marked?.walkTokens&&md.length<=1000000){
        try{root.marked.walkTokens(root.marked.lexer(md),token=>{if(token.type==='code'){const source=R.mermaidSource(token.text,token.lang);if(source)add(source);}});}catch{/* Source-based rendering still works. */}
      }
      if(!known.size)continue;
      const candidates=new Map();
      for(const svg of turn.querySelectorAll(selector)){
        if(svg.closest('[data-message-id]')!==turn||!svg.getClientRects().length)continue;
        let key='',wrapper=svg;
        for(let depth=0;wrapper&&wrapper!==turn&&depth<5;depth++,wrapper=wrapper.parentElement){
          const explicit=wrapper.getAttribute('data-mermaid-source');
          if(explicit){key=normalizeSource(explicit);break;}
          if(wrapper!==svg&&wrapper.querySelectorAll(selector).length!==1)break;
          const codes=wrapper.querySelectorAll('pre code');
          if(codes.length===1){const c=codes[0],source=normalizeSource(R.mermaidSource(c.textContent,c.classList.contains('language-mermaid')?'mermaid':'')||G?.sourceOf(c.textContent));if(source){key=source;break;}}
          if(codes.length>1)break;
        }
        if(key&&known.get(key)===1)candidates.set(key,candidates.has(key)?null:svg);
      }
      const sources=[];
      for(const [key,svg] of candidates){
        if(!svg||sources.length>=12||bytes>=1800000)continue;
        try{const image=copyVector(svg);if(image&&bytes+image.length<=1800000){sources.push([key,image,!unknownVisual(svg)]);bytes+=image.length;}}catch{/* Fall back to the original source. */}
      }
      if(sources.length)snapshots.set(item.id,{theme,sources});
    }
    return snapshots;
  }
  function originalImage(snapshot,source,theme){
    if(snapshot?.theme!==(theme==='dark'?'dark':'light')||!Array.isArray(snapshot.sources))return null;
    const key=normalizeSource(source);
    const image=key&&snapshot.sources.find(e=>Array.isArray(e)&&e[0]===key)?.[1];
    return typeof image==='string'&&image.length<1500000&&image.startsWith('data:image/svg+xml;charset=utf-8,')?image:null;
  }
  // This handle is used only in the private HTML/print transport, never in a saved .md.
  // Random export prefixes keep user-written fences from impersonating editor blocks.
  function markFence(raw,key) {
    const text=String(raw||''), source=root.PageCraftGraph?.sourceOf(text);
    if(source!=null&&root.marked?.lexer){
      try{const parts=root.marked.lexer(text).filter(t=>t.type!=='space');if(parts.length!==1||parts[0].type!=='code')return text;}catch{return text;}
    }
    if(source==null||!/^pc-[a-z0-9-]{8,100}$/i.test(key))return text;
    return text.replace(/^( *(?:`{3,}|~{3,}))[^\n\r]*/,(_,head)=>head+'mermaid '+key);
  }
  async function presentationImage({source,model,native,vector},theme,rendererUrl) {
    const M=root.PageCraftGraph;
    return vectorImage(vector,source)||M?.image(M.clean(model),theme)||originalImage(native,source,theme)
      || await render(source,theme,rendererUrl).catch(()=>null) || M?.image(M.parse(source||''),theme);
  }
  const vectorPrefix='data:image/svg+xml;charset=utf-8,';
  function vectorImage(vector,source){
    return vector?.source===normalizeSource(source)&&typeof vector.image==='string'&&vector.image.startsWith(vectorPrefix)&&vector.image.length<=1500000?vector.image:null;
  }
  // Live editing accepts only the converter's static subset. Unknown or active
  // markup stays a read-only image. Never mount a renderer response as raw HTML.
  function editableSvg(url,doc){
    if(typeof url!=='string'||!url.startsWith(vectorPrefix)||url.length>1500000)return null;
    try{
      const xml=new doc.defaultView.DOMParser().parseFromString(decodeURIComponent(url.slice(vectorPrefix.length)),'image/svg+xml');
      const svg=xml.documentElement;
      if(svg.namespaceURI!==svgNS||svg.localName!=='svg'||xml.doctype)return null;
      const refs=new Map(),prefix='pcv-'+doc.defaultView.crypto.randomUUID()+'-';
      const allowedStyle=new Set([...styles,...labelStyles,'background-color','marker','white-space-collapse','text-wrap-mode','text-wrap-style']);
      const simple=/^#[\w:.-]+$/, localUrl=/^url\(\s*["']?(#[\w:.-]+)["']?\s*\)$/;
      const elements=[svg,...svg.querySelectorAll('*')];
      if(elements.length>2201)return null;
      for(const n of elements){
        if(!(n.namespaceURI===svgNS&&vectorTags.has(n.localName)&&n.localName!=='a'||n.namespaceURI===htmlNS&&labelTags.has(n.localName)&&n.localName!=='a'&&n.closest('foreignObject')))return null;
        if(n.hasAttribute('id')){
          const old=n.id;
          if(!/^[\w:.-]+$/.test(old)||refs.has(old))return null;
          refs.set(old,prefix+refs.size);
        }
      }
      for(const n of elements){
        for(const a of [...n.attributes]){
          if(a.namespaceURI==='http://www.w3.org/2000/xmlns/')continue;
          if(a.name==='style'){
            for(const decl of a.value.split(';').filter(s=>s.trim())){
              const colon=decl.indexOf(':'), prop=decl.slice(0,colon).trim(), value=decl.slice(colon+1).trim();
              if(!allowedStyle.has(prop)||/[;{}<>\\]/.test(value))return null;
              if(/url\s*\(/i.test(value)){
                const target=localUrl.exec(value)?.[1]?.slice(1);
                if(!target||!refs.has(target))return null;
                n.style.setProperty(prop,'url(#'+refs.get(target)+')');
              }
            }
          }else if(a.name==='href'&&['use','textPath'].includes(n.localName)){
            if(!simple.test(a.value)||!refs.has(a.value.slice(1)))return null;
            n.setAttribute('href','#'+refs.get(a.value.slice(1)));
          }else if(!attrs.has(a.name)||a.value.length>16000)return null;
        }
        if(n.hasAttribute('id')){
          const old=n.id;n.id=refs.get(old);
          if(n.matches('g.node')&&!n.hasAttribute('data-pc-origin'))n.setAttribute('data-pc-origin',old);
        }
      }
      return doc.importNode(svg,true);
    }catch{return null;}
  }
  function svgImage(svg){
    const xml=new svg.ownerDocument.defaultView.XMLSerializer().serializeToString(svg);
    const image=vectorPrefix+encodeURIComponent(xml);
    return image.length<=1500000?image:null;
  }
  async function vectorFor(source,theme,native,rendererUrl=root.chrome?.runtime?.getURL?.('diagram-render.html')){
    const captured=originalImage(native,source,theme);
    const record=native?.sources?.find(e=>e[0]===normalizeSource(source));
    if(captured&&record?.[2]!==true)return null;
    if(!source||source.length>30000)return null;
    const result=await one(source,theme,rendererUrl,true);
    return {image:captured||result?.image,derived:!captured,topology:result?.topology||null};
  }
  function cleanTopology(data){
    const token=v=>typeof v==='string'&&/^[\w:.-]{1,140}$/.test(v);
    if(!Array.isArray(data?.nodes)||data.nodes.length>100||!Array.isArray(data?.edges)||data.edges.length>250)return null;
    if(!data.nodes.every(v=>Array.isArray(v)&&v.length===2&&token(v[0])&&typeof v[1]==='string'&&v[1].length<=800))return null;
    if(!data.edges.every(e=>Array.isArray(e)&&e.length===3&&e.every(token)))return null;
    if(new Set(data.nodes.map(v=>v[0])).size!==data.nodes.length||new Set(data.edges.map(e=>e[0])).size!==data.edges.length)return null;
    return data;
  }
  function connectedNodes(svg,value){
    const out=new Map(),topology=cleanTopology(value);if(!topology)return out;
    const nodeEls=[...svg.querySelectorAll('g.node[data-pc-origin]')],edgeEls=[...svg.querySelectorAll('path.flowchart-link[data-id]')];
    if(nodeEls.length!==topology.nodes.length||edgeEls.length!==topology.edges.length)return out;
    const found=new Map(), edges=new Map();
    const text=s=>s.replace(/<br\s*\/?\s*>/gi,'').replace(/\s+/g,'');
    for(const [key,label] of topology.nodes){
      const candidates=nodeEls.filter(el=>{
        const old=el.getAttribute('data-pc-origin'),i=old.lastIndexOf('flowchart-'+key+'-');
        return i>=0&&/^\d+$/.test(old.slice(i+11+key.length))&&text(el.querySelector('.label')?.textContent||'')===text(label);
      });
      if(candidates.length!==1||[...found.values()].includes(candidates[0]))return new Map();
      found.set(key,candidates[0]);out.set(candidates[0],[]);
    }
    for(const path of edgeEls){const id=path.getAttribute('data-id');if(edges.has(id))return new Map();edges.set(id,path);}
    for(const [id,start,end] of topology.edges){
      const path=edges.get(id),from=out.get(found.get(start)),to=out.get(found.get(end));
      if(!path||!from||!to||!pathSegments(path.getAttribute('d')))return new Map();
      if(from===to)from.push({path,start:true,end:true});
      else{from.push({path,start:true,end:false});to.push({path,start:false,end:true});}
    }
    return out;
  }
  // Keep untouched paths byte for byte. On affected paths change only the
  // endpoint and its tangent, limited to the renderer's explicit commands.
  function pathSegments(d){
    const src=String(d||''), tokens=src.match(/[MLCQ]|-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/gi)||[];
    if(tokens[0]!=='M'||tokens.length>1800||tokens.join('')!==src.replace(/[\s,]/g,''))return null;
    const list=[],sizes={M:2,L:2,C:6,Q:4};
    for(let i=0;i<tokens.length;){
      const c=tokens[i++],size=sizes[c],n=tokens.slice(i,i+size).map(Number);
      if(!size||n.length!==size||n.some(x=>!Number.isFinite(x))||(c==='M'&&list.length))return null;
      list.push({c,n});i+=size;
    }
    return list.length>1?list:null;
  }
  function movePathEnd(value,start,end,dx,dy){
    const list=pathSegments(value);if(!list)return null;
    function move(seg,i){seg.n[i]+=dx;seg.n[i+1]+=dy;}
    if(start){move(list[0],0);if(list[1].c==='C')move(list[1],0);}
    if(end){const last=list.at(-1);move(last,last.n.length-2);if(last.c==='C')move(last,2);}
    return list.map(({c,n})=>c+n.map(x=>String(Math.round(x*1e5)/1e5)).join(',')).join('');
  }
  // Hydrate a supported editable model from Mermaid's own node centers and route points.
  // Unsupported SVG, transforms or mismatches still render natively; never guess edit targets.
  async function hydrate(source,theme,graph,native){
    const M=root.PageCraftGraph,g=M?.clean(graph);
    if(!g||!root.DOMParser)return null;
    const url=originalImage(native,source,theme)||await render(source,theme);
    if(!url)return null;
    try{
      const svg=new DOMParser().parseFromString(decodeURIComponent(url.slice(url.indexOf(',')+1)),'image/svg+xml');
      const svgNodes=[...svg.querySelectorAll('g.node')],svgEdges=[...svg.querySelectorAll('path.flowchart-link[data-id][data-points]')];
      if(svgNodes.length!==g.nodes.length||svgEdges.length!==g.edges.length)return null;
      const byId=new Map(g.nodes.map(v=>[v.id,v]));
      for(const v of g.nodes){
        const el=svgNodes.find(el=>{const id=el.getAttribute('id')||'',marker='-flowchart-'+v.id+'-';return id.includes(marker)&&/^\d+$/.test(id.slice(id.lastIndexOf(marker)+marker.length));});
        const match=/^translate\(\s*(-?[\d.]+)[, ]+(-?[\d.]+)\s*\)$/.exec(el?.getAttribute('transform')||'');
        const body=el?.querySelector(':scope > .label-container');
        if(!match||!body)return null;
        let w=0,h=0;
        if(body.localName==='rect'){w=Number(body.getAttribute('width'));h=Number(body.getAttribute('height'));}
        else if(body.localName==='circle'){w=h=2*Number(body.getAttribute('r'));}
        else if(body.localName==='ellipse'){w=2*Number(body.getAttribute('rx'));h=2*Number(body.getAttribute('ry'));}
        else if(body.localName==='polygon'){
          const points=(body.getAttribute('points')||'').trim().split(/[,\s]+/).map(Number),x=points.filter((_,i)=>i%2===0),y=points.filter((_,i)=>i%2===1);
          w=Math.max(...x)-Math.min(...x);h=Math.max(...y)-Math.min(...y);
        }
        if(!(w>=55&&w<=420&&h>=32&&h<=420))return null;
        Object.assign(v,{w,h,x:Number(match[1])-w/2,y:Number(match[2])-h/2});
      }
      const used=new Set();
      function terminal(node,pt){
        const distances=[['top',Math.abs(node.y-pt.y)],['right',Math.abs(node.x+node.w-pt.x)],['bottom',Math.abs(node.y+node.h-pt.y)],['left',Math.abs(node.x-pt.x)]];
        const [side]=distances.sort((a,b)=>a[1]-b[1])[0];
        return [side,side==='top'||side==='bottom'?(pt.x-node.x)/node.w:(pt.y-node.y)/node.h];
      }
      for(const edge of g.edges){
        const prefix='L_'+edge.source+'_'+edge.target+'_';
        const el=svgEdges.find(el=>{const id=el.getAttribute('data-id');return !used.has(el)&&id.startsWith(prefix)&&/^\d+$/.test(id.slice(prefix.length));});
        if(!el)return null;used.add(el);
        const points=JSON.parse(atob(el.getAttribute('data-points')));
        if(!Array.isArray(points)||points.length<2||points.length>26||points.some(p=>!Number.isFinite(p?.x)||!Number.isFinite(p?.y)))return null;
        [edge.from,edge.fromAt]=terminal(byId.get(edge.source),points[0]);
        [edge.to,edge.toAt]=terminal(byId.get(edge.target),points.at(-1));
        edge.vertices=points.slice(1,-1);
      }
      return M.clean(g);
    }catch{return null;}
  }
  root.PageCraftDiagram = {render,renderAll,hydrate,captureNative,originalImage,presentationImage,markFence,vectorFor,vectorImage,editableSvg,svgImage,copyVector,normalizeSource,connectedNodes,movePathEnd,themeOf};
})(globalThis);

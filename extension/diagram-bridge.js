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
  function one(source, theme, rendererUrl) {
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
        const svg = event.data.svg;
        finish(typeof svg === 'string' && svg.length <= 800000 && /^<svg[\s>]/.test(svg)
          ? 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg) : null);
      }
      root.addEventListener('message', receive);
      frame.addEventListener('load', () => frame.contentWindow?.postMessage({type:'pagecraft-diagram-render', source, theme}, '*'), {once:true});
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
  const vectorTags=new Set('a svg g path rect circle ellipse line polyline polygon text tspan textPath defs marker linearGradient radialGradient stop clipPath mask pattern use title desc foreignObject symbol'.split(' '));
  const labelTags=new Set('a div span p b strong em i br small sub sup'.split(' '));
  const attrs=new Set('id class x y x1 y1 x2 y2 dx dy d cx cy r rx ry width height points transform viewBox preserveAspectRatio pathLength rotate textLength lengthAdjust markerWidth markerHeight refX refY orient markerUnits gradientUnits gradientTransform offset fx fy fr spreadMethod clipPathUnits maskUnits maskContentUnits patternUnits patternContentUnits patternTransform startOffset data-id data-points'.split(' '));
  const styles='display visibility opacity fill fill-opacity fill-rule stroke stroke-width stroke-opacity stroke-linecap stroke-linejoin stroke-miterlimit stroke-dasharray stroke-dashoffset text-anchor dominant-baseline alignment-baseline color font-family font-size font-weight font-style text-decoration white-space overflow-wrap line-height letter-spacing word-spacing paint-order vector-effect stop-color stop-opacity clip-path mask marker-start marker-mid marker-end'.split(' ');
  const labelStyles='background-color border-radius padding-top padding-right padding-bottom padding-left text-align vertical-align align-items justify-content flex-direction flex-wrap gap'.split(' ');
  const normalizeSource=source=>typeof source==='string'?source.replace(/\r\n?/g,'\n').trim():'';
  function copyVector(svg) {
    const doc=svg.ownerDocument,win=doc.defaultView,view=(svg.getAttribute('viewBox')||'').trim().split(/[ ,]+/).map(Number);
    if(view.length!==4||!view.every(Number.isFinite)||view[2]<=0||view[3]<=0||view[2]>12000||view[3]>12000||svg.querySelectorAll('*').length>2200)return null;
    const stylesRef=new Set(['fill','stroke','clip-path','mask','marker-start','marker-mid','marker-end']);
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
        if(attrs.has(a.name)&&a.value.length<16000)out.setAttribute(a.name,a.value);
        else if(node.localName==='use'&&(a.localName==='href')&&/^#[\w:.-]+$/.test(a.value))out.setAttribute('href',a.value);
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
        try{const image=copyVector(svg);if(image&&bytes+image.length<=1800000){sources.push([key,image]);bytes+=image.length;}}catch{/* Fall back to the original source. */}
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
  async function presentationImage({source,model,native},theme,rendererUrl) {
    const M=root.PageCraftGraph;
    return M?.image(M.clean(model),theme)||originalImage(native,source,theme)
      || await render(source,theme,rendererUrl).catch(()=>null) || M?.image(M.parse(source||''),theme);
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
  root.PageCraftDiagram = {render,renderAll,hydrate,captureNative,originalImage,presentationImage,themeOf};
})(globalThis);

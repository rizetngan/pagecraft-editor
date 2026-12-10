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
      const {key,source,model}=typeof data==='string'?{key:data,source:data}:data,M=root.PageCraftGraph;
      return [key,M?.image(M.clean(model),theme)||await render(source,theme,rendererUrl).catch(()=>null)||M?.image(M.parse(source),theme)];
    }));
    return Object.fromEntries(entries.filter(([,url])=>url));
  }
  // Hydrate a supported editable model from Mermaid's own node centers and route points.
  // Unsupported SVG, transforms or mismatches still render natively; never guess edit targets.
  async function hydrate(source,theme,graph){
    const M=root.PageCraftGraph,g=M?.clean(graph);
    if(!g||!root.DOMParser)return null;
    const url=await render(source,theme);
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
  root.PageCraftDiagram = {render,renderAll,hydrate};
})(globalThis);

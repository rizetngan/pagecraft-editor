import mermaid from 'mermaid';

let queue = Promise.resolve();
let sequence = 0;
const fontFamily = 'system-ui, "PingFang SC", "Microsoft YaHei UI", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';
const palettes = {
  light: {surface:'#ffffff', node:'#edf5fd', border:'#d3e4f4', text:'#163d63', edge:'#647b93', cluster:'#f7faff'},
  dark: {surface:'#171a21', node:'#0c2d4d', border:'#234a6d', text:'#b8ddff', edge:'#8b9eb4', cluster:'#1b2531'},
};
function diagramConfig(darkMode) {
  const p = palettes[darkMode ? 'dark' : 'light'];
  return {
    startOnLoad:false, securityLevel:'strict', suppressErrorRendering:true, htmlLabels:false,
    maxTextSize:30000, maxEdges:350, logLevel:'fatal', theme:'base', fontFamily,
    flowchart:{theme:'base', look:'classic', wrappingWidth:225, minNodeWidth:146, nodeSpacing:38, rankSpacing:35,
      padding:16, diagramPadding:12, curve:'basis'},
    themeVariables:{
      darkMode, fontFamily, fontSize:'15px', radius:13, strokeWidth:1.25, dropShadow:'none', useGradient:false,
      background:p.surface, primaryColor:p.node, mainBkg:p.node, nodeBkg:p.node,
      primaryBorderColor:p.border, nodeBorder:p.border, primaryTextColor:p.text, nodeTextColor:p.text, textColor:p.text,
      lineColor:p.edge, defaultLinkColor:p.edge, arrowheadColor:p.edge,
      secondaryColor:p.node, tertiaryColor:p.cluster, clusterBkg:p.cluster, clusterBorder:p.border,
      edgeLabelBackground:p.surface, titleColor:p.text,
    },
    themeCSS:'.node .label text { font-weight: 550; }',
    secure:['secure','securityLevel','startOnLoad','suppressErrorRendering','htmlLabels','maxTextSize','maxEdges',
      'theme','themeVariables','themeCSS','fontFamily'],
  };
}

window.addEventListener('message', event => {
  const input = event.data;
  if (event.source !== window.parent || input?.type !== 'pagecraft-diagram-render'
    || typeof input.source !== 'string' || input.source.length > 30000) return;
  queue = queue.then(async () => {
    let svg = null, vector = null, topology = null;
    try {
      mermaid.initialize(diagramConfig(input.theme === 'dark'));
      const result = await mermaid.render('pc-diagram-' + (++sequence), input.source);
      const image = new DOMParser().parseFromString(result.svg, 'image/svg+xml').documentElement;
      if (image.localName === 'svg') {
        const [x,y,width,height] = (image.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
        if ([x,y,width,height].every(Number.isFinite) && width > 0 && height > 0) {
          image.setAttribute('width', String(Math.ceil(width)));
          image.setAttribute('height', String(Math.ceil(height)));
          image.removeAttribute('style');
          if (image.getAttribute('aria-roledescription')?.startsWith('flowchart')) {
            // Keep explicit shapes and radii; soften ordinary rectangular nodes only.
            for (const rect of image.querySelectorAll('g.node > rect.basic.label-container')) {
              if (!Number(rect.getAttribute('rx')) && !Number(rect.getAttribute('ry'))) {
                rect.setAttribute('rx', '13');
                rect.setAttribute('ry', '13');
              }
            }
          }
          svg = new XMLSerializer().serializeToString(image);
          if(input.vector){
            // In this network-disabled sandbox only, resolve Mermaid styling into
            // a static snapshot. Interactive links and renderer CSS do not leave here.
            const holder=document.createElement('div'), mounted=document.importNode(image,true);
            holder.style.cssText='position:absolute;left:0;top:0;width:max-content';
            holder.append(mounted);document.body.append(holder);
            try {
              const flattened=window.PageCraftDiagram?.copyVector(mounted,true);
              if(flattened)vector=decodeURIComponent(flattened.slice(flattened.indexOf(',')+1));
            } finally {holder.remove();}
          }
        }
      }
    } catch { /* Keep the original code block if the diagram could not render. */ }
      if(input.vector){
      try{
        // This projection is intentionally tied to the bundled Mermaid version.
        const parsed=await mermaid.mermaidAPI.getDiagramFromText(input.source);
        const db=parsed?.db, vertices=db?.getVertices?.(), links=db?.getEdges?.();
        if(vertices instanceof Map&&vertices.size<=100&&Array.isArray(links)&&links.length<=250){
          topology={nodes:[...vertices].map(([id,v])=>[id,v.text??id]),edges:links.map(e=>[e.id,e.start,e.end])};
        }
      }catch{/* Visual edits still work without verified connection semantics. */}
    }
    window.parent.postMessage({type:'pagecraft-diagram-result',svg,vector,topology}, '*');
  });
});

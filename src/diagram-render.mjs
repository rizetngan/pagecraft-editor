import mermaid from 'mermaid';

let queue = Promise.resolve();
let sequence = 0;
mermaid.initialize({
  startOnLoad:false, securityLevel:'strict', suppressErrorRendering:true, htmlLabels:false,
  maxTextSize:30000, maxEdges:350, logLevel:'fatal',
  secure:['secure','securityLevel','startOnLoad','suppressErrorRendering','htmlLabels','maxTextSize','maxEdges','theme','themeVariables'],
});

window.addEventListener('message', event => {
  const input = event.data;
  if (event.source !== window.parent || input?.type !== 'pagecraft-diagram-render'
    || typeof input.source !== 'string' || input.source.length > 30000) return;
  queue = queue.then(async () => {
    let svg = null;
    try {
      mermaid.initialize({
        startOnLoad:false, securityLevel:'strict', suppressErrorRendering:true, htmlLabels:false,
        maxTextSize:30000, maxEdges:350, logLevel:'fatal', theme:input.theme === 'dark' ? 'dark' : 'default',
        secure:['secure','securityLevel','startOnLoad','suppressErrorRendering','htmlLabels','maxTextSize','maxEdges','theme','themeVariables'],
      });
      const result = await mermaid.render('pc-diagram-' + (++sequence), input.source);
      const image = new DOMParser().parseFromString(result.svg, 'image/svg+xml').documentElement;
      if (image.localName === 'svg') {
        const [x,y,width,height] = (image.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
        if ([x,y,width,height].every(Number.isFinite) && width > 0 && height > 0) {
          image.setAttribute('width', String(Math.ceil(width)));
          image.setAttribute('height', String(Math.ceil(height)));
          image.removeAttribute('style');
          svg = new XMLSerializer().serializeToString(image);
        }
      }
    } catch { /* Keep the original code block if the diagram could not render. */ }
    window.parent.postMessage({type:'pagecraft-diagram-result',svg}, '*');
  });
});

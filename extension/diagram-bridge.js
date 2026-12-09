(function(root) {
  'use strict';
  // Only the diagram source and selected appearance cross this sandbox boundary.
  // A returned SVG is used as an image, never inserted as live markup.
  const cache = new Map();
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
      const entry = one(source, theme, rendererUrl).then(result => {
        if (!result && cache.get(key) === entry) cache.delete(key);
        return result;
      });
      cache.set(key, entry);
      if (cache.size > 20) cache.delete(cache.keys().next().value);
    }
    return cache.get(key);
  }
  async function renderAll(sources, theme, rendererUrl) {
    const entries=await Promise.all(sources.map(async data=>{
      const {key,source,model}=typeof data==='string'?{key:data,source:data}:data,M=root.PageCraftGraph;
      return [key,M?.image(M.clean(model)||M.parse(source),theme)||await render(source,theme,rendererUrl).catch(()=>null)];
    }));
    return Object.fromEntries(entries.filter(([,url])=>url));
  }
  root.PageCraftDiagram = {render,renderAll};
})(globalThis);

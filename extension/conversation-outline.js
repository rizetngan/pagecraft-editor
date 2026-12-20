(() => {
  'use strict';

  const owner = 'conversation-outline';
  const selector = '[data-message-id],[data-chatgpt-search-message-ids],[data-chatgpt-selection-message-id]';
  const roleSelector = '[data-message-author-role],[data-turn]';
  const turnSelector = '[data-turn-key],[data-content-search-turn-key],[data-virtualized-turn],[data-testid^="conversation-turn-"]';
  const loadingAttr = 'data-pagecraft-outline-locating';
  const loadingOwner = 'conversation-outline-locating';
  const requestAttr = 'data-pagecraft-outline-request';
  const pinAttr = 'data-pagecraft-outline-pinned';
  const pinOwner = 'conversation-outline-pin';
  const historyBudgetMs = 82000;
  const maxHistorySteps = 24;
  const excluded = '[hidden],[inert],[aria-hidden="true"],[data-archive-owned]';
  const text = value => String(value ?? '').replace(/\s+/g, ' ').trim();
  const path = () => location.pathname;
  const route = () => {
    const m = path().match(/\/(c|share)\/([\w-]+)\/?$/);
    return m ? { id: m[2], share: m[1] === 'share' } : null;
  };
  // The sidebar and previously opened chats can remain in the DOM, but only
  // rendered native turns belong to the current conversation.
  function visible(el) {
    return !!el && !el.closest(excluded) && !!el.getClientRects().length &&
      (el.checkVisibility?.({ visibilityProperty: true }) ?? true);
  }
  function messageIds(el) {
    return [el.getAttribute('data-message-id'), el.getAttribute('data-chatgpt-selection-message-id'),
      ...(el.getAttribute('data-chatgpt-search-message-ids') || '').split(/\s+/)].filter(Boolean);
  }
  function normalizeRole(role) {
    return role === 'user' ? 'user' : role === 'assistant' ? 'assistant' : '';
  }
  const userBody = '[data-user-message-bubble]';
  const assistantBody = '[data-chatgpt-assistant-response],[data-markdown-text-style="assistant-message"]';
  const bodySelector = [userBody,assistantBody,'[data-message-content],.markdown,.whitespace-pre-wrap'].join(',');
  const directIds = el => [el.getAttribute('data-message-id'),el.getAttribute('data-chatgpt-selection-message-id')].filter(Boolean);
  function exactBody(el, id) {
    const ids = new Set(messageIds(el));
    if (ids.size !== 1 || !ids.has(id)) return null;
    const scoped = node => {
      for (let p = node; p && p !== el; p = p.parentElement) {
        if (messageIds(p).some(value => value !== id)) return false;
      }
      return true;
    };
    // A slot or toolbar may carry an ID and contain text, but only the
    // message body (or a legacy author wrapper with actual content) counts.
    const bodies = [el,...el.querySelectorAll(bodySelector)].filter(node =>
      node.matches(bodySelector) && scoped(node) && visible(node) &&
      (text(node.innerText) || node.querySelector('img,svg,canvas,video,audio,table,[data-testid*="artifact"]')));
    const candidates = bodies.filter(node => !bodies.some(child => node !== child && node.contains(child)));
    const roles = new Set();
    const addRole = node => {
      const explicit = normalizeRole(node.getAttribute('data-message-author-role')) ||
        normalizeRole(node.getAttribute('data-turn'));
      if (explicit) roles.add(explicit);
      if (node.matches(userBody)) roles.add('user');
      if (node.matches(assistantBody)) roles.add('assistant');
    };
    for (const body of candidates) {
      for (let node = body; node && el.contains(node); node = node.parentElement) addRole(node);
    }
    for (let node = el; node; node = node.parentElement) {
      if (node !== el && messageIds(node).some(value => value !== id)) break;
      addRole(node);
      if (node.matches(turnSelector)) {
        if (!roles.size && node.classList.contains('user')) roles.add('user');
        break;
      }
    }
    if (!candidates.length && !(directIds(el).length &&
        el.hasAttribute('data-message-author-role') &&
        [...el.childNodes].some(node => node.nodeType === 3 && text(node.textContent)))) return null;
    if (roles.size !== 1) return null;
    const role = [...roles][0];
    const fullLabel = text(candidates.map(node=>node.innerText).join(' ') || el.innerText);
    return { id, role, label: fullLabel.slice(0,150), fullLabel,
      anchor: el, priority: el.getAttribute('data-message-id') === id ? 3 : directIds(el).length ? 2 : 1 };
  }
  function sourceNodes() {
    return Array.from(document.querySelectorAll(selector)).filter(visible);
  }
  function resolveExact(els, id) {
    const matches = els.map(el=>exactBody(el,id)).filter(Boolean);
    const priority = Math.max(0,...matches.map(row=>row.priority));
    const preferred = matches.filter(row=>row.priority===priority);
    const leaves = preferred.filter(row=>!preferred.some(other=>other!==row && row.anchor.contains(other.anchor)));
    return leaves.length===1 ? leaves[0] : null;
  }
  function readDom() {
    const groups = new Map();
    for (const el of sourceNodes()) {
      const ids = new Set(messageIds(el));
      if (ids.size !== 1) continue;
      const id = [...ids][0];
      if (!groups.has(id)) groups.set(id,[]);
      groups.get(id).push(el);
    }
    const rows = new Map();
    for (const [id,els] of groups) {
      const row = resolveExact(els,id);
      if (row) rows.set(id,row);
    }
    return rows;
  }
  function target(id, role) {
    const key = CSS.escape(id);
    const row = resolveExact([...document.querySelectorAll(
      `[data-message-id="${key}"],[data-chatgpt-selection-message-id="${key}"],[data-chatgpt-search-message-ids~="${key}"]`
    )].filter(visible),id);
    return row?.role===role ? row.anchor : null;
  }
  function scroller(anchor) {
    for (let p = anchor?.parentElement; p && p !== document.body; p = p.parentElement) {
      if (/(auto|scroll)/.test(getComputedStyle(p).overflowY) && p.scrollHeight > p.clientHeight + 1) return p;
    }
    return document.scrollingElement;
  }
  const viewportTop = box => box === document.scrollingElement ? 0 : box.getBoundingClientRect().top + box.clientTop;
  const absoluteTop = (el, box) => box.scrollTop + el.getBoundingClientRect().top - viewportTop(box);
  const limit = (box, y) => Math.max(0, Math.min(box.scrollHeight - box.clientHeight, Math.round(y)));
  function teleport(box, y) {
    box.scrollTo({top:limit(box,y),left:box.scrollLeft,behavior:'instant'});
  }
  const paddingTop = box => Number.parseFloat(getComputedStyle(box).scrollPaddingTop) || 0;
  function center(el, box) {
    // Long replies must start below the host's sticky controls, not at y=20.
    const padding=paddingTop(box), height=el.getBoundingClientRect().height;
    return limit(box,absoluteTop(el,box)-Math.max(padding+20,(box.clientHeight+padding-height)/2));
  }
  function messageOnScreen(el, box) {
    const r = el.getBoundingClientRect(), top = viewportTop(box);
    const padding = paddingTop(box);
    const bottom = Math.min(innerHeight,top+box.clientHeight);
    return r.height > 0 && r.width > 0 && r.top >= Math.max(0,top+padding)-2 &&
      r.top+Math.min(r.height,18) <= bottom+2 && r.right > 0 && r.left < innerWidth &&
      (el.checkVisibility?.({opacityProperty:true,visibilityProperty:true}) ?? true);
  }
  function owns(box, node) {
    return box === document.scrollingElement ? document.body.contains(node) : box.contains(node);
  }
  function placeholder(id, box) {
    const key = CSS.escape(id);
    const slots = [...document.querySelectorAll(
      `[data-virtualized-turn][data-turn-key="${key}"],[data-virtualized-turn][data-chatgpt-search-message-ids~="${key}"]`
    )].filter(el => {
      const ids = new Set(messageIds(el));
      return visible(el) && owns(box,el) && (ids.size ? ids.size===1 && ids.has(id) : el.getAttribute('data-turn-key')===id);
    });
    return slots.length===1 ? slots[0] : null;
  }
  // Some ChatGPT layouts keep a hidden, ordered mirror of a virtual
  // section while mounting only a contiguous group beside it. A mirror
  // supplies exact turn ordering, never a height or a message body.
  function adjacentBoundary(id) {
    const mirrorSelector = '[data-virtualized-turns-above],[data-virtualized-turns-below]';
    const collect = slot => {
      const ids = new Set();
      for (const el of [slot,...slot.querySelectorAll(selector+', [data-turn-key], [data-content-search-turn-key]')]) {
        if (el.closest('[data-virtualized-turn]') !== slot) continue;
        for (const value of [...messageIds(el),el.getAttribute('data-turn-key'),el.getAttribute('data-content-search-turn-key')])
          if (value) ids.add(value);
      }
      return ids;
    };
    const slots = [...document.querySelectorAll('[data-virtualized-turn]')].filter(e=>!e.closest('[data-archive-owned]'));
    const ordinal = new Map(rows().map((r,i)=>[r.id,i]));
    const order = id => ordinal.get(id);
    const wanted = order(id);
    if (wanted === undefined) return null;
    const known = new Map(slots.map(e=>[e,collect(e)]));
    const verified = el => [...known.get(el)].filter(k=>ordinal.has(k));
    const hits = [];
    for (const hidden of slots) {
      const group = hidden.closest(mirrorSelector);
      if (!group || hidden.getClientRects().length || !known.get(hidden).has(id)) continue;
      const hiddenOrders = verified(hidden).map(order);
      if (!hiddenOrders.length) continue;
      for (const [dir,sibling] of [[1,hidden.previousElementSibling],[-1,hidden.nextElementSibling]]) {
        if (!known.has(sibling) || sibling.getClientRects().length || sibling.closest(mirrorSelector)!==group) continue;
        const neighbor = verified(sibling);
        if (!neighbor.length) continue;
        const edge = dir===1 ? Math.min(...hiddenOrders) : Math.max(...hiddenOrders);
        if (!neighbor.some(k=>order(k)===edge-dir)) continue;
        const anchors = slots.filter(el=>visible(el)&&el.getBoundingClientRect().height>1&&
          neighbor.every(k=>known.get(el).has(k))&&!known.get(el).has(id));
        if (anchors.length !== 1) continue;
        const anchor = anchors[0], box = scroller(anchor);
        if (!box?.isConnected || !owns(box,anchor)) continue;
        const rect = anchor.getBoundingClientRect();
        const lead = dir===1 ? rect.bottom-120 : rect.top-box.clientHeight+120;
        const aim = limit(box,box.scrollTop+lead-viewportTop(box));
        if (Math.abs(aim-box.scrollTop)<=2) continue;
        hits.push({box,aim});
      }
    }
    if (hits.length) return hits.length===1 ? hits[0] : null;
    // Opened from the normal history view, there may be no hidden mirror.
    // Only use an immediately neighboring indexed message at the exposed
    // edge of a real, mounted window. Never estimate the length of a turn.
    for (const slot of slots) {
      const group=slot.closest(mirrorSelector) || slot.closest('[data-chatgpt-conversation-selection-target][data-thread-find-target]');
      if (!group || !visible(slot) || slot.getBoundingClientRect().height<=1) continue;
      const o = verified(slot).map(order);
      if (!o.length || known.get(slot).has(id)) continue;
      const direction = Math.max(...o)+1===wanted ? 1 : Math.min(...o)-1===wanted ? -1 : 0;
      if (!direction) continue;
      const boundaryId = verified(slot).find(k=>order(k)===wanted-direction);
      if (slots.filter(e=>visible(e)&&known.get(e).has(boundaryId)).length!==1) continue;
      const sibling = direction===1 ? slot.nextElementSibling : slot.previousElementSibling;
      const box = scroller(slot);
      if (!box?.isConnected || !owns(box,slot)) continue;
      const rect = slot.getBoundingClientRect();
      if (sibling) {
        // Large virtual gaps can be bracketed by mounted DOM siblings. Use
        // the measured near edge only for the exact next indexed message.
        if (!known.has(sibling)||!visible(sibling)||scroller(sibling)!==box) continue;
        const r=sibling.getBoundingClientRect(), o=verified(sibling).map(order);
        const gap=direction===1?r.top-rect.bottom:rect.top-r.bottom;
        if (gap<128||!o.length||!o.every(i=>direction===1?i>wanted:i<wanted)) continue;
      } else if (!slot.closest(mirrorSelector)) continue;
      const edge = direction===1 ? rect.bottom-120 : rect.top-box.clientHeight+120;
      const aim = limit(box,box.scrollTop+edge-viewportTop(box));
      if (Math.abs(aim-box.scrollTop)>2) hits.push({box,aim});
    }
    return hits.length===1 ? hits[0] : null;
  }
  const I18n = globalThis.ChatExportI18n;
  if (!I18n) return;
  const t = I18n.t;
  const title = () => t('side.outline.title');
  const hide = () => t('side.outline.hide');
  const searchLabel = () => t('side.outline.search');
  const all = () => t('side.outline.all');
  const mine = () => t('side.outline.mine');
  const replies = () => t('side.outline.replies');
  const noMatch = () => t('side.outline.noMatch');
  const noRows = () => t('side.outline.noRows');
  const loading = () => t('side.outline.loading');
  const partial = () => t('side.outline.partial');
  const refresh = () => t('side.outline.refresh');
  const finding = () => t('side.outline.finding');
  const failed = () => t('side.outline.failed');
  const found = () => t('side.outline.found');
  const message = () => t('side.outline.message');
  const previewLabel = () => t('side.outline.preview');
  const previewNote = () => t('side.outline.previewNote');
  document.querySelector(`[data-archive-owned="${owner}"]`)?.remove();
  document.querySelectorAll(`style[data-archive-owned="${loadingOwner}"]`).forEach(el => el.remove());
  document.querySelectorAll(`[${loadingAttr}]`).forEach(el => el.removeAttribute(loadingAttr));
  document.querySelectorAll(`style[data-archive-owned="${pinOwner}"]`).forEach(el => el.remove());
  document.querySelectorAll(`[${pinAttr}]`).forEach(el => el.removeAttribute(pinAttr));
  document.documentElement.removeAttribute(requestAttr);
  const host = document.createElement('div');
  host.dataset.archiveOwned = owner;
  host.hidden = true;
  const shadow = host.attachShadow({mode: 'open'});
  shadow.innerHTML = `<style>
    :host{all:initial;position:fixed;top:112px;right:var(--outline-right,16px);z-index:2147483600;pointer-events:none;
      --bg:#f9f9f9;--glass:rgb(255 255 255 / .68);--text:#1c1c1c;--muted:#525252;--line:rgb(0 0 0 / .12);--soft:rgb(128 128 128 / .10);--accent:#242424;--selected:rgb(116 116 116 / .20);--edge:14px;--row-inset:7px;--scroll-thumb:#8d8d8d;--scroll-track:#e6e6e6;
      color:var(--text);font:14px/1.5 system-ui,"Segoe UI","Microsoft YaHei UI",sans-serif;color-scheme:light}
    :host([lang="zh-CN"]){font-family:${I18n.cjkFonts('zh_CN')},system-ui,sans-serif}
    :host([lang="zh-TW"]){font-family:${I18n.cjkFonts('zh_TW')},system-ui,sans-serif}
    :host(.dark){--bg:#242424;--glass:rgb(30 30 30 / .72);--text:#f4f4f4;--muted:#cecece;--line:rgb(255 255 255 / .16);--soft:rgb(210 210 210 / .10);--accent:#f4f4f4;--selected:rgb(228 228 228 / .17);--scroll-thumb:#929292;--scroll-track:#404040;color-scheme:dark}
    :host([hidden]),[hidden]{display:none!important}
    button,input{font:inherit;color:inherit;box-sizing:border-box}
    button{cursor:pointer;background:none;border:0;padding:0}
    button:focus-visible,input:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
    #toggle{margin-left:auto;display:flex;align-items:center;gap:7px;border:1px solid var(--line);border-radius:999px;padding:7px 11px;
      background:var(--bg);box-shadow:0 2px 9px #0001;pointer-events:auto;font-weight:600}
    #toggle:hover,.icon:hover{background:var(--soft)}
    #panel{display:flex;flex-direction:column;width:min(320px,calc(100vw - var(--outline-right,16px) - 16px));max-height:min(52vh,450px);
      margin-top:8px;background:var(--bg);border:1px solid var(--line);border-radius:16px;box-shadow:0 9px 26px #0002;pointer-events:auto;overflow:hidden;box-sizing:border-box}
    @supports (backdrop-filter:blur(1px)){#panel{background:var(--glass);backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px)}}
    @media(prefers-reduced-transparency:reduce),(forced-colors:active){#panel{backdrop-filter:none;background:var(--bg)}}
    header{display:flex;align-items:center;gap:6px;padding:10px var(--edge) 8px}
    h2{font-size:16px;line-height:1.4;font-weight:650;margin:0;flex:1;min-width:0;overflow-wrap:anywhere}
    #resultCount{font-size:11px;line-height:1.35;color:var(--muted);font-variant-numeric:tabular-nums;text-align:end;overflow-wrap:anywhere;max-width:34%}
    .icon{flex:none;display:grid;place-items:center;width:28px;height:28px;border-radius:7px;color:var(--muted)}
    svg{display:block;width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
    .searchbox{position:relative;margin:0 var(--edge)}
    .searchbox svg{position:absolute;top:50%;left:9px;transform:translateY(-50%);color:var(--muted);pointer-events:none}
    #search{width:100%;min-width:0;border:1px solid var(--line);border-radius:9px;background:var(--soft);padding:6px 9px 6px 31px;min-height:34px}
    #search::placeholder{color:var(--muted);opacity:1}
    #filters{display:flex;gap:3px;margin:8px var(--edge) 6px;padding:2px;border:1px solid var(--line);border-radius:9px}
    #filters button{flex:1;min-width:0;padding:4px 5px;border-radius:7px;color:var(--muted);font-size:12px;white-space:normal;overflow-wrap:anywhere;line-height:1.4}
    #filters button:hover,#rows button:hover{background:var(--soft)}
    #filters button[aria-pressed=true],#rows button[aria-current=true]{background:var(--selected);color:var(--accent)}
    #list-shell{min-height:0;display:flex;flex-direction:column;position:relative}
    #rows{min-height:0;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;scrollbar-width:none;padding:0 calc(var(--edge) - var(--row-inset)) 10px}
    #rows::-webkit-scrollbar{display:none}
    #rows:not(:focus-within){clip-path:inset(0 0 var(--list-tail,0px))}
    #rail{position:absolute;inset:2px 0 2px auto;width:10px;touch-action:none;cursor:pointer}
    #rail::before,#thumb{position:absolute;inset-inline:2px;border-radius:10px;background:var(--scroll-track)}
    #rail::before{content:'';inset-block:0}
    #thumb{top:0;background:var(--scroll-thumb)}
    #rail:hover #thumb,#rail:active #thumb{background:var(--muted)}
    @media(forced-colors:active){#rail::before{background:Canvas;border:1px solid CanvasText}#thumb{background:CanvasText;forced-color-adjust:none}}
    #more{display:flex;justify-content:center;align-items:center;gap:5px;flex:0 0 auto;margin:0 var(--edge);padding:5px 0 6px;border-top:1px solid var(--line);color:var(--muted);font-size:11px;text-align:center}
    #more svg{width:12px;height:12px;flex:none}
    @media(max-height:560px){#more{display:none}}
    #rows .entry{display:grid;grid-template-columns:minmax(0,1fr) 27px;align-items:start}
    #rows button[data-id]{display:grid;grid-template-columns:minmax(2.4ch,max-content) minmax(6.6ch,max-content) minmax(0,1fr);align-items:baseline;text-align:start;column-gap:8px;width:100%;min-height:33px;padding:6px var(--row-inset);border-radius:8px}
    #rows small{min-width:0;overflow-wrap:anywhere;color:var(--muted);font-size:11px;line-height:1.5;font-variant-numeric:tabular-nums}
    #rows .ordinal{min-width:2.4ch}
    #rows .role-label{white-space:nowrap}
    #rows .summary-toggle{margin:3px 2px 0 0;height:26px;border-radius:7px;display:grid;place-items:center;color:var(--muted)}
    #rows .summary-toggle svg{width:14px;height:14px}
    #panel[data-summary-open] :is(.searchbox,#filters,#empty,#list-shell,#more,#progress,#excerpt){display:none!important}
    #summary-view{display:flex;flex-direction:column;min-height:0;gap:8px;padding:0 var(--edge) 9px}
    #summary-back{align-self:flex-start;flex:none;display:flex;align-items:center;gap:5px;color:var(--muted);padding:4px 7px;border-radius:6px;font-size:12px}
    #summary-back:hover{background:var(--soft)}
    #summary-back svg{width:13px;height:13px;flex:none}
    #summary-body{min-height:0;overflow:auto;overscroll-behavior:contain;margin:0;padding:2px 4px 6px 1px;
      scrollbar-width:thin;scrollbar-color:var(--scroll-thumb) transparent}
    #summary-text{margin:0;overflow-wrap:anywhere;white-space:pre-wrap;line-height:22px;
      font-family:var(--summary-font),system-ui,sans-serif;clip-path:inset(var(--line-cut-start,0px) 0 var(--line-cut-end,0px))}
    :host([lang^="zh"]) #summary-text{line-break:strict}
    @media(forced-colors:active){#summary-body{scrollbar-color:auto}}
    #rows .label{min-width:0;font-size:14px;line-height:1.45;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere}
    #empty,#status:not(:empty){margin:0;padding:8px 12px;color:var(--muted);font-size:12px}
    #progress{display:flex;align-items:center;flex-wrap:wrap;justify-content:space-between;border-top:1px solid var(--line)}
    #status:not(:empty){flex:1 1 12em;min-width:0;overflow-wrap:anywhere}
    #stop,#see-preview{margin-right:9px;padding:4px 7px;border-radius:7px;background:var(--soft);color:var(--accent);white-space:normal;overflow-wrap:anywhere;max-width:calc(100% - 20px)}
    #excerpt{margin:0;padding:8px 12px;overflow:auto;overscroll-behavior:contain;max-height:34vh;border-top:1px solid var(--line)}
    #excerpt p{margin:0 0 5px;color:var(--muted);font-size:11px}
    #excerpt pre{margin:0;font:inherit;white-space:pre-wrap;overflow-wrap:anywhere}
    @media(max-width:620px){:host{top:72px}#panel{max-height:42vh}}
    @media(max-height:430px){:host{top:8px}#toggle{padding-block:4px}#panel{max-height:min(68dvh,calc(100dvh - 134px));margin-top:5px}
      header{padding-block:3px}#filters{margin-block:4px 3px}#search{min-height:30px;padding-block:4px}#rows{padding-bottom:3px}}
    @media(max-height:285px){#panel[data-summary-open]>header{display:none}
      #summary-view{gap:4px;padding-top:4px;padding-bottom:5px}}
    </style>
    <button type="button" id="toggle" aria-controls="panel" aria-expanded="false"><svg aria-hidden="true" viewBox="0 0 20 20"><path d="M7 5h9M7 10h9M7 15h9M3.5 5h.1M3.5 10h.1M3.5 15h.1"/></svg><span></span></button>
    <section id="panel" aria-labelledby="title" hidden><header><h2 id="title"></h2><span id="resultCount"></span>
    <button type="button" class="icon" id="refresh"><svg aria-hidden="true" viewBox="0 0 20 20"><path d="M16 9a6 6 0 1 0-1 4M16 4v5h-5"/></svg></button>
    <button type="button" class="icon" id="close"><svg aria-hidden="true" viewBox="0 0 20 20"><path d="m5 5 10 10M15 5 5 15"/></svg></button></header>
    <div class="searchbox"><svg aria-hidden="true" viewBox="0 0 20 20"><circle cx="8.5" cy="8.5" r="4.5"/><path d="m12 12 4 4"/></svg><input id="search" type="search" autocomplete="off" spellcheck="false"></div><div id="filters" role="group"></div>
    <p id="empty" hidden></p><div id="list-shell"><div id="rows"></div><div id="rail" aria-hidden="true" hidden><div id="thumb"></div></div></div>
    <div id="more" hidden><svg aria-hidden="true" viewBox="0 0 16 16"><path d="m4.5 6.5 3.5 3.5 3.5-3.5"/></svg><span></span></div><div id="progress" hidden><div id="status" role="status" aria-live="polite"></div><button type="button" id="stop" hidden></button><button type="button" id="see-preview" hidden></button></div><section id="excerpt" hidden><p></p><pre tabindex="0"></pre></section>
    <section id="summary-view" hidden><button type="button" id="summary-back"><svg aria-hidden="true" viewBox="0 0 16 16"><path d="m9.5 4-4 4 4 4"/></svg><span></span></button><div id="summary-body" tabindex="0"><p id="summary-text"></p></div></section></section>`;
  document.documentElement.append(host);
  const $ = id => shadow.getElementById(id);
  const toggle = $('toggle'), panel = $('panel'), search = $('search'), list = $('rows'), status = $('status');
  const more = $('more'), rail = $('rail'), thumb = $('thumb');
  const summaryBody = $('summary-body'), summaryText = $('summary-text');
  let hintDismissed = false, summaryFor = '', summaryListY = 0, lastSummaryWidth = -1;
  const filterLabels = {all, user: mine, assistant: replies};
  let locale;
  function localize() {
    if (locale === I18n.locale) return;
    locale = I18n.locale;
    host.lang = I18n.tag;
    host.style.setProperty('--summary-font', I18n.cjkFonts());
    toggle.querySelector('span').textContent = $('title').textContent = title();
    $('stop').textContent = t('side.stop');
    $('see-preview').textContent = previewLabel();
    $('excerpt').firstChild.textContent = previewNote();
    $('stop').title = t('side.stopTip');
    $('summary-back').lastElementChild.textContent = t('side.outline.summaryBack');
    more.lastElementChild.textContent = t('side.outline.scrollMore');
    search.placeholder = searchLabel();
    search.setAttribute('aria-label', searchLabel());
    for (const [id, label] of [['refresh', refresh()], ['close', hide()]]) {
      $(id).title = label;
      $(id).setAttribute('aria-label', label);
    }
    $('filters').setAttribute('aria-label', title());
    for (const btn of $('filters').children) btn.textContent = filterLabels[btn.dataset.role]();
    renderKey = '';
  }
  for (const name of Object.keys(filterLabels)) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.role = name;
    $('filters').append(btn);
  }

  let currentPath = path(), filter = 'all', index = null, dom = new Map(), selected = '';
  let processOnly = new Set();
  let unavailableId = '', fetcher = null, locating = null, state = null, jumpState = null, renderKey = '', frame = 0;
  let markTimer = 0, marked = null;
  const theme = matchMedia('(prefers-color-scheme: dark)');
  function clearMark() {
    clearTimeout(markTimer);
    if (marked) marked.remove();
    marked = null;
  }
  // Draw separately; never rewrite native content, class names, or inline styles.
  function highlight(el) {
    clearMark();
    const style = document.createElement('style');
    const token = 'pc-outline-' + Math.random().toString(36).slice(2);
    const attr = 'data-pagecraft-outline-hit';
    style.textContent = `[${attr}="${token}"]{outline:2px solid #808080!important;outline-offset:-2px!important}`;
    document.head.append(style);
    el.setAttribute(attr, token);
    marked = {remove: () => {
      if (el.getAttribute(attr) === token) el.removeAttribute(attr);
      style.remove();
    }};
    markTimer = setTimeout(clearMark, 2000);
  }
  function updateOutlineScroll() {
    if (panel.hidden) return;
    // Assess overflow without the hint itself taking room from the list.
    const usable = list.clientHeight + more.offsetHeight;
    const visible = !hintDismissed && innerHeight > 560 && usable >= 100 &&
      list.scrollHeight > usable + 1 && list.scrollTop <= 1;
    if (more.hidden === visible) more.hidden = !visible;
    const extent = list.scrollHeight - list.clientHeight;
    // On first display, do not paint a slice of the next row. Preserve the
    // real list height and scroll distance, and reveal it on scroll or focus.
    let tail = 0;
    if (!hintDismissed && extent > 1 && list.scrollTop <= 1) {
      const limit = list.getBoundingClientRect().bottom;
      let previousBottom;
      for (const row of list.children) {
        const box = row.getBoundingClientRect();
        if (box.bottom > limit + 0.5) {
          if (previousBottom !== undefined) tail = Math.max(0,limit - previousBottom);
          break;
        }
        previousBottom = box.bottom;
      }
    }
    const clip = Math.round(tail) + 'px';
    if (list.style.getPropertyValue('--list-tail') !== clip) list.style.setProperty('--list-tail',clip);
    rail.hidden = extent <= 1 || list.clientHeight < 8;
    if (rail.hidden) return;
    const track = rail.clientHeight;
    const size = Math.min(track, Math.max(14, Math.round(track * list.clientHeight / list.scrollHeight)));
    thumb.style.height = size + 'px';
    thumb.style.top = Math.round((track - size) * Math.max(0, Math.min(1, list.scrollTop / extent))) + 'px';
  }
  function updateSummaryButtons(force = false) {
    if (panel.hidden || summaryFor || (!force && list.clientWidth === lastSummaryWidth)) return;
    lastSummaryWidth = list.clientWidth;
    for (const entry of list.children) {
      const label = entry.firstElementChild.lastElementChild;
      const action = entry.lastElementChild;
      action.hidden = label.scrollHeight <= label.clientHeight + 1 && entry.dataset.long !== 'true';
    }
  }
  const outlineResize = new ResizeObserver(() => {updateOutlineScroll(); updateSummaryButtons();});
  document.fonts?.ready.then(() => {if (host.isConnected) updateSummaryButtons(true);});
  outlineResize.observe(list);
  list.addEventListener('scroll', () => {
    if (list.scrollTop > 1) hintDismissed = true;
    updateOutlineScroll();
  }, {passive:true});
  let grip = 0;
  function dragOutlineThumb(event) {
    const track = rail.getBoundingClientRect(), run = track.height - thumb.offsetHeight;
    if (run <= 0) return;
    const fraction = Math.max(0, Math.min(1, (event.clientY - track.top - grip) / run));
    list.scrollTop = fraction * (list.scrollHeight - list.clientHeight);
  }
  rail.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || rail.hidden) return;
    event.preventDefault();
    const box = thumb.getBoundingClientRect();
    grip = event.clientY >= box.top && event.clientY <= box.bottom ? event.clientY - box.top : box.height / 2;
    rail.setPointerCapture(event.pointerId);
    dragOutlineThumb(event);
  });
  rail.addEventListener('pointermove', event => {
    if (rail.hasPointerCapture(event.pointerId)) dragOutlineThumb(event);
  });
  function updateStatus() {
    const message = (jumpState || state)?.() || '';
    $('progress').hidden = !message;
    $('stop').hidden = !locating || jumpState !== finding;
    $('see-preview').hidden = !unavailableId || !index?.some(row => row.id === unavailableId && row.body);
    if (status.textContent !== message) status.textContent = message;
  }
  function rows() {
    // Full index is oldest-first. Keep newly rendered messages (including live
    // streaming) visible without rebuilding the index on each token.
    if (!index) return [...dom.values()].filter(row=>!processOnly.has(row.id));
    const keys = new Set(index.map(row => row.id));
    return [...index.map(row => ({...row, label: dom.get(row.id)?.label || row.label, fullLabel: dom.get(row.id)?.fullLabel || row.fullLabel})),
      ...[...dom.values()].filter(row => !keys.has(row.id)&&!processOnly.has(row.id))];
  }
  function render() {
    if (panel.hidden) return;
    const terms = text(search.value).toLocaleLowerCase().split(' ').filter(Boolean);
    const result = rows().map((row, i) => ({...row, order: i+1})).filter(row =>
      (filter === 'all' || filter === row.role) && terms.every(word => row.label.toLocaleLowerCase().includes(word)));
    for (const button of $('filters').children) button.setAttribute('aria-pressed', String(button.dataset.role === filter));
    const countLabel = I18n.t('count.messages', result.length);
    if ($('resultCount').textContent !== countLabel) $('resultCount').textContent = countLabel;
    $('empty').hidden = !!result.length;
    $('empty').textContent = terms.length || filter !== 'all' ? noMatch() : noRows();
    const key = JSON.stringify(result.map(({id, role, label, order, fullLabel}) => [id, role, label, order, (fullLabel?.length || 0) > label.length]));
    const changed = key !== renderKey;
    if (changed) {
      renderKey = key;
      const existing = new Map([...list.children].map(entry => [entry.firstElementChild.dataset.id, entry]));
      let before = list.firstChild;
      for (const row of result) {
        let entry = existing.get(row.id);
        if (!entry) {
          entry = document.createElement('div');
          entry.className = 'entry';
          entry.innerHTML = '<button type="button"><small class="ordinal"></small><small class="role-label"></small><span class="label"></span></button><button type="button" class="summary-toggle" aria-controls="summary-view" hidden><svg aria-hidden="true" viewBox="0 0 16 16"><path d="m6 4 4 4-4 4"/></svg></button>';
          entry.firstElementChild.dataset.id = row.id;
          entry.lastElementChild.dataset.summaryId = row.id;
        }
        const btn = entry.firstElementChild;
        entry.dataset.long = String((row.fullLabel?.length || 0) > row.label.length);
        const expandLabel = t('side.outline.expandSummary',row.order);
        entry.lastElementChild.setAttribute('aria-label',expandLabel);
        entry.lastElementChild.title = expandLabel;
        const label = row.label || message();
        const number = String(row.order).padStart(2, '0');
        const role = row.role === 'user' ? mine() : replies();
        if (btn.children[0].textContent !== number) btn.children[0].textContent = number;
        if (btn.children[1].textContent !== role) btn.children[1].textContent = role;
        if (btn.lastChild.textContent !== label) btn.lastChild.textContent = label;
        btn.title = label;
        if (entry !== before) list.insertBefore(entry, before);
        before = entry.nextSibling;
        existing.delete(row.id);
      }
      for (const btn of existing.values()) btn.remove();
    }
    for (const entry of list.children) {
      const btn = entry.firstElementChild;
      btn.setAttribute('aria-current', String(btn.dataset.id === selected));
    }
    updateSummaryButtons(changed);
    updateStatus();
    updateOutlineScroll();
  }
  function refreshDom() {
    const fresh = readDom();
    // Never carry messages from a previous conversation across SPA navigation.
    if (path() === currentPath) dom = fresh;
  }
  function nonAnswerRecordIds(raw) {
    // The exporter may include public activity/recap text as Markdown.
    // In the directory it is not a separate assistant answer or jump target.
    const result=new Set();
    const consider=m=>{
      // Export can preserve tool media; a tool record is not a standalone reply.
      if (m?.id && (m.author?.role==='tool' || (m.author?.role==='assistant' && m.channel==='commentary' &&
          (m.metadata?.is_thinking_preamble_message===true ||
           (m.metadata?.reasoning_status!=null && m.metadata?.reasoning_start_time!=null))))) result.add(m.id);
    };
    for (const entry of Object.values(raw?.mapping??{})) consider(entry?.message);
    for (const page of raw?.pages??[]) for (const entry of page?.messages??[]) consider(entry?.message??entry);
    return result;
  }
  async function loadIndex() {
    fetcher?.abort();
    const where = route(), api = globalThis.FastTextExporter;
    state = null;
    if (!where || !api?.loadConversation) { render(); return; }
    const controller = fetcher = new AbortController(), from = currentPath;
    state = loading;
    render();
    const timeout = setTimeout(() => controller.abort(), 16000);
    try {
      const data = await api.loadConversation({...where, leafId: [...dom.keys()].at(-1),
        fetch: window.fetch.bind(window), signal: controller.signal});
      if (fetcher !== controller || from !== path() || controller.signal.aborted) return;
      const seen = new Set();
      processOnly=nonAnswerRecordIds(data.raw);
      index = data.messages.filter(row => normalizeRole(row.role) && row.id && !processOnly.has(row.id) && !seen.has(row.id) && seen.add(row.id))
        .map(row => {
          const fullLabel = text(row.summary || row.md);
          return {id: row.id, role: row.role, label: fullLabel.slice(0,150), fullLabel, body: String(row.md || row.summary || '')};
        });
    } catch {
      // The live page is still navigable if the existing conversation reader
      // fails. Do not disclose request details or show stale results.
      if (fetcher === controller && from === path()) index = null;
    } finally {
      clearTimeout(timeout);
      if (fetcher === controller) {
        fetcher = null;
        state = index ? null : partial;
        render();
      }
    }
  }
  function close(focus = false) {
    closeSummary(false);
    panel.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
    fetcher?.abort();
    fetcher = null;
    stopJump();
    jumpState = null;
    clearPreview();
    if (focus && !host.hidden) toggle.focus({preventScroll: true});
  }
  function open() {
    if (path() !== currentPath) return;
    refreshDom();
    hintDismissed = list.scrollTop > 1;
    panel.hidden = false;
    toggle.setAttribute('aria-expanded','true');
    render();
    search.focus({preventScroll: true});
    void loadIndex();
  }

  function clearPreview() {
    unavailableId = '';
    $('excerpt').hidden = true;
    $('excerpt').lastChild.textContent = '';
  }
  async function nativePosition(job, action, from) {
    if (route()?.share || !globalThis.chrome?.runtime?.sendMessage) return {code:'unsupported'};
    let timer;
    try {
      const timeout = new Promise(resolve => {timer = setTimeout(() => resolve({code:'unsupported'}),3200);});
      const request = chrome.runtime.sendMessage({type:'outline:native',path:from,
        messageId:job.id,token:job.token,action});
      return await Promise.race([request,timeout]) || {code:'unsupported'};
    } catch { return {code:'unsupported'}; }
    finally { clearTimeout(timer); }
  }
  function clearRequest(job) {
    const root = document.documentElement;
    if (root.getAttribute(requestAttr) === job.token) root.removeAttribute(requestAttr);
  }
  // Poll for actual native DOM/geometry progress rather than declaring that
  // a fixed number of scroll attempts means a message is absent.
  function waitForView(signal, duration, ready) {
    return new Promise(resolve => {
      const deadline = performance.now() + duration;
      let timer;
      function finish(result) {
        clearTimeout(timer);
        signal.removeEventListener('abort', cancel);
        resolve(result);
      }
      function cancel() { finish(false); }
      function check() {
        if (signal.aborted) return cancel();
        if (ready()) return finish(true);
        if (performance.now() >= deadline) return finish(false);
        timer = setTimeout(check, 95);
      }
      signal.addEventListener('abort', cancel, {once:true});
      timer = setTimeout(check, 65);
    });
  }
  function stopJump() {
    const job = locating;
    if (!job) return;
    locating = null;
    job.controller.abort();
    clearRequest(job);
  }
  // Use ChatGPT's real pagination boundary, never a guessed pixel for the
  // destination. Proceed only when observed message IDs approach the target.
  function historyRange(ordinals, box, localOnly=false) {
    const slots=new Map();
    for (const node of sourceNodes()) {
      const slot=node.closest('[data-virtualized-turn]');
      if (!slot || scroller(node)!==box || !visible(slot)) continue;
      for (const id of messageIds(node)) {
        if (!ordinals.has(id)) continue;
        const value=ordinals.get(id);
        const r=slots.get(slot)??{first:Infinity,last:-1,firstSlot:slot,lastSlot:slot};
        r.first=Math.min(r.first,value);
        r.last=Math.max(r.last,value);
        slots.set(slot,r);
      }
    }
    const merge=(a,b)=>{
      if (!a) return {...b};
      if (b.first<a.first) {a.first=b.first;a.firstSlot=b.firstSlot;}
      if (b.last>a.last) {a.last=b.last;a.lastSlot=b.lastSlot;}
      return a;
    };
    if (!localOnly) return [...slots.values()].reduce(merge,null);
    // A sticky newest turn can stay mounted tens of thousands of pixels
    // away. Its ID must not make a distant gap look like loaded history.
    const geometry=[...slots.values()].map(r=>({r,rect:r.firstSlot.getBoundingClientRect()}))
      .filter(x=>x.rect.height>0).sort((a,b)=>a.rect.top-b.rect.top);
    const gap=Math.max(1000,box.clientHeight*1.4), groups=[];
    for (const {r,rect} of geometry) {
      const last=groups.at(-1);
      if (!last || rect.top-last.bottom>gap) groups.push({top:rect.top,bottom:rect.bottom,r:{...r}});
      else {last.bottom=Math.max(last.bottom,rect.bottom);merge(last.r,r);}
    }
    const middle=viewportTop(box)+box.clientHeight/2;
    const distance=g=>Math.max(g.top-middle,middle-g.bottom,0);
    const nearest=groups.sort((a,b)=>distance(a)-distance(b));
    if (nearest.length>1 && distance(nearest[0])===distance(nearest[1])) return null;
    return nearest[0]?.r ?? null;
  }
  async function loadHistory(job, active, box, nativeConfirmed=false) {
    const order = new Map(rows().map((r,i)=>[r.id,i]));
    const wanted = order.get(job.id);
    let range = historyRange(order,box,nativeConfirmed);
    if (wanted===undefined || !range || route()?.share) return null;
    const directionFor = r => wanted<r.first ? -1 : wanted>r.last ? 1 : 0;
    let direction=directionFor(range), turned=false, reanchored=false;
    if (!direction || (!nativeConfirmed && (wanted===range.first-1 || wanted===range.last+1))) return null;
    const started=performance.now(), visited=new Set();
    // A large conversation can span more than seven real history pages.
    // Allow that only while each move proves progress toward the target.
    for (let step=0; step<maxHistorySteps; step++) {
      const remaining=historyBudgetMs-(performance.now()-started);
      const signature=[direction,range.first,range.last,Number(reanchored)].join(':');
      if (remaining<1300 || visited.has(signature)) break;
      visited.add(signature);
      if (!active() || !box.isConnected) return null;
      const before=range, earlier=direction===-1, beforeHeight=box.scrollHeight;
      // Backfill earlier pages at the host's top edge. After backfill may
      // overshoot, advance just past the measured last rendered turn; jumping
      // to the whole scroll area's bottom would reopen the newest page.
      const edge=earlier?0:limit(box,box.scrollTop+
        before.lastSlot.getBoundingClientRect().bottom-viewportTop(box)-120);
      if (Math.abs(box.scrollTop-edge)<=2) return null;
      job.motion='history';
      job.historySteps=step+1;
      status.dataset.historySteps=String(job.historySteps);
      teleport(box,edge);
      const movedAt=performance.now();
      let proposal=null, candidateKey='', stableAt=0, exact=null, contentProgress=false;
      const progressed=await waitForView(job.controller.signal,Math.min(6200,remaining),()=>{
        if (!active()) return true;
        const hit=target(job.id,job.role);
        exact=hit?{hit}:adjacentBoundary(job.id);
        const current=historyRange(order,box,nativeConfirmed);
        const advance=current&&(earlier?current.first<before.first:current.last>before.last);
        contentProgress=earlier&&!reanchored&&current&&current.first<=before.first&&
          box.scrollHeight-beforeHeight>240&&box.scrollTop>100;
        // The host can expose a different slice at scrollTop zero before
        // it restores its anchor. Do not dispatch the next load in that gap.
        if (!exact && ((!advance&&!contentProgress) || (earlier&&box.scrollTop<=2))) {
          candidateKey='';return false;
        }
        const root=exact?.hit?scroller(exact.hit):exact?.box??box;
        if (!root?.isConnected) return false;
        const key=[!!exact?.hit,!!exact?.box,current?.first,current?.last,Math.round(root.scrollTop),root.scrollHeight].join(':');
        const now=performance.now();
        if (candidateKey!==key) {candidateKey=key;stableAt=now;return false;}
        if (now-stableAt<850 || now-movedAt<1300) return false;
        proposal=current;
        return true;
      });
      if (!active()) return null;
      // Mounted rows and loaded rows differ. After a prepend, ChatGPT may
      // restore a later scroll anchor even though the target entered its
      // native list. Re-check exact membership once without another scroll.
      if (!progressed) return {reprobe:true};
      if (exact) return exact;
      if (!proposal) return null;
      const advanced=earlier?proposal.first<before.first:proposal.last>before.last;
      if (!advanced&&!contentProgress) return null;
      reanchored=!advanced;
      range=proposal;
      const next=directionFor(range);
      if (!next) return {reprobe:true};
      if (next!==direction) {
        if (turned) return null;
        turned=true;
        direction=next;
      }
    }
    job.historyBudgetReached = true;
    return null;
  }
  // Observe the current, exact target. One corrective alignment is permitted
  // only after demonstrated bottom-follow has settled. No synthetic input,
  // layout masking, retries, or scrolling back to the original position.
  function watchTarget(job, active) {
    let baseline = null, bottomBase = null, prior = null, stableSince = 0;
    let followed = false, landed = null, visiblePosition=null, reflowed=false, neighborWatch=null;
    const ready = waitForView(job.controller.signal,historyBudgetMs+20000,() => {
      if (!active()) return true;
      const now = performance.now();
      if (job.dispatchedAt && now-job.dispatchedAt>=7200) return true;
      const node = target(job.id,job.role);
      const box = node && scroller(node);
      if (!box?.isConnected || !owns(box,node)) {
        if (prior?.visible && job.dispatchedAt) job.lostVisibility = true;
        if (job.motion==='native' && job.dispatchedAt && job.safeToCorrect && !job.mountBridge) {
          const near=adjacentBoundary(job.id);
          if (!near) neighborWatch=null;
          else if (neighborWatch?.box!==near.box || Math.abs(neighborWatch.aim-near.aim)>2 ||
              Math.abs(neighborWatch.scroll-near.box.scrollTop)>2 || neighborWatch.height!==near.box.scrollHeight) {
            neighborWatch={...near,scroll:near.box.scrollTop,height:near.box.scrollHeight,since:now};
          } else if (now-neighborWatch.since>=850 && active()) {
            job.mountBridge=true;
            job.motion='adjacent-turn';
            job.dispatchedAt=now;
            teleport(near.box,near.aim);
          }
        }
        baseline = bottomBase = prior = null;
        followed = false;
        return !!job.dispatchedAt && now-job.dispatchedAt>4500;
      }
      const offset = node.getBoundingClientRect().top - viewportTop(box);
      const current = {node,box,offset,scroll:box.scrollTop,height:box.scrollHeight,client:box.clientHeight,
        visible:messageOnScreen(node,box)};
      current.bottom = current.height-current.client-current.scroll <= 4;
      if (prior && prior.box !== box) job.containerChanged = true;
      if (prior?.visible && !current.visible && job.dispatchedAt) job.lostVisibility = true;
      const same = prior?.box === box && prior.node === node;
      if (!same) {bottomBase = null; followed = false;}
      if (current.visible) {visiblePosition=current;reflowed=false;}
      else if (job.dispatchedAt && job.lostVisibility && visiblePosition?.node===node &&
          visiblePosition.box===box && Math.abs(current.scroll+offset-visiblePosition.scroll-visiblePosition.offset)>24) {
        reflowed=true;
      }
      if (job.motion !== 'none' && current.bottom && !job.recovered) {
        if (!bottomBase || current.client!==bottomBase.client ||
            Math.abs(current.scroll+offset-bottomBase.scroll-bottomBase.offset)>5) {
          bottomBase = current;
          followed = false;
        } else if (current.scroll-bottomBase.scroll>24 && current.height-bottomBase.height>24) {
          followed = true;
        }
      } else {
        bottomBase = null;
        followed = false;
      }
      const stable = same && baseline && baseline.visible===current.visible &&
        Math.abs(baseline.offset-offset)<=2 && Math.abs(baseline.scroll-current.scroll)<=2 &&
        Math.abs(baseline.height-current.height)<=2 && baseline.client===current.client;
      prior = current;
      if (!stable) {baseline = current; stableSince = now; return false;}
      if (!job.dispatchedAt) return false;
      // A native scroll can stop at a tall previous turn although the
      // exact requested body is now fully mounted just outside the viewport.
      if (job.motion !== 'none' && job.safeToCorrect &&
          ((followed && current.bottom) || job.motion==='adjacent-turn' || job.motion==='native' || reflowed) && !job.recovered &&
          !current.visible && now-stableSince>=1650 && active()) {
        const aim = center(node,box);
        if (Math.abs(aim-current.scroll)>2) {
          job.recovered = true;
          teleport(box,aim);
          baseline = bottomBase = prior = null;
          followed = false;
        }
        return false;
      }
      if (!current.visible && !followed && now-job.dispatchedAt>4500) return true;
      if (!current.visible || now-Math.max(stableSince,job.dispatchedAt)<2500) return false;
      landed = node;
      return true;
    });
    return ready.then(ok=>ok && active() ? landed : null);
  }
  async function jump(id) {
    if (path() !== currentPath || locating?.id === id) return;
    const role = rows().find(row => row.id === id)?.role;
    if (!role) return;
    stopJump();
    clearMark();
    clearPreview();
    selected = '';
    const from = currentPath;
    const job = locating = {id,role,token:crypto.randomUUID(),controller:new AbortController(),
      motion:'none',native:'not-checked',lostVisibility:false,containerChanged:false};
    const active = () => locating === job && path() === from && !panel.hidden && host.isConnected;
    const fail = reason => {
      unavailableId = id;
      jumpState = failed;
      job.result = reason;
    };
    document.documentElement.setAttribute(requestAttr,job.token);
    delete status.dataset.historySteps;
    jumpState = finding;
    render();
    const observation = watchTarget(job,active);
    try {
      let hit = target(id,role);
      if (!hit && !sourceNodes().length) {
        await waitForView(job.controller.signal,4500,() => !active() || sourceNodes().length > 0);
        if (!active()) return;
        hit = target(id,role);
      }
      if (hit) {
        const box = scroller(hit);
        if (!box) {fail('no-viewport'); return;}
        if (!messageOnScreen(hit,box)) {
          job.motion = 'mounted';
          teleport(box,center(hit,box));
        }
      } else {
        // One native dispatch only. An unavailable adapter can use an exact
        // DOM placeholder, but never guesses a rank or a scroll coordinate.
        const probe = await nativePosition(job,'probe',from);
        if (!active()) return;
        job.native = probe.code;
        hit = target(id,role);
        if (hit) {
          const box = scroller(hit);
          if (!box) {fail('no-viewport'); return;}
          if (!messageOnScreen(hit,box)) {
            job.motion = 'mounted';
            teleport(box,center(hit,box));
          }
        } else {
          const box = scroller(sourceNodes()[0]);
          const slot = box && placeholder(id,box);
          const adjacent = !slot && adjacentBoundary(id);
          if (slot) {
            job.motion = 'exact-slot';
            teleport(box,center(slot,box));
          } else if (adjacent) {
            job.motion = 'adjacent-turn';
            teleport(adjacent.box,adjacent.aim);
          } else if (probe.code === 'available') {
            job.motion = 'native';
            job.native = (await nativePosition(job,'jump',from)).code;
          } else if (box && probe.code!=='ambiguous') {
            const arrival=await loadHistory(job,active,box);
            if (!active()) return;
            if (arrival?.hit) {
              const viewport=scroller(arrival.hit);
              if (!viewport?.isConnected) {fail('no-viewport'); return;}
              if (!messageOnScreen(arrival.hit,viewport)) teleport(viewport,center(arrival.hit,viewport));
            } else if (arrival?.box) {
              job.motion='adjacent-turn';
              teleport(arrival.box,arrival.aim);
            } else if (arrival?.reprobe) {
              const fresh=await nativePosition(job,'probe',from);
              if(!active())return;
              job.native=fresh.code;
              if (fresh.code!=='available') {fail('unavailable'); return;}
              job.motion='native';
              job.native=(await nativePosition(job,'jump',from)).code;
            } else {fail(job.historyBudgetReached ? 'history-budget' : 'unavailable'); return;}
          } else {fail('unavailable'); return;}
        }
      }
      if (!active()) return;
      job.dispatchedAt = performance.now();
      job.safeToCorrect = job.motion !== 'native' || job.native === 'dispatched';
      clearRequest(job);
      let landed = await observation;
      if (!active()) return;
      if (!landed && job.motion==='native' && !job.historySteps && !job.recovered &&
          job.native==='dispatched' && !target(id,role)) {
        // The native promise can resolve while only neighboring turns are
        // mounted. Do not dispatch it again: use their real measured edge.
        const box=scroller(sourceNodes()[0]);
        job.dispatchedAt=0;
        const arrival=box?.isConnected && await loadHistory(job,active,box,true);
        if (!active()) return;
        if (arrival?.hit || arrival?.box) {
          const next=watchTarget(job,active);
          if (arrival.hit) {
            const viewport=scroller(arrival.hit);
            job.motion='history';
            if (viewport?.isConnected && !messageOnScreen(arrival.hit,viewport))
              teleport(viewport,center(arrival.hit,viewport));
          } else {
            job.motion='adjacent-turn';
            teleport(arrival.box,arrival.aim);
          }
          job.dispatchedAt=performance.now();
          landed=await next;
          if (!active()) return;
        }
      }
      if (!landed) {fail(job.lostVisibility ? 'lost-visibility' : 'unconfirmed'); return;}
      selected = id;
      highlight(landed);
      jumpState = found;
      job.result = 'stable';
    } finally {
      job.controller.abort();
      clearRequest(job);
      if (locating === job) {
        locating = null;
        if (path() === from) {
          // Per-tab, latest result only. No IDs, text, URL, storage or upload.
          status.dataset.motion = job.motion;
          status.dataset.native = ['available','dispatched','not-in-list','unsupported','ambiguous','cancelled'].includes(job.native) ? job.native : 'not-checked';
          status.dataset.result = job.result || 'cancelled';
          status.dataset.containerChanged = String(job.containerChanged);
          status.dataset.recovered = String(!!job.recovered);
          status.dataset.mountBridge = String(!!job.mountBridge);
          render();
        }
      }
    }
  }
  function cancelJump(event) {
    if (!event.isTrusted || event.composedPath().includes(host)) return;
    if (locating) {
      stopJump();
      jumpState = null;
      render();
    }
  }
  toggle.onclick = () => panel.hidden ? open() : close(true);
  $('close').onclick = () => close(true);
  $('see-preview').onclick = () => {
    const row = index?.find(row => row.id === unavailableId);
    if (!row?.body) return;
    $('excerpt').lastChild.textContent = row.body;
    $('excerpt').hidden = false;
    $('excerpt').lastChild.scrollTop = 0;
    $('excerpt').lastChild.focus({preventScroll:true});
  };
  $('stop').onclick = () => {
    const id = locating?.id;
    stopJump();
    jumpState = null;
    render();
    (id && list.querySelector(`button[data-id="${CSS.escape(id)}"]`) || search).focus({preventScroll:true});
  };
  $('refresh').onclick = () => {
    closeSummary(false);
    stopJump(); clearPreview(); refreshDom(); jumpState = null; void loadIndex();
  };
  search.oninput = render;
  $('filters').onclick = event => {
    const button = event.target.closest('button[data-role]');
    if (!button) return;
    filter = button.dataset.role;
    render();
  };
  // Clip the paint of incomplete lines, not the scroll box or its contents.
  // The scrollbar, selection, keyboard scrolling and every line stay available.
  function syncSummaryLines() {
    if (!summaryFor || panel.hidden) return;
    const style = getComputedStyle(summaryBody), line = parseFloat(getComputedStyle(summaryText).lineHeight);
    const gutter = parseFloat(style.paddingTop) || 0;
    const height = summaryText.offsetHeight;
    const top = Math.max(0, summaryBody.scrollTop - gutter);
    const bottom = Math.min(height, summaryBody.scrollTop + summaryBody.clientHeight - gutter);
    let start = 0, end = 0;
    if (line > 0 && summaryBody.scrollHeight > summaryBody.clientHeight) {
      const firstWholeLine = Math.ceil(Math.max(0,top - 0.25) / line) * line;
      const lastWholeLine = bottom >= height - 0.25 ? height : Math.floor((bottom + 0.25) / line) * line;
      if (lastWholeLine - firstWholeLine >= line - 0.25) {
        start = firstWholeLine;
        end = Math.max(0,height - lastWholeLine);
      }
    }
    for (const [side,value] of [['start',start],['end',end]]) {
      const key = '--line-cut-' + side, length = value + 'px';
      if (summaryText.style.getPropertyValue(key) !== length) summaryText.style.setProperty(key,length);
    }
  }
  const summaryResize = new ResizeObserver(syncSummaryLines);
  summaryResize.observe(summaryBody);
  summaryResize.observe(summaryText);
  summaryBody.addEventListener('scroll', syncSummaryLines, {passive:true});
  function closeSummary(focus) {
    if (!summaryFor) return;
    const id = summaryFor;
    summaryFor = '';
    delete panel.dataset.summaryOpen;
    $('summary-view').hidden = true;
    summaryText.textContent = '';
    list.scrollTop = summaryListY;
    updateOutlineScroll();
    updateSummaryButtons(true);
    if (focus) (list.querySelector(`button[data-summary-id="${CSS.escape(id)}"]:not([hidden])`) || search).focus({preventScroll:true});
  }
  $('summary-back').onclick = () => closeSummary(true);
  list.onclick = event => {
    const action = event.target.closest('button[data-summary-id]');
    if (action) {
      const row = rows().find(value => value.id === action.dataset.summaryId);
      if (!row) return;
      summaryListY = list.scrollTop;
      summaryFor = row.id;
      panel.dataset.summaryOpen = '';
      $('summary-view').hidden = false;
      summaryText.textContent = row.fullLabel || row.label;
      summaryBody.scrollTop = 0;
      syncSummaryLines();
      summaryBody.focus({preventScroll:true});
      return;
    }
    const button = event.target.closest('button[data-id]');
    if (button) void jump(button.dataset.id);
  };
  shadow.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !panel.hidden) {
      event.stopPropagation();
      if (summaryFor) closeSummary(true);
      else close(true);
    }
  });

  let observedEditor;
  const editorResize = new ResizeObserver(() => queue());
  function syncPage() {
    if (!host.isConnected) return;
    localize();
    if (currentPath !== path()) {
      close();
      clearMark();
      currentPath = path();
      index = null; processOnly.clear(); dom.clear(); selected = ''; filter = 'all'; search.value = ''; state = null;
      list.replaceChildren(); renderKey = '';
    }
    const editor = document.querySelector('[data-archive-owned="editor-workbench"][data-mode]');
    if (editor !== observedEditor) {
      editorResize.disconnect();
      observedEditor = editor;
      if (editor) editorResize.observe(editor);
    }
    const sidebar = document.querySelector('[data-archive-owned="fast-text"]:not([hidden])');
    const split = editor?.dataset.mode === 'split', full = editor?.dataset.mode === 'full';
    const edge = split ? editor.getBoundingClientRect().left : sidebar ? innerWidth - 372 : innerWidth;
    const enabled = !!route() && !full && edge >= 280;
    host.hidden = !enabled;
    if (!enabled && !panel.hidden) close();
    host.style.setProperty('--outline-right', `${Math.max(16, innerWidth - edge + 16)}px`);
    const root = document.documentElement;
    const preference = root.dataset.theme;
    const isDark = preference === 'dark' || (preference !== 'light' &&
      (root.classList.contains('dark') || (!root.classList.contains('light') && theme.matches)));
    host.classList.toggle('dark', isDark);
    if (!panel.hidden) {refreshDom(); render();}
  }
  function queue() {
    if (!frame && host.isConnected) frame = setTimeout(() => {frame = 0; syncPage();}, 75);
  }
  // Listen for SPA/split changes while collapsed; read message bodies only
  // while the user has the outline expanded. Coalesce streaming mutations.
  const observer = new MutationObserver(records => {
    if (!host.isConnected) {observer.disconnect(); editorResize.disconnect(); outlineResize.disconnect(); summaryResize.disconnect(); return;}
    if (currentPath !== path() || !panel.hidden || records.some(record =>
      record.target === document.documentElement ||
      /^(editor-workbench|fast-text)$/.test(record.target.dataset?.archiveOwned || '') ||
      [...record.addedNodes, ...record.removedNodes].some(node => node.dataset?.archiveOwned)
    )) queue();
  });
  observer.observe(document.documentElement, {childList:true, subtree:true, characterData:true, attributes:true, attributeFilter:['class','data-theme','hidden','aria-hidden','data-mode','data-message-author-role','data-message-id','data-chatgpt-search-message-ids','data-chatgpt-selection-message-id','data-turn','data-user-message-bubble','data-chatgpt-assistant-response','data-markdown-text-style','data-message-content']});
  for (const event of ['resize','popstate','pageshow']) addEventListener(event, queue);
  for (const event of ['wheel','pointerdown','keydown','touchstart']) addEventListener(event, cancelJump, {capture:true,passive:true});
  theme.addEventListener('change', queue);
  syncPage();
})();

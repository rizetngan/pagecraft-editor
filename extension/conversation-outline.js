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
  const excluded = '[hidden],[inert],[aria-hidden="true"],[data-archive-owned]';
  const text = value => String(value ?? '').replace(/\s+/g, ' ').trim();
  const path = () => location.pathname;
  // Project chat URLs may acquire or replace a display slug after hydration.
  // Preserve the job only across aliases of the exact same conversation ID.
  const routeKey = value => { const m=String(value||'').match(/^\/(?:g\/[\w-]+\/)?(c|share)\/([\w-]+)\/?$/);return m?m[1]+':'+m[2]:''; };
  const sameConversation = (a,b) => {const key=routeKey(a);return !!key&&key===routeKey(b);};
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
    // ChatGPT's upload-only questions can have a unique search-unit ID
    // with no text bubble at all. Its explicit user-unit marker and real
    // visible media are independent evidence of the original message.
    // A toolbar icon, empty placeholder, or another message's media is not.
    const isUserUnit = node => [node.getAttribute('data-chatgpt-search-unit-key'),
      node.getAttribute('data-content-search-unit-key')].some(key=>key?.endsWith(':user'));
    const realMedia = node => visible(node)&&scoped(node)&&
      !node.closest('[data-markdown-copy=exclude],[role=toolbar]')&&
      node.getBoundingClientRect().width>8&&node.getBoundingClientRect().height>8;
    // A document-only or other non-image attachment is a real user message
    // too. Require the unique explicit user unit above, a visible native
    // resource card (or explicit attachment identity), and visible file
    // metadata. Never promote ordinary action buttons, empty upload
    // placeholders or content from a neighboring assistant response.
    const realAttachment = node => {
      if(!realMedia(node))return false;
      const rect=node.getBoundingClientRect();
      if(rect.width<24||rect.height<24)return false;
      const nativeCard=node.tagName==='BUTTON'&&node.classList.contains('peer/resource-card')&&
        node.getAttribute('aria-busy')==='false'&&!!text(node.getAttribute('aria-label'));
      if(nativeCard)return [...(node.parentElement?.children||[])].some(meta=>
        meta!==node&&realMedia(meta)&&!!text(meta.innerText));
      const identity=node.getAttribute('data-file-id')||node.getAttribute('data-attachment-id');
      return !!identity&&!!text(node.innerText||node.getAttribute('aria-label'));
    };
    if (!candidates.length && isUserUnit(el) &&
        ([...el.querySelectorAll('img,video,audio')].some(media=>realMedia(media)&&
          (media.tagName!=='IMG'||media.getAttribute('aria-hidden')!=='true')) ||
         [...el.querySelectorAll('button[aria-label][aria-busy],[data-file-id],[data-attachment-id]')].some(realAttachment))) {
      candidates.push(el);
    }
    const roles = new Set();
    const addRole = node => {
      const explicit = normalizeRole(node.getAttribute('data-message-author-role')) ||
        normalizeRole(node.getAttribute('data-turn'));
      if (explicit) roles.add(explicit);
      if (node.matches(userBody) || isUserUnit(node)) roles.add('user');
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
  // Normalize the host's scroll coordinate to distance from the visual top.
  // In a column-reverse scroll root the native bottom is 0, and historical
  // messages are reached with negative scrollTop. Never apply that conversion
  // to PageCraft's own outline or summary scrollers.
  const extent = box => Math.max(0, box.scrollHeight - box.clientHeight);
  const reverseRoot = box => box !== document.scrollingElement &&
    getComputedStyle(box).flexDirection === 'column-reverse';
  const position = box => (reverseRoot(box) ? extent(box) : 0) + box.scrollTop;
  const absoluteTop = (el, box) => position(box) + el.getBoundingClientRect().top - viewportTop(box);
  const limit = (box, y) => Math.max(0, Math.min(extent(box), Math.round(y)));
  function teleport(box, y) {
    const top = limit(box,y) - (reverseRoot(box) ? extent(box) : 0);
    box.scrollTo({top,left:box.scrollLeft,behavior:'instant'});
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
  const protectedNotice = () => t('side.outline.protected');
  const openedNotice = () => t('side.outline.openedTab');
  const shareNotice = () => t('side.outline.shareUnsupported');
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
    #stop,#see-preview,#open-protected{margin-right:9px;padding:4px 7px;border-radius:7px;background:var(--soft);color:var(--accent);white-space:normal;overflow-wrap:anywhere;max-width:calc(100% - 20px)}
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
    <div id="more" hidden><svg aria-hidden="true" viewBox="0 0 16 16"><path d="m4.5 6.5 3.5 3.5 3.5-3.5"/></svg><span></span></div><div id="progress" hidden><div id="status" role="status" aria-live="polite"></div><button type="button" id="stop" hidden></button><button type="button" id="see-preview" hidden></button><button type="button" id="open-protected" hidden></button></div><section id="excerpt" hidden><p></p><pre tabindex="0"></pre></section>
    <section id="summary-view" hidden><button type="button" id="summary-back"><svg aria-hidden="true" viewBox="0 0 16 16"><path d="m9.5 4-4 4 4 4"/></svg><span></span></button><div id="summary-body" tabindex="0"><p id="summary-text"></p></div></section></section>`;
  document.documentElement.append(host);
  const $ = id => shadow.getElementById(id);
  const toggle = $('toggle'), panel = $('panel'), search = $('search'), list = $('rows'), status = $('status');
  status.dataset.protocol='native-speed-v27';
  try{status.dataset.version=globalThis.chrome?.runtime?.getManifest()?.version_name||'1.14.27';}catch{status.dataset.version='1.14.27';}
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
    $('open-protected').textContent = t('side.outline.openProtected');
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
  let protectedTarget = null, unavailableId = '', fetcher = null, locating = null, state = null, jumpState = null, renderKey = '', frame = 0;
  let markTimer = 0, marked = null;
  let lastPageStarted=-Infinity;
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
    $('stop').hidden = !locating || (jumpState !== finding && locating.kind!=='initialize');
    $('open-protected').hidden = !protectedTarget || !!locating;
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
    if (sameConversation(path(),currentPath)) dom = fresh;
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
  // A native document load may expose only the currently materialized
  // turns or time out while fetching the full conversation. Keep the
  // same-chat directory metadata from the one-shot handoff until a new
  // complete index can replace it; never persist full message bodies.
  async function loadIndex({preserveKnown=false}={}) {
    const known=preserveKnown&&index?.length?index:null;
    let complete=false;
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
      if (fetcher !== controller || !sameConversation(from,path()) || controller.signal.aborted) return;
      const seen = new Set();
      processOnly=nonAnswerRecordIds(data.raw);
      const incoming = data.messages.filter(row => normalizeRole(row.role) && row.id && !processOnly.has(row.id) && !seen.has(row.id) && seen.add(row.id))
        .map(row => {
          const fullLabel = text(row.summary || row.md);
          return {id: row.id, role: row.role, label: fullLabel.slice(0,150), fullLabel, body: String(row.md || row.summary || '')};
        });
      const knownIds=new Set((known||[]).map(row=>row.id));
      if(known&&incoming.length<known.length&&incoming.every(row=>knownIds.has(row.id))){
        const fresh=new Map(incoming.map(row=>[row.id,row]));
        index=known.map(row=>fresh.get(row.id)||row);
      }else{index=incoming;complete=true;}
    } catch {
      // The live page is still navigable if the existing conversation reader
      // fails. Do not disclose request details or show stale results.
      if (fetcher === controller && sameConversation(from,path())) index = known||index||null;
    } finally {
      clearTimeout(timeout);
      if (fetcher === controller) {
        fetcher = null;
        state = complete ? null : partial;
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
    if (!sameConversation(path(),currentPath)) return;
    refreshDom();
    hintDismissed = list.scrollTop > 1;
    panel.hidden = false;
    toggle.setAttribute('aria-expanded','true');
    render();
    search.focus({preventScroll: true});
    void loadIndex({preserveKnown:true});
  }

  function clearPreview() {
    protectedTarget = null;
    unavailableId = '';
    $('excerpt').hidden = true;
    $('excerpt').lastChild.textContent = '';
  }
  // Same native message-ID route for every standard ChatGPT conversation.
  // No historical scroll harvesting, guessed offsets or repeated requests.
  const sendDirect = message => {
    try {
      const call=globalThis.chrome?.runtime?.sendMessage?.(message);
      return Promise.resolve(call).catch(()=>null);
    } catch {return Promise.resolve(null);}
  };
  const nativePath = () => /^\/(?:g\/[\w-]+\/)?c\/[\w-]+\/?$/.test(path());
  // Historical writing blocks render their saved answer in a live
  // contenteditable textbox. Its text is not an unsent composer draft.
  // Still preserve any native writing block the user actually edits during
  // this document's lifetime, since navigating could interrupt autosave.
  const writingSurface = '[data-oai-writing-block-surface]';
  let nativeWritingEdited = false;
  for (const event of ['beforeinput','input','compositionstart']) {
    document.addEventListener(event,e=>{
      if (e.isTrusted && e.target instanceof Element && e.target.closest(writingSurface)) nativeWritingEdited=true;
    },true);
  }
  function protectionNeeded() {
    if(nativeWritingEdited) return true;
    // Read presence only: never copy, serialize, clear, submit or restore
    // a user's ChatGPT input. The alternative tab uses the exact same route.
    if(document.querySelector('[data-archive-owned="editor-workbench"],iframe[data-archive-owned="print"]')) return true;
    const sidebar=document.querySelector('[data-archive-owned="fast-text"]');
    if(sidebar && (!sidebar.hidden || sidebar.shadowRoot?.getElementById('stop')?.disabled===false))return true;
    if([...document.querySelectorAll('[data-archive-owned="fast-text-ask"]')].some(visible))return true;
    if([...document.querySelectorAll('[data-testid="stop-button"],button[aria-label="Stop streaming"],button[aria-label="Stop generating"],button[aria-label="停止生成"],[data-talvt-turn-state="in_progress"]')].some(visible))return true;
    const inputs=[...document.querySelectorAll('#prompt-textarea,textarea[name="prompt-textarea"],[data-composer-markdown][contenteditable="true"],form[data-chatgpt-composer] [contenteditable="true"],[data-type="unified-composer"] [contenteditable="true"],[contenteditable="true"][role="textbox"]')]
      .filter(e=>!e.closest('[data-archive-owned]')&&!e.closest(writingSurface)&&(visible(e)||e.matches('#prompt-textarea,textarea[name="prompt-textarea"]')));
    if(inputs.some(e=>String(e.value ?? e.textContent ?? '').replace(/[\u200B-\u200D\uFEFF]/g,'').trim()))return true;
    // Attachment-only drafts and an in-progress native edit are not text.
    if(inputs.some(e=>e.querySelector('img,video,audio,[data-file-id],[data-attachment-id]')))return true;
    const forms=new Set([...document.querySelectorAll('form[data-chatgpt-composer],[data-type="unified-composer"],[data-composer-surface="true"]')].filter(visible));
    for(const e of inputs) {
      const scope=e.closest('form,[data-type="unified-composer"],[data-composer-surface="true"]');
      if(scope&&visible(scope))forms.add(scope);
    }
    for(const form of forms){
      if([...form.querySelectorAll('input[type="file"]')].some(e=>e.files?.length))return true;
      if([...form.querySelectorAll('[data-attachment-id],[data-file-id],[data-testid*="attachment-preview"],[data-testid*="file-preview"],[data-testid*="remove-attachment"],img,video,audio')].some(visible))return true;
      // An enabled submit affordance with no text is evidence of an upload
      // or native composer state we cannot safely reconstruct.
      if([...form.querySelectorAll('#composer-submit-button,[data-testid="send-button"]')].some(e=>visible(e)&&!e.disabled&&e.getAttribute('aria-disabled')!=='true'&&
          (e.id!=='composer-submit-button'||e.matches('[data-testid="send-button"]')||/send|\u53d1\u9001|\u50b3\u9001/i.test(e.getAttribute('aria-label')||'')))) return true;
    }
    return false;
  }
  function stopJump() {
    const job=locating;
    if(!job)return;
    locating=null;
    job.controller.abort();
    job.cover?.remove();
    if(job.mode==='native-host'&&document.documentElement.getAttribute(requestAttr)===job.token)document.documentElement.removeAttribute(requestAttr);
    if(job.token&&!job.resumed&&job.mode!=='native-host')void sendDirect({type:'outline:direct-cancel',token:job.token});
  }
  function settleResult(job,result) {
    if(locating!==job)return;
    locating=null;
    job.controller.abort();
    job.cover?.remove();
    if(job.mode==='native-host'&&document.documentElement.getAttribute(requestAttr)===job.token)document.documentElement.removeAttribute(requestAttr);
    if(!sameConversation(path(),job.path))return;
    status.dataset.motion=job.mode==='native-host'?'native-host':job.mode==='inpage'?'inpage-virtual':job.mode==='mounted'?'mounted-direct':'native-route';
    status.dataset.native=job.mode==='native-host'?'host-list':job.mode==='inpage'?'none':job.mode==='mounted'?'mounted':'direct';
    status.dataset.result=result;
    status.dataset.recovered=String(!!job.adjusted);
    if(result==='stable'){selected=job.id;jumpState=found;}
    else if(result==='cancelled'){jumpState=null;}
    else {unavailableId=job.id;jumpState=failed;}
    render();
  }
  function recordFor(job) {
    // Only text already displayed in the outline, not complete messages,
    // unsent input, full summaries or editor content. The worker stores this
    // in its short-lived same-origin, same-conversation per-tab handoff.
    const indexSnapshot=index?.map(({id,role,label})=>({id,role,label:text(label).slice(0,150)}));
    return {path:path(),id:job.id,role:job.role,token:job.token,filter,
      query:search.value,listY:list.scrollTop,indexSnapshot};
  }
  // A message that is already materialized has the same exact-ID proof
  // as a restored native route. Navigate within the current document instead
  // of reloading all of ChatGPT; this prevents avoidable page flashes.
  function jumpMounted(job,node) {
    const initialBox=scroller(node);
    if(!initialBox?.isConnected||!owns(initialBox,node))return false;
    job.mode='mounted';
    status.dataset.motion='mounted-direct';
    const aim=center(node,initialBox);
    if(Math.abs(aim-position(initialBox))>2)teleport(initialBox,aim);
    verifyLocation(job);
    return true;
  }
  // The host can remeasure and recycle a virtualized turn seconds after it
  // first appears. Keep one exact-target convergence state machine for both
  // native loading and mounted jumps; do not declare success while the
  // browser is still settling. User navigation cancels all corrections.
  function verifyLocation(job) {
    const native=job.mode!=='mounted';
    const started=performance.now(), arrivalDeadline=started+(native?30000:6000);
    const quietWindow=native?7000:3000;
    let firstVisible=0,prior=null,stableSince=0,lastGood=null;
    let localPrior=null,localSince=0,lastRangeCheck=0,lastRecovery=0,recoveries=0;
    let timer=0,frame=0,watchedBox=null,watchedSegment=null,observer=null;
    const alive=()=>locating===job&&!job.controller.signal.aborted&&sameConversation(path(),job.path)&&!panel.hidden;
    const cleanup=()=>{
      clearTimeout(timer);if(frame)cancelAnimationFrame(frame);
      watchedBox?.removeEventListener('scroll',wake);
      observer?.disconnect();watchedBox=null;watchedSegment=null;
    };
    function wake(){
      if(!alive())return;
      clearTimeout(timer);
      if(!frame)frame=requestAnimationFrame(()=>{frame=0;check();});
    }
    function watch(box,node){
      const segment=node.closest('[data-virtualized-turns-below],[data-virtualized-turns-above]');
      if(watchedBox===box&&watchedSegment===segment)return;
      watchedBox?.removeEventListener('scroll',wake);
      observer?.disconnect();watchedBox=box;watchedSegment=segment;
      watchedBox.addEventListener('scroll',wake,{passive:true});
      if(typeof ResizeObserver==='function'){
        observer=new ResizeObserver(wake);observer.observe(box);
        if(segment)observer.observe(segment);
      }
    }
    job.controller.signal.addEventListener('abort',cleanup,{once:true});
    function correctDisplacement(node,box,now){
      if(!lastGood||recoveries>=2||now-lastRecovery<700)return false;
      // If the body is still mounted, its current exact geometry is strongest.
      if(node&&box?.isConnected&&owns(box,node)){
        const aim=center(node,box);
        if(Math.abs(aim-position(box))>2){
          teleport(box,aim);recoveries++;lastRecovery=now;job.adjusted=true;return true;
        }
      }else{
        // An unchanged measured extent plus a previously verified viewport
        // provides a bounded anchor when the host briefly recycles the node.
        const saved=lastGood.box;
        if(saved?.isConnected&&Math.abs(saved.scrollHeight-lastGood.height)<=2&&
            Math.abs(position(saved)-lastGood.scroll)>2&&
            lastGood.scroll>=0&&lastGood.scroll<=extent(saved)){
          teleport(saved,lastGood.scroll);recoveries++;lastRecovery=now;job.adjusted=true;return true;
        }
        // Otherwise recompute the adjacent native segment from actual IDs,
        // never reuse a pixel estimate after a layout-size change.
        const range=nearbyVirtualRange(job.id);
        if(range&&correctNearby(job,range)){
          recoveries++;lastRecovery=now;job.adjusted=true;return true;
        }
      }
      return false;
    }
    function check(){
      if(!alive()){cleanup();return;}
      const now=performance.now(),node=target(job.id,job.role),box=node&&scroller(node);
      const deadline=firstVisible?Math.min(started+(native?45000:18000),firstVisible+18000):arrivalDeadline;
      if(now>deadline){settleResult(job,'unavailable');return;}
      if(node&&box?.isConnected&&owns(box,node)){
        const r=node.getBoundingClientRect();
        const next={node,box,offset:r.top-viewportTop(box),scroll:position(box),height:box.scrollHeight,visible:messageOnScreen(node,box)};
        const stable=prior?.node===node&&prior.box===box&&prior.visible===next.visible&&
          Math.abs(prior.offset-next.offset)<=2&&Math.abs(prior.scroll-next.scroll)<=2&&Math.abs(prior.height-next.height)<=2;
        if(!stable){prior=next;stableSince=now;}
        if(next.visible){
          if(!firstVisible)firstVisible=now;
          lastGood=next;watch(box,node);
          if(stable&&now-stableSince>=quietWindow){
            highlight(node);settleResult(job,'stable');return;
          }
        }else if(lastGood&&correctDisplacement(node,box,now)){
          prior=null;stableSince=0;localPrior=null;
        }else if(!lastGood&&stable&&!job.adjusted&&now-stableSince>=1000){
          const aim=center(node,box);
          if(Math.abs(aim-next.scroll)>2){job.adjusted=true;teleport(box,aim);prior=null;stableSince=now;}
        }
      }else{
        prior=null;stableSince=0;
        if(lastGood&&correctDisplacement(null,null,now)){
          localPrior=null;localSince=now;
        }else if(native&&now-lastRangeCheck>=500&&now+2000<deadline&&(!lastGood||recoveries<2)){
          lastRangeCheck=now;
          const range=nearbyVirtualRange(job.id);
          const same=range&&localPrior&&range.box===localPrior.box&&range.segment===localPrior.segment&&
            range.lo.order===localPrior.lo.order&&range.hi.order===localPrior.hi.order&&
            Math.abs(range.scroll-localPrior.scroll)<=2&&Math.abs(range.extent-localPrior.extent)<=2;
          if(!same){localPrior=range;localSince=now;}
          else if(now-localSince>=(job.local?1400:2200)&&correctNearby(job,range)){
            localPrior=null;localSince=now;
            if(lastGood){recoveries++;lastRecovery=now;job.adjusted=true;}
          }
        }
      }
      timer=setTimeout(check,100);
    }
    check();
  }
  // A single initial pass through the host's normal preceding-page loader.
  // It never requests a guessed offset, searches another chat, or reloads.
  // Each successful page must add exact directory IDs; no progress stops.
  // The directory index and native rendered history are separate. Opening
  // the directory must never trigger history scans or move the conversation.
  // An unloaded selection requests only enough native pages to reach its ID.
  async function initializeHistory(initialTarget) {
    if(panel.hidden||locating||!index?.length||protectionNeeded()||!nativePath()||!initialTarget)return false;
    const expectedIds=Array.from(new Set(rows().map(r=>r.id))),from=currentPath;
    if(!expectedIds.includes(initialTarget))return false;
    const reading=[...readDom().values()].filter(r=>{const b=scroller(r.anchor),g=r.anchor.getBoundingClientRect();return b&&owns(b,r.anchor)&&g.height>0&&g.bottom>viewportTop(b)&&g.top<Math.min(innerHeight,viewportTop(b)+b.clientHeight);});
    const anchor=reading.sort((a,b)=>Math.abs(a.anchor.getBoundingClientRect().top)-Math.abs(b.anchor.getBoundingClientRect().top))[0];
    if(!anchor)return false;
    const anchorBox=scroller(anchor.anchor),anchorOffset=anchor.anchor.getBoundingClientRect().top-viewportTop(anchorBox);
    const job=locating={id:initialTarget,path:from,token:crypto.randomUUID(),controller:new AbortController(),mode:'native-host',kind:'initialize',pending:initialTarget};
    document.documentElement.setAttribute(requestAttr,job.token);
    const awake=()=>locating===job&&!job.controller.signal.aborted&&!panel.hidden&&sameConversation(from,path())&&!protectionNeeded();
    const bridge=(operation,id,inspectOnly=true)=>globalThis.PageCraftNativeRelay?.relay({document,window,conversationId:route()?.id,messageId:id,requestId:job.token,inspectOnly,operation,expectedIds,stopAtTarget:true,signal:job.controller.signal})||Promise.resolve({code:'unsupported'});
    const pause=ms=>new Promise(r=>setTimeout(r,ms));
    let outcome='unavailable',result;
    const showProgress=()=>{jumpState=()=>t('side.outline.initializing',result?.covered||0,expectedIds.length);render();if(job.cover)job.cover.textContent=jumpState();};
    try {
      let requested=job.pending;
      result=await bridge('coverage',requested);if(!awake())return false;
      if(result?.targetReady&&job.pending===requested){outcome='ready';return true;}
      if(!['partial','complete'].includes(result?.code))return false;
      const rect=anchorBox.getBoundingClientRect(),cover=job.cover=document.createElement('div');
      cover.dataset.archiveOwned='outline-history-initializing';
      Object.assign(cover.style,{position:'fixed',zIndex:'2147483599',left:Math.max(0,rect.left)+'px',top:Math.max(0,rect.top)+'px',width:Math.min(innerWidth,rect.width)+'px',height:Math.min(innerHeight,rect.height)+'px',background:host.classList.contains('dark')?'#212121':'#fff',color:host.classList.contains('dark')?'#eee':'#333',font:'14px system-ui,sans-serif',display:'grid',placeItems:'center',pointerEvents:'none'});
      document.documentElement.append(cover);showProgress();
      const deadline=performance.now()+240000;
      for(let i=0;i<40&&awake()&&performance.now()<deadline;i++){
        // A second selection while a native request is in flight supersedes
        // only the destination. Keep exactly one paging operation in flight.
        if(requested!==job.pending){
          requested=job.pending;result=await bridge('coverage',requested);if(!awake())return false;
        }
        if(result?.targetReady){outcome='ready';break;}
        if(result?.code!=='partial')break;
        // Do not increase the network cadence: keep the previous 5s floor
        // across cancellations, retries, and different selections.
        const remaining=5000-(performance.now()-lastPageStarted);
        if(remaining>0)await pause(remaining);
        if(!awake())return false;
        if(requested!==job.pending){requested=job.pending;result=await bridge('coverage',requested);if(!awake())return false;if(result?.targetReady){outcome='ready';break;}if(result?.code!=='partial')break;}
        const before=result.covered;lastPageStarted=performance.now();
        result=await bridge('page',requested,false);if(!awake())return false;
        status.dataset.initStepReason=result?.reason||result?.code||'unknown';
        status.dataset.initCovered=String(result?.covered??before);
        if(!['partial','complete'].includes(result?.code))break;
        if(result.targetReady&&requested===job.pending){outcome='ready';showProgress();break;}
        if(result.covered<=before&&requested===job.pending)break;
        showProgress();
      }
      if(!awake())return false;
      if(outcome!=='ready'){
        // If no exact target was loaded, restore the original reading anchor
        // before reporting a bounded failure, never claim a wrong message.
        const r=await bridge('locate',anchor.id,false);if(!awake())return false;
        if(r?.code==='dispatched'){
          const end=performance.now()+5000;while(awake()&&performance.now()<end){const node=target(anchor.id,anchor.role),box=node&&scroller(node);if(box&&owns(box,node)){const delta=node.getBoundingClientRect().top-viewportTop(box)-anchorOffset;if(Math.abs(delta)>2)teleport(box,position(box)+delta);break;}await pause(150);}
        }
      }
      return outcome==='ready';
    } finally {
      if(locating===job){
        const pending=job.pending,transfer=outcome==='ready'&&!panel.hidden?job.cover:null;
        if(transfer)job.cover=null;
        stopJump();jumpState=outcome==='ready'?null:()=>t('side.outline.initializationFailed');status.dataset.initialization=outcome;
        if(outcome!=='ready'){unavailableId=pending;status.dataset.result='unavailable';status.dataset.seekReason='initialization-incomplete';}
        render();
        if(outcome==='ready'&&!panel.hidden)void jump(pending,false,transfer,true);
      }else job.cover?.remove();
    }
  }
  // Retain one exact native-ID route; load older native pages only on demand.
  async function jump(id,inNewTab=false,inheritedCover=null,afterHydration=false) {
    if(!sameConversation(path(),currentPath)){inheritedCover?.remove();return;}
    if(locating?.kind==='initialize'){locating.pending=id;inheritedCover?.remove();return;}
    if(locating?.id===id){inheritedCover?.remove();return;}
    const ordered=rows(),row=ordered.find(r=>r.id===id);
    if(!row||!normalizeRole(row.role)){inheritedCover?.remove();return;}
    stopJump();clearMark();clearPreview();
    if(!nativePath()){inheritedCover?.remove();unavailableId=id;jumpState=shareNotice;render();return;}
    selected='';
    const job=locating={id,role:row.role,path:currentPath,token:crypto.randomUUID(),controller:new AbortController(),mode:'native-host',cover:inheritedCover};
    document.documentElement.setAttribute(requestAttr,job.token);
    jumpState=finding;status.dataset.motion='native-host';status.dataset.result='pending';delete status.dataset.fastReason;render();
    const active=()=>locating===job&&!job.controller.signal.aborted&&!panel.hidden&&sameConversation(path(),job.path);
    const wait=delay=>new Promise(resolve=>setTimeout(resolve,delay));
    const bridge=(inspectOnly,operation='locate')=>globalThis.PageCraftNativeRelay?.relay({document,window,conversationId:route()?.id,messageId:id,requestId:job.token,inspectOnly,operation,signal:job.controller.signal})||Promise.resolve({code:'unsupported',reason:'relay-unavailable'});
    const fail=reason=>{status.dataset.seekReason=reason;settleResult(job,reason==='cancelled'?'cancelled':'unavailable');};
    // The metadata index can arrive before GPT mounts its first live row.
    // Wait for native render readiness, never reload or issue more history
    // requests while waiting. Only read-only preflight is repeated.
    let response=await bridge(true);if(!active())return;
    const transient=new Set(['no-visible-host-scope','no-unique-list','ambiguous-host-scope']);
    const hostDeadline=performance.now()+12000;
    while(response?.code==='unsupported'&&transient.has(response.reason)&&active()&&performance.now()<hostDeadline){
      await wait(350);if(!active())return;
      response=await bridge(true);if(!active())return;
    }
    if(response?.code==='needs-hydration'){
      if(protectionNeeded()){fail('protected-cold');return;}
      // A click that precedes the initial index/coverage pass may start it.
      // Once attempted, never silently repage on each click.
      stopJump();if(!afterHydration){const started=await initializeHistory(id);if(started||locating||panel.hidden||!sameConversation(path(),job.path))return;}
      unavailableId=id;jumpState=()=>t('side.outline.initializationFailed');status.dataset.result='unavailable';status.dataset.seekReason='initialization-incomplete';render();return;
    }
    if(response?.code!=='ready'){fail(response?.reason||response?.code||'host-unavailable');return;}
    // Keep the original page intact, but hide intermediate virtualizer
    // geometry changes until the exact body has settled. The directory and
    // its cancel control stay accessible. No screenshot or alternate page.
    const mounted=target(id,row.role);
    const mountedBox=mounted&&scroller(mounted);
    if(!afterHydration&&mounted&&mountedBox?.isConnected&&owns(mountedBox,mounted)&&messageOnScreen(mounted,mountedBox)){
      // Already at the exact native message: no scroll operation or future
      // layout correction is introduced by this click.
      highlight(mounted);status.dataset.seekReason='already-visible';settleResult(job,'stable');return;
    }
    const reading=mounted||[...readDom().values()].map(r=>r.anchor).find(n=>{
      const b=scroller(n),r=n.getBoundingClientRect();
      return b&&owns(b,n)&&r.bottom>viewportTop(b)&&r.top<viewportTop(b)+b.clientHeight;
    });
    const root=reading&&scroller(reading);
    if(!root?.isConnected){fail('no-active-scroll-root');return;}
    const cover=job.cover=job.cover||document.createElement('div');
    cover.dataset.archiveOwned='outline-positioning';
    cover.setAttribute('role','status');
    cover.textContent=finding();
    Object.assign(cover.style,{position:'fixed',zIndex:'2147483599',background:host.classList.contains('dark')?'#212121':'#fff',color:host.classList.contains('dark')?'#eee':'#333',font:'14px system-ui,sans-serif',display:'grid',placeItems:'center',pointerEvents:'auto'});
    function placeCover(){
      const r=root.getBoundingClientRect(),top=Math.max(0,viewportTop(root)),
        left=Math.max(0,r.left),right=Math.min(innerWidth,r.right),
        bottom=Math.min(innerHeight,top+root.clientHeight);
      Object.assign(cover.style,{left:left+'px',top:top+'px',width:Math.max(0,right-left)+'px',height:Math.max(0,bottom-top)+'px'});
    }
    placeCover();if(!cover.isConnected)document.documentElement.append(cover);
    // Let the cover paint before the first host scroll. This is a visual
    // transaction, not an attempt to suppress or fake native geometry.
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    if(!active())return;
    const deadline=performance.now()+26000,quietMs=4500,fastQuietMs=1500;
    let prior=null,since=0,attempts=0,alignments=0,lastMove=0,missingSince=0,lastExactMove=0,measureAttempt=-1;
    // Real DOM mutations and resize events also reset the short stability
    // window; static SVG toolbar icons must not be mistaken for loading
    // content. The normal conservative window remains for rich live widgets,
    // active media, huge replies, and any unverified/adjusted geometry.
    let observedNode=null,observedAt=performance.now(),targetChanges=null,targetSizes=null;
    const stopObserving=()=>{targetChanges?.disconnect();targetSizes?.disconnect();};
    job.controller.signal.addEventListener('abort',stopObserving,{once:true});
    const observeTarget=(node,box)=>{
      if(node===observedNode)return;
      stopObserving();observedNode=node;observedAt=performance.now();
      targetChanges=new MutationObserver(()=>{observedAt=performance.now();});
      targetChanges.observe(node,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['src','width','height','style','aria-busy']});
      targetSizes=new ResizeObserver(()=>{observedAt=performance.now();});
      targetSizes.observe(node);targetSizes.observe(box);
    };
    const fastBlock=node=>{
      if(afterHydration)return 'hydrated-target';
      if(job.adjusted||attempts!==1)return 'corrected-target';
      if(document.fonts?.status==='loading')return 'loading-fonts';
      if(node.getBoundingClientRect().height>root.clientHeight*3)return 'very-long-body';
      if(root.querySelector('[aria-busy="true"],[data-talvt-turn-state="in_progress"]'))return 'busy-content';
      if(Array.from(root.querySelectorAll('img')).some(img=>!img.complete))return 'loading-image';
      if(Array.from(root.querySelectorAll('video')).some(v=>v.readyState<2))return 'loading-video';
      if(node.querySelector('iframe,canvas,[data-oai-writing-block-surface]'))return 'dynamic-widget';
      if(Array.from(node.querySelectorAll('svg')).some(svg=>{const r=svg.getBoundingClientRect();return r.width>=120&&r.height>=80;}))return 'large-graphic';
      return '';
    };
    async function dispatch(){
      attempts++;lastMove=performance.now();prior=null;since=0;
      const r=await bridge(false);
      return active()&&r?.code==='dispatched';
    }
    if(!await dispatch()){if(active())fail('host-failed');return;}
    while(active()&&performance.now()<deadline){
      placeCover();
      const now=performance.now(),node=target(id,row.role),box=node&&scroller(node);
      if(node&&box?.isConnected&&owns(box,node)){
        missingSince=0;
        if(messageOnScreen(node,box)){
          observeTarget(node,box);
          const r=node.getBoundingClientRect(),g=[r.top,r.height,position(box),box.scrollHeight,box.clientHeight];
          if(!prior||prior.node!==node||prior.box!==box||g.some((v,i)=>Math.abs(v-prior.g[i])>2)){
            since=now;prior={node,box,g};
          }
          if(now-since>=fastQuietMs&&now-observedAt>=fastQuietMs&&measureAttempt!==since){
            measureAttempt=since;
            const blocked=fastBlock(node);status.dataset.fastReason=blocked||'measuring';
            if(!blocked){
            const proof=await bridge(true,'measure');if(!active())return;
            status.dataset.fastReason=proof?.reason||proof?.code||'no-proof';
            const current=target(id,row.role),nextBox=current&&scroller(current);
            if(proof?.code==='measured'&&current===node&&nextBox===box&&messageOnScreen(current,box)&&!fastBlock(current)&&performance.now()-observedAt>=fastQuietMs){
              const nextR=current.getBoundingClientRect(),next=[nextR.top,nextR.height,position(box),box.scrollHeight,box.clientHeight];
              if(next.every((v,i)=>Math.abs(v-g[i])<=2)){
                highlight(current);status.dataset.seekReason='host-measured-stable';settleResult(job,'stable');return;
              }
            }
            // The async measurement may cross a host layout transition.
            // Take a fresh exact-body sample before any slower fallback.
            continue;
            }
          }
          if(now-since>=quietMs){
            highlight(node);status.dataset.seekReason='host-exact-stable';settleResult(job,'stable');return;
          }
        }else{
          prior=null;since=0;stopObserving();observedNode=null;
          // Correct only using the exact, currently materialized body.
          // Never extrapolate through unknown rows or cache stale pixels.
          if(now-lastExactMove>=900&&now-lastMove>=250){const aim=center(node,box);if(Math.abs(aim-position(box))>2){
            lastExactMove=now;teleport(box,aim);job.adjusted=true;
          }}
        }
      }else{
        prior=null;since=0;stopObserving();observedNode=null;
        if(!missingSince)missingSince=now;
        // A late native height measurement can recycle a correctly landed
        // row. Reacquire the SAME key, sequentially and with bounded attempts,
        // only after the body has really been missing. Never loop forever.
        if(now-missingSince>=1000&&now-lastMove>=1600&&(alignments<4||attempts<3)){
          job.adjusted=true;missingSince=0;
          // The native virtualizer may have landed at the preceding tall
          // row. Calibrate the exact current key to actual mounted rows,
          // then re-verify the real message. Use native delivery only when
          // the geometry is unsupported or cannot prove progress.
          let aligned=false;
          if(alignments<4){
            alignments++;lastMove=performance.now();
            const r=await bridge(false,'align');if(!active())return;
            aligned=r?.code==='aligned';
          }
          if(!aligned&&attempts<3&&!(await dispatch())){if(active())fail('host-reacquire-failed');return;}
        }
      }
      await wait(100);
    }
    if(active())fail('exact-body-timeout');
  }
  // Native navigation can hydrate the correct virtualized segment but land
  // a few turns away (the host's row-height estimate is not exact). Correct
  // ONLY inside that already-rendered segment, using verified neighbor IDs.
  // Never traverse history pages or move to a different conversation/route.
  function nearbyVirtualRange(id) {
    if(!index)return null;
    const orders=new Map(index.map((r,i)=>[r.id,i])),wanted=orders.get(id);
    if(wanted===undefined)return null;
    const segments=new Map();
    for(const [key,row] of readDom()){
      const order=orders.get(key),node=row.anchor;
      if(order===undefined)continue;
      const segment=node.closest('[data-virtualized-turns-below],[data-virtualized-turns-above]');
      if(!segment)continue;
      const box=scroller(node);
      if(!box?.isConnected||!owns(box,segment))continue;
      if(!segments.has(segment))segments.set(segment,{segment,box,points:[]});
      const turn=node.closest('[data-virtualized-turn]')||node;
      segments.get(segment).points.push({order,y:absoluteTop(node,box),turnTop:absoluteTop(turn,box),turnBottom:absoluteTop(turn,box)+turn.getBoundingClientRect().height});
    }
    const ranges=[];
    for(const r of segments.values()){
      r.points.sort((a,b)=>a.order-b.order);
      if(r.points.length<2||r.points.some((p,i)=>i&&p.y<=r.points[i-1].y))continue;
      const lo=r.points[0],hi=r.points.at(-1);
      const distance=wanted<lo.order?lo.order-wanted:wanted>hi.order?wanted-hi.order:0;
      if(distance>12||!distance)continue; // missing inside a mounted range is not a geometry issue
      const top=absoluteTop(r.segment,r.box),bottom=top+r.segment.getBoundingClientRect().height;
      const scroll=position(r.box),height=r.box.clientHeight;
      if(height<100||bottom-top<height*2)continue;
      ranges.push({...r,wanted,lo,hi,distance,top,bottom,scroll,height,extent:extent(r.box)});
    }
    ranges.sort((a,b)=>a.distance-b.distance);
    return ranges.length&&(!ranges[1]||ranges[1].distance>ranges[0].distance)?ranges[0]:null;
  }
  function correctNearby(job,range) {
    const {box,segment,wanted,lo,hi,distance,top,bottom,scroll,height}=range;
    const local=job.local||(job.local={count:0,box,segment,start:scroll,seen:new Set(),trace:[]});
    if(local.count>=6||local.box!==box||local.segment!==segment)return false;
    const forward=wanted>hi.order,edge=forward?hi:lo;
    // Measured edges, not estimated average message heights. Move just beyond
    // the nearest mounted turn so the host can mount its immediate neighbor.
    // Extent/scroll positions can change substantially as images and long
    // replies are measured. Recompute from the live DOM on every correction.
    const key=[lo.order,hi.order,Math.round(scroll/height*4)].join(':');
    if(local.seen.has(key))return false;
    local.seen.add(key);
    let aim=forward?edge.turnBottom-height*0.35:edge.turnTop-height*0.65;
    if(forward&&aim<=scroll+height*0.1)aim=scroll+height*0.6;
    if(!forward&&aim>=scroll-height*0.1)aim=scroll-height*0.6;
    // Stay inside the same native segment and the measured neighbor turn.
    // Bound the search by verified ordinal distance and correction count,
    // not by viewport multiples: a single real response may be 20+ screens
    // tall. The measured edge remains valid even in that case. Never
    // traverse other history pages or scroll beyond the segment extent.
    const min=Math.max(0,top+height*0.2);
    const max=Math.min(range.extent,bottom-height*0.2);
    if(max<min)return false;
    aim=Math.max(min,Math.min(max,aim));
    if(Math.abs(aim-scroll)<height*0.1)return false;
    local.count++;status.dataset.localSteps=String(local.count);
    local.trace.push([lo.order+1,hi.order+1,Math.round(scroll),Math.round(aim),Math.round(top),Math.round(bottom),Math.round(extent(box))]);
    status.dataset.localTrace=JSON.stringify(local.trace);
    teleport(box,aim);return true;
  }
  async function resumeDirect() {
    const initialPath=currentPath;
    const answer=await sendDirect({type:'outline:direct-take'});
    const p=answer?.pending;
    if(answer?.code!=='ready'||!p||!sameConversation(p.path,path())||!sameConversation(initialPath,path())||p.expiresAt<=Date.now()||
        !normalizeRole(p.role)||typeof p.id!=='string'||!host.isConnected||host.hidden||locating)return;
    // Restore only the directory's own ephemeral UI. In particular, do not
    // focus (or mutate) ChatGPT's composer, the editor, or any selection.
    filter=['all','user','assistant'].includes(p.filter)?p.filter:'all';
    search.value=typeof p.query==='string'?p.query:'';
    hintDismissed=p.listY>1;
    if(Array.isArray(p.indexSnapshot)&&p.indexSnapshot.length){
      const seen=new Set();
      const restored=p.indexSnapshot.filter(row=>typeof row.id==='string'&&normalizeRole(row.role)&&
        typeof row.label==='string'&&!seen.has(row.id)&&seen.add(row.id));
      if(restored.length===p.indexSnapshot.length)index=restored.map(({id,role,label})=>({id,role,label,fullLabel:label,body:''}));
    }
    refreshDom();
    panel.hidden=false;toggle.setAttribute('aria-expanded','true');
    const job=locating={id:p.id,role:p.role,path:p.path,token:p.token,resumed:true,
      controller:new AbortController(),adjusted:false};
    jumpState=finding;status.dataset.motion='native-route';status.dataset.result='pending';render();
    // Index the newly opened native view in parallel; restore the former
    // scroll range only after full directory data has had a chance to arrive.
    const indexing=loadIndex({preserveKnown:true});
    void Promise.resolve(indexing).then(()=>{
      if(!sameConversation(path(),p.path)||panel.hidden||!host.isConnected||search.value!==p.query||filter!==p.filter)return;
      if(locating===job||selected===p.id||unavailableId===p.id){
        list.scrollTop=Number.isFinite(p.listY)?p.listY:0;
        const row=list.querySelector('button[data-id="'+CSS.escape(p.id)+'"]');
        if(row){
          const a=row.getBoundingClientRect(),b=list.getBoundingClientRect();
          if(a.top<b.top)list.scrollTop+=a.top-b.top;
          else if(a.bottom>b.bottom)list.scrollTop+=a.bottom-b.bottom;
        }
        updateOutlineScroll();
      }
    });
    verifyLocation(job);
  }
  function cancelJump(event) {
    if (!event.isTrusted || event.composedPath().includes(host)) return;
    if (locating && !locating.navigating) {
      stopJump();
      jumpState = null;
      render();
    }
  }
  toggle.onclick = () => panel.hidden ? open() : close(true);
  $('close').onclick = () => close(true);
  $('open-protected').onclick = () => { if(protectedTarget) void jump(protectedTarget.id,true); };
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
    stopJump(); clearPreview(); refreshDom(); jumpState = null; void loadIndex({preserveKnown:true});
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
    if (currentPath !== path() && sameConversation(currentPath,path())) currentPath=path();
    if (currentPath !== path()) {
      close();
      clearMark();
      currentPath = path();
      lastPageStarted=-Infinity; index = null; processOnly.clear(); dom.clear(); selected = ''; filter = 'all'; search.value = ''; state = null;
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
  addEventListener('pageshow',event=>{
    if(event.persisted&&locating?.navigating){stopJump();jumpState=null;render();}
  });
  for (const event of ['wheel','pointerdown','keydown','touchstart']) addEventListener(event, cancelJump, {capture:true,passive:true});
  theme.addEventListener('change', queue);
  syncPage();
  // Deliberately no native-route resume in this in-page candidate.
})();

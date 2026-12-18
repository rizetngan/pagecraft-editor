// Small, read-only adapter for identifying the current thread's native turn
// list. Only its navigation handle is called. No app state, modules, network
// requests or conversation text cross the isolated/main-world boundary.
async function pagecraftOutlineNative({path, chatId, messageId, token, action}) {
  const active = () => location.pathname === path &&
    document.documentElement.getAttribute('data-pagecraft-outline-request') === token;
  if (!active()) return {code:'cancelled'};
  const shown = el => el instanceof Element && el.isConnected &&
    !el.closest('[hidden],[inert],[aria-hidden="true"],[data-archive-owned]') &&
    !!el.getClientRects().length && (el.checkVisibility?.({visibilityProperty:true}) ?? true);
  const messageSelector = '[data-message-id],[data-chatgpt-search-message-ids],[data-chatgpt-selection-message-id]';
  const turnSelector = '[data-turn-key],[data-content-search-turn-key],[data-chatgpt-search-turn-key],[data-testid^="conversation-turn-"]';
  const seeds = [...document.querySelectorAll(turnSelector)].filter(shown).slice(0,24);
  const mounted = [...document.querySelectorAll(messageSelector)].filter(shown).slice(0,40);
  if (!seeds.length) {
    const composer = document.querySelector('#prompt-textarea,[data-chatgpt-composer]');
    if (shown(composer)) seeds.push(composer);
  }
  const roots = new Set(), candidates = new Map();
  function inspect(fiber) {
    const props = fiber?.memoizedProps;
    const list = props?.turnListApi;
    if (props?.conversationId !== chatId || !Array.isArray(props.entries) ||
        typeof list?.scrollToKey !== 'function' || typeof list?.getRowElement !== 'function') return;
    if (!candidates.has(list)) candidates.set(list,{list,entries:props.entries});
  }
  // A message can sit hundreds of wrappers deep. Get the current root
  // independently from the stable app-shell elements rather than relying
  // on every individual message's ancestor chain reaching it.
  const appRoot = document.querySelector('#root');
  const shell = [document.documentElement, document.body, appRoot,
    document.querySelector('[data-app-shell-frame]')].filter(Boolean);
  function addContainer(fiber) {
    const root = fiber?.stateNode?.current ?? fiber?.current;
    if (root && typeof root === 'object') roots.add(root);
  }
  const seenAncestors = new Set();
  for (const seed of new Set([...shell,...seeds,...mounted])) {
    const keys = Object.getOwnPropertyNames(seed);
    for (const key of keys) if (key.startsWith('__reactContainer$')) {
      const container = seed[key];
      addContainer(container);
      if (container?.tag === 3 && !container.stateNode?.current) roots.add(container);
    }
    const key = keys.find(name => name.startsWith('__reactFiber$'));
    if (!key) continue;
    let fiber = seed[key], steps = 0;
    while (fiber && !seenAncestors.has(fiber) && steps++ < 145) {
      seenAncestors.add(fiber);
      inspect(fiber);
      if (!fiber.return || fiber.tag === 3) addContainer(fiber);
      fiber = fiber.return;
    }
  }
  // The navigation handle may be on a sibling provider. Traverse the
  // current tree breadth-first so deeply nested rendered cards/sidebar
  // items cannot consume the whole budget before reaching that provider.
  if (roots.size) {
    candidates.clear();
    const ceiling = 16000;
    const pending = [...roots], seen = new Set(pending);
    for (let at=0; at<pending.length && at<ceiling; at++) {
      const fiber = pending[at];
      inspect(fiber);
      for (const next of [fiber.child,fiber.sibling]) {
        if (!next || seen.has(next) || pending.length>=ceiling) continue;
        seen.add(next);
        pending.push(next);
      }
    }
  }
  const getIds = entry => Array.isArray(entry?.turn?.messageIds) ? entry.turn.messageIds : [];
  const rowMatches = (row, entry) => {
    const key = row.getAttribute('data-turn-key') ?? row.getAttribute('data-content-search-turn-key') ?? row.getAttribute('data-chatgpt-search-turn-key');
    if (key && key === String(entry.turnKey)) return true;
    const units = [row,...row.querySelectorAll(messageSelector)];
    const actual = new Set(units.flatMap(el => [el.getAttribute('data-message-id'),el.getAttribute('data-chatgpt-selection-message-id'),
      ...(el.getAttribute('data-chatgpt-search-message-ids') || '').split(/\s+/)]));
    return getIds(entry).some(id => actual.has(id));
  };
  const visibleKeys = new Set(seeds.flatMap(el => [el.getAttribute('data-turn-key'),el.getAttribute('data-content-search-turn-key'),el.getAttribute('data-chatgpt-search-turn-key')]).filter(Boolean));
  const visibleIds = new Set([...mounted,...seeds.flatMap(el => [el,...el.querySelectorAll(messageSelector)])]
    .flatMap(el => [el.getAttribute('data-message-id'),el.getAttribute('data-chatgpt-selection-message-id'),
      ...(el.getAttribute('data-chatgpt-search-message-ids') || '').split(/\s+/)]).filter(Boolean));
  const live = [...candidates.values()].filter(({list,entries}) => entries.some(entry => {
    if (!visibleKeys.has(String(entry?.turnKey)) && !getIds(entry).some(id => visibleIds.has(id))) return false;
    try {
      const row = list.getRowElement(entry.turnKey);
      return shown(row) && rowMatches(row,entry);
    } catch { return false; }
  }));
  if (live.length !== 1) return {code:live.length > 1 ? 'ambiguous' : 'unsupported'};
  const {list,entries} = live[0];
  const matching = entries.filter(entry => getIds(entry).includes(messageId));
  const bounds = {first:getIds(entries.find(entry => getIds(entry).length)).slice(0,50),
    last:getIds(entries.findLast(entry => getIds(entry).length)).slice(0,50)};
  if (!matching.length) return {code:'not-in-list',...bounds};
  if (matching.length !== 1 || !['string','number'].includes(typeof matching[0].turnKey)) return {code:'ambiguous'};
  if (action === 'probe') return {code:'available',...bounds};
  if (!active()) return {code:'cancelled'};

  const signal = new AbortController();
  const deadline = performance.now() + 2600;
  const watch = setInterval(() => {
    if (!active() || performance.now() >= deadline) signal.abort();
  }, 35);
  try {
    const key = CSS.escape(messageId);
    const aborted = new Promise(resolve => signal.signal.addEventListener('abort',() => resolve('cancelled'),{once:true}));
    const result = await Promise.race([
      Promise.resolve(list.scrollToKey(matching[0].turnKey, row => {
        if (!active() || signal.signal.aborted) return row;
        const nodes = [...row.querySelectorAll(`[data-message-id="${key}"],[data-chatgpt-selection-message-id="${key}"],[data-chatgpt-search-message-ids~="${key}"]`)];
        return nodes.find(el => el.getAttribute('data-message-id') === messageId ||
          el.getAttribute('data-chatgpt-selection-message-id') === messageId ||
          el.getAttribute('data-chatgpt-search-message-ids')?.trim().split(/\s+/).at(-1) === messageId) || row;
      },{align:'top',signal:signal.signal})).then(()=>'dispatched'),
      aborted
    ]);
    return {code:active() ? result : 'cancelled'};
  } catch { return {code:active() ? 'unsupported' : 'cancelled'}; }
  finally { clearInterval(watch); }
}
globalThis.pagecraftOutlineNative = pagecraftOutlineNative;

'use strict';
globalThis.MeterDOM = (() => {
  const timeline = '[data-app-action-timeline-scroll]';
  const root = () => {
    const tracks = [...document.querySelectorAll(timeline)].filter(shown);
    return (
      tracks.find((n) => n.getAttribute('role') === 'region') ||
      tracks[0] ||
      document.querySelector('main,[role=main]') ||
      document.body
    );
  };
  const units = ['data-content-search-unit-key', 'data-chatgpt-search-unit-key'];
  const roleSel = ['user', 'assistant']
    .flatMap((role) => [
      '[data-message-author-role="' + role + '"]',
      '[data-message-role="' + role + '"]',
      '[data-turn="' + role + '"]',
      ...units.map((attr) => '[' + attr + '$=":' + role + '"]'),
    ])
    .join(',');
  const turnSel =
    '[data-testid^="conversation-turn-"],[data-turn-id],[data-turn-key],[data-content-search-turn-key],article[data-turn],section[data-turn]';
  const optSel = '[data-user-message-bubble="true"],[data-response-body],[data-assistant-markdown]';
  const unitKey = (el) =>
    units.map((k) => el.getAttribute(k)).find((v) => v && /:(user|assistant)$/.test(v)) || '';
  function roleOf(el) {
    return (
      el.dataset.messageAuthorRole ||
      el.dataset.messageRole ||
      unitKey(el).split(':').pop() ||
      el.dataset.turn ||
      (el.hasAttribute('data-user-message-bubble') ? 'user' : 'assistant')
    );
  }
  function identity(el) {
    const role = roleOf(el),
      turn = el.closest('[data-turn-key]') || el.closest(turnSel);
    const value = (attr) =>
      el.getAttribute(attr) ||
      el.querySelector('[' + attr + ']')?.getAttribute(attr) ||
      el.parentElement?.closest('[' + attr + ']')?.getAttribute(attr) ||
      '';
    const direct = value('data-message-id') || (el.matches('li[data-message-role]') ? el.id : '');
    if (direct) return direct;
    const list = value('data-chatgpt-search-message-ids') || value('data-content-search-message-ids');
    const ids = [
      ...new Set(
        list.match(/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}/gi) ||
          list.match(/[a-zA-Z0-9_-]+/g) ||
          [],
      ),
    ];
    if (ids.length === 1) return ids[0];
    const selection =
      value('data-chatgpt-selection-message-id') ||
      value('data-dil-source-message-id') ||
      value('data-dil-message-id');
    if (selection) return selection;
    const key = turn?.dataset.turnKey || turn?.dataset.contentSearchTurnKey;
    if (role === 'user' && key && !key.startsWith('fallback-turn-')) return key;
    const u = unitKey(el) || (key ? key + ':' + role : '');
    return u ? 'unit/' + u : '';
  }
  const hidden = '[hidden],[inert],[aria-hidden="true"],.hidden,template,script,style,.sr-only';
  const exclude =
    hidden +
    ',button:not([data-user-message-bubble]),[role=button]:not([data-user-message-bubble]),[data-message-attribution],[data-conversation-role]:is(h1,h2,h3,h4,h5,h6),[data-message-content-controls],textarea,select,input,nav,svg,canvas,video,audio,[contenteditable=true],[data-testid*="copy"],[data-testid*="feedback"],.katex-html,[data-state="closed"][role=tooltip]';
  const block = /^(DIV|P|LI|UL|OL|H[1-6]|TR|BLOCKQUOTE|SECTION|ARTICLE|HR|TABLE|PRE)$/;
  const cache = new WeakMap();
  function invalidate(node) {
    let el = node.nodeType === 1 ? node : node.parentElement;
    while (el && el !== document.body) {
      cache.delete(el);
      el = el.parentElement;
    }
  }
  function shown(el) {
    if (el.closest(hidden)) return false;
    return el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
  }
  function extract(el, role) {
    if (cache.has(el)) return cache.get(el);
    const pieces = [];
    function newline() {
      if (pieces.length && !pieces[pieces.length - 1].endsWith('\n')) pieces.push('\n');
    }
    function visit(n) {
      if (n.nodeType === 3) {
        if (n.data) pieces.push(n.data);
        return;
      }
      if (n.nodeType !== 1 || n.matches(exclude)) return;
      if (n.tagName === 'BR') {
        pieces.push('\n');
        return;
      }
      if (n.tagName === 'PRE') {
        newline();
        pieces.push((n.querySelector('code') || n).textContent);
        newline();
        return;
      }
      if (n.classList.contains('katex')) {
        pieces.push(n.querySelector('annotation')?.textContent || n.textContent);
        return;
      }
      const b = block.test(n.tagName);
      if (b) newline();
      for (const c of n.childNodes) visit(c);
      if (b) newline();
      if (/^(TD|TH)$/.test(n.tagName) && n.nextElementSibling) pieces.push('\t');
    }
    const primary =
      role === 'assistant'
        ? '.markdown,[data-message-content],[data-markdown-text-style],[data-assistant-markdown],[data-response-body]'
        : '[data-message-content],.whitespace-pre-wrap,[data-user-message-bubble],[data-user-message-copy]';
    const parts = [...el.querySelectorAll(primary)].filter(
      (n) => !n.parentElement?.closest(primary) && !n.closest(exclude),
    );
    if (parts.length)
      for (const p of parts) {
        newline();
        visit(p);
      }
    else visit(el);
    const text = pieces.join('').replace(/^\n|\n$/g, '');
    const media = !!el.querySelector(
      'img:not([alt=""]):not([class*="avatar"]),[data-testid*="attachment"],[data-testid*="file-card"],audio,video',
    );
    const value = { text, media };
    cache.set(el, value);
    return value;
  }
  const isStreaming = () =>
    !!root()?.querySelector(
      '[data-testid="stop-button"],[data-testid="stop-generating-button"],[data-is-streaming="true"],[data-testid="stop-generating"],.result-streaming',
    );
  const mounted = () => {
    const base = root();
    if (!base) return [];
    const list = [...base.querySelectorAll(roleSel + ',' + optSel)];
    return list.filter((el) => {
      if (el.closest('nav,aside,[contenteditable=true]')) return false;
      // Prefer the innermost legacy role when a turn wrapper also has data-turn.
      if (el.hasAttribute('data-turn') && !unitKey(el) && el.querySelector(roleSel)) return false;
      const parent = el.parentElement?.closest(roleSel);
      if (
        parent &&
        (!parent.hasAttribute('data-turn') || unitKey(parent)) &&
        roleOf(parent) === roleOf(el)
      )
        return false;
      if (
        !el.matches(roleSel) &&
        (parent || el.parentElement?.closest(optSel) || el.querySelector(roleSel))
      )
        return false;
      return true;
    });
  };
  function read(ignore) {
    const rows = [],
      seen = new Set(),
      slots = new Map();
    const stream = isStreaming();
    for (const el of mounted()) {
      const turn = el.closest(turnSel) || el;
      const role = roleOf(el);
      const rawId = identity(el);
      if (ignore?.get(el) === (rawId || '-') || !shown(el)) continue;
      const test = el.closest('[data-testid^="conversation-turn-"]')?.dataset.testid || '';
      const match = test.match(/^conversation-turn-(\d+)$/);
      const index = match ? Number(match[1]) : null;
      const slot =
        (test ||
          turn.dataset.turnKey ||
          turn.dataset.contentSearchTurnKey ||
          turn.dataset.turnId ||
          'anon') +
        '/' +
        role;
      const pos = slots.get(slot) || 0;
      slots.set(slot, pos + 1);
      const id = rawId || 'dom/' + slot + '/' + pos;
      if (seen.has(id)) continue;
      const { text, media } = extract(el, role);
      if (!text && !media) continue;
      seen.add(id);
      rows.push({
        id,
        role,
        text,
        media,
        index,
        slot: slot + '/' + pos,
        stable: !!rawId && !rawId.startsWith('unit/fallback-turn-'),
        pending: false,
        el,
      });
    }
    if (rows.length > 1 && rows.some((r) => r.index === null)) {
      const positions = new Map(rows.map((r) => [r.el, r.el.getBoundingClientRect().top]));
      rows.sort((a, b) => positions.get(a.el) - positions.get(b.el));
    }
    if (stream && rows.at(-1)?.role === 'assistant') rows.at(-1).pending = true;
    return rows;
  }
  // Keep already observed turns when ChatGPT virtualizes older messages. If a
  // slot changes identity, invalidate its suffix before considering new turns.
  class Ledger {
    constructor() {
      this.records = new Map();
      this.checked = false;
      this.switched = false;
      this.uncertain = false;
      this.traversed = false;
    }
    update(batch) {
      if (!batch.length) return;
      const indexed = batch.every((r) => r.index !== null);
      if (!indexed) {
        // Some layouts omit turn numbers. Join two render windows only when
        // their shared message IDs form the same contiguous sequence.
        const old = [...this.records.values()];
        if (!old.length) {
          for (const r of batch) this.records.set(r.id, r);
          return;
        }
        const pos = new Map(old.map((r, i) => [r.id, i]));
        const anchor = batch.findIndex((r) => pos.has(r.id));
        const offset = anchor < 0 ? 0 : pos.get(batch[anchor].id) - anchor;
        const aligned =
          anchor >= 0 &&
          batch.every((r, i) => {
            const j = i + offset;
            return r.stable && (j >= 0 && j < old.length ? old[j].id === r.id : !pos.has(r.id));
          });
        if (!aligned) {
          this.uncertain = true;
          this.checked = false;
          this.records.clear();
          for (const r of batch) this.records.set(r.id, r);
          return;
        }
        const merged = [
          ...old.slice(0, Math.max(0, offset)),
          ...batch,
          ...old.slice(offset + batch.length),
        ];
        this.records = new Map(merged.map((r) => [r.id, r]));
        return;
      }
      const slots = new Map([...this.records.values()].map((r) => [r.slot, r]));
      let cut = Infinity;
      for (const r of batch) {
        const old = slots.get(r.slot);
        if (old && old.id !== r.id && !batch.some((v) => v.id === old.id)) cut = Math.min(cut, r.index);
      }
      if (cut !== Infinity) {
        this.switched = true;
        this.checked = false;
        for (const [k, v] of this.records)
          if (v.index === null || v.index >= cut) this.records.delete(k);
      }
      for (const r of batch) this.records.set(r.id, r);
    }
    get() {
      const rows = [...this.records.values()];
      if (rows.every((r) => r.index !== null)) rows.sort((a, b) => a.index - b.index);
      const turns = [...new Set(rows.map((r) => r.index))];
      const indexed = turns.length > 0 && !turns.includes(null);
      const gap = this.uncertain || (indexed && turns.some((n, i) => i > 0 && n !== turns[i - 1] + 1));
      const continuous =
        rows.length > 0 &&
        (indexed ? turns[0] <= 1 : this.traversed && turns.length === 1) &&
        !gap &&
        rows.every((r) => r.stable);
      return { rows, gap, continuous, checked: this.checked && continuous };
    }
  }
  function scroller(last) {
    const base = root();
    if (base?.matches(timeline) && base.clientHeight) return base;
    let el = (last || mounted().at(-1))?.parentElement || base;
    const scrollable = (n) =>
      n.clientHeight > 60 &&
      /auto|scroll|overlay/.test(getComputedStyle(n).overflowY) &&
      n.scrollHeight > n.clientHeight + 2;
    while (el && el !== document.body) {
      if (scrollable(el)) return el;
      el = el.parentElement;
    }
    // If no message selector matches, still let the site's timeline load its
    // own history. Exclude navigation panes, code blocks and input controls.
    const candidates = [
      ...(base?.querySelectorAll('[data-swipable-detail-body],[role=region],main,section,div') || []),
    ].filter(
      (n) =>
        n.clientHeight > 140 &&
        n.clientWidth > 220 &&
        n.scrollHeight > n.clientHeight + 2 &&
        !n.closest('nav,aside,pre,form,[contenteditable=true]') &&
        scrollable(n),
    );
    candidates.sort((a, b) => b.clientHeight * b.clientWidth - a.clientHeight * a.clientWidth);
    return candidates[0] || document.scrollingElement;
  }
  // All callers use distance from the newest edge. It stays stable when
  // older history is prepended and works with both signs of scrollTop.
  function axis(el) {
    const reverse = getComputedStyle(el).flexDirection === 'column-reverse' || el.scrollTop < -1;
    const max = () => Math.max(0, el.scrollHeight - el.clientHeight);
    const position = () => Math.max(0, Math.min(max(), reverse ? -el.scrollTop : max() - el.scrollTop));
    const go = (d) => {
      const n = Math.max(0, Math.min(max(), d));
      el.scrollTo({ top: reverse ? -n : max() - n, behavior: 'instant' });
    };
    return {
      reverse,
      max,
      position,
      go,
      oldest: () => max() - position() < 4,
      newest: () => position() < 4,
    };
  }
  function fullNotice() {
    const selector =
      '[role=alert],[role=alertdialog],[role=status],[role=dialog],[data-testid*="error"],[data-testid*="limit"],[data-testid*="banner"],[data-testid*="warning"],[class*="text-error"],[class*="text-token-text-error"],[aria-live=assertive],form [class*="text-"],[data-testid*="composer"] p,#thread-bottom-container [class*="text-"]';
    for (const el of document.querySelectorAll(selector)) {
      const excluded =
        roleSel +
        ',' +
        optSel +
        ',[data-message-author-role],.markdown,pre,code,blockquote,textarea,[contenteditable=true],aside,nav';
      if (
        el.closest(excluded) ||
        el.querySelector('[data-message-author-role],.markdown,[contenteditable=true],textarea') ||
        !shown(el)
      )
        continue;
      if (MeterCore.notice(el.innerText)) return true;
    }
    return false;
  }
  const chatLabels = new Set(['chat', '聊天', '对话', '對話', 'チャット']);
  const workLabels = new Set(['work', '工作', 'ワーク', '作業']);
  const label = value => String(value || '').trim().toLowerCase();
  const inMessage = node => !!node.closest(turnSel + ',' + roleSel + ',pre,code,[contenteditable="true"]');
  function historyProfile(id) {
    // Match the current ID in both generations of native history items.
    const selector = 'a:is(.__menu-item,[data-sidebar-item="true"])[href*="/c/"]';
    const links = [...document.querySelectorAll(selector)].filter(link => {
      if (inMessage(link)) return false;
      try {
        const url = new URL(link.href, location.href);
        return url.origin === location.origin && MeterCore.pathId(url.pathname) === id;
      } catch {
        return false;
      }
    });
    const modes = links.map(link => {
      const badges = link.querySelectorAll('span.flex.items-center > span.shrink-0:not([dir])');
      if ([...badges].some(badge => !badge.childElementCount && workLabels.has(label(badge.textContent)))) return 'work';
      const name = label(link.getAttribute('aria-label'));
      if (!name) return '';
      const separator = Math.max(name.lastIndexOf(','), name.lastIndexOf('，'));
      if (!workLabels.has(name.slice(separator + 1).trim())) return 'chat';
      if (!link.matches('[data-sidebar-item="true"][data-active]') || separator < 0) return '';
      // The accessible name may append ", Work" after the title. A
      // conversation titled "Something, Work" can still be an ordinary Chat.
      const title = label(link.querySelector('[dir="auto"]')?.textContent || link.textContent);
      if (name === title) return 'chat';
      return title && name.slice(0, separator).trim() === title ? 'work' : '';
    });
    if (modes.includes('work')) return 'work';
    return modes.length && modes.every(mode => mode === 'chat') ? 'chat' : '';
  }
  function composerProfile() {
    const editors = document.querySelectorAll('[data-composer-markdown][aria-label],#prompt-textarea[aria-label]');
    const modes = new Set();
    for (const editor of editors) {
      if (inMessage(editor.parentElement) || !editor.closest('form,[data-chatgpt-composer]') || !shown(editor)) continue;
      const name = label(editor.getAttribute('aria-label'));
      if (name === 'work with chatgpt') modes.add('work');
      if (name === 'chat with chatgpt') modes.add('chat');
    }
    return modes.size === 1 ? [...modes][0] : '';
  }
  function conversationProfile(id, readComposer = true) {
    const composer = readComposer ? composerProfile() : '';
    if (id) {
      const history = historyProfile(id);
      if (history === 'work' || composer === 'work') return 'work';
      return history || composer;
    }
    // The new-chat mode switcher is a separate control. Do not use its
    // selected mode to classify a previously saved conversation.
    for (const group of document.querySelectorAll('[role="radiogroup"],[role="tablist"]')) {
      if (!shown(group) || inMessage(group)) continue;
      const choices = [...group.querySelectorAll('[role="radio"],[role="tab"]')].filter(shown);
      const read = el => label(el.getAttribute('aria-label') || el.textContent);
      const chat = choices.find(el => chatLabels.has(read(el)));
      const work = choices.find(el => workLabels.has(read(el)));
      if (!chat || !work) continue;
      const selected = el => el.getAttribute('aria-checked') === 'true' ||
        el.getAttribute('aria-selected') === 'true' || el.dataset.state === 'on';
      if (selected(chat) !== selected(work)) return selected(chat) ? 'chat' : 'work';
    }
    return composer;
  }
  return { root, mounted, read, Ledger, scroller, axis, identity, fullNotice, invalidate, isStreaming, conversationProfile };
})();

'use strict';

(() => {
  const C = MeterCore;
  const D = MeterDOM;
  const temp = crypto.randomUUID();
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  const editorSelector = '#prompt-textarea,[data-composer-markdown],[data-chatgpt-composer] [contenteditable="true"]';
  const normalize = text => String(text || '').replace(/\s+/g, ' ').trim();
  let current;
  let prefs = C.settings();
  let ready = false;
  let host;
  let ui;
  let running = false;
  let scheduled = false;
  let changed = false;

  async function call(message) {
    const response = await chrome.runtime.sendMessage(message);
    if (!response || response.error) throw Error(response?.error || 'Refresh this chat to reconnect.');
    return response.value;
  }
  function route() {
    const id = C.pathId(location.pathname);
    if (current && current.id === id && (id || current.path === location.pathname)) return current;
    const old = current;
    if (old?.sweep) old.sweep.stop = true;
    const creation = id && old && !old.id && old.creation?.until > Date.now() ? old.creation : null;
    const c = {
      id, path: location.pathname, key: '', detected: '', temporary: new URLSearchParams(location.search).get('temporary-chat') === 'true',
      saved: null, cacheReady: false, lastSaved: '', cacheFailed: false, hashes: new Map(),
      ledger: new D.Ledger(), book: new C.Book(), measured: new WeakMap(), mounted: new WeakMap(),
      ignore: old?.id ? old.mounted : new WeakMap(), work: Promise.resolve(),
      latest: { rows: [], atEnd: false }, verified: null, submit: null, creation, streaming: false,
      scannedTop: false, pending: 0, full: false, note: '', error: '', last: '', sweep: null,
      stats: { ...C.total([]), source: 'dom', complete: false, reason: 'page' }, hadBody: false,
    };
    current = c;
    ui?.update(null);
    C.digest(id || temp + c.path).then(async key => {
      if (c !== current) return;
      c.key = key;
      if (id && !c.temporary && !chrome.extension?.inIncognitoContext) {
        try {
          const saved = await call({ op: 'loadCounts', key });
          c.saved = C.unpack(saved);
          c.lastSaved = saved ? JSON.stringify(saved) : '';
        } catch {
          c.cacheFailed = true;
        }
      }
      c.cacheReady = true;
      publish(c);
    });
    return c;
  }
  const waiting = c => !!c.submit && (c.streaming || c.submit.until > Date.now());
  function state(c) {
    const profile = C.profileOf(prefs, c.key, c.detected);
    return {
      active: !!(ready && c.key && (c.id || c.hadBody || c.full)),
      key: c.key, saved: !!c.id, profile, detected: c.detected, manualProfile: !!prefs.profileOverrides[c.key],
      prefs: C.forProfile(prefs, profile),
      previousSample: prefs.samples.find(sample => sample.key === c.key)?.tokens,
      previousSampleCount: prefs.samples.length,
      report: { ...c.stats, full: c.full, sweep: !!c.sweep, streaming: c.streaming,
        busy: c.pending > 0, error: c.error, note: c.note, progress: c.sweep?.progress || '',
        cacheFailed: c.cacheFailed, remembered: !!c.lastSaved && !c.cacheFailed },
    };
  }
  function prefer(c) {
    const dom = c.ledger.get();
    dom.atEnd = c.latest.atEnd;
    dom.traversed = c.ledger.traversed;
    return C.plan(c.book.get(), dom, prefs.remember && !c.temporary ? c.saved : null);
  }
  function outcome(c) {
    const primary = prefer(c);
    if (primary.report.complete || c.sweep) return primary;
    return C.follow(c.verified, c.latest, waiting(c)) || primary;
  }
  function persist(c, rows, report) {
    if (!ready || !c.cacheReady || !c.key || !c.id || c.temporary || !prefs.remember || chrome.extension?.inIncognitoContext ||
      c.streaming || c.pending || c.sweep || c.error || report.holding) return;
    const data = C.pack(rows, report);
    if (!data) return;
    const signature = JSON.stringify(data);
    if (signature === c.lastSaved) return;
    c.lastSaved = signature;
    call({ op: 'saveCounts', key: c.key, data }).then(ok => {
      if (signature !== c.lastSaved) return;
      c.cacheFailed = !ok;
      if (ok && prefs.remember) c.saved = C.unpack(data);
    }).catch(() => {
      if (signature === c.lastSaved) c.cacheFailed = true;
    }).finally(() => {
      if (c === current) ui?.update(state(c));
    });
  }
  function publish(c) {
    if (c !== current) return;
    const { rows, report } = outcome(c);
    c.stats = {...report, unsettled: report.complete && rows.some(row => row.stable === false)};
    c.hadBody ||= rows.some(C.body);
    const stable = report.complete && !report.holding && !report.pending && !c.streaming &&
      rows.some(C.body) && rows.every(row => row.stable !== false);
    if (stable && !c.sweep && !c.pending) {
      const tail = rows.filter(C.body).at(-1);
      // Preserve the old anchor until the new reply can be attached.
      if (!waiting(c) || tail?.role === 'assistant') {
        if (tail?.role === 'assistant' && rows.length > (c.verified?.rows.length || 0)) c.submit = null;
        c.verified = {
          kind: report.source, complete: true, rows, estimated: !!report.estimated || ['dom', 'live'].includes(report.source),
          archive: report.archive, date: report.date,
        };
      }
    }
    persist(c, rows, report);
    const value = state(c);
    ui?.update(value);
    if (!ready || !c.key) return;
    // Scan progress is displayed locally. Avoid repeating background work for
    // every scroll step when the count and badge are otherwise unchanged.
    const { note, progress, remembered, cacheFailed, ...badge } = value.report;
    const sig = JSON.stringify([value.active, value.profile, badge, value.prefs]);
    if (sig === c.last) return;
    c.last = sig;
    call({ op: 'report', key: c.key, detected: c.detected, report: value.active ? badge : null }).then(answer => {
      if (c !== current || !answer.alarm) return;
      const now = state(c);
      if (now.profile === answer.profile && now.prefs.alerts && C.status(now.report, now.prefs).level >= answer.alarm.level) ui?.notify(answer.alarm);
    }).catch(() => { c.last = ''; });
  }
  function enqueue(c, job, busy = false) {
    if (busy) { c.pending++; publish(c); }
    const task = c.work.then(async () => {
      try {
        if (c === current) await job();
      } catch {
        c.error = 'Could not count this chat. Refresh and try again.';
      } finally {
        if (busy) c.pending--;
        publish(c);
      }
    });
    c.work = task.catch(() => {});
    return task;
  }
  async function hashed(c, rows) {
    return Promise.all(rows.map(async row => {
      if (!c.hashes.has(row.id)) c.hashes.set(row.id, C.digest(c.id + '/' + row.id));
      return { ...row, id: await c.hashes.get(row.id) };
    }));
  }
  async function measure(rows) {
    const result = [];
    let batch = [];
    let size = 0;
    async function flush() {
      if (!batch.length) return;
      const counts = await call({ op: 'measure', texts: batch.map(item => item.text) });
      batch.forEach((item, i) => Object.assign(item.dest, counts[i]));
      batch = [];
      size = 0;
    }
    for (const row of rows) {
      if (typeof row?.id !== 'string' || row.id.length > 1024 ||
        !['tool', 'other', 'user', 'assistant'].includes(row.role)) throw Error('Unknown record format.');
      const dest = { id: row.id, role: row.role, media: !!row.media, pending: !!row.pending };
      result.push(dest);
      if (!C.body(row)) continue;
      if (typeof row.text !== 'string') throw Error('Missing message text.');
      if (size + row.text.length > 500000 || batch.length >= 200) await flush();
      batch.push({ dest, text: row.text });
      size += row.text.length;
    }
    await flush();
    return result;
  }
  document.addEventListener('chat-meter:page:1', event => {
    try {
      const c = route();
      const page = JSON.parse(event.detail);
      if (!c.id || page?.id !== c.id || !['tree', 'list'].includes(page.kind) ||
        !Array.isArray(page.rows) || !Number.isSafeInteger(page.serial)) return;
      enqueue(c, async () => {
        if (page.temporary) c.temporary = true;
        const rows = await hashed(c, await measure(page.rows));
        c.book.add({
          kind: page.kind, rows, serial: page.serial, complete: page.complete === true,
          before: page.before || '', cursor: page.cursor || '', prev: page.prev, next: page.next,
          latest: page.latest === true, bad: !!page.bad,
        });
        c.error = '';
        c.note = '';
      }, true);
    } catch {}
  });
  async function readPage(c) {
    if (c !== route() || !document.body) return;
    if (!c.id && location.pathname !== '/' && !location.pathname.startsWith('/g/')) return;
    const rows = D.read(c.ignore);
    const detected = D.conversationProfile(c.id, !c.id || rows.length > 0);
    // The sidebar can disappear briefly. Keep the last detection for this ID.
    if (detected || !c.id) c.detected = detected;
    if (c.id && c.creation) {
      if (!c.detected && c.creation.until > Date.now() &&
          normalize(rows.find(row => row.role === 'user')?.text) === c.creation.text) {
        c.detected = c.creation.profile;
      }
      if (c.detected || c.creation.until <= Date.now()) c.creation = null;
    }
    const todo = [];
    for (const row of rows) {
      c.mounted.set(row.el, D.identity(row.el) || '-');
      const prior = c.measured.get(row.el);
      if (prior?.text === row.text && prior.id === row.id) {
        row.tokens = prior.tokens;
        row.chars = prior.chars;
      } else todo.push(row);
    }
    if (todo.length) {
      const counted = await measure(todo);
      todo.forEach((row, i) => {
        row.tokens = counted[i].tokens;
        row.chars = counted[i].chars;
        c.measured.set(row.el, { id: row.id, text: row.text, tokens: row.tokens, chars: row.chars });
      });
    }
    if (c !== route()) return;
    c.streaming = D.isStreaming();
    const prompt = waiting(c) ? c.submit.text : '';
    const clean = await hashed(c, rows.map(({ el, text, ...row }) => ({
      ...row, submitted: !!prompt && row.role === 'user' && normalize(text) === prompt,
    })));
    if (c !== current) return;
    const scroller = rows.length ? D.scroller(rows.at(-1).el) : null;
    const axis = scroller ? D.axis(scroller) : null;
    c.latest = { rows: clean, atEnd: !!axis?.newest() };
    c.ledger.update(clean);
    c.hadBody ||= clean.length > 0;
    c.full = D.fullNotice();
    if (!c.sweep && axis) {
      if (axis.oldest()) c.scannedTop = true;
      if (c.scannedTop && axis.newest() && c.ledger.get().continuous && !c.ledger.switched) c.ledger.checked = true;
    }
    if (!c.id && !rows.length && !c.book.get()) { c.ledger = new D.Ledger(); c.hadBody = false; }
  }
  const scan = c => enqueue(c, () => readPage(c));
  function mount() {
    if (!document.documentElement) return;
    if (!host) {
      host = document.createElement('chat-meter-panel');
      ui = MeterUI.mount(host, false, command);
    }
    if (!host.isConnected) document.documentElement.append(host);
    const html = document.documentElement;
    const theme = html.classList.contains('dark') ? 'dark' : html.classList.contains('light') ? 'light' : html.dataset.theme || '';
    if (host.dataset.theme !== theme) host.dataset.theme = theme;
  }
  function schedule() {
    if (running) { changed = true; return; }
    if (scheduled) return;
    scheduled = true;
    setTimeout(async () => {
      scheduled = false;
      if (!chrome.runtime?.id) {
        observer.disconnect();
        clearInterval(watch);
        host?.remove();
        return;
      }
      mount();
      running = true;
      await scan(route());
      running = false;
      if (changed) { changed = false; schedule(); }
    }, 220);
  }
  const observer = new MutationObserver(mutations => {
    let dirty = false;
    for (const mutation of mutations) {
      if (mutation.target === host) continue;
      D.invalidate(mutation.target);
      dirty = true;
    }
    if (dirty) schedule();
  });
  observer.observe(document, {
    subtree: true, childList: true, characterData: true, attributes: true,
    attributeFilter: [
      'data-message-id', 'data-message-author-role', 'data-turn-key', 'data-content-search-unit-key',
      'data-chatgpt-search-unit-key', 'data-chatgpt-search-message-ids', 'data-chatgpt-selection-message-id',
      'data-message-role', 'data-testid', 'aria-hidden', 'hidden', 'class', 'data-theme', 'data-is-streaming',
      'aria-label', 'aria-checked', 'aria-selected', 'data-state', 'href', 'data-sidebar-item', 'data-active',
    ],
  });
  const watch = setInterval(() => {
    if (!chrome.runtime?.id || !host?.isConnected || C.pathId(location.pathname) !== current?.id ||
      (!current?.id && location.pathname !== current?.path) || current?.stats?.holding) schedule();
  }, 850);
  window.addEventListener('popstate', schedule);
  window.addEventListener('pageshow', schedule);
  document.addEventListener('scroll', schedule, { passive: true, capture: true });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) schedule(); });
  function rememberSubmission(editor) {
    const c = route();
    if (c.sweep || !editor || editor.closest('[data-turn-key],[data-message-author-role],[data-testid^="conversation-turn-"]')) return;
    const text = normalize(editor.value ?? editor.innerText ?? editor.textContent);
    if (!text) return;
    if (!c.id) {
      const profile = D.conversationProfile('');
      c.creation = profile ? { text, profile, until: Date.now() + 30000 } : null;
    } else if (c.verified) c.submit = { text, until: Date.now() + 18000 };
  }
  document.addEventListener('submit', event => {
    rememberSubmission(event.target.querySelector?.(editorSelector));
  }, true);
  document.addEventListener('click', event => {
    const button = event.target.closest?.('[data-testid="send-button"],[data-testid="composer-send-button"]');
    if (button) rememberSubmission(button.closest('form,[data-chatgpt-composer]')?.querySelector(editorSelector));
  }, true);
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      if (current?.sweep) current.sweep.stop = true;
      else if (ui?.opened()) ui.close();
      return;
    }
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) rememberSubmission(event.target.closest?.(editorSelector));
  }, true);

  async function sweep(c) {
    if (c.sweep) return;
    if (D.isStreaming()) throw Error('Wait for the reply to finish.');
    const el = D.scroller();
    if (!el || !el.clientHeight) throw Error('Open the chat before scanning.');
    const axis = D.axis(el);
    const start = axis.position();
    const job = { stop: false, progress: 'Checking loaded history…' };
    c.sweep = job; c.note = ''; c.error = '';
    const viewport = () => el === document.scrollingElement ? 0 : el.getBoundingClientRect().top;
    const anchor = D.mounted().filter(node => {
      const rect = node.getBoundingClientRect();
      return rect.bottom > viewport() && rect.top < viewport() + el.clientHeight;
    }).sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)[0];
    const anchorId = anchor && D.identity(anchor);
    const anchorY = anchor?.getBoundingClientRect().top;
    const stillHere = () => c === current && C.pathId(location.pathname) === c.id && el.isConnected;
    const walking = () => stillHere() && !job.stop;
    const stop = () => { job.stop = true; };
    const progress = text => { if (job.progress !== text) { job.progress = text; publish(c); } };
    const completeHistory = () => {
      const r = prefer(c).report;
      return r.complete && r.source !== 'dom' && !c.pending;
    };
    const originalAnchor = el.style.overflowAnchor;
    document.addEventListener('wheel', stop, { passive: true, capture: true });
    document.addEventListener('touchstart', stop, { passive: true, capture: true });
    publish(c);
    try {
      await scan(c);
      let found = completeHistory();
      let stamp = '';
      let lastChange = performance.now();
      let stuck = 0;
      const modern = el.matches('[data-app-action-timeline-scroll]') || axis.reverse;
      while (walking() && !found) {
        axis.go(axis.max());
        await pause(360);
        if (!walking()) break;
        await scan(c);
        const snap = c.book.get();
        const first = D.mounted()[0];
        const now = [axis.max(), first && D.identity(first), snap?.rows.length, snap?.pages].join('/');
        if (now !== stamp) { stamp = now; lastChange = performance.now(); stuck = 0; }
        found = completeHistory();
        if (found) break;
        if (!axis.oldest()) {
          lastChange = performance.now();
          if (++stuck > 24) break;
          continue;
        }
        const delay = modern || (snap && !snap.complete) ? 8000 : 1900;
        progress('Loading earlier turns…');
        if (performance.now() - lastChange >= delay && !c.pending) break;
      }
      if (!found && walking() && axis.oldest()) {
        c.ledger = new D.Ledger();
        await scan(c);
        let stopped = 0;
        let atEnd = false;
        while (walking()) {
          if (completeHistory()) { found = true; break; }
          if (axis.newest()) {
            await pause(350);
            if (!walking()) break;
            await scan(c);
            if (axis.newest()) { atEnd = true; break; }
          }
          const before = axis.position();
          const percentage = Math.floor(100 * (1 - before / Math.max(1, axis.max())));
          progress('Checking loaded turns · ' + percentage + '%');
          axis.go(before - Math.max(50, Math.floor(el.clientHeight * .62)));
          await pause(145);
          if (!walking()) break;
          await scan(c);
          stopped = axis.position() >= before - 1 ? stopped + 1 : 0;
          if (stopped > 10) break;
        }
        c.ledger.checked = atEnd && !job.stop && !c.ledger.switched;
        c.ledger.traversed = c.ledger.checked;
        c.scannedTop = c.ledger.checked;
      }
      if (found && c.book.get()?.complete && !job.stop) c.ledger = new D.Ledger();
    } catch {
      c.note = 'Scan interrupted. Refresh and try again.';
    } finally {
      document.removeEventListener('wheel', stop, true);
      document.removeEventListener('touchstart', stop, true);
      try {
        if (stillHere()) {
          el.style.overflowAnchor = 'none';
          axis.go(start);
          await pause(160);
          const restored = anchor?.isConnected ? anchor : D.mounted().find(node => anchorId && D.identity(node) === anchorId);
          if (restored && anchorY !== undefined && start >= 5) axis.go(axis.position() - (restored.getBoundingClientRect().top - anchorY));
          else axis.go(start);
          await pause(80);
          await scan(c);
        }
      } finally {
        el.style.overflowAnchor = originalAnchor;
        c.sweep = null;
        if (job.stop) c.note = 'Scan stopped.';
        else if (!c.note && !outcome(c).report.complete) c.note = 'Some turns are still missing. Try an exported JSON file.';
        publish(c); schedule();
      }
    }
  }
  async function command(action) {
    const c = route();
    if (!state(c).active) throw Error('Open a ChatGPT conversation.');
    if (action.key && action.key !== c.key) throw Error('The conversation changed.');
    if (action.type === 'scan') {
      if (D.isStreaming()) throw Error('Wait for the reply to finish.');
      sweep(c).catch(error => { c.note = error.message; publish(c); });
    } else if (action.type === 'stop') {
      if (c.sweep) c.sweep.stop = true;
    } else if (action.type === 'archive') {
      await call({ op: 'archive', id: c.id });
    } else if (action.type === 'backup') {
      await call({ op: 'backup' });
    } else {
      if (action.type === 'profile' && !c.id) throw Error('Open a saved conversation to set its profile.');
      if (action.type === 'sample') {
        await scan(c);
        const r = state(c).report;
        if (c !== current || c.key !== action.key || r.tokens !== action.tokens || !r.complete ||
          r.busy || r.error || r.pending || r.sweep || r.holding || r.unsettled || r.streaming) throw Error('Scan the complete chat again before calibrating.');
      }
      const profile = C.profileOf(prefs, c.key, c.detected);
      if (action.profile !== undefined && action.profile !== profile) throw Error('The conversation profile changed.');
      prefs = await call({ op: 'settings', detected: c.detected, action: { ...action, profile, key: c.key } });
    }
    publish(c);
    return state(c);
  }
  chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (sender.id !== chrome.runtime.id || (sender.url && !sender.url.startsWith(chrome.runtime.getURL('')))) return;
    (async () => {
      const c = route();
      if (message.op === 'state') return state(c);
      if (message.op === 'command') return command(message.action);
      if (message.op === 'import' && sender.url?.startsWith(chrome.runtime.getURL('import.html'))) {
        if (!c.id || message.id !== c.id) throw Error('Return to the original chat and reopen Import history.');
        if (!message.snapshot?.complete || !Array.isArray(message.snapshot.rows)) throw Error('The export is incomplete.');
        c.book.add({ ...message.snapshot, rows: await hashed(c, message.snapshot.rows), kind: 'archive' });
        c.note = ''; c.error = '';
        await scan(c);
        if (c !== current) throw Error('The chat changed.');
        return state(c);
      }
      throw Error('Unknown action.');
    })().then(value => reply({ value }), error => reply({ error: error.message }));
    return true;
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes.prefs) return;
    prefs = C.settings(changes.prefs.newValue);
    const c = route();
    if (!prefs.remember) { c.saved = null; c.lastSaved = ''; c.cacheFailed = false; }
    publish(c);
  });
  route();
  chrome.storage.local.get('prefs').then(value => {
    prefs = C.settings(value.prefs);
    ready = true;
    mount();
    publish(route());
    schedule();
  });
})();

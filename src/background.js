'use strict';
importScripts('core.js', 'tokenizer.js');
const C = MeterCore;
let queue = Promise.resolve();
function serial(fn) {
  const run = queue.then(fn, fn);
  queue = run.catch(() => {});
  return run;
}
async function prefs() {
  return C.settings((await chrome.storage.local.get('prefs')).prefs);
}
function removeSample(line, key) {
  line.samples = line.samples.filter(sample => sample.key !== key);
  if (!line.samples.length && line.mode === 'sample') {
    line.mode = line.limit === C.defaults.limit ? 'default' : 'manual';
  }
}
async function edit(action, detected) {
  const s = await prefs();
  const profile = C.profileOf(s, action.key, detected);
  const line = profile ? s.profiles[profile] : s;
  if (action.type === 'profile') {
    if (!C.isKey(action.key) || !C.isProfile(action.choice)) {
      throw Error('Choose a conversation profile.');
    }
    s.profileOverrides[action.key] = action.choice;
  } else {
    if (action.profile !== profile) throw Error('The conversation profile changed. Reopen settings.');
    if (action.type === 'prefs') {
      if (!C.int(action.limit, 1, 1e9) || !C.int(action.first, 1, 98) || !C.int(action.second, action.first + 1, 99)) {
        throw Error('Enter a valid alert line and two ascending percentages.');
      }
      if (action.mode === 'sample' && (!profile || !line.samples.length)) throw Error('Add a calibration sample first.');
      Object.assign(line, { limit: action.limit, first: action.first, second: action.second, mode: action.mode });
      Object.assign(s, { alerts: !!action.alerts, widget: !!action.widget, corner: action.corner });
      if (typeof action.remember === 'boolean') s.remember = action.remember;
      if (typeof action.desktop === 'boolean') {
        s.desktop = action.desktop && await chrome.permissions.contains({ permissions: ['notifications'] });
      }
    } else if (action.type === 'sample' || action.type === 'assignSample') {
      if (!C.isProfile(profile) || !C.isKey(action.key)) throw Error('Invalid calibration sample.');
      const tokens = action.type === 'assignSample' ? s.samples.find(sample => sample.key === action.key)?.tokens : action.tokens;
      if (!C.int(tokens, 1, 1e9)) throw Error('Invalid calibration sample.');
      removeSample(s, action.key);
      for (const candidate of ['chat', 'work']) removeSample(s.profiles[candidate], action.key);
      line.samples.push({ key: action.key, tokens });
      line.mode = 'sample';
    } else if (action.type === 'remove') {
      if (!profile || !C.isKey(action.sampleKey)) throw Error('Invalid calibration sample.');
      removeSample(line, action.sampleKey);
    } else throw Error('Unknown setting.');
  }
  const next = C.settings(s);
  await chrome.storage.local.set({ prefs: next });
  if (action.type === 'prefs' && !next.remember) await clearHistory();
  return next;
}
async function restore(file) {
  const restored = C.restoreBackup(await prefs(), file);
  if (restored.desktop) restored.desktop = await chrome.permissions.contains({ permissions: ['notifications'] });
  await chrome.storage.local.set({ prefs: restored });
  return {
    chat: restored.profiles.chat.samples.length,
    work: restored.profiles.work.samples.length,
    unassigned: restored.samples.length,
  };
}
const historyName = (key) => 'counts.' + key;
async function historyIndex() {
  return (await chrome.storage.local.get('countsIndex')).countsIndex || [];
}
async function clearHistory() {
  const keys = (await historyIndex()).map((x) => historyName(x.key));
  await chrome.storage.local.remove([...keys, 'countsIndex']);
}
async function remember(key, data) {
  if (!(await prefs()).remember || !C.isKey(key)) return false;
  const clean = C.unpack(data);
  if (!clean) return false;
  const safe = C.pack(clean.rows, {
    complete: true,
    source: 'cache',
    estimated: clean.estimated,
    archive: clean.archive,
    date: /^[0-9/.\-]{1,20}$/.test(clean.date) ? clean.date : '',
  });
  if (!safe) return false;
  const size = JSON.stringify(safe).length + 160,
    max = 4 * 1024 * 1024;
  if (size > max) return false;
  const index = (await historyIndex()).filter((x) => x.key !== key);
  let used = index.reduce((n, v) => n + v.size, 0);
  const drop = [];
  while (index.length && used + size > max) {
    const old = index.shift();
    used -= old.size;
    drop.push(historyName(old.key));
  }
  if (drop.length) await chrome.storage.local.remove(drop);
  index.push({ key, size });
  await chrome.storage.local.set({ [historyName(key)]: safe, countsIndex: index });
  return true;
}
const clear = (tabId) => chrome.action.setBadgeText({ tabId, text: '' }).catch(() => {});
chrome.tabs.onUpdated.addListener((id, info) => {
  if (info.status === 'loading') clear(id);
});
async function show(tabId, key, r, detected) {
  if (!r || !C.isKey(key)) {
    await clear(tabId);
    return {};
  }
  const all = await prefs();
  const profile = C.profileOf(all, key, detected);
  const s = C.forProfile(all, profile);
  const v = C.status(r, s);
  const color = ['#14665c', '#915309', '#b54018', '#ad243b', '#ad243b'][v.level];
  const text = r.full
    ? 'FULL'
    : r.error
      ? '!'
      : v.known
        ? v.pct > 999
          ? '999+'
          : v.pct + '%'
        : v.level
          ? '!'
          : '…';
  const title =
    'Chat Meter · ' +
    (r.full
      ? 'Chat full'
      : r.error
        ? 'Count unavailable'
        : C.fmt(r.tokens) + ' token · ' + (v.known ? 'Alert line ' + v.pct + '%' : 'Partial history'));
  await Promise.all([
    chrome.action.setBadgeBackgroundColor({ tabId, color }),
    chrome.action.setBadgeText({ tabId, text }),
    chrome.action.setTitle({ tabId, title }),
  ]);
  if (!s.alerts || !v.level || ((r.busy || r.sweep || r.error || r.holding) && !r.full)) return {};
  // Separate site notices from adjustable thresholds. Persist only a hash,
  // the threshold configuration and the highest level for this browser run.
  const name = 'alarm.' + key + (r.full ? '' : '.' + (profile || 'default'));
  const prior = (await chrome.storage.session.get(name))[name] || {};
  const config = [v.limit, s.first, s.second].join('-');
  const peak = prior.config === config ? prior.peak || 0 : 0;
  if ((r.full && prior.full) || (!r.full && peak >= v.level)) return {};
  await chrome.storage.session.set({
    [name]: { config, peak: r.full ? peak : v.level, full: r.full || !!prior.full },
  });
  const message = C.alarmText(r, s);
  if (s.desktop && (await chrome.permissions.contains({ permissions: ['notifications'] }))) {
    try {
      await chrome.notifications.create('meter-' + key, {
        type: 'basic',
        iconUrl: chrome.runtime.getURL('icons/128.png'),
        title: 'Chat Meter · ' + v.stage,
        message,
      });
    } catch {}
  }
  return { alarm: { message, level: v.level }, profile };
}
chrome.runtime.onMessage.addListener((m, sender, respond) => {
  if (sender.id === chrome.runtime.id && sender.url === chrome.runtime.getURL('backup.html') && m?.op === 'restoreSettings') {
    serial(() => restore(m.file)).then(value => respond({ value }), error => respond({ error: error.message }));
    return true;
  }
  if (
    sender.id !== chrome.runtime.id ||
    sender.frameId !== 0 ||
    !sender.tab?.id ||
    sender.origin !== 'https://chatgpt.com'
  )
    return;
  const tabId = sender.tab.id;
  (async () => {
    switch (m?.op) {
      case 'loadCounts': {
        if (sender.tab.incognito || !C.isKey(m.key) || !(await prefs()).remember) return null;
        const name = historyName(m.key);
        return serial(async () => (await chrome.storage.local.get(name))[name] || null);
      }
      case 'saveCounts':
        if (sender.tab.incognito) return false;
        return serial(() => remember(m.key, m.data));
      case 'measure': {
        if (!Array.isArray(m.texts) || m.texts.some((x) => typeof x !== 'string'))
          throw Error('Invalid text input.');
        const count = await MeterTokens.load();
        return m.texts.map((t) => MeterTokens.measure(t, count));
      }
      case 'settings':
        return serial(() => edit(m.action, m.detected));
      case 'report':
        return serial(() => show(tabId, m.key, m.report, m.detected));
      case 'backup':
        await chrome.runtime.openOptionsPage();
        return true;
      case 'archive': {
        if (!/^[a-zA-Z0-9_-]+$/.test(m.id) || C.pathId(new URL(sender.url).pathname) !== m.id)
          throw Error('Refresh this chat and try again.');
        const hash = new URLSearchParams({ tab: String(tabId), id: m.id });
        await chrome.tabs.create({ url: chrome.runtime.getURL('import.html') + '#' + hash });
        return true;
      }
      default:
        throw Error('Unknown action.');
    }
  })().then(
    (value) => respond({ value }),
    (e) => respond({ error: e.message || 'Chat Meter could not finish.' }),
  );
  return true;
});

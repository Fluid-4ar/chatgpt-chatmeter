'use strict';
globalThis.MeterCore = (() => {
  const defaults = {
    limit: 100000,
    first: 80,
    second: 90,
    alerts: true,
    desktop: false,
    widget: true,
    corner: 'bottom-right',
    remember: true,
    mode: 'default',
    samples: [],
  };
  const int = (n, min, max) => Number.isSafeInteger(n) && n >= min && n <= max;
  const isKey = (s) => typeof s === 'string' && /^[a-f0-9]{32}$/.test(s);
  const isProfile = value => value === 'chat' || value === 'work';
  const profileName = value => ({ chat: 'Chat', work: 'Work' })[value] || 'Unassigned';
  function alertSettings(v = {}) {
    v ||= {};
    const s = { limit: defaults.limit, first: defaults.first, second: defaults.second, mode: 'default', samples: [] };
    if (int(v.limit, 1, 1e9)) s.limit = v.limit;
    if (int(v.first, 1, 98) && int(v.second, v.first + 1, 99)) {
      s.first = v.first;
      s.second = v.second;
    }
    const samples = new Map();
    if (Array.isArray(v.samples)) {
      for (const sample of v.samples) {
        if (isKey(sample?.key) && int(sample.tokens, 1, 1e9)) {
          samples.delete(sample.key);
          samples.set(sample.key, { key: sample.key, tokens: sample.tokens });
        }
      }
    }
    s.samples = [...samples.values()].slice(-40);
    s.mode =
      v.mode === 'sample' && s.samples.length ? 'sample' : v.mode === 'manual' ? 'manual' : 'default';
    if (s.mode === 'default') s.limit = defaults.limit;
    return s;
  }
  function settings(v = {}) {
    v ||= {};
    const s = { ...defaults, ...alertSettings(v) };
    for (const key of ['alerts', 'desktop', 'widget', 'remember']) {
      if (typeof v[key] === 'boolean') s[key] = v[key];
    }
    const corners = ['top-left', 'top-right', 'bottom-left', 'bottom-right'];
    s.corner = corners.includes(v.corner) ? v.corner : v.corner === 'left' ? 'top-left' : defaults.corner;
    s.profiles = { chat: alertSettings(v.profiles?.chat), work: alertSettings(v.profiles?.work) };
    s.profileOverrides = Object.fromEntries(
      Object.entries(v.profileOverrides || {}).filter(([key, value]) => isKey(key) && isProfile(value)),
    );
    return s;
  }
  function profileOf(prefs, key, detected) {
    return prefs.profileOverrides?.[key] || (isProfile(detected) ? detected : 'chat');
  }
  function forProfile(prefs, profile) {
    const { profiles, profileOverrides, ...common } = prefs;
    return { ...common, ...profiles[isProfile(profile) ? profile : 'chat'] };
  }
  function restoreBackup(current, file) {
    if (file?.format && (file.format !== 'ChatMeterSettings' || file.version !== 1)) {
      throw Error('Unsupported Chat Meter backup.');
    }
    const raw = file?.prefs ?? file;
    if (!raw || !int(raw.limit, 1, 1e9) || !Array.isArray(raw.samples) ||
        !['default', 'manual', 'sample'].includes(raw.mode)) {
      throw Error('Choose a Chat Meter settings backup.');
    }
    const incoming = settings(raw);
    const next = { ...incoming, remember: current.remember,
      profileOverrides: { ...current.profileOverrides, ...incoming.profileOverrides } };
    for (const profile of ['chat', 'work']) {
      const old = current.profiles[profile];
      const restored = incoming.profiles[profile];
      next.profiles[profile] = { ...(raw.profiles?.[profile] ? restored : old),
        samples: [...old.samples, ...restored.samples] };
    }
    const assigned = new Map();
    for (const source of [current, incoming]) {
      for (const profile of ['chat', 'work']) {
        for (const sample of source.profiles[profile].samples) assigned.set(sample.key, profile);
      }
    }
    for (const profile of ['chat', 'work']) {
      next.profiles[profile].samples = next.profiles[profile].samples.filter(sample => assigned.get(sample.key) === profile);
    }
    next.samples = [...current.samples, ...incoming.samples].filter(sample => !assigned.has(sample.key));
    return settings(next);
  }
  function percentile(sorted, p) {
    const i = (sorted.length - 1) * p;
    const left = Math.floor(i);
    const right = Math.ceil(i);
    return sorted[left] + (i - left) * (sorted[right] - sorted[left]);
  }
  function calibration(samples) {
    if (!samples.length) return null;
    const sorted = samples.map(sample => sample.tokens).sort((a, b) => a - b);
    const count = sorted.length;
    const median = Math.round(percentile(sorted, .5));
    if (count < 5) return { count, provisional: true, median, line: median, low: null, high: null };
    const low = Math.floor(percentile(sorted, .25));
    const high = Math.ceil(percentile(sorted, .75));
    return { count, provisional: false, median, low, high, line: low };
  }
  function budget(prefs) {
    return prefs.mode === 'sample' ? calibration(prefs.samples)?.line ?? defaults.limit : prefs.limit;
  }
  const fmt = (n) => Number(n).toLocaleString('en-US');
  const percent = (n, d) => Math.floor((n * 100) / d);
  const trigger = (s, t) => Math.ceil((budget(s) * t) / 100);
  function status(report, s) {
    const limit = budget(s),
      n = report.tokens,
      pct = percent(n, limit);
    const level = report.full
      ? 4
      : n >= limit
        ? 3
        : n >= trigger(s, s.second)
          ? 2
          : n >= trigger(s, s.first)
            ? 1
            : 0;
    const known = report.complete && !report.error && !report.busy && !report.sweep;
    const ratio = limit ? Math.min(n / limit, 1) : 0;
    const stage = ['', 'Early alert', 'Near alert line', 'Alert line reached', 'Chat full'][level];
    const remaining = known && !report.full ? limit - n : null;
    return { limit, pct, level, known, ratio, stage, remaining };
  }
  const body = (r) => r.role === 'user' || r.role === 'assistant';
  function total(rows) {
    const out = {
      tokens: 0,
      chars: 0,
      users: 0,
      replies: 0,
      userTokens: 0,
      replyTokens: 0,
      media: 0,
      tools: 0,
      other: 0,
      pending: false,
    };
    for (const r of rows) {
      if (!body(r)) {
        if (r.role === 'tool') out.tools++;
        else out.other++;
        continue;
      }
      out.tokens += r.tokens;
      out.chars += r.chars;
      if (r.role === 'user') {
        out.users++;
        out.userTokens += r.tokens;
      } else {
        out.replies++;
        out.replyTokens += r.tokens;
      }
      if (r.media) out.media++;
      if (r.pending) out.pending = true;
    }
    return out;
  }
  // A list is complete only when the newest page and EACH older page are
  // connected by the actual before cursor. Scrolling over a gap cannot prove it.
  function assemble(pages) {
    let p = pages.get('');
    if (!p) {
      // An observer attached after the newest page was received may see only
      // an older page. This is evidence of incomplete coverage.
      const older = [...pages.values()].sort((a, b) => b.serial - a.serial)[0];
      return older ? { ...older, complete: false, pages: 1 } : null;
    }
    const groups = [],
      seen = new Set();
    const latest = p.next === false;
    let ok = latest,
      done = false;
    const serial = p.serial;
    while (p) {
      groups.push(p.rows);
      if (p.bad) ok = false;
      if (p.prev === false) {
        done = true;
        break;
      }
      if (p.prev !== true || !p.cursor || seen.has(p.cursor)) break;
      seen.add(p.cursor);
      p = pages.get(p.cursor);
    }
    const dedup = new Map();
    for (const rows of groups.reverse())
      for (const r of rows) {
        const old = dedup.get(r.id);
        if (old && (old.role !== r.role || old.tokens !== r.tokens || old.chars !== r.chars)) ok = false;
        dedup.set(r.id, r);
      }
    return {
      kind: 'list',
      serial,
      rows: [...dedup.values()],
      complete: ok && done,
      latest,
      bad: !ok,
      older: !done,
      pages: groups.length,
    };
  }
  class Book {
    constructor() {
      this.pages = new Map();
      this.tree = null;
      this.archive = null;
      this.cached = undefined;
    }
    add(p) {
      this.cached = undefined;
      if (p.kind === 'archive') {
        this.archive = p;
        return;
      }
      if (p.kind === 'tree') {
        if (!p.before && (!this.tree || this.tree.serial <= p.serial)) this.tree = p;
        return;
      }
      if (p.kind !== 'list') return;
      if ((this.pages.get(p.before)?.serial ?? -1) > p.serial) return;
      this.pages.set(p.before, p);
    }
    get() {
      if (this.cached !== undefined) return this.cached;
      const live = [this.tree, assemble(this.pages)]
        .filter(Boolean)
        .sort((a, b) => Number(b.complete) - Number(a.complete) || b.serial - a.serial);
      this.cached = this.archive && !live[0]?.complete ? this.archive : live[0] || this.archive || null;
      return this.cached;
    }
  }
  function combine(snap, dom, allowProvisional = false) {
    const result = (rows, source, complete, reason = '', extra = {}) => ({
      rows,
      ...total(rows),
      source,
      complete,
      reason,
      ...extra,
    });
    const page = (reason = '', verified = false) => result(dom.rows, 'dom', verified, reason);
    if (!snap) return page(dom.checked ? '' : dom.gap ? 'gap' : 'page', Boolean(dom.checked));
    const rows = snap.rows,
      visible = rows.filter(body);
    const index = new Map(visible.map((r, i) => [r.id, i]));
    const tools = new Set(rows.filter((r) => r.role === 'tool').map((r) => r.id));
    const more = {
      pages: snap.pages || 0,
      date: snap.date || '',
      archive: snap.kind === 'archive' || !!snap.archive,
      reused: snap.kind === 'cache',
      estimated: !!snap.estimated,
    };
    let last = -1,
      changed = false,
      conflict = false;
    const append = [],
      updates = new Map();
    for (const r of dom.rows) {
      if (r.role === 'assistant' && tools.has(r.id)) continue;
      const i = index.get(r.id);
      if (i === undefined) {
        if (last === visible.length - 1 && (last >= 0 || !visible.length)) append.push(r);
        else conflict = true;
        continue;
      }
      if (i <= last || visible[i].role !== r.role || append.length) conflict = true;
      last = i;
      if (r.pending || visible[i].pending) {
        updates.set(r.id, r);
        changed = true;
      }
    }
    if (conflict) {
      // A different branch, a missing prefix or an old archive must never be
      // summed onto a new branch. A fully traversed page can stand on its own.
      if (!snap.complete && !dom.checked && visible.length > dom.rows.length)
        return result(rows, snap.kind, false, 'missing', more);
      if (!snap.complete) return page('missing', false);
      return page(dom.checked ? '' : 'conflict', Boolean(dom.checked));
    }
    const merged = changed ? rows.map((r) => updates.get(r.id) || r) : rows.slice();
    merged.push(...append);
    const mixed = changed || append.length > 0;
    const complete = Boolean(
      snap.complete && (!mixed || (!dom.gap && (allowProvisional || append.every((r) => r.stable !== false)))),
    );
    return result(
      merged,
      mixed ? 'live' : snap.kind,
      complete,
      complete ? '' : snap.complete ? 'gap' : 'missing',
      more,
    );
  }
  // Accept an old prefix only if the freshly observed messages reproduce
  // the WHOLE cached suffix in order, including its last visible message.
  // A fork, missing bridge, stale older page or absent live evidence fails closed.
  function resume(saved, snap, dom) {
    if (!saved?.rows.length || snap?.complete || (!snap && dom.checked)) return null;
    if (snap && (!snap.latest || snap.bad)) return null;
    if (!snap && (!dom.atEnd || dom.gap)) return null;
    let recent = snap ? snap.rows : dom.rows,
      renderedTail = false;
    if (snap && !dom.gap) {
      const last = snap.rows.filter(body).at(-1);
      const anchor = dom.rows.findIndex((r) => r.id === last?.id && r.role === last.role);
      if (anchor >= 0 && anchor < dom.rows.length - 1) {
        recent = [...snap.rows, ...dom.rows.slice(anchor + 1)];
        renderedTail = true;
      }
    }
    const old = saved.rows.filter(body),
      now = recent.filter(body);
    if (!now.length || !old.length) return null;
    const at = old.findIndex((r) => r.id === now[0].id);
    if (at < 0 || (at === 0 && snap?.older) || old.length - at > now.length) return null;
    for (let i = at; i < old.length; i++) {
      const a = old[i],
        b = now[i - at];
      if (a.id !== b.id || a.role !== b.role || b.stable === false) return null;
    }
    if (now.slice(old.length - at).some((r) => r.stable === false)) return null;
    let rows;
    if (snap) {
      // Recount the observed suffix from the latest raw records. Preserve
      // only the part before the first shared record, including older tools.
      const pos = new Map(saved.rows.map((r, i) => [r.id, i]));
      const j = recent.findIndex((r) => pos.has(r.id));
      if (j < 0 || recent.slice(0, j).some(body)) return null;
      rows = [...saved.rows.slice(0, pos.get(recent[j].id)), ...recent];
    } else {
      // Keep raw token counts for the matched messages. Rendered text may
      // have lost Markdown syntax. Only a new tail needs the page estimate.
      rows = [...saved.rows, ...now.slice(old.length - at)];
    }
    if (new Set(rows.map((r) => r.id)).size !== rows.length) return null;
    return {
      kind: 'cache',
      complete: true,
      rows,
      estimated: saved.estimated || renderedTail || (!snap && now.length > old.length - at),
      archive: saved.archive,
      date: saved.date,
    };
  }
  function plan(snap, dom, saved = null) {
    const reused = resume(saved, snap, dom);
    // If both API edges were reached but a content format was unknown,
    // a separately traversed, continuous page may still give a DOM estimate.
    // An explicitly missing older page always blocks this fallback.
    if (
      snap?.kind === 'list' &&
      !snap.complete &&
      snap.latest &&
      snap.older === false &&
      dom.checked &&
      dom.traversed
    ) {
      const ids = new Set(dom.rows.map((r) => r.id));
      if (snap.rows.filter(body).every((r) => ids.has(r.id))) {
        const rows = dom.rows;
        return {
          rows,
          report: { ...total(rows), source: 'dom', complete: true, reason: '', estimated: true },
        };
      }
    }
    const { rows, ...report } = combine(reused || snap, dom);
    if (saved && !report.complete) report.cacheMismatch = true;
    return { rows, report };
  }
  function reconcile(snap, dom) {
    return plan(snap, dom).report;
  }
  function follow(verified, fresh, waiting = false) {
    if (!verified?.rows.length) return null;
    const previous = verified.rows.filter(body);
    const tail = previous.at(-1);
    if (!tail) return null;
    const oldIds = new Set(verified.rows.map(row => row.id));
    const foundTail = fresh.rows.some(row => row.id === tail.id && row.role === tail.role);
    // A fresh mounted window can anchor an append even when the scroll
    // traversal ledger has gaps from earlier windows.
    if (foundTail || (!fresh.atEnd && fresh.rows.every(row => oldIds.has(row.id)))) {
      const { rows, ...report } = combine(verified, { ...fresh, gap: false }, true);
      if (report.complete) return { rows, report };
    }
    // A composer submission can identify a new turn even if virtualization
    // has already removed the entire previous window. Match the submitted
    // prompt to exactly one new user message at the live end.
    if (waiting && fresh.atEnd) {
      const matches = fresh.rows.filter(row => row.submitted && row.role === 'user' && !oldIds.has(row.id));
      if (matches.length === 1) {
        const append = fresh.rows.slice(fresh.rows.indexOf(matches[0]));
        if (append.every((row, i) => !oldIds.has(row.id) && (i === 0 || row.role === 'assistant'))) {
          const rows = [...verified.rows, ...append];
          return { rows, report: { ...total(rows), source: 'live', complete: true, estimated: true,
            archive: !!verified.archive, date: verified.date || '' } };
        }
      }
    }
    if (waiting || !fresh.rows.length) {
      return { rows: verified.rows, report: { ...total(verified.rows), source: verified.kind,
        complete: true, estimated: !!verified.estimated, holding: true } };
    }
    return null;
  }
  // Caller supplies chat-scoped hashed IDs. The storage format has no fields
  // for message text, URLs, titles, attachment names or login information.
  function pack(rows, r) {
    if (
      !r.complete ||
      r.pending ||
      !rows.some(body) ||
      rows.some((x) => !isKey(x.id) || x.stable === false)
    )
      return null;
    return {
      v: 1,
      estimated: !!r.estimated || ['dom', 'live'].includes(r.source),
      archive: !!r.archive,
      date: r.date || '',
      rows: rows.map((x) => [x.id, x.role, x.tokens || 0, x.chars || 0, x.media ? 1 : 0]),
    };
  }
  function unpack(x) {
    if (x?.v !== 1 || !Array.isArray(x.rows) || !x.rows.length) return null;
    const rows = [],
      ids = new Set();
    for (const entry of x.rows) {
      if (!Array.isArray(entry)) return null;
      const [id, role, tokens, chars, media] = entry;
      if (
        !isKey(id) ||
        ids.has(id) ||
        !['user', 'assistant', 'tool', 'other'].includes(role) ||
        !int(tokens, 0, 1e9) ||
        !int(chars, 0, 1e9)
      )
        return null;
      ids.add(id);
      rows.push({ id, role, tokens, chars, media: !!media });
    }
    return {
      rows,
      estimated: !!x.estimated,
      archive: !!x.archive,
      date: typeof x.date === 'string' ? x.date : '',
    };
  }
  function pathId(path) {
    return path.match(/(?:^|\/)c\/([A-Za-z0-9_-]+)(?:\/|$)/)?.[1] || '';
  }
  async function digest(id) {
    const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('ChatMeter-v1/' + id));
    return Array.from(new Uint8Array(b).slice(0, 16), (n) => n.toString(16).padStart(2, '0')).join('');
  }
  function alarmText(report, prefs) {
    const value = status(report, prefs);
    if (report.full) return 'ChatGPT reports that this chat is full.';
    const amount = value.level === 3 ? '100%' : (value.level === 2 ? prefs.second : prefs.first) + '%';
    return fmt(report.tokens) + ' text tokens' + (value.known ? '' : ' scanned') + ' · ' + amount + ' alert crossed.';
  }
  function notice(str) {
    const t = String(str).replace(/\s+/g, ' ').trim();
    if (t.length > 600) return false;
    if (
      /(?:you(?:['’]ve| have) reached the maximum length for this conversation|this (?:chat|conversation) has reached (?:its|the) maximum length|^(?:context window full|chat memory full)(?:[.! ]|$)|^(?:上下文窗口已满|聊天记忆已满|上下文視窗已滿))/i.test(
        t,
      )
    )
      return true;
    const zh = t
      .replace(/對/g, '对')
      .replace(/話/g, '话')
      .replace(/達/g, '达')
      .replace(/長/g, '长')
      .replace(/過/g, '过')
      .replace(/這/g, '这')
      .replace(/當/g, '当')
      .replace(/該/g, '该')
      .replace(/個/g, '个')
      .replace(/\s/g, '');
    const thread = '(?:本次?|此|该|这个|这次|当前|这段)(?:对话|聊天)';
    const hit = '(?:达到|超出|超过)(?:了)?';
    const length = '(?:最大长度|最长长度|长度上限|最大对话长度|最大字数限制)';
    return new RegExp(
      thread +
        '[^。！？]{0,12}' +
        hit +
        '(?:其|允许的)?' +
        length +
        '|' +
        hit +
        thread +
        '的?' +
        length +
        '|' +
        thread +
        '的?长度已达(?:到)?上限',
    ).test(zh);
  }
  return {
    defaults,
    settings,
    isProfile,
    profileName,
    profileOf,
    forProfile,
    restoreBackup,
    budget,
    calibration,
    fmt,
    trigger,
    status,
    total,
    assemble,
    Book,
    reconcile,
    plan,
    follow,
    pack,
    unpack,
    resume,
    pathId,
    digest,
    alarmText,
    notice,
    body,
    isKey,
    int,
  };
})();

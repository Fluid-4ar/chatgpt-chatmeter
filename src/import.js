'use strict';

(() => {
  const C = MeterCore;
  const $ = id => document.getElementById(id);
  const params = new URLSearchParams(location.hash.slice(1));
  const tabId = Number(params.get('tab'));
  const id = params.get('id');
  function say(text, error = false) {
    $('status').hidden = false;
    $('status').textContent = text;
    $('status').classList.toggle('error', error);
  }
  async function consume(obj) {
    const p = meterReadPage(obj, id);
    if (!p) throw Error('Unknown conversation format.');
    const snap = p.kind === 'list' ? C.assemble(new Map([['', p]])) : p;
    if (!snap.complete) throw Error('This export is incomplete or contains unsupported messages.');
    const count = await MeterTokens.load();
    const rows = snap.rows.map(({ id, role, text, media, pending }) => ({
      id, role, media, pending, ...(typeof text === 'string' ? MeterTokens.measure(text, count) : {}),
    }));
    const total = C.total(rows);
    const time = obj.update_time ?? obj.conversation?.update_time;
    const when = new Date(typeof time === 'number' ? time * 1000 : time);
    const date = Number.isNaN(+when) ? '' : when.toLocaleDateString('en-US');
    const response = await chrome.tabs.sendMessage(tabId, { op: 'import', id, snapshot: { rows, date, complete: true } }, { frameId: 0 }).catch(() => null);
    if (!response || response.error) throw Error(response?.error || 'Reopen Import history from the chat tab.');
    $('tokens').textContent = C.fmt(total.tokens);
    $('messages').textContent = C.fmt(total.users + total.replies);
    $('details').hidden = false;
    const report = response.value.report;
    say(report.complete ? 'Imported.' : 'The export and the live branch do not match.');
  }
  $('files').onchange = async () => {
    const files = [...$('files').files];
    if (!files.length) return;
    $('files').disabled = true;
    $('details').hidden = true;
    try {
      if (!id || !Number.isInteger(tabId) || tabId <= 0) throw Error('Open Import history from the chat panel.');
      for (const [i, file] of files.entries()) {
        if (!/\.json$/i.test(file.name)) throw Error('Unzip the export and choose a JSON file.');
        let last = -1;
        const progress = bytes => {
          const pct = Math.floor(bytes / Math.max(1, file.size) * 100);
          if (pct !== last) { say('Searching file ' + (i + 1) + ' of ' + files.length + ' · ' + pct + '%'); last = pct; }
        };
        for await (const obj of MeterReader(file, progress)) {
          const chat = obj.conversation ?? obj.data?.conversation ?? obj;
          if ((chat.conversation_id ?? chat.id) !== id) continue;
          say('Counting this chat…');
          await consume(obj);
          return;
        }
      }
      say('This chat was not found in the selected files.', true);
    } catch (error) {
      say(error instanceof SyntaxError ? 'This JSON file could not be read.' : error.message || 'Import failed.', true);
    } finally {
      $('files').disabled = false;
      $('files').value = '';
    }
  };
  $('return').onclick = async () => {
    try { await chrome.tabs.update(tabId, { active: true }); }
    catch { say('The chat tab is closed.', true); }
  };
})();

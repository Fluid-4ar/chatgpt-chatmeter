'use strict';

(() => {
  const $ = id => document.getElementById(id);
  function say(text, error = false) {
    $('status').hidden = false;
    $('status').textContent = text;
    $('status').classList.toggle('error', error);
  }
  async function read() {
    return MeterCore.settings((await chrome.storage.local.get('prefs')).prefs);
  }
  async function refresh() {
    const prefs = await read();
    $('summary').textContent = 'Samples · Chat ' + prefs.profiles.chat.samples.length +
      ' / Work ' + prefs.profiles.work.samples.length + ' / Unassigned ' + prefs.samples.length;
  }
  $('export').onclick = async () => {
    try {
      const data = { format: 'ChatMeterSettings', version: 1, prefs: await read() };
      const blob = new Blob([JSON.stringify(data, null, 2) + '\n'], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'ChatMeter-settings.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      say('Settings exported.');
    } catch {
      say('Could not export settings.', true);
    }
  };
  $('restore').onchange = async () => {
    const file = $('restore').files[0];
    if (!file) return;
    $('restore').disabled = true;
    try {
      if (file.size > 2 * 1024 * 1024) throw Error('Choose a Chat Meter settings file.');
      const value = JSON.parse(await file.text());
      const result = await chrome.runtime.sendMessage({ op: 'restoreSettings', file: value });
      if (!result?.value) throw Error(result?.error || 'Could not restore settings.');
      await refresh();
      say('Settings restored and samples merged.');
    } catch (error) {
      say(error instanceof SyntaxError ? 'Could not read this JSON file.' : error.message, true);
    } finally {
      $('restore').disabled = false;
      $('restore').value = '';
    }
  };
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.prefs) refresh().catch(() => {});
  });
  refresh().catch(() => say('Could not read settings.', true));
})();

'use strict';
(() => {
  let tabId;
  let version = 0;
  async function request(op, action) {
    if (!tabId) throw Error('Open a ChatGPT conversation.');
    let result;
    try { result = await chrome.tabs.sendMessage(tabId, { op, action }, { frameId: 0 }); }
    catch { throw Error('Open or refresh a ChatGPT conversation.'); }
    if (!result || result.error) throw Error(result?.error || 'Chat Meter could not connect to this tab.');
    return result.value;
  }
  const ui = MeterUI.mount(document.getElementById('app'), true, action => {
    version++;
    return request('command', action);
  });
  async function refresh() {
    const n = version;
    try {
      const state = await request('state');
      if (n === version) ui.update(state);
    } catch {
      if (n === version) ui.update(null);
    }
  }
  chrome.tabs.query({ active: true, currentWindow: true }).then(tabs => {
    tabId = tabs[0]?.id;
    refresh();
    setInterval(refresh, 750);
  });
})();

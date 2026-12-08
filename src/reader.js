'use strict';
// Frame one object at a time, including pretty-printed exports and strings that
// span UTF-8 chunks. Never materialize the entire multi-chat array.
globalThis.MeterReader = async function* (file, progress = () => {}) {
  const reader = file.stream().getReader(),
    decoder = new TextDecoder('utf-8', { fatal: true });
  let bytes = 0,
    depth = 0,
    string = false,
    escape = false,
    parts = [],
    state = 'start',
    array = false;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (value) bytes += value.byteLength;
      const s = decoder.decode(value, { stream: !done });
      let start = depth ? 0 : -1;
      for (let i = 0; i < s.length; i++) {
        const c = s[i];
        if (!depth) {
          if (/\s/.test(c)) continue;
          if (state === 'start' && c === '[') {
            array = true;
            state = 'first';
            continue;
          }
          if (array && c === ']' && (state === 'first' || state === 'between')) {
            state = 'end';
            continue;
          }
          if (state === 'between' && c === ',') {
            state = 'next';
            continue;
          }
          if (c !== '{' || !['start', 'first', 'next'].includes(state))
            throw Error('Select a ChatGPT conversation export.');
          depth = 1;
          start = i;
          continue;
        }
        if (string) {
          if (escape) escape = false;
          else if (c === '\\') escape = true;
          else if (c === '"') string = false;
        } else if (c === '"') string = true;
        else if (c === '{') depth++;
        else if (c === '}' && --depth === 0) {
          parts.push(s.slice(start, i + 1));
          const obj = JSON.parse(parts.join(''));
          parts = [];
          start = -1;
          state = array ? 'between' : 'end';
          yield obj;
        }
      }
      if (start >= 0) parts.push(s.slice(start));
      progress(bytes);
      if (done) break;
    }
    if (depth || state !== 'end') throw Error('The JSON file is incomplete.');
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
};

/* Offline ordinary-text counter. o200k_base ranks and pre-tokenization
 * pattern from openai/tiktoken (MIT, see data/LICENSE.txt).
 * No special-token interpretation. Each message is encoded independently. */
'use strict';
globalThis.MeterTokens = (() => {
  const hash = '446a9538cb6c348e3516120d7c08b09f57c36495e2acfffe59a5bf8b0cfb1a2d';
  const suffix = "(?:'[sSſtTdD]|'[rR][eE]|'[vV][eE]|'[mM]|'[lL][lL])?";
  const upper = '[\\p{Lu}\\p{Lt}\\p{Lm}\\p{Lo}\\p{M}]';
  const lower = '[\\p{Ll}\\p{Lm}\\p{Lo}\\p{M}]';
  const prefix = '[^\\r\\n\\p{L}\\p{N}]?';
  const pattern = new RegExp(
    [
      prefix + upper + '*' + lower + '+' + suffix,
      prefix + upper + '+' + lower + '*' + suffix,
      '\\p{N}{1,3}',
      ' ?[^\\p{White_Space}\\p{L}\\p{N}]+[\\r\\n/]*',
      '\\p{White_Space}*[\\r\\n]+',
      '\\p{White_Space}+(?=\\p{White_Space}|$)',
      '\\p{White_Space}+',
    ].join('|'),
    'gu',
  );
  const enc = new TextEncoder();
  let loading;
  const less = (a, b) => a.rank < b.rank || (a.rank === b.rank && a.i < b.i);
  function push(h, x) {
    let i = h.length;
    h.push(x);
    while (i) {
      const p = (i - 1) >> 1;
      if (!less(x, h[p])) break;
      h[i] = h[p];
      i = p;
    }
    h[i] = x;
  }
  function pop(h) {
    const first = h[0],
      last = h.pop();
    if (h.length) {
      let i = 0;
      while (i * 2 + 1 < h.length) {
        let j = i * 2 + 1;
        if (j + 1 < h.length && less(h[j + 1], h[j])) j++;
        if (!less(h[j], last)) break;
        h[i] = h[j];
        i = j;
      }
      h[i] = last;
    }
    return first;
  }
  function create(vocab) {
    const ranks = new Map();
    for (const line of vocab.trim().split('\n')) {
      const space = line.indexOf(' ');
      ranks.set(atob(line.slice(0, space)), Number(line.slice(space + 1)));
    }
    if (ranks.size !== 199998) throw Error('Invalid vocabulary');
    function piece(s) {
      const n = s.length;
      if (n === 1 || ranks.has(s)) return 1;
      // Linked byte ranges, prioritized by merge rank then left offset.
      // A popped candidate is stale if either of its original spans changed.
      const next = new Int32Array(n),
        prev = new Int32Array(n),
        heap = [];
      let total = n;
      function offer(i) {
        if (i < 0 || next[i] >= n || next[i] < 0) return;
        const j = next[i],
          k = next[j];
        if (k - i > 128) return;
        const rank = ranks.get(s.slice(i, k));
        if (rank !== undefined) push(heap, { i, j, k, rank });
      }
      for (let i = 0; i < n; i++) {
        next[i] = i + 1;
        prev[i] = i - 1;
      }
      for (let i = 0; i < n - 1; i++) offer(i);
      while (heap.length) {
        const { i, j, k } = pop(heap);
        if (next[i] !== j || next[j] !== k) continue;
        next[i] = k;
        next[j] = -1;
        if (k < n) prev[k] = i;
        total--;
        offer(prev[i]);
        offer(i);
      }
      return total;
    }
    return function count(text) {
      let total = 0,
        consumed = 0;
      // Bound the lifetime of this cache to this one message.
      const memo = new Map();
      for (const m of text.matchAll(pattern)) {
        const p = m[0];
        consumed += p.length;
        let v = memo.get(p);
        if (v === undefined) {
          const bytes = enc.encode(p);
          let s = '';
          for (let i = 0; i < bytes.length; i += 8192)
            s += String.fromCharCode(...bytes.subarray(i, i + 8192));
          v = piece(s);
          if (p.length < 512 && memo.size < 8192) memo.set(p, v);
        }
        total += v;
      }
      if (consumed !== text.length) throw Error('Tokenizer skipped text');
      return total;
    };
  }
  async function load() {
    if (!loading)
      loading = (async () => {
        const res = await fetch(chrome.runtime.getURL('data/o200k_base.tiktoken'));
        if (!res.ok) throw Error('Vocabulary unavailable');
        const buf = await res.arrayBuffer();
        const actual = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', buf)), (n) =>
          n.toString(16).padStart(2, '0'),
        ).join('');
        if (actual !== hash) throw Error('Vocabulary integrity check failed');
        return create(new TextDecoder().decode(buf));
      })().catch((e) => {
        loading = null;
        throw e;
      });
    return loading;
  }
  function measure(text, count) {
    let chars = 0;
    for (const _ of text) chars++;
    return { tokens: count(text), chars };
  }
  return { create, load, measure, hash };
})();

// Shared by the local JSON reader and the page observer. Only user / assistant
// body text can leave this function. In particular never return the raw payload.
function meterReadPage(raw, expected, before = '', serial = 0) {
  const obj =
    raw?.conversation ??
    raw?.data?.conversation ??
    (raw?.data?.mapping || raw?.data?.messages ? raw.data : raw);
  if (!obj || String(obj.conversation_id ?? obj.id ?? expected) !== expected) return null;
  const idOf = (v) => (typeof v === 'string' && v.length <= 512 ? v : '');
  const page =
    obj.page_info ?? obj.pageInfo ?? obj.messages?.page_info ?? raw.page_info ?? raw.data?.page_info;
  const rows = [],
    ids = new Set();
  let bad = false;
  function take(m, fallback) {
    if (!m || typeof m !== 'object') {
      bad = true;
      return;
    }
    const role = m.author?.role ?? m.role;
    const meta = m.metadata ?? {};
    const content = m.content;
    const type = content?.content_type || 'text';
    const id = idOf(m.id) || idOf(fallback);
    if (!id) {
      bad = true;
      return;
    }
    if (ids.has(id)) {
      bad = true;
      return;
    }
    ids.add(id);
    if (role === 'tool' || (role === 'assistant' && m.recipient && m.recipient !== 'all')) {
      rows.push({ id, role: 'tool' });
      return;
    }
    if (!role) bad = true;
    if (
      !['user', 'assistant'].includes(role) ||
      meta.is_visually_hidden_from_conversation ||
      meta.is_user_system_message ||
      [
        'thoughts',
        'reasoning_recap',
        'model_editable_context',
        'user_editable_context',
        'system_error',
        'hidden_reasoning',
        'execution_output',
        'tether_browsing_display',
        'tether_quote',
        'computer_output',
        'reasoning',
        'tool_result',
      ].includes(type)
    )
      return;
    if (!['text', 'multimodal_text', 'code', 'audio_transcription'].includes(type)) {
      bad = true;
      rows.push({ id, role: 'other' });
      return;
    }
    let media = Boolean(meta.attachments?.length),
      unknown = false;
    const parts = Array.isArray(content?.parts)
      ? content.parts
      : [typeof content === 'string' ? content : (content?.text ?? content?.content)];
    const strings = [];
    for (const part of parts) {
      if (typeof part === 'string') strings.push(part);
      else if (
        part &&
        ['text', 'input_text', 'output_text', 'audio_transcription'].includes(
          part.content_type ?? part.type,
        ) &&
        typeof part.text === 'string'
      )
        strings.push(part.text);
      else if (
        part &&
        (part.asset_pointer || /image|audio|video|file/.test(part.content_type ?? part.type ?? ''))
      )
        media = true;
      else unknown = true;
    }
    if (unknown) bad = true;
    const text = strings.join('\n');
    if (!text && !media) return;
    rows.push({ id, role, text, media, pending: m.status === 'in_progress' });
  }
  if (obj.mapping && typeof obj.mapping === 'object' && !Array.isArray(obj.mapping)) {
    let id = idOf(obj.current_node),
      rooted = false;
    const visited = new Set(),
      chain = [];
    while (id && Object.hasOwn(obj.mapping, id) && !visited.has(id)) {
      visited.add(id);
      const node = obj.mapping[id];
      if (!node || typeof node !== 'object') break;
      if (node.message) chain.push([node.message, id]);
      if (node.parent === null) {
        rooted = true;
        break;
      }
      id = idOf(node.parent);
    }
    if (!visited.size) return null;
    for (const [m, k] of chain.reverse()) take(m, k);
    const clipped =
      page?.has_previous_page ||
      page?.has_next_page ||
      obj.has_more === true ||
      obj.is_truncated === true;
    if (page && (before || page.has_previous_page === true || page.has_next_page === true)) {
      return {
        id: expected,
        kind: 'list',
        serial,
        rows,
        before: idOf(before),
        cursor: idOf(page.start_cursor),
        prev: page.has_previous_page,
        next: page.has_next_page,
        bad: bad || (!rooted && page.has_previous_page !== true) || obj.is_truncated === true,
      };
    }
    return {
      id: expected,
      kind: 'tree',
      serial,
      rows,
      before,
      bad,
      latest: !before && page?.has_next_page !== true,
      complete: rooted && !bad && !clipped && !before,
    };
  }
  const items = Array.isArray(obj.messages) ? obj.messages : obj.messages?.items;
  if (!Array.isArray(items)) return null;
  for (const item of items) {
    if (item && item.message === null && item.parent === null) continue;
    take(item?.message ?? item, item?.id);
  }
  return {
    id: expected,
    kind: 'list',
    serial,
    rows,
    before: idOf(before),
    cursor: idOf(page?.start_cursor ?? page?.startCursor),
    prev: page?.has_previous_page ?? page?.hasPreviousPage,
    next: page?.has_next_page ?? page?.hasNextPage,
    bad: bad || obj.is_truncated === true || obj.has_more === true,
  };
}

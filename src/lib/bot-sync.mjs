/**
 * Pure synchronization & reconciliation helpers for PawNest BirdBot.
 *
 * Kept free of browser/Vite globals so both the app (`cloud.ts` / `botStore.ts`)
 * and `node --test` (`bot-sync.test.mjs`) run the exact same logic.
 */

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isUuid(value) {
  return typeof value === 'string' && UUID_PATTERN.test(value.trim());
}

/**
 * Reconcile local admin overrides against a newly pulled or published remote
 * mascot configuration. Remote wins whenever it is at least as recent as the
 * local overrides, or when an override already matches the remote value.
 */
export function reconcileLocalOverrides({
  localOverrides = {},
  overridesUpdatedAt = '',
  remoteMascot = {},
  remoteUpdatedAt = '',
}) {
  if (!localOverrides || typeof localOverrides !== 'object') return {};
  const keys = Object.keys(localOverrides);
  if (keys.length === 0) return {};

  if (remoteUpdatedAt && (!overridesUpdatedAt || remoteUpdatedAt >= overridesUpdatedAt)) {
    return {};
  }

  const next = {};
  for (const key of keys) {
    if (remoteMascot && Object.prototype.hasOwnProperty.call(remoteMascot, key)) {
      if (remoteMascot[key] === localOverrides[key]) continue;
    }
    next[key] = localOverrides[key];
  }
  return next;
}

export function reconcileMascotLayers({
  defaults = {},
  shipped = {},
  remote = {},
  localOverrides = {},
}) {
  return {
    ...defaults,
    ...shipped,
    ...remote,
    ...localOverrides,
  };
}

/**
 * Exclude resolved rows from `bot_misses` payloads.
 */
export function filterActiveMissRows(rows) {
  if (!Array.isArray(rows)) return [];
  return rows.filter((row) => row && row.resolved !== true);
}

/**
 * Merge local and remote unresolved misses without duplicating identical
 * normalised questions across local IDs and Supabase UUIDs.
 */
export function mergeBotMisses(localMisses, remoteMisses, missKeyFn, maxMisses = 80) {
  const byKey = new Map();
  const remoteList = Array.isArray(remoteMisses) ? remoteMisses : null;

  for (const miss of Array.isArray(localMisses) ? localMisses : []) {
    if (!miss || !miss.query) continue;
    // If a miss came from Supabase (UUID) and is absent from the active remote
    // snapshot, it was resolved on another staff device — do not resurrect it.
    if (remoteList !== null && isUuid(miss.id)) {
      const key = missKeyFn(miss.query);
      const stillOpen = remoteList.some((r) => r && r.query && missKeyFn(r.query) === key);
      if (!stillOpen) continue;
    }
    const key = missKeyFn(miss.query);
    byKey.set(key, { ...miss });
  }

  for (const miss of Array.isArray(remoteMisses) ? remoteMisses : []) {
    if (!miss || !miss.query) continue;
    const key = missKeyFn(miss.query);
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, { ...miss });
    } else {
      const newerRemote = (miss.at || '') >= (existing.at || '');
      byKey.set(key, {
        ...existing,
        id: miss.id || existing.id,
        count: Math.max(Number(existing.count) || 1, Number(miss.count) || 1),
        at: newerRemote ? miss.at : existing.at,
        path: newerRemote ? (miss.path || existing.path) : existing.path,
      });
    }
  }

  return [...byKey.values()]
    .sort((a, b) => (b.at || '').localeCompare(a.at || ''))
    .slice(0, maxMisses);
}

/**
 * Reconcile active public KB entries pulled from Supabase with the cached list.
 * - `remoteActive === null` (offline/error): keeps current fallback cache.
 * - `remoteActive.length > 0`: uses remote active rows (excludes disabled rows).
 * - `remoteActive.length === 0`: keeps unseeded local fallback only if nothing
 *   was ever synced from Supabase before; otherwise returns `[]`.
 */
export function reconcilePublicKnowledge(currentKnowledge, remoteActive) {
  if (remoteActive === null || remoteActive === undefined) {
    return Array.isArray(currentKnowledge) ? currentKnowledge : [];
  }
  const activeOnly = Array.isArray(remoteActive)
    ? remoteActive.filter((entry) => entry && entry.enabled !== false)
    : [];
  if (activeOnly.length > 0) return activeOnly;
  const hadSyncedBefore = Array.isArray(currentKnowledge)
    && currentKnowledge.some((entry) => Boolean(entry?.remoteId) || isUuid(entry?.id));
  return hadSyncedBefore ? [] : (Array.isArray(currentKnowledge) ? currentKnowledge : []);
}

/**
 * Mirrors a visitor's conversation to `bot_conversations` and `bot_messages`:
 * - `visitor` messages are inserted directly with `sender: 'user'`.
 * - `bot` messages are appended via `append_bot_message` RPC (never raw `sender: 'bot'`).
 * - Handoff (`needsHuman === true`) updates the existing row via `flag_bot_handoff` RPC.
 */
export async function syncConversationToBackend(
  supabase,
  conversation,
  pagePath,
  {
    remoteId,
    syncedMessages = {},
    handoffSynced = false,
    markMessageSynced = () => undefined,
    markHandoffSynced = () => undefined,
  },
) {
  if (!supabase || !conversation || conversation.sample || !remoteId) return false;

  const summary = (conversation.messages || [])
    .slice(-4)
    .map((message) => String(message.text || '').replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join(' ')
    .slice(0, 280);

  const conversationResult = await supabase.from('bot_conversations').insert({
    id: remoteId,
    session_key: conversation.id,
    page_path: pagePath || '/',
    needs_human: Boolean(conversation.needsHuman),
    resolved: Boolean(conversation.resolved),
    summary: summary || null,
  });

  if (conversationResult.error && conversationResult.error.code !== '23505') {
    return false;
  }

  if (conversation.needsHuman && !handoffSynced) {
    const handoffResult = await supabase.rpc('flag_bot_handoff', {
      p_conversation_id: remoteId,
      p_session_key: conversation.id,
      p_summary: summary || null,
    });
    if (handoffResult.error) return false;
    markHandoffSynced(conversation.id);
  }

  const unsent = (conversation.messages || []).filter((message) => !syncedMessages[message.id]);
  if (unsent.length === 0) return true;

  let allOk = true;
  for (const message of unsent) {
    const meta = {
      id: message.id,
      ...(message.entryId ? { entryId: message.entryId } : {}),
      ...(Array.isArray(message.sources) && message.sources.length > 0
        ? { sources: message.sources }
        : {}),
    };

    if (message.role === 'bot') {
      const { error } = await supabase.rpc('append_bot_message', {
        p_conversation_id: remoteId,
        p_session_key: conversation.id,
        p_text: message.text,
        p_meta_json: meta,
      });
      if (error) {
        allOk = false;
        continue;
      }
      markMessageSynced(message.id);
    } else {
      const { error } = await supabase.from('bot_messages').insert({
        conversation_id: remoteId,
        sender: 'user',
        text: message.text,
        meta_json: meta,
      });
      if (error) {
        allOk = false;
        continue;
      }
      markMessageSynced(message.id);
    }
  }

  return allOk;
}

export async function fetchActiveMissesFromBackend(supabase) {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('bot_misses')
    .select('*')
    .eq('resolved', false)
    .order('last_seen_at', { ascending: false })
    .limit(100);
  if (error) return null;
  return filterActiveMissRows(data ?? []);
}

export async function resolveMissInBackend(supabase, tokenKey) {
  if (!supabase) return { ok: false, error: 'Supabase is not configured' };
  const cleanKey = String(tokenKey || '').trim().slice(0, 160);
  if (!cleanKey) return { ok: false, error: 'Missing token_key' };
  const { error } = await supabase
    .from('bot_misses')
    .update({ resolved: true })
    .eq('token_key', cleanKey);
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function resolveAllMissesInBackend(supabase) {
  if (!supabase) return { ok: false, error: 'Supabase is not configured' };
  const { error } = await supabase
    .from('bot_misses')
    .update({ resolved: true })
    .eq('resolved', false);
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function fetchPublicKnowledgeFromBackend(supabase) {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('kb_entries')
    .select('id, category, question, answer, keywords_json, active, sort_order')
    .eq('active', true)
    .order('sort_order', { ascending: true })
    .limit(500);
  if (error) return null;
  return (Array.isArray(data) ? data : []).filter((row) => row && row.active !== false);
}

export async function saveKnowledgeEntryToBackend(
  supabase,
  entry,
  sortOrder,
  generateId,
) {
  if (!supabase) return { ok: false, error: 'Supabase is not configured' };
  if (!entry) return { ok: false, error: 'Missing knowledge entry' };

  const targetId = isUuid(entry.remoteId)
    ? entry.remoteId
    : isUuid(entry.id)
      ? entry.id
      : null;

  const payload = {
    category: entry.category,
    question: entry.question,
    answer: entry.answer,
    keywords_json: Array.isArray(entry.keywords) ? entry.keywords : [],
    active: Boolean(entry.enabled),
    sort_order: Number.isFinite(sortOrder) ? sortOrder : 0,
  };

  if (targetId) {
    const { data, error } = await supabase
      .from('kb_entries')
      .update(payload)
      .eq('id', targetId)
      .select('id')
      .maybeSingle();
    if (error) return { ok: false, error: error.message };
    if (data?.id) return { ok: true, remoteId: String(data.id) };
    // Row did not exist remotely yet — insert with the known UUID.
    const inserted = await supabase
      .from('kb_entries')
      .insert({ id: targetId, ...payload })
      .select('id')
      .single();
    if (inserted.error) return { ok: false, error: inserted.error.message };
    return { ok: true, remoteId: String(inserted.data?.id ?? targetId) };
  }

  const newId = generateId();
  const inserted = await supabase
    .from('kb_entries')
    .insert({ id: newId, ...payload })
    .select('id')
    .single();

  if (!inserted.error) {
    return { ok: true, remoteId: String(inserted.data?.id ?? newId) };
  }

  if (inserted.error.code === '23505') {
    const updated = await supabase
      .from('kb_entries')
      .update(payload)
      .eq('question', entry.question)
      .select('id')
      .single();
    if (updated.error) return { ok: false, error: updated.error.message };
    return { ok: true, remoteId: String(updated.data?.id ?? '') };
  }

  return { ok: false, error: inserted.error.message };
}

export async function deleteKnowledgeEntryFromBackend(supabase, entry) {
  if (!supabase) return { ok: false, error: 'Supabase is not configured' };
  if (!entry) return { ok: false, error: 'Missing knowledge entry' };

  const targetId = isUuid(entry.remoteId)
    ? entry.remoteId
    : isUuid(entry.id)
      ? entry.id
      : null;

  const query = supabase.from('kb_entries').delete();
  const { error } = targetId
    ? await query.eq('id', targetId)
    : await query.eq('question', entry.question);

  return error ? { ok: false, error: error.message } : { ok: true };
}

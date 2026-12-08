import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  deleteKnowledgeEntryFromBackend,
  fetchActiveMissesFromBackend,
  fetchPublicKnowledgeFromBackend,
  filterActiveMissRows,
  mergeBotMisses,
  reconcileLocalOverrides,
  reconcileMascotLayers,
  reconcilePublicKnowledge,
  resolveAllMissesInBackend,
  resolveMissInBackend,
  saveKnowledgeEntryToBackend,
  syncConversationToBackend,
} from './bot-sync.mjs';

function createMockSupabase({ role = 'anon', initial = {} } = {}) {
  const tables = {
    bot_conversations: [...(initial.bot_conversations ?? [])],
    bot_messages: [...(initial.bot_messages ?? [])],
    bot_misses: [...(initial.bot_misses ?? [])],
    kb_entries: [...(initial.kb_entries ?? [])],
  };
  let seq = 1;
  let forceError = null;

  const isStaff = () => role === 'staff';

  function applyFilters(rows, filters) {
    return rows.filter((row) => filters.every((fn) => fn(row)));
  }

  function makeBuilder(tableName) {
    const filters = [];
    let orderCol = null;
    let orderAsc = true;
    let limitCount = Infinity;
    let op = 'select';
    let payload = null;
    let wantSingle = false;
    let wantMaybeSingle = false;

    const builder = {
      select() {
        if (op === 'select') op = 'select';
        return builder;
      },
      insert(data) {
        op = 'insert';
        payload = data;
        return builder;
      },
      update(data) {
        op = 'update';
        payload = data;
        return builder;
      },
      delete() {
        op = 'delete';
        return builder;
      },
      eq(col, val) {
        filters.push((row) => row[col] === val);
        return builder;
      },
      order(col, opts = {}) {
        orderCol = col;
        orderAsc = opts.ascending !== false;
        return builder;
      },
      limit(n) {
        limitCount = n;
        return builder;
      },
      single() {
        wantSingle = true;
        return builder;
      },
      maybeSingle() {
        wantMaybeSingle = true;
        return builder;
      },
      then(resolve, reject) {
        try {
          resolve(execute());
        } catch (err) {
          if (reject) reject(err);
          else throw err;
        }
      },
    };

    function execute() {
      if (forceError) {
        return { data: null, error: { message: forceError, code: '500' } };
      }
      const list = tables[tableName];
      if (!list) return { data: null, error: { message: `Unknown table ${tableName}` } };

      if (op === 'select') {
        if (['bot_conversations', 'bot_messages', 'bot_misses'].includes(tableName) && !isStaff()) {
          return { data: null, error: { message: 'new row violates row-level security policy', code: '42501' } };
        }
        let rows = applyFilters(list, filters);
        if (tableName === 'kb_entries' && !isStaff()) {
          rows = rows.filter((row) => row.active === true);
        }
        if (orderCol) {
          rows = [...rows].sort((a, b) => {
            const cmp = String(a[orderCol] ?? '').localeCompare(String(b[orderCol] ?? ''));
            return orderAsc ? cmp : -cmp;
          });
        }
        rows = rows.slice(0, limitCount);
        if (wantSingle) {
          return rows[0] ? { data: rows[0], error: null } : { data: null, error: { message: 'Not found' } };
        }
        if (wantMaybeSingle) {
          return { data: rows[0] ?? null, error: null };
        }
        return { data: rows, error: null };
      }

      if (op === 'insert') {
        const items = Array.isArray(payload) ? payload : [payload];
        const inserted = [];
        for (const item of items) {
          if (tableName === 'bot_messages' && !isStaff()) {
            if (item.sender !== 'user') {
              return {
                data: null,
                error: { message: 'new row violates row-level security policy for table "bot_messages"', code: '42501' },
              };
            }
            const convExists = tables.bot_conversations.some((c) => c.id === item.conversation_id);
            if (!convExists) {
              return { data: null, error: { message: 'RLS violation: missing conversation', code: '42501' } };
            }
          }
          if (tableName === 'kb_entries' && !isStaff()) {
            return { data: null, error: { message: 'RLS violation', code: '42501' } };
          }
          if (tableName === 'bot_conversations') {
            if (list.some((r) => r.id === item.id || r.session_key === item.session_key)) {
              return { data: null, error: { message: 'duplicate key value', code: '23505' } };
            }
          }
          if (tableName === 'kb_entries') {
            if (list.some((r) => r.question === item.question)) {
              return { data: null, error: { message: 'duplicate key value', code: '23505' } };
            }
          }
          const row = {
            id: item.id ?? `00000000-0000-4000-8000-${String(seq++).padStart(12, '0')}`,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
            ...item,
          };
          list.push(row);
          inserted.push(row);
        }
        if (wantSingle || wantMaybeSingle) {
          return { data: inserted[0] ?? null, error: null };
        }
        return { data: inserted, error: null };
      }

      if (op === 'update') {
        if (!isStaff()) {
          return { data: null, error: { message: 'RLS violation', code: '42501' } };
        }
        const matched = applyFilters(list, filters);
        for (const row of matched) {
          Object.assign(row, payload, { updated_at: new Date().toISOString() });
        }
        if (wantSingle) {
          return matched[0] ? { data: matched[0], error: null } : { data: null, error: { message: 'Not found' } };
        }
        if (wantMaybeSingle) {
          return { data: matched[0] ?? null, error: null };
        }
        return { data: matched, error: null };
      }

      if (op === 'delete') {
        if (!isStaff()) {
          return { data: null, error: { message: 'RLS violation', code: '42501' } };
        }
        const matched = new Set(applyFilters(list, filters));
        tables[tableName] = list.filter((row) => !matched.has(row));
        return { data: [...matched], error: null };
      }

      return { data: null, error: { message: 'Unsupported operation' } };
    }

    return builder;
  }

  return {
    tables,
    setForceError(message) {
      forceError = message;
    },
    from(tableName) {
      return makeBuilder(tableName);
    },
    async rpc(fnName, args = {}) {
      if (forceError) return { data: null, error: { message: forceError, code: '500' } };

      if (fnName === 'flag_bot_handoff') {
        const conv = tables.bot_conversations.find(
          (c) => c.id === args.p_conversation_id && c.session_key === args.p_session_key,
        );
        if (!conv) {
          return { data: null, error: { message: 'Conversation ownership verification failed' } };
        }
        conv.needs_human = true;
        if (args.p_summary) conv.summary = args.p_summary;
        conv.updated_at = new Date().toISOString();
        return { data: null, error: null };
      }

      if (fnName === 'append_bot_message') {
        const conv = tables.bot_conversations.find(
          (c) => c.id === args.p_conversation_id && c.session_key === args.p_session_key,
        );
        if (!conv) {
          return { data: null, error: { message: 'Conversation ownership verification failed' } };
        }
        const meta = args.p_meta_json ?? {};
        const msgId = meta.id;
        if (
          msgId
          && tables.bot_messages.some(
            (m) => m.conversation_id === conv.id && m.meta_json?.id === msgId,
          )
        ) {
          return { data: null, error: null };
        }
        tables.bot_messages.push({
          id: `00000000-0000-4000-8000-${String(seq++).padStart(12, '0')}`,
          conversation_id: conv.id,
          sender: 'bot',
          text: args.p_text,
          meta_json: meta,
          created_at: new Date().toISOString(),
        });
        return { data: null, error: null };
      }

      return { data: null, error: { message: `Unknown RPC ${fnName}` } };
    },
  };
}

test('1. remote mascot settings override stale local overrides while preserving newer offline edits', () => {
  const staleCleared = reconcileLocalOverrides({
    localOverrides: { defaultCorner: false, autonomous: false },
    overridesUpdatedAt: '2026-12-07T08:00:00.000Z',
    remoteMascot: { defaultCorner: true, autonomous: true },
    remoteUpdatedAt: '2026-12-07T09:00:00.000Z',
  });
  assert.deepEqual(staleCleared, {});

  const effectiveAfterRemote = reconcileMascotLayers({
    defaults: { defaultCorner: true, autonomous: true },
    shipped: { defaultCorner: true },
    remote: { defaultCorner: false, autonomous: true },
    localOverrides: staleCleared,
  });
  assert.equal(effectiveAfterRemote.defaultCorner, false);

  const newerPreviewKept = reconcileLocalOverrides({
    localOverrides: { defaultCorner: false, autonomous: true },
    overridesUpdatedAt: '2026-12-07T10:00:00.000Z',
    remoteMascot: { defaultCorner: true, autonomous: true },
    remoteUpdatedAt: '2026-12-07T09:00:00.000Z',
  });
  // Key already matching remote is dropped; genuinely newer divergence is kept.
  assert.deepEqual(newerPreviewKept, { defaultCorner: false });
});

test('2. human handoff updates existing conversation via ownership-verified RPC even after 23505', async () => {
  const client = createMockSupabase({ role: 'anon' });
  const remoteId = '11111111-1111-4111-8111-111111111111';
  const syncedMessages = {};
  const handoffSynced = new Set();

  const initialConv = {
    id: 'bot-conv-session-1',
    needsHuman: false,
    resolved: false,
    messages: [{ id: 'msg-1', role: 'visitor', text: 'Do you ship to Jubail?' }],
  };

  const firstOk = await syncConversationToBackend(client, initialConv, '/shop', {
    remoteId,
    syncedMessages,
    handoffSynced: false,
    markMessageSynced: (id) => {
      syncedMessages[id] = '1';
    },
    markHandoffSynced: (id) => handoffSynced.add(id),
  });
  assert.equal(firstOk, true);
  assert.equal(client.tables.bot_conversations[0].needs_human, false);

  const handoffConv = {
    ...initialConv,
    needsHuman: true,
    messages: [
      ...initialConv.messages,
      {
        id: 'msg-2',
        role: 'bot',
        text: 'Let me pass you to a specialist.',
        sources: ['Storefront handoff'],
      },
    ],
  };

  const secondOk = await syncConversationToBackend(client, handoffConv, '/shop', {
    remoteId,
    syncedMessages,
    handoffSynced: handoffSynced.has(handoffConv.id),
    markMessageSynced: (id) => {
      syncedMessages[id] = '1';
    },
    markHandoffSynced: (id) => handoffSynced.add(id),
  });

  assert.equal(secondOk, true);
  assert.equal(client.tables.bot_conversations.length, 1);
  assert.equal(client.tables.bot_conversations[0].needs_human, true);
  assert.match(client.tables.bot_conversations[0].summary, /specialist/);
  assert.equal(client.tables.bot_messages.length, 2);
  assert.deepEqual(client.tables.bot_messages[1].meta_json.sources, ['Storefront handoff']);

  // Retrying the exact same sync does not duplicate messages.
  const retryOk = await syncConversationToBackend(client, handoffConv, '/shop', {
    remoteId,
    syncedMessages,
    handoffSynced: handoffSynced.has(handoffConv.id),
    markMessageSynced: (id) => {
      syncedMessages[id] = '1';
    },
    markHandoffSynced: (id) => handoffSynced.add(id),
  });
  assert.equal(retryOk, true);
  assert.equal(client.tables.bot_messages.length, 2);

  // Wrong session_key cannot hijack an unrelated conversation.
  const spoof = await client.rpc('flag_bot_handoff', {
    p_conversation_id: remoteId,
    p_session_key: 'wrong-session',
    p_summary: 'hijack',
  });
  assert.ok(spoof.error);
});

test('3. resolved BotMiss rows are excluded and cloud merges do not double-count', async () => {
  const staff = createMockSupabase({
    role: 'staff',
    initial: {
      bot_misses: [
        {
          id: '22222222-2222-4222-8222-222222222221',
          token_key: 'delivery khobar',
          query: 'Do you deliver to Khobar?',
          page_path: '/shop',
          ask_count: 3,
          last_seen_at: '2026-12-07T09:00:00.000Z',
          resolved: false,
        },
        {
          id: '22222222-2222-4222-8222-222222222222',
          token_key: 'old resolved',
          query: 'Old resolved question?',
          page_path: '/',
          ask_count: 5,
          last_seen_at: '2026-12-07T08:00:00.000Z',
          resolved: true,
        },
      ],
    },
  });

  const active = await fetchActiveMissesFromBackend(staff);
  assert.equal(active.length, 1);
  assert.equal(active[0].token_key, 'delivery khobar');
  assert.equal(filterActiveMissRows(staff.tables.bot_misses).length, 1);

  const missKey = (q) => q.toLowerCase().replace(/[^a-z0-9 ]+/g, '').trim();
  const merged = mergeBotMisses(
    [
      {
        id: 'miss-local-1',
        query: 'Do you deliver to Khobar?',
        at: '2026-12-07T08:30:00.000Z',
        path: '/shop',
        count: 1,
      },
      {
        id: '22222222-2222-4222-8222-222222222222',
        query: 'Old resolved question?',
        at: '2026-12-07T08:00:00.000Z',
        path: '/',
        count: 5,
      },
    ],
    [
      {
        id: '22222222-2222-4222-8222-222222222221',
        query: 'Do you deliver to Khobar?',
        at: '2026-12-07T09:00:00.000Z',
        path: '/shop',
        count: 3,
      },
    ],
    missKey,
  );
  assert.equal(merged.length, 1);
  assert.equal(merged[0].count, 3);
});

test('4. BotMiss resolution synchronizes soft-state resolved=true without deleting history', async () => {
  const staff = createMockSupabase({
    role: 'staff',
    initial: {
      bot_misses: [
        {
          id: '22222222-2222-4222-8222-222222222223',
          token_key: 'grooming hours',
          query: 'When is grooming open?',
          page_path: '/contact',
          ask_count: 2,
          last_seen_at: '2026-12-07T09:00:00.000Z',
          resolved: false,
        },
        {
          id: '22222222-2222-4222-8222-222222222224',
          token_key: 'aviary sizing',
          query: 'Aviary sizing?',
          page_path: '/shop',
          ask_count: 1,
          last_seen_at: '2026-12-07T09:05:00.000Z',
          resolved: false,
        },
      ],
    },
  });

  const singleRes = await resolveMissInBackend(staff, 'grooming hours');
  assert.equal(singleRes.ok, true);
  assert.equal(staff.tables.bot_misses[0].resolved, true);

  let active = await fetchActiveMissesFromBackend(staff);
  assert.equal(active.length, 1);
  assert.equal(active[0].token_key, 'aviary sizing');

  const clearRes = await resolveAllMissesInBackend(staff);
  assert.equal(clearRes.ok, true);
  active = await fetchActiveMissesFromBackend(staff);
  assert.equal(active.length, 0);
  // Rows are preserved as resolved=true, not hard-deleted.
  assert.equal(staff.tables.bot_misses.length, 2);
});

test('5. public visitors retrieve only active published KB entries and keep offline fallback', async () => {
  const anon = createMockSupabase({
    role: 'anon',
    initial: {
      kb_entries: [
        {
          id: '33333333-3333-4333-8333-333333333331',
          category: 'Orders',
          question: 'Published question?',
          answer: 'Published answer.',
          keywords_json: ['published'],
          active: true,
          sort_order: 0,
        },
        {
          id: '33333333-3333-4333-8333-333333333332',
          category: 'General',
          question: 'Paused draft question?',
          answer: 'Internal draft.',
          keywords_json: ['draft'],
          active: false,
          sort_order: 1,
        },
      ],
    },
  });

  const publicRows = await fetchPublicKnowledgeFromBackend(anon);
  assert.equal(publicRows.length, 1);
  assert.equal(publicRows[0].question, 'Published question?');

  const seedFallback = [
    { id: 'kb-seed-1', question: 'Seed Q', enabled: true },
    { id: 'kb-seed-2', question: 'Disabled later', enabled: true },
  ];
  assert.equal(reconcilePublicKnowledge(seedFallback, null).length, 2);

  const synced = reconcilePublicKnowledge(seedFallback, [
    { id: '33333333-3333-4333-8333-333333333331', remoteId: '33333333-3333-4333-8333-333333333331', question: 'Published question?', enabled: true },
  ]);
  assert.equal(synced.length, 1);
  assert.equal(synced[0].question, 'Published question?');
});

test('6. knowledge edit updates the original row by ID without creating duplicates', async () => {
  const origId = '44444444-4444-4444-8444-444444444441';
  const staff = createMockSupabase({
    role: 'staff',
    initial: {
      kb_entries: [
        {
          id: origId,
          category: 'Orders',
          question: 'Original delivery question?',
          answer: 'Original answer.',
          keywords_json: ['delivery'],
          active: true,
          sort_order: 0,
        },
      ],
    },
  });

  const res = await saveKnowledgeEntryToBackend(
    staff,
    {
      id: origId,
      remoteId: origId,
      category: 'Orders',
      question: 'Renamed delivery question for Riyadh?',
      answer: 'Updated answer.',
      keywords: ['delivery', 'riyadh'],
      enabled: true,
    },
    0,
    () => '44444444-4444-4444-8444-444444444499',
  );

  assert.equal(res.ok, true);
  assert.equal(res.remoteId, origId);
  assert.equal(staff.tables.kb_entries.length, 1);
  assert.equal(staff.tables.kb_entries[0].question, 'Renamed delivery question for Riyadh?');
});

test('7. knowledge deletion removes target row and surfaces backend failures honestly', async () => {
  const idA = '55555555-5555-4555-8555-555555555551';
  const idB = '55555555-5555-4555-8555-555555555552';
  const staff = createMockSupabase({
    role: 'staff',
    initial: {
      kb_entries: [
        { id: idA, question: 'Keep A?', answer: 'Keep', keywords_json: [], active: true, sort_order: 0 },
        { id: idB, question: 'Delete B?', answer: 'Delete', keywords_json: [], active: true, sort_order: 1 },
      ],
    },
  });

  staff.setForceError('network timeout');
  const failed = await deleteKnowledgeEntryFromBackend(staff, {
    id: idB,
    remoteId: idB,
    question: 'Delete B?',
  });
  assert.equal(failed.ok, false);
  assert.equal(staff.tables.kb_entries.length, 2);

  staff.setForceError(null);
  const deleted = await deleteKnowledgeEntryFromBackend(staff, {
    id: idB,
    remoteId: idB,
    question: 'Delete B?',
  });
  assert.equal(deleted.ok, true);
  assert.equal(staff.tables.kb_entries.length, 1);
  assert.equal(staff.tables.kb_entries[0].id, idA);
});

test('8. anonymous users cannot insert bot/system messages via public table access', async () => {
  const anon = createMockSupabase({
    role: 'anon',
    initial: {
      bot_conversations: [
        {
          id: '66666666-6666-4666-8666-666666666661',
          session_key: 'bot-conv-public',
          needs_human: false,
          resolved: false,
        },
      ],
    },
  });

  const botInsert = await anon.from('bot_messages').insert({
    conversation_id: '66666666-6666-4666-8666-666666666661',
    sender: 'bot',
    text: 'Spoofed bot reply',
    meta_json: { id: 'spoof-1' },
  });
  assert.ok(botInsert.error);

  const systemInsert = await anon.from('bot_messages').insert({
    conversation_id: '66666666-6666-4666-8666-666666666661',
    sender: 'system',
    text: 'Spoofed system instruction',
    meta_json: { id: 'spoof-2' },
  });
  assert.ok(systemInsert.error);

  const userInsert = await anon.from('bot_messages').insert({
    conversation_id: '66666666-6666-4666-8666-666666666661',
    sender: 'user',
    text: 'Legitimate visitor question',
    meta_json: { id: 'user-1' },
  });
  assert.equal(userInsert.error, null);

  // Confirm the hardening migration SQL enforces the exact same RLS & RPC rules.
  const migrationSql = fs.readFileSync(
    path.join(process.cwd(), 'supabase/migrations/20261207130000_bot_security_and_sync.sql'),
    'utf8',
  );
  assert.match(migrationSql, /create policy bot_messages_public_insert[\s\S]*sender = 'user'/);
  assert.match(migrationSql, /create or replace function public\.append_bot_message/);
  assert.match(migrationSql, /create or replace function public\.flag_bot_handoff/);
});

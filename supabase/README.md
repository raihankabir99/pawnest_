# PawNest shared database

The storefront stays local-first: `localStorage` is the kiosk's cache and works
with the network down. This Supabase project is the shared copy the staff desk
and Aseel's transcripts read from.

## 1. Create the schema

```bash
supabase link --project-ref <your-project-ref>
supabase db push          # applies supabase/migrations/20261201090000_pawnest_schema.sql
```

Or paste the migration into the SQL editor. It creates and enables RLS on:

| Table | Purpose | Anon access |
| --- | --- | --- |
| `inquiries` | private inquiries + staff status/notes | insert only |
| `order_drafts` | WhatsApp order intents, customer name/phone | insert only |
| `bot_conversations` | Aseel sessions (`session_key`, page, needs_human) | insert only |
| `bot_messages` | transcript lines per conversation | insert only |
| `bot_misses` | questions Aseel could not answer | insert only |
| `kb_entries` | knowledge base | read active answers |
| `newsletter_signups` | footer opt-in | insert only |
| `follow_up_requests` | explicit order follow-up consent | insert only |

Reads, updates and deletes on customer records require a staff claim.

## 2. Give staff accounts the claim

Set the role in `app_metadata` (server-side only — `user_metadata` is editable by
the user and is deliberately not trusted):

```sql
update auth.users
set raw_app_meta_data = raw_app_meta_data || '{"role":"admin"}'::jsonb
where email = 'owner@pawnest.sa';
```

Create the user in Authentication → Users first, then run the statement. Sign in
at `/admin` with that email and password; the desk shows **Live — shared
database** once the session is active. Without Supabase (or without signing in)
the desk falls back to the local passcode and the on-device cache.

## 3. Configure the storefront

Add these to `.env` (or the host's environment):

```bash
VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<anon public key>
# Optional: route submissions through the Edge Function instead of direct inserts
VITE_PAWNEST_SUBMIT_ENDPOINT=https://<project-ref>.supabase.co/functions/v1/paw-nest-intake
# Optional: local-only desk passcode (defaults to the demo code)
VITE_ADMIN_PASSCODE=<choose-one>
```

Only the anon key is shipped to the browser. The service-role key lives in the
Edge Function environment and is never referenced by client code.

## 4. Deploy the intake function

```bash
supabase functions deploy paw-nest-intake --no-verify-jwt
```

`--no-verify-jwt` is intentional: the storefront calls it without a user session.
Validation and the insert-only RLS policies are the guardrails.

Function secrets (all optional except the two Supabase injects automatically):

| Secret | Effect |
| --- | --- |
| `ALLOWED_ORIGIN` | CORS origin, defaults to `*`. Set it to the shop's origin in production. |
| `RESEND_API_KEY`, `OWNER_EMAIL`, `NOTIFY_FROM` | Email the owner on each inquiry/order draft. |
| `WHATSAPP_CLOUD_TOKEN`, `WHATSAPP_PHONE_ID`, `OWNER_WHATSAPP` | WhatsApp Cloud API owner notification. |
| `STOCK_WEBHOOK_URL` | Receives `{ reference_code, lines }` when staff confirm an order. |

If a notifier is unconfigured it is skipped; the record is still stored and the
function returns `{ "ok": true, "id": …, "reference": … }`. Secrets are never
returned to the browser.

## 5. What each surface does without a backend

- **Inquiry form** — writes to the local cache, then attempts endpoint →
  Supabase → outbox. Success shows “saved to the shared inbox”; failure keeps the
  pre-filled WhatsApp handoff.
- **Order draft** — same order of transports, with the customer's name and phone
  captured before handoff so the desk can follow up.
- **Aseel** — conversations are mirrored to `bot_conversations`/`bot_messages`
  with a client-generated UUID (anon insert-only), and misses to `bot_misses`.
  The desk refresh pulls them back through RLS.
- **Newsletter** — inserts into `newsletter_signups`; when unconfigured it says
  plainly that the address is saved on the device only.
- **Follow-ups** — only written when the customer ticks the consent box.

## Checking it locally

The migration is plain PostgreSQL with `pgcrypto`; run it against a local
Supabase stack (`supabase start`) or a scratch database before pushing. Then:

1. Sign in as a staff user and confirm the desk reads `inquiries`/`order_drafts`.
2. Sign out and confirm `/admin` returns to the gate (RLS should deny the rows).
3. Submit an inquiry from the form and confirm the row appears after **Refresh**.
4. Ask Aseel something unknown and confirm a `bot_misses` row plus a miss in the
   desk's “Top unanswered questions”.

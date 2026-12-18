# Scribe email → Insights pipeline

How a Kindle Scribe notebook becomes a user's insights. Spec: the "v3: Scribe email → Insights pipeline" story in the Notion roadmap.

## Flow

```
Kindle Scribe → Share → email PDF to <inbound_token>@<INBOUND_EMAIL_DOMAIN>
  → POST /api/inbound/resend            app/api/inbound/resend/route.ts
      verify signature (raw body) → resolve user from the token → record
      ingestion_event (unique resend_email_id) → start ingestEmailWorkflow → 200
  → ingestEmailWorkflow                 lib/workflows/ingest-email.ts
      storeAttachments  PDF(s) → private Storage bucket: Resend attachments, or
                        (Kindle "You sent a file" mail) a PDF link in the body
      importNotebook    parse → transcribe handwriting → book → user_books → highlights
      startHighlightWorkflows  one processHighlightWorkflow per still-pending highlight
      completeIngestion / failIngestion
  → processHighlightWorkflow            lib/workflows/process-highlight.ts
      contextualizeHighlight   discard XOR context
      runEventResearcher ‖ runPersonResearcher   (return candidates, write nothing)
      mergeHighlightInsights   create or enrich insights, mark highlight researched
```

## Rules worth knowing

- **Identity comes only from the recipient token.** `lib/inbound/handle-inbound-email.ts` never reads a user id from the payload. Unknown tokens are acknowledged with 200 and logged, so Resend doesn't retry.
- **Steps pass ids and storage paths, never file bytes** — step inputs/outputs are persisted. Notebook PDFs live in the private `ingestion-attachments` bucket, handwritten-note scans in `note-scans` (both created by migration `0005`, no policies; the server uses `SUPABASE_SECRET_KEY`).
- **Import is retry-safe.** Highlights are deduped on `(user_id, book_id, source, external_id)` with `external_id = p<page>-<sha256(text)>`; scans are uploaded (upsert) before rows are inserted; `startHighlightWorkflows` reads `pending` rows for the event rather than trusting the import step's return value.
- **Highlight status** moves `pending → contextualized → researched`, or `discarded`, or `failed` (a workflow that exhausted its retries). A highlight already `researched` or `discarded` is a no-op when replayed.
- **Limits:** only `event` and `person` point insights are produced. Place/concept researchers and polygon areas are supported by the schema but not generated.

## Merge and enrich

`lib/insights/merge-candidates.ts`, DB primitives in `lib/authz/insights.ts` (reads accept `db` or a transaction; writes take the transaction). Per highlight, in two phases (`mergeCandidatesForHighlight`):

**Before the lock (no transaction, writes nothing).** For each candidate:

1. **Normalize** (`lib/insights/candidate.ts`): LLM dates are range-checked so they can't violate the `insights` check constraints (bad months dropped, a day needs a month, an end month/day needs an end year, an end before the start is dropped).
2. **Shortlist** the user's insights (any status, including `hidden`): same `type`; period overlapping after widening both sides by 1 year; if the candidate has a point, within 50 km of insights that have a location; ranked by best title/alias trigram similarity; max 5. Empty shortlist → no model call.
3. **Judge** (`lib/ai/agents/insight-matcher.ts`): answers with a 1-based `matchIndex` and `confidence`. Only `high` confidence and an in-range index merges; an error, low confidence, or bad index creates a new insight (a duplicate is cheaper than a wrong merge). Indices are used instead of ids so the model can't mangle a UUID.
4. On a match, **synthesize** the regenerated `description` from _all_ the matched insight's contributions plus this highlight's (`insight-synthesizer.ts`; with one contribution it's used verbatim).

A highlight that is already `researched` or `discarded` returns before any of this, so a replay spends no model calls.

**Under the lock (`pg_try_advisory_xact_lock` on the user, one transaction; `withUserInsightLock` retries with jittered backoff so a waiting highlight holds no pooled connection, and gives up after 10 minutes).** For each candidate, re-shortlist and compare with what the judge saw (same insights, same order, same title/aliases/description/period/place). Unchanged → reuse the verdict, and the synthesized description if the match's contributions are also unchanged. Changed (another highlight created or enriched an insight in the meantime, or an earlier candidate of this highlight did) → judge and synthesize again, here. Then **create** a published insight, or **enrich** the match: add an `insight_highlights` row carrying this highlight's `contribution` (skipped if the pair already exists), add the candidate's title as an alias if new, set `description` and `last_enriched_at`. The matched insight's own title, period and location never change.

Everything for one highlight — insights, links and `status = researched` — commits in one transaction under the lock, so parallel highlights can't both create the same insight, and a replay is a no-op. Model calls run outside the lock in the common case, so highlights processed in parallel don't queue behind each other's judge calls (which used to push waiters past the database `statement_timeout`). Only a stale verdict is re-judged under the lock; that cost is paid by the highlight that raced, and the others wait only for fast DB work plus that one re-judge.

## Readwise import

Connect from the Sync page (setup wizard). Spec: the "Readwise import" story in the Notion roadmap.

```
Sync → Connect → token check → Import
  → connectReadwiseAction        app/(app)/sync/readwise-actions.ts
      validate token → save encrypted (import_connections) → startReadwiseSync
  → startReadwiseSync            lib/sync/start-readwise-sync.ts
      claimReadwiseSyncSlot: one sync per user (advisory lock + running-event check)
      → ingestion_event (source readwise, no email id) → start(readwiseSyncWorkflow)
  → readwiseSyncWorkflow         lib/workflows/readwise-sync.ts
      beginReadwiseSync          reads last_synced_at → updatedAfter
      scanReadwiseExportPage     x N (pass 1): one /export/ page → fold its book highlights into the 100 most recent; writes nothing, returns ids + dates only
      importReadwiseExportPage   x N (pass 2): the same pages again → books, refs and highlights for just those ids; returns cursor + counts only
      startHighlightWorkflows    one processHighlightWorkflow per pending highlight (shared with the email import)
      completeReadwiseSync       event completed; last_synced_at = when this sync *began*
  daily: vercel.json schedule → GET /api/cron/readwise-sync (CRON_SECRET) → startReadwiseSync per daily user
```

- **API** (`lib/ingestion/readwise.ts`): `GET /api/v2/auth/` validates a token (204); `GET /api/v2/export/?updatedAfter=&pageCursor=` is the bulk source (sources with `highlights[]`, `is_deleted` on both); `GET /api/v2/books/?page_size=1000` gives each source's category and `num_highlights`, which the wizard sums for its book counts. **Only the `books` category is imported**; articles, tweets, podcasts and notes are ignored (`mapExportSource`). Deleted sources and highlights, and highlights with no text, are also ignored.
- **Cap: the 100 most recent highlights per sync** (`READWISE_SYNC_LIMIT`, `selectMostRecent`). Pass 1 scans the whole fetch window (everything on the first sync, only what changed after `last_synced_at` on later ones) keeping the 100 most recent by `highlighted_at` (undated last, ties to the higher Readwise id); pass 2 imports only those. Ones already in the library are skipped as below, so they are never re-processed. This costs a second read of the export (API calls, not writes or model calls). Older highlights are never imported by the scheduled sync; use the CLI with `--limit` to reach further back. The `import_connections.kinds` column is unused.
- **Rate limits and failures:** a 429 becomes a `RetryableError` with Readwise's `Retry-After` (the page step allows 30 retries, so a long first import finishes unattended). A rejected token marks the connection `needs_reconnect` (daily sync pauses, the Sources row shows Reconnect) and fails the sync. Pages already imported stay; the next sync resumes without duplicates because of the refs below.
- **Token storage:** `import_connections.encrypted_token`, AES-256-GCM (`lib/crypto/secret-box.ts`) with `READWISE_TOKEN_ENCRYPTION_KEY`. It is decrypted only in `lib/authz/import-connections.ts` for sync steps; summaries returned to the UI never include it; errors and logs never contain it.
- **Books:** Kindle sources match the shared catalog by ASIN (the same row Scribe uses). Other books match an existing `kind = 'book'` row by normalized title + author, else create one. The mapper only passes books, but the import layer still handles other kinds (one `books` row per user and source, `kind` set), mapped through `import_book_refs(user_id, source, external_id)` since Readwise ids are only unique within one Readwise account. Highlights with no source title share one per-user "Unsorted Readwise notes" row. Readwise's `location` is a Kindle location, so `page` stays null.
- **No duplicates, no re-processing** (`lib/ingestion/highlight-match.ts`, `lib/authz/readwise-import.ts`): a Readwise highlight is skipped if its id is already in `import_highlight_refs`, or if its text matches any highlight the user has in that book from any source. Match = equal after lowercasing and stripping everything but letters and digits, or one contains the other when the shorter is at least 40 normalized characters; the earliest match wins, and the batch matches against itself. A matched highlight keeps its status, insights and lineage; only a missing note is filled in. Every Readwise id seen is recorded in `import_highlight_refs`, so a re-sync is cheap and idempotent. Edits to an already-imported highlight's text are not picked up (known gap).
- **Scribe after Readwise** (`saveNewHighlights`): a Scribe highlight whose text matches an existing highlight is not inserted. If it carries a handwritten note the existing one lacks (Readwise can't carry those), the note is transcribed and saved on the existing highlight (appended after a Readwise note, scan kept), the highlight is reset to `pending` with its analysis cleared and attached to the Scribe event, and that event's workflows pick it up. Re-merging keeps the insights it already feeds: the link's `contribution` is updated and the description regenerated (`updateContributionIfChanged`, `listContributionsWith`). Insights from the first run that the new run no longer produces are not removed (known gap). Re-sending the same notebook does nothing. A matched Scribe highlight with only a typed note gets the note if it had none, with no restart.
- **Cost:** a first import is thousands of highlights times several model calls. Develop with mocked clients and fixtures; never run a real import without confirming (CLAUDE.md).
- **One sync at a time:** `claimReadwiseSyncSlot` takes a per-user advisory lock, abandons a sync "running" for over 3 hours (its workflow was lost), and refuses if another is running; "Sync now" while one runs joins its progress.

## Sync page counts

`/sync` lists the viewer's 50 most recent `ingestion_events` (`listRecentSyncs` in `lib/authz/ingestion-events.ts`). Counts are derived in SQL from the highlights each event imported (`highlights.ingestion_event_id`); nothing is stored on the event.

- **Highlights / failed:** highlight rows of the event, and those with status `failed`. While any is `pending` or `contextualized` (or the event is `received`/`processing`) the row reads "Processing" and counts are "so far".
- **New insights:** distinct insights whose earliest `insight_highlights` row (by `created_at`) belongs to one of the event's highlights.
- **De-duplicated:** the other distinct insights the event's highlights link to (including one created earlier in the same run). Counted once per insight, whatever its status.
- If the earliest-link rule ever proves unreliable (e.g. a retry re-creating links), add an explicit created-vs-merged flag on `insight_highlights` set by `merge-candidates.ts`.

The Library opens scoped to one sync with `?sync=<ingestion_event_id>` (highlights by `ingestionEventId`, insights through lineage).

## Setup (one-time, manual)

Readwise also needs `READWISE_TOKEN_ENCRYPTION_KEY` (`openssl rand -base64 32`) and `CRON_SECRET` on the deployment; Vercel sends `CRON_SECRET` as a Bearer token to the daily schedule.

1. Resend: enable receiving on the account's `*.resend.app` domain (free tier) and add a webhook for `email.received` pointing at `https://<deployment>/api/inbound/resend`. Copy the signing secret.
2. Set `RESEND_API_KEY`, `RESEND_WEBHOOK_SECRET`, `INBOUND_EMAIL_DOMAIN` (e.g. `ioestiogra.resend.app`) and the AI/Supabase variables on the deployment (see `.env.example`).
3. Create your auth user in Supabase; the signup trigger creates the `v3.profiles` row. Your address is `<profiles.inbound_token>@<INBOUND_EMAIL_DOMAIN>`.

## Local use (no Resend)

```bash
pnpm ingest:pdf path/to/notebook.pdf --user <profile-id>   # import + run the pipeline inline (12 highlights at a time; --concurrency N)
pnpm ingest:pdf path/to/notebook.pdf --user <profile-id> --no-process
pnpm readwise:sync --user <profile-id> [--book <title or Readwise book id>] [--limit N] [--no-process]   # Readwise sync for one user (see below)
pnpm pipeline:resume [--user <profile-id>] [--concurrency N]   # re-run pending / contextualized / failed highlights
```

`pnpm readwise:sync` uses the user's stored (encrypted) Readwise connection and runs the same workflow code as "Sync now" with its steps in-process: it claims the per-user sync slot (so it won't overlap a running sync; the run shows on the Sync page), fetches the `--limit` most recent book highlights (default 100; with `--book`, the most recent of that book, matched by Readwise book id or by part of its title ignoring case and punctuation), skips highlights already in the library, then runs the insight pipeline on the new ones inline (`--no-process` stops after the import; `--concurrency N`). It ignores and never moves the daily sync's `last_synced_at` cursor, and waits out Readwise rate limits. Interrupting it (Ctrl-C) during the import marks its sync failed so the next sync isn't blocked. It spends model credits on every new highlight: start with a small `--limit`.

A single stuck highlight can also be retried from Library → Highlights (`docs/auth-and-library.md`).

The CLIs run workflow step functions directly in-process (outside the workflow runtime they're plain async functions).

## Tests

- `pnpm test` — unit tests, no network or DB.
- `pnpm test:integration` — real Supabase `v3` schema; each test creates and deletes its own auth user.
- `pnpm test:workflows` — workflow-runtime orchestration tests using fixture workflows with fake steps.

## Licensing note

`historio-kindle-scribe-notes-parser` is built on `mupdf` (AGPL-3.0). This is a deliberate, accepted choice for this hobby project (Historio is PolyForm Noncommercial, which isn't compatible with AGPL's network copyleft if linked into the running app). Re-evaluate if compliance becomes a real concern; the parser's logic isn't tightly bound to `mupdf`'s API.

## Known gaps (deferred)

Conflicting dates/places between merged sources; preserving user edits to an insight; un-merge; AI cost/rate limits; a sender allowlist; outbound confirmation email.

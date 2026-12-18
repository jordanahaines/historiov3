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

**Under the lock (`pg_advisory_xact_lock` on the user, one transaction).** For each candidate, re-shortlist and compare with what the judge saw (same insights, same order, same title/aliases/description/period/place). Unchanged → reuse the verdict, and the synthesized description if the match's contributions are also unchanged. Changed (another highlight created or enriched an insight in the meantime, or an earlier candidate of this highlight did) → judge and synthesize again, here. Then **create** a published insight, or **enrich** the match: add an `insight_highlights` row carrying this highlight's `contribution` (skipped if the pair already exists), add the candidate's title as an alias if new, set `description` and `last_enriched_at`. The matched insight's own title, period and location never change.

Everything for one highlight — insights, links and `status = researched` — commits in one transaction under the lock, so parallel highlights can't both create the same insight, and a replay is a no-op. Model calls run outside the lock in the common case, so highlights processed in parallel don't queue behind each other's judge calls (which used to push waiters past the database `statement_timeout`). Only a stale verdict is re-judged under the lock; that cost is paid by the highlight that raced, and the others wait only for fast DB work plus that one re-judge.

## Sync page counts

`/sync` lists the viewer's 50 most recent `ingestion_events` (`listRecentSyncs` in `lib/authz/ingestion-events.ts`). Counts are derived in SQL from the highlights each event imported (`highlights.ingestion_event_id`); nothing is stored on the event.

- **Highlights / failed:** highlight rows of the event, and those with status `failed`. While any is `pending` or `contextualized` (or the event is `received`/`processing`) the row reads "Processing" and counts are "so far".
- **New insights:** distinct insights whose earliest `insight_highlights` row (by `created_at`) belongs to one of the event's highlights.
- **De-duplicated:** the other distinct insights the event's highlights link to (including one created earlier in the same run). Counted once per insight, whatever its status.
- If the earliest-link rule ever proves unreliable (e.g. a retry re-creating links), add an explicit created-vs-merged flag on `insight_highlights` set by `merge-candidates.ts`.

The Library opens scoped to one sync with `?sync=<ingestion_event_id>` (highlights by `ingestionEventId`, insights through lineage).

## Setup (one-time, manual)

1. Resend: enable receiving on the account's `*.resend.app` domain (free tier) and add a webhook for `email.received` pointing at `https://<deployment>/api/inbound/resend`. Copy the signing secret.
2. Set `RESEND_API_KEY`, `RESEND_WEBHOOK_SECRET`, `INBOUND_EMAIL_DOMAIN` (e.g. `ioestiogra.resend.app`) and the AI/Supabase variables on the deployment (see `.env.example`).
3. Create your auth user in Supabase; the signup trigger creates the `v3.profiles` row. Your address is `<profiles.inbound_token>@<INBOUND_EMAIL_DOMAIN>`.

## Local use (no Resend)

```bash
pnpm ingest:pdf path/to/notebook.pdf --user <profile-id>   # import + run the pipeline inline (12 highlights at a time; --concurrency N)
pnpm ingest:pdf path/to/notebook.pdf --user <profile-id> --no-process
pnpm pipeline:resume [--user <profile-id>] [--concurrency N]   # re-run pending / contextualized / failed highlights
```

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

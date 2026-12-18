# Viewer and Library

## Viewer (interim)

There is no real sign-in yet. `lib/authz/viewer.ts` is the only place that learns who is looking:

- `getViewer()` returns the user named by `FORCED_VIEWER_ID` (a user id whose profile exists), or `null`.
- It **fails closed** for any unknown environment. The forced user is honoured on Vercel `production`, `preview` and `development`, and locally (no `VERCEL_ENV` and not a production build). A production build outside Vercel returns `null`.
- **On `production` the forced user is a public, read-only demo**: `viewer.readOnly` is true, so anyone who opens the site browses that library. Every mutating Server Action calls `getWritableViewer()`, which returns `null` for a read-only viewer, so the demo can't change data, connect Readwise or spend credits. Preview exposes the user's library (writable) to anyone with the preview URL.
- `requireViewer()` is for pages and layouts: no viewer redirects to `/sign-in`. Server Actions call `getViewer()` (reads) or `getWritableViewer()` (writes) and return an error result instead.
- Never put a real id in source. Set it in `.env` (see `.env.example`).

Real Supabase Auth replaces the body of `resolveViewer`; call sites do not change.

## Routes

`/` is a public landing page that never redirects (its button goes to `/library` with a viewer, else `/sign-in`). `/sign-in` is a placeholder. `/library` lives in the `(app)` group, whose layout enforces `requireViewer()` and renders the top nav.

## Library

`getLibrary(viewerId)` (`lib/authz/library.ts`) loads books, highlights and insights once; `LibraryView` filters, scopes and sorts them in the browser, and mirrors lens/search/scope/hidden to the URL: changing section or scope, or opening the Insight drawer from closed, uses `history.pushState` (so Back/Forward move between views, restored on `popstate`), while typing a search, toggling hidden, switching the drawer to another insight or closing it uses `history.replaceState` (`lens`, `q`, `book`, `highlight`, `insight`, `drawer`, `hidden=1`, `filter`). `drawer=<id>` is the item open in the drawer: an insight in the Insights lens or a highlight in the Highlights lens (both are read from the loaded library, no server round trip). It is separate from `insight=` (which scopes the Highlights lens); an id that isn't in the library for the current lens is ignored, and a hidden insight opens even with Show hidden off. Opening an insight from the Highlight drawer switches to the Insights lens with that drawer open (a history push); "Open book" scopes Highlights to the book and closes the drawer. Removed books (`user_books.status='removed'`) are excluded everywhere.

### Filter builder

Highlights and Insights have a **Filter** popover (`components/library/filter/`) in the scope bar: conditions of field + operator + value, joined by one and/or for all rows. Fields, operators and predicates are one registry in `lib/library/filter-conditions.ts` (`INSIGHT_FIELDS`, `HIGHLIGHT_FIELDS`) shared by the UI and `filterHighlights` / `filterInsights`; filtering stays client-side and narrows on top of search, scope chips and Show hidden. The `filter` URL param is JSON (`{"j":"or","c":[[field,op,value],...]}`, `j` omitted for and), validated with zod; incomplete, unknown or malformed conditions are dropped, and it is written with `replaceState`. A filter belongs to its lens: switching section, following a relation link or Clear drops it. Insights "Content" is a contains / does not contain text match on title and description. Multi-value fields (type, status, book) use the autocomplete multi-select in `components/library/filter/MultiSelect.tsx`. Highlights "Linked insights" is a text match on insight titles (no picker); one specific insight is scoped with the insight scope chip instead. Removed books (`user_books.status='removed'`) are excluded everywhere.

Mutations are Server Actions in `app/(app)/library/actions.ts`: `hideInsightAction` / `restoreInsightAction` (scoped to the viewer's own insights) and `getNoteImageUrlAction` (signed URL, 5 minutes, only for the owner's highlight, requested when the popover opens); `retryHighlightAction`, `getHighlightStatusAction` and `refreshLibraryAction` back Retry (see below).

### Retry

A highlight's row and drawer offer **Retry** when it is `failed`, or `pending` / `contextualized` and unchanged for `STALLED_AFTER_MINUTES` (`lib/library/retry.ts`). `claimHighlightRetryForViewer` re-checks that in one atomic update (own highlight, active book), so two clicks can't start two runs: `failed` returns to `contextualized` if it has context, else `pending`; a stalled row has `updated_at` bumped. The action then starts `processHighlightWorkflow`, releasing the claim if it can't. The browser (`use-highlight-retries.ts`) polls the status every 5 seconds for up to 5 minutes and, at a terminal status, reloads the library data with `refreshLibraryAction` (a data swap; view state and URL are untouched).

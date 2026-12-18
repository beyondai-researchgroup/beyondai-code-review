# Code Review AI Assistant — Project Context

## What this project is
An AI-powered Code Review Assistant web application. It is an educational tool that helps developers understand Pull Requests by explaining what was done and whether it aligns with good programming practices. It deliberately never says "approve" or "reject" — the developer always makes that call.

## Tech stack
- Backend: ASP.NET Core 8 (C#), minimal API style preferred
- Frontend: Angular 17+ with standalone components and Signals
- AI: Anthropic Claude API (claude-sonnet-4-6), streaming via SSE
- GitHub integration: Octokit.net (read-only, PAT-based)
- Markdown rendering: ngx-markdown + Prism.js

## Project structure
- /backend — ASP.NET Core solution
- /frontend — Angular application
- /docs — architecture notes and API contracts

## Coding conventions
- C#: use record types for DTOs, async/await throughout, XML doc comments on public methods
- Angular: standalone components, inject() function (not constructor injection), reactive forms
- Never hardcode API keys — use environment variables or appsettings
- Write one unit test per service method (xUnit for backend, Jasmine for frontend)

## Key constraint
The AI assistant must never recommend approving or rejecting a PR. All prompts and UI must reinforce this. Flag any code that contradicts this principle.

---

## Current status — MVP functional as of 2026-06-15

### What works (verified end-to-end 2026-06-15)
- All 23 backend unit tests pass (xUnit + Moq)
- Backend starts on `http://localhost:5000`, `/health` returns 200
- Frontend `ng build` and `ng serve` succeed with zero TypeScript errors
- Angular proxy (`src/proxy.conf.json`) routes `/api/*` from port 4202 to backend on 5000
- Full session lifecycle: POST /api/session → 200, GET /api/session/{id}/pr-summary (empty) → 404, DELETE → 204
- Error handling: bad session ID → 404, invalid GitHub token → 400
- CORS configured to allow any localhost origin (any dev port)
- **AI SSE streaming confirmed live** — Claude responds in Serbian, token-by-token, via real Anthropic API
- Conversation history working — follow-up questions reference prior context correctly
- Null diff handled gracefully — AI explains patch is unavailable rather than hallucinating
- No "approve"/"reject" language in any AI response — constraint holds ✅

### How to run locally
```
# Terminal 1 — backend
cd backend/CodeReviewAI.Api
dotnet run --launch-profile http

# Terminal 2 — frontend
cd frontend
ng serve
# Default port is 4202 (set in angular.json). Port 4201 is intentionally left free —
# it's reserved for the separate NASA-TLX workload-assessment app (see below).
```

Set the Anthropic API key via user-secrets (never commit it):
```
dotnet user-secrets set "Anthropic:ApiKey" "sk-ant-..." --project backend/CodeReviewAI.Api
dotnet user-secrets set "GitHub:PersonalAccessToken" "ghp_..." --project backend/CodeReviewAI.Api
```

**Critical**: after running `dotnet user-secrets init` (first-time setup), always do a full `dotnet build` before `dotnet run`. The `UserSecretsId` is baked into the assembly at compile time — running with `--no-build` on a stale binary means user secrets are silently ignored, causing 401 errors from the Anthropic API.

### Known limitations (discovered during integration)
1. **Port collision**: `ng serve` defaults to 4200, but this project pins it to 4202 in `angular.json` (`projects.frontend.architect.serve.options.port`). Port 4200 has historically been taken by another local app, and 4201 is reserved for the NASA-TLX app (see below) — don't reuse either without checking first.
2. **Anthropic key not in user-secrets by default**: The project `UserSecretsId` was initialised on 2026-06-15. Each developer must run `dotnet user-secrets set "Anthropic:ApiKey" "..."` once.
3. **GitHub token is per-request only**: The PAT is entered in the form and sent in the request body. There is no server-side token caching. Long-lived sessions that go idle still require the original token at load time.
4. **UserSecretsId must be compiled in**: After `dotnet user-secrets init`, always `dotnet build` before `dotnet run`. Using `--no-build` on a stale binary silently ignores user-secrets and causes 401 from Anthropic API.
5. **No HTTPS in dev**: The backend runs HTTP-only locally. TLS termination is expected at the reverse proxy layer in production.
6. **Session timeout is in-memory only**: Restarting the backend clears all sessions. Refreshing the Angular page with an active session will lose the session state.

### Layout restructuring (2026-06-18)

**Left panel split (FileListComponent):**
- Top half: scrollable file list (unchanged behavior)
- Bottom half: "Sažetak" section — shows first 300 chars of the PR description (no AI call, plain truncation). "Prikaži ceo opis →" text link opens the full PR description in the middle panel (same mechanism as before).
- Bottom: full-width "Donesi odluku" button (accent green) that opens the finish-review-modal.

**Decision button relocated:**
- Removed from the top navigation bar.
- Now lives at the bottom of the left panel (`FileListComponent` emits `finishClicked` output; `AppComponent` calls `openFinishModal()`). Works identically in both AI Mode and Report Mode.

**Drag-to-resize column boundaries:**
- A 5px `.resize-handle` flex element sits between each adjacent panel pair.
- `mousedown` on a handle starts tracking `document:mousemove`/`mouseup` via `@HostListener`.
- Left panel: 14–46%, middle panel: min 20%, right/chat panel: min 20%.
- Panel collapse toggle buttons (‹/›) are independent — they collapse to 28px via CSS `!important`; when uncollapsed the panel returns to its drag-set width.

### Report Mode static content + decision → NASA-TLX handoff (2026-06-24)

**Report Mode serves static content (test/demo override):**
- `GenerateReport` checks `Session:UseStaticReport` in config; when `true`, it streams a fixed SR/EN technical-documentation Markdown (`Services/StaticReportContent.cs`) instead of calling Claude. The dynamic AI generation path is untouched — the flag is `true` in `appsettings.Development.json` (local dev) and `false` in base `appsettings.json` (since 2026-07-17).
- Expanded 2026-07-22 with more depth (same no-thesis-mention constraint): non-functional requirements, a step-by-step transaction execution flow, a dedicated security-considerations section, an enumerations table, 4 more code excerpts (TokenFactory, GetMerklePath, Redis wallet locking, YARP gateway routing), a full API endpoint overview per microservice, a testing-strategy section, and a glossary — 18 `##` sections total (up from 12), ~23–24k rendered characters, 8 code blocks per language.
- `ReportViewComponent` now re-fetches on language change (`effect()` tracking `i18n.lang()`), not just on first mount, so switching SR/EN while the panel is open updates the document language too.

**Decision → NASA-TLX handoff:**
- Submitting a decision in the finish-review modal (`AppComponent.onDecisionSubmitted`) deletes the session, then does a full `window.location.href` redirect to `environment.nasaTlxUrl` (`http://localhost:4201/login`) — a separate NASA-TLX workload-assessment app. This is why the dev port moved to 4202: 4201 must stay free for that app.

### Robustness & polish pass (2026-07-17)

Fixes from a systematic code audit (functionality unchanged):

**Backend:**
- `ChatStream` rate limit now counts only `user` messages (was counting assistant replies too, halving the effective limit); the limit check + history mutation run atomically under a per-session lock (`ReviewSession.Sync`) so concurrent requests can't corrupt `History`.
- On a completely failed stream the dangling user turn is retracted from history (in `finally`), preventing duplicate consecutive user messages and phantom rate-limit hits.
- Input length caps: chat message ≤ 8000 chars, decision comment ≤ 2000 chars (400 with detail otherwise).
- Short-summary and suggestions Claude calls now pass the language-matched system prompt (previously always fell back to the SR chat prompt, even in EN mode).
- `GlobalExceptionMiddleware` no longer forwards `ex.Message` to clients; `ClaudeApiException` maps to a sanitized 502. Full details stay in the log.
- Files whose patch exceeds the 15k cap now get full-content fallback from the head branch (`OctokitApiAdapter` treats oversized patches like missing ones), so the AI no longer sees "content unavailable" for large diffs.
- CORS uses `uri.IsLoopback` (covers `127.0.0.1`/`::1`, not just `localhost`).
- `ChatRequest.SessionId` removed (session comes from the URL path).
- `Session:UseStaticReport` moved: `false` in base appsettings, `true` in `appsettings.Development.json`.

**Frontend:**
- `PrLoaderComponent.extractError` handles `HttpErrorResponse` (it doesn't extend `Error`), so specific backend messages ("PR not found", "token invalid"…) finally surface in the error banner instead of the generic fallback. Verified live.
- Decision submit redirects to NASA-TLX only after the session DELETE settles (previously the redirect aborted the in-flight request, leaving the PAT-holding session alive until cleanup).
- Diff parser skips `\ No newline at end of file` markers (they shifted all later line numbers by one, breaking quote-to-chat references).
- Quote-to-chat ranges prefer added/context (new-file) numbering; removed-only selections fall back to old numbering.
- Quote popup closes on diff scroll (it's fixed-positioned and would float over the wrong line).
- Character counters with near-limit highlight on the chat textarea (8000) and decision-comment textarea (2000); send is blocked when a programmatic insert (quote-to-chat) exceeds the limit.
- GitHub token field uses `autocomplete="off"` (was `current-password`, which invited password managers to store the PAT).

### Study flow: participant login + session orchestration (2026-07-18)

The app now runs as part of a three-session user study, orchestrated with the NASA-TLX app
through a shared Neon Postgres database (the same one NASA-TLX already used).

**Database (Neon, shared with NASA-TLX):**
- Existing: `Participant("ParticipantId")`, `TlxResult`.
- New: `Sessions` (fixed 3 rows: 1=Intro, 2=AI, 3=Report) and `ParticipantSession`
  (`ParticipantId`, `SessionId`, `IsFinished`, unique pair) — pre-filled per participant;
  participant `001` is seeded with all three.

**BeyondAI backend:**
- Npgsql added. `StudyService` reads `Study:DatabaseUrl` (user-secrets; postgres:// URI is
  converted to a keyword connection string).
- `POST /api/study/login { participantId }` → validates the participant and returns the
  first unfinished session in Intro → AI → Report order, or `{ allFinished: true }`.
- **Test participants** (`Study:TestParticipantIds`, currently `["001"]`): login always
  returns Intro for these ids regardless of their actual `IsFinished` flags — lets the
  testing phase repeatedly exercise the AI/Report mode choice. NASA-TLX still updates the
  flags and still records `TlxResult` normally for them; the override only affects what
  BeyondAI's login reads back. Remove an id from the list to switch it to real progression.
- `POST /api/study/start-review { participantId, reviewMode, lang }` → creates a review
  session preloaded with the **preconfigured demo PR** (`Study:Pr:Owner/Repo/Number` +
  `GitHub:PersonalAccessToken`); participants never see or enter GitHub data.

**BeyondAI frontend:**
- New `StudyLoginComponent` (identical visual design to the old loader card): Participant ID
  + SR/EN language picker (language locked after login; nav-bar toggle commented out).
  Intro session shows the AI/Report mode cards; AI/Report sessions open their mode directly.
  All-finished participants see a "done" banner and cannot enter.
- The original `PrLoaderComponent` (repo/PR/token form) is kept in the codebase but unused.
- `StudyStateService` persists `{participantId, sessionId, sessionName, lang}` in sessionStorage.
- Decision submit now redirects to `http://localhost:4201/start?participantId=…&sessionId=…&lang=…`
  (`environment.nasaTlxStartUrl`).

**NASA-TLX app** (`C:\Users\Andrej\Documents\Nasa-TLX-FullImplementation-AndrejKatin`):
- New `/start` route (AutoStartComponent): auto-login from the BeyondAI handoff — maps
  sessionId 1/2/3 → 'Uvodna sesija'/'Sesija 1'/'Sesija 2' (TlxResult naming unchanged),
  sets + locks the language (header toggle commented out), config = full TLX (scores +
  weightings), jumps straight to /instructions. The manual /login stays but is bypassed.
- `POST /api/db/session-finished { participantId, sessionId }` (server.ts) flips
  `ParticipantSession.IsFinished`; called by the results page right after the TLX result
  saves, then a "Sesija je završena" popup appears whose OK returns to the BeyondAI login.
- Dev note: `/api` on 4201 is proxied to the built SSR server on port 4000
  (`npm run serve:db` after `ng build`) — server.ts changes need a rebuild + restart of that.

**To finish setup**: set the demo PR via user-secrets/appsettings once provided:
`Study:Pr:Owner`, `Study:Pr:Repo`, `Study:Pr:Number`, and refresh `GitHub:PersonalAccessToken`.
Done as of 2026-07-19 — demo PR is `beyondai-researchgroup/TokenPaymentSystemSolution#1`.

### Test participants + decision/chat persistence (2026-07-22)

**Test participants** (`Study:TestParticipantIds`, currently `["001"]`): `StudyService.GetLoginStateAsync`
always returns Intro for these ids regardless of their actual `ParticipantSession.IsFinished` flags,
so the testing phase can repeatedly exercise the AI/Report mode choice. NASA-TLX still updates the
flags and still records `TlxResult` normally — the override only affects what BeyondAI's login reads
back. Remove an id from the list to switch it to real Intro → AI → Report progression.

**Review decisions and chat transcripts now persist to Neon** (previously only lived in the
in-memory `ReviewSession` and were lost on decision-submit/session-delete or backend restart):
- New tables: `ReviewDecision` (`ParticipantId`, `SessionId`, `ReviewMode`, `Decision`, `Comment`,
  `DecidedAt`; unique on `(ParticipantId, SessionId)` — re-submitting overwrites, same pattern as
  `TlxResult`) and `ChatMessage` (`ParticipantId`, `SessionId`, `Role`, `Content`, `CreatedAt`;
  append-only log, indexed on `(ParticipantId, SessionId)`).
- `ReviewSession` gained `ParticipantId`/`StudySessionId` (nullable — only set by
  `StudyEndpoints.StartReview`; the unused classic loader flow leaves them null).
- `IStudyService.SaveDecisionAsync`/`SaveChatMessageAsync` are best-effort: DB failures are logged
  (`ILogger<StudyService>`) and never thrown, so a Neon hiccup can't block a participant mid-study.
  Called from `SubmitDecision` (after the decision is recorded) and from `ChatStream` (once per
  user turn and once per non-empty assistant reply) — Report mode has no chat, so `ChatMessage`
  naturally stays empty for those sessions.
- Verified live: chat Q&A and a decision for participant `001` produced matching rows in Neon;
  resubmitting a decision for the same participant+session updated the existing row instead of
  duplicating it.

### Public deployment (2026-07-22)

Both apps are publicly hosted under a dedicated `beyondai-researchgroup` GitHub account (kept
separate from the developer's personal accounts — nothing in the public deployment should point
back to a personal identity). Source of truth is now these two repos, pushed from the local
working copies:
- `https://github.com/beyondai-researchgroup/beyondai-code-review` (this repo — backend + frontend)
- `https://github.com/beyondai-researchgroup/beyondai-nasa-tlx`

**Live URLs:**
- BeyondAI frontend (Vercel): `https://beyondai-code-review.vercel.app`
- BeyondAI backend (Render, Docker): `https://beyondai-backend.onrender.com`
- NASA-TLX (Vercel): `https://beyondai-nasa-tlx.vercel.app`

**Backend on Render:**
- `Dockerfile` + `.dockerignore` at the repo root (build context = root, so paths inside are
  `backend/CodeReviewAI.Api/...`); multi-stage build on `mcr.microsoft.com/dotnet/sdk:10.0` /
  `aspnet:10.0`.
- Secrets (`GitHub__PersonalAccessToken`, `Anthropic__ApiKey`, `Study__DatabaseUrl`,
  `Study__Pr__Owner/Repo/Number`, `Study__TestParticipantIds__0`, `Cors__AllowedOrigins__0`) are
  Render environment variables — **not** committed anywhere (`appsettings.json` keeps empty
  defaults, exactly as in local dev via user-secrets).
- `Program.cs` reads `$PORT` (Render's injected listen port) via `builder.WebHost.UseUrls(...)`
  when present; local dev is unaffected since launchSettings.json profiles never set `$PORT`.
- CORS is config-driven: `Cors:AllowedOrigins` (plus the always-allowed loopback origins for local
  dev) — add a Vercel URL there (as a Render env var, `Cors__AllowedOrigins__N`) whenever a new
  frontend origin needs to call this API.
- **Known container gotcha, already fixed**: the default ASP.NET host wires up a
  `FileSystemWatcher` (inotify) per `appsettings*.json` file for hot-reload. Render's free-tier
  containers have a very low inotify-instance limit, so the app crashed on startup with
  `IOException: The configured user limit (128) on the number of inotify instances has been
  reached`. `WebApplicationBuilder`'s `ConfigurationManager` builds JSON sources — and starts
  their watcher — **synchronously inside `CreateBuilder(args)`**, before any code in `Program.cs`
  runs, so disabling `ReloadOnChange` in code is too late. The fix had to be a bootstrap-time
  setting: the Dockerfile `ENTRYPOINT` passes `--hostBuilder:reloadConfigOnChange=false` as a CLI
  arg (Render's env-var UI rejects keys containing `:`, so this can't be set as a normal env var).
- Render doesn't auto-trigger a build on `git push` reliably even with `autoDeploy: "yes"` — a
  manual `POST /v1/services/{id}/deploys` (Render API) may be needed after pushing.

**BeyondAI frontend on Vercel:**
- Deployed via `vercel --prod` CLI directly from `frontend/` (no GitHub integration needed —
  Vercel builds `ng build` zero-config from the Angular "application" builder's
  `dist/frontend/browser` output).
- `environment.prod.ts` hardcodes the production URLs (`apiUrl` → Render backend,
  `nasaTlxStartUrl` → NASA-TLX Vercel URL) since Angular bakes environment files in at build time,
  not runtime — there is no dashboard env var for these.

**NASA-TLX on Vercel — the `/api/db/*` Express routes needed a rework:**
- Vercel's zero-config Angular deployment **prerenders every route** (`angular.json`
  `ssr.prerender: true`) and, since every route was statically prerenderable, Vercel decided no
  Node server function was needed at all — it deployed a **fully static site**, silently dropping
  every custom Express route defined inside `server.ts`'s `app()` (`/api/db/participant/:id`,
  `/api/db/result`, `/api/db/session-finished`, `/api/db/export`). Requests to those paths just
  hit the SPA fallback (200 with `index.html`, or 405 for POST). This was **not** a build error —
  it took a `vercel build` (local Build Output API v3 inspection) to see `config.json` had zero
  entries under `functions/`.
- Fix: moved the DB endpoints to **standalone Vercel serverless functions** under `/api/db/*.ts`
  (Vercel's first-class, always-deployed convention — independent of whatever the Angular
  framework preset decides about SSR/prerendering). Shared validation/DB logic lives in
  `api/_lib/db.ts`; `server.ts` (still used for local dev via `npm run serve:db`) now imports the
  same module instead of duplicating it.
- Two more container/runtime gotchas hit along the way, both fixed:
  1. `api/package.json` with `{"type": "module"}` — needed because the repo root `package.json`
     has no `"type"` field (defaults to CommonJS), but Vercel compiles `/api/*.ts` to ESM `.js`;
     Node's nearest-`package.json` rule means this file only affects `/api`, not the Angular build.
  2. All relative imports under `/api` need an explicit `.js` extension
     (`from '../../_lib/db.js'`, not `'../../_lib/db'`) — Node's strict ESM resolver (unlike
     CommonJS `require`) doesn't infer extensions, and Vercel's per-function build doesn't rewrite
     bare specifiers.
- `DATABASE_URL` is a Vercel project environment variable (production + preview), set via the
  Vercel API — a redeploy is needed after changing it for a Node function to pick it up.
- Verified live end-to-end after the fix: `/api/db/participant/001` → `{"exists":true}`,
  `/api/db/session-finished` → correct 400/404/200 per case, full BeyondAI → NASA-TLX handoff
  through a real browser run with zero console errors.

### Informed consent + emailed magic-links for REI-40/Big Five (in progress, phased — 2026-08-13)

Team decision: the whole study family becomes one connected flow. A new front door — a
to-be-built **Consent app** (`consent-andrejkatin`, ports 4303/4313) — is where a participant
logs in with their Participant ID for the very first time, picks SR/EN (locked from then on,
propagated to every other app via `Participant.Language` instead of each app's own picker),
reads/accepts an informed-consent form, and only then gets emailed dynamically-generated,
24h-expiring links to REI-40 and Big Five (`beyondai-researchgroup@gmail.com`, Gmail SMTP +
Nodemailer). Consent also becomes a hard prerequisite for the existing BeyondAI/NASA-TLX
Intro→AI→Report flow. REI-40/Big Five's own participant-ID login pages stop being the real entry
point for participants once this ships (kept for dev/testing only) — magic link only. Three
pieces of per-replication instrument config (EEG usage, NASA-TLX structure, REI-40 item-set
variant) move into a new Admin Dashboard "Study Configuration" page.

Being built in explicit phases, verified one at a time (not one big pass) — full design lives in
the plan file from the planning session that scoped this
(`create-a-claude-md-file-cozy-hinton.md` as of 2026-08-13; a fresh plan file may exist by the
time you read this if the next phase went through its own planning pass).

**Phase A — done (2026-08-13): shared schema + email-sending capability.**
- New `Sql/007_consent_email_language.sql`, applied to Neon and verified (idempotent re-run,
  columns/types/defaults confirmed, `SurveyAccessToken`'s `SurveyType` CHECK constraint
  confirmed rejecting bogus values):
  - `Participant` gains `Email` (VARCHAR 255), `Language` (VARCHAR 2), `ConsentGivenAt`
    (TIMESTAMPTZ) — all nullable, additive, no existing reads broken (confirmed via
    `dotnet build` + `dotnet test`, 39/39 still passing, no C# code touched yet).
  - New `SurveyAccessToken` table — one row per `(ParticipantId, SurveyType)`, unique constraint;
    regenerating a link is an `UPDATE` in place (old token value stops resolving instantly), not
    a new row. Valid while `NOW() < ExpiresAt` **and** no matching `Rei40Result`/`BigFiveResult`
    row exists yet for that participant — no separate "consumed" flag, reuses those tables'
    existing upsert-on-`ParticipantId` behavior as the completion signal.
  - `Replication` gains `TlxCalculateScores`/`TlxIncludeWeightings` (BOOLEAN, default `TRUE`) and
    `Rei40Variant` (VARCHAR 20, default `'v1'`) — landing spots for Phase E's config page.
- `admin-dashboard-andrejkatin/server/email/mailer.mjs` — new Nodemailer/Gmail-SMTP helper
  (`sendMail({to, subject, html})`), reads `GMAIL_USER`/`GMAIL_APP_PASSWORD` from `.env` (never
  hardcoded, same convention as `DATABASE_URL`/`JWT_SECRET`). **Not yet wired to anything** —
  nothing calls it yet; it's the template Phase B's Consent app copies verbatim. `nodemailer`
  added as a dependency there.
- **Phase A fully closed out (2026-08-13)**: Gmail App Password set as `GMAIL_USER`/
  `GMAIL_APP_PASSWORD` in `admin-dashboard-andrejkatin/.env`. A throwaway `sendMail(...)` call
  was run against the real Gmail SMTP and delivered successfully.
  **Note**: the live sending account is `beyondai.researchgroup@gmail.com` (dot before
  "researchgroup") — the original request named it `beyondai-researchgroup@gmail.com` (hyphen).
  Gmail ignores dots in usernames but hyphens are significant, so these could in principle be two
  different accounts; using exactly what's in `.env` since that's the account that actually holds
  the App Password and successfully sent the test mail. Flag to the user if this turns out to be
  a typo rather than the intended address.

**Phase B — done (2026-08-13): the Consent app itself.**
New repo `C:\Users\Andrej\Documents\consent-andrejkatin` (ports 4303 ng / 4313 API), cloned from
REI-40's shell (same `package.json`/`angular.json`/`styles.scss`/`global-header`/`ThemeService`
pattern, storage keys prefixed `consent-*`). Routes: `/login` (Participant ID + the SR/EN picker
— this login *is* the very first login for the whole family, the choice gets written to
`Participant.Language` on submit, not just localStorage) → `/consent` (full bilingual informed-
consent text as `CONSENT.*` i18n keys, a required checkbox, Submit; guarded by `sessionGuard`) →
`/done` ("check your email" — same message whether consent was just given or had already been
given before, since the right next action is identical either way).

Backend (`server.mjs`): `GET /api/participant/:id` → `{exists, alreadyConsented, language}`;
`POST /api/consent/submit` → validates, sets `Language`/`ConsentGivenAt` via
`COALESCE(...)` (never overwrites an already-locked language or an already-recorded consent
timestamp), upserts both `SurveyAccessToken` rows (`crypto.randomBytes(24).toString('base64url')`,
`NOW() + 24h`, `ON CONFLICT (ParticipantId, SurveyType) DO UPDATE` — regenerating overwrites in
place), sends one branded bilingual HTML email (`server/email/consentEmail.mjs`, table-based
layout) via `server/email/mailer.mjs` (copied verbatim from Admin Dashboard's Phase A version).
Link URLs are built from `REI40_APP_URL`/`BIGFIVE_APP_URL` env vars (default
`http://localhost:4300`/`4301`) + `/link/:token` — **that route doesn't exist yet in REI-40/Big
Five** (it's Phase C), so today's emailed links 404 until Phase C ships; Phase B only proves
generation + email delivery, not the receiving end.

Verified live end-to-end via a temp `consenttest01`/`consenttest02` participant (deleted after):
full submit → DB state (`Language`/`ConsentGivenAt`/two `SurveyAccessToken` rows with correct
24h `ExpiresAt`) confirmed correct; `NO_EMAIL` error path (participant with no `Email` on file)
and unknown-participant path both confirmed; a real branded email was sent and delivered via
Gmail SMTP. `ng build --configuration development` clean.

**Phase C — done (2026-08-13): magic-link resolution in REI-40 and Big Five.**
Both apps gain `GET /api/link/:token` (server.mjs) — resolves against `SurveyAccessToken`
(`SurveyType='REI40'`/`'BIGFIVE'` respectively) joined to `Participant` for the locked
`Language`; `404 NOT_FOUND` if the token doesn't match, `410 EXPIRED` if past `ExpiresAt`,
`409 ALREADY_COMPLETED` if a `Rei40Result`/`BigFiveResult` row already exists for that
participant (the completion-signal design from Phase A — no separate consumed flag). Frontend
gains `LinkAccessComponent` (`/link/:token`) — on success sets `StateService` directly (no login
form, no language choice, both already resolved) and routes to `/test`; on
error/already-completed shows a translated message instead. **The app's default route changed**:
root now shows a new `AccessInfoComponent` ("access via the emailed personal link only") instead
of redirecting to the login form; `/login` still exists (dev/testing only) but is no longer
linked from anywhere or the default landing page. New i18n namespaces `ACCESS_INFO`/`LINK` added
to both apps' `sr.json`/`en.json`.

Verified live end-to-end via a temp `phasectest` participant (deleted after): real consent
submit → real tokens → both `/api/link/:token` routes resolve correctly; `ALREADY_COMPLETED`
(simulated via an inserted `Rei40Result` row) and `EXPIRED` (simulated via a backdated
`ExpiresAt`) both return the correct status/error code; frontend `/`, `/link/:token` routes
serve 200. `ng build --configuration development` clean on both apps.

**Phase D — done (2026-08-13): BeyondAI consent-gate + dropped its own language picker.**
`StudyLoginState` (`IStudyService.cs`) gained `ConsentRequired`/`Language` — `GetLoginStateAsync`
now fetches `Participant.Language`/`ConsentGivenAt` up front (replacing the old bare
`SELECT 1` existence check), returns `ConsentRequired: true` immediately when
`ConsentGivenAt IS NULL`, and threads the resolved `Language` through every return path. Test
participants (`Study:TestParticipantIds`) bypass the consent check entirely — same rationale as
their existing session-progression bypass, and pre-existing test rows predate the column anyway
(confirmed: `001` still logs in fine post-change, `language: null` since it was never set).
`StudyEndpoints.Login` returns `{ allFinished: false, consentRequired: true }` before the
`AllFinished` check; on success now also returns `language`. `StartReview` gained the same
`ConsentRequired` guard for defense in depth (a client could otherwise call it directly,
bypassing `Login`).

Frontend: `StudyLoginComponent`'s lang-cards UI is gone entirely — `login()` now applies
`res.language` via `i18n.set(...)` automatically instead of ever showing a picker; a new
`consentRequired` signal swaps the form out for a message + link to
`environment.consentAppUrl` (`http://localhost:4303` locally; **`environment.prod.ts` has a
placeholder TODO** since the Consent app isn't deployed publicly yet). Removed the now-dead
`studyLangLabel`/`setLang()`, added `studyConsentRequiredTitle/Text`/`studyGoToConsent` to
`translations.ts` (both languages) and `.consent-required-banner` styles (replacing the removed
`.lang-cards`/`.lang-card` rules) in `study-login.component.scss`.

Verified live end-to-end via `dotnet test` (39/39 green) plus direct `/api/study/login`/
`/api/study/start-review` calls against temp participants (cleaned up after): an unconsented
participant gets `consentRequired: true` with no session data leaked; a consented participant
with `Language='en'` gets the correct next session **and** `language: "en"` back; test
participant `001` still bypasses the gate unchanged; `start-review` correctly 400s for an
unconsented participant even when called directly. `ng build --configuration development` clean.

**Phase E — done (2026-08-13): Admin Dashboard Study Configuration page + regenerate-links.**
New `admin-dashboard-andrejkatin/server/study-config/routes.mjs`
(`GET`/`PUT /api/admin/study-config/:replicationId`) — a narrower, separate PUT from
`replications/routes.mjs`'s own: only ever touches `UsesEeg`/`EegDeviceType`/
`TlxCalculateScores`/`TlxIncludeWeightings`/`Rei40Variant`, never `Name`/`Description`/etc., so
it can't clobber edits made on the Replications page. **Pragmatic deviation from the original
phase design**: the EEG toggle was *not* removed from the Replications page (too much
churn/risk for one form that's already exercised elsewhere) — it's now editable from *both*
pages, safely, since they write the same columns via non-overlapping field sets and neither
does a full-object overwrite of the other's fields.

New `/study-config` route + nav entry (`StudyConfigComponent`, mirrors `PrConfigComponent`'s
`scope.selectedReplicationId` reactive-load pattern): three sections — EEG
toggle+device (checkbox/text, same pattern as the Replications page), NASA-TLX structure
(`tlxCalculateScores`/`tlxIncludeWeightings` checkboxes — NASA-TLX itself doesn't read these yet,
that's a follow-up not in this plan's scope, this phase only builds the config surface), and
REI-40 variant (`app-select` dropdown, one option — `'v1'`/"Varijanta 1" — today;
`REI40_VARIANTS` array in the backend route is the single place a `'v2'` gets added later).

**Regenerate-links**: new `POST /api/admin/participants/:id/regenerate-links` — re-runs the same
upsert-token-and-email logic as the Consent app's `/consent/submit` (own duplicated
`server/email/regenerateLinksEmail.mjs`, adjusted "here are your new links" copy vs. the
original "thanks for consenting" copy), gated by `resolveReplicationScope` (participant's own
`ReplicationId`, not the caller's) and by `ConsentGivenAt IS NOT NULL` (`NOT_CONSENTED` 400 if
not — this endpoint only ever re-sends replacement links, never a participant's very first
ones) and `Email IS NOT NULL` (`NO_EMAIL` 400 otherwise). Button + result banner added to
Participant Detail (`regenerateLinks()`/`regenerateResult` signal, 5 outcome states). Needs
`REI40_APP_URL`/`BIGFIVE_APP_URL` env vars (added to `.env`, same defaults as the Consent app's).

Verified live end-to-end via a temp superadmin researcher + 3 temp participants (all deleted
after): `GET`/`PUT /study-config/1` round-trips correctly (restored to its original values after
the test write); `regenerate-links` correctly returns `NOT_FOUND`/`NOT_CONSENTED`/`NO_EMAIL`/
success for each of the 4 cases, and the success case's `SurveyAccessToken` rows were confirmed
in the DB with the correct 24h `ExpiresAt`. `ng build --configuration development` clean.

**Phase E follow-up — done (2026-08-13): closed both gaps flagged above, on request.**
1. **EEG toggle de-duplicated**: removed from the Replications page entirely (form, `startEdit`/
   `cancelEdit`/`submit`, and the `usesEeg`/`eegDeviceType` fields dropped from
   `ReplicationInput`) — Study Configuration is now the only place that writes those two
   columns. `server/replications/routes.mjs`'s `POST`/`PUT` no longer touch `UsesEeg`/
   `EegDeviceType` at all (a new replication starts EEG-disabled via the column's own
   `DEFAULT FALSE`, configured afterward on Study Configuration); `GET`/list still return them
   for the Replications page's now-read-only EEG badge column. i18n: removed
   `REPLICATIONS.USES_EEG_LABEL`/`EEG_DEVICE_LABEL`/`EEG_DEVICE_PLACEHOLDER` (STUDY_CONFIG has
   its own copies), added `REPLICATIONS.EEG_MOVED_HINT` pointing at the new page.
2. **NASA-TLX now reads `TlxCalculateScores`/`TlxIncludeWeightings` from the DB.** New shared
   `getTlxConfigForParticipant(sql, participantId)` in `api/_lib/db.ts` (joins
   `Participant.ReplicationId` → `Replication`), wired into both entry points:
   - `GET /api/db/tlx-config/:participantId` — added to `server.ts` (local dev) **and** as its
     own standalone Vercel function `api/db/tlx-config/[participantId].ts` (mirrors the existing
     `api/db/participant/[id].ts` pattern exactly — same reason as always: Vercel's Angular
     preset only deploys standalone `/api/*.ts` functions, not custom Express routes buried in
     `server.ts`). 404s for an unresolvable participant.
   - `DatabaseService.getTlxConfig(participantId)` (frontend) — **falls back to
     `{calculateScores: true, includeWeightings: true}` on any failure** (network error, 404,
     timeout), never blocks getting into the test.
   - `AutoStartComponent` (`/start`, the BeyondAI handoff): `ngOnInit` is now `async`, awaits
     `getTlxConfig(participantId)` instead of hardcoding `{true, true}`.
   - `LoginComponent` (`/login`, manual entry): the `calculateScores`/`includeWeightings`
     checkboxes are gone from the form entirely; `submit()` awaits the same DB lookup after the
     participant-exists check instead. Removed now-dead `.advanced-section`/`.advanced-title`
     styles and `LOGIN.ADVANCED_TITLE`/`CALC_SCORES`/`INCLUDE_WEIGHTINGS` i18n keys; added a
     one-line `LOGIN.STRUCTURE_FROM_CONFIG_HINT` explaining where the structure now comes from.

Verified live: Admin Dashboard `ng build` clean after the EEG removal; NASA-TLX
`ng build --configuration development` clean (browser **and** SSR server bundle — confirms
`server.ts`'s new route compiles); restarted NASA-TLX's `serve:db`, hit
`GET /api/db/tlx-config/:id` directly against a temp participant with replication 1's config
deliberately set to a non-default `{true, false}` — got back exactly that (not the old
hardcoded default), confirming the DB round-trip actually works and isn't silently falling back;
unknown participant correctly 404s. Replication 1's config and all temp data restored/deleted
after.

**Phase F — done (2026-08-13), redefined by the user from "Excel import gains an Email column"
to a simpler direct seed**: `Participant.Email` set to `beyondai.researchgroup@gmail.com` for
test participants `001`/`002`/`003` directly via SQL, so the real end-to-end flow (Consent app
→ real email → real magic link → REI-40/Big Five) can be exercised live through the browser
without building the Excel-import UI capability first. The Excel-import `Email` column (the
original Phase F design) was **not** built — revisit if/when real participant emails need to be
bulk-imported rather than typed one at a time via direct SQL.

**Anti-priming fix (2026-08-13)**: per a colleague's suggestion (relayed by the user), participant-
facing copy must never name which specific instruments are coming — a participant who knows
"REI-40" and "Big Five" by name in advance could look them up and prepare/skew their answers
before actually seeing the items. The consent form text itself (`CONSENT.*` i18n keys, both
languages) already only ever said "short self-assessment questionnaires" generically, so it
needed no change. What did name them and got genericized to "Psihološki test 1" / "Psychological
Test 1" and "...test 2" / "...Test 2": the Consent app's `DONE.TEXT` (both `sr.json`/`en.json`),
and both participant-facing emails — `consent-andrejkatin/server/email/consentEmail.mjs` and
`admin-dashboard-andrejkatin/server/email/regenerateLinksEmail.mjs` (subject, preheader, intro,
per-link label, all instances). Internal code (`SurveyType` DB values `'REI40'`/`'BIGFIVE'`,
`server.mjs` variable/comment names, Admin Dashboard's researcher-facing Study Configuration/
Participant Detail pages) intentionally still uses the real names — only what a participant
actually sees before reaching the test itself was scrubbed. Out of scope for now (not requested):
renaming the REI-40/Big Five apps' own browser tab titles (`<title>REI-40</title>` in
`rei40-andrejkatin/src/index.html`) or in-app headers — those are visible only after the
participant has already followed the magic link into that app, arguably past the "before they
reach the questionnaire" boundary the request was about, but flagged here in case it should be
addressed later too.

**Debugging note for future reference**: a "link invalid" report from a real inbox click was
traced to the participant/token having already been deleted by this session's own
verification-cleanup step (Phase B/C/E testing all sent real emails to
`beyondai.researchgroup@gmail.com`, then deleted the underlying temp participant afterward,
same as always) — not a pipeline bug. Confirmed via direct DB query
(`SurveyAccessToken` was empty) and by re-confirming all 4 app servers (REI-40 ng+API, Consent
app ng+API) were still live and unchanged. If this happens again: check whether the clicked
link's participant still exists in `Participant`/`SurveyAccessToken` before assuming a code
regression — a stale test email in the same inbox as real ones is an easy mix-up.

### REI variant selector (lockable) + raw per-item answer drill-down (2026-08-13)

Phase A of a 2-phase plan (Phase B = Experimental Sessions, below). Full design in the
now-superseded plan file — see memory for the durable record.

**REI-40/BigFive formally documented**: `backend/CodeReviewAI.Api/Sql/008_rei40_answers_and_variant.sql`
adds `CREATE TABLE IF NOT EXISTS` DDL for `Rei40Result`/`BigFiveResult` (previously existed
ad-hoc on Neon with zero committed schema anywhere — same gap migration 001 closed for
`Sessions`/etc.) plus `Rei40Result.Variant VARCHAR(20) DEFAULT 'v1'`. Applied and verified live.

**REI-40 variant lock**: `admin-dashboard-andrejkatin/server/study-config/routes.mjs` — lock is
derived, not stored (`EXISTS (SELECT 1 FROM Rei40Result r JOIN Participant p ... WHERE
p.ReplicationId = :id)`), returned as `rei40VariantLocked` from `GET`; `PUT` re-checks
server-side before applying a genuine variant change (409 `REI40_VARIANT_LOCKED`; same-value
resubmit always allowed). `study-config.component.ts/.html` disables the dropdown + shows a
hint when locked; `select.component.ts` gained a `disabled` input for this (reusable elsewhere).
Verified live: replication 1 (participant `001` already completed REI-40) correctly shows
`rei40VariantLocked: true`.

**Wired end-to-end, not just an inert column**: `rei40-andrejkatin/server.mjs`'s
`/api/participant/:id` (dev-login path) and `/api/link/:token` (real magic-link path) both now
resolve and return `rei40Variant` (via `Participant.ReplicationId` → `Replication.Rei40Variant`);
`/api/result` accepts and stores it. Frontend (`state.service.ts`, `database.service.ts`,
`login.component.ts`, `link-access.component.ts`, `test.component.ts`) threads it through.
**Only `'v1'` (the current 40-item set) is real** — a second variant was explicitly descoped this
phase (see below) — but the plumbing is now live and provably correct instead of dead, verified
via a temp participant through the real magic-link flow end-to-end (cleaned up after).

**Second variant explicitly not built**: REI-10 (Need for Cognition/Faith in Intuition, 2-subscale)
was considered, but its full 10-item text isn't freely published — only 2 of 10 confirmed via
public sources, the rest live in an unpublished Norris/Pacini/Epstein manual. Fabricating
psychometric instrument content was rejected; user chose "infra-only for now" when told this.

**Raw per-item answer drill-down**: `server/results/routes.mjs`'s raw-mode `/rei40`/`/bigfive`
now select `"Answers"` (was already stored, never returned). New duplicated metadata files —
`src/app/data/rei40-items-meta.ts` (40 items, id/subscale/reverse/sr+en text) and
`bigfive-items-meta.ts` (29 items) — power a new `AnswerDetailModalComponent`
(`src/app/results/answer-detail-modal/`), reachable via a "Prikaži odgovore" action column
(`RawTableComponent` gained an optional `rowActionLabel`/`rowAction` output — inert/no-op on the
TLX page, which has no per-item view) on `results-rei40`/`results-bigfive`/
`participant-detail`. Shows every item's text + the participant's 1-5 answer grouped by
subscale/factor; falls back to an "item text not available" message for any future variant with
no matching metadata entry yet. Verified live against participant `001`'s real REI-40 answers —
manually recomputed the Rational Ability subscale from the raw per-item answers/reverse-flags and
confirmed it matches the stored `RationalAbility` score exactly (3.20).

**Process gotcha hit twice during verification**: killing/restarting `admin-dashboard-andrejkatin`'s
and `rei40-andrejkatin`'s local dev servers via a backgrounded `(node ... &)` silently attached to
an already-running stale process from earlier in the session (old code) rather than actually
restarting — response payloads looked plausible but were missing the new fields. Always check
`netstat -ano | grep ':<port>' | grep LISTENING` for the actual owning PID and `taskkill //PID <pid>
//F` it before relaunching when a route's behavior doesn't match the code on disk.

**Also hit a self-inflicted near-miss**: an early curl `PUT .../study-config/1` test call included
`usesEeg:false` (copy-pasted from a template body) and briefly overwrote replication 1's real EEG
config (`true`/"Emotiv Insight 5" → `false`/null) before being caught and restored in the next
call. Worth remembering when hand-crafting PUT bodies against a real replication: read the current
GET response first and reuse its values for any field not under test, don't assume defaults.

### Experimental Session granularity (Phase B — done, 2026-08-13)

New `ExperimentalSession` entity: a physical day/timeslot within a Replication (e.g. "3
participants ran their Intro session on Aug 20"), with general notes/metadata at the event level
plus per-participant-per-session notes. `Sql/009_experimental_sessions.sql` adds the table
(`ReplicationId`, `SessionDate`, `Label`, `Notes`, `CreatedByResearcherId`, `CreatedAt`) plus two
nullable/additive columns on `ParticipantSession` (`ExperimentalSessionId`, `Notes`) — reuses
`ParticipantSession` as the join target rather than a parallel session concept; every existing row
stays unassigned, forward-looking only, no retroactive backfill. Applied and verified live.

**Backend**: new `admin-dashboard-andrejkatin/server/experimental-sessions/routes.mjs` — `GET /`
(list + assigned-count per replication scope), `POST /` (create), `GET /:id` (detail incl. every
assigned `ParticipantSession` row), `PUT /:id` (general Label/SessionDate/Notes), `POST /:id/assign`
and `/:id/unassign` (link/unlink a specific `(participantId, sessionId)` pair, validated same-
replication), `PUT /participant-session-notes` (per-row note, independent of assignment state).
All follow the established `resolveReplicationScope`/`scopeGuard` pattern from `server/scope.mjs`.
Mounted at `/api/admin/experimental-sessions` in `server/index.mjs`.

**Frontend**: new `/experimental-sessions` (list + create form) and `/experimental-sessions/:id`
(master-detail: general-info form on top, assigned-participant-sessions table below with an
inline-editable note + Unassign per row, plus an Assign control) — `experimental-sessions-list
.component.ts/.html` and `experimental-session-detail.component.ts/.html`, new nav entry in
`dashboard-shell.component.html`. `select.component.ts`'s `disabled` input (added in Phase A) is
reused here too where relevant.

**Bugs caught and fixed during live verification** (both would have shipped broken):
1. `GET /` and `GET /:id`'s SQL results were returned with raw PascalCase column names
   (`Id`/`ReplicationId`/...) instead of being mapped to the camelCase shape the frontend
   TypeScript interfaces expect — every field except the already-mapped ones would have rendered
   as `undefined`. Fixed by explicitly mapping both responses.
2. `router.put('/participant-session-notes', ...)` was registered *after* `router.put('/:id',
   ...)` — Express matches PUT routes in registration order, so "participant-session-notes" was
   being captured as the `:id` param and failing its `Number.isInteger` check every time
   (`{"error":"Invalid id"}`). Fixed by moving the literal-path route before the parameterized one.

Verified live end-to-end (temp experimental session + real participants `001`/`002`, cleaned up
after): create → list/detail (camelCase confirmed) → assign both → per-row note update (confirmed
round-tripped) → unassign → cross-replication assign/GET correctly rejected with 403 via a scoped
JWT for a different replication id. `ng build` clean throughout.

### Experimental Sessions refinement — scheduled time, list/detail UX, soft enforcement (2026-08-14)

Follow-up to Phase B above, requested after live use. **Enforcement stays Admin-Dashboard-only**
this round (explicit user choice) — confirmed via code inspection that nothing in BeyondAI
(`StudyService.GetLoginStateAsync`/`StudyEndpoints`), NASA-TLX (`auto-start.component.ts`/
`session-finished.ts`), or REI-40/Big Five's `server.mjs` files reads `ExperimentalSessionId`
today; a real technical gate would mean touching all 4 repos and was deliberately deferred.

- `Sql/010_participant_session_scheduled_time.sql` — `ParticipantSession.ScheduledTime` (TIME,
  nullable). Applied and verified live.
- `experimental-sessions/routes.mjs`: `POST /:id/assign` now **requires** a `time` (`HH:MM`) —
  400s without one; stores it into `ScheduledTime`. `POST /:id/unassign` clears `ScheduledTime`
  back to `NULL` alongside `ExperimentalSessionId` (a future reassignment always gets a fresh
  time). `GET /:id` formats it via `TO_CHAR(..., 'HH24:MI')` and sorts assigned rows by time.
- **Soft enforcement**: `participants/routes.mjs`'s `GET /` now also selects
  `ps."ExperimentalSessionId"` per session (`experimentalSessionId` in the response). The
  Participants list (`participants-list.component.html`) shows a ⚠ warning badge next to any
  session that's `isFinished && !experimentalSessionId` — the visible sign that a session was
  actually conducted without ever being scheduled through an experimental session, which is what
  this whole feature exists to let a researcher catch and fix themselves.
- List page (`experimental-sessions-list.component.ts/.html/.scss`) redesigned: inline create
  form removed, replaced by a "+ Nova eksperimentalna sesija" button top-right of the page header
  that opens a modal (Date required, Label/Notes optional) — same backdrop/card visual pattern
  already used twice (`chart-modal`/`answer-detail-modal`), duplicated once more per this
  project's established per-component styling convention.
- Detail page (`experimental-session-detail.component.ts/.html`): assign control gained a
  required `<input type="time">` (Assign button stays disabled until participant+session+time are
  all set); the assigned-sessions table gained a "Vreme" column. Per-row `Notes`
  (comments)/Unassign were already correct from Phase B, unchanged.

Verified live end-to-end (temp experimental sessions on replication 1, cleaned up after): assign
without a time correctly 400s, assign with a time round-trips `scheduledTime` correctly in the
detail response, unassign clears both `ExperimentalSessionId` and `ScheduledTime` (confirmed via
direct SQL), and the soft-enforcement signal was confirmed at the API level — flipped
`ParticipantSession.IsFinished = TRUE` directly via SQL for an unassigned row and confirmed
`GET /api/admin/participants` returns `experimentalSessionId: null` for exactly that session (the
condition the frontend badge renders on), then reverted the test row. `ng build` clean.

### Experimental Sessions: assign-conflict guard, per-session tags, calendar (2026-08-14)

Third follow-up round on Experimental Sessions, after live use with the 3 seeded real sessions
(participants 001/002/003 × Intro/AI/Report).

**Assign-conflict guard**: `POST /:id/assign` (`experimental-sessions/routes.mjs`) now checks the
target `ParticipantSession` row's *current* `ExperimentalSessionId` before overwriting — if it's
already set to a *different* experimental session, returns `409 {error:'ALREADY_ASSIGNED'}`
instead of silently stealing it. Re-submitting into the *same* session (e.g. just to change the
time) still works. Frontend's `sessionOptions` picker (detail page) also filters out
already-assigned-elsewhere sessions so the conflict is rarely even reachable through the UI;
`assignParticipantSession` returns a result-union (matching `updateStudyConfig`'s established
pattern) so the 409 shows a specific translated message. Verified live: a steal attempt correctly
409s, a same-session reassign correctly succeeds.

**Per-session tags**: `Sql/011_participant_session_tags.sql` adds `ParticipantSession.Tags`
(JSONB, default `[]`). New `PUT /participant-session-tags` (registered before the generic `PUT
/:id`, same ordering rule as the notes route — bit this bug once already) replaces the full tag
array atomically; validates ≤8 tags, each either one of a fixed `PREDEFINED_TAGS` vocabulary
(`SUCCESS/CORRUPTED/INTERRUPTED/TECHNICAL_ISSUE/REPEAT_NEEDED/NOTEWORTHY`) or a custom string
(≤30 chars, safe charset). Frontend: `experimental-sessions/session-tags.ts` mirrors the
vocabulary with sr/en labels + a `positive/negative/neutral` tone per tag (reuses existing
`--color-accent`/`--color-error`/muted tokens — no new design-system additions); detail page
renders removable pill chips per participant-session next to Notes, with a "+" picker for
not-yet-applied predefined tags plus a free-text custom-tag input. Verified live: predefined +
custom tag both round-trip correctly; an XSS-shaped custom tag (`<script>`) is correctly rejected
by the charset validator.

**Calendar view**: added `@angular/cdk` (first UI-kit dependency in this app — used only for
`DragDropModule`, the official low-footprint drag-and-drop primitive, rather than hand-rolling
native HTML5 DnD). New `/calendar` page + nav entry: a month grid (Monday-first) grouping all of
the scope's `ExperimentalSession` rows by date (client-side, off the existing `GET
/api/admin/experimental-sessions` — no new backend endpoint needed), each session rendered as a
draggable chip. Dropping a chip on a different day calls the *existing* `PUT /:id` with the new
date (same endpoint the detail page's general-info form already used) — confirmed via a direct
API call simulating the drop. Clicking (not dragging) a chip navigates to that session's detail
page; clicking empty day space opens the same create-modal pattern as the list page, pre-filled
with that date. Scope note: only whole experimental-session day-blocks are draggable (not
individual participant-sessions) and it's a month view only (not a week/agenda view) — both
explicit, asked-and-confirmed scope decisions, not oversights.

**Recurring gotcha, hit a third time this project**: passing text containing an em dash ("—") or
other non-ASCII characters through `curl -d '...'` in this Windows git-bash environment corrupts
it to `�` before it reaches the server — this actually clobbered real seeded data twice during
this round's live verification (both times caught immediately via the very next read-back query
and fixed with a direct Node/`@neondatabase/serverless` UTF-8-safe `UPDATE`). **Lesson: never pass
non-ASCII text through an inline `curl -d`/bash string on this machine — always write it via a
short Node script (template literal) instead**, exactly like the migration runners already do.

### Experimental Sessions: delete + date-loading bug fix (2026-08-14)

**Root-caused and fixed the "datum ne učitava dobro" edit bug**: `ExperimentalSession.SessionDate`
was being returned to the frontend as a full ISO timestamp (e.g.
`"2026-08-17T22:00:00.000Z"`) instead of a plain `YYYY-MM-DD` string — a native `<input
type="date">` silently fails to populate from anything but an exact `YYYY-MM-DD` value, which is
why the detail page's edit form always looked "empty"/uneditable for an existing session. Root
cause: the neon serverless driver parses a Postgres `DATE` column using a **local-timezone** `Date`
constructor (confirmed by testing — a stored `'2026-08-18'` round-trips as a JS `Date` whose
*local* getters give `2026-08-18` but whose UTC getters/`toISOString()` show the previous day),
so `JSON.stringify`'s default `toISOString()` serialization was silently shifting the date. Fixed
with a `dateOnly()` helper in `experimental-sessions/routes.mjs` (reads the Date via local getters,
formats `YYYY-MM-DD` manually — never `toISOString()`/`getUTC*` on this value anywhere) applied in
both `GET /` and `GET /:id`. Verified live: detail response now returns `sessionDate: "2026-08-18"`
exactly.

**Delete**: new `DELETE /:id` — since `ParticipantSession.ExperimentalSessionId` is a plain FK with
no `ON DELETE` clause, a raw delete would fail with a constraint violation once anything is
assigned; instead it first detaches (unassigns) every `ParticipantSession` row pointing at it
(`ExperimentalSessionId`/`ScheduledTime` → `NULL`) and *keeps* those rows' `Notes`/`Tags` — deleting
the containing experimental session doesn't destroy per-participant history, it just un-schedules
it. `admin-api.service.ts` gained `deleteExperimentalSession`; the detail page gained a "Obriši
sesiju" button (top-right, red-styled, native `confirm()` guard — no dedicated confirm-modal
component exists in this app yet, judged not worth building for one destructive action). Verified
live end-to-end with a real assigned+noted+tagged participant-session: delete succeeded (no FK
error), the participant-session survived with its Notes/Tags intact and assignment cleared, then
reassigned back to its original experimental session/time to restore the seeded dataset.

### Google Calendar sync for Experimental Sessions — per-researcher OAuth (2026-08-14)

Each researcher connects their OWN Google account (Admin Dashboard → Settings → "Poveži Google
nalog") so that scheduled participant-sessions they assign become real Calendar events, inviting
the participant. First designed as a single fixed Gmail account, then explicitly redesigned
per-researcher after the user pointed out this platform will have multiple independent
researchers across replications — a fixed account would have dumped everyone's schedule into one
person's personal calendar. Full step-by-step setup guide for researchers is
`admin-dashboard-andrejkatin/docs/google-calendar-setup.md` (also published as a shareable
Artifact) — read that before repeating any of this setup for a new researcher.

**Schema** (`Sql/012_google_calendar_sync.sql` + `013_researcher_calendar_oauth.sql`):
`ParticipantSession.GoogleCalendarEventId` (which event) + `GoogleCalendarResearcherId` (whose
calendar it lives on — needed because unassign/reschedule/delete can be triggered by a *different*
researcher than the one who originally assigned it, but only the owning researcher's OAuth token
can patch/delete an event on their own calendar). `Researcher.GoogleCalendarRefreshTokenEnc`
(AES-256-GCM encrypted, key from `CALENDAR_TOKEN_ENCRYPTION_KEY` —
`server/calendar/tokenCrypto.mjs`), `GoogleCalendarEmail`, `GoogleCalendarConnectedAt`.

**Backend**: `server/calendar/googleOAuth.mjs` (consent-URL builder + code-exchange, one shared
OAuth *client registration* — `GOOGLE_CALENDAR_CLIENT_ID`/`SECRET`, a "Web application" type
client — used by every researcher; it's the resulting refresh token that's personal),
`googleCalendar.mjs` (create/update/delete event — every call takes an explicit `refreshToken` for
whichever researcher owns the event, not a global client), `server/calendar/routes.mjs`
(`GET /status`, `GET /connect?token=` — a real full-page navigation so the JWT travels as a query
param instead of a header, `GET /oauth2callback` — public, Google calls this, authenticated via a
short-lived signed `state` value instead of a session, `POST /disconnect` — best-effort Google
token revoke then clears the DB columns regardless). Every calendar call from
`experimental-sessions/routes.mjs` (assign/unassign/reschedule-cascade/delete-cascade) is
best-effort: a Calendar API failure is logged and swallowed, never blocks or fails the DB
operation that triggered it; a researcher who hasn't connected (or has disconnected) simply gets
no event, no error.

**Operational constraint, not silently designed around**: `calendar.events`/`userinfo.email` are
Google "sensitive scopes" — publishing for public use needs Google's verification review (days to
weeks, privacy policy hosting, etc.), overkill for a handful of known researchers. Staying in
**Testing** mode avoids that but requires each researcher's Google account to be added by hand as
a **Test user** first (Google Cloud Console → left nav "Google Auth Platform" → **Audience** tab —
not the old "OAuth consent screen" page name, Google moved this in a UI reorg — → Test users → Add
users), or they'll hit "Access blocked: this app's request is invalid" before ever reaching the
consent screen. Up to 100 test users — far more than this study needs. This is the one recurring
manual step whoever manages the Google Cloud project has to do for every new researcher; documented
in full in the setup guide referenced above.

**Two real setup gotchas hit and fixed live** (both now called out in the guide): (1) the Google
Cloud Console's OAuth consent screen UI was reorganized into "Google Auth Platform" with an
"Audience" tab — Test users lives there now, not under a page literally named "OAuth consent
screen"; (2) enabling the OAuth client alone isn't enough — the **Calendar API itself** must be
separately enabled (APIs & Services → Library → "Google Calendar API" → Enable), missed
initially and caught via a clear `googleapis` error (`"Google Calendar API has not been used in
project ... or it is disabled"`) surfaced in the best-effort log, not a silent failure.

Verified live end-to-end via a real OAuth connection (katin.andrej96@gmail.com) and a temporary
experimental session (id 9, deleted after) built around participant `003`'s real AI-session
assignment (temporarily unassigned from experimental session 4, restored after): assign → real
Calendar event confirmed via a direct `calendar.events.get` call (correct 45-min duration,
participant as attendee, `Europe/Belgrade` timezone); reschedule → same event confirmed moved to
the new date, same time-of-day; unassign → event confirmed `status: "cancelled"` on Google's side,
DB columns cleared; delete-cascade → event confirmed cancelled, the participant-session row
survived with `Notes`/`Tags` intact; disconnect → status flips to not-connected, a subsequent
assign correctly created no event and logged no error. Participant `003`'s AI-session assignment
was restored to its original experimental session (4) and time (11:00) afterward.

### Participant import redesign — 3-sheet Excel template (2026-08-14)

Redesigned `admin-dashboard-andrejkatin`'s "Import participants" feature end-to-end (frontend
`excel-import.service.ts` + `participant-import.component.*`, backend
`server/participants/routes.mjs`'s `POST /import`) per the user's explicit spec, refined through
several rounds of clarification. Template went from 3 sheets (Participants/Sessions/PrAssignments)
to **Instructions, Participants, Tasks** — the old separate "Sessions" sheet (AI/Report
counterbalancing order) and "PrAssignments" sheet (PR pinning) are merged into one **Tasks**
sheet (`ParticipantId, Session, PrNumber`), and a proposed 4th "Sessions" reference sheet was
explicitly dropped after being flagged as likely to confuse (see below).

**Key behavioral changes**:
- **Intro is never listed** in the Tasks sheet — the backend inserts it automatically
  (`SequenceOrder=1`, no PR — Intro has no PR review) the first time a participant gets any
  session at all. The researcher only ever writes AI/REPORT rows.
- **AI/Report order is now derived from ROW ORDER**, per participant, instead of an explicit
  `SessionOrder`/`Session` enum column — whichever of the two session types appears **first** for
  a given participant in the Tasks sheet becomes their `SequenceOrder=2` (right after Intro), the
  other becomes `3`. This directly replaces the old `AI_FIRST`/`REPORT_FIRST` column with "just
  order the rows however you want the study to actually run" — the user's explicit ask, so
  counterbalancing stays fully random per participant without needing a dedicated column.
  Backend logic (`POST /import`): groups Tasks rows by participant preserving array order, tracks
  `usedSeqs` per participant from existing DB rows, assigns `usedSeqs.has(2) ? 3 : 2` to each new
  row — correct whether a participant gets both rows in one import or one now/one later (partial,
  idempotent imports were already a design invariant here, preserved).
- **Participants sheet gained `Email`/`Language` columns** (the `Participant` table already had
  both, just never exposed here) — only applied on `INSERT` for brand-new participants; an
  existing participant (same `ParticipantId`) is still skipped/untouched entirely, unchanged from
  before.
- **A 4th "Sessions" sheet was proposed, then explicitly dropped.** `Sessions` is a fixed,
  globally-shared 3-row lookup table (`1=Intro,2=AI,3=Report`), hardcoded by name/id across this
  entire ecosystem (BeyondAI, NASA-TLX, REI-40/Big Five) — letting an Excel sheet edit or extend
  it would silently create rows nothing else could interpret. Flagged this clearly rather than
  building it; the user's own conclusion was to drop the sheet and instead constrain the Tasks
  sheet's `Session` column to a real Excel dropdown (`AI`/`REPORT` only).
- **Two-library split for template generation vs. parsing**: the free/OSS `xlsx` (SheetJS)
  package — already used and working for *parsing* uploads — can't *write* cell data-validation
  dropdowns. Added `exceljs` (new dependency) for `downloadTemplate()` only (it fully supports
  writing `dataValidation`), left `parseFile()` on `xlsx` unchanged in principle (just adapted to
  the new sheet/column set) rather than risking a rewrite of already-working, tested parse logic.
  Confirmed via a direct Node round-trip test that a workbook written by `exceljs` reads back
  correctly through `xlsx`.
- Backend result shape unified: `{ participants: {imported, skippedExisting}, tasks: {introAdded,
  assigned, errors} }` (`errors[].reasonCode` ∈ `NOT_FOUND | WRONG_REPLICATION | PR_NOT_FOUND |
  SESSION_NOT_FOUND`, same stable-code-for-i18n pattern as before) — replaces the old separate
  `sessions`/`prAssignments` result blocks.

Verified live against the real Neon DB via direct API calls (temp participant `importtest01`,
cleaned up after): a Tasks sheet with **REPORT listed before AI** for the same participant
produced `Intro(1)→Report(2)→AI(3)` exactly, with `PrConfigId` correctly resolved on both;
re-running the identical import was fully idempotent (no duplicate rows, no errors); an unknown
PR number correctly surfaced `PR_NOT_FOUND` per-row while still creating the session (falls back
to the replication's active PR, same as the old PrAssignments behavior); an unknown participant
correctly surfaced `NOT_FOUND`. `ng build` clean throughout (the `participant-import` lazy chunk
grew to ~2.1MB from bundling `exceljs`, only loaded when that page is visited).

### PR Configuration page cleanup (2026-08-14)

Four polish fixes to `admin-dashboard-andrejkatin`'s PR Configuration page
(`src/app/pr-config/`):
- **Autofill background fixed globally** (`src/styles.scss`'s `.text-input`/`.select-input`
  block): the PAT field showing white/yellow in dark mode was Chrome's own `-webkit-autofill`
  styling, not an app bug — nothing in this codebase neutralized it. Added the standard
  `-webkit-autofill` inset-box-shadow override (delayed 9999s transition to prevent a pre-JS
  flash) — applies app-wide, not just this page.
- **3 help icons + 1 shared modal**: small "?" buttons next to Owner+Repo ("GitHub link"), PR
  Number, and Token, each opening the same modal (`helpTopic` signal, `@switch`) with concrete
  steps — reuses the calendar-help modal shell pattern from `configuration.component.scss`
  (duplicated per this project's established per-component convention). New
  `pr-config.component.scss` (was previously empty).
- **Removed real-project example placeholders** from Owner/Repo inputs (`beyondai-researchgroup`,
  `TokenPaymentSystemSolution`); Token's placeholder is now a bullet-dot string instead of a
  fake-token-shaped example.
- **Tasks sheet's PrNumber column now has a real, validated dropdown**, sourced live from the
  selected replication's actual `ReplicationPrConfig` rows (no cap ever existed on that table —
  confirmed no `LIMIT`/row-count check anywhere). Since the list is genuinely unbounded, an inline
  Excel list formula (~255-char limit) wasn't viable — `buildTasksSheet` (`excel-import.service.ts`)
  now writes a `veryHidden` reference sheet (`_PrNumbers`) and points column C's `dataValidation`
  at that range, with `errorStyle: 'error'` (hard block, not just cosmetic) — confirmed via raw
  XLSX XML inspection that Excel actually enforces it. `ParticipantImportComponent` fetches
  `getPrConfigs(replicationId)` fresh before both template download and file parsing (no caching,
  so a just-added PR is picked up immediately); `parseFile` gained an optional `validPrNumbers`
  cross-check as client-side defense in depth on top of the Excel-side block. A replication with
  zero PR configs still downloads a working template — dropdown/validation is simply skipped, with
  an Instructions-sheet note explaining why.

Verified: `ng build` clean; a Node round-trip test (exceljs write → raw XML inspection) confirmed
the hidden sheet (`state="veryHidden"`) and hard-stop dataValidation formula are actually written
correctly, not just assumed.

### EEG chart readability fix (2026-08-14, admin-dashboard-andrejkatin)

Participant Detail's EEG section (Insight-5 band-power/composite-index charts) was reported as
showing "almost nothing readable." Two concrete causes, confirmed against a real stored recording:

- **Band-power chart plotted all 5 bands on one shared Y-axis** — band magnitudes differ a lot by
  nature (theta/alpha ~20-26 vs gamma ~0.5-0.56 in the real data checked), so the smaller bands
  visually flattened to near-zero lines. Fixed by splitting into 5 small-multiple charts
  (`server/eeg/insight5.mjs`'s `downsampleSeries` unchanged in shape, `participant-detail
  .component.ts/.html` renders 5 separate `app-line-chart` instances, each auto-scaled).
- **No smoothing** — ratio metrics (Engagement/Cognitive Load/Frontal Asymmetry) and band series
  were jittery at ~600-point bin resolution. Added a centered `movingAverage` (window 9,
  null-tolerant) applied to the *display* series only — `buildSegments`'s per-segment true means
  still come from unsmoothed rows.
- **Signal quality** (device-reported 0-100% Cortex contact quality) was parsed but discarded —
  now surfaced as an overall stat line + per-segment values (stat tiles, not a 6th chart line,
  since a lone scalar isn't a time series).

Verified live against participant `001`'s real 16287-row recording: `avgSignalQuality` computed
correctly (90.4%), band magnitude disparity confirmed exactly as diagnosed.

### EEG device-type gating + upload format validation (2026-08-14, admin-dashboard-andrejkatin)

Study Configuration's `eegDeviceType` field (previously free text) is now a dropdown: **Emotiv
Insight 5** or **Drugi uređaj** (Other, with an optional free-text name for metadata only). This
drives 3 things:

- **Upload validation**: `POST /api/admin/eeg/:participantId` now rejects (`400 INVALID_FORMAT`,
  file not stored) a CSV that doesn't match the Insight-5 29-column header *when the replication is
  configured for that device* — for any other device, any CSV is accepted unvalidated (download/
  preview-only, as before).
- **Interpretation gating**: `GET /.../interpretation` short-circuits to `{recognized:false}`
  without attempting to parse at all when the configured device isn't Insight-5 (defense in depth,
  even against a coincidentally-matching CSV from a different device).
- **Participant Detail UI**: shows the full chart suite only for Insight-5; otherwise a hint
  explaining automatic charts aren't available for that device, upload/download still work.

`RECOGNIZED_DEVICE` constant lives in `server/eeg/insight5.mjs` (single source of truth for what
the backend treats as parseable); `EEG_DEVICE_INSIGHT5` in `configuration.component.ts` must match
it exactly (both literal `'Emotiv Insight 5'`). Verified live via a temp participant/replication:
bad-format upload on an Insight-5 replication → 400, nothing stored; same file on an "Other"
replication → 201, stored unvalidated; interpretation on the "Other" replication → recognized:false
with no parse attempt.

### REI short-form variant (2026-08-15, rei40-andrejkatin + admin-dashboard-andrejkatin)

Added a second, shorter REI questionnaire selectable per-replication via the existing
`Rei40Variant` config (previously only `'v1'` was ever real, despite the plumbing already existing
end-to-end since an earlier phase).

**Sourcing constraint, re-confirmed**: the official Norris/Pacini/Epstein (1998) REI-10 is an
unpublished instrument — checked directly against `sjdm.org/dmidi` (the standard public repository
for these scales), only 2 of its 10 items are publicly available anywhere, same wall hit
documented in an earlier phase of this project. Per the user's explicit decision, the new variant
is **not** the official REI-10 — it's a transparent 10-item subset of the REI-40 item pool this
app already has full, legitimate text for (no fabricated content, no new translations). Never
labeled "REI-10" anywhere — code uses `variant` value `'short'`, UI copy says "Skraćena verzija
(10 stavki, iz REI-40 seta)".

**Item selection** (`rei40-andrejkatin/src/app/data/rei40-short-items.ts`): Rationality side = RA
`{1,2,6}` + RE `{11,12}`; Experientiality side = EA `{21,22,26}` + EE `{31,34}` — balanced across
the original 4 facets and reverse-scoring. Reports only `rationality`/`experientiality` composites
(mean of each 5-item side), not RA/RE/EA/EE facet scores — 2-3 items isn't a meaningful facet
measurement, and this mirrors the real REI-10's own 2-composite reported shape.

**`test.component.ts`** branches on `state.rei40Variant` (2-section short-form layout vs the
existing 4-section REI-40 layout) rather than a separate page/route — one flow to keep correct
instead of two drifting copies; the existing template was already generic enough (`section
.subscale`/`item.id` driven) to need zero HTML changes.

**`server.mjs`**: `validatePayload`/insert now handle the 4 facet scores as optional (short form
sends `null`), `variant` restricted to a `['v1', 'short']` allowlist. Also **closed a pre-existing
gap** found during this work: `POST /api/result` previously upserted unconditionally
(`ON CONFLICT ... DO UPDATE`) — only the magic-link path's `ALREADY_COMPLETED` check stopped a
resubmit, so the dev-login path had no independent guard. Now checks for an existing `Rei40Result`
row up front and returns `409 ALREADY_COMPLETED` instead of upserting, for both variants.

**Schema drift caught and fixed**: `Sql/008_rei40_answers_and_variant.sql` already declared the 4
facet columns nullable, but the live Neon table (created ad-hoc before that migration was written)
had `NOT NULL` on all 4 anyway — undetected until now since every prior real submission (`'v1'`)
always supplied all 6 scores. New `Sql/014_rei40_nullable_facet_scores.sql` drops those 4
constraints (idempotent); applied directly to Neon and verified via `information_schema.columns`.

**Admin Dashboard**: `study-config/routes.mjs`'s `REI40_VARIANTS` grew to `['v1', 'short']`
(existing lock-once-any-result-exists logic needed no change, and now meaningfully prevents
switching variants mid-replication). `results/routes.mjs`'s REI-40 raw/export selects now include
`Variant`. `participant-detail.component.ts`'s REI-40 bar chart branches on the result's `Variant`
— short-form rows render a 2-bar Rationality/Experientiality chart instead of defaulting the NULL
facet columns to a misleading `0`. `rei40-items-meta.ts` (answer-detail-modal's item-text lookup)
gained a `'short'` entry — the modal's `[variant]` input plumbing already existed unused from the
earlier infra-only phase, so this was a pure data addition, no component changes.

Verified live end-to-end via a temp replication + 2 temp participants (cleaned up after): dev-login
and magic-link resolution both return `rei40Variant: 'short'` correctly; a 10-item submit stores
`Rationality`/`Experientiality` populated with `RationalAbility` etc. `NULL` and `Variant: 'short'`;
a second submit attempt correctly 409s; a second magic-link visit correctly shows
`ALREADY_COMPLETED`; Study Configuration's `PUT` correctly 409s a `v1`↔`short` switch attempt once
a result exists, but allows a same-value resubmit; the results API returns `Variant` and null
facets correctly. Participant `001`'s real `'v1'` data (RationalAbility 3.20, Rationality 2.70)
confirmed completely unaffected throughout. `ng build` clean on both apps.

### Two small fixes — REI variant label i18n, stale over-limit tag data (2026-08-17)

- **`configuration.component.ts`'s REI variant dropdown labels were hardcoded Serbian strings**
  (`variantLabel()` returned literal `'REI-40 (40 stavki, 4 podskale)'` etc. regardless of UI
  language) — reported as still showing Serbian with English selected. Moved to
  `STUDY_CONFIG.REI40_VARIANT_OPTION_V1`/`_SHORT` i18n keys (sr/en). Also fixed a second latent
  bug while touching this: `rei40VariantOptions` was a plain `signal<SelectOption[]>` populated
  once at load time with pre-baked label strings, so even after the i18n fix, switching language
  *after* the page had already loaded wouldn't re-translate the dropdown (only a fresh
  replication-switch/reload would). Changed to `rei40VariantIds` (raw ids) + a `computed` deriving
  labels via `variantLabel()`/`this.t()` each time — same pattern `eegDeviceOptions` already used
  correctly from the start.
- **Experimental Sessions tag picker's "+" button silently didn't appear for one specific session**
  (participant `001`'s AI session) — root cause was stale data, not a code bug: that row had 6
  tags stored in `ParticipantSession.Tags` from before `MAX_TAGS` was reduced to 1
  (`session-tags.ts`/`experimental-sessions/routes.mjs`), and the template only renders the add
  button `@if (row.tags.length < maxTags)` — `6 < 1` is always false. Cleared that row's `Tags` to
  `[]` directly (confirmed via the `GET /api/admin/experimental-sessions/:id` response afterward);
  no other assigned `ParticipantSession` row had more than 1 tag, so this was an isolated leftover
  from testing the tags feature before the 1-tag cap existed, not a systemic issue.

### Consent email instrument labels: "Psihološki test N" → "Upitnik N" (2026-08-18)

The 2026-08-13 anti-priming pass had already removed literal "REI-40"/"Big Five" text from both
`consent-andrejkatin/server/email/consentEmail.mjs` and `admin-dashboard-andrejkatin/server/
email/regenerateLinksEmail.mjs` in favor of generic numbered labels — but those labels read
"Psihološki test 1"/"Psihološki test 2" (sr) / "Psychological Test 1"/"Psychological Test 2" (en),
not what the user wanted. Changed both files' `rei40Label`/`bigfiveLabel` copy to "Upitnik 1"/
"Upitnik 2" (sr) and "Questionnaire 1"/"Questionnaire 2" (en) — the two spots are each label's one
appearance in its own link block, matching "na dva mesta" from the report. Kept both email
templates in sync per `regenerateLinksEmail.mjs`'s own doc comment. Verified by actually calling
`buildConsentEmail()` for both languages and regex-checking the rendered HTML contains the new
labels and no `REI-40`/`Big Five` substring.

### Platform-ification Phase A — full rename: Replication → Research (2026-08-18)

First of 4 planned phases turning this from a one-study dashboard into a general multi-experiment
platform (Phase B: researchers as many-to-many; Phase C: configurable Consent Form builder;
Phase D: optional psychological tests + configurable thank-you flow — none started yet). Phase A
is a **full rename**, DB included (user's explicit choice over a UI-only-labels recommendation):

- **New migration** `Sql/015_rename_replication_to_research.sql` — `ALTER TABLE/COLUMN ... RENAME`
  (table `Replication`→`Research`, dependent table `ReplicationPrConfig`→`ResearchPrConfig`,
  column `ReplicationId`→`ResearchId` on `Researcher`/`Participant`/`ParticipantSession`/
  `ResearchPrConfig`/`ExperimentalSession`, plus every index/constraint carrying the old name —
  including auto-generated PK/NOT NULL constraint names, which needed a broader `pg_constraint`
  sweep than FK-only after an initial pass missed them). Historical migrations 002-009 left
  untouched on purpose (record of what was actually run). **Applied live to Neon** — verified via
  `information_schema`/`pg_constraint`/`pg_indexes` that zero `replicat*` identifiers remain
  (excluding Postgres's own unrelated `pg_replication_origin*` system catalog) and that existing
  data survived (participant `001`'s real REI-40 scores, the seeded research row).
- **`CodeReviewAI.Api`**: `StudyService.cs`'s 2 raw-SQL identifiers + doc-comment sweep.
- **`admin-dashboard-andrejkatin`** (heaviest consumer, ~30 files): backend routes/scope/JWT
  (`resolveResearchScope`, JWT payload `researchId`), `server/replications/`→`server/researches/`
  folder+mount-path rename; frontend types/services/routes (`ResearchSummary`/`Detail`/`Input`,
  `researches-store.service.ts`, `/researches` route, `ResearchesManageComponent`), i18n —
  English strings mechanically via a longest-pattern-first sed sweep (`REPLICATIONS`→`RESEARCHES`
  before `REPLICATION`→`RESEARCH`, etc., so plurals didn't come out as "Researchs"); **Serbian
  `sr.json` prose fixed by hand** afterward, not sed — "replikacija" (feminine) → "istraživanje"
  (neuter) changes grammatical agreement throughout each sentence (ovoj→ovom, novu→novo, etc.),
  not just the noun.
- **`rei40-andrejkatin`**: 2 JOIN lines in `server.mjs` + comment sweep.
- **`Nasa-TLX-FullImplementation-AndrejKatin`**: 1 JOIN line in `api/_lib/db.ts` + comment sweep
  (including the `sr.json` Serbian phrase, same by-hand-grammar approach as above).
- **`bigfive-andrejkatin`**: confirmed zero references, untouched.

**A real bug caught during verification, not just assumed away**: the FK-constraint-rename DO
block in the migration only matched `contype = 'f'`, missing auto-generated PRIMARY KEY and named
NOT NULL constraints that also carried the old identifier (`Replication_pkey`,
`Participant_ReplicationId_not_null`, etc.) — caught by re-querying `pg_constraint` after the
first pass and finding ~20 leftover names; fixed by broadening the filter to match any constraint
type, re-applied, re-verified clean. Also hit the `%I`-double-quotes-an-already-quoted-
`regclass::text` bug once (a table name coming from `conrelid::regclass::text` is pre-quoted when
needed; feeding it through `format('...%I...', ...)` again produced `"""Researcher"""` and a
"relation does not exist" error) — fixed by using `%s` for that one substitution, `%I` only for
the genuinely-unquoted `conname` values.

Verified live end-to-end post-migration: `rei40-andrejkatin`'s dev-login (`GET /api/participant/
001`) resolves `rei40Variant` correctly through the renamed join; `admin-dashboard`'s researches
list/study-config/results-raw endpoints all return correct data; NASA-TLX's `tlx-config` endpoint
(restarted from a fresh `ng build` — the already-running SSR process was serving a stale
pre-rename bundle, the same "stale process" gotcha hit repeatedly in this project) returns correct
config. `dotnet build`+`dotnet test` (39/39), both `ng build`s (admin-dashboard, NASA-TLX
browser+SSR), all touched `.mjs` `node --check` — all clean.

**Resolved (2026-08-18)**: pushed a narrow commit of just the rename-related files
(`StudyEndpoints.cs`/`IStudyService.cs`/`StudyService.cs`/`Sql/015_...sql`, plus the never-before-
committed `Sql/` folder) — deliberately excluding the unrelated uncommitted frontend work noted
above, which is still sitting in the working tree untouched. Render's autoDeploy picked up the
push on its own (confirmed live via `POST /api/study/start-review` successfully querying
`ResearchPrConfig`/`ResearchId`). NASA-TLX needed a manual `npx vercel login` (a browser-only
Google/GitHub login does NOT authenticate the CLI — `vercel login` is a separate step that must
be run from the terminal) + `npx vercel --prod` from the NASA-TLX repo root — deployed and
aliased to `https://beyondai-nasa-tlx.vercel.app`, confirmed live via `GET
/api/db/tlx-config/001`. Both production surfaces now match the renamed schema.

### Platform-ification Phase B — researchers as many-to-many (2026-08-18)

Second of the 4 platform-ification phases (see Phase A above). Previously `Researcher.ResearchId`
was a single nullable FK with a DB CHECK (`IsSuperAdmin=TRUE ⇔ ResearchId IS NULL`) — one
researcher could belong to at most one research, and there was no management UI (accounts were
hand-inserted via `scripts/hash-password.mjs` + a manual Neon INSERT).

**Schema** (`Sql/016_researcher_research_many_to_many.sql`, applied live to Neon): new
`ResearcherResearch` join table (`ResearcherId`, `ResearchId`, composite PK, `ON DELETE CASCADE`
both ways); existing single-`ResearchId` assignments backfilled into it; the old
`Researcher_Scope_CHK` constraint and the `Researcher.ResearchId` column both dropped. The
superadmin-implies-no-assignment rule is no longer DB-enforced — it's an application-layer rule
in `server/researchers/routes.mjs` now (a superadmin's `researchIds` is always forced to `[]` on
create/edit, regardless of what's submitted).

**Backend**: `scope.mjs`'s `resolveResearchScope` changed from an equality check to a membership
check against `researcher.researchIds` (an array baked into the JWT at login, same
resolved-once-per-login convention `isSuperAdmin` already used — an assignment change takes
effect on the researcher's next login, not instantly). Behavior by assignment count when no
explicit `researchId` is requested: exactly one → auto-selected (same convenience as before
Phase B); zero → throws (misconfigured account); more than one → throws, requiring the caller to
specify which one (the frontend always shows a picker in this case). Every downstream route
(`participants`, `results`, `experimental-sessions`, `eeg`, `study-config`) needed **zero
changes** — they all go through `resolveResearchScope`, so the membership-vs-equality swap was
fully isolated to `scope.mjs`. New `server/researchers/routes.mjs` (mounted at
`/api/admin/researchers`, superadmin-only): `GET /` (list with assigned researches), `POST /`
(create — bcrypt hash via the same `bcryptjs` convention as `hash-password.mjs`; a non-superadmin
needs ≥1 `researchIds`), `PUT /:id` (edit username/role/password — password only changes if a
non-empty `newPassword` is sent — and replaces the assignment set wholesale via delete-then-
reinsert), `DELETE /:id` (refuses to delete the last remaining superadmin, checked via a live
`COUNT(*) WHERE IsSuperAdmin=TRUE` — otherwise the dashboard could lock itself out of superadmin
access with no way back short of a direct SQL fix).

**Frontend**: `AuthService`'s `Researcher` interface gained `researches: {id,name}[]` (replacing
the old singular `researchId`/`researchName`). `DashboardShellComponent`'s research picker now
shows for **any** researcher assigned to more than one research, not just superadmin (a locked
label still shows for the single-assignment case, unchanged UX from before Phase B). New
`/researchers` page (superadmin-only, `ResearchersManageComponent` — same
add/edit-form-plus-list-table pattern as the existing `/researches` page): username/password
fields, a superadmin toggle (reuses the existing `.toggle-switch` styling), and a scrollable
checkbox list of every research (hidden when the superadmin toggle is on, since assignments are
irrelevant then) for `researchIds`. New nav entry "Istraživači"/"Researchers", right below the
existing "Istraživanja"/"Researches" one. `AdminApiService` gained
`getResearchers`/`createResearcher`/`updateResearcher`/`deleteResearcher`. New i18n namespace
`RESEARCHERS.*` (sr/en) added; also fixed a stray leftover from the Phase A rename sweep while in
this file — `RESEARCHES.SUBMIT_ADD` still read "Dodaj repliku" (a `sed` pass miss, since
"repliku" is an inflected form the fixed pattern list didn't cover), corrected to "Dodaj
istraživanje".

Verified live end-to-end via a temp superadmin + temp scoped researcher (both created directly
via a throwaway SQL insert / the new API, deleted after): login for both correctly returns
`researchIds`/`researches` in the new shape; the temp scoped researcher (assigned to research 1)
could `GET /api/admin/researches/1` but got a 403 `ScopeForbiddenError` on a nonexistent research
id 999, confirming membership-based scope resolution actually rejects out-of-scope ids; `POST
/api/admin/researchers` with an empty `researchIds` on a non-superadmin correctly 400s; `PUT`
edit and `DELETE` both round-tripped correctly. `ng build --configuration development` clean;
`node --check` clean on every touched `.mjs`. The last-remaining-superadmin delete guard was
verified by code review only (not live-tested against the real `andrej` account, to avoid any
risk to production superadmin access) — its logic is a plain `COUNT(*) <= 1` check, low risk.

**Not done**: no data migration path for reassigning research access after the fact was needed
beyond the edit form itself (delete-then-reinsert the whole set is simple and correct at this
scale). Phase C (Consent Form builder) and Phase D (optional psych-tests + thank-you flow) still
not started — see [[platform_ification_project]] memory / this file's Phase A section for the
overall roadmap.

### Platform-ification Phase C — configurable Consent Form (2026-08-18)

Third of the 4 platform-ification phases. Replaces `consent-andrejkatin`'s single fixed
`CONSENT.SECTION1..5` i18n text — shared by every research regardless of what that particular
study actually involves — with per-research sections a researcher can freely add/remove/reorder/
edit through a new Admin Dashboard page. Turned out the "give the Consent app research-awareness"
prerequisite from the original plan was smaller than expected: `Participant.ResearchId` already
existed (added back in the original multi-university "Replication" work) and was already
populated on every participant — only the Consent app's own `server.mjs` never queried it.

**Schema** (`Sql/017_consent_sections.sql`, applied live to Neon): new `ConsentSection` table
(`ResearchId` FK `ON DELETE CASCADE`, `SortOrder`, `TitleSr`/`TitleEn` nullable, `BodySr`/`BodyEn`
required); `Research` gains two nullable `ConsentCheckboxTextSr`/`En` columns for the agreement
checkbox's text. Seeded 12 default sections for research Id=1 directly in the migration, split
one-paragraph-per-section from the original fixed text (confirmed default, per earlier
instruction) — where the original had a single heading covering 3 plain paragraphs (e.g.
"Dobrovoljnost učešća..."), the 2nd/3rd paragraphs became sections with a `NULL` title
(continuation of the previous heading) rather than inventing sub-headings that didn't exist.

**Scope boundary, explicit not accidental**: only the section list + the agreement checkbox text
became per-research configurable. The form's top header (`CONSENT.HEADING`, `RESEARCH_TITLE`,
`RESEARCH_TEAM`) stays static app-level i18n, unconfigured — the original request's focus was
specifically "svaka sekcija", and adding a 3rd configurable surface (header) wasn't asked for;
flagged here in case a future phase should extend it.

**Backend** (`admin-dashboard-andrejkatin/server/consent-sections/routes.mjs`, mounted at
`/api/admin/consent-sections`): `requireAuth` only, not superadmin-gated — same pattern as
`study-config/routes.mjs`, since this is per-research instrument config a scoped researcher
legitimately owns for their own research. `GET /:researchId` checks the research exists **before**
lazily seeding defaults (a bug caught live: seeding against a nonexistent research threw a raw FK-
violation 500 instead of a clean 404 — existence check reordered to run first). `PUT /:researchId`
replaces the whole section set atomically (delete-then-reinsert, `SortOrder` = array index — same
pattern Phase B's `ResearcherResearch` PUT already used, makes drag-reorder trivial: the client
just resubmits its whole reordered array) plus updates the two checkbox-text columns. Default
content lives in `server/consent-sections/defaults.mjs` — **duplicated** verbatim into
`consent-andrejkatin/server/consent-defaults.mjs` (these two apps share no package; same
"duplicated per this project's established convention" pattern as `regenerateLinksEmail.mjs` vs
`consentEmail.mjs` — keep both in sync if the default text ever changes) since the Consent app
needs its own auto-seed-on-first-read fallback independent of whether an admin ever opened the
config page for that research first.

**Frontend** (`admin-dashboard-andrejkatin`): new `/consent-form` page, own nav entry
("Obrazac pristanka"/"Consent form", per explicit request — not folded into the existing
Configuration page), scoped to the sidebar's selected research via the same
`toObservable(scope.selectedResearchId)` reactive-load pattern `ConfigurationComponent` already
used. Drag-to-reorder via `@angular/cdk`'s `DragDropModule` (already a dependency, same module the
Calendar page uses) — `moveItemInArray` on drop. Each section card: title fields (SR/EN, optional
— empty renders no heading, for continuation paragraphs) + body textareas (SR/EN, required),
remove button, drag handle. The checkbox text fields render in their own block below the
reorderable list, structurally separate — **not** wrapped in `cdkDrag`, so it's physically
impossible to drag it into the middle of the section list, matching the explicit "fiksiran na
kraju, samo tekst editabilan" confirmation from the original planning pass.

**`consent-andrejkatin` (research-aware consent flow)**: `GET /api/participant/:id` now joins
through to the participant's `ResearchId`, lazily seeds defaults if empty (same logic as the admin
backend, duplicated), and returns `consentSections`/`checkboxTextSr`/`checkboxTextEn` alongside
the existing `exists`/`alreadyConsented`/`language` fields — falls back to the original fixed
defaults if a participant has no `ResearchId` on file (a pre-Phase-A/B row, or the unused classic-
loader flow) rather than erroring. `StateService`'s `ConsentState` carries the fetched section
list + checkbox text from login through to the consent page (avoids a second round-trip);
`ConsentComponent` resolves each section's/the checkbox's display text from the participant's
already-locked `lang` via a `computed`, replacing the old hardcoded `@if`/`SECTION1..5` template
with a single `@for` over the fetched list. The now-unused `CONSENT.SECTION1..5`/`TASK_LABEL`/etc.
i18n keys were left in place (dead but harmless, still function as the ultimate fallback content
baked into `defaults.mjs`/`consent-defaults.mjs`) rather than deleted.

Verified live end-to-end (temp superadmin researcher, cleaned up after; real participant `001`'s
data touched during PUT testing and explicitly restored to the original 12 sections/checkbox text
afterward, confirmed via a direct DB re-check and a fresh `GET /api/participant/001` showing the
original content again): `GET /api/admin/consent-sections/1` returns exactly the 12 seeded
sections; `GET .../999` correctly 404s post-fix (repro'd the FK-violation 500 first, then
confirmed the fix); `PUT` correctly replaces the section set and checkbox text; `GET
/api/participant/001` (consent-andrejkatin) returns the same 12 sections with correct Serbian
diacritics end-to-end (č/ć/ž/đ survived the generated-SQL migration, the DB round-trip, and the
JSON response). `ng build --configuration development` clean on both
`admin-dashboard-andrejkatin` and `consent-andrejkatin`; `node --check` clean on every touched
`.mjs`.

**Not done**: Phase D (optional psych-tests toggle + configurable thank-you flow) not started —
see [[platform_ification_project]] memory for the overall roadmap.

### Platform-ification Phase D — optional psych-tests toggle + thank-you flow (2026-08-18)

Fourth and final planned phase. A research can now opt out of psychological tests (REI-40/Big
Five) entirely — useful for a study design that doesn't need them — via a toggle on the
Configuration page; when off, consent no longer issues survey tokens and the participant gets a
fixed-template thank-you email instead, with researchers following up directly.

**Schema** (`Sql/018_psych_tests_toggle.sql`, applied live): `Research` gains `UsesPsychTests`
(`BOOLEAN NOT NULL DEFAULT TRUE` — every existing research keeps today's behavior unchanged) and
`StudyDisplayName` (`VARCHAR(200)`, nullable — falls back to the research's own `Name` in code
when unset, so the field is never blank in practice). Seeded research 1's `StudyDisplayName` from
its `Name` for a sane starting value.

**Backend**: `study-config/routes.mjs`'s GET/PUT extended with the two new fields (now 7 columns
total, still a narrower PUT than `researches/routes.mjs`'s own — same non-overlapping-field-sets
pattern as EEG/TLX/REI-40). `studyDisplayName` is required non-empty server-side (falls back to
`Name` only when reading a pre-Phase-D research that never got one explicitly set).

**Frontend** (`admin-dashboard-andrejkatin`): Configuration page's Study Configuration section
gained a 4th subsection ("Psihološki testovi") — a toggle (reusing the existing `.toggle-switch`
styling) + a `studyDisplayName` text field, both wired into the same reactive form/save flow the
other 3 subsections already used. No new page/nav entry — this slots into the existing
Configuration page alongside EEG/TLX/REI-40, unlike Phase C's Consent Form which got its own nav
entry per explicit request.

**`consent-andrejkatin`**: `POST /api/consent/submit` now joins `Participant`→`Research` to read
`UsesPsychTests`/`StudyDisplayName` (defaults to `true`/research `Name` for a participant with no
`ResearchId`, same "never break, fall back to original behavior" rule the Phase C consent-section
resolution already used) and branches: `true` → unchanged REI-40/Big Five token issuance + the
existing "here are your links" email; `false` → skips token issuance entirely and sends a new
fixed-template thank-you email (`server/email/thankYouEmail.mjs`, same visual identity as
`consentEmail.mjs` — only the study's display name is interpolated in, HTML-escaped since it's
researcher-supplied free text rather than fixed copy). The `/done` page's message is unchanged
either way — a participant can't tell from `/done` alone whether links were issued, which is fine
since it's mail-delivered regardless (matches the original plan exactly).

**Not done, matches original scope**: the thank-you email's body text is fixed, not free-form —
only the study display name is configurable, per explicit confirmation in the original planning
pass ("Samo naziv istraživanja").

Verified live end-to-end via a fully isolated temp research + temp participant (both deleted
after, real research 1/participants 001-003 never touched): `GET study-config/:id` on a fresh
research correctly defaults `usesPsychTests: true`; a first consent submit issued both
`SurveyAccessToken` rows as before; toggling `usesPsychTests` to `false` via `PUT study-config`
then resubmitting consent left both tokens' `CreatedAt` **unchanged** (proving no re-issuance
happened, not just that the endpoint returned `ok: true`) and sent the thank-you email path
successfully. `ng build --configuration development` clean on both
`admin-dashboard-andrejkatin` and `consent-andrejkatin`; `node --check` clean on every touched
`.mjs`.

**All 4 platform-ification phases (A-D) are now done.** See [[platform_ification_project]] for
the full roadmap record.

### Task Configuration project — Phase 1: pluggable task types (2026-08-19)

New 3-phase project (separate from platform-ification A-D above): generalizes
`admin-dashboard-andrejkatin`'s old "PR Configuration" page into "Task Configuration" — a
research picks what *kind* of task its participants' materials/results center on, via a new
dropdown, and the page layout switches accordingly. Three types: **Pull Request Review** (today's
exact behavior), **Google Forms** (a saved reference link + mandatory multi-file survey-results
upload/download, plus an opt-in sandboxed R-script analysis step — Phases 2/3), and **Generic /
Custom Task** (my suggestion, accepted: free-text instructions + the same file-upload capability,
kept extensible for whatever task type comes up next). Confirmed explicit scope boundaries:
**purely administrative** — does not touch the BeyondAI participant-facing review flow
(`code-review-ai`) at all; Google Forms integration stays at "save the link, no parsing" (no
public API exists to read a form's structure without the owner's OAuth); the R-analysis sandbox
(Phase 3, not started yet) will use real Docker execution with **no network access**, so only
whatever R packages are pre-baked into the image are ever available to a script.

**Phase 1 — done (2026-08-19): TaskType foundation + page rename, PR Review layout unchanged.**
`Sql/019_task_type.sql` (applied live): `Research.TaskType VARCHAR(30) NOT NULL DEFAULT
'PR_REVIEW'` — every existing research keeps today's exact behavior. New
`server/task-config/routes.mjs` (`requireAuth`-only, scope-guarded, same narrow-PUT pattern as
`study-config/routes.mjs`) — `GET`/`PUT /:researchId` for just this one column so far, validated
against an in-code `TASK_TYPES` allowlist (same low-cost extensibility pattern this codebase
already uses for `REI40_VARIANTS` — a future 4th type is one array entry + one small component +
one `@switch` case).

Frontend: old standalone `/pr-config` route + `PrConfigComponent` are gone — the page is now
`/task-config` → `TaskConfigComponent` (nav label "Konfiguracija zadatka"/"Task configuration"),
which loads/saves the selected research's `TaskType` via a new `<app-select>` dropdown and
`@switch`es the layout below it. The old PR-config form/history-table/help-modals moved verbatim
into a new child component, `pr-review-task.component.ts/.html` (`src/app/task-config/pr-review-
task/`) — same logic, only the outer `page-header` was stripped since the host page owns that
now; the old `PR_CONFIG.*` i18n keys were kept as-is (still accurate, unchanged content) rather
than renamed. `google-forms-task.component`/`generic-task.component` are stub placeholders today
("coming soon" hints) — Phase 2 fills them in. Task-type switches are optimistic (layout swaps
immediately, rolls back with an error message if the `PUT` fails).

Verified live via a temp research + temp superadmin (both deleted after): a brand-new research's
`GET /api/admin/task-config/:id` correctly defaults to `PR_REVIEW`; `PUT` to `GOOGLE_FORMS`
persists and reads back correctly; an invalid value correctly 400s; and — critically — research
1's **real** `TaskType` (still `PR_REVIEW`) and its real `ResearchPrConfig` history (the live demo
PR, `beyondai-researchgroup/TokenPaymentSystemSolution#1`) were both confirmed completely
unaffected by this refactor. `ng build --configuration development` clean; `node --check` clean
on every touched `.mjs`.

**Not started**: Phase 2 (multi-file upload primitive; Google Forms link + mandatory file upload;
Generic layout) and Phase 3 (sandboxed R script execution via a new local Docker image — real new
infrastructure, its own setup doc, not started). See [[task_configuration_project]] memory for the
full roadmap and phase design.

### Task Configuration project — Phase 2: file uploads, Google Forms link, Generic layout (2026-08-19)

**Schema** (`Sql/020_task_files_and_google_forms.sql`, applied live): `Research` gains
`GoogleFormsUrl`/`TaskInstructions` (both nullable `TEXT`); new `TaskFile` table
(`ResearchId` FK `ON DELETE CASCADE`, `OriginalFilename`, `ContentType`, `FileContent` `BYTEA`,
`FileSizeBytes`, `UploadedAt`) — no uniqueness constraint, many files per research (unlike
`EegRecording`'s one-per-participant), `BYTEA` instead of `EegRecording`'s `TEXT` since survey
exports/attachments can be binary (XLSX, PDF, etc.), not just CSV.

**Backend**: new `server/task-files/routes.mjs` — `GET /:researchId` (list metadata), `POST
/:researchId` (multer `upload.array('files', 10)`, same error-wrapper pattern as EEG's single-
file upload, one `INSERT ... RETURNING` per file), `GET /:researchId/:fileId/download` (streams
raw bytes with `Content-Disposition`), `DELETE /:researchId/:fileId` — all scope-guarded via the
usual `resolveResearchScope`. Caught the same bug class fixed once already in Phase C's
consent-sections route (existence-check-before-insert to avoid a raw FK-violation 500) by writing
it correctly the first time here. `server/task-config/routes.mjs` gained a **second**, separate
`PUT /:researchId/details` endpoint for `googleFormsUrl`/`taskInstructions` — kept apart from the
existing `PUT /:researchId` (which only ever touches `taskType`) since they save on different
triggers: the Task Type dropdown auto-saves the instant it changes, while the Google Forms/Generic
forms save via an explicit button, like every other per-research settings form in this app.

**Frontend**: new reusable `TaskFileListComponent` (`src/app/task-config/task-file-list/`) —
multi-file `<input>`, per-row download/delete, upload-in-progress state — shared by both
`GoogleFormsTaskComponent` (URL field + this file list, labeled "Rezultati ankete"/"Survey
results") and `GenericTaskComponent` (instructions `<textarea>` + this same file list, labeled
"Prateći materijali"/"Supporting materials"). `AdminApiService` gained
`getTaskFiles`/`uploadTaskFiles`/`downloadTaskFile`/`deleteTaskFile` (download follows the
existing `fetch`+`blob`+synthesized-`<a>` pattern from EEG's `downloadEeg`) and
`updateTaskDetails`.

Verified live via a temp research + temp superadmin (both deleted after): uploaded a text CSV and
a 1KB random-bytes binary file in one request, downloaded both back and confirmed **byte-for-byte
identical MD5 checksums** against the originals (proves the `BYTEA` round-trip is truly
binary-safe, not just "happens to work for text"); listed (both present, newest-first), deleted
one (list correctly shrank to the other); saved a Google Forms URL + task instructions via the
new `details` endpoint and confirmed both persisted and read back correctly. `ng build
--configuration development` clean; `node --check` clean on every touched `.mjs`.

**Not started**: Phase 3 (sandboxed R script execution — new Docker image, `AnalysisScript`/
`AnalysisRun`/`AnalysisRunPlot` tables, `--network none` execution runner). See
[[task_configuration_project]] memory for the full roadmap.

### Task Configuration project — Phase 3: sandboxed R script execution (2026-08-19)

Fills in the Google Forms task type's opt-in "R analysis" step — a researcher uploads one `.R`
script (most-recent-wins) that runs against the research's uploaded survey-result files inside a
sandboxed Docker container, producing plots + an interpreted text summary.

**New Docker image** (`docker/r-runner/Dockerfile`, `docker/r-runner/README.md`): `rocker/r-ver:
4.4.1` (version-pinned R) + `ggplot2`/`dplyr`/`tidyr`/`readr`/`psych`/`jsonlite` baked in via
`install2.r`; runs as a fixed non-root `uid:gid 1000:1000` matching the runner's `--user`
flag. No `ENTRYPOINT`/`CMD` — always invoked as `Rscript /script.R`. New
`docs/task-r-analysis-setup.md` (Docker Desktop prerequisite, build command, package list,
`/data`+`/output` convention, an example script, troubleshooting) — full walkthrough for whoever
sets this up, kept separate from the code since it's a one-time human task, same treatment as
`docs/google-calendar-setup.md`.

**Schema** (`Sql/021_r_analysis.sql`, applied live): `AnalysisScript` (`UNIQUE(ResearchId)` —
enforces the most-recent-wins single-script-per-research design at the DB level, not just in
application code), `AnalysisRun` (`Status` ∈ PENDING/RUNNING/SUCCESS/FAILED/TIMEOUT,
StdOut/StdErr/ResultsText), `AnalysisRunPlot` (BYTEA `ImageData` per generated PNG).

**Backend**: new `server/analysis/runner.mjs` — `executeRun(researchId, runId)`, invoked
fire-and-forget from the route handler (HTTP response returns the run's id immediately; the
frontend polls for status). No new npm dependency — shells out to the `docker` CLI directly via
`child_process.execFile('docker', [...])`. Per run: writes every `TaskFile` row's bytes into a
fresh temp dir's `data/` subfolder (filenames sanitized via `path.basename` + a character
allowlist, defense against path traversal since the original filename is user-supplied), writes
the script to `script.R`, then spawns
`docker run --rm --network none --memory=512m --cpus=1 --read-only --tmpfs /tmp --user 1000:1000
-v <tmp>/data:/data:ro -v <tmp>/output:/output -v <tmp>/script.R:/script.R:ro task-r-runner
Rscript /script.R` with a 120s `execFile` timeout (Node kills the process and reports `killed:
true, signal: 'SIGTERM'` on timeout, mapped to `Status = 'TIMEOUT'`; any other non-zero exit →
`FAILED`; zero exit → `SUCCESS`). Reads back every `/output/*.png` into `AnalysisRunPlot` rows
and `/output/results.txt` into `ResultsText`, always cleans up the temp dir in a `finally` block
(confirmed live — see verification below), and releases a simple in-memory
`Set<researchId>`-based one-run-at-a-time-per-research lock regardless of outcome. New
`server/analysis/routes.mjs` — script upload/metadata, run list/create/detail, plot image
serving — same `requireAuth`+`resolveResearchScope` pattern as the rest of Task Configuration; a
`POST .../runs` while the research already has a run in flight 409s with `ALREADY_RUNNING`, one
with no script uploaded yet 400s with `NO_SCRIPT`.

**Frontend**: new `RAnalysisComponent` (`src/app/task-config/r-analysis/`), embedded in
`GoogleFormsTaskComponent` — collapsed behind a toggle by default (no separate DB "enabled"
flag; an uploaded script is itself the opt-in signal). Script upload, a Run button, a run-history
table (status badge, polls every 2s while any run is PENDING/RUNNING), and a results viewer for
the selected run — plots as `<img>` (fetched as a Bearer-authenticated blob → `ObjectURL`, since
`<img src>` can't carry an auth header), `ResultsText` in a `<pre>` with copy-to-clipboard and
download-as-`.txt` buttons, `StdErr` shown for FAILED/TIMEOUT runs.

**Live verification**: `ng build --configuration development` clean, `node --check` clean on
every touched `.mjs`, and the full HTTP-layer plumbing was verified live end-to-end via a temp
research + temp superadmin (both deleted after) — script upload/metadata round-trips correctly,
`POST .../runs` without a script correctly 400s, a real run correctly transitions
`PENDING → RUNNING → FAILED` and captures a clear error message, the per-research lock correctly
releases after a run finishes (a second run could start immediately after), the temp directory is
confirmed deleted after the run (no leftover `task-r-run-*` folders), and 404s work correctly for
a nonexistent run/plot.

The Docker sandbox itself couldn't be exercised from this session's own tools (no `docker` binary
on `PATH` in that environment) — that gap is now closed: the user hit `wsl --status` reporting
virtualization disabled in firmware, enabled it in BIOS/UEFI, re-ran `wsl.exe --install
--no-distribution`, and **`docker build -t task-r-runner docker/r-runner` succeeded** (~106s, all
6 packages installed cleanly) and `docker run --rm task-r-runner Rscript -e "library(ggplot2);
library(psych); print('OK')"` printed `OK` — confirms the image builds correctly and every baked-
in package loads. (First attempt using bash-style single-quote R syntax failed with `Error:
unexpected end of input` — a `cmd.exe` argument-quoting artifact, not a real R/Docker problem;
`cmd.exe` doesn't treat `'...'` as a quoted unit the way bash/PowerShell do, so the `-e` argument
was split mid-string. Fixed by using double quotes for the outer `cmd.exe` argument and single
quotes for the inner R string literal.)

**Full end-to-end verification, now complete (2026-08-19, later the same day)**: once the user's
Docker Desktop was working, this session's own tools also gained `docker` access (the earlier
session had simply started before Docker Desktop came up) — ran the complete pipeline for real
against a temp research (deleted after), no mocking:
- A normal script (reads an uploaded CSV, `hist()`s a column to `/output/summary_plot.png`,
  writes `summary()` to `/output/results.txt`) → `SUCCESS` in ~1.2s; downloaded the plot back and
  confirmed real PNG magic bytes (800×600, matches the script's `png()` call exactly);
  `ResultsText` matched the expected `summary()` output character-for-character.
- A syntactically invalid script → `FAILED` in ~1s, `StdErr` captured the real R parser error
  (`unexpected symbol in "this is"`).
- A script calling `download.file("http://example.com", ...)` → `SUCCESS`, but the call itself
  failed inside the container with `Couldn't resolve host name` — proves `--network none` is
  genuinely enforced (DNS resolution itself is blocked), not just configured and silently
  ineffective.
- A script with `Sys.sleep(8)` → confirmed the per-research lock: a second `POST .../runs` while
  it was still running correctly 409'd `ALREADY_RUNNING`, and immediately succeeded once the
  first run finished.
- Temp directory cleanup reconfirmed with real (not just failed-to-spawn) executions — zero
  leftover `task-r-run-*` folders after any of the above.

**Task Configuration's Phase 3 — and the whole 3-phase project — is now fully verified end to
end, no outstanding gaps.**

**Task Configuration's 3-phase project is now feature-complete** (Phases 1-3 all done), pending
that one piece of user-side Docker verification. See [[task_configuration_project]] memory for
the full record.

### Results menu configurability + R analysis results view (2026-08-19)

Follow-up to Task Configuration: the admin dashboard's Results nav group ("Rezultati") is now
per-research configurable instead of always showing all four items, and the sandboxed R-analysis
output (Task Configuration Phase 3) is now also reachable from Results, not just from the Task
Configuration page's own admin form.

**New `Research.UsesTlx` column** (`Sql/022_uses_tlx_toggle.sql`, applied live — `BOOLEAN NOT
NULL DEFAULT TRUE`, same shape as `UsesPsychTests`): drives only whether the "NASA-TLX" item
appears in *this admin dashboard's* Results menu. Deliberately does **not** touch the separate
NASA-TLX app's own participant-facing flow — TLX still runs for every participant in the fixed
Intro→AI→Report study regardless of this flag; it only hides the results *view* here, mirroring
how `UsesPsychTests` already worked for REI-40/Big Five. `study-config/routes.mjs`'s GET/PUT
extended (now 8 columns); Configuration page's TLX subsection gained a toggle above the existing
`tlxCalculateScores`/`tlxIncludeWeightings` checkboxes (those two only render when TLX is on).

**`DashboardShellComponent` now fetches per-research config reactively** (same
`toObservable(scope.selectedResearchId)` pattern every other scoped page uses) and drives the
Results nav group: NASA-TLX shown iff `usesTlx`; REI-40 **and** Big Five shown iff
`usesPsychTests` (REI-40's label switches to "REI (kratka verzija)"/"REI (short version)" when
`rei40Variant === 'short'`, via a new `NAV.RESULTS_REI40_SHORT` i18n key — was previously always
hardcoded "REI-40" regardless of variant); a new "R analiza"/"R analysis" item shown iff
`TaskType === 'GOOGLE_FORMS'` **and** an `AnalysisScript` row exists for that research. All
defaults fail open (show the item) except R analysis (fails closed) — matches the existing
`getTlxConfig`-frontend-fallback precedent of never blocking a researcher out of a page over a
transient fetch error, while not cluttering the menu with an opt-in feature nobody has used yet.

**New read-only `/results/r-analysis` page** (`ResultsRAnalysisComponent`) — script metadata, run
history table, and a results viewer (plots + interpreted text, copy/download) for a selected run,
auto-selecting the most recent run on load. Deliberately a *viewer only*: upload/run-trigger
controls stay on Task Configuration's existing `RAnalysisComponent`, reached from a different
route — this page reuses the same `AdminApiService` methods and duplicates the same view markup/
styles (`results-r-analysis.component.scss` mirrors `r-analysis.component.scss` verbatim, same
per-component-styling convention used throughout this project) rather than sharing a component
across two different feature areas with no common parent.

Verified live via a direct JWT-signed request against research 1 (no temp research needed — pure
read/write round-trip on additive fields, no destructive risk): `GET study-config/1` correctly
returned `usesTlx: true` only after restarting the API server (hit the project's own
documented "stale process" gotcha — the already-running `node server/index.mjs` was serving
pre-edit code); a `PUT` toggling `usesTlx` to `false` and back round-tripped correctly and
research 1's real config was confirmed fully restored afterward; `task-config/1` confirmed
`taskType: 'GOOGLE_FORMS'` and `analysis/1/script` confirmed `exists: false` (so the "R analiza"
item correctly stays hidden for research 1 today, since no script has been uploaded there — the
earlier Phase 3 E2E verification used a temp research, not this one). `ng build --configuration
development` clean (twice — once mid-edit with an expected `usesTlx` type error while the
Configuration form was only half-updated, then clean after finishing); the frontend dev server's
own hot-reload log confirmed each rebuild step compiled with zero errors.

### Admin dashboard follow-up round: menu-stale bug fix, creation-time instruments, chip checkboxes (2026-08-20)

Three of a five-part follow-up request against `admin-dashboard-andrejkatin` (the other two —
researcher profile system and notifications — are large, separately planned, not started yet;
full roadmap in the [[admin_dashboard_followup_2026_08_20]] memory).

**Bug root cause (found via a dedicated Explore agent, not guessed)**: `DashboardShellComponent`
owned private `showTlxResults`/`showPsychTestResults` signals refreshed only when
`scope.selectedResearchId` changed — saving Configuration for the *already-selected* research
never re-fetched, so the Results menu kept showing NASA-TLX/REI-40/Big Five tabs a researcher had
just turned off until they switched research and back. **Fix**: new
`src/app/services/study-config-store.service.ts`, a shared signal store both
`DashboardShellComponent` (reads) and `ConfigurationComponent` (writes, then calls `refresh()`)
inject instead of each keeping a private copy. Verified by code review + clean builds (this is a
pure client-state-timing bug, not observable via a backend curl check).

**Creation-time instrument fields**: `ResearchesManageComponent`'s create form (not the edit
form) gained `usesTlx`/`usesPsychTests` toggles + a `taskType` dropdown, reusing
`configuration.component.html`'s toggle-switch pattern. `server/researches/routes.mjs`'s
`POST /` now accepts and explicitly `INSERT`s these columns (previously relied on DB column
defaults — same "silent default masking user intent" issue class as the bug above) — `EEG`
and `rei40Variant` stay edit-only on purpose (EEG was already deliberately deferred; REI variant
has its own post-first-result lock). Also fixed while in this area: creating a research now
auto-selects it (`scope.select(newId)`) instead of leaving the researcher to find it in the
picker themselves. Verified live: created a temp research with TLX off/psych tests off/
GOOGLE_FORMS directly from the form, confirmed `GET study-config`/`task-config` reflected exactly
that with zero follow-up edits; deleted the temp research after.

**Chip-checkbox styling fix**: the research-assignment picker on `ResearchersManageComponent`
used a bare, unstyled native `<input type="checkbox">` list — the one remaining spot in the app
not using this design system's fully custom controls. New shared `.chip-checkbox-list`/
`.chip-checkbox` classes in `src/styles.scss` (same hide-native-input-behind-a-styled-`<label>`
technique as the existing `.segmented-control`, adapted for a wrapping multi-select set instead
of a fixed radio group) replace it. `ng build` clean; visual check pending the user's own look in
both themes.

### Researcher profile system — email login, invites, self-service profile (2026-08-20)

Fourth part of the same follow-up round (see the section above) — the big one. Replaces
username+password researcher accounts with a full profile system: email+password login, a
superadmin-issued magic-link invite (no plaintext password ever emailed), and a self-service
`/profile` page. `Sql/023_researcher_profiles.sql` applied live to Neon: `Researcher` gains
`Email`/`FirstName`/`LastName`/`DateOfBirth`/`AcademicStatus` (CHECK-constrained allowlist —
`PHD_STUDENT`/`MASTER`/`DOCTOR`)/`Country`/`AvatarImage`+`AvatarContentType`
(`BYTEA`)/`MustChangePassword`/`Language`; `Username`/`PasswordHash` kept (not dropped — new
accounts just mirror `Email` into the now-vestigial `Username` to satisfy its still-NOT-NULL
constraint, nothing reads it going forward). New `ResearcherInviteToken` table, same shape as
`consent-andrejkatin`'s `SurveyAccessToken` precedent (opaque `crypto.randomBytes(24)
.toString('base64url')` token, 48h expiry, no separate "used" flag — completion inferred from
`MustChangePassword` flipping to `FALSE`). The real superadmin account (`andrej`) was backfilled
with `Email = katin.andrej96@gmail.com` directly in the migration — confirmed explicit choice,
tested first (login lookup logic review + a temp-account round-trip) before anything else in this
phase, given the lockout risk of changing the login field itself.

**Backend**: `auth/routes.mjs`'s `POST /login` switched from `Username` to
`LOWER("Email") = LOWER(...)` lookup, 403s `MUST_CHANGE_PASSWORD` if reachable (shouldn't be, in
practice — a temp password is random and never shown to anyone). `researchers/routes.mjs`'s
`POST /` (superadmin-only, creating a brand-new account) no longer takes a password at all —
generates a random one server-side (bcrypt-hashed, satisfies `PasswordHash NOT NULL`, never
surfaced anywhere), sets `MustChangePassword = TRUE`, issues an invite token, and sends the email
via `server/email/researcherInviteEmail.mjs` (same table-based-HTML/`buildXEmail(lang,{url})`
pattern as `regenerateLinksEmail.mjs`) through the existing `mailer.mjs`, unmodified. Unlike
best-effort side-effects elsewhere in this app, a failed invite-email send here is surfaced back
to the superadmin (`inviteEmailSent: false`) rather than swallowed — an account with a random,
never-shown password and no delivered invite is otherwise a dead end. New public (no
`requireAuth`) `server/researcher-invite/routes.mjs` — `GET/POST /api/researcher-invite/:token`
(resolve / accept-and-set-password), same `NOT_FOUND`/`EXPIRED`/`ALREADY_USED` 3-tier error shape
as the REI-40/Big Five magic-link precedent. New `server/researcher-profile/routes.mjs`
(`requireAuth`-only, always operates on `req.researcher.id`, never a path param — no cross-
researcher access surface at all): `GET/PUT /me`, `POST /me/password` (requires current password
re-entry), `POST /me/avatar` + `GET /:id/avatar` (multer memoryStorage, same wrapper-middleware
error pattern as `eeg`/`task-files`, served inline for `<img src>` use, not force-download), and
`DELETE /me/researches/:researchId` ("leave this research" self-service, refuses if it's the
researcher's last assignment and they're not a superadmin). "Add an existing researcher to a
research" doesn't get its own endpoint — the frontend just resends that researcher's existing
profile fields to the existing `PUT /:id` with an expanded `researchIds` set, no new invite.

**Bug caught and fixed during verification**: `DateOfBirth` round-tripped as a shifted ISO
timestamp (`1995-12-31T23:00:00.000Z` for a stored `1996-01-01`) — the exact same neon-serverless
local-timezone `DATE`-parsing bug `experimental-sessions/routes.mjs` hit and fixed before.
Extracted that fix into a new shared `server/date-only.mjs` (`dateOnly()`) instead of copy-pasting
a second time, applied in both `researcher-profile/routes.mjs` and `researchers/routes.mjs`.

**Frontend**: `AuthService`'s `Researcher` interface swapped `username` for
`email`/`firstName`/`lastName`; login form now takes an email. New `/accept-invite/:token`
route (`AcceptInviteComponent`, outside the authenticated shell — same precedent as
`rei40-andrejkatin`'s `LinkAccessComponent`) resolves the token and sets a new password before
ever reaching `/login`. New `/profile` route (`ProfileComponent`): edit own info (never
`isSuperAdmin`/`researchIds`/`Email` — those stay admin-only), change password, avatar upload, and
a "Moja istraživanja" list with a confirm-guarded "Napusti istraživanje" per row. `GlobalHeaderComponent`
gained a small circular avatar button (initials fallback via an `<img>` `(error)` handler, not a
separate `hasAvatar` round-trip) in its previously-empty `.header-controls` slot, opening a
dropdown to `/profile` or logout — a new tiny `AvatarRefreshService` lets `ProfileComponent` tell
the header's avatar `<img>` to cache-bust right after a re-upload (they're siblings in the app
shell, not parent/child). `ResearchersManageComponent` reworked into two flows: "Novi istraživač"
(full profile form, sends an invite, no password field) and "Postojeći istraživač" (pick from a
dropdown, just expand `researchIds`, no new invite) via a `.segmented-control` switch. New static
`src/app/data/countries.ts` (~190 entries) feeds the existing `app-select` component for the
Country field — no prior country-dropdown precedent anywhere in this app family.

**Verified live end-to-end** (temp researcher via a Gmail `+`-alias of the user's own real
address, deleted after each round): create → real invite email sent → token resolved → password
accepted → `ALREADY_USED` on a second resolve → login with new email+password → `GET/PUT /me` →
change password (old password correctly rejected after the change, new one accepted) →
last-research leave guard correctly 400s → `DateOfBirth` round-trip fix confirmed
(`1996-01-01` exactly, not shifted). `ng build --configuration development` and `npx tsc --noEmit`
both clean throughout; `node --check` clean on every touched `.mjs`.

### Quick polish + existing-account backfill, before Notifications (2026-08-20)

Three small fixes requested alongside starting the Notification phase:
- `ResearchersManageComponent`'s New/Existing mode switch (`.segmented-control`) sat flush against
  the form card below it — added `margin-bottom: 24px` scoped to that page.
- `ProfileComponent`'s avatar section had no explicit instructions — the upload button's own text
  now reads "Otpremi sliku sa računara"/"Upload picture from your computer" (was just "Otpremi
  sliku"/"Upload picture"), plus a new hint line above it ("Dodajte profilnu sliku koja će se
  prikazivati pored Vašeg imena...") and a format/size hint below ("PNG, JPG, WEBP ili GIF, do
  3MB.").
- The 3 pre-existing `Researcher` rows from before the profile-system migration
  (`andrej`/`testresearcher`/`vladman`) had `NULL` FirstName/LastName (and 2 of the 3 had no
  Email at all) — showed as blank/`NULL` in the Researchers list table. Backfilled directly via
  SQL per the user's own confirmation of the correct values: `andrej` → Andrej Katin (email
  already set to `katin.andrej96@gmail.com` from the earlier migration); `vladman` → Vladimir
  Mandic, email `beyondai.researchgroup@gmail.com`; `testresearcher` → Test Researcher (name
  explicitly "doesn't matter" per the user), email `katin@uns.ac.rs`. All 3 accounts can now log
  in under the new email+password system with their existing passwords unchanged — only the login
  *field* changed, not any password.

### Notification system — bell icon, toasts, participant/session/reminder triggers (2026-08-20)

Fifth and final part of the same-day follow-up round (see the sections above) — bell icon +
unread badge + dropdown list in `GlobalHeaderComponent`, auto-dismissing toast popups, triggered
by participant-list imports, Experimental Session creation, and a day-before-scheduled-session
reminder.

**Schema** (`Sql/024_notifications.sql`, applied live): `Notification` (`ResearcherId` FK,
`ResearchId` FK nullable, `Type`, `Message` — pre-rendered display text in the recipient's own
`Researcher.Language` at insert time, not an i18n key + params, since there's no client-side
notification-body renderer, `IsRead`, `CreatedAt`), two indexes (list-by-researcher,
dedup-lookup-by-research+type+day).

**Backend**: new `server/notifications/create.mjs`'s `notifyResearchMembers(sql, {researchId,
type, actorResearcherId, buildMessage})` — resolves live `ResearcherResearch` membership **plus**
every superadmin (a fresh `UNION`-shaped query each call, not the JWT's cached `researchIds`,
since this must reach every *current* member — not just the acting researcher's own stale-by-
design view), excludes the actor, inserts one row per recipient with `buildMessage(lang)` called
per-recipient so sr/en researchers each get their own language. Wired into
`participants/routes.mjs`'s `POST /import` and `experimental-sessions/routes.mjs`'s `POST /`,
both fire-and-forget **after** the response is sent, each in its own try/catch — exact same
pattern already established for Google Calendar sync in this codebase. New
`server/notifications/routes.mjs` (`GET /`, `GET /unread-count`, `POST /:id/read`,
`POST /read-all`, all scoped to `req.researcher.id`). New `server/notifications/reminderJob.mjs`
— an in-process `setInterval` (60min, plus once immediately at boot so a fresh deploy doesn't
wait a full interval) since no scheduled-job/cron infrastructure exists anywhere in this app and
none is being introduced (confirmed choice); queries every research with a `ParticipantSession`
scheduled (`ExperimentalSessionId` set + `ScheduledTime` set) for tomorrow, deduped to at most one
`SESSION_REMINDER` notification per `(research, day)` regardless of how many times the interval
ticks that day, checked via `WHERE "ResearchId"=... AND "Type"='SESSION_REMINDER' AND
"CreatedAt"::date = CURRENT_DATE`.

**Frontend**: new `NotificationsService` (polls `GET /unread-count`+`GET /` every 30s while
logged in, started/stopped via an `effect()` on `auth.researcher()` inside
`GlobalHeaderComponent` — same conditional-polling discipline as `r-analysis.component.ts`'s
existing run-status poll, just continuous instead of scoped to one active run) and a new
`ToastService` (a real dismissible queue, generalizing the `r-analysis` `copied`-flag idiom that
was this app's only prior toast-adjacent precedent) + `<app-toast-container>` mounted once in
`app.component.html`. `GlobalHeaderComponent`'s previously-theme-only `.header-controls` slot
gained a 🔔 button (unread-count badge, opens a dropdown list, mark-one/mark-all-read) right next
to the profile avatar built earlier the same day. New notifications observed on a poll (not
already known from the previous poll) also fire a toast — first load only primes the "known ids"
set silently, so logging in doesn't toast every historical unread item at once.

**Verified live end-to-end** (temp `ResearcherResearch` membership + a real 2-researcher
scenario, cleaned up after): creating an Experimental Session as researcher A correctly produced
exactly one notification for researcher B (a fellow member) and **zero** for A themselves;
importing a participant list, same actor-exclusion check; `mark read`/unread-count round-tripped
correctly; the reminder job's dedup was proven with a real seeded tomorrow-dated session — first
`runSessionReminderCheck()` call produced exactly 2 rows (one per research-1 member), a second
immediate call produced zero additional rows. (Caught and fixed a red herring in the verification
script itself, not the app: computing "tomorrow" via `Date.toISOString()` in Node hit the exact
documented local-timezone `DATE`-parsing shift this project has hit before — fixed by pulling the
date as `::text` directly from Postgres instead, same lesson `date-only.mjs` already encodes for
application code.) `ng build --configuration development` and `npx tsc --noEmit` both clean.

**All 5 parts of the 2026-08-20 admin-dashboard follow-up round are now done.**

### Modular research platform — Phase 0: `SessionFlowMode` safeguard (2026-09-04, in progress)

New multi-phase project (separate from platform-ification A–D and Task Configuration above):
evolving `admin-dashboard-andrejkatin` + this app + `Nasa-TLX-FullImplementation-AndrejKatin` into
a genuinely modular platform other researchers could assemble their own studies on — instrument
registry, flexible/reorderable session flow, a study-builder wizard, standardized export,
researcher roles, multi-tenant isolation, external API. Full 8-phase roadmap in the plan file from
the planning session that scoped this (`create-a-claude-md-file-cozy-hinton.md` as of
2026-09-04) — a fresh plan file may exist by the time you read this if a later phase went through
its own planning pass.

**Key finding that shaped the whole roadmap**: `admin-dashboard-andrejkatin` is already
research-agnostic (`Research.TaskType`/`UsesPsychTests`/`UsesTlx`/`Rei40Variant` are already
per-research config) — the hardcoding lives entirely in the participant-facing apps: this app's
`StudyService.cs` (`SessionNamesById = {1:"Intro",2:"AI",3:"Report"}`, the fixed 3-row `Sessions`
table) and NASA-TLX's session-id-1/2/3 mapping in `AutoStartComponent`. So the generalization work
is really "admin-dashboard becomes system-of-record for a research's step order, participant apps
learn to ask it instead of hardcoding the answer" — gated the whole way by a per-research safeguard
so the user's own real study never depends on any of the new, unproven general-platform code paths.

**Phase 0 — done and live-verified (2026-09-04)**: `Research.SessionFlowMode` column
(`admin-dashboard-andrejkatin`'s Neon DB — `VARCHAR(20) NOT NULL DEFAULT 'DEDICATED'`, CHECK
`IN ('DEDICATED','GENERAL')`), applied live via a temp Node script (this app has no committed
`Sql/` migrations checked into this checkout — they're applied directly against Neon, deleted
after). Every existing research (including id 1, the real study) defaults to and stays
`DEDICATED`, untouched by the migration. `study-config`'s `GET` now also returns
`sessionFlowMode` (read-only — deliberately excluded from that route's `PUT`, so nothing on that
page can ever change it; only a future Study Builder wizard, Phase 4, will ever create a
`GENERAL` research).

`StudyService.GetLoginStateAsync` (`backend/CodeReviewAI.Api/Services/StudyService.cs`) now joins
`Research.SessionFlowMode` for the participant's `ResearchId` alongside the existing
`Language`/`ConsentGivenAt` lookup. `DEDICATED` (or a legacy row with no research at all) falls
through to the exact code path that existed before this change, byte for byte — the fixed
`SessionNamesById`, the fixed `Sessions` table join, `COALESCE(SequenceOrder, SessionId)`
ordering. A non-`DEDICATED` value throws `NotSupportedException` rather than silently falling
through to logic that would be wrong for a real `GENERAL` research — deliberate fail-loud, since
no research is `GENERAL` today and this branch has no live callers until Phase 3 builds the actual
resolution logic.

Verified live: `dotnet build` clean, `dotnet test` 39/39 green (zero regression); migration applied
and confirmed research id 1 reads back `SessionFlowMode: 'DEDICATED'`; `GET
/api/admin/study-config/1` (admin-dashboard, restarted to pick up the change) confirmed returns
`sessionFlowMode: "DEDICATED"` alongside the existing fields; a real `POST /api/study/login` for
test participant `001` against the restarted backend returned the exact same response as before
this change (`{"allFinished":false,"sessionId":1,"sessionName":"Intro","language":"sr"}`),
confirming the `DEDICATED` branch is truly a no-op.

**Phase 1 — done and live-verified (2026-09-04): Instrument Registry.** New `Instrument` catalog
table (`admin-dashboard-andrejkatin`'s Neon DB — 8 seeded rows: `NASA_TLX`, `REI40`, `BIGFIVE`,
`EEG`, `PR_REVIEW`, `GOOGLE_FORMS`, `GENERIC`, `R_ANALYSIS`) + `ResearchInstrument` join table
(`ResearchId`/`InstrumentId`, unique pair). Purely additive cataloging — the legacy
`UsesTlx`/`UsesPsychTests`/`TaskType` columns on `Research` are **not** dropped, and a one-time
backfill populated `ResearchInstrument` rows from those legacy booleans for every existing
research so the registry agrees with them from day one (confirmed by direct comparison: research
1 → `NASA_TLX`/`REI40`/`BIGFIVE`/`EEG`/`GOOGLE_FORMS`; research 10 → `GOOGLE_FORMS` only — exactly
matching their legacy toggle values).

New `server/instruments/routes.mjs` (`requireAuth`-only, scope-guarded — same pattern as
`task-config`/`study-config`): `GET /` (full catalog), `GET /:researchId` (a research's enabled
instrument ids), `PUT /:researchId` (replace the whole set — same delete-then-reinsert pattern as
`consent-sections/routes.mjs`, validates every id exists in the catalog before writing anything so
a bad id 400s clean instead of a raw FK-violation 500). `study-config`'s own PUT is untouched —
this is a separate, independent write path.

New `/instruments` admin page (`InstrumentsComponent`, own nav entry "Instrumenti"/"Instruments",
scoped to the sidebar's selected research via the same `toObservable(scope.selectedResearchId)`
reactive-load pattern every other scoped page uses) — a `.chip-checkbox-list` picker (the
2026-08-20 precedent), optimistic toggle-per-chip with rollback on failure, matching
`task-config.component.ts`'s optimistic-save style.

Verified live: catalog GET returns all 8 seeded instruments; research 1's GET matches the
backfill exactly; a temp research's PUT round-trips correctly (empty → `[NASA_TLX, REI40]` →
confirmed via re-GET), an invalid instrument id correctly 400s, temp research deleted after.
`npx tsc --noEmit` and `ng build --configuration development` both clean; the running dev server's
own hot-reload log confirmed both the new `instruments-component` chunk and the updated
`dashboard-shell-component` (new nav entry) compiled with zero errors.

**Phase 2 — done and live-verified (2026-09-04): flexible, reorderable session flow.** New
`ResearchSessionStep` table (`Id`, `ResearchId`, `SortOrder`, `InstrumentId` — nullable FK into
Phase 1's registry, for a bare step with no instrument, e.g. Intro — `Label`, `IsRequired`).
Created empty for every research; only ever read once Phase 3 wires `GENERAL`-mode participant
login to it, so this table has zero live callers today and zero effect on any active study —
confirmed live (research id 1 has 0 rows in it after this phase).

New `server/session-flow/routes.mjs` (`requireAuth`-only, scope-guarded): `GET /:researchId`,
`PUT /:researchId` — same delete-then-reinsert-whole-array pattern as `consent-sections`/
`instruments` (`SortOrder` = array index), validates every referenced instrument id exists in the
Phase 1 catalog before writing.

New `/session-flow` admin page (`SessionFlowComponent`, own nav entry "Tok sesija"/"Session flow")
— follows `consent-form.component`'s drag-reorder pattern verbatim (`DragDropModule`,
`cdkDropList`/`cdkDrag`/`cdkDragHandle`, same drag-handle SVG, `cdk-drag-preview`/
`cdk-drag-placeholder` states), one card per step with a label input, an `app-select` instrument
picker (sourced from Phase 1's catalog, plus a "— no instrument —" option), and a required-step
`.toggle-switch`.

Verified live via a temp research (deleted after): started empty; PUT with a custom 2-step flow
(bare "Intro" step, then a `NASA_TLX`-linked step) round-tripped correctly with resolved
`instrumentCode`/`instrumentLabel`; a reorder PUT correctly persisted the new `SortOrder`
(confirmed via re-GET showing the swapped order); an invalid `instrumentId` correctly 400s with
nothing written. `npx tsc --noEmit` and `ng build --configuration development` both clean.

**Phase 3 — done and live-verified (2026-09-04), with one sub-piece explicitly deferred:
cross-app next-step resolution — the piece that actually activates `GENERAL` mode.**

New `ParticipantSessionStep` table (admin-dashboard's Neon DB — `ParticipantId`,
`ResearchSessionStepId` FK, `IsFinished`, `FinishedAt`, unique pair) — mirrors
`ParticipantSession`'s own shape (`IsFinished` flag) but points at Phase 2's flexible
`ResearchSessionStep` instead of the fixed `Sessions` table. Deliberately a uniform "done" signal
regardless of which instrument a step wraps (or none), rather than introspecting each
instrument's own bespoke results table (`TlxResult`/`Rei40Result`/`BigFiveResult`/...), which
would need one-off logic per instrument type and wouldn't cover a bare step at all.

New public (no `requireAuth` — same precedent as `researcher-invite`/`consent-andrejkatin`'s
participant-facing routes, since the caller is a participant-facing app, not a logged-in
researcher) `server/next-step/routes.mjs`, mounted at `/api/next-step`: `GET /:participantId`
(resolves `Research.SessionFlowMode` for that participant; `DEDICATED` → `404 NOT_APPLICABLE`,
`GENERAL` → walks `ResearchSessionStep` in `SortOrder`, returns the first step with no
`IsFinished=TRUE` `ParticipantSessionStep` row, or `{allFinished:true, step:null}`) and
`POST /:participantId/:stepId/finish` (the generic completion write-back, upserts
`ParticipantSessionStep`).

**`code-review-ai`'s `StudyService.GetLoginStateAsync`** now actually implements the `GENERAL`
branch (previously a hard-fail stub from Phase 0) via a new `GetGeneralLoginStateAsync` — calls
the admin-dashboard endpoint above (new named `HttpClient("admin-dashboard")` registration in
`Program.cs`, base URL from new `AdminDashboard:BaseUrl` config key, `http://localhost:4312` by
default) instead of the hardcoded `Sessions` JOIN the `DEDICATED` branch still uses untouched.
**Scope boundary, deliberate**: this app can only itself drive a bare step (no instrument — an
Intro-style step) or a `PR_REVIEW`-instrument step, since those are the only two shapes its own
`StartReview`/chat/decision flow knows how to run — resolving any other instrument
(`NASA_TLX`/`REI40`/etc.) throws `NotSupportedException` with a clear message rather than
mis-running an instrument it can't actually handle; `GlobalExceptionMiddleware` sanitizes this to
a generic 500 for the client exactly like every other unhandled exception in this app, full detail
still in the server log.

**Deliberately not built in this phase — the actual cross-app redirect**: when the resolved step's
instrument isn't one this app can run, a participant should be sent to whichever app *does* handle
it (NASA-TLX for `NASA_TLX`, etc.) instead of hitting this 500. That needs either the Instrument
catalog's unused `ParticipantAppUrl` field populated with real per-environment URLs, a new field on
`StudyLoginState`/the `/api/study/login` response signaling "redirect externally", frontend
handling of that signal, and — separately — NASA-TLX's own `AutoStartComponent` generalized the
same way (asking the same next-step resolver instead of its hardcoded sessionId-1/2/3 mapping) plus
a completion write-back call to `/api/next-step/:participantId/:stepId/finish` from every
participant-facing app once it finishes its part of a step. None of that is built yet — flagged
explicitly rather than silently left implicit, since it's real remaining work before a `GENERAL`
research spanning more than one app is actually usable end to end.

Verified live: **research 1 (the real study) reconfirmed completely unaffected** —
`POST /api/study/login` for participant `001` returns the exact same response before and after
every change in this phase. A temp `GENERAL` research + participant: first login correctly
resolved a bare step (`sessionId` = the `ResearchSessionStep`'s own id, `sessionName` = its label);
marking that step finished via the admin-dashboard endpoint then logging in again correctly
advanced to the next step; since that next step was `NASA_TLX`-instrument, login correctly 500'd
with the exact expected `NotSupportedException` message captured in the server log (confirmed via
direct log inspection), proving both the resolver and the scope boundary work as designed.
`dotnet build`/`dotnet test` (39/39) both clean.

**Phase 4 — done and live-verified (2026-09-04): Study Builder wizard.**

New superadmin-only `/study-builder` page (`StudyBuilderComponent`, own nav entry "Kreator
studije"/"Study builder", right above "Istraživanja"/"Researches") — a 5-step guided flow:
basics → Consent Form → instrument picker → session flow → done. Deliberately reuses the
already-working per-research pages **verbatim** as wizard steps
(`ConsentFormComponent`/`InstrumentsComponent`/`SessionFlowComponent`, Phases 2-3's own pages) —
they already reactively load off `ScopeService.selectedResearchId`, so once step 1 creates the
research and calls `scope.select(newId)` (the same auto-select convenience the 2026-08-20
creation-time-fields work added to `ResearchesManageComponent`), every later step "just works"
with zero duplicated logic. Only step 1 (a subset of `ResearchesManageComponent`'s own create
form) and step 5 (a plain confirmation) are new markup. Both `InstrumentsComponent` and
`SessionFlowComponent` gained a small `hideHeader` input (default `false`) so their own
`.page-header` doesn't duplicate the wizard's own step heading when embedded — standalone use via
their own nav routes is unaffected.

**The created research always gets `SessionFlowMode: 'GENERAL'` explicitly** — `POST
/api/admin/researches` (`server/researches/routes.mjs`) gained an optional `sessionFlowMode`
field, restricted server-side to accept *only* the literal `'GENERAL'` when present (any other
value 400s) — the wizard is the one and only caller that ever sends it; every other creation path
(the plain `ResearchesManageComponent` form) omits it and gets the column's own `DEDICATED`
default untouched. This keeps Phase 0's safeguard structural rather than a mere default: there is
no UI path anywhere that lets a client request `DEDICATED` explicitly.

Verified live: a bogus `sessionFlowMode` value correctly 400s; the wizard's exact call shape
(`sessionFlowMode: 'GENERAL'` alongside the existing creation-time instrument fields) correctly
creates a research with `sessionFlowMode: 'GENERAL'` in the response; a plain creation with the
field omitted still correctly defaults to `DEDICATED`, confirming the two paths stay independent.
`npx tsc --noEmit` and `ng build --configuration development` both clean; the dev server's
hot-reload log confirmed the new `study-builder-component` chunk and the updated
`instruments`/`session-flow`/`consent-form`/`dashboard-shell` chunks all compiled with zero
errors. Visual/interactive confirmation of the wizard flow in an actual browser is the user's own
to do — this session's verification stayed at the build + API level, per this project's usual
split between what Claude verifies directly and what needs a human's eyes.

**Not started**: the cross-app redirect continuation of Phase 3 (see above).

### Modular research platform — Phase 5: standardized export (2026-09-04)

New `server/results-export/routes.mjs`, mounted at its **own** base path
(`/api/admin/results-export`), deliberately separate from `results/routes.mjs`'s existing
query-param-scoped `/tlx/export`/`/rei40/export`/`/bigfive/export` routes rather than added into
that same router — this project has hit the "a route registered after a path-segment-colliding
parameterized route silently steals its matches" bug class twice before
(`experimental-sessions/routes.mjs`, `task-config/routes.mjs`'s explicit ordering comments); a
fully separate router sidesteps that risk entirely. **The existing bespoke routes are left
completely untouched** — this phase is purely additive, zero regression risk to the
currently-relied-upon export links on the Results pages.

One common shape: `GET /api/admin/results-export/:researchId/:instrumentCode/export` (`NASA_TLX`/
`REI40`/`BIGFIVE`/`R_ANALYSIS`), same `requireAuth` + `resolveResearchScope` pattern as every
other results route. `NASA_TLX`/`REI40`/`BIGFIVE` **deliberately duplicate** (not share a function
with) the old routes' row-fetching queries, rather than refactoring both to call one shared
helper — a shared helper would mean any future edit to this new endpoint could silently change the
old routes' behavior too, exactly the risk this phase exists to avoid; byte-identical output is
verified directly instead of guaranteed by shared code. `R_ANALYSIS` has no per-participant
tabular rows, so its "export" is the most recent successful run's `ResultsText` as a `.txt`
download (same content the R Analysis page's own download button already offers) rather than a
forced CSV shape — an honest shape difference under one endpoint/auth pattern, not a fake
uniformity. New `AdminApiService.buildResultsExportUrl()` frontend helper added for future use
(e.g. a unified export picker) but **not wired into any existing download button** — those keep
using their own bespoke calls, untouched.

Verified live against real research 1 data (read-only, no writes, nothing to clean up): the new
endpoint's `NASA_TLX`/`REI40`/`BIGFIVE` CSV output is **byte-for-byte identical** (MD5-confirmed)
to the existing bespoke `/tlx/export`/`/rei40/export`/`/bigfive/export` routes' output;
`R_ANALYSIS` correctly 404s `NO_SUCCESSFUL_RUN` (research 1 has no uploaded script, matching a
prior phase's own verification notes); an invalid `instrumentCode` correctly 400s.
`npx tsc --noEmit` and `ng build --configuration development` both clean.

### Modular research platform — Phase 6: researcher role granularity (2026-09-04)

New `ResearcherResearch.Role` column (`VARCHAR(20) NOT NULL DEFAULT 'OWNER'`, CHECK
`IN ('OWNER','COLLABORATOR','VIEWER')`) — sits on top of the existing many-to-many (Phase B of
platform-ification) without changing what `resolveResearchScope`/`scope.mjs` does (membership —
"can this researcher see this research at all" — stays exactly as it was); this phase answers the
separate question "what are they allowed to *do* there". **Every existing assignment defaulted to
`OWNER`** when the column was added (Postgres backfills `ADD COLUMN...DEFAULT` for existing rows)
— confirmed live, so this phase changed **zero** existing researcher's access.

New `server/roles.mjs`'s `hasMinRole(researcher, researchId, allowedRoles)` — superadmin always
passes (mirrors `resolveResearchScope`'s own bypass), otherwise checks the JWT-embedded
`researchRoles` map (`{researchId: role}`, resolved once at login exactly like `researchIds`/
`isSuperAdmin` already are — same login-time staleness trade-off). `auth/routes.mjs`'s login query
now also selects `Role`; `jwt.mjs`/`middleware.mjs` thread `researchRoles` through the
token/`req.researcher` (the latter needed an explicit addition — it whitelists fields off the
verified payload rather than spreading it, so a new claim doesn't silently reach routes without
being added here).

**Reference enforcement — one route, by design, not project-wide**: `DELETE
/api/admin/experimental-sessions/:id` (the plan's own named example — a genuinely destructive
action) now calls `hasMinRole(req.researcher, session.ResearchId, ['OWNER','COLLABORATOR'])`
before deleting, 403ing `INSUFFICIENT_ROLE` for a `VIEWER`. Extending the same one-line check to
other destructive routes project-wide is flagged as future work, not done in this pass.

`server/researchers/routes.mjs`'s `POST`/`PUT` gained an optional `researchRoles` map alongside
`researchIds` — any id not present in it (including every call shape from before this phase
existed) defaults to `OWNER`, so this is fully backward-compatible. `ResearchersManageComponent`
(both "Novi istraživač" and "Postojeći istraživač" flows, plus edit-mode restore) gained a compact
role `app-select` next to each checked research chip, defaulting to `OWNER` the moment a chip is
checked — new `.chip-checkbox-with-role`/`.role-select` styling pairs the two visually inside the
existing wrapping `.chip-checkbox-list`.

Verified live: the real `vladman` assignment (research 10) confirmed still `OWNER` after the
migration, and `GET /api/admin/researchers` confirmed it surfaces `role: "OWNER"` correctly
through the list endpoint. A temp research + temp experimental session + a forged `VIEWER`-role
JWT: read access (`GET` the list) still works; the `DELETE` correctly 403s `INSUFFICIENT_ROLE`
and the session is confirmed still present in the DB afterward (not a silent no-op 200); the same
session with a `COLLABORATOR`-role token correctly deletes it. `npx tsc --noEmit` and
`ng build --configuration development` both clean (`researchers-manage-component` chunk grew
~4KB, matching the added role-picker markup).

### Modular research platform — Phase 7: multi-tenant isolation review (2026-09-04)

A design/audit pass, per the plan — not new code. Documents exactly what's shared across every
research in the one Neon DB today, and what would actually need to change before onboarding a
research group outside BeyondAI. Produces a decision, not a speculative migration.

**Already properly isolated** (per-research FK + `resolveResearchScope` on every route —
confirmed by re-reading, not assumed): `TaskFile`, `EegRecording`, `AnalysisScript`/`AnalysisRun`/
`AnalysisRunPlot`, `ConsentSection`, `Research`'s own config columns (`TaskType`/`UsesTlx`/
`UsesPsychTests`/`SessionFlowMode`/etc.), `Notification` (`ResearchId` nullable but always set for
research-triggered ones), `ExperimentalSession`/`ParticipantSessionStep`, `Instrument`/
`ResearchInstrument`/`ResearchSessionStep` (Phases 1-2), and researcher access itself
(`ResearcherResearch` membership + Phase 6's `Role`). All of this already scales to multiple
independent researches with zero cross-contamination risk — confirmed throughout every phase of
this project via live scope-check tests (a scoped researcher 403s on another research's id).

**The one real gap: `Participant.ParticipantId` is a GLOBAL namespace, not per-research.**
Confirmed directly in the schema (`Sql/001_document_existing_study_schema.sql`):
`"ParticipantId" VARCHAR(50) UNIQUE NOT NULL` — a bare, database-wide unique string, not a
`(ResearchId, ParticipantId)` compound key. Every downstream participant table inherits this
design: `Rei40Result`/`BigFiveResult`'s primary key **is** `ParticipantId` alone
(`Sql/008_rei40_answers_and_variant.sql`), and `TlxResult`/`ChatMessage`/`ReviewDecision`/
`ParticipantSession`/`ParticipantSessionStep` all key off the same bare string. **This means two
different research groups cannot both use the natural, obvious participant-numbering scheme
(`"001"`, `"002"`, ...) without an id collision** — today it works only because every participant
id in the system has, by administrator discipline, been unique across the whole database, not
because anything enforces it. This is the one concrete blocker for a second, independent research
group — not a hypothetical one.

**Everything else is lower-stakes or already fine as designed**:
- No database-level Row-Level-Security backstop exists anywhere in this schema — isolation is
  entirely enforced by every route remembering to call `resolveResearchScope`. In practice this
  has held up consistently (every route audited across 6 phases of this project follows the
  pattern), but it's a single point of failure model, not a DB-enforced guarantee. Worth hardening
  eventually, not urgent — the actual attack surface is "a future contributor forgets the scope
  check on a new route," which code review already catches today.
- The `Instrument` catalog (Phase 1) and the fixed `Sessions` table are deliberately global/shared
  — that's correct by design (a catalog of known instrument *types*, and a legacy fixed lookup
  only `DEDICATED`-mode research reads), not a gap.
- Outbound email (researcher invites, participant magic-links, thank-you emails) all sends from
  one shared Gmail identity (`GMAIL_USER`) regardless of which research triggered it — a branding/
  trust question for an external research group (their participants would see BeyondAI's sender
  address), not a data-isolation question. Worth solving with a per-research reply-to/display-name
  if it ever matters, not a blocking technical gap.

**Recommendation — do NOT build isolation speculatively.** The participant-namespace gap is the
one item that actually blocks a second independent research group, and the correct fix (migrating
every participant-keyed table to a `(ResearchId, ParticipantId)` compound key, across `code-review-
ai`, NASA-TLX, REI-40, Big Five, Consent, and admin-dashboard) is real, cross-repo, and risky
enough that it should be scoped and built once there's an actual second group with their own
participant-numbering scheme — not before, per this project's own established discipline of not
building speculative infrastructure ahead of real need (see the REI-10 "infra-only for now"
precedent from the REI variant work). Everything else audited above is either already fine or a
minor hardening item, not a blocker.

### Modular research platform — Phase 8: external API/webhook (2026-09-04, deliberately deferred)

The plan's own text scopes this as "lowest priority — build once an actual external tool needs
it." Phase 7's audit just above reached the same conclusion independently (don't build isolation
infrastructure speculatively) — building an authenticated webhook + per-research API-key system
for a third-party tool that doesn't exist yet would be exactly the kind of speculative
infrastructure this project has consistently avoided elsewhere (REI-10 "infra-only for now", the
Phase 7 conclusion immediately above). **Deliberately not built.** Revisit when a real external
tool needs to push results in — the Phase 5 export shape's schema is already the natural template
to invert for an import endpoint when that day comes.

**All 8 phases of the modular-platform plan are now resolved** — 0 through 7 built and
live-verified (or, for Phase 7, audited and documented), Phase 8 explicitly and deliberately
deferred pending real need. See [[modular_platform_project]] memory for the full roadmap record.
The user's own real study (research id 1) was reconfirmed unchanged after every phase that could
plausibly have touched the shared DB, per this project's Phase-0-first safety design.

### Overview page: gate stats/charts by which instruments a research actually uses (2026-09-04)

Follow-up after the modular-platform work above — `OverviewComponent` (admin-dashboard's home
page) used to unconditionally fetch NASA-TLX/REI-40/Big Five aggregate results and render an
Intro/AI/Report session-breakdown chart + a not-started/in-progress/completed funnel, for every
research regardless of what it actually uses. Harmless while every research was the one real
study, but a `GENERAL`-mode research (from the Study Builder wizard) has no fixed session
structure at all, so those charts rendered as meaningless all-zero bars labeled "Intro/AI/Report".

**Confirmed decision**: gate on the Study Configuration toggles (`usesTlx`/`usesPsychTests` via
`StudyConfigStoreService` — the same signal that already drives the Results-menu and, critically,
actually determines whether that data can exist), **not** the new Instruments-registry page —
that page is still purely informational (doesn't control real data collection), so gating on it
would risk the home page disagreeing with what data genuinely exists. A `GENERAL`-mode research's
session/completion charts are hidden entirely, no replacement (a flexible-session-flow-based chart
is separate, bigger future work).

`StudyConfigStoreService` gained a `sessionFlowMode` signal (`'DEDICATED'`/`'GENERAL'`, fails open
to `'DEDICATED'` on error, same convention as every other field there), read from
`getStudyConfig()`'s existing `sessionFlowMode` field. **Caught and fixed a real bug while wiring
this up**: `StudyConfig`'s TypeScript interface (`admin-api.service.ts`) never actually declared
`sessionFlowMode`, even though the backend has returned it since this morning's Phase 0 work — the
field was silently untyped/inaccessible from the frontend until now (both `updateStudyConfig`'s
body type and `ConfigurationComponent.submit()`'s `Omit<...>` needed `'sessionFlowMode'` added to
their exclusion list too, since that PUT never sends it).

`OverviewComponent`: the research-switch subscription now `await`s `studyConfigStore.load(id)`
before its own `load()` runs (the store's signals must reflect the *new* research before `load()`
reads them to decide what to fetch — a real race avoided, not just theoretical, since both loads
fire from the same `scope.selectedResearchId` change). `load()` skips the TLX/REI-40/Big Five
`getResults` calls entirely when the corresponding toggle is off (`Promise.resolve(null)` in their
place — `resultsTotal`'s existing `?? 0` fallback already handles a `null` signal correctly, no
change needed there). New `showResultsStat`/`showSessionCharts` computed signals gate the "Results
Total" stat, the "Sessions Done" stat, and the whole chart-grid block in the template.

Verified live (API-contract level — the gating itself is plain Angular signal/computed logic,
confirmed correct via clean `tsc`/build): research 1 reconfirmed `{usesTlx: true, usesPsychTests:
true, sessionFlowMode: 'DEDICATED'}` — zero behavior change for the real study; a temp `DEDICATED`
research with only `usesTlx` on returns exactly that combination (would fetch only TLX, show both
stats/charts); a temp `GENERAL` research returns `sessionFlowMode: 'GENERAL'` (would hide the
Sessions stat and both charts — the exact bug scenario the user reported after trying the wizard).
`npx tsc --noEmit` and `ng build --configuration development` both clean; the running dev server's
hot-reload log confirmed the updated `overview-component` chunk compiled with zero errors.

**Follow-up correction (same day)**: the `DEDICATED`-only gate wasn't enough — the user's actual
research at hand is `DEDICATED` (created via the plain research form, not the wizard) but has
`TaskType: 'GOOGLE_FORMS'` and zero participants imported yet, so `showSessionCharts` stayed
`true` and the Intro/AI/Report chart still rendered, just as an empty all-zero breakdown. Clarified
directly with the user: the actual complaint was the **empty** chart, not the task type as such.
Fix: `showSessionCharts` now also requires `participantsCount() > 0` — a fresh `DEDICATED`
research with nobody imported yet hides the chart exactly like a `GENERAL` research does, and it
reappears the moment participants are actually imported. Verified live: a temp `DEDICATED`/
`GOOGLE_FORMS`/zero-participant research confirmed `0` participants via the real API (gate false);
research 1 reconfirmed `3` participants (gate stays true, zero change for the real study).
`tsc`/`ng build` clean.

### Task-type-aware import template + wired-up results export (2026-09-04)

Two more `admin-dashboard-andrejkatin` follow-ups surfaced while the user reviewed a real
Google-Forms-task-type research's Task Configuration/import flow.

**Import template now branches on `TaskType`.** `ExcelImportService.downloadTemplate()` gained a
`taskType` parameter — for `PR_REVIEW` it's byte-for-byte the existing 3-sheet template
(Instructions + Participants + Tasks with the Session/PrNumber dropdowns); for `GOOGLE_FORMS`/
`GENERIC` it now downloads only Instructions (shortened, explains there's no PR-review concept
for this research) + Participants — no Tasks sheet, no `_PrNumbers` hidden sheet, since there's
no PR to assign. `parseFile()` needed **no change** — it already treated a missing "Tasks" sheet
as zero tasks, not an error (only errors when *both* sheets are absent), and
`server/participants/routes.mjs`'s `POST /import` already coerced a missing/empty `tasks` array
to `[]` (`Array.isArray(tasks) ? tasks : []`) — so the whole fix was purely template-generation +
UI, zero backend changes. `ParticipantImportComponent` now fetches the selected research's
`TaskType` reactively (`getTaskConfig`, same `toObservable(scope.selectedResearchId)` pattern
`TaskConfigComponent` itself uses) and hides the Tasks-related summary card/result line when it
isn't `PR_REVIEW`.

**Wired up the previously-dead Phase-5 results-export endpoint.** `buildResultsExportUrl()` and
`GET /api/admin/results-export/:researchId/:instrumentCode/export` existed since the
modular-platform project's Phase 5 but confirmed via grep to have zero UI callers. New
`AdminApiService.exportResultsFile()` (same authenticated fetch+blob+synthetic-`<a>` mechanics as
`exportCsv()`/`downloadTaskFile()`/`downloadEeg()` — a plain `<a href>` can't carry the Bearer
token `requireAuth` needs; filename read from the response's `Content-Disposition` header).
Wired into a new button on `ResultsRAnalysisComponent` only — NASA-TLX/REI-40/Big Five keep their
existing bespoke `EXPORT_CSV` buttons untouched (Phase 5 already verified those produce
byte-identical output, no reason to add a second button that does the same thing). R Analysis had
no per-instrument export via this route before; the new button downloads the **most recent
successful run's** results (distinct from the existing per-run "Preuzmi rezultate" button, which
downloads whichever run is currently selected/already loaded client-side) — shown only when at
least one run has ever succeeded.

Verified live via a temp `GOOGLE_FORMS` research (deleted after, against the local dev DB — not
production): a Participants-only import (empty `tasks: []`) against it correctly imports the
participant with **zero** `ParticipantSession` rows created (confirmed via direct DB count); the
new results-export route correctly 404s `NO_SUCCESSFUL_RUN` for a research with no analysis run.
`tsc --noEmit`/`ng build --configuration development` both clean.

### Platform improvements round 2 — 5 items (2026-09-04, in progress)

New multi-item project (separate from platform-ification A-D, Task Configuration, and the
modular-platform 0-8 projects above): 5 of 8 further platform directions the user picked from a
brainstorm. Execution order (smallest/lowest-risk first, since items 1 and 3 touch a shared
production Neon DB): **5 → 4 → 2 → 1 → 3**. Full design in the plan file from the planning session
that scoped this (`create-a-claude-md-file-cozy-hinton.md` as of 2026-09-04).

**Item 5 — done and live-verified (2026-09-04): per-research email sender display name.**
`server/email/mailer.mjs` (both `admin-dashboard-andrejkatin` and `consent-andrejkatin`, kept in
sync per this project's established duplication convention) — `sendMail({to, subject, html,
fromName})` gained an optional `fromName`, defaulting to the original hardcoded `"BeyondAI
Research Group"` literal so every pre-existing caller is unaffected. New nullable
`Research.EmailSenderName` (`VARCHAR(150)`, applied live) — fallback chain `EmailSenderName` →
`StudyDisplayName` → `Name` → the hardcoded default, same discipline `StudyDisplayName` itself
already uses. `study-config/routes.mjs`'s GET/PUT extended (now 9 columns);
`ConfigurationComponent`'s "Psihološki testovi" subsection gained an optional text field below
`studyDisplayName`. Threaded through the 3 **per-research participant-facing** email builders —
`regenerateLinksEmail.mjs` (admin-dashboard), `consentEmail.mjs`/`thankYouEmail.mjs`
(consent-andrejkatin) — each of which also renders the brand name into the email's HTML header
block (not just the `from` header), escaped via each file's own local `escapeHtml()` (matching
`thankYouEmail.mjs`'s pre-existing pattern for `studyDisplayName`) since it's researcher-supplied
free text. `mailer.mjs` itself also strips quotes/CR/LF before interpolating into the quoted
`from` header — defense against header injection via a researcher-typed name, not just cosmetic.
`researcherInviteEmail.mjs` (not research-scoped — a researcher can belong to many researches) is
deliberately left on the hardcoded default, untouched.

Verified live: a template-only check confirmed a name containing `<script>` renders HTML-escaped
and the override correctly replaces the header text while an omitted override still falls back to
the old hardcoded literal; a temp research's `study-config` GET/PUT round-tripped
`emailSenderName` correctly; a real consent-submit send (temp research with `UsesPsychTests =
FALSE`, so exactly one real Gmail send — the thank-you email) was sent successfully with the
overridden sender name threaded all the way through. `tsc --noEmit`/`ng build --configuration
development` (admin-dashboard) clean; `node --check` clean on every touched `.mjs` in both apps.

**Item 4 — done and live-verified (2026-09-04): GENERAL-mode session-flow chart on Overview.**
New `GET /api/admin/session-flow/:researchId/progress` (`session-flow/routes.mjs`, authenticated
+ scope-guarded — unlike `next-step/routes.mjs`'s public participant-facing reads, this is
consumed by the researcher-facing Overview page) — per-step finished/total counts (out of the
research's participant count) plus a not-started/in-progress/completed funnel, computed off
`ParticipantSessionStep` instead of the fixed `ParticipantSession` shape the DEDICATED-mode chart
uses. `OverviewComponent`'s old "hide entirely for GENERAL" gate is replaced by a real branch:
`showDedicatedCharts`/`showGeneralCharts` (both still requiring `participantsCount() > 0` and, for
GENERAL, at least one configured step — an empty chart stays exactly as wrong as it was for the
DEDICATED case fixed earlier the same day), with a single template-facing `activeSessionChart*`/
`activeCompletionChartDatasets` pair resolving to whichever mode is live so the HTML renders one
`chart-grid` block instead of duplicating the whole card markup. "Sessions Done" stat's
`sessionsDone`/`sessionsTotal` also branch the same way (GENERAL sums each step's finished count;
`participantsCount × stepCount` is the GENERAL equivalent of the DEDICATED "×3").

Verified live: a fresh `GENERAL` research with zero steps correctly reports zero steps (chart
stays hidden); after creating a 3-step flow and seeding 3 temp participants at 0/3, 1/3, and 3/3
step completion, the progress endpoint's per-step finished counts and the not-started/in-progress/
completed funnel matched hand-computed expectations exactly (2/1/1 per step, 1/1/1 funnel); both
existing `DEDICATED` researches on the dev DB reconfirmed unchanged (`SessionFlowMode` untouched).
`tsc --noEmit`/`ng build --configuration development` clean; `node --check` clean.

**Item 2 — done and live-verified (2026-09-04): Instrument Registry kept in sync (not yet
authoritative).** New `server/instruments/sync.mjs` — `syncStudyConfigInstruments()` (NASA_TLX/
REI40/BIGFIVE/EEG, owned by `study-config`'s toggles) and `syncTaskTypeInstrument()` (PR_REVIEW/
GOOGLE_FORMS/GENERIC, owned by `task-config`'s `TaskType`), each surgically adding/removing only
the `ResearchInstrument` rows for the codes it owns — any other row (a manually-added `R_ANALYSIS`
pick on the `/instruments` page, or a future instrument type) is left completely untouched.
Wired into `study-config/routes.mjs`'s PUT, `task-config/routes.mjs`'s PUT, and
`researches/routes.mjs`'s POST (creation-time) — the three places that write these legacy columns
now can never let the registry drift again. `instruments/routes.mjs`'s own PUT (the manual chip
picker) is untouched — deliberately still the one place a researcher can add something the legacy
columns don't model. One-time backfill (temp script, deleted after) brought both pre-existing
researches' `ResearchInstrument` sets to exactly match their legacy flags — confirmed via a
direct comparison, not assumed.

**Deliberately not done this round**: no route was switched to *read* from the registry instead
of the legacy columns — real behavior (Results-menu gating, Overview gating, consent-andrejkatin's
token issuance, EEG upload validation) keeps reading the legacy columns unchanged. This is a
scoped, lower-risk step (a trustworthy mirror) that sets up a safe future promotion to
authoritative, not the promotion itself.

Verified live: the backfill script's own comparison confirmed an exact match for both existing
researches; a temp research's manually-added `R_ANALYSIS` instrument survived untouched through
both a `usesTlx=false` save (correctly removed `NASA_TLX`, kept `REI40`/`BIGFIVE`/`R_ANALYSIS`)
and a `taskType` change (correctly swapped `PR_REVIEW`→`GOOGLE_FORMS`, kept `R_ANALYSIS`); a real
`POST /api/admin/researches` call (not a raw SQL insert) confirmed the registry is seeded
correctly at creation time too. `node --check` clean on every touched `.mjs`; both real
researches' `ResearchInstrument` rows reconfirmed to contain only their own data after cleanup.

**Item 1 — done and live-verified (2026-09-04): Participant ID becomes research-scoped;
`Participant.Guid` is the real join key.** The biggest, highest-risk piece of this round — touches
the shared Neon DB's schema and 6 repos' backend code. DB/backend only this round, per the
confirmed decision: every bare-ParticipantId login form (Consent app, NASA-TLX, REI-40/Big Five
dev-login, code-review-ai study login) is visually unchanged; a genuine collision now fails loud
(`409 AMBIGUOUS_PARTICIPANT_ID`) instead of silently resolving whichever row came back first.

**Schema** (temp Node script, deleted after — same discipline as every migration in this project):
`Participant` gains `Guid UUID UNIQUE NOT NULL DEFAULT gen_random_uuid()`; its uniqueness moved
from a bare global `UNIQUE(ParticipantId)` to `UNIQUE(ResearchId, ParticipantId)` — the actual
"participant id is scoped per research" change. All 9 participant-keyed tables
(`ParticipantSession`, `ReviewDecision`, `ChatMessage`, `EegRecording`, `SurveyAccessToken`,
`Rei40Result`, `BigFiveResult`, `TlxResult`, `ParticipantSessionStep`) gained a `ParticipantGuid
UUID NOT NULL` column + FK to `Participant.Guid` (backfilled from the then-still-globally-unique
`ParticipantId`, verified zero-NULL before `SET NOT NULL`), and every constraint that used to key
on `ParticipantId` (PK/unique/FK) now keys on `ParticipantGuid` instead — found via a live
`pg_constraint` sweep, not assumed, same technique as the Replication→Research rename. The old
`ParticipantId` VARCHAR column stays on every table (denormalized, display/filter convenience) —
not dropped.

**The key mechanism: a generic `set_participant_guid` BEFORE INSERT trigger**, installed on all 9
tables — auto-populates `ParticipantGuid` from the row's own `ParticipantId` value, `RAISE
EXCEPTION PARTICIPANT_NOT_FOUND` for zero matches, `RAISE EXCEPTION AMBIGUOUS_PARTICIPANT_ID` for
2+. This means almost every existing `INSERT ... (ParticipantId, ...)` call site across every repo
kept working completely unchanged — the trigger fires before Postgres even checks `ON CONFLICT`,
so an `INSERT ... ON CONFLICT (ParticipantGuid, ...)` correctly finds/creates the right row without
the application ever computing a Guid itself, and fails loud with a clear Postgres exception if the
bare `ParticipantId` alone can't be resolved unambiguously.

**What actually needed application-code changes** (systematically swept for, not just the two
things named in the plan):
- Every `ON CONFLICT (ParticipantId, ...)` clause across the whole platform had to move to
  `(ParticipantGuid, ...)` to match the moved constraint — found via grep in every repo:
  `SurveyAccessToken` (admin-dashboard's regenerate-links, consent-andrejkatin's submit),
  `ParticipantSession` (admin-dashboard's Excel import), `ParticipantSessionStep`
  (admin-dashboard's next-step finish), `EegRecording` (admin-dashboard's upload), `BigFiveResult`
  (bigfive-andrejkatin — this one would have 500'd on every real submission if missed), `TlxResult`
  (NASA-TLX's `api/db/result.ts` **and** its local-dev `server.ts` mirror), `ReviewDecision`
  (code-review-ai's `StudyService.cs`). REI-40/Big Five's `Rei40Result` insert and code-review-ai's
  `ChatMessage` insert use plain `INSERT` (no `ON CONFLICT`), so the trigger alone covers them with
  zero code change.
- **The Excel-import collision check** (`participants/routes.mjs`) — the one place that literally
  *depended on* global uniqueness — switched from a global existence check to
  `WHERE "ResearchId" = $1 AND "ParticipantId" = $2`; also now resolves and threads each
  participant's `Guid` explicitly through the Tasks-sheet's `ParticipantSession` inserts (rather
  than leaving it to the trigger), since an import already knows exactly which research's
  participant it means and the trigger would otherwise correctly refuse to guess once that id is
  ambiguous elsewhere.
- **`participants/:participantId/regenerate-links`** — was a bare `WHERE ParticipantId = $1 LIMIT
  1`; now uses a new shared `server/participants/resolve.mjs` (`resolveParticipantByBareId`,
  returns the row / `null` / an `AMBIGUOUS_PARTICIPANT` symbol) and passes the resolved `Guid`
  explicitly into the `SurveyAccessToken` inserts.
- **`eeg/routes.mjs`'s `authorizeForParticipant`** — rewritten to return `{researchId,
  participantGuid}` (was just `ResearchId`) and fail loud on ambiguity; every one of its 6 GET/
  POST/DELETE call sites now queries `EegRecording` by `ParticipantGuid` instead of the bare
  `ParticipantId` — `EegRecording` has no `ResearchId` column of its own, so this was the only way
  to keep it correctly scoped once collisions are possible.
- **Latent cross-research JOIN leaks, found and fixed by grep, not part of the original plan
  text**: `results/routes.mjs`, `results-export/routes.mjs`, `study-config/routes.mjs`'s
  `isRei40VariantLocked`, `session-flow/routes.mjs`'s progress endpoint, and
  `participants/routes.mjs`'s own participant list — all joined a result/session table to
  `Participant` via the bare `ParticipantId` string with no `ResearchId` check on the child side.
  Once two researches can share an id, that join pattern could silently attach the WRONG
  research's session/result data to a participant purely because the string matched — confirmed
  live (a two-research collision test showed research B's session data leaking into research A's
  participant list before the fix, correctly separated after). All swapped to join on
  `p."Guid" = child."ParticipantGuid"`.
- **`next-step/routes.mjs`** (public, participant-facing) — `resolveMode()` now detects 2+ matches
  and both its GET and POST/finish handlers return `409 AMBIGUOUS_PARTICIPANT_ID`.
- **`consent-andrejkatin`'s `GET /api/participant/:id` and `POST /api/consent/submit`** — the true
  first-touch public entry point for the whole participant-facing family — both now detect
  ambiguity and fail loud, matching the plan's own emphasis that this is where it matters most.
- **`code-review-ai`'s `StudyService.GetLoginStateAsync`** — the real production login for the
  actual study — gained an `AmbiguousParticipantId` flag on `StudyLoginState`; both `/api/study/
  login` and `/api/study/start-review` return `409 AMBIGUOUS_PARTICIPANT_ID` before any other check.

**Deliberately not hardened this round** (documented, not silently skipped): REI-40/Big Five's own
`GET /api/participant/:id` dev-login paths (distinct from the real magic-link flow, which was
never ambiguous since tokens already fully resolve the participant) and NASA-TLX's
`getTlxConfigForParticipant` helper still do a bare, unscoped lookup — a genuine collision there
would silently apply the wrong research's TLX scoring config (not misattribute stored results,
since `TlxResult` itself is fully protected by the Guid/trigger mechanism) rather than fail loud.
Low severity relative to the flagship entry points fixed above; flagged as a fast-follow rather
than chased indefinitely in this already-large round.

Verified live end-to-end through the REAL apps, not just direct SQL: imported the same
`ParticipantId` into two temp researches via the real Excel-import endpoint (previously would have
been silently skipped/misattributed) — both succeeded, each research's own participants list
correctly showed only its own session data (research A's Intro session, research B's AI session,
no cross-contamination, confirming the JOIN fixes); `consent-andrejkatin`, `code-review-ai`'s
`/api/study/login`, and `regenerate-links` all correctly returned `409 AMBIGUOUS_PARTICIPANT_ID`
for that same colliding id; a normal (non-colliding) real `BigFive` submission via
`bigfive-andrejkatin`'s actual endpoint succeeded with the fixed `ON CONFLICT` target and a
correctly-populated `ParticipantGuid`; the trigger's three cases (normal/not-found/ambiguous) were
each exercised directly and produced exactly the expected outcome. Real data reconfirmed
byte-identical before/after (`Participant`: 3, `ParticipantSession`: 9, `ChatMessage`: 36,
`SurveyAccessToken`: 6, all others unchanged). `dotnet build`+`dotnet test` (39/39),
`tsc --noEmit`/`ng build` (admin-dashboard, NASA-TLX — browser + SSR), `node --check` on every
touched `.mjs`/`.ts` across all 6 repos — all clean.

**Item 3 — done and live-verified (2026-09-04): Custom Instrument Builder, full participant-
facing flow.** A researcher defines their own questionnaire in admin-dashboard; a participant on
a `GENERAL` session-flow step fills it out through code-review-ai's own login screen; results
appear in the same generic viewer NASA-TLX/REI-40/Big Five already use. Built on top of item 1's
Guid scheme from day one — `CustomInstrumentResponse.ParticipantGuid` references
`Participant.Guid` directly, no bare-ParticipantId ambiguity risk anywhere in this feature.

**Schema**: `CustomInstrument` (`ResearchId` FK, `TitleSr`/`TitleEn`, `DescriptionSr`/`En`),
`CustomInstrumentItem` (`SortOrder`, `TextSr`/`En`, `ItemType` CHECK `IN ('LIKERT_5','TEXT',
'NUMBER')`, `ReverseScored`), `CustomInstrumentResponse` (`ParticipantGuid` FK, `Answers JSONB`,
`UNIQUE(CustomInstrumentId, ParticipantGuid)` — one response per participant, same one-shot shape
as `Rei40Result`/`BigFiveResult`). `ResearchSessionStep` gains a nullable `CustomInstrumentId` FK
alongside the existing `InstrumentId` (a step references at most one of {bare, catalog
instrument, custom instrument} — enforced both client-side and server-side in `session-flow/
routes.mjs`'s PUT).

**Admin backend** (`server/custom-instruments/routes.mjs`, same `requireAuth`+
`resolveResearchScope`+delete-then-reinsert pattern as every other feature route): CRUD for
instrument+items, plus `GET /:researchId/:instrumentId/results?mode=raw|aggregate` and a matching
`/export`. Deliberately computes aggregates **in JavaScript** (fetch every response's raw
`Answers` JSONB, compute mean/stddev per item) rather than building dynamic per-item SQL — items
are admin-authored and few, so this sidesteps dynamic-column-list SQL injection risk entirely for
a negligible compute cost. A reverse-scored `LIKERT_5` item's raw 1-5 answer is transformed
(`6 - v`) only at aggregate-read time, never on write — the stored `Answers` stays an honest
record of what was actually picked. `session-flow/routes.mjs`'s GET/PUT extended to read/write
`CustomInstrumentId` (validated to exist for the *same* research); `SessionFlowComponent`'s single
instrument dropdown now offers catalog instruments and custom instruments together via a
composite `catalog:<id>`/`custom:<id>` option-value scheme.

**Admin frontend**: new `/custom-instruments` page (own nav entry) — list + inline builder
(mode-switched by a signal, not a separate route) with CDK drag-reorder for items (same pattern
`consent-form`/`session-flow` already use), a type dropdown per item (Likert-5/Text/Number) with a
reverse-scored toggle shown only for Likert items. New `/custom-instruments/:id/results` page
reuses the **existing** `AggregateSummaryComponent`/`RawTableComponent` directly (not the
`results-instrument.component.html` shell, which is tied to the fixed `getResults()` API shape) —
confirms those two components were already generic enough for a fully dynamic column/dimension
list built from the instrument's own items, no changes needed to either.

**Public participant-facing surface** (extends the existing `next-step` API rather than a
parallel one): `GET /api/next-step/:participantId`'s resolved step now inlines the full item list
when it has a `CustomInstrumentId`, so the participant-facing caller needs no second authenticated
round trip. New public `POST /api/next-step/:participantId/:stepId/submit-custom-instrument` —
validates every item has an answer of the right shape/type, upserts `CustomInstrumentResponse`,
and marks the `ParticipantSessionStep` finished in the same call (one transaction, not two).

**Participant-facing UI lives in `code-review-ai`'s own frontend** — the existing GENERAL-mode
step orchestrator (modular-platform Phase 3), not a new 7th app. `StudyService.
GetGeneralLoginStateAsync` no longer throws for a custom-instrument step — it resolves the title/
item text to the participant's own locked language and returns a new `CustomInstrumentStepInfo` on
`StudyLoginState`; `/api/study/login`'s response carries it as `customInstrument`. New `/api/study/
custom-instrument/submit` endpoint proxies to admin-dashboard's public submit endpoint via the
already-configured `"admin-dashboard"` named `HttpClient` — the browser only ever talks to
code-review-ai's own backend, no new CORS surface. `StudyLoginComponent` (embedded directly in the
existing component, not a separate one — reuses its `.loader-card`/`.field` styling in scope
already, avoiding duplicated styles) renders a radio group (Likert-5), number input, or textarea
per item, and intercepts *before* the DEDICATED-mode Intro/AI/Report `sessionName` routing (a
custom-instrument step's `sessionName` is the step's own label, never "AI"/"Report", and must never
reach `startReview` — that endpoint is PR-review-specific).

Verified live end-to-end through the real apps, no mocking: created a temp `GENERAL` research +
a 3-item custom instrument (2 Likert, one reverse-scored, plus one free-text) via the real admin
API, placed it as a session-flow step, resolved `/api/study/login` for a temp participant through
code-review-ai's actual running backend — the item list arrived correctly and `sessionId` matched
the step's own id; submitted real answers through the same backend (proxying through to
admin-dashboard) — `CustomInstrumentResponse` landed with the correct `ParticipantGuid`,
`ParticipantSessionStep.IsFinished` flipped, and a second login call correctly reported
`allFinished: true`; the aggregate endpoint's computed means matched hand-calculated expectations
exactly, including the reverse-scored item's `6 - v` transform (raw answer 2 → mean 4, matching
the non-reversed item's raw answer 4 → mean 4). `dotnet build`+`dotnet test` (39/39),
`tsc --noEmit`/`ng build` (both `admin-dashboard-andrejkatin` and `code-review-ai` frontends),
`node --check` on every touched `.mjs` — all clean. All temp data confirmed fully cleaned up
afterward; both real researches' data reconfirmed untouched.

**All 5 items of the "platform improvements round 2" project are now done and live-verified.**

### Modular research platform, take two — true modularity, replacing the GENERAL-mode design (2026-09-07)

The user corrected a fundamental mistake in "platform improvements round 2" above: `code-review-ai`
(PR review) and EEG are specific to the user's own study, not generic platform primitives a
`GENERAL`-mode research could compose into a flexible step order. Three real scenarios: (1) the
user runs their own PR-review study, unchanged; (2) someone else runs the user's PR-review
research with minor config tweaks; (3) someone else runs their own unrelated research — pure
participant/instrument management, no code-review-ai, no EEG at all.

**Part A — removed the wrong design.** `SessionFlowMode`/`ResearchSessionStep`/
`ParticipantSessionStep`/`Instrument`/`ResearchInstrument`/`CustomInstrument*` — all code, routes,
nav pages, and DB tables deleted (zero live research ever used GENERAL mode, confirmed safe).
Replaced by simple per-research boolean/enum toggles already established on `Research`
(`TaskType`, `UsesTlx`, `UsesPsychTests`) plus a new `UsesConsentForm`. `StudyService.
GetLoginStateAsync` now checks `Research.TaskType === 'PR_REVIEW'` (400 `NOT_APPLICABLE`
otherwise) instead of `SessionFlowMode` — a participant on a non-PR-review research can never
accidentally start a PR review. Study Builder wizard simplified from 5 steps to 3 (basics+modules
→ Consent Form → done); `ConsentFormComponent` gained a `hideHeader` input for embedding.

**Part B — non-superadmin team management.** A researcher who is `OWNER` (Phase 6 role) of a
research can add any existing researcher (new `GET /api/admin/researchers/directory`, no
sensitive fields) to it via new `GET/PUT/DELETE /api/admin/researches/:id/team/:researcherId` —
only the superadmin still creates brand-new accounts. New "Tim" section on
`ConfigurationComponent`, visible only to an OWNER of the selected research.

**Part C — Consent Form became opt-in.** New `Research.UsesConsentForm` (default `TRUE` — every
existing research, including the real study, keeps requiring consent exactly as before). Nav
entry hides itself when off; `StudyService`'s consent check became `usesConsentForm &&
!consentGiven`.

**Part D — NASA-TLX became a real standalone module**, not just something reachable through
code-review-ai's own handoff. `SurveyAccessToken.SurveyType` CHECK gained `'NASA_TLX'`. New
`'Samostalna sesija'` (standalone) session label for a flat, non-counterbalanced administration —
no `dbSessionId` is set for it, so nothing tries to mark a fixed `ParticipantSession` row
finished. NASA-TLX gained `GET /api/db/link/:token` (standalone Vercel function +
local-dev mirror) and a `LinkAccessComponent`, mirroring REI-40/Big Five's own magic-link pattern
exactly. New shared `consent-andrejkatin/server/tokens/issueSurveyLinks.mjs` mints whichever of
REI40/BIGFIVE/NASA_TLX apply for a research, used by the consent-submit email flow.

**Two real bugs found and fixed while building this** (not part of the original plan, discovered
via code review while implementing the identical pattern elsewhere): (1) REI-40's and Big Five's
own `/api/link/:token` handlers still joined `SurveyAccessToken` to `Participant` via the bare
(no-longer-globally-unique, per-research-scoped since the "platform improvements round 2"
project) `ParticipantId` string instead of `ParticipantGuid` — a genuine cross-research-collision
risk the prior round's own audit missed for this specific spot; fixed both to join on
`ParticipantGuid` (the Token itself already uniquely resolves the participant, so the JOIN should
follow that, not re-derive it from a colliding string). (2) admin-dashboard's `regenerate-links`
minted REI40/BIGFIVE tokens *unconditionally*, ignoring `UsesPsychTests` entirely — now correctly
gated per-module (REI40+BIGFIVE by `UsesPsychTests`, NASA_TLX by `UsesTlx`), with a new
`NO_LINKS_TO_ISSUE` 400 when a research uses neither.

**Part E — consent-off participant portal.** When `UsesConsentForm=false`,
`consent-andrejkatin`'s `GET /api/participant/:id` skips consent-section fetching entirely; new
`POST /api/links/issue` resolves the participant's module links on the spot (no email) — a new
`resolveOrIssuePortalLinks` variant of the token helper is built for *repeat visits*: a module
with an existing result reports `status:'completed'` instead of a link (nothing re-touched), an
incomplete module's still-valid token is *reused* rather than replaced (a link already opened in
another tab keeps working), only a genuinely missing/expired token gets freshly minted. New
`/links` route (`ModuleLinksComponent`) renders "Upitnik N" cards with an Open button or a
completed badge — anti-priming maintained throughout, the instrument type never reaches the UI.

**Part F — EEG hidden for any non-PR-review research.** `ConfigurationComponent`'s EEG subsection
now gated behind `taskType === 'PR_REVIEW'`, with an explanatory hint otherwise.

**Part G — a real Google Forms integration**, going beyond the earlier "save the link, no
parsing" constraint by adding a genuine per-researcher Google OAuth connection (separate from the
existing Calendar one — `server/google-forms/`, own encrypted-token DB columns/env vars/setup
doc, since a form might be owned under a different Google account than the one used for
scheduling) that reads a form's live question structure via the Forms API into a new
`TaskFormQuestion` table — always still editable by hand regardless of connection state, so a
researcher who never connects anything can fully describe their CSV's columns manually. New
`server/task-files/descriptive-stats.mjs` (+ `csv-parse` dependency) computes real count/mean/
stddev/min/max (NUMBER/LIKERT), a frequency table (CHOICE), or a bare count (TEXT) from the
research's most-recently-uploaded CSV, matched against `TaskFormQuestion` by column header; an
unmapped column still gets a best-effort summary (numeric if ≥80% of values parse, else a bare
count) instead of being silently dropped. New `FormStructureComponent` (read-via-OAuth button or
manual table) and `DescriptiveStatsComponent` (per-column stat cards), both embedded in
`GoogleFormsTaskComponent`.

**A third bug found and fixed while building this**: Calendar's own OAuth `connect`/
`oauth2callback` redirects still targeted `/settings`, a route that stopped existing once Settings
merged into `/configuration` months ago — the connect confirmation banner never actually showed;
corrected for both Calendar and the new Forms flow. New `docs/google-forms-setup.md` documents the
one-time Google Cloud Console setup (separate OAuth client from Calendar's, enable the Forms API,
add researchers as Test users) — **not yet completed** (real `GOOGLE_FORMS_CLIENT_ID`/`SECRET`
are still placeholders in `.env`), so the actual OAuth connect/read-structure round trip hasn't
been exercised live yet; everything else (manual question CRUD, descriptive-stats computation
against a real uploaded CSV, matching hand-calculated values exactly) was.

**Part H — an in-browser R script editor.** New `RScriptEditorComponent` wraps a manually
assembled CodeMirror 6 `EditorView` (line numbers, undo history, R syntax highlighting via
`@codemirror/legacy-modes`, line wrapping) with `[content]`/`(contentChange)` bindings matching
this codebase's existing hand-written-form-control convention; `::ng-deep` styles CodeMirror's
imperatively-inserted DOM, which Angular's own emulated view encapsulation never touches.
`RAnalysisComponent`: choosing a file now also loads its text into the embedded editor; the Run
button re-uploads whatever's currently in the editor (via the *existing* script-upload endpoint,
unchanged) before starting a run, so a run always executes what's visible, not just the
originally-uploaded bytes — and can now also start from a script typed from scratch with no file
ever chosen. Zero backend changes. The `codemirror` meta-package was tried first for `basicSetup`
then removed again as unused dead weight once extensions were assembled by hand.

Verified live end to end across every part, through the real running apps (admin-dashboard,
code-review-ai, consent-andrejkatin, NASA-TLX, REI-40, Big Five) against the shared dev Neon DB —
real Gmail sends for the email-issuing paths, real HTTP round trips for every new endpoint, real
CSV upload + computed-stats matched against hand-calculated expectations, a real script-content
replace-before-run round trip (Part H's own Docker container execution step is unchanged by this
part and wasn't re-run in this round specifically since Docker Desktop wasn't up at that moment —
it was already fully verified live in the original Task Configuration Phase 3 work). Both real
researches on the shared dev DB reconfirmed byte-identical after every part; zero leftover temp
data at the end. `dotnet build`+`dotnet test` (39/39), `tsc --noEmit`/`ng build` clean across all
six repos, `node --check` clean on every touched `.mjs`.

**All 8 parts (A-H) of this platform re-architecture are now done.**

### Generic Task: multi-task assignment + per-app participant timer (2026-09-11, admin-dashboard-andrejkatin)

Not previously documented here. Generic Task (`Research.TaskType === 'GENERIC'`) gained the
ability to define several distinct tasks (each with its own written instructions and/or an
uploaded PDF) and assign exactly one task per participant (`GenericTask` table,
`Participant.GenericTaskId`) — purely administrative at the time, no participant-facing surface.
Alongside it, Study Configuration gained an optional, independently-configurable countdown timer
per participant-facing app the research actually uses (Code Review AI, REI-40, Big Five,
NASA-TLX — 8 `Research.Timer*Enabled`/`Timer*Minutes` columns), with auto-submit-on-expiry wired
into all four apps (`ReviewDecisionType.TimedOut` on Code Review AI; `IsTimedOut` columns on
`Rei40Result`/`BigFiveResult`/`TlxResult`). A real pre-existing bug was fixed in passing: the
Participants list's inner `JOIN "ParticipantSession"` excluded every sessionless participant
(every GENERIC/GOOGLE_FORMS research's imports) — changed to `LEFT JOIN`. All of this was built
and live-verified against local Postgres only, per this project's standing policy, and never
applied to the production Neon database.

### Generic Task participant app: per-task timer + file-upload submission (2026-09-14)

Gives the Generic Task feature above a real participant-facing surface: a per-participant magic
link opens a brand-new small app showing only the assigned task's text (+ optional PDF) and a
countdown (duration set per-task by the researcher, not per-research), with a drag-and-drop
upload zone at the bottom. The researcher defines, per task, which file type(s) are expected (a
fixed 7-category checkbox set — PDF/Word/Excel/PowerPoint/ZIP/Image/Text, each mapped to concrete
extensions) and whether one or several files may be uploaded. Results are download-only —
per-participant or as one `.zip` for everyone — with no interpretation of the uploaded files.

**Schema** (temp script against local Postgres): `GenericTask` gains `TimerMinutes` (required,
1–180), `AllowedFileTypes TEXT[]` (empty = unrestricted), `AllowMultipleFiles`. New
`GenericTaskSubmission` (`ParticipantGuid` **UNIQUE** — one submission ever per participant,
mirrors `Rei40Result`'s one-shot shape — `GenericTaskId`, `IsTimedOut`, `SubmittedAt`) and
`GenericTaskSubmissionFile` (`SubmissionId` FK `ON DELETE CASCADE`, `OriginalFilename`,
`ContentType`, `FileContent BYTEA`, `FileSizeBytes`). `SurveyAccessToken.SurveyType` gained
`'GENERIC_TASK'` — Neon has no CHECK constraint on this column, but **local Postgres did** (a
schema-drift gap found live, not assumed): `REI40`/`BIGFIVE`/`NASA_TLX`/`CONSENT_ENTRY` only,
fixed by widening the constraint to include `GENERIC_TASK`.

**New standalone app `task-app-andrejkatin`** (ports 4304 ng / 4314 API) — cloned from REI-40's
shell (same dual-mode `db.mjs`/`ThemeService`/`global-header` pattern), magic-link only
(`/`, `/link/:token`, `/task`, `/done` — no dev-login route, unlike REI-40/Big Five). Files are
queued client-side (drag-drop or browse; removable chips) and sent as one multipart POST on
"Pošalji zadatak"; the shared `TimerDisplayComponent` (copied in) drives `onTimerExpired()`, which
submits whatever's queued (possibly zero files) tagged `isTimedOut: true` — bypassing the manual
≥1-file requirement but never fabricating a file the participant didn't have ready. A failed
submit shows a "Pokušaj ponovo" retry that resends in the *same* mode (timed-out retries stay
timed-out). Backend `server.mjs`'s `resolveTaskLink()` resolves the participant's **currently**-
assigned `GenericTask` live via `Participant.GenericTaskId` at every request — never baked into
the token — so a researcher reassigning the task in admin takes effect on an already-issued link
immediately, exactly like REI-40's `Rei40Variant` resolution. `POST /api/link/:token/submit`
re-validates file count/type server-side regardless of what the client already filtered.

**Link issuance reuses the existing consent/portal machinery** — `consent-andrejkatin/server/
tokens/issueSurveyLinks.mjs`'s `MODULE_DEFS` list and both `issueSurveyLinks` (real email) and
`resolveOrIssuePortalLinks` (consent-off portal, no email) gained a `GENERIC_TASK` entry, gated on
`Participant.GenericTaskId != null` — not a research-level toggle, since the per-participant
assignment itself is the "on" signal. `admin-dashboard-andrejkatin`'s `regenerate-links` endpoint
got the same one-line addition. Labeled plainly "Zadatak"/"Task" everywhere a participant sees it
(email cards, the consent-off `/links` portal) — no anti-priming numbering, since a task the
participant already knows they're doing isn't a disguised psychometric instrument. Both REI-40's
and Big Five's own `/api/link/:token` handlers were found, while building this, to still join
`SurveyAccessToken`→`Participant` via the bare `ParticipantId` string instead of `ParticipantGuid`
— **not** touched in this round (out of scope), flagged for a fast-follow.

**Results**: new `admin-dashboard-andrejkatin/server/generic-task-results/routes.mjs` (its own
router, mounted at its own path — same anti-route-collision discipline as `task-config`/
`experimental-sessions`) — submission list, single-file download, and a `.zip` export (new
`archiver` dependency; note its v8 API is a from-scratch rewrite — `new ZipArchive({...})`, not
the classic `archiver('zip', {...})` factory function). New `/results/generic-task` page and
Results-menu nav entry, shown iff `taskType === 'GENERIC'` (same `DashboardShellComponent`
reactive-gating pattern the R-analysis entry already uses).

Verified live end-to-end through all 3 real running apps (admin-dashboard, consent-andrejkatin,
task-app-andrejkatin) against local Postgres, no mocking: task creation/validation; live
reassignment reflected on an already-issued link without reissuing; magic-link resolution;
PDF round-trip (byte-identical MD5); multi-file and single-file+type-restricted submissions;
wrong-file-type and too-many-files rejections (both server-enforced); manual submit correctly
requires ≥1 file while a timed-out submit correctly accepts zero; the one-shot `ALREADY_COMPLETED`
guard on both re-resolve and resubmit; `regenerate-links`' `NO_LINKS_TO_ISSUE` case and its correct
reissue-of-an-already-completed-task case; the results list, single-file download, and `.zip`
export (unzipped and diffed against the originals — correct per-participant folders, zero folder
for a zero-file timed-out submission, correct 404 on an empty research); and the real emailed
`/api/consent/submit` path (not just the portal path) actually minting the `GENERIC_TASK` token
end-to-end. Real research 1/10 and participants 001–003 reconfirmed untouched throughout.
`npx tsc --noEmit` + `ng build --configuration development` clean on `admin-dashboard-andrejkatin`,
`consent-andrejkatin`, and the new `task-app-andrejkatin`; `node --check` clean on every touched
`.mjs` across all three repos.

**Not done / deliberately out of scope this round**: `task-app-andrejkatin` has not been deployed
publicly (Vercel/Render) — local dev only, matching the Generic Task/Timer work it builds on;
its `.env` carries the same production Neon connection string as every sibling app for whenever
that deployment happens. The local-Postgres `SurveyType` CHECK-constraint fix above needs to be
re-applied (or confirmed already absent, matching Neon) before this ever touches production data.

### Bug fix: consent/regenerate-links emails wrongly included a standalone NASA-TLX link for PR_REVIEW research (2026-09-17)

Caught live while preparing example emails for a demo: the real study's (`Research` id 1,
`TaskType = 'PR_REVIEW'`) consent email listed **three** module links (REI-40, Big Five,
NASA-TLX) instead of two. For this study, NASA-TLX is filled out **exclusively** via Code Review
AI's own decision→NASA-TLX handoff (`AppComponent.onDecisionSubmitted`'s `window.location.href`
redirect straight after a review decision is submitted) — never as an independent magic link.
The standalone NASA-TLX module (Part D of the platform re-architecture, 2026-09-07) was built for
the opposite case — a research with no Code Review AI flow at all — but its gate
(`Research.UsesTlx`) got reused unconditionally everywhere a link is issued, so a PR_REVIEW
research with `UsesTlx = true` (true by default, and needed to keep the Results-menu's NASA-TLX
tab visible) incorrectly also got a standalone link. A participant clicking that link could fill
out NASA-TLX completely detached from the AI/Report review it's meant to measure — a real
correctness risk for the study's data, not just a cosmetic email issue.

**Fix**: a standalone NASA-TLX link/token is now only ever minted when `UsesTlx` is on **and**
the research's `TaskType !== 'PR_REVIEW'` — a small `includesStandaloneTlxLink(usesTlx, taskType)`
helper (duplicated in both repos per this project's established cross-repo convention) applied at
all three mint sites: `consent-andrejkatin/server.mjs`'s `/api/consent/submit` (the real email) and
`/api/links/issue` (the consent-off portal), and `admin-dashboard-andrejkatin/server/participants/
routes.mjs`'s `regenerate-links`. `Research.UsesTlx` keeps its original, narrower meaning
unchanged everywhere else (Results-menu visibility, Overview gating) — only the link-issuance call
sites gained the extra `TaskType` check. A PR_REVIEW research with `UsesPsychTests = false` and no
assigned Generic Task now correctly falls through to the thank-you email instead of a links email
with nothing useful in it, since a standalone TLX link is never on the table for that research
type either.

Verified live against real research 1 (participants 001/003) and a temp non-PR_REVIEW research
(deleted after): re-running `/api/consent/submit` for participant 001 refreshed the REI-40/Big
Five tokens' `CreatedAt` but left the pre-existing NASA_TLX token **completely untouched**
(proving it was excluded from the rebuilt email), and `regenerate-links` for participant 003
minted only REI-40/Big Five, no NASA_TLX row at all — while a temp `GOOGLE_FORMS`-type research
still correctly got a standalone NASA_TLX token, confirming the legitimate Part D use case still
works. A stray NASA_TLX token that had been wrongly minted for participant 002 during this bug's
own live discovery was deleted afterward as cleanup, not another fix. `node --check` clean on
both touched `.mjs` files; both API servers restarted to pick up the change (this project's usual
stale-process gotcha).

**Not yet done**: this fix has not been applied to production Neon — `consent-andrejkatin` and
`admin-dashboard-andrejkatin` are not deployed there yet per this project's standing local-dev-only
policy for the Generic Task/timer work adjacent to it. Re-confirm before ever emailing a real
study participant from a deployed instance.

### Hybrid review mode — experimental, participant "004" only (2026-09-17)

New third `ReviewMode.Hybrid`: the same static documentation Report mode already serves, reused
byte-for-byte, but reorganized into collapsible accordion sections (first section open, the rest
collapsed, freely togglable — not a strict single-open accordion) with a toggle button that opens
a chat drawer on the side, so the participant can use both the documentation and the AI chat at
once. Every expand/collapse — and the resulting dwell time — is written to the DB, **only** for
Hybrid sessions, to let the researcher later see what participants actually engaged with. Purely
experimental: reachable only by a brand-new fixed test participant **"004"**
(`Study:TestParticipantIds`/`Study:TestParticipantFixedSessions`), **local Postgres only** — no
production Neon/Render/Vercel changes.

**Schema** (`Sql/025_hybrid_mode.sql`, applied to local Postgres): a 4th row in the shared
`Sessions` table (`Id=4, Name='Hybrid'`) — also read by the sibling NASA-TLX app, see below — plus
a new `HybridSectionEngagement` table (`ParticipantId`/`ParticipantGuid`, `SessionId`, `SectionId`,
`SectionTitle`, `Action` CHECK `IN ('Expand','Collapse')`, `DurationSeconds` nullable/only-on-
Collapse, `CreatedAt`), with the same `set_participant_guid` trigger every other participant-linked
table already uses to auto-populate `ParticipantGuid` from `ParticipantId` on insert. Participant
`004` (`ResearchId=1`, the real PR_REVIEW research) and its `ParticipantSession` row
(`SessionId=4`) were seeded directly via SQL, same as every other one-time local-only data step in
this project.

**Backend**: `ReviewMode.Hybrid` (+ new `HybridSectionAction` enum). `StudyService.
SessionNamesById` gained `[4]="Hybrid"`; new best-effort `SaveHybridSectionEventAsync` (identical
try/catch/log-only pattern to `SaveChatMessageAsync`/`SaveDecisionAsync`). New
`POST /api/session/{id}/hybrid/section-event` (`ReviewSessionEndpoints.cs`), resolving
`ParticipantId`/`StudySessionId` off the in-memory `ReviewSession` exactly like `ChatStream`/
`SubmitDecision` already do — no server-side mode check needed, the frontend only ever calls this
when `sectioned=true`. `GenerateReport`'s existing Report-only gate now also allows `Hybrid`
(same static doc, same `Session:UseStaticReport` path); the EEG start-marker ternary became a
3-way switch (`HYBRID_START` added).

**Frontend**: `ReportViewComponent` gained a `sectioned` input — Report mode's own rendering is
byte-for-byte unchanged when it's `false` (the default), this is a pure extension not a fork.
Splits the streamed markdown on `^##\s+` into a preamble (the `# Title` line) + an array of
`{id: 'section-N', title, bodyMarkdown}` (confirmed live: exactly 18 sections/language, IDs are
positional so they stay stable across an SR/EN language switch); first section auto-expands on
load. Dwell time is tracked client-side (`Map<sectionId, openedAtMs>`) and flushed as a `Collapse`
event on manual collapse, on `beforeunload`/`visibilitychange` (tab hidden — restarts the clock
rather than losing idle time), and on a language switch (treated as a clean "close everything"
boundary) — the unload-time call uses a raw `fetch(..., {keepalive: true})`
(`SessionService.recordHybridSectionEvent`) since `HttpClient` has no `keepalive` option and the
call must survive a hard navigation. Search stays fully DOM-based (collapsed sections are hidden
via CSS, never removed) — the one addition is that landing on a match inside a collapsed section
auto-expands it first (recording a real `Expand` event), matching a manual click.
`AppComponent` gained a Hybrid branch (`<app-report-view [sectioned]="true">`) plus a floating 💬
button and a slide-in chat drawer (`hybridChatOpen` signal) — a wholly separate overlay, not
integrated with the existing 3-panel resize/collapse mechanism; the drawer's `<app-chat>` has no
`#chatRef` (quoting-into-chat from the diff viewer was deliberately not extended to Hybrid mode,
to avoid the `@ViewChild` timing gotcha of a conditionally-rendered chat instance).

**Sibling NASA-TLX app — a required fix, not optional**: the shared `Sessions` table gaining a 4th
row meant `Nasa-TLX-FullImplementation-AndrejKatin`'s hardcoded 1–3 assumptions would otherwise
silently break the handoff. `DB_SESSION_TO_TLX`/`SessionId` type gained `4: 'Hibridna sesija'`
(named descriptively rather than continuing the `'Sesija N'` sequence, since Hybrid isn't step 3 of
the normal progression); `api/db/session-finished.ts` **and** its local-dev mirror `server.ts`
(both needed the identical fix) had their `sessionId` range check widened `1–3 → 1–4`, and their
EEG-stop condition widened `=== 3` → `=== 3 || === 4` (Hybrid is participant 004's sole, terminal
session, so it should also stop the recorder — leaving this at `=== 3` would have left a dangling
recorder for any Hybrid run). `login.component.ts`'s `Record<SessionId,string>` exhaustiveness map
and a new `LOGIN.SESSION_HYBRID` i18n key were added too (never actually reachable there — same
"present purely for exhaustiveness" treatment as the pre-existing `'Samostalna sesija'` entry).

**A real, pre-existing environment issue found while verifying, unrelated to this feature**: the
GitHub PAT on file (both in user-secrets and — a separate, actually-authoritative-for-research-1
storage — the `ResearchPrConfig.GitHubToken` column) had gone stale, returning
`"The provided GitHub token is invalid or lacks the required permissions"` for **every**
participant (001 included), not just 004 — confirmed via a direct GitHub API call with the old
token. Root-caused further: even a fresh personal-account PAT couldn't see the
`beyondai-researchgroup` org at all (404 on the org itself) — the demo repo's real owner account
needed its own token. Fixed by setting a working `beyondai-researchgroup`-owned PAT in **both**
places (`dotnet user-secrets set "GitHub:PersonalAccessToken"` and a direct `UPDATE
"ResearchPrConfig" SET "GitHubToken" = ... WHERE "ResearchId" = 1 AND "IsActive" = TRUE`) — the
latter is the one `GetPrConfigForParticipantAsync` actually reads for any research with an active
PR config row, confirmed via source; the user-secrets copy is only the legacy fallback for a
participant with no research-scoped config at all.

Verified live end-to-end through the real running apps, no mocking: `POST /api/study/login` for
`004` returns `sessionId:4, sessionName:"Hybrid"`; a real `start-review` call opened a genuine
review session against the demo PR; `GenerateReport` streamed the static doc for a `Hybrid`-mode
session (previously would 400); a real browser (Playwright, headless Chromium) logged in as `004`,
confirmed all 18 accordion sections rendered with only the first expanded, expanded a second
section live (multiple sections open simultaneously, confirmed by screenshot), and opened/used the
chat drawer (suggestion chips, input, disclaimer all present and functional) — `HybridSectionEngagement`
correctly recorded both the automatic first-section `Expand` on load and the manually-clicked
second section's `Expand`, from the real click handlers, not a simulated API call. A submitted
decision persisted `ReviewMode='Hybrid'` in `ReviewDecision`. On the NASA-TLX side:
`GET /api/db/tlx-config/004` resolved correctly and `POST /api/db/session-finished` with
`sessionId:4` (previously would 400) succeeded and flipped `ParticipantSession.IsFinished` to
`TRUE`. Non-regression reconfirmed: participants 001/002/003 log in completely unchanged
(`Intro`/`Report`/`AI` respectively). `dotnet build`+`dotnet test` (39/39),
`tsc --noEmit`+`ng build --configuration development` on both `code-review-ai`'s frontend and
`Nasa-TLX-FullImplementation-AndrejKatin` (browser + SSR) — all clean.

### Cloud storage for logs & uploads — Cloudflare R2 (2026-10-01)

The Activity Log (a real research instrument) is the first thing this backend persists that
genuinely needed to survive hosting, and its local-disk-based implementation (`ActivityLog:Directory`,
only ever set in `appsettings.Development.json`) silently did nothing in production — the
directory was never configured there, so `CreateLogFile` always returned `null` and nothing ever
reached the database at all once deployed.

**Root fix (works even without R2)**: `ActivityLogService` no longer touches the filesystem —
it accumulates each session's CSV rows in an in-memory `StringBuilder` (keyed by an opaque log
id, `ConcurrentDictionary<string, StringBuilder>`), freed once a session is truly torn down
(`DeleteSession`, `SessionCleanupService`'s eviction sweep). `StudyService.SaveActivityLogAsync`
reads that buffer's content directly instead of `File.ReadAllTextAsync` — Postgres (Neon in
production) already persisted the finished CSV correctly regardless of hosting, so this alone
makes the Activity Log work in production with zero new infrastructure.

**Additional durable copy — Cloudflare R2**: new `IBlobStorageService`/`R2BlobStorageService`
(`AWSSDK.S3` — R2 speaks the real S3 protocol), gated on `CloudStorage:R2:{AccountId,
AccessKeyId,SecretAccessKey,Bucket}`. When configured, `SaveActivityLogAsync` also uploads the
full CSV to R2 and stores the key in a new `ActivityLog.StorageKey` column
(`Sql/028_cloud_storage_keys.sql`, also relaxes `RawCsv` to nullable), leaving `RawCsv` empty for
that row; unconfigured (the default), everything behaves exactly as before this feature existed.
Same dual-path pattern was applied across `admin-dashboard-andrejkatin`'s own uploads — Task
Files, EEG recordings, Generic Task submissions (read side only so far — the write side lives in
`task-app-andrejkatin`, not yet updated), R-analysis plots, researcher avatars — each gaining its
own `StorageKey` column, with every read route falling back to the original BYTEA/TEXT column
when it's `NULL`. Full setup walkthrough:
`admin-dashboard-andrejkatin/docs/cloudflare-r2-setup.md`.

Verified live (R2 unconfigured, local Postgres): a full login → start-review → decision →
session-teardown cycle for a real test participant produced the expected
`"Saved activity log (2 rows, storage=postgres)"` log line and a DB row with `StorageKey: null`
and the correct `RawCsv` content — confirming the in-memory-buffer path works end to end without
any R2 credentials. Task File upload/download/delete, avatar upload/download (including the
`HasAvatar` flag) all reconfirmed unchanged via direct API calls. `dotnet build`+`dotnet test`
(40/40) clean; every touched `.mjs` passes `node --check`. **Not yet tested against a real R2
bucket** (no credentials existed yet at the time of this change) — that verification, plus
`task-app-andrejkatin`'s own write-side wiring and any production (Render/Neon) rollout, are
explicit follow-ups once real Cloudflare credentials are available.

### Chained participant emails: Consent magic-link → REI-40/Big Five → Intro session → done message (2026-10-01)

Closes the gap where the whole participant-facing flow (Consent → REI-40/Big Five → Code Review
AI Intro → NASA-TLX) could only be entered by a participant typing their own Participant ID — no
researcher-triggered one-click email existed anywhere, and nothing auto-advanced a participant
from one stage to the next via email. **Local Postgres only**, like every other in-progress
feature in this family of repos — none of this touches production Neon yet.

**Admin Dashboard — "Send consent email" button**: new `POST /api/admin/participants/:id/send-
consent-email` (`admin-dashboard-andrejkatin/server/participants/routes.mjs`) mints a
`CONSENT_ENTRY` `SurveyAccessToken` (reusing the already-existing `buildConsentLinkEmail`
template, previously only used by the bulk CSV mailing-list flow) and emails it — the one thing
missing from this project's already-complete `CONSENT_ENTRY` magic-link infrastructure (resolution
side already existed end-to-end: `consent-andrejkatin`'s `GET /api/link/:token` +
`LinkAccessComponent`, and the bare-ID login form was already `403 PERSONAL_LINK_REQUIRED`-gated
to test participants only). New button lives on Participant Detail's Timeline, next to the
existing "Mark baseline" button, visible only when the research uses a consent form; its label
switches to "resend" once consent has already been given. Re-sendable at any time (no server-side
"already consented" block — `consent-andrejkatin`'s own link resolution already routes an
already-consented participant straight to `/done`).

**REI-40/Big Five browser tab title de-anonymized**: `<title>REI-40</title>`/`<title>Big
Five</title>` → `<title>BeyondAI</title>` in both apps' `index.html` — the one remaining
participant-visible leak of which instrument is being filled out (everything else was already
anti-primed, confirmed by grep: no in-app header/i18n string names the instrument either).

**New automatic "Intro" email once BOTH REI-40 and Big Five are complete**: neither app had an
`server/email/` folder before this — both gained a duplicated `mailer.mjs` (verbatim copy of
`admin-dashboard-andrejkatin`'s) and a new `introTaskEmail.mjs` (single-CTA-button email, modeled
on `consentLinkEmail.mjs`'s visual shell). `rei40-andrejkatin/server.mjs`'s and
`bigfive-andrejkatin/server.mjs`'s own `POST /api/result` (real-participant branch) each gained an
identical, fire-and-forget `maybeSendIntroEmail(sql, participantGuid)` call right after their
successful response — checks `TaskType === 'PR_REVIEW'`, checks both `Rei40Result` AND
`BigFiveResult` exist for the participant, then does an atomic claim
(`UPDATE "Participant" SET "IntroEmailSentAt" = NOW() WHERE ... IS NULL RETURNING ...` — new
nullable `Participant.IntroEmailSentAt` column, `Sql/029_intro_email_sent_at.sql`) so that
whichever app's submission happens to complete the pair (a real race, since both could finish
within moments of each other) is the only one that actually mints a `CODE_REVIEW` token
(90-day TTL, same type/lifetime code-review-ai's `ResolveParticipantIdByLinkTokenAsync` and admin-
dashboard's existing "Generate CODE_REVIEW link" button already use) and sends the email — never
twice. The link lands the participant on their Intro session automatically (already-existing
`GetLoginStateAsync` behavior, zero code-review-ai changes needed).

**NASA-TLX: session-aware "Intro done" message**: `results.component.ts`'s
`finishStudySession()` used to show the exact same generic `SESSION_DONE_*` popup (and redirect
back into code-review-ai via `resolveBeyondAiUrl`) for every session type. Now, specifically for
`dbSessionId === 1` (Intro), it shows a new `showIntroDonePopup` instead — "you finished the Intro
session, researchers will contact you about further steps" — whose OK button (`closeIntroDonePopup`)
does **not** redirect back into code-review-ai (AI/Report needs an in-person Baseline measurement;
looping back would just surface the Baseline-pending banner). Sessions 2/3/4 keep the exact
original behavior.

Verified live end-to-end through the real running apps (no mocking), via a temp real (non-test)
participant on research 1 (PR_REVIEW, UsesConsentForm+UsesPsychTests both true), cleaned up after:
send-consent-email → real `CONSENT_ENTRY` token minted → `consent-andrejkatin`'s `/api/link/:token`
correctly resolved to the (not-yet-consented) consent form → `/api/consent/submit` correctly set
`ConsentGivenAt` and minted REI40+BIGFIVE tokens → REI-40 submission (201) left `IntroEmailSentAt`
`NULL` (sibling not done) → Big Five submission (201) flipped `IntroEmailSentAt` to a real
timestamp and minted a `CODE_REVIEW` token, with no error logged from either app's fire-and-forget
hook (confirming the real Gmail SMTP send succeeded) → that `CODE_REVIEW` token resolved correctly
via code-review-ai's real `/api/study/link-login`, landing on `sessionId:1/"Intro"` as expected.
Separately confirmed NASA-TLX's `/api/db/session-finished` still works unchanged for `sessionId:1`
(flips `IsFinished`/`FinishedAt`) — the popup branch itself is a pure client-side signal/template
change, confirmed via clean `tsc`+`ng build` (browser+SSR). REI-40/Big Five tab titles reconfirmed
live via the actual running dev servers (`curl` against both, both now show `BeyondAI`).
`dotnet build`+`dotnet test` (40/40), `npx tsc --noEmit`+`ng build --configuration development`
(admin-dashboard-andrejkatin, Nasa-TLX-FullImplementation-AndrejKatin browser+SSR), `node --check`
on every touched `.mjs` across `admin-dashboard-andrejkatin`/`rei40-andrejkatin`/
`bigfive-andrejkatin` — all clean. `nodemailer` added as a new dependency to both `rei40-
andrejkatin` and `bigfive-andrejkatin` (neither had any email capability before this).

### Demographic Questionnaire — new standalone app + admin-configurable questions (2026-10-01)

New feature: a one-time, per-participant demographic form (gender, employment, age, education,
field/role, programming/professional experience, dominant language, AI-tool usage frequency +
attitude + free-text explanation — 12 questions adapted from a researcher-supplied Google Form,
with name/surname/participant-ID fields dropped since the magic link already identifies the
participant). Admin-configurable per research (add/remove/reorder questions and, for single-choice
questions, their options — bilingual SR/EN throughout, one option per question can be flagged
"Other, please specify"). Sent in the **same email** as REI-40/Big Five, labeled "Demografski
upitnik"/"Demographic questionnaire" — explicitly outside the numbered "Upitnik N" sequence, same
treatment as the existing GENERIC_TASK "Zadatak" card. **Local Postgres only**, like every other
in-progress feature in this family of repos.

**Schema** (`Sql/030_demographic_questionnaire.sql`): `Research.UsesDemographics BOOLEAN DEFAULT
FALSE` (an explicit, researcher-toggled boolean — same shape as `UsesPsychTests`/`UsesTlx`, not a
derived `EXISTS(...)` check and not a per-participant signal like `GenericTaskId`, since the
questionnaire is identical for every participant in a research); `DemographicQuestion`
(`ResearchId`, `SortOrder`, `QuestionType` CHECK `IN ('TEXT','SINGLE_CHOICE')`, `PromptSr`/`En`);
`DemographicQuestionOption` (`QuestionId` FK `ON DELETE CASCADE`, `SortOrder`, `LabelSr`/`En`,
`IsOtherSpecify` — deliberately per-OPTION not per-QUESTION, so an admin just flags a normal
option row); `DemographicResponse` (`ParticipantGuid UNIQUE` — one-shot, same shape as
`Rei40Result`/`BigFiveResult`/`GenericTaskSubmission`, `Answers JSONB`). `SurveyAccessToken
.SurveyType` CHECK widened to include `'DEMOGRAPHIC'`. Research 1 (the real PR_REVIEW study) got
`UsesDemographics = TRUE` and all 12 questions seeded directly in the migration (same precedent
as `017_consent_sections.sql`'s research-1 seed) — ready to test live immediately.

**New standalone app `demographics-andrejkatin`** (ports 4305 ng / 4315 API) — cloned from
`task-app-andrejkatin`'s shell (magic-link only: `/`, `/link/:token`, `/form`, `/done`, no
dev-login route), stripped of file-upload/multer/timer (none needed here). `server.mjs`'s
`resolveDemographicLink()` joins `SurveyAccessToken(SurveyType='DEMOGRAPHIC')` → `Participant` →
`Research` with the same error precedence as every sibling app
(`NOT_FOUND`→404/`EXPIRED`→410/`NOT_ACTIVE`→403/`ALREADY_COMPLETED`→409); the question list is
resolved **live** from `DemographicQuestion`/`Option` at every request, never baked into the
token, so an admin's edit takes effect on an already-issued link immediately (same principle as
REI-40's `Rei40Variant` resolution). `FormComponent` renders each question in order — `TEXT` as a
textarea, `SINGLE_CHOICE` as a group of selectable buttons (same visual idiom as rei40-
andrejkatin's own Likert buttons, generalized to a variable option count) — and reveals a
free-text field when the selected option has `isOtherSpecify`. Server-side required-field
validation mirrors the client (every question mandatory, no per-question "required" toggle in
v1, matching the source form). `<title>Demografski upitnik</title>` — a descriptive, non-
anonymized title, matching `task-app-andrejkatin`'s own precedent (unlike REI-40/Big Five's
generic "BeyondAI" title — a demographic form isn't a disguised psychometric instrument a
participant could skew by advance knowledge).

**Admin Dashboard**: new `/demographic-questions` page (own nav entry, modeled directly on
`ConsentFormComponent`'s drag-reorder pattern — `@angular/cdk`'s `DragDropModule`, delete-then-
reinsert-whole-array `PUT`, `SortOrder = array index`) with a **second, nested** `cdkDropList` for
each `SINGLE_CHOICE` question's own reorderable options list — one level deeper than Consent
Form's own single-level pattern. New `/results/demographic` page (raw response list + a
per-question frequency breakdown computed in JS from the stored `Answers` JSONB — not dynamic
per-question SQL, same safety-motivated computation shape the old, fully-removed Custom Instrument
Builder used — plus CSV export), gated in the Results menu on `usesDemographics` like every other
opt-in results entry. Study Configuration gained a "Demografski upitnik" toggle section (own
`server/demographic-questions/routes.mjs` + `defaults.mjs` for lazy-seeding any other research
that turns the toggle on with zero authored questions, mirroring Consent Form's own dual
migration-seed + lazy-seed approach).

**Token/email wiring** — the `DEMOGRAPHIC` type was threaded through every existing REI-40-
adjacent mint/email site: `consent-andrejkatin/server/tokens/issueSurveyLinks.mjs` (new gated
mint block → `demographicUrl`, new `MODULE_DEFS` entry for the consent-off portal),
`consentEmail.mjs` (new `demographicLabel`, appended as a third non-numbered card — identical
mechanism to the existing `taskUrl`/`taskLabel` treatment), `server.mjs`'s `/api/consent/submit`
and `/api/links/issue` (both now read/thread `usesDemographics`), `module-links.component.ts`
(the consent-off `/links` portal's numbering-exclusion logic generalized from a binary `isTask`
flag to a `kind: 'questionnaire'|'task'|'demographic'` enum). Mirrored in
`admin-dashboard-andrejkatin/server/participants/routes.mjs`'s `regenerate-links` handler (new
gated mint block, `NO_LINKS_TO_ISSUE` gate extended) and `regenerateLinksEmail.mjs` (same
non-numbered-card mechanism). `DEMOGRAPHIC` added to `LINK_TYPES`/`linkUrlFor` (per-research-
universal like REI40/BIGFIVE, so it appears in Participant Detail's Links table — unlike
NASA_TLX/GENERIC_TASK, which are per-participant/standalone and deliberately excluded from that
list) and to the frontend `LinkType` union.

Verified live end-to-end through the real running apps (admin-dashboard, consent-andrejkatin,
demographics-andrejkatin), no mocking, via a temp real (non-test) participant on research 1:
confirmed `study-config`/`demographic-questions` endpoints return the seeded config → "Send
consent email" → consent submit correctly minted REI40+BIGFIVE+**DEMOGRAPHIC** tokens together →
the demographic magic link resolved all 12 questions correctly → a complete submission (including
an Other-specify answer) succeeded (201) → `DemographicResponse` row confirmed with all 12 answer
keys → re-resolving the same link correctly 409'd `ALREADY_COMPLETED` → the new Results page's raw
list, aggregate frequency breakdown, and CSV export all returned correct data → Participant
Detail's Links table correctly listed/regenerated the `DEMOGRAPHIC` row. **Regression check**: a
second real research (`UsesDemographics=false`) confirmed its consent-submit still mints **only**
REI40+BIGFIVE (no `DEMOGRAPHIC` token) — existing behavior completely unchanged. `dotnet` untouched
(no C#/code-review-ai code changes this round beyond the migration file); `npx tsc --noEmit`+
`ng build --configuration development` clean on `admin-dashboard-andrejkatin`,
`consent-andrejkatin`, and the new `demographics-andrejkatin`; `node --check` clean on every
touched `.mjs` across all three repos. All temp data cleaned up; real researches (1/10/90) and
participants (001-005) reconfirmed untouched.

### Post-session upitnik — nakon NASA-TLX, pre nego što je sesija stvarno završena (2026-10-01)

Kratak, fiksni (ne admin-konfigurabilan) 5-pitanjski upitnik koji se popunjava ODMAH posle NASA-TLX
skale, PRE nego što se study-flow sesija (`ParticipantSession.IsFinished`) stvarno smatra
završenom — to flipovanje je sada odloženo dok se ovaj upitnik ne preda. 3 pitanja su fiksna
Likert (1-5): jasnoća zadatka, lakoća snalaženja, zadovoljstvo sopstvenim učinkom; 4. Likert
pitanje varira tekstom po tipu sesije (Intro/AI/Report/Hybrid — pita o korisnosti uvoda, AI
asistenta, dokumentacije, ili kombinacije oboje za Hybrid); 5. je slobodan tekst, opciono. **Local
Postgres only**, kao svaka druga feature u razvoju trenutno u ovom projektu.

**Schema** (`Sql/031_post_session_questionnaire.sql`): nova `PostSessionResponse` tabela
(`ParticipantGuid` + `SessionId` UNIQUE — jedan odgovor po učesniku po sesiji, isti oblik kao
`TlxResult`; `SessionId` je **brojčani** `Sessions.Id` 1-4, za razliku od `TlxResult.SessionId`
koji je NASA-TLX-ova sopstvena tekstualna oznaka poput "Uvodna sesija" — ovo razlikovanje je
izazvalo stvaran bug, vidi ispod). Koristi isti `set_participant_guid()` trigger koji je već
instaliran u lokalnoj bazi (korišćen i za `HybridSectionEngagement`).

**NASA-TLX** (`Nasa-TLX-FullImplementation-AndrejKatin`): `results.component.ts`'s `autoSave()`
posle uspešnog čuvanja TLX rezultata više ne zove `finishStudySession` direktno — umesto toga,
kada je `session.dbSessionId` definisan (study-flow sesije; samostalni magic-link tok iz Part D
bez `dbSessionId` je nepromenjen), navigira na novu `/post-session` rutu
(`PostSessionComponent`, `canActivate: [sessionGuard]`, dodat novi `post-session` slučaj u
`session.guard.ts`). `finishStudySession`/`showSessionDonePopup`/`showIntroDonePopup`/
`closeSessionDonePopup`/`closeIntroDonePopup` i njihov template/CSS su u potpunosti premešteni iz
`ResultsComponent` u `PostSessionComponent` — tamo se sada pozivaju tek posle uspešnog
`POST /api/db/post-session-response`. Novi `DatabaseService.savePostSessionResponse()`; novi
`validatePostSessionPayload()` u `api/_lib/db.ts` (deljeno); nova ruta duplirana na oba uobičajena
mesta — `server.ts` (lokalni dev) i standalone `api/db/post-session-response.ts` (Vercel), isti
obrazac kao svaka druga DB ruta u ovoj app. Q4 teksta biraju se preko `q4LabelKey` computed-a
(`POST_SESSION.Q4_INTRO/AI/REPORT/HYBRID` i18n ključevi) na osnovu `dbSessionId`-a.

**Admin Dashboard**: rezultati se **ne** prikazuju kao posebna Results stranica — umesto toga,
`server/results/routes.mjs`'s `/tlx` raw (ne-aggregate) upit proširen je sa `LEFT JOIN
"PostSessionResponse"` + nova `"DbSessionId"` kolona na postojećem NASA-TLX redu u Participant
Detail-u, dostupno preko novog dugmeta "Dopunski podaci" (`RawTableComponent`'s postojeći
`rowActionLabel`/`rowAction` mehanizam, isti kao REI-40/Big Five "Prikaži odgovore") koje otvara
novi `PostSessionAnswersModalComponent`. Pitanja/odgovori su dupliranI u novom
`src/app/data/post-session-questions-meta.ts` (isti obrazac kao `rei40-items-meta.ts`).

**Pravi bug nađen i ispravljen pre prvog uspešnog pokretanja**: direktan `psr."SessionId" =
t."SessionId"` JOIN je pao sa `operator does not exist: integer = character varying` —
`TlxResult.SessionId` je NASA-TLX-ova tekstualna oznaka ("Uvodna sesija"/"Sesija 1"/"Sesija
2"/"Hibridna sesija"), ne brojčani `Sessions.Id` koji `PostSessionResponse`/`ParticipantSession`/
`HybridSectionEngagement` koriste. Ispravljeno preko `CASE t."SessionId" WHEN 'Uvodna sesija'
THEN 1 ...END` mosta u SQL-u (identično NASA-TLX-ovom sopstvenom `DB_SESSION_TO_TLX` mapiranju u
`utils/study.ts`), selektovano i kao `"DbSessionId"` kolona za frontend modal da ne mora sam da
rekreira to mapiranje.

Uživo verifikovano kroz prave servere (NASA-TLX `:4000`, admin-dashboard `:4312`), bez mokovanja,
preko privremenog pravog učesnika na research 1: TLX sačuvan → `ParticipantSession.IsFinished`
ostaje `false` (bitna provera — ranije bi odmah bio `true`) → validacija (pogrešan `sessionId`,
nedostajuće `q4`) ispravno 400-uje → predaja upitnika uspeva (201) → ponovna predaja ispravno
ažurira isti red (`ON CONFLICT`, ne duplira) → `POST /api/db/session-finished` tek sada flip-uje
`IsFinished` na `true` → admin `/tlx` raw red ispravno nosi `DbSessionId`+`PostSessionAnswers`.
Regresija: TLX red bez ikad popunjenog post-session upitnika ispravno vraća
`PostSessionAnswers: null`. Sav privremeni test-podatak obrisan; pravi podaci (istraživanja 1/10,
učesnici 001-005, uklj. participant `001`-ov pravi `RawTLX: 52.50`) potvrđeno netaknuti.
`npx tsc --noEmit` + `ng build --configuration development` (browser i SSR) čisto na NASA-TLX-u i
admin-dashboard-u; `node --check` čisto na svim dodirnutim `.mjs`/`.ts` fajlovima.

### Bug fix: "Generate" link button nije poštovao research-level toggle (2026-10-02)

Generički `POST /:participantId/links/:type` (dugme "Generate" pored svakog reda u Links tabeli
u Participant Detail-u) je mintovao token za bilo koji tip bez provere da li istraživanje tog
učesnika uopšte koristi tu instrumentu — za razliku od `regenerate-links`, koji je to već ispravno
radio. Uočeno uživo: korisnik je kliknuo "Generate" za DEMOGRAPHIC na učesniku čije istraživanje
ima `UsesDemographics=false` i nula podešenih pitanja, dobio je ispravno formiran, ali potpuno
prazan link. Ispravljeno dodavanjem iste provere (`UsesPsychTests` za REI40/BIGFIVE,
`UsesDemographics` za DEMOGRAPHIC) pre mintovanja — `400 NOT_APPLICABLE` ako instrumenta nije u
upotrebi. `participant-detail.component.ts`'s `linkTypes` je sada `computed` koji filtrira ove
tipove van prikaza (nove `usesPsychTests`/`usesDemographics` signale popunjava `getStudyConfig()`
poziv u `load()`) — dugme se više uopšte ne prikazuje za instrument koji istraživanje ne koristi,
backend provera je odbrana u dubini. Pogrešno mintovan token za stvarnog učesnika obrisan ručno.

### Linkovi: 7 dana umesto 24h, CODE_REVIEW trajan umesto 90 dana (2026-10-02)

Na zahtev korisnika pred javni deploy: svi emailovani/generisani participant-facing magic-linkovi
(CONSENT_ENTRY, REI40, BIGFIVE, NASA_TLX, DEMOGRAPHIC, GENERIC_TASK) sada važe **7 dana** umesto
24h — `TOKEN_TTL_MS` promenjen u `admin-dashboard-andrejkatin/server/participants/routes.mjs`,
`admin-dashboard-andrejkatin/server/consent-form/mailing-list.mjs`, i
`consent-andrejkatin/server/tokens/issueSurveyLinks.mjs` (3 mesta gde se ovaj TTL koristi — svaki
poziv unutar tih fajlova automatski nasleđuje novu vrednost preko iste konstante, nema potrebe
menjati svako mesto pojedinačno). CODE_REVIEW link (lični link učesnika za ceo tok studije) je sada
**efektivno trajan** — `CODE_REVIEW_TOKEN_TTL_MS` promenjen sa 90 dana na 100 godina u
`admin-dashboard-andrejkatin/server/participants/routes.mjs`, `rei40-andrejkatin/server.mjs`, i
`bigfive-andrejkatin/server.mjs` (mintuje se i tamo, preko automatskog "Intro" mejla posle
REI-40/Big Five). Namerno **ne** `ExpiresAt NULL` (što bi zahtevalo izmenu svake provere isteka u
svakoj app-i) već samo veoma daleki datum — svaka postojeća `NOW() < ExpiresAt` provera nastavlja
da radi bez ikakve izmene. `ResearcherInviteToken`/tim-pozivnice (48h) namerno netaknuti — to je
odvojen sistem za naloge istraživača, ne participant-facing studijski linkovi. Uživo verifikovano
(`node --check` svuda, pravi API pozivi): novi REI40 link ~7.00 dana, novi CODE_REVIEW link
~100.0 godina od trenutka generisanja.

### Production deployment — all 8 apps live, Neon replaced with the local DB (2026-10-02)

Everything that was "local Postgres only" above (025–031 migrations, Generic Task, Hybrid mode,
Demographic Questionnaire, Post-session questionnaire, chained emails, 7-day links) is now in
production. The six apps that had never been deployed are live for the first time.

**Hosting pattern for the 6 Node/Angular apps**: Angular build on **Vercel** (team
`beyond-ai-research`), Express API on **Render** (free, region `virginia` next to Neon `us-east-1`).
Each repo's `vercel.json` rewrites `/api/:path*` to its Render URL, then SPA-falls back to
`/index.html` — the Angular code's relative `/api` calls work unchanged, no CORS involved. Render
start command is `node server.mjs` (admin: `node server/index.mjs`), build `npm ci --omit=dev`, Node
22 (`engines`); never set `PORT`/`DB_MODE` there. `.vercelignore` keeps `.env*` and server code out of
Vercel uploads (Vercel CLI only auto-ignores `.env.local`, **not** `.env`).

| App | Frontend (Vercel) | API (Render service id) | GitHub (public) |
|---|---|---|---|
| Admin Dashboard | beyondai-admin.vercel.app | beyondai-admin-api (`srv-davpjq60tbcc73esvci0`) | beyondai-admin-dashboard |
| Consent | beyondai-consent.vercel.app | beyondai-consent-api (`srv-davpjqmgekts73evrr90`) | beyondai-consent |
| REI-40 | beyondai-survey-a.vercel.app | beyondai-survey-a-api (`srv-davpjr49v7es738n7ulg`) | beyondai-rei40 |
| Big Five | beyondai-survey-b.vercel.app | beyondai-survey-b-api (`srv-davpjrgu01pc73fm0p90`) | beyondai-bigfive |
| Task app | beyondai-task.vercel.app | beyondai-task-api (`srv-davpjru0tbcc73esvk1g`) | beyondai-task-app |
| Demographics | beyondai-demographics.vercel.app | beyondai-demographics-api (`srv-davpjse7bikc73evm02g`) | beyondai-demographics |
| Code Review AI | beyondai-code-review.vercel.app | beyondai-backend (`srv-d9gc06mpbkes73cdv87g`, oregon, Docker) | beyondai-code-review |
| NASA-TLX | beyondai-nasa-tlx.vercel.app | (Vercel functions under `/api/db`) | beyondai-nasa-tlx |

REI-40/Big Five are deliberately named `survey-a`/`survey-b` — participants see these domains in
their emails, so the instrument names must not leak (anti-priming).

**Database**: production Neon was replaced with an exact copy of the local Postgres (user's choice):
backup of the old Neon first (`C:\Users\Andrej\Documents\neon-backups\neon-pre-deploy-2026-10-02.{sql,dump}`),
then one `psql --single-transaction -v ON_ERROR_STOP=1` run of `DROP SCHEMA public CASCADE; CREATE
SCHEMA public;` + `pg_dump --no-owner --no-privileges` of the local container — atomic, any error
would have rolled back. Verified afterward: 333 columns / 33 tables / 31 sequences identical, row
counts equal. Both sides are Postgres 18.6; pg_dump/psql run via Docker (`postgres:18` image, Neon
**direct** host — drop `-pooler` from the hostname). Rollback = same procedure with the backup file.
Order mattered: the new Code Review AI/NASA-TLX code needs the new schema, so the swap happened
immediately before their redeploy.

**Email in production goes through a Google Apps Script relay**, not SMTP. Render free blocks
outbound SMTP (confirmed in Render logs: `ENETUNREACH ...:465` / `ETIMEDOUT`, requests hung until
Vercel's 120 s proxy timeout). The Gmail API route was abandoned (the Google Cloud OAuth app could
not be published). `server/email/mailer.mjs` (identical in admin/consent/rei40/bigfive) POSTs to the
Apps Script web app when `MAIL_RELAY_URL`+`MAIL_RELAY_SECRET` are set and falls back to Gmail SMTP
otherwise (local dev). Apps Script intermittently answers the first call after idling with a
transient HTML error page, so the mailer retries non-JSON answers up to 3 times; a JSON
`{ok:false}` is final. Quota: 100 recipients/day (consumer Gmail). Script source + setup:
`admin-dashboard-andrejkatin/docs/email-relay-setup.md`.

**Other things fixed or learned along the way**:
- NASA-TLX `SESSION_IDS` was missing `'Hibridna sesija'` → every Hybrid TLX result 400'd. Fixed.
- `environment.prod.ts` `consentAppUrl` was still localhost. Fixed.
- Production Angular builds failed the 4 kB `anyComponentStyle` budget (admin global header 4.5 kB);
  raised to 8/16 kB in all 6 apps.
- Render can't fetch private GitHub repos unless its GitHub App is linked from the Render dashboard;
  the user chose to make the 6 repos public instead (scanned: no secrets in history).
- Render auto-deploy fires on push for the 6 new services, but still not for `beyondai-backend` —
  trigger that one with `POST /v1/services/srv-d9gc06mpbkes73cdv87g/deploys`.
- `vercel link` appends a `VERCEL_OIDC_TOKEN` to the repo's `.env.local` (existing local settings are
  kept) and needs `.vercel` in `.gitignore`.
- New repos (and NASA-TLX from now on) commit as `BeyondAI Research Group
  <beyondai.researchgroup@gmail.com>` via repo-local git config — the global identity is personal.
  NASA-TLX's older, already-public commits still carry the personal identity (left as is).
- Tokens are passed to `git push` via `-c http.extraheader`, never stored in remote URLs.
- The GitHub token Code Review AI uses to load PRs lives **per research in the DB**
  (`ResearchPrConfig.GitHubToken`), not in Render env vars (`GitHub__PersonalAccessToken` on Render is
  no longer read). Right after go-live, "The provided GitHub token is invalid…" turned out to be
  research 90's three configs holding a revoked token (401) — research 1's still-valid
  `beyondai-researchgroup` token was copied onto them (Neon + local). Revoking that PAT breaks PR
  loading for every research; replace it via Admin Dashboard → Task configuration.

**Not working in production (free-tier limits, accepted)**: R analysis (needs `docker run`);
`reminderJob` only runs while the admin API is awake; Render free sleeps after ~15 min idle, so the
first API call after that waits ~15–50 s; EEG control (local Emotiv recorder) is local-only; Google
Calendar/Forms OAuth need the new redirect URIs
(`https://beyondai-admin.vercel.app/api/admin/{calendar,google-forms}/oauth2callback`) added in
Google Cloud Console before they work online.

Verified live end to end through the production URLs with a temporary participant on research 90
(deleted afterward): send-consent-email → real email delivered → consent link resolves → consent
submit → REI-40/Big Five/Demographic tokens minted with production domains (not localhost) → each
resolves on its own app → Code Review link-login works → NASA-TLX post-session response saved.

### Links table shows completed questionnaires; survey apps wait for a sleeping API (2026-10-02)

Reported from production: survey links listed as "valid" in Participant Detail would not open.
Two causes. (1) The questionnaire had already been filled out — the survey app correctly answers
`409 ALREADY_COMPLETED`, but the Links table only knew valid/expired. The admin overview now also
returns `linkCompletions` (CONSENT_ENTRY ← `ConsentGivenAt`, REI40/BIGFIVE/DEMOGRAPHIC ← their
result tables) and the table shows "Popunjeno <datum>" with no copy/regenerate actions; the
per-type Generate route refuses REI40/BIGFIVE/DEMOGRAPHIC for an already-completed questionnaire
(409). (2) The participant apps (consent, survey-a/b, demographics, task) gave every API call a
10 s client timeout, but a Render free service needs 30–50 s to wake up after ~15 min idle — the
first click on an emailed link showed an error. Raised to 90 s. Also corrected leftover "24 hours"
wording (emails + expired-link messages) to the real 7-day lifetime. Deployed and verified live.

### Cycling test participant (005) (2026-10-02)

A test participant with `IsTestParticipant` but **no** `TestFixedSessionId` now cycles through its own
`ParticipantSession` rows instead of always landing on Intro (`StudyService.GetLoginStateAsync`): next
unfinished row in `COALESCE(SequenceOrder, SessionId)` order, and when every row is finished all rows are
reset (`IsFinished=FALSE`) so the next login starts again at the first one. Consent/baseline stay skipped.
NASA-TLX `session-finished` (Vercel function + `server.ts` mirror) now flips `IsFinished` for this kind of
test participant; fixed ones (001–004) are unchanged. 005 (research 90) has Intro (IsIntro task, PR 2) →
AI (PR 2) → Report (PR 3), set directly in both Neon and local Postgres; no email on file by choice.
Verified live on production: Intro → AI → Report → Intro, Report loads PR 3.

### Render suspended for billing → 4 APIs moved to Vercel functions (2026-10-09)

On 2026-10-08 Render suspended **all 7** services in the beyondai workspace with suspender `billing`
(free plan; most likely the shared 750 free instance-hours/month were used up). The admin login then
said "Pogrešan email ili lozinka" because the login page shows that text for every error, including
a 503 from a suspended API.

REI-40 (survey-a), Big Five (survey-b), Demographics and Task app no longer use Render: each repo
has `api/index.mjs` that imports and default-exports the Express app from `server.mjs`, and
`vercel.json` rewrites `/api/:path*` to `/api/index` (Express still sees the original path).
`server.mjs` exports `app` and only calls `app.listen` when `process.env.VERCEL` is unset, so local dev
is unchanged. `.vercelignore` no longer excludes `server`/`server.mjs`. The automatic Intro email in
REI-40/Big Five is now awaited before the 201 (a function can be frozen after responding). Env vars
were copied from Render to each Vercel project (DATABASE_URL; plus MAIL_RELAY_*, GMAIL_USER,
CODE_REVIEW_APP_URL for survey-a/b). Deploy: `npx vercel deploy --prod` from the repo root, one repo
at a time (parallel npx runs corrupted the npx cache). Vercel limits a request/response body to
4.5 MB, so Task-app uploads above that now fail with 413.

Same day, **admin and consent APIs moved the same way** (admin: `api/index.mjs` imports
`server/index.mjs`). Admin-specific changes: the hourly in-process session reminder became a daily
**Vercel Cron** (`vercel.json` `crons`, 06:00 UTC) calling `GET /api/cron/session-reminders`, which
requires `Authorization: Bearer $CRON_SECRET` (Vercel sends it; local dev still uses the timer);
post-response work (notification fan-out, Google Calendar sync) goes through
`server/background.mjs`'s `runInBackground`, which registers it with `waitUntil` from
`@vercel/functions`; `googleapis` (208 MB — over Vercel's 250 MB function limit) was replaced by
`@googleapis/calendar`, `@googleapis/forms`, `@googleapis/oauth2` + `google-auth-library`
(`OAuth2Client`). Verified on production: login, researches/participants/overview/study-config/
calendar-status/results endpoints, cron 401 without the secret, consent participant/link routes.
Only the **Code Review AI backend** is left on (suspended) Render — planned move: Google Cloud Run.

### Code Review AI backend moved to Azure Container Apps (2026-10-12)

Google Cloud Run was dropped (the billing account would not accept the card and asked for a business
TIN). The backend now runs on **Azure for Students** (subscription of katin@uns.ac.rs, tenant
"Univerzitet u Novom Sadu"); the student policy only allows italynorth, norwayeast,
germanywestcentral, francecentral and spaincentral.

- Resource group `beyondai-rg`, Container Apps environment `beyondai-env` (germanywestcentral, no
  Log Analytics), app `beyondai-backend`:
  `https://beyondai-backend.ambitiousbay-d54446bb.germanywestcentral.azurecontainerapps.io`.
- Exactly one replica (min = max = 1) so in-memory review sessions survive; 0.5 vCPU / 1 GiB;
  external ingress on port 8080 (`PORT=8080`); liveness probe on `/health`. Ingress cuts a single
  request at 240 s.
- Image: `ghcr.io/beyondai-researchgroup/beyondai-backend:<commit>` — the GHCR package is public, so
  Azure needs no registry credentials. Built locally from the repo-root `Dockerfile` (Docker Desktop).
- Env vars are the same as on Render; `Study__DatabaseUrl`, `Anthropic__ApiKey` and
  `GitHub__PersonalAccessToken` are Container App secrets (secretRef).
- `frontend/src/environments/environment.prod.ts` `apiUrl` points at the Azure URL.
- Gotcha: `az containerapp env create` crashed (`IndexError: Replacement index 1 out of range`)
  because the `Microsoft.App` provider stayed in "Registering" for over an hour. Creating the
  environment and the app with a direct ARM `PUT` (`az rest`, api-version 2024-03-01) worked anyway.
- Run `az` from PowerShell; in Git Bash the `az.cmd` path with spaces breaks.

Redeploy: `docker build -t ghcr.io/beyondai-researchgroup/beyondai-backend:<sha> .` → `docker push`
(logged in to ghcr.io as beyondai-researchgroup) →
`az containerapp update -n beyondai-backend -g beyondai-rg --image <image>` (or the same ARM PUT).

Verified on production: `/health` 200; participant 005 login → start-review → repo context → chat
stream → decision → NASA-TLX handoff in a real browser, no console errors.

### Pilot-tester feedback round (2026-10-13, local only — not yet committed or deployed)

- **Decision → NASA-TLX transition**: new `NextStepsModalComponent`
  (`features/next-steps-modal/`). After a decision (or timer expiry) study participants see
  "thanks, two short steps left (NASA-TLX + session questionnaire), under 5 minutes" and continue
  with a button; the redirect no longer happens on its own. `finishAndHandoff` starts the session
  DELETE right away; Continue waits for it.
- **Events lost at session end, fixed**: section dwell time for sections still open and any
  activity-log request still in flight used to arrive after the DELETE (404, lost). Now
  `finishAndHandoff` calls `ReportViewComponent.flushEngagement()` (Hybrid and Report) and awaits
  `SessionService.whenEventsSent()` (max 3 s) before deleting. `logActivity` is a no-op once the
  next-steps screen is up.
- **Hybrid chat discoverability**: a tester thought Hybrid had "only documentation". The 💬 icon is
  now a labeled "Pitaj AI asistenta" button plus a one-time hint. The chat still starts closed, so
  opening it remains the participant's choice.
- **Documentation**: new `### Kriptografski standardi heširanja` / `### Cryptographic Hashing
  Standards` subsection inside "Bezbednosna razmatranja" (NIST FIPS 180-4/202; MD5 and SHA-1
  insecure, SHA-256 minimum). It is a `###` heading, so the `##` count stays 18 and Hybrid section
  ids do not shift.
- **REI-40 wording** (`rei40-andrejkatin` i18n + admin `rei40-items-meta.ts`): item 30 SR
  "Sumnjam da…" (= "I doubt that…", reverses the meaning of the reverse-scored original "I suspect…")
  → "Pretpostavljam da…"; item 27 SR reworded; six EN items restored to the exact Pacini & Epstein
  (1999) wording. Answers collected before this change used the old wording.
- **Demographic "Drugo" without a text field**: not a code bug. In production, research 90's
  questions were re-saved with the "Other, please specify" switch off on all three "Drugo" options.
  Run `Sql/032_demographic_other_specify_fix.sql` on Neon before the next deploy. The admin switch is
  renamed to "Polje za upis" with a tooltip and a page hint.

### Research protocol — the researcher defines their own steps (2026-10-27, local only — not committed or deployed)

The research is now the top-level entity and a researcher can build their own protocol instead of being
fitted into the BeyondAI PR-review "mold". REI-40, Big Five and NASA-TLX are just optional step types;
Code Review AI is **not** a protocol step (explicit decision: "ne za sada"). Plan file:
`C:\Users\Andrej\.claude\plans\create-a-claude-md-file-cozy-hinton.md`.

**Isolation principle (the study in progress must never be affected)**: `Research.FlowMode`
(`'CLASSIC'` default / `'PROTOCOL'`, `Sql/033_research_protocol.sql`, additive only). Every existing
research, including the live pilot (research 90, test participants 001-005) and research 1, stays
`CLASSIC` and takes byte-for-byte the old code path. All new code is gated on `PROTOCOL`: the protocol
APIs answer `400 NOT_PROTOCOL` for a classic research, the nav/Configuration hide or show things by
`flowMode`, and the module apps (REI-40, Big Five, NASA-TLX, demographics) only gained a best-effort
hook call. The .NET backend and the NASA-TLX handoff were not touched. A `PROTOCOL` research can only be
created from the superadmin's "Istraživanja" page (see "Admin menu by phase" below) or `POST /api/admin/researches` with
`flowMode:'PROTOCOL'` (any other explicit value is a 400); it is created with the legacy module toggles
off, `TaskType 'GENERIC'` and `ConsentPortalActive = true`.

**Protocol model** (`ResearchProtocolStep`): ordered steps of type `CONSENT`, `DEMOGRAPHIC`,
`QUESTIONNAIRE` (researcher-authored), `REI40`, `BIGFIVE`, `NASA_TLX`, `EXTERNAL_LINK`, `MESSAGE`,
`MANUAL` (in-person, e.g. EEG). Delivery `AUTO` (right after the previous step), `AFTER_DELAY`
(`DelayDays`) or `MANUAL` (the researcher sends it). Consent, demographic, REI-40, Big Five and NASA-TLX
can appear at most once (their result tables are one-per-participant). **Participants never see the
protocol** — they get only the email for their next step; the researcher sees progress. Editing is
locked by progress: a step whose `ParticipantProtocolStep` row is non-PENDING can't be removed/retyped,
and the order is frozen up to the last started step (`PROTOCOL_LOCKED` 409); appending is always allowed.
Consent/demographic defaults are seeded on first save of such a step, and both stay editable per research.

**Researcher-authored questionnaires** (`Questionnaire`/`QuestionnaireItem`, admin page "Upitnici"):
item types LIKERT (2-10 points, end labels), SINGLE_CHOICE, MULTI_CHOICE (options carry a stable `key`,
one can be "Polje za upis"), TEXT, NUMBER; optional subscale + reverse scoring. Answers
(`QuestionnaireResponse.Answers`) are keyed by the item's stable **`ItemKey` uuid**, never by row id, so
rewording never detaches answers (the same class of bug as the demographic one below). Once answered the
structure is locked (`ITEM_HAS_ANSWERS`/`OPTION_HAS_ANSWERS`/`SCALE_LOCKED`); wording stays editable;
"Dupliraj" makes a new version. The same questionnaire may be used by several steps (repeated measure).
Sub-scale and reverse flags are never sent to participants.

**Forms app** `forms-andrejkatin` (ports 4306 ng / 4316 API; **not a git repo yet, not deployed**): the
one participant-facing app for steps the platform renders itself — QUESTIONNAIRE, CONSENT, EXTERNAL_LINK.
Magic link only (`/link/:token`, token in the new `ProtocolStepLink` table so `SurveyAccessToken`'s CHECK
stayed untouched), shows only that step, errors `NOT_FOUND` 404 / `EXPIRED` 410 / `NOT_ACTIVE` 403 /
`ALREADY_COMPLETED` 409, applies the language resolved from the link (`translate.use`), title "BeyondAI"
(anti-priming: no instrument names anywhere, emails included). REI-40/Big Five/NASA-TLX/demographic steps
keep using their existing apps and tokens. Module apps only require `Research.ConsentPortalActive`.

**Engine** (`admin-dashboard-andrejkatin/server/protocol/engine.mjs`, `advanceParticipant`) is
idempotent: reconcile completion from the existing result tables (`Rei40Result`, `BigFiveResult`,
`TlxResult` 'Samostalna sesija', `DemographicResponse`, `QuestionnaireResponse`,
`Participant.ConsentGivenAt`), then send / schedule / wait for the first unfinished step. Triggers:
(1) forms app and the module hooks (`notifyProtocolEngine` in rei40, bigfive, demographics, NASA-TLX
`api/db/result.ts` + `server.ts`) call `POST /api/protocol-engine/advance` with header `X-Engine-Secret`
(`PROTOCOL_ENGINE_SECRET`; the forms app takes `PROTOCOL_ENGINE_URL` as the **base** URL, it appends the
path itself); (2) the daily Vercel cron `GET /api/cron/protocol-engine` (Bearer `CRON_SECRET`,
`vercel.json` `0 7 * * *` — Hobby allows only 2 crons and the project now uses exactly 2); (3) researcher
buttons. Emails use the generic template (`protocolStepEmail.mjs`), sender name
`EmailSenderName -> StudyDisplayName -> Name`.

**Admin UI**: nav for a PROTOCOL research = Protokol, Upitnici, Učesnici (`/protocol-participants`),
Uvoz učesnika (participants-only template), consent/demographic pages only if the protocol has those
steps, and Results entries only for step types present (new "Rezultati upitnika"). Participant progress
matrix + per-participant timeline with actions: start protocol (one / all not started), send now /
resend, copy live link, mark done (manual steps), skip. `server/protocol-progress/routes.mjs`
(`/api/admin/protocol-progress/:researchId/...`). Questionnaire results: `server/questionnaire-results/
routes.mjs` (`/api/admin/questionnaire-results/:researchId[/:questionnaireId[/export]]`, optional
`?stepId=`): raw table, per-item stats (Likert distribution, raw vs reverse-scored mean, number M/SD/min/
max, choice counts, text list), subscale scores (per-participant mean, group M and sample SD), CSV with
one column per item (`<wording> [<ItemKey first 8>]`) + `Subscale: X` columns. All role-guarded
(`hasMinRole` OWNER/COLLABORATOR write) and scope-checked like the other routes.

**Also fixed in this round**: the demographic-questions PUT used to delete and re-insert every question
(new ids), orphaning already-given answers keyed by id. It is now an upsert by id with 409 guards
(`answeredConflict` in the UI); the page's toggle reads "Polje za upis".

**Verified locally** in a throwaway Postgres (`p0-pg`, restored from the local DB; admin API, forms API
and Playwright all inside Docker — the real local dev DB container is unreachable from the host because a
foreign container, `tests-local-pg`, holds port 5433): Phase 0 11/11, Phase 1 backend 46/46 + UI 21/21,
engine/forms suite 58/58 (re-run green at the end), participant progress UI 22/22, questionnaire results
28/28 (subscale M/SD and reverse scoring checked by hand). Classic research 90 re-checked in the browser
after each phase: nav, Configuration, Participants page unchanged; protocol APIs refuse it.
`ng build --configuration production` is clean for admin-dashboard and forms.

**NOT done / to do before this reaches production (only when asked)**: back up Neon, then apply
`Sql/032_demographic_other_specify_fix.sql` and `Sql/033_research_protocol.sql` (both idempotent); create
a GitHub repo + Vercel project for `forms-andrejkatin` (env `DATABASE_URL`, `MAIL_RELAY_URL`,
`MAIL_RELAY_SECRET`, `PROTOCOL_ENGINE_URL`, `PROTOCOL_ENGINE_SECRET`; its `vercel.json`/`api/index.mjs`
follow the other apps); give the admin project `FORMS_APP_URL` + `PROTOCOL_ENGINE_SECRET`; set
`PROTOCOL_ENGINE_URL`/`PROTOCOL_ENGINE_SECRET` on survey-a, survey-b, demographics and NASA-TLX;
redeploy one app at a time (admin last). The Azure Code Review backend is not redeployed. Optional
later: a combined all-steps CSV per research, Code Review as a protocol step.

### Admin menu by phase; Study Builder removed (2026-10-27, local only)

The Study Builder wizard (`/study-builder`, "Kreator studije") is gone: it duplicated the Istraživanja page
and the Protocol page. New flow: the superadmin adds a research on **Istraživanja** (name, university, city,
country, description — no module switches); it is **always created as `FlowMode = 'PROTOCOL'`** (the page
sends `flowMode:'PROTOCOL'`, then selects the new research and opens `/protocol`); the researcher defines
the protocol there. Classic (PR-review) researches are only the pre-existing ones (1, 10, 90), unchanged.
The researches list gained a **Tip** column (`GET /api/admin/researches` now returns `flowMode`). Protocol
locking is unchanged (by progress: `PROTOCOL_LOCKED`), no backend change besides the list field.

The left menu is grouped by phase (same routes and visibility rules as before, only grouped):
Pregled · **Priprema** (protocol: Protokol, Upitnici, [Obrazac pristanka], [Demografski upitnik],
Konfiguracija; classic: Konfiguracija zadatka, [Obrazac pristanka], [Demografski upitnik], Konfiguracija) ·
**Sprovođenje** (Učesnici, Uvoz učesnika, [Eksperimentalne sesije], Kalendar) · **Rezultati** (as before) ·
**Administracija** (superadmin only: Istraživanja, Istraživači). `ConsentFormComponent`'s wizard-only
`hideHeader` input was removed with the wizard. Verified in Docker/Playwright against a throwaway DB copy
(16 checks: menu order for research 90 / a new protocol research / a scoped researcher, new research lands on
`/protocol` as PROTOCOL/GENERIC with legacy modules off, `/study-builder` renders nothing); production
build clean.

### Sheets app — Excel-like tables for a research (2026-10-27, local only — not committed or deployed)

New standalone app **`sheets-andrejkatin`** (`C:\Users\Andrej\Documents\sheets-andrejkatin`, ports **4307 ng / 4317 API**,
not a git repo yet, never deployed) that runs on its own like Code Review AI. A researcher designs ONE table
template per research (several sheets, each its own table); each participant fills their own copy through a
personal magic link; the admin dashboard shows status and exports to Excel. Stack: Angular 17 standalone +
ngx-translate (sr/en) + Express 5, cloned from `task-app-andrejkatin`'s skeleton; the spreadsheet engine is
**Univer** (`@univerjs/presets` + `preset-sheets-core` + `preset-sheets-data-validation`, Apache-2.0, v1.2).

**Opt-in and isolated**: `Research.UsesSheets` (default FALSE, `Sql/034_research_sheets.sql`, additive, applied to the
local DBs only). Nothing changes for any research until the toggle is switched on (admin → Konfiguracija → "Tabele",
shown for CLASSIC and PROTOCOL researches). New tables: `SheetWorkbook` (one per research: `Snapshot` = Univer layout
with merges/widths/header text, `Rules` = the single source of truth for options/required, `Version`), `SheetEntry`
(one per participant: sparse `Rows`, `Status` DRAFT/SUBMITTED), `SheetAccessLink` (own token table, 7-day links,
`SurveyAccessToken`'s CHECK untouched).

**Rules model** (`server/rules.mjs`, mirrored in `src/app/grid/grid-model.ts`): per **column** `{title, required,
options|null}` applying to every data row, plus per-**cell** exceptions `{options?, free?, required?}`. Header = the first
N rows (1..10) of a sheet; merges are only allowed there; below it the participant adds rows (data area = `headerRows + 500`
rows). Option values may not contain a comma (Univer's list validation is comma-joined). The server **re-validates every
save** with the same rules: value must be one of the offered options, rows only in the data area, and on submit every
started row must have all its required cells (`MISSING_REQUIRED`) plus at least one row (`EMPTY_ENTRY`).

**Participant behaviour** (`SheetGridComponent`, mode `fill`): header and structure are locked (Univer structure commands are
cancelled in `BeforeCommandExecute`), dropdown cells reject anything outside the list (Univer's own error dialog), required
columns get " *" on their header (in memory only), and **rows are entered in order**: while a started row is missing a
required cell the selection cannot leave that row (`sheet.operation.set-selections` and edit-start are cancelled; banner names
the row and the missing columns), otherwise only the next empty row opens (`computeRowGate`). Drafts autosave (debounced
700 ms → `PUT /api/link/:token/entry`); "Pošalji tabelu" asks for confirmation and locks the entry. Link errors:
`NOT_FOUND` 404 / `EXPIRED` 410 / `NOT_ACTIVE` 403 / `ALREADY_COMPLETED` 409. The participant's language comes from
`Participant.Language`; tab title "BeyondAI" (anti-priming).

**Researcher behaviour** (`DesignerComponent`, route `/research/:id` after `/login` with the normal admin email + password —
same `Researcher` table, same JWT shape, duplicated auth/scope/role code): own toolbar (Univer's toolbar is hidden: no
fonts/colours/borders) with Merge/Unmerge (header only), +/− column, header-row counter, a rules panel per selected
column/cell (required, options one per line, per-cell exception), "Pregled kao učesnik" (preview, nothing saved) and Save.
Row/column insert/delete go through the toolbar so the rules shift with the columns. Once any participant has an entry the
template is **locked** (`409 TEMPLATE_LOCKED`): only appending options is allowed (`PUT /api/research/:id/workbook/rules`,
`lockedRulesViolation`). OWNER/COLLABORATOR/superadmin write, VIEWER read-only.

**Admin dashboard** (`server/sheets/routes.mjs` at `/api/admin/sheets`, page `src/app/sheets/`, nav "Tabele" under
Sprovođenje when `usesSheets`): overview of participants (link valid/expired/none, entry none/draft/submitted), mint + email a
link for one participant or in bulk (generic `buildProtocolStepEmail`, sender `EmailSenderName → StudyDisplayName → Name`),
"copy link", read-only view of a participant's table, and **Excel export** (one worksheet per template sheet, header with its
merges, `ParticipantId` first column and `Status` last, one row per filled row). Env: `SHEETS_APP_URL` (default
`http://localhost:4307`). `study-config` GET/PUT gained `usesSheets`.

**Gotchas found while building**: Univer's CSS must be listed in `angular.json` `styles` (importing it from a lazy component
leaves the UI unstyled); `tsconfig.json` needs `paths` for `@univerjs/*/locales/*` (classic module resolution ignores the
package `exports`); selection/value changes are read from `CommandExecuted` (`sheet.operation.set-selections`,
`sheet.mutation.set-range-values`) because the `SelectionChanged` event did not fire; the sheet's `rowCount` must grow with the
header (`setRowCount(headerRows + 500)`) or data-validation ranges go out of bounds; a test hook (`window.__univerAPI`) exists
only when `localStorage['sheetsapp-e2e'] === '1'`. Production builds print "not ESM" warnings for Univer's dependencies
(harmless). Univer's UI language is en-US (no Serbian pack).

**Verified locally** (Docker: throwaway DB copy, API + Playwright in containers): Univer spike (toolbar hidden, merges/widths in
the snapshot, strict list validation, selection/edit blocking) 11/11; sheets API + rules 54 checks; researcher + participant
browser flow 36 checks (merge header, comma refused, required + list + cell exception saved, preview asterisks, order gating,
dropdown strictness, header not editable, autosave, template locks, reload restores draft, submit, already-submitted link);
admin integration 38 checks (toggle, links, 7-day expiry, bulk, VIEWER/outsider 403, entry view, `.xlsx` opened back and
verified incl. merges, page + nav + research 90 unaffected). `ng build --configuration production` clean for the sheets app and admin.

**Not done / out of scope**: git repo + GitHub + Vercel/Render deployment for `sheets-andrejkatin`, Neon migration
`034_research_sheets.sql` (backup first), several templates per research, prefilled/locked rows in the data area, formulas,
real-time collaboration, a "table" step in the protocol, Serbian translation of Univer's own UI. Added to the
`/start-study-apps` skill (together with the forms app).

### Sheets app — design pass: app-style controls + a real participant form (2026-10-27, local only)

After trying the first version the user asked for the editor to match the rest of the app (checkbox, radio, dropdown) and said
the participant does not need to see a literal Excel. Changes in `sheets-andrejkatin`:
- **Participant (and "Pregled kao učesnik") no longer use Univer.** New `FillTableComponent` (`src/app/fill-table/`) renders the
  template as a clean table: header from the snapshot with its merges (colspan/rowspan) and column widths, sheet tabs as pills,
  a "#" column, per-cell controls. Cells with offered values are `CellSelectComponent` (`shared/cell-select/`, same look as the
  admin `app-select` but its list is `position: fixed`, so a scrolling table never clips it; keyboard: arrows/Enter/Esc), other
  cells are plain inputs. **Rows open one after another**: only started rows plus the current one are rendered; the next row
  appears once every required cell of the current row is filled (same `computeRowGate` rules; the footer names the missing
  columns, empty required cells get a red tint, a tab shows a dot when its sheet has an unfinished row). Enter moves to the next
  cell / next row, a row can be removed (rows below move up). Autosave is debounced 700 ms (`rowsChange`), `getRows()` returns the
  clean sparse values. The server-side validation is unchanged. Univer is therefore only in the `designer-component` lazy chunk —
  participants do not download it any more.
- **Designer** keeps Univer (merge cells, widths, several sheets) but with `greenTheme`, a tinted header row, and the side panel
  rebuilt from the admin design system: `.toggle-switch` for "required", `.segmented-control` for the cell mode (like column /
  free input / own list), the admin `app-select` for the cell-required override, `app-options-editor` (`shared/options-editor/`)
  for the offered values — chips, Enter adds, pasting several lines adds all, × removes (values already saved cannot be removed
  while the template is locked), and an icon toolbar with a header-rows stepper. Shared control styles (`.text-input`,
  `.field-label`, `.btn-ghost--small`, toggle, segmented control, shadow tokens) were added to `src/styles.scss`.
- Verified in Docker/Playwright against a throwaway DB copy with the updated flow (`ui-sheets2.mjs`, 50 checks incl. chips,
  comma refusal, strict dropdown, rows opening in order, remove row, autosave, reload, submit, locked link), dark + light
  screenshots checked; production build clean.

### Research design, variables, groups and the study wizard (2026-10-28, local only — phase 1 of 3)

Plan: `C:\Users\Andrej\.claude\plans\create-a-claude-md-file-cozy-hinton.md`. A PROTOCOL research now carries a methodological frame
next to its step list: what kind of study it is, optional variables and participant groups. Phase 2 (an "experimental session"
step with task kinds Generic Task / Google Form / Sheets, plus a rules screen before the sheets table) and phase 3 (Code Review
as a task kind) are NOT built yet.

- **Isolation**: `Sql/035_research_design.sql` is additive. Every new route answers `400 NOT_PROTOCOL` for a CLASSIC research, so
  research 1/10/90 and the live pilot are untouched (verified: no design/group rows, no participant has a group).
  `Research.SetupComplete` defaults to TRUE; only a research made by the wizard starts FALSE.
- **Schema**: `ResearchDesign` (1:1; approach, subject structure, time dimension, factor structure, control condition, blinding,
  `AssignmentMode` MANUAL|RANDOM, hypotheses, notes — all optional, VARCHAR + CHECK), `ResearchVariable` (role INDEPENDENT/
  DEPENDENT/CONTROL/MODERATOR/MEDIATOR/COVARIATE, name, levels JSONB), `ResearchGroup` (name unique per research, `Weight` for the
  size ratio, `IsControl`), `GroupAssignmentRun` (method, seed, weights — a random draw is reproducible), and on `Participant`:
  `GroupId` (FK, ON DELETE RESTRICT), `GroupAssignedBy`, `GroupAssignedAt`, `GroupAssignmentRunId`.
- **Backend** (`admin-dashboard-andrejkatin/server/research-design/`, `/api/admin/research-design`, scope + OWNER/COLLABORATOR for
  writes): `GET/PUT /:researchId` (design + variables + groups in one document; groups are an upsert by id because participants
  reference them, deleting one that has participants is `409 GROUP_HAS_PARTICIPANTS`), `POST /:id/complete-setup`,
  `PUT /:id/participants/:pid/group` and `PUT /:id/group-assignments` (manual; `409 GROUP_LOCKED` once that participant's protocol
  has started), `POST /:id/randomize` (`preview:true` computes without writing). `randomize.mjs` is a pure function: seeded
  (FNV-1a + mulberry32) "largest deficit" allocation, so group sizes follow the weights (equal weights differ by at most 1, 2:1 gives
  14/7 of 21), existing group members are counted, only participants without a group are placed, the same seed gives the same result
  whatever order the ids arrive in.
- **Engine**: `advanceParticipant` refuses to start a participant who has no group when the research defines groups
  (`GROUP_REQUIRED`; `start-all` reports them as failed). The protocol is the same for every group — a group is a label for analysis.
- **Import**: the Participants sheet gets a `Group` column (strict dropdown from a hidden `_Groups` sheet, same pattern as
  `_GenericTasks`) only when the research has groups; applied only to brand-new participants (existing ones are skipped, as for
  Email/Language); an unknown name is a parse error client-side and "unknown" in the API result, not fatal.
- **Where the group shows**: participant matrix + timeline, a Group dropdown per row (disabled once started), a group filter, the
  questionnaire results table and CSV (Group column right after ParticipantId, only for researches with groups) and the sheets
  Excel export (trailing Group column). The old TLX / REI-40 / Big Five exports are unchanged on purpose.
- **Frontend**: `src/app/research-design/` (store + three section components + warnings + page `/design`, nav "Nacrt istraživanja"
  first under Priprema for PROTOCOL researches), `src/app/study-wizard/` (route `/study-wizard`, superadmin): 1 Basics (creates the
  research as PROTOCOL with `setupComplete:false`), 2 Type of study, 3 Variables (skippable), 4 Groups, 5 Protocol steps (the existing
  `ProtocolComponent` with a new `hideHeader` input), 6 Review → "Finish" sets `SetupComplete`. The Researches page now has a
  "Novo istraživanje" button instead of the inline form, an "Incomplete" marker and "Nastavi podešavanje" (reopens the wizard on step 2).
  Soft design warnings never block saving (e.g. an experiment without random assignment, between-subjects with fewer than 2 groups).
- **Not built (by decision)**: different steps per group, counterbalancing of condition order for within-subjects/crossover (the
  design records it, groups can stand for orders by hand), stratified randomisation.
- **Verified** against throwaway DB copies (Docker): `phase1-api-test.mjs` 62 checks (validation, upsert/locking, import, manual and
  random assignment incl. ratio + preview + seed, GROUP_REQUIRED, roles/scope, group in results CSV and sheets export, classic
  research untouched) and Playwright `ui-phase1b.mjs`/`ui-phase1c.mjs` (wizard end to end, /design, participants page with
  preview→confirm random draw, filter, locked dropdown, import template + upload with the Group column). `ng build` development
  and production clean.

### Experimental session step + rules screen before the sheets table (2026-10-28, local only — phase 2 of 3)

Second phase of the plan in `C:\Users\Andrej\.claude\plans\create-a-claude-md-file-cozy-hinton.md`. Phase 3 (Code Review as a task kind)
is NOT built: the dropdown shows "Code Review AI (uskoro)" and the server answers `TASK_KIND_NOT_AVAILABLE`.

- **`Sql/036_experiment_step_and_rules.sql`** (additive, idempotent): `StepType` CHECK gains `'EXPERIMENT'`; `SheetWorkbook.InstructionsSr/En`;
  `SheetAccessLink.RulesAcknowledgedAt` + `RulesAckHash` (SHA-256 of the exact text the participant saw). The acknowledgement lives on the
  link, not on `SheetEntry`, so reading the rules does not lock the template (it still locks at the first entry); re-minting a link
  (`ON CONFLICT ... DO UPDATE` of token/expiry only) keeps it.
- **Protocol step `EXPERIMENT`** (singleton; `server/protocol/routes.mjs`): `Config.taskKind` ∈ `GENERIC_TASK | GOOGLE_FORM | SHEETS | CODE_REVIEW`; the
  description for the participant is the step's existing email text (`EmailMessageSr/En`). `SHEETS`/`CODE_REVIEW` can only be *newly chosen* by a
  superadmin (`403 SUPERADMIN_ONLY_TASK_KIND`; re-saving a step that already has the kind is allowed for any OWNER/COLLABORATOR, so an owner can
  still edit the rest of the protocol); changing the kind once anyone started is `409 PROTOCOL_LOCKED`. Saving mirrors the kind into the old
  settings so the existing pages keep working: GENERIC_TASK → `TaskType='GENERIC'`, GOOGLE_FORM → `'GOOGLE_FORMS'`, SHEETS → `UsesSheets=TRUE`.
- **Engine** (`server/protocol/engine.mjs`): per kind it mints the right link — GENERIC_TASK: `SurveyAccessToken` type `GENERIC_TASK` →
  `TASK_APP_URL`; SHEETS: `SheetAccessLink` → `SHEETS_APP_URL`; GOOGLE_FORM: a `ProtocolStepLink` opened in the forms app. It never sends a link
  that would open an empty page: `NO_TASK_ASSIGNED` (participant has no `GenericTaskId`), `NO_FORM_URL`, `NO_WORKBOOK`. Completion: GenericTaskSubmission
  exists / SheetEntry SUBMITTED / the participant confirms the form in the forms app (`forms-andrejkatin` treats an EXPERIMENT+GOOGLE_FORM step as an
  external link whose address is `Research.GoogleFormsUrl`, read live). `task-app-andrejkatin` and `sheets-andrejkatin` now call
  `notifyProtocolEngine` after a submission (same helper as demographics/REI-40). The participant timeline shows the live link of an experiment step.
- **Rules screen** (`sheets-andrejkatin`): the researcher writes SR/EN rules in the designer (new panel section; `PUT /api/research/:id/workbook/instructions`,
  allowed even when the template is locked; the main Save persists it too). `GET /api/link/:token` returns the text in the participant's language
  (else the other one) and withholds snapshot/rules/rows until the rules are confirmed; `POST /api/link/:token/acknowledge` is idempotent (first time +
  hash kept); `PUT .../entry` and `POST .../submit` answer `403 RULES_NOT_ACKNOWLEDGED` until then. A table with no rules text opens at once, as before.
  Participant UI: new `RulesScreenComponent` (also used for the designer's "Pregled kao učesnik", which shows the rules first), status `rules` in
  `LinkAccessComponent`, a "Pravila" button to re-read them while filling. Admin "Tabele" page shows a Rules column and the time in the entry view;
  the Excel export gets a trailing `RulesAcknowledged` column only when the template has rules.
- **Admin UI**: the protocol editor offers "Eksperimentalna sesija" with a task-kind dropdown (restricted kinds hidden from non-superadmins), a
  "Podesi zadatak" link; the menu follows the step (Task configuration + Results "Zadaci ispitanika" for GENERIC_TASK, Tabele for SHEETS); the Task
  configuration page of a protocol research has no type dropdown; the import template of a GENERIC_TASK protocol gets the `GenericTask` column;
  the participants page explains `NO_TASK_ASSIGNED / NO_FORM_URL / NO_WORKBOOK`.
- **Not done**: grouping a Generic Task per group (idea: `ResearchGroup.GenericTaskId`), Code Review as a task kind (phase 3), CHECK/seed changes on Neon,
  deployment of forms/sheets apps.
- **Verified** on throwaway DB copies: `phase2-api-test.mjs` 61 checks (real admin + sheets + task-app + forms APIs, fake mail relay: validation, permissions,
  mirroring, locking, NO_* blockers, link emails, acknowledgement incl. hash/idempotence/re-mint, 403 before confirmation, engine hook completing steps,
  admin overview/entry/export, regression), Playwright `ui-sheets-rules.mjs` (designer panel, preview, participant flow in SR and EN, light theme),
  `ui-phase2-admin.mjs` (step editor, kind options per role, menu, import template). `phase1-api-test.mjs` (62) and the phase 1 UI tests still pass.

### Code Review AI as a protocol task kind (2026-10-28, local only — phase 3 of 3)

Last phase of the plan in `C:\Users\Andrej\.claude\plans\create-a-claude-md-file-cozy-hinton.md`. Decisions made with the user before building: review mode =
a default plus an optional per-group override; the PR is assigned **per participant** (Excel import or participants page); after the decision the existing
NASA-TLX + short post-session questionnaire flow stays (the step is done when it finishes); an Intro session is an optional switch, off by default.

- **`Sql/037_protocol_code_review.sql`**: `Participant.CodeReviewPrConfigId` (FK `ResearchPrConfig`, ON DELETE SET NULL). Everything else lives in the step's Config JSON:
  `{ taskKind:'CODE_REVIEW', defaultMode:'AI'|'REPORT'|'HYBRID', modeByGroup:[{groupId,mode}], includeIntro }`. Saving mirrors `TaskType='PR_REVIEW'` (+ `TracksParticipants`);
  only a superadmin can newly choose the kind; group ids are validated against the research; once any participant started, the whole Code Review config is locked (`409 PROTOCOL_LOCKED`).
- **Engine** (`server/protocol/engine.mjs`): `reviewPlan(step, participant)` gives the sessions (Intro=1 first if on, then AI=2 / Report=3 / Hybrid=4 from the group override or the default).
  Blockers before anything is sent: `NO_MODE`, `NO_PR_ASSIGNED`, `NO_INTRO_PR` (intro on but no `IsIntro` PR). Sending creates the `ParticipantSession` rows (PR = the participant's, Intro uses the research's
  intro PR as in the classic flow), mints a `CODE_REVIEW` token (effectively permanent, like the classic one) and emails `CODE_REVIEW_APP_URL/?link=<token>`. The step is done when every planned session is finished.
- **Code Review backend** (`StudyService.GetLoginStateAsync`): reads `Research.FlowMode`; the baseline (EEG) gate that blocks the second session is skipped for PROTOCOL researches only. Nothing else changed in C#; `dotnet test` 40/40.
- **NASA-TLX** (`api/db/session-finished.ts` + `server.ts` mirror): for a protocol research it notifies the engine after flipping `IsFinished` and answers `{ok, protocol:true}`;
  the post-session page then treats the Intro like any other session (back to the review app) instead of the classic "researchers will contact you" popup. The embedded TLX is the instrument,
  so a protocol with Code Review should not also contain a separate NASA-TLX step (hint in the editor, not enforced).
- **PR assignment**: Participants sheet `Task` column (strict dropdown from a hidden `_PrTasks` sheet, intro PR excluded; brand-new participants only), a PR dropdown per row on the participants page
  (`PUT /api/admin/protocol-progress/:rid/participants/:pid/pr-task`, `409 PR_LOCKED` once the step was delivered), start disabled without a PR, the participant page shows the PR, the review sessions and a link to
  the full participant page (`/participants/:id`, existing decision/chat/activity views).
- **Admin UI**: Code Review is a normal choice in "Vrsta zadatka" (the "uskoro" mark is gone) with a default-mode dropdown, one dropdown per group, the intro switch; Task configuration (the PR editor) is shown for it.
- **Not done**: a protocol-level results page for review decisions/chat (use the participant page), grouping the PR per group, counterbalancing, Neon migration/deployment.
- **Verified** on throwaway DB copies: `phase3-api-test.mjs` 42 checks (real admin API + the real .NET backend published to a temp dir + the built NASA-TLX server + fake mail relay: validation, roles, mirroring,
  import Task column, PR assignment/locking, blockers, session rows, link, link-login (AI/Hybrid/Intro→main), session-finished completing the step and sending the next one, classic baseline gate and `protocol:false`
  unchanged), Playwright `ui-phase3-admin.mjs` (editor, import template and upload, participants page), `phase1` (62) and `phase2` (61) API tests and the phase 2 admin UI test still pass; admin and NASA-TLX production builds clean.

### "Other" task kind and a visual wizard review (2026-10-28, local only)

- **Task kind `OTHER` ("Drugo (opisno)")** in the EXPERIMENT step, for a task the platform has no module for. The researcher describes it in the step's email text (required in
  both languages, `400` otherwise); the participant gets an email without a link, the step stays SENT and the researcher marks it done in the participant list (like the in-person step).
  Open to every OWNER/COLLABORATOR (not superadmin-only), it mirrors nothing into `Research.TaskType`, no menu entry follows from it. The step type `MANUAL` ("Korak uživo") already covered
  fully offline steps. **Not done**: the same free "Drugo" + text for the study design fields (approach, structure, ...) and variable roles.
- **Wizard review (step 6)** is now cards instead of a plain list: basics, study type (unspecified values muted), variables with role badges and level chips, groups with the size ratio and
  assignment mode, and a flow diagram of the protocol (`app-protocol-flow`, `src/app/protocol/protocol-flow.component.ts`): steps top to bottom, the wait on the connectors ("posle 3 dana",
  "kad ga ti pokreneš"), who acts (participant / researcher / only a message), task kind, Code Review mode per group. Verified in Docker/Playwright (`ui-review.mjs`, dark and light theme).

### Protocol editor autosaves; neutral consent/demographic templates (2026-10-29, local only)

- **No "Sačuvaj protokol" button.** `ProtocolComponent` sends every edit ~800 ms after the last change (`markDirty` → `autosave`). An edit that is not valid yet (message without text, link without
  address, "Drugo" without description ...) waits and the status line under the list says what is missing; the next edit retries. After a save the editor only copies the new step ids and
  participant counts onto the steps on screen (`adoptSavedIds`) — it does not reload the list, so typing is never overwritten and a second save does not duplicate a new step. Leaving
  the page inside the pause still saves (`ngOnDestroy`), closing/reloading the tab asks the browser to confirm (`beforeunload`), and the study wizard calls `flush()` before it reads the protocol back.
- **Neutral templates for protocol researches.** `seedDefaultsIfEmpty` (consent-sections and demographic-questions) now checks `Research.FlowMode`: a PROTOCOL research gets `GENERIC_CONSENT_SECTIONS`
  (purpose, voluntariness, confidentiality, contact — no study details, no contact address) and `GENERIC_DEMOGRAPHIC_QUESTIONS` (gender, age as free text, education) instead of the BeyondAI
  study's 12 sections / 12 questions. CLASSIC researches (1, 10, 90) still get the originals. The researcher edits them on the Consent form / Demographic questionnaire pages.
  Participants of a protocol research open consent in the forms app, which reads the sections from the DB only (it never seeds), so the seeding that matters is the protocol save.
  **Not changed**: `consent-andrejkatin` (classic flow) still has its own copy of the BeyondAI defaults and a fixed header with the study title and team — it is not used by protocol researches.
- Verified in Docker/Playwright (`ui-autosave.mjs`, 22 checks) and the wizard review test still passes; production build clean.

### Sheets app: formatted introduction page + no arrows/dashes in the preview (2026-10-29, local only)

- **The rules screen (introduction before the table) is now formatted text.** `sheets-andrejkatin` designer: the two textareas are gone; the panel shows "Napisano / Nema teksta" per language and an
  "Uredi" button that opens a large dialog (Serbian / English tabs) with a rich-text editor (`RichTextEditorComponent`, TipTap 2 on ProseMirror): normal text / heading / subheading, font (6 web-safe
  fonts), size (13-28 px), bold, italic, underline, strikethrough, text colour (8 colours that read on dark and light), bulleted and numbered lists, quote, left/centre/right/justify, link, clear formatting,
  undo/redo. Saving still goes through `PUT /api/research/:id/workbook/instructions` (the "Sačuvaj pravila" button, also allowed once participants started).
- **Stored as HTML, sanitized on every write and every read** (`server/rich-text.mjs`, `sanitize-html` pinned to 2.13.1 because 2.14+ needs a version of htmlparser2 that Node 20 cannot `require`): only the
  tags and CSS properties the editor can produce survive (p, br, strong/b, em/i, u, s, h2, h3, ul, ol, li, blockquote, hr, a with http/https/mailto, span; styles font-family, font-size 10-36 px, text-align, colour);
  scripts, handlers, `javascript:` links, positions etc. are dropped. Older plain-text rules are turned into paragraphs on read, an empty editor (`<p></p>`) is stored as no rules (NULL). The participant's
  `RulesAckHash` is now the hash of the sanitized HTML. The client has a second line of defence (`shared/rich-text/safe-html.ts`) and renders with `[innerHTML]` through a trusted result, because Angular's own
  sanitizer removes every `style` attribute. Content styles are the global `.rich-content` class (`styles.scss`), shared by the editor and the read-only view.
- **Arrows and dashes removed**: designer back link ("← Istraživanja" is now plain text), column-range badge ("A–C" is now "A:C"), the cell dropdown's default clear label, and the admin Tabele page's "—"
  fallback for a missing table title ("bez naslova"). The table preview strings themselves had none. **Not changed**: "→" in a few admin protocol links (e.g. "Podesi zadatak →", "Uredi obrazac pristanka →").
- Old test `ui-sheets-rules.mjs` (textareas) is obsolete; `ui-rich-rules.mjs` replaces it (26 checks: formatting through the toolbar, stored HTML, hostile markup, preview, participant view, legacy plain text, no arrows).
  `ui-sheets2.mjs` still passes; production build clean.

### Fully automated study with several sheet templates: groups x tasks, availability window, mail queue (2026-10-30, local only)

Goal (user's own study): 2 groups (control/treatment) x 2 tasks (A/B) = 4 different tables. The researcher imports participants, the platform draws group and
task, the researcher confirms, consent mail -> (consent) -> demographic mail -> (demographics) -> later "send the tables" -> every participant gets THEIR template,
which only opens inside the availability window. Plan file: `C:\Users\Andrej\.claude\plans\create-a-claude-md-file-cozy-hinton.md`. Migrations
`Sql/038_research_tasks_and_sheet_slots.sql`, `039_sheets_window.sql`, `040_email_outbox.sql` (additive, idempotent; applied to the **local** dev DB only; Neon not touched).
All new admin routes are PROTOCOL-only (`NOT_PROTOCOL` otherwise); research 1/10/90 are untouched.

- **Tasks as a second factor** (`ResearchTask`, `Participant.ResearchTaskId/TaskAssignedBy/At`; edited next to the groups on /design and in the wizard, step 4). `randomize.mjs`
  `randomizeStratified`: groups first (weights), then inside every group the tasks (weights, seed `${seed}:g${groupId}`), values already given are kept and counted.
  `research-design/assign.mjs` (`planAssignment`/`applyAssignment`/`summarize`) is used by the `/randomize` route (preview -> confirm with the same seed, `reset:true` re-draws only
  unstarted people a previous random run placed) and by the **import**: with `ResearchDesign.AssignmentMode = 'RANDOM'` the people a `POST /import` creates are drawn right away (Excel
  `Group` / new `ResearchTask` columns win), nothing is sent; the response has `autoAssignment` (seed, cells). `GroupAssignmentRun.Params` stores every input, so a run can be replayed exactly.
  Engine: `TASK_REQUIRED` (like `GROUP_REQUIRED`) when the research has 2+ tasks; `PUT /research-design/:rid/participants/:pid/task` (`TASK_LOCKED` after the start).
- **Participant list** (/protocol-participants): Task column + filter, group x task counts table, the button "Potvrdi raspored i pošalji (N)" (= `start-all`), "Ponovo nasumično" (reset), and
  for the experiment step "Pošalji „Tabela" svima koji su spremni (N)" -> `POST /protocol-progress/:rid/steps/:stepId/send-all` (only people whose earlier steps are done, `force` overrides).
- **Several templates per research**: `SheetWorkbook` is a slot (`GroupId`, `ResearchTaskId`, NULL = any; unique per research+slot; the old `UNIQUE(ResearchId)` is gone). `admin/server/sheets/resolve.mjs`
  `pickWorkbook`: exact (group,task) -> group only -> task only -> default, else `NO_TEMPLATE` (engine blocker, reported by send-all, never emailed an empty page). The sheets app API is by template id
  (`/api/research/:id/workbooks[/:wbId][/instructions|/rules|/duplicate]`), a template list page (`/research/:id`: create all missing combinations, copy, delete, `SLOT_TAKEN`), the designer
  (`/research/:id/workbook/:wbId|new`) has label + group/task selectors. Locking is per template. Admin Tabele page: Group/Task/Template columns, template filter, per-template export (`?workbookId=`),
  "export all" (one sheet per template, label prefix). A link left over from an old slot is removed when a new one is minted (`upsertSheetLink`).
- **Availability window** (`Research.SheetsOpensAt/ClosesAt`, one window for the whole research, set on the Tabele page, `PUT /api/admin/sheets/:rid/window`): the sheets `resolveLink` answers
  `423 NOT_OPEN_YET` / `410 CLOSED` (also for acknowledge, autosave, submit; "already submitted" wins over closed) with the times and the participant's `lang`; the participant sees "not open yet"
  (opens by itself when the time comes, shown in Belgrade time) or "time is over". Links may be mailed early; a closing time beyond a link's life extends it. The mail says when it opens instead of "valid 7 days".
  **Bug found and fixed**: browsers cached the 410/423 answers, so a reload showed "closed" after the window had opened; `/api/link` now sends `Cache-Control: no-store`.
- **Mail queue** (`EmailOutbox`, `server/email/outbox.mjs`): the protocol engine and the Tabele bulk send write to the outbox; `drainOutbox` sends at most `MAIL_DAILY_LIMIT` (default 90) per 24 h (all researches share the
  relay quota), retries transient failures (10, 20, 40 ... min, 6 attempts then FAILED), treats the relay's quota error as "wait 3 h, do not count the attempt". Drains: right after enqueue (`kickOutbox` via
  `waitUntil`), `GET /api/cron/mail-outbox` (Bearer `CRON_SECRET`), the daily protocol sweep, a 1-minute timer in local dev, and the researcher's "Pošalji sada" / "Pokušaj ponovo neuspele" (`/api/admin/mail-outbox/:rid`).
  `MAIL_OUTBOX_INLINE=true` makes enqueue wait for the drain (tests). Single-recipient sends (one link, invites) still go directly. **For production**: the free Vercel plan has only 2 daily crons (both used), so the main
  trigger is `admin-dashboard-andrejkatin/.github/workflows/mail-outbox.yml` (every 10 min; repo secrets `ADMIN_API_URL` and `CRON_SECRET`). 100 participants x 3-4 mails = 3-4 days on the free relay.
- **Verified** (throwaway DB copies, real servers): `auto3-test.mjs` 44 checks (the whole chain import -> consent -> demographics -> send tables, window, queue, cron), `auto2-test.mjs` 42 (templates, slots, engine,
  export, re-assignment), `auto1-test.mjs` (Docker/Playwright: draw on import, list, confirm, re-draw, locks, Excel import), `ui-templates.mjs` (sheets list/copy/delete/designer slots, window screens),
  `ui-auto4-admin.mjs` (send-all, queue bar, Tabele page, window), randomize unit tests; old suites adapted and green: phase1 (62), phase2 (61), `ui-sheets2`, `ui-rich-rules`, `ui-autosave`, `ui-review`.
  **Not re-run**: `phase3-api-test.mjs` (needs `dotnet` + the published backend; the only change it could feel is that engine mails now go through the outbox). `ui-sheets-rules.mjs` is obsolete.
- **Not done**: Neon migrations 038-040 + deployment of forms/sheets/task/demographics apps, the GitHub secrets, a "generate consent text from the research data" button (consent and demographics start from a neutral
  template, edited by hand), different protocols per group, per-group/per-participant windows, a protocol step that sends the table by date/time (the researcher sends it by hand).

### Sheets template page redesign (2026-10-30, local only)

- The list page of the sheets app (`/research/:id`, opened by the admin Tabele page button) is now left-aligned and self-explaining: a short "how a template is tied to a group and task" card, a **group x task grid** (existing template = click to edit, empty cell = "Napravi sablon" creates an empty template for exactly that slot and opens the designer), "create all empty (N)", the full list (edit / copy / delete) and a **"Novi sablon" form** (name, group, task, hints; a taken slot is refused with a message). Without groups/tasks there is no grid and the form has only a name.
- `authGuard` now sends `?returnUrl=` to `/login` and the login returns there, so the admin link lands directly on the list instead of on the researches page. Tasks and groups themselves are still defined in the admin dashboard on the "Nacrt istrazivanja" page (section Zadaci); a template is tied to a task by its group/task selectors (grid cell, new-template form or the designer toolbar). Test: `ui-tpl-page.mjs` (all pass).

### Research design: specific save errors (2026-10-30, local only)

- "Cuvanje nije uspelo. Proveri unos i pokusaj ponovo." on /design meant the server refused the whole document with a plain-text 400 (almost always an empty group/task/variable row left by "add"), and the store mapped every unknown error to the generic key. `ResearchDesignStore.save()` now checks blank names before sending (`EMPTY_GROUP_NAME` / `EMPTY_TASK_NAME` / `EMPTY_VARIABLE_NAME`), maps the server messages for names and weights, and the study wizard shows the same specific text. Test: `ui-design-errors.mjs`.

- **Weights removed from the UI (2026-10-30)**: groups and tasks no longer have a "size ratio" field on /design, in the study wizard or in its review; the random draw fills groups evenly. The `Weight` columns and the server code stay (default 1, so the draw is unchanged for equal weights); the design store sends weight 1 on every save, which also resets an older unequal weight. Tests: `ui-design-errors.mjs`, `ui-review.mjs` (the old `ui-phase1b.mjs` is obsolete in other steps too).

### Sheets participant view: no group name, header titles, example rows, wrap text (2026-10-30, local only)

- **The participant never sees the group.** The only group-bearing text they received was the template **title** (h1 and the rules screen): the grid/list "Napravi sablon" used to copy the internal label ("Control / Task A") into it. Now a new template gets the task name (or "Tabela") as its title, and the link API (`participantTitle()` in `sheets-andrejkatin/server.mjs`) replaces any title that contains a group name of the research by the task name, so older templates are covered too. The API sends no label or group data. The designer placeholders say the title is for the participant and the label is internal; the template list explains it (HOW_4).
- **Header titles**: header text is read from a Univer cell with `cellText()` (plain `v` or rich-text `p.body.dataStream`); the column titles kept in the rules now come from the lowest non-empty header cell of the column (a merged or empty cell below no longer blanks them). The designer warns (banner) when text sits **below the header rows** (the participant sees only the header rows) - the likely cause of "only columns A and D show" when the header-rows counter was lower than the rows the researcher typed in. Real keyboard typing of a 5-column header was verified to save and show correctly (`ui-header-typing.mjs`).
- **Example rows**: `SheetRules.examples` (up to 5 sparse rows `{col: text}`, validated in `server/rules.mjs`, shifted with column insert/delete, editable even when the template is locked because they are display-only). Researcher: panel section "Primeri" + dialog with one textarea per column. Participant: a labelled "Primeri" band under the header, the read-only rows (italic, tinted), a "Vas unos" band, then their own rows numbered from 1. Examples are not part of an entry or the Excel export.
- **Wrap text**: participant cells are auto-growing textareas (`shared/auto-grow.directive.ts`, a pasted line break becomes a space, Enter still moves on), dropdown cells and options wrap, headers wrap (the sticky header is now the `thead`, so wrapped multi-row headers stay aligned), and the designer header/example rows use Univer `setWrap(true)` so rows grow. Tests: `ui-participant-fixes.mjs` (32 checks), `ui-tpl-page.mjs`, `ui-templates.mjs`, `ui-sheets2.mjs`, `ui-rich-rules.mjs`.

- **Notes on header cells (2026-10-30)**: `SheetRules.notes` = `{"row,col": text}` (header cells only, up to 1000 characters, validated in `server/rules.mjs`, moved with column insert/delete, dropped when the header shrinks past them, editable also on a locked template like the examples). Designer: select a header cell, the panel shows "Napomena za ovo polje" plus a list of all notes of the sheet. Participant: a small "i" mark next to the title; the text shows in a fixed tooltip on hover, keyboard focus or tap (also in a screen-reader-only span). The note is one text, not per language (the header title is not per language either). Test: `ui-header-notes.mjs` (19 checks).

- **Gotcha (2026-10-30)**: "examples and notes vanish after saving" was a **stale sheets API process** (4317, started before `server/rules.mjs` learned `examples`/`notes`): the old `normalizeRules` silently drops unknown fields, so the designer showed them but the server never stored them (and copies were made from the stored rules). The Angular dev server hot-reloads, the Node API does not - restart it after changing `server.mjs` or `server/*.mjs` (`LOCAL_DATABASE_URL=...:5434/beyondai_dev npm run serve:api`, because `.env.local` points at the foreign 5433 container). `ui-persist.mjs` covers first save, save again, reopen, copy and a locked template. The "Kopiraj" button is hidden for a research without groups/tasks (there is no free slot to copy into).

- **The group must never be visible - preview fix (2026-10-30)**: the designer's "Pregled kao ucesnik" kept the editor bar on screen, which shows the template label and the "Za: <group> / <task>" selectors (the researcher reads a preview as the participant's view). In preview mode the bar now holds only "Pregled kao ispitanik" and "Nazad na uredjivanje" (no label, group, task, title field or research name). The designer also warns (red banner, non-blocking) when a group name of the research appears in something the participant reads: table title, introduction, column titles / offered values, examples / notes, sheet names. Verified on the real templates of the dev DB copy: link API JSON and rendered pages of all templates contain no group name, no label, no group/task ids. Test: `ui-nogroup.mjs` (22 checks).

### Task PDF: the written task is read in the platform (2026-10-30, local only)

- **Where it is defined**: each `ResearchTask` (research design page /design and wizard step 4, same `tasks-section` component) can carry one PDF: `Sql/041_research_task_pdf.sql` (`PdfFilename/PdfData BYTEA/PdfSize/PdfUpdatedAt`, additive, applied to the **local** dev DB only; Neon not touched). Admin API `PUT|GET|DELETE /api/admin/research-design/:rid/tasks/:taskId/pdf` (multer memory, up to 25 MB, must contain `%PDF-`, OWNER/COLLABORATOR write, any member reads, PROTOCOL research only). A task must be saved before it can take a PDF; the design-document save never touches the PDF columns; the document reports `hasPdf/pdfName/pdfSize` (never bytes).
- **What the participant sees** (sheets app): the introduction page now shows the rules text **and the task PDF** (viewer under the text); a task with a PDF but no rules text still gets an introduction ("Pregledao/la sam zadatak") that must be confirmed before the table opens (`RulesAcknowledged = (!text && !pdf) || acked`, the ack hash covers the rules text plus the PDF size). While working, a "Zadatak (PDF)" button opens the PDF again in a window over the table. API: `/api/link` returns only `hasPdf`; `GET /api/link/:token/task-pdf` serves the participant's own task (their `ResearchTaskId`, else the template's) inline as `task.pdf` (the original file name never leaves the admin), no-store, same link/expiry/window checks (410/423), readable before the rules are confirmed. The designer's "Pregled kao ucesnik" shows the same through `GET /api/research/:id/workbooks/:wbId/task-pdf` (researcher login).
- **Viewer**: `shared/pdf-viewer` (pdf.js, `pdfjs-dist@3.11.174`, loaded on demand as a ~300 kB chunk, worker kept as a copy in `src/assets/pdfjs/pdf.worker.min.js` (`scripts/copy-pdf-worker.mjs`, run by postinstall / `npm run pdfjs:sync`)): one canvas per page, width-fit with zoom steps, lazy drawing, "open in a new window". No text layer (text cannot be selected). A CommonJS bundle arrives under `default` of the dynamic import.
- **Gotcha**: restart the sheets API (4317) and the admin API (4312) after pulling this (new routes); Node servers do not hot-reload. Tests: `ui-task-pdf-admin.mjs` (25), `ui-task-pdf-sheets.mjs` (28), `ui-task-pdf-preview.mjs` (8).
- **Bug (2026-10-30): "PDF nije mogao da se ucita" on the dev server.** The worker was first added through an `angular.json` assets glob; a running `ng serve` does not pick up angular.json changes, so `/pdfjs/pdf.worker.min.js` was a 404 there while the production-build tests passed. Moved to `src/assets` (served immediately, no restart) and verified against a real dev server (`dev-pdf-check.mjs`). Lesson: check UI features on the dev server too, not only on a fresh build.
- **Full-window reader (2026-10-30)**: with a task PDF the introduction is no longer a centred card: `RulesScreenComponent` renders `.rs-full` (height = window minus the 60 px app header, edge to edge): a bar with the title, "Pravila"/"Sakrij pravila" (the rules text is a collapsible block above the PDF), **"Otvori u novom tabu"** and the primary **"Pročitao/la sam, nastavi na tabelu"** ("Nastavi na tabelu" when there is no rules text), then the PDF filling the rest (`PdfViewerComponent` `fill` mode, pages at most 1000 px wide at 100%, no page scroll, works at phone width). The window over the table ("Zadatak (PDF)") is up to 1400 px wide. The designer preview uses the same reader (`--rs-height: calc(100vh - 250px)`). Without a PDF the old card is unchanged.
- **Not done**: Neon migration 041 and deployment of the sheets app; a text layer / search inside the PDF; PDF per group (it is per task, so every group of a task sees the same file).

### Termini u eksperimentalnoj sesiji: učesnik, grupa ili svi; online ili uživo (2026-11-02, local only)

- **Šta**: u PROTOCOL istraživanju se unutar eksperimentalne sesije (dan u kalendaru) zadaju **termini**. Termin ima jedno vreme (+ trajanje 5-480 min), tip **Online** (link sastanka je opcion, http/https)
  ili **Uživo** (lokacija je obavezan tekst), publiku **jedan ili više učesnika / cela grupa / svi** i opciono korak protokola. Za 1 na 1 se pravi po jedan termin za svakog. Stari tok zakazivanja
  po sesiji Intro/AI/Report (`ParticipantSession.ExperimentalSessionId`) važi samo za CLASSIC istraživanja (1, 10, 90 i pilot) i nije dirnut; nove rute odbijaju CLASSIC sa `NOT_PROTOCOL`.
- **Šema** `Sql/042_session_slots.sql` (aditivno, primenjeno samo na **lokalnu** bazu): `SessionSlot` (vreme, tip, link/lokacija, `AudienceType`, `GroupId` ON DELETE RESTRICT, `ProtocolStepId` ON DELETE SET NULL,
  napomena, tag, Google događaj) i `SessionSlotAttendee` (`ParticipantGuid`, ne goli `ParticipantId`). Publika se razreši pri pravljenju termina i upiše; novi član grupe se dodaje dugmetom
  "Dodaj nove članove grupe" (ništa se ne menja tiho). Usput dodata kolona `ParticipantSession.GoogleCalendarEventUrl` (kod ju je koristio, a migracije nije bilo).
- **Backend** (`admin-dashboard-andrejkatin/server/session-slots/`, `/api/admin/session-slots`, poseban router): `GET|POST /:experimentalSessionId`, `PUT|DELETE /slot/:id`, `POST /slot/:id/attendees`
  (izabrani ili `syncGroup`), `DELETE /slot/:id/attendees/:guid`, `PUT /slot/:id/notes-tags`. Greške: `INVALID_URL`, `LOCATION_REQUIRED`, `GROUP_REQUIRED`, `UNKNOWN_GROUP`, `NO_ATTENDEES`,
  `ALREADY_SCHEDULED {conflicts}` (isti učesnik, isti korak; `skipConflicts:true` preskače zauzete). Pisanje OWNER/COLLABORATOR, čitanje svi članovi.
  Google kalendar: jedan događaj po terminu sa svim pozvanima koji imaju mejl (`slot-calendar.mjs`, `buildSlotEvent`); događaj nosi samo labelu sesije, link ili lokaciju. **Interna napomena, nazivi
  koraka i grupa ne idu u poziv** (gosti su učesnici). `googleCalendar.mjs` `createEvent/updateEvent` dobili opciona polja `location/description/summary/attendeeEmails`. Pomeranje dana (`PUT /:id`)
  pomera i događaje termina, brisanje dana briše termine (CASCADE) i njihove događaje, `reminderJob` broji i termine, brisanje grupe koja je meta termina je `409 GROUP_HAS_SESSIONS`.
  `GET /experimental-sessions` vraća `slotCount`, `GET /:id` vraća `flowMode`; matrica učesnika vraća `nextSlot`, vremenska linija učesnika `slots`.
- **UI**: detalj sesije u PROTOCOL istraživanju prikazuje `SessionSlotsComponent` (`src/app/experimental-sessions/session-slots/`) umesto tabele i kartice "Dodeli"; modal "Novi termin" (vreme, trajanje,
  Online/Uživo, publika, korak, pregled "Biće pozvano: N, bez mejla: M"), kartice termina (izmena, čipovi pozvanih sa uklanjanjem, dodavanje, oznaka, brisanje), lista i kalendar broje termine, lista učesnika
  pokazuje "Termin <datum vreme>", stranica učesnika "Termini". Prevodi `SESSION_SLOTS.*`.
- **Verifikovano** (Docker, kopija baze): `slots-test.mjs` 71 provera (validacije, tri vrste publike, konflikti po koraku, izmene, dodavanje/uklanjanje, `syncGroup`, uloge, `NOT_PROTOCOL`, brisanje i kaskada,
  `buildSlotEvent`), Playwright `ui-session-slots.mjs` (modal, Online/Uživo, publika, kartice, telefon, tamna i svetla tema, klasično istraživanje ima staru karticu), `phase1-api-test.mjs` 62.
  **Napomena**: `phase2-api-test.mjs` povremeno pada (21/7 ili 38/1: mejl za korak SHEETS stigne posle provere), isto i kada je novi ruter isključen, dakle ranije postojeća trka u testu, ne ova izmena.
  Google događaji nisu probani uživo (nema povezanog naloga u testu), proveren je samo sadržaj događaja.
- **Nije urađeno**: pojedinačno vreme po učesniku pri grupnom zadavanju, slanje poziva preko platforme umesto Google-a, automatski Meet link, Neon migracija 042, deploy. Restartuj admin API (4312) posle povlačenja.

### Formatirani tekst u sekcijama informisanog pristanka (2026-11-02, u produkciji)

- Svaka sekcija pristanka (admin stranica "Obrazac pristanka") se uređuje u pravom editoru (TipTap, isti kao u sheets aplikaciji, bez izbora fonta/veličine): običan tekst / naslov / podnaslov,
  podebljano, kurziv, podvučeno, precrtano, boja, tačke i numerisana lista, citat, poravnanje, link, poništi/ponovi. Naslov sekcije i tekst uz polje za saglasnost ostaju običan tekst.
- Telo sekcije se čuva kao **HTML**, očišćen na svakom upisu (`admin-dashboard-andrejkatin/server/rich-text.mjs`, `sanitize-html` 2.13.1, isti kao u sheets) i na svakom čitanju
  (admin GET, `consent-andrejkatin/server.mjs`, `forms-andrejkatin/server.mjs`; po jedna kopija `server/rich-text.mjs` u sva tri). Stari čist tekst se pri čitanju pretvara u pasuse, pa se
  ništa nije migriralo. Prazan editor (`<p></p>`) se odbija (`400`), granica je 40000 znakova HTML-a. Klijent ima drugu liniju odbrane (`safe-html.ts`) i prikazuje preko `[innerHTML]`
  sa `bypassSecurityTrustHtml` (Angularov sanitajzer bi uklonio style atribute); stilovi sadržaja su globalna klasa `.rich-content`.
- Prikazuje se u admin pregledu, u consent aplikaciji (klasični tok) i u forms aplikaciji (korak CONSENT protokola). Šema nije menjana.
- Verifikovano: `rich-consent-api.mjs` 12 provera (sanitizacija, stari tekst, prazno, predugo), Playwright `ui-rich-consent.mjs` 13 provera (editor, čuvanje, forms stranica), produkcijski
  build sva tri frontenda; objavljeno na Vercel (admin, consent, forms), produkcijski API odgovara. Restartuj lokalne API-je posle povlačenja (stari procesi ne vide novi kod).

### Sheets: uvod, tajmer, predaja; brend po istraživanju; rad bez interneta (2026-11-03, local only)

- **Jezik iz Admina u Sheets**: link "Otvori editor" na stranici Tabele nosi `?lang=sr|en`; `sheets-andrejkatin` ga čita pri pokretanju (`app.component.ts`) i pamti (`sheetsapp-lang`).
- **Uvodni ekran** (`RulesScreenComponent`): svaki ispitanik prvo vidi pravila ili podrazumevani tekst, vreme (do kada je otvoreno, trajanje tajmera) i dugme "Počni zadatak"; PDF zadatka se otvara dugmetom tek kad je tabela otvorena. Server: `RulesAcknowledged = RulesAcknowledgedAt != null` za sve.
- **Tajmer** (`Sql/043_sheets_timer.sql`, `Research.SheetsTimerMinutes`, `SheetEntry.IsTimedOut`): počinje na "Počni zadatak"; odbrojavanje po satu servera; na nuli se tabela predaje automatski (`submit` sa `timedOut:true`, prihvaćeno tek kad je vreme stvarno isteklo); server dodatno sam predaje ostatak 15 s posle isteka (lazy finalize u `resolveLink`). Admin: polje uz prozor dostupnosti, status "isteklo vreme", trajanje, Excel kolone `StartedAt/SubmittedAt/DurationMin/TimedOut`. Dugme "Završi i predaj zadatak" gore i ispod tabele.
- **Brend po istraživanju** (`Sql/044_branding_toggle.sql`, `Research.ShowBeyondAiBranding`, default TRUE): prekidač u Konfiguraciji (`study-config` GET/PUT, polje je obavezno u PUT-u). Isključeno: mejlovi učesnika nose "Empirical Software Engineering Platform" (ili eksplicitni `EmailSenderName`) bez kontakt linije u podnožju (`server/email/branding.mjs` `resolveBranding`, ista kopija u admin/consent/rei40/bigfive; sedam builder-a primaju `hideContact`), a aplikacije učesnika (consent, forms, sheets, task-app, demographics, REI-40, Big Five, NASA-TLX, Code Review) nemaju ni logo ni naziv, naslov taba je neutralan, ikona neutralna. Svaki link odgovor nosi `showBranding`; `BrandingService` po aplikaciji (isti kod, sessionStorage `brand-visible`) drži zaglavlje praznim dok odgovor ne stigne na `/link/…`, pa brend ne "bljesne". NASA-TLX je prerenderovan: serverski HTML nikad ne nosi brend. Admin i Sheets editor zadržavaju logo (ulogovan istraživač uvek vidi logo). Stranice greške (isteklo, već popunjeno) znaju flag samo gde ga server šalje uz grešku; ostale su bez loga. Kontakt adrese u tekstovima sadržaja (pristanak, "pristup") se ne diraju.
- **Rad bez interneta u tabeli** (`sheets-andrejkatin`): unos se pri svakoj izmeni upisuje u `localStorage` (`sheets-draft:<token>`, `DraftStoreService`) pa tek šalje, jedan zahtev po jedan, samo najnoviji snimak, sa ponavljanjem (2 s do 30 s) i na `online` događaj; traka "Nema internet veze"; osvežavanje bez veze otvara tabelu iz lokalne kopije (ručni service worker `src/sw.js`, mrežom prvo, ukešira samo ono što je stranica učitala); "Završi" bez veze se pamti i šalje po povratku; tajmer radi lokalno i `submitTimedOut` ponavlja na 3 s; ako server već zaključa tabelu (kasni povratak), ostaje Download lokalne kopije. Download: CSV (UTF-8 BOM, jedan fajl po listu) i XLSX (jedan radni list po listu, spajanja zaglavlja) bez biblioteke (`grid/export.ts`, ručni OOXML u ZIP-u). `ng serve` ne pokupi promenu `angular.json` assets: restartuj ga da bi služio `/sw.js`.
- Neon: migracije 043 i 044 nisu primenjene (samo lokalna baza), ništa nije deploy-ovano.
- Verifikovano: `brand-emails-unit.mjs` 77 provera (sedam builder-a, stari mejl identičan), `ui-brand.mjs` 79 (admin prekidač, svi link odgovori, mejlovi preko lažnog relay-a, zaglavlje i tab u svih devet aplikacija sa uključenim i isključenim brendom), `ui-offline.mjs` 26 (produkcijski build, `setOffline`: rad, osvežavanje, povratak veze, predaja bez veze, tajmer, kasni povratak, CSV/XLSX pročitan nazad), `ui-timer.mjs`, `ui-intro-lang.mjs`; `dotnet test` 40/40; `tsc` čist u svim dodirnutim aplikacijama.

### Šifre učesnika i pregled posle uvoza (2026-11-03, local only)

- `Sql/045_participant_code.sql`: `Participant.ParticipantCode` (VARCHAR 8, jedinstvena po istraživanju: parcijalni indeks `UX_Participant_ResearchCode`). Nasumičan četvorocifreni broj 1000-9999, bira se iz slobodnih (`server/participants/code.mjs`, `assignParticipantCodes`); ko već ima šifru nikad ne dobija novu.
- Uvoz (`POST /api/admin/participants/import`) daje šifru svakom novom učesniku i vraća `overview` (ID, šifra, grupa, zadatak za upravo uvezene, posle nasumične raspodele) i `codes`; rezultat uvoza prikazuje tabelu "Pregled uvezenih učesnika". Ranije uvezeni učesnici dobijaju šifre dugmetom "Dodeli šifre (N)" (`POST /participants/assign-codes`; 409 `CODES_EXHAUSTED` ako nema dovoljno slobodnih). "Preuzmi ključ" (`GET /participants/code-key`) daje CSV: ParticipantId, Code, Group, Task.
- Kolona "Šifra" je u obe liste učesnika i u detalju; kolona `ParticipantCode` (odmah posle `ParticipantId`) ili `Code` ulazi u izvoze samo za istraživanje koje ima šifre (TLX/REI/BigFive CSV, generički izvoz rezultata, rezultati upitnika, Excel tabela); ostali izvozi ostaju istog oblika. Zajednička komponenta `app-participant-codes-actions`.
- Verifikovano: `codes-test.mjs` 29 provera. Neon migracija 045 nije primenjena.

### Termini prate grupu, rad unutar termina, komentari, statistika na Pregledu (2026-11-07, local only until migration 052 is applied to Neon)

- **Članstvo termina prati grupu**: `server/session-slots/membership.mjs` `syncSlotMembership(sql, researchId, {calendar})` (idempotentno, dva SQL izraza): GROUP termin sadrži tačno članove grupe, ALL termin sve iz istraživanja, PARTICIPANT termin ostaje ručan.
  Poziva se pre čitanja (lista termina, `/work`, `loadMembers`, checklista, matrica učesnika) i odmah posle promene grupe (uvoz, ručna dodela, nasumična raspodela; tada i osvežavanje Google događaja u pozadini, `calendar-sync.mjs`).
  Ručno dodavanje/uklanjanje na GROUP/ALL terminu: `400 MEMBERSHIP_FOLLOWS_GROUP`; `syncGroup` i dugme „Dodaj nove članove“ ne postoje. Provera sukoba po koraku (`ALREADY_SCHEDULED`) važi samo za PARTICIPANT termine.
- **Rad unutar termina**: svaki polaznik u `GET /session-slots/:id` nosi `work` (najnoviji događaj iz `loadWorkEvents` čiji je beogradski dan jednak danu sesije, ili null = nije otvorio), termin nosi `workSummary`.
  Kartica „Rad na zadatku“ u PROTOCOL istraživanju postaje „Rad van termina“ (samo ljudi koji nisu ni u jednom terminu sesije, `/work` vraća `guid`) i krije se kad je prazna. Termini i kartica se osvežavaju na 30 s.
- **Komentari** (`Sql/052_session_slot_comments.sql`, `SessionSlotComment`: jedan nivo odgovora, autor SET NULL, stara `SessionSlot.Notes` prebačena u prvi komentar, kolona se više ne piše): `POST /slot/:id/comments`, `PUT|DELETE /comment/:id` u `session-slots/routes.mjs`.
  Pišu i odgovaraju svi članovi istraživanja (i VIEWER); uređuje samo autor; briše autor ili OWNER/superadmin (brisanje glavnog briše odgovore). Odgovor šalje obaveštenje autoru roditelja (`SLOT_COMMENT_REPLY`). Bilješka iz dijaloga „Novi termin“ postaje prvi komentar.
  Oznaka: `PUT /slot/:id/tags` (zamenjuje `notes-tags`), prikaz kao bedž (`.tag-chip` je sada u globalnom `styles.scss`). Frontend: `slot-comments` komponenta (avatar preko `fetchAvatarObjectUrl`, inicijali kao rezerva).
- **Pregled za PROTOCOL istraživanja**: `server/overview-stats/routes.mjs` (`GET /api/admin/overview-stats/:researchId`, `NOT_PROTOCOL` za klasično): učesnici (počelo/završilo, po grupi/zadatku), tok protokola po koracima, rad (radi sada, predalo, isteklo vreme, prosek/medijana/min/max, po grupi i zadatku, prosečan broj redova u tabeli),
  srednje vrednosti podskala upitnika (`questionnaireSubscaleSummary` izvezena iz `questionnaire-results`), popunjen demografski upitnik. Pregled osvežava na 30 s. Klasični Pregled nepromenjen (PR_REVIEW grafici dodatno zaštićeni sa `!isProtocol`). Test učesnici se računaju kao i u pločici „Učesnici“.
- **ZIP prozorčić**: uklonjene beleške o privatnosti i „do minut“; ostaje kratak status („Pripremam fajlove…“ / „Prevodim…“). Poruka „Prevod nije uspeo“ je ranije bila posledica slanja parametra `temperature`, koji novi modeli odbijaju (uklonjeno; greška Anthropic API-ja se sada upisuje u log).
- Verifikovano: `slots-members-test.mjs` (39 provera: članstvo, rad, komentari, uloge, obaveštenje, statistika), Playwright `ui-slots-comments.mjs` (kartice, komentar i odgovor, bedž, VIEWER, Pregled, ZIP prozorčić), `session-work-test`, `slot-checklist-test`, `zip-translate-test`; `ng build` development i production. Stari `slots-test.mjs`, `ui-zip-modal.mjs` i `ui-session-checklist.mjs` su zastareli (očekuju ručnu sinhronizaciju grupe, paragraf o privatnosti, odnosno karticu rada za osobe u terminu).
- **Nije urađeno**: Neon migracija 052 i deploy (po odobrenju), obaveštenje svim članovima za svaki novi komentar, izuzimanje test učesnika iz statistike. Restartuj admin API (4312) pomoću `node --env-file=.env.local` posle povlačenja.

### EEG uživo: kolege prate signal sa drugog laptopa (2026-11-08, local only — nije commit-ovano ni objavljeno)

Nova stranica admin portala **EEG uživo** (`/eeg-live`, meni Sprovođenje) prikazuje kvalitet signala po elektrodi (shema glave sa 5 elektroda, boja + reč, ukupan procenat, baterija) i snagu po opsezima po elektrodi uživo (jedna linija po elektrodi, izbor opsega i prozora 30 s / 1 min / 2 min),
uz engagement / cognitive load / frontalnu asimetriju. Radi samo kad se portal pokrene na laptopu sa recorderom, a kolege ga otvaraju iz browsera preko IP adrese tog laptopa u istoj mreži; na Vercelu stranica kaže da nije dostupna. Uputstvo: `admin-dashboard-andrejkatin/docs/eeg-live-lan.md`.

- **Tok**: Cortex -> C# recorder (`C:/Users/Andrej/source/repos/EmotivEEG_DataCollecting`) --ws--> admin API (`ws://localhost:4312/api/admin/eeg-live/ingest`) --ws--> browser (`/api/admin/eeg-live/ws`, kroz `ng serve` proxy, pa kolegi treba samo port 4302).
- **Recorder** (novi `LiveForwarder.cs`, izmenjen `Program.cs`, nije commit-ovano u njegovom repou): `ReceiveMessages` je razdvojen na prijem + `ProcessMessageAsync` (ista CSV logika), kuka pre `isRecording` šalje `pow` i `dev` okvire, a status (snima se, učesnik, faza, headset) na svake 2 s. Ograničen red (64, odbacuje najstarije), ponovno povezivanje sa backoff-om, nikad ne baca izuzetak;
  uključuje se samo uz `EEG_LIVE_SECRET` (bez nje ponašanje je kao pre). `EEG_SIMULATE=1` šalje sintetičke okvire bez Cortex-a. Kontrolni API na 5900 (koriste ga Code Review backend i NASA-TLX, samo `marker` i `stop`) i CSV format (29 kolona, isti marker red) nepromenjeni; proveren rad recordera dok admin API ne radi i samopovezivanje kad se vrati. Tok `eq` nije dodat (dev nosi kvalitet po elektrodi).
- **Admin API** (`server/eeg-live/`): `hub.mjs` (ws `noServer`, ingest samo sa loopback adrese uz `x-eeg-live-secret` = `EEG_LIVE_SECRET`; gledaoci šalju JWT kao prvu poruku, 4401 / 4403; ring bafer ~130 s; stanje svake sekunde), `state.mjs` (tumačenje okvira, `computeIndices` izvezen iz `eeg/insight5.mjs`), `routes.mjs` (`GET /api/admin/eeg-live/status`, na Vercelu `available:false`; u `ALLOWLIST` audita).
  Učitava se samo u bloku `if (!process.env.VERCEL)` u `server/index.mjs` (dinamički import); `ws` je sada eksplicitna zavisnost. Pristup: superadmin ili član istraživanja sa `UsesEeg` i `EegDeviceType = 'Emotiv Insight 5'` (uloga samo za čitanje je dovoljna).
- **Frontend**: `src/app/eeg-live/` (servis sa ponovnim povezivanjem, stranica, `head-quality`), `shared/live-line-chart` (Chart.js se ažurira u mestu, prekid podataka > 1,5 s prekida liniju), signali `usesEeg`/`eegDeviceType` u `StudyConfigStoreService`, `src/proxy.conf.json` dobio `"ws": true`, `npm run start:lan` (`ng serve --host 0.0.0.0`), i18n `EEG_LIVE.*`.
- **Za pokretanje**: `EEG_LIVE_SECRET` je u `.env.local` (generisana), istu vrednost treba postaviti u okruženju recordera; pravilo Windows Firewall-a za TCP 4302 (privatna mreža); `npm run serve:api` + `npm run start:lan`.
- **Nije proveravano sa pravom opremom**: redosled i značenje polja iz `dev` poruke (kontakt po elektrodi + ukupan procenat) pročitani su iz koda recordera; admin API pri prvoj `dev` poruci ispiše `[eeg-live] first dev message: [...]` za proveru. Druga fizička mašina nije korišćena, test je išao preko stvarne LAN adrese (192.168.x.x) iz Playwright-a.
- **Gotcha**: lokalna Docker baza je povremeno nedostupna preko `localhost` (IPv6 visi), a radi preko `127.0.0.1`; ako API na 4312 visi na upitima, pokreni ga sa `LOCAL_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5434/beyondai_dev`. Windows HttpListener (port 5900) u `netstat` pokazuje PID 4 (System), recorder se traži po komandnoj liniji.
- Verifikovano: `eeg-hub-test.mjs` (25 provera: tajna, loopback, auth 4401/4403, istek tokena, tumačenje = `computeIndices`, istorija, zamena recordera, bafer), Playwright `ui-eeg-live.mjs` preko LAN adrese (17 provera: meni, ws kroz proxy, stanje, kvalitet po elektrodi, grafikon se menja, prekid recordera, odbijen pristup, tema); `npm run audit:scope` 37/37; `ng build` production; Vercel status ruta `available:false`.
- **Van opsega**: sirovi EEG talas, čuvanje uživo podataka, upravljanje recorderom sa portala, HTTPS/wss, deploy.

### Programerski zadaci, faza 0: probna izvodljivost C# u browseru (2026-11-08, nije commit-ovano)

Plan: novi modul „Programerski zadaci“ (aplikacija za učesnika + stranice u adminu, kao Sheets): provera sintakse uživo, Run kao konzolna aplikacija, testovi, telemetrija, bez AI-ja u radu učesnika, izvršavanje u browseru učesnika (bez Docker-a, radi i na Vercelu), prvi jezik C#, Java kasnije. Detalji i merenja: `docs/code-runner-spike/README.md`.

- **Odluka: GO**, ali sa sopstvenom netrimovanom izgradnjom hosta. Gotov `@wasmsharp/core` je trimovan (kompajlira se samo 60/85 uobičajenih poziva, nema `Console.Write`/`ReadLine`, `$"{x:F2}"`, LINQ `Average`...); netrimovan build istog (Apache-2.0, mali) C# hosta radi sa .NET 10 SDK bez `wasm-tools` workload-a i prolazi sve realne pozive.
- Merenja: preuzimanje 19,4 MB gzip / 17,1 MB brotli (samo engleski), inicijalizacija ~6 s, prvo pokretanje 3,7 s, kasnija 70 ms, dijagnostika sintakse 59 do 129 ms sa tačnom pozicijom, beskonačna petlja se prekida `worker.terminate()`.
- Za izgradnju: `dotnet publish` (izvori hosta + `WasmSharp.Core.Untrimmed.csproj`), pa `esbuild` sa loaderom `file` za `.dll/.wasm/.dat` (dotnet.js ih statički uvozi) i sopstveni worker bez `comlink`/`unpkg` (stranica poseduje Worker i može da ga prekine).
- Za sopstveni host (faza 1): ulaz `run(code, stdin)` (umesto `[ModuleInitializer]` trika), `Main()` sa i bez `args`, hvatanje `Console.Error`, ograničenje ispisa, `Environment.Exit`. Izvor se održava sami; paket se ne koristi direktno.
- Sistem je blokirao prvi pokušaj `dotnet publish` nad kloniranim repozitorijumom (tuđe build skripte); korisnik je izričito dozvolio, a izgradnja je rađena iz čistog foldera sa samo C# izvorima i našim minimalnim csproj-om.
- Nije izmereno: ponašanje na pravom CDN-u (Vercel), memorija na slabijim računarima, Safari/Firefox, `Task`/`Thread` na više niti (WASM je jednonitni).
- **Sledeće**: faza 1 (šema 053, `code-andrejkatin` aplikacija, admin šabloni, motor protokola) po planu, uz sopstveni host.

### Programski zadaci: C# u pregledaču učesnika (2026-11-08, local only; migration 053 i deploy čekaju odobrenje)

- **Aplikacija učesnika** `code-andrejkatin` (`C:\Users\Andrej\Documents\code-andrejkatin`, portovi 4308 ng / 4318 API, nije git repo, nije deploy-ovana): magic link, uputstvo, editor (CodeMirror 6, C#), provera sintakse uživo, dugme Run (stdin, ograničenje vremena i izlaza), testovi (skriveni samo kao broj), tajmer, autosave, telemetrija (Run, nalepljivanje, napuštanje taba, snimci koda), predaja. C# se kompajlira i izvršava u učesnikovom browseru: Roslyn + .NET WASM iz sopstvenog, netrimovanog WasmSharp hosta (`runner-host/`, `npm run build:runner`), u Web Worker-u koji stranica gasi (`terminate`) kad istekne vreme. `Console.In` se ne čita direktno, ulaz ide preko hosta. Statistika se računa na serveru iz `CodeEvent`, pa je osvežavanje stranice ne gubi.
- **Šema** `Sql/053_code_tasks.sql` (aditivno, primenjeno samo na lokalnu bazu): `Research.UsesCode`, `CodeTemplate` (slot grupa x zadatak kao `SheetWorkbook`), `CodeAccessLink` (poseban token, jedan po učesniku), `CodeEntry`, `CodeEvent`, `CodeSnapshot`. Ključ je `ParticipantGuid`.
- **Admin backend** `server/code/{routes,resolve}.mjs` na `/api/admin/code`: pregled (šabloni + učesnici sa stanjem linka i rada), CRUD šablona (jedan po slotu, `SLOT_TAKEN`; kad bilo ko počne, slot i testovi su zaključani `TEMPLATE_LOCKED`; brisanje samo bez radova), kopiranje, link za jednog (+ mejl) i za sve (preko `EmailOutbox`), pogled na rad jednog učesnika (kod, statistika, događaji, snimci). Uputstvo se čisti kao i drugi rich text (`cleanRichText`). `study-config` GET/PUT ima opciono `usesCode`. `CODE_APP_URL` (podrazumevano `http://localhost:4308`) gradi linkove.
- **Admin frontend**: stranice `/code` (šabloni, učesnici, dijalog sa radom) i `/code/templates/:id` (uređivač: naslov, uputstvo SR/EN, početni C# kod, testovi sa „Skriven“, ograničenja, nalepljivanje), meni „Programski zadaci“ kad je `usesCode`, prekidač u Konfiguraciji. `@lezer/highlight` je sad direktna zavisnost.
- **Protokol**: nova vrsta zadatka `CODING` u koraku EXPERIMENT (samo superadmin je može novo izabrati, kao SHEETS/CODE_REVIEW; čuvanje uključuje `UsesCode`). Motor: link ka code aplikaciji, blokade `NO_CODE_TEMPLATE`/`NO_TEMPLATE`, gotov kad postoji predat `CodeEntry`, upitnik odmah posle zadatka (`openImmediately`) radi i posle CODING. Napredak učesnika (NOT_OPENED/WORKING/SUBMITTED/TIMED_OUT, vreme početka) i rad u eksperimentalnim sesijama (`loadWorkEvents`) prepoznaju CODING.
- **Faza 2 (2026-11-08, local only): kontrolna provera i izvozi.** Program se izvršava samo u browseru, pa kontrolnu proveru radi istraživačev browser: admin otvara skriveni iframe na `<CODE_APP_URL>/verify` (nova ruta bez sesije u `code-andrejkatin`, `VerifyComponent`) i preko `postMessage` šalje kod + SVE testove (i skrivene) + ograničenja; odgovor ide nazad samo pošiljaocu (`event.origin`). Kod se izvršava samo u browseru koji je otvorio stranicu, kao i učesnikov Run. Admin: `CodeVerifierService` (jedan iframe za više radova, runtime se preuzima jednom), dugme „Pokreni testove (ponovo)“ u dijalogu rada i „Kontrolna provera predatih (N)“ na listi (kolona „Kontrola“). Rezultat se čuva u `CodeEntry.TestResults.verified` (`{at, by, passed, total, results:[{name,hidden,passed,note}]}`, bez migracije), učesnikov `visible` ostaje netaknut; `PUT /api/admin/code/:rid/participants/:pid/verification` (OWNER/COLLABORATOR, broj rezultata mora odgovarati broju testova). Beskonačna petlja se prekida (`timeout`), greška kompajlera označava sve testove `compile`, pa se nastavlja sa sledećim radom. Izvozi: `GET /api/admin/code/:rid/export` (CSV sa `;`, BOM, zaštita od formula; metrika po učesniku: vreme, pokretanja, greške, nalepljivanja, napuštanja prozora, vidljivi i kontrolni testovi; kolone šifra/grupa/zadatak samo kad postoje) i `GET .../export-zip?groupId=all|<id>[&drafts=1]` (`<grupa>/<ID>[-<šifra>].cs`, nacrti samo uz `drafts=1`, sa sufiksom `-nacrt`); dugmad na vrhu stranice, izbor grupe kad postoje grupe. Dijalog rada pokazuje i punu listu testova (skriveni označeni).
- **Nije urađeno**: probni Run šablona u adminu pri pisanju testova, AI pregled rešenja (faza 3), drugi jezici (faza 4, Java/Python), prikaz programskih zadataka u Pregledu (overview-stats), Neon migracija 053, GitHub/Vercel za novu aplikaciju (`PROTOCOL_ENGINE_URL/SECRET` na njoj, `CODE_APP_URL` na adminu). Kontrolna provera traži da je code aplikacija dostupna iz browsera istraživača (na internetu `CODE_APP_URL` mora biti javni URL).
- **Verifikovano**: `code-admin-test.mjs` (API: slotovi, zaključavanje, linkovi, pregled, pogled na rad), `coding-protocol-test.mjs` (26: motor, blokade, mejlovi, stanja, predaja, upitnik odmah), `ui-code-admin.mjs` (pregledač: prekidač, meni, uređivač, dijalog, engleski), `ui-code-phase2.mjs` (24 provere: CSV, ZIP po grupi, prava kontrolna provera kroz iframe i WebAssembly: tačan kod 2/2, pogrešan izlaz 0/2, greška kompajlera, beskonačna petlja, nacrt preskočen, preuzimanja sa stranice, VIEWER 403), regresija `minopen-test.mjs` (46) i `slots-members-test.mjs`, `npm run audit:scope` 38/38, produkcijski build admina i code aplikacije (52 MB sa runnerom). Restartuj admin API (4312) i `ng serve` (4302) posle povlačenja.

### Time slot booking: a participant app + the SLOT_BOOKING protocol step (2026-11-24, in production)

Participants pick a free time slot themselves instead of agreeing on a time by hand. The researcher defines slots, the protocol step sends (or shares) the link, the participant books, gets a confirmation by e-mail and the protocol goes on by itself (for example consent -> booking e-mail -> booking -> next step). Deployed 2026-11-24, see "Deployed" at the end of this section.

- **Schema** `Sql/055_booking.sql` (additive, idempotent): protocol `StepType` CHECK gains `'SLOT_BOOKING'`; `BookingSlot` (step, `SlotDate`/`StartTime` in Europe/Belgrade, duration 5-480, `Capacity` 1 = individual / more = group, `BookedCount`, ONLINE/IN_PERSON + link/location, optional `GroupId`/`ResearchTaskId` filters, `Active`), `BookingReservation` (`ParticipantGuid`, `CancelToken`, `CancelledAt/By`; partial unique index = one active booking per participant and step), `BookingStepLink` (the shared-link token), and `Participant.SelfEnrolledAt`. The existing `SessionSlot` tables (slots a researcher assigns by hand inside an experimental session) were deliberately NOT extended.
- **Step config** `{ distribution: 'PERSONAL'|'SHARED', allowCancel, cancelDeadlineHours (0-720) }`. PERSONAL: the engine e-mails each participant a personal link (`ProtocolStepLink` + `BOOKING_APP_URL/link/<token>`) at the step's delivery time. SHARED: the engine mails nothing (the step waits in SENT), the researcher copies one common link. The distribution is locked once anyone has the step. Several booking steps per protocol are allowed (not a singleton). A shared link also exists for PERSONAL steps (optional).
- **Engine** (`server/protocol/engine.mjs`): `isDone` = an active reservation exists; blocker `NO_SLOTS_AVAILABLE` (no free, future slot fitting the participant's group/task - a link to an empty page is never sent); `POST /api/protocol-engine/enroll` (header `X-Engine-Secret`) finds the participant of a research by e-mail or CREATES one (id `bk-xxxxxxxx`, code, random group/task when the design is RANDOM, `SelfEnrolledAt`), and `advance` accepts `start:true`. Only a participant the booking app created is started in the protocol by their booking; imported participants wait for the researcher. Cancelling a booking re-opens the step (COMPLETED -> SENT) unless a later step already started (a `PENDING` later row does not count).
- **Booking is ONE SQL statement** (`booking-andrejkatin/server.mjs` `book()`/`move()`/`cancel()`): `WITH upd AS (UPDATE BookingSlot SET BookedCount+1 WHERE ... BookedCount < Capacity ... RETURNING) INSERT INTO BookingReservation SELECT FROM upd`. The UPDATE re-checks its WHERE after waiting for the row lock, a second booking by the same participant violates the unique index and undoes the whole statement. Verified: 10 simultaneous requests on a capacity-3 slot -> exactly 3 succeed, `BookedCount` equals the active reservations. Changing a booking is one statement too (the old booking is untouched when the new slot is taken, the manage link stays valid). A rare race (a cancel landing between the check and the move) could leave `BookedCount` one too high; nothing repairs it automatically.
- **Admin** (`admin-dashboard-andrejkatin`): `server/booking/routes.mjs` at `/api/admin/booking` (scope + `hasMinRole` OWNER/COLLABORATOR for writes, PROTOCOL researches only): steps, slots with who booked, create (`mode:'single'` or `mode:'range'` = dates x from-to cut into equal slots with an optional gap, max 200 per call, past slots refused), edit (capacity never below the booked places), close, delete (409 with bookings), researcher cancels a booking, shared link get/regenerate (a viewer cannot get it). Frontend: protocol editor offers "Zakazivanje termina" (distribution, may cancel, deadline), page `/booking` ("Zakazivanje termina", Sprovodjenje group, shown when the protocol has the step) with a create/edit dialog (preview of how many slots a range makes), the participants matrix/timeline show the booked slot (`activity: 'BOOKED'`), bulk "send to everybody who is ready" also for this step. Editing or closing a slot that has bookings does NOT notify the participants (the page says so).
- **Participant app** `booking-andrejkatin` (ports **4309 ng / 4319 API**, cloned from the forms app; light theme default, anti-priming title "BeyondAI", `showBranding` honoured): `/link/:token` (personal, no login), `/s/:token` (shared: language + e-mail, the participant is found or created), `/m/:token` (the manage link of the confirmation e-mail: cancel / change). Month calendar + free slots of the chosen day (group slots show "free n/m", full ones are disabled). Errors `NOT_FOUND` 404 / `EXPIRED` 410 / `NOT_ACTIVE` 403 (`Research.ConsentPortalActive` must be on), `ALREADY_BOOKED`/`SLOT_FULL`/`SLOT_UNAVAILABLE` 409, `CANCEL_NOT_ALLOWED` 403. The shared link never shows an existing booking to whoever types an address: it re-sends the confirmation and says "already booked"; an in-memory limiter (per server instance) slows scripted use. A participant who was never in the list is created on the first e-mail typed (before booking), which is why junk addresses can create participants without any progress.
- **Confirmation e-mail** (`server/email/bookingConfirmationEmail.mjs`, sr/en): date, time, duration, place or online link, "add to Google Calendar", the manage link and the cancellation deadline. The booking app NEVER talks to a mail relay: it writes the message to `EmailOutbox` and calls the admin's `POST /api/protocol-engine/drain-mail` (header `X-Engine-Secret`), which sends it at once through the research's relay (`Research.MailRelayKey`) and counts it against the daily limit; a message that cannot go now stays queued for the next drain. This is why the booking app has no mail variables at all (the relay secrets, e.g. `MAIL_RELAY_*_ANDREJ`, are Hidden in Vercel and cannot be copied). The engine's booking-link mail goes through the outbox like every protocol mail.
- **Env**: admin `BOOKING_APP_URL` (default `http://localhost:4309`) and `PROTOCOL_ENGINE_SECRET`; booking app `PROTOCOL_ENGINE_URL` + `PROTOCOL_ENGINE_SECRET` (needed for the shared link and for sending confirmations: without them enroll answers `ENROLL_UNAVAILABLE` and mails stay queued), `BOOKING_APP_URL`, `DATABASE_URL`/`DB_MODE`. A dev value was added to both `.env.local` files. `npm run audit:scope` 39/39.
- **Verified** against throwaway DB copies with real servers, a fake mail relay and Chromium (Playwright): API suites 77 + 36 checks (validation, range generation, individual and group capacity, 10-way concurrency, cancel/change/deadline, group filter, researcher cancel, roles/scope, shared link incl. enrol + random group + regenerate + NOT_ACTIVE, e-mail failure -> outbox, engine chain), browser suites 33 (participant: personal link, change, cancel, English, phone width, shared link, manage link) + 23 (admin: protocol editor, create dialog, edit/close/delete, shared link, matrix, English), `ng build --configuration production` for both frontends. Not exercised: a real Gmail/Apps Script send, Vercel deployment, Neon.
- **Deployed (2026-11-24)**: Neon backed up first (`C:\Users\Andrej\Documents\neon-backups\neon-pre-booking-2026-11-24.dump`, 55 tables), then migrations **052, 053, 054, 055** applied in ONE transaction with psql over the direct host (Neon was on 051 before; 054 set research 91's `TaskType` GENERIC -> SHEETS, display only). Booking app: Vercel project `beyondai-booking` (team `beyond-ai-research`), `https://beyondai-booking.vercel.app`, API as a Vercel function (`api/index.mjs`), env `DATABASE_URL`, `PROTOCOL_ENGINE_URL` (`https://beyondai-admin.vercel.app`), `PROTOCOL_ENGINE_SECRET` (same value as the admin's), `BOOKING_APP_URL`. Admin redeployed from the working tree (so this also shipped the earlier local-only work: Programmer task, the 5-type Task page, slot comments, generic-task submission types) with the new `BOOKING_APP_URL`. Production smoke test (`prod-smoke.mjs`: read-only checks of research 91 on the new admin, then a temporary research with a booking round trip, all cleaned up): everything passed; research 91 (38 participants) untouched. The booking repo is a local git repo (`a5c43cf`, BeyondAI identity) with no remote yet.
- **Not done / out of scope**: a GitHub repo for the booking app (needs a token or the user's push), a real e-mail confirmation seen in an inbox in production (the smoke test used no real address), a reminder the day before, mailing the shared link to everybody from the admin, an ICS attachment, Google Calendar events for bookings, notifying participants when a researcher edits/closes/cancels, a link to the old experimental-session slots. Gotcha: Node servers do not hot-reload, restart the admin API (4312) and the booking API (4319) after pulling this.

### Booking slots connected to experimental sessions and the Calendar (2026-11-26, in production)

Slots that participants book themselves (`BookingSlot`) now appear on the Calendar and inside the experimental session of their day, and whoever booked a slot is an attendee of it. Decisions: a slot shows up **as soon as it is defined** (free slots too), **no Google events** for these slots (the participant's confirmation mail already has "Add to Google Calendar"), and a slot with a group filter goes to **its own session per day and group** (an existing session of the same date and group, even a hand-made one, is reused).

- **Approach**: every `BookingSlot` has a derived "mirror": a `SessionSlot` (`AudienceType='PARTICIPANT'`, `BookingSlotId` set) in the `ExperimentalSession` of its day, with `SessionSlotAttendee` = the active `BookingReservation` rows. Reservations stay the only source of truth. `server/booking/mirror.mjs` `reconcileBooking(sql, researchId, { force })` brings the mirror up to date with a handful of set-based idempotent statements (days, missing mirrors, moved mirrors, fields, closed-and-empty slots, attendees, empty auto days). It is throttled (2 s) and shared between concurrent callers. **`booking-andrejkatin` is untouched** (no redeploy, the atomic booking statements are not wrapped).
- **Where it runs**: inside `syncSlotMembership` (so before every read that already syncs: session list/detail, session work, checklists, the participants matrix), at the top of `GET /experimental-sessions` (every research with booking slots when none is picked), `GET /booking/.../slots`, right after every change in `server/booking/routes.mjs` (create, edit, close/reopen, delete, researcher cancel), and in `reminderJob.mjs` (so a day that only has booking slots still gets the day-before reminder).
- **Schema** `Sql/056_booking_session_link.sql` (additive, idempotent, applied to the local DB only): `SessionSlot.BookingSlotId` (FK `BookingSlot`, `ON DELETE CASCADE`, unique), `ExperimentalSession.CreatedFromBooking` plus a partial unique index `(ResearchId, SessionDate, COALESCE(GroupId,0)) WHERE CreatedFromBooking` (concurrent reconciles cannot make two auto days). Auto days are inserted directly, not through the create route, so no `EXPERIMENTAL_SESSION_CREATED` notification. A day made by the platform that holds nothing (no slots, no notes, no checklist) disappears again.
- **Closed slots**: a slot that is closed and has no bookings has no mirror (it returns when reopened); with bookings it keeps its mirror and attendees.
- **Guards**: a mirrored slot cannot be edited, deleted or given attendees by hand from the session page (`409 BOOKING_MANAGED`; comments, tags and the checklist stay allowed). A day that holds a mirror cannot have its date or group changed, or be deleted (`409 HAS_BOOKING_SLOTS`): the date participants were told is changed on the Booking page.
- **UI**: the Calendar chip of such a day shows `booked/places` (hint with the numbers) and is not draggable; the session page marks the slot "Zakazivanje" (link to `/booking`, no edit/delete/add) with "Niko još nije rezervisao ovaj termin" when empty; the detail page explains `HAS_BOOKING_SLOTS`; the Booking page has "Otvori u sesiji" per day (`experimentalSessionId` in `mapSlot()`). The list endpoint returns `bookingSlotCount`, `bookingBookedCount`, `bookingPlaces`.
- **Verified** against the real admin API and booking API on the dev DB with a temporary research: `mirror-test.mjs` 50 checks (days per date and group, reuse of a hand-made day, fields 1:1, book / change / cancel / researcher cancel keep attendees in step, participants matrix `nextSlot`, edit moves the mirror and removes the emptied auto day, close/reopen/delete, guards, 10 parallel reads without duplicates, reminder, other researches untouched), `mirror-ui.mjs` 17 checks in a real browser (chip `1/4`, not draggable, read-only card, refusal message, link from the Booking page), `mirror-regression.mjs` 13 checks (hand-made slots and days behave as before, list for all researches). `npm run audit:scope` 39/39, `ng build` development and production clean.
- **Title (same day, on request)**: the Booking dialog has a **required Title** field (one title for all slots made in one go); `BookingSlot.Title VARCHAR(150)` (in migration 056, still unreleased) is stored per slot, `400 TITLE_REQUIRED` when missing or blank on create, and an update without a title keeps the old one (so close/reopen need not send it). The auto-created day is named by the title of its first slot (older slots with no title fall back to the step title); renaming a slot renames the day made for it, but only while the day still carries the old title (a day renamed by hand, or a hand-made day that was reused, keeps its name). The session page shows each slot's title on its card, the Booking page on each slot. Verified: `mirror-test.mjs` 62 checks, `mirror-ui.mjs` 21 (incl. the dialog refusing an empty title and the saved title naming the day), regression 13, `audit:scope` 39/39, `ng build` production.
- **Deployed (2026-11-26)**: Neon backed up first (`C:\Users\Andrej\Documents\neon-backups\neon-pre-booking-link-2026-11-26.dump`, 64 tables), migration **056** applied in one transaction (`psql --single-transaction`, direct host, all row counts unchanged), then `npx vercel deploy --prod --yes` from `admin-dashboard-andrejkatin` (only the admin; `booking-andrejkatin` was not touched). Production check (`prod-mirror-smoke.mjs`, a temporary research on Neon, removed afterwards): title required, day named by the title, mirrored slots with `bookingTitle`, `HAS_BOOKING_SLOTS` on a move, mirror removed with a deleted slot, 11/11, real counts identical before and after. Research 93 already had 3 booking slots and 1 reservation on Neon (no title, so their days will be named after the step); its days and mirrors appear the first time a page that syncs is opened.
- **Not done**: Google events for these slots, two-way editing from the session page, telling participants when a slot is moved or closed.

### Laboratory protocol: two review sessions, guided baseline, EEG per session (2026-11-26, local only, not committed or deployed)

Supports the study protocol (consent, booking, demographics/REI-40/Big Five, intro video + PDF, first NASA-TLX, two lab sessions each with baseline + review + TLX +
post-session questionnaire, closing questionnaire). Everything is behind `FlowMode = PROTOCOL` and a Code Review step with `labMode`; classic researches (1, 10, 90) are untouched.
Runbook: `docs/lab-run.md`. Migrations `057` to `059` applied to the local DB only (Neon: back up first, apply in order).

- **Code Review step, lab design** (`server/protocol/routes.mjs`, `engine.mjs`): `Config = { taskKind:'CODE_REVIEW', labMode:true, sequenceByGroup:[{groupId, sessions:[{mode,prConfigId} x2]}], minGapMinutes (default 120), baseline }`.
  The group IS the sequence (4 groups = 4 Latin-square sequences); modes are one AI and one REPORT, PRs differ. Engine creates the two `ParticipantSession` rows (SequenceOrder 1, 2, PrConfigId per session), sends NO e-mail
  (`NO_SEQUENCE` blocker). The admin editor has a "Popuni Latin kvadrat" helper.
- **Opening a session** (`server/protocol/lab-sessions.mjs`, `POST /api/admin/protocol-progress/:rid/participants/:pid/review-sessions/:sid/open`): refuses `WAITING_PREVIOUS` / `TOO_SOON` (+`unlockAt`) / `PARTICIPANT_EXCLUDED`;
  sets `ParticipantSession.OpenedAt`; returns the laptop link (`LAB_CODE_REVIEW_URL/?link=<CODE_REVIEW token>`). `DELETE` takes it back until `BaselineStartedAt` is set.
- **Code Review backend** (`StudyService.GetLoginStateAsync` + `StudyBaselineEndpoints.cs`): for a lab research the login returns `waitingForResearcher` (+`unlockAt`) until opened, then `baselinePending` until
  the 5 phases (EYES_CLOSED, EYES_OPEN, REST, READING, TYPING, 60 s each, min 55 s to end, strict order) are stored in `SessionBaselinePhase` and `BaselineDoneAt` is set; `start-review` refuses with
  `WAITING_FOR_RESEARCHER` / `BASELINE_REQUIRED`. Phase markers `BASELINE_<PHASE>_START/END` + `BASELINE_DONE` go to the recorder. Frontend: `features/baseline/` (ring timer, beep at phase end, resumes after reload).
- **EEG**: recorder `POST /start {participantId, sessionId}` opens a NEW CSV per session (`IEegControlService.StartSessionAsync`; the old `StartAsync` flow is for classic only). NASA-TLX `session-finished` PAUSES (not stops) for protocol researches
  and now returns `openUrl` (a questionnaire with "open immediately" after the sessions). `EegRecording.SessionId` (0 = old single recording, 2/3/4 = session), upload for a protocol research needs `?sessionId=`.
  `server/eeg/insight5.mjs` `buildProtocolAnalysis`: per baseline phase and task, primary measure = mean(AF3,AF4 theta) / Pz alpha, first 5 s of each window trimmed, usable share by `signal_quality >= MIN_SIGNAL_QUALITY` (50, to confirm).
- **Material step** (`MATERIAL`, forms app): YouTube or direct `.mp4/.webm` link + PDF (`ProtocolStepFile`), `MaterialProgress` stores watched seconds / video ended / PDF opened; "continue" needs the video played to the end for >= 80% of its
  length. Locked once sent. The NASA_TLX step is only completed by the 'Samostalna sesija' result.
- **Booking**: SLOT_BOOKING `minGapMinutes` = minimum time after the participant's booking in the previous booking step (booking app lists only slots that keep it, both directions; `earliestStart` hint; engine `NO_SLOTS_AVAILABLE`).
- **Data**: `ChatMessage.Model/PromptVersion/LatencyMs` (prompt fingerprint = SHA-256 prefix; tokens not stored), `Participant.ExcludedAt/ExclusionReason` (excluded people are skipped by the random draw, can't be opened, not exported),
  `GET /api/admin/analysis-export/:rid` (CSV or `?format=json`): one row per participant and review session. NASA-TLX labels results by condition ('Sesija 1' = AI, 'Sesija 2' = Report), the export maps them.
- **Verified** against a throwaway DB copy with the real servers (admin, forms, booking, Code Review, NASA-TLX, fake EEG recorder + mail relay): API test 121 checks, browser test 46 checks (editor, participant page, forms material page,
  guided baseline end to end incl. a real review start); `dotnet test` 47/47; `npm run audit:scope` 40/40; production builds of admin, forms, booking, Code Review and NASA-TLX.
- **Not done / out of scope**: Phase 3 (seeded defects, structured findings), cloud EEG control channel (sessions run on the lab laptop), reminders before booked slots, Neon migration and deploy, commits, token counts of AI replies,
  rewriting the fixed post-session questionnaire. The old Intro tour code is still in the Code Review app, just unused by this protocol.

### Live demo: "BeyondAI - Demo research" (2026-11-30, local only)

A PROTOCOL research that plays the whole journey with one participant (`demo01`) on localhost; runbook, seed and helper scripts in `docs/demo/` (`README.md`).
Admin portal = researcher, the participant apps = participant. New, opt-in engine features (all in the step `Config`, nothing changes for researches that do not set them):
- `bundleWithNext` (DEMOGRAPHIC, REI40, BIGFIVE, NASA_TLX, MATERIAL): the step and the steps chained after it travel in ONE e-mail (a button per step, labelled with the step titles; a MATERIAL step adds "Pogledaj video"/"Preuzmi PDF" buttons).
  `doneWithNext` (MATERIAL): an informational step counts as done once the step after it is done (it cannot hold the participant back).
- `sendLinkEmail` (lab Code Review step): the participant gets their personal Code Review link by e-mail; the app waits on its start screen until the researcher opens the session.
- `afterReviewSession: 1|2` (SLOT_BOOKING placed after the lab step): sent when that review session is finished; NASA-TLX `session-finished` (`immediate`) returns it as `openUrl`, so the participant lands on the booking page right after the post-session
  questionnaire. The gap rule (`minGapMinutes`) is measured from the participant's booking in the previous booking step. `thanksSr/thanksEn` on a booking step are shown on its confirmation screen and in its confirmation e-mail.
- Participant `waitingForResearcher` screen of Code Review polls every 3 s; admin matrix and participant page refresh every 5 s (quietly, only while the tab is visible).
- Baseline screen: eyes open / eyes closed show only "Baseline", the pause shows "Pauza" with the only countdown, reading shows a text about the history of Serbia, typing shows a text about its demography above the field (typed text is never stored, only the character count).
- `rei40`/`bigfive` `maybeSendIntroEmail` skips PROTOCOL researches (it would send a stray classic Intro mail to a `PR_REVIEW` protocol research).
- Demo corrections (2026-11-30): protocol order is consent, booking of Session 1, then ONE mail with three sections (introduction material, NASA-TLX for the Intro session, three questionnaires); `Config.optional` (a delivered step that
  never holds the pointer, DEMOGRAPHIC/REI40/BIGFIVE) and `Config.sectionWithPrev` (extra buttons under the previous step's text). The researcher cannot open a lab session while any earlier detectable step is unfinished
  (`PREREQUISITES_MISSING` + `missing` titles, `missingPrerequisites()` in `server/protocol/engine.mjs`). New admin page `/lab-sessions` ("Sesije u laboratoriji": every participant, session state, Open / Release, refreshes every 4 s); the participant page shows
  each lab session as a composite card (baseline, review, NASA-TLX, post-session questionnaire) with the Session-2 booking between the two sessions. `app-select` opens as a fixed-position layer (no clipping in table rows).
  The demo research (343) got the pilot's consent text and demographic questionnaire, and `UsesEeg` with the Emotiv Insight 5.
- REI-40: the English wording already matched the published form (only "I'm not that good..." fixed); the app now shows the 40 items in the published form's order, no subscale headings and the 5 labelled scale points. Big Five: the 29-item set written by the
  researchers was replaced by the IPIP Big-Five Factor Markers (50 items, ipip.ori.org, public domain; Serbian is a translation, neuroticism scored from the reverse of the stability factor); results with 29 answers keep the old item texts in the admin drill-down.
- EEG gate (2026-11-30): when a research has `UsesEeg`, a lab session cannot be opened (`EEG_NOT_CONNECTED`, admin `openLabSession`) and the first baseline phase cannot start (Code Review `POST /api/study/baseline/phase` answers 409 `EEG_NOT_CONNECTED`; the
  baseline screen shows the message and disables the start button, re-checking every 3 s) until the recorder is linked to the admin live hub AND reports a headset (`eegConnection()` in `server/eeg-live/state.mjs`). Code Review asks
  `GET /api/protocol-engine/eeg-status?participantId=` (header `X-Engine-Secret`, `IEegGuard`); it is opt-in: only with `AdminDashboard:EngineSecret` in the backend's user-secrets, and when asked but unanswerable it refuses. Test: `docs/demo/eeg-guard-test.mjs`
  (fake recorder over the hub websocket; it takes an already-open session back, so run it on a research whose session you have not opened).
- Later the same day: EEG live shows Contact Quality (dev stream) and EEG Quality (eq stream) as two cards (`contact` / `eegQuality` in the hub snapshot); Code Review shows only a spinner for a personal-link visitor (`linkMode`, the participant id form is for
  test participants without a link only); baseline reading/typing texts are ~210-230 / ~110-120 words in a wider window (nobody scrolls); the admin menu is an accordion (Priprema, Sprovođenje, Rezultati, Administracija; one group open at a time, the group of the
  current page opens by itself, `openGroup` in `dashboard-shell.component.ts`). The EEG recorder is started with `EEG_LIVE_SECRET` (run `bin/Debug/net8.0/EmotivEEG_DataCollecting.exe` with that variable, otherwise it never links to the portal).
- The local Gmail App Password in every `.env` was rejected (`535 BadCredentials`, last seen 2026-11-30); a new one for `beyondai.researchgroup@gmail.com` is needed for real local mail.
  Dry runs use `docs/demo/fake-mail-relay.mjs` (`MAIL_RELAY_URL=http://localhost:4399`). Code Review backend: `Eeg__Enabled=false` when no recorder runs (each EEG call otherwise waits 2 s).

### Lab design: Report + "AI mode" (2026-12-02, local only)

- The demo research (343) compares **Report** and **AI mode**: Session 1 = AI mode (code `HYBRID`: documentation in sections + AI chat), Session 2 = Report. The classic AI mode (code `AI`, chat only) is still in the code and offered in the editor as "Klasični AI režim", but is not used for now.
- Only the display names changed (admin labels, analysis export `condition`: `AI mode` / `Report` / `AI classic`); identifiers, `Sessions` ids (2 AI, 3 Report, 4 Hybrid), EEG markers (`HYBRID_START`) and the TLX label 'Hibridna sesija' keep their names. Participants never see a mode name.
- `server/protocol/routes.mjs`: a lab sequence is now two different conditions, the same pair in every group (before: exactly one AI + one other). The editor's "Uslovi studije" dropdown offers REPORT+HYBRID (default), AI+HYBRID and AI+REPORT; the Latin-square helper works for any pair.
- Demo data was changed in place (step config, `demo01`'s unopened session row 2 -> 3, PR labels); `docs/demo/seed-demo.mjs` and README follow. `docs/demo/pair-test.mjs` and `ui-lab-pair.mjs` check the rule and the editor.

### Reference reviewer: one person reviews 10 PRs, the time to each decision is measured (2026-12-02, local only)

The owner of the reviewed repository reviews PRs #5 to #14 one after another; the platform measures the time from the moment a PR is shown to the decision. That time is the control for the length of the main study's review timer (literature: about 35 to 45 minutes; the papers are in `Documents\Literatura - vreme code review-a`). A separate PROTOCOL research, only Code Review: no consent, questionnaires, NASA-TLX, EEG or timer. Local research id 351 ("Referentni pregled PR-ova", participant `owner01`); nothing is deployed and Neon is untouched.

- **Why slots.** Every review table is keyed `(ParticipantGuid, SessionId)` and `SessionId` is an FK into `Sessions` (1 Intro, 2 AI, 3 Report, 4 Hybrid), so one participant cannot have two Report reviews. Instead of changing those keys (the live study uses them) the queue gets **one `Sessions` row per PR: ids 11 to 20** ("Referentni pregled N"), and the mode and PR of each row live in `ParticipantSession.ReviewMode` / `PrConfigId`. `Sql/064_review_queue.sql` (additive, idempotent, applied to the local DB only) adds the slots and `ReviewMode`, `ReviewFirstStartedAt`, `ReviewStartedAt`, `ReviewAttempts`. A row with `ReviewMode IS NULL` takes the old path everywhere, so the study in progress, the demo research (343) and test participants behave exactly as before (verified).
- **Admin.** Code Review step config `reviewQueue: [{ prConfigId, mode }]` (1 to 10, `MAX_REVIEW_QUEUE`, exclusive with `sequenceByGroup`, validated in `server/protocol/routes.mjs`; frozen once anyone has progress, superadmin-only like every Code Review step). Engine (`server/protocol/engine.mjs`): `reviewPlan` gives slots 11+i in queue order, `sendStep` creates them without mail and mints the personal CODE_REVIEW link (kept, never rotated; shown on the participant page), `isDone` = every slot finished. Editor: toggle "Red PR-ova (samostalno)" in the protocol (add all PRs, alternate modes, up/down, remove). Results: `server/review-queue/routes.mjs` (`/api/admin/review-queue/:rid` and `/export` CSV) and the page "Vremena pregleda" (median, mean, 90th percentile, shortest/longest, overall and by mode; interrupted reviews are marked and counted separately). `analysis-export` and `lab-sessions` skip rows that have a `ReviewMode`.
- **Code Review backend.** `GetLoginStateAsync` returns `queue {mode, index, total, done, interrupted}` for the next unfinished slot (no baseline/researcher gate, no EEG calls); `StartReview` takes the mode from the row, never from the client; `POST /api/session/{id}/review-opened` (frontend `onPrLoaded`) stamps the moment the PR is on screen and counts the attempt; `SubmitDecision` finishes the slot itself (NASA-TLX normally does), issues no TLX token, returns `queue {done,total}` and tells the engine (`ProtocolEngineNotifier`, needs `AdminDashboard:EngineSecret`, otherwise the engine reconciles later).
- **Participant.** The link opens a list screen "Pull Request N od 10" with progress dots and a "Počni/Nastavi pregled" button; nothing starts by itself. After a decision a dialog says "Završeno X od 10" and returns to the link (full reload), so closing the browser never loses finished PRs. A PR that was opened and not finished loads again from the start and is marked **interrupted** (`ReviewAttempts > 1`); its time is measured from the latest opening and may contain a break.
- **Plan used (seed default).** Order by PR number, modes Report, AI mode, AI mode, Report, Report, AI mode, AI mode, Report, Report, AI mode (5 each; every neighbouring A/B pair of one topic has one Report and one AI mode). AI mode = code `HYBRID`.
- **Seed and tests** (`docs/demo`): `seed-reference-reviewer.mjs` (creates the research, 10 PR tasks with the repository token read from the local DB and never printed, the protocol, the participant, and prints the link; `--name`, `--participant`, `--pattern`), `ref-reviewer-test.mjs` (API, 24 checks: order, modes, no skipping, server-side mode, interruption, no TLX token, times, completion of the protocol step, CSV), `ui-ref-reviewer.mjs` (Playwright, 22 checks incl. closing the browser mid-PR). `dotnet test` 47/47, `npm run audit:scope` 42/42, production builds clean. Test researches are removed by deleting the participants with `purgeParticipant` and the research rows child table by child table (there is no delete-research API).
- **Online (not done, needs approval).** Neon is at migration 056; the local DB has 057 to 064. "In step with local" means: back up Neon, apply 057 to 064 in one transaction, then deploy the Code Review backend (Azure image), the Code Review frontend (Vercel) and the admin (Vercel, last), and set `AdminDashboard__BaseUrl` / `AdminDashboard__EngineSecret` on the backend. The pilot study shares that database and admin project, so research 90 has to be re-checked untouched afterwards. forms, sheets, code and booking apps are not needed for this research.
- **Not done / by decision.** Saving a draft decision across an interrupted PR, an "active time" measure without pauses (wall-clock is measured, interruptions are flagged), free choice of PR, per-PR prompts.

### Questionnaires revised after the colleagues' comments (2026-12-02, local only; migration 065 not on Neon)

Two Word documents with comments (Downloads: `upitnici-pitanja-i-odgovori-vm.docx`, comments by Vladimir Mandic; `... vm nta.docx`, the same plus Nebojsa Tausan, who also edited three post-experiment questions in red) were applied to the demo research (343). Classic researches (1, 10, 90, the pilot) keep every questionnaire exactly as it was.

- **Demographic questionnaire** (`docs/demo/demographic-demo.mjs`, applied with `node demographic-demo.mjs --research 343`, also used by `seed-demo.mjs`): 14 questions. Education gained "higher school" and "vocational studies"; field of study is separate from industry and role; one gate question ("do you have professional industry experience?") and the four questions that follow it (industry, role, kind of work, years of professional experience) are shown only on "Yes"; the years scales start with "less than 1 year" and "1-2 years", professional experience comes before programming experience; the attitude toward AI (and its explanation) left for the post-experiment questionnaire, an AI certificate question took its place. The industry list and the "kind of work" options were written here (not in the comments): check them.
- **Conditional questions are a new platform feature.** `Sql/065_demographic_conditions.sql` adds the nullable `DemographicQuestion.ShowIfOptionId` (NULL = always shown, so nothing changes elsewhere). Admin route `server/demographic-questions/routes.mjs`: GET returns `showIf {questionId, optionId}`; PUT takes `showIf {questionIndex, optionIndex}` by position (new questions have no ids yet), refuses a condition on a later or non-choice question (`INVALID_CONDITION`) and writes all conditions in a last pass. Admin editor: a "Prikazi ovo pitanje / samo ako je odgovor" pair of dropdowns per question, a warning when the condition no longer fits, the preview honours conditions. Demographics app (`server.mjs`, `form.component.ts`): a hidden question is neither required nor stored, and an answer sent for a hidden question is refused (`UNEXPECTED_ANSWER`).
- **Post-session questionnaire, version 2** (NASA-TLX app, protocol researches only, review sessions 2/3/4; the Intro and every classic research keep version 1): title "Kratak follow-up"; q1 clarity (unchanged); q2 rating of the environment ("confusing and difficult" ... "very good and suited to the user and the purpose") instead of "getting around"; how much each available source was used (documentation in Report/Hybrid, AI in AI/Hybrid, prior knowledge and experience always, 1-5); which of them mattered most (one choice, "other" with text); confidence in the correctness of the decision (replaces the satisfaction question). The performance question and the free text were dropped. Stored with `answers.v = 2` (keys `q4_docs`, `q4_ai`, `q4_prior`, `q4_main`, `q4_main_other`, `q6`); `validatePostSessionPayload` in `api/_lib/db.ts` checks both versions; the admin "Dopunski podaci" modal reads both (`post-session-questions-meta.ts`). Version 2 is chosen by the same flag that adds the old q6 (`decisionSatisfaction`, = a PROTOCOL research).
- **Post-experiment questionnaire** (`docs/demo/post-experiment.mjs`, `node post-experiment.mjs --research 343` updates the existing one while nobody has answered): "Pull Request tasks ... are clear", "environment for reviewing and rating code is easy to use" (Nebojsa's red edits, with the grammar fixed), documentation/AI "helped me understand the requested change and how it appears in the modified code", preference question "which mode supports decisions best", plus the attitude toward AI tools (choice) and its optional explanation moved here.
- **Not applied / decided by me, to confirm:** Nebojsa's question whether the closing questionnaire should also ask about NASA-TLX clarity was left as "Pull Request tasks only" (his own edit); the explanation of the AI attitude is optional; the post-session free-text question was dropped; the "1-2 years" bucket replaces "1 to 3" (so it does not overlap "3-5"); the "AI assistant" option of the preference question stays although the demo does not use the classic AI mode.
- **Verified** (real servers, throwaway participants and research): `demographic-conditions-test.mjs` 23 API checks, `ui-demographic-conditions.mjs` 20 browser checks (participant form, admin editor, preview), `ui-post-session-v2.mjs` 60 checks (API validation, three session types, classic stays version 1, admin row), production builds of admin, demographics and NASA-TLX, `npm run audit:scope` 42/42.

### Izmene posle prve lab grupe: provera signala, chat, dokumentacija, EEG uživo (2026-12-09, local only; migracija 068 nije na Neon-u)

Devet izmena pred drugu grupu ispitanika. Sve radi lokalno (lab dan koristi lokalne aplikacije); Neon, commit i deploy čekaju odobrenje.

- **Provera signala pre podešavanja instrumenta** (`Sql/068_signal_check.sql`: `ParticipantSession.SignalCheckDoneAt`): kad istraživač otvori sesiju, učesnik prvo vidi stranicu sa dve "glave"
  (Contact Quality i EEG Quality po elektrodi, uživo, reč uz svaku boju, bez koeficijenata) i dugmetom **Nastavi** koje klikne istraživač na ekranu učesnika; tek onda sledi početni ekran podešavanja.
  Pojavljuje se kad istraživanje ima `UsesEeg` i korak nije isključio (`Config.signalCheck: false`): na početku dana (Intro, ili Sesija 1 kad nema Introa) i pre Sesije 2; Sesija 1 posle Introa je nema.
  CR backend: `IEegSignal` (`Services/EegSignal.cs`, GET admin `/api/protocol-engine/eeg-signal` sa `X-Engine-Secret`; učesnik nikad ne dodiruje hub, vidi samo kvalitet po elektrodi, bez id-a i sirovih okvira),
  `LabGate`/`GetLabGateAsync` računaju `SignalCheckEnabled/Done`, login vraća `signalCheckPending` (ispred `baselinePending`), `POST /api/study/signal/status` i `/signal/complete` (409 `EEG_NOT_CONNECTED` kad uređaj nije povezan),
  `SIGNAL_CHECK_REQUIRED` (409) u baseline rutama i `start-review`. Frontend: `features/signal-check/`, tokeni `--eeg-good/fair/poor` u `styles.scss`, grana u `study-login`.
  Admin: stanje `SIGNAL_CHECK` (`lab-sessions.mjs` `signalCheckApplies`, `computeLabStates`, `computeIntroState`), sub-korak `SIGNAL` na vremenskoj liniji učesnika, "Pusti na review" odbija dok traje (`SIGNAL_CHECK_NOT_DONE`),
  povlačenje sesije briše `SignalCheckDoneAt`; `hub.mjs`/`state.mjs` imaju `hooks.setMonitoring`/`ensureMonitoringOn` (poziv `eeg-signal` uključuje praćenje ako ga je neko pauzirao).
- **Pauza u podešavanju instrumenta 30 s** (ukupno 4:30): `BaselinePhases.DurationFor/MinSecondsToEnd/Durations` (REST 30 s, najraniji kraj 25 s, ostale 60 s/55 s), status vraća `durations`, frontend meri po fazi;
  `scripts/lab.mjs` više ne preglasava `Baseline__PhaseSeconds`; `insight5.mjs` `REST_FALLBACK_MS`.
- **AI chat**: ne vraća na dno dok AI piše (`autoScroll`, 80 px od dna), dugme **Zaustavi** prekida odgovor (sačuvan sa oznakom `_[odgovor prekinut]_`, `ChatStopped` događaj, `ChatGate` semafor po sesiji
  da sledeća poruka sačeka), dva predložena pitanja umesto četiri (backend prompt "tačno 2" + `Take(2)`, frontend `slice(0, 2)`), prošireni chat dugmetom Proširi/Smanji (AI 70%, Hybrid sažima dokumentaciju).
- **Raspored pri otvaranju moda**: prvi fajl se otvara odmah (`onPrLoaded` → `onFileSelected`, `FileListComponent` ima `selected` ulaz); Report fajlovi 16 | diff 42 | dokumentacija 42, AI 16 | 42 | chat 42,
  AI mode (Hybrid) 14 | 38 | desna kolona 48 (dokumentacija iznad, chat ispod 40/60).
- **Tehnička dokumentacija** za PR-ove kandidate (5 do 14): ista za svaki PR, 17 sekcija: izbačeni "Strategija testiranja" i "Plan daljeg razvoja", dodata poslednja sekcija **Standardi i smernice**
  (Redis lockovi, EF Core DbContext, RFC 9110 §9.2, RFC 6962 §2.1, NIST FIPS 180-4/SP 800-131A, OWASP API Top 10 2023, OWASP Logging/ASVS V7, CWE-390/532), bez zaključka za PR. Ostali PR-ovi i Intro dokumentacija nepromenjeni
  (18 sekcija, ids prvih 13 sekcija isti). `HybridSectionEngagement` redovi iz ranijih sesija imaju staru numeraciju, analiza ide po naslovu.
- **EEG uživo**: pločice dobile semafor (traka i tačka uz reč) i treću pločicu, frontalnu asimetriju; granice u jednom bloku, `src/app/eeg-live/eeg-thresholds.ts` (engagement zeleno ≥ 0,40, crveno < 0,25; cognitive load zeleno < 2,
  crveno ≥ 4,5; asimetrija po apsolutnoj vrednosti zeleno < 1, crveno > 3; histereza 10%). Ispod pločica je **poslednja aktivnost učesnika** (Kod: fajl, Dokumentacija: sekcija, AI chat: piše poruku, Opis PR-a, Odluka):
  CR backend `ILiveActivityNotifier` (`LiveActivityNotifier.cs`, kanal od 64, spaja kucanje u chatu na najviše jedno u 2 s, šalje samo vrstu i naziv fajla/sekcije, nikad tekst poruke, samo uz `AdminDashboard:EngineSecret`)
  pozvan iz `ActivityLogService.LogEvent` → admin `POST /api/protocol-engine/live-activity` → `state.lastActivity` → `snapshot().lastActivity` (samo dok snima isti učesnik, briše se kad se snimanje završi ili recorder prekine vezu).
- **Provereno** na kopiji baze sa pravim serverima (admin, CR backend, oba frontenda) i lažnim rekorderom: `docs/demo/signal-check-test.mjs` (32 provere), `ui-signal-check.mjs` (23, tamna i svetla tema),
  `baseline-rest-test.mjs` (5), `ui-review-changes.mjs` (23: raspored po modovima, prošireni chat, dva predloga, scroll gore, Zaustavi i nova poruka, nova sekcija dokumentacije), `ui-eeg-live-traffic.mjs` (semafor i poslednja aktivnost, sr i en);
  `dotnet test` 82/82, `npm run audit:scope` 44/44, produkcijski build CR i admina. `dry-run-helpers.mjs` ima `PSQL_DB`, `dry-3-baseline-ui.mjs` zna za proveru signala i pauzu od 30 s.
- **Za Neon (tek po odobrenju)**: backup, pa `068_signal_check.sql` PRE sledećeg "Prenesi u Neon" (prenos upoređuje sve kolone `ParticipantSession`) i pre deploy-a admina; zatim CR backend (Azure slika), CR frontend i admin.
  Lokalne baze `beyondai_dev`, `beyondai_lab` i `beyondai_trial_lab` već imaju kolonu.

### Next planned improvements
- Add a `UserSecretsId` reminder to the README / onboarding docs
- Persist session ID in `sessionStorage` so a browser refresh reconnects to the same session
- Write Angular component unit tests (Jasmine)
- Parallelize per-file full-content fallback fetches in `OctokitApiAdapter` (currently sequential)
- Throttle the post-reply suggestions call (currently one extra Claude call per chat turn)

- **Pregled za programske zadatke (2026-11-08, local only)**: `GET /api/admin/overview-stats/:rid` vraća `work.coding` (iz `CodeEntry`): broj radova, predato, kontrolno provereno, prosek pokretanja, grešaka kompajlera, nalepljivanja, vreme do prvog uspešnog pokretanja i prosečnu prolaznost testova (samo predati radovi; kontrolna provera ima prednost nad učesnikovim vidljivim testovima), ukupno i po grupi/zadatku. Pregled PROTOCOL istraživanja dobija dve kartice (pokretanja, prolaznost) i dva grafika po grupama (pokretanja i greške kompajlera, prolaznost testova). Verifikovano: `overview-code-test.mjs` (12 provera) i `ui-overview-code.mjs` (sr/en, tamna/svetla, bez grešaka).
- **Probni Run i kontrolna provera iz Pregleda (2026-11-08, local only)**: u uređivaču šablona je odeljak „Probni Run“: istraživač piše rešenje za probu (pamti se samo u `localStorage` ključ `code-probe-<id>`, ne na serveru) i pokreće testove onako kako su na ekranu (uključujući nesačuvane), sa očekivanim i dobijenim izlazom, greškom kompajlera (kod i linija) i beleškom; plus slobodno pokretanje sa ulazom. Radi preko `/verify` strane code aplikacije: zahtev `code-verify` dobio je `detail:true` (vraća `actual`, `stdErr`, `message`), a nov je `code-run` (jedno izvršavanje sa stdin-om). `CodeVerifierService` ima `run()` i `verifyMany()` (zajedničko za stranicu Programski zadaci i Pregled). Dugme „Kontrolna provera“ proverava samo radove koji još nisu provereni („preostalih (N)“); kad su svi provereni ponavlja za sve. Pregled ima karticu „Kontrolna provera“ (proverenih / predatih) i dugme „preostalih (N)“ za OWNER/COLLABORATOR (`overview-stats` vraća `canWrite`); program se izvršava u pregledaču istraživača. Verifikovano: `ui-probe-control.mjs` (15 provera, pravi WebAssembly), `ui-code-phase2.mjs` (ponovo zelen), `audit:scope`, produkcijski buildovi.

### Sheets: najranija predaja, upitnik odmah posle predaje, stanje rada, relej po istraživanju (2026-11-03, u produkciji)

- **Relej po istraživanju** (`Sql/046_mail_relay_key.sql`): `Research.MailRelayKey` bira poseban Apps Script relej (drugi Google nalog, pa mejl stiže sa te adrese); URL i tajna su u okruženju
  `MAIL_RELAY_URL_<KEY>` / `MAIL_RELAY_SECRET_<KEY>` (admin Vercel projekat), u bazi je samo ključ. Ključ bez podešenih promenljivih je greška (nikad tiho slanje sa pogrešne adrese). `EmailOutbox.RelayKey`
  nosi ključ uz poruku. Pokriva mejlove protokola i Tabela iz admina (outbox + `emailLink`); mejlovi "regeneriši linkove" i mailing lista ostaju na podrazumevanom releju. Istraživanje 91 (MICOBISE) koristi ključ `andrej`
  (katin.andrej96@gmail.com), privremeno; vraća se sa `UPDATE "Research" SET "MailRelayKey" = NULL WHERE "Id" = 91`. Dnevna kvota je po Gmail nalogu (100), outbox broji sve poslato zajedno (limit 90).
- **Najranija predaja** (`Sql/047_sheets_min_submit.sql`, `Research.SheetsMinSubmitMinutes`, polje uz vreme za rešavanje na stranici Tabele; mora biti manje od vremena za rešavanje): dugme "Završi i predaj" je zaključano
  do `RulesAcknowledgedAt + minuta` ("Predaja za mm:ss", po satu servera); server odbija ručnu predaju ranije (`409 TOO_EARLY`); predaja zbog isteka tajmera važi uvek.
- **Upitnik odmah posle predaje**: na koraku UPITNIK koji dolazi odmah posle koraka Eksperimentalna sesija (Tabele), AUTO isporuka, prekidač `Config.openImmediately` (zaključan posle prvog slanja, `OPEN_IMMEDIATELY_INVALID`
  ako nije odmah posle Tabela). Sheets server javlja motoru `immediate:true`; motor pravi link i vraća `openUrl` bez mejla, a predaja vraća `nextUrl` i stranica ide na upitnik. Predat link (`409 ALREADY_COMPLETED`) takođe nosi
  `nextUrl` dok upitnik nije popunjen (isteklo vreme dok je ispitanik odsutan, zatvorena stranica, prekid veze): motor tada vraća postojeći link koraka. Bez prekidača upitnik stiže mejlom kao pre.
- **Stanje rada** na listi učesnika (korak sa Tabelama): `activity` NOT_OPENED / STARTED / WORKING / SUBMITTED / TIMED_OUT (iz `SheetAccessLink.RulesAcknowledgedAt` i `SheetEntry`), ikone ● ▸ ✎ ✓ i tekst na stranici učesnika.
- **Izgled tabele učesnika**: nema unutrašnjeg prozora sa skrolom, skroluje se cela strana; tajmer je gore levo u traci koja ostaje vidljiva, zaglavlje kolona ostaje ispod nje (`--fill-sticky-top`).
- Verifikovano: `minopen-test.mjs` 46 provera (pravi admin, sheets i forms API na kopiji baze, lažni relej), `ui-minlayout.mjs` 12, `ui-alwaysopen.mjs` 3, `ui-timer.mjs` 28.

### Podrazumevana tema učesnika je svetla (2026-11-04)

- Sve aplikacije koje ispitanik otvara preko linka (consent, forms, sheets, task, demographics, REI-40, Big Five, NASA-TLX, Code Review) počinju na svetloj temi: `data-theme="light"` u `index.html`, `ThemeService` vraća svetlu kad nema izbora.
  Ključ u `localStorage` je dobio sufiks `-v2` (npr. `taskapp-theme-v2`, `tlx-theme-v2`, `theme-v2`), pa se ranije sačuvan izbor ne prenosi; kasniji izbor tamne teme se pamti. Admin dashboard je nepromenjen.
- Tekst u mejlu za zadatak ne sme da otkriva vrstu zadatka: obaveštenje o prozoru dostupnosti kaže "zadatak", ne "tabela" (`protocolStepEmail.mjs`). Mejlovi za pristanak, zadatak i upitnik imaju svoj naslov i dugme
  (`KIND_COPY`), ostali koraci (REI-40, Big Five, NASA-TLX) ostaju generički. U tamnoj temi boja teksta pristanka pobeđuje bojom ugrađenom iz Worda (`.consent-body [style*='color']`, globalni stil u forms i consent).

### Upitnik po grupi u koraku UPITNIK (2026-11-04, local only — not deployed)

- Korak protokola UPITNIK ima podrazumevani upitnik (`QuestionnaireId`) i opcioni izbor po grupi u `Config.questionnaireByGroup = [{groupId, questionnaireId}]` (bez promene šeme, bez migracije).
  Grupa bez izbora i učesnik bez grupe dobijaju podrazumevani. Unos jednak podrazumevanom se pri čuvanju briše, niz je sortiran po grupi.
- `server/protocol/routes.mjs`: grupa i upitnik moraju pripadati istraživanju, grupa se ne ponavlja, samo korak UPITNIK sme da ima izbor po grupi. Zaključavanje: kad bilo ko dobije korak, podrazumevani i izbori po grupi se ne menjaju (`PROTOCOL_LOCKED`),
  ostale izmene koraka (naziv, tekst mejla) prolaze. Upitnik koji je izabran samo za grupu računa se kao korišćen (lista upitnika, brisanje `QUESTIONNAIRE_IN_USE`, lista i koraci u Rezultatima).
- `forms-andrejkatin/server.mjs` `resolveStepLink`: pri svakom otvaranju linka bira upitnik po `Participant.GroupId` (isti link, isti korak; i predaja i dalje proverava stavke tog upitnika). Odgovori se čuvaju sa `QuestionnaireId` koji je ispitanik stvarno popunio, pa su Rezultati po upitniku odvojeni (kolona Grupa).
- Admin UI: u koraku UPITNIK "Upitnik po grupi (opciono)" (jedan red po grupi, "Isti kao podrazumevani"), prikazuje se samo kad istraživanje ima grupe i bar dva upitnika; onemogućeno kad je korak zaključan.
- Verifikovano: `qbygroup-test.mjs` 22 provere (validacija, čuvanje, forms link po grupi, predaja, rezultati, brisanje, zaključavanje, nijedan odgovor izgubljen), `ui-qbygroup.mjs` 9 provera (urednik, autosave, reload, zaključan korak).

### Upitnik: naslovi sekcija, pregled, prekidač "po grupi" (2026-11-04, local only until migration 048 is applied to Neon)

- **Naslov sekcije** je nov tip stavke `HEADING` u `QuestionnaireItem` (naslov u `PromptSr/PromptEn`, bez odgovora, `Required` uvek FALSE). Traži `Sql/048_questionnaire_heading.sql` (samo proširuje CHECK na `ItemType`, ne dira redove, idempotentna;
  primenjena na lokalnu bazu, NE na Neon dok korisnik ne odobri). Admin: dugme "+ Dodaj naslov sekcije" u uredniku upitnika; naslov se uvek može obrisati čak i kad upitnik ima odgovore. Rezultati, statistika, CSV i broj stavki
  ignorišu naslove (`ItemType <> 'HEADING'`). Forms: `validateAnswers` preskače naslove (odgovor na naslov je `UNKNOWN_ITEM`), stranica ispitanika ih prikazuje kao naslov (`.section-title`), predaja ih ne računa.
- **Pregled** u uredniku upitnika: dugme "Pregled" otvara prozor sa onim što vidi ispitanik, uključujući nesačuvane izmene, SR/EN prekidač, dugmad se mogu probati, ništa se ne čuva.
- **Prekidač "Različit upitnik po grupi"** u koraku UPITNIK: kad je uključen nestaje jedinstvena padajuća lista i ostaje po jedna po grupi (`Config.byGroup = true`, `questionnaireByGroup` ima unos za svaku grupu, i onaj jednak
  `QuestionnaireId`); `QuestionnaireId` koraka prati upitnik prve grupe. Izbor sačuvan pre prekidača (samo `questionnaireByGroup`) se prepoznaje kao uključen režim. Isključivanje briše izbor po grupi.
- Verifikovano: `heading-test.mjs` (API, 18 provera), `ui-heading.mjs` (pregledač, 19 provera), `qbygroup-test.mjs` (22) i produkcijski build admina i forms-a. `ui-qbygroup.mjs` je zastareo (očekuje stari izgled bez prekidača).

### Vreme početka zadatka i ZIP Excel fajlova po grupi (2026-11-05, local only until migration 049 is applied to Neon)

- **Vreme početka**: matrica i vremenska linija učesnika (`protocol-progress`) vraćaju `startedAt` uz `activity`. Sheets: trenutak pritiska na "Počni zadatak" (`SheetAccessLink.RulesAcknowledgedAt`). Generic zadatak: prvo otvaranje linka u `task-app` zapisuje red u
  novu tabelu `GenericTaskStart` (`Sql/049_generic_task_start.sql`, jedan red po učesniku, `ON CONFLICT DO NOTHING`, best-effort); aktivnost generičkog zadatka je NOT_OPENED / WORKING / SUBMITTED / TIMED_OUT.
  UI: tooltip ćelije matrice ("Počeo/la: ..."), linija "Počeo/la:" na vremenskoj liniji, i na stranici Tabele "počeo <datum>, još bez unosa" ili "Početak: <datum>" uz status. `ACTIVITY_SUBMITTED` sada kaže "Predao/la zadatak".
  Code Review i ostale vrste zadataka nemaju zapis početka u ovoj tabeli (Code Review ima dnevnik aktivnosti).
- **ZIP po grupi**: `GET /api/admin/sheets/:researchId/export-zip?groupId=all|<id>`: folder po grupi, u njemu jedan .xlsx po šablonu koji je ta grupa popunjavala (samo ako ima unosa), plus folder `bez-grupe` kad se traže sve grupe;
  istraživanje bez grupa dobija fajlove jedan pored drugog. Isti sadržaj kolona kao postojeći Excel izvoz (filtrirano po grupi učesnika). Stranica Tabele: izbor grupe + dugme "Preuzmi ZIP", vidljivo kad istraživanje ima grupe.
  Pregled stranice Tabele vraća i `groups`. Postojeći izvoz jednog/svih šablona nije menjan.
- Verifikovano: `start-zip-test.mjs` (API, 21 provera), `ui-start-zip.mjs` (pregledač, 9 provera).

### Eksperimentalne sesije: veza sa zadacima, grupa, napomene, checklista (2026-11-05, local only until migrations 049-050 are applied to Neon)

- **Veza sa zadacima**: sesija (dan + opciona grupa) sama prikazuje ispitanike koji su tog dana počeli zadatak. `server/experimental-sessions/members.mjs`: `loadWorkEvents` (Sheets: `SheetAccessLink.RulesAcknowledgedAt`; generički zadatak: `GenericTaskStart`),
  dan se računa po `Europe/Belgrade`, filtrirano grupom sesije. Ispitanici sesije = rad na zadatku ∪ polaznici termina (`SessionSlotAttendee`) ∪ dodeljene sesije (klasična istraživanja). Nova ruta `GET /api/admin/experimental-sessions/:id/work`; lista sesija vraća `memberCount`
  (kolona "Ispitanika"), detalj vraća `groupId/effectiveGroupId/groupFromLabel`. Grupa: `ExperimentalSession.GroupId` (opciono, bira se pri pravljenju i na stranici sesije); bez nje se grupa uzima po nazivu sesije ako je jednak nazivu grupe (slučaj "po sesija za grupu"), a izbor se čuva tek kad se sačuva.
  `PUT /:id` bez `groupId` ne menja grupu (kalendar šalje samo datum). Kod nema Code Review kao izvora rada.
- **Napomene**: napomena sesije i termina čuva i prikazuje prelome redova (lista: `pre-wrap`, 3 reda, ceo tekst u tooltipu); napomena termina je sada višelinijsko polje koje se čuva i napuštanjem polja, uz "Sačuvano".
- **Checklista** (`Sql/050_experimental_session_group_checklist.sql`, `server/session-checklists/routes.mjs`, `/api/admin/session-checklists`): šablon na nivou eksperimentalne sesije (`ExperimentalSessionChecklistItem`), a svaki **termin** (`SessionSlot`, za grupu, jednog ispitanika ili sve) dobija svoju kopiju
  (`SessionSlotChecklist` + `SessionSlotChecklistItem`, pravi se pri prvom otvaranju liste i za termin dodat kasnije). "Pojedinačna sesija" = termin (potvrđeno od korisnika). Izmena šablona se širi: nova stavka na sve termine, skinuta stavka iz termina gde nije štiklirana
  (štiklirana ostaje kao istorija), preimenovanje svuda. Svaki termin se menja zasebno (dodaj/skini stavku samo tom terminu, štikliranje pamti ko i kada). Pisanje samo OWNER/COLLABORATOR, VIEWER čita.
  Radi za istraživanja sa terminima (protokol); klasična istraživanja (ParticipantSession dodele) nemaju termine pa za njih lista termina ostaje prazna. UI: kartice "Rad na zadatku" i "Checklista" (`session-work`, `session-checklist`); lista se osvežava kad se termin doda/promeni (`slotsChanged`).
- Gotcha: Angular 17 šabloni ne dozvoljavaju `as` u `@else if`, strelice (`=>`) ni `track $index` (koristiti `track i; let i = $index`, metode u klasi); `tsc` ne proverava šablone, proveriti `ng build`, a `ng serve` tiho ostane na starom buildu kad šablon ne prolazi. Pisanje signala u `effect` traži `untracked`.
- Verifikovano: `session-work-test.mjs` (rad/grupa, API), `slot-checklist-test.mjs` (checklista po terminu, 26 provera), `ui-session-checklist.mjs` (19), `ui-new-slot-checklist.mjs` (4), `ui-slot-notes.mjs` (6), produkcijski build čist.

### ZIP tabela: prozorčić za preuzimanje i prevod na engleski (2026-11-05, local only until migration 051 + key)

- **Prozorčić** na stranici Tabele (dugme "Preuzmi ZIP po grupama…"): izbor grupe i jezika fajlova (Original / Prevedi na engleski). Uz engleski stoji napomena o privatnosti (tekst ide Claude-u, Anthropic).
  Dugme "Preuzmi" ponavlja zahtev do 6 puta kad prevod ne stigne u jednom (`TRANSLATION_TIMEOUT`); već prevedeno se pamti, pa nastavlja odatle. Greške su jasne poruke u prozorčiću (nije podešeno, nije uspelo, još traje, preveliko).
- **Server**: `GET /api/admin/sheets/:rid/export-zip?groupId=&lang=sr|en`. `lang=en` prevodi sve što završi u fajlu: zaglavlja, nazive listova, grupu/zadatak/šablon, odgovore ispitanika, nazive foldera i fajlova (`bez-grupe` -> `no-group`, `tabele-` -> `tables-`).
  Šifre, ID ispitanika, brojevi, datumi, linkovi, mejlovi i statusi se ne šalju i ne menjaju. Dvofazna izrada: probni prolaz skupi tekstove, jedan poziv prevoda, pa prava izrada (`addWorkbookSheets(..., { tr })`).
- **Prevod** (`server/translate/translator.mjs`): Anthropic Messages API (fetch, bez SDK-a), batch do 40 tekstova / 6000 znakova, 4 paralelno, tvrd rok 45 s po zahtevu (Vercel 60 s), do 250k znakova po izvozu (`TRANSLATION_TOO_LARGE`).
  Sistemski prompt tretira tekst ispitanika kao nepouzdane podatke (ne izvršava uputstva iz njih). Keš: `TranslationCache` (`Sql/051_translation_cache.sql`), po istraživanju, čuva samo hash izvornog teksta + prevod, briše se sa istraživanjem.
  Greške: `TRANSLATION_NOT_CONFIGURED` 503, `TRANSLATION_TIMEOUT` 504, `TRANSLATION_FAILED` 502, `TRANSLATION_TOO_LARGE` 413. Bez uspešnog prevoda se nikad ne vraća delimično preveden fajl.
- **Okruženje**: `ANTHROPIC_API_KEY` (obavezno za prevod; admin Vercel projekat i lokalni `.env.local`; bez njega original radi, a engleski vraća 503), `TRANSLATE_MODEL` (podrazumevano `claude-sonnet-5-5`),
  `ANTHROPIC_API_URL` i `TRANSLATE_DEADLINE_MS` (samo za testove). Pravi ključ nije korišćen u razvoju: svi testovi idu preko lažnog Anthropic servera, pa kvalitet stvarnog prevoda treba proveriti kad se ključ podesi.
- Verifikovano: `zip-translate-test.mjs` (API, 24 provere: keš, batchovi, delimičan prekid pa nastavak, greške, nazivi, bez ključa), `ui-zip-modal.mjs` (pregledač, 12 provera uključujući ponavljanje pri isteku vremena), produkcijski build čist.

### Programerski zadatak: bez testova, konzolna aplikacija (2026-11-09, local only)

Na zahtev: testovi su **izbačeni skroz** (nejasna svrha, neintuitivni za istraživače), a modul se zove **„Programerski zadatak“** (ne „Programski“; engleski ostaje „Programming task“).
Zadatak funkcioniše kao obična konzolna aplikacija: istraživač u šablonu napiše okvir sa metodom `Main` (koja proverava rešenje), a ispitanik dopunjuje ostatak koda. Ostaje provera sintakse uživo
(Roslyn u browseru, podvlačenje + lista „Problemi“) i dugme „Pokreni“ (stdin, ograničenje vremena i izlaza, izvršava se u browseru ispitanika).

- **Izbačeno**: testovi u šablonu (naziv/ulaz/očekivani izlaz/„Skriven“), „Normalizacija izlaza“, dugme i tab „Testovi“ kod ispitanika, **kontrolna provera** (iframe `postMessage` `code-verify`, ruta `PUT .../verification`, dugmad
  na listi/Pregledu, `CodeVerifierService.verify/verifyMany`), kolone testova i kontrole u listi, dijalogu rada, CSV izvozu i Pregledu (kartica „Kontrolna provera“, prolaznost testova, grafik prolaznosti),
  `canWrite` u `overview-stats`, tip događaja `tests`. Zaključavanje šablona kad neko počne sada važi samo za grupu i zadatak (slot).
- **Ostaje**: `/verify` stranica u `code-andrejkatin` služi samo za **Probni Run** u uređivaču šablona (`code-run`: istraživač pokreće bilo koji kod, npr. rešenje, sa stdin-om; kod se pamti samo u njegovom browseru, `localStorage` `code-probe-<id>`);
  statistika po radu (pokretanja, greške kompajlera, nalepljivanja, vreme do prvog uspešnog pokretanja) i dalje na Pregledu i u CSV-u; ZIP izvora po grupi; fajlovi se zovu `programerski-zadaci.*`.
- **Šema**: `Sql/053_code_tasks.sql` (nije primenjena na Neon) je prepravljena bez `CodeTemplate.Tests`, `CodeTemplate.NormalizeOutput` i `CodeEntry.TestResults`. **Lokalna baza** ima te kolone i dalje (ostavljene namerno, nepotrebne, sa podrazumevanim vrednostima);
  kod ih više ne čita ni piše, pa radi i sa čistom šemom (test je rađen na kopiji baze bez tih kolona).
- Odeljci ranije u ovom fajlu o testovima, kontrolnoj proveri, „Probni Run“-u sa testovima i Pregledu sa prolaznošću (Programski zadaci, faza 2, „Pregled za programske zadatke“, „Probni Run i kontrolna provera iz Pregleda“) su **zastareli** u tom delu.
- Verifikovano: `ui-programmer-task.mjs` (31 provera u pravom browseru i WebAssembly-ju, na kopiji baze bez kolona za testove: uređivač bez testova, probno pokretanje 49 i greška kompajlera sa linijom, čuvanje, ispitanik vidi uputstvo i šablon sa `Main`,
  greška se prijavljuje uživo, Run sa stdin-om daje 144, predaja, lista/dijalog/Pregled bez testova i kontrole, CSV i ZIP, stara ruta za kontrolu vraća 404), `ng build` development admina i code aplikacije, `tsc` čist, `node --check`. Admin API (4312) i code API (4318) vraćeni na pravu lokalnu bazu.
  Zastareli testovi: `ui-code-phase2.mjs`, `ui-probe-control.mjs`, `ui-overview-code.mjs`, `overview-code-test.mjs`, `code-admin-test.mjs` (očekuju testove).

### Stranica „Zadatak“: tip zadatka se definiše na jednom mestu; generički zadatak ima način predaje (2026-11-09, local only)

Na zahtev: „Konfiguracija zadatka“ je postala **„Zadatak“** (meni, naslov, svi tekstovi pomoći) i povezana je sa ostatkom platforme. Tabele i programerski zadatak su takođe zadaci, pa se više ne uključuju prekidačima u Konfiguraciji.

- **5 tipova** (`Research.TaskType`, `TASK_TYPES` u `server/task-config/routes.mjs`): `PR_REVIEW`, `GOOGLE_FORMS`, `GENERIC`, `SHEETS` (Tabele), `CODING` (Programerski zadatak). `PUT /api/admin/task-config/:id` upisuje tip **i** zastavice modula
  (`UsesSheets = (tip==='SHEETS')`, `UsesCode = (tip==='CODING')`), pa meni i aplikacije i dalje čitaju zastavice (nijedna ruta Tabela/Programerskih zadataka nije menjana). Prekidači „Tabele“ i „Programerski zadaci“ su uklonjeni iz Konfiguracije;
  `PUT study-config` više ne dira `UsesSheets`/`UsesCode` (usesSheets je postao opcion u telu). Protokol istraživanje: vrsta zadatka u koraku Eksperimentalna sesija se preslikava 1:1 u `TaskType` (`GENERIC_TASK→GENERIC`, `GOOGLE_FORM→GOOGLE_FORMS`,
  `SHEETS→SHEETS`, `CODING→CODING`, `CODE_REVIEW→PR_REVIEW`) uz isti zastavice; stranica Zadatak za njega nema izbor tipa. Novo klasično istraživanje preko API-ja (`POST /researches`) takođe upisuje zastavice po tipu.
- **Stranica** (`task-config.component`): padajući izbor sa 5 tipova (samo klasična istraživanja), posle promene se osvežava `StudyConfigStoreService` (meni odmah prati tip). Za `SHEETS` i `CODING` nova komponenta `ModuleTaskComponent` (kartica sa opisom i dugmetom
  „Otvori Tabele / Programerske zadatke“); šabloni, linkovi i rezultati ostaju na njihovim stranicama u Sprovođenju. Meni „Zadatak“ za protokol istraživanje sada postoji i za SHEETS/CODING.
- **Generički zadatak: način predaje** (`GenericTask.SubmissionType` `FILE|TEXT|LINK|NONE`, podrazumevano `FILE`; `GenericTaskSubmission.TextAnswer`, `LinkUrl`): u builderu zadatka izbor „Šta ispitanik predaje“ (izbor formata fajlova i „više fajlova“ se
  vide samo za Fajl). `task-app-andrejkatin`: tekstualno polje (do 50000 znakova), polje za link (samo http/https) ili samo dugme „Završio/la sam“; server proverava po tipu (`NO_TEXT`, `TEXT_TOO_LONG`, `NO_LINK`, `INVALID_LINK`, `FILES_NOT_ACCEPTED`,
  `NO_FILES`), prazna predaja zbog isteka vremena je i dalje dozvoljena. Rezultati „Zadaci ispitanika“ prikazuju tekst (raširivo) i link; ZIP dobija `<ID>/odgovor.txt` i `<ID>/link.txt`.
- **Šema**: `Sql/054_task_types_and_submission_kind.sql` (primenjena samo na lokalnu bazu; Neon ne): backfill `TaskType` za PROTOCOL istraživanja sa SHEETS/CODING korakom + nove kolone. Postojeća klasična istraživanja se **ne menjaju**
  (1 ostaje PR_REVIEW sa starom zastavicom UsesSheets, 10 je GENERIC sa UsesCode); zastavice se menjaju tek kad se tip izabere na stranici Zadatak.
- Verifikovano: `ui-task-types.mjs` (58 provera na kopiji baze: 5 tipova i zastavice, Configuration ne dira zastavice, svi načini predaje kroz pravi task API i pravi browser, rezultati i ZIP sa dijakriticima, research 1 netaknut,
  meni i stranica u browseru), `ng build` admina i task aplikacije, `tsc`, `node --check`. Admin API (4312) i task API (4314) vraćeni na pravu lokalnu bazu; task ng serve radi na 4304.
  Zastarelo: `ui-programmer-task.mjs` pretpostavlja prekidač u Konfiguraciji samo u `UsesCode` setup-u (i dalje radi jer ga postavlja SQL-om).

### Research design aligned with the ESI lecture (2026-11-27, local only, migration 060 not on Neon)

The "Nacrt istrazivanja" page and the study wizard (admin-dashboard-andrejkatin) follow the course "Empirijsko softversko inzenjerstvo" (ESI 2026, "Dizajniranje eksperimenata u SE"; slides + lecture notes 04-06, 08). PROTOCOL researches only; CLASSIC ones still answer `NOT_PROTOCOL`.
- `Sql/060_research_design_esi.sql` (additive, idempotent): `ResearchDesign` + ResearchQuestion, NamedDesign (D1..D5 of the lecture), SamplingStrategy, Population, PlannedSampleSize, AssignmentNotes; `ResearchVariable` + Scale, Source, role BLOCKING; FactorStructure gains FRACTIONAL / NESTED; new tables `ResearchHypothesis` (H0/HA, direction) and `ResearchThreat` (validity type, threat, design decision, strategy). No old value was removed (MODERATOR / MEDIATOR / COVARIATE, WAITLIST still load).
- Sections in lecture order: question + hypotheses, variables (factor / dependent / constant / blocking, with the strategy table), design (approach, factors, between/within, sessions, control, blinding, the five named designs with matrix and verdict, a decision-tree guide), sample (population, strategy, planned N), groups (red flags of non-random assignment, assignment notes) and objects (tasks), threats to validity. The wizard has 8 steps in that order.
- Isolation: groups, tasks, participants, assignment (`AssignmentMode` is the only design column the engine and the import read), protocol and lab sequences are untouched. A PUT that does not carry `hypothesesList` / `threats` leaves them as they are. Verified by a fingerprint of every existing research before and after the test.
- Neon: back up first, then apply 060 BEFORE deploying the admin (the design GET selects the new columns).

### Post-demo changes: progress page, Intro in the lab, naming, TLX popup, timeline, consent decline (2026-12-01, local only — not committed or deployed)

Six changes after the live demo of research 343 ("BeyondAI - Demo research"). Everything is opt-in / PROTOCOL-only; classic researches (1, 10, 90, the pilot) are untouched.
Migration `Sql/063_progress_portal.sql` (applied to the local DB only): `Research.UseProgressPortal` and `ParticipantPortalLink` (one never-expiring token per participant).

- **"Podešavanje instrumenta" instead of "baseline"** everywhere a person reads it (Code Review screens and backend `detail` messages, the admin UI and its i18n). Identifiers, EEG markers (`BASELINE_*`) and tables keep their names.
- **Intro inside the lab** (`Config.labIntro` on the lab Code Review step): `reviewPlan` prepends an Intro session (`SessionId 1`, `SequenceOrder 0`, uses the research's `IsIntro` PR). Opening session 1 (`openLabSession`) also opens the Intro;
  `GetLabGateAsync` treats `SequenceOrder 0` as having no setup and no release; `start-review` never touches the EEG recorder for it. After the decision the review app shows a short "one scale left" screen (`introOnly`), NASA-TLX saves, and for a
  PROTOCOL research the Intro skips the post-session questionnaire: the popup's Continue marks the session finished (`SessionFinishService`) and returns to the review app. `afterReviewSession` counts only `seq > 0`. The online intro steps (material + standalone TLX) were removed from research 343.
- **Progress page** (opt-in `Research.UseProgressPortal`, toggle in Configuration): the engine mails only the CONSENT step and, once consent is in, ONE message (`kind: 'PORTAL'`, `sendPortalMail`, once-only via `ParticipantPortalLink.MailedAt`). Every later step is only made available (status SENT, no mail; optional steps all in one pass).
  Forms app `/p/:token` (`GET /api/portal/:token`, `POST .../steps/:id/open` which asks the engine's `POST /api/protocol-engine/step-url` for the live link, never rotating a working token): vertical timeline, lab step + its after-session-1 booking = ONE item without a button, closing questionnaire a separate last item.
  REI-40, Big Five, demographics, booking and forms get a "back to my steps" button (`GET /api/link/:token/portal`, sessionStorage `beyondai-portal-url`). Admin participant page: copy the page address / send the message again (`POST .../participants/:pid/portal`).
- **NASA-TLX**: research 343 has `TlxIncludeWeightings = false` (scales only). The inline "Rezultati sačuvani" banner is a popup (`saved-popup`); the variant depends on `session.config.decisionSatisfaction` (= PROTOCOL research) and `dbSessionId`.
- **Admin timeline**: the lab step is ONE item that expands into `lab.subSteps` (`computeLabSubSteps` in `server/protocol/lab-sessions.mjs`: Intro, its TLX, then per session open / setup / release / review / TLX / questionnaire, the booking of session 2 and the closing questionnaire);
  the Open / Release / take-back buttons live on the matching part. The old separate "Laboratorijske sesije" block is gone.
- **Consent decline**: forms consent page has a danger-coloured "Ne želim da učestvujem" button with a confirmation dialog; confirming sets `Participant.ExcludedAt` + `ExclusionReason = 'CONSENT_DECLINED'`, records no consent, completes no step; the engine (`advanceParticipant`, `advanceAllDue`, `start-all`) skips excluded participants. The classic `consent-andrejkatin` app was not changed.
- **Gotchas**: booking slots of the demo were removed by the protocol PUT (steps are recreated), run `docs/demo/make-slots.mjs` again; a `PROTOCOL_LOCKED` PUT means the participant has progress (use `docs/demo/reset-demo.sql`); a `vite-error-overlay` on a dev server means restart that `ng serve`.
- Verified: `docs/demo/post-demo-test*.mjs` (real servers, fake relay), `ui-post-demo.mjs` (22 checks) and `ui-tlx-popup.mjs` (11) in Chromium, `dotnet test` 47/47, production builds of admin, forms, booking, REI-40, Big Five, demographics, NASA-TLX and Code Review, `npm run audit:scope` 41/41.

### Interview questionnaire: the researcher types the participant's answers in (2026-12-04, local only; migration 067 not on Neon)

A new kind of questionnaire for a conversation with the participant (a transcript). The researcher defines the questions; during the talk they type the participant's
answer into a text box under each question, on the participant's page in the admin portal. The participant never sees it: no e-mail, no link, nothing on their progress page.
It can be used at several points of one protocol (e.g. before each of two lab sessions).

- **Model** (`Sql/067_questionnaire_interview.sql`, additive, applied to the local DB only): `Questionnaire.Kind` (`SURVEY` default | `INTERVIEW`) and `QuestionnaireResponse.IsDraft`.
  An interview holds only TEXT questions and HEADING section titles, nothing is required (`questionnaires/routes.mjs` `checkItemsForKind`). The kind cannot change once the questionnaire has
  answers or is used by a step (`409 KIND_LOCKED`). It is used through the ordinary QUESTIONNAIRE protocol step: the protocol save (`protocol/routes.mjs`) looks the kind up and rewrites the
  step to `Config = { interview: true, afterReviewSession? }`, `Delivery = MANUAL` (openImmediately / onSite / per-group are dropped; an interview cannot be a per-group questionnaire,
  `INTERVIEW_NOT_BY_GROUP`). The same interview can be several steps; each step has its own answer (unique per participant + step).
- **Timing**: in the order of the protocol, or `afterReviewSession` 1 / 2 when the protocol has a lab Code Review step before it (the editor shows a "Kada se održava" select only then).
  "Before session 1" = put the step before the lab step. The next lab session cannot be opened until the interview before it is finished or skipped: `missingPrerequisites(sql, guid, { sessionOrdinal })`
  in `protocol/engine.mjs` (steps before the lab step as before, plus interviews with `afterReviewSession < sessionOrdinal`); `openLabSession` passes the session's order.
- **Engine** (`isInterview` / `isHandDriven` in `engine.mjs`): reaching an interview step sets it SENT (waiting for the researcher) with no mail, token or link (`sendStep`, `resendStep`, `portalStepUrl`,
  `afterReviewPass`); `isDone` ignores drafts. Forms app (`forms-andrejkatin/server.mjs`): `resolveStepLink` answers NOT_FOUND for an interview step and `buildPortalItems` skips it.
- **Typing it in**: `GET|PUT /api/admin/protocol-progress/:rid/participants/:pid/steps/:stepId/interview` (PUT needs OWNER/COLLABORATOR and a started participant, `409 NOT_STARTED`; answer up to 20000 characters,
  keys must be TEXT item keys). `complete:false` saves a draft, `complete:true` finishes it and completes the protocol step (`markStep`); a finished interview can still be corrected and stays finished.
  Timeline `activity` is `INTERVIEW_DRAFT` / `INTERVIEWED`; the lab course gets an `INTERVIEW` part (`computeLabSubSteps`, `interviews`).
- **Admin UI**: Questionnaires editor has a Questionnaire / Interview switch (interview: text questions + headings only); protocol editor hides delivery, e-mail text, on-site / open-immediately / per-group
  for an interview step; participant page has `InterviewPanelComponent` (`protocol-participants/interview-panel.component.*`): a text box per question that grows with the text, draft saved on the server
  4 s after the last keystroke and in this browser's `localStorage` at once (restored with a note after a lost connection), "Završi intervju", then "Sačuvaj izmene".
  Results: the questionnaire results page lists interviews with a badge, the raw table keeps line breaks, the aggregate tab shows each answer next to the participant and the step
  (`byParticipant`), the step filter separates "before session 1" from "before session 2"; drafts are not in the results, the overview skips interviews. `docs/demo/clone-research.mjs` copies the kind.
- **A research already in progress** (e.g. 355): the order is frozen up to the last step a participant started, so an interview "before session 1" cannot be added there; "after session 1 / before session 2" can be appended.
- **Verified**: `docs/demo/interview-test.mjs` (58 API checks incl. lab gating, real admin + forms APIs, throwaway researches) and `ui-interview.mjs` (42 browser checks, dark / light, sr / en);
  `npm run audit:scope` 43/43; admin production build clean. Restart the admin API (4312) and forms API (4316) after pulling this.
- **Not done**: Neon migration 067 and deploy (on approval), audio or automatic transcript, non-text interview questions.

### EEG Quality in the recording; results shown right after a lab session (2026-12-04, local only)

- **Recorder** (`EmotivEEG_DataCollecting/Program.cs`, a separate repo, not committed): the `eq` stream (what the Emotiv app calls EEG Quality) is now written to the CSV as six
  columns after the 25 pow columns: `eq_overall` (0-100) and `eq_AF3 .. eq_AF4` (0-4), read by the column NAMES Cortex announced (never by position); a blank cell means no `eq` frame in the last 5 s.
  The header is built by `CsvHeader()`, marker rows are as wide as data rows. `signal_quality` stays the contact quality of the `dev` stream. All CSV appends go through one lock (`AppendCsvLineAsync`):
  before, a marker and a data row written at the same moment could collide and the marker was lost (one real recording lacks several START markers). `EEG_SIMULATE=1` now also emits `eq` frames.
- **Admin parser** (`server/eeg/insight5.mjs`): reads the old 29-column and the new 35-column header; the rest of the header must match exactly. For a recording with `eq_overall` a row is usable when it is >= `MIN_EEG_QUALITY` (90),
  otherwise (older recordings) contact quality >= `MIN_SIGNAL_QUALITY` (50); each window reports `usableCriterion`, `contactUsableShare`, `avgEegQuality`; `analysis-export` gets `eeg_task_usable_criterion`.
  A missing phase marker is rebuilt from the first data row carrying that phase in its `sessionNumber` column (a real marker within 2 s wins, a stray one far away does not), and `BASELINE_DONE` closes the typing phase.
  Test: `docs/demo/eeg-quality-parser-test.mjs` (11 checks).
- **Results right after a lab session** (`server/protocol/session-results.mjs`, `loadSessionResults` / `resultOfSession`): decision and comment, review time (release -> decision), NASA-TLX score (weighted, else raw),
  the post-session questionnaire, number of messages to the AI, and the EEG recording (arrived? usable share per baseline phase and the task, average EEG Quality, which criterion). EEG analysis is cached per recording
  (id + upload time + rows). It is returned as `lab.sessions[].result` on the participant timeline and as `lab[].result` (without the long texts) in the participants matrix.
  UI: `SessionResultComponent` (`protocol-participants/session-result.component.*`): a full card under the "post-session questionnaire" part of the lab course on the participant page (with "Prikaži odgovore"), and one line of chips
  per session on "Sesije u laboratoriji". A finished session in an EEG research without a recording shows a warning chip. No quality threshold is judged for the researcher: the shares are shown, the criterion is stated.
  Test: `docs/demo/ui-session-result.mjs` (9 checks on a finished session, read-only).

### EEG: baseline apart from the session, segments from the activity log; lab page glance; NASA-TLX in Results (2026-12-04, local only)

- **One CSV, two parts on screen.** `GET /api/admin/eeg/:pid/session-analysis?sessionId=` (`server/eeg/session-analysis.mjs`, `activity-segments.mjs`, helpers in `insight5.mjs`: `findPhaseWindow`, `findTaskWindow`, `statsOfRows`,
  `isUsableRow`, `usesEegQuality`). **Baseline** = EYES_CLOSED, EYES_OPEN, READING, TYPING (the pause REST is recorded but never shown): band power over time (1 s bins, [start+5 s, end)), usable share, EEG Quality, CLI, EI.
  **Session** = [first *_START marker + 5 s, DECISION): band power, CLI and EI over time (~600 points, gap-preserving smoothing), averages for the whole session and per activity. Only USABLE rows count (EEG Quality >= 90, else
  contact >= 50); a bin with no usable row is a gap in the chart. CLI = mean(theta/alpha) over AF3 and AF4; EI = mean over 5 channels of (betaL+betaH)/(theta+alpha).
- **Activities from the activity log** (UTC, same `SessionId` as the EEG): `AI_CHAT` (message being written + send + reply; in Hybrid the open chat panel, from `HybridChatOpened/Closed` events, or from the clicks "Pitaj AI asistenta" / "Zatvori chat"
  in older logs), `DOCS` (section open: `SectionCollapse` intervals), `CODE` (file diff on screen), `DESCRIPTION`, `DECISION` (form open). Intervals may OVERLAP; each average is over the activity's own stretches (user's choice). They describe what was
  on the screen, not where the participant looked (in Report mode a section is almost always open, so DOCS covers nearly the whole session). EEG timestamps are now read as UTC (`toEpochMs`) so they line up with the log.
  Code Review frontend: `app.component.ts` `openHybridChat()/closeHybridChat()` log `HybridChatOpened/Closed`.
- **UI**: `participants/eeg-session-view/` (used on the participant page for a PROTOCOL research instead of the old combined charts: baseline cards, session charts with activity lanes, averages table, CLI/EI bars) and
  `shared/eeg-timeline-chart` (linear time axis, lanes plugin, optional log axis; session waves use a log axis because one theta spike flattens the other bands). Activity colours `--color-activity-*` in `styles.scss`
  (picked by search: worst-case OKLab distance under normal/protan/deutan/tritan >= 10.7 dark, >= 11.1 light). Chart components must receive stable arrays (computed signals), not new arrays from template function calls (that rebuilt the charts on every change detection).
- **Bug found**: `GET /api/admin/researches/:id` did not return `flowMode`, so the participant page never showed the per-session EEG tabs for protocol researches; fixed.
- **Lab page** ("Sesije u laboratoriji"): the EEG chip is now one glance ("EEG: baseline najslabije X% (aktivnost) · sesija Y% · EEG Quality Z%", green >= 90, amber < 90, red < 50: a display convention) and finished sessions have a "Detalji"
  button that opens the full result card (read from the participant timeline, kept up to date while open). `session-results.mjs` leaves the pause out of the baseline summary.
- **NASA-TLX in Results**: the menu entry also shows for a PROTOCOL research with a Code Review step (the TLX runs inside it, there is no NASA_TLX step). `GET /results/tlx?mode=conditions` gives mean/SD/n per condition (Report, AI mode, classic AI,
  Introduction apart; excluded and test participants left out); raw rows carry `Condition`; the page (`results-tlx.component.*`) shows the conditions table and a grouped bar chart, and hides the weighted column/card when nobody has a weighted score.
- **Tests**: `docs/demo/eeg-session-analysis-test.mjs` (33), `eeg-quality-parser-test.mjs` (11), `ui-eeg-session.mjs` (17), `ui-lab-eeg-tlx.mjs` (24), `ui-session-result.mjs` (9); `audit:scope` 43/43; admin production build clean.
  Restart the admin API (4312) after pulling this.

- **Rezultati sesija (2026-12-04, local only)**: nova stranica u meniju Rezultati ("Rezultati sesija", prva stavka, samo za PROTOCOL istraživanje sa laboratorijskim Code Review korakom: `StudyConfigStoreService.protocolLabMode`). `/results/sessions` je tabela svih laboratorijskih sesija svih ispitanika (jedan red po ispitaniku i sesiji, bez Introa): ID i šifra, grupa, sesija i PR, uslov (Report / AI mode / AI klasični), kompaktni čipovi rezultata (odluka, vreme, TLX, upitnik, EEG), filteri (uslov, pretraga, "Samo završene" uključeno), vidljivo dugme "Detalji" i klik na red, osvežava se na 10 s. `/results/sessions/:participantId?session=<id>` prikazuje punu karticu rezultata i EEG (baseline odvojen od sesije) uz izbor sesije (segmentirano dugme, `session` u URL-u). Podaci iz postojećih ruta (`protocol-progress` matrica i timeline), bez izmena servera. Lab stranica ima u bloku detalja link "Pun prikaz u rezultatima (sa EEG-om)". Test: `docs/demo/ui-results-sessions.mjs` (17 provera, sr/en, tamna/svetla). Gotcha: `ng serve` zna da ostane na starom neuspelom buildu posle brzih izmena, dodirni fajl da pokrene rebuild.

- **Intro tura u laboratoriji, veći Hybrid chat, žuti semafor (2026-12-09, local only)**: tura `buildLabIntroTourSteps` više nema korak u kome ispitanik piše poruku AI chatu (samo prikaz chata, tekst `labChatBody` pominje dugme Proširi); prebacivanje moda u turi (`switchToMode`) preskače isti mod i primenjuje podrazumevani raspored novog moda. Hybrid: dokumentacija 30% / chat 70% desne kolone (`hybridDocsHeightPct = 30`). EEG uživo: srednji nivo pločica je jasno žut (`--eeg-yellow`, tamna #facc15 / svetla #e0b000; glave elektroda i dalje koriste narandžasti `--eeg-fair`). `ng build` produkcija čist za CR i admin; testovi sa pravim serverima nisu ponovo pokretani.

- **EEG: engagement/load uživo prema baseline-u i jedna mera opterećenja (2026-12-11, local only)**: pločice na stranici EEG uživo porede prosek poslednjih 40 s sa baseline-om iste osobe (otvorene oči, median ± 0,5 SD; izvori u `admin-dashboard-andrejkatin/docs/eeg-live-lan.md`), bez fiksnih pragova.
  Cognitive load (CLI) je svuda **frontalni theta (AF3, AF4) prema Pz alpha** (`computeIndices` -> `computePrimaryLoad` u `server/eeg/insight5.mjs`): uživo, sačuvani rezultati sesija, stari klasični prikaz i izvoz. Ranije napomene o theta/alpha na AF3 i AF4 su zastarele. Prosek je osetljiv na skokove kad je Pz alpha blizu nule.

### Uputstvo za postavljanje uređaja pre provere signala (2026-12-15, local only)

Ispitanik pre svake provere signala (uvodna sesija i pre Sesije 2, tj. kad je `signalCheckPending`) prvo vidi stranicu "Postavljanje uređaja": četiri crteža (Emotiv Insight, srpski i engleski, `frontend/src/assets/device-fit/step<N>-<sr|en>.svg`)
sa koracima kao pravim tekstom (`translations.ts` `deviceFit`), napomenom šta sledi i dugmetom "Uređaj je postavljen, nastavi" koje pritiska ispitanik; dugme je lepljivo pri dnu ekrana.
Posle njega ide provera signala sa dugmetom koje pritiska istraživač, kao do sada. Komponenta `features/device-fit`, grana u `study-login`; da je ispitanik video uputstvo pamti se u `sessionStorage` po ispitaniku i sesiji
(aplikacija briše `?link=` iz adrese, pa se ponovnim otvaranjem linka u istom tabu uputstvo ne prikazuje opet). Nema izmene backend-a ni baze. Crteži se prave skriptom (Playwright, SVG po koracima); izvorna velika slika je bila u Downloads.
Test: `docs/demo/ui-device-fit.mjs` (34 provere, simulirani odgovori servera); `ui-signal-check.mjs` i `dry-3-baseline-ui.mjs` ažurirani da kliknu i ovu stranicu.

### Podešavanje instrumenta: različiti tekstovi po sesiji; poruka kad nema termina (2026-12-16, local only)

- **Tekstovi za čitanje i prekucavanje** su različiti u prvoj i drugoj laboratorijskoj sesiji (ista tema: istorija i stanovništvo Srbije, drugi tekst). Backend (`GetBaselineStatusAsync` → `BaselineStatus.TextVariant`, odgovor `textVariant`) javlja 1 za `SequenceOrder` do 1 i 2 za drugu sesiju; frontend (`baseline.component`, `readingText2`/`typingText2` u `translations.ts`) bira tekst. Stariji backend ne šalje polje i frontend tada uvek koristi prvi tekst. Podnaslov „Prekucajte tekst što tačnije i brže možete“ je uklonjen (ključ `typingLabel` obrisan). Backend treba restartovati da bi druga sesija dobila drugi tekst (restart prekida sesije u toku).
- **Forms (stranica koraka učesnika)**: korak zakazivanja bez slobodnih termina (`NO_SLOTS_AVAILABLE` iz motora) više ne prikazuje grešku nego informativnu poruku „Trenutno nema dostupnih termina…“ (`PORTAL.NO_SLOTS`); ostale greške ostaju opšta poruka.
- Testovi: `docs/demo/ui-baseline-texts.mjs` (20 provera), `docs/demo/ui-portal-no-slots.mjs` (7), `dotnet test` 85/85.

### Izmene posle druge lab grupe: tekstovi podešavanja, trajanja, aktivnost uživo, pomeranje dijaloga (2026-12-18, local only)

- **Tekstovi podešavanja instrumenta**: sesija 1 ostaje kako je bila (čitanje: istorija Srbije, prekucavanje: stanovništvo). Sesija 2: čitanje je **geografija** Srbije (~205 reči sr / 238 en), prekucavanje je **kultura** Srbije
  (~107 sr / 123 en), iste dužine kao prvi par (`readingText2`/`typingText2` u `translations.ts`). Varijantu bira backend po `SequenceOrder` (>= 2 je druga sesija). Test: `docs/demo/ui-baseline-texts.mjs` (27 provera).
- **Uvodni ekran merenja** nabraja aktivnosti sa trajanjem u zagradi ("Pauza (30 s)", ostale 60 s; `BaselineComponent.durationLabel`), isto i opis u adminu (`PROTOCOL.REVIEW_BASELINE_HINT`, i redosled je ispravljen: oči zatvorene pa otvorene).
- **EEG uživo, poslednja aktivnost**: lanac Code Review backend -> admin -> stranica radi (proveren uživo sa lažnim rekorderom: start pregleda, događaji, `lastActivity` na portalu). Admin strana je postala tolerantnija
  (`visibleActivity` u `server/eeg-live/state.mjs`): aktivnost se prikazuje i kad rekorder u tom trenutku nije u stanju "snima", ID-ovi se porede bez obzira na velika/mala slova, sakriva se samo kad rekorder snima DRUGOG učesnika ili kad je starija od 15 min;
  ne briše se više pri kraju snimanja ni pri prekidu veze rekordera. Uzrok nestajanja u labu nije nađen u kodu: ako se ponovi, proveriti da admin API i Code Review backend dele istu `PROTOCOL_ENGINE_SECRET` / `AdminDashboard__EngineSecret`
  (bez nje backend ne šalje ništa). Test: `docs/demo/eeg-activity-test.mjs` (6 provera, `ADMIN_PORT`). **Admin API se mora restartovati** da bi nov kod važio.
- **Dijalog za donošenje odluke** se može pomerati mišem: hvata se za naslovnu traku (kursor "grab"), samo se pomera (veličina ista), uvek ostane bar 80 px na ekranu, pomeranje ne zatvara dijalog ni kad se pusti iznad zatamnjenog dela,
  tekst komentara se ne gubi, novi dijalog opet počinje u sredini. Test: `docs/demo/ui-decision-drag.mjs` (16 provera).

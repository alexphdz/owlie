# Owlie Roadmap

Living record of what is built and what remains. Update this file at the end of every work block: move items between sections, add decisions, and keep the "Next up" list to at most three items.

Source of truth for the design: [`overview.md`](../overview.md). Detailed plans for each phase live in `specs/`.

Last updated: 2026-12-10

---

## Status at a glance

| Phase | Scope | Spec | Status |
|---|---|---|---|
| 0 | Environment and tooling | `specs/00-environment.md` | Done |
| 1 | Database: schema, `match_incidents`, RLS, seed, retrieval eval | `specs/01-database.md` | Done (retrieval 10/10) |
| 2 | Edge Function `investigate`: loop, tools, validation | `specs/02-agent.md` | Done (agent eval 15/15) |
| 3 | Screen with Realtime (functional, no visual polish) | `specs/03-screen.md` | Done (verified in browser: live steps, outcome, no console errors) |
| 4 | Edge Function `close` and precedent feedback loop | covered by `specs/02-agent.md` | Done (incident 14 closed and returned as precedent) |
| 5 | Agent eval end to end, demo rehearsal | `specs/05-evals.md` | Eval done; demo rehearsal pending |
| 6 | Deploy: Supabase cloud + GitHub Pages | `specs/06-deploy.md` | Supabase done (functions, secret, seed, embeddings, smoke test OK); GitHub Pages publishing |
| 6 | Visual design | `specs/06-ui.md` | Design system exported to `design/` and applied to `index.html` from the Claude Design canvas (2026-12-11); browser check pending |

Status values: `Not started`, `In progress`, `Blocked`, `Done`.

---

## Next up

1. Rehearse the demo script in the browser (README → Demo script); run `npm run demo:reset` first for a clean DB.
2. Record a fallback video of a full run.
3. Open `index.html` (npm run demo:ui) and check the five states against the Claude Design canvas; fix spacing/wrapping issues. Optional: sweeper for incidents stuck in `investigating`.

---

## Done

- [x] 2026-12-10 — `overview.md` rewritten in English with validation layers, RAG placement and eval design.
- [x] 2026-12-10 — `context/roadmap.md` created.
- [x] 2026-12-10 — `specs/00-environment.md` written; `.env.example` added; Docker daemon confirmed running (29.5.2).
- [x] 2026-12-10 — Remote `origin` set to github.com/alexphdz/owlie and pushed.
- [x] 2026-12-10 — Migration + seed validated against a throwaway pgvector Postgres container (10 resolved rows, match_incidents works, anon insert denied).
- [x] 2026-12-11 — Deployed to Supabase project `pcpcggguxzrgzpursyxm` (us-east-1): migration via GitHub integration, grants migration, secret, 3 functions, seed + backfill, retrieval eval 10/10 on cloud, smoke test on cloud (report 88% precedent 1 in 8.7 s; escalation in 7.3 s). `config.js` points at the cloud; GitHub Pages enabled at https://alexphdz.github.io/owlie/.
- [x] 2026-12-11 — Everything executed: stack up, retrieval eval 10/10, smoke test OK, agent eval 15/15 with 0 false reports. README with demo steps. Known issue: a functions-server restart mid-run leaves incidents stuck in `investigating` (ids 12, 13).
- [x] 2026-12-10 — Phases 3 and 5 code written: `index.html`, `specs/03-screen.md`, `specs/05-evals.md`, `evals/cases.jsonl` (15), `evals/agent.ts`. Not run.
- [x] 2026-12-10 — Phase 2 code written and type-checked with tsc against SDK 1.20.0 / Zod 4.6.7: `specs/02-agent.md`, `_shared/tools.ts`, `investigate/` (loop, invariants, hard stops), `close/`. Strict schemas verified free of unsupported keywords.
- [x] 2026-12-10 — Phase 1 code written: `specs/01-database.md`, migration, seed (10 incidents), `_shared/embed.ts`, `_shared/db.ts`, `embed` function, `evals/retrieval.ts` + cases. Not executed yet (CLI blocked).

---

## Pending

### Phase 0 — Environment and tooling

- [x] Supabase CLI: Homebrew refused (outdated Xcode CLT). Pinned `supabase@3.6.0` as devDependency; run as `./node_modules/.bin/supabase`.
- [x] Decide: local stack with Docker (see spec 00). Cloud optional in Phase 5.
- [x] `ANTHROPIC_API_KEY` set in `supabase/functions/.env` by the user.
- [x] `supabase init` done (CLI 3.x → `config.jsonc`, per_worker + Deno 2 by default).
- [x] `supabase start` running; keys in `.env.local`.

### Phase 1 — Database

- [x] Migration written: `vector` extension, `incidents`, `steps`, CHECK constraints, HNSW index.
- [x] Migration written: `match_incidents(query, n, min_similarity)` returning only `resolved` incidents.
- [x] Migration written: RLS, anon select only on both tables.
- [x] Realtime publication includes `steps` and `incidents`.
- [x] `seed.sql` with 10 resolved incidents (ids 1–10). Embeddings filled by `embed` function `{"backfill":true}`.
- [x] `evals/retrieval.ts` + `retrieval-cases.json` written. Pass bar 9/10.
- [x] `db reset`, backfill (10), retrieval eval 10/10 top-1.
- [x] Decision: keep `gte-small`. Similarity floor calibrated to 0.91 (true precedents 0.92–0.99, unrelated 0.84–0.89).

### Phase 2 — Agent (`investigate`)

- [x] `_shared/tools.ts`: Zod 4 schemas for the five tools → strict JSON Schema (unsupported constraints stripped, enforced by safeParse).
- [x] `_shared/embed.ts` + `_shared/db.ts` shared by `investigate`, `close`, `embed`.
- [x] System prompt (`investigate/prompt.ts`): alert delimited as untrusted data, honesty rules, terminal-tool rule.
- [x] Pre-search before the first model call.
- [x] Loop with hard stops: 5 hypotheses, 12 iterations, `max_tokens`, `refusal`, end of turn without terminal tool, exceptions → escalate from code.
- [x] Business invariants: `precedent_id` from this run's search results, `discard`/`emit_report` reference an open hypothesis, confidence < 70 rejected.
- [x] Each tool call inserts a `steps` row with `kind`, `content`, `payload`.
- [x] `usage` stored per incident (tokens, iterations, duration, model).
- [x] Function receives `{alert}`, sanitizes it, inserts with service role, returns 202 `{incident_id}`, continues via `EdgeRuntime.waitUntil`.
- [x] Smoke test: slow-query → reported, precedent #1, 85%, 7 s; unrelated → escalated, 6 s.

### Phase 3 — Screen

- [x] `index.html` with three functional zones; no styling work beyond readability.
- [x] Invoke `investigate` with `{alert}`, subscribe to `steps` and `incidents` via Realtime.
- [x] Render the report or escalation when the incident status changes.
- [x] Close form (real cause, fix) calling `close`.
- [x] Recent incidents list.
- [x] Browser check 2026-12-11: recent list, detail of #30, live investigation #48 (steps 1→2→4, report in 11 s), zero console errors. Close step still to rehearse by hand.

### Phase 4 — Close

- [x] Edge Function `close`: Zod-validated input, 409 while investigating, sets `real_cause`, `fix`, `resolved`, embedding.
- [x] Closed incident #14 returned by the initial search with similarity 1.00.

### Phase 5 — Evals and demo

- [x] `evals/cases.jsonl`: 15 labeled cases, 10 positive + 5 negative.
- [x] `evals/agent.ts`: grades decision, false-report rate, precedent hit, severity, cause keywords, final state, steps, tokens, latency, cost; saves JSON results.
- [x] Baseline recorded below (2026-12-11).
- [ ] Demo script rehearsed; full run recorded as fallback.

---

## Blockers

| Blocker | Needed from | Since |
|---|---|---|

---

## Decisions

| Date | Decision | Why |
|---|---|---|
| 2026-12-10 | Model: `claude-sonnet-5-5` | Fast enough for a sub-minute diagnosis inside the Edge Function time limit. |
| 2026-12-10 | No agent framework; SDK `betaZodTool` + own loop | ~100 lines, full control over hard stops and invariants. |
| 2026-12-10 | Every model output is a strict tool call | Turns output validation into schema validation; no free text to parse. |
| 2026-12-10 | Final state guaranteed by code, not by the model | Sonnet 5.5 rejects forced `tool_choice`; the loop escalates on any non-terminal ending. |
| 2026-12-10 | Only `resolved` incidents are precedents | An unconfirmed report must not feed future diagnoses. |
| 2026-12-10 | Pre-search before the first model call | Model always starts with precedents; tool stays for refined queries. |
| 2026-12-10 | Similarity threshold 0.75 surfaces "no clear precedents" | Explicit signal for honest escalation. |
| 2026-12-10 | Retrieval eval runs before any agent code | Cheapest way to settle the embedding risk early. |
| 2026-12-10 | Local Supabase stack with Docker; evals run on Node 25; embeddings only inside Edge Functions | Zero accounts to set up, clean DB per eval run, no Deno install. |
| 2026-12-10 | Browser has select-only RLS; Edge Functions insert with service role | Smallest attack surface; `investigate` takes `{alert}` and returns the id. |
| 2026-12-10 | Manual loop on `messages.create`, not the beta tool runner | Needs to stop right after a terminal tool, insert step rows and enforce invariants per call. |
| 2026-12-10 | `effort: "medium"`, adaptive thinking, `max_tokens` 4096 | Recommended Sonnet 5.5 start for multistep tool use; tool inputs are small. Tune with the agent eval. |
| 2026-12-10 | No refusal fallback model | A refusal is escalated by code, which is already the right product outcome. |
| 2026-12-11 | Hosted DB gets an explicit grants migration | GitHub-integration migrations did not apply default privileges; anon had no SELECT. |
| 2026-12-11 | Cloud DB operations via `supabase db query --remote` (one statement per call) | No DB password needed; multi-statement files are rejected. |
| 2026-12-10 | Visual design deferred | Priority is a working, testable loop. |

---

## Eval results

| Date | Eval | Result | Notes |
|---|---|---|---|
| 2026-12-11 | retrieval | 10/10 hit@3, all rank 1 | true precedent 0.92–0.99; best unrelated 0.84–0.89 → floor 0.91 |
| 2026-12-11 | agent | decision 15/15, false reports 0/5, precedent 10/10, severity 9/10, cause keywords 10/10, final state 15/15 | avg 4.1 steps, 7.5 s, $0.327 total (sonnet-5-5, effort medium). `evals/results/agent-2026-12-11T02-06-24-402Z.json` |

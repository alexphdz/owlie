# Owlie Roadmap

Living record of what is built and what remains. Update this file at the end of every work block: move items between sections, add decisions, and keep the "Next up" list to at most three items.

Source of truth for the design: [`overview.md`](../overview.md). Detailed plans for each phase live in `specs/`.

Last updated: 2026-12-10

---

## Status at a glance

| Phase | Scope | Spec | Status |
|---|---|---|---|
| 0 | Environment and tooling | `specs/00-environment.md` | In progress (blocked on CLI reinstall) |
| 1 | Database: schema, `match_incidents`, RLS, seed, retrieval eval | `specs/01-database.md` | In progress (code written, not yet run) |
| 2 | Edge Function `investigate`: loop, tools, validation | `specs/02-agent.md` (pending) | Not started |
| 3 | Screen with Realtime (functional, no visual polish) | `specs/03-screen.md` (pending) | Not started |
| 4 | Edge Function `close` and precedent feedback loop | `specs/04-close.md` (pending) | Not started |
| 5 | Agent eval end to end, demo rehearsal | `specs/05-evals.md` (pending) | Not started |

Status values: `Not started`, `In progress`, `Blocked`, `Done`.

---

## Next up

1. User reinstalls the Supabase CLI and fills `supabase/functions/.env` (Phase 0).
2. Run Phase 1: `db reset`, backfill, retrieval eval; record the result.
3. Write `specs/02-agent.md` and build the `investigate` function.

---

## Done

- [x] 2026-12-10 — `overview.md` rewritten in English with validation layers, RAG placement and eval design.
- [x] 2026-12-10 — `context/roadmap.md` created.
- [x] 2026-12-10 — `specs/00-environment.md` written; `.env.example` added; Docker daemon confirmed running (29.5.2).
- [x] 2026-12-10 — Remote `origin` set to github.com/alexphdz/owlie and pushed.
- [x] 2026-12-10 — Phase 1 code written: `specs/01-database.md`, migration, seed (10 incidents), `_shared/embed.ts`, `_shared/db.ts`, `embed` function, `evals/retrieval.ts` + cases. Not executed yet (CLI blocked).

---

## Pending

### Phase 0 — Environment and tooling

- [ ] Reinstall Supabase CLI (`brew reinstall supabase`; installed 2.107.0 is killed on launch, stable is 3.4.0). Must be run by the user: the agent's permission mode blocks both `brew` and `npx supabase`.
- [x] Decide: local stack with Docker (see spec 00). Cloud optional in Phase 5.
- [ ] `ANTHROPIC_API_KEY` available for the function secret.
- [ ] `supabase init` and, if local, `supabase start`.

### Phase 1 — Database

- [x] Migration written: `vector` extension, `incidents`, `steps`, CHECK constraints, HNSW index.
- [x] Migration written: `match_incidents(query, n, min_similarity)` returning only `resolved` incidents.
- [x] Migration written: RLS, anon select only on both tables.
- [x] Realtime publication includes `steps` and `incidents`.
- [x] `seed.sql` with 10 resolved incidents (ids 1–10). Embeddings filled by `embed` function `{"backfill":true}`.
- [x] `evals/retrieval.ts` + `retrieval-cases.json` written. Pass bar 9/10.
- [ ] Run `supabase db reset`, backfill, and the retrieval eval. Record result below.
- [ ] Decision recorded: keep `gte-small` or switch to full-text search plan B.

### Phase 2 — Agent (`investigate`)

- [ ] `_shared/schemas.ts`: Zod schemas for the five tools, `strict: true`, `additionalProperties: false`.
- [ ] `_shared/embed.ts`: embedding helper shared by `investigate`, `close` and the seed script.
- [ ] System prompt: alert as delimited untrusted data, precedents as data, honesty rules.
- [ ] Pre-search before the first model call.
- [ ] Loop with hard stops: 5 hypotheses, 12 iterations, `max_tokens`, `refusal`, end of turn without terminal tool → escalate from code.
- [ ] Business invariants: `precedent_id` from this run's search results, `discard` references a registered hypothesis, confidence < 70 rejected.
- [ ] Each tool call inserts a `steps` row with `kind`, `content`, `payload`.
- [ ] `usage` stored per incident (tokens, iterations, duration).
- [ ] Function receives `{alert}`, inserts the incident with service role, returns `{incident_id}` immediately, continues in the background (`EdgeRuntime.waitUntil`).
- [ ] Smoke test from CLI with the worked-example alert and with an unrelated alert.

### Phase 3 — Screen

- [ ] `index.html` with three functional zones; no styling work beyond readability.
- [ ] Invoke `investigate` with `{alert}` (function inserts the incident and returns its id), subscribe to `steps` and `incidents` via Realtime.
- [ ] Render the report or escalation when the incident status changes.
- [ ] Close form (real cause, fix) calling `close`.
- [ ] Recent incidents list.

### Phase 4 — Close

- [ ] Edge Function `close`: validate input, set `real_cause`, `fix`, `status = 'resolved'`, compute embedding.
- [ ] Verify the closed incident is returned by `match_incidents` for a similar alert.

### Phase 5 — Evals and demo

- [ ] `evals/cases.jsonl`: 12 to 15 labeled cases, at least 4 negative (must escalate).
- [ ] `evals/agent.ts`: runs cases against the test database, grades decision, false-report rate, precedent hit, severity, final state, steps, tokens, latency, cost.
- [ ] Baseline numbers recorded here.
- [ ] Demo script rehearsed; full run recorded as fallback.

---

## Blockers

| Blocker | Needed from | Since |
|---|---|---|
| Supabase CLI binary killed on launch (exit 137) | User runs `brew reinstall supabase` (agent cannot: `brew` and `npx supabase` denied by permission mode) | 2026-12-10 |
| `ANTHROPIC_API_KEY` | User | 2026-12-10 |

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
| 2026-12-10 | Visual design deferred | Priority is a working, testable loop. |

---

## Eval results

| Date | Eval | Result | Notes |
|---|---|---|---|
| — | retrieval | — | not run yet |
| — | agent | — | not run yet |

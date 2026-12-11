# Spec 01 — Database, seed and retrieval eval

**Phase:** 1 · **Time budget:** 15 min · **Depends on:** Phase 0 · **Status:** see `context/roadmap.md`

## Goal

Schema, similarity search, RLS, ten seeded precedents with embeddings, and a retrieval eval that proves `gte-small` finds the right precedent. Exit: retrieval eval ≥ 9/10 top-3 hits.

## Decisions

| Decision | Choice | Why |
|---|---|---|
| Who inserts incidents | Edge Functions with service role; browser has **select only** | Smallest RLS surface. `investigate` receives `{alert}` and returns the new id. |
| Seed embeddings | `seed.sql` inserts rows with `embedding = null`; `embed` function `{backfill:true}` fills them | SQL cannot call the model. One curl after `db reset`. |
| Similarity | cosine, `similarity = 1 - (embedding <=> query)` | Standard for normalized `gte-small` vectors. |
| Index | HNSW `vector_cosine_ops` | Fine at any size; irrelevant at 10 rows but free. |
| Realtime | publication includes `steps` and `incidents` | Screen needs step rows and the status change. |
| Eval runtime | Node 25, zero dependencies, plain `fetch` | `node --env-file=.env.local evals/retrieval.ts` |

## Files

| File | Content |
|---|---|
| `supabase/migrations/20261210000000_init.sql` | extension, tables, CHECKs, index, `match_incidents`, RLS, realtime publication |
| `supabase/seed.sql` | 10 resolved incidents, ids 1–10 |
| `supabase/functions/_shared/embed.ts` | `embed(text) → number[384]` via `Supabase.ai.Session("gte-small")` |
| `supabase/functions/_shared/db.ts` | service-role client factory |
| `supabase/functions/embed/index.ts` | `{text}` → embedding · `{search, n, min_similarity}` → matches · `{backfill:true}` → embeds resolved rows missing a vector |
| `evals/retrieval-cases.json` | one paraphrased alert per seeded incident with `expected_id` |
| `evals/retrieval.ts` | hit@3 per case, summary table, exit 1 below 9/10 |

## Run

```bash
supabase db reset                                   # applies migration + seed
supabase functions serve --env-file supabase/functions/.env &
curl -s -X POST $SUPABASE_URL/functions/v1/embed \
  -H "Authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY" -H "Content-Type: application/json" \
  -d '{"backfill":true}'                             # expect {"embedded":10}
node --env-file=.env.local evals/retrieval.ts       # expect hits 9/10 or better
```

## Verification checklist

- [ ] `db reset` applies without error; `select count(*) from incidents where status='resolved'` = 10.
- [ ] Backfill returns `{"embedded":10}`; a second call returns `{"embedded":0}`.
- [ ] `select id, similarity from match_incidents(...)` returns only resolved rows, ordered by similarity desc.
- [ ] Anon key can `select` from `incidents` and `steps`; `insert` with anon key fails with 401/403.
- [ ] Retrieval eval ≥ 9/10. Result recorded in `context/roadmap.md`.

## Plan B

If hits < 7/10 or `Supabase.ai` throws: add `alert_fts tsvector generated always as (to_tsvector('english', alert)) stored`, GIN index, and a `match_incidents_fts(query text, n int)` using `websearch_to_tsquery` + `ts_rank`. The `search_similar` tool interface is unchanged.

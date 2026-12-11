# Owlie

The owl that stays awake on call so your team can sleep. Paste a production alert; Owlie searches past incidents, tests hypotheses in the open, and returns a report or escalates honestly. Built on Supabase (Postgres + pgvector + Edge Functions + Realtime) and Claude. Design: [`overview.md`](overview.md). Progress: [`context/roadmap.md`](context/roadmap.md).

## Run the demo locally

Prerequisites: Docker running, Node 22+.

```bash
npm install                                   # pins the Supabase CLI 3.6.0
cp .env.example supabase/functions/.env       # set ANTHROPIC_API_KEY
./node_modules/.bin/supabase start            # first run pulls images; prints the local keys
```

Put the printed `API_URL`, `ANON_KEY` and `SERVICE_ROLE_KEY` into `.env.local` (see `.env.example`). Then, in three terminals:

```bash
npm run functions:serve                       # 1. Edge Functions (investigate, close, embed)
set -a; . ./.env.local; set +a; npm run demo:reset   # 2. clean DB + seed + embeddings (expect {"embedded":10})
npm run demo:ui                               # 3. http://127.0.0.1:8080
```

Open http://127.0.0.1:8080. The page reads `config.js` (local values are committed; deploy overwrites them).

## Demo script (2 minutes)

1. Paste the alert from `evals/alerts/slow-query.json` → Investigate. Steps appear live; the outcome is a report with precedent #1, confidence ~85%.
2. Paste the alert from `evals/alerts/unrelated.json` → Investigate. Owlie escalates with what it ruled out instead of inventing a cause.
3. Close incident 1 with a real cause and fix. It becomes a precedent.
4. Investigate the slow-query alert again: the closed incident now shows up in the initial search.

## Live demo

https://raw.githack.com/alexphdz/owlie/main/index.html (page served from this repo; backend on Supabase cloud). Test guide: [`TESTING.md`](TESTING.md).

## Deploy

See [`specs/06-deploy.md`](specs/06-deploy.md): Supabase cloud for DB + functions, GitHub Pages for the page.

## Evals

```bash
npm run eval:retrieval    # does search find the right precedent? (10/10 on 2026-12-10)
npm run eval:agent        # 15 end-to-end cases: decision, false reports, precedent hit, cost, latency
```

## Layout

```
index.html                  screen
supabase/migrations/        schema, match_incidents, RLS, realtime
supabase/seed.sql           10 resolved incidents
supabase/functions/         investigate (agent), close, embed, _shared (tools, embed, db)
evals/                      retrieval + agent evals, labeled cases, sample alerts
specs/                      one spec per phase
context/roadmap.md          living done / pending record
```

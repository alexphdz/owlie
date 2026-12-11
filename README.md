# Owlie

> The owl that stays awake on call so your team can sleep.

**Live demo:** https://rawcdn.githack.com/alexphdz/owlie/92ba697/index.html (click "Open the page" once) · **Test guide:** [`TESTING.md`](TESTING.md)

Owlie is an on-call diagnosis agent for small engineering teams. When a production alert fires, it does the first 20 minutes of work a human would do at 3 a.m.: it looks up similar past incidents, forms hypotheses, tests them against the evidence, discards the ones that do not hold, and delivers a report. If nothing holds, it escalates to a human and says exactly what it already ruled out. It never invents a cause.

Built in a 90-minute hackathon on **Supabase** (Postgres, pgvector, Edge Functions, Realtime) and **Claude**.

## The problem

Teams of 2 to 20 engineers have on-call rotations but no SRE team and no incident-management tooling. Most pages are repeats: the fix is written in an old incident that nobody can find in time. The person on call spends the first stretch of every incident reading logs and trying to remember.

## What Owlie does

1. **An alert comes in.** Paste the alert text or a log fragment and click Investigate.
2. **Owlie investigates in the open.** A live timeline shows each step: which precedents it found and how similar they are, which hypotheses it forms, why it discards one, which one holds.
3. **Owlie concludes** in under a minute with one of two outcomes:
   - **Report:** severity, probable cause, confidence, the precedent it relies on, recommended steps, and whether to wake someone.
   - **Escalation:** when no hypothesis reaches 70% confidence, it hands over to a human with the list of what was already ruled out.
4. **A person closes the incident** with the real cause and the fix. That incident becomes a precedent, so every resolved incident makes the next diagnosis better.

### What it is not

- It does not touch production. It only diagnoses and recommends.
- It does not replace your alerting system. It consumes what that system emits.
- It is not a chat. You hand it an alert and it returns a report.

## How it works

```
 Browser                        Supabase                          Anthropic
┌──────────────────┐  invoke     ┌───────────────────────┐  loop   ┌────────┐
│ index.html       │────────────▶│ Edge Function         │◀───────▶│ Claude │
│ + supabase-js    │             │ "investigate" (Deno)  │         └────────┘
│                  │ Realtime    └───────────┬───────────┘
│                  │◀────────────┌───────────▼───────────┐
└──────────────────┘             │ Postgres + pgvector   │
                                 └───────────────────────┘
```

| Piece | How |
|---|---|
| **Agent loop** | `claude-sonnet-5-5` with five tools: `search_similar`, `register_hypothesis`, `discard_hypothesis`, `emit_report`, `escalate`. Every step is a tool call, so there is no free text to parse. |
| **Typed, validated outputs** | Tools are defined once in Zod 4. The API enforces the JSON schema with `strict: true`; the code re-validates at runtime and enforces business rules the schema cannot express: a report must cite a precedent returned by search in this run, confidence below 70 is rejected, hypotheses must be registered before they are confirmed or discarded. |
| **Guaranteed outcome** | The code, not the model, ensures every incident ends as `reported` or `escalated`: iteration and hypothesis caps, `max_tokens`, refusals and errors all escalate with what was learned so far. |
| **Memory (RAG)** | Alerts are embedded with `gte-small` inside the Edge Function and stored in pgvector. Only human-closed incidents are precedents. A calibrated similarity floor tells the model when there is no real precedent. |
| **Live timeline** | Each step is a row in `steps`; the page subscribes with Supabase Realtime. |
| **Untrusted input** | Alerts and precedents are delivered as delimited data, size-capped and sanitized. No tool executes anything. |
| **Security** | Browser holds only the public anon key with select-only RLS. Service role and Anthropic keys live in the functions. |

## Evals

Two runnable evals keep the promises honest.

| Eval | What it measures | Result (2026-12-11) |
|---|---|---|
| `evals/retrieval.ts` | Does search return the right precedent in the top 3? | 10/10, all ranked first |
| `evals/agent.ts` | 15 end-to-end cases, 10 with a precedent and 5 without | Decision 15/15 · false reports 0/5 · precedent hit 10/10 · avg 7.5 s · $0.33 total |

```bash
npm run eval:retrieval
npm run eval:agent
```

## Run it locally

Prerequisites: Docker running, Node 22+.

```bash
npm install                                   # pins the Supabase CLI
cp .env.example supabase/functions/.env       # set ANTHROPIC_API_KEY
./node_modules/.bin/supabase start            # prints local URL and keys → put them in .env.local
npm run functions:serve                       # terminal 1
set -a; . ./.env.local; set +a; npm run demo:reset   # terminal 2: schema + seed + embeddings
npm run demo:ui                               # terminal 3: http://127.0.0.1:8080
```

Point `config.js` at the local URL and anon key for local use; it ships pointing at the cloud project.

## Repository

```
index.html                  the screen (design/ holds tokens, CSS, logos, fonts)
config.js                   public client config (Supabase URL + anon key)
supabase/migrations/        schema, match_incidents, RLS, grants, realtime
supabase/seed.sql           10 resolved incidents used as precedents
supabase/functions/         investigate (agent), close, embed, _shared (tools, embed, db, cors)
evals/                      retrieval + agent evals, labeled cases, sample alerts
specs/                      one spec per build phase
context/roadmap.md          living record of what is done and what is next
overview.md                 full design document
TESTING.md                  step-by-step test guide with sample alerts
```

## Roadmap

Webhook intake from monitoring systems, Slack and phone notifications, team accounts, and a sweeper for investigations interrupted by a function restart. See [`context/roadmap.md`](context/roadmap.md).

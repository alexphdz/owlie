# Owlie

> The owl that stays awake on call so your team can sleep.

Owlie is an on-call agent. When a production alert fires, it performs the first diagnosis: it looks up similar past incidents, forms hypotheses, tests them against the evidence, discards the ones that do not hold, and delivers a report. It wakes a human only when it truly has to, and when it does, the groundwork is already done.

Hackathon project (90 minutes) built on Supabase and Claude.

---

## 1. Product

### Problem

In a small team, the on-call engineer gets paged at 3 a.m. and spends the first 20 minutes doing the same thing every time: reading logs, trying to remember whether this has happened before, and searching for how it was fixed. Very often it is a repeated problem whose solution is already written in an old incident that nobody can find in time.

### Audience

Development teams of 2 to 20 people who have on-call rotations but neither an SRE team nor expensive incident-management tooling. Owlie is an internal tool: the team installs it for itself.

### Promises

| Promise | Meaning |
|---|---|
| **First diagnosis in under a minute** | No human intervention needed to get a first read. |
| **Team memory** | Every resolved incident improves the diagnosis of the next one. |
| **Honesty** | If it does not know, it says so and escalates. It never invents a cause. |

### Non-goals

- It does not execute actions on production. It only diagnoses and recommends.
- It does not replace the alerting system. It consumes what that system emits.
- It is not a chat. You hand it an alert and it returns a report.

---

## 2. How it works

### Main flow

1. **An alert comes in.** The user pastes the alert text or a log fragment and clicks "Investigate".
2. **Owlie investigates in the open.** The screen shows, step by step, what it is doing: which similar incidents it found, which hypotheses it forms, how it checks each one, and whether it keeps or discards it.
3. **Owlie concludes** with one of two outcomes:
   - **Report:** severity, probable cause, confidence, the precedent it relies on, recommended steps, and whether to wake someone.
   - **Escalation:** if no hypothesis holds, it pages a human and includes everything it already ruled out.
4. **A person closes the incident** by writing the real cause and the fix. That incident becomes a precedent Owlie will consult in the future.

### Screen

A single page with three zones. Visual polish is explicitly out of scope for the first pass; the goal is that every step is visible and testable.

| Zone | Content |
|---|---|
| Left | Textarea to paste the alert, "Investigate" button, list of recent incidents |
| Center | Investigation timeline, filled live via Realtime |
| Right | Final report and the form to close the incident |

### Worked example

Incoming alert:

```
[03:12:44] ERROR checkout-api: timeout after 30000ms calling payments-service
[03:12:45] ERROR checkout-api: connection pool exhausted (50/50)
[03:12:51] WARN  payments-service: slow query 28400ms SELECT * FROM orders WHERE...
[03:13:02] ERROR checkout-api: 502 rate 34% (threshold 5%)
```

Investigation:

1. Finds 3 similar incidents.
2. Hypothesis: payment provider outage. Discarded: no provider errors in the logs.
3. Hypothesis: traffic spike exhausting the pool. Discarded: the slow query appears before the pool is exhausted.
4. Hypothesis: unindexed query on `orders`. Holds: same pattern as a previous incident.

Report: severity high, probable cause "slow query blocking connections", confidence 85%, three recommended steps, wake the on-call engineer.

### Demo script (2 minutes)

1. Paste the example alert and let the investigation unfold live.
2. Show the report and the precedent it relies on.
3. Paste an alert that resembles nothing in the history. Owlie escalates with low confidence instead of inventing.
4. Close the first incident and show that it now appears as a precedent.

---

## 3. Technical design

### Architecture

```
 Browser                        Supabase                          Anthropic
┌──────────────────┐  1. invoke  ┌───────────────────────┐ 3. loop ┌────────┐
│ index.html       │────────────▶│ Edge Function         │◀───────▶│ Claude │
│ + supabase-js    │             │ "investigate" (Deno)  │         └────────┘
│                  │             └───────────┬───────────┘
│                  │ 5. Realtime             │ 4. read / write
│                  │◀────────────┌───────────▼───────────┐
└──────────────────┘             │ Postgres + pgvector   │
                                 └───────────────────────┘
```

There is no server of our own. Everything runs on Supabase except the model call.

### Components

| Piece | Technology | Responsibility |
|---|---|---|
| Screen | One HTML file with `supabase-js` from CDN | Submit the alert, subscribe to steps, show the report |
| Agent | Supabase Edge Function in TypeScript (Deno) with `@anthropic-ai/sdk` | Run the investigation loop |
| Model | `claude-sonnet-5-5` | Reason and choose which tool to call |
| Data | Postgres with the `vector` extension | Store incidents, steps and embeddings |
| Realtime | Supabase Realtime on the `steps` table | Push each step to the screen without polling |
| Embeddings | `gte-small` built into Edge Functions (384 dimensions) | Turn alerts and incidents into vectors |

The agent is written in TypeScript because Edge Functions do not run Python. No agent framework is used: the loop is roughly 100 lines of our own code built on the SDK's typed tool helpers.

### Data model

**`incidents`**

| Column | Type | Description |
|---|---|---|
| `id` | `bigint` | Identifier |
| `alert` | `text` | Original alert or log text |
| `status` | `text` | `investigating`, `reported`, `escalated` or `resolved` (enforced by CHECK) |
| `report` | `jsonb` | Severity, probable cause, confidence, steps, decision |
| `real_cause` | `text` | Written by the person who closes the incident |
| `fix` | `text` | How it was fixed |
| `embedding` | `vector(384)` | Vector of the alert, for similarity search |
| `usage` | `jsonb` | Input/output tokens, iterations, duration (for evals and cost) |
| `created_at` | `timestamptz` | Entry time |

**`steps`**

| Column | Type | Description |
|---|---|---|
| `id` | `bigint` | Identifier |
| `incident_id` | `bigint` | Incident it belongs to |
| `kind` | `text` | `search`, `hypothesis`, `discard`, `confirm`, `report` or `escalate` (CHECK) |
| `content` | `text` | What the timeline displays |
| `payload` | `jsonb` | Structured data behind the step (ids returned, scores, etc.) |
| `created_at` | `timestamptz` | Display order |

**SQL function `match_incidents(query vector(384), n int, min_similarity float)`**: returns the `n` closest incidents with `status = 'resolved'`, each with its real cause, fix and cosine similarity. Only resolved incidents are precedents: an unconfirmed report never feeds future diagnoses.

### Agent loop

The Edge Function receives the incident `id`, responds immediately, and keeps working in the background. The loop:

1. **Pre-search.** Before the model is involved, the code embeds the full alert and calls `match_incidents`. The results go into the first message, so the model always starts with precedents in hand.
2. Sends Claude the alert (as delimited, untrusted data), the system instructions, and the tool definitions.
3. Claude responds by requesting a tool.
4. The code validates the tool input, runs it, inserts a row in `steps`, and returns the result to Claude.
5. Repeats until Claude calls a terminal tool, or the code hits a hard stop.

**The code, not the model, guarantees the final state.** Every incident ends as `reported` or `escalated`. The loop escalates on its own when any of these happen:

- 5 hypotheses registered, or 12 iterations reached.
- The response ends with `max_tokens` or `refusal`.
- The model ends its turn without calling a terminal tool.

This matters because `claude-sonnet-5-5` rejects forced `tool_choice`, so "always finish with a terminal tool" cannot be delegated to the API.

### Tools

| Tool | Effect | Terminal |
|---|---|---|
| `search_similar` | Embeds the query and returns the closest resolved incidents with similarity scores | No |
| `register_hypothesis` | Records a possible cause and the evidence that would confirm it | No |
| `discard_hypothesis` | Records why the evidence does not support a registered hypothesis | No |
| `emit_report` | Saves the report and marks the incident `reported` | Yes |
| `escalate` | Marks the incident `escalated` with everything already ruled out | Yes |

The hypothesis tools query nothing external. They exist so the reasoning is recorded step by step and can be displayed.

### Input and output validation

Owlie never consumes free text from the model. Every step and the final report are tool calls with a JSON schema, which turns "validate the LLM output" into "validate an object against a schema". Three layers:

1. **API layer.** Every tool is declared with `strict: true` and `additionalProperties: false`. The API guarantees the tool input matches the schema exactly, so malformed JSON cannot reach our code.
2. **Code layer.** Tools are defined with `betaZodTool`, so the JSON schema and the TypeScript type come from a single Zod source. The report is fully typed: `severity` is a 4-value enum, `confidence` an integer 0 to 100, `steps` a non-empty array, `wake_human` a boolean, `precedent_id` an integer or null.
3. **Business invariants.** The schema cannot express semantic rules, so the code enforces them and rejects the call with `is_error: true`, returning the reason to Claude:
   - `precedent_id` must be one of the ids returned by `search_similar` during this investigation. The model cannot invent a precedent.
   - `discard_hypothesis` must reference a hypothesis registered earlier in this run.
   - `emit_report` with confidence below 70 is rejected and the model is told to escalate.

**Inputs are untrusted data.** Production logs can contain text that looks like instructions. The alert is capped at 20 KB, stripped of control characters, and delivered inside a delimited block with an explicit instruction to treat it as data. The same applies to retrieved precedents, since `real_cause` and `fix` were written by humans. The blast radius is small regardless: no tool executes anything or touches production.

### Precedent search (RAG)

Two write points, one read point.

- **Write (seed and close):** the alert text is embedded with `gte-small` and stored in `incidents.embedding`. Only `resolved` incidents are returned by search.
- **Read (`search_similar` and the pre-search):** the query is embedded, and Postgres orders by cosine distance. Each result carries id, alert excerpt, real cause, fix and similarity.

Similarity threshold: if the best match is below 0.75, the tool says so explicitly ("no clear precedents"). That signal is what pushes the model toward an honest escalation instead of forcing a resemblance.

Plan B if the built-in embedding model misbehaves: Postgres full-text search (`tsvector`). The tool interface does not change.

### Evals

Two small, runnable evals. Both live in `evals/` and run from the command line.

**Retrieval eval (no LLM).** For every seeded incident, a paraphrased alert. Measures whether the correct incident appears in the top 3. Costs nothing, runs in seconds, and settles the embedding risk in the first 15 minutes.

**Agent eval (end to end).** `evals/cases.jsonl` holds 12 to 15 labeled cases: alert, expected decision (`report` or `escalate`), expected precedent id, expected severity, and keywords for the cause. The runner invokes the function against a test database and grades programmatically. Negative cases (alerts unlike anything in history) are the most important: they measure the honesty promise.

| Metric | What it catches |
|---|---|
| Decision accuracy | report vs escalate |
| False-report rate | invents a cause when it should escalate |
| Precedent hit | retrieval and attribution work |
| Severity match | calibration |
| Schema valid and final state set | never stuck in `investigating` |
| Steps, tokens, latency, cost | regressions when the prompt changes |

Cost is derived from `usage` on each response, which the function stores per incident. An LLM judge for semantic match between `probable_cause` and `real_cause` is optional and out of the MVP.

### Access and secrets

| Who | Credential | Permissions |
|---|---|---|
| Browser | `anon key` (public) | Read `incidents` and `steps`, invoke the function; limited by RLS |
| Edge Function | `service role key` (injected by Supabase) | Full read and write |
| Edge Function | `ANTHROPIC_API_KEY` (function secret) | Call Claude |

No secret key ever reaches the browser.

### Repository layout

```
owlie/
├── overview.md                     # this document
├── context/
│   └── roadmap.md                  # living record of done / pending
├── specs/                          # one spec per build phase
├── index.html                      # screen
├── evals/
│   ├── retrieval.ts                # retrieval eval
│   ├── agent.ts                    # end-to-end eval
│   └── cases.jsonl                 # labeled cases
└── supabase/
    ├── migrations/                 # schema, match_incidents, RLS
    ├── seed.sql                    # ~10 resolved incidents
    └── functions/
        ├── _shared/                # tool schemas, embedding helper, types
        ├── investigate/            # the agent
        └── close/                  # closes an incident and embeds it
```

---

## 4. Scope

### In the MVP

- Paste an alert and watch the investigation live.
- Report or escalation as the outcome.
- Precedent search with embeddings.
- Close an incident and have it become a precedent.
- About 10 seeded incidents.
- Both evals runnable from the command line.

### Out of the MVP

- Receiving alerts via webhook from a monitoring system.
- Notifications via Slack, email or phone.
- User accounts and team separation.
- Remediation actions.
- Visual design beyond a functional layout.

### Risks

| Risk | Mitigation |
|---|---|
| Built-in embedding model does not work as expected | Retrieval eval runs first; plan B with full-text search |
| Function exceeds the time limit | Hard stops (5 hypotheses, 12 iterations) and a fast model |
| Demo depends on the network | Record a full run in advance |
| Model invents precedents or causes | Business invariants reject them; false-report rate is tracked |

### Build order

| Minutes | Task | Verified by |
|---|---|---|
| 0–15 | Supabase project, migration, seed with embeddings | Retrieval eval passes |
| 15–50 | Edge Function `investigate` with the loop and five tools | Agent eval on 3 cases via CLI |
| 50–70 | Screen with Realtime | Manual run of the demo script |
| 70–80 | Function `close` | Closed incident appears in `search_similar` |
| 80–90 | Full agent eval, demo rehearsal | All cases graded, recording saved |

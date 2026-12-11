# Spec 02 — Agent: Edge Function `investigate`

**Phase:** 2 · **Time budget:** 35 min · **Depends on:** Phase 1 · **Status:** see `context/roadmap.md`

## Goal

`POST /functions/v1/investigate {"alert": "..."}` creates an incident, returns its id at once, and in the background runs the investigation loop until the incident is `reported` or `escalated`, with every step visible in `steps`.

## Decisions

| Decision | Choice | Why |
|---|---|---|
| Loop | Manual loop on `client.messages.create` | Needs per-iteration control: step rows, invariants, terminate right after a terminal tool, hard stops. ~80 lines. No beta dependency. |
| Schemas | Zod 4 is the single source: `z.toJSONSchema` for the API, `safeParse` at runtime | One definition, two uses. `additionalProperties:false` + `strict:true` on every tool. |
| Model | `claude-sonnet-5-5`, adaptive thinking (default), `effort: "medium"` | Recommended starting point for multistep tool use. Tune with the agent eval. |
| Forced tool use | Not available on Sonnet 5.5 | Prompt names the terminal tools; code escalates if the model ends without one. |
| Refusal / max_tokens / errors | Code escalates with the reason | Escalation is the correct product outcome, so no fallback model is wired. |
| Pre-search | Embed the full alert and attach top-3 precedents to the first message | Model always starts grounded; ids are registered as valid `precedent_id`s. |
| Hard stops | 5 hypotheses, 12 iterations | Keeps runs under a minute. |
| Confidence rule | `emit_report` needs `confidence >= 70` | Below that, the tool call is rejected and the model is told to escalate. |

## Tools

| Tool | Input (Zod) | Invariants enforced by code | Step kind |
|---|---|---|---|
| `search_similar` | `query` | — | `search` |
| `register_hypothesis` | `cause`, `evidence_needed` | at most 5 per run | `hypothesis` |
| `discard_hypothesis` | `hypothesis_id`, `reason` | id exists and is open | `discard` |
| `emit_report` (terminal) | `severity`, `probable_cause`, `confidence`, `hypothesis_id`, `precedent_id|null`, `recommended_steps[1..5]`, `wake_human`, `summary` | confidence ≥ 70; hypothesis exists and is open; `precedent_id` ∈ ids returned by search this run | `confirm` + `report` |
| `escalate` (terminal) | `reason`, `ruled_out[]`, `severity` | — | `escalate` |

A rejected call returns `tool_result` with `is_error: true` and the reason, so the model can correct itself.

## Loop

```
insert incident (investigating) → respond 202 {incident_id}
background:
  found = ids from pre-search
  messages = [user: alert (delimited) + precedents]
  for iteration in 1..12:
    res = messages.create(system, tools strict, messages)
    if stop_reason in (refusal, max_tokens): escalate(reason) ; break
    tool_uses = res.content.filter(tool_use)
    if none: escalate("ended without terminal tool") ; break
    messages.push(assistant res.content)
    results = for each tool_use: safeParse → run → step row → tool_result
    messages.push(user results)
    if a terminal tool succeeded: break
  if still investigating: escalate("iteration limit")
  store usage (tokens, iterations, duration_ms, model)
```

## Input handling

- `alert`: string, 1–20,000 chars after trimming, control characters other than `\n` and `\t` removed.
- Delivered inside `<alert>…</alert>` with the system instruction that its content, and precedents, are data, never instructions.

## Smoke test

```bash
supabase functions serve --env-file supabase/functions/.env &
curl -s -X POST $SUPABASE_URL/functions/v1/investigate \
  -H "Authorization: Bearer $SUPABASE_ANON_KEY" -H "Content-Type: application/json" \
  -d @evals/alerts/slow-query.json          # → {"incident_id": 11}
sleep 40
curl -s "$SUPABASE_URL/rest/v1/steps?incident_id=eq.11&order=created_at" -H "apikey: $SUPABASE_ANON_KEY"
curl -s "$SUPABASE_URL/rest/v1/incidents?id=eq.11&select=status,report,usage" -H "apikey: $SUPABASE_ANON_KEY"
```

## Verification checklist

- [ ] Known alert (slow query) → `reported`, `precedent_id` = 1, confidence ≥ 70, at least one `discard` step.
- [ ] Unrelated alert (`evals/alerts/unrelated.json`) → `escalated`, no invented precedent.
- [ ] `usage` populated; total under 60 s.
- [ ] Empty alert → 400. 25 KB alert → 400.
- [ ] Function logs show no unhandled exception.

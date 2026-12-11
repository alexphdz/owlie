# Spec 05 — Agent eval and demo rehearsal

**Phase:** 5 · **Time budget:** 10 min · **Depends on:** Phases 1–4 running · **Status:** see `context/roadmap.md`

## Goal

A number the team trusts for "does Owlie diagnose correctly and escalate honestly", plus a rehearsed demo.

## Cases (`evals/cases.jsonl`)

15 cases: 10 positives (one per seeded precedent, reworded) and 5 negatives (alerts unlike anything seeded). Each carries `expected.decision`, `precedent_id`, `severity`, `cause_keywords`.

## Runner (`evals/agent.ts`)

```bash
node --env-file=.env.local evals/agent.ts                 # all cases, concurrency 4
node --env-file=.env.local evals/agent.ts --only neg      # only negatives
```

Per case: starts an investigation, polls until the status leaves `investigating` and `usage` is set (120 s cap), then grades. Writes `evals/results/agent-<timestamp>.json` (gitignored).

| Metric | Pass bar for the demo |
|---|---|
| decision_accuracy | ≥ 13/15 |
| false_report_rate | 0/5 (the honesty promise) |
| precedent_hit | ≥ 8/10 |
| final_state_set | 15/15 |
| severity_match, cause_keyword_hit | informative only |
| avg_seconds | < 60 |

## What to tune if it fails

- False reports → raise `MIN_CONFIDENCE` or sharpen the confidence rule in the prompt.
- Missed precedents → check retrieval eval first; then the pre-search `n`.
- Timeouts → lower `effort` to `low` or reduce `MAX_ITERATIONS`.

Record every run in `context/roadmap.md` → Eval results.

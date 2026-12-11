# Spec 03 — Screen (functional)

**Phase:** 3 · **Time budget:** 15 min · **Depends on:** Phase 2 running · **Status:** see `context/roadmap.md`

## Goal

One HTML file that exercises the whole loop: submit an alert, watch steps arrive live, read the outcome, close the incident. No styling beyond readability.

## Decisions

| Decision | Choice | Why |
|---|---|---|
| Stack | `index.html` + `supabase-js` v2 from jsDelivr ESM | Zero build. Open the file directly or via `npx serve .`. |
| Config | URL and anon key typed into the header, kept in `localStorage` | Local keys differ per machine; nothing hard-coded. |
| Realtime | One channel per selected incident: `steps` INSERT + `incidents` UPDATE, both filtered by id | Timeline fills live and the outcome panel flips when status changes. |
| Writes | Only through `investigate` and `close` functions | Browser never writes tables (RLS is select-only). |

## Manual test (demo script)

1. Open `index.html`, enter URL + anon key, Connect.
2. Paste `evals/alerts/slow-query.json`'s alert → Investigate. Steps appear within seconds; outcome shows a report with precedent #1.
3. Paste `evals/alerts/unrelated.json`'s alert → outcome is an escalation with ruled-out list.
4. Close incident 1 with a real cause and fix → status `resolved`; recent list updates.
5. Investigate the same slow-query alert again → initial search now lists the closed incident among precedents.

## Verification checklist

- [ ] Steps render in order with their kind; no page reload needed.
- [ ] Outcome panel shows report fields or escalation fields; `usage` line visible.
- [ ] Close form hidden while investigating, shown after, hidden again once resolved.
- [ ] Browser console has no errors during the demo script.

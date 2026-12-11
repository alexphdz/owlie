# Spec 06 — Deploy for the demo

**Goal:** the demo runs from a public URL with no local processes: Supabase cloud (DB, functions, realtime) + GitHub Pages (index.html).

## What the user provides

1. `supabase login` run in their own terminal (opens the browser once).
2. A Supabase project created in the dashboard (name `owlie`, any region). From it: the **project ref** (in the URL `supabase.com/dashboard/project/<ref>`) and the **database password** chosen at creation.
3. GitHub Pages enabled on `alexphdz/owlie` (Settings → Pages → Deploy from branch `main`, folder `/root`), or `gh` authenticated so it can be enabled from here.

## Steps (agent runs them; `supabase` = `./node_modules/.bin/supabase`)

```bash
supabase link --project-ref <ref>                    # asks for the DB password once
supabase db push                                     # applies the migration
supabase secrets set --env-file supabase/functions/.env   # ANTHROPIC_API_KEY
supabase functions deploy                            # investigate, close, embed
psql "$CLOUD_DB_URL" -f supabase/seed.sql            # or: supabase db query < supabase/seed.sql
curl -X POST https://<ref>.supabase.co/functions/v1/embed \
  -H "Authorization: Bearer <service_role_key>" -H "Content-Type: application/json" \
  -d '{"backfill":true}'                             # expect {"embedded":10}
# config.js → url https://<ref>.supabase.co, anonKey <anon key>
git commit -am "Point demo at cloud project" && git push
```

Keys come from `supabase projects api-keys --project-ref <ref>`.

## Verify

- `node --env-file=.env.cloud evals/retrieval.ts` → 10/10.
- `node --env-file=.env.cloud evals/agent.ts --only pos-01` → report with precedent 1.
- Open `https://alexphdz.github.io/owlie/` → recent incidents listed, live investigation works.

## Outcome 2026-12-11

Done. Migration applied by the Supabase GitHub integration; grants added in `20261211000000_grants.sql`; secret set and functions deployed with `--yes`; seed applied with `db query --remote --yes --file` (insert) plus a separate `setval`; backfill returned `{"embedded":10}`; retrieval eval 10/10; smoke test OK. Keys saved in `.env.cloud` (gitignored).

## Hosting findings 2026-12-11

- GitHub Pages built fine but `*.github.io` timed out from the venue network.
- Supabase Storage public bucket and Edge Functions both serve HTML as `text/plain` with `nosniff` (anti-phishing on `*.supabase.co`), so Supabase cannot host the page. The `app` function stays deployed but is not usable as a page.
- Fallback that always works: `python3 -m http.server 8090` in the repo root; `config.js` already points at the cloud backend.

## Notes

- The anon key is public by design; RLS allows select only. Service role and Anthropic keys never leave the function.
- Hosted Edge Functions support `Supabase.ai.Session("gte-small")`; the local warning about ONNX deprecation does not block the demo.

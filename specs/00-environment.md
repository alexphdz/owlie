# Spec 00 — Environment and tooling

**Phase:** 0 · **Time budget:** 10 min · **Status:** see `context/roadmap.md`

## Goal

A working local Supabase stack, a CLI that runs, and secrets in place, so Phase 1 can execute `supabase db reset` and a Hello-style Edge Function answers over HTTP. Nothing product-specific is built here.

## Decisions

| Decision | Choice | Why |
|---|---|---|
| Where the stack runs | **Local with Docker** (`supabase start`) | Free, no account needed, `db reset` gives a clean DB per eval run. Cloud deploy is optional in Phase 5 for the demo. |
| Runtime for eval scripts | **Node 25** (already installed, strips TS types natively) | No Deno install needed. Edge Functions still run in Deno inside the Supabase container. |
| Where embeddings are computed | **Inside Edge Functions only** (`Supabase.ai.Session("gte-small")`) | The model ships with the Edge Runtime. Seed and evals get vectors by calling a small `embed` function (Phase 1). |
| Secrets location | `supabase/functions/.env` (gitignored), template in `.env.example` | Picked up by `supabase functions serve --env-file`. |
| Edge runtime policy | `per_worker` in `supabase/config.jsonc` (CLI 3.x default) | Required locally so `EdgeRuntime.waitUntil` background work survives after the HTTP response. |
| How the CLI is run | Pinned devDependency `supabase@3.6.0`, invoked as `./node_modules/.bin/supabase` or `npm run supabase -- <cmd>` | Homebrew refused (outdated Xcode CLT) and the brew binary 2.107.0 is killed on launch. `npx supabase` without a version resolves to that broken PATH binary. |

## Prerequisites (verified 2026-12-10)

| Tool | State |
|---|---|
| Docker | 29.9.2 installed |
| Node | 25.6.0 installed |
| Supabase CLI | 2.107.0 installed but killed on launch (exit 137); Homebrew stable is 3.4.0 |
| Deno | not installed, not needed |

## Steps

### 1. Reinstall the Supabase CLI

```bash
npm i -D supabase@3.6.0
./node_modules/.bin/supabase --version   # 3.6.0
```

Outcome 2026-12-10: `brew reinstall supabase` failed ("Command Line Tools are too outdated"). The pinned devDependency works and is what every command below uses (`supabase` = `./node_modules/.bin/supabase`).

### 2. Confirm Docker is running

```bash
docker info --format '{{.ServerVersion}}'
```

If it fails, open Docker Desktop and retry.

### 3. Initialise the project

```bash
cd owlie
supabase init           # creates supabase/config.toml
```

Answer "no" to IDE settings prompts. CLI 3.x writes `supabase/config.jsonc`; verify it has `"edge_runtime": { "policy": "per_worker" }` (the 3.6.0 default) and `"seed": { "sql_paths": ["./seed.sql"] }`.

### 4. Start the local stack

```bash
supabase start
```

First run pulls images (Postgres, Studio, Realtime, Edge Runtime) and can take several minutes. Record the printed values into `.env.local` (gitignored):

```
SUPABASE_URL=http://127.0.0.1:54321
SUPABASE_ANON_KEY=...
SUPABASE_SERVICE_ROLE_KEY=...
```

### 5. Function secrets

```bash
cp .env.example supabase/functions/.env
# edit: ANTHROPIC_API_KEY=sk-ant-...
```

### 6. Smoke function

```bash
supabase functions new ping
```

Replace the body of `supabase/functions/ping/index.ts` with:

```ts
Deno.serve(() => Response.json({ ok: true, runtime: "edge" }));
```

Serve and invoke:

```bash
supabase functions serve --env-file supabase/functions/.env &
curl -s http://127.0.0.1:54321/functions/v1/ping \
  -H "Authorization: Bearer $SUPABASE_ANON_KEY"
# expect {"ok":true,"runtime":"edge"}
```

## Verification checklist

- [x] `./node_modules/.bin/supabase --version` prints 3.6.0.
- [ ] `supabase status` lists API, DB, Studio, Realtime and Edge Runtime as running.
- [ ] `curl $SUPABASE_URL/rest/v1/ -H "apikey: $SUPABASE_ANON_KEY"` returns HTTP 200.
- [ ] `ping` function returns `{"ok":true,"runtime":"edge"}`.
- [x] `supabase/functions/.env` exists, contains `ANTHROPIC_API_KEY`, and `git status` does not show it.
- [x] `config.jsonc` has `edge_runtime.policy = "per_worker"` (verified).

## Exit criteria

All checklist items pass. The `ping` function is deleted before Phase 1 (or kept as a health check; either is fine, but it must not be mistaken for product code).

## Known risks

| Risk | Mitigation |
|---|---|
| Image pull is slow on hackathon Wi-Fi | Start `supabase start` as the very first action; do Phase 1 SQL writing while it pulls. |
| Port conflicts on 54321–54329 | `supabase stop --project-id <other>` or edit ports in `config.toml`. |
| `gte-small` unavailable in the local runtime | Surfaces in Phase 1 retrieval eval; plan B is `tsvector`. |

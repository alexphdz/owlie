// Retrieval eval: does match_incidents return the expected precedent in the top 3?
// Run: node --env-file=.env.local evals/retrieval.ts
import { readFileSync } from "node:fs";

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required (see .env.local)");
  process.exit(2);
}

type Case = { expected_id: number; alert: string };
type Match = { id: number; similarity: number };

const cases: Case[] = JSON.parse(readFileSync(new URL("./retrieval-cases.json", import.meta.url), "utf8"));
const PASS_BAR = 0.9;
const rows: { id: number; hit: boolean; rank: number | null; top: string }[] = [];

for (const c of cases) {
  const res = await fetch(`${url}/functions/v1/embed`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ search: c.alert, n: 3, min_similarity: 0 }),
  });
  if (!res.ok) throw new Error(`embed function ${res.status}: ${await res.text()}`);
  const { matches } = (await res.json()) as { matches: Match[] };
  const rank = matches.findIndex((m) => m.id === c.expected_id);
  rows.push({
    id: c.expected_id,
    hit: rank >= 0,
    rank: rank >= 0 ? rank + 1 : null,
    top: matches.map((m) => `${m.id}:${m.similarity.toFixed(2)}`).join(" "),
  });
}

const hits = rows.filter((r) => r.hit).length;
console.table(rows);
console.log(`hit@3: ${hits}/${rows.length}  (pass bar ${Math.ceil(PASS_BAR * rows.length)})`);
process.exit(hits / rows.length >= PASS_BAR ? 0 : 1);

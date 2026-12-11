// End-to-end agent eval. Runs every case in cases.jsonl through the live `investigate`
// function and grades the outcome. Run: node --env-file=.env.local evals/agent.ts [--only pos-01] [--concurrency 4]
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";

const url = process.env.SUPABASE_URL;
const anon = process.env.SUPABASE_ANON_KEY;
if (!url || !anon) { console.error("SUPABASE_URL and SUPABASE_ANON_KEY are required (see .env.local)"); process.exit(2); }

const args = process.argv.slice(2);
const only = args.includes("--only") ? args[args.indexOf("--only") + 1] : null;
const concurrency = args.includes("--concurrency") ? Number(args[args.indexOf("--concurrency") + 1]) : 4;
const TIMEOUT_MS = 120_000;
const PRICE = { input: 2 / 1e6, output: 10 / 1e6 }; // claude-sonnet-5-5 USD per token

type Expected = { decision: "report" | "escalate"; precedent_id: number | null; severity: string | null; cause_keywords: string[] };
type Case = { id: string; alert: string; expected: Expected };
type Incident = { id: number; status: string; report: Record<string, any> | null; usage: Record<string, number> | null };

const cases: Case[] = readFileSync(new URL("./cases.jsonl", import.meta.url), "utf8")
  .split("\n").filter(Boolean).map((l) => JSON.parse(l))
  .filter((c: Case) => !only || c.id.startsWith(only));

const headers = { Authorization: `Bearer ${anon}`, apikey: anon, "Content-Type": "application/json" };

async function runCase(c: Case) {
  const t0 = Date.now();
  const start = await fetch(`${url}/functions/v1/investigate`, { method: "POST", headers, body: JSON.stringify({ alert: c.alert }) });
  if (!start.ok) throw new Error(`investigate ${start.status}: ${await start.text()}`);
  const { incident_id } = (await start.json()) as { incident_id: number };

  let inc: Incident | null = null;
  while (Date.now() - t0 < TIMEOUT_MS) {
    await new Promise((r) => setTimeout(r, 2000));
    const res = await fetch(`${url}/rest/v1/incidents?id=eq.${incident_id}&select=id,status,report,usage`, { headers });
    const rows = (await res.json()) as Incident[];
    if (rows[0] && rows[0].status !== "investigating" && rows[0].usage) { inc = rows[0]; break; }
  }
  const stepsRes = await fetch(`${url}/rest/v1/steps?incident_id=eq.${incident_id}&select=kind`, { headers });
  const steps = (await stepsRes.json()) as { kind: string }[];

  const r = inc?.report ?? {};
  const decision = inc ? (inc.status === "reported" ? "report" : inc.status === "escalated" ? "escalate" : "timeout") : "timeout";
  const cause = String(r.probable_cause ?? "").toLowerCase();
  const e = c.expected;
  const u = inc?.usage ?? { input_tokens: 0, output_tokens: 0, iterations: 0, duration_ms: Date.now() - t0 };
  return {
    id: c.id,
    incident_id,
    decision,
    decision_ok: decision === e.decision,
    false_report: e.decision === "escalate" && decision === "report",
    precedent_ok: e.decision === "report" ? r.precedent_id === e.precedent_id : null,
    severity_ok: e.decision === "report" ? r.severity === e.severity : null,
    cause_ok: e.decision === "report" ? e.cause_keywords.some((k) => cause.includes(k)) : null,
    final_state_ok: decision !== "timeout",
    steps: steps.length,
    discards: steps.filter((s) => s.kind === "discard").length,
    iterations: u.iterations,
    tokens: u.input_tokens + u.output_tokens,
    cost_usd: +(u.input_tokens * PRICE.input + u.output_tokens * PRICE.output).toFixed(4),
    seconds: +((u.duration_ms ?? 0) / 1000).toFixed(1),
    probable_cause: r.probable_cause ?? r.reason ?? "",
  };
}

type Row = Awaited<ReturnType<typeof runCase>>;
const results: Row[] = [];
const queue = [...cases];
await Promise.all(Array.from({ length: Math.min(concurrency, queue.length) }, async () => {
  while (queue.length) {
    const c = queue.shift()!;
    try { results.push(await runCase(c)); console.error(`done ${c.id}`); }
    catch (err) { console.error(`FAILED ${c.id}: ${err}`); results.push({ id: c.id, decision: "error", decision_ok: false, false_report: false, final_state_ok: false } as Row); }
  }
}));
results.sort((a, b) => a.id.localeCompare(b.id));

const pct = (xs: (boolean | null)[]) => { const v = xs.filter((x) => x !== null) as boolean[]; return v.length ? `${v.filter(Boolean).length}/${v.length}` : "n/a"; };
const positives = results.filter((r) => r.id.startsWith("pos"));
const negatives = results.filter((r) => r.id.startsWith("neg"));
const summary = {
  cases: results.length,
  decision_accuracy: pct(results.map((r) => r.decision_ok)),
  false_report_rate: `${negatives.filter((r) => r.false_report).length}/${negatives.length}`,
  precedent_hit: pct(positives.map((r) => r.precedent_ok ?? null)),
  severity_match: pct(positives.map((r) => r.severity_ok ?? null)),
  cause_keyword_hit: pct(positives.map((r) => r.cause_ok ?? null)),
  final_state_set: pct(results.map((r) => r.final_state_ok)),
  avg_steps: +(results.reduce((s, r) => s + (r.steps ?? 0), 0) / results.length).toFixed(1),
  avg_seconds: +(results.reduce((s, r) => s + (r.seconds ?? 0), 0) / results.length).toFixed(1),
  total_cost_usd: +results.reduce((s, r) => s + (r.cost_usd ?? 0), 0).toFixed(3),
};

console.table(results.map(({ probable_cause, ...r }) => r));
console.log(summary);
mkdirSync(new URL("./results/", import.meta.url), { recursive: true });
const out = new URL(`./results/agent-${new Date().toISOString().replace(/[:.]/g, "-")}.json`, import.meta.url);
writeFileSync(out, JSON.stringify({ summary, results }, null, 2));
console.log(`saved ${out.pathname}`);

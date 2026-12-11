// POST {"alert": "..."} → 202 {"incident_id"}; the investigation continues in the background.
import Anthropic from "npm:@anthropic-ai/sdk";
import { json, preflight } from "../_shared/cors.ts";
import { embed } from "../_shared/embed.ts";
import { matchIncidents, serviceClient, type Match } from "../_shared/db.ts";
import {
  TERMINAL_TOOLS,
  TOOL_DEFINITIONS,
  TOOL_SCHEMAS,
  type Escalation,
  type Report,
  type ToolName,
} from "../_shared/tools.ts";
import { SYSTEM_PROMPT, firstUserMessage } from "./prompt.ts";

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void };

const MODEL = "claude-sonnet-5-5";
const MAX_ITERATIONS = 12;
const MAX_HYPOTHESES = 5;
const MIN_CONFIDENCE = 70;
const SIMILARITY_FLOOR = 0.91; // measured: true precedents 0.92-0.99, best unrelated match 0.84-0.89
const MAX_ALERT_CHARS = 20000;

type Db = ReturnType<typeof serviceClient>;
type StepKind = "search" | "hypothesis" | "discard" | "confirm" | "report" | "escalate";
type Hypothesis = { id: number; cause: string; status: "open" | "discarded" | "confirmed" };

// ---------- HTTP handler ----------

Deno.serve(async (req) => {
  const pf = preflight(req); if (pf) return pf;
  if (req.method !== "POST") return json({ error: "POST only" }, { status: 405 });
  let body: { alert?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ error: "invalid JSON" }, { status: 400 });
  }
  const alert = sanitizeAlert(body.alert);
  if (!alert) {
    return json({ error: `alert must be a string of 1 to ${MAX_ALERT_CHARS} characters` }, { status: 400 });
  }

  const db = serviceClient();
  const { data, error } = await db.from("incidents").insert({ alert }).select("id").single();
  if (error || !data) return json({ error: error?.message ?? "insert failed" }, { status: 500 });

  EdgeRuntime.waitUntil(investigate(db, data.id, alert));
  return json({ incident_id: data.id }, { status: 202 });
});

function sanitizeAlert(input: unknown): string | null {
  if (typeof input !== "string") return null;
  // deno-lint-ignore no-control-regex
  const cleaned = input.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim();
  if (cleaned.length === 0 || cleaned.length > MAX_ALERT_CHARS) return null;
  return cleaned;
}

// ---------- investigation loop ----------

async function investigate(db: Db, incidentId: number, alert: string) {
  const started = Date.now();
  const client = new Anthropic({ apiKey: Deno.env.get("ANTHROPIC_API_KEY") });
  const usage = { input_tokens: 0, output_tokens: 0, iterations: 0, model: MODEL, duration_ms: 0 };

  const found = new Set<number>();
  const hypotheses: Hypothesis[] = [];
  let finished = false;

  const step = (kind: StepKind, content: string, payload?: unknown) =>
    db.from("steps").insert({ incident_id: incidentId, kind, content, payload: payload ?? null }).then(({ error }) => {
      if (error) console.error("step insert failed", error.message);
    });

  const finishEscalated = async (e: Escalation, source: "model" | "code") => {
    finished = true;
    await step("escalate", `Escalated to a human: ${e.reason}`, { ...e, source });
    await db.from("incidents").update({ status: "escalated", report: { decision: "escalate", ...e, source } }).eq("id", incidentId);
  };

  const finishReported = async (r: Report) => {
    finished = true;
    const h = hypotheses.find((x) => x.id === r.hypothesis_id)!;
    h.status = "confirmed";
    await step("confirm", `Hypothesis #${h.id} holds: ${h.cause}`, { hypothesis_id: h.id });
    await step("report", `Report: ${r.severity} severity, ${r.confidence}% confidence. ${r.probable_cause}`, r);
    await db.from("incidents").update({ status: "reported", report: { decision: "report", ...r } }).eq("id", incidentId);
  };

  // Tool execution with business invariants. Throwing → is_error tool_result.
  async function runTool(name: ToolName, input: unknown): Promise<string> {
    const parsed = TOOL_SCHEMAS[name].safeParse(input);
    if (!parsed.success) throw new Error(`invalid input: ${parsed.error.message}`);

    switch (name) {
      case "search_similar": {
        const { query } = parsed.data as { query: string };
        const matches = await matchIncidents(db, await embed(query), 3, 0);
        matches.forEach((m) => found.add(m.id));
        const best = matches[0]?.similarity ?? 0;
        await step("search", `Searched precedents for "${truncate(query, 80)}": ${matches.length} found` +
          (matches.length ? `, best similarity ${best.toFixed(2)} (#${matches[0].id})` : ""),
          { query, matches: matches.map(({ id, similarity }) => ({ id, similarity })) });
        return formatMatches(matches);
      }
      case "register_hypothesis": {
        if (hypotheses.length >= MAX_HYPOTHESES) {
          throw new Error(`hypothesis limit (${MAX_HYPOTHESES}) reached; call emit_report or escalate`);
        }
        const { cause, evidence_needed } = parsed.data as { cause: string; evidence_needed: string };
        const h: Hypothesis = { id: hypotheses.length + 1, cause, status: "open" };
        hypotheses.push(h);
        await step("hypothesis", `Hypothesis #${h.id}: ${cause}`, { hypothesis_id: h.id, cause, evidence_needed });
        return JSON.stringify({ hypothesis_id: h.id, remaining: MAX_HYPOTHESES - hypotheses.length });
      }
      case "discard_hypothesis": {
        const { hypothesis_id, reason } = parsed.data as { hypothesis_id: number; reason: string };
        const h = requireOpen(hypotheses, hypothesis_id);
        h.status = "discarded";
        await step("discard", `Discarded #${h.id}: ${reason}`, { hypothesis_id: h.id, reason });
        return JSON.stringify({ discarded: h.id, open: hypotheses.filter((x) => x.status === "open").map((x) => x.id) });
      }
      case "emit_report": {
        const r = parsed.data as Report;
        if (r.confidence < MIN_CONFIDENCE) {
          throw new Error(`confidence ${r.confidence} is below ${MIN_CONFIDENCE}; call escalate instead`);
        }
        requireOpen(hypotheses, r.hypothesis_id);
        if (r.precedent_id !== null && !found.has(r.precedent_id)) {
          throw new Error(`precedent_id ${r.precedent_id} was not returned by any search in this investigation; use one of [${[...found].join(", ")}] or null`);
        }
        await finishReported(r);
        return "report saved";
      }
      case "escalate": {
        await finishEscalated(parsed.data as Escalation, "model");
        return "escalation saved";
      }
    }
  }

  try {
    // Pre-search: the model always starts with precedents in hand.
    const initial = await matchIncidents(db, await embed(alert), 3, 0);
    initial.forEach((m) => found.add(m.id));
    await step("search", `Initial search: ${initial.length} similar resolved incidents` +
      (initial.length ? `, best similarity ${initial[0].similarity.toFixed(2)} (#${initial[0].id})` : ""),
      { matches: initial.map(({ id, similarity }) => ({ id, similarity })) });

    const messages: Anthropic.MessageParam[] = [
      { role: "user", content: firstUserMessage(alert, formatMatches(initial)) },
    ];

    for (let i = 0; i < MAX_ITERATIONS && !finished; i++) {
      usage.iterations = i + 1;
      const res = await client.messages.create({
        model: MODEL,
        max_tokens: 4096,
        output_config: { effort: "medium" },
        system: SYSTEM_PROMPT,
        tools: TOOL_DEFINITIONS,
        messages,
      });
      usage.input_tokens += res.usage.input_tokens;
      usage.output_tokens += res.usage.output_tokens;

      if (res.stop_reason === "refusal" || res.stop_reason === "max_tokens") {
        await finishEscalated(codeEscalation(`model stopped with ${res.stop_reason}`, hypotheses), "code");
        break;
      }

      const toolUses = res.content.filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use");
      if (toolUses.length === 0) {
        await finishEscalated(codeEscalation("model ended its turn without emit_report or escalate", hypotheses), "code");
        break;
      }

      messages.push({ role: "assistant", content: res.content });
      const results: Anthropic.ToolResultBlockParam[] = [];
      for (const tu of toolUses) {
        if (finished) {
          results.push({ type: "tool_result", tool_use_id: tu.id, is_error: true, content: "investigation already finished" });
          continue;
        }
        const name = tu.name as ToolName;
        try {
          if (!(name in TOOL_SCHEMAS)) throw new Error(`unknown tool ${tu.name}`);
          results.push({ type: "tool_result", tool_use_id: tu.id, content: await runTool(name, tu.input) });
        } catch (err) {
          results.push({ type: "tool_result", tool_use_id: tu.id, is_error: true, content: String(err instanceof Error ? err.message : err) });
        }
      }
      messages.push({ role: "user", content: results });
    }

    if (!finished) {
      await finishEscalated(codeEscalation(`iteration limit (${MAX_ITERATIONS}) reached`, hypotheses), "code");
    }
  } catch (err) {
    console.error(`incident ${incidentId} failed`, err);
    if (!finished) {
      await finishEscalated(codeEscalation(`agent error: ${err instanceof Error ? err.message : String(err)}`, hypotheses), "code");
    }
  } finally {
    usage.duration_ms = Date.now() - started;
    await db.from("incidents").update({ usage }).eq("id", incidentId);
  }
}

// ---------- helpers ----------

function requireOpen(hypotheses: Hypothesis[], id: number): Hypothesis {
  const h = hypotheses.find((x) => x.id === id);
  if (!h) throw new Error(`hypothesis ${id} does not exist; registered ids: [${hypotheses.map((x) => x.id).join(", ")}]`);
  if (h.status !== "open") throw new Error(`hypothesis ${id} is already ${h.status}`);
  return h;
}

function codeEscalation(reason: string, hypotheses: Hypothesis[]): Escalation {
  return {
    reason,
    ruled_out: hypotheses.filter((h) => h.status === "discarded").map((h) => h.cause),
    severity: "high",
  };
}

function formatMatches(matches: Match[]): string {
  if (matches.length === 0) return "No resolved incidents found. There are no precedents for this alert.";
  const lines = matches.map((m) =>
    `- precedent_id ${m.id} (similarity ${m.similarity.toFixed(2)})\n  alert: ${truncate(m.alert.replace(/\s+/g, " "), 240)}\n  real cause: ${m.real_cause}\n  fix: ${m.fix}`);
  const note = matches[0].similarity < SIMILARITY_FLOOR
    ? `\nNote: best similarity ${matches[0].similarity.toFixed(2)} is below ${SIMILARITY_FLOOR}. In this index, unrelated incidents score 0.84-0.89, so there is NO clear precedent; treat these as weak hints only.`
    : `\nNote: similarity ${SIMILARITY_FLOOR} or higher indicates a real precedent in this index; below it, incidents are unrelated.`;
  return lines.join("\n") + note;
}

function truncate(s: string, n: number): string {
  return s.length > n ? s.slice(0, n - 1) + "…" : s;
}

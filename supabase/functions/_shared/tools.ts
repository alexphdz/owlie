// Single source of truth for tool schemas: Zod → JSON Schema for the API, safeParse at runtime.
import { z } from "npm:zod@4";

export const Severity = z.enum(["low", "medium", "high", "critical"]);
export type Severity = z.infer<typeof Severity>;

export const SearchSimilarInput = z.object({
  query: z.string().min(10).max(2000).describe("Alert text or a focused description of the failure pattern"),
});

export const RegisterHypothesisInput = z.object({
  cause: z.string().min(10).max(500).describe("A possible root cause, stated concretely"),
  evidence_needed: z.string().min(10).max(500).describe("What in the alert, logs or precedents would confirm or refute it"),
});

export const DiscardHypothesisInput = z.object({
  hypothesis_id: z.number().int().positive().describe("Id returned by register_hypothesis"),
  reason: z.string().min(10).max(500).describe("Why the evidence does not support it"),
});

export const EmitReportInput = z.object({
  severity: Severity,
  probable_cause: z.string().min(10).max(500),
  confidence: z.number().int().min(0).max(100).describe("0-100. Must be 70 or higher to report; otherwise escalate"),
  hypothesis_id: z.number().int().positive().describe("The registered hypothesis that holds"),
  precedent_id: z.number().int().positive().nullable().describe("Id of the past incident this relies on, or null"),
  recommended_steps: z.array(z.string().min(5).max(300)).min(1).max(5),
  wake_human: z.boolean().describe("Whether the on-call engineer must be woken now"),
  summary: z.string().min(20).max(600).describe("Two or three sentences for the on-call engineer"),
});
export type Report = z.infer<typeof EmitReportInput>;

export const EscalateInput = z.object({
  reason: z.string().min(10).max(500).describe("Why no hypothesis holds with enough confidence"),
  ruled_out: z.array(z.string().min(5).max(300)).max(10).describe("What was already discarded, so the human does not repeat it"),
  severity: Severity.describe("Best estimate from the alert alone"),
});
export type Escalation = z.infer<typeof EscalateInput>;

export const TOOL_SCHEMAS = {
  search_similar: SearchSimilarInput,
  register_hypothesis: RegisterHypothesisInput,
  discard_hypothesis: DiscardHypothesisInput,
  emit_report: EmitReportInput,
  escalate: EscalateInput,
} as const;
export type ToolName = keyof typeof TOOL_SCHEMAS;
export const TERMINAL_TOOLS: ReadonlySet<ToolName> = new Set(["emit_report", "escalate"]);

const DESCRIPTIONS: Record<ToolName, string> = {
  search_similar:
    "Search past resolved incidents similar to a query. Returns up to 3 precedents with real cause, fix and similarity (0-1). Use it to refine the initial search with a focused pattern.",
  register_hypothesis:
    "Record a possible root cause before testing it. Returns its id. Register at least one hypothesis before reporting or escalating. Maximum 5 per investigation.",
  discard_hypothesis:
    "Record that a registered hypothesis is not supported by the evidence, and why.",
  emit_report:
    "TERMINAL. Deliver the diagnosis when one hypothesis holds with confidence 70 or higher. precedent_id must be an id returned by search. Ends the investigation.",
  escalate:
    "TERMINAL. Hand over to a human when no hypothesis reaches confidence 70, including everything already ruled out. Ends the investigation.",
};

type InputSchema = { type: "object"; properties: Record<string, unknown>; required: string[]; additionalProperties: false };

// Strict tool use rejects numeric, string and array constraints. They stay in Zod and are
// enforced at runtime by safeParse; the API only sees types, enums, required and descriptions.
const UNSUPPORTED_IN_STRICT = new Set([
  "minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum", "multipleOf",
  "minLength", "maxLength", "pattern", "minItems", "maxItems", "uniqueItems",
]);

function stripConstraints(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(stripConstraints);
  if (node && typeof node === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
      if (UNSUPPORTED_IN_STRICT.has(k)) continue;
      out[k] = stripConstraints(v);
    }
    if (out.type === "object" && out.properties) out.additionalProperties = false;
    return out;
  }
  return node;
}

function toInputSchema(schema: z.ZodType): InputSchema {
  const json = z.toJSONSchema(schema, { target: "draft-2020-12" }) as Record<string, unknown>;
  const clean = stripConstraints({ properties: json.properties ?? {} }) as { properties: Record<string, unknown> };
  return {
    type: "object",
    properties: clean.properties,
    required: (json.required ?? []) as string[],
    additionalProperties: false,
  };
}

// Tool definitions for the Messages API. strict:true → the API guarantees inputs match the schema.
export const TOOL_DEFINITIONS = (Object.keys(TOOL_SCHEMAS) as ToolName[]).map((name) => ({
  name,
  description: DESCRIPTIONS[name],
  strict: true as const,
  input_schema: toInputSchema(TOOL_SCHEMAS[name]),
}));

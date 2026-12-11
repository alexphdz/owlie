// POST {"incident_id": 11, "real_cause": "...", "fix": "..."} → marks resolved and embeds the alert.
import { z } from "npm:zod@4";
import { json, preflight } from "../_shared/cors.ts";
import { embed } from "../_shared/embed.ts";
import { serviceClient } from "../_shared/db.ts";

const CloseInput = z.object({
  incident_id: z.number().int().positive(),
  real_cause: z.string().trim().min(10).max(2000),
  fix: z.string().trim().min(10).max(2000),
});

Deno.serve(async (req) => {
  const pf = preflight(req); if (pf) return pf;
  if (req.method !== "POST") return json({ error: "POST only" }, { status: 405 });
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return json({ error: "invalid JSON" }, { status: 400 });
  }
  const parsed = CloseInput.safeParse(raw);
  if (!parsed.success) return json({ error: parsed.error.message }, { status: 400 });
  const { incident_id, real_cause, fix } = parsed.data;

  const db = serviceClient();
  const { data: incident, error } = await db.from("incidents").select("id, alert, status").eq("id", incident_id).maybeSingle();
  if (error) return json({ error: error.message }, { status: 500 });
  if (!incident) return json({ error: "incident not found" }, { status: 404 });
  if (incident.status === "investigating") {
    return json({ error: "incident is still being investigated" }, { status: 409 });
  }

  try {
    const embedding = await embed(incident.alert);
    const { error: upErr } = await db
      .from("incidents")
      .update({ real_cause, fix, status: "resolved", embedding })
      .eq("id", incident_id);
    if (upErr) throw new Error(upErr.message);
    return json({ incident_id, status: "resolved" });
  } catch (err) {
    return json({ error: String(err instanceof Error ? err.message : err) }, { status: 500 });
  }
});

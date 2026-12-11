// Utility function for seed backfill, evals and debugging.
//   {"text": "..."}                          -> {"embedding": number[384]}
//   {"search": "...", "n": 3, "min_similarity": 0} -> {"matches": Match[]}
//   {"backfill": true}                       -> {"embedded": n}
import { embed } from "../_shared/embed.ts";
import { matchIncidents, serviceClient } from "../_shared/db.ts";

Deno.serve(async (req) => {
  if (req.method !== "POST") return Response.json({ error: "POST only" }, { status: 405 });
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "invalid JSON" }, { status: 400 });
  }

  try {
    if (typeof body.text === "string") {
      return Response.json({ embedding: await embed(body.text) });
    }

    if (typeof body.search === "string") {
      const db = serviceClient();
      const n = typeof body.n === "number" ? body.n : 3;
      const min = typeof body.min_similarity === "number" ? body.min_similarity : 0;
      const matches = await matchIncidents(db, await embed(body.search), n, min);
      return Response.json({ matches });
    }

    if (body.backfill === true) {
      const db = serviceClient();
      const { data, error } = await db
        .from("incidents")
        .select("id, alert")
        .eq("status", "resolved")
        .is("embedding", null);
      if (error) throw new Error(error.message);
      let embedded = 0;
      for (const row of data ?? []) {
        const vector = await embed(row.alert);
        const { error: upErr } = await db.from("incidents").update({ embedding: vector }).eq("id", row.id);
        if (upErr) throw new Error(`update ${row.id}: ${upErr.message}`);
        embedded++;
      }
      return Response.json({ embedded });
    }

    return Response.json({ error: "expected text, search or backfill" }, { status: 400 });
  } catch (err) {
    return Response.json({ error: String(err) }, { status: 500 });
  }
});

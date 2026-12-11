import { createClient } from "npm:@supabase/supabase-js@2";

// Service-role client. SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are injected by the runtime.
export function serviceClient() {
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) throw new Error("SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY missing");
  return createClient(url, key, { auth: { persistSession: false } });
}

export type Match = {
  id: number;
  alert: string;
  real_cause: string;
  fix: string;
  similarity: number;
};

export async function matchIncidents(
  db: ReturnType<typeof serviceClient>,
  embedding: number[],
  n = 3,
  minSimilarity = 0,
): Promise<Match[]> {
  const { data, error } = await db.rpc("match_incidents", {
    query_embedding: embedding,
    match_count: n,
    min_similarity: minSimilarity,
  });
  if (error) throw new Error(`match_incidents: ${error.message}`);
  return (data ?? []) as Match[];
}

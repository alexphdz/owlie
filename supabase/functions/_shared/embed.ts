// gte-small ships with the Supabase Edge Runtime: 384-dimensional, normalized vectors.
declare global {
  // deno-lint-ignore no-var
  var Supabase: {
    ai: {
      Session: new (model: string) => {
        run(input: string, opts: { mean_pool: boolean; normalize: boolean }): Promise<number[]>;
      };
    };
  };
}

export const EMBEDDING_DIMENSIONS = 384;

const session = new Supabase.ai.Session("gte-small");

export async function embed(text: string): Promise<number[]> {
  const vector = await session.run(text, { mean_pool: true, normalize: true });
  const out = Array.from(vector);
  if (out.length !== EMBEDDING_DIMENSIONS) {
    throw new Error(`embedding has ${out.length} dimensions, expected ${EMBEDDING_DIMENSIONS}`);
  }
  return out;
}

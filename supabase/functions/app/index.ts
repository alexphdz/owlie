// Serves the demo page itself, so the demo needs no static host.
// Deploy with --no-verify-jwt so a browser GET works without headers.
import { PAGE } from "./page.ts";

Deno.serve(() =>
  new Response(PAGE, {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" },
  }));

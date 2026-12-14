// Stands in for Supabase's address in digitax_end_to_end.sh: passes /rest/v1 to a PostgREST on the
// test database, and answers "who is this token" from the token itself. Also makes the tokens
// (the session id is the user id; the script adds that session).
//   deno run -A digitax_stand.ts token <role> <user id>     prints a token signed with $JWT_SECRET
//   deno run -A digitax_stand.ts serve <port> <postgrest port>
const [mode, a, b] = Deno.args;
const b64 = (d: Uint8Array | string) => btoa(typeof d === "string" ? d : String.fromCharCode(...d)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");

if (mode === "token") {
  const head = `${b64('{"alg":"HS256","typ":"JWT"}')}.${b64(JSON.stringify({ role: a, sub: b, session_id: b, aud: "authenticated", exp: Math.floor(Date.now() / 1000) + 7200 }))}`;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(Deno.env.get("JWT_SECRET")!), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  console.log(`${head}.${b64(new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(head))))}`);
} else {
  Deno.serve({ port: Number(a), hostname: "127.0.0.1", onListen: () => {} }, async (req) => {
    const url = new URL(req.url);
    if (url.pathname === "/auth/v1/user") {
      const { sub } = JSON.parse(atob(req.headers.get("Authorization")!.split(".")[1].replaceAll("-", "+").replaceAll("_", "/")));
      // Real accounts have one id; the fixtures give a login (a0000000-...) and its user (...00a0) their own.
      return Response.json({ id: `00000000-0000-0000-0000-0000000000${sub.slice(0, 2)}`, aud: "authenticated", role: "authenticated", email: "test@example.com" });
    }
    if (!url.pathname.startsWith("/rest/v1")) return new Response("not here", { status: 404 });
    const headers = new Headers(req.headers);
    headers.delete("host");
    return await fetch(`http://127.0.0.1:${b}${url.pathname.slice("/rest/v1".length)}${url.search}`, { method: req.method, headers, body: req.body });
  });
}

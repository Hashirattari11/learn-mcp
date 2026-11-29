import { requireMcpAuth } from "@better-auth/mcp";
import { env as workerEnv } from "cloudflare:workers";
import { createAuth, type AuthEnv } from "./auth";
import { handler } from "./handler";
import { resolveTenant } from "./tenant";

function signInPage(): Response {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<title>Stockroom sign in</title><meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{font-family:system-ui,sans-serif;max-width:28rem;margin:4rem auto;padding:1rem}
input{display:block;width:100%;padding:.6rem;margin:.4rem 0 1rem}button{padding:.6rem 1rem;margin-right:.5rem}</style></head>
<body><h1>Stockroom notes</h1><p>Sign in to connect your account notes.</p>
<form id="f"><label>Email<input name="email" type="email" required></label>
<label>Password<input name="password" type="password" required></label>
<button type="button" onclick="submitForm('sign-in/email')">Sign in</button>
<button type="button" onclick="submitForm('sign-up/email')">Create account</button></form>
<p id="msg"></p><script>
const oauthQuery = new URL(location.href).searchParams.get('oauth_query') || '';
async function submitForm(action){
  const form=document.getElementById('f'); const email=form.email.value; const password=form.password.value;
  const res=await fetch('/api/auth/'+action,{method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify({email,name:email.split('@')[0],password,oauth_query:oauthQuery})});
  if(!res.ok){document.getElementById('msg').textContent='Sign-in failed. Check your details.';return;}
  const data=await res.json().catch(()=>({}));
  location.href=data.redirect||data.url||'/';
}
</script></body></html>`;
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8" } });
}

function consentPage(): Response {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<title>Stockroom consent</title><meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{font-family:system-ui,sans-serif;max-width:28rem;margin:4rem auto;padding:1rem}button{padding:.6rem 1rem;margin-right:.5rem}</style></head>
<body><h1>Allow this app?</h1><p>The connected app is asking to access your Stockroom notes.
Only approve apps you recognise.</p>
<button onclick="consent(true)">Allow</button><button onclick="consent(false)">Deny</button>
<p id="msg"></p><script>
const oauthQuery = new URL(location.href).searchParams.get('oauth_query') || '';
async function consent(accept){
  const res=await fetch('/api/auth/oauth2/consent',{method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify({accept,oauth_query:oauthQuery})});
  if(!res.ok){document.getElementById('msg').textContent='Could not complete consent.';return;}
  const data=await res.json().catch(()=>({}));
  location.href=data.url||'/';
}
</script></body></html>`;
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8" } });
}

function forbidden(message: string): Response {
  return new Response(
    JSON.stringify({ jsonrpc: "2.0", error: { code: -32000, message }, id: null }),
    { status: 403, headers: { "content-type": "application/json" } },
  );
}

export default {
  async fetch(request: Request, passedEnv: unknown, ctx: ExecutionContext): Promise<Response> {
    const authEnv = (passedEnv && (passedEnv as AuthEnv).DB
      ? passedEnv
      : workerEnv) as AuthEnv;
    const auth = createAuth(authEnv);
    const path = new URL(request.url).pathname;

    // Better Auth owns sign-in, sign-up, OAuth and all discovery metadata.
    if (path === "/api/auth" || path.startsWith("/api/auth/") || path.startsWith("/.well-known/")) {
      return auth.handler(request);
    }

    if (path === "/sign-in") return signInPage();
    if (path === "/consent") return consentPage();

    if (path === "/mcp") {
      if (request.method !== "POST") {
        return new Response(null, { status: 405, headers: { allow: "POST" } });
      }
      const protectedRoute = requireMcpAuth(
        auth,
        async (req, claims) => {
          const userId = typeof claims.sub === "string" ? claims.sub : undefined;
          if (userId === undefined) return forbidden("403 Forbidden: token has no subject");

          // Membership and current role are re-read on every request.
          const tenant = await resolveTenant(authEnv.DB, userId);
          if (tenant === null) return forbidden("403 Forbidden: no company membership for this user");

          const token = req.headers.get("authorization")?.replace(/^Bearer /i, "") ?? "";
          const scopes = typeof claims.scope === "string" ? claims.scope.split(/\s+/) : [];
          return handler.fetch(req, {
            authInfo: {
              token,
              clientId: typeof claims.azp === "string" ? claims.azp : "oauth-client",
              scopes,
              extra: { tenant },
            },
          });
        },
        {
          resource: authEnv.MCP_RESOURCE_URL,
          requiredScopes: ["mcp:read"],
          challengeScopes: ["openid", "profile", "offline_access", "mcp:read"],
        },
      );
      return protectedRoute(request);
    }

    return new Response("Not found", { status: 404 });
  },
} satisfies ExportedHandler;

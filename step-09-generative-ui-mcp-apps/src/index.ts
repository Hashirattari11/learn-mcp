import { requireMcpAuth } from "@better-auth/mcp";
import { env as workerEnv } from "cloudflare:workers";
import { createAuth, type AuthEnv } from "./auth";
import { handler } from "./handler";
import { homepageHtml } from "./homepage";
import { resolveTenant } from "./tenant";

type Auth = ReturnType<typeof createAuth>;

function htmlResponse(html: string): Response {
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8" } });
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const signOutScript = `<script>
async function signOut(){
  await fetch('/api/auth/sign-out',{method:'POST'});
  location.href='/sign-in';
}
</script>`;

function signInForm(): Response {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<title>Stockroom sales sign in</title><meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{font-family:system-ui,sans-serif;max-width:28rem;margin:4rem auto;padding:1rem}
input{display:block;width:100%;padding:.6rem;margin:.4rem 0 1rem}button{padding:.6rem 1rem;margin-right:.5rem}</style></head>
<body><h1>Stockroom sales</h1><p>Sign in to connect your company's sales data.</p>
<form id="f"><label>Email<input name="email" type="email" required></label>
<label>Password<input name="password" type="password" required></label>
<button type="button" onclick="submitForm('sign-in/email','Sign in')">Sign in</button>
<button type="button" onclick="submitForm('sign-up/email','Create account')">Create account</button></form>
<p id="msg"></p><script>
function buildOAuthQuery(search){
  const params = new URLSearchParams(search);
  const existing = params.get('oauth_query');
  if (existing) return existing;
  if (!params.has('sig')) return '';
  const names = params.getAll('ba_param');
  if (!names.length) return '';
  const signed = new Set(names);
  const out = new URLSearchParams();
  for (const [k,v] of params.entries()) {
    if (k === 'sig' || k === 'ba_param' || signed.has(k)) out.append(k,v);
  }
  return out.toString();
}
const oauthQuery = buildOAuthQuery(location.search);
function show(text, success){
  const el=document.getElementById('msg');
  el.textContent=text;
  el.style.color=success ? 'green' : 'crimson';
}
async function submitForm(action, label){
  const form=document.getElementById('f');
  const email=form.email.value.trim();
  const password=form.password.value;
  if(action.indexOf('sign-up')===0 && password.length<8){
    show('Password must be at least 8 characters.'); return;
  }
  const body={email:email,password:password,oauth_query:oauthQuery};
  if(action.indexOf('sign-up')===0) body.name=email.split('@')[0];
  const res=await fetch('/api/auth/'+action,{method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify(body)});
  const data=await res.json().catch(()=>({}));
  if(!res.ok){
    let message=data.message || data.code || (label+' failed');
    if(data.code==='USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL') message+=' — use Sign in instead.';
    show(message); return;
  }
  show(label+' successful. Redirecting...', true);
  location.href=data.redirect||data.url||'/';
}
</script></body></html>`;
  return htmlResponse(html);
}

/** Refreshing `/sign-in` while signed in shows the session, not a stale form. */
async function signInPage(request: Request, auth: Auth): Promise<Response> {
  const session = await auth.api.getSession({ headers: request.headers });
  if (session?.user !== undefined && session.user !== null) {
    return htmlResponse(`<!doctype html><html lang="en"><head><meta charset="utf-8">
<title>Stockroom sales</title><meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{font-family:system-ui,sans-serif;max-width:28rem;margin:4rem auto;padding:1rem}
button{padding:.6rem 1rem;margin-right:.5rem}</style></head><body>
<h1>Already signed in</h1>
<p>You are signed in as <strong>${escapeHtml(session.user.email)}</strong>.</p>
<p><a href="/">Go to your account page</a></p>
<button type="button" onclick="signOut()">Sign out</button>${signOutScript}
</body></html>`);
  }
  return signInForm();
}

function consentPage(): Response {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<title>Stockroom consent</title><meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{font-family:system-ui,sans-serif;max-width:28rem;margin:4rem auto;padding:1rem}button{padding:.6rem 1rem;margin-right:.5rem}</style></head>
<body><h1>Allow this app?</h1><p>The connected app is asking to access your Stockroom sales data.
Only approve apps you recognise.</p>
<button onclick="consent(true)">Allow</button><button onclick="consent(false)">Deny</button>
<p id="msg"></p><script>
function buildOAuthQuery(search){
  const params = new URLSearchParams(search);
  const existing = params.get('oauth_query');
  if (existing) return existing;
  if (!params.has('sig')) return '';
  const names = params.getAll('ba_param');
  if (!names.length) return '';
  const signed = new Set(names);
  const out = new URLSearchParams();
  for (const [k,v] of params.entries()) {
    if (k === 'sig' || k === 'ba_param' || signed.has(k)) out.append(k,v);
  }
  return out.toString();
}
const oauthQuery = buildOAuthQuery(location.search);
async function consent(accept){
  const res=await fetch('/api/auth/oauth2/consent',{method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify({accept,oauth_query:oauthQuery})});
  if(!res.ok){document.getElementById('msg').textContent='Could not complete consent.';return;}
  const data=await res.json().catch(()=>({}));
  location.href=data.url||'/';
}
</script></body></html>`;
  return htmlResponse(html);
}

function forbidden(message: string): Response {
  return new Response(
    JSON.stringify({ jsonrpc: "2.0", error: { code: -32000, message }, id: null }),
    { status: 403, headers: { "content-type": "application/json" } },
  );
}

function withMcpCors(response: Response): Response {
  const headers = new Headers(response.headers);
  headers.set("Access-Control-Allow-Origin", "*");
  headers.set("Access-Control-Allow-Methods", "POST, OPTIONS");
  headers.set(
    "Access-Control-Allow-Headers",
    "Authorization, Content-Type, Accept, MCP-Protocol-Version, Mcp-Protocol-Version, MCP-Session-Id, Mcp-Session-Id, Last-Event-ID",
  );
  headers.set("Access-Control-Expose-Headers", "WWW-Authenticate, MCP-Session-Id, Mcp-Session-Id");
  headers.set("Access-Control-Max-Age", "86400");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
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
      return await auth.handler(request);
    }

    if (path === "/favicon.ico") {
      return new Response(null, { status: 204 });
    }

    if (path === "/") {
      return htmlResponse(homepageHtml());
    }
    if (path === "/sign-in") return await signInPage(request, auth);
    if (path === "/consent") return consentPage();

    if (path === "/mcp") {
      if (request.method === "OPTIONS") {
        return withMcpCors(new Response(null, { status: 204 }));
      }
      if (request.method !== "POST") {
        return withMcpCors(new Response(null, { status: 405, headers: { allow: "POST, OPTIONS" } }));
      }
      const protectedRoute = requireMcpAuth(
        auth,
        async (req, claims) => {
          const userId = typeof claims.sub === "string" ? claims.sub : undefined;
          if (userId === undefined) return withMcpCors(forbidden("403 Forbidden: token has no subject"));

          // Membership and current role are re-read on every request.
          const tenant = await resolveTenant(authEnv.DB, userId);
          if (tenant === null) return withMcpCors(forbidden("403 Forbidden: no company membership for this user"));

          const token = req.headers.get("authorization")?.replace(/^Bearer /i, "") ?? "";
          const scopes = typeof claims.scope === "string" ? claims.scope.split(/\s+/) : [];
          const mcpResponse = await handler.fetch(req, {
            authInfo: {
              token,
              clientId: typeof claims.azp === "string" ? claims.azp : "oauth-client",
              scopes,
              extra: { tenant },
            },
          });
          return withMcpCors(mcpResponse);
        },
        {
          resource: authEnv.MCP_RESOURCE_URL,
          requiredScopes: ["mcp:read"],
          challengeScopes: ["openid", "profile", "offline_access", "mcp:read"],
        },
      );
      return withMcpCors(await protectedRoute(request));
    }

    return new Response("Not found", { status: 404 });
  },
} satisfies ExportedHandler;

import { requireMcpAuth } from "@better-auth/mcp";
import { env as workerEnv } from "cloudflare:workers";
import { createAuth, type AuthEnv } from "./auth";
import { handler } from "./handler";
import { homepageHtml } from "./homepage";
import { handleImportQueue } from "./queue-consumer";
import { resolveTenant } from "./tenant";
import { handleTaskCancel, handleTaskGet, handleTaskUpdate, TASKS_EXTENSION } from "./tasks";
import { handleStripeWebhook, checkAndCountToolCall, type BillingDbEnv } from "./billing";

// Durable Object classes must be exported from the Worker entry module.
export { UserState, CompanyUsage } from "./durable-objects";
// Cloudflare Workflows must be exported from the Worker entry module.
export { SalesReportWorkflow } from "./workflows";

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
input{display:block;width:100%;padding:.6rem;margin:.4rem 0 1rem}button{padding:.6rem 1rem;margin-right:.5rem}
.link{background:none;border:none;color:#2563eb;cursor:pointer;text-decoration:underline;padding:0;margin-top:.5rem}
.hidden{display:none}</style></head>
<body><h1>Stockroom sales</h1>
<p id="intro">Sign in to connect your company's sales data.</p>

<form id="f-signin">
<label>Email<input name="email" type="email" required></label>
<label>Password<input name="password" type="password" required></label>
<button type="button" onclick="submitForm('sign-in/email','Sign in','f-signin')">Sign in</button>
</form>
<p>New here? <button class="link" type="button" onclick="switchForm(true)">Create account</button></p>

<form id="f-signup" class="hidden">
<label>Name<input name="name" type="text" required maxlength="100"></label>
<label>Email<input name="email" type="email" required></label>
<label>Password<input name="password" type="password" required minlength="8"></label>
<button type="button" onclick="submitForm('sign-up/email','Create account','f-signup')">Create account</button>
</form>
<p class="hidden" id="back-link">Already have an account? <button class="link" type="button" onclick="switchForm(false)">Sign in</button></p>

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
function switchForm(toSignUp){
  document.getElementById('f-signin').classList.toggle('hidden', toSignUp);
  document.getElementById('f-signup').classList.toggle('hidden', !toSignUp);
  document.getElementById('back-link').classList.toggle('hidden', !toSignUp);
  document.getElementById('intro').textContent = toSignUp
    ? "Create an account to connect your company's sales data."
    : "Sign in to connect your company's sales data.";
  show('');
}
async function submitForm(action, label, formId){
  const form=document.getElementById(formId);
  const email=form.email.value.trim();
  const password=form.password.value;
  if(action.indexOf('sign-up')===0){
    if(password.length<8){ show('Password must be at least 8 characters.'); return; }
  }
  const body={email:email,password:password,oauth_query:oauthQuery};
  if(action.indexOf('sign-up')===0) body.name=form.name.value.trim() || email.split('@')[0];
  const res=await fetch('/api/auth/'+action,{method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify(body)});
  const data=await res.json().catch(()=>({}));
  if(!res.ok){
    let message=data.message || data.code || (label+' failed');
    if(data.code==='USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL') message+=' — use Sign in instead.';
    show(message); return;
  }
  show(label+' successful. Redirecting...', true);
  location.href=safeTarget(data);
}
function safeTarget(data){
  // Better Auth may return redirect as boolean true — never send the
  // browser to the literal path /true. Prefer the signed consent/OAuth URL
  // so the flow returns to the client that started it; otherwise go home.
  for(const candidate of [data.url, data.redirect]){
    if(typeof candidate !== 'string' || !candidate) continue;
    try{
      const u = new URL(candidate, location.origin);
      if(u.origin === location.origin) return u.pathname + u.search + u.hash;
    }catch{}
  }
  return '/';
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

const DEFAULT_ALLOWED_ORIGINS = [
  "https://claude.ai",
  "https://claude.com",
  "https://chatgpt.com",
  "https://chat.openai.com",
];

function resolveAllowedOrigins(request: Request, env: AuthEnv): Set<string> {
  const origins = new Set<string>(DEFAULT_ALLOWED_ORIGINS);
  const self = new URL(request.url).origin;
  origins.add(self);
  const extra = (env as unknown as Record<string, unknown>).ALLOWED_ORIGINS;
  if (typeof extra === "string") {
    for (const raw of extra.split(",")) {
      const v = raw.trim();
      if (v) origins.add(v);
    }
  }
  return origins;
}

function withMcpCors(request: Request, response: Response, env: AuthEnv): Response {
  const headers = new Headers(response.headers);
  const origin = request.headers.get("Origin");
  const allowed = resolveAllowedOrigins(request, env);
  if (origin && allowed.has(origin)) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Vary", "Origin");
  }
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
      return htmlResponse(homepageHtml(new URL("/mcp", request.url).toString()));
    }
    if (path === "/sign-in") return await signInPage(request, auth);
    if (path === "/consent") return consentPage();

    if (path === "/api/stripe/webhook" && request.method === "POST") {
      const outcome = await handleStripeWebhook(authEnv as unknown as BillingDbEnv, request);
      return new Response(JSON.stringify({ ok: outcome.ok, message: outcome.message }), {
        status: outcome.status,
        headers: { "content-type": "application/json" },
      });
    }

    if (path === "/billing/success") {
      return htmlResponse(`<!doctype html><html><head><meta charset="utf-8"><title>Payment received</title></head><body style="font-family:system-ui;max-width:32rem;margin:4rem auto;padding:1rem"><h1>Payment received</h1><p>Thanks. Your Stockroom plan will update after Stripe confirms the subscription by webhook. You can return to chat and call <code>get_my_plan</code>.</p></body></html>`);
    }
    if (path === "/billing/cancel") {
      return htmlResponse(`<!doctype html><html><head><meta charset="utf-8"><title>Checkout canceled</title></head><body style="font-family:system-ui;max-width:32rem;margin:4rem auto;padding:1rem"><h1>Checkout canceled</h1><p>No changes were made. You can return to chat.</p></body></html>`);
    }
    if (path === "/billing/upgrade") {
      return htmlResponse(`<!doctype html><html><head><meta charset="utf-8"><title>Upgrade plan</title></head><body style="font-family:system-ui;max-width:32rem;margin:4rem auto;padding:1rem"><h1>Upgrade plan</h1><p>To upgrade, ask Stockroom in chat to upgrade your plan. The server will create a secure Stripe Checkout session for your company.</p></body></html>`);
    }

    if (path === "/mcp") {
      if (request.method === "OPTIONS") {
        return withMcpCors(request, new Response(null, { status: 204 }), authEnv);
      }
      if (request.method !== "POST") {
        return withMcpCors(request, new Response(null, { status: 405, headers: { allow: "POST, OPTIONS" } }), authEnv);
      }
      const protectedRoute = requireMcpAuth(
        auth,
        async (req, claims) => {
          const userId = typeof claims.sub === "string" ? claims.sub : undefined;
          if (userId === undefined) return withMcpCors(request, forbidden("403 Forbidden: token has no subject"), authEnv);

          const tenant = await resolveTenant(authEnv.DB, userId);
          if (tenant === null) return withMcpCors(request, forbidden("403 Forbidden: no company membership for this user"), authEnv);

          // Handle MCP Tasks extension methods at HTTP level.
          let bodyText = "";
          try { bodyText = await req.clone().text(); } catch {}
          let json: any = null;
          try { json = bodyText ? JSON.parse(bodyText) : null; } catch {}
          const method = typeof json?.method === "string" ? json.method : "";
          if (method === "tasks/get" || method === "tasks/cancel" || method === "tasks/update") {
            // Meter/bill Tasks HTTP operations (these bypass server.registerTool gate).
            // get/cancel remain available over limit as recovery/control; update is blocked when over limit.
            const taskToolName = method.replace("/", "_");
            const gate = await checkAndCountToolCall(authEnv as unknown as import("./db/pg-client").DbEnv, tenant, taskToolName);
            const allowOverLimit = method === "tasks/get" || method === "tasks/cancel";
            if (!gate.allowed && !allowOverLimit) {
              const blocked = { jsonrpc: "2.0", error: { code: -32000, message: gate.message || "Plan limit reached.", data: { error: "plan_limit_reached", plan: gate.plan, limit: gate.limit, used: gate.used, remaining: gate.remaining, resetAt: gate.resetAt, upgradeUrl: gate.upgradeUrl } }, id: json?.id ?? null };
              return withMcpCors(request, new Response(JSON.stringify(blocked), { status: 200, headers: { "content-type": "application/json" } }), authEnv);
            }
            const taskEnv = authEnv as unknown as import("./db/pg-client").DbEnv & { SALES_REPORT_WORKFLOW?: Workflow<unknown> };
            let result;
            if (method === "tasks/get") result = await handleTaskGet(taskEnv, tenant, json.id, json.params);
            else if (method === "tasks/cancel") result = await handleTaskCancel(taskEnv, tenant, json.id, json.params);
            else result = await handleTaskUpdate(taskEnv, tenant, json.id, json.params);
            return withMcpCors(request, new Response(JSON.stringify(result), { status: 200, headers: { "content-type": "application/json" } }), authEnv);
          }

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

          // Patch initialize response to advertise Tasks extension capability.
          if (method === "initialize" && mcpResponse.ok) {
            try {
              const respText = await mcpResponse.clone().text();
              const respJson = JSON.parse(respText);
              if (respJson?.result?.capabilities) {
                respJson.result.capabilities.extensions = {
                  ...(respJson.result.capabilities.extensions ?? {}),
                  [TASKS_EXTENSION]: {},
                };
              }
              return withMcpCors(request, new Response(JSON.stringify(respJson), { status: mcpResponse.status, headers: { "content-type": "application/json" } }), authEnv);
            } catch { /* fall through */ }
          }
          return withMcpCors(request, mcpResponse, authEnv);
        },
        {
          resource: authEnv.MCP_RESOURCE_URL,
          requiredScopes: ["mcp:read"],
          challengeScopes: ["openid", "profile", "offline_access", "mcp:read"],
        },
      );
      return withMcpCors(request, await protectedRoute(request), authEnv);
    }

    return new Response("Not found", { status: 404 });
  },

  async queue(batch: MessageBatch<unknown>, passedEnv: unknown, _ctx: ExecutionContext): Promise<void> {
    const queueEnv = (passedEnv && (passedEnv as AuthEnv).DB
      ? passedEnv
      : workerEnv) as AuthEnv & import("./db/pg-client").DbEnv;
    await handleImportQueue(batch, queueEnv);
  },
} satisfies ExportedHandler<AuthEnv & import("./db/pg-client").DbEnv, unknown>;

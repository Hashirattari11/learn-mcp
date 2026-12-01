import { requireMcpAuth } from "@better-auth/mcp";
import { env as workerEnv } from "cloudflare:workers";
import { createAuth, type AuthEnv } from "./auth";
import { handler } from "./handler";
import { resolveTenant } from "./tenant";

function signInPage(): Response {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<title>Stockroom sign in</title><meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{font-family:system-ui,sans-serif;max-width:28rem;margin:4rem auto;padding:1rem}
input{display:block;width:100%;padding:.6rem;margin:.4rem 0 1rem}button{padding:.6rem 1rem;margin-right:.5rem}
.row{display:flex;gap:.5rem;align-items:center;margin-bottom:1rem}a{color:#1b7f3a;cursor:pointer}</style></head>
<body><h1>Stockroom notes</h1><p>Sign in or create an account to connect your notes.</p>

<div id="signin-view">
  <h2>Sign in</h2>
  <form id="signin-form">
    <label>Email<input id="signin-email" name="email" type="email" required></label>
    <label>Password<input id="signin-password" name="password" type="password" required></label>
    <div class="row"><button type="button" onclick="togglePassword('signin-password',this)">Show</button></div>
  </form>
  <button type="button" onclick="submitSignIn()">Sign in</button>
  <button type="button" onclick="signOut()">Sign out</button>
  <p>Don't have an account? <a onclick="showSignUp()">Create account</a></p>
</div>

<div id="signup-view" style="display:none">
  <h2>Create account</h2>
  <form id="signup-form">
    <label>Full Name<input id="signup-name" name="name" type="text" required></label>
    <label>Email<input id="signup-email" name="email" type="email" required></label>
    <label>Password<input id="signup-password" name="password" type="password" required></label>
    <div class="row"><button type="button" onclick="togglePassword('signup-password',this)">Show</button></div>
  </form>
  <button type="button" onclick="submitSignUp()">Create account</button>
  <p>Already have an account? <a onclick="showSignIn()">Sign in</a></p>
</div>

<p id="msg"></p><script>
const params = new URL(location.href).searchParams;
const oauthQuery = params.get('oauth_query') || params.toString();
function showSignUp(){document.getElementById('signin-view').style.display='none';document.getElementById('signup-view').style.display='';message('',false);}
function showSignIn(){document.getElementById('signup-view').style.display='none';document.getElementById('signin-view').style.display='';message('',false);}
function message(text,isError){const el=document.getElementById('msg');el.textContent=text;el.style.color=isError?'#b00020':'#1b7f3a';}
function togglePassword(id,btn){const input=document.getElementById(id);if(input.type==='password'){input.type='text';btn.textContent='Hide';}else{input.type='password';btn.textContent='Show';}}
function validEmail(e){return /^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(e);}
async function submitSignIn(){
  const email=document.getElementById('signin-email').value.trim();
  const password=document.getElementById('signin-password').value;
  if(!email||!password){message('Email and password are required.',true);return;}
  if(!validEmail(email)){message('Enter a valid email address.',true);return;}
  message('Signing in...',false);
  const res=await fetch('/api/auth/sign-in/email',{method:'POST',credentials:'include',headers:{'content-type':'application/json'},
    body:JSON.stringify({email,password,oauth_query:oauthQuery})});
  const data=await res.json().catch(()=>({}));
  if(!res.ok){message(data.message||data.code||'Sign in failed. Check your details.',true);return;}
  message('Signed in successfully!',false);
  setTimeout(()=>{location.href=data.url||'/';},400);
}
async function submitSignUp(){
  const name=document.getElementById('signup-name').value.trim();
  const email=document.getElementById('signup-email').value.trim();
  const password=document.getElementById('signup-password').value;
  if(!name||!email||!password){message('Full name, email and password are required.',true);return;}
  if(!validEmail(email)){message('Enter a valid email address.',true);return;}
  if(password.length<8){message('Password must be at least 8 characters.',true);return;}
  message('Creating account...',false);
  const res=await fetch('/api/auth/sign-up/email',{method:'POST',credentials:'include',headers:{'content-type':'application/json'},
    body:JSON.stringify({name,email,password,oauth_query:oauthQuery})});
  const data=await res.json().catch(()=>({}));
  if(!res.ok){message(data.message||data.code||'Account creation failed. Check your details.',true);return;}
  message('Account created successfully!',false);
  setTimeout(()=>{location.href=data.url||'/';},400);
}
async function signOut(){
  const res=await fetch('/api/auth/sign-out',{method:'POST',credentials:'include'});
  if(res.ok){message('Signed out.',false);location.href='/sign-in';}
  else message('Sign out failed.',true);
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
const params = new URL(location.href).searchParams;
const oauthQuery = params.get('oauth_query') || params.toString();
function message(text,isError){const el=document.getElementById('msg');el.textContent=text;el.style.color=isError?'#b00020':'#1b7f3a';}
async function consent(accept){
  const res=await fetch('/api/auth/oauth2/consent',{method:'POST',credentials:'include',headers:{'content-type':'application/json'},
    body:JSON.stringify({accept,oauth_query:oauthQuery})});
  const data=await res.json().catch(()=>({}));
  if(!res.ok){message(data.message||data.code||'Could not complete consent.',true);return;}
  message(accept?'Approved. Redirecting...':'Denied.',false);
  setTimeout(()=>{location.href=data.url||'/';},200);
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

    if (path === "/api/auth" || path.startsWith("/api/auth/") || path.startsWith("/.well-known/")) {
      return auth.handler(request);
    }

    if (path === "/favicon.ico") return new Response(null, { status: 204 });
    if (path === "/") return Response.redirect(new URL("/sign-in", request.url).toString(), 302);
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
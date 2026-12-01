import { createHash, randomBytes } from "node:crypto";

const base = "http://localhost:8799";
const api = `${base}/api/auth`;
const resource = `${base}/mcp`;
const redirectUri = `${base}/callback`;

const cookies = new Map();
function cookieHeader() {
  return [...cookies.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
}
function storeCookies(response) {
  const raw = response.headers.getSetCookie?.() ?? [];
  for (const item of raw) {
    const pair = item.split(";")[0];
    const idx = pair.indexOf("=");
    if (idx > 0) cookies.set(pair.slice(0, idx), pair.slice(idx + 1));
  }
}
async function req(url, options = {}) {
  const headers = { origin: base, ...(options.headers ?? {}) };
  const c = cookieHeader();
  if (c) headers.cookie = c;
  const response = await fetch(url, { ...options, headers, redirect: "manual" });
  storeCookies(response);
  return response;
}
async function json(res) {
  const text = await res.text();
  try { return JSON.parse(text); } catch { return { raw: text.slice(0, 300) }; }
}

// 1. DCR
const reg = await req(`${api}/oauth2/register`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({
    client_name: "Stockroom MCP probe",
    redirect_uris: [redirectUri],
    token_endpoint_auth_method: "none",
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
  }),
});
const regBody = await json(reg);
console.log("DCR:", reg.status, regBody.client_id ? "client_id ok" : JSON.stringify(regBody).slice(0, 200));
if (!regBody.client_id) throw new Error("DCR failed");

// 2. authorize
const verifier = randomBytes(32).toString("base64url");
const challenge = createHash("sha256").update(verifier).digest("base64url");
const params = new URLSearchParams({
  response_type: "code",
  client_id: regBody.client_id,
  redirect_uri: redirectUri,
  scope: "openid profile offline_access mcp:read",
  state: randomBytes(8).toString("hex"),
  code_challenge: challenge,
  code_challenge_method: "S256",
  resource,
});
let res = await req(`${api}/oauth2/authorize?${params}`);
const authBody = await res.text();
console.log("authorize:", res.status, "type:", res.headers.get("content-type"), "location:", (res.headers.get("location") ?? "").slice(0, 120));
console.log("authorize body:", authBody.slice(0, 300));
let authJson = null;
try { authJson = JSON.parse(authBody); } catch { /* not JSON */ }
const loc1 = res.headers.get("location") ?? authJson?.url ?? "";
const locUrl = new URL(loc1, base);
console.log("sign-in params:", [...locUrl.searchParams.keys()].join(", "));
const signed = new URLSearchParams(
  [...locUrl.searchParams].filter(([key]) => key === "sig" || key === "ba_param"),
).toString();
const q1 = locUrl.searchParams.get("oauth_query") ?? locUrl.searchParams.toString();

// 3. sign up (or sign in) with the signed query
const email = `probe-${Date.now()}@example.test`;
const password = "ProbePass!2026";
let signupBody = {};
if (q1) {
  res = await req(`${api}/sign-up/email`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, name: "probe", password, oauth_query: q1 }),
  });
  signupBody = await json(res);
  console.log("signup:", res.status, signupBody.user?.email ? "user ok" : JSON.stringify(signupBody).slice(0, 200));
}

// 4. consent
const loc2 = res.headers.get("location") ?? signupBody.url ?? "";
const q2 = new URL(loc2, base).searchParams.get("oauth_query") ?? q1;
if (q2) {
  res = await req(`${api}/oauth2/consent`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ accept: true, oauth_query: q2 }),
  });
  const b = await json(res);
  console.log("consent:", res.status, b.url ? "redirect ok" : JSON.stringify(b).slice(0, 200));
  const finalUrl = b.url ?? "";
  const code = new URL(finalUrl, base).searchParams.get("code") ?? "";
  if (code) {
    const tokenRes = await req(`${api}/oauth2/token`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code,
        redirect_uri: redirectUri,
        client_id: regBody.client_id,
        code_verifier: verifier,
        resource,
      }).toString(),
    });
    const token = await json(tokenRes);
    console.log("token:", tokenRes.status, token.access_token ? "access_token ok" : JSON.stringify(token).slice(0, 200));
    if (token.access_token) {
      // only print token shape, never the value
      console.log("token type:", token.token_type ?? "Bearer", "scope:", token.scope ?? "");
      const rpc = {
        jsonrpc: "2.0", id: 2, method: "tools/list",
        params: { _meta: {
          "io.modelcontextprotocol/protocolVersion": "2026-07-28",
          "io.modelcontextprotocol/clientInfo": { name: "oauth-probe", version: "1.0.0" },
          "io.modelcontextprotocol/clientCapabilities": {},
        } },
      };
      const mcp = await req(`${base}/mcp`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          "mcp-protocol-version": "2026-07-28",
          "mcp-method": "tools/list",
          authorization: `Bearer ${token.access_token}`,
        },
        body: JSON.stringify(rpc),
      });
      const m = await json(mcp);
      const names = (m.result?.tools ?? []).map((t) => t.name);
      console.log("authenticated tools/list:", mcp.status, names.join(", "));

      const callBody = {
        jsonrpc: "2.0", id: 3, method: "tools/call",
        params: {
          name: "describe_schema", arguments: {},
          _meta: {
            "io.modelcontextprotocol/protocolVersion": "2026-07-28",
            "io.modelcontextprotocol/clientInfo": { name: "oauth-probe", version: "1.0.0" },
            "io.modelcontextprotocol/clientCapabilities": {},
          },
        },
      };
      const toolRes = await req(`${base}/mcp`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          "mcp-protocol-version": "2026-07-28",
          "mcp-method": "tools/call",
          "mcp-name": "describe_schema",
          authorization: `Bearer ${token.access_token}`,
        },
        body: JSON.stringify(callBody),
      });
      const t = await json(toolRes);
      console.log("describe_schema:", toolRes.status, "isError:", t.result?.isError ?? false, "rows:", (t.result?.structuredContent?.result ?? []).length);
      if (toolRes.status !== 200 || t.result?.isError) console.log("describe_schema body:", JSON.stringify(t).slice(0, 600));

      async function callTool(name, args, id) {
        const res = await req(`${base}/mcp`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            accept: "application/json, text/event-stream",
            "mcp-protocol-version": "2026-07-28",
            "mcp-method": "tools/call",
            "mcp-name": name,
            authorization: `Bearer ${token.access_token}`,
          },
          body: JSON.stringify({
            jsonrpc: "2.0", id, method: "tools/call",
            params: { name, arguments: args, _meta: {
              "io.modelcontextprotocol/protocolVersion": "2026-07-28",
              "io.modelcontextprotocol/clientInfo": { name: "oauth-probe", version: "1.0.0" },
              "io.modelcontextprotocol/clientCapabilities": {},
            } },
          }),
        });
        return { status: res.status, body: await json(res) };
      }
      const lo = await callTool("list_orders", { limit: 5 }, 4);
      console.log("list_orders:", lo.status, "isError:", lo.body.result?.isError ?? false,
        "items:", (lo.body.result?.structuredContent?.result?.items ?? []).length);
      const gs = await callTool("get_sales_summary", { groupBy: "customer" }, 5);
      console.log("get_sales_summary:", gs.status, "isError:", gs.body.result?.isError ?? false,
        "rows:", (gs.body.result?.structuredContent?.result ?? []).length);
    }
  }
}

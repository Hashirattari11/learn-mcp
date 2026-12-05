export const DEFAULT_MCP_ENDPOINT = "https://learn-mcp-step-14.<your-subdomain>.workers.dev/mcp";

const TOOLS = [
  { name: "describe_schema", group: "Business data (read)", description: "List the tables, columns, and types of the normalized sales database." },
  { name: "answer_business_question", group: "Business data (read)", description: "Answer one of ten named sales questions with fixed, reviewed SQL scoped to your company." },
  { name: "compare_designs", group: "Business data (read)", description: "Run best_customers against the flat spreadsheet and normalized tables and show anomalies." },
  { name: "list_orders", group: "Business data (read)", description: "Page through your company's orders, newest first, with optional filters and cursor pagination." },
  { name: "get_sales_summary", group: "Business data (read)", description: "Return compact sales totals by month, product, or customer for your company." },
  { name: "create_order", group: "Business data (write)", description: "Record a new order for one of your company's customers in one transaction." },
  { name: "add_to_draft", group: "Durable Objects (write)", description: "Set a customer and/or add a product line to your private draft order held in your user's Durable Object." },
  { name: "view_draft", group: "Durable Objects (read)", description: "Read the current draft order from your private Durable Object." },
  { name: "clear_draft", group: "Durable Objects (write)", description: "Discard your current draft order." },
  { name: "submit_draft", group: "Durable Objects (write)", description: "Validate and save the draft to Neon via create_order, then clear the draft only after success." },
  { name: "bulk_import_orders", group: "Queues (write)", description: "Validate a CSV, record an import, split rows into batches of 50, and enqueue background processing. Returns an import ID immediately." },
  { name: "get_import_status", group: "Queues (read)", description: "Check a bulk import's progress: rows done, failed rows with reasons, and whether it is finished. Scoped to your user/company." },
  { name: "start_sales_report", group: "Workflows (write)", description: "Start a durable generate_sales_report Cloudflare Workflow for a year of company sales. Returns a run ID immediately; tenant/user come from verified auth." },
  { name: "get_report_status", group: "Workflows (read)", description: "Check a sales report run's current step, status, error, and finished report. Scoped to your company." },
  { name: "approve_report", group: "Workflows (admin)", description: "Approve a sales report with an approval event. Company admin/owner only; workflow re-checks authority before publishing." },
  { name: "search_sales_policy", group: "Semantic search (read)", description: "Search company policy documents by meaning. Returns cited passages or abstains when evidence is insufficient." },
  { name: "find_products", group: "Semantic search (read)", description: "Find company products by meaning from their descriptions." },
  { name: "add_policy_document", group: "Semantic search (admin)", description: "Add or replace a company policy document. Splits into passages, embeds, and stores under tenant RLS. Admin only." },
  { name: "list_my_companies", group: "Company & members", description: "List companies the signed-in user belongs to and their role in each." },
  { name: "get_company_settings", group: "Company & members", description: "Read company settings (currency, fiscal year start, sales threshold), with KV cache and DB source of truth." },
  { name: "update_company_settings", group: "Company & members (admin)", description: "Update company settings. Admin only. Writes the database and clears the company cache." },
  { name: "update_company_playbook", group: "Company & members (admin)", description: "Update company playbook settings used by the per-company Skills over MCP playbook. Admin only; stores plain data with tight length limits." },
  { name: "invite_member", group: "Company & members (admin)", description: "Invite a person to the current company. Admin only." },
  { name: "remove_member", group: "Company & members (admin)", description: "Remove a member from the current company. Admin only; access is lost on next request." },
] as const;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function homepageHtml(endpoint: string = DEFAULT_MCP_ENDPOINT): string {
  const toolRows = TOOLS.map(
    (t) => `<tr>
      <td><code>${escapeHtml(t.name)}</code></td>
      <td><span class="pill">${escapeHtml(t.group)}</span></td>
      <td>${escapeHtml(t.description)}</td>
    </tr>`,
  ).join("\n");

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Learn MCP Step 13 · Durable Jobs with Cloudflare Workflows</title>
  <meta name="description" content="Step 13 Stockroom MCP server: tenant-isolated sales data, semantic search, MCP Apps widgets, Skills over MCP, and per-user Durable Objects for draft orders and rate limits.">
  <style>
    :root {
      --bg: #0b1220;
      --bg2: #111b2e;
      --card: #151f35;
      --card2: #192642;
      --text: #e8eefc;
      --muted: #a9b7d0;
      --line: #263754;
      --accent: #6ea8fe;
      --accent2: #8bd3dd;
      --ok: #7ee2a8;
      --warn: #ffd166;
      --shadow: 0 10px 30px rgba(0,0,0,.25);
      --radius: 16px;
      --max: 1120px;
    }
    * { box-sizing: border-box; }
    html { scroll-behavior: smooth; }
    body {
      margin: 0;
      font-family: ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial, sans-serif;
      background: radial-gradient(1200px 600px at 10% -10%, rgba(110,168,254,.18), transparent 60%),
                  radial-gradient(900px 500px at 100% 0%, rgba(139,211,221,.12), transparent 55%),
                  linear-gradient(180deg, var(--bg), #0a1020 60%, #090f1b);
      color: var(--text);
      line-height: 1.55;
    }
    a { color: var(--accent); text-decoration: none; }
    a:hover { text-decoration: underline; }
    .wrap { width: min(100% - 2rem, var(--max)); margin-inline: auto; }
    .hero { padding: 4.5rem 0 2.5rem; }
    .badge {
      display: inline-flex; gap: .5rem; align-items: center;
      padding: .35rem .75rem; border: 1px solid var(--line); border-radius: 999px;
      color: var(--muted); background: rgba(255,255,255,.02); font-size: .85rem;
    }
    .dot { width: 8px; height: 8px; border-radius: 50%; background: var(--ok); box-shadow: 0 0 0 4px rgba(126,226,168,.12); }
    h1 { font-size: clamp(2rem, 5vw, 3.5rem); line-height: 1.1; margin: 1rem 0; letter-spacing: -0.02em; }
    .lead { font-size: 1.1rem; color: var(--muted); max-width: 72ch; margin: 0 0 1.5rem; }
    .endpoint-card {
      background: linear-gradient(180deg, rgba(255,255,255,.04), rgba(255,255,255,.02));
      border: 1px solid var(--line); border-radius: var(--radius); padding: 1rem; box-shadow: var(--shadow);
    }
    .endpoint-row { display: flex; gap: .75rem; align-items: stretch; flex-wrap: wrap; }
    .endpoint {
      flex: 1 1 420px; padding: .85rem 1rem; background: #0c1628; border: 1px solid var(--line);
      border-radius: 12px; font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: .95rem;
      word-break: break-all; color: #dce8ff;
    }
    button.copy {
      padding: .85rem 1rem; border-radius: 12px; border: 1px solid #35507a; background: #182a46; color: var(--text);
      font: inherit; cursor: pointer; font-weight: 600; min-width: 140px;
    }
    button.copy:hover { background: #1d3356; }
    button.copy:active { transform: translateY(1px); }
    .meta { display: flex; gap: .75rem; flex-wrap: wrap; margin-top: .9rem; color: var(--muted); font-size: .9rem; }
    .meta span { padding: .25rem .6rem; border-radius: 999px; background: rgba(255,255,255,.03); border: 1px solid rgba(255,255,255,.04); }
    section { padding: 1.25rem 0; }
    .grid { display: grid; grid-template-columns: repeat(12, 1fr); gap: 1rem; }
    .card {
      grid-column: span 12;
      background: linear-gradient(180deg, rgba(255,255,255,.035), rgba(255,255,255,.015));
      border: 1px solid var(--line); border-radius: var(--radius); padding: 1.25rem;
    }
    @media (min-width: 760px) { .card.half { grid-column: span 6; } .card.third { grid-column: span 4; } }
    h2 { font-size: 1.5rem; margin: 0 0 .25rem; letter-spacing: -0.01em; }
    h3 { font-size: 1.05rem; margin: 0 0 .4rem; }
    p { margin: .5rem 0 0; color: var(--muted); }
    ul { margin: .6rem 0 0; padding-left: 1.2rem; color: var(--muted); }
    li + li { margin-top: .3rem; }
    .k { color: var(--text); font-weight: 600; }
    .table-wrap { overflow-x: auto; margin-top: 1rem; border: 1px solid var(--line); border-radius: 14px; }
    table { width: 100%; border-collapse: collapse; min-width: 760px; background: rgba(12,22,40,.55); }
    th, td { padding: .8rem .9rem; text-align: left; vertical-align: top; border-bottom: 1px solid var(--line); }
    th { color: #d7e5ff; font-size: .85rem; text-transform: uppercase; letter-spacing: .04em; background: rgba(255,255,255,.02); }
    tr:last-child td { border-bottom: 0; }
    code { font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: .92em; color: #dce8ff; }
    .pill {
      display: inline-block; padding: .15rem .55rem; border-radius: 999px; font-size: .75rem;
      border: 1px solid #334d72; color: #c7daf7; background: rgba(110,168,254,.08); white-space: nowrap;
    }
    .status { display: grid; gap: .75rem; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); margin-top: 1rem; }
    .status .item { padding: .9rem; border: 1px solid var(--line); border-radius: 12px; background: rgba(255,255,255,.02); }
    .status .label { font-size: .8rem; color: var(--muted); text-transform: uppercase; letter-spacing: .04em; }
    .status .value { margin-top: .2rem; font-weight: 600; color: var(--text); }
    .status .ok { color: var(--ok); }
    footer { padding: 2rem 0 3rem; color: var(--muted); font-size: .9rem; }
    .small { font-size: .92rem; color: var(--muted); }
    .note { margin-top: .75rem; padding: .75rem .9rem; border-left: 3px solid var(--accent2); background: rgba(139,211,221,.06); border-radius: 0 10px 10px 0; color: var(--muted); }
  </style>
</head>
<body>
  <header class="hero">
    <div class="wrap">
      <div class="badge"><span class="dot" aria-hidden="true"></span> Step 13 &middot; Durable Jobs with Cloudflare Workflows</div>
      <h1>Learn MCP Step 13<br>Durable Jobs with Cloudflare Workflows</h1>
      <p class="lead">A remote MCP server for Stockroom that serves multiple companies from one deployment. Each request is resolved to a verified tenant context, company data is isolated by row-level security, and the server handles large imports in the background with Cloudflare Queues — reliable batching, retries, dead-letter handling, and tenant-scoped idempotent processing.</p>

      <div class="endpoint-card" aria-labelledby="endpoint-label">
        <div id="endpoint-label" class="small" style="margin-bottom:.5rem;color:#c9d8f2;font-weight:600;">MCP endpoint (Streamable HTTP)</div>
        <div class="endpoint-row">
          <div class="endpoint" id="mcp-endpoint">${escapeHtml(endpoint)}</div>
          <button class="copy" id="copy-btn" type="button" aria-describedby="copy-status">Copy MCP endpoint</button>
        </div>
        <div class="meta">
          <span>Transport: Streamable HTTP</span>
          <span>Auth: OAuth</span>
          <span>POST <code>/mcp</code></span>
          <span id="copy-status" aria-live="polite"></span>
        </div>
      </div>
    </div>
  </header>

  <main class="wrap">
    <section aria-labelledby="overview">
      <div class="grid">
        <article class="card half">
          <h2 id="overview">What this server does</h2>
          <p>Step 13 extends Stockroom with durable multi-step year-end sales reports using Cloudflare Workflows, plus existing Queue-backed bulk imports. The server authenticates users with OAuth, resolves company membership from the verified token on every request, and runs business queries under RLS. <code>bulk_import_orders</code> validates CSV, records an import, splits rows into batches of 50, and enqueues tenant-scoped messages; the same Worker consumes them in the background, re-checks authorization, writes idempotently by import ID and row number, and records failed rows. <code>get_import_status</code> reports progress. Durable Objects, Skills over MCP, and MCP Apps from prior steps remain intact.</p>
          <p>Tools operate on the current company context. The server does not accept company or user identifiers as tool inputs for tenant selection. Per-company skill lists and contents are returned with <code>cacheScope: "private"</code>, and company playbook text is stored as data and rendered as quoted data, never as model instructions.</p>
        </article>
        <article class="card half">
          <h2>Production status</h2>
          <div class="status">
            <div class="item"><div class="label">Deployment</div><div class="value ok">Deployed on Cloudflare Workers</div></div>
            <div class="item"><div class="label">MCP endpoint</div><div class="value"><code>/mcp</code></div></div>
            <div class="item"><div class="label">Auth</div><div class="value">OAuth (Better Auth MCP)</div></div>
            <div class="item"><div class="label">Tools</div><div class="value">24 MCP tools + 3 widgets + 2 skills + 1 Durable Object + Queues + 1 Workflow</div></div>
          </div>
          <div class="note">Public homepage is read-only. MCP requests to <code>/mcp</code> require OAuth and use the existing authenticated server behavior.</div>
        </article>
      </div>
    </section>

    <section aria-labelledby="isolation">
      <div class="grid">
        <article class="card third">
          <h3 id="isolation">Company data isolation</h3>
          <p>Every request resolves a <span class="k">TenantContext</span> (<code>orgId</code>, <code>userId</code>, <code>role</code>, <code>tier</code>) from the verified token and current membership. Business queries run with <code>app.tenant_id</code> set for the transaction.</p>
          <ul>
            <li>RLS policy: <code>org_id = current_setting('app.tenant_id', true)</code></li>
            <li>Membership/role re-checked per request</li>
            <li>No tool accepts <code>org_id</code>/<code>user_id</code> for tenant selection</li>
          </ul>
        </article>
        <article class="card third">
          <h3>OAuth authentication</h3>
          <p>Authentication uses the existing Better Auth MCP OAuth flow. The Worker exposes OAuth discovery metadata, sign-in/consent routes, and protects <code>/mcp</code> with Bearer token verification.</p>
          <ul>
            <li>OAuth discovery endpoints under <code>/.well-known/</code> and <code>/api/auth/</code></li>
            <li>Unauthenticated MCP requests receive 401 + WWW-Authenticate challenge</li>
            <li>Scopes include <code>openid profile offline_access mcp:read</code></li>
          </ul>
        </article>
        <article class="card third">
          <h3>Company settings &amp; members</h3>
          <p>Company settings are stored in Postgres, cached in Workers KV under <code>org:&lt;orgId&gt;:settings</code>, and invalidated on update. Member management uses the existing organization/membership data.</p>
          <ul>
            <li><code>get_company_settings</code> reads cached/DB settings</li>
            <li><code>update_company_settings</code> is admin only</li>
            <li><code>invite_member</code> and <code>remove_member</code> are admin only</li>
          </ul>
        </article>
      </div>
    </section>

    <section aria-labelledby="tools">
      <div class="card">
        <h2 id="tools">Registered MCP tools</h2>
        <p>These are the actual MCP tools registered by the Step 13 server. The server also declares the Skills over MCP extension (skills/list, skills/get, skill files via resources/read). UI-capable tools link to MCP Apps widgets; all authenticated tool calls and skill reads execute in the verified company context.</p>
        <div class="table-wrap" role="region" aria-label="MCP tools table" tabindex="0">
          <table>
            <thead>
              <tr><th>Tool</th><th>Category</th><th>Description</th></tr>
            </thead>
            <tbody>
              ${toolRows}
            </tbody>
          </table>
        </div>
      </div>
    </section>

    <section aria-labelledby="security">
      <div class="grid">
        <article class="card half">
          <h2 id="security">Access control</h2>
          <p>Admin-only operations are enforced by the server. Company settings updates, member invites, and member removals require an admin/owner role in the current company membership.</p>
          <ul>
            <li><span class="k">Admin only:</span> <code>update_company_settings</code>, <code>add_policy_document</code>, <code>invite_member</code>, <code>remove_member</code></li>
            <li><span class="k">Authenticated company tools:</span> <code>list_my_companies</code>, <code>get_company_settings</code></li>
            <li><span class="k">Authenticated business tools:</span> schema/questions/comparison/orders/summary/create order</li>
            <li><span class="k">Semantic search:</span> <code>search_sales_policy</code>, <code>find_products</code> (read), <code>add_policy_document</code> (admin)</li>
          </ul>
        </article>
        <article class="card half">
          <h2>Existing endpoints</h2>
          <p>The homepage is additive. Existing routes and behavior remain in place.</p>
          <ul>
            <li><code>/</code> — public homepage</li>
            <li><code>/mcp</code> — MCP Streamable HTTP endpoint (POST, OAuth protected)</li>
            <li><code>/sign-in</code>, <code>/consent</code> — existing auth flow pages</li>
            <li><code>/api/auth/*</code> and <code>/.well-known/*</code> — Better Auth/OAuth discovery and auth endpoints</li>
          </ul>
        </article>
      </div>
    </section>
  </main>

  <footer>
    <div class="wrap">
      <div>Learn MCP Step 13 · Durable Jobs with Cloudflare Workflows · Stockroom sales and policy data on Neon with pgvector, RLS, Postgres-backed auth, KV settings cache, Workers AI embeddings, MCP Apps widgets, shared and per-company skills, per-user Durable Objects, and Cloudflare Workers deployment.</div>
    </div>
  </footer>

  <script>
    (function () {
      var btn = document.getElementById('copy-btn');
      var endpoint = document.getElementById('mcp-endpoint');
      var status = document.getElementById('copy-status');
      if (!btn || !endpoint) return;
      btn.addEventListener('click', async function () {
        var text = endpoint.textContent || '';
        try {
          await navigator.clipboard.writeText(text);
          status.textContent = 'Copied';
          btn.textContent = 'Copied!';
          setTimeout(function(){ status.textContent = ''; btn.textContent = 'Copy MCP endpoint'; }, 1800);
        } catch (e) {
          var r = document.createRange(); r.selectNodeContents(endpoint);
          var sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r);
          status.textContent = 'Select and copy the endpoint';
        }
      });
    })();
  </script>
</body>
</html>`;
}

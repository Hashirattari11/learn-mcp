import { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { parseToolResult, useMcpApp } from "./mcp-app";

type Product = { product_id: string; sku: string; name: string; category?: string; active?: boolean; unit_cost_cents?: number; reorder_point?: number; on_hand?: number };
type Payload = { result?: Product[]; products?: Product[] };

export function ProductsTable() {
  const { app, error } = useMcpApp("ProductsTable");
  const [rows, setRows] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("all");
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!app) return;
    app.ontoolresult = (result) => {
      const payload = parseToolResult<Payload>(result);
      const list = (payload?.result ?? payload?.products ?? []) as Product[];
      setRows(Array.isArray(list) ? list : []);
      setLoading(false);
    };
  }, [app]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows.filter((r) => {
      if (status === "active" && r.active === false) return false;
      if (status === "archived" && r.active !== false) return false;
      if (!needle) return true;
      return String(r.name || "").toLowerCase().includes(needle) || String(r.sku || "").toLowerCase().includes(needle) || String(r.category || "").toLowerCase().includes(needle);
    });
  }, [rows, q, status]);

  async function refresh() {
    if (!app) return;
    setLoading(true); setErr(null);
    try {
      const res = await app.callServerTool({ name: "list_products", arguments: { limit: 100 } });
      const payload = parseToolResult<Payload>(res);
      setRows((payload?.result ?? []) as Product[]);
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    finally { setLoading(false); }
  }

  if (error) return <div className="error">Widget error: {error}</div>;
  return <div className="card">
    <div className="header"><div><h1>Products</h1><p>Inventory catalog for the current workspace.</p></div><span className="badge">{filtered.length} shown</span></div>
    <div className="toolbar">
      <input placeholder="Search name, SKU, category" value={q} onChange={(e) => setQ(e.target.value)} style={{maxWidth:280}} />
      <select value={status} onChange={(e) => setStatus(e.target.value)}><option value="all">All statuses</option><option value="active">Active</option><option value="archived">Archived</option></select>
      <button onClick={refresh} disabled={loading}>Refresh</button>
    </div>
    {err && <div className="error" style={{padding:"0 16px"}}>{err}</div>}
    {loading ? <div className="loading">Loading products...</div> : filtered.length === 0 ? <div className="empty">No products found for this filter.</div> :
      <div className="wrap"><table><thead><tr><th>SKU</th><th>Name</th><th>Category</th><th>Status</th><th className="num">Reorder point</th></tr></thead>
        <tbody>{filtered.map((p) => <tr key={p.product_id}><td>{p.sku}</td><td>{p.name}</td><td>{p.category || "-"}</td><td>{p.active === false ? "Archived" : "Active"}</td><td className="num">{p.reorder_point ?? "-"}</td></tr>)}</tbody>
      </table></div>}
  </div>;
}

createRoot(document.getElementById("root")!).render(<ProductsTable />);

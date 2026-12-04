import { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { parseToolResult, useMcpApp } from "./mcp-app";

type Stock = { product_id: string; sku?: string; name?: string; on_hand?: number; reorder_point?: number; location?: string };
type Payload = { result?: Stock[] };

export function StockLevels() {
  const { app, error } = useMcpApp("StockLevels");
  const [rows, setRows] = useState<Stock[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [onlyLow, setOnlyLow] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!app) return;
    app.ontoolresult = (result) => {
      const payload = parseToolResult<Payload>(result);
      setRows(Array.isArray(payload?.result) ? payload!.result! : []);
      setLoading(false);
    };
  }, [app]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows.filter((r) => {
      const low = Number(r.on_hand ?? 0) <= Number(r.reorder_point ?? 0);
      if (onlyLow && !low) return false;
      if (!needle) return true;
      return String(r.name || "").toLowerCase().includes(needle) || String(r.sku || "").toLowerCase().includes(needle);
    }).map((r) => ({ ...r, low: Number(r.on_hand ?? 0) <= Number(r.reorder_point ?? 0) }));
  }, [rows, q, onlyLow]);

  async function refresh() {
    if (!app) return;
    setLoading(true); setErr(null);
    try {
      const res = await app.callServerTool({ name: "list_stock_levels", arguments: { limit: 100 } });
      const payload = parseToolResult<Payload>(res);
      setRows(Array.isArray(payload?.result) ? payload!.result! : []);
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    finally { setLoading(false); }
  }

  if (error) return <div className="error">Widget error: {error}</div>;
  return <div className="card">
    <div className="header"><div><h1>Stock levels</h1><p>Current on-hand inventory and reorder points.</p></div><span className="badge">{filtered.length} shown</span></div>
    <div className="toolbar">
      <input placeholder="Search product or SKU" value={q} onChange={(e) => setQ(e.target.value)} style={{maxWidth:280}} />
      <label style={{display:"flex",gap:8,alignItems:"center",fontSize:13,color:"var(--muted)"}}><input type="checkbox" checked={onlyLow} onChange={(e)=>setOnlyLow(e.target.checked)} /> Low stock only</label>
      <button onClick={refresh} disabled={loading}>Refresh</button>
    </div>
    {err && <div className="error" style={{padding:"0 16px"}}>{err}</div>}
    {loading ? <div className="loading">Loading stock levels...</div> : filtered.length === 0 ? <div className="empty">No stock records match this filter.</div> :
      <div className="wrap"><table><thead><tr><th>Product</th><th>SKU</th><th className="num">On hand</th><th className="num">Reorder point</th><th>Status</th></tr></thead>
        <tbody>{filtered.map((r) => <tr key={r.product_id + String(r.location || "")}><td>{r.name || r.product_id}</td><td>{r.sku || "-"}</td><td className="num">{r.on_hand ?? 0}</td><td className="num">{r.reorder_point ?? 0}</td><td style={{color: r.low ? "var(--danger)" : "var(--ok)", fontWeight:600}}>{r.low ? "Low stock" : "Healthy"}</td></tr>)}</tbody>
      </table></div>}
  </div>;
}

createRoot(document.getElementById("root")!).render(<StockLevels />);

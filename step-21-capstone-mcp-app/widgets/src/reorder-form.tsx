import { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { parseToolResult, useMcpApp } from "./mcp-app";

type Low = { product_id: string; sku?: string; name?: string; on_hand?: number; reorder_point?: number; suggested_order_qty?: number; supplier_id?: string };
type Supplier = { supplier_id: string; name: string; supplier_code?: string };
type Payload = { result?: any };

export function ReorderForm() {
  const { app, error } = useMcpApp("ReorderForm");
  const [low, setLow] = useState<Low[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [loading, setLoading] = useState(true);
  const [supplierId, setSupplierId] = useState("");
  const [productId, setProductId] = useState("");
  const [qty, setQty] = useState(1);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!app) return;
    app.ontoolresult = async (result) => {
      const payload = parseToolResult<Payload>(result);
      const r = payload?.result;
      if (Array.isArray(r)) setLow(r as Low[]);
      else if (r?.lowStock) setLow(r.lowStock as Low[]);
      setLoading(false);
      // also load suppliers
      try {
        const s = await app.callServerTool({ name: "list_suppliers", arguments: { limit: 100 } });
        const sp = parseToolResult<Payload>(s);
        if (Array.isArray(sp?.result)) setSuppliers(sp!.result as Supplier[]);
      } catch {}
    };
  }, [app]);

  const selected = useMemo(() => low.find((p) => p.product_id === productId), [low, productId]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null); setErr(null);
    if (!supplierId) return setErr("Select a supplier.");
    if (!productId) return setErr("Select a product to reorder.");
    if (!Number.isInteger(qty) || qty < 1) return setErr("Quantity must be a positive whole number.");
    if (!app) return;
    setSubmitting(true);
    try {
      const poNumber = "PO-" + Date.now().toString(36).toUpperCase();
      const res = await app.callServerTool({ name: "create_purchase_order", arguments: { supplierId, poNumber, items: [{ productId, quantity: qty }] } });
      const payload = parseToolResult<Payload>(res);
      const po = payload?.result as any;
      setMsg(`Purchase order ${po?.po_number || poNumber} created (status: ${po?.status || "draft"}).`);
    } catch (e2) { setErr(e2 instanceof Error ? e2.message : String(e2)); }
    finally { setSubmitting(false); }
  }

  if (error) return <div className="error">Widget error: {error}</div>;
  return <div className="card">
    <div className="header"><div><h1>Reorder products</h1><p>Create a draft purchase order from low-stock items. Review before submitting.</p></div><span className="badge">{low.length} low-stock</span></div>
    {loading ? <div className="loading">Loading reorder data...</div> :
      <div style={{padding:16, display:"grid", gap:16}}>
        {low.length === 0 ? <div className="empty">No low-stock products right now.</div> :
          <div className="wrap" style={{maxHeight:220}}><table><thead><tr><th>Product</th><th className="num">On hand</th><th className="num">Reorder point</th><th className="num">Suggested</th><th></th></tr></thead>
            <tbody>{low.map(p => <tr key={p.product_id}><td>{p.name || p.product_id}<div className="muted" style={{fontSize:12}}>{p.sku || ""}</div></td><td className="num">{p.on_hand ?? 0}</td><td className="num">{p.reorder_point ?? 0}</td><td className="num">{p.suggested_order_qty ?? ""}</td><td><button className="btn" onClick={() => { setProductId(p.product_id); setQty(Number(p.suggested_order_qty || 1)); if (p.supplier_id) setSupplierId(p.supplier_id); }}>Use</button></td></tr>)}</tbody>
          </table></div>}
        <form onSubmit={submit}>
          <label><span>Supplier</span><select value={supplierId} onChange={(e)=>setSupplierId(e.target.value)} required><option value="">Select supplier</option>{suppliers.map(s => <option key={s.supplier_id} value={s.supplier_id}>{s.name} ({s.supplier_code || s.supplier_id.slice(0,8)})</option>)}</select></label>
          <label><span>Product</span><select value={productId} onChange={(e)=>setProductId(e.target.value)} required><option value="">Select product</option>{low.map(p => <option key={p.product_id} value={p.product_id}>{p.name || p.sku || p.product_id}</option>)}</select></label>
          <label><span>Quantity</span><input type="number" min={1} value={qty} onChange={(e)=>setQty(Number(e.target.value))} required /></label>
          {selected && <div className="muted" style={{fontSize:13}}>Selected: {selected.name} (on hand {selected.on_hand ?? 0}, reorder point {selected.reorder_point ?? 0})</div>}
          {err && <div className="error">{err}</div>}
          {msg && <div className="success" style={{border:"1px solid rgba(22,163,74,.25)", borderRadius:8}}>{msg}</div>}
          <div className="actions"><button className="btn primary" type="submit" disabled={submitting}>{submitting ? "Creating..." : "Create draft purchase order"}</button></div>
        </form>
      </div>}
  </div>;
}

createRoot(document.getElementById("root")!).render(<ReorderForm />);

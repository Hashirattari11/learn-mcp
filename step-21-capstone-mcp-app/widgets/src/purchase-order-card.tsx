import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { parseToolResult, useMcpApp } from "./mcp-app";

type Item = { name?: string; sku?: string; quantity?: number; unit_cost_cents?: number; line_total_cents?: number };
type PO = { po_id: string; po_number: string; status: string; supplier_name?: string; supplier_id?: string; notes?: string; expected_at?: string; total_cents?: number; items?: Item[] };
type Payload = { result?: any };

function nextStatuses(status: string): string[] {
  const map: Record<string, string[]> = { draft: ["submitted", "cancelled"], submitted: ["approved", "cancelled"], approved: ["ordered", "cancelled"], ordered: ["received", "cancelled"], received: [], cancelled: [] };
  return map[status] || [];
}
function money(cents: number | undefined) { return typeof cents === "number" ? (cents / 100).toFixed(2) : "-"; }

export function PurchaseOrderCard() {
  const { app, error } = useMcpApp("PurchaseOrderCard");
  const [po, setPo] = useState<PO | null>(null);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!app) return;
    app.ontoolresult = (result) => {
      const payload = parseToolResult<Payload>(result);
      const r = payload?.result;
      if (r && typeof r === "object" && r.po_id) setPo(r as PO);
      setLoading(false);
    };
  }, [app]);

  async function updateStatus(status: string) {
    if (!app || !po) return;
    const label = status === "cancelled" ? "Cancel this purchase order? This cannot be undone." : `Update status to "${status}"?`;
    if (!window.confirm(label)) return;
    setBusy(true); setErr(null); setMsg(null);
    try {
      const res = await app.callServerTool({ name: "update_purchase_order", arguments: { poId: po.po_id, status } });
      const payload = parseToolResult<Payload>(res);
      const r = payload?.result as any;
      if (r?.status === "input_required" && r?.confirmationToken && status === "cancelled") {
        // second step: confirmed by user already, send token
        const res2 = await app.callServerTool({ name: "update_purchase_order", arguments: { poId: po.po_id, status: "cancelled", confirmationToken: r.confirmationToken } });
        const p2 = parseToolResult<Payload>(res2);
        if (p2?.result?.po_id) { setPo(p2.result as PO); setMsg("Purchase order cancelled."); }
        else { setErr((p2?.result as any)?.message || "Cancellation could not be completed."); }
      } else if (r?.po_id) {
        setPo(r as PO); setMsg(`Status updated to ${r.status}.`);
      } else if (r?.code) {
        setErr(r.message || `Update failed (${r.code}).`);
      } else {
        // refresh
        const fresh = await app.callServerTool({ name: "get_purchase_order", arguments: { poId: po.po_id } });
        const fp = parseToolResult<Payload>(fresh);
        if (fp?.result?.po_id) setPo(fp.result as PO);
        setMsg("Purchase order updated.");
      }
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }

  if (error) return <div className="error">Widget error: {error}</div>;
  if (loading) return <div className="loading">Loading purchase order...</div>;
  if (!po) return <div className="empty">No purchase order data available.</div>;
  const actions = nextStatuses(po.status);
  return <div className="card">
    <div className="header"><div><h1>Purchase order {po.po_number}</h1><p>Supplier: {po.supplier_name || po.supplier_id || "-"} · Status: <strong>{po.status}</strong></p></div><span className="badge">Total {money(po.total_cents)}</span></div>
    <div style={{padding:16, display:"grid", gap:14}}>
      {po.notes && <div><div className="muted" style={{fontSize:12, marginBottom:4}}>Notes</div><div style={{fontSize:14}}>{po.notes}</div></div>}
      <div className="wrap"><table><thead><tr><th>Product</th><th>SKU</th><th className="num">Qty</th><th className="num">Unit cost</th><th className="num">Line total</th></tr></thead>
        <tbody>{(po.items || []).length === 0 ? <tr><td colSpan={5} className="muted">No line items.</td></tr> : (po.items || []).map((i, idx) => <tr key={idx}><td>{i.name || "-"}</td><td>{i.sku || "-"}</td><td className="num">{i.quantity ?? "-"}</td><td className="num">{money(i.unit_cost_cents)}</td><td className="num">{money(i.line_total_cents ?? ((i.quantity||0)*(i.unit_cost_cents||0)))}</td></tr>)}</tbody>
      </table></div>
      <div className="muted" style={{fontSize:12}}>Totals are server-calculated from stored line items.</div>
      {err && <div className="error">{err}</div>}
      {msg && <div className="success" style={{border:"1px solid rgba(22,163,74,.25)", borderRadius:8}}>{msg}</div>}
      <div className="actions">
        {actions.length === 0 ? <span className="muted" style={{fontSize:13}}>No further status transitions available.</span> : actions.map(s => <button key={s} className={"btn " + (s === "cancelled" ? "" : "primary")} disabled={busy} onClick={() => updateStatus(s)}>{busy ? "Working..." : (s === "cancelled" ? "Cancel order" : `Mark ${s}`)}</button>)}
      </div>
    </div>
  </div>;
}

createRoot(document.getElementById("root")!).render(<PurchaseOrderCard />);

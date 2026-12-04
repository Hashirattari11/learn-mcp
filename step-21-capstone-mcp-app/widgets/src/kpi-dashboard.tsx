import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { parseToolResult, useMcpApp } from "./mcp-app";

type KPI = { label: string; value: number | string; note?: string; tone?: "ok" | "warn" | "neutral" };
type Payload = { result?: { title?: string; kpis?: KPI[]; lowStock?: any[]; recentMovements?: any[]; purchaseOrders?: any[]; note?: string } };

function toneColor(t?: string) { if (t === "warn") return "var(--danger)"; if (t === "ok") return "var(--ok)"; return "var(--text)"; }

export function KpiDashboard() {
  const { app, error } = useMcpApp("KpiDashboard");
  const [data, setData] = useState<Payload["result"] | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!app) return;
    app.ontoolresult = (result) => {
      const payload = parseToolResult<Payload>(result);
      setData(payload?.result ?? null);
      setLoading(false);
    };
  }, [app]);

  async function refresh() {
    if (!app) return;
    setLoading(true); setErr(null);
    try {
      const res = await app.callServerTool({ name: "inventory_dashboard", arguments: {} });
      const payload = parseToolResult<Payload>(res);
      setData(payload?.result ?? null);
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    finally { setLoading(false); }
  }

  if (error) return <div className="error">Widget error: {error}</div>;
  if (loading) return <div className="loading">Loading inventory overview...</div>;
  if (!data) return <div className="empty">No dashboard data available.</div>;
  const kpis = data.kpis || [];
  return <div className="card">
    <div className="header"><div><h1>{data.title || "Inventory overview"}</h1><p>Live inventory summary for the signed-in workspace.</p></div><button className="btn" onClick={refresh}>Refresh</button></div>
    {err && <div className="error" style={{padding:"0 16px"}}>{err}</div>}
    {data.note && <div className="muted" style={{padding:"12px 16px", borderBottom:"1px solid var(--line)", fontSize:13}}>{data.note}</div>}
    <div style={{display:"grid", gridTemplateColumns:"repeat(auto-fit,minmax(160px,1fr))", gap:12, padding:16}}>
      {kpis.length === 0 ? <div className="empty">No KPI data available.</div> : kpis.map((k, i) => (
        <div key={i} style={{border:"1px solid var(--line)", borderRadius:10, padding:14, background:"var(--card)"}}>
          <div className="muted" style={{fontSize:12, marginBottom:8}}>{k.label}</div>
          <div style={{fontSize:28, fontWeight:700, color:toneColor(k.tone)}}>{k.value}</div>
          {k.note && <div className="muted" style={{fontSize:12, marginTop:8}}>{k.note}</div>}
        </div>
      ))}
    </div>
    <div style={{display:"grid", gridTemplateColumns:"repeat(auto-fit,minmax(280px,1fr))", gap:16, padding:"0 16px 16px"}}>
      <div>
        <div style={{fontWeight:600, marginBottom:8, fontSize:14}}>Low stock</div>
        {(data.lowStock || []).length === 0 ? <div className="muted" style={{fontSize:13}}>No low-stock items.</div> :
          <table><thead><tr><th>Product</th><th className="num">On hand</th><th className="num">Reorder point</th></tr></thead><tbody>{(data.lowStock || []).slice(0,5).map((p:any,i:number)=><tr key={i}><td>{p.name||p.sku||p.product_id}</td><td className="num">{p.on_hand ?? "-"}</td><td className="num">{p.reorder_point ?? "-"}</td></tr>)}</tbody></table>}
      </div>
      <div>
        <div style={{fontWeight:600, marginBottom:8, fontSize:14}}>Recent movements</div>
        {(data.recentMovements || []).length === 0 ? <div className="muted" style={{fontSize:13}}>No recent movements.</div> :
          <table><thead><tr><th>Product</th><th>Type</th><th className="num">Qty</th></tr></thead><tbody>{(data.recentMovements || []).slice(0,5).map((m:any,i:number)=><tr key={i}><td>{m.name||m.product_id}</td><td>{String(m.movement_type||"").replace("_"," ")}</td><td className="num">{m.quantity ?? "-"}</td></tr>)}</tbody></table>}
      </div>
    </div>
  </div>;
}

createRoot(document.getElementById("root")!).render(<KpiDashboard />);

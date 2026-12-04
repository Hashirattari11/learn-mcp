import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { parseToolResult, useMcpApp } from "./mcp-app";

type Kpi = { label: string; value: string | number; delta?: string; tone?: "neutral" | "good" | "warn" };
type Payload = { title?: string; subtitle?: string; kpis?: Kpi[]; period?: string; items?: Kpi[] };

function asKpis(p: Payload | null): { title: string; subtitle?: string; kpis: Kpi[] } {
  const kpis = Array.isArray(p?.kpis) ? p!.kpis : Array.isArray(p?.items) ? p!.items : [];
  return { title: p?.title || "Dashboard KPIs", subtitle: p?.subtitle || p?.period, kpis };
}

function toneColor(t?: string) {
  if (t === "good") return "var(--ok)";
  if (t === "warn") return "var(--danger)";
  return "var(--muted)";
}

function KpiCard() {
  const { app, error } = useMcpApp("KpiCard");
  const [payload, setPayload] = useState<Payload | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!app) return;
    app.ontoolresult = (result) => { setPayload(parseToolResult<Payload>(result)); setLoading(false); };
  }, [app]);

  if (error) return <div className="error">Widget error: {error}</div>;
  if (loading) return <div className="loading">Loading KPIs?</div>;
  const { title, subtitle, kpis } = asKpis(payload);
  return (
    <div className="card">
      <div className="header"><div><h1>{title}</h1>{subtitle ? <p>{subtitle}</p> : null}</div><div className="badge">{kpis.length} KPIs</div></div>
      {kpis.length === 0 ? <div className="empty">No KPI data available.</div> : (
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(160px,1fr))",gap:12,padding:16}}>
          {kpis.map((k, i) => (
            <div key={i} style={{border:"1px solid var(--line)",borderRadius:10,padding:14,background:"var(--card)"}}>
              <div style={{fontSize:12,color:"var(--muted)",marginBottom:6}}>{k.label}</div>
              <div style={{fontSize:24,fontWeight:700,fontVariantNumeric:"tabular-nums"}}>{String(k.value)}</div>
              {k.delta ? <div style={{fontSize:12,marginTop:6,color:toneColor(k.tone)}}>{k.delta}</div> : null}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<KpiCard />);

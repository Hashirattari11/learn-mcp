import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { parseToolResult, useMcpApp } from "./mcp-app";

type PlanPayload = {
  title?: string; subtitle?: string; label?: string; plan?: string; status?: string;
  monthlyUsage?: number; monthlyAllowance?: number; remaining?: number; billingPeriod?: string; resetAt?: string;
  upgradeEligible?: boolean; upgradeUrl?: string | null; features?: string[]; priceUsd?: number;
  result?: any;
};

function PlanUsage() {
  const { app, error } = useMcpApp("PlanUsage");
  const [payload, setPayload] = useState<PlanPayload | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => { if (!app) return; app.ontoolresult = (r) => { setPayload(parseToolResult<PlanPayload>(r)); setLoading(false); }; }, [app]);
  if (error) return <div className="error">Widget error: {error}</div>;
  if (loading) return <div className="loading">Loading plan...</div>;
  const p = payload?.result && typeof payload.result === "object" ? { ...payload, ...payload.result } : payload;
  const used = Number(p?.monthlyUsage ?? p?.used ?? 0);
  const limit = Number(p?.monthlyAllowance ?? p?.limit ?? 0);
  const remaining = Number(p?.remaining ?? Math.max(0, limit - used));
  const pct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  const plan = p?.label ?? p?.plan ?? "Free";
  const status = p?.status ?? "inactive";
  const period = p?.billingPeriod ?? p?.periodKey ?? "";
  const resetAt = p?.resetAt ?? "";
  const upgradeUrl = (p?.upgradeUrl as string | null | undefined) ?? null;
  const features = Array.isArray(p?.features) ? p!.features : [];

  return (
    <div className="card">
      <div className="header">
        <div>
          <h1>{p?.title ?? "Plan and usage"}</h1>
          <p>{p?.subtitle ?? `${plan} plan ? ${status}`}</p>
        </div>
        <div className="badge">{plan}</div>
      </div>
      <div style={{padding:16,display:"grid",gap:14}}>
        <div style={{display:"grid",gridTemplateColumns:"repeat(3,minmax(0,1fr))",gap:10}}>
          <div style={{border:"1px solid var(--line)",borderRadius:10,padding:12}}><div className="muted" style={{fontSize:12}}>Used</div><div style={{fontSize:22,fontWeight:700}}>{used}</div></div>
          <div style={{border:"1px solid var(--line)",borderRadius:10,padding:12}}><div className="muted" style={{fontSize:12}}>Allowance</div><div style={{fontSize:22,fontWeight:700}}>{limit}</div></div>
          <div style={{border:"1px solid var(--line)",borderRadius:10,padding:12}}><div className="muted" style={{fontSize:12}}>Remaining</div><div style={{fontSize:22,fontWeight:700}}>{remaining}</div></div>
        </div>
        <div>
          <div style={{display:"flex",justifyContent:"space-between",fontSize:12,color:"var(--muted)",marginBottom:6}}><span>Monthly usage ({period})</span><span>{pct}%</span></div>
          <div style={{height:10,background:"var(--card)",border:"1px solid var(--line)",borderRadius:999,overflow:"hidden"}}>
            <div style={{width:`${pct}%`,height:"100%",background:pct>=90?"#dc2626":"var(--accent)"}} />
          </div>
          {resetAt ? <div className="muted" style={{fontSize:12,marginTop:6}}>Resets: {resetAt}</div> : null}
        </div>
        <div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}>
          <span className="badge">Status: {status}</span>
          {upgradeUrl ? <a className="btn primary" href={upgradeUrl} target="_blank" rel="noreferrer">Upgrade plan</a> : <span className="muted" style={{fontSize:13}}>No upgrade link available.</span>}
        </div>
        {features.length ? <div><div style={{fontWeight:600,marginBottom:6}}>Includes</div><ul style={{margin:0,paddingLeft:18}}>{features.map((f: string, i: number)=><li key={i} className="muted" style={{fontSize:13}}>{f}</li>)}</ul></div> : null}
        <div className="muted" style={{fontSize:12}}>Payment happens on Stripe's hosted Checkout page. Plan changes only after verified Stripe webhook confirmation.</div>
      </div>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<PlanUsage />);

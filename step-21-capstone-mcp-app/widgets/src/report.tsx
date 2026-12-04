import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { parseToolResult, useMcpApp } from "./mcp-app";

type Section = { heading: string; body?: string; items?: string[] };
type Payload = { title?: string; subtitle?: string; summary?: string; sections?: Section[]; status?: string; report?: Payload };

function normalize(p: Payload | null): Payload {
  const src = p?.report && typeof p.report === "object" ? p.report : p;
  return {
    title: src?.title || "Report",
    subtitle: src?.subtitle || src?.status,
    summary: src?.summary,
    sections: Array.isArray(src?.sections) ? src!.sections : [],
  };
}

function Report() {
  const { app, error } = useMcpApp("Report");
  const [payload, setPayload] = useState<Payload | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => { if (!app) return; app.ontoolresult = (r) => { setPayload(parseToolResult<Payload>(r)); setLoading(false); }; }, [app]);
  if (error) return <div className="error">Widget error: {error}</div>;
  if (loading) return <div className="loading">Loading report?</div>;
  const r = normalize(payload);
  return (
    <div className="card">
      <div className="header"><div><h1>{r.title}</h1>{r.subtitle ? <p>{r.subtitle}</p> : null}</div><div className="badge">Report</div></div>
      <div style={{padding:16,display:"grid",gap:14}}>
        {r.summary ? <div style={{fontSize:14,lineHeight:1.5}}>{r.summary}</div> : null}
        {r.sections?.length ? r.sections.map((s, i) => (
          <div key={i} style={{borderTop:"1px solid var(--line)",paddingTop:12}}>
            <div style={{fontWeight:600,marginBottom:6}}>{s.heading}</div>
            {s.body ? <div style={{fontSize:13,color:"var(--muted)",lineHeight:1.5}}>{s.body}</div> : null}
            {Array.isArray(s.items) && s.items.length ? <ul style={{margin:"8px 0 0",paddingLeft:18,fontSize:13,color:"var(--muted)"}}>{s.items.map((it,j)=><li key={j}>{it}</li>)}</ul> : null}
          </div>
        )) : (!r.summary ? <div className="empty">No report content available.</div> : null)}
      </div>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Report />);

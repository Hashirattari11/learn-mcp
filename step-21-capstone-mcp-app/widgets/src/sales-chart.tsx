import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { parseToolResult, useMcpApp } from "./mcp-app";

type Row = { label?: string; revenue?: number | string };
type Payload = { result?: Row[]; groupBy?: string; rows?: Row[] };

function toRows(payload: Payload | null): { rows: Row[]; groupBy?: string } {
  const rows = Array.isArray(payload?.result)
    ? payload.result
    : Array.isArray(payload?.rows)
      ? payload.rows
      : [];
  return { rows, groupBy: typeof payload?.groupBy === "string" ? payload.groupBy : undefined };
}

function num(v: unknown): number {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
}

function SalesChart() {
  const { app, error } = useMcpApp("SalesChart");
  const [rows, setRows] = useState<Row[]>([]);
  const [groupBy, setGroupBy] = useState<string | undefined>();
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!app) return;
    app.ontoolresult = (result) => {
      const parsed = parseToolResult<Payload>(result);
      const next = toRows(parsed);
      setRows(next.rows);
      setGroupBy(next.groupBy);
      setLoading(false);
    };
  }, [app]);

  if (error) return <div className="error">Widget error: {error}</div>;
  if (loading) return <div className="loading">Loading sales summary…</div>;

  const max = Math.max(1, ...rows.map((r) => num(r.revenue)));
  const total = rows.reduce((s, r) => s + num(r.revenue), 0);

  return (
    <div className="card">
      <div className="header">
        <div>
          <h1>Sales summary</h1>
          <p>{groupBy ? `Grouped by ${groupBy}. ` : ""}Company-scoped totals from the signed-in tenant.</p>
        </div>
        <div className="badge">Total {total.toFixed(2)}</div>
      </div>
      {rows.length === 0 ? (
        <div className="empty">No sales data available for this grouping.</div>
      ) : (
        <div className="chart">
          <div className="bars">
            {rows.map((r, i) => {
              const v = num(r.revenue);
              const pct = Math.max(2, (v / max) * 100);
              return (
                <div className="bar-row" key={`${r.label ?? "row"}-${i}`}>
                  <div className="bar-label" title={String(r.label ?? "")}>{String(r.label ?? "")}</div>
                  <div className="bar-track">
                    <div className="bar-fill" style={{ width: `${pct}%` }}>
                      {pct > 18 ? v.toFixed(0) : ""}
                    </div>
                  </div>
                  <div className="bar-value">{v.toFixed(2)}</div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<SalesChart />);

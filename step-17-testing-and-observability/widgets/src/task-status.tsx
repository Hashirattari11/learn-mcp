import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { parseToolResult, useMcpApp } from "./mcp-app";

type TaskLike = {
  taskId?: string;
  status?: string;
  statusMessage?: string;
  progress?: { current?: number; total?: number; message?: string };
  inputRequests?: Record<string, any>;
  result?: any;
  error?: any;
  updatedAt?: string;
};

type Payload = {
  result?: any;
  task?: TaskLike;
  taskId?: string;
  status?: string;
  currentStep?: string;
  summary?: any;
  report?: any;
  year?: number;
  refusalReason?: string | null;
  error?: string | null;
};

function pickTask(p: Payload | null): TaskLike & { year?: number; report?: any; summary?: any } {
  const r = p?.result ?? p ?? {};
  const t = r.task ?? r;
  return {
    taskId: t.taskId ?? r.taskId ?? r.runId,
    status: t.status ?? r.status ?? r.instanceStatus,
    statusMessage: t.statusMessage ?? t.progress?.message ?? r.currentStep ?? r.refusalReason ?? r.error ?? undefined,
    progress: t.progress,
    inputRequests: t.inputRequests,
    result: t.result ?? r.report ?? r.result,
    error: t.error ?? (r.error ? { message: r.error } : undefined),
    updatedAt: t.updatedAt ?? r.updatedAt,
    year: r.year,
    report: r.report ?? t.result?.report,
    summary: r.summary ?? t.result?.summary,
  };
}

function badgeColor(status?: string) {
  if (status === "completed") return "rgba(22,163,74,.12)";
  if (status === "failed" || status === "cancelled") return "rgba(220,38,38,.12)";
  if (status === "input_required") return "rgba(245,158,11,.18)";
  return "rgba(37,99,235,.12)";
}

function TaskStatus() {
  const { app, error } = useMcpApp("TaskStatus");
  const [payload, setPayload] = useState<Payload | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!app) return;
    app.ontoolresult = (result) => {
      setPayload(parseToolResult<Payload>(result));
      setLoading(false);
    };
  }, [app]);

  if (error) return <div className="error">Widget error: {error}</div>;
  if (loading) return <div className="loading">Loading task status…</div>;

  const task = pickTask(payload);
  const status = task.status ?? "unknown";
  const inputReq = task.inputRequests ? Object.values(task.inputRequests)[0] as any : null;
  const summary = task.summary ?? task.report?.totals ?? task.result?.summary;
  return (
    <div className="card">
      <div className="header">
        <div>
          <h1>Task status</h1>
          <p>{task.taskId ? `Task ${task.taskId}` : "Sales report task"}{task.year ? ` · ${task.year}` : ""}</p>
        </div>
        <div className="badge" style={{ background: badgeColor(status) }}>{status}</div>
      </div>
      <div style={{ padding: 16, display: "grid", gap: 10 }}>
        <div><strong>Current step:</strong> <span className="muted">{task.statusMessage ?? "—"}</span></div>
        {task.progress && (
          <div><strong>Progress:</strong> <span className="muted">{task.progress.current ?? 0}{task.progress.total ? ` / ${task.progress.total}` : ""} {task.progress.message ?? ""}</span></div>
        )}
        {status === "input_required" && (
          <div style={{ padding: 12, border: "1px solid var(--line)", borderRadius: 8, background: "rgba(245,158,11,.08)" }}>
            <strong>Waiting for confirmation</strong>
            <div className="muted" style={{ marginTop: 6 }}>{inputReq?.message ?? "The workflow needs your input before continuing."}</div>
            <div className="muted" style={{ marginTop: 6, fontSize: 12 }}>Use tasks/update (or the client prompt) to answer.</div>
          </div>
        )}
        {status === "completed" && (
          <div style={{ padding: 12, border: "1px solid var(--line)", borderRadius: 8, background: "rgba(22,163,74,.06)" }}>
            <strong>Report ready</strong>
            {summary && <div className="muted" style={{ marginTop: 6 }}>Revenue {summary.totalRevenue ?? summary.revenue ?? "—"} · Orders {summary.orderCount ?? "—"} · Lines {summary.orderLineCount ?? "—"}</div>}
          </div>
        )}
        {(status === "failed" || status === "cancelled") && (
          <div className="error">{task.error?.message ?? task.statusMessage ?? `Task ${status}.`}</div>
        )}
        {task.updatedAt && <div className="muted" style={{ fontSize: 12 }}>Updated {task.updatedAt}</div>}
      </div>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<TaskStatus />);

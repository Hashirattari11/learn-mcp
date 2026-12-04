import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { parseToolResult, useMcpApp } from "./mcp-app";

type Order = { order_id?: string; order_date?: string; customer?: string; total?: number | string };
type OrdersPayload = { result?: { items?: Order[]; nextCursor?: string | null }; items?: Order[]; nextCursor?: string | null };

function normalize(payload: OrdersPayload | null) {
  const src = payload?.result ?? payload;
  const items = Array.isArray(src?.items) ? src.items : [];
  const nextCursor = typeof src?.nextCursor === "string" ? src.nextCursor : null;
  return { items, nextCursor };
}

function OrdersTable() {
  const { app, error } = useMcpApp("OrdersTable");
  const [items, setItems] = useState<Order[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!app) return;
    app.ontoolresult = (result) => {
      const parsed = parseToolResult<OrdersPayload>(result);
      const { items: next, nextCursor: cursor } = normalize(parsed);
      setItems(next);
      setNextCursor(cursor);
      setLoading(false);
      setMsg(null);
    };
  }, [app]);

  async function loadMore() {
    if (!app || !nextCursor || busy) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await app.callServerTool({ name: "list_orders", arguments: { cursor: nextCursor, limit: 10 } });
      const parsed = parseToolResult<OrdersPayload>(res);
      const { items: more, nextCursor: cursor } = normalize(parsed);
      setItems((prev) => [...prev, ...more]);
      setNextCursor(cursor);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Could not load more orders.");
    } finally {
      setBusy(false);
    }
  }

  if (error) return <div className="error">Widget error: {error}</div>;
  if (loading) return <div className="loading">Loading orders…</div>;

  return (
    <div className="card">
      <div className="header">
        <div>
          <h1>Orders</h1>
          <p>Company orders, newest first. Data is scoped to the signed-in company.</p>
        </div>
        <div className="badge">{items.length} row{items.length === 1 ? "" : "s"}</div>
      </div>
      {items.length === 0 ? (
        <div className="empty">No orders found for this company.</div>
      ) : (
        <div className="wrap">
          <table>
            <thead>
              <tr>
                <th>Order</th>
                <th>Date</th>
                <th>Customer</th>
                <th className="num">Total</th>
              </tr>
            </thead>
            <tbody>
              {items.map((o, i) => (
                <tr key={`${o.order_id ?? "row"}-${i}`}>
                  <td><code>{String(o.order_id ?? "")}</code></td>
                  <td>{String(o.order_date ?? "")}</td>
                  <td>{String(o.customer ?? "")}</td>
                  <td className="num">{typeof o.total === "number" ? o.total.toFixed(2) : String(o.total ?? "")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="toolbar">
        <button disabled={!nextCursor || busy} onClick={loadMore}>{busy ? "Loading…" : nextCursor ? "Load more" : "No more orders"}</button>
        {msg ? <span className="error">{msg}</span> : null}
      </div>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<OrdersTable />);

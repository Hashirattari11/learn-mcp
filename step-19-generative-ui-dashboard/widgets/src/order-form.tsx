import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { parseToolResult, useMcpApp } from "./mcp-app";

type Customer = { customer_id: string; name: string };
type Product = { product_id: string; name: string; list_price: number | string };
type FormPayload = {
  mode?: string;
  customers?: Customer[];
  products?: Product[];
  result?: { orderId?: string } | { mode?: string; customers?: Customer[]; products?: Product[] };
};

type Item = { productId: string; quantity: number };

function normalize(payload: FormPayload | null) {
  const root = payload?.result && typeof payload.result === "object" ? payload.result : payload;
  const r = root as FormPayload;
  const customers = Array.isArray(r.customers) ? r.customers : Array.isArray(payload?.customers) ? payload.customers : [];
  const products = Array.isArray(r.products) ? r.products : Array.isArray(payload?.products) ? payload.products : [];
  const mode = typeof r.mode === "string" ? r.mode : payload?.mode;
  const orderId = (r as { orderId?: string }).orderId ?? (payload?.result as { orderId?: string } | undefined)?.orderId;
  return { customers, products, mode, orderId };
}

function OrderForm() {
  const { app, error } = useMcpApp("OrderForm");
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [customerId, setCustomerId] = useState("");
  const [items, setItems] = useState<Item[]>([{ productId: "", quantity: 1 }]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  useEffect(() => {
    if (!app) return;
    app.ontoolresult = (result) => {
      const parsed = parseToolResult<FormPayload>(result);
      const n = normalize(parsed);
      if (n.orderId) {
        setOk(`Order created: ${n.orderId}`);
        setSubmitting(false);
        setLoading(false);
        return;
      }
      if (n.customers.length) setCustomers(n.customers);
      if (n.products.length) setProducts(n.products);
      if (n.customers.length && !customerId) setCustomerId(n.customers[0].customer_id);
      if (n.products.length) {
        setItems((prev) => prev.map((it, i) => (i === 0 && !it.productId ? { ...it, productId: n.products[0].product_id } : it)));
      }
      setLoading(false);
    };
  }, [app, customerId]);

  function updateItem(idx: number, patch: Partial<Item>) {
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, ...patch } : it)));
  }
  function addItem() {
    const pid = products[0]?.product_id ?? "";
    setItems((prev) => [...prev, { productId: pid, quantity: 1 }]);
  }
  function removeItem(idx: number) {
    setItems((prev) => (prev.length === 1 ? prev : prev.filter((_, i) => i !== idx)));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!app) return;
    setMsg(null);
    setOk(null);
    if (!customerId) { setMsg("Select a customer."); return; }
    const clean = items.filter((i) => i.productId && i.quantity > 0);
    if (clean.length === 0) { setMsg("Add at least one item."); return; }
    setSubmitting(true);
    try {
      const res = await app.callServerTool({
        name: "create_order",
        arguments: { customerId, items: clean.map((i) => ({ productId: i.productId, quantity: Math.floor(i.quantity) })) },
      });
      const parsed = parseToolResult<FormPayload>(res);
      const n = normalize(parsed);
      if (n.orderId) {
        setOk(`Order created: ${n.orderId}`);
      } else {
        const errText = (res as { content?: Array<{ text?: string }>; isError?: boolean })?.content?.[0]?.text;
        setMsg((res as { isError?: boolean })?.isError ? errText || "Order creation failed." : "Order submitted.");
      }
    } catch (e2) {
      setMsg(e2 instanceof Error ? e2.message : "Order creation failed.");
    } finally {
      setSubmitting(false);
    }
  }

  if (error) return <div className="error">Widget error: {error}</div>;
  if (loading) return <div className="loading">Loading order form…</div>;

  return (
    <div className="card">
      <div className="header">
        <div>
          <h1>Create order</h1>
          <p>Create an order in the signed-in company. Prices are copied from current product records.</p>
        </div>
        <div className="badge">Tenant-scoped</div>
      </div>
      <form onSubmit={submit}>
        <label>
          <span>Customer</span>
          <select value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
            <option value="">Select a customer…</option>
            {customers.map((c) => <option key={c.customer_id} value={c.customer_id}>{c.name} ({c.customer_id})</option>)}
          </select>
        </label>
        <div className="items">
          <span style={{ fontSize: 13, fontWeight: 600 }}>Items</span>
          {items.map((it, idx) => (
            <div className="item-row" key={idx}>
              <label>
                <span>Product</span>
                <select value={it.productId} onChange={(e) => updateItem(idx, { productId: e.target.value })}>
                  <option value="">Select a product…</option>
                  {products.map((p) => <option key={p.product_id} value={p.product_id}>{p.name} ({p.product_id})</option>)}
                </select>
              </label>
              <label>
                <span>Qty</span>
                <input type="number" min={1} max={10000} value={it.quantity} onChange={(e) => updateItem(idx, { quantity: Number(e.target.value) })} />
              </label>
              <button type="button" className="icon-btn" onClick={() => removeItem(idx)} aria-label="Remove item">×</button>
            </div>
          ))}
        </div>
        <div className="actions">
          <button type="button" className="btn" onClick={addItem}>Add item</button>
          <button type="submit" className="btn primary" disabled={submitting}>{submitting ? "Creating…" : "Create order"}</button>
        </div>
        {msg ? <div className="error">{msg}</div> : null}
      </form>
      {ok ? <div className="success">{ok}</div> : null}
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<OrderForm />);

import { build } from "esbuild";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = resolve(root, "src/widgets");
mkdirSync(outDir, { recursive: true });

const widgets = ["orders-table", "sales-chart", "order-form", "task-status", "kpi-card", "report", "plan-usage", "products-table", "stock-levels", "reorder-form", "purchase-order-card", "kpi-dashboard"];

function html(shell, js) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<meta name="color-scheme" content="light dark"/>
<style>
:root{--bg:transparent;--card:var(--color-surface-secondary,#f6f8fb);--text:var(--color-text-primary,#111827);--muted:var(--color-text-secondary,#5b6472);--line:var(--color-border-default,#dbe3ee);--accent:var(--color-accent-primary,#2563eb);--accent-soft:rgba(37,99,235,.12);--danger:#dc2626;--ok:#16a34a;--radius:12px;font-family:ui-sans-serif,system-ui,-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif}
*{box-sizing:border-box}html,body{margin:0;padding:0;background:transparent;color:var(--text)}
body{padding:12px}
button,input,select{font:inherit}
.muted{color:var(--muted)}
.error{color:var(--danger);font-size:13px;margin-top:8px}
.loading{color:var(--muted);font-size:14px;padding:16px;text-align:center}
.empty{color:var(--muted);font-size:14px;padding:20px;text-align:center;border:1px dashed var(--line);border-radius:var(--radius)}
.card{background:var(--color-surface-primary,rgba(255,255,255,.0));border:1px solid var(--line);border-radius:var(--radius);overflow:hidden}
.header{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding:14px 16px;border-bottom:1px solid var(--line)}
.header h1{font-size:16px;line-height:1.2;margin:0}
.header p{margin:4px 0 0;font-size:13px;color:var(--muted)}
.badge{font-size:12px;color:var(--muted);border:1px solid var(--line);padding:4px 8px;border-radius:999px;white-space:nowrap}
table{width:100%;border-collapse:collapse;font-size:13px}
th,td{padding:10px 12px;text-align:left;border-bottom:1px solid var(--line);vertical-align:top}
th{font-size:11px;letter-spacing:.04em;text-transform:uppercase;color:var(--muted);background:var(--card);position:sticky;top:0}
tr:last-child td{border-bottom:0}
.num{text-align:right;font-variant-numeric:tabular-nums}
.wrap{overflow:auto;max-height:420px}
.toolbar{display:flex;gap:8px;padding:12px 16px;border-bottom:1px solid var(--line);flex-wrap:wrap}
.toolbar button,.btn{border:1px solid var(--line);background:var(--color-surface-primary,transparent);color:var(--text);padding:7px 11px;border-radius:8px;cursor:pointer;font-size:13px}
.toolbar button:hover,.btn:hover{background:var(--card)}
.toolbar button:disabled,.btn:disabled{opacity:.5;cursor:default}
.btn.primary{background:var(--accent);border-color:var(--accent);color:#fff}
.btn.primary:hover{filter:brightness(.95)}
.chart{padding:16px}
.bars{display:flex;flex-direction:column;gap:10px}
.bar-row{display:grid;grid-template-columns:minmax(90px,160px) 1fr minmax(72px,auto);gap:10px;align-items:center}
.bar-label{font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.bar-track{height:28px;background:var(--card);border-radius:8px;overflow:hidden;border:1px solid var(--line)}
.bar-fill{height:100%;background:linear-gradient(90deg,var(--accent),#60a5fa);border-radius:8px;min-width:2px;display:flex;align-items:center;justify-content:flex-end;padding-right:8px;color:#fff;font-size:11px;font-weight:600}
.bar-value{font-size:12px;color:var(--muted);text-align:right;font-variant-numeric:tabular-nums}
form{padding:16px;display:grid;gap:14px}
label{display:grid;gap:6px;font-size:13px;color:var(--muted)}
label span{font-weight:600;color:var(--text);font-size:13px}
input,select{width:100%;padding:9px 11px;border:1px solid var(--line);border-radius:8px;background:var(--color-surface-primary,transparent);color:var(--text)}
.items{display:grid;gap:10px}
.item-row{display:grid;grid-template-columns:1fr 110px 36px;gap:8px;align-items:end}
.icon-btn{width:36px;height:38px;border:1px solid var(--line);border-radius:8px;background:transparent;color:var(--muted);cursor:pointer}
.icon-btn:hover{color:var(--danger);border-color:rgba(220,38,38,.4)}
.actions{display:flex;gap:8px;flex-wrap:wrap}
.success{padding:14px 16px;background:rgba(22,163,74,.08);color:var(--ok);border-top:1px solid var(--line);font-size:13px}
</style>
</head>
<body>
<div id="root">${shell}</div>
<script type="module">
${js}
</script>
</body>
</html>`;
}

const shell = `<div class="loading">Loading widget…</div>`;

for (const name of widgets) {
  const entry = resolve(root, `widgets/src/${name}.tsx`);
  const result = await build({
    entryPoints: [entry],
    bundle: true,
    format: "esm",
    platform: "browser",
    target: ["es2022"],
    jsx: "automatic",
    minify: true,
    write: false,
    logLevel: "silent",
  });
  const js = result.outputFiles[0].text;
  const out = html(shell, js);
  writeFileSync(resolve(outDir, `${name}.html`), out, "utf8");
  console.log(`${name}: ${Math.round(out.length / 1024)}KB`);
}

function asConst(name, content) {
  return `export const ${name} = ${JSON.stringify(content)} as const;\n`;
}

const manifest = `// Generated from widgets/src by scripts/build-widgets.mjs. Do not hand-edit.
// Run: npm run build:widgets
${asConst("ordersTableHtml", readFileSync(resolve(outDir, "orders-table.html"), "utf8"))}
${asConst("salesChartHtml", readFileSync(resolve(outDir, "sales-chart.html"), "utf8"))}
${asConst("orderFormHtml", readFileSync(resolve(outDir, "order-form.html"), "utf8"))}
${asConst("taskStatusHtml", readFileSync(resolve(outDir, "task-status.html"), "utf8"))}
${asConst("kpiCardHtml", readFileSync(resolve(outDir, "kpi-card.html"), "utf8"))}
${asConst("reportHtml", readFileSync(resolve(outDir, "report.html"), "utf8"))}
${asConst("planUsageHtml", readFileSync(resolve(outDir, "plan-usage.html"), "utf8"))}
${asConst("productsTableHtml", readFileSync(resolve(outDir, "products-table.html"), "utf8"))}
${asConst("stockLevelsHtml", readFileSync(resolve(outDir, "stock-levels.html"), "utf8"))}
${asConst("reorderFormHtml", readFileSync(resolve(outDir, "reorder-form.html"), "utf8"))}
${asConst("purchaseOrderCardHtml", readFileSync(resolve(outDir, "purchase-order-card.html"), "utf8"))}
${asConst("kpiDashboardHtml", readFileSync(resolve(outDir, "kpi-dashboard.html"), "utf8"))}`;
writeFileSync(resolve(outDir, "generated.ts"), manifest, "utf8");
console.log("wrote src/widgets/generated.ts");

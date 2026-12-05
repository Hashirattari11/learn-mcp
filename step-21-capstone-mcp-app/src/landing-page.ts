import { APP_CSS } from "./ui/app-shell";

function esc(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const PREVIEW_CSS = `
.landing{background:#f6f8fb;color:#1f2937}
.l-wrap{width:min(100% - 48px, 1200px);margin-inline:auto}
.l-nav{position:sticky;top:0;z-index:30;background:rgba(246,248,251,.9);backdrop-filter:saturate(120%) blur(10px);border-bottom:1px solid #e6eaf1}
.l-nav-inner{min-height:72px;display:flex;align-items:center;justify-content:space-between;gap:20px;padding:10px 0}
.l-brand{display:inline-flex;align-items:center;gap:10px;font-weight:700;font-size:19px;color:#1f2a44;text-decoration:none}
.l-brand-mark{width:30px;height:30px;color:#4f6ef7;display:inline-flex}
.l-links{display:flex;align-items:center;gap:22px;flex-wrap:wrap}
.l-links a{font-size:14px;color:#55657a;text-decoration:none;font-weight:500}
.l-links a:hover{color:#1f2a44}
.l-nav-cta{display:flex;align-items:center;gap:10px}
.l-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;height:42px;padding:0 16px;border-radius:10px;border:1px solid #d7deea;background:#fff;color:#344054;font-size:14px;font-weight:600;text-decoration:none}
.l-btn:hover{background:#f9fafc}
.l-btn-primary{background:#4f6ef7;border-color:#4f6ef7;color:#fff}
.l-btn-primary:hover{background:#4563e6}
.l-btn-ghost{background:transparent;border-color:transparent;color:#4b5b70}
.l-btn-ghost:hover{background:#eef2f7}
.l-mobile-toggle{display:none;width:42px;height:42px;border:1px solid #d7deea;border-radius:10px;background:#fff;color:#4b5b70;align-items:center;justify-content:center}
.l-mobile-toggle svg{width:18px;height:18px}
.l-mobile-menu{display:none;padding:0 0 16px;border-top:1px solid #e9edf3}
.l-mobile-menu.open{display:block}
.l-mobile-menu a{display:block;padding:12px 0;font-size:14px;color:#44546a;text-decoration:none;border-bottom:1px solid #eef1f5}
.l-mobile-menu .l-mobile-actions{display:flex;gap:10px;padding-top:14px;flex-wrap:wrap}

.hero{padding:72px 0 34px}
.hero-grid{display:grid;grid-template-columns:minmax(0,1.05fr) minmax(0,.95fr);gap:34px;align-items:end}
.eyebrow{display:inline-flex;align-items:center;gap:8px;font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#5a6fd6;background:#eef2ff;border:1px solid #dde5ff;padding:7px 10px;border-radius:999px;margin-bottom:18px}
.hero h1{margin:0;font-size:clamp(36px,5.2vw,58px);line-height:1.08;letter-spacing:-0.035em;color:#172235;max-width:760px}
.hero p.lead{margin:20px 0 0;font-size:18px;line-height:1.75;color:#5f6f82;max-width:660px}
.hero-actions{display:flex;gap:12px;flex-wrap:wrap;margin-top:28px}
.hero-note{margin-top:16px;font-size:13px;color:#74839a}
.preview-shell{background:#fff;border:1px solid #dfe6f0;border-radius:20px;box-shadow:0 10px 30px rgba(16,24,40,.08);overflow:hidden}
.preview-top{padding:14px 16px;border-bottom:1px solid #e8ecf2;background:#fbfcfe;display:flex;align-items:center;justify-content:space-between;gap:12px}
.preview-dots{display:flex;gap:6px}
.preview-dots span{width:9px;height:9px;border-radius:50%;background:#d8e0eb}
.preview-label{font-size:12px;font-weight:700;color:#6b778c;text-transform:uppercase;letter-spacing:.05em}
.preview-body{padding:18px;background:linear-gradient(180deg,#f8fafc,#f3f6fa)}
.preview-caption{margin-top:10px;font-size:12px;color:#6f7d91}
.mini-kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-bottom:14px}
.mini-kpi{background:#fff;border:1px solid #e6eaf1;border-radius:12px;padding:14px;box-shadow:0 1px 2px rgba(16,24,40,.04)}
.mini-kpi-label{font-size:12px;color:#6b778c;font-weight:600;margin-bottom:8px}
.mini-kpi-value{font-size:24px;font-weight:700;color:#182235;letter-spacing:-0.02em}
.mini-kpi-meta{margin-top:8px;font-size:11px;color:#7a879a}
.mini-panels{display:grid;grid-template-columns:1.5fr 1fr;gap:12px}
.mini-panel{background:#fff;border:1px solid #e6eaf1;border-radius:12px;box-shadow:0 1px 2px rgba(16,24,40,.04);min-width:0}
.mini-panel-head{padding:14px 16px;border-bottom:1px solid #edf0f5}
.mini-panel-title{font-size:14px;font-weight:700;color:#1f2a3d;margin:0}
.mini-panel-sub{font-size:12px;color:#6f7d91;margin:4px 0 0}
.mini-panel-body{padding:14px 16px}
.mini-table{width:100%;border-collapse:separate;border-spacing:0;font-size:12px}
.mini-table th{text-align:left;padding:8px 6px;color:#6b778c;font-size:10px;text-transform:uppercase;letter-spacing:.05em;border-bottom:1px solid #e9edf3}
.mini-table td{padding:10px 6px;color:#44546a;border-bottom:1px solid #eef1f5}
.mini-table tr:last-child td{border-bottom:0}
.mini-badge{display:inline-flex;padding:3px 8px;border-radius:999px;font-size:10px;font-weight:700}
.mini-badge.warn{background:#fff8eb;color:#a35a00;border:1px solid #f6e3b8}
.mini-badge.ok{background:#ecf9f2;color:#1a7a50;border:1px solid #d2eadc}
.mini-badge.neutral{background:#f3f5f8;color:#5f6f82;border:1px solid #e6e9ef}
.mini-list{display:flex;flex-direction:column;gap:12px}
.mini-list-item{display:flex;gap:10px}
.mini-dot{width:7px;height:7px;border-radius:50%;background:#c7d2e2;margin-top:5px;flex:0 0 auto}
.mini-list-title{font-size:12px;font-weight:600;color:#24324a}
.mini-list-meta{font-size:11px;color:#74839a;margin-top:2px}

.section{padding:72px 0}
.section-alt{background:#fbfcfe;border-top:1px solid #e9edf3;border-bottom:1px solid #e9edf3}
.section-head{max-width:720px;margin-bottom:30px}
.section-head.center{margin-inline:auto;text-align:center}
.section-kicker{font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#5a6fd6;margin-bottom:10px}
.section-title{margin:0;font-size:clamp(28px,4vw,42px);line-height:1.15;letter-spacing:-0.03em;color:#172235}
.section-desc{margin:14px 0 0;font-size:17px;line-height:1.75;color:#5f6f82}
.two-col{display:grid;grid-template-columns:1fr 1fr;gap:18px}
.info-card{background:#fff;border:1px solid #e6eaf1;border-radius:16px;padding:24px;box-shadow:0 1px 2px rgba(16,24,40,.04)}
.info-card h3{margin:0 0 10px;font-size:18px;color:#1f2a3d}
.info-card p{margin:0;color:#5f6f82;line-height:1.75;font-size:14px}
.check-list{list-style:none;padding:0;margin:16px 0 0;display:flex;flex-direction:column;gap:10px}
.check-list li{display:flex;gap:10px;align-items:flex-start;font-size:14px;color:#44546a;line-height:1.6}
.check{width:18px;height:18px;flex:0 0 18px;color:#4f6ef7;margin-top:1px}

.feature-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px}
.feature-card{background:#fff;border:1px solid #e6eaf1;border-radius:16px;padding:22px;box-shadow:0 1px 2px rgba(16,24,40,.04)}
.feature-icon{width:40px;height:40px;border-radius:10px;background:#eef2ff;color:#4f6ef7;display:flex;align-items:center;justify-content:center;margin-bottom:14px}
.feature-icon svg{width:20px;height:20px}
.feature-card h3{margin:0;font-size:17px;color:#1f2a3d}
.feature-card p{margin:10px 0 0;font-size:14px;color:#5f6f82;line-height:1.7}

.steps{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:16px}
.step-card{background:#fff;border:1px solid #e6eaf1;border-radius:16px;padding:22px}
.step-num{width:28px;height:28px;border-radius:999px;background:#eef2ff;color:#4f6ef7;display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:800;margin-bottom:14px}
.step-card h3{margin:0;font-size:16px;color:#1f2a3d}
.step-card p{margin:8px 0 0;font-size:14px;color:#5f6f82;line-height:1.7}

.pricing-card{max-width:760px;margin:0 auto;background:#fff;border:1px solid #e6eaf1;border-radius:20px;padding:28px;box-shadow:0 1px 2px rgba(16,24,40,.04)}
.pricing-badge{display:inline-flex;padding:6px 10px;border-radius:999px;background:#f3f5ff;color:#5567c9;border:1px solid #dfe6ff;font-size:12px;font-weight:700;margin-bottom:14px}
.pricing-card h3{margin:0;font-size:24px;color:#182235}
.pricing-card p{margin:10px 0 0;color:#5f6f82;line-height:1.75}
.pricing-points{margin-top:18px;display:grid;grid-template-columns:1fr 1fr;gap:10px}

.faq-list{max-width:860px;margin:0 auto;display:flex;flex-direction:column;gap:12px}
.faq-item{background:#fff;border:1px solid #e6eaf1;border-radius:14px;padding:20px}
.faq-item h3{margin:0;font-size:16px;color:#1f2a3d}
.faq-item p{margin:8px 0 0;font-size:14px;color:#5f6f82;line-height:1.75}

.cta-band{background:#1f2a44;color:#fff;border-radius:24px;padding:34px;display:flex;align-items:center;justify-content:space-between;gap:24px;flex-wrap:wrap}
.cta-band h2{margin:0;font-size:30px;line-height:1.2;letter-spacing:-0.02em}
.cta-band p{margin:10px 0 0;color:#c8d3e5;line-height:1.75;max-width:680px}
.cta-actions{display:flex;gap:12px;flex-wrap:wrap}
.cta-band .l-btn{border-color:#44526f;background:transparent;color:#fff}
.cta-band .l-btn:hover{background:rgba(255,255,255,.06)}
.cta-band .l-btn-primary{background:#fff;color:#1f2a44;border-color:#fff}
.cta-band .l-btn-primary:hover{background:#f3f5f8}

.footer{padding:36px 0 48px;color:#6b778c;font-size:14px}
.footer-inner{display:flex;justify-content:space-between;gap:24px;flex-wrap:wrap;border-top:1px solid #e6eaf1;padding-top:24px}
.footer-brand{font-weight:700;color:#24324a;margin-bottom:6px}
.footer-links{display:flex;gap:18px;flex-wrap:wrap}
.footer-links a{color:#5f6f82;text-decoration:none}
.footer-links a:hover{color:#1f2a44}
.footer-note{margin-top:14px;font-size:12px;color:#7a879a;max-width:760px;line-height:1.7}

@media (max-width: 1100px){
  .hero-grid,.mini-panels,.two-col{grid-template-columns:1fr}
  .mini-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}
}
@media (max-width: 900px){
  .l-links,.l-nav-cta.desktop{display:none}
  .l-mobile-toggle{display:inline-flex}
  .feature-grid{grid-template-columns:1fr 1fr}
  .steps{grid-template-columns:1fr 1fr}
}
@media (max-width: 640px){
  .l-wrap{width:min(100% - 32px, 1200px)}
  .hero{padding:44px 0 20px}
  .section{padding:52px 0}
  .mini-kpis,.feature-grid,.steps,.pricing-points{grid-template-columns:1fr}
  .hero p.lead{font-size:16px}
  .cta-band{padding:24px}
  .cta-band h2{font-size:26px}
}
`;

function icon(name: string): string {
  const icons: Record<string, string> = {
    logo: '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 7.5 12 3l8 4.5v9L12 21l-8-4.5v-9Z" fill="currentColor" opacity=".18"/><path d="M12 3 4 7.5 12 12l8-4.5L12 3Z" fill="currentColor"/><path d="m4 7.5 8 4.5V21l-8-4.5v-9Z" fill="currentColor" opacity=".72"/></svg>',
    menu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
    check: '<svg class="check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="m8.5 12 2.5 2.5 4.5-5"/></svg>',
    box: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 3 4 7l8 4 8-4-8-4Z"/><path d="m4 7 8 4v10L4 17V7Z"/><path d="m20 7-8 4v10l8-4V7Z"/></svg>',
    stock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 12 9 5 9-5"/><path d="m3 16 9 5 9-5"/></svg>',
    move: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M16 3 20 7 16 11"/><path d="M20 7H4"/><path d="m8 21-4-4 4-4"/><path d="M4 17h16"/></svg>',
    alert: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 8v5"/><circle cx="12" cy="16" r=".8" fill="currentColor" stroke="none"/><path d="M10.3 4.5 2.4 18a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3l-7.9-13.5a2 2 0 0 0-3.4 0Z"/></svg>',
    truck: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 7h11v8H3z"/><path d="M14 10h4l3 3v2h-7v-5Z"/><circle cx="7.5" cy="18" r="1.5"/><circle cx="17.5" cy="18" r="1.5"/></svg>',
    po: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M14 2H7a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7l-5-5Z"/><path d="M14 2v5h5"/><path d="M9 13h6M9 17h6"/></svg>',
  };
  return icons[name] || "";
}

function productPreview(): string {
  // Illustrative preview only. Uses the same UI classes/patterns as the app dashboard.
  return `
  <div class="preview-shell" aria-label="Illustrative Stockroom dashboard preview">
    <div class="preview-top">
      <div class="preview-dots" aria-hidden="true"><span></span><span></span><span></span></div>
      <div class="preview-label">Illustrative dashboard preview</div>
    </div>
    <div class="preview-body">
      <div class="mini-kpis">
        <div class="mini-kpi"><div class="mini-kpi-label">Products</div><div class="mini-kpi-value">128</div><div class="mini-kpi-meta">Active catalog items</div></div>
        <div class="mini-kpi"><div class="mini-kpi-label">Low stock</div><div class="mini-kpi-value">6</div><div class="mini-kpi-meta">Needs reorder review</div></div>
        <div class="mini-kpi"><div class="mini-kpi-label">Suppliers</div><div class="mini-kpi-value">14</div><div class="mini-kpi-meta">Active suppliers</div></div>
        <div class="mini-kpi"><div class="mini-kpi-label">Open POs</div><div class="mini-kpi-value">4</div><div class="mini-kpi-meta">Draft to receiving</div></div>
      </div>
      <div class="mini-panels">
        <div class="mini-panel">
          <div class="mini-panel-head">
            <h3 class="mini-panel-title">Low stock</h3>
            <p class="mini-panel-sub">Products below reorder point.</p>
          </div>
          <div class="mini-panel-body">
            <table class="mini-table" aria-label="Illustrative low stock table">
              <thead><tr><th>Product</th><th>On hand</th><th>Reorder point</th><th>Status</th></tr></thead>
              <tbody>
                <tr><td>Thermal Paper Roll</td><td>8</td><td>20</td><td><span class="mini-badge warn">Low stock</span></td></tr>
                <tr><td>Barcode Scanner</td><td>3</td><td>10</td><td><span class="mini-badge warn">Low stock</span></td></tr>
                <tr><td>Shipping Labels</td><td>24</td><td>25</td><td><span class="mini-badge warn">Low stock</span></td></tr>
              </tbody>
            </table>
          </div>
        </div>
        <div class="mini-panel">
          <div class="mini-panel-head">
            <h3 class="mini-panel-title">Recent activity</h3>
            <p class="mini-panel-sub">Stock and purchasing updates.</p>
          </div>
          <div class="mini-panel-body">
            <div class="mini-list">
              <div class="mini-list-item"><span class="mini-dot"></span><div><div class="mini-list-title">Receipt recorded</div><div class="mini-list-meta">Thermal Paper Roll Â· +40 units</div></div></div>
              <div class="mini-list-item"><span class="mini-dot"></span><div><div class="mini-list-title">Purchase order submitted</div><div class="mini-list-meta">PO-1042 Â· Northline Supplies</div></div></div>
              <div class="mini-list-item"><span class="mini-dot"></span><div><div class="mini-list-title">Stock adjustment</div><div class="mini-list-meta">Barcode Scanner Â· -1 unit</div></div></div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
  <p class="preview-caption">Illustrative preview only. Sample data is shown for demonstration and does not represent real customer data.</p>`;
}
export function landingPageHtml(): string {
  const signInHref = "/sign-in?next=%2Fapp%2Fdashboard";
  const getStartedHref = "/sign-in?next=%2Fapp%2Fdashboard";
  const year = new Date().getFullYear();

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Stockroom Inventory | Inventory and purchasing for distributors</title>
  <meta name="description" content="Stockroom Inventory helps small distributors and retailers track products, stock levels, movements, suppliers, and purchase orders in one clear workspace.">
  <meta property="og:title" content="Stockroom Inventory">
  <meta property="og:description" content="Inventory and purchasing software for small distributors and retailers. Track stock, suppliers, and purchase orders with clarity.">
  <meta property="og:type" content="website">
  <meta name="color-scheme" content="light">
  <style>${APP_CSS}
${PREVIEW_CSS}
  </style>
</head>
<body class="landing">
  <a class="skip-link" href="#main">Skip to content</a>

  <header class="l-nav">
    <div class="l-wrap">
      <div class="l-nav-inner">
        <a class="l-brand" href="/" aria-label="Stockroom Inventory home">
          <span class="l-brand-mark">${icon("logo")}</span>
          <span>Stockroom</span>
        </a>
        <nav class="l-links" aria-label="Primary">
          <a href="#product">Product</a>
          <a href="#features">Features</a>
          <a href="#how-it-works">How it works</a>
          <a href="#pricing">Pricing</a>
        </nav>
        <div class="l-nav-cta desktop">
          <a class="l-btn l-btn-ghost" href="${esc(signInHref)}">Sign in</a>
          <a class="l-btn l-btn-primary" href="${esc(getStartedHref)}">Get started</a>
        </div>
        <button class="l-mobile-toggle" id="mobileNavToggle" type="button" aria-controls="mobileMenu" aria-expanded="false" aria-label="Open menu">
          ${icon("menu")}
        </button>
      </div>
      <div class="l-mobile-menu" id="mobileMenu">
        <nav aria-label="Mobile">
          <a href="#product">Product</a>
          <a href="#features">Features</a>
          <a href="#how-it-works">How it works</a>
          <a href="#pricing">Pricing</a>
          <div class="l-mobile-actions">
            <a class="l-btn" href="${esc(signInHref)}">Sign in</a>
            <a class="l-btn l-btn-primary" href="${esc(getStartedHref)}">Get started</a>
          </div>
        </nav>
      </div>
    </div>
  </header>

  <main id="main">
    <section class="hero" id="product">
      <div class="l-wrap hero-grid">
        <div>
          <div class="eyebrow">Inventory &amp; purchasing workspace</div>
          <h1>Know what's in stock. Know what to order next.</h1>
          <p class="lead">Stockroom Inventory gives small distributors and retailers a clear workspace for products, stock levels, movements, suppliers, and purchase orders â€" so inventory decisions are based on real records, not guesswork.</p>
          <div class="hero-actions">
            <a class="l-btn l-btn-primary" href="${esc(getStartedHref)}">Get started</a>
            <a class="l-btn" href="#features">Explore features</a>
          </div>
          <p class="hero-note">Built for small teams managing inventory and purchasing in one place.</p>
        </div>
        <div>
          ${productPreview()}
        </div>
      </div>
    </section>

    <section class="section section-alt" aria-labelledby="problem-title">
      <div class="l-wrap">
        <div class="section-head">
          <div class="section-kicker">Problem &amp; solution</div>
          <h2 class="section-title" id="problem-title">Inventory gets messy when the tools donâ€™t match the work.</h2>
          <p class="section-desc">Spreadsheets and disconnected notes make it hard to see whatâ€™s available, what moved, and what needs to be reordered. Stockroom brings the core inventory and purchasing records into one structured system.</p>
        </div>
        <div class="two-col">
          <div class="info-card">
            <h3>Common problems</h3>
            <ul class="check-list">
              <li>${icon("check")}<span>Stock counts drift because receipts, adjustments, and issues arenâ€™t tracked consistently.</span></li>
              <li>${icon("check")}<span>Low-stock items are noticed late, after a customer order is already affected.</span></li>
              <li>${icon("check")}<span>Supplier details and purchase orders live outside the inventory workflow.</span></li>
              <li>${icon("check")}<span>Teams spend time reconciling records instead of managing operations.</span></li>
            </ul>
          </div>
          <div class="info-card">
            <h3>How Stockroom helps</h3>
            <ul class="check-list">
              <li>${icon("check")}<span>Keep product, supplier, and stock records organized in one workspace.</span></li>
              <li>${icon("check")}<span>Record stock movements so quantity changes have a clear history.</span></li>
              <li>${icon("check")}<span>See low-stock products against reorder points before they become stockouts.</span></li>
              <li>${icon("check")}<span>Create and track purchase orders with the context needed for replenishment.</span></li>
            </ul>
          </div>
        </div>
      </div>
    </section>

    <section class="section" id="features" aria-labelledby="features-title">
      <div class="l-wrap">
        <div class="section-head">
          <div class="section-kicker">Core features</div>
          <h2 class="section-title" id="features-title">The essentials for inventory and purchasing.</h2>
          <p class="section-desc">Stockroom focuses on the practical workflows small distributors and retailers use every day.</p>
        </div>
        <div class="feature-grid">
          <article class="feature-card">
            <div class="feature-icon">${icon("box")}</div>
            <h3>Product management</h3>
            <p>Maintain a clear product catalog with the details your team needs to manage inventory accurately.</p>
          </article>
          <article class="feature-card">
            <div class="feature-icon">${icon("stock")}</div>
            <h3>Stock-level tracking</h3>
            <p>See on-hand quantities and reorder points so you can understand availability at a glance.</p>
          </article>
          <article class="feature-card">
            <div class="feature-icon">${icon("move")}</div>
            <h3>Stock movement history</h3>
            <p>Record receipts, adjustments, and other movements to keep inventory changes traceable.</p>
          </article>
          <article class="feature-card">
            <div class="feature-icon">${icon("alert")}</div>
            <h3>Low-stock monitoring</h3>
            <p>Identify products at or below reorder point before they interrupt fulfillment.</p>
          </article>
          <article class="feature-card">
            <div class="feature-icon">${icon("truck")}</div>
            <h3>Supplier management</h3>
            <p>Keep supplier records connected to purchasing so reordering has the right context.</p>
          </article>
          <article class="feature-card">
            <div class="feature-icon">${icon("po")}</div>
            <h3>Purchase orders</h3>
            <p>Create and manage purchase orders to restock inventory with a clear, trackable process.</p>
          </article>
        </div>
      </div>
    </section>

    <section class="section section-alt" id="how-it-works" aria-labelledby="how-title">
      <div class="l-wrap">
        <div class="section-head">
          <div class="section-kicker">How it works</div>
          <h2 class="section-title" id="how-title">A simple workflow from stock to reorder.</h2>
          <p class="section-desc">Set up your inventory foundation, track changes as they happen, and act on low stock with confidence.</p>
        </div>
        <div class="steps">
          <div class="step-card">
            <div class="step-num">1</div>
            <h3>Add products and suppliers</h3>
            <p>Create the core records your team needs for inventory and purchasing.</p>
          </div>
          <div class="step-card">
            <div class="step-num">2</div>
            <h3>Track stock and movements</h3>
            <p>Record quantity changes so every stock update has context and history.</p>
          </div>
          <div class="step-card">
            <div class="step-num">3</div>
            <h3>Monitor low stock</h3>
            <p>Spot items that need attention when on-hand levels reach reorder points.</p>
          </div>
          <div class="step-card">
            <div class="step-num">4</div>
            <h3>Manage purchase orders</h3>
            <p>Create purchase orders and follow replenishment through your purchasing workflow.</p>
          </div>
        </div>
      </div>
    </section>

    <section class="section" id="preview" aria-labelledby="preview-title">
      <div class="l-wrap">
        <div class="section-head">
          <div class="section-kicker">Product preview</div>
          <h2 class="section-title" id="preview-title">A workspace designed for clarity.</h2>
          <p class="section-desc">The Stockroom app uses a clean dashboard layout to surface inventory status, recent activity, low stock, and purchasing context.</p>
        </div>
        ${productPreview()}
      </div>
    </section>

    <section class="section section-alt" id="pricing" aria-labelledby="pricing-title">
      <div class="l-wrap">
        <div class="section-head center">
          <div class="section-kicker">Pricing</div>
          <h2 class="section-title" id="pricing-title">Simple monthly pricing.</h2>
          <p class="section-desc">Every workspace starts on Free Beta. Paid plans add higher monthly MCP usage limits. Monthly subscriptions only, no annual billing.</p>
        </div>
        <div class="pricing-card">
          <div class="pricing-badge">Monthly subscriptions only</div>
          <h3>Start free, upgrade when you grow</h3>
          <p>Plans are managed from the Billing page inside your workspace. Card details are never entered in Stockroom.</p>
          <div class="pricing-points">
            <div class="check-list"><li>${icon("check")}<span><strong>Free Beta</strong> &mdash; $0/month</span></li></div>
            <div class="check-list"><li>${icon("check")}<span><strong>Starter</strong> &mdash; $19/month</span></li></div>
            <div class="check-list"><li>${icon("check")}<span><strong>Growth</strong> &mdash; $49/month</span></li></div>
            <div class="check-list"><li>${icon("check")}<span><strong>Business</strong> &mdash; $99/month</span></li></div>
          </div>
          <div style="margin-top:22px;">
            <a class="l-btn l-btn-primary" href="${esc(getStartedHref)}">Get started free</a>
          </div>
        </div>
      </div>
    </section>

    <section class="section" id="faq" aria-labelledby="faq-title">
      <div class="l-wrap">
        <div class="section-head center">
          <div class="section-kicker">FAQ</div>
          <h2 class="section-title" id="faq-title">Questions, answered plainly.</h2>
          <p class="section-desc">Answers reflect what Stockroom Inventory is designed to do today.</p>
        </div>
        <div class="faq-list">
          <article class="faq-item">
            <h3>What is Stockroom Inventory?</h3>
            <p>Stockroom Inventory is a workspace for small distributors and retailers to manage products, stock levels, stock movements, suppliers, and purchase orders.</p>
          </article>
          <article class="faq-item">
            <h3>Who is it for?</h3>
            <p>Itâ€™s built for small teams that need a clearer way to track inventory and handle purchasing without relying on scattered spreadsheets.</p>
          </article>
          <article class="faq-item">
            <h3>Can I track stock movements?</h3>
            <p>Yes. Stockroom is designed to record inventory movements such as receipts and adjustments so quantity changes are traceable.</p>
          </article>
          <article class="faq-item">
            <h3>Does Stockroom support purchase orders?</h3>
            <p>Yes. Stockroom includes purchase-order workflows for creating and managing replenishment orders with supplier context.</p>
          </article>
          <article class="faq-item">
            <h3>Is pricing available?</h3>
            <p>Pricing is not published yet. The pricing section will be updated when plan details are finalized.</p>
          </article>
        </div>
      </div>
    </section>

    <section class="section" aria-labelledby="final-cta-title">
      <div class="l-wrap">
        <div class="cta-band">
          <div>
            <h2 id="final-cta-title">Bring clarity to your inventory operations.</h2>
            <p>Start with the core records that matter: products, stock, suppliers, and purchase orders. Sign in to access the Stockroom workspace.</p>
          </div>
          <div class="cta-actions">
            <a class="l-btn l-btn-primary" href="${esc(getStartedHref)}">Get started</a>
            <a class="l-btn" href="${esc(signInHref)}">Sign in</a>
          </div>
        </div>
      </div>
    </section>
  </main>

  <footer class="footer">
    <div class="l-wrap">
      <div class="footer-inner">
        <div>
          <div class="footer-brand">Stockroom Inventory</div>
          <div>Inventory and purchasing for small distributors and retailers.</div>
        </div>
        <nav class="footer-links" aria-label="Footer">
          <a href="#product">Product</a>
          <a href="#features">Features</a>
          <a href="#how-it-works">How it works</a>
          <a href="#pricing">Pricing</a>
          <a href="${esc(signInHref)}">Sign in</a>
        </nav>
      </div>
      <p class="footer-note">Â© ${year} Stockroom. Product preview on this page includes illustrative sample data for demonstration only.</p>
    </div>
  </footer>

  <script>
    (function () {
      var btn = document.getElementById('mobileNavToggle');
      var menu = document.getElementById('mobileMenu');
      if (!btn || !menu) return;
      btn.addEventListener('click', function () {
        var open = menu.classList.toggle('open');
        btn.setAttribute('aria-expanded', open ? 'true' : 'false');
        btn.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
      });
      menu.querySelectorAll('a[href^="#"]').forEach(function (a) {
        a.addEventListener('click', function () {
          menu.classList.remove('open');
          btn.setAttribute('aria-expanded', 'false');
          btn.setAttribute('aria-label', 'Open menu');
        });
      });
    })();
  </script>
</body>
</html>`;
}

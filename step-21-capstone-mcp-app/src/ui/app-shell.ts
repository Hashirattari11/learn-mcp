import { NAV_GROUPS, findNavItem, type NavItem } from "./nav";

export interface AppUser {
  id: string;
  name: string | null;
  email: string;
}

export interface AppWorkspace {
  orgId: string;
  role: string;
  name: string;
}

export interface ShellOptions {
  title: string;
  description?: string;
  pathname: string;
  user: AppUser;
  workspace: AppWorkspace;
  content: string;
  breadcrumb?: string[];
}

function esc(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function icon(name: string): string {
  const icons: Record<string, string> = {
    dashboard: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>',
    box: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 3 4 7l8 4 8-4-8-4Z"/><path d="m4 7 8 4v10L4 17V7Z"/><path d="m20 7-8 4v10l8-4V7Z"/></svg>',
    layers: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 12 9 5 9-5"/><path d="m3 16 9 5 9-5"/></svg>',
    "arrow-right-left": '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M16 3 20 7 16 11"/><path d="M20 7H4"/><path d="m8 21-4-4 4-4"/><path d="M4 17h16"/></svg>',
    alert: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 8v5"/><circle cx="12" cy="16" r=".8" fill="currentColor" stroke="none"/><path d="M10.3 4.5 2.4 18a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3l-7.9-13.5a2 2 0 0 0-3.4 0Z"/></svg>',
    truck: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 7h11v8H3z"/><path d="M14 10h4l3 3v2h-7v-5Z"/><circle cx="7.5" cy="18" r="1.5"/><circle cx="17.5" cy="18" r="1.5"/></svg>',
    "file-text": '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M14 2H7a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7l-5-5Z"/><path d="M14 2v5h5"/><path d="M9 13h6M9 17h6"/></svg>',
    refresh: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg>',
    chart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 3v18h18"/><path d="m7 16 4-5 3 3 5-7"/></svg>',
    report: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 19h16"/><rect x="6" y="10" width="3" height="6" rx="1"/><rect x="11" y="6" width="3" height="10" rx="1"/><rect x="16" y="13" width="3" height="3" rx="1"/></svg>',
    spark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="m12 3 1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8L12 3Z"/><path d="M18.5 15.5 19.4 18l2.1.9-2.1.9-.9 2.2-.9-2.2-2.1-.9 2.1-.9.9-2.5Z"/></svg>',
    lightbulb: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M9 21h6"/><path d="M10 17h4v4h-4z"/><path d="M12 3a6 6 0 0 0-3.5 10.9c.9.7 1.5 1.3 1.5 2.6h4c0-1.3.6-1.9 1.5-2.6A6 6 0 0 0 12 3Z"/></svg>',
    users: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
    shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 3 20 6v6c0 5-3.4 7.7-8 9-4.6-1.3-8-4-8-9V6l8-3Z"/><path d="m9 12 2 2 4-5"/></svg>',
    settings: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z"/><path d="M19.4 15a1 1 0 0 0 .2 1.8l.1.1a2 2 0 0 1-2.8 2.8l-.1-.1a1 1 0 0 0-1.8.2 1 1 0 0 0-.2.6V21a2 2 0 0 1-4 0v-.1a1 1 0 0 0-1.8-.2 1 1 0 0 0-1.8-.2l-.1.1a2 2 0 0 1-2.8-2.8l.1-.1a1 1 0 0 0-.2-1.8 1 1 0 0 0-.6-.2H3a2 2 0 0 1 0-4h.1a1 1 0 0 0 .2-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1 1 0 0 0 1.8-.2 1 1 0 0 0 .2-.6V3a2 2 0 0 1 4 0v.1a1 1 0 0 0 1.8.2 1 1 0 0 0 1.8.2l.1-.1a2 2 0 0 1 2.8 2.8l-.1.1a1 1 0 0 0 .2 1.8 1 1 0 0 0 .6.2H21a2 2 0 0 1 0 4h-.1a1 1 0 0 0-.5.2Z"/></svg>',
    plug: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M9 2v6"/><path d="M15 2v6"/><path d="M12 17v5"/><path d="M7 8h10v4a5 5 0 0 1-10 0V8Z"/></svg>',
    'bar-chart': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 3v18h18"/><path d="M7 16v-5"/><path d="M12 16V8"/><path d="M17 16v-8"/></svg>',
    'trending-up': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="m3 17 6-6 4 4 7-8"/><path d="M14 7h6v6"/></svg>',
    'shopping-cart': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="9" cy="20" r="1.5"/><circle cx="17" cy="20" r="1.5"/><path d="M3 4h2l2.2 10.2a2 2 0 0 0 2 1.6h7.9a2 2 0 0 0 2-1.6L20 8H7"/></svg>',
    bot: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 2v3"/><rect x="4" y="7" width="16" height="12" rx="3"/><path d="M9 12h.01M15 12h.01"/><path d="M8 19v1m8-1v1"/></svg>',
    search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
    bell: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 7 3 7H3s3 0 3-7Z"/><path d="M10 19a2 2 0 0 0 4 0"/></svg>',
    help: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 2-3 4"/><circle cx="12" cy="17" r=".8" fill="currentColor" stroke="none"/></svg>',
    menu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
    chevron: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="m6 9 6 6 6-6"/></svg>',
    logout: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5"/><path d="M21 12H9"/></svg>',
    building: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 21h18"/><path d="M6 21V7l6-4 6 4v14"/><path d="M9 10h1m4 0h1M9 14h1m4 0h1M9 18h6"/></svg>',
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 5v14M5 12h14"/></svg>',
    empty: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M20 13V7a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h7"/><path d="M16 19h6M19 16v6"/></svg>',
  };
  return icons[name] || icons.box;
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] || "U") + (parts[1]?.[0] || "")).toUpperCase();
}

function navItemHtml(item: NavItem, activePath: string): string {
  const active = activePath === item.href;
  const soon = !item.implemented;
  const cls = ["nav-item", active ? "active" : "", soon ? "is-soon" : ""].filter(Boolean).join(" ");
  const badge = soon ? '<span class="nav-soon">Soon</span>' : "";
  const aria = active ? ' aria-current="page"' : "";
  return `<a class="${cls}" href="${esc(item.href)}"${aria}>
      <span class="nav-icon" aria-hidden="true">${icon(item.icon)}</span>
      <span class="nav-label">${esc(item.label)}</span>
      ${badge}
    </a>`;
}

function sidebarHtml(pathname: string, workspace: AppWorkspace): string {
  const groups = NAV_GROUPS.map((g) => {
    const items = g.items.map((i) => navItemHtml(i, pathname)).join("");
    return `<div class="nav-group">
      <div class="nav-group-label">${esc(g.label)}</div>
      <div class="nav-group-items">${items}</div>
    </div>`;
  }).join("");

  return `<aside class="sidebar" id="sidebar" aria-label="Primary navigation">
    <div class="sidebar-top">
      <a class="brand" href="/app/dashboard" aria-label="Stockroom home">
        <span class="brand-mark" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none"><path d="M4 7.5 12 3l8 4.5v9L12 21l-8-4.5v-9Z" fill="currentColor" opacity=".18"/><path d="M12 3 4 7.5 12 12l8-4.5L12 3Z" fill="currentColor"/><path d="m4 7.5 8 4.5V21l-8-4.5v-9Z" fill="currentColor" opacity=".72"/></svg>
        </span>
        <span class="brand-name">Stockroom</span>
      </a>
      <button class="sidebar-close mobile-only" id="sidebarClose" type="button" aria-label="Close navigation">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M6 6l12 12M18 6 6 18"/></svg>
      </button>
    </div>
    <div class="sidebar-workspace">
      <div class="workspace-label">Workspace</div>
      <div class="workspace-pill" title="${esc(workspace.name)}">
        <span class="workspace-dot" aria-hidden="true"></span>
        <span class="workspace-name">${esc(workspace.name)}</span>
      </div>
    </div>
    <nav class="sidebar-nav" aria-label="App sections">${groups}</nav>
    <div class="sidebar-foot">
      <div class="sidebar-foot-card">
        <div class="sidebar-foot-title">Inventory workspace</div>
        <div class="sidebar-foot-text">Signed in to ${esc(workspace.name)}.</div>
      </div>
    </div>
  </aside>`;
}

function topbarHtml(opts: ShellOptions): string {
  const userName = opts.user.name?.trim() || opts.user.email;
  const email = opts.user.email;
  const roleLabel = opts.workspace.role.replace(/_/g, " ");
  return `<header class="topbar">
    <div class="topbar-left">
      <button class="icon-btn mobile-only" id="sidebarOpen" type="button" aria-label="Open navigation" aria-controls="sidebar" aria-expanded="false">
        ${icon("menu")}
      </button>
      <div class="breadcrumb" aria-label="Breadcrumb">
        <span class="breadcrumb-root">Stockroom</span>
        <span class="breadcrumb-sep" aria-hidden="true">/</span>
        <span class="breadcrumb-current">${esc(opts.title)}</span>
      </div>
    </div>
    <div class="topbar-right">
      <div class="global-search" role="search">
        <span class="global-search-icon" aria-hidden="true">${icon("search")}</span>
        <input class="global-search-input" type="search" placeholder="Search products, orders, suppliers..." aria-label="Global search (coming soon)" disabled />
        <kbd class="kbd" aria-hidden="true">/</kbd>
      </div>
      <div class="menu-root">
        <button class="workspace-switcher" type="button" data-menu-toggle="workspaceMenu" aria-haspopup="menu" aria-expanded="false" aria-label="Workspace switcher">
          <span class="ws-icon" aria-hidden="true">${icon("building")}</span>
          <span class="ws-name">${esc(opts.workspace.name)}</span>
          <span class="ws-caret" aria-hidden="true">${icon("chevron")}</span>
        </button>
        <div class="menu-panel" id="workspaceMenu" role="menu" aria-label="Workspace">
          <div class="menu-panel-head">Workspace</div>
          <div class="menu-item is-static">
            <span class="menu-item-dot" aria-hidden="true"></span>
            <div class="menu-item-body">
              <div class="menu-item-title">${esc(opts.workspace.name)}</div>
              <div class="menu-item-sub">Current workspace · ${esc(roleLabel)}</div>
            </div>
          </div>
          <div class="menu-note">More workspaces will appear here when this account belongs to multiple authorized organizations.</div>
        </div>
      </div>
      <div class="menu-root">
        <button class="icon-btn" type="button" data-menu-toggle="notifMenu" aria-haspopup="menu" aria-expanded="false" aria-label="Notifications">
          ${icon("bell")}
        </button>
        <div class="menu-panel menu-panel-right" id="notifMenu" role="menu" aria-label="Notifications">
          <div class="menu-panel-head">Notifications</div>
          <div class="menu-empty">
            <div class="menu-empty-title">No notifications yet</div>
            <div class="menu-empty-text">Stock alerts and activity updates will appear here when available.</div>
          </div>
        </div>
      </div>
      <div class="menu-root">
        <button class="icon-btn" type="button" data-menu-toggle="helpMenu" aria-haspopup="menu" aria-expanded="false" aria-label="Help">
          ${icon("help")}
        </button>
        <div class="menu-panel menu-panel-right" id="helpMenu" role="menu" aria-label="Help">
          <div class="menu-panel-head">Help</div>
          <a class="menu-link" role="menuitem" href="/app/dashboard">Go to dashboard</a>
          <div class="menu-note">Product documentation and support links will be added as features ship.</div>
        </div>
      </div>
      <div class="menu-root">
        <button class="user-trigger" type="button" data-menu-toggle="userMenu" aria-haspopup="menu" aria-expanded="false" aria-label="User menu">
          <span class="avatar" aria-hidden="true">${esc(initials(userName))}</span>
          <span class="user-meta">
            <span class="user-name">${esc(userName)}</span>
            <span class="user-role">${esc(roleLabel)}</span>
          </span>
          <span class="ws-caret" aria-hidden="true">${icon("chevron")}</span>
        </button>
        <div class="menu-panel menu-panel-right" id="userMenu" role="menu" aria-label="User menu">
          <div class="menu-panel-head">Account</div>
          <div class="menu-item is-static">
            <div class="menu-item-body">
              <div class="menu-item-title">${esc(userName)}</div>
              <div class="menu-item-sub">${esc(email)}</div>
            </div>
          </div>
          <div class="menu-divider"></div>
          <button class="menu-link menu-link-danger" type="button" id="signOutBtn" role="menuitem">
            <span class="menu-link-icon" aria-hidden="true">${icon("logout")}</span>
            <span>Sign out</span>
          </button>
        </div>
      </div>
    </div>
  </header>`;
}

export const APP_CSS = `
:root{
  --bg:#f6f8fb; --bg-subtle:#fbfcfe; --surface:#ffffff; --surface-alt:#f8fafc;
  --line:#e6eaf1; --line-strong:#d7deea;
  --text:#1f2937; --muted:#667085; --muted-2:#8a94a6;
  --accent:#4f6ef7; --accent-soft:#eef2ff; --accent-ink:#3652c9;
  --ok:#1f9d63; --ok-soft:#ecf9f2; --warn:#d97706; --warn-soft:#fff8eb; --danger:#dc4a5a; --danger-soft:#fef2f3;
  --radius:14px; --radius-sm:10px; --shadow:0 1px 2px rgba(16,24,40,.04),0 8px 24px rgba(16,24,40,.04);
  --shadow-lg:0 10px 30px rgba(16,24,40,.10);
  --font:ui-sans-serif,system-ui,-apple-system,Segoe UI,Roboto,Helvetica,Arial,"Apple Color Emoji","Segoe UI Emoji";
  --mono:ui-monospace,SFMono-Regular,Consolas,monospace;
}
*{box-sizing:border-box} html,body{margin:0;padding:0}
body{font-family:var(--font);background:var(--bg);color:var(--text);line-height:1.45;-webkit-font-smoothing:antialiased}
a{color:inherit;text-decoration:none} button{font:inherit;color:inherit;background:none;border:0;padding:0;cursor:pointer}
input,select{font:inherit;color:inherit}
svg{display:block;width:100%;height:100%}
.skip-link{position:absolute;left:-9999px;top:auto;width:1px;height:1px;overflow:hidden}
.skip-link:focus{left:16px;top:16px;width:auto;height:auto;padding:10px 14px;background:#fff;border:2px solid var(--accent);border-radius:8px;z-index:1000}
.app-shell{display:flex;min-height:100vh}
.sidebar{width:264px;flex:0 0 264px;background:var(--bg-subtle);border-right:1px solid var(--line);display:flex;flex-direction:column;position:sticky;top:0;height:100vh;overflow-y:auto;overflow-x:hidden}
.sidebar-top{display:flex;align-items:center;justify-content:space-between;padding:22px 20px 18px}
.brand{display:inline-flex;align-items:center;gap:10px;font-weight:700;font-size:18px;letter-spacing:-0.01em;color:#1f2a44}
.brand-mark{width:28px;height:28px;color:var(--accent);display:inline-flex}
.brand-name{line-height:1}
.sidebar-workspace{padding:0 16px 14px}
.workspace-label{font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--muted-2);margin:0 0 8px 4px}
.workspace-pill{display:flex;align-items:center;gap:10px;padding:10px 12px;background:#fff;border:1px solid var(--line);border-radius:10px;box-shadow:0 1px 1px rgba(16,24,40,.02)}
.workspace-dot{width:8px;height:8px;border-radius:50%;background:#6c83f7;flex:0 0 auto}
.workspace-name{font-size:13px;font-weight:600;color:#344054;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sidebar-nav{padding:8px 12px 16px;display:flex;flex-direction:column;gap:18px}
.nav-group-label{font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#8b95a7;padding:0 10px;margin-bottom:6px}
.nav-group-items{display:flex;flex-direction:column;gap:2px}
.nav-item{display:flex;align-items:center;gap:10px;padding:9px 10px;border-radius:10px;color:#4b5b70;font-size:14px;font-weight:500;min-height:38px;border:1px solid transparent}
.nav-item:hover{background:#f0f4fa;color:#1f2a44}
.nav-item.active{background:var(--accent-soft);color:var(--accent-ink);border-color:#dde5ff}
.nav-item.is-soon .nav-label{color:#5f6f82}
.nav-icon{width:18px;height:18px;flex:0 0 18px;color:currentColor;opacity:.92}
.nav-label{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.nav-soon{font-size:10px;font-weight:700;letter-spacing:.02em;color:#7a8699;background:#f2f4f7;border:1px solid #e7eaf0;padding:2px 6px;border-radius:999px;line-height:1.2}
.sidebar-foot{margin-top:auto;padding:16px}
.sidebar-foot-card{background:#fff;border:1px solid var(--line);border-radius:12px;padding:14px}
.sidebar-foot-title{font-size:13px;font-weight:700;color:#24324a;margin-bottom:4px}
.sidebar-foot-text{font-size:12px;color:var(--muted);line-height:1.5}
.sidebar-scrim{display:none}

.app-main{flex:1;min-width:0;display:flex;flex-direction:column}
.topbar{height:68px;display:flex;align-items:center;justify-content:space-between;gap:16px;padding:0 28px;background:rgba(246,248,251,.86);backdrop-filter:saturate(120%) blur(10px);border-bottom:1px solid var(--line);position:sticky;top:0;z-index:20}
.topbar-left{display:flex;align-items:center;gap:14px;min-width:0}
.topbar-right{display:flex;align-items:center;gap:10px;margin-left:auto}
.breadcrumb{display:flex;align-items:center;gap:8px;font-size:14px;color:var(--muted);min-width:0}
.breadcrumb-root{color:#7b8698}
.breadcrumb-sep{color:#b2bccb}
.breadcrumb-current{color:#24324a;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.icon-btn{width:36px;height:36px;display:inline-flex;align-items:center;justify-content:center;border-radius:10px;border:1px solid transparent;color:#5f6f82;background:transparent}
.icon-btn:hover{background:#eef2f7;color:#24324a}
.icon-btn:focus-visible,.nav-item:focus-visible,.workspace-switcher:focus-visible,.user-trigger:focus-visible,.menu-link:focus-visible,.global-search-input:focus-visible,.btn:focus-visible{outline:2px solid #b9c7ff;outline-offset:2px}
.icon-btn svg{width:18px;height:18px}

.global-search{position:relative;display:flex;align-items:center;width:340px;max-width:34vw}
.global-search-icon{position:absolute;left:12px;width:16px;height:16px;color:#8a95a8;pointer-events:none}
.global-search-input{width:100%;height:38px;padding:8px 42px 8px 36px;border:1px solid var(--line);background:#fff;border-radius:10px;font-size:13px;color:var(--text)}
.global-search-input::placeholder{color:#98a3b5}
.global-search-input:disabled{background:#f9fafc;color:#98a3b5;cursor:not-allowed}
.kbd{position:absolute;right:10px;top:50%;transform:translateY(-50%);font-family:var(--font);font-size:11px;color:#8a95a8;border:1px solid #e3e7ee;border-bottom-width:2px;padding:1px 5px;border-radius:6px;background:#fbfcfe}

.menu-root{position:relative}
.workspace-switcher,.user-trigger{display:inline-flex;align-items:center;gap:10px;height:38px;padding:0 10px;border:1px solid var(--line);background:#fff;border-radius:10px}
.workspace-switcher:hover,.user-trigger:hover{background:#fafbfd;border-color:#d9e1ec}
.ws-icon,.ws-caret{width:16px;height:16px;color:#6b778c;display:inline-flex}
.ws-name{font-size:13px;font-weight:600;color:#344054;max-width:180px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.avatar{width:28px;height:28px;border-radius:999px;background:#e8eeff;color:#4a5fcf;display:inline-flex;align-items:center;justify-content:center;font-size:11px;font-weight:800;flex:0 0 auto}
.user-meta{display:flex;flex-direction:column;align-items:flex-start;line-height:1.15}
.user-name{font-size:13px;font-weight:600;color:#24324a;max-width:160px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.user-role{font-size:11px;color:var(--muted);text-transform:capitalize}
.menu-panel{position:absolute;top:calc(100% + 8px);left:0;min-width:280px;background:#fff;border:1px solid var(--line);border-radius:14px;box-shadow:var(--shadow-lg);padding:8px;display:none;z-index:40}
.menu-panel.open{display:block}
.menu-panel-right{left:auto;right:0}
.menu-panel-head{padding:10px 10px 8px;font-size:12px;font-weight:700;color:#6b778c;text-transform:uppercase;letter-spacing:.05em}
.menu-item{display:flex;gap:10px;align-items:flex-start;padding:10px;border-radius:10px}
.menu-item.is-static:hover{background:transparent}
.menu-item-dot{width:8px;height:8px;border-radius:50%;background:#6c83f7;margin-top:6px;flex:0 0 auto}
.menu-item-title{font-size:13px;font-weight:600;color:#24324a}
.menu-item-sub{font-size:12px;color:var(--muted);margin-top:2px;line-height:1.45}
.menu-note{padding:10px 10px 6px;font-size:12px;color:var(--muted);line-height:1.5;border-top:1px solid #eef1f5;margin-top:6px}
.menu-empty{padding:16px 10px 10px}
.menu-empty-title{font-size:13px;font-weight:600;color:#24324a}
.menu-empty-text{font-size:12px;color:var(--muted);margin-top:4px;line-height:1.5}
.menu-divider{height:1px;background:#eef1f5;margin:6px 4px}
.menu-link{display:flex;align-items:center;gap:10px;width:100%;padding:10px;border-radius:10px;font-size:13px;color:#344054;text-align:left}
.menu-link:hover{background:#f6f8fb}
.menu-link-danger{color:#c03545}
.menu-link-icon{width:16px;height:16px;display:inline-flex}

.page{padding:28px;max-width:1680px;width:100%}
.page-header{display:flex;align-items:flex-start;justify-content:space-between;gap:20px;margin-bottom:22px;flex-wrap:wrap}
.page-header-main{min-width:0}
.page-eyebrow{font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#7a869a;margin-bottom:8px}
.page-title{margin:0;font-size:30px;line-height:1.2;letter-spacing:-0.02em;color:#182235;font-weight:700}
.page-description{margin:8px 0 0;color:var(--muted);font-size:14px;max-width:760px}
.page-actions{display:flex;align-items:center;gap:10px;flex-wrap:wrap}

.btn{display:inline-flex;align-items:center;gap:8px;height:38px;padding:0 14px;border-radius:10px;border:1px solid var(--line-strong);background:#fff;font-size:13px;font-weight:600;color:#344054}
.btn:hover{background:#f9fafc}
.btn-primary{background:var(--accent);border-color:var(--accent);color:#fff}
.btn-primary:hover{background:#4563e6}
.btn-icon{width:16px;height:16px;display:inline-flex}

.grid-cards{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:16px;margin-bottom:20px}
.card{background:var(--surface);border:1px solid var(--line);border-radius:var(--radius);box-shadow:var(--shadow)}
.card-pad{padding:20px}
.kpi-label{font-size:13px;font-weight:600;color:#5f6f82;margin-bottom:10px}
.kpi-value{font-size:30px;line-height:1.1;font-weight:700;color:#182235;letter-spacing:-0.02em}
.kpi-meta{margin-top:10px;font-size:12px;color:var(--muted);display:flex;align-items:center;gap:8px;min-height:18px}
.kpi-meta .dot{width:6px;height:6px;border-radius:50%;background:#c7d1e0;flex:0 0 auto}

.content-grid{display:grid;grid-template-columns:2fr 1fr;gap:16px;margin-bottom:16px}
.section-card{background:var(--surface);border:1px solid var(--line);border-radius:var(--radius);box-shadow:var(--shadow);min-width:0}
.section-head{padding:18px 20px;border-bottom:1px solid #edf0f5;display:flex;align-items:flex-start;justify-content:space-between;gap:16px;flex-wrap:wrap}
.section-title{margin:0;font-size:16px;font-weight:700;color:#1f2a3d}
.section-sub{margin:5px 0 0;font-size:13px;color:var(--muted)}
.section-body{padding:20px}

.empty-state{padding:28px 20px;border:1px dashed #dbe3ef;border-radius:12px;background:#fbfcfe;text-align:center}
.empty-icon{width:40px;height:40px;margin:0 auto 12px;color:#7c8aa1;background:#f0f4fa;border-radius:12px;display:flex;align-items:center;justify-content:center;padding:10px}
.empty-title{font-size:14px;font-weight:700;color:#24324a;margin:0}
.empty-text{font-size:13px;color:var(--muted);margin:8px auto 0;max-width:520px;line-height:1.6}
.empty-actions{margin-top:14px;display:flex;justify-content:center;gap:10px;flex-wrap:wrap}

.table-wrap{width:100%;overflow:auto}
.table{width:100%;border-collapse:separate;border-spacing:0;min-width:640px}
.table th{text-align:left;padding:10px 12px;font-size:12px;font-weight:700;color:#6b778c;text-transform:uppercase;letter-spacing:.05em;border-bottom:1px solid #e9edf3;background:#fbfcfe}
.table td{padding:13px 12px;font-size:13px;color:#3f4d61;border-bottom:1px solid #eef1f5;vertical-align:middle}
.table tr:last-child td{border-bottom:0}
.table-empty{padding:22px 12px;text-align:center;color:var(--muted);font-size:13px}

.badge{display:inline-flex;align-items:center;gap:6px;padding:4px 9px;border-radius:999px;font-size:11px;font-weight:700;border:1px solid transparent}
.badge-neutral{background:#f3f5f8;color:#5f6f82;border-color:#e6e9ef}
.badge-warn{background:var(--warn-soft);color:#a35a00;border-color:#f6e3b8}
.badge-ok{background:var(--ok-soft);color:#1a7a50;border-color:#d2eadc}
.badge-soon{background:#f3f5ff;color:#5567c9;border-color:#dfe6ff}

.list{display:flex;flex-direction:column}
.list-item{display:flex;gap:12px;padding:14px 0;border-bottom:1px solid #eef1f5}
.list-item:last-child{border-bottom:0;padding-bottom:0}
.list-item:first-child{padding-top:0}
.list-dot{width:8px;height:8px;border-radius:50%;background:#cbd5e3;margin-top:6px;flex:0 0 auto}
.list-title{font-size:13px;font-weight:600;color:#24324a}
.list-meta{font-size:12px;color:var(--muted);margin-top:3px}

.stack{display:flex;flex-direction:column;gap:16px}
.split{display:grid;grid-template-columns:1fr 1fr;gap:16px}
.notice{padding:12px 14px;border-radius:10px;font-size:13px;line-height:1.6}
.notice-info{background:#f5f8ff;border:1px solid #dfe8ff;color:#445b9a}

.placeholder-wrap{max-width:920px}
.placeholder-card{padding:28px}

.toast-root{position:fixed;right:16px;bottom:16px;display:flex;flex-direction:column;gap:10px;z-index:100}
.toast{background:#1f2a3d;color:#fff;padding:12px 14px;border-radius:10px;box-shadow:var(--shadow-lg);font-size:13px;max-width:320px}
.sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,1,1);white-space:nowrap;border:0}
.mobile-only{display:none}
.input,select.input{height:38px;padding:8px 12px;border:1px solid #d7deea;border-radius:10px;background:#fff;font:inherit;font-size:14px;color:#1f2937;width:100%}
.input:focus,select.input:focus,textarea.input:focus{outline:2px solid #b9c7ff;outline-offset:1px;border-color:#9fb2f8}
textarea.input{min-height:84px;height:auto;resize:vertical}
.modal{border:0;padding:0;background:transparent;max-width:760px;width:calc(100% - 24px)}
.modal::backdrop{background:rgba(15,23,42,.35)}
.modal-card{background:#fff;border:1px solid #e6eaf1;border-radius:16px;box-shadow:0 20px 40px rgba(16,24,40,.18);overflow:hidden}
.modal-head{display:flex;justify-content:space-between;align-items:center;padding:18px 20px;border-bottom:1px solid #edf0f5}
.modal-head h2{margin:0;font-size:20px;color:#182235}
.modal-body{padding:20px}
.modal-foot{display:flex;justify-content:flex-end;gap:10px;padding:16px 20px;border-top:1px solid #edf0f5;background:#fbfcfe;flex-wrap:wrap}
.grid-form{display:grid;grid-template-columns:1fr 1fr;gap:14px}
.grid-form label,.field{display:flex;flex-direction:column;gap:6px;font-size:13px;font-weight:600;color:#425166}
.full{grid-column:1/-1}
.notice-error{background:#fef2f3;border:1px solid #f4c7cd;color:#b13a48}
.notice-ok{background:#ecf9f2;border:1px solid #cfe8d8;color:#1f7a55}
.row-actions{display:flex;gap:8px;flex-wrap:wrap}
.muted{color:var(--muted)}
@media (max-width:700px){.grid-form{grid-template-columns:1fr}}

@media (max-width: 1200px){
  .grid-cards{grid-template-columns:repeat(2,minmax(0,1fr))}
  .content-grid,.split{grid-template-columns:1fr}
  .global-search{width:260px}
  .user-meta{display:none}
}
@media (max-width: 900px){
  .mobile-only{display:inline-flex}
  .sidebar{position:fixed;left:0;top:0;bottom:0;height:auto;transform:translateX(-105%);transition:transform .18s ease;z-index:50;box-shadow:var(--shadow-lg)}
  .sidebar.open{transform:translateX(0)}
  .sidebar-scrim{display:block;position:fixed;inset:0;background:rgba(15,23,42,.28);opacity:0;pointer-events:none;transition:opacity .18s ease;z-index:40}
  .sidebar-scrim.open{opacity:1;pointer-events:auto}
  .topbar{padding:0 16px}
  .global-search{display:none}
  .page{padding:20px 16px}
  .workspace-switcher .ws-name{max-width:120px}
}
@media (max-width: 640px){
  .grid-cards{grid-template-columns:1fr}
  .page-title{font-size:26px}
  .workspace-switcher{padding:0 8px}
  .ws-name{display:none}
  .breadcrumb-root,.breadcrumb-sep{display:none}
  .page-header{margin-bottom:18px}
  .card-pad,.section-body{padding:16px}
  .section-head{padding:16px}
  .table{min-width:520px}
}

/* Floating assistant chat */
.chat-widget{position:fixed;right:22px;bottom:22px;z-index:900;display:flex;flex-direction:column;align-items:flex-end;gap:12px}
.chat-panel{width:min(380px,calc(100vw - 32px));height:min(520px,calc(100vh - 130px));background:#fff;border:1px solid var(--line);border-radius:16px;box-shadow:var(--shadow-lg);display:none;flex-direction:column;overflow:hidden}
.chat-panel.open{display:flex}
.chat-head{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:13px 14px;border-bottom:1px solid var(--line);background:var(--bg-subtle)}
.chat-title{font-weight:700;font-size:14px;color:#24324a}
.chat-sub{font-size:11px;color:var(--muted);margin-top:2px}
.chat-close{width:28px;height:28px;border-radius:8px;display:flex;align-items:center;justify-content:center;color:#667085;font-size:14px}
.chat-close:hover{background:#eef1f6}
.chat-body{flex:1;overflow-y:auto;padding:14px;display:flex;flex-direction:column;gap:10px;background:#fbfcfe}
.chat-msg{max-width:85%;padding:10px 12px;border-radius:12px;font-size:13px;line-height:1.55;white-space:pre-wrap;word-break:break-word}
.chat-msg.bot{background:#fff;border:1px solid var(--line);color:#24324a;align-self:flex-start;border-bottom-left-radius:4px}
.chat-msg.user{background:var(--accent);color:#fff;align-self:flex-end;border-bottom-right-radius:4px}
.chat-chips{display:flex;gap:6px;flex-wrap:wrap;padding:10px 14px 0;background:#fbfcfe}
.chat-chip{font-size:12px;padding:6px 10px;border:1px solid var(--line-strong);border-radius:999px;background:#fff;color:#425166}
.chat-chip:hover{background:var(--accent-soft);border-color:#dde5ff;color:var(--accent-ink)}
.chat-form{display:flex;gap:8px;padding:12px 14px;border-top:1px solid var(--line);background:#fff}
.chat-input{flex:1;height:38px;padding:8px 12px;border:1px solid var(--line-strong);border-radius:10px;font-size:13px;min-width:0}
.chat-input:focus{outline:2px solid #b9c7ff;outline-offset:1px}
.chat-send{height:38px;padding:0 14px;border-radius:10px;background:var(--accent);color:#fff;font-weight:600;font-size:13px}
.chat-fab{width:56px;height:56px;border-radius:50%;background:var(--accent);color:#fff;box-shadow:0 8px 24px rgba(79,110,247,.4);display:flex;align-items:center;justify-content:center;transition:transform .15s}
.chat-fab:hover{transform:scale(1.05)}
.chat-fab svg{width:24px;height:24px}
@media (max-width:640px){.chat-widget{right:14px;bottom:14px}.chat-panel{height:min(480px,calc(100vh - 110px))}}
`;

const APP_JS = `
(() => {
  const sidebar = document.getElementById('sidebar');
  const scrim = document.getElementById('sidebarScrim');
  const openBtn = document.getElementById('sidebarOpen');
  const closeBtn = document.getElementById('sidebarClose');
  function openSidebar() { sidebar && sidebar.classList.add('open'); scrim && scrim.classList.add('open'); openBtn && openBtn.setAttribute('aria-expanded','true'); }
  function closeSidebar() { sidebar && sidebar.classList.remove('open'); scrim && scrim.classList.remove('open'); openBtn && openBtn.setAttribute('aria-expanded','false'); }
  openBtn && openBtn.addEventListener('click', openSidebar);
  closeBtn && closeBtn.addEventListener('click', closeSidebar);
  scrim && scrim.addEventListener('click', closeSidebar);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeSidebar(); closeMenus(); } });

  const toggles = Array.from(document.querySelectorAll('[data-menu-toggle]'));
  function closeMenus(exceptId) {
    toggles.forEach((btn) => {
      const id = btn.getAttribute('data-menu-toggle');
      const panel = id ? document.getElementById(id) : null;
      if (!panel) return;
      if (exceptId && id === exceptId) return;
      panel.classList.remove('open');
      btn.setAttribute('aria-expanded','false');
    });
  }
  toggles.forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = btn.getAttribute('data-menu-toggle');
      const panel = id ? document.getElementById(id) : null;
      if (!panel) return;
      const willOpen = !panel.classList.contains('open');
      closeMenus(id);
      panel.classList.toggle('open', willOpen);
      btn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
    });
  });
  document.addEventListener('click', (e) => {
    const t = e.target;
    if (!(t instanceof Element)) return;
    if (t.closest('.menu-root')) return;
    closeMenus();
  });

  // Floating assistant chat: answers from the workspace's real data through the app API.
  const chatFab = document.getElementById('chatFab');
  const chatPanel = document.getElementById('chatPanel');
  const chatClose = document.getElementById('chatClose');
  const chatBody = document.getElementById('chatBody');
  const chatForm = document.getElementById('chatForm');
  const chatInput = document.getElementById('chatInput');
  function chatOpen(open) {
    if (!chatPanel) return;
    chatPanel.classList.toggle('open', open);
    chatFab && chatFab.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) chatInput && chatInput.focus();
  }
  chatFab && chatFab.addEventListener('click', () => chatOpen(!chatPanel.classList.contains('open')));
  chatClose && chatClose.addEventListener('click', () => chatOpen(false));
  function addMsg(text, who) {
    if (!chatBody) return;
    const d = document.createElement('div');
    d.className = 'chat-msg ' + (who || 'bot');
    d.textContent = text;
    chatBody.appendChild(d);
    chatBody.scrollTop = chatBody.scrollHeight;
  }
  async function chatApi(path) {
    const res = await fetch(path, { headers: { 'content-type': 'application/json' } });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data || data.ok === false) throw new Error((data && data.error && data.error.message) || 'Request failed');
    return data.data;
  }
  function chatMoney(c) { const n = Number(c); return Number.isFinite(n) ? '$' + (n / 100).toFixed(2) : '-'; }
  async function chatAnswer(text) {
    const q = text.toLowerCase();
    try {
      if (q.includes('low') || q.includes('reorder')) {
        const rows = await chatApi('/api/app/low-stock');
        addMsg(rows.length ? 'Low stock (' + rows.length + '):\\n' + rows.slice(0, 10).map(r => '- ' + r.name + ' (SKU ' + r.sku + '): on hand ' + r.on_hand + ', reorder point ' + r.reorder_point).join('\\n') : 'No low-stock products right now.', 'bot');
        return;
      }
      if (q.includes('purchase') || q.includes(' po') || q.startsWith('po') || q.includes('supplier order')) {
        const rows = await chatApi('/api/app/purchase-orders');
        const open = rows.filter(r => !['received', 'cancelled'].includes(String(r.status)));
        addMsg(open.length ? 'Open purchase orders (' + open.length + '):\\n' + open.slice(0, 10).map(r => '- ' + r.po_number + ' [' + r.status + ']').join('\\n') : 'No open purchase orders.', 'bot');
        return;
      }
      if (q.includes('sale') || q.includes('customer') || q.includes('order')) {
        const rows = await chatApi('/api/app/sales-orders');
        addMsg(rows.length ? 'Sales orders (' + rows.length + '):\\n' + rows.slice(0, 10).map(r => '- ' + r.so_number + ' [' + r.status + '] ' + (r.customer_name || 'Walk-in') + ' ' + chatMoney(r.total_cents)).join('\\n') : 'No sales orders yet.', 'bot');
        return;
      }
      if (q.includes('movement') || q.includes('stock')) {
        const rows = await chatApi('/api/app/stock-movements?limit=10');
        addMsg(rows.length ? 'Recent stock movements:\\n' + rows.slice(0, 10).map(r => '- ' + r.movement_type + ' ' + r.quantity + ' · ' + (r.name || r.product_id)).join('\\n') : 'No stock movements recorded.', 'bot');
        return;
      }
      if (q.includes('supplier')) {
        const rows = await chatApi('/api/app/suppliers');
        addMsg(rows.length ? 'Suppliers (' + rows.length + '):\\n' + rows.slice(0, 10).map(r => '- ' + r.name + ' (' + r.supplier_code + ')').join('\\n') : 'No suppliers yet.', 'bot');
        return;
      }
      if (q.includes('product')) {
        const rows = await chatApi('/api/app/products');
        addMsg(rows.length ? 'Products (' + rows.length + '):\\n' + rows.slice(0, 10).map(r => '- ' + r.name + ' (SKU ' + r.sku + ')').join('\\n') : 'No products yet.', 'bot');
        return;
      }
      await chatAskAi(text);
    } catch (err) {
      addMsg('Could not load data: ' + (err && err.message ? err.message : 'Request failed'), 'bot');
    }
  }
  // Free-form questions go to the AI assistant (company-scoped, read-only).
  const aiHistory = [];
  async function chatAskAi(text) {
    aiHistory.push({ role: 'user', content: text });
    while (aiHistory.length > 8) aiHistory.shift();
    try {
      const res = await fetch('/api/app/assistant', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ messages: aiHistory }) });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data || data.ok === false) throw new Error((data && data.error && data.error.message) || 'The AI assistant is not available.');
      const answer = String(data.data.answer || '').trim() || 'No answer returned.';
      aiHistory.push({ role: 'assistant', content: answer });
      addMsg(answer, 'bot');
    } catch (err) {
      aiHistory.pop();
      addMsg((err && err.message ? err.message : 'The AI assistant is not available.') + ' You can still ask about low stock, purchase orders, sales orders, stock movements, products or suppliers.', 'bot');
    }
  }

  chatForm && chatForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = (chatInput.value || '').trim();
    if (!text) return;
    addMsg(text, 'user');
    chatInput.value = '';
    chatAnswer(text);
  });
  Array.from(document.querySelectorAll('[data-chat-q]')).forEach((b) => b.addEventListener('click', () => {
    const map = { low: 'Which products are low stock?', po: 'Which purchase orders are open?', so: 'Show my sales orders', moves: 'Summarize recent stock movements' };
    const text = map[b.getAttribute('data-chat-q')] || b.textContent || '';
    addMsg(text, 'user');
    chatAnswer(text);
  }));

  const signOutBtn = document.getElementById('signOutBtn');
  signOutBtn && signOutBtn.addEventListener('click', async () => {
    signOutBtn.setAttribute('disabled', 'true');
    try {
      const res = await fetch('/api/auth/sign-out', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
      // Even if the API returns non-200, send user to sign-in.
      window.location.href = '/sign-in';
    } catch (_) {
      window.location.href = '/sign-in';
    }
  });
})();
`;

export function renderAppShell(opts: ShellOptions): string {
  const active = findNavItem(opts.pathname);
  const pageTitle = active?.label ?? opts.title;
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(pageTitle)} · Stockroom</title>
  <meta name="description" content="Stockroom inventory workspace.">
  <meta name="color-scheme" content="light">
  <style>${APP_CSS}</style>
</head>
<body>
  <a class="skip-link" href="#main-content">Skip to content</a>
  <div class="app-shell">
    ${sidebarHtml(opts.pathname, opts.workspace)}
    <div class="sidebar-scrim" id="sidebarScrim" aria-hidden="true"></div>
    <div class="app-main">
      ${topbarHtml(opts)}
      <main id="main-content" class="page" tabindex="-1">
        ${opts.content}
      </main>
    </div>
  </div>
  <div id="toast-root" class="toast-root" aria-live="polite" aria-atomic="true"></div>
  <div class="chat-widget" id="chatWidget">
    <div class="chat-panel" id="chatPanel" role="dialog" aria-label="Stockroom assistant">
      <div class="chat-head">
        <div>
          <div class="chat-title">Stockroom Assistant</div>
          <div class="chat-sub">Answers from your real workspace data · AI when configured</div>
        </div>
        <button class="chat-close" type="button" id="chatClose" aria-label="Close chat">✕</button>
      </div>
      <div class="chat-body" id="chatBody">
        <div class="chat-msg bot">Hi! Ask me anything about your workspace: stock, products, orders, suppliers or purchase orders. Quick chips use real data; free-form questions go to the AI assistant when it is configured.</div>
      </div>
      <div class="chat-chips">
        <button class="chat-chip" type="button" data-chat-q="low">Low stock</button>
        <button class="chat-chip" type="button" data-chat-q="po">Open POs</button>
        <button class="chat-chip" type="button" data-chat-q="so">Sales orders</button>
        <button class="chat-chip" type="button" data-chat-q="moves">Movements</button>
      </div>
      <form class="chat-form" id="chatForm">
        <input class="chat-input" id="chatInput" placeholder="Ask about your inventory..." autocomplete="off" aria-label="Ask the assistant">
        <button class="chat-send" type="submit">Send</button>
      </form>
    </div>
    <button class="chat-fab" type="button" id="chatFab" aria-label="Open assistant chat" aria-expanded="false">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M21 12a8 8 0 0 1-8 8H5l-2 2V12a8 8 0 0 1 8-8h2a8 8 0 0 1 8 8Z"/><path d="M8 11h8M8 15h5"/></svg>
    </button>
  </div>
  <script>${APP_JS}</script>
</body>
</html>`;
}

export function renderComingSoonPage(item: NavItem): string {
  return `<div class="placeholder-wrap">
    <div class="page-header">
      <div class="page-header-main">
        <div class="page-eyebrow">${esc(item.group)}</div>
        <h1 class="page-title">${esc(item.label)}</h1>
        <p class="page-description">${esc(item.description || "This section is planned for Stockroom Inventory.")} This page is not available yet.</p>
      </div>
      <div class="page-actions">
        <span class="badge badge-soon">Coming soon</span>
      </div>
    </div>
    <div class="card placeholder-card">
      <div class="empty-state" role="status" aria-live="polite">
        <div class="empty-icon" aria-hidden="true">${icon(item.icon)}</div>
        <h2 class="empty-title">${esc(item.label)} is coming soon</h2>
        <p class="empty-text">This navigation item is included to show the planned Stockroom Inventory workspace structure. The feature has not been implemented in Phase 3, so no sample data or actions are shown here.</p>
        <div class="empty-actions">
          <a class="btn btn-primary" href="/app/dashboard">Go to dashboard</a>
        </div>
      </div>
    </div>
  </div>`;
}

export function renderAccessDeniedPage(user: AppUser): string {
  const name = user.name?.trim() || user.email;
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Access required · Stockroom</title>
  <style>${APP_CSS}</style>
</head>
<body>
  <main class="page" style="max-width:760px;margin:40px auto;">
    <div class="card card-pad">
      <div class="page-eyebrow">Access required</div>
      <h1 class="page-title" style="font-size:28px;">No authorized workspace</h1>
      <p class="page-description">Signed in as ${esc(name)} (${esc(user.email)}), but this account does not have an active organization membership for Stockroom Inventory.</p>
      <div class="notice notice-info" style="margin-top:18px;">Ask a workspace administrator to invite this account to an organization, then sign in again. Access is based on your authenticated organization membership.</div>
      <div style="margin-top:20px;display:flex;gap:10px;flex-wrap:wrap;">
        <a class="btn" href="/">Home</a>
        <button class="btn btn-primary" id="signOutBtn" type="button">Sign out</button>
      </div>
    </div>
  </main>
  <script>${APP_JS}</script>
</body>
</html>`;
}

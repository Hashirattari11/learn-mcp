# STEP21 Owner Acceptance Testing

Staging URL: **NOT AVAILABLE (deployment blocked)**

## Once staging is deployed
Use the deployed staging URL and test:
- Landing page loads (mobile/desktop)
- Sign up / sign in / sign out / protected routes
- Dashboard loads real data (no fake metrics)
- Products CRUD/archive
- Stock levels/movements/low stock
- Suppliers CRUD
- Purchase orders create/view/status
- Reorder flow
- Analytics (real inventory counts only)
- AI Assistant (graceful unavailable unless model configured)
- MCP Tools page; `/mcp` auth challenge
- Team/Settings

## Current blocker
Cloudflare free-tier D1 database limit prevented creating Step 21 staging D1; staging not deployed.

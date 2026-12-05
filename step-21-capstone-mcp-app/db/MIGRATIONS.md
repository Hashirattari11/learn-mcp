# Database Migrations (Step 21)

Apply in this order on a fresh Neon database (never on production without a verified recovery point):

1. `001_base.sql` - `company_settings` + RLS.
2. `002_inventory_3nf.sql` - suppliers, products, stock, movements, purchase orders/items (3NF) + RLS.
3. `003_seed_two_companies.sql` - dev/test seed only (two sample companies).
4. `004_sales_orders.sql` - customers, sales orders/items + RLS.
5. `005_billing.sql` - company billing, checkout sessions, Stripe events, audit + RLS + webhook lookup functions.
6. `006_sales_order_payments.sql` - sales-order payment fields + payment sessions + RLS + lookup function.
7. `007_better_auth.sql` - Better Auth tables (user, session, account, organization, member, invitation, OAuth, jwks, verification).

## Running

- `npm run db:migrate` uses `scripts/migrate.ts` with `DEV_NEON_MIGRATIONS_URL` / `NEON_URL` (owner-role connection, never the runtime role). Migrations are tracked in `mcp_migrations` and skipped when already applied.
- The runtime Worker uses `stockroom_app_test` (NO-BYPASSRLS) and never runs migrations.

## Verification

- 007 was replayed on a fresh empty database (`step21_repro_test`, created and deleted afterwards): all 15 auth tables were created successfully.
- 001-006 were applied to the Step 21 staging database and verified (RLS enabled+forced, constraints, functions, grants).
- A full 001-007 replay on another fresh database is recommended in CI when a migrations connection string is available.

## Recovery

- Migrations are additive. For a bad migration, use a Neon point-in-time restore on the Step 21 branch (owner action) rather than editing data by hand.
- Never use `neondb_owner` as the application runtime role.

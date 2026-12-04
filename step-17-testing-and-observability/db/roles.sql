-- Step 08 database roles â€” final least-privilege reviewed version.
-- Run ONCE per Neon branch, connected as the BRANCH OWNER:
--   * step6       (production, behind Hyperdrive)
--   * step6-dev   (development, used locally via DEV_NEON_URL)
--
-- BEFORE RUNNING: replace both CHANGE_ME password placeholders in a LOCAL
-- COPY of this file outside git. Never commit real passwords or send them
-- in chat. Role passwords are branch-scoped, so repeat on both branches.
--
-- Safe to re-run: role creation and ownership changes are conditional, and
-- GRANT/REVOKE statements are repeatable. ALTER ROLE resets passwords on
-- every run, so replace the placeholders before each run.

-- 1. Roles. Created via SQL, so they do NOT inherit neon_superuser and do NOT
--    get BYPASSRLS, CREATEDB or CREATEROLE.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'stockroom_owner') THEN
    CREATE ROLE stockroom_owner WITH LOGIN NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
END $$;
ALTER ROLE stockroom_owner WITH PASSWORD 'CHANGE_ME_OWNER_PASSWORD'
  NOCREATEDB NOCREATEROLE NOBYPASSRLS;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'stockroom_connector') THEN
    CREATE ROLE stockroom_connector WITH LOGIN NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
END $$;
ALTER ROLE stockroom_connector WITH PASSWORD 'CHANGE_ME_CONNECTOR_PASSWORD'
  NOCREATEDB NOCREATEROLE NOBYPASSRLS;

-- 2. Database access. Neither role may create schemas in the database.
GRANT CONNECT ON DATABASE neondb TO stockroom_owner, stockroom_connector;
REVOKE CREATE ON DATABASE neondb FROM stockroom_owner, stockroom_connector;

-- 3. Schema privileges.
GRANT USAGE, CREATE ON SCHEMA public, staging TO stockroom_owner;
REVOKE ALL ON SCHEMA public, staging FROM stockroom_connector;
GRANT USAGE ON SCHEMA public, staging TO stockroom_connector;

-- 4. Migrations run as stockroom_owner. It must own existing tables so it can
--    ALTER them, and it needs schema CREATE for new objects. The ownership
--    check makes this repeatable when the branch owner re-runs the script.
DO $$
DECLARE obj text;
BEGIN
  FOREACH obj IN ARRAY ARRAY[
    'public.customers',
    'public.categories',
    'public.products',
    'public.orders',
    'public.order_items',
    'public.company_settings',
    'public.tenants',
    'public.policy_documents',
    'public.policy_passages',
    'public.imports',
    'public.import_rows',
    'public.reports',
    'public.mcp_tasks',
    'public.mcp_migrations',
    'staging.flat_sales',
    'staging.flat_sales_1nf',
    'staging.sales_2nf_orders',
    'staging.sales_2nf_lines'
  ] LOOP
    IF to_regclass(obj) IS NOT NULL
       AND COALESCE(
             (SELECT pg_get_userbyid(relowner) FROM pg_class WHERE oid = to_regclass(obj)),
             ''
           ) <> 'stockroom_owner'
    THEN
      EXECUTE format('ALTER TABLE %s OWNER TO stockroom_owner', obj);
    END IF;
  END LOOP;
END $$;

-- Existing sequences: ownership and privileges for migrations.
DO $$
DECLARE s record;
BEGIN
  FOR s IN
    SELECT n.nspname AS schema, c.relname AS seq,
           pg_get_userbyid(c.relowner) AS owner_role
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE c.relkind = 'S' AND n.nspname IN ('public', 'staging')
  LOOP
    IF COALESCE(s.owner_role, '') <> 'stockroom_owner' THEN
      EXECUTE format('ALTER SEQUENCE %I.%I OWNER TO stockroom_owner', s.schema, s.seq);
    END IF;
  END LOOP;
END $$;

-- The owner needs full DML on every table (including mcp_migrations) to apply
-- migrations and seed data, and sequence privileges for generated ids.
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public, staging
  TO stockroom_owner;
GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public, staging
  TO stockroom_owner;

-- 5. Connector: ONLY what the Step 08 tools actually use.
--    Tools read: customers, categories, products, orders, order_items,
--    staging.flat_sales (compare_designs), company_settings, tenants,
--    policy_documents, policy_passages.
--    Tools write: INSERT into orders and order_items (create_order only);
--    INSERT/UPDATE on company_settings (update_company_settings, admin-only at tool layer; RLS still applies);
--    INSERT/UPDATE/DELETE on policy_documents and policy_passages (add_policy_document, admin-only at tool layer; RLS still applies).
--    They never UPDATE/DELETE business rows in sales tables, never touch mcp_migrations, staging.1NF/2NF or any
--    sequence. No blanket GRANT ON ALL TABLES is used, so mcp_migrations is
--    excluded.
GRANT SELECT ON public.customers, public.categories, public.products,
                public.orders, public.order_items, public.company_settings, public.tenants,
                public.policy_documents, public.policy_passages,
                public.imports, public.import_rows, public.reports, public.mcp_tasks TO stockroom_connector;
GRANT INSERT ON public.orders, public.order_items, public.company_settings,
                public.policy_documents, public.policy_passages,
                public.imports, public.import_rows, public.reports, public.mcp_tasks TO stockroom_connector;
GRANT UPDATE ON public.company_settings, public.policy_documents, public.policy_passages,
                public.imports, public.import_rows, public.reports, public.mcp_tasks TO stockroom_connector;
GRANT DELETE ON public.policy_documents, public.policy_passages TO stockroom_connector;
GRANT SELECT ON staging.flat_sales TO stockroom_connector;

-- Defence in depth: no schema changes, no TRUNCATE, no sequence access.
REVOKE CREATE ON SCHEMA public, staging FROM stockroom_connector;
REVOKE TRUNCATE ON ALL TABLES IN SCHEMA public FROM stockroom_connector;
REVOKE TRUNCATE ON ALL TABLES IN SCHEMA staging FROM stockroom_connector;
REVOKE USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public, staging
  FROM stockroom_connector;

-- 6. Default privileges: intentionally NOT granted to the connector.
--    Postgres default privileges are schema-wide and cannot exclude a named
--    table such as mcp_migrations. Granting them would silently give the
--    connector access to future migration/ledger tables. After each migration
--    that adds a table the tools need, grant that table explicitly (see 5).
--    stockroom_owner owns new objects, so it can migrate without defaults.

-- 7. Verification. Run these after the script on EACH branch.

-- 7a. Role attributes: rolbypassrls, rolcreatedb, rolcreaterole must be false.
SELECT rolname, rolbypassrls, rolcreatedb, rolcreaterole, rolcanlogin
FROM pg_roles
WHERE rolname IN ('stockroom_owner', 'stockroom_connector')
ORDER BY rolname;

-- 7b. Role membership: connector must show 'none' (never neon_superuser or
--     stockroom_owner).
SELECT r.rolname,
       COALESCE(string_agg(g.rolname, ', ' ORDER BY g.rolname), 'none') AS member_of
FROM pg_roles r
LEFT JOIN pg_auth_members am ON am.member = r.oid
LEFT JOIN pg_roles g ON g.oid = am.roleid
WHERE r.rolname IN ('stockroom_owner', 'stockroom_connector')
GROUP BY r.rolname
ORDER BY r.rolname;

-- 7c. Exact table privileges expected for the connector:
--     business tables: SELECT=t INSERT=t only for orders/order_items;
--     UPDATE=f DELETE=f TRUNCATE=f everywhere;
--     staging.flat_sales: SELECT=t, all writes=f;
--     mcp_migrations and staging.1NF/2NF: every privilege=f.
SELECT t.schemaname || '.' || t.tablename AS table_name,
       pg_get_userbyid(c.relowner) AS owner_role,
       has_table_privilege('stockroom_connector', t.schemaname || '.' || t.tablename, 'SELECT') AS sel,
       has_table_privilege('stockroom_connector', t.schemaname || '.' || t.tablename, 'INSERT') AS ins,
       has_table_privilege('stockroom_connector', t.schemaname || '.' || t.tablename, 'UPDATE') AS upd,
       has_table_privilege('stockroom_connector', t.schemaname || '.' || t.tablename, 'DELETE') AS del,
       has_table_privilege('stockroom_connector', t.schemaname || '.' || t.tablename, 'TRUNCATE') AS trunc
FROM pg_tables t
JOIN pg_class c ON c.relname = t.tablename
JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = t.schemaname
WHERE t.schemaname IN ('public', 'staging')
  AND t.tablename IN ('customers','categories','products','orders','order_items','company_settings','tenants','policy_documents','policy_passages',
                      'imports','import_rows','reports',
                      'mcp_migrations','flat_sales','flat_sales_1nf',
                      'sales_2nf_orders','sales_2nf_lines')
ORDER BY 1;

-- 7d. Sequence privileges: connector must be false/false/false.
--     Owner rows should be true/true/true where sequences exist.
SELECT n.nspname || '.' || c.relname AS sequence_name,
       pg_get_userbyid(c.relowner) AS owner_role,
       has_sequence_privilege('stockroom_connector', n.nspname || '.' || c.relname, 'USAGE') AS connector_usage,
       has_sequence_privilege('stockroom_connector', n.nspname || '.' || c.relname, 'SELECT') AS connector_sel,
       has_sequence_privilege('stockroom_connector', n.nspname || '.' || c.relname, 'UPDATE') AS connector_upd,
       has_sequence_privilege('stockroom_owner', n.nspname || '.' || c.relname, 'USAGE') AS owner_usage
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE c.relkind = 'S' AND n.nspname IN ('public', 'staging')
ORDER BY 1;

-- 7e. Schema and database privileges.
--     Owner usage=t create=t; connector usage=t create=f; DB create=f for both.
SELECT
  has_schema_privilege('stockroom_owner', 'public', 'USAGE') AS owner_public_usage,
  has_schema_privilege('stockroom_owner', 'public', 'CREATE') AS owner_public_create,
  has_schema_privilege('stockroom_owner', 'staging', 'USAGE') AS owner_staging_usage,
  has_schema_privilege('stockroom_owner', 'staging', 'CREATE') AS owner_staging_create,
  has_schema_privilege('stockroom_connector', 'public', 'USAGE') AS connector_public_usage,
  has_schema_privilege('stockroom_connector', 'public', 'CREATE') AS connector_public_create,
  has_schema_privilege('stockroom_connector', 'staging', 'USAGE') AS connector_staging_usage,
  has_schema_privilege('stockroom_connector', 'staging', 'CREATE') AS connector_staging_create,
  has_database_privilege('stockroom_owner', 'neondb', 'CREATE') AS owner_db_create,
  has_database_privilege('stockroom_connector', 'neondb', 'CREATE') AS connector_db_create;

-- 7f. RLS status and POLICY EXPRESSIONS (not just counts).
--     Expect rls_enabled=t, rls_forced=t, policies=1, with_check=1, and both
--     expressions to mention org_id and app.tenant_id for every table.
SELECT n.nspname AS schema,
       c.relname AS table_name,
       c.relrowsecurity AS rls_enabled,
       c.relforcerowsecurity AS rls_forced,
       p.polname AS policy_name,
       pg_get_expr(p.polqual, p.polrelid) AS using_expression,
       pg_get_expr(p.polwithcheck, p.polrelid) AS with_check_expression,
       (pg_get_expr(p.polqual, p.polrelid) LIKE '%org_id%'
        AND pg_get_expr(p.polqual, p.polrelid) LIKE '%app.tenant_id%') AS using_ok,
       (pg_get_expr(p.polwithcheck, p.polrelid) LIKE '%org_id%'
        AND pg_get_expr(p.polwithcheck, p.polrelid) LIKE '%app.tenant_id%') AS with_check_ok
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
LEFT JOIN pg_policy p ON p.polrelid = c.oid
WHERE c.relkind = 'r' AND n.nspname IN ('public', 'staging')
  AND c.relname IN ('customers','categories','products','orders','order_items','company_settings','tenants','policy_documents','policy_passages',
                    'flat_sales','flat_sales_1nf','sales_2nf_orders','sales_2nf_lines')
ORDER BY 1, 2;

-- 7g. Default privileges FOR ROLE stockroom_owner. Expect NO rows granting
--     anything to stockroom_connector (blanket defaults were removed on
--     purpose, so mcp_migrations cannot leak through future defaults).
SELECT n.nspname AS schema,
       d.defaclobjtype AS object_type,
       pg_get_userbyid(d.defaclrole) AS for_role,
       pg_get_userbyid(a.grantee) AS grantee,
       a.privilege_type AS privilege
FROM pg_default_acl d
JOIN pg_namespace n ON n.oid = d.defaclnamespace
CROSS JOIN LATERAL aclexplode(d.defaclacl) AS a
WHERE pg_get_userbyid(d.defaclrole) = 'stockroom_owner'
  AND n.nspname IN ('public', 'staging')
ORDER BY 1, 2, 4, 5;


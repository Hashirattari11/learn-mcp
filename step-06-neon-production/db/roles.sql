-- Run this file ONCE with the Neon SQL Editor on EACH branch:
--   * step-06        (production, behind Hyperdrive)
--   * step-06-dev    (development, used locally)
-- Connect as the branch owner (for example neondb_owner).
--
-- Replace both CHANGE_ME placeholders with your own strong passwords BEFORE
-- running. Do not paste passwords into chat or commit this file with them.

CREATE ROLE stockroom_owner WITH LOGIN PASSWORD 'CHANGE_ME_OWNER_PASSWORD'
  NOCREATEDB NOCREATEROLE NOBYPASSRLS;

CREATE ROLE stockroom_connector WITH LOGIN PASSWORD 'CHANGE_ME_CONNECTOR_PASSWORD'
  NOCREATEDB NOCREATEROLE NOBYPASSRLS;

GRANT CONNECT ON DATABASE neondb TO stockroom_owner, stockroom_connector;
GRANT USAGE ON SCHEMA public, staging TO stockroom_owner, stockroom_connector;

-- The owner runs migrations, so it may create and change schema objects.
GRANT CREATE ON SCHEMA public, staging TO stockroom_owner;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public, staging TO stockroom_owner;

-- The connector may read and write business rows only. No CREATE, no
-- TRUNCATE (RLS does not apply to TRUNCATE), and no BYPASSRLS.
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO stockroom_connector;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA staging TO stockroom_connector;
REVOKE CREATE ON SCHEMA public, staging FROM stockroom_connector;
REVOKE TRUNCATE ON ALL TABLES IN SCHEMA public FROM stockroom_connector;
REVOKE TRUNCATE ON ALL TABLES IN SCHEMA staging FROM stockroom_connector;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO stockroom_connector;
ALTER DEFAULT PRIVILEGES IN SCHEMA staging
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO stockroom_connector;

-- Verify after running (both must be false):
-- SELECT rolname, rolbypassrls, rolcreatedb, rolcreaterole
-- FROM pg_roles WHERE rolname IN ('stockroom_owner','stockroom_connector');

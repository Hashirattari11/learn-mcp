# Step 03–18 D1 & Hyperdrive Read-Only Dependency Audit

**Date:** 2026-12-03  
**Scope:** All D1 databases and Hyperdrive configs referenced by Steps 03–18 wrangler configs, plus all D1/Hyperdrive resources currently present in the Cloudflare account (read-only audit).  
**Actions taken:** None. No resources created, deleted, modified, or overwritten.

## 1. Cloudflare account inventory (observed)

### D1 databases (`wrangler d1 list`)
| Name | ID | Created | num_tables | file_size | Observed |
|---|---|---|---:|---:|---|
| learn-mcp-step-18-staging-auth | 2670f5bf-f706-4f57-9ec0-ac5d7df42b35 | 2026-12-03T18:39:39Z | 0 | 266240 | Present |
| learn-mcp-step-18-auth | caa3c207-8135-444a-a029-ca1ba0c2bb29 | 2026-12-03T18:38:11Z | 0 | 266240 | Present |
| learn-mcp-step-17-auth | efb3e029-a44e-4e54-a008-7a08a8fea74a | 2026-12-03T17:51:14Z | 0 | 266240 | Present |
| learn-mcp-step-16-auth | ddde2ca5-4935-4b5d-92d2-3a2df2219f6e | 2026-12-03T12:08:39Z | 0 | 266240 | Present |
| learn-mcp-step-15-auth | 3d8a49da-0dea-4477-b83d-b3d1b7af7ce7 | 2026-12-03T11:19:46Z | 0 | 266240 | Present |
| learn-mcp-step-14-auth | a3dd372f-2051-46c2-83f6-999ba3ff47d5 | 2026-12-02T17:03:19Z | 0 | 266240 | Present |
| learn-mcp-step-13-auth | 8c326775-d50d-49ea-b3a5-684138798e9b | 2026-12-02T15:51:18Z | 0 | 266240 | Present |
| learn-mcp-step-12-auth | c6140f03-f470-4a61-9bb7-c6bfe741c524 | 2026-12-02T12:26:22Z | 0 | 266240 | Present |
| learn-mcp-step-11-auth | 9dcf7c51-8dce-4f80-a2e2-2d1a1c4bb1c8 | 2026-12-02T10:43:39Z | 0 | 266240 | Present |
| learn-mcp-step-10-auth | 9f95e1e7-96d0-4f3c-8b0b-5638c51a72ee | 2026-12-02T09:29:49Z | 0 | 266240 | Present |

### Hyperdrive configs (`wrangler hyperdrive list`)
| Name | ID | User | Host (pooler) | Caching | Observed |
|---|---|---|---|---|---|
| learn-mcp-step-10 | d906e0eaa9d6453bb3bb442bdb290fdc | neondb_owner | ep-plain-lake-be123f6w-pooler.c-9.us-east-2.aws.neon.tech | undefined | Present |
| learn-mcp-step-11 | 15fe8a3843c3495d87a913cccdea1d40 | stockroom_owner | ep-round-flower-bfu14ybr-pooler.c-5.us-west-2.aws.neon.tech | undefined | Present |
| learn-mcp-step-12-owner | a14c2ae0bdf540468bee6d462cd1bd2d | stockroom_owner | ep-super-cloud-berovdkr-pooler.c-9.us-east-2.aws.neon.tech | undefined | Present |
| learn-mcp-step-13 | 8179f8a0c92c411f9564c78df02fcc82 | stockroom_connector | ep-winter-shadow-bim1jebr-pooler.c-5.ap-southeast-1.aws.neon.tech | disabled | Present |
| learn-mcp-step-14 | 522222daf8ff44fdbf8b65e187e8515c | stockroom_connector | ep-curly-queen-bimg7kla-pooler.c-5.ap-southeast-1.aws.neon.tech | disabled | Present |
| learn-mcp-step-15 | 489a845e50d44902934f579a0e4cd9ce | neondb_owner | ep-dawn-base-bif3fp4e-pooler.c-5.ap-southeast-1.aws.neon.tech | undefined | Present |
| learn-mcp-step-16 | f90441ea64b24e6cbe733e43b9be6adf | stockroom_connector | ep-red-glitter-bil3qo59-pooler.c-5.ap-southeast-1.aws.neon.tech | undefined | Present |
| learn-mcp-step-17 | ab751e0d543f40128af52452c2fff88b | stockroom_connector | ep-withered-boat-binx2opt-pooler.c-5.ap-southeast-1.aws.neon.tech | undefined | Present |
| learn-mcp-step-18 | 0349ab08c7ad407ab00b9e7775e25b2c | stockroom_connector | ep-fancy-dust-bikotrwo-pooler.c-5.ap-southeast-1.aws.neon.tech | undefined | Present |
| learn-mcp-step-18-staging | ab765b1794ad42cd92bcf55b55cbca6d | stockroom_connector | ep-bold-moon-bibdz2fm-pooler.c-5.ap-southeast-1.aws.neon.tech | undefined | Present |

## 2. Step-by-step dependency audit (Steps 03–18)

| Step | D1 name/ID in config | D1 exists? | HD ID in config | HD exists? | Worker base URL health (2026-12-03) | Prod/Staging dependency | Data/backup note |
|---|---|---:|---|---:|---:|---|---|
| step-03-resources-and-prompts | None | N/A | None | N/A | Not checked (no D1/HD) | None | N/A |
| step-04-auth | `learn-mcp-step-04-auth` / `95d44192-3b68-4fcb-89a8-e7e0a07ec155` | **NO (missing)** | None | N/A | `/` 200, `/api/auth/ok` 500 | No | D1 missing; no verified backup found in repo |
| step-05-relational-databases | `learn-mcp-step-04-auth` / `REPLACE_WITH_YOUR_D1_DATABASE_ID` (placeholder) | N/A placeholder | N/A | N/A | `https://learn-mcp-step-05.hashirattari73.workers.dev/` 404 | No | Config placeholder; not a live bound resource |
| step-06-neon-production | placeholder D1 | N/A | `REPLACE_WITH_YOUR_HYPERDRIVE_ID` | N/A | `/` 404 | No | Config placeholders |
| step-07-multi-tenancy | `learn-mcp-step-04-auth` / `95d44192-3b68-4fcb-89a8-e7e0a07ec155` (shared with Step 04) | **NO** | `8f514b1831124295b2b38b1f0771bd3b` | **NO** | `/` 200, `/api/auth/ok` 500 | No | D1+HD missing; no verified backup found |
| step-08-semantic-search-pgvector | `learn-mcp-step-08-auth` / `f88055c5-5ceb-4c1d-9b09-e340135deaec` | **NO** | `2ead488fdc4e4a9dbe418c178d13e5bf` | **NO** | `/` 200, `/api/auth/ok` 500 | No | D1+HD missing; no verified backup found |
| step-09-generative-ui-mcp-apps | `learn-mcp-step-09-auth` / `67f1bd27-0c24-4a0b-b091-4a3c9b68da41` | **NO** | `7baa237563884a769d1712f7d9f61b77` | **NO** | `/` 200, `/api/auth/ok` 500 | No | D1+HD missing; no verified backup found |
| step-10-skills-over-mcp | `learn-mcp-step-10-auth` / `9f95e1e7-96d0-4f3c-8b0b-5638c51a72ee` | YES | `d906e0eaa9d6453bb3bb442bdb290fdc` | YES | `/` 200 | No (step-local) | D1 shows 0 tables/266240 bytes per wrangler; no backup verified |
| step-11-durable-objects | `learn-mcp-step-11-auth` / `9dcf7c51-8dce-4f80-a2e2-2d1a1c4bb1c8` | YES | `15fe8a3843c3495d87a913cccdea1d40` | YES | `/` 200 | No | Same as above |
| step-12-queues | `learn-mcp-step-12-auth` / `c6140f03-f470-4a61-9bb7-c6bfe741c524` | YES | `a14c2ae0bdf540468bee6d462cd1bd2d` | YES | `/` 200 | No | Same as above |
| step-13-cloudflare-workflows | `learn-mcp-step-13-auth` / `8c326775-d50d-49ea-b3a5-684138798e9b` | YES | `8179f8a0c92c411f9564c78df02fcc82` | YES | `/` 200 | No | Same as above |
| step-14-tasks | `learn-mcp-step-14-auth` / `a3dd372f-2051-46c2-83f6-999ba3ff47d5` | YES | `522222daf8ff44fdbf8b65e187e8515c` | YES | `/` 200 | No | Same as above |
| step-15-events | `learn-mcp-step-15-auth` / `3d8a49da-0dea-4477-b83d-b3d1b7af7ce7` | YES | `489a845e50d44902934f579a0e4cd9ce` | YES | `/` 200 | No | Same as above |
| step-16-security-hardening | `learn-mcp-step-16-auth` / `ddde2ca5-4935-4b5d-92d2-3a2df2219f6e` | YES | `f90441ea64b24e6cbe733e43b9be6adf` | YES | `/` 200 | No | Same as above |
| step-17-testing-and-observability | `learn-mcp-step-17-auth` / `efb3e029-a44e-4e54-a008-7a08a8fea74a` | YES | `ab751e0d543f40128af52452c2fff88b` | YES | `/` 200 | No | Same as above |
| step-18-deploy-and-test (prod) | `learn-mcp-step-18-auth` / `caa3c207-8135-444a-a029-ca1ba0c2bb29` | YES | `0349ab08c7ad407ab00b9e7775e25b2c` | YES | `/` 200, smoke PASS | **Production depends** | Step 18 prod; no backup verified |
| step-18-deploy-and-test (staging) | `learn-mcp-step-18-staging-auth` / `2670f5bf-f706-4f57-9ec0-ac5d7df42b35` | YES | `ab765b1794ad42cd92bcf55b55cbca6d` | YES | `/` 200, smoke PASS | **Staging depends** | Step 18 staging; no backup verified |

## 3. Missing/recovery-needed resources (BLOCKED)

| Step | Resource type | Missing name/ID | Referenced by config | Recovery plan (approved but blocked by limits) | Data |
|---|---|---|---|---|---|
| 04,07 | D1 | `learn-mcp-step-04-auth` / `95d44192-3b68-4fcb-89a8-e7e0a07ec155` | step-04, step-07 | Recreate D1, apply `db/schema.sql`, update step-04 & step-07 wrangler IDs, redeploy/verify | Unrecoverable without backup |
| 07 | Hyperdrive | `8f514b1831124295b2b38b1f0771bd3b` | step-07 | Recreate Hyperdrive to Neon `patient-surf-87080873` branch `step7-dev` (`br-restless-term-beppx2tp`), stockroom_connector, update config | Config only |
| 08 | D1 | `learn-mcp-step-08-auth` / `f88055c5-5ceb-4c1d-9b09-e340135deaec` | step-08 | Recreate D1, apply schema, update config, redeploy/verify | Unrecoverable without backup |
| 08 | Hyperdrive | `2ead488fdc4e4a9dbe418c178d13e5bf` | step-08 | Recreate Hyperdrive to Neon `step-08` (`br-broad-pine-be6ecmpe`) | Config only |
| 09 | D1 | `learn-mcp-step-09-auth` / `67f1bd27-0c24-4a0b-b091-4a3c9b68da41` | step-09 | Recreate D1, apply schema, update config, redeploy/verify | Unrecoverable without backup |
| 09 | Hyperdrive | `7baa237563884a769d1712f7d9f61b77` | step-09 | Recreate Hyperdrive to Neon `step-09` (`br-cool-haze-be8ms2rl`) | Config only |

## 4. Risk/constraint notes

- **Cloudflare limits:** D1 create failed with account/database limit; Hyperdrive account already has 10/10 configs. Recovery is BLOCKED unless limits increased or user gives explicit separate approval for specific deletions.
- **Do not delete without explicit approval:** Even resources that appear step-local or old must not be deleted without separate explicit user approval. Steps 10–17 workers responded 200 at base URL on 2026-12-03; deleting their D1/Hyperdrive could break them.
- **Shared D1:** Step 04 and Step 07 reference the same missing D1 ID/name. Recovery must handle this intentionally (shared replacement) with user awareness.
- **Backups:** No verified D1/Hyperdrive backups found in repo. Cloudflare D1 deleted-resource recovery not available through wrangler. Old D1 data should be treated as unrecoverable unless an external backup is verified.
- **Hyperdrive data:** Hyperdrive is a connection/config layer; actual data resides in Neon. Recreating Hyperdrive requires correct Neon branch/role credentials.

## 5. Recommendation

Keep all existing D1/Hyperdrive resources intact. Resolve Cloudflare account limits (upgrade/quota increase) or obtain a separate explicit approval listing exact resources to delete. After capacity is available, execute the approved recovery plan per resource with pre-creation verification, config-only updates to affected steps, redeploy, and health/auth checks.
# Step 05 — Relational Databases and Normal Forms with Neon

**Live `/mcp` URL:** _not deployed. No production URL has been invented._

## What was implemented

The Step 04 server keeps Better Auth and D1 for sign-in, companies and roles. The KV notes tools and the `NOTES` binding are removed; business data now lives in Neon Postgres.

- `src/db/client.ts` connects with `@neondatabase/serverless` (`neon(env.NEON_URL)`) — the driver the stack guide recommends for step 5. Hyperdrive arrives in step 6; no ORM is used.
- `db/migrations/001_staging.sql` … `004_3nf.sql` are numbered migrations that create the flat spreadsheet, then normalize it in three steps.
- `scripts/migrate.ts` applies the files in order and records them in `mcp_migrations`, so each runs once.
- `scripts/seed.ts` copies the demo company's data into your own organization id.
- Three read-only tools: `describe_schema`, `answer_business_question` (ten named questions), and `compare_designs`. All use fixed, reviewed, parameterized SQL scoped to `org_id` from the verified token; none accepts SQL text from the model.

## The normalization walkthrough

### The flat table (`staging.flat_sales`)

Each row is one order line, but it repeats `customer_name`, `customer_email`, `customer_city`, `product_name`, `category` and price. Some `product_names` cells contain two products separated by a comma. The demo data deliberately gives Karachi Foods two cities (Karachi and Hyderabad).

- **Update anomaly:** changing Karachi Foods' city means updating several rows; miss one and the customer has two cities.
- **Insert anomaly:** a new customer with no orders cannot be recorded — there is no order line to attach it to.
- **Delete anomaly:** deleting a customer's only order deletes the only copy of that customer's details.

### First normal form — `002_1nf.sql`

**Rule:** one value per cell, no repeating groups. `product_names` breaks it. The migration uses `unnest(string_to_array(product_names, ','))` to produce `staging.flat_sales_1nf` with one product per row and a composite key `(org_id, order_id, product_name)`.

### Second normal form — `003_2nf.sql`

**Rule:** every non-key column depends on the whole key. With key `(org_id, order_id, product_name)`, `order_date` and the customer details depend only on the order, while `category` depends only on the product. The migration splits order-level facts into `staging.sales_2nf_orders` and line facts into `staging.sales_2nf_lines`.

### Third normal form — `004_3nf.sql`

**Rule:** no column depends on another non-key column. `category` on a line depends on the product, and customer details depend on the customer. The final tables are `categories`, `customers`, `products`, `orders` and `order_items`.

`order_items.unit_price` is a copy kept **on purpose**: it is the price at the time of sale, which must not change when the catalog `list_price` changes. Karachi Foods' city is resolved with `mode()`, so each customer has one city.

**Every row is owned by `org_id`.** Primary keys are composite, e.g. `(org_id, order_id)`, and foreign keys include `org_id`, so no row can point at another company's row. `NOT NULL`, `CHECK`, `UNIQUE` and foreign-key constraints enforce the rules in the database.

### Entity relationship diagram

```mermaid
erDiagram
  CUSTOMERS ||--o{ ORDERS : "org_id + customer_id"
  CATEGORIES ||--o{ PRODUCTS : "org_id + category_id"
  PRODUCTS ||--o{ ORDER_ITEMS : "org_id + product_id"
  ORDERS ||--o{ ORDER_ITEMS : "org_id + order_id"

  CUSTOMERS {
    text org_id PK
    text customer_id PK
    text name
    text email
    text city
  }
  CATEGORIES {
    text org_id PK
    text category_id PK
    text name
  }
  PRODUCTS {
    text org_id PK
    text product_id PK
    text category_id FK
    text name
    numeric list_price
  }
  ORDERS {
    text org_id PK
    text order_id PK
    text customer_id FK
    date order_date
  }
  ORDER_ITEMS {
    text org_id PK
    text order_id PK
    text product_id PK
    integer quantity
    numeric unit_price
  }
```

## Verification already performed against Neon

With a pooled connection string supplied locally in the gitignored `.dev.vars`:

```
npm run db:migrate     # applied 001..004 in order, recorded in mcp_migrations
npm run db:seed        # copied demo data into SEED_ORG_ID
npm test               # 14 passed, including 3 live Neon tool tests
```

Observed data: 24 flat rows → 26 rows after 1NF; 5 customers, 2 categories, 4 products, 24 orders, 26 order items. Karachi Foods now has a single city (`Karachi`), and `monthly_revenue` returns real months and totals. `tests/live-neon.test.ts` skips itself automatically when `NEON_URL` is absent.

**Important implementation note:** `@neondatabase/serverless`'s `unsafe()` is for interpolating raw fragments inside a tagged template, not for executing raw SQL. The runner therefore splits each migration into single statements and executes them with `sql.query()`.

## What you must do manually from here

1. **Rotate the Neon password** that was pasted into the chat. A chat message is not a safe place for a credential; rotating is the only reliable fix. Put the new pooled connection string into `.dev.vars` yourself (gitignored), then re-run `npm test` if you want to re-verify.
2. `SEED_ORG_ID` currently holds a **local test organization id** created during verification. Replace it with your own signed-in organization id (from the D1 `member` table) and re-run `npm run db:seed` if you want your account to see the demo data.
3. For production later (not now), run `npx wrangler secret put NEON_URL` with your real value and apply the schema to your production Neon branch.
4. Deployment, client testing, screenshots, project defence, tagging and pushing remain manual.

## How to run and check

```powershell
npm install
npm run typecheck
npm test
npm run dev
```

`npm run db:migrate` and `npm run db:seed` require `NEON_URL` and are documented above.

## Manual client testing (after deployment)

Try in Claude and ChatGPT: "Explain the schema", "What was last month's revenue?", "Who are our best customers?", "Which products sold most?", and "Why did the old spreadsheet give Karachi Foods two cities?".

## Not done here

Deployment, live migration and smoke tests against Neon, screenshots, project defence, tagging and pushing are pending. No commits or deploys were made.

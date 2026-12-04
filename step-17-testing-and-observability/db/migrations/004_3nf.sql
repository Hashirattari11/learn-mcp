-- 004: Third normal form. No column depends on another non-key column.
-- `category` on a sales line depends on the product, not on the order line,
-- and customer details depend on the customer, not on the order. Each fact
-- now lives in one table. `order_items.unit_price` is a copy kept on purpose:
-- the price at the time of sale must not change when the catalog price does.
-- The company is in every key and every foreign key, so no row can point at
-- another company's row.

CREATE TABLE IF NOT EXISTS categories (
  org_id      text NOT NULL,
  category_id text NOT NULL,
  name        text NOT NULL CHECK (length(name) > 0),
  PRIMARY KEY (org_id, category_id),
  UNIQUE (org_id, name)
);

CREATE TABLE IF NOT EXISTS customers (
  org_id      text NOT NULL,
  customer_id text NOT NULL,
  name        text NOT NULL CHECK (length(name) > 0),
  email       text NOT NULL CHECK (length(email) > 0),
  city        text NOT NULL CHECK (length(city) > 0),
  PRIMARY KEY (org_id, customer_id),
  UNIQUE (org_id, email)
);

CREATE TABLE IF NOT EXISTS products (
  org_id      text NOT NULL,
  product_id  text NOT NULL,
  category_id text NOT NULL,
  name        text NOT NULL CHECK (length(name) > 0),
  list_price  numeric(12,2) NOT NULL CHECK (list_price > 0),
  PRIMARY KEY (org_id, product_id),
  UNIQUE (org_id, name),
  FOREIGN KEY (org_id, category_id) REFERENCES categories (org_id, category_id)
);

CREATE TABLE IF NOT EXISTS orders (
  org_id      text NOT NULL,
  order_id    text NOT NULL,
  customer_id text NOT NULL,
  order_date  date NOT NULL,
  PRIMARY KEY (org_id, order_id),
  FOREIGN KEY (org_id, customer_id) REFERENCES customers (org_id, customer_id)
);

CREATE TABLE IF NOT EXISTS order_items (
  org_id      text NOT NULL,
  order_id    text NOT NULL,
  product_id  text NOT NULL,
  quantity    integer NOT NULL CHECK (quantity > 0),
  unit_price  numeric(12,2) NOT NULL CHECK (unit_price > 0),
  PRIMARY KEY (org_id, order_id, product_id),
  FOREIGN KEY (org_id, order_id) REFERENCES orders (org_id, order_id),
  FOREIGN KEY (org_id, product_id) REFERENCES products (org_id, product_id)
);

INSERT INTO categories (org_id, category_id, name)
SELECT DISTINCT org_id, 'cat_' || substr(md5(category), 1, 12), category
FROM staging.sales_2nf_lines;

-- The flat spreadsheet gives Karachi Foods two cities. mode() keeps the
-- city that occurs most often, so the normalized customer has one fact.
INSERT INTO customers (org_id, customer_id, name, email, city)
SELECT org_id,
       'cus_' || substr(md5(customer_email), 1, 12),
       min(customer_name),
       customer_email,
       mode() WITHIN GROUP (ORDER BY customer_city)
FROM staging.sales_2nf_orders
GROUP BY org_id, customer_email;

-- A product can appear in a multi-product cell whose row has a category that
-- belongs to the other product. Pick one category per product deterministically.
INSERT INTO products (org_id, product_id, category_id, name, list_price)
SELECT l.org_id,
       'prd_' || substr(md5(l.product_name), 1, 12),
       'cat_' || substr(md5(min(l.category)), 1, 12),
       l.product_name,
       min(l.unit_price)
FROM staging.sales_2nf_lines l
GROUP BY l.org_id, l.product_name;

INSERT INTO orders (org_id, order_id, customer_id, order_date)
SELECT o.org_id,
       o.order_id,
       'cus_' || substr(md5(o.customer_email), 1, 12),
       o.order_date
FROM staging.sales_2nf_orders o;

INSERT INTO order_items (org_id, order_id, product_id, quantity, unit_price)
SELECT l.org_id,
       l.order_id,
       'prd_' || substr(md5(l.product_name), 1, 12),
       l.quantity,
       l.unit_price
FROM staging.sales_2nf_lines l;

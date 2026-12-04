-- 003: Second normal form. The composite key is (org_id, order_id, product_name).
-- Customer name, email, city and order_date depend only on part of that key
-- (the order), not on the product. Move them to an order-level table.

DROP TABLE IF EXISTS staging.sales_2nf_lines;
DROP TABLE IF EXISTS staging.sales_2nf_orders;

CREATE TABLE staging.sales_2nf_orders (
  org_id         text NOT NULL,
  order_id       text NOT NULL,
  order_date     date NOT NULL,
  customer_name  text NOT NULL,
  customer_email text NOT NULL,
  customer_city  text NOT NULL,
  PRIMARY KEY (org_id, order_id)
);

CREATE TABLE staging.sales_2nf_lines (
  org_id       text NOT NULL,
  order_id     text NOT NULL,
  product_name text NOT NULL,
  category     text NOT NULL,
  unit_price   numeric(12,2) NOT NULL,
  quantity     integer NOT NULL,
  PRIMARY KEY (org_id, order_id, product_name),
  FOREIGN KEY (org_id, order_id) REFERENCES staging.sales_2nf_orders (org_id, order_id)
);

INSERT INTO staging.sales_2nf_orders
  (org_id, order_id, order_date, customer_name, customer_email, customer_city)
SELECT DISTINCT org_id, order_id, order_date, customer_name, customer_email, customer_city
FROM staging.flat_sales_1nf;

INSERT INTO staging.sales_2nf_lines
  (org_id, order_id, product_name, category, unit_price, quantity)
SELECT org_id, order_id, product_name, category, unit_price, quantity
FROM staging.flat_sales_1nf;

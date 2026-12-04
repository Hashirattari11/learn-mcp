-- 002: First normal form. A cell must hold one value and there must be no
-- repeating groups. `product_names` holds "Wireless Scanner, Label Printer"
-- on some rows, so we split it into one row per product.

DROP TABLE IF EXISTS staging.flat_sales_1nf;

CREATE TABLE staging.flat_sales_1nf (
  org_id         text NOT NULL,
  order_id       text NOT NULL,
  order_date     date NOT NULL,
  customer_name  text NOT NULL,
  customer_email text NOT NULL,
  customer_city  text NOT NULL,
  product_name   text NOT NULL,
  category       text NOT NULL,
  unit_price     numeric(12,2) NOT NULL,
  quantity       integer NOT NULL,
  PRIMARY KEY (org_id, order_id, product_name)
);

INSERT INTO staging.flat_sales_1nf
  (org_id, order_id, order_date, customer_name, customer_email, customer_city,
   product_name, category, unit_price, quantity)
SELECT s.org_id, s.order_id, s.order_date, s.customer_name, s.customer_email,
       s.customer_city, trim(p.product_name), s.category, s.unit_price, s.quantity
FROM staging.flat_sales s
CROSS JOIN LATERAL unnest(string_to_array(s.product_names, ',')) AS p(product_name);

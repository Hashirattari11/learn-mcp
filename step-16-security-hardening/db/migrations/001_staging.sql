-- 001: the messy spreadsheet. One row per order line, with customer and
-- product facts repeated on every row, and a few cells holding several
-- products. These repetitions are deliberate: they create the update, insert
-- and delete anomalies demonstrated in NOTES.md.

CREATE SCHEMA IF NOT EXISTS staging;

CREATE TABLE IF NOT EXISTS staging.flat_sales (
  org_id         text NOT NULL,
  order_id       text NOT NULL,
  order_date     date NOT NULL,
  customer_name  text NOT NULL,
  customer_email text NOT NULL,
  customer_city  text NOT NULL,
  product_names  text NOT NULL,
  category       text NOT NULL,
  unit_price     numeric(12,2) NOT NULL CHECK (unit_price > 0),
  quantity       integer NOT NULL CHECK (quantity > 0)
);

INSERT INTO staging.flat_sales
  (org_id, order_id, order_date, customer_name, customer_email, customer_city,
   product_names, category, unit_price, quantity)
VALUES
  ('org_demo','o-1001','2026-01-05','Karachi Foods','ali@karachifoods.example','Karachi','Wireless Scanner','Hardware',189.00,2),
  ('org_demo','o-1002','2026-01-19','Lahore Traders','sara@lahoretraders.example','Lahore','Label Printer','Hardware',240.00,1),
  ('org_demo','o-1003','2026-02-03','Karachi Foods','ali@karachifoods.example','Karachi','Wireless Scanner, Label Printer','Hardware',189.00,1),
  ('org_demo','o-1004','2026-02-14','Islamabad Mart','omar@islamabadmart.example','Islamabad','Thermal Paper Rolls','Supplies',18.50,10),
  ('org_demo','o-1005','2026-02-28','Lahore Traders','sara@lahoretraders.example','Lahore','Barcode Labels','Supplies',32.00,5),
  ('org_demo','o-1006','2026-03-07','Quetta Distributors','hina@quetta.example','Quetta','Wireless Scanner','Hardware',189.00,3),
  -- Same customer, different city: an update anomaly in the flat table.
  ('org_demo','o-1007','2026-03-21','Karachi Foods','ali@karachifoods.example','Hyderabad','Thermal Paper Rolls','Supplies',18.50,8),
  ('org_demo','o-1008','2026-04-02','Peshawar Wholesale','bilal@peshawar.example','Peshawar','Label Printer','Hardware',240.00,2),
  ('org_demo','o-1009','2026-04-18','Karachi Foods','ali@karachifoods.example','Karachi','Barcode Labels','Supplies',32.00,12),
  ('org_demo','o-1010','2026-05-04','Lahore Traders','sara@lahoretraders.example','Lahore','Wireless Scanner','Hardware',179.00,1),
  ('org_demo','o-1011','2026-05-22','Islamabad Mart','omar@islamabadmart.example','Islamabad','Label Printer','Hardware',240.00,1),
  ('org_demo','o-1012','2026-06-09','Quetta Distributors','hina@quetta.example','Quetta','Barcode Labels','Supplies',32.00,7),
  ('org_demo','o-1013','2026-06-25','Karachi Foods','ali@karachifoods.example','Karachi','Wireless Scanner','Hardware',179.00,2),
  ('org_demo','o-1014','2026-07-11','Peshawar Wholesale','bilal@peshawar.example','Peshawar','Thermal Paper Rolls','Supplies',18.50,20),
  ('org_demo','o-1015','2026-07-29','Lahore Traders','sara@lahoretraders.example','Lahore','Barcode Labels','Supplies',32.00,9),
  ('org_demo','o-1016','2026-08-06','Islamabad Mart','omar@islamabadmart.example','Islamabad','Wireless Scanner','Hardware',179.00,2),
  ('org_demo','o-1017','2026-08-20','Karachi Foods','ali@karachifoods.example','Karachi','Label Printer','Hardware',235.00,1),
  ('org_demo','o-1018','2026-09-03','Quetta Distributors','hina@quetta.example','Quetta','Thermal Paper Rolls','Supplies',18.50,15),
  ('org_demo','o-1019','2026-09-17','Lahore Traders','sara@lahoretraders.example','Lahore','Wireless Scanner, Barcode Labels','Hardware',179.00,2),
  ('org_demo','o-1020','2026-10-05','Peshawar Wholesale','bilal@peshawar.example','Peshawar','Wireless Scanner','Hardware',179.00,4),
  ('org_demo','o-1021','2026-10-22','Islamabad Mart','omar@islamabadmart.example','Islamabad','Thermal Paper Rolls','Supplies',18.50,12),
  ('org_demo','o-1022','2026-11-08','Karachi Foods','ali@karachifoods.example','Karachi','Barcode Labels','Supplies',32.00,6),
  ('org_demo','o-1023','2026-11-19','Quetta Distributors','hina@quetta.example','Quetta','Label Printer','Hardware',235.00,2),
  ('org_demo','o-1024','2026-12-04','Lahore Traders','sara@lahoretraders.example','Lahore','Thermal Paper Rolls','Supplies',18.50,25);

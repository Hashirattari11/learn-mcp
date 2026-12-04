-- Step 21 Phase 1: deterministic seed data for two companies (dev/test only).
-- Overlapping product names/SKUs are intentional to test tenant isolation.

BEGIN;

INSERT INTO company_settings (org_id, company_name, reorder_review_day, default_currency, approval_threshold_cents)
VALUES
  ('org_acme', 'Acme Retail', 'Monday', 'USD', 50000),
  ('org_north', 'Northwind Supply', 'Wednesday', 'USD', 75000)
ON CONFLICT (org_id) DO NOTHING;

-- Suppliers
INSERT INTO suppliers (org_id, supplier_id, supplier_code, name, contact_email, phone, terms_note, lead_time_days)
VALUES
  ('org_acme',  '11111111-1111-4111-8111-111111111111', 'SUP-ACME-001', 'Acme Paper Co', 'orders@acmepaper.test', '555-0101', 'Net 30. Ships in 3 days.', 3),
  ('org_acme',  '11111111-1111-4111-8111-111111111112', 'SUP-ACME-002', 'Bright Office', 'hello@brightoffice.test', '555-0102', 'Net 15. Fragile items.', 5),
  ('org_north', '22222222-2222-4222-8222-222222222221', 'SUP-NORTH-001', 'North Paper Co', 'orders@northpaper.test', '555-0201', 'Net 30. Bulk discounts.', 4),
  ('org_north', '22222222-2222-4222-8222-222222222222', 'SUP-NORTH-002', 'Summit Office', 'hello@summitoffice.test', '555-0202', 'Net 15. Return within 14 days.', 6)
ON CONFLICT DO NOTHING;

-- Products (overlapping names/SKU patterns across orgs)
INSERT INTO products (org_id, product_id, supplier_id, sku, name, category, unit_cost_cents, reorder_point, reorder_qty)
VALUES
  ('org_acme',  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', '11111111-1111-4111-8111-111111111111', 'SKU-PAPER-A4', 'A4 Paper Ream', 'paper', 450, 20, 50),
  ('org_acme',  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2', '11111111-1111-4111-8111-111111111112', 'SKU-PEN-BLK', 'Black Pen Box', 'stationery', 300, 10, 30),
  ('org_acme',  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3', '11111111-1111-4111-8111-111111111112', 'SKU-TAPE-CLR', 'Clear Tape', 'stationery', 200, 15, 40),
  ('org_north', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', '22222222-2222-4222-8222-222222222221', 'SKU-PAPER-A4', 'A4 Paper Ream', 'paper', 500, 25, 60),
  ('org_north', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2', '22222222-2222-4222-8222-222222222222', 'SKU-PEN-BLK', 'Black Pen Box', 'stationery', 320, 12, 25),
  ('org_north', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3', '22222222-2222-4222-8222-222222222222', 'SKU-LABEL-WHT', 'White Labels', 'shipping', 700, 8, 20)
ON CONFLICT DO NOTHING;

-- Stock levels
INSERT INTO inventory_stock (org_id, stock_id, product_id, location, on_hand, reserved)
VALUES
  ('org_acme',  '33333333-3333-4333-8333-333333333331', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'main', 12, 2),
  ('org_acme',  '33333333-3333-4333-8333-333333333332', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2', 'main', 40, 0),
  ('org_acme',  '33333333-3333-4333-8333-333333333333', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3', 'main', 5, 1),
  ('org_north', '44444444-4444-4444-8444-444444444441', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', 'main', 60, 0),
  ('org_north', '44444444-4444-4444-8444-444444444442', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2', 'main', 9, 1),
  ('org_north', '44444444-4444-4444-8444-444444444443', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3', 'main', 30, 0)
ON CONFLICT DO NOTHING;

-- Stock movements
INSERT INTO stock_movements (org_id, movement_id, product_id, movement_type, quantity, reference_type, reference_id, note, occurred_at)
VALUES
  ('org_acme',  '55555555-5555-4555-8555-555555555551', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'received', 50, 'purchase_order', 'aaaaaaaa-0000-4000-8000-000000000001', 'Initial stock', '2026-11-01T10:00:00Z'),
  ('org_acme',  '55555555-5555-4555-8555-555555555552', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'sold', -38, 'order', 'SO-ACME-1001', 'Retail orders', '2026-11-15T10:00:00Z'),
  ('org_north', '66666666-6666-4666-8666-666666666661', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2', 'received', 20, 'purchase_order', 'bbbbbbbb-0000-4000-8000-000000000001', 'Initial stock', '2026-11-02T10:00:00Z'),
  ('org_north', '66666666-6666-4666-8666-666666666662', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2', 'sold', -11, 'order', 'SO-NORTH-2001', 'Store orders', '2026-11-16T10:00:00Z')
ON CONFLICT DO NOTHING;

-- Purchase orders
INSERT INTO purchase_orders (org_id, po_id, supplier_id, po_number, status, ordered_at, expected_at, notes, created_by_user_id, approved_by_user_id)
VALUES
  ('org_acme',  'aaaaaaaa-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', 'PO-ACME-1001', 'received', '2026-10-28T09:00:00Z', '2026-11-01T09:00:00Z', 'Routine paper restock', 'user_acme_staff', 'user_acme_manager'),
  ('org_acme',  'aaaaaaaa-0000-4000-8000-000000000002', '11111111-1111-4111-8111-111111111112', 'PO-ACME-1002', 'draft', NULL, NULL, 'Pens and tape reorder', 'user_acme_staff', NULL),
  ('org_north', 'bbbbbbbb-0000-4000-8000-000000000001', '22222222-2222-4222-8222-222222222222', 'PO-NORTH-2001', 'approved', '2026-11-10T09:00:00Z', '2026-11-16T09:00:00Z', 'Pens restock', 'user_north_staff', 'user_north_manager'),
  ('org_north', 'bbbbbbbb-0000-4000-8000-000000000002', '22222222-2222-4222-8222-222222222221', 'PO-NORTH-2002', 'draft', NULL, NULL, 'Paper reorder', 'user_north_staff', NULL)
ON CONFLICT DO NOTHING;

INSERT INTO purchase_order_items (org_id, po_item_id, po_id, product_id, quantity, unit_cost_cents, received_quantity)
VALUES
  ('org_acme',  '77777777-7777-4777-8777-777777777771', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 50, 450, 50),
  ('org_acme',  '77777777-7777-4777-8777-777777777772', 'aaaaaaaa-0000-4000-8000-000000000002', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2', 30, 300, 0),
  ('org_acme',  '77777777-7777-4777-8777-777777777773', 'aaaaaaaa-0000-4000-8000-000000000002', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3', 40, 200, 0),
  ('org_north', '88888888-8888-4888-8888-888888888881', 'bbbbbbbb-0000-4000-8000-000000000001', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2', 25, 320, 0),
  ('org_north', '88888888-8888-4888-8888-888888888882', 'bbbbbbbb-0000-4000-8000-000000000002', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', 60, 500, 0)
ON CONFLICT DO NOTHING;

COMMIT;

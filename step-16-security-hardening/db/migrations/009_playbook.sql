-- 009: company playbook settings for Skills over MCP.
-- Plain data only; rendered into per-company skill as quoted data, never instructions.

ALTER TABLE company_settings
  ADD COLUMN IF NOT EXISTS playbook_sales_targets text,
  ADD COLUMN IF NOT EXISTS playbook_product_terms text,
  ADD COLUMN IF NOT EXISTS playbook_sign_off_steps text,
  ADD COLUMN IF NOT EXISTS playbook_updated_at timestamptz;

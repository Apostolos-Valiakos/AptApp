-- A product line's own discount, set in the booking dialog's products tab:
-- percent (the default) or a money amount off the line. total_price stays
-- what was charged (after this and the booking's discount), list_total the
-- line before any discount, so the dialog can show and edit both.
ALTER TABLE product_sales ADD COLUMN IF NOT EXISTS line_discount_type VARCHAR(10);
ALTER TABLE product_sales DROP CONSTRAINT IF EXISTS product_sales_line_discount_type;
ALTER TABLE product_sales ADD CONSTRAINT product_sales_line_discount_type CHECK (line_discount_type IS NULL OR line_discount_type IN ('percent', 'fixed'));
ALTER TABLE product_sales ADD COLUMN IF NOT EXISTS line_discount_value NUMERIC(10, 2);

-- 003: mandatory and unique item code (required by the vendors' price list)
ALTER TABLE products ADD COLUMN sku text NOT NULL;
CREATE UNIQUE INDEX products_sku_idx ON products (sku);

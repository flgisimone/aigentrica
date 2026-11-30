-- 004: «qty» becomes «stock», as in the rest of the code since 3.2.0
ALTER TABLE products RENAME COLUMN qty TO stock;

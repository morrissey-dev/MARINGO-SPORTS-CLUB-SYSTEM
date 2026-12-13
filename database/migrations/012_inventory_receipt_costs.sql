-- Part 18: capture the actual acquisition cost for each new store stock receipt.
-- Existing receipts and movements remain valid with NULL cost: historical purchase costs
-- were never recorded and must not be guessed or backfilled from selling prices.
ALTER TABLE stock_receipts
  ADD COLUMN unit_cost NUMERIC(12,2),
  ADD COLUMN total_cost NUMERIC(14,2),
  ADD CONSTRAINT stock_receipts_cost_pair_check CHECK (
    (unit_cost IS NULL AND total_cost IS NULL)
    OR (unit_cost IS NOT NULL AND total_cost IS NOT NULL
        AND unit_cost > 0 AND total_cost = unit_cost * quantity)
  );

ALTER TABLE store_stock_movements
  ADD COLUMN unit_cost NUMERIC(12,2),
  ADD COLUMN total_cost NUMERIC(14,2),
  ADD CONSTRAINT store_stock_movements_cost_pair_check CHECK (
    (unit_cost IS NULL AND total_cost IS NULL)
    OR (unit_cost IS NOT NULL AND total_cost IS NOT NULL
        AND unit_cost > 0 AND total_cost = unit_cost * abs(quantity_delta))
  );

COMMENT ON COLUMN stock_receipts.unit_cost IS
  'Actual purchase cost per received unit in KSh; NULL for historical receipts before Part 18.';
COMMENT ON COLUMN stock_receipts.total_cost IS
  'Exact acquisition cost for the receipt quantity; NULL for historical receipts before Part 18.';
COMMENT ON COLUMN store_stock_movements.unit_cost IS
  'Cost snapshot for a costed receipt movement; not the product selling price.';
COMMENT ON COLUMN store_stock_movements.total_cost IS
  'Total acquisition cost snapshot for a costed receipt movement.';
CREATE INDEX store_stock_receipts_item_date_idx ON stock_receipts(item_id,received_at DESC);

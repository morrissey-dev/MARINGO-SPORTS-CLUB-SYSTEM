-- Part 19: per-item demand, lead-time and replenishment policy parameters.
-- Existing catalogue stock is intentionally not assigned invented demand assumptions.
CREATE TABLE store_inventory_policies (
  item_id BIGINT PRIMARY KEY REFERENCES store_items(id) ON DELETE RESTRICT,
  policy_type TEXT NOT NULL CHECK (policy_type IN ('continuous','periodic')),
  average_daily_usage NUMERIC(12,4) NOT NULL CHECK (average_daily_usage >= 0),
  maximum_daily_usage NUMERIC(12,4) NOT NULL CHECK (maximum_daily_usage >= average_daily_usage),
  average_lead_time_days NUMERIC(8,2) NOT NULL CHECK (average_lead_time_days > 0),
  maximum_lead_time_days NUMERIC(8,2) NOT NULL CHECK (maximum_lead_time_days >= average_lead_time_days),
  target_stock_level INTEGER,
  review_interval_days INTEGER,
  annual_demand_units BIGINT,
  ordering_cost_ksh NUMERIC(14,2),
  annual_holding_cost_per_unit_ksh NUMERIC(14,2),
  last_reviewed_at TIMESTAMPTZ,
  created_by_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  updated_by_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (
    (policy_type='continuous' AND target_stock_level IS NULL
      AND review_interval_days IS NULL AND last_reviewed_at IS NULL)
    OR
    (policy_type='periodic' AND target_stock_level IS NOT NULL AND target_stock_level BETWEEN 1 AND 1000000
      AND review_interval_days IS NOT NULL AND review_interval_days BETWEEN 1 AND 365
      AND last_reviewed_at IS NOT NULL)
  ),
  CHECK (
    (annual_demand_units IS NULL AND ordering_cost_ksh IS NULL
      AND annual_holding_cost_per_unit_ksh IS NULL)
    OR
    (annual_demand_units IS NOT NULL AND annual_demand_units BETWEEN 1 AND 1000000000
      AND ordering_cost_ksh IS NOT NULL AND ordering_cost_ksh > 0
      AND annual_holding_cost_per_unit_ksh IS NOT NULL AND annual_holding_cost_per_unit_ksh > 0)
  )
);
CREATE INDEX store_inventory_policy_review_idx
  ON store_inventory_policies(last_reviewed_at,review_interval_days)
  WHERE policy_type='periodic';

COMMENT ON TABLE store_inventory_policies IS
  'Explicit per-product demand, lead-time and replenishment parameters. No defaults are inferred for legacy products.';
COMMENT ON COLUMN store_inventory_policies.average_daily_usage IS
  'Average historical demand in units per calendar day, entered by authorized staff.';
COMMENT ON COLUMN store_inventory_policies.maximum_daily_usage IS
  'Maximum observed daily demand used for the safety-stock calculation.';
COMMENT ON COLUMN store_inventory_policies.average_lead_time_days IS
  'Average supplier lead time in days.';
COMMENT ON COLUMN store_inventory_policies.maximum_lead_time_days IS
  'Maximum observed supplier lead time in days.';
COMMENT ON COLUMN store_inventory_policies.last_reviewed_at IS
  'Timestamp of the last completed periodic stock review; not a purchase-order timestamp.';

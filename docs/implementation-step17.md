# Implementation Part 17 — Deterministic Inventory Planning Calculators

**Status:** Implemented as a pure, tested calculation module. Not yet connected to database-backed inventory policies, API endpoints or the staff interface.

## Scope

Part 17 establishes reusable deterministic calculations from the Operations Research material. It does not change the existing store ledger, equipment workflows, inventory quantities or financial records.

## Calculations

### Buffer / safety stock

Uses the supplied class formula:

`(maximum daily usage × maximum lead time) − (average daily usage × average lead time)`

Inputs explicitly use units per day and days. The calculated value is retained for explanation; the operational whole-unit recommendation is rounded up. A negative result is capped at zero for a stock recommendation. Maximum assumptions cannot be below their respective averages.

### Reorder level

Uses:

`(average daily usage × average lead time) + safety stock`

The returned result includes the demand during lead time, safety-stock contribution, calculated level and whole-unit recommendation.

### Economic Order Quantity

Uses:

`EOQ = √((2 × annual demand × ordering cost) / annual holding cost per unit)`

The module returns the calculated EOQ to two decimal places and a whole-unit order recommendation rounded up. Purchase cost is excluded from this basic EOQ formula; quantity-discount comparisons require a separate total-cost calculation and approved purchase-cost inputs.

### Periodic review

Supports the replenishment-to-target concept from the notes:

`order quantity = max(0, target stock level − inventory position)`

The caller is responsible for defining inventory position consistently, including any reserved or on-order quantities relevant to the club's policy.

### ABC analysis

Calculates annual consumption value as:

`annual demand × unit cost`

Products are sorted by descending consumption value. The default cumulative thresholds are 80% for A and 95% for B; both can be configured. The product that crosses a threshold remains in the higher-priority class. Equal-value items are ordered by product ID for repeatable results. Currency multiplication and percentages use integer arithmetic to avoid floating-point money errors.

## Explicitly deferred

- Database persistence of usage, lead-time, order-cost and holding-cost assumptions.
- Purchase orders, suppliers and goods-receipt costing.
- Automatic reorder alerts and procurement approvals.
- Probabilistic demand and service-level calculations.
- JIT policy enforcement.
- FIFO, LIFO, weighted-average and FEFO transaction valuation.
- Batch/serial traceability and ABC cost allocation.

These require schema and operational-policy work beyond a calculation-only foundation.

## Verification

Run:

```powershell
npm test --workspace server
```

The focused tests cover both buffer-stock examples in the notes, reorder level, EOQ, periodic review, ABC sorting/classification, boundary handling, invalid assumptions and zero-consumption catalogues.

**Implementation principle:** This module makes calculations available to later services without changing existing stock balances or claiming a product should be reordered before the necessary operational inputs are configured.

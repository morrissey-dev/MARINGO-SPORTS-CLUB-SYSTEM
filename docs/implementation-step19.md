# Implementation Part 19 — Inventory Policies and Replenishment Recommendations

**Status:** Implemented on a feature branch. Database-backed parameters and live calculations are available through authenticated staff endpoints and the Store workspace.

## Product-level policy parameters

Each active product can have one explicit policy:
- **Continuous review:** average and maximum daily usage, average and maximum supplier lead time, and optional EOQ cost inputs.
- **Periodic review:** the same demand and lead-time parameters, a target stock level, and a review interval in days.

No policy is created automatically for existing catalogue items. Usage, lead time, target stock and cost assumptions must be entered by authorized staff.

## Mathematical calculations

Safety stock:

`B = max(0, U_{max} × L_{max} - U_{avg} × L_{avg})`

The operational quantity is rounded up to a whole unit.

Reorder point:

`ROP = U_{avg} × L_{avg} + B`

The reorder point is also rounded up to a whole unit.

Economic Order Quantity (when all three inputs are supplied):

`EOQ = sqrt((2DS)/H)`

where `D` is annual demand, `S` is ordering cost per order, and `H` is annual holding cost per unit. The recommended batch is rounded up to a whole unit.

Periodic replenishment:

`Q = max(0, T - I)`

where `T` is the configured target stock level and `I` is the current available quantity. The application does not currently record open purchase orders or reservations, so available quantity is the inventory position used by this calculation.

## Live recommendations

The Store workspace displays each configured item's:
- Available quantity.
- Calculated safety stock and reorder point.
- EOQ batch quantity when all EOQ inputs are configured.
- Reorder status for continuous review.
- Next review date, due status and target replenishment quantity for periodic review.

For continuous review, crossing the reorder point without EOQ inputs produces an alert but does not invent a batch quantity. For periodic review, the application calculates the current top-up quantity and allows an authorized staff member to record a review once its interval has elapsed.

Recording a review updates only the policy's review timestamp and audit log. It does not create a purchase order, receipt or stock movement.

## Authorization and audit

- `ADM` and `MGT` can create or update product policies.
- `ADM`, `STO`, `MGT` and `FIN` can view planning results.
- `ADM`, `STO` and `MGT` can record a due periodic review.
- Mutations require the existing same-origin and CSRF protections.
- Policy changes and completed periodic reviews are written to `audit_logs`.
- Database constraints independently enforce valid policy types, nonnegative usage, consistent maximum assumptions, valid review intervals and complete EOQ input sets.

## Data integrity

Migration `013_inventory_policies.sql` is additive. It creates one optional policy row per product and does not rewrite stock quantities, sales, receipts, returns, refunds or historical financial records. Existing products remain unconfigured until staff enter their assumptions.

## Verification

The implementation includes unit tests for input validation, decimal precision, safety stock, reorder points, EOQ, periodic target replenishment and review due dates. The PostgreSQL integration scenario exercises policy creation, live recommendations and periodic review recording.

Run:

```powershell
npm.cmd test --workspace server
npm.cmd run test:integration --workspace server
npm.cmd run build --workspace client
```

## Current limits

- Available stock is used as inventory position because purchase orders and reservations are not yet recorded.
- EOQ is calculated only when annual demand, ordering cost and annual holding cost per unit are all supplied.
- The system calculates recommendations but does not place orders or contact suppliers.
- Probabilistic service-level models, automated procurement, supplier lead-time learning and stock valuation are separate future capabilities.

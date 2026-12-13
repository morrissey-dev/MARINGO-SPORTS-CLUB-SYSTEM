# Implementation Part 18 — Costed Store Stock Receipts

**Status:** Implemented as an additive database and application change. New receipts capture acquisition cost. This does not yet calculate weighted-average inventory value or cost of goods sold.

## Purpose

The existing store receipt workflow recorded the product, quantity, delivery reference and receiving staff member, but not the purchase cost. This prevented later inventory valuation from being grounded in recorded acquisition costs.

Part 18 captures the actual purchase unit cost and the exact total acquisition cost for each new store stock receipt.

## Receipt workflow

The existing authenticated `POST /api/v1/store/stock-receipts` endpoint remains in place.

The request now requires:

```json
{
  "itemId": "12",
  "quantity": 5,
  "unitCost": "1250.50",
  "sourceReference": "DELIVERY-2026-01"
}
```

The server:
1. Validates a positive KSh unit cost with at most two decimal places.
2. Calculates total acquisition cost using integer cents.
3. Checks the total fits the database's `NUMERIC(14,2)` range.
4. Writes the receipt and its stock-movement cost snapshot.
5. Updates the stock balance.
6. Writes the audit record and idempotency response.

All operations remain in the existing PostgreSQL transaction. The browser cannot submit an authoritative total cost.

Example: 5 units × KSh 1,250.50 = KSh 6,252.50.

The product's catalogue unit price remains the selling price. Purchase unit cost is stored separately and must not overwrite it.

## Database migration

The additive migration `012_inventory_receipt_costs.sql` adds:
- `stock_receipts.unit_cost`
- `stock_receipts.total_cost`
- `store_stock_movements.unit_cost`
- `store_stock_movements.total_cost`

The database checks that cost fields are either both NULL or both present and internally consistent with the receipt/movement quantity.

### Historical records

Existing receipts and movements retain NULL cost values because earlier versions did not record purchase costs. The migration deliberately does not infer acquisition cost from catalogue selling prices or fabricate historical values.

## Interface

The Store workspace's Receive stock form now requires **Purchase unit cost, KSh**. The recent movement ledger displays unit cost and total cost when available. Older movements display a dash.

## Security and transaction behavior

- Existing `ADM` and `STO` role restrictions remain.
- Existing same-origin and CSRF protections remain.
- Existing idempotency-key behavior remains.
- Cost validation and stock changes happen server-side.
- No stock quantities are changed by this migration.
- No existing sale, return, refund or equipment records are rewritten.

## Verification

The server unit tests cover normalized unit costs, total-cost calculation, invalid/zero costs, fractional quantities, supported monetary limits, and transactional cost persistence.

The PostgreSQL HTTP integration scenario now records a costed receipt and verifies the returned unit and total cost. The repository CI also runs the complete backend suite, frontend production build and isolated PostgreSQL integration checks.

## Explicitly deferred

This implementation captures purchase costs; it does not yet:
- Calculate moving weighted-average inventory valuation.
- Record cost of goods sold on completed sale lines.
- Reverse cost of goods sold for resellable returns.
- Value existing opening stock whose acquisition cost is unknown.
- Implement FIFO/LIFO/FEFO costing or supplier management.

Those features require a separate costing design and careful treatment of legacy stock so that the system never invents historical costs.

**Guiding rule:** Acquisition cost and selling price are different facts. Preserve both separately and only report inventory valuation when the underlying stock quantity has a defensible cost basis.

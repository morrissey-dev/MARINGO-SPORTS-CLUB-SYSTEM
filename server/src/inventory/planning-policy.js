import { InputError } from '../members/validation.js';

const fail = (code, message) => new InputError(code, message);
const MAX_INPUT = 1_000_000_000;

function planningNumber(value, field, { allowZero = false } = {}) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value > MAX_INPUT ||
      (allowZero ? value < 0 : value <= 0)) {
    throw fail('INVALID_PLANNING_INPUT', `${field} must be a finite ${allowZero ? 'non-negative' : 'positive'} number no greater than ${MAX_INPUT}.`);
  }
  return value;
}

function roundTo(value, places = 6) {
  return Number(value.toFixed(places));
}

function wholeUnits(value) {
  if (value <= 0) return 0;
  const tolerance = Number.EPSILON * Math.max(1, Math.abs(value)) * 4;
  return Math.ceil(value - tolerance);
}

function validateUsageAndLeadTime({
  averageDailyUsage,
  maximumDailyUsage,
  averageLeadTimeDays,
  maximumLeadTimeDays
}) {
  const averageUsage = planningNumber(averageDailyUsage, 'Average daily usage', { allowZero: true });
  const maximumUsage = planningNumber(maximumDailyUsage, 'Maximum daily usage', { allowZero: true });
  const averageLead = planningNumber(averageLeadTimeDays, 'Average lead time in days');
  const maximumLead = planningNumber(maximumLeadTimeDays, 'Maximum lead time in days');

  if (maximumUsage < averageUsage || maximumLead < averageLead) {
    throw fail('INVALID_PLANNING_INPUT', 'Maximum usage and maximum lead time cannot be lower than their respective averages.');
  }
  return { averageUsage, maximumUsage, averageLead, maximumLead };
}

/**
 * Uses the Operations Research buffer-stock formula:
 * (maximum usage × maximum lead time) -
 * (average usage × average lead time).
 *
 * Usage is expressed in units per day and lead time in days.
 * Fractional calculated stock is rounded up for a whole-unit recommendation.
 */
export function calculateBufferStock(input) {
  const values = validateUsageAndLeadTime(input || {});
  const maximumDemand = values.maximumUsage * values.maximumLead;
  const averageDemand = values.averageUsage * values.averageLead;
  const calculated = Math.max(0, maximumDemand - averageDemand);
  if (!Number.isFinite(maximumDemand) || maximumDemand > MAX_INPUT) {
    throw fail('INVALID_PLANNING_INPUT', 'Buffer-stock result is outside the supported quantity range.');
  }

  return {
    maximumDemandDuringLeadTime: roundTo(maximumDemand),
    averageDemandDuringLeadTime: roundTo(averageDemand),
    calculatedBufferStock: roundTo(calculated),
    recommendedBufferStock: wholeUnits(calculated)
  };
}

/**
 * Reorder level = average usage during average lead time + safety stock.
 * Usage is expressed in units per day and lead time in days.
 */
export function calculateReorderLevel(input = {}) {
  const { averageDailyUsage, averageLeadTimeDays, safetyStock } = input || {};
  const usage = planningNumber(averageDailyUsage, 'Average daily usage', { allowZero: true });
  const lead = planningNumber(averageLeadTimeDays, 'Average lead time in days');
  const safety = planningNumber(safetyStock, 'Safety stock', { allowZero: true });
  const demandDuringLeadTime = usage * lead;
  const calculatedLevel = demandDuringLeadTime + safety;
  if (!Number.isFinite(calculatedLevel) || calculatedLevel > MAX_INPUT) {
    throw fail('INVALID_PLANNING_INPUT', 'Reorder-level result is outside the supported quantity range.');
  }

  return {
    averageDemandDuringLeadTime: roundTo(demandDuringLeadTime),
    safetyStock: roundTo(safety),
    calculatedReorderLevel: roundTo(calculatedLevel),
    recommendedReorderLevel: wholeUnits(calculatedLevel)
  };
}

/**
 * Deterministic Economic Order Quantity:
 * EOQ = sqrt((2 × annual demand × ordering cost) / annual holding cost per unit).
 *
 * Purchase cost is intentionally excluded from this calculation; it is not
 * part of the basic EOQ formula. Quantity is rounded up for ordering.
 */
export function calculateEconomicOrderQuantity(input = {}) {
  const { annualDemand, orderingCost, annualHoldingCostPerUnit } = input || {};
  const demand = planningNumber(annualDemand, 'Annual demand');
  const orderCost = planningNumber(orderingCost, 'Ordering cost');
  const holdingCost = planningNumber(annualHoldingCostPerUnit, 'Annual holding cost per unit');
  const quantity = Math.sqrt((2 * demand * orderCost) / holdingCost);

  if (!Number.isFinite(quantity) || quantity > MAX_INPUT) {
    throw fail('INVALID_PLANNING_INPUT', 'EOQ result is outside the supported quantity range.');
  }
  return {
    economicOrderQuantity: roundTo(quantity, 2),
    recommendedOrderQuantity: wholeUnits(quantity)
  };
}

/**
 * Periodic review replenishes inventory to a target level at each review.
 * Inventory position should already account for the quantities the caller
 * considers available, reserved and on order.
 */
export function calculatePeriodicReviewOrder(input = {}) {
  const { targetStockLevel, inventoryPosition } = input || {};
  const target = planningNumber(targetStockLevel, 'Target stock level', { allowZero: true });
  const position = planningNumber(inventoryPosition, 'Inventory position', { allowZero: true });
  const calculated = Math.max(0, target - position);

  return {
    targetStockLevel: roundTo(target),
    inventoryPosition: roundTo(position),
    calculatedOrderQuantity: roundTo(calculated),
    recommendedOrderQuantity: wholeUnits(calculated)
  };
}

function parseUnitCost(value) {
  if (typeof value !== 'string' || !/^(0|[1-9][0-9]{0,9})(?:[.][0-9]{1,2})?$/.test(value)) {
    throw fail('INVALID_UNIT_COST', 'Unit cost must be a positive KSh amount using digits and up to two decimal places.');
  }
  const normalized = value.includes('.') ? value.padEnd(value.indexOf('.') + 3, '0') : `${value}.00`;
  const [whole, fraction] = normalized.split('.');
  const cents = BigInt(whole) * 100n + BigInt(fraction);
  if (cents <= 0n) {
    throw fail('INVALID_UNIT_COST', 'Unit cost must be greater than zero.');
  }
  return { normalized, cents };
}

function formatCents(cents) {
  return `${cents / 100n}.${String(cents % 100n).padStart(2, '0')}`;
}

function percentage(value, total) {
  if (total === 0n) return 0;
  // Percentage rounded half-up to four decimal places, using integer arithmetic.
  const scaled = (value * 1_000_000n + total / 2n) / total;
  return Number(scaled) / 10_000;
}

function validateAbcThresholds(classAThreshold, classBThreshold) {
  const a = planningNumber(classAThreshold, 'Class A cumulative threshold');
  const b = planningNumber(classBThreshold, 'Class B cumulative threshold');
  if (a >= b || b > 100) {
    throw fail('INVALID_ABC_THRESHOLDS', 'ABC thresholds must satisfy 0 < Class A < Class B ≤ 100.');
  }
  return { a, b };
}

/**
 * Classifies products by annual consumption value (annual demand × unit cost).
 * The item that crosses a class boundary remains in the higher-priority class.
 * Equal-value products are ordered by productId for repeatable reports.
 */
export function classifyInventoryABC(items, options = {}) {
  const { classAThreshold = 80, classBThreshold = 95 } = options || {};
  if (!Array.isArray(items) || items.length > 10_000) {
    throw fail('INVALID_ABC_ITEMS', 'Provide an array of no more than 10,000 inventory items.');
  }
  const thresholds = validateAbcThresholds(classAThreshold, classBThreshold);
  const seen = new Set();
  const rows = items.map(item => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw fail('INVALID_ABC_ITEMS', 'Each ABC item must be an object.');
    }
    if (!['string', 'number'].includes(typeof item.productId)) {
      throw fail('INVALID_ABC_ITEMS', 'Every ABC item must have a unique product ID.');
    }
    const productId = String(item.productId ?? '').trim();
    if (!productId || productId.length > 100 || seen.has(productId)) {
      throw fail('INVALID_ABC_ITEMS', 'Every ABC item must have a unique product ID.');
    }
    seen.add(productId);
    const annualDemand = planningNumber(item.annualDemand, 'Annual demand', { allowZero: true });
    if (!Number.isSafeInteger(annualDemand)) {
      throw fail('INVALID_ABC_ITEMS', 'Annual demand must be a whole-unit quantity.');
    }
    const unitCost = parseUnitCost(item.unitCost);
    const annualConsumptionCents = BigInt(annualDemand) * unitCost.cents;
    return { productId, annualDemand, unitCost: unitCost.normalized, annualConsumptionCents };
  });

  rows.sort((left, right) => {
    if (left.annualConsumptionCents === right.annualConsumptionCents) {
      return left.productId.localeCompare(right.productId);
    }
    return left.annualConsumptionCents > right.annualConsumptionCents ? -1 : 1;
  });

  const totalCents = rows.reduce((sum, row) => sum + row.annualConsumptionCents, 0n);
  let cumulativeCents = 0n;
  const results = rows.map(row => {
    const cumulativeBefore = percentage(cumulativeCents, totalCents);
    cumulativeCents += row.annualConsumptionCents;
    const itemPercentage = percentage(row.annualConsumptionCents, totalCents);
    const cumulativePercentage = percentage(cumulativeCents, totalCents);
    let abcClass = 'C';
    if (totalCents > 0n) {
      if (cumulativeBefore < thresholds.a) abcClass = 'A';
      else if (cumulativeBefore < thresholds.b) abcClass = 'B';
    }
    return {
      productId: row.productId,
      annualDemand: row.annualDemand,
      unitCost: row.unitCost,
      annualConsumptionValue: formatCents(row.annualConsumptionCents),
      percentageOfTotal: itemPercentage,
      cumulativePercentage,
      abcClass
    };
  });

  return {
    classAThreshold: thresholds.a,
    classBThreshold: thresholds.b,
    totalAnnualConsumptionValue: formatCents(totalCents),
    items: results
  };
}

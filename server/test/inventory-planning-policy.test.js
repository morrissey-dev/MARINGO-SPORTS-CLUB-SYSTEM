import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateBufferStock,
  calculateReorderLevel,
  calculateEconomicOrderQuantity,
  calculatePeriodicReviewOrder,
  classifyInventoryABC
} from '../src/inventory/planning-policy.js';

test('buffer stock matches the maximum-demand calculation example', () => {
  const result = calculateBufferStock({
    maximumDailyUsage: 200,
    averageDailyUsage: 180,
    maximumLeadTimeDays: 6,
    averageLeadTimeDays: 5
  });
  assert.deepEqual(result, {
    maximumDemandDuringLeadTime: 1200,
    averageDemandDuringLeadTime: 900,
    calculatedBufferStock: 300,
    recommendedBufferStock: 300
  });
});

test('buffer stock preserves fractional calculation and rounds recommendation up', () => {
  const result = calculateBufferStock({
    maximumDailyUsage: 200,
    averageDailyUsage: 175,
    maximumLeadTimeDays: 6,
    averageLeadTimeDays: 4.5
  });
  assert.equal(result.calculatedBufferStock, 412.5);
  assert.equal(result.recommendedBufferStock, 413);
});

test('buffer stock rejects inconsistent maximum and average assumptions', () => {
  assert.throws(() => calculateBufferStock({
    maximumDailyUsage: 100,
    averageDailyUsage: 120,
    maximumLeadTimeDays: 6,
    averageLeadTimeDays: 5
  }), { code: 'INVALID_PLANNING_INPUT' });
});

test('reorder level adds safety stock to average demand during lead time', () => {
  assert.deepEqual(calculateReorderLevel({
    averageDailyUsage: 10,
    averageLeadTimeDays: 5,
    safetyStock: 20
  }), {
    averageDemandDuringLeadTime: 50,
    safetyStock: 20,
    calculatedReorderLevel: 70,
    recommendedReorderLevel: 70
  });
});

test('reorder level rounds a fractional unit recommendation up', () => {
  assert.equal(calculateReorderLevel({
    averageDailyUsage: 2.5,
    averageLeadTimeDays: 3,
    safetyStock: 1
  }).recommendedReorderLevel, 9);
});

test('EOQ matches the numerical example and recommends a whole-unit order', () => {
  assert.deepEqual(calculateEconomicOrderQuantity({
    annualDemand: 5000,
    orderingCost: 10,
    annualHoldingCostPerUnit: 5
  }), {
    economicOrderQuantity: 141.42,
    recommendedOrderQuantity: 142
  });
});

test('EOQ rejects zero holding cost and invalid demand', () => {
  assert.throws(() => calculateEconomicOrderQuantity({
    annualDemand: 5000,
    orderingCost: 10,
    annualHoldingCostPerUnit: 0
  }), { code: 'INVALID_PLANNING_INPUT' });
  assert.throws(() => calculateEconomicOrderQuantity({
    annualDemand: 0,
    orderingCost: 10,
    annualHoldingCostPerUnit: 5
  }), { code: 'INVALID_PLANNING_INPUT' });
});

test('periodic review replenishes to target stock and never recommends a negative order', () => {
  assert.equal(calculatePeriodicReviewOrder({
    targetStockLevel: 120,
    inventoryPosition: 75
  }).recommendedOrderQuantity, 45);
  assert.equal(calculatePeriodicReviewOrder({
    targetStockLevel: 100,
    inventoryPosition: 110
  }).recommendedOrderQuantity, 0);
});

test('ABC analysis sorts by annual consumption value and assigns A, B and C', () => {
  const result = classifyInventoryABC([
    { productId: 'C', annualDemand: 100, unitCost: '1' },
    { productId: 'A', annualDemand: 500, unitCost: '20.00' },
    { productId: 'B', annualDemand: 100, unitCost: '10.0' }
  ]);
  assert.equal(result.totalAnnualConsumptionValue, '11100.00');
  assert.deepEqual(result.items.map(item => [item.productId, item.annualConsumptionValue, item.abcClass]), [
    ['A', '10000.00', 'A'],
    ['B', '1000.00', 'B'],
    ['C', '100.00', 'C']
  ]);
});

test('ABC classification keeps the threshold-crossing item in the higher-priority class', () => {
  const result = classifyInventoryABC([
    { productId: 'first', annualDemand: 70, unitCost: '1.00' },
    { productId: 'second', annualDemand: 20, unitCost: '1.00' },
    { productId: 'third', annualDemand: 10, unitCost: '1.00' }
  ]);
  assert.deepEqual(result.items.map(item => item.abcClass), ['A', 'A', 'B']);
  assert.deepEqual(result.items.map(item => item.cumulativePercentage), [70, 90, 100]);
});

test('ABC analysis uses exact cents and handles a zero-consumption catalogue', () => {
  const result = classifyInventoryABC([
    { productId: 'zero-a', annualDemand: 0, unitCost: '0.10' },
    { productId: 'zero-b', annualDemand: 0, unitCost: '1.00' }
  ]);
  assert.equal(result.totalAnnualConsumptionValue, '0.00');
  assert.ok(result.items.every(item => item.abcClass === 'C' && item.percentageOfTotal === 0));
});

test('ABC analysis rejects duplicate products, invalid unit costs and thresholds', () => {
  assert.throws(() => classifyInventoryABC([
    { productId: 'A', annualDemand: 1, unitCost: '2.00' },
    { productId: 'A', annualDemand: 2, unitCost: '3.00' }
  ]), { code: 'INVALID_ABC_ITEMS' });
  assert.throws(() => classifyInventoryABC([
    { productId: 'A', annualDemand: 1, unitCost: 'KSh 2' }
  ]), { code: 'INVALID_UNIT_COST' });
  assert.throws(() => classifyInventoryABC([], { classAThreshold: 95, classBThreshold: 80 }), {
    code: 'INVALID_ABC_THRESHOLDS'
  });
});

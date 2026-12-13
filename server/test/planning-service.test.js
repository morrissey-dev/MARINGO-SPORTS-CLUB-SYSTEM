import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateInventoryPolicy,
  buildInventoryRecommendation
} from '../src/inventory/planning-service.js';

const continuous={
  policyType:'continuous',
  averageDailyUsage:1,
  maximumDailyUsage:2,
  averageLeadTimeDays:2,
  maximumLeadTimeDays:3,
  annualDemandUnits:365,
  orderingCostKsh:'100',
  annualHoldingCostPerUnitKsh:'20.00'
};

test('validates and normalizes continuous policy parameters and EOQ inputs',()=>{
  assert.deepEqual(validateInventoryPolicy(continuous),{
    policyType:'continuous',averageDailyUsage:1,maximumDailyUsage:2,
    averageLeadTimeDays:2,maximumLeadTimeDays:3,targetStockLevel:null,reviewIntervalDays:null,
    annualDemandUnits:365,orderingCostKsh:'100.00',annualHoldingCostPerUnitKsh:'20.00'
  });
});

test('validates periodic review target and interval',()=>{
  const result=validateInventoryPolicy({
    policyType:'periodic',averageDailyUsage:1.5,maximumDailyUsage:2,
    averageLeadTimeDays:2,maximumLeadTimeDays:3,targetStockLevel:120,reviewIntervalDays:7
  });
  assert.equal(result.targetStockLevel,120);
  assert.equal(result.reviewIntervalDays,7);
  assert.equal(result.annualDemandUnits,null);
  assert.throws(()=>validateInventoryPolicy({
    policyType:'periodic',averageDailyUsage:1,maximumDailyUsage:2,
    averageLeadTimeDays:2,maximumLeadTimeDays:3,targetStockLevel:120,reviewIntervalDays:7,
    annualDemandUnits:365,orderingCostKsh:'100.00',annualHoldingCostPerUnitKsh:'20.00'
  }),{code:'INVALID_POLICY'});
});

test('rejects inconsistent demand and lead-time assumptions',()=>{
  assert.throws(()=>validateInventoryPolicy({...continuous,maximumDailyUsage:0.5}),{code:'INVALID_POLICY'});
  assert.throws(()=>validateInventoryPolicy({...continuous,maximumLeadTimeDays:1}),{code:'INVALID_POLICY'});
});

test('rejects fractional stock targets, excessive precision and invalid intervals',()=>{
  assert.throws(()=>validateInventoryPolicy({...continuous,averageDailyUsage:0.00001}),{code:'INVALID_POLICY'});
  assert.throws(()=>validateInventoryPolicy({
    policyType:'periodic',averageDailyUsage:1,maximumDailyUsage:2,
    averageLeadTimeDays:2,maximumLeadTimeDays:3,targetStockLevel:12.5,reviewIntervalDays:7
  }),{code:'INVALID_POLICY'});
  assert.throws(()=>validateInventoryPolicy({
    policyType:'periodic',averageDailyUsage:1,maximumDailyUsage:2,
    averageLeadTimeDays:2,maximumLeadTimeDays:3,targetStockLevel:120,reviewIntervalDays:0
  }),{code:'INVALID_POLICY'});
});

test('EOQ parameters must be supplied as a complete set',()=>{
  assert.throws(()=>validateInventoryPolicy({...continuous,annualDemandUnits:365,orderingCostKsh:'100',annualHoldingCostPerUnitKsh:''}),{code:'INVALID_POLICY'});
});

test('rejects demand assumptions whose maximum lead-time demand exceeds the calculation range',()=>{
  assert.throws(()=>validateInventoryPolicy({...continuous,maximumDailyUsage:1_000_000,maximumLeadTimeDays:3650}),{code:'INVALID_POLICY'});
});

test('rejects EOQ inputs whose calculated batch exceeds the supported quantity range',()=>{
  assert.throws(()=>validateInventoryPolicy({
    ...continuous,annualDemandUnits:1_000_000_000,orderingCostKsh:'1000000000',
    annualHoldingCostPerUnitKsh:'0.01'
  }),{code:'INVALID_PLANNING_INPUT'});
});

test('continuous policy calculates safety stock, reorder point and EOQ batch',()=>{
  const row={id:'12',sku:'STICK-01',name:'Hockey stick',variant:null,active:true,available_qty:1,
    policy_type:'continuous',average_daily_usage:'1.0000',maximum_daily_usage:'2.0000',
    average_lead_time_days:'2.00',maximum_lead_time_days:'3.00',target_stock_level:null,
    review_interval_days:null,annual_demand_units:'365',ordering_cost_ksh:'100.00',
    annual_holding_cost_per_unit_ksh:'20.00',last_reviewed_at:null};
  const result=buildInventoryRecommendation(row,Date.parse('2026-12-13T00:00:00Z'));
  assert.equal(result.calculations.safetyStock,4);
  assert.equal(result.calculations.reorderLevel,6);
  assert.equal(result.calculations.reorderTriggered,true);
  assert.equal(result.calculations.eoq.recommendedOrderQuantity,61);
  assert.equal(result.calculations.recommendedOrderQuantity,61);
});

test('continuous policy does not invent an order quantity when EOQ inputs are absent',()=>{
  const row={id:'12',sku:'STICK-01',name:'Hockey stick',variant:null,active:true,available_qty:1,
    policy_type:'continuous',average_daily_usage:'1',maximum_daily_usage:'2',
    average_lead_time_days:'2',maximum_lead_time_days:'3',target_stock_level:null,
    review_interval_days:null,annual_demand_units:null,ordering_cost_ksh:null,
    annual_holding_cost_per_unit_ksh:null,last_reviewed_at:null};
  const result=buildInventoryRecommendation(row,Date.parse('2026-12-13T00:00:00Z'));
  assert.equal(result.calculations.status,'order_quantity_required');
  assert.equal(result.calculations.recommendedOrderQuantity,null);
});

test('periodic policy computes target replenishment and review due date',()=>{
  const now=Date.parse('2026-12-13T00:00:00Z');
  const row={id:'12',sku:'STICK-01',name:'Hockey stick',variant:null,active:true,available_qty:75,
    policy_type:'periodic',average_daily_usage:'1',maximum_daily_usage:'2',
    average_lead_time_days:'2',maximum_lead_time_days:'3',target_stock_level:120,
    review_interval_days:7,annual_demand_units:null,ordering_cost_ksh:null,
    annual_holding_cost_per_unit_ksh:null,last_reviewed_at:'2026-12-04T00:00:00.000Z'};
  const due=buildInventoryRecommendation(row,now);
  assert.equal(due.calculations.reviewDue,true);
  assert.equal(due.calculations.replenishmentQuantity,45);
  assert.equal(due.calculations.recommendedOrderQuantity,45);
  const notDue=buildInventoryRecommendation({...row,last_reviewed_at:'2026-12-10T00:00:00.000Z'},now);
  assert.equal(notDue.calculations.reviewDue,false);
  assert.equal(notDue.calculations.recommendedOrderQuantity,null);
});

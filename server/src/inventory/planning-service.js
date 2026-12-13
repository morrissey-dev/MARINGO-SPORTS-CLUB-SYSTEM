import { InputError,parseId } from '../members/validation.js';
import {
  calculateBufferStock,
  calculateReorderLevel,
  calculateEconomicOrderQuantity,
  calculatePeriodicReviewOrder
} from './planning-policy.js';

const fail=(code,message)=>new InputError(code,message);
const MAX_USAGE=1_000_000;
const MAX_LEAD_DAYS=3650;
const MAX_STOCK=1_000_000;
const MAX_ANNUAL_DEMAND=1_000_000_000;

function itemId(value){
  const id=parseId(value);
  if(!id)throw fail('INVALID_ID','Choose a valid inventory item.');
  return id;
}
function boundedNumber(value,field,{allowZero=false,max=MAX_USAGE,decimals=4}={}){
  if(typeof value!=='number'||!Number.isFinite(value)||value>max||
    (allowZero?value<0:value<=0)||String(value).includes('e')||
    ((String(value).split('.')[1]||'').length>decimals)){
    throw fail('INVALID_POLICY',`${field} must be a ${allowZero?'non-negative':'positive'} number with at most ${decimals} decimal places and no greater than ${max}.`);
  }
  return value;
}
function whole(value,field,{allowZero=false,max=MAX_STOCK}={}){
  if(!Number.isSafeInteger(value)||value>max||(allowZero?value<0:value<1)){
    throw fail('INVALID_POLICY',`${field} must be a ${allowZero?'whole non-negative':'positive whole'} number no greater than ${max}.`);
  }
  return value;
}
function money(value,field){
  if(typeof value!=='string'||!/^(0|[1-9][0-9]{0,9})(?:[.][0-9]{1,2})?$/.test(value)){
    throw fail('INVALID_POLICY',`${field} must be entered in KSh using digits and up to two decimal places.`);
  }
  const normalized=value.includes('.')?value.padEnd(value.indexOf('.')+3,'0'):`${value}.00`;
  if(Number(normalized)<=0||Number(normalized)>1_000_000_000){
    throw fail('INVALID_POLICY',`${field} must be greater than zero and within the supported monetary range.`);
  }
  return normalized;
}
export function validateInventoryPolicy(body){
  if(!body||typeof body!=='object'||Array.isArray(body))throw fail('INVALID_POLICY','Inventory policy details are required.');
  const policyType=body.policyType;
  if(!['continuous','periodic'].includes(policyType))throw fail('INVALID_POLICY','Choose continuous or periodic review.');
  const averageDailyUsage=boundedNumber(body.averageDailyUsage,'Average daily usage',{allowZero:true});
  const maximumDailyUsage=boundedNumber(body.maximumDailyUsage,'Maximum daily usage',{allowZero:true});
  const averageLeadTimeDays=boundedNumber(body.averageLeadTimeDays,'Average lead time',{max:MAX_LEAD_DAYS,decimals:2});
  const maximumLeadTimeDays=boundedNumber(body.maximumLeadTimeDays,'Maximum lead time',{max:MAX_LEAD_DAYS,decimals:2});
  if(maximumDailyUsage<averageDailyUsage||maximumLeadTimeDays<averageLeadTimeDays){
    throw fail('INVALID_POLICY','Maximum usage and maximum lead time cannot be below their respective averages.');
  }
  if(maximumDailyUsage*maximumLeadTimeDays>1_000_000_000){
    throw fail('INVALID_POLICY','Maximum demand during lead time exceeds the supported quantity range.');
  }
  let targetStockLevel=null,reviewIntervalDays=null;
  if(policyType==='periodic'){
    targetStockLevel=whole(body.targetStockLevel,'Target stock level');
    reviewIntervalDays=whole(body.reviewIntervalDays,'Review interval',{max:365});
  }else if(body.targetStockLevel!==undefined&&body.targetStockLevel!==null&&body.targetStockLevel!==''||
    body.reviewIntervalDays!==undefined&&body.reviewIntervalDays!==null&&body.reviewIntervalDays!==''){
    throw fail('INVALID_POLICY','Target stock and review interval are only used by periodic review policies.');
  }

  const eoqFields=[body.annualDemandUnits,body.orderingCostKsh,body.annualHoldingCostPerUnitKsh];
  const eoqProvided=eoqFields.map(value=>value!==undefined&&value!==null&&value!=='');
  if(policyType==='periodic'&&eoqProvided.some(Boolean)){
    throw fail('INVALID_POLICY','EOQ inputs are configured with continuous review policies only.');
  }
  if(eoqProvided.some(Boolean)&&!eoqProvided.every(Boolean)){
    throw fail('INVALID_POLICY','EOQ requires annual demand, ordering cost and annual holding cost per unit together.');
  }
  let annualDemandUnits=null,orderingCostKsh=null,annualHoldingCostPerUnitKsh=null;
  if(eoqProvided.every(Boolean)){
    annualDemandUnits=whole(body.annualDemandUnits,'Annual demand',{max:MAX_ANNUAL_DEMAND});
    orderingCostKsh=money(body.orderingCostKsh,'Ordering cost');
    annualHoldingCostPerUnitKsh=money(body.annualHoldingCostPerUnitKsh,'Annual holding cost per unit');
    calculateEconomicOrderQuantity({
      annualDemand:annualDemandUnits,orderingCost:Number(orderingCostKsh),
      annualHoldingCostPerUnit:Number(annualHoldingCostPerUnitKsh)
    });
  }
  return {policyType,averageDailyUsage,maximumDailyUsage,averageLeadTimeDays,maximumLeadTimeDays,
    targetStockLevel,reviewIntervalDays,annualDemandUnits,orderingCostKsh,annualHoldingCostPerUnitKsh};
}
function rowPolicy(row){
  if(!row.policy_type)return null;
  return {
    policyType:row.policy_type,
    averageDailyUsage:Number(row.average_daily_usage),
    maximumDailyUsage:Number(row.maximum_daily_usage),
    averageLeadTimeDays:Number(row.average_lead_time_days),
    maximumLeadTimeDays:Number(row.maximum_lead_time_days),
    targetStockLevel:row.target_stock_level===null?null:Number(row.target_stock_level),
    reviewIntervalDays:row.review_interval_days===null?null:Number(row.review_interval_days),
    annualDemandUnits:row.annual_demand_units===null?null:Number(row.annual_demand_units),
    orderingCostKsh:row.ordering_cost_ksh===null?null:String(row.ordering_cost_ksh),
    annualHoldingCostPerUnitKsh:row.annual_holding_cost_per_unit_ksh===null?null:String(row.annual_holding_cost_per_unit_ksh),
    lastReviewedAt:row.last_reviewed_at?new Date(row.last_reviewed_at).toISOString():null
  };
}
export function buildInventoryRecommendation(row,nowMs=Date.now()){
  const availableQty=Number(row.available_qty);
  const policy=rowPolicy(row);
  const base={id:String(row.id),sku:row.sku,name:row.name,variant:row.variant,active:row.active,
    availableQty,policy,calculations:null};
  if(!policy)return base;

  const buffer=calculateBufferStock({
    averageDailyUsage:policy.averageDailyUsage,
    maximumDailyUsage:policy.maximumDailyUsage,
    averageLeadTimeDays:policy.averageLeadTimeDays,
    maximumLeadTimeDays:policy.maximumLeadTimeDays
  });
  const reorder=calculateReorderLevel({
    averageDailyUsage:policy.averageDailyUsage,
    averageLeadTimeDays:policy.averageLeadTimeDays,
    safetyStock:buffer.recommendedBufferStock
  });
  const eoq=policy.annualDemandUnits===null?null:calculateEconomicOrderQuantity({
    annualDemand:policy.annualDemandUnits,
    orderingCost:Number(policy.orderingCostKsh),
    annualHoldingCostPerUnit:Number(policy.annualHoldingCostPerUnitKsh)
  });
  const reorderTriggered=availableQty<=reorder.recommendedReorderLevel;
  let reviewDue=false,nextReviewAt=null,replenishmentQuantity=null,recommendedOrderQuantity=0,status='sufficient';
  let recommendationMessage='Available stock is above the calculated reorder level.';
  if(policy.policyType==='continuous'){
    if(reorderTriggered){
      recommendedOrderQuantity=eoq?.recommendedOrderQuantity??null;
      status=eoq?'reorder_now':'order_quantity_required';
      recommendationMessage=eoq
        ?'Reorder level reached. The recommended batch is calculated using EOQ.'
        :'Reorder level reached. Configure all three EOQ inputs to calculate a batch quantity.';
    }
  }else{
    const nextReviewMs=new Date(policy.lastReviewedAt).getTime()+policy.reviewIntervalDays*86400000;
    nextReviewAt=new Date(nextReviewMs).toISOString();
    reviewDue=nowMs>=nextReviewMs;
    replenishmentQuantity=availableQty>=policy.targetStockLevel?0:calculatePeriodicReviewOrder({
      targetStockLevel:policy.targetStockLevel,
      inventoryPosition:availableQty
    }).recommendedOrderQuantity;
    recommendedOrderQuantity=reviewDue?replenishmentQuantity:null;
    status=reviewDue?'review_due':replenishmentQuantity>0?'below_target':'on_target';
    recommendationMessage=reviewDue
      ?(replenishmentQuantity>0?'Periodic review is due. Replenish toward the target stock level.':'Periodic review is due. Current stock meets the target level.')
      :`Next periodic review is due ${nextReviewAt}.`;
  }
  return {...base,calculations:{
    maximumDemandDuringLeadTime:buffer.maximumDemandDuringLeadTime,
    averageDemandDuringLeadTime:buffer.averageDemandDuringLeadTime,
    calculatedBufferStock:buffer.calculatedBufferStock,
    safetyStock:buffer.recommendedBufferStock,
    reorderLevel:reorder.recommendedReorderLevel,
    reorderTriggered,
    eoq,
    reviewDue,nextReviewAt,
    replenishmentQuantity,
    recommendedOrderQuantity,
    status,recommendationMessage
  }};
}
const selectPlanningSql=`SELECT i.id,i.sku,i.name,i.variant,i.active,b.available_qty,
  p.policy_type,p.average_daily_usage,p.maximum_daily_usage,p.average_lead_time_days,p.maximum_lead_time_days,
  p.target_stock_level,p.review_interval_days,p.annual_demand_units,p.ordering_cost_ksh,
  p.annual_holding_cost_per_unit_ksh,p.last_reviewed_at
  FROM store_items i JOIN store_inventory b ON b.item_id=i.id
  LEFT JOIN store_inventory_policies p ON p.item_id=i.id
  WHERE i.active=true`;
export async function listInventoryPlanning(pool){
  const result=await pool.query(`${selectPlanningSql} ORDER BY i.name,i.sku LIMIT 300`);
  return result.rows.map(row=>buildInventoryRecommendation(row));
}
export async function getInventoryPlanningItem(pool,id){
  const parsed=itemId(id);
  const result=await pool.query(`${selectPlanningSql} AND i.id=$1`,[parsed]);
  if(!result.rowCount)throw fail('ITEM_NOT_FOUND','Active inventory item not found.');
  return buildInventoryRecommendation(result.rows[0]);
}
async function audit(db,actorId,action,itemId,metadata){
  await db.query(`INSERT INTO audit_logs(actor_user_id,action,entity_type,entity_id,metadata_summary)
    VALUES($1,$2,'store_inventory_policy',$3,$4)`,
    [actorId,action,String(itemId),JSON.stringify(metadata)]);
}
async function transaction(pool,operation){
  const db=await pool.connect();
  try{await db.query('BEGIN');const result=await operation(db);await db.query('COMMIT');return result;}
  catch(error){await db.query('ROLLBACK');throw error;}
  finally{db.release();}
}
export async function saveInventoryPolicy(pool,{actorId,itemId:rawId,body}){
  const id=itemId(rawId),policy=validateInventoryPolicy(body);
  await transaction(pool,async db=>{
    const item=await db.query('SELECT id,active FROM store_items WHERE id=$1 FOR UPDATE',[id]);
    if(!item.rowCount||!item.rows[0].active)throw fail('ITEM_NOT_FOUND','Active inventory item not found.');
    const balance=await db.query('SELECT item_id FROM store_inventory WHERE item_id=$1 FOR UPDATE',[id]);
    if(!balance.rowCount)throw fail('INVENTORY_NOT_FOUND','Inventory row is missing.');
    const saved=await db.query(`INSERT INTO store_inventory_policies(
      item_id,policy_type,average_daily_usage,maximum_daily_usage,average_lead_time_days,maximum_lead_time_days,
      target_stock_level,review_interval_days,annual_demand_units,ordering_cost_ksh,
      annual_holding_cost_per_unit_ksh,last_reviewed_at,created_by_user_id,updated_by_user_id
    ) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,
      CASE WHEN $2='periodic' THEN now() ELSE NULL END,$12,$12)
    ON CONFLICT(item_id) DO UPDATE SET
      policy_type=EXCLUDED.policy_type,
      average_daily_usage=EXCLUDED.average_daily_usage,
      maximum_daily_usage=EXCLUDED.maximum_daily_usage,
      average_lead_time_days=EXCLUDED.average_lead_time_days,
      maximum_lead_time_days=EXCLUDED.maximum_lead_time_days,
      target_stock_level=EXCLUDED.target_stock_level,
      review_interval_days=EXCLUDED.review_interval_days,
      annual_demand_units=EXCLUDED.annual_demand_units,
      ordering_cost_ksh=EXCLUDED.ordering_cost_ksh,
      annual_holding_cost_per_unit_ksh=EXCLUDED.annual_holding_cost_per_unit_ksh,
      last_reviewed_at=CASE WHEN EXCLUDED.policy_type='periodic' THEN
        CASE WHEN store_inventory_policies.policy_type IS DISTINCT FROM EXCLUDED.policy_type
          OR store_inventory_policies.review_interval_days IS DISTINCT FROM EXCLUDED.review_interval_days
          THEN now() ELSE store_inventory_policies.last_reviewed_at END
        ELSE NULL END,
      updated_by_user_id=EXCLUDED.updated_by_user_id,updated_at=now()
    RETURNING item_id`,[id,policy.policyType,policy.averageDailyUsage,policy.maximumDailyUsage,
      policy.averageLeadTimeDays,policy.maximumLeadTimeDays,policy.targetStockLevel,policy.reviewIntervalDays,
      policy.annualDemandUnits,policy.orderingCostKsh,policy.annualHoldingCostPerUnitKsh,actorId]);
    await audit(db,actorId,'inventory.policy.save',id,{
      policyType:policy.policyType,
      averageDailyUsage:policy.averageDailyUsage,
      maximumDailyUsage:policy.maximumDailyUsage,
      averageLeadTimeDays:policy.averageLeadTimeDays,
      maximumLeadTimeDays:policy.maximumLeadTimeDays,
      targetStockLevel:policy.targetStockLevel,
      reviewIntervalDays:policy.reviewIntervalDays,
      annualDemandUnits:policy.annualDemandUnits,
      orderingCostKsh:policy.orderingCostKsh,
      annualHoldingCostPerUnitKsh:policy.annualHoldingCostPerUnitKsh
    });
  });
  return getInventoryPlanningItem(pool,id);
}
export async function recordPeriodicInventoryReview(pool,{actorId,itemId:rawId}){
  const id=itemId(rawId);
  await transaction(pool,async db=>{
    const result=await db.query(`SELECT i.id,i.sku,i.name,i.variant,i.active,b.available_qty,
      p.policy_type,p.average_daily_usage,p.maximum_daily_usage,p.average_lead_time_days,p.maximum_lead_time_days,
      p.target_stock_level,p.review_interval_days,p.annual_demand_units,p.ordering_cost_ksh,
      p.annual_holding_cost_per_unit_ksh,p.last_reviewed_at
      FROM store_items i JOIN store_inventory b ON b.item_id=i.id
      JOIN store_inventory_policies p ON p.item_id=i.id
      WHERE i.id=$1 AND i.active=true FOR UPDATE OF b,p`,[id]);
    if(!result.rowCount)throw fail('INVENTORY_POLICY_NOT_FOUND','No active inventory policy exists for this item.');
    const current=buildInventoryRecommendation(result.rows[0]);
    if(current.policy.policyType!=='periodic')throw fail('POLICY_NOT_PERIODIC','Only periodic policies have scheduled reviews.');
    if(!current.calculations.reviewDue)throw fail('REVIEW_NOT_DUE','The next review interval has not elapsed.');
    await db.query('UPDATE store_inventory_policies SET last_reviewed_at=now(),updated_at=now(),updated_by_user_id=$2 WHERE item_id=$1',[id,actorId]);
    await audit(db,actorId,'inventory.policy.review',id,{
      recommendedQuantity:current.calculations.replenishmentQuantity,
      targetStockLevel:current.policy.targetStockLevel,
      availableQty:current.availableQty
    });
  });
  return getInventoryPlanningItem(pool,id);
}

import { useCallback,useEffect,useState } from 'react';
import RefundsPanel from './RefundsPanel.jsx';
const fmt=v=>`KSh ${Number(v||0).toLocaleString('en-KE',{minimumFractionDigits:2,maximumFractionDigits:2})}`;
const dateFmt=v=>v?new Date(v).toLocaleDateString('en-KE',{day:'2-digit',month:'short',year:'numeric'}):'—';
async function request(path,staff,options={}){
  const response=await fetch(`/api/v1${path}`,{credentials:'same-origin',...options,headers:{
    ...(options.body?{'Content-Type':'application/json','X-CSRF-Token':staff.csrfToken}:{}),...(options.headers||{})}});
  const json=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(json?.error?.message||`Request failed (${response.status}).`);
  return json.data;
}
export default function StorePanel({staff}){
  const canSell=staff.roles.some(r=>['STO','ADM'].includes(r));
  const canManage=staff.roles.some(r=>['ADM','MGT'].includes(r));
  const canReview=staff.roles.some(r=>['ADM','MGT','FIN'].includes(r));
  const canRecordInventoryReview=canSell||canManage;
  const [items,setItems]=useState([]),[sales,setSales]=useState([]),[movements,setMovements]=useState([]),[returns,setReturns]=useState([]);
  const [error,setError]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
  const [sku,setSku]=useState(''),[name,setName]=useState(''),[variant,setVariant]=useState(''),[price,setPrice]=useState(''),[maximum,setMaximum]=useState(100);
  const [stockItem,setStockItem]=useState(''),[receiptQty,setReceiptQty]=useState(1),[source,setSource]=useState('');
  const [buyerMemberNumber,setBuyerMemberNumber]=useState(''),[cart,setCart]=useState([]),[sale,setSale]=useState(null),[method,setMethod]=useState('cash'),[reference,setReference]=useState('');
  const [pendingKey,setPendingKey]=useState(null),[receiptKey,setReceiptKey]=useState(''),[draftKey,setDraftKey]=useState(''),[evidence,setEvidence]=useState({});
  const [editItem,setEditItem]=useState(''),[newPrice,setNewPrice]=useState(''),[newMax,setNewMax]=useState('');
  const [returnSaleId,setReturnSaleId]=useState(''),[returnSale,setReturnSale]=useState(null);
  const [returnLineId,setReturnLineId]=useState(''),[returnQty,setReturnQty]=useState(1),[returnReason,setReturnReason]=useState('');
  const [returnReview,setReturnReview]=useState(null),[returnConditions,setReturnConditions]=useState({});
  const [returnKey,setReturnKey]=useState('');
  const [planning,setPlanning]=useState([]);
  const [policyItem,setPolicyItem]=useState('');
  const [policyType,setPolicyType]=useState('continuous');
  const [averageDailyUsage,setAverageDailyUsage]=useState('');
  const [maximumDailyUsage,setMaximumDailyUsage]=useState('');
  const [averageLeadTimeDays,setAverageLeadTimeDays]=useState('');
  const [maximumLeadTimeDays,setMaximumLeadTimeDays]=useState('');
  const [targetStockLevel,setTargetStockLevel]=useState('');
  const [reviewIntervalDays,setReviewIntervalDays]=useState('7');
  const [annualDemandUnits,setAnnualDemandUnits]=useState('');
  const [orderingCostKsh,setOrderingCostKsh]=useState('');
  const [annualHoldingCostPerUnitKsh,setAnnualHoldingCostPerUnitKsh]=useState('');
  const refresh=useCallback(async()=>{
    const [all,history,ledger,returnHistory,inventoryPlanning]=await Promise.all([
      request('/store/items',staff),request('/sales',staff),request('/store/stock-movements',staff),
      request('/sales/returns',staff),request('/store/inventory-planning',staff)]);
    setItems(all);setSales(history);setMovements(ledger);setReturns(returnHistory);setPlanning(inventoryPlanning);
  },[staff.id]);
  useEffect(()=>{let cancelled=false;refresh().catch(e=>{if(!cancelled)setError(e.message);});return ()=>{cancelled=true;};},[refresh]);
  async function act(operation){
    setBusy(true);setError('');setMessage('');
    try{const result=await operation();await refresh();return result;}
    catch(e){setError(e.message);return null;}
    finally{setBusy(false);}
  }
  const post=(path,body,key)=>request(path,staff,{method:'POST',
    headers:key?{'Idempotency-Key':key}:{},body:JSON.stringify(body)});
  function addToCart(item){
    setDraftKey('');
    if(sale){setError('Finish or cancel the existing draft before starting another sale.');return;}
    setCart(previous=>{
      const current=previous.find(x=>x.itemId===item.id);
      return current?previous.map(x=>x.itemId===item.id?{...x,quantity:Math.min(x.quantity+1,10000)}:x)
        :[...previous,{itemId:item.id,quantity:1,sku:item.sku,name:item.name,unitPrice:item.unitPrice}];
    });
  }
  const draftTotal=cart.reduce((sum,l)=>sum+Math.round(Number(l.unitPrice)*100)*l.quantity,0);
  const discount=draftTotal>1000000?Math.floor((draftTotal*5+50)/100):0;
  const pending=sales.filter(s=>s.status==='pending_mobile');
  async function selectReturnSale(id){
    setReturnSaleId(id);setReturnSale(null);setReturnLineId('');setError('');
    if(!id)return;
    try{setReturnSale(await request(`/sales/${id}`,staff));}catch(e){setError(e.message);}
  }
  async function startReview(returnId){
    setError('');setReturnReview(null);setReturnConditions({});
    try{setReturnReview(await request(`/sales/returns/${returnId}`,staff));}
    catch(e){setError(e.message);}
  }
  function choosePolicyItem(id){
    setPolicyItem(id);
    const policy=planning.find(row=>row.id===id)?.policy;
    if(!policy){
      setPolicyType('continuous');setAverageDailyUsage('');setMaximumDailyUsage('');
      setAverageLeadTimeDays('');setMaximumLeadTimeDays('');setTargetStockLevel('');
      setReviewIntervalDays('7');setAnnualDemandUnits('');setOrderingCostKsh('');
      setAnnualHoldingCostPerUnitKsh('');return;
    }
    setPolicyType(policy.policyType);
    setAverageDailyUsage(String(policy.averageDailyUsage));
    setMaximumDailyUsage(String(policy.maximumDailyUsage));
    setAverageLeadTimeDays(String(policy.averageLeadTimeDays));
    setMaximumLeadTimeDays(String(policy.maximumLeadTimeDays));
    setTargetStockLevel(policy.targetStockLevel===null?'':String(policy.targetStockLevel));
    setReviewIntervalDays(policy.reviewIntervalDays===null?'7':String(policy.reviewIntervalDays));
    setAnnualDemandUnits(policy.annualDemandUnits===null?'':String(policy.annualDemandUnits));
    setOrderingCostKsh(policy.orderingCostKsh||'');
    setAnnualHoldingCostPerUnitKsh(policy.annualHoldingCostPerUnitKsh||'');
  }
  return <section className="store-panel" aria-label="Store and inventory">
    <h2>Club store and inventory</h2>
    <p className="helper">Stock receipts are recorded separately from sales. Inventory changes only when cash is received or a different authorized officer verifies a mobile payment.</p>
    {error&&<p role="alert" className="auth-error">{error}</p>}
    {message&&<p role="status" className="success-box">{message}</p>}
    <div className="store-section"><h3>Product catalogue and stock</h3>
      <p className="helper">The catalogue benchmark remains a fallback alert. Product-specific reorder points and order quantities are calculated in the replenishment section below when a policy is configured.</p>
      <div className="table-scroll"><table><thead><tr><th>Product</th><th>Price</th><th>Available</th><th>Stock benchmark</th><th>Alert</th><th>Action</th></tr></thead><tbody>
        {items.map(item=>{
          const plan=planning.find(row=>row.id===item.id);
          const policyStatus=plan?.calculations?.status;
          const alert=plan?.policy
            ?policyStatus==='reorder_now'||policyStatus==='review_due'
              ?<span className="store-alert">{policyStatus==='reorder_now'?'Reorder now':'Review due'}</span>
              :policyStatus==='order_quantity_required'?'EOQ required':policyStatus==='below_target'?'Below target':'OK'
            :item.reorder?<span className="store-alert">Legacy alert</span>:'No policy';
          return <tr key={item.id}>
            <td><strong>{item.name}</strong>{item.variant&&<span> — {item.variant}</span>}<small className="payment-small">{item.sku}{!item.active?' (inactive)':''}</small></td>
            <td>{fmt(item.unitPrice)}</td><td>{item.availableQty}</td><td>{item.maxStockLevel}</td>
            <td>{alert}</td>
            <td>{canSell&&<button type="button" disabled={busy||!item.active} onClick={()=>addToCart(item)}>Add to sale</button>}</td>
          </tr>;
        })}
      </tbody></table></div>
    </div>
    <div className="store-section" aria-label="Inventory policy and replenishment">
      <h3>Inventory policy and replenishment</h3>
      <p className="helper">Configure demand rates and supplier lead times for each product. Safety stock B = max(0, Umax × Lmax − Uavg × Lavg); reorder point ROP = Uavg × Lavg + B. Periodic policies also define a target stock level and review interval. Calculations use available stock only; open purchase orders and reservations are not yet recorded.</p>
      {canManage&&<form onSubmit={e=>{e.preventDefault();act(async()=>{
        if(!policyItem)throw new Error('Choose a product before saving its inventory policy.');
        const body={policyType,averageDailyUsage:Number(averageDailyUsage),maximumDailyUsage:Number(maximumDailyUsage),
          averageLeadTimeDays:Number(averageLeadTimeDays),maximumLeadTimeDays:Number(maximumLeadTimeDays)};
        if(policyType==='periodic'){
          body.targetStockLevel=Number(targetStockLevel);body.reviewIntervalDays=Number(reviewIntervalDays);
        }
        const eoqValues=[annualDemandUnits,orderingCostKsh,annualHoldingCostPerUnitKsh];
        if(policyType==='continuous'&&eoqValues.some(value=>value!=='')){
          body.annualDemandUnits=annualDemandUnits===''?null:Number(annualDemandUnits);
          body.orderingCostKsh=orderingCostKsh||null;
          body.annualHoldingCostPerUnitKsh=annualHoldingCostPerUnitKsh||null;
        }
        const saved=await request(`/store/items/${policyItem}/inventory-policy`,staff,{
          method:'PUT',body:JSON.stringify(body)
        });
        setMessage(`Inventory policy saved for ${saved.sku}.`);
      });}}>
        <h4>Configure product parameters</h4>
        <div className="store-fields">
          <label>Product<select required value={policyItem} onChange={e=>choosePolicyItem(e.target.value)}>
            <option value="">Choose product</option>{items.filter(x=>x.active).map(x=><option key={x.id} value={x.id}>{x.sku} — {x.name}</option>)}
          </select></label>
          <label>Review method<select value={policyType} onChange={e=>setPolicyType(e.target.value)}>
            <option value="continuous">Continuous review</option><option value="periodic">Periodic review</option>
          </select></label>
          <label>Average daily usage (units/calendar day)<input required type="number" min="0" max="1000000" step="0.0001" value={averageDailyUsage} onChange={e=>setAverageDailyUsage(e.target.value)} placeholder="e.g. 12" /></label>
          <label>Maximum daily usage (units/calendar day)<input required type="number" min="0" max="1000000" step="0.0001" value={maximumDailyUsage} onChange={e=>setMaximumDailyUsage(e.target.value)} placeholder="e.g. 20" /></label>
          <label>Average supplier lead time (calendar days)<input required type="number" min="0.01" max="3650" step="0.01" value={averageLeadTimeDays} onChange={e=>setAverageLeadTimeDays(e.target.value)} placeholder="e.g. 5" /></label>
          <label>Maximum supplier lead time (calendar days)<input required type="number" min="0.01" max="3650" step="0.01" value={maximumLeadTimeDays} onChange={e=>setMaximumLeadTimeDays(e.target.value)} placeholder="e.g. 6" /></label>
          {policyType==='periodic'&&<>
            <label>Target stock level (units)<input required type="number" min="1" max="1000000" step="1" value={targetStockLevel} onChange={e=>setTargetStockLevel(e.target.value)} placeholder="e.g. 120" /></label>
            <label>Review interval (days)<input required type="number" min="1" max="365" step="1" value={reviewIntervalDays} onChange={e=>setReviewIntervalDays(e.target.value)} /></label>
          </>}
        </div>
        {policyType==='continuous'&&<>
          <h4>Economic Order Quantity inputs (optional)</h4>
          <p className="helper">EOQ = √(2DS/H), where D is annual demand, S is ordering cost per order and H is annual holding cost per unit. Enter all three values or leave all three blank.</p>
          <div className="store-fields">
            <label>Annual demand (units/year)<input type="number" min="1" max="1000000000" step="1" value={annualDemandUnits} onChange={e=>setAnnualDemandUnits(e.target.value)} placeholder="e.g. 5000" /></label>
            <label>Ordering cost per order, KSh<input type="text" inputMode="decimal" pattern="[0-9]+([.][0-9]{1,2})?" value={orderingCostKsh} onChange={e=>setOrderingCostKsh(e.target.value)} placeholder="e.g. 10.00" /></label>
            <label>Annual holding cost per unit (KSh/unit/year)<input type="text" inputMode="decimal" pattern="[0-9]+([.][0-9]{1,2})?" value={annualHoldingCostPerUnitKsh} onChange={e=>setAnnualHoldingCostPerUnitKsh(e.target.value)} placeholder="e.g. 5.00" /></label>
          </div>
        </>}
        <button type="submit" disabled={busy||!policyItem}>Save inventory policy</button>
      </form>}
      <h4>Live replenishment recommendations</h4>
      <div className="table-scroll"><table><thead><tr>
        <th>Product</th><th>Method</th><th>Available</th><th>Safety stock</th><th>Reorder point</th>
        <th>EOQ / target</th><th>Suggested quantity</th><th>Status</th><th>Review</th>
      </tr></thead><tbody>
        {planning.map(row=>{
          const p=row.policy,c=row.calculations;
          const method=p?(p.policyType==='continuous'?'Continuous':`Periodic · ${p.reviewIntervalDays}d`):'Not configured';
          const batch=p?.policyType==='continuous'?(c.eoq?c.eoq.recommendedOrderQuantity:'EOQ inputs missing'):p?.targetStockLevel;
          const suggestion=!p?'Configure policy':p.policyType==='periodic'
            ?(c.reviewDue?`${c.recommendedOrderQuantity} units`:`At review: ${c.replenishmentQuantity} units`)
            :c.status==='reorder_now'?`${c.recommendedOrderQuantity} units`
            :c.status==='order_quantity_required'?'Add EOQ inputs':'No order required';
          const status=!p?'Policy required':c.status==='reorder_now'?'Reorder now':
            c.status==='order_quantity_required'?'EOQ required':c.status==='review_due'?'Review due':
            c.status==='below_target'?'Below target':c.status==='on_target'?'On target':'Stock sufficient';
          return <tr key={row.id}>
            <td><strong>{row.name}</strong><small className="payment-small">{row.sku}</small></td>
            <td>{method}</td><td>{row.availableQty}</td>
            <td>{p?c.safetyStock:'—'}</td><td>{p?c.reorderLevel:'—'}</td>
            <td>{batch??'—'}</td><td>{suggestion}</td><td>{status}</td>
            <td>{canRecordInventoryReview&&p?.policyType==='periodic'&&c.reviewDue
              ?<button type="button" disabled={busy} onClick={()=>act(async()=>{
                const result=await post(`/store/items/${row.id}/inventory-policy/review`,{});
                setMessage(`Periodic review recorded for ${row.sku}. Current target replenishment: ${result.calculations.replenishmentQuantity} units.`);
              })}>Record review</button>
              :p?.policyType==='periodic'?dateFmt(c.nextReviewAt):'—'}</td>
          </tr>;
        })}
        {!planning.length&&<tr><td colSpan="9">No active inventory items are available.</td></tr>}
      </tbody></table></div>
      <p className="helper">Continuous review triggers at the calculated reorder point. If EOQ inputs are omitted, the system flags the threshold but does not invent a batch quantity. Periodic review quantities are calculated as the target stock level minus available stock. Recording a review does not create a purchase order.</p>
    </div>
    {canManage&&<form className="store-section" onSubmit={e=>{e.preventDefault();act(async()=>{
      const value=await post('/store/items',{sku,name,variant,unitPrice:price,maxStockLevel:Number(maximum)});
      setSku('');setName('');setVariant('');setPrice('');setMessage(`Added product ${value.sku}.`);
    });}}>
      <h3>Add a priced product or variant</h3>
      <p className="helper">The case supplies no single price for sports shoes: create a separate SKU for each priced variant (KSh 1,000–4,000).</p>
      <div className="store-fields">
        <label>SKU<input required value={sku} onChange={e=>setSku(e.target.value)} placeholder="SHOES-42-A" /></label>
        <label>Product name<input required value={name} onChange={e=>setName(e.target.value)} placeholder="Sports shoes" /></label>
        <label>Variant<input value={variant} onChange={e=>setVariant(e.target.value)} placeholder="Size 42, model A" /></label>
        <label>Unit price, KSh<input required type="text" inputMode="decimal" pattern="[0-9]+(\.[0-9]{1,2})?" value={price} onChange={e=>setPrice(e.target.value)} placeholder="2000 or 2000.50" /></label>
        <label>Maximum stock benchmark<input required type="number" min="1" max="1000000" value={maximum} onChange={e=>setMaximum(e.target.value)} /></label>
      </div><button type="submit" disabled={busy}>Save product</button>
    </form>}
    {canManage&&<form className="store-section" onSubmit={e=>{e.preventDefault();act(async()=>{
      if(!newMax&&!newPrice)throw new Error('Enter at least one change.');
      await request(`/store/items/${editItem}`,staff,{method:'PATCH',body:JSON.stringify({
        ...(newMax?{maxStockLevel:Number(newMax)}:{}),...(newPrice?{unitPrice:newPrice}:{})})});
      setNewMax('');setNewPrice('');setMessage('Catalogue price/benchmark updated. Historical sales retain earlier prices.');
    });}}>
      <h3>Update current price or stock benchmark</h3>
      <div className="store-fields">
        <label>Product<select required value={editItem} onChange={e=>setEditItem(e.target.value)}><option value="">Choose product</option>{items.map(x=><option key={x.id} value={x.id}>{x.sku} ({fmt(x.unitPrice)}, max {x.maxStockLevel})</option>)}</select></label>
        <label>New price, KSh (optional)<input type="text" inputMode="decimal" value={newPrice} pattern="[0-9]+(\.[0-9]{1,2})?" onChange={e=>setNewPrice(e.target.value)} placeholder="1250 or 1250.50" /></label>
        <label>New maximum-stock benchmark (optional)<input type="number" min="1" max="1000000" value={newMax} onChange={e=>setNewMax(e.target.value)} /></label>
      </div><button disabled={busy} type="submit">Update product</button>
    </form>}
    {canSell&&<form className="store-section" onSubmit={e=>{e.preventDefault();const key=receiptKey||crypto.randomUUID();setReceiptKey(key);act(async()=>{
      const result=await post('/store/stock-receipts',{itemId:stockItem,quantity:Number(receiptQty),sourceReference:source},key);
      setSource('');setReceiptQty(1);setReceiptKey('');setMessage(`Receipt #${result.id} recorded. Available quantity: ${result.availableQty}.`);
    });}}>
      <h3>Receive stock</h3>
      <div className="store-fields"><label>Product<select required value={stockItem} onChange={e=>{setStockItem(e.target.value);setReceiptKey('');}}><option value="">Choose product</option>{items.filter(x=>x.active).map(x=><option key={x.id} value={x.id}>{x.sku} — {x.name}</option>)}</select></label>
        <label>Quantity<input type="number" required min="1" max="10000" value={receiptQty} onChange={e=>{setReceiptQty(e.target.value);setReceiptKey('');}}/></label>
        <label>Supplier / delivery reference<input required value={source} onChange={e=>{setSource(e.target.value);setReceiptKey('');}} placeholder="DELIVERY-2026-01" /></label></div>
      <button type="submit" disabled={busy}>Record stock receipt</button>
    </form>}
    {canSell&&<div className="store-section"><h3>Create and complete a sale</h3>
      {!sale?<>
        {cart.length?<div className="table-scroll"><table><thead><tr><th>Product</th><th>Quantity</th><th>Unit price</th><th>Line total</th><th></th></tr></thead><tbody>
          {cart.map(line=><tr key={line.itemId}><td>{line.sku}</td><td><input aria-label={`Quantity for ${line.sku}`} type="number" min="1" max="10000" value={line.quantity} onChange={e=>{setDraftKey('');setCart(rows=>rows.map(r=>r.itemId===line.itemId?{...r,quantity:Number(e.target.value)}:r));}}/></td>
            <td>{fmt(line.unitPrice)}</td><td>{fmt(Number(line.unitPrice)*line.quantity)}</td><td><button type="button" disabled={busy} onClick={()=>{setDraftKey('');setCart(rows=>rows.filter(r=>r.itemId!==line.itemId));}}>Remove</button></td></tr>)}
        </tbody></table></div>:<p className="helper">Add products from the catalogue above to start a sale.</p>}
        <div className="store-fields"><label>Buyer membership number (optional)<input value={buyerMemberNumber} onChange={e=>{setBuyerMemberNumber(e.target.value);setDraftKey('');}} placeholder="MSC-00000001" /></label></div>
        <p><strong>Preview:</strong> Subtotal {fmt(draftTotal/100)} · Discount {fmt(discount/100)} · Total {fmt((draftTotal-discount)/100)}</p>
        <button type="button" disabled={busy||!cart.length||cart.some(l=>!Number.isInteger(l.quantity)||l.quantity<1)} onClick={()=>{const key=draftKey||crypto.randomUUID();setDraftKey(key);act(async()=>{
          const created=await post('/sales',{lines:cart.map(({itemId,quantity})=>({itemId,quantity})),buyerMemberNumber},key);
          setSale(created);setCart([]);setDraftKey('');setBuyerMemberNumber('');setMessage(`Draft sale #${created.id} created. Confirm the payment method.`);
        });}}>Save draft sale</button>
      </>:<form onSubmit={e=>{e.preventDefault();const key=pendingKey?.saleId===sale.id?pendingKey.key:crypto.randomUUID();setPendingKey({saleId:sale.id,key});act(async()=>{
        const result=await post(`/sales/${sale.id}/checkout`,{method,reference:method==='mobile_money'?reference:''},key);
        setMessage(result.status==='completed'?`Cash sale #${sale.id} completed. Receipt available in sales history.`:
          `Sale #${sale.id} awaiting independent verification; stock has not been reduced.`);
        setSale(null);setPendingKey(null);setReference('');
      });}}>
        <h4>Draft sale #{sale.id} · Total {fmt(sale.total)}</h4>
        <div className="store-fields"><label>Payment method<select value={method} onChange={e=>{setMethod(e.target.value);setPendingKey(null);}}><option value="cash">Cash received</option><option value="mobile_money">Mobile money — pending verification</option></select></label>
          {method==='mobile_money'&&<label>Mobile-money reference<input required value={reference} onChange={e=>{setReference(e.target.value);setPendingKey(null);}} /></label>}</div>
        <p className="helper">For cash, confirm you physically received the full amount. Mobile money remains pending until verified by a different authorized user.</p>
        <button type="submit" disabled={busy}>Confirm {method==='cash'?'cash receipt':'pending mobile payment'}</button>{' '}
        <button type="button" disabled={busy} onClick={()=>act(async()=>{
          await post(`/sales/${sale.id}/cancel`,{});setMessage('Unpaid draft cancelled.');setSale(null);setPendingKey(null);
        })}>Cancel unpaid draft</button>
      </form>}
    </div>}
    {canReview&&<div className="store-section"><h3>Pending mobile-money verification</h3>
      <p className="helper">Verify settlement against trusted payment evidence, not solely against the reference typed by the clerk. The reviewer must be a different staff account.</p>
      {pending.length===0?<p className="helper">No pending mobile sales.</p>:<div className="table-scroll"><table><thead><tr><th>Sale</th><th>Reference</th><th>Amount</th><th>Independent evidence</th><th>Action</th></tr></thead><tbody>
        {pending.map(s=><tr key={s.id}><td>#{s.id}</td><td>{s.reference}</td><td>{fmt(s.total)}</td>
          <td><input aria-label={`Evidence for sale ${s.id}`} value={evidence[s.id]||''} onChange={e=>setEvidence(old=>({...old,[s.id]:e.target.value}))} placeholder="RECON-2026-01" /></td>
          <td><button disabled={busy||!(evidence[s.id]||'').trim()} onClick={()=>act(async()=>{
            const result=await post(`/sales/${s.id}/verify-mobile`,{evidenceReference:evidence[s.id]});
            setEvidence(old=>({...old,[s.id]:''}));setMessage(`Sale #${result.id} verified and completed. Stock deducted.`);
          })}>Verify</button></td></tr>)}
      </tbody></table></div>}
    </div>}
    <div className="store-section"><h3>Recent sales</h3><div className="table-scroll"><table><thead><tr><th>Sale</th><th>Status</th><th>Method</th><th>Subtotal</th><th>Discount</th><th>Total</th><th>Action</th></tr></thead><tbody>
      {sales.map(s=><tr key={s.id}><td>#{s.id}</td><td>{s.status}</td><td>{s.method||'—'}</td><td>{fmt(s.subtotal)}</td><td>{fmt(s.discount)}</td><td><strong>{fmt(s.total)}</strong></td><td>{canSell&&s.status==='draft'?<button type="button" disabled={busy} onClick={()=>act(async()=>{const saved=await request(`/sales/${s.id}`,staff);setSale(saved);setMessage(`Resumed draft sale #${s.id}.`);})}>Resume</button>:s.status==='completed'?<button type="button" disabled={busy} onClick={()=>act(async()=>{const saved=await request(`/sales/${s.id}`,staff);setMessage(`Receipt #${saved.id}: ${saved.lines.map(l=>`${l.qty} × ${l.name}`).join(', ')}. Total ${fmt(saved.total)}. Method: ${saved.method}.`);})}>View receipt</button>:null}</td></tr>)}
    </tbody></table></div></div>
    <div className="store-section" id="store-returns">
      <h3>Merchandise returns and inspections</h3>
      <p className="helper">Only completed sales may be returned. Resellable goods restock after independent inspection; damaged goods do not. A recorded refund due is <strong>not a payment</strong>. Finance can separately request and verify actual repayments below.</p>
      {canSell&&<form onSubmit={e=>{e.preventDefault();act(async()=>{
        if(!returnSaleId||!returnLineId)throw new Error('Select a completed sale and a product.');
        const requestKey=returnKey||crypto.randomUUID();setReturnKey(requestKey);
        const result=await post(`/sales/${returnSaleId}/returns`,{
          reason:returnReason,lines:[{saleLineId:returnLineId,quantity:Number(returnQty)}]},requestKey);
        setReturnReason('');setReturnLineId('');setReturnQty(1);setReturnSale(null);setReturnSaleId('');setReturnKey('');
        setMessage(`Return request #${result.id} is pending independent inspection.`);
      });}}>
        <h4>Record a physical return request</h4>
        <div className="store-fields">
          <label>Completed receipt<select required value={returnSaleId} onChange={e=>{setReturnKey('');selectReturnSale(e.target.value);}}>
            <option value="">Choose sale</option>{sales.filter(x=>x.status==='completed').map(x=><option key={x.id} value={x.id}>Sale #{x.id} — {fmt(x.total)}</option>)}
          </select></label>
          <label>Returned item<select required value={returnLineId} onChange={e=>{setReturnKey('');setReturnLineId(e.target.value);}}>
            <option value="">Choose item from receipt</option>{(returnSale?.lines||[]).map(x=><option key={x.saleLineId} value={x.saleLineId}>{x.sku} — sold {x.quantity}</option>)}
          </select></label>
          <label>Quantity<input required type="number" min="1" max="10000" value={returnQty} onChange={e=>{setReturnKey('');setReturnQty(e.target.value);}}/></label>
          <label>Reason (10+ characters)<input required minLength="10" maxLength="500" value={returnReason} onChange={e=>{setReturnKey('');setReturnReason(e.target.value);}} placeholder="Customer returned the wrong size" /></label>
        </div>
        <button disabled={busy||!returnSale||!returnLineId} type="submit">Submit return for inspection</button>
      </form>}
      <h4>Recent returns</h4>
      <div className="table-scroll"><table><thead><tr><th>Return</th><th>Sale</th><th>Status</th><th>Refund entitlement</th><th>Refund status</th><th>Review</th></tr></thead><tbody>
        {returns.map(r=><tr key={r.id}><td>#{r.id}</td><td>#{r.saleId}</td><td>{r.status}</td><td>{fmt(r.refundDue)}</td><td>{r.refundStatus||'not_requested'}</td><td>{canReview&&r.status==='pending_review'?<button type="button" disabled={busy} onClick={()=>startReview(r.id)}>Inspect</button>:'—'}</td></tr>)}
      </tbody></table></div>
      {canReview&&returnReview&&returnReview.status==='pending_review'&&<form onSubmit={e=>{e.preventDefault();act(async()=>{
        const conditions=returnReview.lines.map(l=>({saleLineId:l.saleLineId,condition:returnConditions[l.saleLineId]}));
        if(conditions.some(c=>!c.condition))throw new Error('Select a condition for every returned item.');
        const result=await post(`/sales/returns/${returnReview.id}/review`,{decision:'accept',conditions});
        setReturnReview(null);setReturnConditions({});
        setMessage(`Return #${result.id} accepted. Estimated refund ${fmt(result.refundDue)} (subject to club policy; not paid).`);
      });}}>
        <h4>Inspect return #{returnReview.id} — original sale #{returnReview.saleId}</h4>
        <p className="helper">The officer who recorded this return cannot approve it. Select the physical condition of every product.</p>
        <div className="store-fields">{returnReview.lines.map(l=><label key={l.saleLineId}>{l.sku} (quantity {l.quantity})
          <select required value={returnConditions[l.saleLineId]||''} onChange={e=>setReturnConditions(old=>({...old,[l.saleLineId]:e.target.value}))}>
            <option value="">Select inspected condition</option><option value="resellable">Resellable — restock</option><option value="damaged">Damaged — do not restock</option>
          </select></label>)}</div>
        <button type="submit" disabled={busy}>Accept inspected return</button>{' '}
        <button type="button" disabled={busy} onClick={()=>act(async()=>{
          await post(`/sales/returns/${returnReview.id}/review`,{decision:'reject'});
          setMessage(`Return #${returnReview.id} rejected.`);setReturnReview(null);setReturnConditions({});
        })}>Reject return</button>{' '}
        <button type="button" disabled={busy} onClick={()=>{setReturnReview(null);setReturnConditions({});}}>Close review</button>
      </form>}
    </div>
    {canReview&&<RefundsPanel staff={staff} returns={returns} onChanged={refresh}/> }
    <div className="store-section"><h3>Recent stock movements</h3><div className="table-scroll"><table><thead><tr><th>Item SKU</th><th>Movement</th><th>Quantity</th><th>Source</th></tr></thead><tbody>
      {movements.slice(0,20).map(m=><tr key={m.id}><td>{m.sku}</td><td>{m.type}</td><td>{m.delta>0?'+':''}{m.delta}</td><td>{m.returnId?`Return ${m.returnId}`:m.receiptId?`Receipt ${m.receiptId}`:`Sale ${m.saleId}`}</td></tr>)}
    </tbody></table></div></div>
    <p className="helper">Merchandise returns require inspection and authorization. Refunds are recorded separately from return inspection and stock adjustments. A refund only reduces recorded cashflow after independent verification of payment evidence.</p>
  </section>;
}

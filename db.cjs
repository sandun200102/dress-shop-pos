const {statusOf,saveDisposition}=require('./return-v8.cjs');
function amount(value, min = 0, max = 100000000) {
 if (!Number.isSafeInteger(value) || value < min || value > max) throw Error('Enter a valid quantity or amount.')
 return value
}

function normalizeOption(value) {
 return value.trim().normalize('NFC').toLowerCase()
}

const {AsyncLocalStorage}=require('node:async_hooks')
function open(pool) {
 const tx=new AsyncLocalStorage()
 function query(sql,...args){
  let index=0
  return (tx.getStore()||pool).query(sql.replace(/\?/g,()=>'$'+(++index)),args)
 }
 const all=async (sql,...args)=>(await query(sql,...args)).rows
 const one=async (sql,...args)=>(await all(sql,...args))[0]
 const cardExpression="COALESCE(card_amount, CASE WHEN method='Card' THEN total ELSE 0 END)"
 const insertOption=(kind,value,key)=>query('INSERT INTO variant_options(kind,value,normalized) VALUES(?,?,?) ON CONFLICT DO NOTHING',kind,value,key)
 const receipt=async id=>{
  const row=await one('SELECT *, '+cardExpression+' AS card_total FROM sales WHERE id=?',id)
  if(!row)throw Error('Receipt not found.')
  const items=row.original?await all(`SELECT l.*,rd.status AS return_status,COALESCE(t.barcode,CASE WHEN l.product>0 THEN p.barcode END) AS stock_barcode,COALESCE(t.name,p.name) AS stock_name,COALESCE(t.size,p.size) AS stock_size,COALESCE(t.color,p.color) AS stock_color FROM lines l JOIN products p ON p.id=l.product LEFT JOIN return_dispositions rd ON rd.sale=l.sale AND rd.product=l.product LEFT JOIN products t ON t.id=rd.target WHERE l.sale=? ORDER BY l.product`,id):await all('SELECT * FROM lines WHERE sale=? ORDER BY product',id)
  const returned=await all('SELECT product, SUM(-qty)::bigint AS qty FROM lines JOIN sales ON sales.id=lines.sale WHERE original=? GROUP BY product',id)
  return {...row,cash_received:row.paid-row.card_total,cash_total:row.total-row.card_total,change:row.paid-row.total,items:items.map(item=>({...item,available:item.qty-(returned.find(r=>r.product===item.product)?.qty||0)}))}
 }
 async function checkoutReceipt(id){const r=await receipt(id);if(r.original)return r;const ids=r.items.filter(i=>i.product>0).map(i=>i.product);return {...r,stockLevels:ids.length?await all('SELECT id,stock FROM products WHERE id=ANY(?::bigint[])',ids):[]}}
 async function transaction(fn){
  if(tx.getStore())return fn()
  const client=await pool.connect()
  try{
   await client.query('BEGIN')
   await client.query('SELECT pg_advisory_xact_lock(18912066)')
   const result=await tx.run(client,fn)
   await client.query('COMMIT')
   return result
  }catch(error){await client.query('ROLLBACK');throw error}
  finally{client.release()}
 }
 function addSale(data, original = null, returnedItems = [], created = null) {
  return transaction(async () => {
   if (!/^[a-f0-9-]{36}$/i.test(data.token)) throw Error('Invalid checkout reference.')
   const existing = await one('SELECT id FROM sales WHERE token=?',data.token)
   if (existing) return checkoutReceipt(existing.id)
   if (!['Cash','Card','Split'].includes(data.method)) throw Error('Select a payment method.')
   const entries = new Map()
   const stockLevels=[]
   const change = async (id, qty) => {
    const changed=await one('UPDATE products SET stock=stock+? WHERE id=? AND stock+? >= 0 RETURNING id,stock',qty,id,qty);if(!changed)throw Error('Insufficient stock for one or more items.');stockLevels.push(changed)
   }
   for (const item of returnedItems) {
    if(item.product>0&&item.status==='stock')await change(item.product,-item.qty)
    entries.set(item.product,item)
   }
   for (const {id, qty, expectedPrice, overridePrice} of data.items) {
    amount(qty,1,100000)
    if (!Number.isSafeInteger(id)||id<=0) throw Error('Invalid stock variant.')
    if (entries.has(id)) throw Error('A variant can only appear once in this transaction.')
    const row = await one('SELECT * FROM products WHERE id=?',id)
    if (!row) throw Error('Variant not found.')
    if ((overridePrice !== undefined || expectedPrice !== undefined) && row.price !== expectedPrice) throw Error('A variant price changed. Clear the cart and scan the items again.')
    await change(id,-qty)
    const provenance=await one('SELECT gi.cost,g.supplier_id FROM grn_items gi JOIN grns g ON g.id=gi.grn WHERE gi.product=? AND g.day <= COALESCE(?::timestamptz,now())::date ORDER BY g.id DESC LIMIT 1',id,created)
    entries.set(id,{product:id,name:row.name,size:row.size,color:row.color,price:overridePrice===undefined?row.price:amount(overridePrice),original_price:row.price,barcode:row.barcode,qty,unit_cost:provenance?.cost??null,supplier_id:provenance?.supplier_id??null})
   }
   const manualItems=data.manualItems??[]
   if (!Array.isArray(manualItems)||manualItems.length>100) throw Error('Too many manual items.')
   const manualID=(await one('SELECT MIN(id) AS id FROM products WHERE id<0')).id??0
   for(const [index,item] of manualItems.entries()){
    const name=typeof item.name==='string'?item.name.trim():''
    if (!name||name.length>120) throw Error('Enter a dress name up to 120 characters.')
    const price=amount(item.price,1)
    const qty=amount(item.qty,1,100)
    const id=manualID-index-1
    await query("INSERT INTO products(id,barcode,name,size,color,price,stock) VALUES(?,?,?,'','',?,0)",id,'manual:'+data.token+':'+index,name,price)
    entries.set(id,{product:id,name,size:'',color:'',price,qty})
   }
   if (!entries.size) throw Error('Add at least one item.')
   const subtotal = [...entries.values()].reduce((sum,item)=>sum+(item.line_total ?? item.price*item.qty),0)
   if (!Number.isSafeInteger(subtotal) || Math.abs(subtotal)>1e13) throw Error('Receipt amount exceeds the supported limit.')
   const discount = amount(data.discount,0,Math.max(subtotal,0))
   const total = subtotal-discount
   let card = data.method==='Card'?total:0
   let paid = total
   if (data.method==='Split') {
    if (total<=0) throw Error('Select Cash or Card for a refund or a zero balance.')
    const received=amount(data.paid,1,1e13)
    card=data.card===undefined?total-received:amount(data.card,1,total-1)
    if (card<=0 || card>=total || received<total-card) throw Error('Enter valid cash and card amounts covering the payment.')
    paid=amount(received+card,total,1e13)
   } else if (data.method==='Cash' && total>=0) {
    paid=amount(data.paid,total,1e13)
   }
   const {id}=await one('INSERT INTO sales(id,token,created,total,discount,paid,method,original,card_amount) VALUES((SELECT COALESCE(MAX(id),0)+1 FROM sales),?,COALESCE(?::timestamptz,now()),?,?,?,?,?,?) RETURNING id',data.token,created,total,discount,paid,data.method,original,card)
   for(const item of entries.values())await query('INSERT INTO lines(sale,product,name,size,color,qty,price,line_total,unit_cost,supplier_id) VALUES(?,?,?,?,?,?,?,?,?,?)',id,item.product,item.name,item.size,item.color,item.qty,item.price,item.line_total??item.qty*item.price,item.unit_cost??null,item.supplier_id??null)
   for(const item of entries.values()){
    if(item.qty>0&&item.product>0&&item.original_price!==undefined&&item.price!==item.original_price)await query('INSERT INTO checkout_price_changes(sale,product,created,actor,name,size,color,barcode,original_price,checkout_price,qty) VALUES(?,?,COALESCE(?::timestamptz,now()),?,?,?,?,?,?,?,?)',id,item.product,created,data.checkoutActor||'unknown',item.name,item.size,item.color,item.barcode,item.original_price,item.price,item.qty)
    if(item.product<=0)continue
    if(item.qty>0){
     await query('INSERT INTO sale_batch_allocations(sale,product,batch,qty) SELECT ?,?,batch,qty FROM pos_take_fifo(?,?)',id,item.product,item.product,item.qty)
    }else{
     let remaining=-item.qty
     const allocations=await all(`SELECT a.batch,a.qty+COALESCE((SELECT SUM(r.qty) FROM sale_batch_allocations r JOIN sales rs ON rs.id=r.sale WHERE rs.original=? AND r.product=a.product AND r.batch=a.batch),0)::bigint AS available FROM sale_batch_allocations a WHERE a.sale=? AND a.product=? ORDER BY a.id DESC`,original,original,item.product)
     for(const a of allocations){const n=Math.min(remaining,a.available);if(n<=0)continue;if(item.status==='stock')await query('UPDATE stock_batches SET remaining=remaining+? WHERE id=?',n,a.batch);await query('INSERT INTO sale_batch_allocations(sale,product,batch,qty) VALUES(?,?,?,?)',id,item.product,a.batch,-n);remaining-=n;if(!remaining)break}
     if(remaining){const b=await one('INSERT INTO stock_batches(product,remaining) VALUES(?,?) RETURNING id',item.product,item.status==='stock'?remaining:0);await query('INSERT INTO sale_batch_allocations(sale,product,batch,qty) VALUES(?,?,?,?)',id,item.product,b.id,-remaining)}

    }
   }
   for(const item of returnedItems)await saveDisposition(tx.getStore(),{sale:id,product:item.product,status:item.status,target:item.target,newProduct:item.newProduct,actor:data.returnActor||'return checkout',initial:true});
   const result=await receipt(id)
   return original?result:{...result,stockLevels}
  })
 }
 return {
  products:()=>all('SELECT * FROM products WHERE id>0 ORDER BY name, size, color'),
  async variantOptions() {
   const rows = await all('SELECT kind,value FROM variant_options ORDER BY normalized')
   return {size:rows.filter(row=>row.kind==='size').map(row=>row.value),color:rows.filter(row=>row.kind==='color').map(row=>row.value)}
  },
  async addVariantOption({kind,value}) {
   if (kind!=='size' && kind!=='color') throw Error('Choose a size or color.')
   const label = typeof value==='string'?value.trim():''
   if (!label || label.length>120) throw Error('Enter a name up to 120 characters.')
   if (!(await insertOption(kind,label,normalizeOption(label))).rowCount) throw Error('That '+kind+' already exists.')
  },
  scan:async code=>(await one('SELECT * FROM products WHERE barcode=? AND id>0',String(code).trim()))||null,
  saveProduct(data) {
   if(!data.id&&!String(data.barcode||'').trim())data={...data,barcode:'DS-'+require('node:crypto').randomBytes(10).toString('hex').toUpperCase()}
   const fields = ['barcode','name','size','color'].map(key=>String(data[key]||'').trim())
   if (fields.some(value=>!value||value.length>120)||!/^[\x20-\x7e]+$/.test(fields[0])) throw Error('Enter a name, size, color and printable barcode (up to 120 characters each).')
   const price = data.metadataOnly ? 0 : amount(data.price)
   const quantity = data.metadataOnly ? 0 : amount(data.stock,0,10000000)
   const unitCost = data.metadataOnly || data.unitCost == null ? null : amount(data.unitCost)
   const expectedStock = data.expectedStock === undefined ? undefined : amount(data.expectedStock,0,10000000)
   if (data.id && (!Number.isSafeInteger(data.id)||data.id<=0)) throw Error('Invalid stock variant.')
   return transaction(async ()=>{
    let product
    let added = quantity
    if(data.id){
     const previous = await one('SELECT stock,price FROM products WHERE id=? FOR UPDATE',data.id)
     if(!previous)throw Error('Variant not found.')
     const metadataOnly = data.metadataOnly || (expectedStock !== undefined && quantity === expectedStock)
     if(!metadataOnly && expectedStock !== undefined && expectedStock !== previous.stock){
      throw Error('Stock changed while editing. Refresh Inventory and try again.')
     }
     const stock = metadataOnly ? previous.stock : quantity
     added = stock - previous.stock
     product = await one('UPDATE products SET barcode=?,name=?,size=?,color=?,price=?,stock=? WHERE id=? RETURNING id',...fields,data.metadataOnly?previous.price:price,stock,data.id)
    }else{
     product = await one('INSERT INTO products(id,barcode,name,size,color,price,stock) VALUES((SELECT COALESCE(MAX(id),0)+1 FROM products WHERE id>0),?,?,?,?,?,?) RETURNING id',...fields,price,quantity)
    }
    if(unitCost !== null){
     if(added <= 0)throw Error('Increase the stock quantity to enter a buying price.')
     await query('INSERT INTO stock_batches(product,unit_cost,remaining) VALUES(?,?,?)',product.id,unitCost,added)
    }
    await query('SELECT pos_reconcile_stock(?)',product.id)
    await insertOption('size',fields[2],normalizeOption(fields[2]))
    await insertOption('color',fields[3],normalizeOption(fields[3]))
   })
  },
  saveMissingStockCost(data) {
   const id = amount(data.id,1,Number.MAX_SAFE_INTEGER)
   const unitCost = amount(data.unitCost)
   return transaction(async ()=>{
    const result = await query(`UPDATE stock_batches b SET unit_cost=?
     WHERE b.product=? AND b.unit_cost IS NULL
       AND (b.remaining>0 OR EXISTS (SELECT 1 FROM sale_batch_allocations a WHERE a.batch=b.id))`,unitCost,id)
    return {batches:result.rowCount}
   })
  },
  checkout:addSale,
  returnSale(data) {
   return transaction(async ()=>{
   const existing = await one('SELECT id FROM sales WHERE token=?',data.token)
   if (existing) return checkoutReceipt(existing.id)
   const original = await receipt(data.original)
   if(original.deleted_at||original.original)throw Error('Select an active original sale.')
   if (!data.returns.length) throw Error('Select at least one item to return.')
   const seen = new Set()
   const eligible = original.items.filter(item=>item.qty>0)
   const subtotal = BigInt(eligible.reduce((total,item)=>total+item.line_total,0))
   const net = subtotal-BigInt(original.discount)
   let gross = 0n
   let allocated = 0n
   const allocations = new Map()
   for (const item of eligible) {
    gross += BigInt(item.line_total)
    const next = subtotal ? gross * net / subtotal : 0n
    allocations.set(item.product,next-allocated)
    allocated = next
   }
   const returned = data.returns.map((selection)=>{
    const {id,qty,target,newProduct}=selection;
    if (seen.has(id)) throw Error('Duplicate return line.')
    seen.add(id)
    const item = eligible.find(item=>item.product===id)
    if (!item) throw Error('Item is absent from the original sale.')
    amount(qty,1,item.available)
    const already = BigInt(item.qty-item.available)
    const allocation = allocations.get(id)
    const share = count => count * allocation / BigInt(item.qty)
    const refund = share(already+BigInt(qty))-share(already)
    return {...item,qty:-qty,line_total:-Number(refund),status:statusOf(selection,id),target,newProduct}
   })
   return addSale({...data,discount:0}, original.id,returned)
   })
  },
  receipt,
  report(from,to) {
   return all('SELECT id,created,total,method,original,'+cardExpression+' AS card_total,total-('+cardExpression+') AS cash_total FROM sales WHERE deleted_at IS NULL AND created>=? AND created<? ORDER BY id DESC',from,to)
  }
 }
}
module.exports={open}

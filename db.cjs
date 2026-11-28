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
  const items=await all('SELECT * FROM lines WHERE sale=? ORDER BY product',id)
  const returned=await all('SELECT product, SUM(-qty)::bigint AS qty FROM lines JOIN sales ON sales.id=lines.sale WHERE original=? GROUP BY product',id)
  return {...row,cash_received:row.paid-row.card_total,cash_total:row.total-row.card_total,change:row.paid-row.total,items:items.map(item=>({...item,available:item.qty-(returned.find(r=>r.product===item.product)?.qty||0)}))}
 }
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
   if (existing) return receipt(existing.id)
   if (!['Cash','Card','Split'].includes(data.method)) throw Error('Select a payment method.')
   const entries = new Map()
   const change = async (id, qty) => {
    if (!(await query('UPDATE products SET stock=stock+? WHERE id=? AND stock+? >= 0',qty,id,qty)).rowCount) throw Error('Insufficient stock for one or more items.')
   }
   for (const item of returnedItems) {
    if(item.product>0)await change(item.product,-item.qty)
    entries.set(item.product,item)
   }
   for (const {id, qty, expectedPrice} of data.items) {
    amount(qty,1,100000)
    if (!Number.isSafeInteger(id)||id<=0) throw Error('Invalid stock variant.')
    if (entries.has(id)) throw Error('A variant can only appear once in this transaction.')
    const row = await one('SELECT * FROM products WHERE id=?',id)
    if (!row) throw Error('Variant not found.')
    if (expectedPrice !== undefined && row.price !== expectedPrice) throw Error('A variant price changed. Clear the cart and scan the items again.')
    await change(id,-qty)
    entries.set(id,{product:id,name:row.name,size:row.size,color:row.color,price:row.price,qty})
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
   for(const item of entries.values())await query('INSERT INTO lines VALUES(?,?,?,?,?,?,?,?)',id,item.product,item.name,item.size,item.color,item.qty,item.price,item.line_total??item.qty*item.price)
   return receipt(id)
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
   const fields = ['barcode','name','size','color'].map(key=>String(data[key]||'').trim())
   if (fields.some(value=>!value||value.length>120)||!/^[\x20-\x7e]+$/.test(fields[0])) throw Error('Enter a name, size, color and printable barcode (up to 120 characters each).')
   const price = amount(data.price)
   const quantity = amount(data.stock,0,10000000)
   if (data.id && (!Number.isSafeInteger(data.id)||data.id<=0)) throw Error('Invalid stock variant.')
   return transaction(async ()=>{
    if(data.id){
     if(!(await query('UPDATE products SET barcode=?,name=?,size=?,color=?,price=?,stock=? WHERE id=?',...fields,price,quantity,data.id)).rowCount)throw Error('Variant not found.')
    }else await query('INSERT INTO products(id,barcode,name,size,color,price,stock) VALUES((SELECT COALESCE(MAX(id),0)+1 FROM products WHERE id>0),?,?,?,?,?,?)',...fields,price,quantity)
    await insertOption('size',fields[2],normalizeOption(fields[2]))
    await insertOption('color',fields[3],normalizeOption(fields[3]))
   })
  },
  checkout:addSale,
  returnSale(data) {
   return transaction(async ()=>{
   const existing = await one('SELECT id FROM sales WHERE token=?',data.token)
   if (existing) return receipt(existing.id)
   const original = await receipt(data.original)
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
   const returned = data.returns.map(({id,qty})=>{
    if (seen.has(id)) throw Error('Duplicate return line.')
    seen.add(id)
    const item = eligible.find(item=>item.product===id)
    if (!item) throw Error('Item is absent from the original sale.')
    amount(qty,1,item.available)
    const already = BigInt(item.qty-item.available)
    const allocation = allocations.get(id)
    const share = count => count * allocation / BigInt(item.qty)
    const refund = share(already+BigInt(qty))-share(already)
    return {...item,qty:-qty,line_total:-Number(refund)}
   })
   return addSale({...data,discount:0}, original.id,returned)
   })
  },
  receipt,
  report(from,to) {
   return all('SELECT id,created,total,method,original,'+cardExpression+' AS card_total,total-('+cardExpression+') AS cash_total FROM sales WHERE created>=? AND created<? ORDER BY id DESC',from,to)
  }
 }
}
module.exports={open}

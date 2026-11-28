const {randomUUID}=require('node:crypto');
const statuses=['stock','damaged','pending'];
function statusOf(d,product){const s=d.status??(d.damaged===true?'damaged':product>0?'stock':'pending');if(!statuses.includes(s))throw Error('Select a valid return status.');return s}
// Caller holds the shared transaction lock. Manual stock provenance is deliberately unknown.
async function saveDisposition(c,{sale,product,status,expectedStatus,target,newProduct,actor,initial=false}){
 if(!Number.isSafeInteger(sale)||sale<1||!Number.isSafeInteger(product)||product===0||!statuses.includes(status))throw Error('Invalid return selection.');
 const q=(sql,args=[])=>c.query(sql,args), one=async(sql,args)=>(await q(sql,args)).rows[0];
 const line=await one('SELECT l.*, -l.qty AS count FROM lines l JOIN sales s ON s.id=l.sale WHERE l.sale=$1 AND l.product=$2 AND l.qty<0 AND s.original IS NOT NULL AND s.deleted_at IS NULL',[sale,product]);
 if(!line)throw Error('Return item not found.');
 const old=await one('SELECT * FROM return_dispositions WHERE sale=$1 AND product=$2 FOR UPDATE',[sale,product]);
 const bad=(await q('SELECT id,qty FROM bad_items WHERE return_sale=$1 AND product=$2 AND restored_at IS NULL FOR UPDATE',[sale,product])).rows;
 const current=old?.status??(initial?'pending':bad.length?'damaged':product>0?'stock':'pending');
 if(!initial&&current===status&&(product>0||old?.target||(!target&&!newProduct)))return true;
 if(!initial&&expectedStatus!==current)throw Error('Return status changed. Refresh and try again.');
 if(bad.length>1||bad.length&&Number(bad[0].qty)!==Number(line.count))throw Error('Return damage records require administrator review.');
 let dest=product>0?product:old?.target??null, batch=old?.manual_batch??null;
 if(product<0&&!dest&&(status==='stock'||target||newProduct)){
  if(target){if(!Number.isSafeInteger(target)||target<=0||!(await one('SELECT id FROM products WHERE id=$1',[target])))throw Error('Select an existing inventory product.');dest=target}
  else if(newProduct){const barcode=String(newProduct.barcode||'RET-'+randomUUID()).trim();if(!/^[A-Za-z0-9-]{1,80}$/.test(barcode))throw Error('Invalid return barcode.');const name=String(newProduct.name||line.name).trim(),size=String(newProduct.size||'Unspecified').trim(),color=String(newProduct.color||'Unspecified').trim();if(!name||name.length>120||!size||size.length>120||!color||color.length>120)throw Error('Invalid product details.');dest=(await one('INSERT INTO products(id,barcode,name,size,color,price,stock) VALUES((SELECT COALESCE(MAX(id),0)+1 FROM products WHERE id>0),$1,$2,$3,$4,$5,0) RETURNING id',[barcode,name,size,color,line.price])).id}
  else throw Error('Select an inventory product or generate a new barcode first.');
 }
 if(product<0&&target&&dest!==target)throw Error('This return is already linked to another product.');
 const count=Number(line.count);
 if(product>0&&current!==status&&(current==='stock'||status==='stock')&&!initial){
  const allocations=(await q('SELECT batch,SUM(-qty)::bigint AS qty FROM sale_batch_allocations WHERE sale=$1 AND product=$2 AND qty<0 GROUP BY batch ORDER BY batch',[sale,product])).rows;
  if(allocations.reduce((n,a)=>n+Number(a.qty),0)!==count)throw Error('This older return has no complete FIFO history. Review stock manually.');
  for(const a of allocations){const delta=(status==='stock'?1:-1)*Number(a.qty);if(!(await q('UPDATE stock_batches SET remaining=remaining+$2 WHERE id=$1 AND remaining+$2>=0',[a.batch,delta])).rowCount)throw Error('Original returned stock is no longer available.');}
 }
 if(product<0&&current!==status&&(current==='stock'||status==='stock')){
  if(!dest)throw Error('Missing linked inventory product.');
  if(!batch){if(current==='stock')throw Error('Missing return stock batch.');batch=(await one('INSERT INTO stock_batches(product,remaining) VALUES($1,0) RETURNING id',[dest])).id}
  const delta=(status==='stock'?1:-1)*count;
  if(!(await q('UPDATE stock_batches SET remaining=remaining+$2 WHERE id=$1 AND remaining+$2>=0',[batch,delta])).rowCount)throw Error('Returned stock has already been sold.');
 }
 // Inventory checkout has already applied the stock/FIFO movement.
 if(!(initial&&product>0)&&current!==status&&(current==='stock'||status==='stock')){
  const delta=(status==='stock'?1:-1)*count;
  if(!(await q('UPDATE products SET stock=stock+$2 WHERE id=$1 AND stock+$2>=0',[dest,delta])).rowCount)throw Error('Insufficient available stock.');
 }
 if(status==='damaged'&&!bad.length)await q('INSERT INTO bad_items(product,qty,reason,actor,return_sale) VALUES($1,$2,$3,$4,$5)',[product,count,'Damaged return',actor,sale]);
 if(status!=='damaged'&&bad.length)await q('UPDATE bad_items SET restored_at=now() WHERE id=$1',[bad[0].id]);
 await q('INSERT INTO return_dispositions(sale,product,status,target,manual_batch) VALUES($1,$2,$3,$4,$5) ON CONFLICT(sale,product) DO UPDATE SET status=excluded.status,target=excluded.target,manual_batch=excluded.manual_batch,updated_at=now()',[sale,product,status,dest,batch]);
 return true;
}
module.exports={statusOf,saveDisposition};

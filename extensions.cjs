const {permissions}=require('./business.cjs');
const access={categories:'finance',saveCategory:'superAdmin',deleteCategory:'superAdmin',suppliers:['grn','finance'],saveSupplier:'superAdmin',deleteSupplier:'superAdmin',profit:'finance',operatingCosts:'finance',deletedBills:'superAdmin',deleteBill:'superAdmin',editBill:'superAdmin',returnHistory:[['checkout','returns']],badItems:'inventory',addBadItem:'inventory',restoreBadItem:'superAdmin'};
function extensions(pool,auth,db){
 const rows=async(q,p=[]) => (await pool.query(q,p)).rows;
 const actor=()=>auth.status().user.username;
 const str=(v,n=100)=>{if(typeof v!=='string'||!v.trim()||v.trim().length>n)throw Error('Enter valid text.');return v.trim()};
 const id=v=>{if(!Number.isSafeInteger(v)||v<1)throw Error('Invalid record.');return v};
 const range=d=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(d.from)||!/^\d{4}-\d{2}-\d{2}$/.test(d.to)||d.from>d.to)throw Error('Invalid date range.');return [d.from,d.to]};
 const tx=async fn=>{const c=await pool.connect();try{await c.query('BEGIN');await c.query('SELECT pg_advisory_xact_lock(18912066)');const r=await fn(c);await c.query('COMMIT');return r}catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}};
 return {
 categories:()=>rows('SELECT kind,name FROM finance_categories WHERE active ORDER BY kind,name'),
 saveCategory:d=>{if(!['Income','Expense'].includes(d.kind))throw Error('Invalid category type.');return rows('INSERT INTO finance_categories(kind,name) VALUES($1,$2) ON CONFLICT(kind,name) DO UPDATE SET active=true',[d.kind,str(d.name,60)])},
 deleteCategory:d=>rows('UPDATE finance_categories SET active=false WHERE kind=$1 AND name=$2',[d.kind,str(d.name,60)]),
 suppliers:()=>rows('SELECT * FROM suppliers WHERE active ORDER BY name'),
 saveSupplier:d=>d.id?rows('UPDATE suppliers SET name=$1,phone=$2 WHERE id=$3 AND active',[str(d.name),String(d.phone||'').slice(0,40),id(d.id)]):rows('INSERT INTO suppliers(name,phone) VALUES($1,$2) ON CONFLICT(name) DO UPDATE SET active=true,phone=excluded.phone',[str(d.name),String(d.phone||'').slice(0,40)]),
 deleteSupplier:d=>rows('UPDATE suppliers SET active=false WHERE id=$1',[id(d)]),
 profit:d=>rows(`WITH base AS (SELECT l.*,s.discount,SUM(CASE WHEN l.qty>0 THEN l.line_total ELSE 0 END) OVER(PARTITION BY s.id) gross FROM lines l JOIN sales s ON s.id=l.sale WHERE s.deleted_at IS NULL AND (s.created AT TIME ZONE 'Asia/Colombo')::date BETWEEN $1 AND $2), net AS (SELECT *,line_total-CASE WHEN qty>0 AND gross>0 THEN discount::numeric*line_total/gross ELSE 0 END revenue FROM base), split AS (SELECT n.revenue*COALESCE(a.qty,n.qty)/n.qty revenue,CASE WHEN n.qty<0 AND EXISTS(SELECT 1 FROM bad_items d WHERE d.return_sale=n.sale AND d.product=n.product) THEN 0 ELSE COALESCE(a.qty,n.qty) END qty,b.unit_cost,b.supplier_id FROM net n LEFT JOIN sale_batch_allocations a ON a.sale=n.sale AND a.product=n.product LEFT JOIN stock_batches b ON b.id=a.batch WHERE n.qty<>0) SELECT COALESCE(sp.name,'Unattributed') supplier,ROUND(SUM(revenue))::bigint revenue,ROUND(SUM(CASE WHEN unit_cost IS NOT NULL THEN qty*unit_cost ELSE 0 END))::bigint known_cost,ROUND(SUM(CASE WHEN unit_cost IS NOT NULL THEN revenue-qty*unit_cost ELSE 0 END))::bigint known_profit,COUNT(*) FILTER(WHERE unit_cost IS NULL)::bigint unknown_lines FROM split LEFT JOIN suppliers sp ON sp.id=split.supplier_id GROUP BY sp.name ORDER BY supplier`,range(d)),
 operatingCosts:d=>rows(`SELECT COALESCE((SELECT SUM(CASE WHEN kind='Income' THEN amount ELSE -amount END) FROM cash_entries WHERE day BETWEEN $1 AND $2),0)::bigint other_net,COALESCE((SELECT SUM(base+bonus-deduction) FROM payroll WHERE period BETWEEN date_trunc('month',$1::date)::date AND date_trunc('month',$2::date)::date),0)::bigint payroll_cost,(SELECT COUNT(*) FROM bad_items WHERE restored_at IS NULL AND (created AT TIME ZONE 'Asia/Colombo')::date BETWEEN $1 AND $2)::bigint damaged_records`,range(d)),
 editBill:async d=>{await auth.confirmAdmin(d.password);return tx(async c=>{
  const {rows:[s]}=await c.query('SELECT * FROM sales WHERE id=$1 AND deleted_at IS NULL FOR UPDATE',[id(d.id)]);
  if(!s||s.original||s.total<0||(await c.query('SELECT 1 FROM sales WHERE original=$1',[s.id])).rowCount)throw Error('Only active original bills without returns may be corrected.');
  const reason=str(d.reason,180),method=d.method;
  const {rows:[r]}=await c.query('SELECT SUM(line_total)::bigint subtotal FROM lines WHERE sale=$1',[s.id]);
  if(!Number.isSafeInteger(d.discount)||d.discount<0||d.discount>r.subtotal||!['Cash','Card','Split'].includes(method))throw Error('Invalid discount or payment method.');
  const total=r.subtotal-d.discount,card=method==='Card'?total:method==='Cash'?0:d.card;
  if(!Number.isSafeInteger(card)||card<0||card>total||method==='Split'&&(card===0||card===total))throw Error('Invalid card amount.');
  const paid=method==='Card'?total:d.paid+card;
  if(!Number.isSafeInteger(paid)||paid<total||paid>1e13||method!=='Card'&&(!Number.isSafeInteger(d.paid)||d.paid<0))throw Error('Invalid cash received.');
  const {rows:[after]}=await c.query('UPDATE sales SET discount=$2,total=$3,method=$4,card_amount=$5,paid=$6 WHERE id=$1 RETURNING *',[s.id,d.discount,total,method,card,paid]);
  await c.query('INSERT INTO bill_edits(sale,actor,reason,before_data,after_data) VALUES($1,$2,$3,$4,$5)',[s.id,actor(),reason,JSON.stringify(s),JSON.stringify(after)]);
  return true;
 })},
 deletedBills:()=>rows('SELECT id,created,total,deleted_at,deleted_by,delete_reason FROM sales WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC LIMIT 500'),
 deleteBill:async d=>{await auth.confirmAdmin(d.password);return tx(async c=>{const {rows:[s]}=await c.query('SELECT * FROM sales WHERE id=$1 AND deleted_at IS NULL FOR UPDATE',[id(d.id)]);if(!s||s.original)throw Error('Only original sales without returns can be voided.');if((await c.query('SELECT 1 FROM sales WHERE original=$1',[s.id])).rowCount)throw Error('Sale has a return or exchange.');await c.query('UPDATE stock_batches b SET remaining=b.remaining+a.qty FROM sale_batch_allocations a WHERE a.sale=$1 AND b.id=a.batch',[s.id]);await c.query('UPDATE products p SET stock=p.stock+l.qty FROM lines l WHERE l.sale=$1 AND p.id=l.product AND p.id>0',[s.id]);await c.query('SELECT pos_reconcile_stock(product) FROM lines WHERE sale=$1 AND product>0',[s.id]);await c.query('UPDATE sales SET deleted_at=now(),deleted_by=$2,delete_reason=$3 WHERE id=$1',[s.id,actor(),str(d.reason,180)])})},
 returnHistory:()=>rows('SELECT s.id,s.original,s.created,s.total,l.product,l.name,l.qty,p.barcode FROM sales s JOIN lines l ON l.sale=s.id JOIN products p ON p.id=l.product WHERE s.original IS NOT NULL AND s.deleted_at IS NULL AND l.qty<0 ORDER BY s.id DESC LIMIT 1000'),
 badItems:()=>rows('SELECT b.*,p.name,p.barcode FROM bad_items b JOIN products p ON p.id=b.product ORDER BY b.id DESC LIMIT 1000'),
 restoreBadItem:d=>tx(async c=>{const {rows:[r]}=await c.query('UPDATE bad_items SET restored_at=now() WHERE id=$1 AND restored_at IS NULL RETURNING product,qty',[id(d)]);if(!r)throw Error('Already restored or missing.');await c.query('UPDATE products SET stock=stock+$2 WHERE id=$1',[r.product,r.qty]);await c.query('SELECT pos_reconcile_stock($1)',[r.product])}),
 addBadItem:d=>tx(async c=>{const p=id(d.product),qty=id(d.qty);if(qty>100000)throw Error('Quantity too high.');const r=await c.query('UPDATE products SET stock=stock-$2 WHERE id=$1 AND stock >= $2 RETURNING id',[p,qty]);if(!r.rowCount)throw Error('Insufficient stock.');await c.query('INSERT INTO bad_items(product,qty,reason,actor) VALUES($1,$2,$3,$4)',[p,qty,str(d.reason,180),actor()]);await c.query('SELECT pos_reconcile_stock($1)',[p])})
 }
}
module.exports={extensions,access};

const money=value=>Number.isSafeInteger(value)&&value>=0&&value<=1e12
const date=value=>{
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||!Number.isFinite(Date.parse(value))||new Date(value).toISOString().slice(0,10)!==value)throw Error('Enter a valid date.')
 return value
}
const text=(value,max,required=true)=>{
 const cleaned=typeof value==='string'?value.trim():''
 if((required&&!cleaned)||cleaned.length>max)throw Error('Enter valid text, up to '+max+' characters.')
 return cleaned
}
const amount=(value,min=1)=>{
 if(!money(value)||value<min)throw Error('Enter a valid amount.')
 return value
}
const range=data=>{
 const from=date(data.from),to=date(data.to)
 if(from>to)throw Error('Start date must be before or equal to end date.')
 return [from,to]
}
const id=value=>{
 if(!Number.isSafeInteger(value)||value<1)throw Error('Select a valid record.')
 return value
}
async function transaction(pool,fn){
 const client=await pool.connect()
 try{await client.query('BEGIN');const result=await fn(client);await client.query('COMMIT');return result}
 catch(error){await client.query('ROLLBACK');throw error}
 finally{client.release()}
}
const permissions={
 getFinance:'finance',addCashEntry:'finance',getStaff:'hrm',saveEmployee:'hrm',getPayroll:'hrm',savePayroll:'hrm',paySalary:'hrm',
 myStaff:'session',grnProducts:'grn',getGrns:'grn',addGrn:'grn',getGrn:'grn',payGrn:'grn'
}

function business(pool,auth){
 const rows=async(sql,args=[]) => (await pool.query(sql,args)).rows
 const actor=()=>auth.status().user.username
 const token=value=>{
  if(typeof value!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value))throw Error('Refresh the form and try again.')
  return value
 }
 const grnRows=async bounds=>rows(`SELECT g.id,g.day::text,g.supplier,g.supplier_id,g.invoice,g.total,g.method,g.actor,
 COALESCE(p.amount,0)::bigint AS paid,(g.total-COALESCE(p.amount,0))::bigint AS balance
 FROM grns g LEFT JOIN (SELECT grn,SUM(amount) amount FROM grn_payments GROUP BY grn) p ON p.grn=g.id
 WHERE ${bounds.length===1?'g.id=$1':'g.day BETWEEN $1 AND $2'} ORDER BY g.id DESC`,bounds)
 return {
  getFinance:data=>rows(`SELECT day::text,kind,category,note,amount FROM (
   SELECT day,kind,category,note,amount FROM cash_entries WHERE day BETWEEN $1 AND $2
   UNION ALL SELECT (created AT TIME ZONE 'Asia/Colombo')::date,CASE WHEN total>=0 THEN 'Income' ELSE 'Expense' END,
    'POS sales', 'Receipt #'||id, abs(total) FROM sales WHERE deleted_at IS NULL AND (created AT TIME ZONE 'Asia/Colombo')::date BETWEEN $1 AND $2
   UNION ALL SELECT paid_on,'Expense','Salary','Payroll #'||id,base+bonus-deduction FROM payroll WHERE paid_on BETWEEN $1 AND $2
   UNION ALL SELECT day,'Expense','GRN payment','GRN #'||grn,amount FROM grn_payments WHERE day BETWEEN $1 AND $2
  ) entry ORDER BY day DESC,category,note`,range(data)),
  addCashEntry:async data=>{
   if(!['Income','Expense'].includes(data.kind))throw Error('Choose Income or Expense.')
   if(!(await rows('SELECT 1 FROM finance_categories WHERE kind=$1 AND name=$2 AND active',[data.kind,data.category])).length)throw Error('Select an active category.')
   await rows('INSERT INTO cash_entries(day,kind,category,note,amount,actor) VALUES($1,$2,$3,$4,$5,$6)',[date(data.day),data.kind,text(data.category,60),text(data.note,180,false),amount(data.amount),actor()])
  },
  getStaff:()=>rows('SELECT id,name,login,title,phone,joined::text,base_salary,active FROM employees ORDER BY name,id'),
  saveEmployee:async data=>{
   const login=text(data.login,40,false).toLowerCase()||null
   if(login&&!/^[a-z0-9._-]{3,40}$/.test(login))throw Error('Enter the staff login username or leave it blank.')
   const fields=[text(data.name,100),login,text(data.title,80),text(data.phone,40,false),date(data.joined),amount(data.base_salary,0),data.active!==false]
   if(data.id){
    const updated=await rows('UPDATE employees SET name=$1,login=$2,title=$3,phone=$4,joined=$5,base_salary=$6,active=$7 WHERE id=$8 RETURNING id',[...fields,id(data.id)])
    if(!updated.length)throw Error('Employee not found.')
   }else await rows('INSERT INTO employees(name,login,title,phone,joined,base_salary,active) VALUES($1,$2,$3,$4,$5,$6,$7)',fields)
  },
  getPayroll:data=>rows(`SELECT p.id,e.name,p.period::text,p.base,p.bonus,p.deduction,(p.base+p.bonus-p.deduction) net,p.paid_on::text
    FROM payroll p JOIN employees e ON e.id=p.employee WHERE p.period BETWEEN $1 AND $2 ORDER BY p.period DESC,p.id DESC`,range(data)),
  savePayroll:async data=>{
   const period=date(data.period)
   if(!period.endsWith('-01'))throw Error('Select a salary month.')
   const bonus=amount(data.bonus,0),deduction=amount(data.deduction,0)
   const [employee]=await rows('SELECT base_salary FROM employees WHERE id=$1 AND active',[id(data.employee)])
   if(!employee)throw Error('Select an active employee.')
   if(deduction>employee.base_salary+bonus)throw Error('Deduction is greater than the gross salary.')
   await rows('INSERT INTO payroll(employee,period,base,bonus,deduction) VALUES($1,$2,$3,$4,$5)',[data.employee,period,employee.base_salary,bonus,deduction])
  },
  paySalary:async data=>{
   const paid=await rows('UPDATE payroll SET paid_on=$1 WHERE id=$2 AND paid_on IS NULL AND period<=$1 RETURNING id',[date(data.day),id(data.id)])
   if(!paid.length)throw Error('Salary is already paid, missing, or dated before its payroll period.')
  },
  myStaff:async()=>{
   const [profile]=await rows('SELECT id,name,title,joined::text,base_salary FROM employees WHERE login=$1 AND active',[actor().toLowerCase()])
   if(!profile)return {profile:null,payroll:[]}
   const payroll=await rows('SELECT id,period::text,base,bonus,deduction,base+bonus-deduction AS net,paid_on::text FROM payroll WHERE employee=$1 ORDER BY period DESC',[profile.id])
   return {profile,payroll}
  },
  grnProducts:()=>rows('SELECT id,name,size,color FROM products WHERE id>0 ORDER BY name,size,color'),
  getGrns:data=>grnRows(range(data)),
  getGrn:async value=>{
   const [grn]=await grnRows([id(value)])
   if(!grn)throw Error('GRN not found.')
   return {...grn,items:await rows('SELECT product,name,qty,cost FROM grn_items WHERE grn=$1 ORDER BY name',[grn.id]),payments:await rows('SELECT day::text,amount FROM grn_payments WHERE grn=$1 ORDER BY id',[grn.id])}
  },
  addGrn:data=>transaction(pool,async client=>{
   const key=token(data.token)
   await client.query('SELECT pg_advisory_xact_lock(18912066)')
   const {rows:[previous]}=await client.query('SELECT id,actor FROM grns WHERE token=$1',[key])
   if(previous){if(previous.actor!==actor())throw Error('Invalid GRN reference.');return previous.id}
   const day=date(data.day)
   const supplierId=id(data.supplierId);const {rows:[supplierRow]}=await client.query('SELECT name FROM suppliers WHERE id=$1 AND active',[supplierId]);if(!supplierRow)throw Error('Select an active supplier.');const supplier=supplierRow.name,invoice=text(data.invoice,80,false)
   const paid=amount(data.paid,0)
   if(!Array.isArray(data.items)||!data.items.length||data.items.length>100)throw Error('Enter one to 100 GRN items.')
   const seen=new Set()
   const items=data.items.map(line=>{
    const product=id(line.product)
    if(seen.has(product))throw Error('Add each product only once.')
    seen.add(product)
    if(!Number.isInteger(line.qty)||line.qty<1||line.qty>100000)throw Error('Quantity must be between 1 and 100,000.')
    return {product,qty:line.qty,cost:amount(line.cost)}
   })
   const total=amount(items.reduce((sum,line)=>sum+line.qty*line.cost,0))
   const valid={Cash:paid===total,Credit:paid===0,Mixed:paid>0&&paid<total}
   if(!Object.hasOwn(valid,data.method)||!valid[data.method])throw Error('Cash must pay the full amount, Credit must pay zero, and Mixed needs a partial payment.')
   const {rows:[grn]}=await client.query('INSERT INTO grns(day,supplier,invoice,total,method,actor,token,supplier_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id',[day,supplier,invoice,total,data.method,actor(),key,supplierId])
   for(const item of items){
    const {rows:[product]}=await client.query('UPDATE products SET stock=stock+$1 WHERE id=$2 AND stock+$1<=10000000 RETURNING name',[item.qty,item.product])
    if(!product)throw Error('Stock variant not found or stock limit exceeded.')
    await client.query('INSERT INTO grn_items(grn,product,name,qty,cost) VALUES($1,$2,$3,$4,$5)',[grn.id,item.product,product.name,item.qty,item.cost])
    await client.query('INSERT INTO stock_batches(product,grn,supplier_id,unit_cost,remaining) VALUES($1,$2,$3,$4,$5)',[item.product,grn.id,supplierId,item.cost,item.qty])
   }
   if(paid)await client.query('INSERT INTO grn_payments(grn,day,amount) VALUES($1,$2,$3)',[grn.id,day,paid])
   return grn.id
  }),
  payGrn:data=>transaction(pool,async client=>{
   const grn=id(data.id),paid=amount(data.amount),day=date(data.day)
   const {rows:[record]}=await client.query('SELECT total,day::text FROM grns WHERE id=$1 FOR UPDATE',[grn])
   if(!record||day<record.day)throw Error('Choose a valid GRN and payment date.')
   const {rows:[entry]}=await client.query('SELECT COALESCE(SUM(amount),0)::bigint AS paid FROM grn_payments WHERE grn=$1',[grn])
   if(paid>record.total-entry.paid)throw Error('Payment exceeds the outstanding balance.')
   await client.query('INSERT INTO grn_payments(grn,day,amount) VALUES($1,$2,$3)',[grn,day,paid])
  })
 }
}
module.exports={business,permissions}

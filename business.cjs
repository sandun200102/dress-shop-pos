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
 getFinance:'finance',addCashEntry:'finance',getStaff:'hrm',saveEmployee:'hrm',deleteEmployee:'superAdmin',getPayroll:'hrm',savePayroll:'hrm',paySalary:'hrm',
 listStaffRoles:['hrm','superAdmin'],saveStaffRole:'superAdmin',staffOptions:'hrm',staffMonth:'hrm',markStaffAttendance:'hrm',markMyAttendance:'session',recordAdvance:'hrm',myStaff:'session',grnProducts:'grn',getGrns:'grn',addGrn:'grn',getGrn:'grn',payGrn:'grn'
}

function business(pool,auth){
 const rows=async(sql,args=[]) => (await pool.query(sql,args)).rows
 const actor=()=>auth.status().user.username
 const token=value=>{
  if(typeof value!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value))throw Error('Refresh the form and try again.')
  return value
 }
 const today=()=>new Date(Date.now()+19800000).toISOString().slice(0,10)
 const salaryMonth=value=>{
  const period=date(value)
  if(!period.endsWith('-01'))throw Error('Select a salary month.')
  return period
 }
 const employeeLock=async(client,employee)=>{
  const {rows:[entry]}=await client.query('SELECT *,joined::text FROM employees WHERE id=$1 FOR UPDATE',[id(employee)])
  if(!entry)throw Error('Select an employee.')
  return entry
 }
 const ensureOpen=async(client,employee,period)=>{
  if((await client.query('SELECT 1 FROM payroll WHERE employee=$1 AND period=$2 AND paid_on IS NOT NULL',[employee,period])).rows.length)throw Error('This salary month is already paid.')
 }
 async function staffMonth(client,employee,period){
  const args=[employee.id,period]
  const {rows:attendance}=await client.query(`SELECT day::text,overtime_minutes FROM staff_attendance
   WHERE employee=$1 AND day >= $2::date AND day < $2::date + interval '1 month' ORDER BY day`,args)
  const {rows:advances}=await client.query(`SELECT id,day::text,amount,note FROM staff_advances
   WHERE employee=$1 AND day >= $2::date AND day < $2::date + interval '1 month' ORDER BY day,id`,args)
  const {rows:[payroll]}=await client.query('SELECT *,paid_on::text,period::text,base+bonus-deduction AS net FROM payroll WHERE employee=$1 AND period=$2',args)
  const overtime_minutes=attendance.reduce((sum,row)=>sum+row.overtime_minutes,0)
  const attendance_days=attendance.length
  const base=employee.pay_type==='daily'?employee.base_salary*attendance_days:employee.base_salary
  const bonus=Math.round(employee.overtime_rate*overtime_minutes/60)
  const deduction=advances.reduce((sum,row)=>sum+row.amount,0)
  const draft={base,bonus,deduction,net:base+bonus-deduction,overtime_minutes,attendance_days}
  return {attendance,advances,payroll:payroll??null,estimate:payroll?.paid_on?payroll:draft}
 }
 const markAttendance=(data,self)=>transaction(pool,async client=>{
  const day=self?today():date(data.day)
  const month=day.slice(0,7)+'-01'
  if(day>today())throw Error('Attendance cannot be marked in advance.')
  const employee=await employeeLock(client,self?(await client.query('SELECT id FROM employees WHERE login=$1 AND active',[actor().toLowerCase()])).rows[0]?.id:data.employee)
  if(!employee.active||day<employee.joined)throw Error('Attendance date is outside active employment.')
  if(self&&employee.login!==actor().toLowerCase())throw Error('Your payroll account link changed. Reload the dashboard.')
  await ensureOpen(client,employee.id,month)
  if(!Number.isInteger(data.minutes)||data.minutes<0||data.minutes>1440)throw Error('Enter overtime between 0 and 24 hours.')
  await client.query(`INSERT INTO staff_attendance(employee,day,overtime_minutes) VALUES($1,$2,$3)
   ON CONFLICT(employee,day) DO UPDATE SET overtime_minutes=excluded.overtime_minutes`,[employee.id,day,data.minutes])
 })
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
   UNION ALL SELECT day,'Expense','Salary advance','Advance #'||id,amount FROM staff_advances WHERE day BETWEEN $1 AND $2
   UNION ALL SELECT day,'Expense','GRN payment','GRN #'||grn,amount FROM grn_payments WHERE day BETWEEN $1 AND $2
  ) entry ORDER BY day DESC,category,note`,range(data)),
  addCashEntry:async data=>{
   if(!['Income','Expense'].includes(data.kind))throw Error('Choose Income or Expense.')
   if(!(await rows('SELECT 1 FROM finance_categories WHERE kind=$1 AND name=$2 AND active',[data.kind,data.category])).length)throw Error('Select an active category.')
   await rows('INSERT INTO cash_entries(day,kind,category,note,amount,actor) VALUES($1,$2,$3,$4,$5,$6)',[date(data.day),data.kind,text(data.category,60),text(data.note,180,false),amount(data.amount),actor()])
  },
  listStaffRoles:()=>rows('SELECT id,name FROM staff_roles ORDER BY name'),
  saveStaffRole:data=>rows('INSERT INTO staff_roles(name) VALUES($1)',[text(data.name,80)]),
  staffOptions:()=>auth.staffOptions(),
  getStaff:()=>rows('SELECT e.*,e.joined::text,COALESCE(r.name,e.title) AS title FROM employees e LEFT JOIN staff_roles r ON r.id=e.job_role ORDER BY e.name,e.id'),
  deleteEmployee:data=>transaction(pool,async client=>{
   const employee=await employeeLock(client,data.id)
   if(employee.archived_at)return
   await client.query('UPDATE employees SET archived_at=now(),active=false,login=NULL WHERE id=$1',[employee.id])
  }),
  saveEmployee:data=>transaction(pool,async client=>{
   const login=text(data.login,40,false).toLowerCase()||null
   const previous=data.id?await employeeLock(client,data.id):null
   if(previous?.archived_at)throw Error('Archived employees cannot be edited.')
   if(login&&login!==previous?.login&&!auth.staffOptions().some(user=>user.active&&user.username.toLowerCase()===login))throw Error('Select an active staff account.')
   const jobRole=data.job_role==null?null:id(data.job_role)
   const {rows:[role]}=jobRole?await client.query('SELECT name FROM staff_roles WHERE id=$1',[jobRole]):{rows:[]}
   if(jobRole&&!role)throw Error('Select an existing job role.')
   if(!['monthly','daily'].includes(data.pay_type))throw Error('Select a pay type.')
   const fields=[text(data.name,100),login,role?.name??text(previous?.title,80),text(data.phone,40,false),date(data.joined),amount(data.base_salary,0),data.active!==false,jobRole,data.pay_type,amount(data.overtime_rate,0),text(data.bank_name,100,false),text(data.bank_branch,100,false),text(data.bank_account,64,false),text(data.bank_holder,100,false)]
   if(previous){
    await client.query(`UPDATE employees SET name=$1,login=$2,title=$3,phone=$4,joined=$5,base_salary=$6,active=$7,job_role=$8,pay_type=$9,overtime_rate=$10,bank_name=$11,bank_branch=$12,bank_account=$13,bank_holder=$14 WHERE id=$15`,[...fields,previous.id])
   }else await client.query(`INSERT INTO employees(name,login,title,phone,joined,base_salary,active,job_role,pay_type,overtime_rate,bank_name,bank_branch,bank_account,bank_holder) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,fields)
  }),
  getPayroll:data=>rows(`SELECT p.id,e.name,p.period::text,p.base,p.bonus,p.deduction,p.generated,p.attendance_days,p.overtime_minutes,(p.base+p.bonus-p.deduction) net,p.paid_on::text
    FROM payroll p JOIN employees e ON e.id=p.employee WHERE p.period BETWEEN $1 AND $2 ORDER BY p.period DESC,p.id DESC`,range(data)),
  staffMonth:data=>transaction(pool,async client=>staffMonth(client,await employeeLock(client,data.employee),salaryMonth(data.period))),
  markStaffAttendance:data=>markAttendance(data,false),
  markMyAttendance:data=>markAttendance(data,true),
  recordAdvance:data=>transaction(pool,async client=>{
   const employee=await employeeLock(client,data.employee)
   const day=date(data.day)
   const key=token(data.token)
   const {rows:[previous]}=await client.query('SELECT employee,day::text,amount,note,actor FROM staff_advances WHERE token=$1',[key])
   const advance=amount(data.amount),note=text(data.note,180,false)
   if(previous){
    if(previous.employee!==employee.id||previous.day!==day||previous.amount!==advance||previous.note!==note||previous.actor!==actor())throw Error('This advance reference has already been used.')
    return
   }
   if(!employee.active||day>today()||day<employee.joined)throw Error('Select a valid advance payment date for this employee.')
   await ensureOpen(client,employee.id,day.slice(0,7)+'-01')
   await client.query('INSERT INTO staff_advances(employee,day,amount,note,actor,token) VALUES($1,$2,$3,$4,$5,$6)',[employee.id,day,advance,note,actor(),key])
  }),
  savePayroll:data=>transaction(pool,async client=>{
   const period=salaryMonth(data.period)
   const employee=await employeeLock(client,data.employee)
   if(period>today()||period.slice(0,7)<employee.joined.slice(0,7))throw Error('Select a salary month within employment.')
   await ensureOpen(client,employee.id,period)
   const {estimate}=await staffMonth(client,employee,period)
   if(estimate.net<0)throw Error('Advances exceed earnings for this month. Salary cannot be finalized yet.')
   const {rows:[payroll]}=await client.query(`INSERT INTO payroll(employee,period,base,bonus,deduction,generated,attendance_days,overtime_minutes) VALUES($1,$2,$3,$4,$5,true,$6,$7)
     ON CONFLICT(employee,period) DO UPDATE SET base=excluded.base,bonus=excluded.bonus,deduction=excluded.deduction,generated=true,attendance_days=excluded.attendance_days,overtime_minutes=excluded.overtime_minutes
     RETURNING id,period::text,base,bonus,deduction,base+bonus-deduction AS net,attendance_days,overtime_minutes,generated,paid_on::text`,[employee.id,period,estimate.base,estimate.bonus,estimate.deduction,estimate.attendance_days,estimate.overtime_minutes])
   return {...payroll,name:employee.name}
  }),
  paySalary:data=>transaction(pool,async client=>{
   const day=date(data.day)
   const {rows:[entry]}=await client.query('SELECT employee FROM payroll WHERE id=$1',[id(data.id)])
   if(!entry)throw Error('Salary record not found.')
   const employee=await employeeLock(client,entry.employee)
   const {rows:[row]}=await client.query('SELECT *,period::text,paid_on::text FROM payroll WHERE id=$1',[data.id])
   if(row.paid_on||day<row.period||day>today())throw Error('Salary is already paid or the payment date is invalid.')
   if(row.generated){
    const {estimate,advances,attendance}=await staffMonth(client,employee,row.period)
    if(['base','bonus','deduction','attendance_days','overtime_minutes'].some(key=>row[key]!==estimate[key]))throw Error('Salary inputs changed. Generate the report again before marking paid.')
    if([...advances,...attendance].some(entry=>entry.day>day))throw Error('Payment date must be on or after the attendance and advance dates.')
   }else if((await staffMonth(client,employee,row.period)).advances.length){
    throw Error('Generate the report to deduct the recorded advances before marking paid.')
   }
   await client.query('UPDATE payroll SET paid_on=$1 WHERE id=$2',[day,row.id])
  }),
  myStaff:()=>transaction(pool,async client=>{
   const {rows:[linked]}=await client.query('SELECT id FROM employees WHERE login=$1 AND active',[actor().toLowerCase()])
   if(!linked)return {profile:null,payroll:[]}
   const employee=await employeeLock(client,linked.id)
   if(!employee.active||employee.login!==actor().toLowerCase())return {profile:null,payroll:[]}
   const {rows:payroll}=await client.query('SELECT id,period::text,base,bonus,deduction,base+bonus-deduction AS net,paid_on::text,generated,attendance_days,overtime_minutes FROM payroll WHERE employee=$1 ORDER BY period DESC',[employee.id])
   const {id:employeeId,name,title,joined,base_salary,pay_type,overtime_rate}=employee
   const day=today()
   return {profile:{id:employeeId,name,title,joined,base_salary,pay_type,overtime_rate},history:payroll,day,...await staffMonth(client,employee,day.slice(0,7)+'-01')}
  }),
  grnProducts:()=>rows('SELECT id,name,size,color,barcode,price FROM products WHERE id>0 ORDER BY name,size,color'),
  getGrns:data=>grnRows(range(data)),
  getGrn:async value=>{
   const [grn]=await grnRows([id(value)])
   if(!grn)throw Error('GRN not found.')
   return {...grn,items:await rows('SELECT product,name,qty,cost,selling_price FROM grn_items WHERE grn=$1 ORDER BY name',[grn.id]),payments:await rows('SELECT day::text,amount FROM grn_payments WHERE grn=$1 ORDER BY id',[grn.id])}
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
    const sellingPrice=amount(line.sellingPrice);if(sellingPrice>100000000)throw Error('Selling price exceeds the supported limit.');return {product,qty:line.qty,cost:amount(line.cost),sellingPrice}
   })
   const total=amount(items.reduce((sum,line)=>sum+line.qty*line.cost,0))
   const valid={Cash:paid===total,Credit:paid===0,Mixed:paid>0&&paid<total}
   if(!Object.hasOwn(valid,data.method)||!valid[data.method])throw Error('Cash must pay the full amount, Credit must pay zero, and Mixed needs a partial payment.')
   const {rows:[grn]}=await client.query('INSERT INTO grns(day,supplier,invoice,total,method,actor,token,supplier_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id',[day,supplier,invoice,total,data.method,actor(),key,supplierId])
   for(const item of items){
    const {rows:[product]}=await client.query('UPDATE products SET stock=stock+$1,price=$3 WHERE id=$2 AND stock+$1<=10000000 RETURNING name',[item.qty,item.product,item.sellingPrice])
    if(!product)throw Error('Stock variant not found or stock limit exceeded.')
    await client.query('INSERT INTO grn_items(grn,product,name,qty,cost,selling_price) VALUES($1,$2,$3,$4,$5,$6)',[grn.id,item.product,product.name,item.qty,item.cost,item.sellingPrice])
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

import React,{useEffect,useRef,useState} from 'react'
import paperOptions from '../print-paper.json'
import {dayKey} from './workspace.jsx'

const money=value=>new Intl.NumberFormat('en-LK',{minimumFractionDigits:2,maximumFractionDigits:2}).format(value/100)
const cents=value=>{
 const text=String(value??'').trim()
 if(!text)return 0
 if(!/^\d+(\.\d{1,2})?$/.test(text))throw Error('Enter a valid amount with up to two decimal places.')
 const [whole,fraction='']=text.split('.')
 return Number(whole)*100+Number(fraction.padEnd(2,'0'))
}
const format=value=>'Rs. '+money(value)
const esc=value=>String(value??'—').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]))
const month=()=>dayKey().slice(0,7)

const fields=event=>Object.fromEntries(new FormData(event.currentTarget))

export function previewHtml(html,printLabel='Print document',profile=null){
 const dialog=document.createElement('dialog')
 const frame=document.createElement('iframe')
 frame.title='Document preview'
 const controls=document.createElement('div')
 const print=document.createElement('button')
 print.textContent=printLabel
 print.type='button'
 print.disabled=true
 frame.onload=()=>{print.disabled=false}
 frame.srcdoc=html
 print.onclick=()=>{frame.contentWindow.focus();frame.contentWindow.print()}
 const close=document.createElement('button')
 close.textContent='Close preview'
 close.type='button'
 close.onclick=()=>dialog.close()
 controls.append(print,close)
 dialog.className='receipt-preview'
 dialog.append(controls)
 if(profile){
  const info=document.createElement('p')
  info.className='receipt-print-info'
  info.textContent=profile.paper+(profile.printer?.trim()?' · Preferred printer: '+profile.printer.trim():'')
  dialog.append(info)
 }
 dialog.append(frame)
 dialog.addEventListener('close',()=>dialog.remove(),{once:true})
 document.body.append(dialog)
 dialog.showModal()
}

export function printReport({shop,title,subtitle,columns,records,summary,profile}){
 const {paper}=profile
 const {page,width,margin}=paperOptions[paper]
 const thermal=paper!=='A5'
 const cells=records.map(row=>thermal
  ?'<section>'+row.map((cell,i)=>'<div><strong>'+esc(columns[i])+':</strong> '+esc(cell)+'</div>').join('')+'</section>'
  :'<tr>'+row.map(cell=>'<td>'+esc(cell)+'</td>').join('')+'</tr>').join('')
 const report=thermal?cells:'<table><thead><tr>'+columns.map(label=>'<th>'+esc(label)+'</th>').join('')+'</tr></thead><tbody>'+cells+'</tbody></table>'
 previewHtml(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>
 @page{size:${page};margin:${margin}}*{box-sizing:border-box}body{margin:0;background:#fff;color:#000;font:${thermal?'8':'10'}pt/1.4 Arial,sans-serif}
 main{width:100%;max-width:${width};margin:auto;overflow-wrap:anywhere}h1,h2,p{margin:0 0 2mm}header{text-align:center;margin-bottom:3mm}
 section,tr{break-inside:avoid}section{padding:2mm 0;border-top:1px dashed #666}table{width:100%;border-collapse:collapse}
 th,td{text-align:left;padding:1.25mm .75mm;border-bottom:1px solid #bbb}thead{display:table-header-group}
 footer{margin-top:3mm;border-top:1px solid #333;padding-top:2mm;break-inside:avoid}
 </style></head><body><main><header><h1>${esc(shop)}</h1><h2>${esc(title)}</h2><p>${esc(subtitle)}</p></header>
 ${report||'<p>No records.</p>'}<footer>${summary.map(line=>'<p>'+esc(line)+'</p>').join('')}</footer></main></body></html>`,'Print document',profile)
}

function useRange(rpc,action){
 const [from,setFrom]=useState(()=>month()+'-01')
 const [to,setTo]=useState(dayKey)
 const [rows,setRows]=useState([])
 const [error,setError]=useState('')
 async function reload(){
  if(!from||!to||from>to){setRows([]);setError('Choose a valid date range.');return}
  try{setRows(await rpc(action,{from,to}));setError('')}
  catch(error){setRows([]);setError(error.message)}
 }
 useEffect(()=>{reload()},[from,to,action])
 return {from,to,setFrom,setTo,rows,error,reload}
}

function Range({report}){
 return <div className="business-fields">
  <label>From<input type="date" value={report.from} onChange={e=>report.setFrom(e.target.value)}/></label>
  <label>To<input type="date" value={report.to} onChange={e=>report.setTo(e.target.value)}/></label>
 </div>
}
function ReportHeader({title,report,print}){
 return <><h2>{title}</h2><div className="business-toolbar"><Range report={report}/><button type="button" onClick={print} disabled={!!report.error}>Print report</button></div>{report.error&&<p className="bad">{report.error}</p>}</>
}
function Table({columns,rows}){
 return <div className="business-table"><table><thead><tr>{columns.map((label,i)=><th key={i}>{label}</th>)}</tr></thead>
 <tbody>{rows.map((row,i)=><tr key={i}>{row.map((cell,j)=><td key={j}>{cell}</td>)}</tr>)}</tbody></table>{!rows.length&&<p className="muted">No records.</p>}</div>
}
function saveForm(event,run,save){
 event.preventDefault()
 const form=event.currentTarget
 const data=fields(event)
 run(()=>save(data,form))
}
export function Finance({rpc,run,working,notify,shop,profile}){
 const report=useRange(rpc,'getFinance')
 const income=report.rows.filter(row=>row.kind==='Income').reduce((sum,row)=>sum+row.amount,0)
 const expense=report.rows.filter(row=>row.kind==='Expense').reduce((sum,row)=>sum+row.amount,0)
 const columns=['Date','Type','Category','Reference','Amount']
 const records=report.rows.map(row=>[row.day,row.kind,row.category,row.note,format(row.amount)])
 const summary=['Income '+format(income),'Expenses '+format(expense),'Net '+format(income-expense)]
 return <>
  <section className="card"><h2>Record income or expense</h2>
   <form className="business-fields" onSubmit={e=>saveForm(e,run,async(data,form)=>{await rpc('addCashEntry',{...data,amount:cents(data.amount)});form.reset();await report.reload();notify('Entry saved.')})}>
    <label>Date<input name="day" type="date" required defaultValue={dayKey()}/></label>
    <label>Type<select name="kind"><option>Income</option><option>Expense</option></select></label>
    <label>Category<input name="category" maxLength={60} required placeholder="e.g. Rent"/></label>
    <label>Amount (Rs.)<input name="amount" inputMode="decimal" required/></label>
    <label>Reference or note<input name="note" maxLength={180}/></label>
    <button disabled={working}>Save entry</button>
   </form>
  </section>
  <section className="card"><ReportHeader title="Income & expense report" report={report} print={()=>printReport({shop,title:'Income & expense report',subtitle:report.from+' to '+report.to,columns,records,summary,profile})}/>
   <div className="business-totals">{summary.map(item=><strong key={item}>{item}</strong>)}</div>
   <p className="muted">Includes net POS transactions, paid payroll and supplier payments. Credit balances appear in GRN reports.</p>
   <Table columns={columns} rows={records}/>
  </section>
 </>
}
const salaryColumns=['Employee','Month','Base','Bonus','Deduction','Net','Paid on']
const salaryRow=row=>[row.name,row.period.slice(0,7),format(row.base),format(row.bonus),format(row.deduction),format(row.net),row.paid_on||'Unpaid']
export function HRM({rpc,run,working,notify,shop,profile}){
 const [staff,setStaff]=useState([])
 const [editing,setEditing]=useState(null)
 const report=useRange(rpc,'getPayroll')
 const loadStaff=()=>rpc('getStaff').then(setStaff)
 useEffect(()=>{loadStaff().catch(error=>notify(error.message,true))},[])
 const records=report.rows.map(salaryRow)
 const paid=report.rows.reduce((sum,row)=>sum+(row.paid_on?row.net:0),0)
 const due=report.rows.reduce((sum,row)=>sum+(!row.paid_on?row.net:0),0)
 return <>
  <section className="card"><h2>{editing?'Edit employee':'Add employee'}</h2>
   <form key={editing?.id??'new'} className="business-fields" onSubmit={e=>saveForm(e,run,async(data,form)=>{
    await rpc('saveEmployee',{...data,id:editing?.id,base_salary:cents(data.salary),active:data.active==='true'})
    form.reset();setEditing(null);await loadStaff();notify('Employee saved.')
   })}>
    <label>Name<input name="name" required defaultValue={editing?.name}/></label>
    <label>POS username<input name="login" defaultValue={editing?.login??''} placeholder="Existing login, optional"/></label>
    <label>Job title<input name="title" required defaultValue={editing?.title}/></label>
    <label>Phone<input name="phone" type="tel" defaultValue={editing?.phone}/></label>
    <label>Joined<input name="joined" type="date" required defaultValue={editing?.joined??dayKey()}/></label>
    <label>Base salary (Rs.)<input name="salary" inputMode="decimal" required defaultValue={editing?editing.base_salary/100:''}/></label>
    <label>Status<select name="active" defaultValue={editing?.active===false?'false':'true'}><option value="true">Active</option><option value="false">Inactive</option></select></label>
    <button disabled={working}>Save employee</button>{editing&&<button type="button" onClick={()=>setEditing(null)}>Cancel</button>}
   </form>
   <Table columns={['Employee','POS account','Job title','Phone','Status','']} rows={staff.map(row=>[row.name,row.login??'—',row.title,row.phone||'—',row.active?'Active':'Inactive',<button type="button" onClick={()=>setEditing(row)}>Edit</button>])}/>
  </section>
  <section className="card"><h2>Prepare monthly salary</h2>
   <form className="business-fields" onSubmit={e=>saveForm(e,run,async(data,form)=>{
    await rpc('savePayroll',{employee:Number(data.employee),period:data.period+'-01',bonus:cents(data.bonus),deduction:cents(data.deduction)})
    form.reset();await report.reload();notify('Salary prepared.')
   })}>
    <label>Employee<select name="employee" required><option value="">Select employee</option>{staff.filter(row=>row.active).map(row=><option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
    <label>Salary month<input name="period" type="month" defaultValue={month()} required/></label>
    <label>Bonus (Rs.)<input name="bonus" inputMode="decimal"/></label>
    <label>Deduction (Rs.)<input name="deduction" inputMode="decimal"/></label>
    <button disabled={working}>Create salary</button>
   </form>
  </section>
  <section className="card"><ReportHeader title="Salary report" report={report} print={()=>printReport({shop,title:'Salary report',subtitle:report.from+' to '+report.to,columns:salaryColumns,records,summary:['Paid '+format(paid),'Unpaid '+format(due)],profile})}/>
   <div className="business-totals"><strong>Paid {format(paid)}</strong><strong>Unpaid {format(due)}</strong></div>
   <Table columns={[...salaryColumns,'']} rows={report.rows.map(row=>[...salaryRow(row),row.paid_on?'':<form className="business-pay" onSubmit={e=>saveForm(e,run,async data=>{
    await rpc('paySalary',{id:row.id,day:data.day});await report.reload();notify('Salary payment saved.')
   })}><input aria-label="Salary payment date" type="date" name="day" defaultValue={dayKey()} required/><button disabled={working}>Mark paid</button></form>])}/>
  </section>
 </>
}
export function StaffDesk({rpc,shop,profile}){
 const [result,setResult]=useState(null)
 const [error,setError]=useState('')
 useEffect(()=>{rpc('myStaff').then(setResult).catch(error=>setError(error.message))},[])
 const employee=result?.profile
 const columns=salaryColumns.slice(1)
 const rows=(result?.payroll??[]).map(row=>salaryRow(row).slice(1))
 return <section className="card"><h2>My staff dashboard</h2>
  {error?<p className="bad">{error}</p>:!result?<p>Loading…</p>:!employee?<p>Ask HR to link your employee profile to your POS username.</p>:<>
   <p><strong>{employee.name}</strong> · {employee.title}</p><p>Joined {employee.joined} · Base salary {format(employee.base_salary)}</p>
   <div className="business-toolbar"><button onClick={()=>printReport({shop,title:'Salary history',subtitle:employee.name,columns,records:rows,summary:[],profile})}>Print salary history</button></div>
   <Table columns={columns} rows={rows}/>
  </>}
 </section>
}

const emptyLine=()=>({key:Math.random().toString(36),product:'',qty:'1',cost:''})
export function GRN({rpc,run,working,notify,shop,profile}){
 const report=useRange(rpc,'getGrns')
 const [products,setProducts]=useState([])
 const [lines,setLines]=useState(()=>[emptyLine()])
 const [method,setMethod]=useState('Cash')
 const [detail,setDetail]=useState(null)
 const grnToken=useRef(null)
 useEffect(()=>{rpc('grnProducts').then(setProducts).catch(error=>notify(error.message,true))},[])
 let total=0
 try{total=lines.reduce((sum,row)=>sum+Number(row.qty)*cents(row.cost),0)}catch{}
 const columns=['GRN','Date','Supplier','Invoice','Payment type','Total','Paid','Credit balance']
 const records=report.rows.map(row=>['#'+row.id,row.day,row.supplier,row.invoice||'—',row.method,format(row.total),format(row.paid),format(row.balance)])
 const totals=['Received '+format(report.rows.reduce((sum,row)=>sum+row.total,0)),'Paid '+format(report.rows.reduce((sum,row)=>sum+row.paid,0)),'Credit balance '+format(report.rows.reduce((sum,row)=>sum+row.balance,0))]
 const printGrn=row=>printReport({shop,title:'Goods received note #'+row.id,subtitle:[row.day,row.supplier,row.invoice?'Invoice '+row.invoice:null].filter(Boolean).join(' · '),columns:['Item','Qty','Unit cost','Amount'],records:row.items.map(item=>[item.name,item.qty,format(item.cost),format(item.qty*item.cost)]),summary:['Payment type '+row.method,'Total '+format(row.total),'Paid '+format(row.paid),'Credit balance '+format(row.balance)],profile})
 function save(event){
  saveForm(event,run,async(data,form)=>{
   const number=await rpc('addGrn',{token:grnToken.current??=crypto.randomUUID(),day:data.day,supplier:data.supplier,invoice:data.invoice,method,paid:method==='Cash'?total:method==='Credit'?0:cents(data.partial),items:lines.map(row=>({product:Number(row.product),qty:Number(row.qty),cost:cents(row.cost)}))})
   grnToken.current=null;form.reset();setLines([emptyLine()]);setMethod('Cash');await report.reload();setDetail(await rpc('getGrn',number));notify('GRN saved and stock updated.')
  })
 }
 return <>
  <section className="card"><h2>New goods received note</h2>
   <form className="form" onSubmit={save}>
    <div className="business-fields">
     <label>Date<input name="day" type="date" defaultValue={dayKey()} required/></label>
     <label>Supplier<input name="supplier" required maxLength={100}/></label>
     <label>Supplier invoice<input name="invoice" maxLength={80}/></label>
     <label>Payment type<select value={method} onChange={e=>setMethod(e.target.value)}><option>Cash</option><option>Credit</option><option value="Mixed">Mixed (Cash + Credit)</option></select></label>
     {method==='Mixed'&&<label>Cash paid now (Rs.)<input name="partial" inputMode="decimal" required/></label>}
    </div>
    {lines.map((line,i)=>{
     const change=(key,value)=>setLines(current=>current.map((row,j)=>i===j?{...row,[key]:value}:row))
     return <div className="business-fields grn-line" key={line.key}>
      <label>Stock variant<select required value={line.product} onChange={e=>change('product',e.target.value)}><option value="">Select variant</option>{products.map(row=><option key={row.id} value={row.id}>{row.name} / {row.size} / {row.color}</option>)}</select></label>
      <label>Quantity<input type="number" min="1" max="100000" value={line.qty} onChange={e=>change('qty',e.target.value)} required/></label>
      <label>Unit cost (Rs.)<input inputMode="decimal" value={line.cost} onChange={e=>change('cost',e.target.value)} required/></label>
      <button type="button" className="secondary" disabled={lines.length===1} onClick={()=>setLines(current=>current.filter((_,j)=>i!==j))}>Remove</button>
     </div>
    })}
    <div className="business-toolbar"><button type="button" className="secondary" disabled={lines.length>=100} onClick={()=>setLines(current=>[...current,emptyLine()])}>Add item</button><strong>Total {format(total)}</strong><button disabled={working}>Save GRN</button></div>
   </form>
  </section>
  {detail&&<section className="card"><h2>GRN #{detail.id} · {detail.supplier}</h2>
   <div className="business-totals"><strong>Total {format(detail.total)}</strong><strong>Paid {format(detail.paid)}</strong><strong>Credit balance {format(detail.balance)}</strong></div>
   <div className="business-toolbar"><button onClick={()=>printGrn(detail)}>Print GRN</button><button className="secondary" onClick={()=>setDetail(null)}>Close details</button></div>
   <Table columns={['Item','Qty','Unit cost','Amount']} rows={detail.items.map(item=>[item.name,item.qty,format(item.cost),format(item.qty*item.cost)])}/>
   <h3>Supplier payments</h3><Table columns={['Date','Amount']} rows={detail.payments.map(entry=>[entry.day,format(entry.amount)])}/>
   {!!detail.balance&&<form className="business-fields" onSubmit={e=>saveForm(e,run,async(data,form)=>{
    await rpc('payGrn',{id:detail.id,day:data.day,amount:cents(data.amount)});form.reset();setDetail(await rpc('getGrn',detail.id));await report.reload();notify('Supplier payment saved.')
   })}><label>Payment date<input type="date" name="day" defaultValue={dayKey()} required/></label><label>Payment amount (Rs.)<input name="amount" inputMode="decimal" required/></label><button disabled={working}>Record payment</button></form>}
  </section>}
  <section className="card"><ReportHeader title="GRN report" report={report} print={()=>printReport({shop,title:'GRN report',subtitle:report.from+' to '+report.to,columns,records,summary:totals,profile})}/>
   <div className="business-totals">{totals.map(value=><strong key={value}>{value}</strong>)}</div>
   <Table columns={[...columns,'']} rows={records.map((row,index)=>[...row,<button disabled={working} onClick={()=>run(async()=>setDetail(await rpc('getGrn',report.rows[index].id)))}>Open</button>])}/>
  </section>
 </>
}

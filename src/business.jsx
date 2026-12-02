import React,{useEffect,useRef,useState} from 'react'
import {printBrowserReceipt} from './browser-receipt.mjs'
import {printViaBridge} from './print-bridge.mjs'
import paperOptions from '../print-paper.json'
import {feedMillimeters,hasLocalPrint,localPrintAction} from './print-settings.jsx'
import {dayKey,shiftDay,MetricCards} from './workspace.jsx'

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
 if(profile){
  const receipt=printLabel==='Print receipt'
  const top=feedMillimeters(profile.topFeed,receipt?2:0)
  const bottom=feedMillimeters(profile.bottomFeed,receipt?3:0)
  html=html.replace(/<\/head>/i,`<style>main,main.receipt{padding-top:${top}mm;padding-bottom:${bottom}mm}</style></head>`)
 }
 const isReceipt=printLabel==='Print receipt'
 const dialog=document.createElement('dialog')
 const frame=document.createElement('iframe')
 frame.title='Document preview'
 if(isReceipt&&profile){
  frame.style.width=profile.paper==='80 mm'?'80mm':profile.paper==='58 mm'?'58mm':'148mm'
  frame.style.maxWidth='none'
  frame.style.margin='0 auto'
  dialog.style.maxWidth='calc(100vw - 16px)'
 }
 const controls=document.createElement('div')
 const print=document.createElement('button')
 print.textContent=printLabel
 print.type='button'
 print.disabled=true
 let heightMicrons
 frame.onload=()=>{
  if(profile&&profile.paper!=='A5'){
   const main=frame.contentDocument?.querySelector('main')
   if(main){
    // Roll paper needs a page sized to the complete document, including feed.
    const height=Math.max(30,Math.ceil(main.getBoundingClientRect().height*25.4/96)+2)
    heightMicrons=height*1000
    const pageStyle=frame.contentDocument.createElement('style')
    pageStyle.textContent=`@page{size:${profile.paper==='80 mm'?80:58}mm ${height}mm;margin:0}`
    if(isReceipt){frame.style.height=Math.ceil(height*96/25.4)+'px';frame.style.maxHeight='none'}
    frame.contentDocument.head.append(pageStyle)
   }
  }
  print.disabled=false
 }
 const printStatus=document.createElement('p')
 printStatus.className='receipt-print-info'
 printStatus.setAttribute('role','status')
 printStatus.hidden=true
 const bridgePrinter=!hasLocalPrint&&isReceipt&&profile&&profile.paper!=='A5'?profile.printer.trim():''
 print.onclick=async()=>{
  if(bridgePrinter){
   print.disabled=true;printStatus.hidden=false;printStatus.textContent='Sending to printer…'
   try{await printViaBridge(frame.contentWindow,profile.paper,bridgePrinter);printStatus.textContent='Sent to '+bridgePrinter+'.'}
   catch(error){printStatus.textContent=error.message}
   finally{print.disabled=false}
   return
  }
  if(!hasLocalPrint&&isReceipt){
   print.disabled=true;printStatus.hidden=true
   try{await printBrowserReceipt(html,profile?.paper||'58 mm')}
   catch(error){printStatus.hidden=false;printStatus.textContent=error.message}
   finally{print.disabled=false}
   return
  }
  if(!hasLocalPrint||!profile?.printer?.trim()){
   frame.contentWindow.focus();frame.contentWindow.print()
   return
  }
  print.disabled=true
  printStatus.hidden=false
  printStatus.textContent='Sending to printer…'
  try{
   await localPrintAction('printLocalDocument',{html:frame.contentDocument?'<!doctype html>'+frame.contentDocument.documentElement.outerHTML:html,printer:profile.printer,paper:profile.paper,heightMicrons,receipt:printLabel==='Print receipt'})
   printStatus.textContent='Sent to '+profile.printer+'.'
  }catch(error){printStatus.textContent=error.message}
  finally{print.disabled=false}
 }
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
  info.textContent=profile.paper+(hasLocalPrint&&profile.printer?.trim()?' · Preferred printer: '+profile.printer.trim():'')+(bridgePrinter?' · Print bridge: '+bridgePrinter:isReceipt&&!hasLocalPrint?' · Graphics driver required (not Generic / Text Only).':'')
  dialog.append(info)
 }
 dialog.append(printStatus,frame)
 dialog.addEventListener('close',()=>dialog.remove(),{once:true})
 document.body.append(dialog)
 dialog.showModal()
 frame.srcdoc=html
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

function useRange(rpc,action,shared){
 const [localFrom,setLocalFrom]=useState(()=>month()+'-01')
 const [localTo,setLocalTo]=useState(dayKey)
 const {from,to,setFrom,setTo}=shared||{from:localFrom,to:localTo,setFrom:setLocalFrom,setTo:setLocalTo}
 const [result,setResult]=useState(null),[error,setError]=useState('')
 const seq=useRef(0)
 async function reload(){
  const n=++seq.current
  if(!from||!to||from>to){setResult(null);setError('Choose a valid date range.');return}
  try{const rows=await rpc(action,{from,to});if(n===seq.current){setResult({key:from+'|'+to,rows});setError('')}}
  catch(error){if(n===seq.current){setResult(null);setError(error.message)}}
 }
 useEffect(()=>{reload();return()=>{seq.current++}},[from,to,action])
 return {from,to,setFrom,setTo,rows:result?.key===from+'|'+to?result.rows:[],error,reload}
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
export function Finance({rpc,run,working,notify,shop,profile,isAdmin,syncRevision}){
 const [section,setSection]=useState('Income'),[categories,setCategories]=useState([]),[category,setCategory]=useState('')
 const [from,setFrom]=useState(()=>month()+'-01'),[to,setTo]=useState(dayKey)
 const [period,setPeriod]=useState('monthly'),[today,setToday]=useState(dayKey)
 const shared={from,to,setFrom:v=>{setPeriod('custom');setFrom(v)},setTo:v=>{setPeriod('custom');setTo(v)}}
 const report=useRange(rpc,'getFinance',shared),profit=useRange(rpc,'profit',shared),[operating,setOperating]=useState(null)
 const [summary,setSummary]=useState(null),[summaryError,setSummaryError]=useState(''),[refresh,setRefresh]=useState(0)
 function selectPeriod(v){setPeriod(v);if(v==='custom')return;const d=dayKey();setTo(d);setFrom(v==='daily'?d:v==='weekly'?shiftDay(d,-6):v==='monthly'?d.slice(0,7)+'-01':'0001-01-01')}
 useEffect(()=>{const t=setInterval(()=>{setToday(dayKey());setRefresh(v=>v+1)},15000);return()=>clearInterval(t)},[])
 useEffect(()=>{if(period!=='custom'){setTo(today);setFrom(period==='daily'?today:period==='weekly'?shiftDay(today,-6):period==='monthly'?today.slice(0,7)+'-01':'0001-01-01')}},[today,period])
 useEffect(()=>{let active=true;const key=from+'|'+to+'|'+today;
  const totals=async(a,b)=>{const [cash,profits]=await Promise.all([rpc('getFinance',{from:a,to:b}),rpc('profit',{from:a,to:b})]);return {income:cash.filter(r=>r.kind==='Income').reduce((n,r)=>n+Number(r.amount),0),expense:cash.filter(r=>r.kind==='Expense').reduce((n,r)=>n+Number(r.amount),0),profit:profits.reduce((n,r)=>n+Number(r.known_profit),0),known:profits.reduce((n,r)=>n+Number(r.known_lines??(Number(r.unknown_lines)===0?1:0)),0),unknown:profits.reduce((n,r)=>n+Number(r.unknown_lines),0)}};
  if(!from||!to||from>to){setSummary(null);return}
  Promise.all([totals(from,to),totals(today,today)]).then(([total,daily])=>{if(active){setSummary({key,total,daily});setSummaryError('')}}).catch(e=>{if(active){setSummary(null);setSummaryError(e.message)}});return()=>{active=false}
 },[from,to,today,refresh,syncRevision])
 useEffect(()=>{if(refresh||syncRevision){report.reload();profit.reload()}},[refresh,syncRevision])
 const visibleSummary=summary?.key===from+'|'+to+'|'+today?summary:null

 useEffect(()=>{let active=true;setOperating(null);rpc('operatingCosts',{from:profit.from,to:profit.to}).then(r=>{if(active)setOperating(r[0])}).catch(()=>{});return()=>{active=false}},[profit.from,profit.to,profit.rows])
 const load=()=>rpc('categories').then(setCategories)
 useEffect(()=>{load().catch(e=>notify(e.message,true))},[])
 const options=categories.filter(c=>c.kind===section)
 const records=report.rows.filter(r=>r.kind===section&&(!category||r.category===category)).map(r=>[r.day,r.category,r.note,format(r.amount)])
 const income=report.rows.filter(r=>r.kind==='Income').reduce((a,r)=>a+r.amount,0),expense=report.rows.filter(r=>r.kind==='Expense').reduce((a,r)=>a+r.amount,0)
 const profitRows=profit.rows.map(r=>[r.supplier,format(r.revenue),r.known_lines===0?'—':format(r.known_cost),r.known_lines===0?'—':format(r.known_profit),r.unknown_lines])
 const hasKnownProfit=!profit.rows.length||profit.rows.some(r=>r.known_lines!==0)
 const pcols=['Supplier','Net sales','Known cost','Known gross profit','Allocations without cost']
 const cols=['Date','Category','Reference','Amount']
 const sum=report.rows.filter(r=>r.kind===section&&(!category||r.category===category)).reduce((a,r)=>a+r.amount,0)
 return <><section className="card finance-summary"><div className="finance-heading"><h2>Finance summary</h2><label>Period<select value={period} onChange={e=>selectPeriod(e.target.value)}>{[['daily','Daily'],['weekly','Weekly (last 7 days)'],['monthly','Monthly (month to date)'],['all','All time'],['custom','Custom range']].map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label></div><Range report={report}/><div className="finance-metrics">{[['Total income','income','total'],['Total expenses','expense','total'],['FIFO gross profit','profit','total'],["Today's income",'income','daily'],["Today's expenses",'expense','daily'],["Today's FIFO gross profit",'profit','daily']].map(([label,k,scope])=><div className={'finance-metric '+k} key={label}><span>{label}</span><strong>{visibleSummary&&(k!=='profit'||!visibleSummary[scope].unknown||visibleSummary[scope].known)?format(visibleSummary[scope][k]):'—'}</strong><small>{scope==='daily'?today:'Selected period'}</small>{k==='profit'&&visibleSummary?.[scope].unknown>0&&<small>{visibleSummary[scope].known?'Partial · ':'No known costs · '}{visibleSummary[scope].unknown} without cost</small>}</div>)}</div><p className="muted">Income and expenses track payments, including GRN payments. FIFO gross profit uses sales with recorded stock costs. Desktop figures may be cached offline.</p>{isAdmin&&visibleSummary?.total.unknown>0&&<p className="muted">For inventory batches with a verified original buying price, use Inventory → Edit → Record missing stock costs.</p>}{summaryError&&<p className="bad">Summary unavailable: {summaryError}</p>}</section><section className="card"><div className="business-toolbar">{['Income','Expenses','Profit'].map((n,i)=><button key={n} className={section===['Income','Expense','Profit'][i]?'':'secondary'} onClick={()=>{setSection(['Income','Expense','Profit'][i]);setCategory('')}}>{n}</button>)}</div></section>
 {section==='Profit'?<section className="card"><ReportHeader title="Supplier gross profit" report={profit} print={()=>printReport({shop,title:'Supplier gross profit',subtitle:profit.from+' to '+profit.to,columns:pcols,records:profitRows,summary:['FIFO for post-upgrade sales; unknown historical costs excluded.',...(operating?['Provisional operating result: '+format(profit.rows.reduce((a,r)=>a+r.known_profit,0)+operating.other_net-operating.payroll_cost),'Excludes unknown costs and damaged-stock losses; payroll for selected months.']:[])],profile})}/><p className="muted">FIFO allocations for post-upgrade sales. Existing stock and manual items may have unknown costs. Offline sales allocate on cloud acceptance, not original checkout time.</p><Table columns={pcols} rows={profitRows}/><strong>Known gross profit {hasKnownProfit?format(profit.rows.reduce((a,r)=>a+r.known_profit,0)):'—'}</strong>{operating&&<p>Operating result (provisional): {format(profit.rows.reduce((a,r)=>a+r.known_profit,0)+operating.other_net-operating.payroll_cost)}. Includes manual income / expenses and payroll for selected months; excludes GRN payments, unknown costs and damaged-stock losses ({operating.damaged_records} records).</p>}</section>:<><section className="card"><h2>Record {section.toLowerCase()}</h2><form className="business-fields" onSubmit={e=>saveForm(e,run,async(d,f)=>{await rpc('addCashEntry',{...d,kind:section,amount:cents(d.amount)});f.reset();await report.reload();setRefresh(v=>v+1);notify('Entry saved.')})}><label>Date<input name="day" type="date" defaultValue={dayKey()} required/></label><label>Category<select name="category" required><option value="">Select category</option>{options.map(c=><option key={c.name}>{c.name}</option>)}</select></label><label>Amount (Rs.)<input name="amount" required inputMode="decimal"/></label><label>Note<input name="note" maxLength={180}/></label><button disabled={working}>Save</button></form>
 {isAdmin&&<><h3>Manage categories</h3><form className="business-fields" onSubmit={e=>saveForm(e,run,async(d,f)=>{await rpc('saveCategory',{kind:section,name:d.name});f.reset();await load()})}><label>New category<input name="name" required maxLength={60}/></label><button>Add category</button></form>{options.map(c=><div className="activity-row" key={c.name}><span>{c.name}</span><button className="secondary" onClick={()=>run(async()=>{if(confirm('Archive category?')){await rpc('deleteCategory',c);await load()}})}>Delete</button></div>)}</>}</section>
 <section className="card"><ReportHeader title={section+' report'} report={report} print={()=>printReport({shop,title:section+' report',subtitle:report.from+' to '+report.to,columns:cols,records,summary:['Total '+format(sum)],profile})}/><label>Filter category<select value={category} onChange={e=>setCategory(e.target.value)}><option value="">All categories</option>{[...new Set(report.rows.filter(r=>r.kind===section).map(r=>r.category))].map(c=><option key={c}>{c}</option>)}</select></label><div className="business-totals"><strong>Total {format(sum)}</strong><strong>Cash movement balance {format(income-expense)}</strong></div><Table columns={cols} rows={records}/></section></> }</>
}
const salaryColumns=['Employee','Month','Base','Overtime / bonus','Advances / deductions','Net','Paid on']
const salaryRow=row=>[row.name,row.period.slice(0,7),format(row.base),format(row.bonus),format(row.deduction),format(row.net),row.paid_on||'Unpaid']
const hours=value=>Math.round(value/60*100)/100
function overtimeMinutes(value){
 const minutes=Math.round(Number(value)*60)
 if(!Number.isInteger(minutes)||minutes<0||minutes>1440)throw Error('Enter overtime between 0 and 24 hours.')
 return minutes
}
function StaffMonth({data}){
 const estimate=data.estimate
 return <>
  <div className="business-totals">
   <strong>{data.payroll?.paid_on?'Paid salary':'Current salary estimate'} {format(estimate.net)}</strong>
   <span>Base {format(estimate.base)}</span><span>Overtime {format(estimate.bonus)}</span>
   <span>Advances {format(data.advances.reduce((sum,row)=>sum+row.amount,0))}</span>
   <span>{data.attendance.length} days present · {hours(data.attendance.reduce((sum,row)=>sum+row.overtime_minutes,0))} overtime hours</span>
  </div>
  <h3>Attendance</h3><Table columns={['Present on','Extra hours']} rows={data.attendance.map(row=>[row.day,hours(row.overtime_minutes)])}/>
  <h3>Salary advances</h3><Table columns={['Paid on','Amount','Note']} rows={data.advances.map(row=>[row.day,format(row.amount),row.note||'—'])}/>
 </>
}
export function HRM({rpc,run,working,notify,shop,profile,isAdmin,message}){
 const [staff,setStaff]=useState([]),[roles,setRoles]=useState([]),[accounts,setAccounts]=useState([])
 const [editing,setEditing]=useState(null),[jobRole,setJobRole]=useState(''),[payType,setPayType]=useState('monthly')
 const [employee,setEmployee]=useState(null),[period,setPeriod]=useState(month),[detail,setDetail]=useState(null)
 const report=useRange(rpc,'getPayroll')
 const loadStaff=()=>rpc('getStaff').then(setStaff)
 useEffect(()=>{Promise.all([loadStaff(),rpc('listStaffRoles').then(setRoles),rpc('staffOptions').then(setAccounts)]).catch(error=>notify(error.message,true))},[])
 const [showArchived,setShowArchived]=useState(false)
 const payrollDialog=useRef(null)
 const advanceToken=useRef(null)
 const detailKey=employee+'|'+period
 const loadDetail=()=>rpc('staffMonth',{employee,period:period+'-01'}).then(data=>setDetail({key:detailKey,data}))
 useEffect(()=>{
  if(!employee||!period)return
  let active=true
  rpc('staffMonth',{employee,period:period+'-01'}).then(data=>{if(active)setDetail({key:detailKey,data})}).catch(error=>{if(active)notify(error.message,true)})
  return()=>{active=false}
 },[employee,period])
 const current=detail?.key===detailKey?detail.data:null
 const selected=staff.find(row=>row.id===employee)
 useEffect(()=>{if(selected&&payrollDialog.current&&!payrollDialog.current.open)payrollDialog.current.showModal()},[selected])
 function archive(row){
  if(!confirm('Archive '+row.name+'? Attendance, salary and Finance history will be kept.'))return
  run(async()=>{
   await rpc('deleteEmployee',{id:row.id})
   if(editing?.id===row.id)edit(null)
   if(employee===row.id&&payrollDialog.current?.open)payrollDialog.current.close()
   await loadStaff()
   notify('Employee archived.')
  })
 }
 const edit=row=>{setEditing(row);setJobRole(row?.job_role??'');setPayType(row?.pay_type??'monthly')}
 const printSalary=(row,summary=[])=>printReport({shop,title:'Salary report',subtitle:row.period.slice(0,7),columns:salaryColumns,records:[salaryRow(row)],summary:[...(row.generated?[row.attendance_days+' days present · '+hours(row.overtime_minutes)+' overtime hours']:[]),...summary],profile})
 const pay=(row)=>row.paid_on?null:<form className="business-pay" onSubmit={e=>saveForm(e,run,async data=>{
  if(!confirm('Mark this salary paid? Attendance and advances for this employee and month will be locked.'))return
  await rpc('paySalary',{id:row.id,day:data.day});await report.reload();if(employee&&period)await loadDetail();notify('Salary marked paid.')
 })}><input aria-label="Salary payment date" type="date" name="day" defaultValue={dayKey()} max={dayKey()} required/><button disabled={working}>Mark paid</button></form>
 const linkedAccounts=accounts.filter(account=>account.username.toLowerCase()===editing?.login||(account.active&&!staff.some(row=>row.login===account.username.toLowerCase())))
 return <>
  <section className="card"><h2>{editing?'Edit employee':'Add employee'}</h2>
   <form key={editing?.id??'new'} className="business-fields" onSubmit={e=>saveForm(e,run,async(data,form)=>{
    await rpc('saveEmployee',{...data,id:editing?.id,job_role:jobRole?Number(jobRole):null,pay_type:payType,base_salary:cents(data.salary),overtime_rate:cents(data.overtime),active:data.active==='true'})
    form.reset();edit(null);await loadStaff();if(editing?.id===employee&&period)await loadDetail();notify('Employee saved.')
   })}>
    <label>Name<input name="name" required maxLength={100} defaultValue={editing?.name}/></label>
    <label>POS username<select name="login" defaultValue={editing?.login??''} onChange={e=>{
     const account=accounts.find(row=>row.username.toLowerCase()===e.target.value)
     if(account?.jobRole)setJobRole(account.jobRole)
    }}><option value="">No POS account</option>{editing?.login&&!linkedAccounts.some(row=>row.username.toLowerCase()===editing.login)&&<option value={editing.login}>{editing.login}</option>}{linkedAccounts.map(row=><option key={row.username} value={row.username.toLowerCase()}>{row.username}</option>)}</select></label>
    <label>Job role<select required={!editing||!!editing.job_role} value={jobRole} onChange={e=>setJobRole(e.target.value)}><option value="">{editing?.title??'Select role'}</option>{roles.map(role=><option key={role.id} value={role.id}>{role.name}</option>)}</select></label>
    <label>Phone<input name="phone" type="tel" defaultValue={editing?.phone}/></label>
    <label>Joined<input name="joined" type="date" required defaultValue={editing?.joined??dayKey()}/></label>
    <label>Pay type<select value={payType} onChange={e=>setPayType(e.target.value)}><option value="monthly">Monthly salary</option><option value="daily">Daily salary</option></select></label>
    <label>{payType==='daily'?'Daily salary':'Monthly salary'} (Rs.)<input name="salary" inputMode="decimal" required defaultValue={editing?editing.base_salary/100:''}/></label>
    <label>Extra hours rate (Rs. per hour)<input name="overtime" inputMode="decimal" required defaultValue={editing?editing.overtime_rate/100:'0'}/></label>
    <label>Status<select name="active" defaultValue={editing?.active===false?'false':'true'}><option value="true">Active</option><option value="false">Inactive</option></select></label>
    <label>Bank (optional)<input name="bank_name" maxLength={100} defaultValue={editing?.bank_name}/></label>
    <label>Branch (optional)<input name="bank_branch" maxLength={100} defaultValue={editing?.bank_branch}/></label>
    <label>Account holder (optional)<input name="bank_holder" maxLength={100} defaultValue={editing?.bank_holder}/></label>
    <label>Account number (optional)<input name="bank_account" maxLength={64} defaultValue={editing?.bank_account}/></label>
    <button disabled={working}>Save employee</button>{editing&&<button type="button" onClick={()=>edit(null)}>Cancel</button>}
   </form>
   <div className="employee-list-heading"><h3>Employees</h3><button type="button" className="secondary" aria-pressed={showArchived} onClick={()=>setShowArchived(value=>!value)}>{showArchived?'Hide archived employees':'Show archived employees'}</button></div>
   <Table columns={['Employee','POS account','Job role','Pay type','Rate','Extra hours rate','Status','Actions']} rows={staff.filter(row=>showArchived||!row.archived_at).map(row=>[row.name,row.login??'—',row.title,row.pay_type==='daily'?'Daily':'Monthly',format(row.base_salary),format(row.overtime_rate),row.archived_at?'Archived':row.active?'Active':'Inactive',<div className="business-toolbar"><button type="button" onClick={()=>setEmployee(row.id)}>View payroll</button>{!row.archived_at&&<><button type="button" className="secondary" onClick={()=>edit(row)}>Edit</button>{isAdmin&&<button type="button" className="secondary" disabled={working} onClick={()=>archive(row)}>Delete employee</button>}</>}</div>])}/>
  </section>
  {selected&&<dialog ref={payrollDialog} className="receipt-preview payroll-preview" aria-labelledby="payroll-preview-title" onClose={()=>setEmployee(null)}>
   <section className="payroll-preview-content">
   <header className="payroll-preview-heading"><h2 id="payroll-preview-title">Employee payroll</h2><button type="button" className="secondary" onClick={()=>payrollDialog.current.close()}>Close preview</button></header>
   <EmployeeProfile employee={selected}/>
   <div className="business-toolbar"><label>Salary month<input type="month" value={period} onChange={e=>setPeriod(e.target.value)}/></label></div>
   {message?.error&&<p className="bad" role="alert">{message.text}</p>}
   {current&&<>
    <StaffMonth data={current}/>
    {selected.active&&!current.payroll?.paid_on&&<>
     <form key={'attendance'+detailKey} className="business-fields" onSubmit={e=>saveForm(e,run,async data=>{
      await rpc('markStaffAttendance',{employee,day:data.day,minutes:overtimeMinutes(data.overtime)});await loadDetail();notify('Attendance saved.')
     })}><label>Attendance date<input name="day" type="date" defaultValue={period===month()?dayKey():period+'-01'} max={dayKey()} required/></label><label>Extra hours<input type="number" name="overtime" min="0" max="24" step="0.01" defaultValue="0" required/></label><button disabled={working}>Save attendance</button></form>
     <form key={'advance'+detailKey} className="business-fields" onSubmit={e=>saveForm(e,run,async(data,form)=>{
      const payload={employee,day:data.day,amount:cents(data.amount),note:data.note}
      const key=JSON.stringify(payload)
      if(advanceToken.current?.key!==key)advanceToken.current={key,token:crypto.randomUUID()}
      await rpc('recordAdvance',{...payload,token:advanceToken.current.token});advanceToken.current=null;form.reset();await loadDetail();notify('Salary advance recorded.')
     })}><label>Advance payment date<input name="day" type="date" defaultValue={period===month()?dayKey():period+'-01'} max={dayKey()} required/></label><label>Advance (Rs.)<input name="amount" inputMode="decimal" required/></label><label>Note<input name="note" maxLength={180}/></label><button disabled={working}>Record advance</button></form>
    </>}
    <div className="business-toolbar">
     {current.payroll?.paid_on?<button onClick={()=>printSalary({...current.payroll,name:selected.name})}>Print salary report</button>:<button disabled={working} onClick={()=>run(async()=>{
      const row=await rpc('savePayroll',{employee,period:period+'-01'})
      await Promise.all([loadDetail(),report.reload()]);printSalary(row)
     })}>Generate salary report</button>}
     {current.payroll&&pay(current.payroll)}
    </div>
   </>}
   </section>
  </dialog>}
  <section className="card"><ReportHeader title="Salary reports" report={report} print={()=>printReport({shop,title:'Salary reports',subtitle:report.from+' to '+report.to,columns:salaryColumns,records:report.rows.map(salaryRow),summary:[],profile})}/>
   <Table columns={[...salaryColumns,'Actions']} rows={report.rows.map(row=>[...salaryRow(row),<div className="business-toolbar"><button className="secondary" onClick={()=>printSalary(row)}>Print</button>{pay(row)}</div>])}/>
  </section>
 </>
}
function EmployeeProfile({employee}){
 const daily=employee.pay_type==='daily'
 const details=[
  ['Pay type',daily?'Daily salary':'Monthly salary'],
  ['Base rate',format(employee.base_salary)+(daily?' / day':' / month')],
  ['Overtime rate',format(employee.overtime_rate)+' / hour'],
  ['Joined',employee.joined]
 ]
 if(employee.login)details.push(['POS username',employee.login])
 if(employee.phone)details.push(['Phone',employee.phone])
 return <section className="overview-band employee-profile">
  <div><h2>{employee.name}</h2><p>{employee.title}</p></div>
  <dl>{details.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
 </section>
}
function StaffChart({title,description,points}){
 const max=Math.max(1,...points.map(point=>point.value))
 return <section className="card"><h2>{title}</h2><p className="muted">{description}</p>
  {points.length?<div className="chart staff-chart">{points.map(({id,label,value,display})=><div className="chart-column" key={id} title={id+' · '+display}>
   <div className="chart-track" aria-hidden="true"><div className="chart-bar" style={{'--bar-height':Math.round(value/max*64)+'px'}}/></div>
   <span>{label}</span><small>{display}</small>
  </div>)}</div>:<p className="empty">No paid salary records yet.</p>}
 </section>
}
export function StaffDesk({rpc,run,working,notify}){
 const [result,setResult]=useState(null),[error,setError]=useState(''),[overtime,setOvertime]=useState('0')
 function show(data){
  setResult(data)
  setOvertime(String(hours(data.attendance?.find(row=>row.day===data.day)?.overtime_minutes??0)))
 }
 useEffect(()=>{rpc('myStaff').then(show).catch(error=>setError(error.message))},[])
 if(error)return <section className="card"><p className="bad">{error}</p></section>
 if(!result)return <section className="card"><p>Loading…</p></section>
 const employee=result.profile
 if(!employee)return <section className="card"><p>Ask HR to link your employee profile to your POS username.</p></section>
 const {attendance,advances,day,estimate,history,payroll}=result
 const presentToday=attendance.some(row=>row.day===day)
 const metrics=[
  [payroll?.paid_on?'Paid salary':'Estimated salary','trend','violet',format(estimate.net)],
  ['Days present','overview','cyan',attendance.length],
  ['Overtime hours','clock','orchid',hours(attendance.reduce((sum,row)=>sum+row.overtime_minutes,0))],
  ['Salary advances','receipt','pink',format(advances.reduce((sum,row)=>sum+row.amount,0))]
 ]
 const monthStart=day.slice(0,7)+'-01'
 const days=Array.from({length:7},(_,index)=>shiftDay(day,index-6)).filter(date=>date>=monthStart)
 const overtimeTrend=days.map(date=>{
  const entry=attendance.find(row=>row.day===date)
  const value=hours(entry?.overtime_minutes??0)
  return {id:date,label:date.slice(8),value,display:entry?value+' h':'—'}
 })
 const paidTrend=history.filter(row=>row.paid_on).slice(0,6).reverse().map(row=>({
  id:row.period,label:row.period.slice(2,7),value:row.net,display:money(row.net)
 }))
 return <>
  <EmployeeProfile employee={employee}/>
  <MetricCards metrics={metrics}/>
  <section className="card"><h2>Today’s attendance</h2>
   <p className="muted">{day} · {presentToday?'Present':payroll?.paid_on?'Payroll closed':'Awaiting attendance'}</p>
   {!payroll?.paid_on&&<form className="business-fields" onSubmit={e=>saveForm(e,run,async()=>{
    await rpc('markMyAttendance',{minutes:overtimeMinutes(overtime)});show(await rpc('myStaff'));notify('Attendance saved.')
   })}><label>Extra hours<input type="number" min="0" max="24" step="0.01" required value={overtime} onChange={e=>setOvertime(e.target.value)}/></label><button disabled={working}>{presentToday?'Update extra hours':'Mark attendance'}</button></form>}
  </section>
  <div className="staff-dashboard-charts">
   <StaffChart title="Overtime trend" description="Recent days in this payroll month" points={overtimeTrend}/>
   <StaffChart title="Salary trend" description="Net salary paid by payroll month (Rs.)" points={paidTrend}/>
  </div>
  <section className="card"><h2>Payroll this month</h2><StaffMonth data={result}/></section>
  <section className="card"><h2>Salary history</h2><Table columns={salaryColumns.slice(1)} rows={history.map(row=>salaryRow(row).slice(1))}/></section>
 </>
}

const emptyLine=()=>({key:Math.random().toString(36),product:'',qty:'1',cost:'',sellingPrice:'',search:''})
export function GRN({rpc,run,working,notify,shop,profile,onStockChange}){
 const report=useRange(rpc,'getGrns')
 const [suppliers,setSuppliers]=useState([]),[supplierFilter,setSupplierFilter]=useState('')
 useEffect(()=>{rpc('suppliers').then(setSuppliers).catch(e=>notify(e.message,true))},[])
 const filtered=report.rows.filter(r=>!supplierFilter||String(r.supplier_id)===supplierFilter)
 const [products,setProducts]=useState([])
 const [lines,setLines]=useState(()=>[emptyLine()])
 const [method,setMethod]=useState('Cash')
 const [detail,setDetail]=useState(null)
 const grnToken=useRef(null)
 useEffect(()=>{rpc('grnProducts').then(setProducts).catch(error=>notify(error.message,true))},[])
 let total=0
 try{total=lines.reduce((sum,row)=>sum+Number(row.qty)*cents(row.cost),0)}catch{}
 const columns=['GRN','Date','Supplier','Invoice','Payment type','Total','Paid','Credit balance']
 const records=filtered.map(row=>['#'+row.id,row.day,row.supplier,row.invoice||'—',row.method,format(row.total),format(row.paid),format(row.balance)])
 const totals=['Received '+format(filtered.reduce((sum,row)=>sum+row.total,0)),'Paid '+format(filtered.reduce((sum,row)=>sum+row.paid,0)),'Credit balance '+format(filtered.reduce((sum,row)=>sum+row.balance,0))]
 const printGrn=row=>printReport({shop,title:'Goods received note #'+row.id,subtitle:[row.day,row.supplier,row.invoice?'Invoice '+row.invoice:null].filter(Boolean).join(' · '),columns:['Item','Qty','Buying price','Selling price','Amount'],records:row.items.map(item=>[item.name,item.qty,format(item.cost),item.selling_price==null?'—':format(item.selling_price),format(item.qty*item.cost)]),summary:['Payment type '+row.method,'Total '+format(row.total),'Paid '+format(row.paid),'Credit balance '+format(row.balance)],profile})
 function save(event){
  saveForm(event,run,async(data,form)=>{
   const number=await rpc('addGrn',{token:grnToken.current??=crypto.randomUUID(),day:data.day,supplierId:Number(data.supplier),invoice:data.invoice,method,paid:method==='Cash'?total:method==='Credit'?0:cents(data.partial),items:lines.map(row=>({product:Number(row.product),qty:Number(row.qty),cost:cents(row.cost),sellingPrice:cents(row.sellingPrice)}))})
   grnToken.current=null;form.reset();setLines([emptyLine()]);setMethod('Cash');await report.reload();setDetail(await rpc('getGrn',number));notify('GRN saved and stock updated.');await onStockChange?.().catch(()=>{})
  })
 }
 return <>
  <section className="card"><h2>New goods received note</h2>
   <form className="form" onSubmit={save}>
    <div className="business-fields">
     <label>Date<input name="day" type="date" defaultValue={dayKey()} required/></label>
     <label>Supplier<select name="supplier" required><option value="">Select supplier</option>{suppliers.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
     <label>Supplier invoice<input name="invoice" maxLength={80}/></label>
     <label>Payment type<select value={method} onChange={e=>setMethod(e.target.value)}><option>Cash</option><option>Credit</option><option value="Mixed">Mixed (Cash + Credit)</option></select></label>
     {method==='Mixed'&&<label>Cash paid now (Rs.)<input name="partial" inputMode="decimal" required/></label>}
    </div>
    {lines.map((line,i)=>{
     const change=(key,value)=>setLines(current=>current.map((row,j)=>i===j?{...row,[key]:value}:row))
     const selectVariant=variant=>setLines(current=>current.map((row,j)=>i===j?{...row,product:String(variant.id),search:variant.barcode,sellingPrice:variant.price>0?(variant.price/100).toFixed(2):''}:row))
     const search=line.search.trim().toLowerCase()
     const matches=products.filter(row=>!search||[row.barcode,row.name,row.size,row.color].join(' ').toLowerCase().includes(search)||String(row.id)===line.product)
     return <div className="business-fields grn-line" key={line.key}>
      <label>Search / scan barcode<input value={line.search} placeholder="Scan barcode or search name" onChange={e=>{const value=e.target.value;const exact=products.find(row=>row.barcode===value.trim());if(exact)selectVariant(exact);else setLines(current=>current.map((row,j)=>i===j?{...row,search:value,product:'',sellingPrice:''}:row))}} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();const exact=products.find(row=>row.barcode===e.currentTarget.value.trim());if(exact)selectVariant(exact);else if(matches.length===1)selectVariant(matches[0]);else notify('Select a matching stock variant.',true)}}}/></label>
      <label>Stock variant<select required value={line.product} onChange={e=>{const variant=products.find(row=>String(row.id)===e.target.value);if(variant)selectVariant(variant);else setLines(current=>current.map((row,j)=>i===j?{...row,product:'',search:'',sellingPrice:''}:row))}}><option value="">Select variant</option>{matches.map(row=><option key={row.id} value={row.id}>{row.name} / {row.size} / {row.color} · {row.barcode}</option>)}</select></label>
      <label>Quantity<input type="number" min="1" max="100000" value={line.qty} onChange={e=>change('qty',e.target.value)} required/></label>
      <label>Buying price / unit (Rs.)<input inputMode="decimal" value={line.cost} onChange={e=>change('cost',e.target.value)} required/></label><label>Selling price / unit (Rs.)<input inputMode="decimal" value={line.sellingPrice} onChange={e=>change('sellingPrice',e.target.value)} required/></label>
      <button type="button" className="secondary" disabled={lines.length===1} onClick={()=>setLines(current=>current.filter((_,j)=>i!==j))}>Remove</button>
     </div>
    })}
    <div className="business-toolbar"><button type="button" className="secondary" disabled={lines.length>=100} onClick={()=>setLines(current=>[...current,emptyLine()])}>Add item</button><strong>Total {format(total)}</strong><button disabled={working}>Save GRN</button></div>
   </form>
  </section>
  {detail&&<section className="card"><h2>GRN #{detail.id} · {detail.supplier}</h2>
   <div className="business-totals"><strong>Total {format(detail.total)}</strong><strong>Paid {format(detail.paid)}</strong><strong>Credit balance {format(detail.balance)}</strong></div>
   <div className="business-toolbar"><button onClick={()=>printGrn(detail)}>Print GRN</button><button className="secondary" onClick={()=>setDetail(null)}>Close details</button></div>
   <Table columns={['Item','Qty','Buying price','Selling price','Amount']} rows={detail.items.map(item=>[item.name,item.qty,format(item.cost),item.selling_price==null?'—':format(item.selling_price),format(item.qty*item.cost)])}/>
   <h3>Supplier payments</h3><Table columns={['Date','Amount']} rows={detail.payments.map(entry=>[entry.day,format(entry.amount)])}/>
   {!!detail.balance&&<form className="business-fields" onSubmit={e=>saveForm(e,run,async(data,form)=>{
    await rpc('payGrn',{id:detail.id,day:data.day,amount:cents(data.amount)});form.reset();setDetail(await rpc('getGrn',detail.id));await report.reload();notify('Supplier payment saved.')
   })}><label>Payment date<input type="date" name="day" defaultValue={dayKey()} required/></label><label>Payment amount (Rs.)<input name="amount" inputMode="decimal" required/></label><button disabled={working}>Record payment</button></form>}
  </section>}
  <section className="card"><ReportHeader title="GRN report" report={report} print={()=>printReport({shop,title:'GRN report',subtitle:report.from+' to '+report.to,columns,records,summary:totals,profile})}/>
   <label>Supplier filter<select value={supplierFilter} onChange={e=>setSupplierFilter(e.target.value)}><option value="">All suppliers</option>{[...new Map(report.rows.map(r=>[r.supplier_id,r.supplier])).entries()].map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label><div className="business-totals">{totals.map(value=><strong key={value}>{value}</strong>)}</div>
   <Table columns={[...columns,'']} rows={records.map((row,index)=>[...row,<button disabled={working} onClick={()=>run(async()=>setDetail(await rpc('getGrn',filtered[index].id)))}>Open</button>])}/>
  </section>
 </>
}

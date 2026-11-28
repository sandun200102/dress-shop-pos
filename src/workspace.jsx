import React from 'react'

const paths = {
 overview:'M3 3h7v7H3z M14 3h7v4h-7z M14 11h7v10h-7z M3 14h7v7H3z',
 cart:'M3 4h2l2.4 11h11.8l2-8H6 M9 20h.01 M18 20h.01',
 box:'M4 7l8-4 8 4v10l-8 4-8-4z M4 7l8 4 8-4 M12 11v10 M8 5l8 4',
 receipt:'M6 3l2 2 2-2 2 2 2-2 2 2 2-2v18l-2-2-2 2-2-2-2 2-2-2-2 2z M9 9h6 M9 13h6',
 settings:'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z M10 3h4l1 3 3 1 2-1 2 4-2 2v1l2 2-2 4-2-1-3 1-1 2h-4l-1-2-3-1-2 1-2-4 2-2v-1l-2-2 2-4 2 1 3-1z',
 scan:'M4 9V4h5 M15 4h5v5 M20 15v5h-5 M9 20H4v-5 M8 8v8 M12 8v8 M16 8v8',
 search:'M10 4a6 6 0 1 0 0 12 6 6 0 0 0 0-12z M15 15l5 5',
 trend:'M3 18l6-6 4 4 7-9 M15 7h5v5',
 warning:'M12 3L2.5 20h19L12 3z M12 9v4 M12 16h.01',
 down:'M12 3v12 M7 10l5 5 5-5 M4 16v4h16v-4',
 shirt:'M8 4l-5 3 2 5 3-1v9h8v-9l3 1 2-5-5-3a4 4 0 0 1-8 0z',
 plus:'M12 5v14 M5 12h14',
 cloud:'M7 18h11a4 4 0 1 0-.5-8A5.5 5.5 0 0 0 7 9a4.5 4.5 0 0 0 0 9z',
 clock:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M12 7v5l3 2',
 arrow:'M4 12h15 M13 6l6 6-6 6',
 print:'M7 8V3h10v5 M7 17H4V8h16v9h-3 M7 14h10v7H7z M16 11h.1'
}
export function Icon({name,size=19}) {
 return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]}/></svg>
}
export const dayKey=(value=new Date())=>{
 const parts=new Intl.DateTimeFormat('en-CA',{year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(value)
 return ['year','month','day'].map(type=>parts.find(part=>part.type===type).value.padStart(type==='year'?4:2,'0')).join('-')
}
export function shiftDay(key,days) {
 const result=new Date(key+'T12:00:00')
 result.setDate(result.getDate()+days)
 return dayKey(result)
}
export function dateBounds(first,last=first) {
 const start=new Date(first+'T00:00:00')
 const end=new Date(last+'T00:00:00')
 end.setDate(end.getDate()+1)
 return {from:start.toISOString(),to:end.toISOString()}
}
const tones={black:'ink',white:'stone',cream:'stone',beige:'stone',navy:'blue',blue:'blue',green:'mint',pink:'rose',red:'rose',brown:'sand',yellow:'sand',purple:'lilac'}
export function Swatch({color}) {
 return <span className={'swatch tone-'+(tones[color.toLowerCase().trim()]||'lilac')}><Icon name="shirt" size={23}/></span>
}
export function Stock({row,threshold}) {
 return <span className={'stock-tag '+(!row.stock?'out':row.stock<=threshold?'low':'good')}>{!row.stock?'Sold out':row.stock+' in stock'}</span>
}
export function Summary({rows,money}) {
 const revenue=rows.reduce((sum,row)=>sum+row.total,0)
 const saleCount=rows.filter(row=>!row.original).length
 const card=rows.reduce((sum,row)=>sum+(row.card_total??(row.method==='Card'?row.total:0)),0)
 const metrics=[
  ['Net sales','trend','violet','Rs. '+money(revenue)],
  ['Sales receipts','receipt','cyan',saleCount],
  ['Returns & exchanges','clock','orchid',rows.length-saleCount],
  ['Net card sales','receipt','pink','Rs. '+money(card)]
 ]
 return <MetricCards metrics={metrics}/>
}
export function MetricCards({metrics}){
 return <div className="summary analytics-summary">
  {metrics.map(([label,icon,tone,value])=><div key={label} className={'analytics-metric metric-'+tone}>
   <span className="metric-icon"><Icon name={icon}/></span><small>{label}</small><strong>{value}</strong>
  </div>)}
 </div>
}
export function Overview({rows,products,threshold,money,onInventory,onCheckout,onReceipt,onSales}) {
 const today=dayKey()
 const days=Array.from({length:7},(_,index)=>shiftDay(today,index-6))
 const totals=new Map(days.map(key=>[key,0]))
 for(const row of rows){
  const key=dayKey(new Date(row.created))
  if(totals.has(key))totals.set(key,totals.get(key)+row.total)
 }
 const max=Math.max(1,...Array.from(totals.values(),Math.abs))
 const attention=products.filter(row=>row.stock<=threshold).sort((a,b)=>a.stock-b.stock||a.name.localeCompare(b.name))
 return <>
  <div className="overview-band"><div><h2>Store activity</h2><p>Sales and inventory from this register.</p></div>{onCheckout&&<button onClick={onCheckout}><Icon name="cart"/> Open checkout <Icon name="arrow" size={16}/></button>}</div>
  <Summary rows={rows.filter(row=>dayKey(new Date(row.created))===today)} money={money}/>
  <div className="columns overview-columns">
   <section className="card">
    <div className="split"><div><h2>Sales trend</h2><p className="muted">Net sales over the last 7 days</p></div>{onSales&&<button className="link" onClick={onSales}>Sales history <Icon name="arrow" size={15}/></button>}</div>
    <div className="chart">{days.map(key=>{
     const value=totals.get(key)
     const weekday=new Intl.DateTimeFormat('en-LK',{weekday:'short'}).format(new Date(key+'T12:00:00'))
     const height=Math.round(Math.abs(value)/max*56)
     return <div className="chart-column" key={key} aria-label={key+' net sales Rs. '+money(value)} title={key+' · Rs. '+money(value)}>
      <div className="chart-track"><div className={'chart-bar '+(value<0?'negative':'')} style={{'--bar-height':height+'px'}}/></div>
      <span>{weekday}</span><small>{money(value)}</small>
     </div>
    })}</div>
   </section>
   <section className="card">
    <div className="split"><div><h2>Stock alerts</h2><p className="muted">{attention.length} variants at {threshold} units or below</p></div>{onInventory&&<button className="link" onClick={onInventory}>View stock <Icon name="arrow" size={15}/></button>}</div>
    {attention.length?attention.slice(0,5).map(row=><div className="activity-row" key={row.id}><Swatch color={row.color}/><span><strong>{row.name}</strong><small>{row.size} / {row.color}</small></span><Stock row={row} threshold={threshold}/></div>):<div className="empty">No variants need restocking.</div>}
   </section>
  </div>
  <section className="card recent-activity"><div className="split"><h2>Recent receipts</h2>{onSales&&<button className="link" onClick={onSales}>View all <Icon name="arrow" size={15}/></button>}</div>
   {rows.length?rows.slice(0,5).map(row=><button className="activity-row receipt-row" key={row.id} onClick={()=>onReceipt(row.id)}><span className="metric-icon tone-lilac"><Icon name="receipt"/></span><span><strong>Receipt #{row.id}</strong><small>{row.original?'Return / exchange':'Sale'} · {row.method==='Split'?'Cash + Card':row.method} · {new Date(row.created).toLocaleString()}</small></span><strong>Rs. {money(row.total)}</strong><Icon name="arrow" size={16}/></button>):<div className="empty">Receipts from the last 7 days will appear here.</div>}
  </section>
 </>
}

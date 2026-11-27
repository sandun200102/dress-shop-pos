import React from 'react'
import {dayKey,shiftDay} from './workspace.jsx'

const paymentMethods=['Cash','Card']
const periodFormat=new Intl.DateTimeFormat('en-LK',{day:'numeric',month:'short'})
const monthFormat=new Intl.DateTimeFormat('en-LK',{year:'2-digit',month:'short'})

function salesPeriods(rows,first,last) {
 const months=(Number(last.slice(0,4))-Number(first.slice(0,4)))*12+Number(last.slice(5,7))-Number(first.slice(5,7))
 const days=(Date.parse(last)-Date.parse(first))/86400000
 const kind=days<=30?'day':months<=23?'month':'year'
 const periods=new Map()
 if(kind==='day'){
  for(let index=0;index<=days;index++) periods.set(shiftDay(first,index),0)
 }else if(kind==='month'){
  const cursor=new Date(first.slice(0,7)+'-01T12:00:00')
  for(let index=0;index<=months;index++){
   periods.set(dayKey(cursor).slice(0,7),0)
   cursor.setMonth(cursor.getMonth()+1)
  }
 }
 for(const row of rows){
  const key=dayKey(new Date(row.created)).slice(0,kind==='day'?10:kind==='month'?7:4)
  periods.set(key,(periods.get(key)||0)+row.total)
 }
 return {kind,periods:[...periods].sort(([a],[b])=>a.localeCompare(b))}
}

export function SalesCharts({rows,first,last,money}) {
 if(!rows.length)return null
 const {kind,periods}=salesPeriods(rows,first,last)
 const scale=Math.max(1,...periods.map(([,amount])=>Math.abs(amount)))
 const payments=paymentMethods.map(method=>[method,rows.reduce((sum,row)=>sum+(row[method==='Cash'?'cash_total':'card_total']??(row.method===method?row.total:0)),0)])
 const [cash,card]=payments.map(([,value])=>value)
 const canChartMix=cash>=0&&card>=0&&cash+card>0
 const cashShare=canChartMix?cash/(cash+card)*100:0
 const paymentScale=Math.max(1,...payments.map(([,amount])=>Math.abs(amount)))
 return <div className="sales-charts">
  <figure className="report-figure">
   <figcaption>Net sales by {kind}<small>Includes returns and exchanges · LKR</small></figcaption>
   <div className="report-chart-scroll" tabIndex={0} aria-label={'Scrollable '+kind+' breakdown'}>
    <div className="report-bar-grid" style={{'--periods':periods.length}} role="list">
     {periods.map(([key,amount])=>{
      const label=kind==='day'?periodFormat.format(new Date(key+'T12:00:00')):kind==='month'?monthFormat.format(new Date(key+'-01T12:00:00')):key
      const description=label+': Rs. '+money(amount)
      return <div className="report-period" role="listitem" aria-label={description} title={description} key={key}>
       <div className="report-track" aria-hidden="true"><span className={amount<0?'loss':''} style={{height:Math.abs(amount)/scale*48+'%'}}/></div>
       <strong>{money(amount)}</strong><small>{label}</small>
      </div>
     })}
    </div>
   </div>
  </figure>
  <figure className="report-figure">
   <figcaption>Net sales by payment method<small>Amounts after refunds · LKR</small></figcaption>
   {canChartMix&&<div className="payment-ring" style={{'--cash-share':cashShare+'%'}} role="img" aria-label={'Cash '+Math.round(cashShare)+' percent, card '+Math.round(100-cashShare)+' percent'}>
    <span aria-hidden="true"><small>Cash share</small><strong>{Math.round(cashShare)}%</strong></span>
   </div>}
   {payments.map(([method,amount])=><div className={'payment-bar-row tender-'+method.toLowerCase()} key={method}>
    <div className="split"><span>{method}</span><strong>Rs. {money(amount)}</strong></div>
    <div className="payment-track" aria-hidden="true"><span className={amount<0?'loss':''} style={{width:Math.abs(amount)/paymentScale*49+'%'}}/></div>
   </div>)}
  </figure>
 </div>
}

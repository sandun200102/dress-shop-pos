import React,{useEffect,useState} from 'react'
import paperOptions from '../print-paper.json'
import {listBridgePrinters} from './print-bridge.mjs'

const defaults={checkout:'58 mm',grn:'A5',salary:'A5',reports:'A5'}
const key='dress-pos-print-profiles'
export const MAX_FEED_MM=50
export function feedMillimeters(value,fallback=0){
 const number=Number(value)
 return value!=null&&value!==''&&Number.isFinite(number)&&number>=0&&number<=MAX_FEED_MM?number:fallback
}
export function readPrintSettings(){
 let saved={}
 try{saved=JSON.parse(localStorage.getItem(key)||'{}')||{}}catch{}
 const previous=localStorage.getItem('dress-pos-report-paper')
 return Object.fromEntries(Object.entries(defaults).map(([type,defaultPaper])=>{
  const profile=saved[type]
  const paper=Object.hasOwn(paperOptions,profile?.paper)?profile.paper:type!=='checkout'&&Object.hasOwn(paperOptions,previous)?previous:defaultPaper
  return [type,{paper,printer:typeof profile?.printer==='string'?profile.printer:'',topFeed:feedMillimeters(profile?.topFeed,type==='checkout'?2:0),bottomFeed:feedMillimeters(profile?.bottomFeed,type==='checkout'?3:0)}]
 }))
}
export function savePrintSettings(settings){localStorage.setItem(key,JSON.stringify(settings))}

export const hasLocalPrint=new URLSearchParams(location.search).has('desktop')
export async function localPrintAction(name,data){
 const response=await fetch('/api/pos',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,data})})
 const result=await response.json()
 if(!response.ok||result.error)throw Error(result.error||'Desktop printer request failed.')
 return result.value
}

export function PrintSettings({profiles,onChange}){
 const names={checkout:'Checkout bill',grn:'GRN and GRN reports',salary:'Salary reports',reports:'Other reports'}
 const [printers,setPrinters]=useState([])
 const [error,setError]=useState('')
 const [loading,setLoading]=useState(false)
 async function refresh(){
  setLoading(true)
  setError('')
  try{setPrinters(await localPrintAction('listLocalPrinters'))}
  catch(reason){setError(reason.message)}
  finally{setLoading(false)}
 }
 const [bridgePrinters,setBridgePrinters]=useState([])
 const [bridgeStatus,setBridgeStatus]=useState('')
 async function findBridgePrinters(){
  setLoading(true)
  setBridgeStatus('Connecting to print bridge…')
  try{const found=await listBridgePrinters();setBridgePrinters(found);setBridgeStatus(found.length+' printer(s) found. Choose one under Checkout bill.')}
  catch(reason){setBridgeStatus(reason.message)}
  finally{setLoading(false)}
 }
 useEffect(()=>{if(hasLocalPrint)refresh();else if(profiles.checkout.printer)findBridgePrinters()},[])
 async function openSetup(){
  setError('')
  try{await localPrintAction('openLocalPrinterSetup')}
  catch(reason){setError(reason.message)}
 }
 return <section className="card">
  <h2>Print Settings</h2>
  {hasLocalPrint?<><p className="muted">Printer selections are saved on this computer. Print from a preview to send the job to the selected Windows printer.</p>
   <div className="business-toolbar"><button type="button" onClick={refresh} disabled={loading}>{loading?'Refreshing…':'Refresh printers'}</button><button type="button" className="secondary" onClick={openSetup}>Add LAN printer in Windows</button></div>
   <p className="muted">In Windows, choose Add device, then Add manually for a printer by IP address. Return here and refresh the list.</p>
   {error&&<p className="notice error" role="alert">{error}</p>}
  </>:<><p className="muted">To print checkout bills directly from this browser, start the print bridge on this Windows computer, find its printers, then choose one under Checkout bill. Other documents use the browser print dialog.</p>
   <div className="business-toolbar"><button type="button" onClick={findBridgePrinters} disabled={loading}>{loading?'Connecting…':'Find bridge printers'}</button></div>
   {bridgeStatus&&<p className="muted" role="status">{bridgeStatus}</p>}
  </>}
  <p className="muted">Paper feed adds blank space above and below the preview. Enter 0–50 mm per field. Changes save when you leave the field.</p>
  {Object.entries(names).map(([type,label])=><fieldset className="print-profile" key={type}>
   <legend>{label}</legend>
   <div className="business-fields">
    {hasLocalPrint?<label>Preferred printer<select value={profiles[type].printer} onChange={e=>onChange(type,'printer',e.target.value)}>
     <option value="">Choose in print dialog</option>
     {profiles[type].printer&&!printers.some(item=>item.name===profiles[type].printer)&&<option value={profiles[type].printer}>{profiles[type].printer} (unavailable)</option>}
     {printers.map(({name,displayName,isDefault})=><option key={name} value={name}>{displayName||name}{isDefault?' (Default)':''}</option>)}
    </select></label>:type==='checkout'?<label>Bill printer (print bridge)<select value={profiles[type].printer} onChange={e=>onChange(type,'printer',e.target.value)}>
     <option value="">Browser print dialog (no bridge)</option>
     {profiles[type].printer&&!bridgePrinters.some(item=>item.name===profiles[type].printer)&&<option value={profiles[type].printer}>{profiles[type].printer} (not found yet)</option>}
     {bridgePrinters.map(({name,isDefault})=><option key={name} value={name}>{name}{isDefault?' (Default)':''}</option>)}
    </select></label>:<p className="muted">Printer: choose in the browser print dialog.</p>}
    {[['topFeed','Top paper feed (mm)'],['bottomFeed','Bottom paper feed (mm)']].map(([field,text])=><label key={field}>{text}<input key={profiles[type][field]} type="number" inputMode="decimal" min="0" max={MAX_FEED_MM} step="any" defaultValue={profiles[type][field]} onBlur={e=>{
     const current=profiles[type][field]
     const next=feedMillimeters(e.currentTarget.value,current)
     e.currentTarget.value=String(next)
     if(next!==current)onChange(type,field,next)
    }} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur()}}/></label>)}
    <label>Paper size<select value={profiles[type].paper} onChange={e=>onChange(type,'paper',e.target.value)}>{Object.keys(paperOptions).map(paper=><option key={paper}>{paper}</option>)}</select></label>
   </div>
  </fieldset>)}
 </section>
}

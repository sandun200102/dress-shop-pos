import React from 'react'
import paperOptions from '../print-paper.json'

const defaults={checkout:'58 mm',grn:'A5',salary:'A5',reports:'A5'}
const key='dress-pos-print-profiles'
export function readPrintSettings(){
 let saved={}
 try{saved=JSON.parse(localStorage.getItem(key)||'{}')||{}}catch{}
 const previous=localStorage.getItem('dress-pos-report-paper')
 return Object.fromEntries(Object.entries(defaults).map(([type,defaultPaper])=>{
  const profile=saved[type]
  const paper=Object.hasOwn(paperOptions,profile?.paper)?profile.paper:type!=='checkout'&&Object.hasOwn(paperOptions,previous)?previous:defaultPaper
  return [type,{paper,bridge:type==='checkout'&&profile?.bridge===true,image:type==='checkout'&&profile?.image===true,printer:typeof profile?.printer==='string'?profile.printer:''}]
 }))
}
export function savePrintSettings(settings){localStorage.setItem(key,JSON.stringify(settings))}

export function PrintSettings({profiles,onChange}){
 const names={checkout:'Checkout bill',grn:'GRN and GRN reports',salary:'Salary reports',reports:'Other reports'}
 const printers=[...new Set(Object.values(profiles).map(item=>item.printer.trim()).filter(Boolean))]
 return <section className="card">
  <h2>Print Settings</h2>
  <p className="muted">Saved on this device. Select the preferred printer in your browser’s print dialog using the name shown in each preview.</p>
  <datalist id="pos-print-printers">{printers.map(name=><option key={name} value={name}/>)}</datalist>
  {Object.entries(names).map(([type,label])=><fieldset className="print-profile" key={type}>
   <legend>{label}</legend>
   <div className="business-fields">
    <label>Preferred printer<input list="pos-print-printers" value={profiles[type].printer} maxLength={100} placeholder="Printer name shown in the print dialog" onChange={e=>onChange(type,'printer',e.target.value)}/></label>
    <label>Paper size<select value={profiles[type].paper} onChange={e=>onChange(type,'paper',e.target.value)}>{Object.keys(paperOptions).map(paper=><option key={paper}>{paper}</option>)}</select></label>
   </div>
   {type==='checkout'&&<label>Checkout print method
    <select value={profiles.checkout.image?'image':profiles.checkout.bridge?'bridge':'browser'} onChange={e=>onChange('checkout','method',e.target.value)}>
     <option value="browser">Browser printing</option>
     <option value="bridge">Windows Print Bridge</option>
     <option value="image">POS-PrinterV1.0 — receipt image</option>
    </select>
   </label>}
  </fieldset>)}
 </section>
}

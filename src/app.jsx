import {ReturnOptions} from './return-options.jsx'
import React, {useEffect,useRef,useState} from 'react'
import {createRoot} from 'react-dom/client'
import JsBarcode from 'jsbarcode'
import './style.css'
import {SalesCharts} from './sales-charts.jsx'
import {RegisterGate} from './sign-in.jsx'
import {ExtendedDesk} from './extensions.jsx'
import {Admin} from './admin.jsx'
import {Finance,HRM,GRN,StaffDesk,previewHtml,printReport} from './business.jsx'
import {PrintSettings,readPrintSettings,savePrintSettings} from './print-settings.jsx'
import {ReceiptBrand,ShopLogo} from './receipt-brand.jsx'
import {ThemeButton,TouchKeyboard} from './touch.jsx'
import {Icon,Overview,Stock,Summary,Swatch,dateBounds,dayKey,shiftDay} from './workspace.jsx'

const rpc = async (name,data) => {
 const profile=name==='print'?readPrintSettings().checkout:null
 const result = await fetch('/api/pos',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,data:profile?{id:data,paper:profile.paper}:data})}).then(response=>response.json())
 if (result.error) throw Error(result.error)
 if(name==='print'&&result.value?.html){previewHtml(result.value.html,'Print receipt',profile);return true}
 if(name==='exportSales'&&result.value){
  const url=URL.createObjectURL(new Blob([result.value.content],{type:'text/csv;charset=utf-8'}))
  const link=document.createElement('a')
  link.href=url
  link.download=result.value.filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(()=>URL.revokeObjectURL(url),30000)
  return true
 }
 return result.value
}
function saleUUID(){
 const bytes=crypto.getRandomValues(new Uint8Array(16))
 bytes[6]=(bytes[6]&15)|64
 bytes[8]=(bytes[8]&63)|128
 const hex=Array.from(bytes,byte=>byte.toString(16).padStart(2,'0')).join('')
 return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-')
}
const billNumber = id => /^\d+$/.test(String(id)) ? String(id).padStart(8,'0') : String(id)
const money = value => (value/100).toLocaleString('en-LK',{minimumFractionDigits:2,maximumFractionDigits:2})
const cents = value => {
 const str=String(value).trim()
 if (!str) return 0
 if (!/^\d+(\.\d{1,2})?$/.test(str)) throw Error('Use an amount with up to two decimal places.')
 const [whole,fraction='']=str.split('.')
 return Number(whole)*100+Number(fraction.padEnd(2,'0'))
}
const readHeld = key => {
 try {
  const entries=JSON.parse(localStorage.getItem(key)||'[]')
  return Array.isArray(entries)?entries:[]
 } catch { return [] }
}
const empty = {name:'',barcode:'',size:'',color:'',stock:0,price:'',unitCost:''}
const tabs = [['Overview','overview','overview'],['Checkout','cart','checkout'],['Inventory','box','inventory'],['Sales','receipt','sales'],['Super Admin','settings','superAdmin'],['Settings','settings']].concat([['Finance','trend','finance'],['HRM','overview','hrm'],['GRN','box','grn'],['My Dashboard','receipt'],['Print Settings','print','printSettings'],['Suppliers','box','grn'],['Returns & Exchanges','receipt','returns'],['Bad Items','box','inventory'],['Deleted Bills','receipt','superAdmin'],['Checkout Price Changes','receipt','superAdmin']])
const localTime = value => new Date(value).toLocaleString()
const validRange = (first,last) => [first,last].every(value=>/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value)))&&first<=last

const headerDate=new Intl.DateTimeFormat('en-LK',{dateStyle:'long'})
const headerTime=new Intl.DateTimeFormat('en-LK',{hour:'numeric',minute:'2-digit',second:'2-digit',hour12:true})

function RegisterClock(){
 const [now,setNow]=useState(()=>new Date())
 useEffect(()=>{
  const timer=setInterval(()=>setNow(new Date()),1000)
  return ()=>clearInterval(timer)

 },[])
 return <time className="date register-clock" dateTime={now.toISOString()}>
  <Icon name="clock" size={16}/><span>{headerDate.format(now)}</span><strong>{headerTime.format(now)}</strong>
 </time>
}

const desktopMode=new URLSearchParams(location.search).has('desktop')
function HybridStatus({onRefresh}){
 const [status,setStatus]=useState(null)
 useEffect(()=>{if(!desktopMode)return;let alive=true,busy=false;const refresh=async()=>{if(busy)return;busy=true;try{const next=await rpc('hybridStatus');if(alive)setStatus(next)}catch{}finally{busy=false}};const reconnect=()=>rpc('syncNow').catch(()=>{});refresh();const timer=setInterval(refresh,1500);window.addEventListener('online',reconnect);return()=>{alive=false;clearInterval(timer);window.removeEventListener('online',reconnect)}},[])
 useEffect(()=>{if(desktopMode&&status)onRefresh?.(status)},[status?.online,status?.revision,status?.pending])
 if(!desktopMode)return <div className="local"><span/> Web register <small>Cloud POS</small></div>
 return <div className="local" role="status"><span/> {status?.online?(status.pending?'Online / pending sync':'Cloud connected'):'Offline / reconnecting (reports may be cached)'} <small>Pending sales: {status?.pending??'…'}</small>{status?.issue&&<small>{status.issue}</small>}{status?.conflicts?.map(c=><small key={c.token}>{c.token}: {c.error}</small>)}</div>
}
function App({account,logout,theme,toggleTheme}) {
 const can=permission=>account.permissions.includes(permission)
 const isAdmin=account.role==='superAdmin'
 const visibleTabs=tabs.filter(([, ,permission])=>!permission||(permission==='superAdmin'?isAdmin:can(permission)))
 const heldKey=isAdmin?'dress-shop-held':'dress-shop-held:'+account.username.toLowerCase()
 const [profiles,setProfiles]=useState(readPrintSettings)
 function changePrintProfile(type,key,value){
  if(!isAdmin&&!can('printSettings'))return
  const next={...profiles,[type]:{...profiles[type],[key]:value}}
  savePrintSettings(next)
  setProfiles(next)
 }
 const [tab,setTab]=useState(desktopMode&&can('checkout')?'Checkout':isAdmin?'Super Admin':visibleTabs[0][0])
 const [sideOpen,setSideOpen]=useState(true),[history,setHistory]=useState([])
 const [keyboard,setKeyboard]=useState(()=>{try{return JSON.parse(localStorage.getItem('pos-keyboard'))||{mode:'auto',width:500,height:300}}catch{return {mode:'auto',width:500,height:300}}})
 useEffect(()=>{localStorage.setItem('pos-keyboard',JSON.stringify(keyboard))},[keyboard])
 const [products,setProducts]=useState([])
 const [cart,setCart]=useState([])
 const [barcode,setBarcode]=useState('')
 const [search,setSearch]=useState('')
 const [filter,setFilter]=useState('')
 const [product,setProduct]=useState(empty)
 const [barcodeMode,setBarcodeMode]=useState('auto')
 const [priceChanges,setPriceChanges]=useState([])
 useEffect(()=>{if(tab==='Checkout Price Changes')rpc('checkoutPriceChanges').then(setPriceChanges).catch(e=>notify(e.message,true))},[tab])
 const [options,setOptions]=useState({size:[],color:[]})
 const [newOptions,setNewOptions]=useState({size:'',color:''})
 const [discount,setDiscount]=useState('')
 const [showManual,setShowManual]=useState(false)
 const [manual,setManual]=useState({name:'',price:''})
 const manualName=useRef(null)
 const catalogRef=useRef(null)
 const [paid,setPaid]=useState('')
 const [card,setCard]=useState('')
 const [method,setMethod]=useState('Cash')
 const [receipt,setReceipt]=useState(null)
 const [original,setOriginal]=useState(null)
 const [originalId,setOriginalId]=useState('')
 const [returns,setReturns]=useState({}),[damaged,setDamaged]=useState({})
 const [salesResult,setSalesResult]=useState(null)
 const [day,setDay]=useState(dayKey)
 const [lastDay,setLastDay]=useState(dayKey)
 const [overview,setOverview]=useState([])
 const [stockFilter,setStockFilter]=useState('All stock')
 const [receiptDetail,setReceiptDetail]=useState(null)
 const [held,setHeld]=useState(()=>readHeld(heldKey))
 const [showHeld,setShowHeld]=useState(false)
 const [loadedHold,setLoadedHold]=useState(null)
 const [message,setMessage]=useState(null)
 const [working,setWorking]=useState(false)
 const [missingCost,setMissingCost]=useState('')
 const [settings,setSettings]=useState({shop:'Dress Shop',printer:''})
 const [brandingPassword,setBrandingPassword]=useState('')
 const [brandingUntil,setBrandingUntil]=useState(0)
 useEffect(()=>{if(!brandingUntil)return;const timer=setTimeout(()=>setBrandingUntil(0),Math.max(0,brandingUntil-Date.now()));return ()=>clearTimeout(timer)},[brandingUntil])
 useEffect(()=>{if(tab!=='Settings'&&brandingUntil){setBrandingUntil(0);rpc('lockBranding').catch(()=>{})}},[tab,brandingUntil])
 const [passwords,setPasswords]=useState({currentPassword:'',password:'',confirm:''})
 const [label,setLabel]=useState(null)
 const scanRef=useRef(null)
 const optionsRef=useRef(null)
 const searchRef=useRef(null)
 const barcodeRef=useRef(null)
 const token=useRef(null)
 const lock=useRef(false)
 const scanning=useRef(Promise.resolve())
 const pendingScans=useRef(0)

 const salesKey=day+'|'+lastDay
 const sales=salesResult?.key===salesKey?salesResult.rows:[]
 const salesLoading=validRange(day,lastDay)&&salesResult?.key!==salesKey
 const inventoryRequest=useRef(0)
 const inventory=async()=>{const request=++inventoryRequest.current;const rows=await rpc('products');if(request===inventoryRequest.current)setProducts(rows)}
 const [syncRevision,setSyncRevision]=useState(0)
 function refreshAfterSync(status){
  if(status.online&&status.pending===0){setSyncRevision(status.revision+1);if(can('checkout')||can('inventory')||can('overview'))inventory().catch(()=>{})}
 }
 const loadOptions=async()=>setOptions(await rpc('variantOptions'))
 function addOption(event,kind){
  event.preventDefault()
  run(async()=>{
   await rpc('addVariantOption',{kind,value:newOptions[kind]})
   await loadOptions()
   setNewOptions(current=>({...current,[kind]:''}))
   notify(kind==='size'?'Size added.':'Color added.')
  })
 }
 function changePassword(event){
  event.preventDefault()
  run(async()=>{
   if(passwords.password!==passwords.confirm)throw Error('The passwords do not match.')
   await rpc('changePassword',{currentPassword:passwords.currentPassword,password:passwords.password})
   setPasswords({currentPassword:'',password:'',confirm:''})
   notify('Register password changed.')
  })
 }
 function signOut(){
  if(pendingScans.current){notify('Wait for the barcode scan to finish.',true);return}
  if((cart.length||original)&&!window.confirm('Sign out and clear the current checkout?'))return
  run(logout)
 }
 function notify(text,error=false){setMessage({text,error})}
 function go(next){if(visibleTabs.some(([name])=>name===next)){if(next!==tab){setHistory(h=>[...h,tab]);setTab(next)}setMessage(null)}}
 async function run(fn) {
  if(lock.current)return
  lock.current=true
  setWorking(true)
  setMessage(null)
  try {await fn()} catch(error){notify(error.message,true)}
  finally {lock.current=false;setWorking(false)}
 }
 useEffect(()=>{
  const requests=[rpc('registerInfo').then(data=>setSettings(current=>({...current,...data})))]
  if(can('checkout')||can('inventory')||can('overview'))requests.push(inventory())
  if(can('inventory'))requests.push(loadOptions())
  Promise.all(requests).catch(e=>notify(e.message,true))
 },[])
 useEffect(()=>{if(tab==='Checkout')scanRef.current?.focus();if(['Checkout','Inventory'].includes(tab)&&(can('checkout')||can('inventory')))inventory().catch(e=>notify(e.message,true))},[tab])
 useEffect(()=>{
  if(tab!=='Sales'&&tab!=='Overview')return
  if(tab==='Sales'&&!validRange(day,lastDay))return
  let current=true
  const today=dayKey()
  const bounds=tab==='Sales'?dateBounds(day,lastDay):dateBounds(shiftDay(today,-6),today)
  rpc('report',{...bounds,overview:tab==='Overview'}).then(rows=>{
   if(current){
    if(tab==='Sales')setSalesResult({key:salesKey,rows})
    else setOverview(rows)
   }
  }).catch(e=>{
   if(current){
    if(tab==='Sales')setSalesResult({key:salesKey,rows:[]})
    notify(e.message,true)
   }
  })
  return ()=>{current=false}
 },[tab,day,lastDay,syncRevision])
 useEffect(()=>{
  if(label && barcodeRef.current)JsBarcode(barcodeRef.current,label.barcode,{format:'CODE128',height:42,margin:4,width:1.2,fontSize:13})
 },[label])

 function editCartPrice(item){
  const value=window.prompt('Selling price for '+item.name+' (Rs.)',(item.price/100).toFixed(2));if(value===null)return;try{if(!value.trim())throw Error('Enter a price.');const price=cents(value);if(!Number.isSafeInteger(price)||price<0||price>100000000)throw Error('Invalid price.');setCart(current=>current.map(row=>row.id===item.id?{...row,basePrice:row.basePrice??row.price,price}:row))}catch(e){notify(e.message,true)}
 }
 function add(row) {
  if(lock.current)return
  if(!row.stock){notify('This variant is out of stock.',true);return}
  setCart(current=>{
   const found=current.find(item=>item.id===row.id)
   if(found) return current.map(item=>item.id===row.id?{...item,qty:Math.min(item.qty+1,row.stock)}:item)
   return [...current,{...row,qty:1}]
  })
 }
 function scan(e) {
  e.preventDefault()
  const code=barcode.trim()
  if(!code || lock.current) return
  setBarcode('')
  pendingScans.current++
  scanning.current=scanning.current.then(async()=>{
   const row=await rpc('scan',code)
   if(!row){notify('Barcode not found: '+code,true);return}
   setMessage(null)
   add(row)
  }).catch(e=>notify(e.message,true)).finally(()=>pendingScans.current--)
 }
 const purchased=cart.reduce((sum,row)=>sum+row.qty*row.price,0)
 let refund=0
 if(original){
  const eligible=original.items.filter(item=>item.qty>0)
  const subtotal=BigInt(eligible.reduce((total,item)=>total+item.line_total,0))
  const net=subtotal-BigInt(original.discount)
  let gross=0n,allocated=0n
  for(const item of eligible){
   gross+=BigInt(item.line_total)
   const next=subtotal?gross*net/subtotal:0n
   const already=BigInt(item.qty-item.available)
   const share=n=>n*(next-allocated)/BigInt(item.qty)
   refund+=Number(share(already+BigInt(returns[item.product]||0))-share(already))
   allocated=next
  }
 }
 let discountCents=0
 try{discountCents=cents(discount)}catch{}
 const total=purchased-(original?refund:discountCents)
 const threshold=settings.threshold??3
 const find=(item,query)=>[item.name,item.barcode,item.size,item.color].join(' ').toLowerCase().includes(query.trim().toLowerCase())
 const matches=products.filter(item=>find(item,search)).slice(0,search.trim()?18:12)
 const visible=products.filter(item=>find(item,filter)&&(stockFilter==='All stock'||(stockFilter==='Needs restock'?item.stock<=threshold:item.stock===0)))
 const lineCount=cart.reduce((sum,item)=>sum+item.qty,0)
 const pickedReturns=Object.values(returns).some(qty=>qty>0)
 const canFinish=original?pickedReturns:cart.length>0
 let cashEntered=0,cardCharge=0
 try{cashEntered=cents(paid);cardCharge=method==='Split'?(card.trim()?cents(card):Math.max(0,total-cashEntered)):method==='Card'?total:0}catch{}
 const change=total>0?Math.max(0,cashEntered+cardCharge-total):0
 const effectiveMethod=method==='Split'&&total<=0?'Cash':method
 function addCash(value){
  setPaid(current=>{
   let centsEntered=0
   try{centsEntered=cents(current)}catch{}
   return ((centsEntered+value*100)/100).toFixed(2)
  })
 }

 function persistHeld(next){
  localStorage.setItem(heldKey,JSON.stringify(next))
  setHeld(next)
 }
 function addManual(event){
  event.preventDefault()
  if(working)return
  try{
   const name=manual.name.trim()
   const price=cents(manual.price)
   if(!name||name.length>120||price<1||price>100000000)throw Error('Enter a dress name and a valid unit price.')
   setCart(current=>{
    const existing=current.find(row=>row.manual&&row.name===name&&row.price===price)
    return existing?current.map(row=>row.id===existing.id?{...row,qty:Math.min(100,row.qty+1)}:row):[...current,{id:saleUUID(),manual:true,name,price,qty:1,stock:100}]
   })
   setManual({name:'',price:''});setShowManual(false);setMessage(null)
  }catch(error){notify(error.message,true)}
 }
 function holdSale(){
  if(!cart.length||original||pendingScans.current)return
  run(async()=>{
   const entry={id:loadedHold||saleUUID(),at:new Date().toISOString(),items:cart.map(({id,qty,price,basePrice,manual,name})=>manual?{id,qty,price,manual,name,stock:100}:{id,qty,price,basePrice}),discount}
   const next=[entry,...held.filter(row=>row.id!==entry.id)]
   if(next.length>30)throw Error('Resume a held sale before saving another.')
   persistHeld(next)
   reset()
   notify('Sale held. Stock stays available until payment is saved.')
  })
 }
 function resumeSale(entry){
  if(cart.length||original||pendingScans.current){notify('Clear or hold the current cart first.',true);return}
  run(async()=>{
   const latest=await rpc('products')
   const candidate=entry.items.map(item=>{
    if(item.manual)return item
    const current=latest.find(row=>row.id===item.id)
    if(!current||current.stock<item.qty)throw Error('Stock changed for this sale. Review inventory before resuming.')
    return {...current,qty:item.qty,...(item.basePrice===current.price?{basePrice:item.basePrice,price:item.price}:{})}
   })
   token.current=entry.id
   setProducts(latest);setCart(candidate);setDiscount(entry.discount);setLoadedHold(entry.id);setShowHeld(false)
   const repriced=candidate.some((row,index)=>row.price!==entry.items[index].price)
   notify(repriced?'Sale resumed with current prices. Confirm the new total.':'Held sale resumed.')
   scanRef.current?.focus()
  })
 }
 function viewReceipt(id){
  run(async()=>setReceiptDetail(await rpc('receipt',id)))
 }
 function salesExport(){
  run(async()=>{
   if(!validRange(day,lastDay))throw Error('Select a valid date range.')
   if(await rpc('exportSales',{...dateBounds(day,lastDay),first:day,last:lastDay}))notify('Sales CSV saved.')
  })
 }
 useEffect(()=>{
  function shortcuts(event){
   if(event.key==='Escape'){setLabel(null);setReceiptDetail(null);setShowHeld(false)}
   if(tab!=='Checkout'||label||receiptDetail||showHeld||event.ctrlKey||event.altKey||event.metaKey)return
   const actions={F2:()=>scanRef.current?.focus(),F4:()=>searchRef.current?.focus()}
   if(actions[event.key]){event.preventDefault();actions[event.key]()}
  }
  window.addEventListener('keydown',shortcuts)
  return ()=>window.removeEventListener('keydown',shortcuts)
 },[tab,label,receiptDetail,showHeld])

 function adjustQty(item,qty){
  setCart(current=>current.map(row=>row.id===item.id?{...row,qty:Math.min(item.stock,Math.max(1,Math.trunc(qty)))}:row))
 }
 function reset(){
  token.current=null
  setLoadedHold(null)
  setShowManual(false);setManual({name:'',price:''});setCart([]);setDiscount('');setPaid('');setCard('');setOriginal(null);setOriginalId('');setReturns({});setDamaged({});setMethod('Cash')
 }
 function finish(print){
  if(original&&!pickedReturns){notify("Select a return quantity first.",true);return}
  if(pendingScans.current){notify('Wait for the last barcode to appear in the cart.',true);return}
  run(async()=>{
   const items=cart.filter(row=>!row.manual).map(({id,qty,price,basePrice})=>({id,qty,expectedPrice:basePrice??price,...(basePrice!==undefined&&price!==basePrice?{overridePrice:price}:{})}))
   const manualItems=cart.filter(row=>row.manual).map(({name,qty,price})=>({name,qty,price}))
   const returned=Object.entries(returns).filter(([,qty])=>qty>0).map(([id,qty])=>({id:Number(id),qty,...(damaged[id]||{status:Number(id)>0?'stock':'pending'})}))
   const payload={items,manualItems,...(print?{previewPaper:readPrintSettings().checkout.paper}:{}),discount:original?0:cents(discount),paid:effectiveMethod!=='Card'&&total>=0?cents(paid):0,card:effectiveMethod==='Split'&&card.trim()?cents(card):undefined,method:effectiveMethod,token:token.current??=saleUUID()}
   const next=original?await rpc('returnSale',{...payload,original:original.id,returns:returned}):await rpc('checkout',payload)
   const {previewHtml:readyPreview,...saved}=next
   setReceipt(saved);reset()
   if(Array.isArray(saved.stockLevels)){inventoryRequest.current++;const levels=new Map(saved.stockLevels.map(p=>[p.id,p.stock]));setProducts(rows=>rows.map(p=>levels.has(p.id)?{...p,stock:levels.get(p.id)}:p))}
   if(loadedHold){
    try{persistHeld(held.filter(entry=>entry.id!==loadedHold))}catch{notify('Receipt #'+billNumber(next.id)+' saved. The held sale could not be cleared.',true);return}
   }
   notify('Receipt #'+billNumber(next.id)+' saved.')
   if(print)try{if(readyPreview)previewHtml(readyPreview,'Print receipt',readPrintSettings().checkout);else await rpc('print',next.id)}catch(error){notify('Receipt #'+billNumber(next.id)+' saved. Could not open print preview: '+error.message,true)}
   inventory().catch(()=>{})
   scanRef.current?.focus()
  })
 }
 function closeReturn(){
  if(working||lock.current)return
  if(pendingScans.current){notify('Wait for the barcode scan to finish.',true);return}
  if((pickedReturns||cart.length)&&!window.confirm('Close this return? Unsaved return quantities, replacement items and payment details will be cleared.'))return
  reset()
  setMessage(null)
  requestAnimationFrame(()=>document.getElementById('original-receipt-number')?.focus())
 }
 function loadOriginal(e){
  e.preventDefault()
  const id=Number(originalId)
  if(!/^\d+$/.test(originalId)||!Number.isSafeInteger(id)||id<1){notify('Enter a valid original receipt number.',true);return}
  if(pendingScans.current){notify('Wait for the barcode scan to finish.',true);return}
  if((cart.length||original)&&!window.confirm('Open another receipt? Unsaved checkout items and return details will be cleared.'))return
  run(async()=>{
   const source=await rpc('receipt',id)
   if(source.deleted_at||source.original)throw Error('Select an active original bill.')
   if(!source.items.some(item=>item.available>0))throw Error('All items on that receipt have been returned.')
   token.current=null
   setLoadedHold(null)
   setCart([]);setReturns({});setDamaged({});setPaid('');setCard('');setDiscount('');setOriginal(source);setMethod(source.method==='Split'?'Cash':source.method)
  })
 }
 const printReceipt=()=>run(async()=>{await rpc('print',receipt.id);notify('Receipt preview opened.')})

 return <div className={"shell "+(!sideOpen?"sidebar-hidden":"")}>
  <aside>
   <div className="brand"><b className={settings.receiptLogo?'has-shop-logo':undefined}>{settings.receiptLogo?<ShopLogo logo={settings.receiptLogo}/>:<Icon name="shirt" size={22}/>}</b><span>{settings.shop}<small>Retail POS</small></span></div>
   <nav>{Object.entries({'Main':['Overview','Checkout','Sales','Returns & Exchanges'],'Stock':['Inventory','GRN','Suppliers','Bad Items'],'Business':['Finance','HRM','My Dashboard'],'Administration':['Super Admin','Checkout Price Changes','Deleted Bills','Settings','Print Settings']}).map(([group,names])=>{const entries=visibleTabs.filter(([name])=>names.includes(name));return entries.length>0&&<React.Fragment key={group}><small className="nav-group">{group}</small>{entries.map(([name,icon])=><button key={name} aria-current={tab===name?'page':undefined} className={tab===name?'selected':''} onClick={()=>go(name)}><Icon name={icon}/>{name}</button>)}</React.Fragment>})}</nav>
   <div className="side-foot"><div className="register-session"><span>{account.username}</span><button disabled={working} onClick={signOut}>Sign out</button></div><HybridStatus onRefresh={refreshAfterSync}/></div>
  </aside>
  <main>
   <header className="pos-topbar"><div><div className="business-toolbar"><button className="top-menu" onClick={()=>setSideOpen(v=>!v)}>{sideOpen?"Hide menu":"Show menu"}</button><button className="top-back" disabled={!history.length} onClick={()=>{setTab(history.at(-1));setHistory(h=>h.slice(0,-1))}}>← Back</button></div><p className="welcome">Welcome, <strong>{account.username}</strong></p><h1>{tab==='Sales'?'Sales history':tab}</h1></div><div className="header-tools"><ShopLogo logo={settings.receiptLogo}/><RegisterClock/><ThemeButton theme={theme} toggleTheme={toggleTheme}/></div></header>
   {message&&<div className={'notice '+(message.error?'error':'')} role="status">{message.text}<button aria-label="Dismiss message" onClick={()=>setMessage(null)}>×</button></div>}
   {tab==='Print Settings'&&(isAdmin||can('printSettings'))&&<PrintSettings profiles={profiles} onChange={changePrintProfile}/>}
   {['Finance','HRM','GRN','My Dashboard'].includes(tab)&&<div className="business-stack">
    {React.createElement({Finance,HRM,GRN,'My Dashboard':StaffDesk}[tab],{rpc,run,working,notify,isAdmin,message,syncRevision,onStockChange:inventory,shop:settings.shop,profile:profiles[tab==='GRN'?'grn':tab==='Finance'?'reports':'salary']})}
   </div>}
   {['Suppliers','Deleted Bills','Returns & Exchanges','Bad Items'].includes(tab)&&<ExtendedDesk key={tab} {...{tab,rpc,run,notify,working,isAdmin,viewReceipt,products,go,syncRevision}} onStockChange={inventory} onLabel={setLabel}/>}
   {tab==='Overview'&&<Overview rows={overview} products={products} threshold={threshold} money={money} onCheckout={can('checkout')?()=>go('Checkout'):undefined} onSales={can('sales')?()=>{setDay(shiftDay(dayKey(),-6));setLastDay(dayKey());go('Sales')}:undefined} onReceipt={viewReceipt} onInventory={can('inventory')?()=>{setStockFilter('Needs restock');go('Inventory')}:undefined}/>}
   {tab==='Checkout'&&<div className="columns checkout-columns">
    <section className="card catalog" ref={catalogRef}>
     <div className="split catalog-head"><div><h2>Product catalog</h2><p className="muted">Scan a tag or select a variant below.</p></div><button className="secondary" onClick={()=>setShowHeld(true)}><Icon name="clock" size={16}/> Held sales <b>{held.length}</b></button></div>
     <button type="button" className="secondary manual-toggle" disabled={working} aria-expanded={showManual} onClick={()=>{setShowManual(value=>!value);requestAnimationFrame(()=>manualName.current?.focus())}}><Icon name="plus" size={17}/> Add manual dress</button>
     {showManual&&<form className="manual-form" onSubmit={addManual}>
      <label>Dress name<input ref={manualName} required maxLength={120} value={manual.name} onChange={event=>setManual({...manual,name:event.target.value})}/></label>
      <label>Unit price (Rs.)<input inputMode="decimal" required value={manual.price} onChange={event=>setManual({...manual,price:event.target.value})}/></label>
      <button disabled={working}>Add to sale</button>
     </form>}
     <form className="scan" onSubmit={scan}><label><span>Scan barcode</span><span className="input-icon"><Icon name="scan"/><input ref={scanRef} value={barcode} onChange={e=>setBarcode(e.target.value)} placeholder="Scan or enter barcode" autoComplete="off"/></span></label><button disabled={working}><Icon name="plus" size={17}/> Add</button></form>
     <label className="lookup"><span>Find a variant</span><span className="input-icon"><Icon name="search"/><input ref={searchRef} value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search name, size, color or barcode"/></span></label>
     <div className="product-grid">{matches.map(row=><button className="product-tile" key={row.id} disabled={working||!row.stock} onClick={()=>{setMessage(null);add(row);scanRef.current?.focus()}}><Swatch color={row.color}/><span className="tile-name">{row.name}</span><small>{row.size} / {row.color}</small><strong>Rs. {money(row.price)}</strong><Stock row={row} threshold={threshold}/></button>)}</div>
     {!matches.length&&<div className="empty">{search.trim()?'No variants match your search.':<>Your catalog is empty. {can('inventory')&&<button className="link" onClick={()=>{setStockFilter('All stock');go('Inventory')}}>Add a variant</button>}</>}</div>}
     {can('returns')&&<form className="inline returnform" onSubmit={loadOriginal}><label>Return or exchange<input id="original-receipt-number" type="text" inputMode="numeric" pattern="[0-9]+" maxLength={16} autoComplete="off" required disabled={working} value={originalId} onChange={e=>setOriginalId(e.target.value.replace(/[^0-9]/g,''))} placeholder="Original receipt #" aria-label="Original receipt number"/></label><button className="secondary" disabled={working}>Open receipt</button></form>}
     {original&&<div className="returns"><div className="return-panel-heading"><h3>Return from receipt #{billNumber(original.id)}</h3><button type="button" className="return-close" disabled={working} onClick={closeReturn} aria-label="Close return or exchange">× Close</button></div>{original.items.filter(item=>item.qty>0).map(item=><div className="returnrow return-choice-row" key={item.product}><label><span>{item.name} · {item.product<0?'Manual item':item.size+' / '+item.color}<small>{item.available} returnable</small></span><input aria-label={'Return quantity '+item.name} type="number" min="0" max={item.available} disabled={working||!item.available} value={returns[item.product]||''} onChange={e=>setReturns({...returns,[item.product]:Math.min(item.available,Math.max(0,Math.trunc(Number(e.target.value))))})}/></label><ReturnOptions item={item} choice={damaged[item.product]||{status:item.product>0?'stock':'pending'}} onChange={choice=>setDamaged(v=>({...v,[item.product]:choice}))} products={products} disabled={working||!item.available} onLabel={setLabel}/></div>)}<p>Scan replacement items to exchange. Confirm the refund or payment before saving.</p><div className="actions"><button type="button" className="return-save" disabled={working||!pickedReturns} onClick={()=>{if(window.confirm('Save this return or exchange? Confirm the selected items and refund/payment.'))finish(false)}}>Save return / exchange</button></div></div>}
    </section>
    <section className="card order">
     <div className="split order-head"><span className="metric-icon tone-lilac"><Icon name="cart"/></span><div><h2>{original?"Return / exchange":"Current sale"}</h2><small>{lineCount} {lineCount===1?"item":"items"}</small></div><button className="link" disabled={working||!cart.length||!!original} onClick={holdSale}>Hold</button><button className="link" disabled={working} onClick={reset}>Clear</button></div>
     {cart.length?<div className="cart-lines"><table><thead><tr><th>Variant</th><th>Qty</th><th className="right">Amount</th><th/></tr></thead><tbody>{cart.map(item=><tr key={item.id}><td>{item.name}<small>{item.manual||item.product<0?'Manual item':item.size+' / '+item.color}</small></td><td><div className="qty-control"><button type="button" className="secondary" aria-label={'Decrease '+item.name} disabled={working||item.qty<=1} onClick={()=>adjustQty(item,item.qty-1)}>−</button><input className="qty" aria-label={'Quantity '+item.name+' '+(item.manual?'manual item':item.size+' '+item.color)} type="number" min="1" max={item.stock} disabled={working} value={item.qty} onChange={e=>adjustQty(item,Number(e.target.value))}/><button type="button" className="secondary" aria-label={'Increase '+item.name} disabled={working||item.qty>=item.stock} onClick={()=>adjustQty(item,item.qty+1)}>+</button></div></td><td className="right">{money(item.qty*item.price)}{!item.manual&&<small><button type="button" className="link" disabled={working} onClick={()=>editCartPrice(item)}>Edit unit price · {money(item.price)}</button>{item.basePrice!==undefined&&item.basePrice!==item.price&&<span> (was {money(item.basePrice)})</span>}</small>}</td><td><button className="link" aria-label={'Remove '+item.name} disabled={working} onClick={()=>setCart(cart.filter(row=>row.id!==item.id))}>×</button></td></tr>)}</tbody></table></div>:<div className="empty cart-empty"><span className="metric-icon tone-lilac"><Icon name="cart" size={24}/></span>Scan a barcode to add an item.</div>}
     <div className="totals"><div><span>Subtotal</span><strong>Rs. {money(purchased)}</strong></div>{original?<div><span>Return credit</span><strong>Rs. {money(refund)}</strong></div>:<label>Discount (Rs.)<input value={discount} disabled={working} inputMode="decimal" placeholder="0.00" onChange={e=>setDiscount(e.target.value)}/></label>}<div className="due"><span>{total<0?'Refund due':'Amount due'}</span><strong>Rs. {money(Math.abs(total))}</strong></div></div>
     <div className="payment-switch"><span>Payment method</span><div>
      {(total>0?['Cash','Card','Split']:['Cash','Card']).map(option=><button key={option} className={option===effectiveMethod?'chosen':'secondary'} aria-pressed={option===effectiveMethod} disabled={working} onClick={()=>{setMethod(option);setCard('');if(option==='Card')setPaid('')}}>{option==='Split'?'Cash + Card':option}</button>)}
     </div></div>
     {effectiveMethod!=='Card'&&total>0&&<div className="tender-panel">
      <div className="fields">
       <label>Cash received (Rs.)<input className="checkout-cash" disabled={working} value={paid} inputMode="decimal" placeholder="0.00" onChange={e=>setPaid(e.target.value)}/></label>
       {effectiveMethod==='Split'&&<label>Card amount (Rs.)<input disabled={working} value={card} inputMode="decimal" placeholder={(cardCharge/100).toFixed(2)} onChange={e=>setCard(e.target.value)}/></label>}
      </div>
      <div className="change-row">
       {effectiveMethod==='Cash'?<button className="link" disabled={working} onClick={()=>setPaid((total/100).toFixed(2))}>Use exact cash</button>:<button className="link" disabled={working} onClick={()=>setCard('')}>Use balance on card</button>}
       <span>{cashEntered+cardCharge<total?'Remaining':'Change'} <strong>Rs. {money(cashEntered+cardCharge<total?total-cashEntered-cardCharge:change)}</strong></span>
      </div>
      {effectiveMethod==='Split'&&<p className="muted">Charge Rs. {money(cardCharge)} on the card terminal.</p>}
     </div>}
     <div className="actions"><button className="secondary" disabled={working||!canFinish} onClick={()=>finish(false)}>Save only</button><button disabled={working||!canFinish} onClick={()=>finish(true)}><Icon name="print" size={17}/> Save & print</button></div>
     {receipt&&<div className="last">Receipt #{billNumber(receipt.id)} · Rs. {money(receipt.total)} <button className="link" disabled={working} onClick={printReceipt}>Print receipt</button>{receipt.original&&receipt.items.filter(i=>i.qty<0&&i.stock_barcode).map(i=><button key={i.product} className="link" onClick={()=>setLabel({name:i.stock_name,barcode:i.stock_barcode,size:i.stock_size,color:i.stock_color})}>Print barcode: {i.name}</button>)}</div>}
    </section>
   </div>}
   {tab==='Inventory'&&<><div className="columns inventory-columns">
    <section className="card"><h2>{product.id?'Edit variant':'Add variant'}</h2><form className="form inventory-form" onSubmit={e=>{e.preventDefault();run(async()=>{await rpc('saveProduct',{id:product.id,name:product.name,size:product.size,color:product.color,barcode:!product.id&&barcodeMode==='auto'?'':product.barcode});setProduct(empty);setBarcodeMode('auto');await inventory();notify('Variant saved.')})}}>
     {['name','barcode','size','color'].map(key=>{
      const label={name:'Product name',barcode:'Barcode',size:'Size',color:'Color',unitCost:'Buying price per item (Rs.)',price:'Selling price (Rs.)',stock:'Stock quantity'}[key]
      const change=e=>setProduct({...product,[key]:e.target.value})
      if(key==='barcode')return <div key={key} className="form"><label>Barcode mode<select value={product.id?'manual':barcodeMode} disabled={!!product.id} onChange={e=>{setBarcodeMode(e.target.value);setProduct(p=>({...p,barcode:''}))}}><option value="auto">Auto generate on save</option><option value="manual">Manual entry</option><option value="scan">Scan existing barcode</option></select></label>{(product.id||barcodeMode!=='auto')&&<label>Barcode<input required maxLength={120} value={product.barcode} onChange={change} placeholder="Scan or type existing barcode" onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();const found=products.find(p=>p.barcode===product.barcode.trim());if(found&&found.id!==product.id)notify('Barcode already exists in inventory.',true);else e.currentTarget.blur()}}}/></label>}</div>
      if(key==='unitCost'){
       const addsStock=Number(product.stock)>(product.expectedStock??0)
       return <label key={key}>{label}<input required={addsStock} disabled={!!product.id&&!addsStock} type="text" inputMode="decimal" value={product.unitCost} onChange={change}/></label>
      }
      if(key==='size'||key==='color'){
       const choices=product[key]&&!options[key].includes(product[key])?[...options[key],product[key]]:options[key]
       return <label key={key}>{label}<select required value={product[key]} onChange={change}><option value="">Select {key}</option>{choices.map(value=><option key={value} value={value}>{value}</option>)}</select></label>
      }
      return <label key={key}>{label}<input required value={product[key]} type={key==='stock'?'number':'text'} min={key==='stock'?0:undefined} inputMode={key==='price'?'decimal':undefined} onChange={change}/></label>
     })}
     <small className="inventory-cost-note">Add stock, buying price and selling price in GRN.</small>
     <div className="actions inventory-actions"><button type="button" className="link manage-options" onClick={()=>optionsRef.current?.focus()}>Manage sizes & colors</button><button type="button" className="secondary" onClick={()=>{setProduct(empty);setBarcodeMode('auto')}}>New variant</button><button disabled={working}>Save variant</button></div>
    </form>
    {isAdmin&&product.id&&<details key={product.id} className="inventory-missing-cost"><summary>Record missing stock costs</summary>
     <p className="muted">Use this if all batches with missing costs for this variant had the same buying price. This includes batches already used in sales, so past FIFO profit can change.</p>
     <form className="business-fields" onSubmit={e=>{e.preventDefault();run(async()=>{
      if(!missingCost.trim())throw Error('Enter the original buying price per item.')
      const unitCost=cents(missingCost)
      if(!confirm('Apply Rs. '+money(unitCost)+' per item to all unpriced batches for '+product.name+'?'))return
      const {batches}=await rpc('saveMissingStockCost',{id:product.id,unitCost})
      setMissingCost('')
      setSyncRevision(v=>v+1)
      notify(batches?'Buying price saved for '+batches+' stock batches.':'No stock batches with missing costs found for this variant.')
     })}}>
      <label>Original buying price per item (Rs.)<input required inputMode="decimal" value={missingCost} onChange={e=>setMissingCost(e.target.value)}/></label>
      <button disabled={working}>Apply missing costs</button>
     </form>
    </details>}
    </section>
    <section className="card"><div className="inventory-toolbar"><label>Search inventory<input value={filter} onChange={e=>setFilter(e.target.value)} placeholder="Name, barcode, size or color"/></label><label>Stock status<select value={stockFilter} onChange={e=>setStockFilter(e.target.value)}>{["All stock","Needs restock","Sold out"].map(value=><option key={value}>{value}</option>)}</select></label></div>
    <div className="business-table"><table><thead><tr><th>Variant</th><th>Stock</th><th className="right">Price</th><th/></tr></thead><tbody>{visible.map(row=><tr key={row.id}><td>{row.name}<small>{row.size} / {row.color} · {row.barcode}</small></td><td><Stock row={row} threshold={threshold}/></td><td className="right">{money(row.price)}</td><td className="rowbuttons"><button className="link" onClick={()=>{setMissingCost('');setProduct({...row,price:(row.price/100).toFixed(2),expectedStock:row.stock,unitCost:''})}}>Edit</button><button className="link" onClick={()=>setLabel(row)}>Label</button></td></tr>)}</tbody></table></div>{!visible.length&&<p className="empty">No variants found.</p>}</section>
   </div>
   <section className="card variant-options">
    <h2 ref={optionsRef} tabIndex={-1}>Sizes & colors</h2>
    <div className="columns">
     {['size','color'].map(kind=><div className="option-panel" key={kind}>
      <h3>{kind==='size'?'Sizes':'Colors'}</h3>
      <form className="inline" onSubmit={event=>addOption(event,kind)}>
       <label>New {kind}<input required maxLength={120} value={newOptions[kind]} placeholder={kind==='size'?'e.g. XL or 38':'e.g. Navy Blue'} onChange={event=>setNewOptions({...newOptions,[kind]:event.target.value})}/></label>
       <button disabled={working}><Icon name="plus" size={17}/> Add {kind}</button>
      </form>
      {options[kind].length?<ul className="option-list">{options[kind].map(value=><li key={value}>{value}</li>)}</ul>:<p className="muted">No {kind}s saved yet.</p>}
     </div>)}
    </div>
   </section></>}
   {tab==='Checkout Price Changes'&&<section className="card"><div className="split"><h2>Checkout Price Changes</h2><button onClick={()=>run(async()=>setPriceChanges(await rpc('checkoutPriceChanges')))}>Refresh</button></div><p className="muted">Recorded unit price overrides on completed bills (latest 1000).</p><div className="business-table"><table><thead><tr>{['Bill','Date / time','Cashier','Product','Barcode','Original price','Checkout price','Qty','Difference','Status'].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{priceChanges.map(r=><tr key={r.sale+':'+r.product}><td>{String(r.sale).padStart(8,'0')}</td><td>{new Date(r.created).toLocaleString('en-LK',{timeZone:'Asia/Colombo'})}</td><td>{r.actor}</td><td>{r.name}<small>{r.size} / {r.color}</small></td><td>{r.barcode}</td><td>{money(r.original_price)}</td><td>{money(r.checkout_price)}</td><td>{r.qty}</td><td>{r.checkout_price>r.original_price?'+':''}{money((r.checkout_price-r.original_price)*r.qty)}</td><td>{r.deleted_at?'Deleted bill':r.checkout_price>r.original_price?'Increased':'Reduced'}</td></tr>)}</tbody></table></div>{!priceChanges.length&&<p className="empty">No checkout price changes recorded.</p>}</section>}
   {tab==='Super Admin'&&<Admin rpc={rpc} run={run} working={working} notify={notify}/>}
   {tab==='Sales'&&<section className="card sales-dashboard">
    <div className="sales-toolbar"><label>From<input type="date" required value={day} onChange={e=>setDay(e.target.value)}/></label><label>To<input type="date" required min={day} value={lastDay} onChange={e=>setLastDay(e.target.value)}/></label><button className="secondary" onClick={()=>{setDay(dayKey());setLastDay(dayKey())}}>Today</button>{can('exportSales')&&<button className="secondary" disabled={working||!sales.length} onClick={salesExport}><Icon name="down" size={16}/> Export CSV</button>}</div>
    <Summary rows={sales} money={money}/>
    {validRange(day,lastDay)&&<SalesCharts rows={sales} first={day} last={lastDay} money={money}/>}
    <div className="business-toolbar"><button disabled={salesLoading||!sales.length} onClick={()=>printReport({
     shop:settings.shop,title:'Sales report',subtitle:day+' to '+lastDay,
     columns:['Receipt','Date','Payment','Net total'],
     records:sales.map(row=>['#'+billNumber(row.id),localTime(row.created),row.method==='Split'?'Cash + Card':row.method,'Rs. '+money(row.total)]),
     summary:['Net sales Rs. '+money(sales.reduce((sum,row)=>sum+row.total,0))],profile:profiles.reports
    })}>Print sales report</button></div>
    <h2 className="sales-history-heading">Transaction history</h2>
    <table className="sales-history-table"><thead><tr><th>Receipt</th><th>Time</th><th>Type</th><th>Method</th><th className="right">Net amount</th><th/></tr></thead><tbody>{sales.map(row=><tr key={row.id}><td><button className="link receipt-link" onClick={()=>viewReceipt(row.id)}>#{billNumber(row.id)}</button></td><td>{localTime(row.created)}</td><td>{row.original?'Return / exchange #'+billNumber(row.original):'Sale'}</td><td><span className={'tender-tag tender-'+row.method.toLowerCase()}>{row.method==='Split'?'Cash + Card':row.method}</span></td><td className="right">{money(row.total)}</td><td><button className="link" disabled={working} onClick={()=>run(()=>rpc('print',row.id))}>Reprint</button></td></tr>)}</tbody></table>
    {!sales.length&&<p className="empty">{day&&lastDay&&day>lastDay?'Choose an end date on or after the start date.':salesLoading?'Loading sales report…':'No receipts for this date range.'}</p>}
   </section>}
   {tab==='Settings'&&<section className="card"><h2>Popup keyboard</h2><div className="business-fields"><label>Mode<select value={keyboard.mode} onChange={e=>setKeyboard({...keyboard,mode:e.target.value})}><option value="auto">Automatic</option><option value="open">Always open</option><option value="closed">Always closed</option></select></label><label>Width (px)<input type="number" min="200" max="1200" value={keyboard.width} onChange={e=>setKeyboard({...keyboard,width:Number(e.target.value)})}/></label><label>Height (px)<input type="number" min="120" max="700" value={keyboard.height} onChange={e=>setKeyboard({...keyboard,height:Number(e.target.value)})}/></label></div></section>}
   {tab==='Settings'&&<div className="settings-columns">
    {can('settings')&&<section className="card"><h2>Developer protected settings</h2>{brandingUntil?<><p>Unlocked for five minutes.</p><button type="button" className="secondary" onClick={()=>run(async()=>{await rpc('lockBranding');setBrandingUntil(0);const data=await rpc('registerInfo');setSettings(current=>({...current,...data}))})}>Lock settings</button></>:<form className="form" onSubmit={e=>{e.preventDefault();run(async()=>{try{const result=await rpc('unlockBranding',{password:brandingPassword});const data=await rpc('registerInfo');setSettings(current=>({...current,...data}));setBrandingUntil(result.expires);notify('Developer settings unlocked.')}finally{setBrandingPassword('')}})}}><label>Developer password<input type="password" autoComplete="off" required value={brandingPassword} onChange={e=>setBrandingPassword(e.target.value)}/></label><button disabled={working}>Unlock shop and receipt branding</button></form>}</section>}
    {can('settings')&&brandingUntil>0&&<ReceiptBrand settings={settings} setSettings={setSettings} rpc={rpc} run={run} working={working} notify={notify}/>}
    <section className="card">{can('settings')&&brandingUntil>0&&<><h2>Shop details</h2>
     <form className="form shop-horizontal" onSubmit={e=>{e.preventDefault();run(async()=>{await rpc('saveSettings',settings);notify('Shop settings saved.')})}}>
      <label>Shop name<input value={settings.shop} required maxLength="80" onChange={e=>setSettings({...settings,shop:e.target.value})}/></label>
      <label>Low-stock threshold<input type="number" required min="0" max="10000" value={settings.threshold??3} onChange={e=>setSettings({...settings,threshold:e.target.value})}/></label>
      <fieldset className="shop-receipt-details"><legend>Shop contact details on receipt</legend>
       <div className="business-fields">{[['address','Shop address',150,'text'],['phone','Shop contact number',60,'tel'],['email','Shop email',100,'email']].map(([key,label,max,type])=><label key={key}>{label}<input type={type} maxLength={max} value={settings.receiptDetails?.[key]??''} onChange={e=>setSettings({...settings,receiptDetails:{...settings.receiptDetails,[key]:e.target.value}})}/></label>)}</div>
      </fieldset>
      <fieldset className="shop-receipt-details"><legend>POS developer details at the bottom of receipt</legend>
       <div className="business-fields">{[['developerName','Company name',100,'text'],['developerPhone','Contact number',60,'tel']].map(([key,label,max,type])=><label key={key}>{label}<input type={type} maxLength={max} value={settings.receiptDetails?.[key]??''} onChange={e=>setSettings({...settings,receiptDetails:{...settings.receiptDetails,[key]:e.target.value}})}/></label>)}</div>
      </fieldset>
      <button disabled={working}>Save shop settings</button>
     </form>
     <hr/></>}<h2>Change register password</h2>
     <form className="form" onSubmit={changePassword}>
      {Object.entries({currentPassword:'Current password',password:'New password',confirm:'Confirm new password'}).map(([key,label])=><label key={key}>{label}<input type="password" autoComplete={key==='currentPassword'?'current-password':'new-password'} required minLength={key==='currentPassword'?undefined:10} maxLength={128} value={passwords[key]} onChange={event=>setPasswords({...passwords,[key]:event.target.value})}/></label>)}
      <button disabled={working}>Change password</button>
     </form>
    </section>
   </div>}
  </main>
  {tab==='Checkout'?<TouchKeyboard preferences={keyboard} key="checkout" catalogRef={catalogRef} onAddCash={addCash} cashEnabled={!working&&total>0&&effectiveMethod!=='Card'}/>:<TouchKeyboard preferences={keyboard} key="workspace"/>}
  {showHeld&&<div className="overlay" role="dialog" aria-modal="true" aria-label="Held sales"><section className="card modal">
   <div className="split"><h2>Held sales</h2><button className="link" aria-label="Close held sales" onClick={()=>setShowHeld(false)}>×</button></div>
   {message?.error&&<p className="bad" role="alert">{message.text}</p>}
   {held.length?held.map(entry=><div className="activity-row" key={entry.id}><span className="metric-icon tone-lilac"><Icon name="clock"/></span><span><strong>{entry.items.reduce((sum,row)=>sum+row.qty,0)} items · Rs. {money(entry.items.reduce((sum,row)=>sum+row.qty*row.price,0))}</strong><small>{localTime(entry.at)}</small></span><button disabled={working} onClick={()=>resumeSale(entry)}>Resume</button><button className="link" disabled={working} onClick={()=>run(async()=>{if(window.confirm('Discard this held sale?'))persistHeld(held.filter(row=>row.id!==entry.id))})}>Discard</button></div>):<div className="empty">There are no held sales.</div>}
  </section></div>}
  {receiptDetail&&<div className="overlay" role="dialog" aria-modal="true" aria-label="Receipt details"><section className="card modal">
   <div className="split"><h2>Receipt #{billNumber(receiptDetail.id)}</h2><button className="link" aria-label="Close receipt details" onClick={()=>setReceiptDetail(null)}>×</button></div>
   {message?.error&&<p className="bad" role="alert">{message.text}</p>}
   <p className="muted">{localTime(receiptDetail.created)} · {receiptDetail.method==='Split'?'Cash + Card':receiptDetail.method}{receiptDetail.original?' · Return / exchange #'+billNumber(receiptDetail.original):''}</p>
   <table><thead><tr><th>Item</th><th>Qty</th><th className="right">Amount</th></tr></thead><tbody>{receiptDetail.items.map(item=><tr key={item.product}><td>{item.name}<small>{item.manual||item.product<0?'Manual item':item.size+' / '+item.color}</small></td><td>{item.qty}</td><td className="right">Rs. {money(item.line_total)}</td></tr>)}</tbody></table>
   <div className="totals"><div>Discount <strong>Rs. {money(receiptDetail.discount)}</strong></div><div className="due">Total <strong>Rs. {money(receiptDetail.total)}</strong></div>{receiptDetail.method==='Split'&&<><div>Cash received <strong>Rs. {money(receiptDetail.cash_received)}</strong></div><div>Card <strong>Rs. {money(receiptDetail.card_total)}</strong></div><div>Change <strong>Rs. {money(receiptDetail.change)}</strong></div></>}</div>
   {isAdmin&&!receiptDetail.deleted_at&&!receiptDetail.original&&!receiptDetail.offline&&<details><summary>Correct bill discount / payment</summary><form className="business-fields" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);run(async()=>{await rpc('editBill',{id:receiptDetail.id,discount:cents(f.get('discount')),method:f.get('method'),paid:cents(f.get('paid')),card:cents(f.get('card')),reason:f.get('reason'),password:f.get('password')});setReceiptDetail(await rpc('receipt',receiptDetail.id));setSyncRevision(v=>v+1);notify('Correction saved with audit history.')})}}><label>Discount (Rs.)<input name="discount" type="number" min="0" step="0.01" required defaultValue={receiptDetail.discount/100}/></label><label>Payment<select name="method" defaultValue={receiptDetail.method}><option>Cash</option><option>Card</option><option>Split</option></select></label><label>Cash received (Rs.)<input name="paid" type="number" min="0" step="0.01" required defaultValue={receiptDetail.cash_received/100}/></label><label>Card (Rs., split only)<input name="card" type="number" min="0" step="0.01" required defaultValue={receiptDetail.card_total/100}/></label><label>Reason<input name="reason" required maxLength={180}/></label><label>Admin password<input name="password" type="password" required autoComplete="current-password"/></label><button disabled={working}>Save correction</button></form></details>}
   <div className="actions"><button className="secondary" onClick={()=>setReceiptDetail(null)}>Close</button>{isAdmin&&!receiptDetail.deleted_at&&!receiptDetail.original&&<form className="business-fields" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);if(confirm('Void this bill and restore stock?'))run(async()=>{await rpc('deleteBill',{id:receiptDetail.id,password:f.get('password'),reason:f.get('reason')});setReceiptDetail(null);setSyncRevision(v=>v+1);await inventory();notify('Bill moved to archive.')})}}><label>Reason<input name="reason" required/></label><label>Admin password<input name="password" type="password" required autoComplete="current-password"/></label><button disabled={working}>Delete bill</button></form>}{can('sales')&&!receiptDetail.deleted_at&&<button disabled={working} onClick={()=>run(async()=>{await rpc('print',receiptDetail.id);setReceiptDetail(null);notify('Receipt preview opened.')})}><Icon name="print" size={17}/> Reprint receipt</button>}</div>
  </section></div>}
  {label&&<div className="overlay" role="dialog" aria-label="Barcode label"><section className="card labelmodal"><div className="split"><h2>Barcode label</h2><button className="link" aria-label="Close label" onClick={()=>setLabel(null)}>×</button></div><div className="label"><strong>{label.name}</strong><div>{label.size} / {label.color}</div><svg ref={barcodeRef}/></div><button onClick={()=>window.print()}>Print label</button></section></div>}
 </div>
}
function Register(){
 const [theme,setTheme]=useState(()=>localStorage.getItem('dress-shop-theme')==='dark'?'dark':'light')
 useEffect(()=>{
  document.documentElement.dataset.theme=theme
  localStorage.setItem('dress-shop-theme',theme)
 },[theme])
 const themeProps={theme,toggleTheme:()=>setTheme(value=>value==='dark'?'light':'dark')}
 return <><RegisterGate rpc={rpc} browserMode {...themeProps}>{session=><App {...session} {...themeProps}/>}</RegisterGate></>
}
createRoot(document.getElementById('root')).render(<Register/>)

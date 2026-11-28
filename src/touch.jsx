import React,{useEffect,useLayoutEffect,useState} from 'react'

const alpha=['1234567890','qwertyuiop','asdfghjkl','zxcvbnm']
const symbols=['1234567890','!@#$%^&*()','-_=+[]{}','.,/?:;"\'','~`\\|<>']
const numericTypes=['number']
function editable(element) {
 return element instanceof HTMLInputElement && !element.disabled && !element.readOnly &&
  ['text','number','search','tel','password','email','url'].includes(element.type)
}
export function ThemeButton({theme,toggleTheme}) {
 return <button type="button" className="secondary theme-toggle" onClick={toggleTheme}>{theme==='dark'?'Light mode':'Dark mode'}</button>
}
export function TouchKeyboard({catalogRef,onAddCash,cashEnabled,preferences}={}) {
 const [field,setField]=useState(null)
 const [layout,setLayout]=useState('normal')
 const checkout=!!catalogRef
 const [dock,setDock]=useState(null)
 const [dockOpen,setDockOpen]=useState(true)
 useEffect(()=>{
  function pick(event){
   if(event.target.closest('.touch-keyboard,.keypad-launch'))return
   if(editable(event.target)){
    document.documentElement.classList.add('keyboard-open')
    setField(event.target)
    if(checkout)setDockOpen(true)
    setLayout('normal')
    requestAnimationFrame(()=>event.target.scrollIntoView?.({block:'nearest'}))
   }else if(!checkout)setField(null)
  }
  function close(event){if(event.key==='Escape'){setField(null);setDockOpen(false)}}
  document.addEventListener('click',pick)
  function pickReceipt(event){if(event.target.id==='original-receipt-number')pick(event)}
  document.addEventListener('focusin',pickReceipt)
  document.addEventListener('keydown',close)
  return ()=>{document.removeEventListener('click',pick);document.removeEventListener('focusin',pickReceipt);document.removeEventListener('keydown',close)}
 },[checkout])
 useLayoutEffect(()=>{
  if(!catalogRef?.current)return
  const catalog=catalogRef.current
  function align(){
   const {left,width}=catalog.getBoundingClientRect()
   setDock({left,width:width||undefined})
  }
  align()
  const observer=typeof ResizeObserver==='function'?new ResizeObserver(align):null
  observer?.observe(catalog)
  window.addEventListener('resize',align)
  return ()=>{observer?.disconnect();window.removeEventListener('resize',align)}
 },[catalogRef])
 const target=field?.isConnected?field:null
 const visible=preferences?.mode==='closed'?false:preferences?.mode==='open'?true:checkout?dockOpen:!!target
 useEffect(()=>{
  document.documentElement.classList.toggle('keyboard-open',visible)
  document.documentElement.classList.toggle('checkout-keypad-open',checkout&&visible)
  return ()=>document.documentElement.classList.remove('keyboard-open','checkout-keypad-open')
 },[checkout,visible])
 if(!visible)return checkout&&preferences?.mode!=='closed'?<button type="button" className="keypad-launch" style={dock} onClick={()=>setDockOpen(true)}>Show Keypad</button>:null
 const numeric=!target||numericTypes.includes(target.type)||['numeric','decimal'].includes(target.inputMode)
 const keys=numeric?['123','456','789',!target||target.inputMode==='decimal'?'0.':'0']:layout==='symbols'?symbols:alpha
 function update(key){
  const field=target||document.querySelector('.checkout-cash')
  if(!field||!editable(field))return
  let start=field.value.length,end=start
  try{start=field.selectionStart??start;end=field.selectionEnd??end}catch{}
  const erase=key==='Backspace'
  const position=erase&&start===end?Math.max(0,start-1):start
  const insert=erase?'':key
  const next=field.value.slice(0,position)+insert+field.value.slice(end)
  if((field.maxLength>=0&&next.length>field.maxLength)||(numeric&&!/^\d*(?:\.\d{0,2})?$/.test(next)))return
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(field,next)
  field.dispatchEvent(new Event('input',{bubbles:true}))
  field.focus({preventScroll:true})
  try{field.setSelectionRange(position+insert.length,position+insert.length)}catch{}
  if(layout==='shift')setLayout('normal')
 }
 return <section className={'touch-keyboard '+(numeric?'numeric':'')+(checkout?' checkout-keypad':'')} style={preferences?{...(checkout?dock:{}),width:Math.max(200,Math.min(1200,preferences.width||500)),maxWidth:"100vw",height:Math.max(120,Math.min(700,preferences.height||300)),maxHeight:"70vh",overflow:"auto"}:checkout?dock:undefined} aria-label="On-screen keyboard" onPointerDown={event=>event.preventDefault()}>
  {checkout&&<div className="keypad-cash" role="group" aria-label="Add cash received">
   {[20,50,100,500,1000,5000].map(value=><button key={value} type="button" disabled={!cashEnabled} className="secondary" onClick={()=>onAddCash(value)}>+{value.toLocaleString('en-LK')}</button>)}
  </div>}
  {keys.map((row,index)=><div className="keyboard-row" key={index}>{[...row].map(character=>{
   const key=layout==='shift'?character.toUpperCase():character
   return <button type="button" className={'secondary keypad-value '+(numeric?'keypad-digit':'keypad-letter')} key={character} onClick={()=>update(key)}>{key}</button>
  })}</div>)}
  <div className="keyboard-row">
   {!numeric&&<><button type="button" className="secondary" onClick={()=>setLayout(layout==='shift'?'normal':'shift')}>Shift</button><button type="button" className="secondary" onClick={()=>setLayout(layout==='symbols'?'normal':'symbols')}>{layout==='symbols'?'ABC':'Symbols'}</button><button type="button" className="secondary space-key" onClick={()=>update(' ')}>Space</button></>}
   <button type="button" className="secondary keypad-delete" onClick={()=>update('Backspace')}>⌫ Delete</button><button type="button" className="keypad-close" onClick={()=>{setField(null);target?.blur();if(checkout)setDockOpen(false)}}>{checkout?'Close':'Done'}</button>
  </div>
 </section>
}

export function printReceiptHtml(html){
 return new Promise((resolve,reject)=>{
  const frame=document.createElement('iframe')
  frame.title='Checkout receipt'
  frame.setAttribute('aria-hidden','true')
  frame.style.cssText='position:fixed;left:-10000px;top:0;width:210mm;height:297mm;border:0;pointer-events:none'
  let cleanupTimer
  const remove=()=>{
   clearTimeout(loadTimeout)
   clearTimeout(cleanupTimer)
   frame.remove()
  }
  const loadTimeout=setTimeout(()=>{
   remove()
   reject(Error('Receipt print document did not load.'))
  },10000)
  frame.onload=()=>{
   clearTimeout(loadTimeout)
   try{
    const printingWindow=frame.contentWindow
    if(!printingWindow)throw Error('Receipt print window is unavailable.')
    printingWindow.addEventListener('afterprint',remove,{once:true})
    printingWindow.focus()
    printingWindow.print()
    if(frame.isConnected)cleanupTimer=setTimeout(remove,300000)
    resolve()
   }catch(error){remove();reject(error)}
  }
  frame.srcdoc=html
  document.body.append(frame)
 })
}

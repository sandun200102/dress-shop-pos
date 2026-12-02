// Standard browser printing: independent document, no bridge or device API.
export function receiptPageHeight(px){return Math.max(20,Math.ceil(px*25.4/96)+2)}
export function receiptPrintCss(paper,height){
 const width=paper==='80 mm'?80:58
 return `@page{size:${width}mm ${height}mm;margin:0} @media print{html,body{width:${width}mm!important;height:auto!important;min-height:0!important;margin:0!important;padding:0!important;overflow:visible!important}main.receipt{margin:0 auto!important;min-height:0!important;max-height:none!important} }`
}
export async function printBrowserReceipt(html,paper){
 const win=window.open('','_blank','popup,width=420,height=650')
 if(!win)throw Error('Allow pop-ups for this POS website, then click Print receipt again.')
 try{
  win.document.open();win.document.write(html);win.document.close()
  const doc=win.document
  const main=doc.querySelector('main.receipt')
  if(!main)throw Error('Receipt content is missing.')
  if(paper!=='A5'){
   const width=paper==='80 mm'?80:58
   doc.documentElement.style.width=width+'mm';doc.body.style.width=width+'mm'
  }
  if(doc.fonts)await doc.fonts.ready
  await Promise.all(Array.from(doc.images,img=>img.decode?.().catch(()=>{}) || Promise.resolve()))
  await new Promise(resolve=>win.requestAnimationFrame(()=>win.requestAnimationFrame(resolve)))
  if(paper!=='A5'){
   const height=receiptPageHeight(main.getBoundingClientRect().height)
   const style=doc.createElement('style');style.textContent=receiptPrintCss(paper,height);doc.head.append(style)
  }
  win.addEventListener('afterprint',()=>win.close(),{once:true})
  win.focus();win.print()
 }catch(error){win.close();throw error}
}

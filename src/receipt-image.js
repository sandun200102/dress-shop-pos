export async function showReceiptImage(html,id){
 const documentContent=new DOMParser().parseFromString(html,'text/html')
 const body=documentContent.querySelector('.receipt pre')
 if(!body?.textContent)throw Error('Receipt image could not be created.')
 const logo=documentContent.querySelector('.receipt-logo')
 const width=384
 const lineHeight=26
 const font='20px "Courier New", monospace'
 const rows=Array.from(body.childNodes).flatMap(node=>{
  const bold=node.nodeName==='STRONG'
  // Each formatted block starts and ends on a line boundary.
  let text=node.textContent
  if(!bold)text=text.replace(/^\n/,'').replace(/\n$/,'')
  return text?text.split('\n').map(line=>({line,bold})):[]
 })
 const logoSpace=logo?Number(logo.getAttribute('height'))+24:0
 const canvas=document.createElement('canvas')
 canvas.width=width
 canvas.height=rows.length*lineHeight+32+logoSpace
 const ctx=canvas.getContext('2d')
 if(!ctx)throw Error('This browser cannot create a receipt image.')
 ctx.fillStyle='#fff'
 ctx.fillRect(0,0,width,canvas.height)
 if(logo){
  const source=new XMLSerializer().serializeToString(logo)
  const image=await new Promise((resolve,reject)=>{
   const bitmap=new Image()
   bitmap.onload=()=>resolve(bitmap)
   bitmap.onerror=()=>reject(Error('The receipt logo could not be rendered.'))
   bitmap.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(source)
  })
  ctx.drawImage(image,(width-image.width)/2,10)
 }
 ctx.fillStyle='#000'
 ctx.textBaseline='top'
 rows.forEach(({line,bold},index)=>{
  ctx.font=bold?'bold '+font:font
  ctx.fillText(line,12,12+logoSpace+index*lineHeight,width-24)
 })
 const src=canvas.toDataURL('image/png')
 const dialog=document.createElement('dialog')
 dialog.className='receipt-preview'
 const controls=document.createElement('div')
 const download=document.createElement('a')
 download.href=src
 download.download='receipt-'+id+'.png'
 download.textContent='Download PNG'
 const close=document.createElement('button')
 close.type='button'
 close.textContent='Close'
 close.onclick=()=>dialog.close()
 controls.append(download,close)
 const instructions=document.createElement('p')
 instructions.className='receipt-print-info'
 instructions.textContent='Touch and hold the image to save it to Photos. In POS-PrinterV1.0 choose Print Image and select this receipt.'
 const image=document.createElement('img')
 image.src=src
 image.alt='Receipt #'+id
 image.style.cssText='display:block;width:100%;height:auto'
 dialog.append(controls,instructions,image)
 dialog.addEventListener('close',()=>dialog.remove(),{once:true})
 document.body.append(dialog)
 dialog.showModal()
}

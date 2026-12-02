// Sends the receipt preview to the local print bridge (print-bridge.cjs) as a black and white bitmap.
const BRIDGE='http://127.0.0.1:17890'

export function packBitmap(pixels,width,height){
 const packed=new Uint8Array(width/8*height)
 for(let i=0;i<width*height;i++){
  const p=i*4
  if(pixels[p+3]>127&&pixels[p]+pixels[p+1]+pixels[p+2]<540)packed[i>>3]|=128>>(i%8)
 }
 return packed
}

async function request(path,options){
 let response
 try{response=await fetch(BRIDGE+path,{...options,signal:AbortSignal.timeout(45000)})}
 catch(error){
  if(error.name==='TimeoutError')throw Error('The print bridge did not answer. Check the printer before printing again.')
  throw Error('Cannot reach the print bridge. Start it on this computer, check the POS address entered in it, and allow local network access if the browser asks.')
 }
 const result=await response.json().catch(()=>({}))
 if(!response.ok)throw Error(result.error||'Print bridge request failed.')
 return result
}

export async function listBridgePrinters(){return (await request('/printers')).printers}

// Draws the laid-out preview at the print head resolution (8 dots per mm).
async function receiptBitmap(win,paper){
 const doc=win.document,main=doc.querySelector('main.receipt')
 if(!main)throw Error('Receipt content is missing.')
 if(doc.fonts)await doc.fonts.ready
 const box=main.getBoundingClientRect()
 const cssWidth=Math.ceil(box.width),cssHeight=Math.ceil(box.height)
 const xml=node=>new win.XMLSerializer().serializeToString(node)
 const styles=Array.from(doc.querySelectorAll('style'),xml).join('')
 const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${cssWidth}" height="${cssHeight}"><foreignObject width="100%" height="100%"><html xmlns="http://www.w3.org/1999/xhtml">${styles}<body style="margin:0;width:${cssWidth}px">${xml(main)}</body></html></foreignObject></svg>`
 const source=new win.Image()
 source.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg)
 await source.decode()
 const canvas=doc.createElement('canvas')
 const width=canvas.width=paper==='80 mm'?576:384
 const height=canvas.height=Math.ceil(cssHeight*width/cssWidth)
 const context=canvas.getContext('2d')
 context.fillStyle='#fff';context.fillRect(0,0,width,height)
 context.drawImage(source,0,0,width,height)
 return {width,height,data:packBitmap(context.getImageData(0,0,width,height).data,width,height)}
}

export async function printViaBridge(win,paper,printer){
 const {width,height,data}=await receiptBitmap(win,paper)
 let binary=''
 for(const byte of data)binary+=String.fromCharCode(byte)
 await request('/print',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({printer,width,height,data:btoa(binary)})})
}

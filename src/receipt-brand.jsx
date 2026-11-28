import React from 'react'

async function prepareLogo(file){
 if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>5*1024*1024)throw Error('Choose a PNG, JPG or WebP image up to 5 MB.')
 const url=await new Promise((resolve,reject)=>{
  const reader=new FileReader()
  reader.onload=()=>resolve(reader.result)
  reader.onerror=()=>reject(Error('Could not read the image file.'))
  reader.readAsDataURL(file)
 })
 const image=new Image()
 await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=()=>reject(Error('Could not decode this image. Try saving it as PNG or JPG and upload again.'));image.src=url})
 const scale=Math.min(192/image.width,80/image.height)
 const width=Math.max(1,Math.round(image.width*scale))
 const height=Math.max(1,Math.round(image.height*scale))
 const canvas=document.createElement('canvas')
 canvas.width=Math.ceil(width/8)*8
 canvas.height=height
 const ctx=canvas.getContext('2d')
 ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,height)
 ctx.drawImage(image,Math.floor((canvas.width-width)/2),0,width,height)
 const pixels=ctx.getImageData(0,0,canvas.width,height).data
 const bytes=new Uint8Array(canvas.width*height/8)
 for(let index=0;index<pixels.length;index+=4){
  if(pixels[index]*.299+pixels[index+1]*.587+pixels[index+2]*.114<172){
   const position=index/4
   bytes[position>>3]|=128>>(position%8)
  }
 }
 if(!bytes.some(Boolean))throw Error('The logo is too light for thermal printing. Choose a darker logo.')
 return {width:canvas.width,height,data:btoa(String.fromCharCode(...bytes))}
}

export function ShopLogo({logo}){
 const ref=React.useRef(null)
 React.useEffect(()=>{
  if(!logo||!ref.current)return
  const {width,height,data}=logo
  const bytes=atob(data)
  const ctx=ref.current.getContext('2d')
  const bitmap=ctx.createImageData(width,height)
  const size=width*height
  const exterior=new Uint8Array(size)
  const queue=[]
  const black=index=>bytes.charCodeAt(index>>3)&(128>>(index%8))
  function mark(index){
   if(exterior[index]||black(index))return
   exterior[index]=1
   queue.push(index)
  }
  for(let x=0;x<width;x++){mark(x);mark(size-width+x)}
  for(let y=0;y<height;y++){mark(y*width);mark(y*width+width-1)}
  for(let cursor=0;cursor<queue.length;cursor++){
   const index=queue[cursor]
   if(index%width>0)mark(index-1)
   if(index%width<width-1)mark(index+1)
   if(index>=width)mark(index-width)
   if(index<size-width)mark(index+width)
  }
  for(let index=0;index<size;index++){
   if(exterior[index])continue
   const shade=black(index)?0:255
   bitmap.data.set([shade,shade,shade,255],index*4)
  }
  ctx.putImageData(bitmap,0,0)
 },[logo])
 if(!logo)return null
 return <canvas className="shop-logo" ref={ref} width={logo.width} height={logo.height} role="img" aria-label="Shop logo"/>
}
export function ReceiptBrand({settings,rpc,run,working,notify,setSettings}){
 return <section className="card" style={{marginBottom:16}}>
  <h2>Receipt branding</h2>
  <p>{settings.logoSet?'A receipt logo is saved.':'Upload a logo to print above your shop name.'}</p>
  <label>Receipt logo (PNG, JPG or WebP)<input type="file" accept="image/png,image/jpeg,image/webp" disabled={working} onChange={event=>{
   const file=event.target.files[0]
   event.target.value=''
   if(file)run(async()=>{
    const logo=await prepareLogo(file);await rpc('saveReceiptLogo',logo)
    setSettings(current=>({...current,logoSet:true,receiptLogo:logo}))
    notify('Receipt logo saved.')
   })
  }}/></label>
  {settings.logoSet&&<button type="button" className="secondary" disabled={working} onClick={()=>run(async()=>{await rpc('saveReceiptLogo',null);setSettings(current=>({...current,logoSet:false,receiptLogo:null}));notify('Receipt logo removed.')})}>Remove logo</button>}
 </section>
}

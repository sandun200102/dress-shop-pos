const {printThermalReceipt}=require('./windows-thermal.cjs')
const paperOptions=require('./print-paper.json')

function printDeadline(operation,message,ms=8000){
 let timer
 const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(message)),ms)})
 return Promise.race([operation,deadline]).finally(()=>clearTimeout(timer))
}

function createDesktopPrinting({BrowserWindow,shell,getWindow}){
 async function list(){
  return (await printDeadline(getWindow().webContents.getPrintersAsync(),'Windows did not return the printer list. Check the Windows Print Spooler.')).map(({name,displayName,isDefault})=>({name,displayName,isDefault}))
 }
 async function openSetup(){
  if(process.platform!=='win32')throw Error('Add the printer in your operating system settings, then refresh the list.')
  await shell.openExternal('ms-settings:printers')
 }
 async function print({html,printer,paper,heightMicrons,receipt}={}){
  if(typeof html!=='string'||Buffer.byteLength(html)>3000000||typeof printer!=='string'||!Object.hasOwn(paperOptions,paper))throw Error('Invalid print document.')
  if(!(await list()).some(item=>item.name===printer))throw Error('Selected printer is unavailable. Check Print Settings and refresh the list.')
  const raw=process.platform==='win32'&&receipt===true&&paper!=='A5'&&/m58[- ]?l/i.test(printer)
  const width=paper==='80 mm'?576:384
  const preview=new BrowserWindow({show:false,...(raw?{width:Math.ceil(width*96/203),height:100,useContentSize:true,frame:false,enableLargerThanScreen:true}:{}),webPreferences:{contextIsolation:true,nodeIntegration:false,sandbox:true,javascript:false,...(raw?{offscreen:true,backgroundThrottling:false}:{})}})
  try{
   preview.webContents.setWindowOpenHandler(()=>({action:'deny'}))
   preview.webContents.on('will-navigate',event=>event.preventDefault())
   const policy='<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data:">'
   const document=html.replace(/<head>/i,'<head>'+policy).replace(/<\/head>/i,
    raw?'<style>html,body{overflow:hidden!important;scrollbar-width:none!important}html::-webkit-scrollbar,body::-webkit-scrollbar{display:none!important}</style></head>':'</head>')
   if(document===html)throw Error('Invalid print document markup.')
   await printDeadline(preview.loadURL('data:text/html;base64,'+Buffer.from(document).toString('base64')),'Receipt layout did not load.')
   if(raw)return await printThermalReceipt(preview,printer,width,printDeadline)
   const pageSize=paper==='A5'?'A5':{width:paper==='80 mm'?80000:58000,height:Number.isInteger(heightMicrons)&&heightMicrons>=30000&&heightMicrons<=3000000?heightMicrons:200000}
   await printDeadline(new Promise((resolve,reject)=>preview.webContents.print({
    silent:true,deviceName:printer,pageSize,printBackground:true,
    ...(paper!=='A5'?{margins:{marginType:'none'}}:{})
   },(ok,reason)=>ok?resolve():reject(Error(reason||'Windows could not queue the print job.')))), 'Windows did not confirm the print job. Check the queue before printing again.', 20000)
  }finally{
   if(!preview.isDestroyed())preview.destroy()
  }
 }
 return {list,openSetup,print}
}
module.exports={createDesktopPrinting}

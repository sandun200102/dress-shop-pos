const {setTimeout:sleep}=require('node:timers/promises')
const {printRaw}=require('./raw-print.cjs')

async function run(){
 if(process.platform!=='win32')throw Error('The print worker needs a Windows PC connected to the thermal printer.')
 const base=new URL(process.env.POS_PRINT_BRIDGE_URL||'http://localhost:8787')
 if(base.protocol!=='https:'&&!(base.protocol==='http:'&&['localhost','127.0.0.1'].includes(base.hostname)))throw Error('Use the hosted HTTPS URL or localhost.')
 const key=process.env.POS_PRINT_BRIDGE_KEY
 const printer=process.env.POS_PRINT_BRIDGE_PRINTER
 if(!key||key.length<32||!printer)throw Error('Set POS_PRINT_BRIDGE_KEY and POS_PRINT_BRIDGE_PRINTER in .env.')
 async function post(action,data){
  const response=await fetch(new URL('/api/print-bridge/'+action,base),{method:'POST',redirect:'error',
   headers:{authorization:'Bearer '+key,'content-type':'application/json'},
   body:data?JSON.stringify(data):undefined,signal:AbortSignal.timeout(10000)})
  if(!response.ok)throw Error('Bridge '+action+' returned HTTP '+response.status+'.')
  return response.status===204?null:response.json()
 }
 console.log('Dress Shop POS bridge listening for receipts for '+printer+'.')
 while(true){
  try{
   const task=await post('claim')
   if(task){
    let ok=false
    try{await printRaw(printer,Buffer.from(task.payload,'base64'));ok=true;console.log('Job #'+task.id+' sent to the Windows printer queue.')}
    catch(error){console.error('Job #'+task.id+': '+error.message)}
    await post('complete',{id:task.id,ok})
   }
  }catch(error){console.error(error.message)}
  await sleep(1500)
 }
}
run().catch(error=>{console.error(error.message);process.exitCode=1})

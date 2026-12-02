// Local print bridge: lets the web POS print receipts through the same RAW method as the desktop app.
// Listens on this computer only and accepts requests from the configured POS website only.
const http=require('node:http')
const {readFileSync,writeFileSync}=require('node:fs')
const {join}=require('node:path')
const {execFile}=require('node:child_process')
const {promisify}=require('node:util')
const {createInterface}=require('node:readline/promises')
const {encodeThermalBitmap,sendRawToPrinter}=require('./windows-thermal.cjs')

const PORT=17890
const MAX_BODY=1500000

async function listWindowsPrinters(){
 const script="$ProgressPreference='SilentlyContinue';[Console]::OutputEncoding=[Text.Encoding]::UTF8;ConvertTo-Json -Compress -InputObject @(Get-CimInstance Win32_Printer | Select-Object Name,Default)"
 const {stdout}=await promisify(execFile)(
  join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe'),
  ['-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(script,'utf16le').toString('base64')],
  {windowsHide:true,timeout:15000})
 return [].concat(JSON.parse(stdout.trim()||'[]')).map(item=>({name:item.Name,isDefault:!!item.Default}))
}

function receiptBytes({printer,width,height,data}={}){
 if(typeof printer!=='string'||!printer.trim()||printer.length>220)throw Error('Choose a printer.')
 if((width!==384&&width!==576)||!Number.isInteger(height)||height<1||height>8000||typeof data!=='string')throw Error('Invalid receipt image.')
 const packed=Buffer.from(data,'base64')
 if(packed.length!==width/8*height)throw Error('Invalid receipt image.')
 if(!packed.some(Boolean))throw Error('Receipt image is blank.')
 const bitmap=Buffer.alloc(width*height*4,255)
 for(let i=0;i<width*height;i++)if(packed[i>>3]&(128>>(i%8)))bitmap.fill(0,i*4,i*4+3)
 return encodeThermalBitmap(bitmap,width,height)
}

function createBridge({origins,listPrinters=listWindowsPrinters,send=sendRawToPrinter}){
 let queue=Promise.resolve()
 const server=http.createServer(async(req,res)=>{
  const reply=(status,body)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(body))}
  try{
   const port=server.address().port
   // Host check blocks DNS rebinding; Origin check blocks every other website.
   if(![`127.0.0.1:${port}`,`localhost:${port}`].includes(req.headers.host))return reply(403,{error:'Invalid host.'})
   const origin=req.headers.origin
   if(!origins.includes(origin)){
    console.log('Blocked request from '+(origin||'unknown origin')+'. Allowed: '+origins.join(', '))
    return reply(403,{error:'This website is not allowed by the print bridge.'})
   }
   res.setHeader('Access-Control-Allow-Origin',origin)
   res.setHeader('Vary','Origin')
   if(req.method==='OPTIONS'){
    res.writeHead(204,{'Access-Control-Allow-Methods':'GET, POST','Access-Control-Allow-Headers':'Content-Type','Access-Control-Allow-Private-Network':'true'})
    return res.end()
   }
   if(req.method==='GET'&&req.url==='/printers')return reply(200,{printers:await listPrinters()})
   if(req.method!=='POST'||req.url!=='/print')return reply(404,{error:'Not found.'})
   if(!/^application\/json\b/i.test(req.headers['content-type']||''))return reply(415,{error:'JSON required.'})
   const chunks=[];let size=0
   for await(const chunk of req){
    size+=chunk.length
    if(size>MAX_BODY)return reply(413,{error:'Receipt is too large.'})
    chunks.push(chunk)
   }
   let input,bytes
   try{input=JSON.parse(Buffer.concat(chunks).toString('utf8'));bytes=receiptBytes(input??{})}
   catch(error){return reply(400,{error:error.message})}
   const job=queue.then(()=>send(input.printer,bytes))
   queue=job.catch(()=>{})
   await job
   console.log(new Date().toLocaleTimeString()+' printed on '+input.printer)
   reply(200,{ok:true})
  }catch(error){console.error(error.message);if(!res.headersSent)reply(500,{error:error.message});else res.end()}
 })
 return server
}

function webOrigin(text){
 const url=new URL(String(text).trim())
 if(url.protocol!=='https:'&&url.protocol!=='http:')throw Error('Enter an address starting with https://')
 return url.origin
}

async function main(){
 const file=join(__dirname,'print-bridge.config.json')
 let origin
 if(process.argv[2])origin=webOrigin(process.argv[2])
 else try{origin=webOrigin(JSON.parse(readFileSync(file,'utf8')).origin)}catch{}
 if(!origin){
  const prompt=createInterface({input:process.stdin,output:process.stdout})
  while(!origin){
   try{origin=webOrigin(await prompt.question('POS web address (example https://my-shop.onrender.com): '))}
   catch{console.log('Copy the full address from the browser, starting with https://')}
  }
  prompt.close()
 }
 writeFileSync(file,JSON.stringify({origin},null,1))
 const server=createBridge({origins:[origin]})
 server.on('error',error=>{console.error(error.code==='EADDRINUSE'?'The print bridge is already running.':error.message);process.exitCode=1})
 server.listen(PORT,'127.0.0.1',()=>console.log('Print bridge ready for '+origin+'\nKeep this window open while billing.'))
}

if(require.main===module)main()
module.exports={createBridge,receiptBytes,webOrigin}

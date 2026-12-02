const {app,BrowserWindow,session,shell}=require('electron')
const express=require('express')
const path=require('node:path')
const fs=require('node:fs')
const {randomBytes}=require('node:crypto')
const {openOffline}=require('./offline.cjs')
const {createReconnect}=require('./reconnect.cjs')
const paperOptions=require('./print-paper.json')
const {formatReceipt}=require('./receipt.cjs')
const {createDesktopPrinting}=require('./desktop-print.cjs')
const {pullCloud}=require('./cloud-pull.cjs')
if(!app.requestSingleInstanceLock())app.quit()
let server,store,timer,win
app.whenReady().then(async()=>{
 const dir=app.getPath('userData');fs.mkdirSync(dir,{recursive:true});const configFile=path.join(dir,'desktop-config.json');let config
 try{config=JSON.parse(fs.readFileSync(configFile,'utf8'))}catch{config={url:process.env.POS_WEB_URL||'',port:18787};fs.writeFileSync(configFile,JSON.stringify(config,null,2))}
 if(!config.url){const {dialog}=require('electron');dialog.showErrorBox('Configure POS server','Set url to your HTTPS web POS address in '+configFile+' and restart.');app.quit();return}
 const remote=new URL(config.url);if(remote.protocol!=='https:'&&!(remote.protocol==='http:'&&['localhost','127.0.0.1'].includes(remote.hostname)))throw Error('Use an HTTPS POS server URL.');
 const origin='http://127.0.0.1:'+(config.port||18787), secret=randomBytes(32).toString('hex');store=openOffline(path.join(dir,'offline.sqlite'));let user=null,cookie='',online=false,issue='',chain=Promise.resolve(),expires=0,revision=0,syncQueued=false,snapshotUnsafe=false;
 const serial=fn=>{const next=chain.then(fn);chain=next.catch(()=>{});return next}
 async function call(name,data){let response;try{response=await fetch(remote.origin+'/api/pos',{method:'POST',headers:{Origin:remote.origin,'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},body:JSON.stringify({name,data}),signal:AbortSignal.timeout(5000),redirect:'error'});const result=await response.json();online=true;if(!response.ok||result.error){const e=Error(result.error||'Cloud request rejected.');e.application=true;throw e}const c=response.headers.get('set-cookie');if(c)cookie=c.split(';')[0];return result.value}catch(e){if(!e.application){online=false;e.transport=true}throw e}}
 const reconnect=createReconnect({call,getCookie:()=>cookie,clearCookie:()=>{cookie=''},onUser:u=>{user=u}})
 async function sync(){
  if(!user||Date.now()>=expires){reconnect.clear();return}
  try{
   await reconnect.ensure(user)
   for(const q of store.pending().slice(0,1)){
    if(q.owner!==user.username.toLowerCase()){issue='Pending sales require the original cashier to sign in.';return}
    try{const r=await call('offlineCheckout',JSON.parse(q.payload));store.mark(q.id,r);revision++}
    catch(e){if(e.application)store.fail(q.id,e.message);issue=e.message;return}
   }
   if(store.pending().length){issue='';return}
   revision=await pullCloud({user,call,store,revision});snapshotUnsafe=false
   issue=''
  }catch(e){issue=e.message}
 }
 function scheduleSync(){
  if(syncQueued)return
  syncQueued=true
  serial(sync).catch(e=>{issue=e.message}).finally(()=>{syncQueued=false})
 }
 function authorize(){if(!user||Date.now()>expires)throw Error('Sign in again.');return user}
 const printing=createDesktopPrinting({BrowserWindow,shell,getWindow:()=>win})
 let receiptBranding
 async function localReceipt(row, paper){
  const cached=receiptBranding??store.get('snapshot')?.settings
  try{receiptBranding=await call('registerInfo')}catch{}
  const branding=receiptBranding??cached??{}
  return formatReceipt(row,branding.shop||'Dress Shop',branding.receiptLogo,paperOptions[paper],branding.receiptDetails)
 }
 const readCache=new Map(),readActions=new Set(['getFinance','profit','operatingCosts','categories','suppliers','getGrns','getGrn','grnProducts','returnHistory','badItems','getStaff','getPayroll']);
 async function rpc(name,data){if(name==='hybridStatus')return {online,revision,pending:store.pending().length,issue:issue||(!cookie&&user?'Waiting for cloud reconnection.':''),conflicts:store.pending().filter(q=>q.error).map(q=>({token:q.token,error:q.error}))};if(name==='syncNow'){scheduleSync();return true}if(name==='authStatus')return {configured:true,signedIn:!!user&&Date.now()<expires,user:Date.now()<expires?user:null};if(name==='login'){readCache.clear();if(user&&Date.now()<expires)throw Error('Already signed in.');cookie='';issue='';reconnect.clear();try{user=await call('login',data);expires=Date.now()+8*3600000;store.remember(user,data.password);reconnect.remember(user.username,data.password);await sync();return user}catch(e){if(!e.transport)throw e;const cached=store.login(data);user=cached.user;expires=Math.min(cached.until,Date.now()+8*3600000);reconnect.remember(user.username,data.password);scheduleSync();return user}}if(name==='logout'){readCache.clear();try{if(cookie)await call('logout')}catch{}user=null;cookie='';expires=0;issue='';reconnect.clear();return}
 const u=authorize();
 if(name==='listLocalPrinters')return printing.list()
 if(name==='openLocalPrinterSetup'){
  if(u.role!=='superAdmin'&&!u.permissions.includes('printSettings'))throw Error('Print Settings permission is required.')
  return printing.openSetup()
 }
 if(name==='printLocalDocument')return printing.print(data)
 if(name==='products'&&u.permissions.includes('checkout')&&!snapshotUnsafe&&store.get('snapshot'))return store.catalog();const cacheKey=JSON.stringify([u.username,name,data??null]);if(name==='receipt'&&Number(data)>=8000000000000000)return store.receipt(data,u);if(name==='print'&&Number(data?.id??data)>=8000000000000000)return store.print(data,u);
 if(cookie){try{if(['products','scan'].includes(name)&&store.pending().length)throw Object.assign(Error('Pending sales'),{transport:true});if(name==='checkout'&&store.pending().length){scheduleSync();throw Object.assign(Error('Pending sales'),{transport:true})}let result;try{result=await call(name,data)}catch(e){if(!e.application||e.message!=='Sign in to access the register.')throw e;await reconnect.ensure(u);result=await call(name,data)}if(name==='registerInfo')receiptBranding=result
 if(['saveSettings','saveReceiptLogo'].includes(name))receiptBranding=null
 if(['checkout','returnSale'].includes(name)&&Object.hasOwn(paperOptions,data?.previewPaper)&&Array.isArray(result?.items)){
  try{result={...result,previewHtml:await localReceipt(result,data.previewPaper)}}catch{}
 }
 if(name==='print'&&Object.hasOwn(paperOptions,data?.paper)){
  let row=result?.receipt
  if(!row&&u.permissions.includes('sales')){
   try{row=await call('receipt',data.id)}catch{}
  }
  if(Array.isArray(row?.items))result={html:await localReceipt(row,data.paper)}
 }
 if(readActions.has(name)){if(readCache.size>=100)readCache.delete(readCache.keys().next().value);readCache.set(cacheKey,result)}if(name==='changePassword'){reconnect.remember(u.username,data.password);store.remember(u,data.password)}if(name==='checkout'&&Array.isArray(result.stockLevels)){try{store.applyStockLevels(result.stockLevels)}catch{snapshotUnsafe=true;issue='Local stock refresh required.'}revision++;setTimeout(scheduleSync,0);return result}if(['checkout','returnSale','saveProduct','saveSettings','saveReceiptLogo','deleteBill','editBill','addBadItem','restoreBadItem','saveReturnStatus','addGrn'].includes(name))await sync();return result}catch(e){if(!e.transport)throw e}}
 if(readActions.has(name)&&readCache.has(cacheKey))return readCache.get(cacheKey);
 if(name==='products'&&u.permissions.some(p=>['checkout','inventory','overview'].includes(p)))return store.catalog();if(name==='scan'&&u.permissions.includes('checkout'))return store.catalog().find(p=>p.barcode===String(data).trim())||null;if(name==='registerInfo'){const s=store.get('snapshot')?.settings??{};return {shop:s.shop||'Dress Shop',threshold:s.threshold??2,logoSet:!!s.receiptLogo,receiptLogo:s.receiptLogo||null,receiptDetails:s.receiptDetails??{}}}if(name==='checkout'){if(snapshotUnsafe)throw Error('Connect online to refresh stock before offline billing.');const row=store.checkout(data,u);if(Object.hasOwn(paperOptions,data.previewPaper)){try{return {...row,previewHtml:store.print({id:row.id,paper:data.previewPaper},u).html}}catch{}}return row};throw Error('This operation requires an online connection and cloud sign-in.');}
 const local=express();local.use((req,res,next)=>{if(!String(req.headers.cookie||'').split(';').some(x=>x.trim()==='desktop_key='+secret))return res.sendStatus(403);next()});local.post('/api/pos',express.json({limit:'4mb'}),(req,res)=>{if(req.headers.origin!==origin||!req.is('application/json'))return res.sendStatus(403);(req.body?.name==='hybridStatus'?rpc('hybridStatus'):serial(()=>rpc(req.body?.name,req.body?.data))).then(value=>res.json({value}),e=>res.json({error:e.message}))});local.use(express.static(path.join(__dirname,'dist')));await new Promise((resolve,reject)=>{server=local.listen(config.port||18787,'127.0.0.1',resolve);server.once('error',reject)});await session.defaultSession.cookies.set({url:origin,name:'desktop_key',value:secret,httpOnly:true,sameSite:'strict'});
 win=new BrowserWindow({width:1440,height:900,webPreferences:{contextIsolation:true,nodeIntegration:false,sandbox:true}});win.webContents.on('will-navigate',(e,url)=>{if(!url.startsWith(origin+'/'))e.preventDefault()});win.webContents.setWindowOpenHandler(({url})=>url==='about:blank'?{action:'allow',overrideBrowserWindowOptions:{webPreferences:{nodeIntegration:false,contextIsolation:true,sandbox:true}}}:{action:'deny'});await win.loadURL(origin+'/?desktop=1');timer=setInterval(scheduleSync,5000)
}).catch(e=>{require('electron').dialog.showErrorBox('POS startup failed',e.message);app.quit()})
app.on('window-all-closed',()=>app.quit());app.on('before-quit',()=>{clearInterval(timer);server?.close()})

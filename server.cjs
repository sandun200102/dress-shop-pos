const express=require('express')
const {extensions,access:extensionAccess}=require('./extensions.cjs')
const {Pool,types}=require('pg')
const path=require('node:path')
const {randomBytes,createHash,timingSafeEqual}=require('node:crypto')
const {business,permissions:businessPermissions}=require('./business.cjs')
const {open}=require('./db.cjs')
const {localAuth}=require('./auth.cjs')
const paperOptions=require('./print-paper.json')
const {formatReceipt,cash}=require('./receipt.cjs')

types.setTypeParser(20,input=>{
 const value=Number(input)
 if(!Number.isSafeInteger(value))throw Error('Database number exceeds the supported range.')
 return value
})

async function createApp(pool,{origin,username,password,developerPassword=process.env.POS_DEVELOPER_PASSWORD}={}){
 const auth=await localAuth(pool)
 if(!auth.status().configured){
  if(!username||!password)throw Error('Set POS_ADMIN_USERNAME and POS_ADMIN_PASSWORD for the first launch.')
  await auth.create({username,password})
 }
 const db=open(pool)
 const app=express()
 app.disable('x-powered-by')
 const sessions=new Map()
 const ttl=8*60*60*1000
 const cookieName='dress_pos_session'
 const secure=origin?.startsWith('https://')
 const root=path.join(__dirname,'dist')
 const access={
  ...businessPermissions, ...extensionAccess,
  authStatus:'public',login:'public',logout:'session',registerInfo:'session',changePassword:'session',
  checkoutPriceChanges:'superAdmin',listUsers:'superAdmin',addUser:'superAdmin',saveAccess:'superAdmin',deleteUser:'superAdmin',resetPassword:'superAdmin',saveReceiptLogo:'settings',unlockBranding:'settings',lockBranding:'settings',
  offlineSnapshot:'checkout',offlineCheckout:'checkout',products:['checkout','inventory','overview'],variantOptions:'inventory',addVariantOption:'inventory',saveProduct:'inventory',saveMissingStockCost:'superAdmin',
  scan:'checkout',checkout:'checkout',returnSale:[['checkout','returns']],receipt:[['checkout','returns'],'sales','overview'],
  report:['sales','overview'],exportSales:[['sales','exportSales']],print:['checkout','returns','sales'],saveSettings:'settings'
 }
 async function settings(){
  return (await pool.query("SELECT value FROM register_state WHERE key='settings'")).rows[0]?.value??{}
 }
 async function patchSettings(patch){
  await pool.query("INSERT INTO register_state(key,value) VALUES('settings',$1::jsonb) ON CONFLICT(key) DO UPDATE SET value=register_state.value||excluded.value",[JSON.stringify(patch)])
 }
 function issue(receipt,client){
  client.issued.add(receipt.id)
  if(client.issued.size>500)client.issued.delete(client.issued.values().next().value)
  return receipt
 }
 async function checkoutResponse(data,client,save){
  const paper=data?.previewPaper;const valid=Object.hasOwn(paperOptions,paper);
  const settingsTask=valid?settings().catch(()=>null):Promise.resolve(null);
  const row=issue(await save(),client);
  if(!valid)return row;
  try{const config=await settingsTask;if(config)return {...row,previewHtml:formatReceipt(row,config.shop||'Dress Shop',config.receiptLogo,paperOptions[paper],config.receiptDetails)}}catch{}
  return row
 }
 function reportRange({from,to}){
  if(typeof from!=='string'||typeof to!=='string'||!Number.isFinite(Date.parse(from))||!Number.isFinite(Date.parse(to))||from>=to)throw Error('Choose a valid date range.')
  return [from,to]
 }
 function overviewBounds(){
  const sriLanka=330*60000
  const day=86400000
  const end=(Math.floor((Date.now()+sriLanka)/day)+1)*day-sriLanka
  return [new Date(end-7*day).toISOString(),new Date(end).toISOString()]
 }
 const brandingAttempts=new Map()
 const digest=value=>createHash('sha256').update(value).digest()
 function requireBranding(client){if(!developerPassword||client.brandingUntil<=Date.now()||!client.brandingUntil)throw Error('Unlock developer settings first.')}
 const handlers={
  unlockBranding(data,client){
   if(!developerPassword)throw Error('Developer password is not configured on the server.')
   const user=auth.status().user.username, now=Date.now()
   let attempt=brandingAttempts.get(user)
   if(!attempt||attempt.until<=now){attempt={count:0,until:now+15*60000};brandingAttempts.set(user,attempt)}
   if(attempt.count>=5)throw Error('Too many attempts. Try again in 15 minutes.')
   if(typeof data?.password!=='string'||data.password.length>512||!timingSafeEqual(digest(data.password),digest(developerPassword))){attempt.count++;throw Error('Incorrect developer password.')}
   brandingAttempts.delete(user);client.brandingUntil=now+5*60000;return {expires:client.brandingUntil}
  },
  lockBranding(data,client){delete client.brandingUntil;return true},
  checkoutPriceChanges:async()=> (await pool.query('SELECT c.*,s.deleted_at FROM checkout_price_changes c LEFT JOIN sales s ON s.id=c.sale ORDER BY c.created DESC,c.sale DESC LIMIT 1000')).rows,
  ...business(pool,auth), ...extensions(pool,auth,db),
  authStatus:()=>auth.status(),login:auth.login,logout:auth.logout,changePassword:auth.changePassword,
  listUsers:auth.listUsers,addUser:auth.addUser,saveAccess:auth.saveAccess,deleteUser:auth.deleteUser,resetPassword:auth.resetPassword,
  registerInfo:async()=>{const data=await settings();return {shop:data.shop||'Dress Shop',threshold:data.threshold??2,logoSet:!!data.receiptLogo,receiptLogo:data.receiptLogo||null,receiptDetails:data.receiptDetails??{}}},
  offlineSnapshot:async()=>{const [products,data]=await Promise.all([db.products(),settings()]);return {products,settings:data}},
  offlineCheckout:async(data,client)=>{const t=Date.parse(data.offlineCreated);if(!Number.isFinite(t)||t>Date.now()+300000||t<Date.now()-30*86400000)throw Error('Offline sale timestamp requires administrator review.');return issue(await db.checkout({...data,checkoutActor:auth.status().user.username},null,[],new Date(t).toISOString()),client)},
  products:db.products,variantOptions:db.variantOptions,addVariantOption:db.addVariantOption,saveProduct:data=>db.saveProduct({...data,metadataOnly:true}),saveMissingStockCost:db.saveMissingStockCost,
  scan:db.scan,checkout:async(data,client)=>checkoutResponse(data,client,()=>db.checkout({...data,checkoutActor:auth.status().user.username})),
  returnSale:async(data,client)=>checkoutResponse(data,client,()=>db.returnSale({...data,checkoutActor:auth.status().user.username,returnActor:auth.status().user.username})),
  async receipt(id){
   const row=await db.receipt(id)
   if(row.deleted_at&&!auth.allows('superAdmin'))throw Error('Receipt not found.')
   if(!auth.allows('sales')&&!(auth.allows('checkout')&&auth.allows('returns'))){
    const [from,to]=overviewBounds()
    const created=new Date(row.created).toISOString()
    if(created<from||created>=to)throw Error('This receipt is outside the overview date range.')
   }
   return row
  },
  report(data){
   if(!auth.allows(data.overview===true?'overview':'sales'))throw Error('You do not have permission to use this report.')
   return db.report(...(data.overview===true?overviewBounds():reportRange(data)))
  },
  async exportSales(data){
   const rows=await db.report(...reportRange(data))
   if(!rows.length)throw Error('There are no sales to export in this date range.')
   const columns=['Receipt','Timestamp','Type','Original receipt','Payment method','Net amount (LKR)','Net cash (LKR)','Net card (LKR)']
   const csv=rows.map(row=>[row.id,new Date(row.created).toISOString(),row.original?'Return / exchange':'Sale',row.original??'',row.method,cash(row.total),cash(row.cash_total),cash(row.card_total)])
   return {filename:'sales.csv',content:'\ufeff'+[columns,...csv].map(values=>values.join(',')).join('\r\n')+'\r\n'}
  },
  saveSettings(data,client){
   requireBranding(client)
   const threshold=Number(data.threshold)
   if(!Number.isInteger(threshold)||threshold<0||threshold>10000)throw Error('Enter a stock alert level from 0 to 10000.')
   const patch={shop:String(data.shop??'').trim().slice(0,80)||'Dress Shop',threshold}
   if(data.receiptDetails!==undefined){
    const limits={phone:60,address:150,email:100,developerName:100,developerPhone:60}
    patch.receiptDetails=Object.fromEntries(Object.entries(limits).map(([field,limit])=>[
     field,String(data.receiptDetails?.[field]??'').trim().slice(0,limit)
    ]))
   }
   return patchSettings(patch)
  },
  saveReceiptLogo(logo,client){
   requireBranding(client)
   if(logo!==null){
    const {width,height,data}=logo??{}
    if(!Number.isInteger(width)||width<8||width>192||width%8||!Number.isInteger(height)||height<1||height>80||typeof data!=='string'||data.length>2560)throw Error('Invalid receipt logo.')
    const bytes=Buffer.from(data,'base64')
    if(bytes.toString('base64')!==data||bytes.length!==width*height/8||!bytes.some(Boolean))throw Error('Invalid receipt logo.')
    logo={width,height,data}
   }
   return patchSettings({receiptLogo:logo})
  },
  async print(input,client){
   const {id,paper}=typeof input==='number'?{id:input,paper:'58 mm'}:input??{}
   if(!Number.isSafeInteger(id)||id<1||!Object.hasOwn(paperOptions,paper))throw Error('Select a valid receipt and paper size.')
   if(!auth.allows('sales')&&!client.issued.has(id))throw Error('You can print receipts completed in this session.')
   const [row,data]=await Promise.all([db.receipt(id),settings()]);if(row.deleted_at)throw Error('Deleted bills are view only.')
   return {receipt:row,html:formatReceipt(row,data.shop||'Dress Shop',data.receiptLogo,paperOptions[paper],data.receiptDetails)}
  }
 }
 app.use((req,res,next)=>{
  res.set({'X-Content-Type-Options':'nosniff','X-Frame-Options':'SAMEORIGIN','Referrer-Policy':'no-referrer','Cache-Control':'no-store'})
  next()
 })
 app.post('/api/pos',express.json({limit:'256kb'}),async(req,res)=>{
  const expected=origin??'http://'+req.get('host')
  if(req.get('origin')!==expected||!req.is('application/json'))return res.status(403).json({error:'Request rejected.'})
  const {name,data}=req.body??{}
  if(typeof name!=='string'||!Object.hasOwn(access,name))return res.status(404).json({error:'Action unavailable.'})
  for(const [token,value] of sessions)if(value.expires<=Date.now())sessions.delete(token)
  const token=(req.get('cookie')||'').split(';').map(part=>part.trim()).find(part=>part.startsWith(cookieName+'='))?.slice(cookieName.length+1)
  const client=sessions.get(token)??{issued:new Set()}
  const cookie={httpOnly:true,sameSite:'strict',secure,path:'/'}
  try{
   const value=await auth.withSession(client,()=>{
    const permission=access[name]
    if(permission!=='public'&&!auth.status().signedIn)throw Error('Sign in to access the register.')
    if(!['public','session'].includes(permission)&&![].concat(permission).some(alternative=>[].concat(alternative).every(auth.allows)))throw Error('You do not have permission to use this feature.')
    if(name==='login'&&sessions.size>=128)throw Error('Too many active POS sessions.')
    return handlers[name](data,client)
   })
   if(name==='login'){
    delete client.brandingUntil
    const key=randomBytes(32).toString('hex')
    client.expires=Date.now()+ttl
    sessions.delete(token)
    sessions.set(key,client)
    res.cookie(cookieName,key,{...cookie,maxAge:ttl})
   }else if(name==='logout'||name==='authStatus'&&!value.signedIn&&sessions.has(token)){
    sessions.delete(token)
    res.clearCookie(cookieName,cookie)
   }
   res.json({value})
  }catch(error){
   if(error.code) console.error(error.code,error.message)
   res.json({error:error.code==='23505'?'That value or barcode already exists.':error.code?'Database operation failed.':error.message})
  }
 })
 app.use(express.static(root,{index:'index.html'}))
 app.use((error,req,res,next)=>res.status(error.status===413?413:400).json({error:'Invalid request.'}))
 return app
}

async function start(){
 if(!process.env.DATABASE_URL)throw Error('Set DATABASE_URL to your Supabase Postgres connection string.')
 const origin=process.env.APP_ORIGIN?new URL(process.env.APP_ORIGIN).origin:undefined
 if(process.env.NODE_ENV==='production'&&!origin?.startsWith('https://'))throw Error('Set APP_ORIGIN to the public HTTPS web address.')
 const pool=new Pool({connectionString:process.env.DATABASE_URL,max:5})
 pool.on('error',error=>console.error('Database pool error:',error.code??error.name))
 const app=await createApp(pool,{origin,username:process.env.POS_ADMIN_USERNAME,password:process.env.POS_ADMIN_PASSWORD})
 app.listen(Number(process.env.PORT||8787),'0.0.0.0',()=>console.log('Dress Shop POS is listening on port '+(process.env.PORT||8787)))
}
if(require.main===module)start().catch(error=>{console.error(error.message);process.exit(1)})
module.exports={createApp}

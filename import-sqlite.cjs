const {DatabaseSync}=require('node:sqlite')
const {Pool}=require('pg')
const fs=require('node:fs')
const path=require('node:path')

async function importData(folder,pool){
 const db=new DatabaseSync(path.join(folder,'shop.sqlite'),{readOnly:true})
 let client
 try{
  client=await pool.connect()
  await client.query('BEGIN')
  await client.query('SELECT pg_advisory_xact_lock(18912066)')
  for(const table of ['products','variant_options','sales','lines','register_state']){
   if((await client.query('SELECT 1 FROM '+table+' LIMIT 1')).rowCount)throw Error('Import requires an empty Supabase database. Run this before starting the new POS.')
  }
  const existingCols=db.prepare('PRAGMA table_info(sales)').all().map(column=>column.name)
  const tables={
   products:'id,barcode,name,size,color,price,stock',
   variant_options:'kind,value,normalized',
   sales:'id,token,created,total,discount,paid,method,original,card_amount',
   lines:'sale,product,name,size,color,qty,price,line_total'
  }
  const stats={}
  for(const [table,list] of Object.entries(tables)){
   const columns=list.split(',')
   const projection=table==='sales'&&!existingCols.includes('card_amount')?list.replace('card_amount','NULL AS card_amount'):list
   const rows=db.prepare('SELECT '+projection+' FROM '+table+(table==='sales'?' ORDER BY id':'')).all()
   const sql='INSERT INTO '+table+'('+list+') VALUES('+columns.map((_,index)=>'$'+(index+1)).join(',')+')'
   for(const row of rows){
    if(table==='products'&&row.id<0)row.barcode='manual:import:'+row.id
    await client.query(sql,columns.map(column=>row[column]))
   }
   stats[table]=rows.length
  }
  const accountFile=path.join(folder,'register-account.json')
  if(fs.existsSync(accountFile)){
   const data=JSON.parse(fs.readFileSync(accountFile,'utf8'))
   const accounts=data.users?data:{users:[{...data,role:'superAdmin',active:true,permissions:[]}]}
   await client.query("INSERT INTO register_state(key,value) VALUES('accounts',$1)",[JSON.stringify(accounts)])
  }
  const settingsFile=path.join(folder,'settings.json')
  if(fs.existsSync(settingsFile)){
   const {shop,threshold,receiptLogo}=JSON.parse(fs.readFileSync(settingsFile,'utf8'))
   await client.query("INSERT INTO register_state(key,value) VALUES('settings',$1)",[JSON.stringify({shop,threshold,receiptLogo})])
  }
  await client.query('COMMIT')
  return stats
 }catch(error){
  if(client)await client.query('ROLLBACK')
  throw error
 }finally{
  db.close()
  client?.release()
 }
}

if(require.main===module){
 const folder=process.argv[2]
 if(!folder||!process.env.DATABASE_URL){
  console.error('Set DATABASE_URL and supply the path to the old POS data folder.')
  process.exitCode=1
 }else{
  const pool=new Pool({connectionString:process.env.DATABASE_URL,max:1})
  importData(folder,pool).then(stats=>console.log('Imported rows:',stats)).catch(error=>{console.error(error.message);process.exitCode=1}).finally(()=>pool.end())
 }
}
module.exports={importData}

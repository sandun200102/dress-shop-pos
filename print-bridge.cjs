const express=require('express')
const {timingSafeEqual}=require('node:crypto')

function printBridge(app,pool,key){
 let lastPoll=0
 if(key&&key.length<32)throw Error('POS_PRINT_BRIDGE_KEY must be at least 32 characters.')
 async function expire(){
  await pool.query("UPDATE receipt_print_jobs SET status='failed', finished=now(), payload='' WHERE (status='queued' AND created<now()-interval '5 minutes') OR (status='claimed' AND claimed_at<now()-interval '2 minutes')")
 }
 function authorize(req,res,next){
  const supplied=Buffer.from(req.get('authorization')||'')
  const expected=Buffer.from('Bearer '+key)
  if(!key||supplied.length!==expected.length||!timingSafeEqual(supplied,expected))return res.sendStatus(401)
  next()
 }
 app.post('/api/print-bridge/claim',authorize,async(req,res)=>{
  await expire()
  const {rows:[job]}=await pool.query(`
   UPDATE receipt_print_jobs SET status='claimed',claimed_at=now()
   WHERE id=(SELECT id FROM receipt_print_jobs WHERE status='queued' ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED)
   RETURNING id,payload
  `)
  lastPoll=Date.now()
  res.json(job??null)
 })
 app.post('/api/print-bridge/complete',authorize,express.json({limit:'2kb'}),async(req,res)=>{
  const {id,ok}=req.body??{}
  if(!Number.isSafeInteger(id)||id<1||typeof ok!=='boolean')return res.sendStatus(400)
  const result=await pool.query("UPDATE receipt_print_jobs SET status=$1,finished=now(),payload='' WHERE id=$2 AND status='claimed'",[ok?'sent':'failed',id])
  res.sendStatus(result.rowCount?204:404)
 })
 return async (receipt,bytes)=>{
  if(!key)throw Error('Print Bridge is not configured on the POS server.')
  if(Date.now()-lastPoll>15000)throw Error('Windows Print Bridge is offline. Start it and try Print receipt again.')
  await expire()
  await pool.query("INSERT INTO receipt_print_jobs(receipt,payload) VALUES($1,$2) ON CONFLICT(receipt) WHERE status IN ('queued','claimed') DO NOTHING",[receipt,bytes.toString('base64')])
 }
}

module.exports={printBridge}

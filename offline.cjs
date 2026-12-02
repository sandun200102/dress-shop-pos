const {DatabaseSync}=require('node:sqlite')
const {randomBytes,scryptSync,timingSafeEqual}=require('node:crypto')
const {formatReceipt}=require('./receipt.cjs')
const paper=require('./print-paper.json')
const DAY=86400000
function integer(n,min=0,max=1e13){if(!Number.isSafeInteger(n)||n<min||n>max)throw Error('Invalid quantity or amount.');return n}
function openOffline(file){
 const db=new DatabaseSync(file);db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY,v TEXT NOT NULL); CREATE TABLE IF NOT EXISTS queue(id INTEGER PRIMARY KEY AUTOINCREMENT,token TEXT UNIQUE NOT NULL,owner TEXT NOT NULL,payload TEXT NOT NULL,receipt TEXT NOT NULL,cloud TEXT,error TEXT);`)
 const get=k=>{const r=db.prepare('SELECT v FROM kv WHERE k=?').get(k);return r?JSON.parse(r.v):null}
 const put=(k,v)=>db.prepare('INSERT INTO kv VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').run(k,JSON.stringify(v))
 const pending=()=>db.prepare('SELECT * FROM queue WHERE cloud IS NULL ORDER BY id').all()
 const key=u=>String(u).trim().toLowerCase()
 const derive=(p,s)=>scryptSync(p,s,64,{N:32768,r:8,p:1,maxmem:64*1024*1024})
 function remember(user,password){const salt=randomBytes(24).toString('hex');put('user:'+key(user.username),{user,salt,hash:derive(password,salt).toString('hex'),until:Date.now()+DAY})}
 let failures=0,blocked=0
 function login({username,password}){if(Date.now()<blocked)throw Error('Too many attempts. Retry in 30 seconds.');const r=get('user:'+key(username));if(typeof password!=='string'||password.length>128||!r||r.until<Date.now()||!timingSafeEqual(derive(password,r.salt),Buffer.from(r.hash,'hex'))){if(++failures>=5){blocked=Date.now()+30000;failures=0}throw Error('Offline sign-in unavailable. Sign in online first (offline access expires after 24 hours).')}failures=0;return r}
 function snapshot(data){if(pending().length)return;put('snapshot',data)}
 function applyStockLevels(levels){if(!Array.isArray(levels))return;const snap=get('snapshot');if(!snap)return;const byId=new Map(levels.map(p=>[p.id,p.stock]));for(const p of snap.products)if(byId.has(p.id))p.stock=byId.get(p.id);put('snapshot',snap)}
 function catalog(){const snap=get('snapshot');if(!snap)throw Error('Connect online to download the product catalog first.');const rows=snap.products.map(p=>({...p}));for(const q of pending())for(const item of JSON.parse(q.payload).items){const p=rows.find(p=>p.id===item.id);if(p)p.stock-=item.qty}return rows}
 function checkout(data,user){
  if(!user.permissions.includes('checkout'))throw Error('Checkout permission required.')
  if(!/^[a-f0-9-]{36}$/i.test(data.token))throw Error('Invalid checkout token.')
  db.exec('BEGIN IMMEDIATE');try{
   const old=db.prepare('SELECT * FROM queue WHERE token=?').get(data.token);if(old){if(old.owner!==key(user.username))throw Error('Checkout belongs to another user.');db.exec('COMMIT');return JSON.parse(old.receipt)}
   const products=catalog(),items=[],seen=new Set();if(!Array.isArray(data.items)||!Array.isArray(data.manualItems??[])||(data.manualItems??[]).length>100)throw Error('Invalid cart.')
   for(const item of data.items){const p=products.find(p=>p.id===item.id);integer(item.qty,1,100000);if(!p||seen.has(p.id)||p.stock<item.qty||p.price!==item.expectedPrice)throw Error('Stock or price changed. Review cart.');const price=item.overridePrice===undefined?p.price:integer(item.overridePrice,0,100000000);seen.add(p.id);items.push({product:p.id,name:p.name,size:p.size,color:p.color,qty:item.qty,price,line_total:price*item.qty,available:item.qty})}
   for(const [i,m] of (data.manualItems??[]).entries()){const name=typeof m.name==='string'?m.name.trim():'';if(!name||name.length>120)throw Error('Invalid manual item.');integer(m.price,1,100000000);integer(m.qty,1,100);items.push({product:-i-1,name,size:'',color:'',price:m.price,qty:m.qty,line_total:m.price*m.qty,available:m.qty})}
   if(!items.length)throw Error('Add at least one item.');const subtotal=integer(items.reduce((s,p)=>s+p.line_total,0));const discount=integer(data.discount,0,Math.min(subtotal,100000000)),total=subtotal-discount;let card=0,paid=total;
   if(data.method==='Card')card=total;else if(data.method==='Cash')paid=integer(data.paid,total);else if(data.method==='Split'){const cash=integer(data.paid,1);card=integer(data.card??total-cash,1,total-1);if(cash<total-card)throw Error('Insufficient payment.');paid=integer(cash+card,total)}else throw Error('Invalid payment method.')
   const created=new Date().toISOString();const id=Number(db.prepare('INSERT INTO queue(token,owner,payload,receipt) VALUES(?,?,?,?)').run(data.token,key(user.username),JSON.stringify({...data,offlineCreated:created}), '{}').lastInsertRowid);const receipt={id:8000000000000000+id,token:data.token,created,original:null,total,discount,paid,method:data.method,card_total:card,cash_total:total-card,cash_received:paid-card,change:paid-total,items,offline:true};db.prepare('UPDATE queue SET receipt=? WHERE id=?').run(JSON.stringify(receipt),id);db.exec('COMMIT');return receipt
  }catch(e){db.exec('ROLLBACK');throw e}
 }
 function receipt(id,user){const q=db.prepare('SELECT * FROM queue WHERE id=?').get(id-8000000000000000);if(!q||q.owner!==key(user.username)&&!user.permissions.includes('sales'))throw Error('Receipt unavailable.');return JSON.parse(q.receipt)}
 function print(input,user){const id=typeof input==='number'?input:input.id;const p=typeof input==='number'?'58 mm':input.paper;if(!Object.hasOwn(paper,p))throw Error('Invalid paper size.');const r=receipt(id,user),s=get('snapshot')?.settings??{};return {html:formatReceipt(r,s.shop||'Dress Shop',s.receiptLogo,paper[p],s.receiptDetails)}}
 return {get,put,remember,login,snapshot,applyStockLevels,catalog,checkout,receipt,print,pending,mark(id,r){db.exec('BEGIN IMMEDIATE');try{const q=db.prepare('SELECT * FROM queue WHERE id=? AND cloud IS NULL').get(id);if(q){const snap=get('snapshot');if(snap){if(Array.isArray(r.stockLevels)){const levels=new Map(r.stockLevels.map(p=>[p.id,p.stock]));for(const p of snap.products)if(levels.has(p.id))p.stock=levels.get(p.id)}else{for(const item of JSON.parse(q.payload).items){const p=snap.products.find(p=>p.id===item.id);if(p)p.stock=Math.max(0,p.stock-item.qty)}}put('snapshot',snap)}db.prepare('UPDATE queue SET cloud=?,error=NULL WHERE id=?').run(JSON.stringify(r),id)}db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}},fail(id,e){db.prepare('UPDATE queue SET error=? WHERE id=?').run(String(e),id)},close:()=>db.close()}
}
module.exports={openOffline}

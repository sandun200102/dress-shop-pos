const test=require('node:test'),assert=require('node:assert/strict');
const {saveDisposition,statusOf}=require('./return-v8.cjs');const {extensions,access}=require('./extensions.cjs');
function fixture(product=-1,{stock=0,batch=0,old=null,bad=false}={}){
 const state={stock,batch,old,bad,created:0};let snapshot;
 const c={release(){},async query(sql,args=[]){
 if(sql==='BEGIN')snapshot=structuredClone(state);if(sql==='ROLLBACK')Object.assign(state,snapshot);
 if(sql.startsWith('SELECT l.*'))return {rows:[{count:2,name:'Shirt',price:10000}]};
 if(sql.startsWith('SELECT * FROM return_dispositions'))return {rows:state.old?[state.old]:[]};
 if(sql.startsWith('SELECT id,qty FROM bad_items'))return {rows:state.bad?[{id:8,qty:2}]:[]};
 if(sql.startsWith('SELECT id FROM products'))return {rows:[{id:3}]};
 if(sql.startsWith('INSERT INTO products')){state.created++;return {rows:[{id:3}]}}
 if(sql.startsWith('INSERT INTO stock_batches'))return {rows:[{id:5}]};
 if(sql.startsWith('SELECT batch,SUM'))return {rows:[{batch:5,qty:2}]};
 if(sql.startsWith('UPDATE stock_batches SET remaining')){if(state.batch+args[1]<0)return {rowCount:0};state.batch+=args[1]}
 if(sql.startsWith('UPDATE products SET stock')){if(state.stock+args[1]<0)return {rowCount:0};state.stock+=args[1]}
 if(sql.startsWith('INSERT INTO bad_items'))state.bad=true;
 if(sql.startsWith('UPDATE bad_items SET restored_at'))state.bad=false;
 if(sql.startsWith('INSERT INTO return_dispositions'))state.old={status:args[2],target:args[3],manual_batch:args[4]};
 return {rows:[],rowCount:1};}};
 const api=extensions({connect:async()=>c},{status:()=>({user:{username:'admin'}})});
 return {state,initial:(status,extra={})=>saveDisposition(c,{sale:1,product,status,actor:'staff',initial:true,...extra}),save:(status,expectedStatus,extra={})=>api.saveReturnStatus({sale:1,product,status,expectedStatus,...extra})};
}
test('default status and invalid status',()=>{assert.equal(statusOf({},-1),'pending');assert.equal(statusOf({},2),'stock');assert.throws(()=>statusOf({status:'other'},2))});
test('manual pending then linked stock, repeat save is idempotent',async()=>{const f=fixture();await f.initial('pending');await f.save('stock','pending',{target:3});await f.save('stock','pending',{target:3});assert.equal(f.state.stock,2);assert.equal(f.state.batch,2)});
test('manual damaged then new barcode and stock',async()=>{const f=fixture();await f.initial('damaged');assert.equal(f.state.bad,true);await f.save('stock','damaged',{newProduct:{barcode:'RET-123'}});assert.equal(f.state.created,1);assert.equal(f.state.stock,2);assert.equal(f.state.bad,false)});
test('manual barcode while pending creates zero stock, then restock',async()=>{const f=fixture();await f.initial('pending');await f.save('pending','pending',{newProduct:{barcode:'RET-123'}});assert.equal(f.state.stock,0);assert.equal(f.state.created,1);await f.save('stock','pending');assert.equal(f.state.stock,2)});
test('manual stock requires inventory mapping',async()=>{const f=fixture();await assert.rejects(f.initial('stock'),/Select an inventory/)});
test('inventory pending to stock to damaged to pending',async()=>{const f=fixture(2);await f.initial('pending');await f.save('stock','pending');assert.equal(f.state.stock,2);await f.save('damaged','stock');assert.equal(f.state.stock,0);assert.equal(f.state.bad,true);await f.save('pending','damaged');assert.equal(f.state.bad,false)});
test('inventory initial restock is not counted again',async()=>{const f=fixture(2,{stock:2,batch:2});await f.initial('stock');assert.equal(f.state.stock,2);assert.equal(f.state.batch,2)});
test('sold returned batch cannot be removed',async()=>{const f=fixture(-1,{old:{status:'stock',target:3,manual_batch:5},stock:1,batch:1});await assert.rejects(f.save('damaged','stock'),/already been sold/);assert.equal(f.state.stock,1)});
test('stale update rejected and saved edits admin only',async()=>{assert.equal(access.saveReturnStatus,'superAdmin');const f=fixture();await f.initial('pending');await assert.rejects(f.save('damaged','stock'),/status changed/)});

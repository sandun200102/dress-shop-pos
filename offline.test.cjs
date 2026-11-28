const {test}=require('node:test');const assert=require('node:assert/strict');const {openOffline}=require('./offline.cjs');const {randomUUID}=require('node:crypto');const fs=require('node:fs');const os=require('node:os');const path=require('node:path');
test('offline login, atomic stock deduction, duplicate token, restart and receipt',()=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pos-'));const file=path.join(dir,'db.sqlite');let s=openOffline(file);const u={username:'cashier',permissions:['checkout']};s.remember(u,'test-password');assert.equal(s.login({username:'cashier',password:'test-password'}).user.username,'cashier');assert.throws(()=>s.login({username:'cashier',password:'wrong'}));s.snapshot({products:[{id:1,name:'Dress',size:'M',color:'Red',price:10000,stock:3,barcode:'123'}],settings:{shop:'Test'}});const d={token:randomUUID(),items:[{id:1,qty:2,expectedPrice:10000}],method:'Cash',paid:25000,discount:1000};const r=s.checkout(d,u);assert.equal(r.total,19000);assert.equal(r.change,6000);assert.equal(s.catalog()[0].stock,1);assert.equal(s.checkout(d,u).id,r.id);assert.throws(()=>s.checkout({...d,token:randomUUID()},u));assert.equal(s.pending().length,1);s.close();s=openOffline(file);assert.equal(s.pending().length,1);assert.equal(s.receipt(r.id,u).total,19000);assert.match(s.print({id:r.id,paper:'58 mm'},u).html,/OFFLINE LOCAL RECEIPT/);s.mark(s.pending()[0].id,{id:7});assert.equal(s.pending().length,0);s.close();fs.rmSync(dir,{recursive:true,force:true})})

test('confirmed cloud stock replaces cached quantity idempotently',()=>{
 const store=openOffline(':memory:');try{
  store.snapshot({products:[{id:1,stock:10},{id:2,stock:5}],settings:{}})
  store.applyStockLevels([{id:1,stock:7}]);store.applyStockLevels([{id:1,stock:7}]);
  assert.deepEqual(store.catalog().map(p=>p.stock),[7,5])
 }finally{store.close()}
})

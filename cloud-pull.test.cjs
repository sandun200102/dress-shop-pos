const {test}=require('node:test')
const assert=require('node:assert/strict')
const {pullCloud}=require('./cloud-pull.cjs')
const {openOffline}=require('./offline.cjs')
test('web stock changes reach desktop SQLite and unchanged stock still refreshes reports',async()=>{
 const store=openOffline(':memory:');try {
 let stock=10;const call=async name=>{assert.equal(name,'offlineSnapshot');return {products:[{id:1,stock}],settings:{}}};const user={permissions:['checkout','sales']}
 let revision=await pullCloud({user,call,store,revision:0});assert.equal(store.catalog()[0].stock,10)
 stock=8;revision=await pullCloud({user,call,store,revision});assert.equal(store.catalog()[0].stock,8);assert.equal(revision,2)
 revision=await pullCloud({user,call,store,revision});assert.equal(revision,3)
 }finally{store.close()}
})
test('report-only cashier refreshes without checkout permission',async()=>{
 assert.equal(await pullCloud({user:{permissions:['sales']},call:()=>{throw Error('unexpected call')},store:null,revision:4}),5)
})
test('failed snapshot does not publish successful revision',async()=>{
 await assert.rejects(pullCloud({user:{permissions:['checkout']},call:async()=>{throw Error('offline')},store:null,revision:4}),/offline/)
})

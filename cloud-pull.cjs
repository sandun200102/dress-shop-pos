// A completed cloud poll invalidates visible reports even if stock is unchanged.
// Checkout users also receive the offline catalog/settings snapshot.
async function pullCloud({user,call,store,revision}) {
 if(user.permissions.includes('checkout')) {
  const snapshot=await call('offlineSnapshot')
  store.snapshot(snapshot)
 }
 return revision+1
}
module.exports={pullCloud}

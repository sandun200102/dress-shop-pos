// Restore only the current, unexpired cashier session. Credentials are held in
// process memory, never written to disk. A rejected login requires manual login.
function createReconnect({call,getCookie,clearCookie,onUser}){
 let credentials=null,blocked=false
 function remember(username,password){credentials={username,password};blocked=false}
 function clear(){credentials=null;blocked=false}
 async function ensure(user){
  const status=await call('authStatus')
  if(status.signedIn){
   if(status.user.username.toLowerCase()!==user.username.toLowerCase()){
    clearCookie();clear();blocked=true;throw Error('Cloud cashier mismatch. Sign out and sign in online.')
   }
   onUser(status.user);return true
  }
  clearCookie()
  if(blocked||!credentials)throw Error('Cloud sign-in required. Sign out and sign in online.')
  try{
   const restored=await call('login',credentials)
   if(!getCookie()||restored.username.toLowerCase()!==user.username.toLowerCase()){
    clearCookie();clear();blocked=true;throw Error('Cloud session could not be restored. Sign in online.')
   }
   onUser(restored);return true
  }catch(e){
   if(e.application){clear();blocked=true;throw Error('Cloud sign-in rejected. Sign out and sign in online: '+e.message)}
   throw e
  }
 }
 return {remember,clear,ensure}
}
module.exports={createReconnect}

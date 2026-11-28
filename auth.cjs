const {randomBytes,scrypt,timingSafeEqual} = require('node:crypto')
const {AsyncLocalStorage} = require('node:async_hooks')
const {promisify} = require('node:util')
const permissionNames = require('./permissions.json')

const derive = promisify(scrypt)
const hash = (password,salt) => derive(password,salt,64,{N:32768,r:8,p:1,maxmem:64*1024*1024})
const validPassword = value => typeof value==='string' && value.length>=10 && value.length<=128
const usernameKey = username => typeof username==='string'?username.trim().toLowerCase():''
const dummySalt = randomBytes(24)
const dummyHash = Buffer.alloc(64)

function usernameValue(value) {
 const name=typeof value==='string'?value.trim():''
 if (!/^[a-zA-Z0-9._-]{3,40}$/.test(name)) throw Error('Use a 3–40 character username with letters, numbers, dots, underscores or hyphens.')
 return name
}

function permissionsFrom(permissions) {
 if (!Array.isArray(permissions) || permissions.some(permission=>typeof permission!=='string'||!Object.hasOwn(permissionNames,permission))) {
  throw Error('Select valid permissions.')
 }
 return [...new Set(permissions)]
}

function publish(user) {
 return {username:user.username,role:user.role,active:user.active,permissions:user.role==='superAdmin'?Object.keys(permissionNames):user.permissions}
}

async function localAuth(pool) {
 const stored=(await pool.query("SELECT value FROM register_state WHERE key='accounts'")).rows[0]?.value
 let accounts=new Map()
 const contexts = new AsyncLocalStorage()
 const desktop = {}
 const context = () => contexts.getStore() ?? desktop
 let busy = false
 let attempts = 0
 let retryAfter = 0

 async function save(next) {
  await pool.query("INSERT INTO register_state(key,value) VALUES('accounts',$1) ON CONFLICT(key) DO UPDATE SET value=excluded.value",[JSON.stringify({users:[...next.values()]})])
  accounts=next
 }
 if(stored?.users)accounts=new Map(stored.users.map(user=>[usernameKey(user.username),user]))
 const session=()=>{
  const account=accounts.get(context().sessionKey)
  return account?.active && account.key===context().credentialKey ? account : null
 }
 function requireAdmin() {
  if (session()?.role!=='superAdmin') throw Error('Super Admin access is required.')
 }
 function staff(username) {
  const user=accounts.get(usernameKey(username))
  if (!user || user.deleted || user.role!=='staff') throw Error('Select a staff account.')
  return user
 }
 async function saveUser(user) {
  const next=new Map(accounts)
  next.set(usernameKey(user.username),user)
  await save(next)
 }
 async function withPassword(user,password) {
  if (!validPassword(password)) throw Error('Use a password with 10–128 characters.')
  const salt=randomBytes(24)
  const key=await hash(password,salt)
  return {...user,salt:salt.toString('hex'),key:key.toString('hex')}
 }
 async function restricted(action,{checkCooldown=false}={}) {
  if (busy) throw Error('Please wait for the current account operation.')
  if (checkCooldown && retryAfter>Date.now()) throw Error('Too many attempts. Try again in '+Math.ceil((retryAfter-Date.now())/1000)+' seconds.')
  busy=true
  try { return await action() }
  finally { busy=false }
 }
 async function verify(user,password) {
  const salt=user?Buffer.from(user.salt,'hex'):dummySalt
  const storedHash=user?Buffer.from(user.key,'hex'):dummyHash
  const candidate=await hash(validPassword(password)?password:'',salt)
  if (!timingSafeEqual(candidate,storedHash) || !user?.active || !validPassword(password)) {
   attempts++
   if (attempts>=5) {
    attempts=0
    retryAfter=Date.now()+30000
   }
   throw Error('Incorrect username or password.')
  }
  attempts=0
 }
 async function validateJobRole(value) {
   if(value==null)return null
   if(!Number.isSafeInteger(value)||value<1||!(await pool.query('SELECT 1 FROM staff_roles WHERE id=$1',[value])).rows.length)throw Error('Select a valid job role.')
   return value
  }
 return {
  withSession:(state,action)=>contexts.run(state,action),
  status:()=>({configured:accounts.size>0,signedIn:!!session(),user:session()?publish(session()):null}),
  allows(permission) {
   const user=session()
   if (!user?.active) return false
   return user.role==='superAdmin' || permission!=='superAdmin' && user.permissions.includes(permission)
  },
  create({username,password}) {
   return restricted(async()=>{
    if (accounts.size) throw Error('The Super Admin account already exists.')
    await saveUser(await withPassword({username:usernameValue(username),role:'superAdmin',active:true,permissions:[]},password))
   })
  },
  login({username,password}) {
   return restricted(async()=>{
    if (session()) throw Error('The register is already signed in.')
    if (!accounts.size) throw Error('Create the Super Admin account first.')
    const key=usernameKey(username)
    const user=accounts.get(key)
    await verify(user?.deleted?null:user,password)
    context().sessionKey=key
    context().credentialKey=user.key
    return publish(user)
   },{checkCooldown:true})
  },
  logout() {
   if (busy) throw Error('Please wait for the current account operation.')
   delete context().sessionKey
   delete context().credentialKey
  },
  changePassword({currentPassword,password}) {
   return restricted(async()=>{
    const user=session()
    if (!user) throw Error('Sign in to change the password.')
    await verify(user,currentPassword)
    const updated=await withPassword(user,password)
    await saveUser(updated)
    context().credentialKey=updated.key
   },{checkCooldown:true})
  },
  confirmAdmin(password) { return restricted(async()=>{requireAdmin();await verify(session(),password)},{checkCooldown:true}) },
  staffOptions() {
   return [...accounts.values()].filter(user=>user.role==='staff'&&!user.deleted).map(({username,active,jobRole})=>({username,active,jobRole}))
  },
  listUsers() {
   requireAdmin()
   return [...accounts.values()].filter(user=>!user.deleted).map(user=>({...publish(user),jobRole:user.jobRole??null}))
  },
  addUser({username,password,permissions,jobRole}) {
   return restricted(async()=>{
    requireAdmin()
    const name=usernameValue(username)
    if (accounts.has(usernameKey(name))) throw Error('That username is already in use.')
    await saveUser(await withPassword({username:name,role:'staff',active:true,jobRole:await validateJobRole(jobRole),permissions:permissionsFrom(permissions)},password))
   })
  },
  saveAccess({username,permissions,active,jobRole}) {
   return restricted(async()=>{
    requireAdmin()
    if (typeof active!=='boolean') throw Error('Select an account status.')
    const user=staff(username)
    await saveUser({...user,jobRole:jobRole===undefined?user.jobRole:await validateJobRole(jobRole),permissions:permissionsFrom(permissions),active})
   })
  },
  deleteUser({username}) {
   return restricted(async()=>{
    requireAdmin()
    const user=staff(username)
    await saveUser({username:user.username,role:'staff',active:false,deleted:true,permissions:[]})
   })
  },
  resetPassword({username,password}) {
   return restricted(async()=>{
    requireAdmin()
    await saveUser(await withPassword(staff(username),password))
   })
  }
 }
}

module.exports={localAuth}

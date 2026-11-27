import React, {useEffect,useState} from 'react'
import permissionNames from '../permissions.json'
import {Icon} from './workspace.jsx'

const empty={username:'',password:'',active:true,permissions:[]}
const dependency={returns:'Requires Checkout & billing',exportSales:'Requires Sales history & graphs'}
export function Admin({rpc,run,working,notify}) {
 const [users,setUsers]=useState([])
 const [selected,setSelected]=useState(null)
 const [form,setForm]=useState(empty)
 const [replacement,setReplacement]=useState('')
 async function reload(){setUsers(await rpc('listUsers'))}
 useEffect(()=>{reload().catch(error=>notify(error.message,true))},[])
 function edit(user){
  setSelected(user?.username??null)
  setForm(user?{...user,password:''}:empty)
  setReplacement('')
 }
 function toggle(permission,checked){
  setForm(current=>({...current,permissions:checked?[...current.permissions,permission]:current.permissions.filter(value=>value!==permission)}))
 }
 function save(event){
  event.preventDefault()
  run(async()=>{
   if(selected)await rpc('saveAccess',{username:selected,active:form.active,permissions:form.permissions})
   else await rpc('addUser',{username:form.username,password:form.password,permissions:form.permissions})
   const name=selected||form.username.trim()
   const latest=await rpc('listUsers')
   setUsers(latest)
   edit(latest.find(user=>user.username===name))
   notify(selected?'Staff access updated.':'Staff account created.')
  })
 }
 function reset(event){
  event.preventDefault()
  run(async()=>{
   await rpc('resetPassword',{username:selected,password:replacement})
   setReplacement('')
   notify('Staff password reset.')
  })
 }
 const staff=users.filter(user=>user.role==='staff')
 return <>
  <div className="overview-band admin-band"><div><h2>Users & permissions</h2><p>{staff.length} staff {staff.length===1?'account':'accounts'} · {staff.filter(user=>user.active).length} active</p></div><button disabled={working} onClick={()=>edit(null)}><Icon name="plus"/> New user</button></div>
  <div className="columns admin-columns">
   <section className="card">
    <h2>Register accounts</h2>
    {users.map(user=><div className="activity-row" key={user.username}>
     <span className="metric-icon tone-lilac"><Icon name={user.role==='superAdmin'?'settings':'overview'}/></span><span><strong>{user.username}</strong><small>{user.role==='superAdmin'?'Super Admin':user.permissions.length+' permissions'}</small></span>
     <span className={'stock-tag '+(user.active?'good':'out')}>{user.active?'Active':'Disabled'}</span>
     {user.role==='staff'&&<button className="link" disabled={working} aria-label={'Edit access for '+user.username} aria-pressed={selected===user.username} onClick={()=>edit(user)}>Edit access</button>}
    </div>)}
   </section>
   <section className="card">
    <h2>{selected?'Access for '+selected:'Create staff account'}</h2>
    <form className="form" onSubmit={save}>
     {!selected&&<>
      <label>Staff username<input required minLength={3} maxLength={40} autoComplete="off" value={form.username} onChange={event=>setForm({...form,username:event.target.value})}/></label>
      <label>Staff password<input type="password" required minLength={10} maxLength={128} autoComplete="new-password" value={form.password} onChange={event=>setForm({...form,password:event.target.value})}/></label>
     </>}
     {selected&&<label className="permission-check"><input type="checkbox" checked={form.active} onChange={event=>setForm({...form,active:event.target.checked})}/> Account active</label>}
     <fieldset className="permission-grid"><legend>Permissions</legend>
      {Object.entries(permissionNames).map(([permission,label])=><label className="permission-check" key={permission}>
       <input type="checkbox" checked={form.permissions.includes(permission)} onChange={event=>toggle(permission,event.target.checked)}/>
       <span>{label}{dependency[permission]&&<small>{dependency[permission]}</small>}</span>
      </label>)}
     </fieldset>
     <button disabled={working}>{selected?'Save access':'Create user'}</button>
    </form>
    {selected&&<><hr/><h3>Reset staff password</h3><form className="form" onSubmit={reset}>
     <label>Replacement password<input type="password" value={replacement} required minLength={10} maxLength={128} autoComplete="new-password" onChange={event=>setReplacement(event.target.value)}/></label>
     <button className="secondary" disabled={working}>Reset password</button>
    </form></>}
   </section>
  </div>
 </>
}

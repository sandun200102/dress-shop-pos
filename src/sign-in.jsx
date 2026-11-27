import React, {useEffect,useRef,useState} from 'react'
import {Icon} from './workspace.jsx'
import {ThemeButton,TouchKeyboard} from './touch.jsx'

export function RegisterGate({rpc,children,theme,toggleTheme,browserMode}) {
 const [configured,setConfigured]=useState(null)
 const [account,setAccount]=useState(null)
 const [username,setUsername]=useState('')
 const [password,setPassword]=useState('')
 const [confirm,setConfirm]=useState('')
 const [error,setError]=useState('')
 const [notice,setNotice]=useState('')
 const [working,setWorking]=useState(false)
 const [reveal,setReveal]=useState(false)
 const passwordField=useRef(null)

 useEffect(()=>{
  rpc('authStatus').then(result=>{
   setConfigured(result.configured)
   if(result.signedIn)setAccount(result.user)
  }).catch(reason=>setError(reason.message))
 },[rpc])

 async function submit(event) {
  event.preventDefault()
  if(working||configured===null)return
  setError('');setNotice('');setWorking(true)
  try{
   if(!configured){
    if(password!==confirm)throw Error('The passwords do not match.')
    await rpc('createAccount',{username,password})
    setConfigured(true)
    setNotice('Account created. Sign in to open the register.')
   }else setAccount(await rpc('login',{username,password}))
   setPassword('');setConfirm('');setReveal(false)
   requestAnimationFrame(()=>passwordField.current?.focus())
  }catch(reason){setError(reason.message)}
  finally{setWorking(false)}
 }
 async function logout() {
  await rpc('logout')
  setAccount(null);setPassword('');setConfirm('');setError('');setNotice('');setReveal(false)
 }
 if(account)return children({account,logout})

 return <><main className="auth-page"><div className="auth-shell">
  <section className="auth-side">
   <span className="auth-mark"><Icon name="shirt" size={31}/></span>
   <h1>Dress Shop POS</h1>
   <span className="auth-local"><i/> Dress Shop web register</span>
  </section>
  <section className="auth-panel">
   <div className="auth-theme"><ThemeButton theme={theme} toggleTheme={toggleTheme}/></div>
   <h2>{configured===false?'Create Super Admin account':'Sign in'}</h2>
   <p className="muted">{configured===false?'Set the owner username and password for this register.':'Enter your register username and password.'}</p>
   {notice&&<p className="notice auth-message" role="status">{notice}</p>}
   {error&&<p className="notice error auth-message" role="alert">{error}</p>}
   {browserMode&&configured===false&&<p className="notice">Configure the initial Super Admin username and password on the server, then reload this page.</p>}
   {configured!==null&&(!browserMode||configured)&&<form className="form auth-form" onSubmit={submit}>
    <label>Username<input autoFocus autoComplete="username" required maxLength={40} value={username} onChange={event=>setUsername(event.target.value)} disabled={working}/></label>
    <div className="auth-password"><label htmlFor="register-password">Password</label>
     <span className="password-field"><input id="register-password" ref={passwordField} type={reveal?'text':'password'} autoComplete={configured?'current-password':'new-password'} required minLength={configured?undefined:10} maxLength={128} value={password} onChange={event=>setPassword(event.target.value)} disabled={working}/><button type="button" className="link" aria-pressed={reveal} onClick={()=>setReveal(value=>!value)}>{reveal?'Hide':'Show'}</button></span>
    </div>
    {!configured&&<label>Confirm password<input type="password" autoComplete="new-password" required minLength={10} maxLength={128} value={confirm} onChange={event=>setConfirm(event.target.value)} disabled={working}/></label>}
    <button disabled={working}>{working?'Please wait…':configured?'Sign in':'Create account'} <Icon name="arrow" size={16}/></button>
   </form>}
  </section>
 </div></main><TouchKeyboard/></>
}

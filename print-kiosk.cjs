const {existsSync}=require('node:fs')
const {join}=require('node:path')
const {spawn}=require('node:child_process')

function launchConfig(env,input){
 const url=new URL(input||env.POS_KIOSK_URL||('http://localhost:'+(env.PORT||8787)))
 if(url.username||url.password||
    (url.protocol!=='https:'&&!(url.protocol==='http:'&&['localhost','127.0.0.1'].includes(url.hostname)))){
  throw Error('Use your hosted HTTPS POS URL or the local http://localhost address.')
 }
 if(!env.LOCALAPPDATA)throw Error('Could not locate the Windows user profile.')
 const chrome=env.POS_CHROME_PATH||[env.ProgramFiles,env['ProgramFiles(x86)'],env.LOCALAPPDATA]
  .filter(Boolean).map(folder=>join(folder,'Google','Chrome','Application','chrome.exe')).find(existsSync)
 if(!chrome||!existsSync(chrome))throw Error('Google Chrome was not found. Install it or set POS_CHROME_PATH to chrome.exe.')
 return {chrome,args:[
  '--user-data-dir='+join(env.LOCALAPPDATA,'DressShopPOS','KioskChrome'),
  '--no-first-run','--no-default-browser-check','--kiosk-printing','--app='+url.href
 ]}
}
function start(){
 if(process.platform!=='win32')throw Error('This launcher is for a Windows cashier PC.')
 const {chrome,args}=launchConfig(process.env,process.argv[2])
 const child=spawn(chrome,args,{detached:true,stdio:'ignore',windowsHide:true})
 child.once('error',error=>{console.error('Could not start Chrome:',error.message);process.exitCode=1})
 child.once('spawn',()=>child.unref())
}
if(require.main===module){
 try{start()}catch(error){console.error(error.message);process.exitCode=1}
}
module.exports={launchConfig}

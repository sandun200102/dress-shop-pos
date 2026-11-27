const fs=require('node:fs/promises')
const path=require('node:path')
const os=require('node:os')
const {execFile}=require('node:child_process')
const {promisify}=require('node:util')
const exec=promisify(execFile)

const spoolScript=String.raw`
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.ComponentModel;
public static class PosSpool {
 [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)]
 public struct Doc {
  public string name;
  public string output;
  public string datatype;
 }
 [DllImport("winspool.drv", EntryPoint="OpenPrinterW", CharSet=CharSet.Unicode, SetLastError=true)]
 static extern bool OpenPrinter(string name,out IntPtr handle,IntPtr defaults);
 [DllImport("winspool.drv", EntryPoint="StartDocPrinterW", CharSet=CharSet.Unicode, SetLastError=true)]
 static extern int StartDocPrinter(IntPtr handle,int level,ref Doc document);
 [DllImport("winspool.drv", SetLastError=true)] static extern bool WritePrinter(IntPtr handle,byte[] bytes,int count,out int written);
 [DllImport("winspool.drv", SetLastError=true)] static extern bool StartPagePrinter(IntPtr handle);
 [DllImport("winspool.drv", SetLastError=true)] static extern bool EndPagePrinter(IntPtr handle);
 [DllImport("winspool.drv", SetLastError=true)] static extern bool EndDocPrinter(IntPtr handle);
 [DllImport("winspool.drv", SetLastError=true)] static extern bool AbortPrinter(IntPtr handle);
 [DllImport("winspool.drv", SetLastError=true)] static extern bool ClosePrinter(IntPtr handle);
 public static void Send(string printer,byte[] bytes) {
  IntPtr handle;
  if(!OpenPrinter(printer,out handle,IntPtr.Zero)) throw new Win32Exception();
  bool started=false;
  try {
   var doc=new Doc{name="Dress Shop POS receipt",datatype="RAW"};
   if(StartDocPrinter(handle,1,ref doc)==0) throw new Win32Exception();
   started=true;
   if(!StartPagePrinter(handle)) throw new Win32Exception();
   int written;
   if(!WritePrinter(handle,bytes,bytes.Length,out written)) throw new Win32Exception();
   if(written!=bytes.Length) throw new InvalidOperationException("Printer accepted only part of the receipt.");
   if(!EndPagePrinter(handle)) throw new Win32Exception();
   if(!EndDocPrinter(handle)) throw new Win32Exception();
   started=false;
  } finally {
   if(started) AbortPrinter(handle);
   ClosePrinter(handle);
  }
 }
}
'@
[PosSpool]::Send($env:POS_RAW_QUEUE,[IO.File]::ReadAllBytes($env:POS_RAW_JOB))
`

function rawReceipt(text,{heading='',total='',footer='',logo=null}={}){
 const ascii=value=>Buffer.from(value.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^\x20-\x7e\n]/gu,'?'),'ascii')
 const parts=[Buffer.from([0x1b,0x40])]
 if(logo){
  const stride=logo.width/8
  parts.push(Buffer.from([0x1b,0x61,1,0x1d,0x76,0x30,0,stride,0,logo.height,0]),Buffer.from(logo.data,'base64'),Buffer.from([10,10,0x1b,0x61,0]))
 }
 if(heading)parts.push(Buffer.from([0x1b,0x45,1]),ascii(heading+'\n'),Buffer.from([0x1b,0x45,0]))
 parts.push(ascii(text+'\n'))
 if(total)parts.push(Buffer.from([0x1b,0x45,1]),ascii(total+'\n'),Buffer.from([0x1b,0x45,0]))
 if(footer)parts.push(ascii(footer+'\n'))
 parts.push(Buffer.from([0x1b,0x64,10]))
 return Buffer.concat(parts)
}

async function printRaw(queue,bytes){
 if(process.platform!=='win32')throw Error('Direct thermal printing requires a Windows POS host.')
 if(!queue)throw Error('Select the Windows receipt printer in POS Settings before printing.')
 const temporary=await fs.mkdtemp(path.join(os.tmpdir(),'dress-pos-'))
 const file=path.join(temporary,'receipt.bin')
 try{
  await fs.writeFile(file,bytes)
  const powershell=path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe')
  await exec(powershell,['-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(spoolScript,'utf16le').toString('base64')],{
   windowsHide:true,timeout:30000,env:{...process.env,POS_RAW_QUEUE:queue,POS_RAW_JOB:file}
  })
 }catch(error){
  const details=error.stderr?.trim().split(/\r?\n/).slice(0,2).join(' ')
  throw Error('The Windows printer queue did not confirm the direct print job.'+(details?' '+details:' Check the queue before reprinting.'))
 }finally{await fs.rm(temporary,{recursive:true,force:true})}
}

module.exports={rawReceipt,printRaw}

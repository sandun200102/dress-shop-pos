const {execFile}=require('node:child_process')
const {promisify}=require('node:util')
const {mkdtemp,writeFile,rm}=require('node:fs/promises')
const {tmpdir}=require('node:os')
const {join}=require('node:path')

const spoolScript=String.raw`
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
public static class ReceiptSpool {
  [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)]
  public class Document {
    public string Name = "POS Receipt";
    public string Output = null;
    public string DataType = "RAW";
  }
  [DllImport("winspool.drv", CharSet=CharSet.Unicode, SetLastError=true)]
  static extern bool OpenPrinter(string name, out IntPtr printer, IntPtr defaults);
  [DllImport("winspool.drv", CharSet=CharSet.Unicode, SetLastError=true)]
  static extern int StartDocPrinter(IntPtr printer, int level, Document doc);
  [DllImport("winspool.drv", SetLastError=true)] static extern bool StartPagePrinter(IntPtr printer);
  [DllImport("winspool.drv", SetLastError=true)] static extern bool EndPagePrinter(IntPtr printer);
  [DllImport("winspool.drv", SetLastError=true)] static extern bool EndDocPrinter(IntPtr printer);
  [DllImport("winspool.drv", SetLastError=true)] static extern bool AbortPrinter(IntPtr printer);
  [DllImport("winspool.drv", SetLastError=true)] static extern bool ClosePrinter(IntPtr printer);
  [DllImport("winspool.drv", SetLastError=true)]
  static extern bool WritePrinter(IntPtr printer, byte[] bytes, int length, out int written);
  static void Check(bool ok) {
    if (!ok) throw new Win32Exception(Marshal.GetLastWin32Error());
  }
  public static void Send(string name, byte[] bytes) {
    IntPtr printer;
    Check(OpenPrinter(name, out printer, IntPtr.Zero));
    try {
      Check(StartDocPrinter(printer, 1, new Document()) != 0);
      try {
        Check(StartPagePrinter(printer));
        int written;
        Check(WritePrinter(printer, bytes, bytes.Length, out written));
        if (written != bytes.Length) throw new InvalidOperationException("Incomplete receipt data");
        Check(EndPagePrinter(printer));
        Check(EndDocPrinter(printer));
      } catch {
        AbortPrinter(printer);
        throw;
      }
    } finally {
      ClosePrinter(printer);
    }
  }
}
'@
[ReceiptSpool]::Send($env:DRESS_RECEIPT_PRINTER, [IO.File]::ReadAllBytes($env:DRESS_RECEIPT_FILE))
`

function encodeThermalBitmap(bitmap,width,height){
 const chunks=[Buffer.from([27,64,27,51,24])]
 for(let top=0;top<height;top+=24){
  const band=Buffer.alloc(6+width*3)
  band.set([27,42,33,width&255,width>>8])
  for(let dy=0;dy<24&&top+dy<height;dy++){
   for(let x=0;x<width;x++){
    const pixel=((top+dy)*width+x)*4
    if(bitmap[pixel+3]>127&&bitmap[pixel]+bitmap[pixel+1]+bitmap[pixel+2]<540){
     band[5+x*3+(dy>>3)]|=128>>(dy%8)
    }
   }
  }
  band[band.length-1]=10
  chunks.push(band)
 }
 // Advance the completed footer past the tear edge.
 chunks.push(Buffer.from([27,50,27,100,3]))
 return Buffer.concat(chunks)
}

async function sendRawToPrinter(printer,bytes){
 const folder=await mkdtemp(join(tmpdir(),'dress-receipt-'))
 try{
  const dataFile=join(folder,'receipt.bin')
  await writeFile(dataFile,bytes)
  await promisify(execFile)(
   join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe'),
   ['-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(spoolScript,'utf16le').toString('base64')],
   {windowsHide:true,timeout:20000,env:{...process.env,DRESS_RECEIPT_PRINTER:printer,DRESS_RECEIPT_FILE:dataFile}}
  )
 }catch(error){
  const detail=error.killed
   ?'The Windows print queue timed out. Check the printer queue before trying again.'
   :String(error.stderr||error.code||'Unknown spooler error').trim().slice(0,450)
  throw Error('Could not send the receipt to '+printer+'. '+detail)
 }finally{await rm(folder,{recursive:true,force:true})}
}

async function printThermalReceipt(window,printer,width,deadline){
 const contents=window.webContents
 const renderer=contents.debugger
 renderer.attach()
 let size
 try{
  const measure=async()=>{
   const {root}=await renderer.sendCommand('DOM.getDocument')
   const {nodeId}=await renderer.sendCommand('DOM.querySelector',{nodeId:root.nodeId,selector:'main.receipt'})
   const {model}=await renderer.sendCommand('DOM.getBoxModel',{nodeId})
   return model.border
  }
  const border=await deadline(measure(),'Could not measure the receipt layout.')
  size={width:window.getContentSize()[0],height:Math.ceil(Math.max(border[5],border[7]))+2}
 }finally{
  if(renderer.isAttached())renderer.detach()
 }
 if(!size||size.width<=0||size.height<=0||size.height>8000)throw Error('Receipt layout is too large to print.')
 window.setContentSize(size.width,size.height)
 if(window.getContentSize()[1]<size.height)throw Error('Windows could not fit the full receipt for capture.')
 const image=await deadline(contents.capturePage(),'Could not capture the receipt image.')
 const captured=image.getSize()
 if(captured.height*size.width<(size.height-2)*captured.width){
  throw Error('Receipt image was incomplete. Open the preview and try again.')
 }
 if(image.isEmpty())throw Error('Could not render the receipt for printing.')
 const resized=image.resize({width,quality:'best'})
 const {height}=resized.getSize()
 const bitmap=resized.toBitmap()
 if(bitmap.length!==width*height*4||!bitmap.some((value,index)=>index%4===0&&value<180&&bitmap[index+3]>127)){
  throw Error('Receipt image is blank. Close the preview and open it again.')
 }
 await sendRawToPrinter(printer,encodeThermalBitmap(bitmap,width,height))
}

module.exports={printThermalReceipt,encodeThermalBitmap,sendRawToPrinter}

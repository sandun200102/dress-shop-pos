const escape = value => String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const receiptNumber = id => /^\d+$/.test(String(id)) ? String(id).padStart(8,'0') : id
const cash = cents=>(cents/100).toFixed(2)
function receiptLogoSvg({width,height,data}){
 const bitmap=Buffer.from(data,'base64')
 const segments=[]
 for(let y=0;y<height;y++){
  let start=-1
  for(let x=0;x<=width;x++){
   const position=y*width+x
   const black=x<width&&(bitmap[position>>3]&(128>>(position%8)))
   if(black&&start<0)start=x
   if(!black&&start>=0){segments.push('M'+start+' '+y+'h'+(x-start)+'v1h-'+(x-start)+'z');start=-1}
  }
 }
 return '<svg class="receipt-logo" width="'+width+'" height="'+height+'" viewBox="0 0 '+width+' '+height+'" aria-hidden="true"><path d="'+segments.join('')+'"/></svg>'
}
function formatReceipt(receipt,shop,logo=null,{page,width}=require('./print-paper.json')['58 mm'],details={}) {
 const fmtDate=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Colombo',day:'2-digit',month:'2-digit',year:'numeric'})
 const fmtTime=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Colombo',hour:'2-digit',minute:'2-digit',hour12:true})
 const date=new Date(receipt.created)
 const line=(label,value,style='')=>`<div class="line ${style}"><span>${escape(label)}</span><b>${cash(value)}</b></div>`
 const contact=[details.address,details.phone,details.email].filter(Boolean).map(escape).join(' · ')
 const items=receipt.items.map(item=>{
  const variant=item.product<0?'':[item.size,item.color].filter(Boolean).join(' / ')
  const quantity=item.price==null?String(item.qty):item.qty+' × '+cash(item.price)
  return `<div class="item"><strong>${escape(item.name)}</strong>
   <div class="line item-detail"><span>${escape([variant,quantity].filter(Boolean).join(' · '))}</span><b>${cash(item.line_total)}</b></div></div>`
 }).join('')
 const subtotal=receipt.items.reduce((sum,item)=>sum+Number(item.line_total),0)
 const refund=receipt.total<0
 const method=receipt.method==='Split'?'Cash + Card':receipt.method
 const cashTendered=Math.abs(receipt.cash_received??0)
 const cashPaid=Math.abs(receipt.cash_total??receipt.total-(receipt.card_total??0))
 const tender=[
  ...(receipt.method==='Card'?[]:[line(refund?'Cash refund':'Cash payment',cashPaid),...(!refund?[line('Cash tendered',cashTendered)]:[])]),
  ...(receipt.method==='Cash'?[]:[line(refund?'Card refund':'Card payment',Math.abs(receipt.card_total??receipt.total))]),
  ...(!refund&&receipt.method!=='Card'?[line('Change',receipt.change??0,'change')]:[])
 ].join('')
 const developer=details.developerName||details.developerPhone
 const shopName=String(shop||'Dress Shop').trim().replace(/\s+/g,' ')
 const shopFont=Math.min(11,Math.floor((parseFloat(width)-3)*2.83/Math.max(1,Array.from(shopName.toUpperCase()).length)))

 return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Receipt #${escape(receiptNumber(receipt.id))}</title><style>
 @page{size:${page};margin:0}
 *{box-sizing:border-box}
 html,body{margin:0;padding:0;background:#fff;color:#000;scrollbar-width:none}
 html::-webkit-scrollbar,body::-webkit-scrollbar{display:none}
 @media print{html,body{height:auto!important;overflow:visible!important}body{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
 body{font:7.5pt/1.12 Arial,"Nirmala UI","Iskoola Pota",sans-serif;overflow-wrap:anywhere}
 .receipt{width:${width};max-width:100%;margin:auto;padding:1.5mm 1.5mm 2mm}
 header,footer,.center{text-align:center}
 h1,h2,p{margin:0}
 .receipt-logo{display:block;width:auto;height:auto;max-width:76%;max-height:10mm;margin:0 auto .5mm}
 .shop{font-size:${shopFont}pt;font-weight:900;white-space:nowrap;overflow-wrap:normal;margin-bottom:.5mm;text-transform:uppercase}
 .contact,.date,.item-detail,.company{font-size:6.75pt}
 .kind{font-size:7pt;font-weight:700;margin-top:.6mm}
 .reference{border-block:1px dashed #000;text-align:center;margin:.6mm 0;padding:.45mm 0}
 .reference h1{font-size:15pt;line-height:1.12;font-weight:900;letter-spacing:.35pt;font-variant-numeric:tabular-nums}
 .type{font-size:8.5pt;font-weight:800;margin:.5mm 0}
 .rule{border-top:1px dashed #000;margin:.7mm 0}
 .line{display:flex;justify-content:space-between;align-items:baseline;gap:1.2mm;margin:.2mm 0}
 .line span{min-width:0}
 .line b{flex:none;white-space:nowrap;text-align:right;font-variant-numeric:tabular-nums}
 .column-head{font-size:7pt;font-weight:700}
 .item{padding:.35mm 0;break-inside:avoid}
 .item>strong{display:block}
 .item-detail b{font-size:7.5pt}
 .summary,.tender,.total,footer{break-inside:avoid}
 .total{border-block:1px solid #000;padding:.6mm 0;margin:.8mm 0;font-size:9pt;font-weight:900}
 .method,.change{font-weight:700}
 .warning{margin:1mm 0;padding:.7mm;border:1px solid #000;text-align:center;font-size:7pt}
 .thanks{font-size:8.5pt;font-weight:900}
 .company{margin-top:.7mm;font-size:7.5pt}.company strong{font-weight:900}
 </style></head><body><main class="receipt">
 <header>${logo?receiptLogoSvg(logo):''}<h2 class="shop">${escape(shopName)}</h2>${contact?`<p class="contact">${contact}</p>`:''}</header>
 <div class="center kind">RECEIPT</div>
 <div class="reference"><h1>${escape(receiptNumber(receipt.id))}</h1></div>
 <p class="center date">${fmtDate.format(date)} · ${fmtTime.format(date).toUpperCase()}</p>
 ${receipt.original?`<div class="center type">RETURN / EXCHANGE</div><p class="center">Original receipt #${escape(receiptNumber(receipt.original))}</p>`:''}
 ${receipt.offline?`<div class="warning">OFFLINE LOCAL RECEIPT<br>Reference ${escape(receipt.token)}</div>`:''}
 <div class="rule"></div>
 <div class="items"><div class="line column-head"><span>ITEM / QTY</span><b>AMOUNT</b></div>${items}</div>
 <div class="rule"></div>
 <div class="summary">${line('Subtotal',subtotal)}${line('Discount',receipt.discount??0)}${receipt.service_charge!=null?line('Service charge',receipt.service_charge):''}</div>
 ${line(refund?'REFUND Rs.':'TOTAL Rs.',receipt.total,'total')}
 <div class="tender"><p class="method">Payment: ${escape(method)}</p>${tender}</div>
 <div class="rule"></div>
 <footer><div class="thanks">Thank You!</div><p>Come Again</p>${developer?`<p class="company">POS Designed by<br><strong>${escape(details.developerName??'')}</strong></p>${details.developerPhone?`<p>${escape(details.developerPhone)}</p>`:''}`:''}</footer>
 </main></body></html>`
}

module.exports={formatReceipt,cash,receiptNumber}

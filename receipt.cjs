const escape = value => String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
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
 const columns=30
 const divider='-'.repeat(columns)
 const tidy=value=>String(value??'').replace(/[\u0000-\u001f\u007f\s]+/g,' ').trim()
 function wrap(value){
  const characters=Array.from(tidy(value))
  const lines=[]
  while(characters.length>columns){
   const space=characters.slice(0,columns+1).lastIndexOf(' ')
   const end=space>0?space:columns
   lines.push(characters.splice(0,end).join(''))
   if(characters[0]===' ')characters.shift()
  }
  if(characters.length)lines.push(characters.join(''))
  return lines
 }
 const center=line=>' '.repeat(Math.max(0,Math.floor((columns-Array.from(line).length)/2)))+line
 const pair=(label,amount)=>label+' '.repeat(Math.max(1,columns-Array.from(label).length-amount.length))+amount
 const amountRow=(label,value)=>pair(label,cash(value))
 const date=new Intl.DateTimeFormat('en-GB',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(receipt.created)).replace(',','')
 const shopLines=wrap(shop).map(center)
 const contact=[details.address,details.phone,details.email].flatMap(wrap).map(center)
 const heading=[...contact,center(date)]
 const receiptNumber='RECEIPT #'+receipt.id
 const boxEdge='+'+'-'.repeat(columns-2)+'+'
 const boxLabel=receiptNumber
 const boxLeft=Math.max(0,Math.floor((columns-2-boxLabel.length)/2))
 const reference=[
  center(receipt.original?'RETURN / EXCHANGE':'SALES RECEIPT'),
  ...(receipt.offline?[center('OFFLINE LOCAL RECEIPT'),...wrap('Reference: '+receipt.token)]:[]),
  boxEdge,
  '|'+(' '.repeat(boxLeft)+boxLabel).padEnd(columns-2)+'|',
  boxEdge
 ]
 const method=receipt.method==='Split'?'Cash + Card':receipt.method
 const lines=[pair('Payment method',method)]
 if(receipt.original)lines.push(...wrap('Original receipt #'+receipt.original))
 lines.push(divider,pair('ITEM / QTY','AMOUNT (RS.)'),divider)
 for(const item of receipt.items){
  const variant=item.product<0?'': [item.size,item.color].map(tidy).filter(Boolean).join(' / ')
  lines.push(...wrap(item.name))
  if(variant)lines.push(...wrap('  '+variant))
  lines.push(amountRow('Qty '+item.qty,item.line_total))
 }
 lines.push(divider)
 if(receipt.discount)lines.push(amountRow('Discount',receipt.discount))
 const total=amountRow(receipt.total<0?'REFUND (RS.)':'TOTAL (RS.)',receipt.total)
 const tender=[]
 if(receipt.method!=='Card')tender.push(amountRow(receipt.total<0?'Cash refund':'Cash received',Math.abs(receipt.cash_received)))
 if(receipt.method!=='Cash')tender.push(amountRow(receipt.total<0?'Card refund':'Card payment',Math.abs(receipt.card_total)))
 if(receipt.total>=0&&receipt.method!=='Card')tender.push(amountRow('Change',receipt.change))
 // A printed tear guide keeps the trailing feed from being trimmed as blank space.
 tender.push(divider,center('Thank You!'))
 const developer=[details.developerName,details.developerPhone].flatMap(wrap)
 if(developer.length)tender.push(divider,center('POS developed by'),...developer.map(center))
 const logoMarkup=logo?receiptLogoSvg(logo):''
 const block=rows=>escape(rows.join('\n'))
 return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Receipt #${receipt.id}</title><style>
 @page {size:${page};margin:0}
 * {box-sizing:border-box}
 html,body {margin:0;padding:0;color:#000;background:#fff}
 .receipt {width:100%;max-width:${width};margin:0 auto;padding:2mm 1mm 3mm}
 pre {margin:0;white-space:pre-wrap;overflow-wrap:anywhere;font:7pt/1.35 "Courier New",monospace}
 .heading {font-weight:900}
 .receipt-logo {display:block;width:auto;height:auto;max-width:39mm;max-height:16mm;margin:0 auto 1mm}
 </style></head><body><main class="receipt">${logoMarkup}<pre><strong class="heading">${block(shopLines)}</strong>
${block(heading)}

${block(reference)}

${block(lines)}
<strong>${escape(total)}</strong>
${block(tender)}</pre></main></body></html>`
}

module.exports={formatReceipt,cash}

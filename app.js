'use strict';
// Acquire before reading state, including migrations. A second editor must reopen.
function startApplication(){
'use strict';
const $=id=>document.getElementById(id);
const STORE='card-editor-v2';
const LEGACY_STORE='manuscript-cards-v1';
const M=CardModel;
let section='all',cardFilter='all',syncEngine=null,localRaw=null;
const COLORS={White:'#ffffff',Cream:'#f8edce',Sage:'#e1eedb',Blue:'#dfeaf5',Pink:'#f5e0e7',Lavender:'#eae3f6',Peach:'#f9e5d3',Gray:'#e5e9e7'};
const uid=()=>globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
const validId=id=>typeof id==='string'&&id.trim().length>0;
function freshId(used){let id;do{id=uid()}while(used.has(id));used.add(id);return id}
function newEntityId(){return freshId(new Set(state.folders.flatMap(f=>[f.id,...f.cards.map(c=>c.id)])))}
const blank=()=>({version:2,active:null,folders:[{id:'default-reminders',name:'My Reminders',section:'reminders',cards:[]}]});
let state=blank(),editingId=null,renaming=false,drag=null,storageOK=true,lastSaveOK=true,restoreInProgress=false;
function normalize(raw){
 if(!raw||![1,2].includes(raw.version)||!Array.isArray(raw.folders))throw new Error('Unsupported backup format.');
 const reserved=new Set(raw.folders.flatMap(f=>f&&Array.isArray(f.cards)?[f.id,...f.cards.map(c=>c?.id)]:[]).filter(validId));
 const assigned=new Set();const id=x=>{const v=validId(x)&&!assigned.has(x)?x:freshId(reserved);assigned.add(v);return v};
 const str=x=>typeof x==='string'?x:'';
 const folders=raw.folders.map(f=>{if(!f||!Array.isArray(f.cards))throw new Error('Invalid folder.');return {id:id(f.id),name:str(f.name).trim()||'Untitled folder',section:f.section==='reminders'?'reminders':'projects',cards:f.cards.map(c=>{if(!c||typeof c!=='object')throw new Error('Invalid card.');return M.card({...c,id:id(c.id),color:Object.hasOwn(COLORS,c.color)?c.color:'White'})})}});
 if(!folders.some(f=>f.section==='reminders'))folders.push({id:reserved.has('default-reminders')?freshId(reserved):'default-reminders',name:'My Reminders',section:'reminders',cards:[]});
 return {version:2,active:folders.some(f=>f.id===raw.active)?raw.active:null,folders};
}
function warning(message){$('storageWarning').hidden=false;$('storageWarning').textContent=message}
try{localRaw=localStorage.getItem(STORE);const raw=localRaw||localStorage.getItem(LEGACY_STORE);if(raw)state=normalize(JSON.parse(raw));section=state.folders.find(f=>f.id===state.active)?.section||'all';if(!localRaw){localStorage.setItem(STORE,JSON.stringify(state));localRaw=localStorage.getItem(STORE)}}catch(e){storageOK=false;lastSaveOK=false;warning('Stored data could not be loaded. Do not overwrite it. Restore a backup to continue.')}
function save(){
 if(!storageOK){lastSaveOK=false;$('saveStatus').textContent='Not saved';return;}
 try{if(localStorage.getItem(STORE)!==localRaw)throw new Error('Another window changed the saved data. Back up your draft and reopen.');
 const changed=!localRaw||!syncEngine||!same(CardSync.snapshot(JSON.parse(localRaw)),CardSync.snapshot(state));
 localStorage.setItem(STORE,JSON.stringify(state));localRaw=localStorage.getItem(STORE);lastSaveOK=true;$('storageWarning').hidden=true;
 if(changed&&syncEngine){$('saveStatus').textContent='Saved locally / Pending sync';syncEngine.schedule()}
 queueMicrotask(()=>void refreshSyncIndicator())}
 catch(e){lastSaveOK=false;$('saveStatus').textContent='Not saved';warning('This device could not save your changes. Download a Backup now to protect your writing.')}
}
const folder=()=>state.folders.find(f=>f.id===state.active);
const current=()=>folder()?.cards.find(c=>c.id===editingId);
const countWords=t=>t.trim()?t.trim().split(/\s+/u).length:0;
const plur=(n,s)=>n+' '+s+(n===1?'':'s');
function el(tag,cl,txt){const e=document.createElement(tag);if(cl)e.className=cl;if(txt!==undefined)e.textContent=txt;return e}
function leaveEditor(){
 if(!$('editorDialog').open)return true;
 if(!lastSaveOK){alert('Your changes are not saved. Make a Backup before leaving.');return false}
 $('editorDialog').close();editingId=null;return true;
}
function setFolder(id){if(!leaveEditor())return false;state.active=id;section=folder()?.section||section;cardFilter='all';save();render();return true}
function setSection(value,filter='all'){if(!leaveEditor())return;section=value;cardFilter=filter;state.active=null;save();render()}
$('allCards').onclick=()=>setSection('all');
$('openCards').onclick=()=>setSection('all','open');
$('completedCards').onclick=()=>setSection('all','completed');
function splitTitleRating(title){
 const label=title||'';
 const before=label.match(/^([★☆]{5})(?:\s+|$)/u);
 if(before)return {name:label.slice(before[0].length),rating:before[1]};
 const after=label.match(/\s+([★☆]{5})$/u);
 return after?{name:label.slice(0,after.index).trimEnd(),rating:after[1]}:{name:label,rating:''};
}
const ratingValue=rating=>[...rating].filter(ch=>ch==='★').length;
const ratingStars=n=>n>0?'★'.repeat(n)+'☆'.repeat(5-n):'';
const joinTitleRating=(name,rating)=>rating?rating+(name?' '+name:''):name;
function displayTitle(c){return M.title(c)}
function renderCounts(){
 const all=state.folders.flatMap(f=>f.cards),closed=all.filter(M.done).length;
 $('allCount').textContent=String(all.length);$('openCount').textContent=String(all.length-closed);$('completedCount').textContent=String(closed);
}
function render(){
 const f=folder();const list=$('folderList');list.replaceChildren();
 for(const group of ['projects','reminders']){
  const root=el('button','section-row'+(!f&&section===group?' active':''));root.type='button';root.append(el('span','nav-icon','▱'),el('span','section-name',group==='projects'?'Projects':'Reminders'));root.setAttribute('aria-current',String(!f&&section===group));root.onclick=()=>setSection(group);list.append(root);
  for(const item of state.folders.filter(x=>x.section===group)){
   const b=el('button','folder-row'+(item.id===state.active?' active':''));b.type='button';b.dataset.id=item.id;b.setAttribute('aria-current',item.id===state.active?'true':'false');b.append(el('span','folder-icon'),el('span','folder-name',item.name),el('span','folder-count count',String(item.cards.length)));b.onclick=()=>setFolder(item.id);list.append(b);
  }
 }
 renderCounts();
 for(const [id,key] of [['allCards','all'],['openCards','open'],['completedCards','completed']])$(id).setAttribute('aria-current',String(!f&&section==='all'&&cardFilter===key));
 refreshReminderCount();$('editorBrand').textContent=M.editorTitle(section,f);document.title=$('editorBrand').textContent;
 $('emptyState').hidden=true;$('boardContent').hidden=false;
 const rows=f?f.cards.map(c=>({folder:f,card:c})):state.folders.filter(x=>section==='all'||section===x.section).flatMap(x=>x.cards.map(c=>({folder:x,card:c}))).filter(x=>cardFilter==='all'||(cardFilter==='completed'?M.done(x.card):!M.done(x.card)));
 $('folderTitle').textContent=f?f.name:section==='projects'?'Projects':section==='reminders'?'Reminders':cardFilter==='open'?'Open Cards':cardFilter==='completed'?'Completed Cards':'All Cards';
 for(const id of ['renameFolder','deleteFolder','readAll','exportOpen','importCard','addCard','emptyAdd'])$(id).hidden=!f;
 const done=rows.filter(x=>M.done(x.card)).length,words=rows.reduce((s,x)=>s+countWords(x.card.text),0);
 $('folderStats').textContent=plur(rows.length,'card')+' · '+done+' completed · '+plur(words,'word');
 $('boardHint').hidden=!f||!rows.length;$('emptyCards').hidden=!!rows.length;$('readAll').disabled=$('exportOpen').disabled=!rows.length;
 $('emptyCards').querySelectorAll('p').forEach(p=>p.textContent=f?'Create a card in this folder.':cardFilter==='all'?'Choose or create a folder to add cards.':'No cards match this view.');
 const grid=$('cardGrid');grid.replaceChildren();
 for(const {folder:owner,card:c} of rows){
  const item=el('article','card');item.style.setProperty('--card-bg',COLORS[c.color]);item.dataset.id=c.id;item.tabIndex=0;item.setAttribute('aria-label',c.title||'Untitled card');
  const head=el('div','card-head'),heading=el('div','card-heading'),parts={name:c.title,rating:ratingStars(c.rating)};
  if(parts.rating){const score=ratingValue(parts.rating),rating=el('span','card-rating',parts.rating);rating.title='Rating: '+score+' / 5';rating.setAttribute('aria-hidden','true');heading.append(rating);item.setAttribute('aria-label',(parts.name||'Untitled card')+', rating '+score+' out of 5')}
  const name=el('h3','',parts.name||'Untitled card');name.title=parts.name;heading.append(name);
  if(!f)heading.append(el('span','card-owner',owner.name));head.append(heading);
  if(f){const handle=el('button','drag-handle','⠿');handle.type='button';handle.setAttribute('aria-label','Drag to reorder card');handle.title='Drag to reorder';handle.tabIndex=-1;handle.onpointerdown=e=>startDrag(e,c.id);handle.onclick=e=>e.stopPropagation();head.append(handle)}item.append(head);
  const desc=el('p','card-description',c.description||c.text||'No text yet');item.append(desc);
  const bottom=el('div','card-bottom'),label=el('label','completed'),check=el('input');check.type='checkbox';check.checked=M.done(c);check.setAttribute('aria-label','Completed');label.append(check,document.createTextNode('Done'));label.onclick=e=>e.stopPropagation();check.onchange=()=>{M.complete(c,check.checked);save();render()};bottom.append(label,el('span','',plur(countWords(c.text),'word')));const due=M.next(c);if(due){const badge=el('span','reminder-badge'+(Date.parse(due)<=Date.now()?' reminder-due':''),Date.parse(due)<=Date.now()?'Due':'Reminder');badge.dataset.due=due;badge.title=new Date(due).toLocaleString();bottom.append(badge)}item.append(bottom);
  const open=()=>{if(f||setFolder(owner.id))openCard(c.id)};item.onclick=open;item.onkeydown=e=>{if(e.target===item&&(e.key==='Enter'||e.key===' ')){e.preventDefault();open()}};grid.append(item);
 }
}
function openFolderDialog(rename=false){
 if(!leaveEditor())return;renaming=rename;$('folderDialogTitle').textContent=rename?'Rename folder':'New folder';$('folderName').value=rename?folder().name:'';$('folderDialog').showModal();$('folderName').focus();
}
$('newFolder').onclick=$('emptyCreate').onclick=()=>openFolderDialog();
$('renameFolder').onclick=()=>openFolderDialog(true);
$('folderForm').onsubmit=e=>{e.preventDefault();const name=$('folderName').value.trim();if(!name)return;if(renaming&&folder())folder().name=name;else{const f={id:newEntityId(),name,section:section==='reminders'?'reminders':'projects',cards:[]};state.folders.push(f);state.active=f.id;section=f.section;cardFilter='all'}save();$('folderDialog').close();render()};
$('deleteFolder').onclick=()=>{const f=folder();if(!f)return;if(f.section==='reminders'&&state.folders.filter(x=>x.section==='reminders').length===1){alert('Keep at least one Reminders folder.');return}if(!confirm('Delete "'+f.name+'" and all its cards? This cannot be undone.'))return;state.folders=state.folders.filter(x=>x!==f);state.active=null;save();render()};
function newCard(){const f=folder();if(!f)return;const c=M.card({id:newEntityId(),title:'',description:'',text:'',color:'White'});f.cards.push(c);save();render();openCard(c.id,true)}
$('addCard').onclick=$('emptyAdd').onclick=newCard;
function renderPalette(c){$('palette').replaceChildren();for(const [k,v] of Object.entries(COLORS)){const b=el('button');b.type='button';b.title=k;b.setAttribute('aria-label',k);b.setAttribute('aria-pressed',String(k===c.color));b.style.setProperty('--swatch',v);b.onclick=()=>{M.patch(c,{color:k});save();renderPalette(c);editorInfo()};$('palette').append(b)}}
function editorInfo(){
 const c=current(),f=folder();if(!c||!f)return;renderCounts();
 const format=v=>v?new Date(v).toLocaleString():'Not closed';
 $('cardId').textContent=c.id;$('createdDate').textContent=format(c.created);$('modifiedDate').textContent=format(c.modified);$('closedDate').textContent=format(c.closed);
 $('editorWords').textContent=plur(countWords(c.text),'word');const i=f.cards.indexOf(c);$('moveEarlier').disabled=i===0;$('moveLater').disabled=i===f.cards.length-1;
}
function openCard(id,focusTitle=false){editingId=id;const c=current();if(!c){editingId=null;return}
 $('editingFolder').textContent=folder().name;$('cardTitle').value=c.title;renderRating(c);$('cardDescription').value=c.description;$('cardText').value=c.text;
 if($('mainTextDetails')){$('mainTextDetails').open=focusTitle;$('mainTextHint').textContent=focusTitle?'Hide text':'Show text'}
 $('cardDone').checked=M.done(c);renderPalette(c);editorInfo();renderReminder(c);
 $('editorDialog').show();if(focusTitle)$('cardTitle').focus();else $('editorHeading').setAttribute('tabindex','-1'),$('editorHeading').focus();
}
function renderRating(c){
 const group=$('cardRating');if(!group)return;
 const score=c.rating;
 for(const b of group.querySelectorAll('button[data-rating]')){
  const n=Number(b.dataset.rating);
  b.setAttribute('aria-pressed',String(n===score));
  b.classList.toggle('rating-filled',n>0&&n<=score);
  if(n>0)b.textContent=n<=score?'★':'☆';
 }
}
function setRating(n){
 const c=current();if(!c||!Number.isInteger(n)||n<0||n>5)return;
 M.patch(c,{title:$('cardTitle').value,rating:n});
 save();renderRating(c);editorInfo();
}
if($('cardRating'))for(const b of $('cardRating').querySelectorAll('button[data-rating]'))b.onclick=()=>setRating(Number(b.dataset.rating));
$('cardTitle').addEventListener('input',()=>{
 const c=current();if(!c)return;
 const parts=M.ratingParts($('cardTitle').value);
 M.patch(c,{title:parts.title,rating:parts.rating||c.rating});
 if(parts.rating)$('cardTitle').value=parts.title;renderRating(c);
 save();editorInfo();
});
for(const [id,key] of [['cardDescription','description'],['cardText','text']])$(id).addEventListener('input',()=>{const c=current();if(c){M.patch(c,{[key]:$(id).value});save();editorInfo()}});
if($('mainTextDetails'))$('mainTextDetails').ontoggle=()=>{$('mainTextHint').textContent=$('mainTextDetails').open?'Hide text':'Show text'};
$('cardDone').onchange=()=>{const c=current();if(c){M.complete(c,$('cardDone').checked);save();renderReminder(c);editorInfo();checkReminders()}};
function moveCard(offset){const c=current(),f=folder();if(!c||!f)return;const i=f.cards.indexOf(c),to=i+offset;if(to<0||to>=f.cards.length)return;f.cards.splice(i,1);f.cards.splice(to,0,c);save();editorInfo()}
$('moveEarlier').onclick=()=>moveCard(-1);$('moveLater').onclick=()=>moveCard(1);
$('deleteCard').onclick=()=>{const c=current();if(!c||!confirm('Delete this card? This cannot be undone.'))return;folder().cards=folder().cards.filter(x=>x!==c);save();$('editorDialog').close()};
$('editorDialog').addEventListener('close',()=>{if(!$('editorDialog').open){editingId=null;render()}});
$('editorDialog').addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();leaveEditor();render()}});
for(const b of document.querySelectorAll('.close-dialog'))b.onclick=()=>{const d=b.closest('dialog');if(d.id==='editorDialog')leaveEditor();else d.close()};
function startDrag(e,id){if(e.button!==0||drag)return;e.stopPropagation();e.preventDefault();const element=e.currentTarget;drag={id,element,pointerId:e.pointerId,x:e.clientX,y:e.clientY,moved:false,original:folder().cards.map(c=>c.id)};element.setPointerCapture(e.pointerId);element.addEventListener('pointermove',dragMove);element.addEventListener('pointerup',dragEnd);element.addEventListener('pointercancel',dragCancel)}
function reorderAt(x,y){const f=folder();if(!f)return;const hit=document.elementFromPoint(x,y)?.closest('.card');if(!hit||hit.dataset.id===drag.id)return;const from=f.cards.findIndex(c=>c.id===drag.id),to=f.cards.findIndex(c=>c.id===hit.dataset.id);if(from<0||to<0)return;const items=$('cardGrid');const moving=drag.element.closest('.card'),rect=hit.getBoundingClientRect(),sameRow=Math.abs(moving.getBoundingClientRect().top-rect.top)<rect.height/2;if(sameRow){if(from<to&&x<rect.left+rect.width*.4)return;if(from>to&&x>rect.left+rect.width*.6)return}else{if(from<to&&y<rect.top+rect.height*.35)return;if(from>to&&y>rect.top+rect.height*.65)return}
 const [c]=f.cards.splice(from,1);f.cards.splice(to,0,c);
 // Move the node instead of recreating it, preserving pointer capture.
 if(from<to)hit.after(moving);else hit.before(moving);try{drag.element.setPointerCapture(drag.pointerId)}catch{}
}
function dragMove(e){if(!drag||e.pointerId!==drag.pointerId)return;if(!drag.moved&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<7)return;drag.moved=true;drag.element.closest('.card').classList.add('is-dragging');if(e.clientY>innerHeight-65)window.scrollBy(0,15);else if(e.clientY<65)window.scrollBy(0,-15);reorderAt(e.clientX,e.clientY)}
function cleanupDrag(){if(!drag)return;const d=drag;d.element.removeEventListener('pointermove',dragMove);d.element.removeEventListener('pointerup',dragEnd);d.element.removeEventListener('pointercancel',dragCancel);try{d.element.releasePointerCapture(d.pointerId)}catch{}drag=null;return d}
function dragEnd(){const d=cleanupDrag();if(d?.moved){save();render()}}
function dragCancel(){const d=cleanupDrag();if(!d)return;const f=folder();if(f){const map=new Map(f.cards.map(c=>[c.id,c]));f.cards=d.original.map(id=>map.get(id)).filter(Boolean)}render()}
function joinedText(f,titles,separators=false){return f.cards.map(c=>titles?[displayTitle(c),c.text].filter(s=>s.length).join('\n'):c.text).join(separators?'\n\n────────────────────\n\n':'\n\n')}
function renderReader(){$('readerContent').textContent=joinedText(folder(),$('readerTitles').checked)||'No text yet.'}
$('readAll').onclick=()=>{renderReader();$('readerDialog').showModal()};$('readerTitles').onchange=renderReader;
$('exportOpen').onclick=()=>{$('exportDialog').showModal()};
function safeName(name){return name.replace(/[<>:"/\\|?*\u0000-\u001f]/g,'_').replace(/[. ]+$/,'').slice(0,100)||'manuscript'}
function download(bytes,type,name){const b=new Blob([bytes],{type}),a=el('a');a.href=URL.createObjectURL(b);a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),30000)}
// Minimal standards-based, uncompressed ZIP package for genuine Word DOCX files.
const enc=new TextEncoder();
const crcTable=Array.from({length:256},(_,n)=>{for(let k=0;k<8;k++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0});
function crc32(bytes){let c=0xffffffff;for(const b of bytes)c=(c>>>8)^crcTable[(c^b)&255];return(c^0xffffffff)>>>0}
function zip(entries){let files=[],central=[],offset=0,centralSize=0;for(const [path,content] of entries){const name=enc.encode(path),data=enc.encode(content),crc=crc32(data);const h=new Uint8Array(30+name.length),v=new DataView(h.buffer);v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint16(6,0x800,true);v.setUint16(12,33,true);v.setUint32(14,crc,true);v.setUint32(18,data.length,true);v.setUint32(22,data.length,true);v.setUint16(26,name.length,true);h.set(name,30);
 const d=new Uint8Array(46+name.length),w=new DataView(d.buffer);w.setUint32(0,0x02014b50,true);w.setUint16(4,20,true);w.setUint16(6,20,true);w.setUint16(8,0x800,true);w.setUint16(14,33,true);w.setUint32(16,crc,true);w.setUint32(20,data.length,true);w.setUint32(24,data.length,true);w.setUint16(28,name.length,true);w.setUint32(42,offset,true);d.set(name,46);files.push(h,data);central.push(d);offset+=h.length+data.length;centralSize+=d.length}
 const end=new Uint8Array(22),v=new DataView(end.buffer);v.setUint32(0,0x06054b50,true);v.setUint16(8,entries.length,true);v.setUint16(10,entries.length,true);v.setUint32(12,centralSize,true);v.setUint32(16,offset,true);const all=new Uint8Array(offset+centralSize+22);let at=0;for(const a of [...files,...central,end]){all.set(a,at);at+=a.length}return all}
const xml=t=>t.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g,'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
function wordParagraph(line,center=false){
 return '<w:p><w:pPr><w:spacing w:after="0"/>'+(center?'<w:jc w:val="center"/>':'')+'</w:pPr><w:r><w:t xml:space="preserve">'+xml(line)+'</w:t></w:r></w:p>';
}
function wordText(text,center=false){return text.replace(/\r\n?/g,'\n').split('\n').map(line=>wordParagraph(line,center)).join('')}
function wordDivider(){return '<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="888888"/></w:pBdr><w:spacing w:before="120" w:after="120"/></w:pPr></w:p>'}
function docx(f,titles,separators){
 const paragraphs=f.cards.map(c=>{
  const parts=[];
  if(titles&&c.title.length)parts.push(wordText(displayTitle(c),true));
  if(c.text.length||!parts.length)parts.push(wordText(c.text));
  return parts.join('');
 }).join(separators?wordDivider():wordParagraph(''));
 return zip([
 ['[Content_Types].xml','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'],
 ['_rels/.rels','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'],
 ['word/document.xml','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'+paragraphs+'<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr></w:body></w:document>']
 ]);
}
$('exportTxt').onclick=()=>{const f=folder();download('\uFEFF'+joinedText(f,$('exportTitles').checked,$('exportSeparator')?.checked===true),'text/plain;charset=utf-8',safeName(f.name)+'.txt');$('exportDialog').close()};
$('exportDocx').onclick=()=>{const f=folder();download(docx(f,$('exportTitles').checked,$('exportSeparator')?.checked===true),'application/vnd.openxmlformats-officedocument.wordprocessingml.document',safeName(f.name)+'.docx');$('exportDialog').close()};

/* ID-aware, local-only imports. Update keeps local layout and progress; Copy creates new identities. */
function readImportId(id){
 if(id===undefined||id===null||id==='')return null;
 if(!validId(id))throw new Error('Invalid ID.');
 return id;
}
function parseImportedCard(raw){
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||!['title','description','text'].some(k=>typeof raw[k]==='string'))throw new Error('Invalid card.');
 const c={id:readImportId(raw.id)};
 for(const k of ['title','description','text']){
  if(raw[k]!==undefined&&typeof raw[k]!=='string')throw new Error('Invalid card '+k+'.');
  if(typeof raw[k]==='string')c[k]=raw[k];
 }
 if(Object.hasOwn(COLORS,raw.color))c.color=raw.color;
 for(const k of ['rating','created','modified','closed','reminder','done'])if(raw[k]!==undefined)c[k]=raw[k];
 return c;
}
function newImportedCard(raw,id){
 return M.card({...raw,id});
}
function updateCardContent(old,raw){
 // Missing fields are not edits. Local completion and presentation belong to the existing card.
 const c={...old};const p=raw.title===undefined?null:M.ratingParts(raw.title);M.patch(c,{title:p?.title??old.title,description:raw.description??old.description,text:raw.text??old.text,rating:raw.rating!==undefined?M.rating(raw.rating):p?.rating||old.rating});return c;
}
function importVersion(raw,kind){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new Error('Invalid '+kind+' file.');
 if(raw.version!==undefined&&![1,2].includes(raw.version))throw new Error('Unsupported import format.');
}
function parseImportedFolder(raw){
 importVersion(raw,'folder');
 let f=raw.folder||raw;
 if(Array.isArray(raw.folders)){if(raw.folders.length!==1)throw new Error('This file must contain exactly one folder.');f=raw.folders[0]}
 if(!f||typeof f.name!=='string'||!f.name.trim()||!Array.isArray(f.cards))throw new Error('Invalid folder.');
 const parsed={id:readImportId(f.id),name:f.name.trim(),section:f.section==='reminders'?'reminders':null,cards:f.cards.map(parseImportedCard)};
 const ids=[parsed.id,...parsed.cards.map(c=>c.id)].filter(Boolean);
 if(new Set(ids).size!==ids.length)throw new Error('Duplicate IDs in this file. No data was changed.');
 return parsed;
}
function parseSingleCard(raw){
 importVersion(raw,'card');
 let c=raw.card||raw;
 if(Array.isArray(raw.folders)){if(raw.folders.length!==1||!Array.isArray(raw.folders[0]?.cards)||raw.folders[0].cards.length!==1)throw new Error('This file must contain exactly one card.');c=raw.folders[0].cards[0]}
 return parseImportedCard(c);
}
function entityIndex(s=state){
 const index=new Map();
 for(const f of s.folders){index.set(f.id,{kind:'folder',folder:f});for(const c of f.cards)index.set(c.id,{kind:'card',folder:f,card:c})}
 return index;
}
function availableImportName(name){
 let candidate=name,n=2;
 while(state.folders.some(f=>f.name===candidate))candidate=name+' ('+(n++)+')';
 return candidate;
}
function importIDAllocator(incomingIds=[]){
 const used=new Set([...entityIndex().keys(),...incomingIds.filter(validId)]);
 return ()=>freshId(used);
}
function folderPlan(f,mode){
 const index=entityIndex(),createId=importIDAllocator([f.id,...f.cards.map(c=>c.id)]),copy=mode==='copy';
 const existingFolder=!copy&&f.id?index.get(f.id):null;
 if(existingFolder&&existingFolder.kind!=='folder')throw new Error('Folder ID conflicts with a card.');
 const folderId=copy||!f.id?createId():f.id;
 const updates=new Map(),added=[];
 for(const c of f.cards){
  const existing=!copy&&c.id?index.get(c.id):null;
  if(existing){
   if(existing.kind!=='card')throw new Error('Card ID conflicts with a folder.');
   updates.set(c.id,c);
  }else added.push(newImportedCard(c,copy||!c.id?createId():c.id));
 }
 // Match by ID throughout the workspace, including cards moved out of the original folder.
 const folders=state.folders.map(old=>({...old,cards:old.cards.map(c=>updates.has(c.id)?updateCardContent(c,updates.get(c.id)):c)}));
 if(existingFolder){const target=folders.find(old=>old.id===folderId);target.cards.push(...added)}
 else folders.push({id:folderId,name:availableImportName(f.name),section:f.section||(section==='reminders'?'reminders':'projects'),cards:added});
 return {...state,active:folderId,folders};
}
function cardPlan(c,targetId,mode){
 const target=state.folders.find(f=>f.id===targetId);
 if(!target)throw new Error('Select a destination folder.');
 const existing=mode!=='copy'&&c.id?entityIndex().get(c.id):null;
 if(existing){
  if(existing.kind!=='card')throw new Error('Card ID conflicts with a folder.');
  return {...state,active:existing.folder.id,folders:state.folders.map(f=>f.id===existing.folder.id?{...f,cards:f.cards.map(old=>old.id===c.id?updateCardContent(old,c):old)}:f)};
 }
 const createId=importIDAllocator([c.id]),added=newImportedCard(c,mode==='copy'||!c.id?createId():c.id);
 return {...state,folders:state.folders.map(f=>f.id===targetId?{...f,cards:[...f.cards,added]}:f)};
}
function legacyImportMatch(f){
 // Version 20261222-1516 remapped every imported ID. Repair only an unambiguous,
 // exact content match, never a name-only or fuzzy match.
 const index=entityIndex();
 if(!f.id||!f.cards.length||index.has(f.id)||f.cards.some(c=>!c.id||index.has(c.id)||typeof c.description!=='string'||typeof c.text!=='string'||(!c.description&&!c.text)))return null;
 const matches=[];
 for(const folder of state.folders.filter(old=>old.name===f.name)){
  const map=new Map();let ok=true;
  for(const incoming of f.cards){
   const candidates=folder.cards.filter(old=>old.description===incoming.description&&old.text===incoming.text);
   if(candidates.length!==1||map.has(candidates[0].id)){ok=false;break}
   map.set(candidates[0].id,incoming);
  }
  if(ok)matches.push({folderId:folder.id,map});
 }
 return matches.length===1?matches[0]:null;
}
function legacyPlan(f,match){
 // The user explicitly approved a one-time ID migration of an older import.
 const folders=state.folders.map(old=>old.id===match.folderId?{...old,id:f.id,cards:old.cards.map(c=>match.map.has(c.id)?{...updateCardContent(c,match.map.get(c.id)),id:match.map.get(c.id).id}:c)}:old);
 return {...state,active:f.id,folders};
}
function chooseImport(message,updateLabel='Update existing',allowUpdate=true){
 const dialog=$('importConflictDialog');
 if(!dialog||typeof dialog.showModal!=='function'){
  // Compatibility with a stale HTML cache. Never infer permission to overwrite.
  if(allowUpdate&&confirm(message+'\n\n'+updateLabel+'?'))return Promise.resolve('update');
  return Promise.resolve(confirm('Import as copy with new IDs?')?'copy':'cancel');
 }
 $('importConflictMessage').textContent=message;
 const update=$('importConflictUpdate');update.textContent=updateLabel;update.hidden=!allowUpdate;
 dialog.returnValue='';
 return new Promise(resolve=>{
  dialog.addEventListener('close',()=>resolve(dialog.returnValue||'cancel'),{once:true});
  dialog.showModal();
 });
}
function commitImport(next){
 if(!storageOK||!lastSaveOK)throw new Error('Current writing is not saved. Make a Backup before importing.');
 const ids=next.folders.flatMap(f=>[f.id,...f.cards.map(c=>c.id)]);
 if(ids.some(id=>!validId(id))||new Set(ids).size!==ids.length)throw new Error('ID conflict. No data was changed.');
 const saved=localStorage.getItem(STORE);
 if(saved!==localRaw)throw new Error('Saved data changed in another window. Reopen this app before importing.');
 const previous=state;state=next;save();if(!lastSaveOK){state=previous;throw Error('Import did not save. Previous copy retained.')}render();
}
async function importFromFile(input,kind){
 const file=input.files[0];input.value='';if(!file||restoreInProgress)return;
 const targetId=state.active;
 restoreInProgress=true;
 try{
  const raw=JSON.parse(await file.text());
  if(kind==='folder'){
   const f=parseImportedFolder(raw),index=entityIndex(),oldFolder=f.id?index.get(f.id):null;
   const conflicts=f.cards.map(c=>c.id?index.get(c.id):null).filter(Boolean);
   const typeConflict=oldFolder?.kind==='card'||conflicts.some(x=>x.kind==='folder');
   if(typeConflict){
    const choice=await chooseImport('An ID in this file belongs to a different kind of object. The existing objects cannot be updated by this file. You may import a copy with new IDs.','Update existing',false);
    if(choice==='copy')commitImport(folderPlan(f,'copy'));
   }else if(oldFolder||conflicts.length){
    const elsewhere=oldFolder?conflicts.filter(x=>x.folder.id!==oldFolder.folder.id).length:conflicts.length;
    const message='This file matches '+(oldFolder?'an existing folder and ':'')+plur(conflicts.length,'card')+' by ID. Update the specified title, description and text, and add '+plur(f.cards.length-conflicts.length,'new card')+'. Local folder name, card order, colors, and completion marks stay unchanged. No cards are deleted.'+(elsewhere?' '+plur(elsewhere,'matching card')+' will be updated in their current folder, not moved.':'');
    const choice=await chooseImport(message);
    if(choice==='update')commitImport(folderPlan(f,'update'));
    else if(choice==='copy')commitImport(folderPlan(f,'copy'));
   }else{
    const legacy=legacyImportMatch(f);
    if(legacy){
     const choice=await chooseImport('A folder with this name and identical card contents was found, but it has different IDs. It may be an older import. Link it to the original IDs from this file once and update titles and text without changing order, colors or completion marks? No cards will be deleted.','Link and update');
     if(choice==='update')commitImport(legacyPlan(f,legacy));
     else if(choice==='copy')commitImport(folderPlan(f,'copy'));
    }else if(confirm('Import "'+availableImportName(f.name)+'" ('+plur(f.cards.length,'card')+') as a new folder? Original IDs will be preserved. Existing folders will stay unchanged.'))commitImport(folderPlan(f,'update'));
   }
  }else{
   const target=state.folders.find(f=>f.id===targetId);if(!target||state.active!==targetId)throw new Error('Select the destination folder and try again.');
   const c=parseSingleCard(raw),existing=c.id?entityIndex().get(c.id):null;
   if(existing){
    const isCard=existing.kind==='card';
    const message=isCard?'This ID matches "'+(existing.card.title||'Untitled card')+'" in "'+existing.folder.name+'". Update its title, description and text in place, keeping its order, color and completion mark, or import a new copy into "'+target.name+'"?':'This card ID belongs to an existing folder. Only a copy with a new ID can be imported.';
    const choice=await chooseImport(message,'Update existing',isCard);
    if(choice==='update'&&isCard)commitImport(cardPlan(c,targetId,'update'));
    else if(choice==='copy')commitImport(cardPlan(c,targetId,'copy'));
   }else if(confirm('Import "'+(c.title||'Untitled card')+'" into "'+target.name+'"? Existing cards will stay unchanged.'))commitImport(cardPlan(c,targetId,'update'));
  }
 }catch(e){alert('Could not import '+kind+'. '+e.message)}finally{restoreInProgress=false}
}
if($('importFolder'))$('importFolder').onclick=()=>{if(leaveEditor())$('importFolderFile').click()};
if($('importCard'))$('importCard').onclick=()=>$('importCardFile').click();
if($('importFolderFile'))$('importFolderFile').onchange=()=>importFromFile($('importFolderFile'),'folder');
if($('importCardFile'))$('importCardFile').onchange=()=>importFromFile($('importCardFile'),'card');

$('backupButton').onclick=()=>download(JSON.stringify(state,null,2),'application/json','card-editor-backup-'+new Date().toISOString().slice(0,10)+'.json');
$('restoreButton').onclick=()=>{if(leaveEditor())$('restoreFile').click()};
$('restoreFile').onchange=async()=>{const file=$('restoreFile').files[0];$('restoreFile').value='';if(!file)return;restoreInProgress=true;try{const raw=JSON.parse(await file.text()),data=normalize(raw);
 if(raw.version===2&&!same(raw,data))throw Error('Backup cannot be restored without changing its fields.');
 if(!confirm('Restore this backup? It will replace all folders and cards on this device.'))return;if(localStorage.getItem(STORE)!==localRaw)throw Error('Another window changed the data. Reopen first.');
 const previous=state;state=data;storageOK=true;save();if(!lastSaveOK){state=previous;throw Error('Restore did not save. Previous copy retained.')}render()}catch(e){alert('Could not restore backup. '+e.message)}finally{restoreInProgress=false}};
/* Stage 2: reminder controls, private repository synchronization and local export. */
function renderReminder(c){
 const r=c.reminder; $('reminderEnabled').checked=!!r;$('reminderFields').hidden=!r;$('reminderOff').hidden=!!r;
 $('reminderStart').value=r?.start||'';$('reminderZone').textContent='Time zone: '+(r?.zone||M.localZone());
 $('reminderUnit').value=r?.unit||'once';$('reminderInterval').value=r?.interval||1;$('reminderInterval').disabled=!r||r.unit==='once';
 $('reminderChat').checked=!!r?.chat;$('reminderSystem').checked=!!r?.system;
 const due=M.next(c);$('reminderNext').textContent=due?'Next reminder: '+new Date(due).toLocaleString():c.closed?'Card closed':r?.dismissedThrough?'Dismissed':'No pending occurrence';
 const stamp=r?.dismissedThrough;
 $('reminderDismissed').hidden=!stamp;$('reminderDismissed').textContent=stamp?'Dismissed: '+new Date(stamp).toLocaleString():'';
 $('dismissReminder').disabled=!due||Date.parse(due)>Date.now();
}
function reminderChange(){
 const c=current();if(!c)return;
 if(!$('reminderEnabled').checked){M.patch(c,{reminder:null});save();renderReminder(c);editorInfo();checkReminders();return}
 const previous=c.reminder;
 let start=$('reminderStart').value;
 if(!start){const d=new Date(Date.now()+3600000);d.setMinutes(d.getMinutes()-d.getTimezoneOffset());start=d.toISOString().slice(0,16)}
 const r=M.reminder({start,zone:previous?.zone||M.localZone(),unit:$('reminderUnit').value,interval:Number($('reminderInterval').value),system:$('reminderSystem').checked,chat:$('reminderChat').checked,dismissedThrough:previous?.dismissedThrough});
 if(!r){alert('Enter a valid date and time.');renderReminder(c);return}
 if(previous&&(r.start!==previous.start||r.unit!==previous.unit||r.interval!==previous.interval))r.dismissedThrough=null;
 M.patch(c,{reminder:r});save();renderReminder(c);editorInfo();checkReminders();
}
for(const id of ['reminderEnabled','reminderStart','reminderUnit','reminderInterval','reminderChat','reminderSystem'])$(id).onchange=reminderChange;
$('dismissReminder').onclick=()=>{const c=current();if(c&&M.dismiss(c)){save();renderReminder(c);editorInfo();checkReminders()}};
$('saveCard').onclick=()=>{save();void syncEngine?.run()};
$('saveCloseCard').onclick=()=>{save();if(lastSaveOK){leaveEditor();void syncEngine?.run()}};
const shownNotifications=new Set();
function refreshReminderCount(scheduled=M.scheduled(state),now=Date.now()){
 const due=scheduled.filter(x=>Date.parse(x.due)<=now),badge=$('activeCount');
 badge.textContent=String(scheduled.length);badge.classList.toggle('due-count',due.length>0);
 badge.title=scheduled.length+' active reminders; '+due.length+' due';
 $('activeReminders').setAttribute('aria-label','All Active Reminders: '+scheduled.length+', '+due.length+' due');
 return due;
}
function checkReminders(){
 const due=refreshReminderCount(),now=Date.now();
 for(const badge of $('cardGrid').querySelectorAll('.reminder-badge[data-due]')){
  const isDue=Date.parse(badge.dataset.due)<=now;badge.classList.toggle('reminder-due',isDue);badge.textContent=isDue?'Due':'Reminder';
 }
 const c=current();if(c&&$('editorDialog').open){const next=M.next(c);$('dismissReminder').disabled=!next||Date.parse(next)>now;}

 for(const x of due)if(x.card.reminder.system&&globalThis.Notification?.permission==='granted'){
  const key=x.card.id+':'+x.due;if(shownNotifications.has(key))continue;shownNotifications.add(key);
  const body='Open Card Editor to review a due reminder.';
  if(navigator.serviceWorker?.controller)navigator.serviceWorker.ready.then(r=>r.showNotification('Card Editor reminder',{body,tag:'card-'+x.card.id})).catch(()=>{});
  else try{new Notification('Card Editor reminder',{body})}catch{}
 }
 if($('remindersDialog').open)renderDue();
}
function renderDue(){
 const list=$('remindersList');list.replaceChildren();
 const due=M.scheduled(state);if(!due.length){list.append(el('p','muted','No active reminders.'));return}
 for(const x of due){const isDue=Date.parse(x.due)<=Date.now(),item=el('article');item.append(el('strong','',x.card.title||'Untitled card'),el('p',isDue?'reminder-due':'muted',x.folder.name+' · '+(isDue?'Due: ':'Scheduled: ')+new Date(x.due).toLocaleString()));
  const open=el('button','','Open card');open.onclick=()=>{$('remindersDialog').close();if(setFolder(x.folder.id))openCard(x.card.id)};
  const dismiss=el('button','','Dismiss');dismiss.disabled=!isDue;dismiss.onclick=()=>{M.dismiss(x.card);save();renderDue();checkReminders();render()};
  item.append(open,dismiss);list.append(item)}
}
$('activeReminders').onclick=()=>{if(!leaveEditor())return;renderDue();$('remindersDialog').showModal()};
$('enableNotifications').onclick=async()=>{if(!globalThis.Notification){alert('System notifications are not available in this browser.');return}try{const p=await Notification.requestPermission();$('syncDetails').textContent='System notifications: '+p;checkReminders()}catch{alert('System notifications are not supported in this context.')}};
const S=CardSync,META='card-editor-sync-meta-v2';
let meta={repo:'atopdotcom/card-editor-data',base:null,last:null};
try{const v=JSON.parse(localStorage.getItem(META)||'null');if(v&&typeof v.repo==='string')meta=v}catch{}
function persistMeta(){localStorage.setItem(META,JSON.stringify(meta))}
let syncFailed=false,moduleUpdate="unknown",updateCheckFailed=false,modulePhase="unknown",moduleTarget=null;
let remoteConflict=null,provider=null,runBusy=false,syncTimer=null,mirrorHandle=null,mirrorTimer=null;
function syncStatus(text,details=''){
 syncFailed=text==='Synchronization failed';queueMicrotask(()=>void refreshSyncIndicator());
 $('syncPhase').hidden=text!=='Synchronizing'&&text!=='Connecting';
 $('syncPhase').textContent=$('syncPhase').hidden?'':details;
 $('syncProgress').hidden=$('syncPhase').hidden;
 $('saveStatus').textContent=text;$('syncDetails').textContent=details;
 $('lastSync').textContent='Last Successful Sync: '+(meta.last?new Date(meta.last).toLocaleString():'Never');
 $('conflictActions').hidden=!remoteConflict;
}
function localSnapshot(){return JSON.parse(JSON.stringify(S.snapshot(state)))}
function same(a,b){return S.canonical(a)===S.canonical(b)}
function editing(){return !!(editingId||drag||restoreInProgress||$('folderDialog').open)}
function applyFiles(files){
 if(editing())throw Error('Finish editing before pulling remote changes.');
 const previous=state;const next=normalize(S.assemble(files));if(!same(S.snapshot(next),files))throw Error('Remote conversion would lose data. Sync stopped.');next.active=next.folders.some(f=>f.id===state.active)?state.active:null;
 state=next;save();if(!lastSaveOK){state=previous;throw Error('Could not store remote version')}render();
}
async function runSync(mode=null,choices={}){
 if(runBusy||!provider||!storageOK||!lastSaveOK)return;
 if(remoteConflict&&!mode)return;
 if(!navigator.onLine){syncStatus('Saved locally / Pending sync','Offline. Changes will retry after reconnect.');return}
 if(localStorage.getItem(STORE)!==localRaw){syncStatus('Synchronization failed','Another window changed this device. Reopen before syncing.');return}
 runBusy=true;syncStatus('Synchronizing','Reading the GitHub revision…');setSyncControls(true);
 const session=provider;
 try{
  const remote=await session.read();if(provider!==session)throw Error('Disconnected');
  syncStatus('Synchronizing','Comparing local and GitHub changes…');
  const local=localSnapshot(),hasRemote=Object.keys(remote.files).length>0;let desired;
  if(mode){
   if(!remoteConflict||remote.head!==remoteConflict.head)throw Error('GitHub changed since the conflict. Disconnect and reconnect to review again.');
   if(mode==='merge'&&(remoteConflict.mergeBase||remoteConflict.mergeHashes)){
    const result=remoteConflict.mergeBase?CardMerge.files(remoteConflict.mergeBase,local,remote.files,choices):
     CardMerge.hashed(remoteConflict.mergeHashes,local,remote.files,await S.fingerprints(local),await S.fingerprints(remote.files),choices);
    if(result.conflicts.length)throw Error('Conflict choices changed. Review again.');
    S.assemble(result.merged);desired=result.merged;
   }else desired=mode==='remote'?remote.files:local;
  }else if(!hasRemote){
   if(meta.base)throw Error('Remote data disappeared. Refusing to recreate automatically.');
   desired=local;
  }else if(!meta.base){
   // New device with empty default reminder folder can pull automatically. Existing local cards require explicit decision.
   const empty=state.folders.length===1&&state.folders[0].section==='reminders'&&state.folders[0].name==='My Reminders'&&!state.folders[0].cards.length;
   if(empty||same(local,remote.files))desired=remote.files;
   else{remoteConflict=remote;syncStatus('Synchronization failed','Existing local and GitHub data differ. Choose a version after backing up.');return}
  }else{
   let merged,mergeBase=null;
   if(meta.hashVersion===1&&meta.head){
    const base=await session.read(meta.head);mergeBase=base.files;
    if(!same(await S.fingerprints(base.files),meta.base))throw Error('Acknowledged base no longer matches. Review backups.');
    merged=CardMerge.files(base.files,local,remote.files);
    if(!merged.conflicts.length)try{S.assemble(merged.merged)}catch{merged.conflicts.push('Folder or card relationship conflict')}
   }else merged=meta.hashVersion===1
     ?S.merge(meta.base,local,remote.files,await S.fingerprints(local),await S.fingerprints(remote.files))
     :CardMerge.files(mergeBase=meta.base,local,remote.files);
   if(!merged.conflicts.length)try{S.assemble(merged.merged)}catch{merged.conflicts.push('Folder or card relationship conflict')}
   if(merged.conflicts.length){remoteConflict={...remote,mergeBase,mergeHashes:!mergeBase&&meta.hashVersion===1?meta.base:null};syncStatus('Synchronization failed','Concurrent changes conflict. Local and GitHub copies are preserved. Back up before choosing.');return}
   desired=merged.merged;
  }
  if(provider!==session)throw Error('Disconnected');
  if(!same(localSnapshot(),local)||localStorage.getItem(STORE)!==localRaw)throw Error('Local changes during sync. Retry.');
  if(!same(desired,local)){
   if(editing()){syncStatus('Saved locally / Pending sync','Finish editing to receive GitHub changes.');return}
   applyFiles(desired);desired=localSnapshot();
  }
  let acknowledgedHead=remote.head;
  if(!same(desired,remote.files)){syncStatus('Synchronizing','Writing the merged revision to GitHub…');acknowledgedHead=await session.write(remote,desired)}
  syncStatus('Synchronizing','Recording the acknowledged revision…');
  if(provider!==session)throw Error('Disconnected');
  const acknowledged={repo:meta.repo,base:await S.fingerprints(desired),head:acknowledgedHead,hashVersion:1,last:M.now()};
   localStorage.setItem(META,JSON.stringify(acknowledged));meta=acknowledged;remoteConflict=null;retryCount=0;clearTimeout(retryTimer);
  const pending=!same(localSnapshot(),desired);
  syncStatus(pending?'Saved locally / Pending sync':'All changes synced',pending?'New edits will sync next.':'Private GitHub repository verified.');
  scheduleMirror();if(pending)syncEngine.schedule();
 }catch(e){
   syncStatus('Synchronization failed',String(e.message||e)+' Local data retained.');
   scheduleSyncRetry();
  }finally{runBusy=false;setSyncControls(false);queueMicrotask(()=>void refreshSyncIndicator())}
}
syncEngine={run:runSync,schedule(){clearTimeout(syncTimer);if(!runBusy)syncStatus('Saved locally / Pending sync',provider?'Waiting to synchronize.':'Connect a private repository in Settings.');syncTimer=setTimeout(()=>void runSync(),1200);scheduleMirror()}};
$('settingsDialog').addEventListener('close',()=>{$('tokenInput').value=''});
$('settingsOpen').onclick=()=>{$('repoInput').value=meta.repo;$('lastSync').textContent='Last Successful Sync: '+(meta.last?new Date(meta.last).toLocaleString():'Never');$('settingsDialog').showModal()};
$('connectSync').onclick=async()=>{
 if(runBusy)return;const repo=$('repoInput').value.trim(),token=$('tokenInput').value.trim();
 if(!repo||!token){syncStatus('Synchronization failed','Enter the private repository and its scoped token.');return}
 if(meta.repo!==repo&&meta.base&&!confirm('Connect a different repository? The old synchronization history will be discarded; local cards remain.'))return;
 let candidate;runBusy=true;setSyncControls(true);syncStatus('Connecting','Verifying private GitHub repository.');
 try{
  candidate=new S.GitHub(repo,token);await candidate.verify();
  provider?.clear();provider=candidate;if(meta.repo!==repo)meta={repo,base:null,last:null};persistMeta();remoteConflict=null;
  $('tokenInput').value='';
 }catch(e){candidate?.clear();syncStatus('Synchronization failed',String(e.message||e)+' Local data retained.');return}
 finally{runBusy=false;setSyncControls(false);queueMicrotask(()=>void refreshSyncIndicator())}
 await runSync();
};
$('disconnectSync').onclick=()=>{if(runBusy){syncStatus('Synchronizing','Wait for the current synchronization to finish.');return}provider?.clear();provider=null;remoteConflict=null;syncStatus('Saved locally / Pending sync','Disconnected; local changes retained.')};
$('syncNow').onclick=()=>void runSync();
$('downloadConflict').onclick=()=>$('backupButton').click();
async function resolveConflict(fallback){
  if(!remoteConflict||runBusy)return;
  if(!remoteConflict.mergeBase&&!remoteConflict.mergeHashes){
   if(confirm('There is no verified common base. Back up first. Replace the whole version with '+(fallback==='local'?'this device':'GitHub')+'?'))await runSync(fallback);
   return;
  }
  const local=localSnapshot();
  const result=remoteConflict.mergeBase?CardMerge.files(remoteConflict.mergeBase,local,remoteConflict.files):
   CardMerge.hashed(remoteConflict.mergeHashes,local,remoteConflict.files,await S.fingerprints(local),await S.fingerprints(remoteConflict.files));
  if(!result.conflicts.length){await runSync('merge',{});return}
  const choices=await chooseCardConflicts(result.conflicts);
  if(choices)await runSync('merge',choices);
 }
 $('acceptRemote').onclick=()=>void resolveConflict('remote');
 $('keepLocal').onclick=()=>void resolveConflict('local');
let retryCount=0,retryTimer=null;
 function setSyncControls(busy){for(const id of ['syncNow','connectSync','disconnectSync','acceptRemote','keepLocal'])$(id).disabled=busy}
 function scheduleSyncRetry(){
  if(!provider||remoteConflict||!navigator.onLine)return;
  clearTimeout(retryTimer);
  const delay=Math.max(Math.min(300000,5000*2**Math.min(retryCount++,6)),(provider.retryAt||0)-Date.now());
  retryTimer=setTimeout(()=>void runSync(),delay);
 }
 function scheduleMirror(){clearTimeout(mirrorTimer);if(mirrorHandle)mirrorTimer=setTimeout(()=>void mirrorFiles(),1000)}
let mirrorQueue=Promise.resolve(),lastMirror='',generation=0,sessionDir='';
function mirrorFiles(){
 const root=mirrorHandle,raw=JSON.stringify(state);
 mirrorQueue=mirrorQueue.then(async()=>{
  if(!lastSaveOK||root!==mirrorHandle||raw===lastMirror)return;
  // Each generation has a unique name. Only a verified file receives a completion marker.
  const parent=await root.getDirectoryHandle('card-editor-backups',{create:true});
  const session=sessionDir;
  const dir=await parent.getDirectoryHandle(session,{create:true});
  const name='backup-'+(1+generation%5);
  async function write(file,content){
   const h=await dir.getFileHandle(file,{create:true}),w=await h.createWritable();
   try{await w.write(content);await w.close()}catch(e){try{await w.abort()}catch{}throw e}
   if(await (await h.getFile()).text()!==content)throw Error('Mirror verification failed');
  }
  const data=JSON.parse(raw);
  if(!same(normalize(data),data))throw Error('Restore verification failed');
  await write(name+'.json',raw);
  await write('latest.json',JSON.stringify({file:name+'.json',version:2,saved:M.now()}));
  if(session!==sessionDir)return;
  generation++;
  lastMirror=raw;
  $('localFolderStatus').textContent='Verified backup in '+root.name+'/card-editor-backups/'+session+'/'+name+'.json';
 }).catch(()=>{$('localFolderStatus').textContent='Backup failed. Previous snapshots retained. Export a JSON backup.'});
 return mirrorQueue;
}
$('changeLocalFolder').onclick=async()=>{if(!window.showDirectoryPicker){$('localFolderStatus').textContent='Folder access unsupported. Use Export JSON files.';return}try{const selected=await window.showDirectoryPicker({mode:'readwrite'});
 await mirrorQueue;lastMirror='';generation=0;sessionDir=new Date().toISOString().replace(/[:.]/g,'-')+'-'+uid();mirrorHandle=selected;await mirrorFiles()}catch{}};
$('openLocalFolder').onclick=()=>{if(!mirrorHandle){$('localFolderStatus').textContent='Choose a folder first. This browser cannot launch the file manager directly.';return}alert('Local mirror folder: '+mirrorHandle.name+'. Open it using your device file manager.')};
$('exportLocalFiles').onclick=()=>download(zip(Object.entries(localSnapshot()).map(([k,v])=>[k,JSON.stringify(v,null,2)])),'application/zip','card-editor-local-files.zip');
window.addEventListener('storage',e=>{if(e.key===STORE&&e.newValue!==localRaw){lastSaveOK=false;syncStatus('Synchronization failed','Another window saved changes. Reopen before editing; export a backup if you have unsaved changes.')}});
window.addEventListener('online',()=>void runSync());window.addEventListener('focus',()=>{checkReminders();void runSync()});
document.addEventListener('visibilitychange',()=>{if(!document.hidden){checkReminders();void runSync()}});
setInterval(()=>{if(!document.hidden)checkReminders()},10000);
setInterval(()=>{if(!document.hidden)void runSync()},60000);
syncStatus('Saved locally / Pending sync','Connect private GitHub repository in Settings.');
checkReminders();

render();


// Installed status and current release are independent; manuscript storage is untouched.
(()=>{
 const version=globalThis.MANUSCRIPT_VERSION;
 const label=$('versionLabel'),status=$('updateStatus'),button=$('updateButton');
 if(!label||!status||!button)return;
 label.textContent=version?'Version '+version:'Version unknown';
 const say=text=>{status.textContent=text};
 const support='serviceWorker'in navigator&&window.isSecureContext;
 if(!support){say('Offline installation unavailable');button.disabled=true;return}
 const sw=navigator.serviceWorker;
 let reg=null,checking=false,pending=null,requested=false,applying=false,reloading=false,watched=null,checkTimer=null,applyTimer=null,readyVersion=null;
 function workerRelease(worker){
  return new Promise(resolve=>{
   if(!worker){resolve(null);return}
   const channel=new MessageChannel();
   const timeout=setTimeout(()=>{channel.port1.close();resolve(null)},1500);
   channel.port1.onmessage=e=>{clearTimeout(timeout);channel.port1.close();resolve(e.data?.version||null)};
   try{worker.postMessage({type:'GET_RELEASE'},[channel.port2])}catch{clearTimeout(timeout);channel.port1.close();resolve(null)}
  });
 }
 function paint(){
  moduleUpdate=updateCheckFailed?"failed":applying||checking?"checking":pending?"pending":readyVersion===version?"current":"unknown";
  button.dataset.ready=pending?'true':'false';
  button.textContent=applying?'Updating…':pending?'! Update available':checking?'Checking…':'Updates';
  button.disabled=applying||(!pending&&checking);
  button.title=pending?'Install the downloaded update':'Check now (updates are also checked automatically)';
 }
 function setPending(next){
  pending=next;if(next){requested=true;moduleTarget=next.version||null;modulePhase='waiting'}
  paint();
  if(pending&&!applying)say(pending.version?'Update ready: '+pending.version:'Update downloaded and ready');
  if(pending&&requested)applyWhenSafe();
 }
 let checkingSafe=false;
 async function applyWhenSafe(){
  if(!requested||!pending||applying||reloading||document.visibilityState==='hidden')return;
  if(!lastSaveOK||!storageOK){requested=false;say('Update ready. Back up unsaved writing first.');paint();return}
  if(runBusy||restoreInProgress||drag||document.querySelector('dialog[open]')){say('Update ready. Finish editing or syncing to apply.');return}
  if(provider){
   if(checkingSafe)return;
   checkingSafe=true;
   try{
    const raw=localRaw,snap=localSnapshot();
    const clean=meta.hashVersion===1?same(await S.fingerprints(snap),meta.base):!!meta.base&&same(snap,meta.base);
    if(raw!==localRaw)return;
    if(!clean){say('Update ready. Waiting for sync.');if(!runBusy)void runSync();return}
   }catch{say('Update ready. Verify synchronization first.');return}
   finally{checkingSafe=false}
   if(runBusy||editing()||!lastSaveOK||document.hidden)return;
  }
  modulePhase='installing';
  if(pending.active){
   reloading=true;applying=true;paint();say('Applying update…');location.reload();return;
  }
  const worker=reg?.waiting;
  if(!worker||worker!==pending.worker){void inspectUpdates();return}
  applying=true;paint();say('Applying update…');
  try{
   worker.postMessage({type:'APPLY_UPDATE'});
   clearTimeout(applyTimer);
   applyTimer=setTimeout(()=>{
    if(reloading)return;
    applying=false;requested=false;paint();say('Update still pending. Try again.');void inspectUpdates();
   },15000);
  }catch{
   applying=false;requested=false;paint();say('Could not apply update. Try again.');
  }
 }
 async function inspectUpdates(){
  const controller=sw.controller,waiting=reg?.waiting;
  if(waiting&&controller){
   const waitingVersion=await workerRelease(waiting);
   if(reg?.waiting!==waiting||sw.controller!==controller)return false;
   setPending({worker:waiting,version:waitingVersion,active:false});return true;
  }
  const installedVersion=await workerRelease(controller);
  if(controller!==sw.controller||reg?.waiting!==waiting)return false;
  if(installedVersion){
   readyVersion=installedVersion;
   if(installedVersion!==version){
    clearTimeout(applyTimer);applying=false;
    setPending({worker:null,version:installedVersion,active:true});return true;
   }
   if(!applying){
    if(readyVersion===version){modulePhase='current';moduleTarget=null}
    setPending(null);
    if(!checking&&!reg?.installing)say(navigator.onLine?'Up to date · available offline':'Offline · saved locally');
   }
   return true;
  }
  return false;
 }
 function watchInstalling(){
  const worker=reg?.installing;
  if(!worker||worker===watched)return;
  watched=worker;
  if(!pending&&!applying){modulePhase='downloading';void workerRelease(worker).then(v=>{if(v)moduleTarget=v});say('Downloading update…')}
  worker.addEventListener('statechange',()=>{
   if(worker.state==='installed')modulePhase='verifying';
   if(worker.state==='installed'||worker.state==='activated'||worker.state==='redundant'){
    setTimeout(()=>void inspectUpdates(),0);
   }
   if(worker.state==='redundant'&&!pending&&!applying){
    updateCheckFailed=true;paint();say('Download incomplete. Will retry automatically.');
   }
  });
 }
 async function checkUpdates(){
  if(checking||applying||reloading)return;
  if(!reg){if(!pending)say('Preparing offline access…');return}
  if(!navigator.onLine){modulePhase='offline';await inspectUpdates();if(!pending)say(readyVersion===version?'Offline · saved locally':'Offline · cannot check');return}
  if(reg.installing){watchInstalling();return}
  checking=true;modulePhase='checking';paint();if(!pending)say('Checking for updates…');
  try{
   await reg.update();updateCheckFailed=false;
   watchInstalling();
   const ready=await inspectUpdates();
   if(!pending&&!reg.installing)say(ready?'Up to date · available offline':'Preparing offline access…');
  }catch{
   updateCheckFailed=true;modulePhase='failed';
   if(!pending)say(readyVersion===version?'Check failed · offline copy ready':'Check failed. Will retry automatically.');
  }finally{checking=false;paint()}
 }
 function scheduleCheck(){
  clearTimeout(checkTimer);
  if(document.visibilityState!=='hidden')checkTimer=setTimeout(()=>void checkUpdates(),500);
 }
 sw.addEventListener('controllerchange',()=>{
  clearTimeout(applyTimer);applying=false;paint();void inspectUpdates();
 });
 window.addEventListener('online',scheduleCheck);
 window.addEventListener('offline',()=>{if(!pending)say('Offline · saved locally')});
 window.addEventListener('focus',scheduleCheck);
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){applyWhenSafe();scheduleCheck()}});
 document.addEventListener('close',()=>setTimeout(applyWhenSafe,0),true);
 document.addEventListener('pointerup',()=>setTimeout(applyWhenSafe,0),true);
 document.addEventListener('pointercancel',()=>setTimeout(applyWhenSafe,0),true);
 button.addEventListener('click',()=>{
  if(pending){requested=true;applyWhenSafe()}
  else void checkUpdates();
 });
 // Automatic detection, also triggered immediately at launch, focus, and reconnect.
 setInterval(()=>{if(document.visibilityState==='visible'&&navigator.onLine)void checkUpdates()},60*1000);
 setInterval(()=>{if(requested)applyWhenSafe()},1000);
 paint();say('Preparing offline access…');
 sw.register('./sw.js',{updateViaCache:'none'}).then(async registration=>{
  reg=registration;
  reg.addEventListener('updatefound',watchInstalling);
  watchInstalling();
  await inspectUpdates();
  if(!reg.installing)void checkUpdates();
 }).catch(()=>say('Offline download failed. Reopen when online.'));
})();

 let statusKey=null,statusDirty=true;
 window.marksModule={
  async status(){
   const key=localRaw+'|'+JSON.stringify(meta);
   if(key!==statusKey){
    const snap=localSnapshot();
    statusDirty=meta.hashVersion===1?!same(await S.fingerprints(snap),meta.base):!meta.base||!same(snap,meta.base);
    if(key!==localRaw+'|'+JSON.stringify(meta))return this.status();
    statusKey=key;
   }
   return {protocol:1,id:'cards',version:MANUSCRIPT_VERSION,
    state:!storageOK||!lastSaveOK?'error':remoteConflict?'conflict':syncFailed?'error':runBusy?'busy':statusDirty?'pending':provider?'normal':'unknown',
    sync:!storageOK||!lastSaveOK?'failed':remoteConflict?'conflict':syncFailed?'failed':runBusy?'syncing':!provider?'disconnected':statusDirty?'pending':'synced',
    update:moduleUpdate,phase:modulePhase,targetVersion:moduleTarget,lastSync:meta.last,safe:storageOK&&lastSaveOK&&!runBusy&&!editing()&&!restoreInProgress&&!(provider&&statusDirty),settings:true};
  },
  command(type){
   if(type==='SETTINGS')$('settingsOpen').click();
   else if(type==='CHECK_UPDATES')$('updateButton').click();
   else throw Error('Unsupported action');
  }
 };
 let indicatorSerial=0;
 async function refreshSyncIndicator(){
  const serial=++indicatorSerial;
  if(!window.marksModule)return;
  try{
   const s=await window.marksModule.status();if(serial!==indicatorSerial)return;
   const labels={failed:'Sync failed',conflict:'Sync conflict',syncing:'Syncing',disconnected:'Saved locally / Sync disconnected',pending:'Saved locally / Pending sync',synced:'Synced'};
   $('saveStatus').textContent=!lastSaveOK?'Not saved':labels[s.sync]||'Status unknown';
  }catch{}
 }
 queueMicrotask(()=>void refreshSyncIndicator());
}
if(navigator.locks?.request){
 navigator.locks.request('card-editor-writer',{ifAvailable:true},lock=>{
  if(!lock){
   document.body.textContent='Card Editor is already open. Close the other window and reload.';
   return;
  }
  startApplication();
  return new Promise(resolve=>{
   window.addEventListener('pagehide',()=>resolve(),{once:true});
   window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
  });
 }).catch(e=>{console.error(e);document.body.textContent='Unable to start safely. Reload the app.'});
}else startApplication();

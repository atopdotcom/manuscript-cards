const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
const html=fs.readFileSync('index.html','utf8'); const model=require('./model'),sync=require('./sync');
class E {constructor(id){this.id=id;this.children=[];this.dataset={};this.style={setProperty(){}};this.classList={toggle(){},add(){},remove(){}};this.hidden=false;this.value='';this.checked=false;this.open=false} append(...x){this.children.push(...x)}replaceChildren(...x){this.children=x}setAttribute(){}addEventListener(){}querySelectorAll(){return []}focus(){}showModal(){this.open=true}show(){this.open=true}close(){this.open=false}}
const ids=new Map([...html.matchAll(/id="([^"]+)"/g)].map(x=>[x[1],new E(x[1])]));
const store=new Map();const context={queueMicrotask,CardModel:model,CardSync:sync,TextEncoder,TextDecoder,crypto:require('node:crypto').webcrypto,localStorage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)},document:{getElementById:k=>ids.get(k),createElement:k=>new E(k),createTextNode:x=>x,querySelectorAll:()=>[],addEventListener(){},visibilityState:'visible'},window:{addEventListener(){}},navigator:{onLine:true},setInterval(){},setTimeout(){},clearTimeout(){},confirm:()=>true,alert:()=>{},console,Date,Intl};
vm.createContext(context);vm.runInContext(fs.readFileSync('app.js','utf8').replace('function startApplication(){','function startApplication(){globalThis.flushMirror=mirrorFiles;'),context);
assert.equal(ids.get('editorBrand').textContent,'Card Editor');assert.equal(JSON.parse(store.get('card-editor-v2')).folders[0].name,'My Reminders');
ids.get('newFolder').onclick();ids.get('folderName').value='Synthetic project';ids.get('folderForm').onsubmit({preventDefault(){}});assert.equal(ids.get('editorBrand').textContent,'Synthetic project Editor');
ids.get('addCard').onclick();const data=JSON.parse(store.get('card-editor-v2'));assert.equal(data.folders.find(f=>f.name==='Synthetic project').cards.length,1);
ids.get('cardDone').checked=true;ids.get('cardDone').onchange();assert.ok(JSON.parse(store.get('card-editor-v2')).folders.find(f=>f.name==='Synthetic project').cards[0].closed);
console.log('PASS: startup, folder creation, dynamic title, card creation, completion, persistent local copy (DOM mock)');
const get=id=>ids.get(id), persisted=()=>JSON.parse(store.get('card-editor-v2')), testCard=()=>persisted().folders.find(f=>f.name==='Synthetic project').cards[0];
assert.ok(get('cardId').textContent);
assert.notEqual(get('closedDate').textContent,'Not closed');
assert.equal(get('completedCount').textContent,'1');
const created=testCard().created;
get('cardDone').checked=false;get('cardDone').onchange();
assert.equal(testCard().closed,null);assert.equal(get('closedDate').textContent,'Not closed');assert.equal(testCard().created,created);assert.equal(get('completedCount').textContent,'0');
get('reminderEnabled').checked=true;get('reminderStart').value='2020-01-01T09:00';get('reminderUnit').value='weekly';get('reminderInterval').value='2';get('reminderEnabled').onchange();
assert.equal(testCard().reminder.interval,2);assert.equal(get('activeCount').textContent,'1');
get('dismissReminder').onclick();assert.ok(testCard().reminder.dismissedThrough);assert.match(get('reminderDismissed').textContent,/^Dismissed:/);assert.equal(get('reminderDismissed').hidden,false);assert.equal(get('activeCount').textContent,'1');assert.equal(testCard().closed,null);
get('saveCloseCard').onclick();assert.equal(get('editorDialog').open,false);
get('allCards').onclick();assert.equal(get('cardGrid').children.length,1);assert.equal(get('editorBrand').textContent,'Card Editor');
get('completedCards').onclick();assert.equal(get('cardGrid').children.length,0);
get('openCards').onclick();assert.equal(get('cardGrid').children.length,1);
get('cardGrid').children[0].onclick();assert.equal(get('editorDialog').open,true);assert.equal(get('reminderInterval').value,2);
get('allCards').onclick();assert.equal(get('editorDialog').open,false);assert.equal(get('allCount').textContent,'1');
assert.equal(persisted().folders.length,2);assert.equal(testCard().created,created);
console.log('PASS: dashboard filters, dates, reminder recurrence/dismissal, live counts, non-modal editor and navigation (DOM mock)');
(async()=>{
 const files=new Map();let interrupted=false;
 const dir={name:'mock',async getDirectoryHandle(){return dir},async getFileHandle(file){
  return {async createWritable(){let content;return {
   async write(data){content=data},async close(){if(interrupted)throw Error('Interrupted');files.set(file,content)}
  }},async getFile(){return {text:async()=>files.get(file)}}};
 }};
 get('cardGrid').children[0].onclick();
 context.window.showDirectoryPicker=async()=>dir;
 await get('changeLocalFolder').onclick();
 for(let i=0;i<6;i++){get('cardDone').checked=!get('cardDone').checked;get('cardDone').onchange();
  await context.flushMirror()}
 assert.equal(files.size,6);
 const last=files.get('latest.json'),source=files.get(JSON.parse(last).file);
 assert.deepEqual(JSON.parse(source),persisted());
 interrupted=true;get('cardDone').checked=!get('cardDone').checked;get('cardDone').onchange();await context.flushMirror();
 assert.equal(files.get('latest.json'),last);assert.equal(files.get(JSON.parse(last).file),source);
 console.log('PASS: five mirror slots and interrupted write');
})().catch(err=>{console.error(err);process.exitCode=1});

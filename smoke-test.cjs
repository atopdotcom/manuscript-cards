const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
const html=fs.readFileSync('index.html','utf8'); const model=require('./model'),sync=require('./sync');
class E {constructor(id){this.id=id;this.children=[];this.dataset={};this.style={setProperty(){}};this.classList={toggle(){},add(){},remove(){}};this.hidden=false;this.value='';this.checked=false;this.open=false} append(...x){this.children.push(...x)}replaceChildren(...x){this.children=x}setAttribute(){}addEventListener(){}querySelectorAll(){return []}focus(){}showModal(){this.open=true}close(){this.open=false}}
const ids=new Map([...html.matchAll(/id="([^"]+)"/g)].map(x=>[x[1],new E(x[1])]));
const store=new Map();const context={CardModel:model,CardSync:sync,TextEncoder,TextDecoder,crypto:require('node:crypto').webcrypto,localStorage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)},document:{getElementById:k=>ids.get(k),createElement:k=>new E(k),createTextNode:x=>x,querySelectorAll:()=>[],addEventListener(){},visibilityState:'visible'},window:{addEventListener(){}},navigator:{onLine:true},setInterval(){},setTimeout(){},clearTimeout(){},confirm:()=>true,alert:()=>{},console,Date,Intl};
vm.createContext(context);vm.runInContext(fs.readFileSync('app.js','utf8'),context);
assert.equal(ids.get('editorBrand').textContent,'Card Editor');assert.equal(JSON.parse(store.get('card-editor-v2')).folders[0].name,'My Reminders');
ids.get('newFolder').onclick();ids.get('folderName').value='Synthetic project';ids.get('folderForm').onsubmit({preventDefault(){}});assert.equal(ids.get('editorBrand').textContent,'Synthetic project Editor');
ids.get('addCard').onclick();const data=JSON.parse(store.get('card-editor-v2'));assert.equal(data.folders.find(f=>f.name==='Synthetic project').cards.length,1);
ids.get('cardDone').checked=true;ids.get('cardDone').onchange();assert.ok(JSON.parse(store.get('card-editor-v2')).folders.find(f=>f.name==='Synthetic project').cards[0].closed);
console.log('PASS: startup, folder creation, dynamic title, card creation, completion, persistent local copy (DOM mock)');

const assert=require('node:assert/strict'),S=require('./sync'),M=require('./model'),test=require('node:test');
const fixture=()=>S.snapshot({folders:[{id:'r',name:'My Reminders',section:'reminders',cards:[M.card({id:'a',title:'Draft'})]}]});
const path='card-editor/cards/61.json';
test('reject lossy conversion',()=>{
 for(const changes of [{closed:'bad'},{newField:true},{reminder:{start:'2027-01-01T09:00',zone:'Invalid/Zone'}}]){
  const f=fixture();Object.assign(f[path],changes);assert.throws(()=>S.assemble(f));
 }
});
test('hash merge preserves changes and detects collisions',async()=>{
 const base=fixture(),local=structuredClone(base),remote=structuredClone(base);
 const merge=async()=>S.merge(await S.fingerprints(base),local,remote,await S.fingerprints(local),await S.fingerprints(remote));
 local[path].text='Local';assert.equal((await merge()).merged[path].text,'Local');
 remote[path].text='Different';assert.deepEqual((await merge()).conflicts,[path]);
});
test('unchanged head skips blob downloads',async()=>{
 const gh=new S.GitHub('test/private','');let count=0;
 gh.req=async p=>{count++;if(!p)return {private:true,visibility:'private',default_branch:'main'};
 if(p.includes('/ref/'))return {object:{sha:'head'}};
 if(p.includes('/commits/'))return {tree:{sha:'tree'}};
 return {tree:[]}};
 await gh.read();count=0;await gh.read();assert.equal(count,2);
});

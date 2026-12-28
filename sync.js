(function(root){
'use strict';
const model=typeof module!=='undefined'?require('./model.js'):root.CardModel;
const canonical=o=>JSON.stringify(o,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.keys(v).sort().reduce((out,k)=>(out[k]=v[k],out),{}):v);
const key=id=>Array.from(new TextEncoder().encode(id),b=>b.toString(16).padStart(2,'0')).join('');
const PATH='card-editor/';
function snapshot(s){
 const out={};out[PATH+'index.json']={version:2,folders:s.folders.map(f=>f.id)};
 for(const f of s.folders){
  out[PATH+'folders/'+key(f.id)+'.json']={id:f.id,name:f.name,section:f.section,cards:f.cards.map(c=>c.id)};
  for(const c of f.cards)out[PATH+'cards/'+key(c.id)+'.json']=c;
 }
 return out;
}
function assemble(files){
 const index=files[PATH+'index.json'];if(!index||index.version!==2||!Array.isArray(index.folders))throw Error('Invalid GitHub index');
 const seen=new Set();
 const take=(kind,id)=>{
  if(typeof id!=='string'||!id||seen.has(id))throw Error('Invalid or duplicate remote ID');
  seen.add(id);const x=files[PATH+kind+'/'+key(id)+'.json'];if(!x||x.id!==id)throw Error('Missing remote entity');return x;
 };
 const folders=index.folders.map(id=>{const f=take('folders',id);if(!Array.isArray(f.cards)||!['projects','reminders'].includes(f.section)||typeof f.name!=='string')throw Error('Invalid remote folder');return {...f,cards:f.cards.map(id=>take('cards',id))}});
 if(Object.keys(files).length!==seen.size+1)throw Error('Unreferenced remote files; refusing replacement');
 for(const f of folders)for(const c of f.cards){if(typeof c.title!=='string'||typeof c.text!=='string'||typeof c.description!=='string'||typeof c.created!=='string'||typeof c.modified!=='string'||!Number.isInteger(c.rating)||c.rating<0||c.rating>5)throw Error('Invalid remote card')}
 const state={version:2,active:null,folders};
 for(const f of folders){
  if(!f.name.trim()||f.name.trim()!==f.name)throw Error('Invalid remote name');
  for(const c of f.cards){
   if(!['White','Cream','Sage','Blue','Pink','Lavender','Peach','Gray'].includes(c.color)||
      canonical(model.card(c))!==canonical(c))throw Error('Remote card cannot be read without loss');
  }
 }
 if(canonical(snapshot(state))!==canonical(files))throw Error('Unsupported remote fields');
 return state;
}
async function fingerprints(files){
 const hashes={};
 await Promise.all(Object.entries(files).map(async ([path,value])=>{
  const bytes=new TextEncoder().encode(canonical(value));
  const digest=await crypto.subtle.digest('SHA-256',bytes);
  hashes[path]=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
 }));
 return hashes;
}
function merge(base,local,remote,localHashes,remoteHashes){
 const merged={},conflicts=[];
 for(const path of new Set([...Object.keys(base),...Object.keys(local),...Object.keys(remote)])){
  const b=localHashes?base[path]:canonical(base[path]),l=localHashes?localHashes[path]:canonical(local[path]),r=remoteHashes?remoteHashes[path]:canonical(remote[path]);
  if(l===r||r===b){if(l!==undefined)merged[path]=local[path]}
  else if(l===b){if(r!==undefined)merged[path]=remote[path]}
  else conflicts.push(path);
 }
 if(!conflicts.length){try{assemble(merged)}catch{conflicts.push('Folder/card ordering or relationship conflict')}}
 return {merged,conflicts};
}
function b64(s){const bytes=new TextEncoder().encode(s);let b='';for(let i=0;i<bytes.length;i+=8192)b+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(b)}
const unb64=s=>new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g,'')),x=>x.charCodeAt(0)));
class GitHub {
 constructor(repo,token,fetcher=(...args)=>globalThis.fetch(...args)){if(!/^[\w.-]+\/[\w.-]+$/.test(repo))throw Error('Use owner/repository');this.repo=repo;this.token=token;this.fetcher=fetcher;this.branch=null}
 async req(path,method='GET',body){
  if(Date.now()<this.retryAt)throw Error('GitHub temporarily limited. Automatic retry scheduled.');
  const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),20000);
  try{const r=await this.fetcher('https://api.github.com/repos/'+this.repo+path,{method,cache:'no-store',headers:{Authorization:'Bearer '+this.token,Accept:'application/vnd.github+json','Content-Type':'application/json','X-GitHub-Api-Version':'2022-11-28'},body:body?JSON.stringify(body):undefined,signal:ctl.signal});if(r.status===429||r.status===403){
    this.retryAt=Math.max(Date.now()+Math.max(60,Number(r.headers.get('retry-after'))||0)*1000, r.headers.get('x-ratelimit-remaining')==='0'?Number(r.headers.get('x-ratelimit-reset'))*1000||0:0);
   }
   if(!r.ok)throw Error('GitHub '+r.status+' ('+method+')');return await r.json()}finally{clearTimeout(timer)}
 }
 async verify(){const repo=await this.req('');if(repo.private!==true||repo.visibility!=='private')throw Error('Refused: repository must be private');this.branch=repo.default_branch;if(!this.branch)throw Error('Initialize repository with README');return repo}
 async read(atHead=null){
  await this.verify();if(atHead&&!/^[a-f0-9]{40}$/.test(atHead))throw Error('Invalid base revision');
  const head=atHead||(await this.req('/git/ref/heads/'+encodeURIComponent(this.branch))).object.sha;
  if(this.cached?.head===head)return this.cached;
  const blobs=new Map();
  const commit=await this.req('/git/commits/'+head),tree=await this.req('/git/trees/'+commit.tree.sha+'?recursive=1');
  if(tree.truncated)throw Error('Remote tree truncated');
  const paths=tree.tree.filter(x=>x.path.startsWith(PATH)&&x.type==='blob');
  const files={};for(const p of paths){if(!/^card-editor\/(index\.json|(cards|folders)\/[a-f0-9]+\.json)$/.test(p.path))throw Error('Unexpected data path');const blob=this.blobs?.get(p.sha)||await this.req('/git/blobs/'+p.sha);blobs.set(p.sha,blob);if(blob.encoding!=='base64')throw Error('Unexpected blob encoding');files[p.path]=JSON.parse(unb64(blob.content))}
  if(paths.length)assemble(files);
  this.blobs=blobs;return this.cached={head,tree:commit.tree.sha,files};
 }
 async write(remote,files){
  assemble(files);await this.verify();
  const tree=[];
  for(const p of new Set([...Object.keys(remote.files),...Object.keys(files)])){
   if(canonical(remote.files[p])===canonical(files[p]))continue;
   if(!Object.hasOwn(files,p))tree.push({path:p,mode:'100644',type:'blob',sha:null});
   else{const blob=await this.req('/git/blobs','POST',{content:b64(JSON.stringify(files[p],null,2)),encoding:'base64'});tree.push({path:p,mode:'100644',type:'blob',sha:blob.sha})}
  }
  if(!tree.length)return remote.head;
  const t=await this.req('/git/trees','POST',{base_tree:remote.tree,tree});
  const commit=await this.req('/git/commits','POST',{message:'Card Editor data sync',tree:t.sha,parents:[remote.head]});
  await this.verify();await this.req('/git/refs/heads/'+encodeURIComponent(this.branch),'PATCH',{sha:commit.sha,force:false});
  return commit.sha;
 }
 clear(){this.token=''}
}
const api={fingerprints,canonical,snapshot,assemble,merge,GitHub,key,PATH};
if(typeof module!=='undefined')module.exports=api;else root.CardSync=api;
})(globalThis);

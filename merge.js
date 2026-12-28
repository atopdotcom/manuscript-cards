// Three-way merge helpers. Ambiguous ordering and delete/edit conflicts stop sync.
(function(root){
 'use strict';
 const canonical=x=>JSON.stringify(x,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.keys(v).sort().reduce((o,k)=>(o[k]=v[k],o),{}):v);
 const equal=(a,b)=>canonical(a)===canonical(b);
 function order(base,local,remote){
  if(equal(local,remote)||equal(remote,base))return local.slice();
  if(equal(local,base))return remote.slice();
  if(new Set([...base,...local,...remote]).size>300)throw Error('Ordering needs review');
  const ids=[...new Set([...local,...remote])].filter(id=> {
   const b=base.includes(id),l=local.includes(id),r=remote.includes(id);
   if(b&&l!==r){
    const side=l?local:remote;
    const moved=base.some(other=>other!==id&&side.includes(other)&&
     (base.indexOf(id)<base.indexOf(other))!==(side.indexOf(id)<side.indexOf(other)));
    if(moved)throw Error('Delete/move conflict');
    return false;
   }
   return true;
  });
  const edges=new Map(ids.map(id=>[id,new Set()]));
  const rel=(list,a,b)=>list.includes(a)&&list.includes(b)?list.indexOf(a)<list.indexOf(b):null;
  for(let i=0;i<ids.length;i++)for(let j=i+1;j<ids.length;j++){
   const a=ids[i],b=ids[j],old=rel(base,a,b),l=rel(local,a,b),r=rel(remote,a,b);
   let choice;
   if(l===r)choice=l;
   else if(l===null)choice=r;
   else if(r===null)choice=l;
   else if(old===l)choice=r;
   else if(old===r)choice=l;
   else throw Error('Ordering conflict');
   if(choice!==null&&choice!==undefined)edges.get(choice?a:b).add(choice?b:a);
  }
  const result=[];
  while(result.length<ids.length){
   const next=ids.filter(id=>!result.includes(id)&&!ids.some(other=>!result.includes(other)&&edges.get(other).has(id))).sort()[0];
   if(next===undefined)throw Error('Ordering cycle');
   result.push(next);
  }
  return result;
 }
 function files(base,local,remote,choices={}){
  const merged={},conflicts=[];
  function choose(key,l,r){
   if(choices[key]==='local')return l;
   if(choices[key]==='remote')return r;
   conflicts.push(key);return l;
  }
  for(const path of new Set([...Object.keys(base),...Object.keys(local),...Object.keys(remote)])){
   const b=base[path],l=local[path],r=remote[path];
   if(equal(l,r)||equal(r,b)){if(l!==undefined)merged[path]=l;continue}
   if(equal(l,b)){if(r!==undefined)merged[path]=r;continue}
   if(!b||!l||!r){const v=choose(path,l,r);if(v!==undefined)merged[path]=v;continue}
   {
    const out={};
    for(const k of new Set([...Object.keys(b),...Object.keys(l),...Object.keys(r)])){
     if(k==='modified'&&typeof l[k]==='string'&&typeof r[k]==='string'){out[k]=l[k]>r[k]?l[k]:r[k];continue}
     if((k==='folders'||k==='cards')&&[b[k],l[k],r[k]].every(Array.isArray)){
      try{out[k]=order(b[k],l[k],r[k])}catch{out[k]=choose(path+'#'+k,l[k],r[k])}continue;
     }
     if(equal(l[k],r[k])||equal(r[k],b[k]))out[k]=l[k];
     else if(equal(l[k],b[k]))out[k]=r[k];
     else out[k]=choose(path+'#'+k,l[k],r[k]);
    }
    merged[path]=out;
   }
  }
  return {merged,conflicts};
 }
 function hashed(base,local,remote,lh,rh,choices={}){
  const merged={},conflicts=[];
  for(const path of new Set([...Object.keys(base),...Object.keys(local),...Object.keys(remote)])){
   let side;
   if(lh[path]===rh[path]||rh[path]===base[path])side=local;
   else if(lh[path]===base[path])side=remote;
   else if(choices[path]==='local')side=local;
   else if(choices[path]==='remote')side=remote;
   else{conflicts.push(path);continue}
   if(Object.hasOwn(side,path))merged[path]=side[path];
  }
  return {merged,conflicts};
 }
 const api={order,files,hashed};
 if(typeof module!=='undefined')module.exports=api;else root.CardMerge=api;
})(globalThis);

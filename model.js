(function(root){
'use strict';
const iso=v=>typeof v==='string'&&Number.isFinite(Date.parse(v))?new Date(v).toISOString():null;
const now=()=>new Date().toISOString();
const ratingParts=t=>{const s=typeof t==='string'?t:'';const m=s.match(/^([★☆]{5})(?:\s+|$)/u)||s.match(/\s+([★☆]{5})$/u);return m?{title:s.slice(0,m.index)+s.slice(m.index+m[0].length),rating:[...m[1]].filter(x=>x==='★').length}:{title:s,rating:0}};
const rating=v=>Number.isInteger(v)&&v>=0&&v<=5?v:0;
const validZone=z=>{try{new Intl.DateTimeFormat('en',{timeZone:z});return typeof z==='string'&&z.length>0}catch{return false}};
const localZone=()=>Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC';
const validDate=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(d)&&Number.isFinite(Date.parse(d+'Z'))&&new Date(Date.parse(d+'Z')).toISOString().slice(0,16)===d;
function reminder(r){
 if(!r||!validDate(r.start)||!validZone(r.zone))return null;
 const unit=['once','daily','weekly','monthly','yearly'].includes(r.unit)?r.unit:'once';
 const interval=unit==='once'?1:Math.max(1,Math.min(365,Math.floor(Number(r.interval)||1)));
 return {start:r.start,zone:r.zone,unit,interval,dismissedThrough:iso(r.dismissedThrough),system:r.system===true,chat:r.chat===true};
}
function card(c,stamp=now()){
 const p=ratingParts(c.title);
 return {id:c.id,title:c.rating===undefined?p.title:String(c.title??''),description:String(c.description??''),text:String(c.text??''),color:c.color||'White',rating:c.rating===undefined?p.rating:rating(c.rating),created:iso(c.created)||stamp,modified:iso(c.modified)||iso(c.created)||stamp,closed:iso(c.closed)||(c.done===true?stamp:null),reminder:reminder(c.reminder)};
}
const done=c=>!!c.closed;
function patch(c,values,stamp=now()){
 let changed=false;for(const [key,value] of Object.entries(values)){if(JSON.stringify(c[key])!==JSON.stringify(value)){c[key]=value;changed=true}}
 if(changed)c.modified=stamp;return changed;
}
function complete(c,flag,stamp=now()){return patch(c,{closed:flag?(c.closed||stamp):null},stamp)}
function title(c){return (c.rating?'★'.repeat(c.rating)+'☆'.repeat(5-c.rating)+' ':'')+c.title}
function editorTitle(section,folder){return folder?folder.name+' Editor':section==='projects'?'Project Editor':section==='reminders'?'Reminder Editor':'Card Editor'}
function occurrenceWall(r,n){
 const base=new Date(r.start+'Z'),d=new Date(base),step=n*r.interval;
 if(r.unit==='daily'||r.unit==='weekly')d.setUTCDate(d.getUTCDate()+step*(r.unit==='weekly'?7:1));
 if(r.unit==='monthly'||r.unit==='yearly'){
  const day=d.getUTCDate();d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+step*(r.unit==='yearly'?12:1));
  const end=new Date(d);end.setUTCMonth(end.getUTCMonth()+1);end.setUTCDate(0);d.setUTCDate(Math.min(day,end.getUTCDate()));
 }
 return d.toISOString().slice(0,16);
}
function wallNumber(s,zone){
 const target=Date.parse(s+'Z');if(!Number.isFinite(target))return NaN;
 const fmt=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
 const wall=t=>{const p=Object.fromEntries(fmt.formatToParts(t).map(x=>[x.type,x.value]));return Date.parse(p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute+'Z')};
 let t=target;
 for(let i=0;i<4;i++){const delta=target-wall(t);if(!delta)return t;t+=delta}
 // A skipped DST wall time moves forward by the gap.
 return wall(t)<target?t+target-wall(t):t;
}
function next(c){
 const r=c.reminder;if(c.closed||!r)return null;
 const after=r.dismissedThrough?Date.parse(r.dismissedThrough):-Infinity;
 const at=n=>wallNumber(occurrenceWall(r,n),r.zone);
 if(at(0)>after)return new Date(at(0)).toISOString();
 if(r.unit==='once')return null;
 let lo=0,hi=1;while(at(hi)<=after&&hi<1048576){lo=hi;hi*=2}
 if(!Number.isFinite(at(hi))||at(hi)<=after)return null;
 while(hi-lo>1){const m=Math.floor((lo+hi)/2);if(at(m)<=after)lo=m;else hi=m}
 return new Date(at(hi)).toISOString();
}
function scheduled(s){return s.folders.flatMap(f=>f.cards.map(c=>({folder:f,card:c,due:next(c)}))).filter(x=>x.due).sort((a,b)=>a.due.localeCompare(b.due))}
function active(s,t=Date.now()){return scheduled(s).filter(x=>Date.parse(x.due)<=t)}
function dismiss(c,stamp=now()){if(!c.reminder||c.closed||!next(c)||Date.parse(next(c))>Date.parse(stamp))return false;return patch(c,{reminder:{...c.reminder,dismissedThrough:stamp}},stamp)}
const api={iso,now,ratingParts,rating,card,done,patch,complete,title,editorTitle,reminder,localZone,next,scheduled,active,dismiss,wallNumber,occurrenceWall};
if(typeof module!=='undefined')module.exports=api;else root.CardModel=api;
})(globalThis);

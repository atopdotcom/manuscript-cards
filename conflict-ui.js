// Ask about individual unresolved fields. All other merged changes are retained.
window.chooseCardConflicts=function(keys){
 return new Promise(resolve=>{
  const d=document.createElement('dialog'),form=document.createElement('form'),fields=[];
  const h=document.createElement('h2');h.textContent='Resolve sync conflicts';form.append(h);
  const p=document.createElement('p');p.textContent='Choose a version for each conflicting field. Other changes will be merged.';form.append(p);
  for(const key of keys){
   const label=document.createElement('label'),select=document.createElement('select');
   label.textContent=key+' ';
   for(const [value,text] of [['','Choose…'],['local','This device'],['remote','GitHub']]){
    const option=document.createElement('option');option.value=value;option.textContent=text;select.append(option);
   }
   select.required=true;label.append(select);form.append(label);fields.push([key,select]);
  }
  const submit=document.createElement('button');submit.textContent='Apply choices';submit.type='submit';
  const cancel=document.createElement('button');cancel.textContent='Cancel';cancel.type='button';cancel.onclick=()=>d.close();
  form.append(submit,cancel);d.append(form);document.body.append(d);
  let result=null;
  form.onsubmit=e=>{e.preventDefault();result=Object.fromEntries(fields.map(([k,s])=>[k,s.value]));d.close()};
  d.onclose=()=>{d.remove();resolve(result)};d.showModal();
 });
};

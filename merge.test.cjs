const test=require('node:test'),assert=require('node:assert/strict'),M=require('./merge.js');
test('independent fields merge and preserve both edits',()=>{
 const b={card:{id:'1',title:'A',text:'B',modified:'1'}};
 const l={card:{...b.card,title:'C',modified:'2'}},r={card:{...b.card,text:'D',modified:'3'}};
 assert.deepEqual(M.files(b,l,r),{merged:{card:{id:'1',title:'C',text:'D',modified:'3'}},conflicts:[]});
});
test('conflicting field choices preserve other changes',()=>{
 const b={card:{title:'A',text:'B'}},l={card:{title:'C',text:'E'}},r={card:{title:'D',text:'B'}};
 assert.deepEqual(M.files(b,l,r).conflicts,['card#title']);
 assert.deepEqual(M.files(b,l,r,{'card#title':'remote'}).merged.card,{title:'D',text:'E'});
});
test('delete and edit require a choice',()=>{
 assert.deepEqual(M.files({a:{text:'a'}},{},{a:{text:'b'}}).conflicts,['a']);
});
test('independent insertions retain order',()=>{
 const result=M.order(['a','b'],['a','x','b'],['a','y','b']);
 assert.equal(result[0],'a');assert.equal(result.at(-1),'b');assert.deepEqual(new Set(result),new Set(['a','b','x','y']));
});
test('conflicting reorder fails safely',()=>{
 assert.throws(()=>M.order(['a','b','c'],['b','a','c'],['a','c','b']));
});
test('legacy hash baseline resolves one file without losing other changes',()=>{
 const b={a:'ha',b:'hb'},l={a:{text:'local'},b:{text:'new'}},r={a:{text:'remote'},b:{text:'old'}};
 const lh={a:'la',b:'new'},rh={a:'ra',b:'hb'};
 assert.deepEqual(M.hashed(b,l,r,lh,rh).conflicts,['a']);
 assert.deepEqual(M.hashed(b,l,r,lh,rh,{a:'remote'}).merged,{a:r.a,b:l.b});
});

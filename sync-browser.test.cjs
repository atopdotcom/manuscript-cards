'use strict';
// Chromium integration with an isolated, synthetic GitHub REST implementation.
const assert=require('node:assert/strict'),{chromium}=require('playwright');
const url=process.env.CARD_EDITOR_TEST_URL||'http://127.0.0.1:8777/';
const token='synthetic-test-token';
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 const blobs=new Map(),trees=new Map([['tree-0',{}]]),commits=new Map([['commit-0','tree-0']]),requests=[];
 let head='commit-0',n=0;
 async function mock(route){
  const req=route.request(),method=req.method(),path=new URL(req.url()).pathname,auth=req.headers().authorization;
  const root='/repos/test/private',suffix=path.slice(root.length);
  const headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'GET,POST,PATCH,OPTIONS'};
  function reply(status,data){return route.fulfill({status,headers,contentType:'application/json',body:JSON.stringify(data)})}
  if(method==='OPTIONS')return reply(200,{});
  if(!path.startsWith(root)||auth!=='Bearer '+token)return reply(401,{});
  requests.push([method,suffix]);const body=req.postDataJSON();
  if(suffix==='')return reply(200,{private:true,visibility:'private',default_branch:'main'});
  if(method==='GET'&&suffix==='/git/ref/heads/main')return reply(200,{object:{sha:head}});
  if(method==='GET'&&suffix.startsWith('/git/commits/'))return reply(200,{tree:{sha:commits.get(suffix.split('/').at(-1))}});
  if(method==='GET'&&suffix.startsWith('/git/trees/'))return reply(200,{tree:Object.entries(trees.get(suffix.split('/').at(-1))).map(([path,sha])=>({path,sha,type:'blob'})),truncated:false});
  if(method==='GET'&&suffix.startsWith('/git/blobs/'))return reply(200,{encoding:'base64',content:blobs.get(suffix.split('/').at(-1))});
  if(method==='POST'&&suffix==='/git/blobs'){const sha='blob-'+ ++n;blobs.set(sha,body.content);return reply(201,{sha})}
  if(method==='POST'&&suffix==='/git/trees'){const sha='tree-'+ ++n,t={...trees.get(body.base_tree)};for(const e of body.tree){if(e.sha===null)delete t[e.path];else t[e.path]=e.sha}trees.set(sha,t);return reply(201,{sha})}
  if(method==='POST'&&suffix==='/git/commits'){assert.deepEqual(body.parents,[head]);const sha='commit-'+ ++n;commits.set(sha,body.tree);return reply(201,{sha})}
  if(method==='PATCH'&&suffix==='/git/refs/heads/main'){assert.equal(body.force,false);head=body.sha;return reply(200,{object:{sha:head}})}
  return reply(404,{});
 }
 async function createPage(clockTime){const ctx=await browser.newContext({serviceWorkers:'block',timezoneId:'America/Vancouver'});await ctx.route('https://api.github.com/**',mock);const p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(String(e)));if(clockTime)await p.clock.install({time:new Date(clockTime)});await p.goto(url);await p.locator('#allCards').waitFor();return {ctx,p,errors}}
 async function settings(p,t){await p.locator('#settingsOpen').click();await p.locator('#repoInput').fill('test/private');await p.locator('#tokenInput').fill(t);await p.locator('#connectSync').click()}
 async function synced(p){await p.waitForFunction(()=>document.getElementById('saveStatus').textContent==='All changes synced');assert.equal(await p.locator('#tokenInput').inputValue(),'');assert.match(await p.locator('#lastSync').innerText(),/Last Successful Sync: (?!Never)/)}
 try{
  const {ctx,p,errors}=await createPage();
  await p.locator('#folderList .folder-row').filter({hasText:'My Reminders'}).click();
  await p.locator('#addCard').click();await p.locator('#cardTitle').fill('Synthetic reminder');await p.locator('#reminderEnabled').check();await p.locator('#reminderStart').fill('2028-01-01T09:00');await p.locator('#saveCloseCard').click();
  assert.equal(await p.locator('#activeCount').innerText(),'1');assert.equal(await p.locator('#activeCount.due-count').count(),0);
  await p.locator('#addCard').click();await p.locator('#cardTitle').fill('Synthetic future');await p.locator('#reminderEnabled').check();await p.locator('#reminderStart').fill('2029-01-01T09:00');await p.locator('#saveCloseCard').click();
  assert.equal(await p.locator('#activeCount').innerText(),'2');assert.equal(await p.locator('#activeCount.due-count').count(),0);
  await settings(p,'invalid-synthetic');await p.waitForFunction(()=>document.getElementById('syncDetails').textContent.includes('GitHub 401'));
  assert.equal(await p.locator('#tokenInput').inputValue(),'invalid-synthetic');assert.equal(head,'commit-0');
  await p.locator('#tokenInput').fill(token);await p.locator('#connectSync').click();await synced(p);assert.notEqual(head,'commit-0');
  assert.ok(requests.some(([m,path])=>m==='PATCH'&&path==='/git/refs/heads/main'));
  assert.ok(!(await p.evaluate(()=>JSON.stringify(localStorage))).includes(token));
  const scheduledAt=Date.parse(await p.locator('.card').filter({hasText:'Synthetic reminder'}).locator('.reminder-badge').getAttribute('data-due'));
  assert.ok(Number.isFinite(scheduledAt));await ctx.close();
  const second=await createPage(new Date(scheduledAt-30000).toISOString());await settings(second.p,token);await synced(second.p);
  assert.equal(await second.p.locator('#activeCount').innerText(),'2');assert.equal(await second.p.locator('#activeCount.due-count').count(),0);
  assert.equal(await second.p.locator('#cardGrid .card h3').filter({hasText:'Synthetic reminder'}).innerText(),'Synthetic reminder');
  await second.p.locator('#settingsDialog .close-dialog').click();
  // Advance real browser clock across a due date; no card edits required.
  await second.p.clock.fastForward(42000);
  assert.equal(await second.p.locator('#activeCount').innerText(),'2');assert.equal(await second.p.locator('#activeCount.due-count').count(),1);
  assert.equal(await second.p.locator('.reminder-badge.reminder-due').innerText(),'Due');
  await second.p.locator('#activeReminders').click();assert.match(await second.p.locator('#remindersList .reminder-due').innerText(),/Due:/);
  await second.p.locator('#remindersList article').filter({hasText:'Synthetic reminder'}).locator('button').filter({hasText:'Dismiss'}).click();
  assert.equal(await second.p.locator('#activeCount').innerText(),'1');assert.equal(await second.p.locator('#activeCount.due-count').count(),0);
  assert.deepEqual(errors,[]);assert.deepEqual(second.errors,[]);await second.ctx.close();
  console.log('PASS: Chromium native fetch, rejected token retained, successful auth clears token, private mock GitHub push/pull, no token in localStorage, scheduled-to-due clock transition, red badge and one-time dismissal.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

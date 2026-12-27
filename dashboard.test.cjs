'use strict';
// Run against a local static server: CARD_EDITOR_TEST_URL=http://127.0.0.1:8777/ node dashboard.test.cjs
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const url=process.env.CARD_EDITOR_TEST_URL||'http://127.0.0.1:8777/';
(async()=>{
 const browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
 try{
  const ctx=await browser.newContext({viewport:{width:1440,height:1000},timezoneId:'America/Vancouver',acceptDownloads:true});
  const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(String(e)));
  page.on('dialog',d=>d.accept());
  await page.goto(url);await page.locator('#allCards').waitFor();
  assert.equal(await page.locator('#editorBrand').innerText(),'Card Editor');
  await page.locator('#newFolder').click();await page.locator('#folderName').fill('Synthetic project');await page.locator('#folderForm button[type=submit]').click();
  assert.equal(await page.locator('#editorBrand').innerText(),'Synthetic project Editor');
  await page.locator('#addCard').click();
  await page.locator('#cardTitle').fill('Check equipment');
  await page.locator('#cardDescription').fill('Regular check of equipment.');
  await page.locator('#cardText').fill('Inspect cables and connections.\nVerify settings.\nClean equipment if needed.');
  await page.locator('[data-rating="3"]').click();
  await page.locator('#reminderEnabled').check();
  await page.locator('#reminderStart').fill('2027-01-10T09:00');
  await page.locator('#reminderUnit').selectOption('weekly');await page.locator('#reminderInterval').fill('2');await page.locator('#reminderInterval').blur();
  await page.locator('#reminderChat').check();
  assert.match(await page.locator('#reminderNext').innerText(),/2027/);
  assert.equal(await page.locator('#activeCount').innerText(),'1');assert.equal(await page.locator('#activeCount.due-count').count(),0);
  assert.equal(await page.locator('#cardRating [aria-pressed=true]').getAttribute('data-rating'),'3');
  assert.notEqual(await page.locator('#cardId').innerText(),'');
  assert.ok(await page.locator('#allCards').isVisible());
  let original=await page.locator('#createdDate').innerText();
  if(process.env.CARD_EDITOR_SCREENSHOT)await page.screenshot({path:process.env.CARD_EDITOR_SCREENSHOT,fullPage:true});
  await page.locator('#cardDone').check();assert.notEqual(await page.locator('#closedDate').innerText(),'Not closed');
  assert.equal(await page.locator('#completedCount').innerText(),'1');assert.match(await page.locator('#reminderNext').innerText(),/closed/);
  await page.locator('#cardDone').uncheck();assert.equal(await page.locator('#closedDate').innerText(),'Not closed');assert.equal(await page.locator('#createdDate').innerText(),original);
  await page.locator('#saveCloseCard').click();await page.locator('#editorDialog').waitFor({state:'hidden'});assert.equal(await page.locator('#cardGrid .card').count(),1);
  await page.locator('#openCards').click();assert.equal(await page.locator('#cardGrid .card').count(),1);
  await page.locator('#completedCards').click();assert.equal(await page.locator('#cardGrid .card').count(),0);
  await page.locator('#allCards').click();await page.locator('#cardGrid .card').click();
  assert.equal(await page.locator('#cardTitle').inputValue(),'Check equipment');
  assert.equal(await page.locator('#reminderInterval').inputValue(),'2');
  assert.equal(await page.locator('#reminderChat').isChecked(),true);
  // Navigate directly while a card is open. The saved card must not be modified.
  await page.locator('#folderList .folder-row').filter({hasText:'My Reminders'}).click();await page.locator('#editorDialog').waitFor({state:'hidden'});
  assert.equal(await page.locator('#editorBrand').innerText(),'My Reminders Editor');
  await page.locator('#activeReminders').click();assert.match(await page.locator('#remindersList').innerText(),/Check equipment/);
  await page.locator('#remindersList button').filter({hasText:'Open card'}).click();
  assert.equal(await page.locator('#cardTitle').inputValue(),'Check equipment');
  // Due badge and dismissal (synthetic date in the past).
  await page.locator('#reminderStart').fill('2020-01-01T09:00');
  assert.equal(await page.locator('#activeCount').innerText(),'1');assert.equal(await page.locator('#activeCount.due-count').count(),1);
  await page.locator('#dismissReminder').click();assert.equal(await page.locator('#activeCount').innerText(),'1');assert.equal(await page.locator('#activeCount.due-count').count(),0);
  await page.locator('#saveCloseCard').click();await page.locator('#editorDialog').waitFor({state:'hidden'});
  const download=page.waitForEvent('download');await page.locator('#backupButton').click();assert.match((await download).suggestedFilename(),/card-editor-backup/);
  await page.reload();await page.locator('#cardGrid .card').waitFor();await page.locator('#cardGrid .card').click();
  assert.equal(await page.locator('#cardTitle').inputValue(),'Check equipment');
  assert.equal(await page.locator('#reminderInterval').inputValue(),'2');
  // Desktop and narrow touch layouts must not overflow horizontally.
  for(const [w,h] of [[1440,1000],[1024,768],[768,1024],[390,844]]){
   await page.setViewportSize({width:w,height:h});await page.waitForTimeout(100);
   const sizes=await page.evaluate(()=>({scroll:document.documentElement.scrollWidth,client:document.documentElement.clientWidth}));
   assert.ok(sizes.scroll<=sizes.client+2,JSON.stringify({w,...sizes}));
   assert.ok(await page.locator('#saveCloseCard').isVisible());
   if(w===390&&process.env.CARD_EDITOR_MOBILE_SCREENSHOT)await page.screenshot({path:process.env.CARD_EDITOR_MOBILE_SCREENSHOT,fullPage:true});
  }
  assert.deepEqual(errors,[]);await ctx.close();console.log('PASS: real Chromium card editor, navigation, counts, dates, recurrence, dismissal, backup, reload, 4 viewport widths; no JS errors.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

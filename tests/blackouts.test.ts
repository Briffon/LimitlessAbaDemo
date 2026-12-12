import {verifyRuntimeIdentity} from './runtime-identity.ts';
import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {DatabaseSync} from 'node:sqlite';
import {createApp} from '../apps/api/src/app.ts';
import {createScheduleStore} from '../apps/api/src/schedule.ts';
import {createServer} from 'vite';
import {chromium} from '@playwright/test';

test('employees and managers review blackouts and employee-approved exemptions',async()=>{
 verifyRuntimeIdentity();
 const browser=await chromium.launch({headless:true}),db=new DatabaseSync(':memory:');
 createScheduleStore(db); // Isolate this request workflow from seeded demo examples.
 const server=createApp(db).listen(0,'127.0.0.1');await new Promise<void>(r=>server.once('listening',r));
 const addr=server.address();if(!addr||typeof addr==='string')throw Error('API unavailable');
 const vite=await createServer({configFile:'apps/web/vite.config.ts',root:'apps/web',server:{host:'127.0.0.1',port:0,proxy:{'/api':'http://127.0.0.1:'+addr.port}}});
 await vite.listen();const ui=vite.httpServer!.address();if(!ui||typeof ui==='string')throw Error('UI unavailable');
 const page=await browser.newPage({viewport:{width:390,height:844}});
 async function login(name:string){await page.getByLabel('Username').fill(name);await page.getByLabel('Password',{exact:true}).fill('demo123');await page.getByRole('button',{name:'Sign in'}).click();await page.getByRole('button',{name:'Unavailability'}).waitFor()}
 async function signout(){await page.getByRole('button',{name:'Sign out'}).click();await page.getByLabel('Username').waitFor()}
 try{
  await page.goto('http://127.0.0.1:'+ui.port);await login('maya');
  await page.getByRole('button',{name:'Unavailability'}).click();
  let dialog=page.locator('.unavailability-page');await dialog.waitFor();assert.equal(await page.getByRole('heading',{name:'Unavailability',exact:true}).count(),1);assert.equal(await page.getByRole('dialog',{name:'Availability restrictions'}).count(),0);
  await dialog.getByLabel('Effective from').fill('2028-01-03');await dialog.getByLabel('Mon',{exact:true}).check();
  await dialog.getByLabel('All day').uncheck();
  await dialog.getByLabel('From',{exact:true}).fill('19:00');await dialog.getByLabel('Until',{exact:true}).fill('20:00');
  await dialog.getByRole('button',{name:'Submit request'}).click();
  await dialog.getByText('pending',{exact:true}).waitFor();
  await dialog.getByRole('link',{name:'← Schedule'}).click();await signout();
  await login('admin');await page.getByRole('button',{name:'Unavailability'}).click();
  dialog=page.locator('.unavailability-page');await dialog.getByRole('button',{name:'Approve'}).click();await dialog.getByText('approved',{exact:true}).first().waitFor();await dialog.getByRole('link',{name:'← Schedule'}).click();
  await page.getByRole('button',{name:/^Choose week:/}).click();await page.getByRole('dialog',{name:'Calendar'}).getByLabel('Go to date').fill('2028-01-03');await page.getByRole('button',{name:'Close calendar'}).click();
  await page.getByRole('button',{name:/^Filters/}).click();await page.getByRole('dialog',{name:'Filters'}).getByLabel('RBT',{exact:true}).selectOption('Maya Chen');await page.getByRole('button',{name:'Done'}).click();
  await page.getByText('Unavailability this week').waitFor();assert.match(await page.locator('.weekly-rbt-summary .filtered-blackouts').innerText(),/Every Mon.*7:00p.*8:00p/);
  await page.getByRole('button',{name:'Previous week'}).click();
  await page.getByText('No unavailable days this week.').waitFor();
  assert.match(await page.locator('.weekly-rbt-summary .filtered-blackouts').innerText(),/Next Mon, Jan 3, 2028.*Every Mon.*7:00p.*8:00p .*Starts Jan 3, 2028.*No end date/);
  await page.getByRole('button',{name:'Next week'}).click();
  await page.getByText('No unavailable days this week.').waitFor({state:'hidden'});
  assert.ok(await page.locator('.weekly-rbt-summary .weekly-total-value').isVisible());
  for(const width of [320,390,800,1440]){await page.setViewportSize({width,height:844});const sizes=await page.evaluate(()=>({width:document.documentElement.scrollWidth,viewport:innerWidth}));assert.ok(sizes.width<=sizes.viewport+1,JSON.stringify(sizes));assert.ok(await page.locator('.weekly-rbt-summary .filtered-blackouts').isVisible())}
  await page.setViewportSize({width:390,height:844});
  await page.getByRole('button',{name:'View all restrictions'}).click();await page.getByRole('heading',{name:'Recurring unavailability',exact:true}).waitFor();assert.match(await page.locator('.unavailability-page').innerText(),/Starts Jan 3, 2028.*No end date/);
  for(const width of [320,390,800,1440]){await page.setViewportSize({width,height:844});const sizes=await page.evaluate(()=>({width:document.documentElement.scrollWidth,viewport:innerWidth}));assert.ok(sizes.width<=sizes.viewport+1,JSON.stringify(sizes));if(process.env.DEMO_SCREENSHOT&&width===390)await page.screenshot({path:process.env.DEMO_SCREENSHOT,fullPage:true})}
  await page.reload();await page.getByRole('heading',{name:'Unavailability',exact:true}).waitFor();assert.match(page.url(),/#unavailability$/);await page.setViewportSize({width:390,height:844});await page.getByRole('link',{name:'← Schedule'}).click();
  await page.getByRole('button',{name:'Add session',exact:true}).click();
  let edit=page.getByRole('dialog',{name:'Add a session'});
  await edit.getByLabel('Date',{exact:true}).fill('2028-01-03');
  await edit.getByLabel('Start time').fill('19:00');await edit.getByLabel('End time').fill('20:00');await edit.getByLabel('Assigned RBT').selectOption('Maya Chen');
  await edit.getByText(/has an approved availability restriction/).waitFor();
  assert.match(await edit.innerText(),/Available alternatives:/);
  await edit.getByRole('button',{name:'Request exemption'}).click();
  await edit.getByText(/Exemption requested/).waitFor();await edit.getByRole('button',{name:'Cancel',exact:true}).click();await signout();
  await login('maya');await page.getByRole('button',{name:'Unavailability'}).click();dialog=page.locator('.unavailability-page');await dialog.getByRole('button',{name:'Approve'}).click();await dialog.getByRole('link',{name:'← Schedule'}).click();await signout();
  await login('admin');await page.getByRole('button',{name:'Add session',exact:true}).click();edit=page.getByRole('dialog',{name:'Add a session'});
  await edit.getByLabel('Date',{exact:true}).fill('2028-01-03');await edit.getByLabel('Start time').fill('19:00');await edit.getByLabel('End time').fill('20:00');await edit.getByLabel('Assigned RBT').selectOption('Maya Chen');
  await edit.getByRole('button',{name:'Save session'}).click();await edit.waitFor({state:'hidden'});
  assert.equal(await page.getByRole('dialog',{name:'Add a session'}).count(),0);
 }finally{await browser.close();await vite.close();await new Promise<void>(r=>server.close(()=>r()));db.close()}
});

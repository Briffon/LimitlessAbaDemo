import {verifyRuntimeIdentity} from './runtime-identity.ts';
import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {DatabaseSync} from 'node:sqlite';
import {createApp} from '../apps/api/src/app.ts';
import {createScheduleStore} from '../apps/api/src/schedule.ts';
import {createServer} from 'vite';
import {chromium} from '@playwright/test';

test('time-off requests reach managers and approved days block session assignments',async()=>{
 verifyRuntimeIdentity();
 const browser=await chromium.launch({headless:true}),db=new DatabaseSync(':memory:');createScheduleStore(db); // Isolate this workflow from seeded demo examples.
 const server=createApp(db).listen(0,'127.0.0.1');await new Promise<void>(r=>server.once('listening',r));
 const addr=server.address();if(!addr||typeof addr==='string')throw Error('API unavailable');
 const vite=await createServer({configFile:'apps/web/vite.config.ts',root:'apps/web',server:{host:'127.0.0.1',port:0,proxy:{'/api':'http://127.0.0.1:'+addr.port}}});await vite.listen();
 const ui=vite.httpServer!.address();if(!ui||typeof ui==='string')throw Error('UI unavailable');
 const page=await browser.newPage({viewport:{width:390,height:844}});
 async function login(name:string){await page.getByLabel('Username').fill(name);await page.getByLabel('Password',{exact:true}).fill('demo123');await page.getByRole('button',{name:'Sign in'}).click();await page.getByRole('button',{name:'Time off'}).waitFor()}
 async function signout(){await page.getByRole('button',{name:'Sign out'}).click();await page.getByLabel('Username').waitFor()}
 try{
  await page.goto('http://127.0.0.1:'+ui.port);await login('maya');
  await page.getByRole('button',{name:'Unavailability'}).click();await page.getByRole('heading',{name:'Request recurring unavailable time'}).waitFor();
  await page.getByRole('button',{name:'Time off'}).click();await page.getByLabel('Time-off type').selectOption('UTO');await page.getByLabel('First day').fill('2028-01-03');await page.getByLabel('Last day').fill('2028-01-03');await page.getByLabel('Note (optional)').fill('Fictional example');
  await page.getByRole('button',{name:'Send request'}).click();await page.getByText('Request sent to management for review.').waitFor();await signout();
  await login('admin');await page.locator('.nav-badge').waitFor();await page.getByRole('button',{name:/Time off/}).click();await page.getByRole('heading',{name:'Time off',exact:true}).waitFor();await page.locator('.unavailability-page').getByText('Maya Chen',{exact:true}).waitFor();await page.getByText('UTO',{exact:true}).waitFor();
  for(const width of [320,390,800,1440]){await page.setViewportSize({width,height:844});const v=await page.evaluate(()=>({w:document.documentElement.scrollWidth,v:innerWidth}));assert.ok(v.w<=v.v+1,JSON.stringify(v))}
  await page.setViewportSize({width:390,height:844});if(process.env.DEMO_SCREENSHOT)await page.screenshot({path:process.env.DEMO_SCREENSHOT,fullPage:true});await page.getByRole('button',{name:'Approve',exact:true}).click();await page.getByText('Request approved.').waitFor();await page.getByRole('link',{name:'← Schedule'}).click();await page.getByRole('button',{name:'Add session',exact:true}).click();
  const modal=page.getByRole('dialog',{name:'Add a session'});await modal.getByLabel('Date',{exact:true}).fill('2028-01-03');await modal.getByLabel('Start time').fill('19:00');await modal.getByLabel('End time').fill('20:00');await modal.getByLabel('Assigned RBT').selectOption('Maya Chen');
  await modal.getByText('Maya Chen has approved time off.').waitFor();assert.equal(await modal.getByRole('button',{name:'Request exemption'}).count(),0);
  await modal.getByRole('button',{name:'Save session'}).click();await modal.getByText(/approved time off on this date/).waitFor();await modal.getByRole('button',{name:'Cancel',exact:true}).click();await signout();
  await login('maya');await page.getByRole('button',{name:'Time off'}).click();await page.getByText('approved',{exact:true}).waitFor();
 }finally{await browser.close();await vite.close();await new Promise<void>(r=>server.close(()=>r()));db.close()}
});

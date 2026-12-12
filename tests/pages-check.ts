import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import express from 'express';
import {chromium} from '@playwright/test';

test('static Pages demo works without an API server and persists fictional edits locally',async()=>{
 const app=express();app.use('/limitless-ai-demo-pages',express.static('apps/web/dist'));
 const server=app.listen(0,'127.0.0.1');await new Promise<void>(r=>server.once('listening',r));
 const addr=server.address();if(!addr||typeof addr==='string')throw Error('missing port');
 const browser=await chromium.launch({headless:true}),page=await browser.newPage({viewport:{width:390,height:844}}),errors:string[]=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('request',r=>{if(new URL(r.url()).pathname.startsWith('/api/'))errors.push('Unexpected API network request')});
 const signIn=async(name:string)=>{await page.getByLabel('Username').fill(name);await page.getByLabel('Password',{exact:true}).fill('demo123');await page.getByRole('button',{name:'Sign in'}).click();await page.getByRole('button',{name:'Time off'}).waitFor()};
 try{
  await page.goto('http://127.0.0.1:'+addr.port+'/limitless-ai-demo-pages/');
  await page.getByLabel('Choose a demo account').waitFor({timeout:30000});
  assert.match(await page.locator('.login-help').innerText(),/browser-only demo/);
  await signIn('maya');await page.getByRole('button',{name:'Time off'}).click();
  await page.getByLabel('First day').fill('2030-01-07');await page.getByLabel('Last day').fill('2030-01-07');await page.getByRole('button',{name:'Send request'}).click();await page.getByText('Request sent to management for review.').waitFor();
  await page.getByRole('button',{name:'Sign out'}).click();await page.getByLabel('Username').waitFor();await signIn('admin');
  await page.locator('.nav-badge').waitFor();await page.getByRole('button',{name:/Time off/}).click();await page.getByRole('button',{name:'Approve',exact:true}).click();await page.getByText('Request approved.').waitFor();
  await page.reload();await page.getByRole('heading',{name:'Time off',exact:true}).waitFor();await page.getByText('approved',{exact:true}).waitFor();
  await page.getByRole('link',{name:'← Schedule'}).click();await page.getByRole('button',{name:'Add session',exact:true}).click();const dialog=page.getByRole('dialog',{name:'Add a session'});
  await dialog.getByLabel('Date',{exact:true}).fill('2030-01-07');await dialog.getByLabel('Start time').fill('19:00');await dialog.getByLabel('End time').fill('20:00');await dialog.getByLabel('Assigned RBT').selectOption('Maya Chen');await dialog.getByText('Maya Chen has approved time off.').waitFor();
  await dialog.getByRole('button',{name:'Close dialog'}).click();
  await page.getByRole('button',{name:'Coverage Center'}).click();await page.getByRole('heading',{name:'Coverage Center'}).waitFor();
  const appointments=page.getByLabel('Appointment',{exact:true});await appointments.locator('option').nth(1).waitFor({state:'attached'});await appointments.selectOption({index:1});
  const replacements=page.getByLabel('Replacement');await replacements.locator('option').nth(1).waitFor({state:'attached'});await replacements.selectOption({index:1});
  await page.getByRole('button',{name:'Preview change'}).click();await page.getByRole('heading',{name:'Change preview'}).waitFor();await page.getByRole('button',{name:'Approve and apply'}).click();await page.getByText('Change applied. You can undo it from history.').waitFor();await page.getByRole('button',{name:'Undo'}).click();await page.getByText('Change undone.').waitFor();
  await page.getByLabel('Week containing date').fill('2026-12-07');await page.getByText('Prepare a callout for one or more days').click();await page.locator('details').filter({hasText:'Prepare a callout for one or more days'}).locator('select').selectOption({label:'Maya Chen'});await page.getByLabel('First day',{exact:true}).fill('2026-12-07');await page.getByLabel('Last day',{exact:true}).fill('2026-12-11');await page.getByRole('button',{name:'Prepare callout draft'}).click();await page.getByRole('heading',{name:'Multi-appointment draft'}).waitFor();await page.getByRole('button',{name:'Preview draft'}).click();await page.getByRole('heading',{name:'Change preview'}).waitFor();await page.getByRole('button',{name:'Approve and apply'}).click();await page.getByText('Change applied. You can undo it from history.').waitFor();
  page.once('dialog',dialog=>dialog.accept());await page.getByRole('button',{name:'Reset demo'}).click();await page.getByText('Demo reset to the fictional baseline.').waitFor();await page.getByText('No coverage changes yet.').waitFor();await page.reload();await page.getByRole('heading',{name:'Coverage Center'}).waitFor();await page.getByText('No coverage changes yet.').waitFor();
  const restoredAppointments=page.getByLabel('Appointment',{exact:true});await restoredAppointments.locator('option').nth(1).waitFor({state:'attached'});await restoredAppointments.selectOption({index:1});await page.getByLabel('Coverage action').selectOption('cancel');await page.getByRole('button',{name:'Preview change'}).click();await page.getByRole('heading',{name:'Change preview'}).waitFor();await page.getByRole('button',{name:'Approve and apply'}).click();await page.getByText('Change applied. You can undo it from history.').waitFor();
  await page.getByText('Demonstration scenarios').click();await page.getByLabel('Scenario',{exact:true}).selectOption('intake');page.once('dialog',dialog=>dialog.accept());await page.getByRole('button',{name:'Start scenario'}).click();await page.getByText('Scenario ready: select a qualified therapist for the intake. Other occurrences remain unassigned.').waitFor();await page.getByText('Eligibility and ranking details').click();await page.getByText(/Missing qualifications/).first().waitFor();
  await page.getByLabel('Scenario',{exact:true}).selectOption('split');page.once('dialog',dialog=>dialog.accept());await page.getByRole('button',{name:'Start scenario'}).click();await page.getByText('Scenario ready: preview the proposed partial-session split.').waitFor();await page.getByRole('button',{name:'Preview change'}).click();await page.getByRole('heading',{name:'Change preview'}).waitFor();await page.getByRole('button',{name:'Approve and apply'}).click();await page.getByText('Change applied. You can undo it from history.').waitFor();await page.getByRole('button',{name:'Undo'}).click();await page.getByText('Change undone.').waitFor();
  for(const [choice,description] of [['losthours','Scenario ready: Lily canceled two appointments; Avery lost six hours.'],['hours','wants additional hours.'],['pto','Scenario ready: Avery has a pending three-day PTO request.']]){await page.getByLabel('Scenario',{exact:true}).selectOption(choice);page.once('dialog',dialog=>dialog.accept());await page.getByRole('button',{name:'Start scenario'}).click();await page.getByText(description,{exact:false}).waitFor()}
  assert.deepEqual(errors,[]);
 }finally{await browser.close();await new Promise<void>(r=>server.close(()=>r()))}
});

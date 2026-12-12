import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createScheduleStore} from './schedule.ts';
import {demoEmployees,eligibilityReasons} from './demo-profiles.ts';
test('intake qualifications and client-specific restrictions apply to schedule saves',()=>{
 const db=new DatabaseSync(':memory:'),store=createScheduleStore(db);const base={date:'2027-01-04',start:'19:00',end:'20:00',bcba:'Dr. Elena Rivera',client:'Intake: River F.',location:'North Clinic',status:'scheduled' as const};
 assert.match(eligibilityReasons('Maya Chen',base.client).join(' '),/Client-specific restriction/);assert.throws(()=>store.save({...base,rbt:'Maya Chen'}),/not eligible/);
 const missing=demoEmployees().find(p=>!p.qualifications.includes('behavior-support')&&p.name!=='Maya Chen')!;assert.throws(()=>store.save({...base,rbt:missing.name}),/Missing qualifications/);
 const qualified=demoEmployees().find(p=>p.qualifications.includes('behavior-support')&&p.name!=='Maya Chen')!;assert.equal(store.save({...base,rbt:qualified.name}).rbt,qualified.name);db.close();
});

test('normal schedule editor rejects assignments exceeding a weekly maximum',()=>{
 const db=new DatabaseSync(':memory:'),store=createScheduleStore(db);store.list('2026-12-07');assert.throws(()=>store.save({date:'2026-12-12',start:'07:00',end:'19:00',rbt:'Maya Chen',bcba:'Dr. Elena Rivera',client:'Fictional overtime case',location:'North Clinic',status:'scheduled'}),/maximum weekly hours/);db.close();
});

test('an appointment outside configured employee hours is rejected',()=>{
 const db=new DatabaseSync(':memory:'),store=createScheduleStore(db);assert.throws(()=>store.save({date:'2026-12-07',start:'02:00',end:'03:00',rbt:'Maya Chen',bcba:'Dr. Elena Rivera',client:'Fictional early case',location:'North Clinic',status:'scheduled'}),/outside configured availability/);db.close();
});

test('a supervising clinician must have the fictional BCBA qualification',()=>{
 const db=new DatabaseSync(':memory:'),store=createScheduleStore(db);assert.throws(()=>store.save({date:'2026-12-07',start:'19:00',end:'20:00',rbt:null,bcba:'Maya Chen',client:'Fictional supervision test',location:'North Clinic',status:'coverage'}),/qualified demo BCBA/);db.close();
});

test('unassigned visits must be marked as needing coverage',()=>{
 const db=new DatabaseSync(':memory:'),store=createScheduleStore(db),input={date:'2026-12-07',start:'19:00',end:'20:00',rbt:null,bcba:'Dr. Elena Rivera',client:'Fictional unassigned',location:'North Clinic',status:'scheduled' as const};assert.throws(()=>store.save(input),/mark the appointment as needing coverage/);assert.equal(store.save({...input,status:'coverage'}).status,'coverage');db.close();
});

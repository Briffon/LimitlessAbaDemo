import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {DatabaseSync} from 'node:sqlite';
import {createScheduleStore} from './schedule.ts';
import {seedRestrictionExamples} from './restriction-demo.ts';

test('recurring rules enforce weekdays, time windows, end dates and date-specific employee exemptions',()=>{
 const db=new DatabaseSync(':memory:');
 try{
  const s=createScheduleStore(db),employee='Maya Chen';
  const id=s.blackouts.requestRestriction({startDate:'2028-01-03',endDate:'2028-01-31',weekdays:[1,3],start:'15:00',end:'23:59'},employee);
  const blocked=(date:string,start:string,end:string)=>s.blackouts.blocked({employee,date,start,end});
  assert.equal(blocked('2028-01-03','15:00','16:00'),false,'pending does not restrict');
  s.blackouts.reviewRestriction(id,'approved');
  assert.equal(blocked('2028-01-03','14:00','15:00'),false);
  assert.equal(blocked('2028-01-03','14:00','16:00'),true);
  assert.equal(blocked('2028-01-05','16:00','17:00'),true);
  assert.equal(blocked('2028-01-10','16:00','17:00'),true,'recurs next week');
  assert.equal(blocked('2028-01-04','16:00','17:00'),false,'different day');
  assert.equal(blocked('2028-02-02','16:00','17:00'),false,'after end date');
  const ex=s.blackouts.requestExemption({date:'2028-01-03',start:'15:00',end:'16:00'},employee,'admin');
  s.blackouts.reviewExemption(ex,employee,'approved');
  assert.equal(blocked('2028-01-03','15:00','16:00'),false);
  assert.equal(blocked('2028-01-03','15:00','17:00'),true,'partial exemption is not enough');
  assert.equal(blocked('2028-01-10','15:00','16:00'),true,'exception applies to one date');
  assert.throws(()=>s.save({date:'2028-01-10',start:'15:00',end:'16:00',rbt:employee,bcba:'Dr. Elena Rivera',client:'Demo',location:'Clinic',status:'scheduled'}),/restriction/);
  const denied=s.blackouts.requestRestriction({startDate:'2028-01-03',weekdays:[2],start:'00:00',end:'23:59'},'Jordan Ellis');
  s.blackouts.reviewRestriction(denied,'denied');
  assert.equal(s.blackouts.blocked({employee:'Jordan Ellis',date:'2028-01-04',start:'09:00',end:'12:00'}),false);
 }finally{db.close()}
});

test('approval checks existing future assignments, and newly generated weeks do not schedule restricted staff',()=>{
 const db=new DatabaseSync(':memory:');
 try{
  const s=createScheduleStore(db);
  s.list('2026-01-05');
  const id=s.blackouts.requestRestriction({startDate:'2026-01-05',weekdays:[1],start:'09:00',end:'11:00'},'Maya Chen');
  assert.throws(()=>s.blackouts.reviewRestriction(id,'approved'),/Existing scheduled sessions/);
  const future=s.blackouts.requestRestriction({startDate:'2026-02-02',weekdays:[1],start:'09:00',end:'11:00'},'Maya Chen');
  s.blackouts.reviewRestriction(future,'approved');
  const session=s.list('2026-02-02').find(x=>x.client==='Oliver W.'&&x.date==='2026-02-02'&&x.start==='09:00')!;
  assert.equal(session.rbt,null);assert.equal(session.status,'coverage');
  const bcba=s.blackouts.requestRestriction({startDate:'2026-02-09',weekdays:[1],start:'09:00',end:'11:00'},'Dr. Elena Rivera');
  s.blackouts.reviewRestriction(bcba,'approved');
  const b=s.list('2026-02-09').find(x=>x.client==='Oliver W.'&&x.date==='2026-02-09'&&x.start==='09:00')!;
  assert.equal(b.bcba,'');assert.equal(b.status,'coverage');
 }finally{db.close()}
});

test('fictional recurring examples are idempotent and do not change existing schedules',()=>{
 const db=new DatabaseSync(':memory:');
 try{
  const s=createScheduleStore(db),before=s.list('2026-12-12');
  const examples=seedRestrictionExamples(db,'2026-12-12');
  assert.equal(examples.length,2);assert.deepEqual(s.list('2026-12-12'),before);
  assert.deepEqual(seedRestrictionExamples(db,'2026-12-12'),[]);
  for(const x of examples)assert.equal((s.blackouts.list() as unknown as {restrictions:{employee:string;status:string}[]}).restrictions.find(r=>r.employee===x.employee)?.status,'approved');
 }finally{db.close()}
});

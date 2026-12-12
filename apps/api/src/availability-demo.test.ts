import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {DatabaseSync} from 'node:sqlite';
import {createScheduleStore} from './schedule.ts';
import {seedAvailabilityDistribution} from './availability-demo.ts';
import {fictionalRbtNames,fictionalBcbaNames} from './demo-data.ts';

test('sample availability covers about one quarter without altering schedules or approving requests',()=>{
 const db=new DatabaseSync(':memory:');
 try{
  const store=createScheduleStore(db),today='2026-12-12';
  const before=store.list(today);
  const pending=store.blackouts.requestRestriction({startDate:today,weekdays:[2],start:'09:00',end:'12:00'},'Maya Chen');
  const examples=seedAvailabilityDistribution(db,today);
  const target=Math.round(new Set([...fictionalRbtNames,...fictionalBcbaNames]).size/4);
  assert.equal(examples.length,target);
  assert.equal(new Set(examples.map(x=>x.employee)).size,target);
  assert.ok(new Set(examples.map(x=>JSON.stringify(x.weekdays)+x.start+x.end)).size>5);
  assert.deepEqual(store.list(today),before);
  assert.equal((db.prepare('SELECT status FROM availability_restrictions WHERE id=?').get(pending) as {status:string}).status,'pending');
  for(const item of examples){
   const existing=db.prepare("SELECT date FROM schedule_sessions WHERE (rbt=? OR bcba=?) AND date>=? AND status!='canceled' AND start<? AND end>?").all(item.employee,item.employee,item.startDate,item.end,item.start) as {date:string}[];
   assert.equal(existing.some(x=>item.weekdays.includes(new Date(x.date+'T00:00:00Z').getUTCDay())),false);
  }
  assert.deepEqual(seedAvailabilityDistribution(db,today),[]);
 }finally{db.close()}
});

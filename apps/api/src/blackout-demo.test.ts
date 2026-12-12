import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {DatabaseSync} from 'node:sqlite';
import {seedDemoBlackouts} from './blackout-demo.ts';
import {createScheduleStore} from './schedule.ts';

test('sample blackouts preserve requests and schedules and are seeded once',()=>{
 const db=new DatabaseSync(':memory:');
 try{
  const store=createScheduleStore(db);
  store.list('2026-12-12');
  const before=JSON.stringify(store.list('2026-12-12'));
  const existing=store.blackouts.request({date:'2026-12-12',start:'09:00',end:'12:00'},'Maya Chen');
  const samples=seedDemoBlackouts(db,'2026-12-12');
  assert.equal(samples.length,4);
  assert.equal(JSON.stringify(store.list('2026-12-12')),before);
  assert.equal((db.prepare('SELECT status FROM blackouts WHERE id=?').get(existing) as {status:string}).status,'pending');
  for(const sample of samples){assert.equal(store.blackouts.occupied(sample),false);assert.equal(store.blackouts.blocked(sample),true)}
  assert.deepEqual(seedDemoBlackouts(db,'2026-12-12'),[]);
  assert.equal(Number((db.prepare('SELECT COUNT(*) n FROM blackouts').get() as {n:number}).n),5);
 }finally{db.close()}
});

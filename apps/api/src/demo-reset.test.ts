import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createScheduleStore} from './schedule.ts';
import {createCoverageService} from './coverage-service.ts';
import {resetDemo} from './demo-reset.ts';
test('reset restores a reproducible five-week fictional baseline and preserves unrelated tables',()=>{
 const target=new DatabaseSync(':memory:'),fresh=new DatabaseSync(':memory:'),store=createScheduleStore(target);createCoverageService(target,store);target.exec('CREATE TABLE legacy(value TEXT); INSERT INTO legacy VALUES (\'preserved\')');
 resetDemo(target,fresh,'2026-12-07');const original=store.list('2026-12-07');assert.equal((target.prepare('SELECT COUNT(*) n FROM schedule_weeks').get() as {n:number}).n,5);assert.equal((target.prepare("SELECT COUNT(*) n FROM schedule_sessions WHERE client='Intake: River F.' AND rbt IS NULL").get() as {n:number}).n,10);assert.equal((target.prepare('SELECT value FROM legacy').get() as {value:string}).value,'preserved');
 const s=original[0];store.save({...s,status:'canceled'},s.id);const fresh2=new DatabaseSync(':memory:');resetDemo(target,fresh2,'2026-12-07');assert.deepEqual(store.list('2026-12-07'),original);assert.equal((target.prepare('SELECT value FROM legacy').get() as {value:string}).value,'preserved');target.close();fresh.close();fresh2.close();
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {addDays,createScheduleStore,duration,mondayOf} from './schedule.ts';
import {breaksSatisfied} from './break-policy.ts';
import {demoEmployees} from './demo-profiles.ts';
test('five consecutive generated weeks are reproducible and free of employee and client overlaps',()=>{
 function generate(){const db=new DatabaseSync(':memory:'),store=createScheduleStore(db),rows=Array.from({length:5},(_,i)=>store.list(addDays('2026-12-07',7*i))).flat();db.close();return rows}
 const rows=generate();assert.deepEqual(rows,generate());assert.equal(rows[0].date,'2026-12-07');assert.ok(rows.at(-1)!.date>='2027-01-06');assert.ok(new Set(rows.map(s=>s.client)).size>=50);assert.ok(new Set(rows.map(s=>s.rbt).filter(Boolean)).size>=35);
 for(const employee of demoEmployees())for(let week=0;week<5;week++){const start=addDays('2026-12-07',7*week);const hours=rows.filter(s=>s.rbt===employee.name&&s.status!=='canceled'&&mondayOf(s.date)===start).reduce((n,s)=>n+duration(s.start,s.end),0);assert.ok(hours<=employee.maxHours,`${employee.name} exceeds the configured maximum`)}
 for(const employee of demoEmployees())for(const date of new Set(rows.map(s=>s.date))){const day=rows.filter(s=>s.rbt===employee.name&&s.date===date&&s.status!=='canceled');assert.ok(breaksSatisfied(day),`${employee.name} requires a break on ${date}`)}
 for(let i=0;i<rows.length;i++)for(let j=i+1;j<rows.length;j++){const a=rows[i],b=rows[j];if(a.date!==b.date||a.status==='canceled'||b.status==='canceled'||a.start>=b.end||a.end<=b.start)continue;assert.ok(!a.rbt||a.rbt!==b.rbt,`RBT conflict ${a.id}/${b.id}`);assert.notEqual(a.client,b.client,`Client conflict ${a.id}/${b.id}`)}
});

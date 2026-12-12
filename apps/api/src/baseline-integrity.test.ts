import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {addDays,createScheduleStore,duration} from './schedule.ts';
import {createCoverageService} from './coverage-service.ts';
import {resetDemo} from './demo-reset.ts';
import {demoEmployees,demoStaff,eligibilityReasons} from './demo-profiles.ts';
import {isAvailable} from './availability-policy.ts';
import {breaksSatisfied} from './break-policy.ts';

test('reset baseline satisfies eligibility, conflicts, leave, absences and weekly policies over five weeks',()=>{
 const db=new DatabaseSync(':memory:'),fresh=new DatabaseSync(':memory:'),store=createScheduleStore(db),coverage=createCoverageService(db,store);resetDemo(db,fresh,'2026-12-07');const employees=demoEmployees(),staff=demoStaff();
 for(let i=0;i<5;i++){
  const week=addDays('2026-12-07',i*7),visits=store.list(week),activities=coverage.activities(week),active=visits.filter(v=>v.status!=='canceled');
  for(const v of active){assert.ok(!db.prepare('SELECT 1 FROM client_absences WHERE client=? AND start_date<=? AND end_date>=?').get(v.client,v.date,v.date));if(v.status==='scheduled')assert.ok(v.rbt&&v.bcba);if(v.rbt){const employee=employees.find(e=>e.name===v.rbt);assert.ok(employee);assert.ok(isAvailable(employee,v.date,v.start,v.end));assert.deepEqual(eligibilityReasons(v.rbt,v.client),[]);assert.equal(store.timeOff.onLeave(v.rbt,v.date),false);assert.equal(store.blackouts.blocked({employee:v.rbt,date:v.date,start:v.start,end:v.end}),false)}if(v.bcba){assert.ok(staff.some(s=>s.name===v.bcba&&s.qualifications.includes('BCBA')));assert.equal(store.timeOff.onLeave(v.bcba,v.date),false);assert.equal(store.blackouts.blocked({employee:v.bcba,date:v.date,start:v.start,end:v.end}),false)}}
  for(let a=0;a<active.length;a++)for(let b=a+1;b<active.length;b++){const x=active[a],y=active[b];if(x.date!==y.date||x.start>=y.end||x.end<=y.start)continue;assert.ok(!x.rbt||x.rbt!==y.rbt,`RBT overlap ${x.id}/${y.id}`);assert.notEqual(x.client,y.client,`Client overlap ${x.id}/${y.id}`)}
  for(const employee of staff){const sessions=active.filter(v=>v.rbt===employee.name),paid=activities.filter(a=>a.employee===employee.name&&a.kind!=='break');const total=[...sessions,...paid].reduce((n,v)=>n+duration(v.start,v.end),0);assert.ok(total<=employee.maxHours,`${employee.name} exceeds maximum`);for(let day=0;day<7;day++){const date=addDays(week,day);assert.ok(breaksSatisfied([...sessions,...paid].filter(v=>v.date===date)),`${employee.name} requires a break on ${date}`)}}
 }
 db.close();fresh.close();
});

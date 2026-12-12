import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createScheduleStore} from './schedule.ts';
import {createCoverageService} from './coverage-service.ts';
import {resetDemo} from './demo-reset.ts';
test('staff activities are seeded, count paid hours and block overlapping coverage',()=>{
 const db=new DatabaseSync(':memory:'),fresh=new DatabaseSync(':memory:'),store=createScheduleStore(db),svc=createCoverageService(db,store);resetDemo(db,fresh,'2026-12-07');const activities=svc.activities('2026-12-07');assert.ok(activities.some(a=>a.kind==='admin'));assert.ok(activities.some(a=>a.kind==='break'));assert.ok(activities.some(a=>a.kind==='supervision'));
 const admin=activities.find(a=>a.kind==='admin')!,created=store.save({date:admin.date,start:admin.start,end:admin.end,rbt:null,bcba:'Dr. Elena Rivera',client:'Fictional activity test',location:'North Clinic',status:'coverage'});const candidate=svc.recommendations(created.id).candidates.find(c=>c.employee===admin.employee)!;assert.equal(candidate.eligible,false);assert.match(candidate.reasons.join(' '),/admin activity/);assert.throws(()=>store.save({...created,rbt:admin.employee}),/staff activity/);const metrics=svc.metrics(admin.date);assert.ok(metrics.adminHours>0);assert.equal(metrics.totalHours,metrics.directHours+metrics.adminHours+metrics.supervisionHours);db.close();fresh.close();
});

test('administrative time can be reviewed, removed and restored safely',()=>{
 const db=new DatabaseSync(':memory:'),fresh=new DatabaseSync(':memory:'),store=createScheduleStore(db),svc=createCoverageService(db,store);resetDemo(db,fresh,'2026-12-07');const admin=svc.activities('2026-12-07').find(a=>a.kind==='admin')!;
 const input={date:admin.date,start:admin.start,end:admin.end,rbt:null,bcba:'Dr. Elena Rivera',client:'Fictional coverage test',location:'North Clinic',status:'coverage' as const},visit=store.save(input);
 svc.removeActivity(admin,false);assert.ok(svc.activities(admin.date).some(a=>a.id===admin.id));const result=svc.removeActivity(admin,true) as {id:number};assert.equal(svc.recommendations(visit.id).candidates.find(c=>c.employee===admin.employee)!.eligible,true);
 store.save({...input,rbt:admin.employee,status:'scheduled'},visit.id);assert.throws(()=>svc.undo(result.id),/cannot restore/);store.save(input,visit.id);svc.undo(result.id);assert.ok(svc.activities(admin.date).some(a=>a.id===admin.id));db.close();fresh.close();
});

test('five-week seeded activities do not conflict with schedules, approved leave or restrictions',()=>{
 const db=new DatabaseSync(':memory:'),fresh=new DatabaseSync(':memory:'),store=createScheduleStore(db),svc=createCoverageService(db,store);resetDemo(db,fresh,'2026-12-07');
 for(const week of ['2026-12-07','2026-12-14','2026-12-21','2026-12-28','2027-01-04']){const visits=store.list(week),activities=svc.activities(week);for(const a of activities){assert.equal(store.timeOff.onLeave(a.employee,a.date),false);assert.equal(store.blackouts.blocked(a),false);assert.ok(!visits.some(v=>v.status!=='canceled'&&v.date===a.date&&(v.rbt===a.employee||v.bcba===a.employee)&&v.start<a.end&&v.end>a.start),`conflict for ${a.employee} on ${a.date}`);assert.ok(!activities.some(b=>b.id!==a.id&&b.employee===a.employee&&b.date===a.date&&b.start<a.end&&b.end>a.start))}}
 db.close();fresh.close();
});

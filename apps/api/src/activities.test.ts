import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createScheduleStore} from './schedule.ts';
import {createCoverageService} from './coverage-service.ts';
import {resetDemo} from './demo-reset.ts';
test('staff activities are seeded, count paid hours and block overlapping coverage',()=>{
 const db=new DatabaseSync(':memory:'),fresh=new DatabaseSync(':memory:'),store=createScheduleStore(db),svc=createCoverageService(db,store);resetDemo(db,fresh,'2026-12-07');const activities=svc.activities('2026-12-07');assert.ok(activities.some(a=>a.kind==='admin'));assert.ok(activities.some(a=>a.kind==='break'));assert.ok(activities.some(a=>a.kind==='supervision'));
 const admin=activities.find(a=>a.kind==='admin'&&a.employee==='Thora Easton')!,created=store.save({date:admin.date,start:admin.start,end:admin.end,rbt:null,bcba:'Dr. Elena Rivera',client:'Fictional activity test',location:'North Clinic',status:'coverage'});const candidate=svc.recommendations(created.id).candidates.find(c=>c.employee===admin.employee)!;assert.equal(candidate.eligible,false);assert.match(candidate.reasons.join(' '),/admin activity/);assert.throws(()=>store.save({...created,rbt:admin.employee}),/staff activity/);const metrics=svc.metrics(admin.date);assert.ok(metrics.adminHours>0);assert.equal(metrics.totalHours,metrics.directHours+metrics.adminHours+metrics.supervisionHours);db.close();fresh.close();
});

test('administrative time can be reviewed, removed and restored safely',()=>{
 const db=new DatabaseSync(':memory:'),fresh=new DatabaseSync(':memory:'),store=createScheduleStore(db),svc=createCoverageService(db,store);resetDemo(db,fresh,'2026-12-07');const admin=svc.activities('2026-12-07').find(a=>a.kind==='admin'&&a.employee==='Thora Easton')!;
 const input={date:admin.date,start:admin.start,end:admin.end,rbt:null,bcba:'Dr. Elena Rivera',client:'Fictional coverage test',location:'North Clinic',status:'coverage' as const},visit=store.save(input);
 svc.removeActivity(admin,false);assert.ok(svc.activities(admin.date).some(a=>a.id===admin.id));const result=svc.removeActivity(admin,true) as {id:number};assert.equal(svc.recommendations(visit.id).candidates.find(c=>c.employee===admin.employee)!.eligible,true);
 store.save({...input,rbt:admin.employee,status:'scheduled'},visit.id);assert.throws(()=>svc.undo(result.id),/cannot restore/);store.save(input,visit.id);svc.undo(result.id);assert.ok(svc.activities(admin.date).some(a=>a.id===admin.id));db.close();fresh.close();
});

test('five-week seeded activities do not conflict with schedules, approved leave or restrictions',()=>{
 const db=new DatabaseSync(':memory:'),fresh=new DatabaseSync(':memory:'),store=createScheduleStore(db),svc=createCoverageService(db,store);resetDemo(db,fresh,'2026-12-07');
 for(const week of ['2026-12-07','2026-12-14','2026-12-21','2026-12-28','2027-01-04']){const visits=store.list(week),activities=svc.activities(week);for(const a of activities){assert.equal(store.timeOff.onLeave(a.employee,a.date),false);assert.equal(store.blackouts.blocked(a),false);if(a.sessionId){const linked=visits.find(v=>v.id===a.sessionId);assert.ok(linked&&linked.client===a.client&&linked.bcba===a.employee&&linked.rbt&&linked.start<=a.start&&linked.end>=a.end,'supervision must be compatible with its linked visit');assert.ok(!visits.some(v=>v.status!=='canceled'&&v.date===a.date&&v.rbt===a.employee&&v.start<a.end&&v.end>a.start))}else assert.ok(!visits.some(v=>v.status!=='canceled'&&v.date===a.date&&(v.rbt===a.employee||v.bcba===a.employee)&&v.start<a.end&&v.end>a.start),`conflict for ${a.employee} on ${a.date}`);assert.ok(!activities.some(b=>b.id!==a.id&&b.employee===a.employee&&b.date===a.date&&b.start<a.end&&b.end>a.start))}}
 db.close();fresh.close();
});

test('linked supervision prevents incompatible edits and can be removed and restored safely',()=>{
 const db=new DatabaseSync(':memory:'),fresh=new DatabaseSync(':memory:'),store=createScheduleStore(db),svc=createCoverageService(db,store);resetDemo(db,fresh,'2026-12-07');const supervision=svc.activities('2026-12-07').find(a=>a.kind==='supervision'&&a.sessionId)!;assert.ok(supervision);const visit=store.list(supervision.date).find(s=>s.id===supervision.sessionId)!;
 assert.throws(()=>store.save({...visit,status:'canceled'},visit.id),/linked supervision/);assert.throws(()=>store.remove(visit.id),/linked supervision/);const removed=svc.removeActivity(supervision,true) as {id:number};store.save({...visit,status:'canceled'},visit.id);assert.throws(()=>svc.undo(removed.id),/linked appointment changed/);store.save(visit,visit.id);svc.undo(removed.id);assert.ok(svc.activities(supervision.date).some(a=>a.id===supervision.id));db.close();fresh.close();
});

test('existing staff activity tables migrate without losing records',()=>{
 const db=new DatabaseSync(':memory:');db.exec("CREATE TABLE staff_activities(id INTEGER PRIMARY KEY,date TEXT NOT NULL,start TEXT NOT NULL,end TEXT NOT NULL,employee TEXT NOT NULL,kind TEXT NOT NULL,label TEXT NOT NULL); INSERT INTO staff_activities(date,start,end,employee,kind,label) VALUES('2026-12-07','18:00','19:00','Thora Easton','admin','Existing fictional record')");const store=createScheduleStore(db),svc=createCoverageService(db,store),activity=svc.activities('2026-12-07')[0];assert.equal(activity.label,'Existing fictional record');assert.equal(activity.client,null);assert.equal(activity.sessionId,null);db.close();
});

test('linked supervision and its visit can be reassigned and undone atomically',()=>{
 const db=new DatabaseSync(':memory:'),fresh=new DatabaseSync(':memory:'),store=createScheduleStore(db),svc=createCoverageService(db,store);resetDemo(db,fresh,'2026-12-07');const original=svc.activities('2026-12-07').find(a=>a.kind==='supervision'&&a.sessionId)!,result=svc.supervisionCandidates(original.id),candidate=result.candidates.find(c=>c.eligible)!;assert.ok(candidate);assert.ok(result.candidates.some(c=>!c.eligible&&c.employee===original.employee));
 const change={before:original,replacement:candidate.employee},preview=svc.reassignSupervision(change,false);assert.equal(store.list(original.date).find(v=>v.id===original.sessionId)!.bcba,original.employee);const saved=svc.reassignSupervision(change,true,preview.token) as {id:number};assert.equal(svc.activities(original.date).find(a=>a.id===original.id)!.employee,candidate.employee);assert.equal(store.list(original.date).find(v=>v.id===original.sessionId)!.bcba,candidate.employee);svc.undo(saved.id);assert.deepEqual(svc.activities(original.date).find(a=>a.id===original.id),original);assert.equal(store.list(original.date).find(v=>v.id===original.sessionId)!.bcba,original.employee);db.close();fresh.close();
});

test('supervision preview becomes stale when a scheduling policy changes',()=>{
 const db=new DatabaseSync(':memory:'),fresh=new DatabaseSync(':memory:'),store=createScheduleStore(db),svc=createCoverageService(db,store);resetDemo(db,fresh,'2026-12-07');const event=svc.activities('2026-12-07').find(a=>a.sessionId)!,candidate=svc.supervisionCandidates(event.id).candidates.find(c=>c.eligible)!,input={before:event,replacement:candidate.employee},preview=svc.reassignSupervision(input,false);svc.setWeights({...svc.weights(),deficit:3});assert.throws(()=>svc.reassignSupervision(input,true,preview.token),/changed/);assert.deepEqual(svc.activities(event.date).find(a=>a.id===event.id),event);db.close();fresh.close();
});

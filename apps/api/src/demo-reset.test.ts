import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createScheduleStore} from './schedule.ts';
import {createCoverageService} from './coverage-service.ts';
import {createCoverageService as service} from './coverage-service.ts';
import {resetDemo} from './demo-reset.ts';
test('reset restores a reproducible five-week fictional baseline and preserves unrelated tables',()=>{
 const target=new DatabaseSync(':memory:'),fresh=new DatabaseSync(':memory:'),store=createScheduleStore(target),coverage=createCoverageService(target,store);coverage.setWeights({...coverage.weights(),deficit:19});target.exec('CREATE TABLE legacy(value TEXT); INSERT INTO legacy VALUES (\'preserved\')');
 resetDemo(target,fresh,'2026-12-07');assert.equal(coverage.weights().deficit,1);assert.equal(coverage.metrics('2026-12-07').clients.find(c=>c.name==='Intake: River F.')?.hours,0);const original=store.list('2026-12-07');assert.ok(store.timeOff.list().some(r=>r.status==='approved'&&r.kind==='UTO'));assert.ok(store.timeOff.list().some(r=>r.status==='pending'&&r.kind==='PTO'));assert.equal((target.prepare('SELECT COUNT(*) n FROM schedule_weeks').get() as {n:number}).n,5);assert.equal((target.prepare("SELECT COUNT(*) n FROM schedule_sessions WHERE client='Intake: River F.' AND rbt IS NULL AND template_id IS NOT NULL").get() as {n:number}).n,10);assert.equal(store.list('2027-01-11').filter(v=>v.client==='Intake: River F.'&&!v.rbt&&v.templateId).length,2);assert.equal((target.prepare('SELECT value FROM legacy').get() as {value:string}).value,'preserved');
 const intake=original.find(v=>v.client==='Intake: River F.')!;target.prepare('INSERT INTO recurring_assignments(template_id,effective_date,employee) VALUES(?,?,?)').run(intake.templateId!,intake.date,'Maya Chen');
 target.prepare('INSERT INTO recurring_patterns(template_id,effective_week,weekday,start,end) VALUES(?,?,?,?,?)').run(intake.templateId!,'2026-12-07',2,'17:30','18:30');
 const s=original.find(v=>!coverage.activities(v.date).some(a=>a.sessionId===v.id))!;store.save({...s,status:'canceled'},s.id);const fresh2=new DatabaseSync(':memory:');resetDemo(target,fresh2,'2026-12-07');assert.equal((target.prepare('SELECT COUNT(*) n FROM recurring_assignments').get() as {n:number}).n,0);assert.equal((target.prepare('SELECT COUNT(*) n FROM recurring_patterns').get() as {n:number}).n,0);assert.deepEqual(store.list('2026-12-07'),original);assert.equal((target.prepare('SELECT value FROM legacy').get() as {value:string}).value,'preserved');target.close();fresh.close();fresh2.close();
});

test('Saturday shortage has no morning candidates and can be rescheduled later',()=>{
 const target=new DatabaseSync(':memory:'),fresh=new DatabaseSync(':memory:'),store=createScheduleStore(target),coverage=service(target,store);resetDemo(target,fresh,'2026-12-07','saturday');const session=store.list('2026-12-07').find(s=>s.client==='Saturday: Shortage')!;assert.equal(coverage.recommendations(session.id).candidates.filter(c=>c.eligible).length,0);
 const {id,templateId,...input}=session;store.save({...input,start:'13:00',end:'15:00'},id);assert.ok(coverage.recommendations(id).candidates.some(c=>c.eligible));target.close();fresh.close();
});

test('fictional employee-granted exception permits only its specified period',()=>{
 const target=new DatabaseSync(':memory:'),fresh=new DatabaseSync(':memory:'),store=createScheduleStore(target),coverage=service(target,store);resetDemo(target,fresh,'2026-12-07','exception');const visit=store.list('2026-12-07').find(s=>s.client==='Exception: Rowan F.')!;assert.equal(coverage.recommendations(visit.id).candidates.find(c=>c.employee==='Arden Vale')!.eligible,true);target.exec('DELETE FROM blackout_exemptions');assert.equal(coverage.recommendations(visit.id).candidates.find(c=>c.employee==='Arden Vale')!.eligible,false);target.close();fresh.close();
});

test('overtime scenario has eligible overtime and non-overtime alternatives in both Saturday parities',()=>{
 for(const date of ['2026-12-07','2026-12-14']){const target=new DatabaseSync(':memory:'),fresh=new DatabaseSync(':memory:'),store=createScheduleStore(target),svc=service(target,store);resetDemo(target,fresh,date);const visit=store.list(date).find(v=>v.client==='Overtime: River F.')!,candidates=svc.recommendations(visit.id).candidates;assert.ok(candidates.some(c=>c.eligible&&c.projectedHours>40));assert.ok(candidates.some(c=>c.eligible&&c.projectedHours<=40));target.close();fresh.close()}
});

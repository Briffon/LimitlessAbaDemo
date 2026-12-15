import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {addDays,createScheduleStore,type Session} from './schedule.ts';
import {createCoverageService} from './coverage-service.ts';
const input=(s:Session)=>({date:s.date,start:s.start,end:s.end,rbt:s.rbt,bcba:s.bcba,client:s.client,location:s.location,status:s.status});
test('coverage batch applies atomically and can be undone',()=>{
 const db=new DatabaseSync(':memory:'),store=createScheduleStore(db),svc=createCoverageService(db,store),sessions=store.list('2026-12-07');
 const a=sessions.find(x=>x.rbt&&x.status==='scheduled')!;
 const changes=[{id:a.id,before:a,after:{...input(a),rbt:null,status:'coverage' as const}}];
 const result=svc.apply(changes);assert.equal(store.list(a.date).find(x=>x.id===a.id)!.rbt,null);svc.undo(result.id);assert.deepEqual(store.list(a.date).find(x=>x.id===a.id),a);assert.throws(()=>svc.undo(result.id));db.close();
});
test('failed batch rolls back every change and stale previews fail',()=>{
 const db=new DatabaseSync(':memory:'),store=createScheduleStore(db),svc=createCoverageService(db,store),sessions=store.list('2026-12-07');
 const a=sessions.find(x=>x.rbt&&x.status==='scheduled')!,b=sessions.find(x=>x.date===a.date&&x.id!==a.id&&x.status==='scheduled')!;
 const changes=[{id:a.id,before:a,after:{...input(a),rbt:null,status:'coverage' as const}},{id:b.id,before:b,after:{...input(b),start:'18:00',end:'09:00'}}];
 assert.throws(()=>svc.apply(changes));assert.deepEqual(store.list(a.date).find(x=>x.id===a.id),a);assert.equal(svc.history().length,0);
 store.save({...input(a),rbt:null,status:'coverage'},a.id);assert.throws(()=>svc.preview(changes),/changed/);db.close();
});
test('client overlap is rejected on save',()=>{
 const db=new DatabaseSync(':memory:'),store=createScheduleStore(db),a=store.list('2026-12-07').find(x=>x.rbt)!;
 assert.throws(()=>store.save({...input(a),rbt:null,status:'coverage'}),/client already has an overlapping/);db.close();
});

test('preview runs validation without mutating state',()=>{
 const db=new DatabaseSync(':memory:'),store=createScheduleStore(db),svc=createCoverageService(db,store),a=store.list('2026-12-07').find(x=>x.rbt)!;
 const valid=[{id:a.id,before:a,after:{...input(a),rbt:null,status:'coverage' as const}}];svc.preview(valid);assert.deepEqual(store.list(a.date).find(x=>x.id===a.id),a);assert.equal(svc.history().length,0);
 const invalid=[{id:a.id,before:a,after:{...input(a),start:'18:00',end:'09:00'}}];assert.throws(()=>svc.preview(invalid));assert.deepEqual(store.list(a.date).find(x=>x.id===a.id),a);db.close();
});

test('multi-appointment callout applies and rolls back as one history item',()=>{
 const db=new DatabaseSync(':memory:'),store=createScheduleStore(db),svc=createCoverageService(db,store),rows=store.list('2026-12-07').filter(x=>x.rbt==='Maya Chen'&&x.status==='scheduled').slice(0,3);assert.equal(rows.length,3);
 const changes=rows.map(before=>({id:before.id,before,after:{...input(before),rbt:null,status:'coverage' as const}}));const preview=svc.preview(changes);assert.equal(preview.remainingGaps,3);assert.ok(preview.remainingGapsTotal>=3);const applied=svc.apply(changes);assert.equal(svc.history().length,1);assert.ok(rows.every(row=>store.list(row.date).find(s=>s.id===row.id)!.rbt===null));svc.undo(applied.id);assert.ok(rows.every(row=>store.list(row.date).find(s=>s.id===row.id)!.rbt===row.rbt));db.close();
});

test('simultaneous appointment swaps validate against the final batch and undo atomically',()=>{
 const db=new DatabaseSync(':memory:'),store=createScheduleStore(db),svc=createCoverageService(db,store),rows=store.list('2026-12-07').filter(x=>x.rbt&&x.status==='scheduled');
 const a=rows.find(x=>rows.some(y=>y.id!==x.id&&y.date===x.date&&y.start===x.start&&y.end===x.end&&y.rbt!==x.rbt))!;const b=rows.find(y=>y.id!==a.id&&y.date===a.date&&y.start===a.start&&y.end===a.end&&y.rbt!==a.rbt)!;
 const changes=[{id:a.id,before:a,after:{...input(a),rbt:b.rbt}},{id:b.id,before:b,after:{...input(b),rbt:a.rbt}}];svc.preview(changes);const result=svc.apply(changes);assert.equal(store.list(a.date).find(s=>s.id===a.id)!.rbt,b.rbt);svc.undo(result.id);assert.equal(store.list(a.date).find(s=>s.id===a.id)!.rbt,a.rbt);db.close();
});

test('cancellation and a date change show weekly hour effects and undo',()=>{
 const db=new DatabaseSync(':memory:'),store=createScheduleStore(db),svc=createCoverageService(db,store),a=store.list('2026-12-07').find(x=>x.rbt==='Maya Chen'&&x.date==='2026-12-07')!;
 const initial=svc.metrics(a.date);assert.ok(initial.employees.some(e=>e.employment==='part-time'&&e.contracted!==e.target));assert.ok(initial.clients.every(c=>!!c.authorized&&c.authorized>=c.requested!));const cancel=[{id:a.id,before:a,after:{...input(a),status:'canceled' as const}}];const preview=svc.preview(cancel);assert.ok(preview.weeklyHours.find(x=>x.employee===a.rbt)!.after<preview.weeklyHours.find(x=>x.employee===a.rbt)!.before);const result=svc.apply(cancel);assert.ok(svc.metrics(a.date).assignedHours<initial.assignedHours);assert.ok(svc.metrics(a.date).canceledHours>initial.canceledHours);svc.undo(result.id);assert.equal(svc.metrics(a.date).assignedHours,initial.assignedHours);
 const move=[{id:a.id,before:a,after:{...input(a),date:'2026-12-12',start:'18:00',end:'20:00'}}];const moved=svc.apply(move);assert.equal(store.list('2026-12-07').find(x=>x.id===a.id)!.date,'2026-12-12');svc.undo(moved.id);assert.deepEqual(store.list(a.date).find(x=>x.id===a.id),a);db.close();
});

test('partial coverage splits atomically and undo restores the original occurrence',()=>{
 const db=new DatabaseSync(':memory:'),store=createScheduleStore(db),svc=createCoverageService(db,store),before=store.list('2026-12-07').find(x=>x.rbt==='Maya Chen'&&x.date==='2026-12-07')!;
 const second=svc.recommendations(before.id).candidates.find(c=>c.eligible&&c.employee!==before.rbt)!.employee,input={before,splitTime:'10:00',first:before.rbt!,second};
 svc.split(input,false);assert.deepEqual(store.list(before.date).find(x=>x.id===before.id),before);const result=svc.split(input,true) as {id:number};const visits=store.list(before.date).filter(s=>s.client===before.client&&s.start>=before.start&&s.end<=before.end);assert.equal(visits.length,2);assert.equal(visits[0].end,visits[1].start);svc.undo(result.id);assert.deepEqual(store.list(before.date).find(x=>x.id===before.id),before);assert.equal(store.list(before.date).filter(s=>s.client===before.client&&s.start>=before.start&&s.end<=before.end).length,1);db.close();
});

test('moving selected recurring occurrences leaves unrelated appointments unchanged',()=>{
 const db=new DatabaseSync(':memory:'),store=createScheduleStore(db),svc=createCoverageService(db,store),weeks=Array.from({length:5},(_,i)=>store.list(addDays('2026-12-07',7*i))),target=weeks[0].find(s=>s.rbt==='Maya Chen'&&s.date==='2026-12-07')!,rows=weeks.flat(),selected=rows.filter(s=>s.templateId===target.templateId),other=rows.find(s=>s.id!==target.id&&s.templateId!==target.templateId)!;
 const changes=selected.map(before=>({id:before.id,before,after:{...input(before),start:'19:00',end:'21:00'}}));assert.equal(changes.length,5);const applied=svc.apply(changes);assert.deepEqual(store.list(other.date).find(s=>s.id===other.id),other);svc.undo(applied.id);assert.deepEqual(store.list(target.date).find(s=>s.id===target.id),target);db.close();
});

test('new appointment preview, approval and undo are transactional',()=>{
 const db=new DatabaseSync(':memory:'),store=createScheduleStore(db),svc=createCoverageService(db,store),before=store.list('2026-12-07').length,input={date:'2026-12-12',start:'19:00',end:'20:00',rbt:'Maya Chen',bcba:'Dr. Elena Rivera',client:'Fictional new client',location:'North Clinic',status:'scheduled' as const};
 svc.createAppointment(input,false);assert.equal(store.list(input.date).length,before);const applied=svc.createAppointment(input,true) as {id:number};assert.equal(store.list(input.date).length,before+1);svc.undo(applied.id);assert.equal(store.list(input.date).length,before);db.close();
});

test('remove and undo preserves the original ID and template',()=>{
 const db=new DatabaseSync(':memory:'),store=createScheduleStore(db),svc=createCoverageService(db,store),before=store.list('2026-12-07')[0];svc.deleteAppointment(before,false);assert.deepEqual(store.list(before.date).find(x=>x.id===before.id),before);const result=svc.deleteAppointment(before,true) as {id:number};assert.equal(store.list(before.date).find(x=>x.id===before.id),undefined);svc.undo(result.id);assert.deepEqual(store.list(before.date).find(x=>x.id===before.id),before);db.close();
});

test('ranking preferences persist, validate and never override hard eligibility',()=>{
 const db=new DatabaseSync(':memory:'),store=createScheduleStore(db),svc=createCoverageService(db,store),saved=svc.setWeights({...svc.weights(),familiarity:0,deficit:20});assert.equal(saved.deficit,20);assert.equal(createCoverageService(db,store).weights().deficit,20);assert.throws(()=>svc.setWeights({...saved,deficit:21}),/0 to 20/);assert.equal(svc.weights().deficit,20);
 const input={date:'2026-12-19',start:'19:00',end:'20:00',rbt:null,bcba:'Dr. Elena Rivera',client:'Fictional preferences',location:'North Clinic',status:'coverage' as const},visit=store.save(input);assert.equal(svc.recommendations(visit.id).candidates.find(c=>c.employee==='Arden Vale')!.eligible,false);db.close();
});

test('multiweek metrics sum individual weeks without treating the period as one overtime week',()=>{
 const db=new DatabaseSync(':memory:'),store=createScheduleStore(db),svc=createCoverageService(db,store),weeks=Array.from({length:4},(_,i)=>svc.metrics(addDays('2026-12-07',i*7))),total=svc.metricsRange('2026-12-07',4);assert.equal(total.weeks,4);assert.equal(total.directHours,weeks.reduce((n,w)=>n+w.directHours,0));assert.equal(total.uncovered,weeks.reduce((n,w)=>n+w.uncovered,0));const employee=total.employees[0];assert.equal(employee.overtime,weeks.reduce((n,w)=>n+w.employees[0].overtime,0));assert.throws(()=>svc.metricsRange('2026-12-07',6));db.close();
});

test('approval rejects a stale or altered preview even when the target appointment is unchanged',()=>{
 const db=new DatabaseSync(':memory:'),store=createScheduleStore(db),svc=createCoverageService(db,store),rows=store.list('2026-12-07'),a=rows.find(s=>s.rbt)!,b=rows.find(s=>s.rbt&&s.id!==a.id)!,changes=[{id:a.id,before:a,after:{...input(a),rbt:null,status:'coverage' as const}}],preview=svc.preview(changes);
 assert.throws(()=>svc.apply([{...changes[0],after:{...changes[0].after,status:'canceled'}}],preview.token),/changed/);store.save({...input(b),status:'canceled'},b.id);assert.throws(()=>svc.apply(changes,preview.token),/changed/);assert.deepEqual(store.list(a.date).find(s=>s.id===a.id),a);assert.equal(svc.history().length,0);db.close();
});
test('preview token tracks policy changes for new appointments',()=>{
 const db=new DatabaseSync(':memory:'),store=createScheduleStore(db),svc=createCoverageService(db,store),input={date:'2026-12-12',start:'19:00',end:'20:00',rbt:null,bcba:'Dr. Elena Rivera',client:'Fictional token test',location:'North Clinic',status:'coverage' as const},preview=svc.createAppointment(input,false);svc.setWeights({...svc.weights(),deficit:7});assert.throws(()=>svc.createAppointment(input,true,preview.token),/changed/);assert.equal(store.list(input.date).some(s=>s.client===input.client),false);db.close();
});

test('a supervisor association can be changed and undone through a previewed batch',()=>{
 const db=new DatabaseSync(':memory:'),store=createScheduleStore(db),svc=createCoverageService(db,store),before=store.list('2026-12-07').find(s=>s.rbt&&s.bcba==='Dr. Elena Rivera')!,changes=[{id:before.id,before,after:{...input(before),bcba:'Dr. Sam Patel'}}];const preview=svc.preview(changes),applied=svc.apply(changes,preview.token);assert.equal(store.list(before.date).find(s=>s.id===before.id)!.bcba,'Dr. Sam Patel');svc.undo(applied.id);assert.equal(store.list(before.date).find(s=>s.id===before.id)!.bcba,before.bcba);db.close();
});

test('supervisor associations across a day can be reassigned atomically',()=>{
 const db=new DatabaseSync(':memory:'),store=createScheduleStore(db),svc=createCoverageService(db,store),rows=store.list('2026-12-07').filter(s=>s.date==='2026-12-07'&&s.bcba==='Dr. Elena Rivera'&&s.rbt).slice(0,2);assert.equal(rows.length,2);const changes=rows.map(before=>({id:before.id,before,after:{...input(before),bcba:'Dr. Sam Patel'}})),preview=svc.preview(changes),applied=svc.apply(changes,preview.token);assert.ok(rows.every(v=>store.list(v.date).find(x=>x.id===v.id)?.bcba==='Dr. Sam Patel'));svc.undo(applied.id);assert.ok(rows.every(v=>store.list(v.date).find(x=>x.id===v.id)?.bcba===v.bcba));db.close();
});

test('coverage does not recommend a therapist when the supervisor is missing or ineligible',()=>{
 const db=new DatabaseSync(':memory:'),store=createScheduleStore(db),svc=createCoverageService(db,store),request={date:'2028-01-10',start:'19:00',end:'20:00',client:'Fictional client',bcba:'Maya Chen'};assert.ok(svc.recommendPeriod(request).every(c=>!c.eligible&&c.reasons.includes('No qualified supervising BCBA assigned')));
 const id=store.timeOff.request({startDate:'2028-01-17',endDate:'2028-01-17'},'Dr. Elena Rivera');store.timeOff.review(id,'approved');const row=store.list('2028-01-17').find(s=>s.client==='Oliver W.'&&s.date==='2028-01-17')!;assert.equal(row.bcba,'');assert.ok(svc.recommendations(row.id).candidates.every(c=>!c.eligible&&c.reasons.includes('No qualified supervising BCBA assigned')));db.close();
});

test('length changes prevent client overlaps and can be approved and undone',()=>{
 const db=new DatabaseSync(':memory:'),store=createScheduleStore(db),svc=createCoverageService(db,store),base={date:'2026-12-12',start:'19:00',end:'20:00',rbt:'Maya Chen',bcba:'Dr. Elena Rivera',client:'Fictional duration case',location:'North Clinic',status:'scheduled' as const},first=store.save(base);store.save({...base,start:'20:00',end:'21:00',rbt:'Jordan Ellis'});
 const extend=[{id:first.id,before:first,after:{...input(first),end:'21:00'}}];assert.throws(()=>svc.preview(extend),/overlapping/);assert.deepEqual(store.list(first.date).find(v=>v.id===first.id),first);
 const shorten=[{id:first.id,before:first,after:{...input(first),end:'19:30'}}],preview=svc.preview(shorten),applied=svc.apply(shorten,preview.token);assert.equal(store.list(first.date).find(v=>v.id===first.id)!.end,'19:30');svc.undo(applied.id);assert.deepEqual(store.list(first.date).find(v=>v.id===first.id),first);db.close();
});

test('overtime risk includes employees approaching the configured threshold',()=>{
 const db=new DatabaseSync(':memory:'),store=createScheduleStore(db),svc=createCoverageService(db,store),employee=svc.metrics('2026-12-07').employees.find(e=>e.name==='Arden Vale')!;assert.ok(employee.scheduled>=36&&employee.scheduled<40, 'fixture is within the four-hour risk window');assert.equal(employee.overtime,0);assert.equal(employee.overtimeRisk,true);const range=svc.metricsRange('2026-12-07',4).employees.find(e=>e.name===employee.name)!;assert.equal(range.overtimeRisk,true);db.close();
});


test('recurring assignment previews, applies and undoes generated occurrences atomically',()=>{
 const db=new DatabaseSync(':memory:'),store=createScheduleStore(db);db.exec('DELETE FROM master_sessions');db.prepare("INSERT INTO master_sessions(weekday,start,end,rbt,bcba,client,location,recurrence) VALUES(0,'19:00','20:00',NULL,'Dr. Elena Rivera','Fictional series','North Clinic','weekly')").run();
 const first=store.list('2026-12-07')[0];store.list('2026-12-14');const svc=createCoverageService(db,store),preview=svc.assignSeries(first,'Maya Chen',false);assert.equal(preview.changes.length,2);assert.equal(store.list(first.date)[0].rbt,null);
 const applied=svc.assignSeries(first,'Maya Chen',true,preview.token);assert.equal(store.list('2026-12-07')[0].rbt,'Maya Chen');assert.equal(store.list('2026-12-14')[0].rbt,'Maya Chen');assert.ok('id' in applied);svc.undo(applied.id);assert.equal(store.list(first.date)[0].rbt,null);assert.equal(store.list('2026-12-14')[0].rbt,null);assert.equal(store.list('2026-12-21')[0].rbt,null);db.close();
});

test('future recurring assignments respect leave, detect stale previews and protect later generated data',()=>{
 const db=new DatabaseSync(':memory:'),store=createScheduleStore(db);db.exec('DELETE FROM master_sessions');db.prepare("INSERT INTO master_sessions(weekday,start,end,rbt,bcba,client,location,recurrence) VALUES(0,'19:00','20:00',NULL,'Dr. Elena Rivera','Fictional series','North Clinic','weekly')").run();
 const first=store.list('2026-12-07')[0],svc=createCoverageService(db,store),preview=svc.assignSeries(first,'Maya Chen',false);const request=store.timeOff.request({startDate:'2026-12-21',endDate:'2026-12-21'},'Maya Chen');store.timeOff.review(request,'approved');assert.throws(()=>svc.assignSeries(first,'Maya Chen',true,preview.token),/changed/);
 const next=svc.assignSeries(first,'Maya Chen',false),applied=svc.assignSeries(first,'Maya Chen',true,next.token);assert.equal(store.list('2026-12-14')[0].rbt,'Maya Chen');assert.equal(store.list('2026-12-21')[0].status,'coverage');assert.ok('id' in applied);assert.throws(()=>svc.undo(applied.id),/generated occurrences changed/);db.close();
});


test('recurring preview rejects an occupied later occurrence without changing any week',()=>{
 const db=new DatabaseSync(':memory:'),store=createScheduleStore(db);db.exec('DELETE FROM master_sessions');db.prepare("INSERT INTO master_sessions(weekday,start,end,rbt,bcba,client,location,recurrence) VALUES(0,'19:00','20:00',NULL,'Dr. Elena Rivera','Fictional series','North Clinic','weekly')").run();
 const first=store.list('2026-12-07')[0];store.save({date:'2026-12-14',start:'19:00',end:'20:00',rbt:'Maya Chen',bcba:'Dr. Elena Rivera',client:'Different fictional client',location:'North Clinic',status:'scheduled'});const svc=createCoverageService(db,store);
 assert.throws(()=>svc.assignSeries(first,'Maya Chen',false),/Overlapping appointment/);assert.equal(store.list(first.date)[0].rbt,null);assert.equal((db.prepare('SELECT COUNT(*) AS n FROM recurring_assignments').get() as {n:number}).n,0);assert.equal(svc.history().length,0);db.close();
});


test('management metrics expose fictional staff availability and client eligibility profiles',()=>{
 const db=new DatabaseSync(':memory:'),store=createScheduleStore(db);db.prepare("INSERT INTO master_sessions(weekday,start,end,rbt,bcba,client,location,recurrence) VALUES(1,'17:30','18:30',NULL,'Dr. Elena Rivera','Intake: River F.','North Clinic','weekly')").run();const svc=createCoverageService(db,store),metrics=svc.metrics('2026-12-07'),employee=metrics.employees.find(e=>e.name==='Maya Chen')!,client=metrics.clients.find(c=>c.name==='Intake: River F.')!;
 assert.ok(employee.qualifications.includes('RBT'));assert.ok(employee.availableDays.includes(1));assert.ok(employee.availabilityStart<employee.availabilityEnd);assert.ok(client.requiredQualifications.includes('behavior-support'));assert.ok(client.excludedEmployees.includes('Maya Chen'));db.close();
});


test('pending time-off metrics filter by date range and count spanning requests once',()=>{
 const db=new DatabaseSync(':memory:'),store=createScheduleStore(db),svc=createCoverageService(db,store);store.timeOff.request({startDate:'2026-12-13',endDate:'2026-12-15'},'Maya Chen');store.timeOff.request({startDate:'2027-01-18',endDate:'2027-01-18'},'Jordan Ellis');
 assert.equal(svc.metrics('2026-12-07').pendingTimeOff,1);assert.equal(svc.metricsRange('2026-12-07',2).pendingTimeOff,1);assert.equal(svc.metrics('2026-12-21').pendingTimeOff,0);db.close();
});


test('series moves preview and update matching weeks without changing unrelated or exceptional visits',()=>{
 const db=new DatabaseSync(':memory:'),store=createScheduleStore(db);db.exec('DELETE FROM master_sessions');const add=db.prepare("INSERT INTO master_sessions(weekday,start,end,rbt,bcba,client,location,recurrence) VALUES(?,?,?,?,?,?,?,'weekly')");add.run(0,'09:00','11:00','Maya Chen','Dr. Elena Rivera','Fictional move','North Clinic');add.run(1,'12:00','13:00','Jordan Ellis','Dr. Sam Patel','Unrelated','North Clinic');
 const first=store.list('2026-12-07').find(v=>v.client==='Fictional move')!;const second=store.list('2026-12-14').find(v=>v.client==='Fictional move')!;const exception=store.list('2026-12-21').find(v=>v.client==='Fictional move')!;store.save({...input(exception),start:'13:00',end:'15:00'},exception.id);const other=store.list(first.date).find(v=>v.client==='Unrelated')!,svc=createCoverageService(db,store);
 const preview=svc.moveSeries(first,'2026-12-08','17:00','19:00',false);assert.equal(preview.changes.length,2);assert.equal(preview.preservedExceptions,1);assert.equal(store.list(first.date).find(v=>v.id===first.id)!.date,first.date);const applied=svc.moveSeries(first,'2026-12-08','17:00','19:00',true,preview.token);assert.ok('id' in applied);assert.equal(store.list(first.date).find(v=>v.id===first.id)!.date,'2026-12-08');assert.equal(store.list(second.date).find(v=>v.id===second.id)!.date,'2026-12-15');assert.deepEqual(store.list(first.date).find(v=>v.id===other.id),other);assert.equal(store.list(exception.date).find(v=>v.id===exception.id)!.start,'13:00');svc.undo(applied.id);assert.deepEqual(store.list(first.date).find(v=>v.id===first.id),first);assert.deepEqual(store.list(second.date).find(v=>v.id===second.id),second);db.close();
});

test('future generated weeks use the moved series pattern and undo protects later occurrences',()=>{
 const db=new DatabaseSync(':memory:'),store=createScheduleStore(db);db.exec('DELETE FROM master_sessions');db.prepare("INSERT INTO master_sessions(weekday,start,end,rbt,bcba,client,location,recurrence) VALUES(0,'09:00','11:00','Maya Chen','Dr. Elena Rivera','Fictional move','North Clinic','weekly')").run();const first=store.list('2026-12-07')[0],svc=createCoverageService(db,store),preview=svc.moveSeries(first,'2026-12-08','17:00','19:00',false),applied=svc.moveSeries(first,'2026-12-08','17:00','19:00',true,preview.token);assert.ok('id' in applied);const future=store.list('2026-12-14')[0];assert.equal(future.date,'2026-12-15');assert.equal(future.start,'17:00');assert.equal(future.rbt,'Maya Chen');assert.throws(()=>svc.undo(applied.id),/generated occurrences changed/);db.close();
});


test('series move rejects later conflicts, stale previews and cross-week moves atomically',()=>{
 const db=new DatabaseSync(':memory:'),store=createScheduleStore(db);db.exec('DELETE FROM master_sessions');db.prepare("INSERT INTO master_sessions(weekday,start,end,rbt,bcba,client,location,recurrence) VALUES(0,'09:00','11:00','Maya Chen','Dr. Elena Rivera','Fictional move','North Clinic','weekly')").run();const first=store.list('2026-12-07')[0],second=store.list('2026-12-14')[0],svc=createCoverageService(db,store);assert.throws(()=>svc.moveSeries(first,'2026-12-14','17:00','19:00',false),/same week/);
 const preview=svc.moveSeries(first,'2026-12-08','17:00','19:00',false);store.save({date:'2026-12-15',start:'17:00',end:'19:00',rbt:'Maya Chen',bcba:'Dr. Elena Rivera',client:'Unrelated conflict',location:'North Clinic',status:'scheduled'});assert.throws(()=>svc.moveSeries(first,'2026-12-08','17:00','19:00',true,preview.token),/changed/);assert.throws(()=>svc.moveSeries(first,'2026-12-08','17:00','19:00',false),/Overlapping appointment/);assert.deepEqual(store.list(first.date).find(v=>v.id===first.id),first);assert.deepEqual(store.list(second.date).find(v=>v.id===second.id),second);assert.equal((db.prepare('SELECT COUNT(*) AS n FROM recurring_patterns').get() as {n:number}).n,0);assert.equal(svc.history().length,0);db.close();
});


test('moving an alternating Saturday series retains its cadence and effective therapist',()=>{
 const db=new DatabaseSync(':memory:'),store=createScheduleStore(db);db.exec('DELETE FROM master_sessions');db.prepare("INSERT INTO master_sessions(weekday,start,end,rbt,bcba,client,location,recurrence) VALUES(5,'09:00','11:00',NULL,'Dr. Elena Rivera','Fictional alternate','North Clinic','alternate_a')").run();const first=store.list('2026-12-07')[0],svc=createCoverageService(db,store),assigned=svc.assignSeries(first,'Maya Chen',false);svc.assignSeries(first,'Maya Chen',true,assigned.token);const assignedFirst=store.list(first.date)[0],preview=svc.moveSeries(assignedFirst,'2026-12-07','17:00','19:00',false);svc.moveSeries(assignedFirst,'2026-12-07','17:00','19:00',true,preview.token);assert.equal(store.list('2026-12-14').length,0);const next=store.list('2026-12-21')[0];assert.equal(next.date,'2026-12-21');assert.equal(next.rbt,'Maya Chen');db.close();
});

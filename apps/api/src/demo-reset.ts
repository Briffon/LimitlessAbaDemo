import type {DatabaseSync} from 'node:sqlite';
import {addDays,createScheduleStore,duration,mondayOf} from './schedule.ts';
import {createCoverageService} from './coverage-service.ts';
import {seedRestrictionExamples} from './restriction-demo.ts';
import {demoEmployees,eligibilityReasons} from './demo-profiles.ts';
import {isAvailable} from './availability-policy.ts';
import {breaksSatisfied} from './break-policy.ts';
import {demoOvertimePolicy} from './overtime-policy.ts';
import {seedAvailabilityDistribution} from './availability-demo.ts';

// Only explicitly owned demo tables are reset. Legacy tables are not touched.
const tables=['schedule_sessions','staff_activities','client_absences','schedule_weeks','recurring_patterns','recurring_assignments','master_sessions','demo_seed_migrations','blackouts','availability_restrictions','blackout_exemptions','time_off_requests','coverage_history','coverage_weights','demo_seed_receipts'] as const;
export function resetDemo(target:DatabaseSync,fresh:DatabaseSync,date:string,scenario?:'saturday'|'exception'){
 const store=createScheduleStore(fresh);createCoverageService(fresh,store);
 // The intake is a real weekly template, so later weeks generate open occurrences too.
 for(const day of [1,3])fresh.prepare("INSERT INTO master_sessions(weekday,start,end,rbt,bcba,client,location,recurrence) VALUES(?, '17:30','18:30',NULL,'Dr. Elena Rivera','Intake: River F.','North Clinic','weekly')").run(day);
 seedRestrictionExamples(fresh,date);seedAvailabilityDistribution(fresh,date);
 const week=mondayOf(date);for(let i=0;i<5;i++)store.list(addDays(week,7*i));
 // A fictional pending request is seeded as a request; it is never auto-approved.
 store.timeOff.request({startDate:week,endDate:addDays(week,2),note:'Fictional three-day PTO example'},'Avery Brooks');
 // Pre-existing approved fictional UTO, inserted as fixture data rather than reviewing a request.
 const uto=addDays(week,5);fresh.prepare("INSERT INTO time_off_requests(employee,start_date,end_date,note,status,kind) VALUES(?,?,?,?,'approved','UTO')").run('Thora Easton',uto,uto,'Fictional approved UTO example');
 // Fictional new intake: explicit unassigned opportunities, not conflicting baseline assignments.
 store.save({date:addDays(week,1),start:'19:00',end:'20:00',rbt:null,bcba:'Dr. Elena Rivera',client:'Overtime: River F.',location:'North Clinic',status:'coverage'});
 store.save({date:addDays(week,4),start:'18:00',end:'19:00',rbt:null,bcba:'Dr. Sam Patel',client:'Intake: No Coverage',location:'North Clinic',status:'coverage'});
 // Planned fictional client absence: cancel that client's dated visits, preserving their assignments for lost-hour metrics.
 const absentDate=addDays(week,31),absentVisit=store.list(absentDate).find(v=>v.date===absentDate&&v.rbt&& !['Maya Chen','Avery Brooks','Jordan Ellis','Briar Bellwood','Kellan Ames'].includes(v.rbt));
 if(absentVisit){fresh.prepare('INSERT INTO client_absences(client,start_date,end_date,reason) VALUES(?,?,?,?)').run(absentVisit.client,absentDate,absentDate,'Planned fictional client absence');for(const visit of store.list(absentDate).filter(v=>v.date===absentDate&&v.client===absentVisit.client&&v.status!=='canceled'))store.save({...visit,status:'canceled'},visit.id)}
 // Small, non-overlapping fictional staff activities; approved restrictions remain authoritative.
 for(let i=0;i<5;i++){
  const day=addDays(week,7*i),candidates=[{employee:'Quinn Ellis',kind:'admin',start:'08:00',end:'12:00',label:'Scheduling coordination'},{employee:'Thora Easton',kind:'admin',start:'18:00',end:'19:00',label:'Administrative documentation'},{employee:'Thora Easton',kind:'break',start:'14:00',end:'14:30',label:'Lunch break'},{employee:'Dr. Sam Patel',kind:'supervision',start:'18:00',end:'19:00',label:'Supervision planning'}];
  for(const entry of candidates){const period={employee:entry.employee,date:day,start:entry.start,end:entry.end};if(!store.blackouts.occupied(period)&&!store.blackouts.blocked(period)&&!store.timeOff.onLeave(entry.employee,day))fresh.prepare('INSERT INTO staff_activities(date,start,end,employee,kind,label) VALUES(?,?,?,?,?,?)').run(day,entry.start,entry.end,entry.employee,entry.kind,entry.label)}
 }
 // A conflict-free fictional administrative block puts one eligible employee near overtime.
 const firstWeek=store.list(week),targetVisit=firstWeek.find(v=>v.client==='Overtime: River F.')!;let overtimeFixture=false;
 for(const employee of demoEmployees().filter(e=>e.maxHours>demoOvertimePolicy.thresholdHours)){
  const visits=firstWeek.filter(v=>v.rbt===employee.name&&v.status!=='canceled'),staff=fresh.prepare('SELECT date,start,end,kind FROM staff_activities WHERE employee=? AND date>=? AND date<?').all(employee.name,week,addDays(week,7)) as {date:string;start:string;end:string;kind:string}[],paid=staff.filter(a=>a.kind!=='break'),worked=[...visits,...paid].reduce((n,v)=>n+duration(v.start,v.end),0),needed=demoOvertimePolicy.thresholdHours-worked,targetPeriod={employee:employee.name,date:targetVisit.date,start:targetVisit.start,end:targetVisit.end};
  if(needed<=0||needed>5||eligibilityReasons(employee.name,targetVisit.client).length||!isAvailable(employee,targetVisit.date,targetVisit.start,targetVisit.end)||store.timeOff.onLeave(employee.name,targetVisit.date)||store.blackouts.blocked(targetPeriod)||store.blackouts.occupied(targetPeriod)||!breaksSatisfied([...visits,...paid].filter(v=>v.date===targetVisit.date).concat([targetVisit])))continue;
  for(let day=0;day<6&&!overtimeFixture;day++){const date=addDays(week,day);for(let start=7*60;start+needed*60<=21*60;start+=30){const format=(n:number)=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0'),period={employee:employee.name,date,start:format(start),end:format(start+needed*60)};
    if(date===targetVisit.date&&period.start<targetVisit.end&&period.end>targetVisit.start)continue;if(!isAvailable(employee,date,period.start,period.end)||store.timeOff.onLeave(employee.name,date)||store.blackouts.blocked(period)||store.blackouts.occupied(period))continue;
    const dayPaid=[...visits,...paid].filter(v=>v.date===date);if(!breaksSatisfied([...dayPaid,period,...(date===targetVisit.date?[targetVisit]:[])]))continue;
    fresh.prepare('INSERT INTO staff_activities(date,start,end,employee,kind,label) VALUES(?,?,?,?,?,?)').run(date,period.start,period.end,employee.name,'admin','Fictional overtime-risk planning');overtimeFixture=true;break;
  }}if(overtimeFixture)break;
 }
 if(!overtimeFixture)throw Error('Unable to build the fictional overtime-risk example.');
 // A BCBA may supervise a direct visit at the same time; the event links to that specific compatible session.
 for(let i=0;i<5;i++){
  const visits=store.list(addDays(week,7*i)).filter(v=>v.rbt&&v.status==='scheduled');
  for(const visit of visits){const [h,m]=visit.start.split(':').map(Number),minutes=h*60+m+30,end=String(Math.floor(minutes/60)).padStart(2,'0')+':'+String(minutes%60).padStart(2,'0');if(end>visit.end)continue;
   const period={employee:visit.bcba,date:visit.date,start:visit.start,end};if(store.blackouts.blocked(period)||store.timeOff.onLeave(visit.bcba,visit.date)||fresh.prepare('SELECT 1 FROM staff_activities WHERE employee=? AND date=? AND start<? AND end>?').get(visit.bcba,visit.date,end,visit.start))continue;
   fresh.prepare('INSERT INTO staff_activities(date,start,end,employee,kind,label,client,session_id) VALUES(?,?,?,?,?,?,?,?)').run(visit.date,visit.start,end,visit.bcba,'supervision','Client supervision',visit.client,visit.id);break;
  }
 }
 if(scenario==='exception'){
  store.save({date:week,start:'19:00',end:'20:00',rbt:null,bcba:'Dr. Sam Patel',client:'Exception: Rowan F.',location:'North Clinic',status:'coverage'});
  // This is a pre-existing fictional employee-granted exception, not an automatically reviewed request.
  fresh.prepare("INSERT INTO blackouts(employee,date,start,end,status) VALUES(?,?,?,?,'approved')").run('Arden Vale',week,'19:00','20:00');
  fresh.prepare("INSERT INTO blackout_exemptions(employee,date,start,end,status,requested_by) VALUES(?,?,?,?,'approved','employee')").run('Arden Vale',week,'19:00','20:00');
 }
 if(scenario==='saturday'){
  const saturday=addDays(week,5);store.save({date:saturday,start:'09:00',end:'11:00',rbt:null,bcba:'Dr. Elena Rivera',client:'Saturday: Shortage',location:'North Clinic',status:'coverage'});
  // Pre-existing fictional unavailable periods are fixtures, not approved user requests.
  for(const employee of demoEmployees()){const period={employee:employee.name,date:saturday,start:'08:00',end:'12:00'};if(!store.blackouts.occupied(period))fresh.prepare("INSERT INTO blackouts(employee,date,start,end,status) VALUES(?,?,?,?,'approved')").run(employee.name,saturday,'08:00','12:00')}
 }
 target.exec('CREATE TABLE IF NOT EXISTS demo_seed_receipts (name TEXT PRIMARY KEY)');
 target.exec('BEGIN IMMEDIATE');
 try{
  for(const table of tables){
   const columns=(fresh.prepare(`PRAGMA table_info(${table})`).all() as {name:string}[]).map(c=>c.name);
   const rows=fresh.prepare(`SELECT * FROM ${table}`).all() as Record<string,unknown>[];
   target.exec(`DELETE FROM ${table}`);
   if(rows.length){const insert=target.prepare(`INSERT INTO ${table} (${columns.join(',')}) VALUES (${columns.map(()=>'?').join(',')})`);for(const row of rows)insert.run(...columns.map(c=>row[c]) as any[])}
  }
  target.exec('COMMIT');
 }catch(e){target.exec('ROLLBACK');throw e}
}

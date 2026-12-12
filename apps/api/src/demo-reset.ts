import type {DatabaseSync} from 'node:sqlite';
import {addDays,createScheduleStore,mondayOf} from './schedule.ts';
import {createCoverageService} from './coverage-service.ts';
import {seedRestrictionExamples} from './restriction-demo.ts';
import {demoEmployees} from './demo-profiles.ts';
import {seedAvailabilityDistribution} from './availability-demo.ts';

// Only explicitly owned demo tables are reset. Legacy tables are not touched.
const tables=['schedule_sessions','staff_activities','schedule_weeks','master_sessions','demo_seed_migrations','blackouts','availability_restrictions','blackout_exemptions','time_off_requests','coverage_history','coverage_weights','demo_seed_receipts'] as const;
export function resetDemo(target:DatabaseSync,fresh:DatabaseSync,date:string,scenario?:'saturday'|'exception'){
 const store=createScheduleStore(fresh);createCoverageService(fresh,store);
 seedRestrictionExamples(fresh,date);seedAvailabilityDistribution(fresh,date);
 const week=mondayOf(date);for(let i=0;i<5;i++)store.list(addDays(week,7*i));
 // A fictional pending request is seeded as a request; it is never auto-approved.
 store.timeOff.request({startDate:week,endDate:addDays(week,2),note:'Fictional three-day PTO example'},'Avery Brooks');
 // Pre-existing approved fictional UTO, inserted as fixture data rather than reviewing a request.
 const uto=addDays(week,5);fresh.prepare("INSERT INTO time_off_requests(employee,start_date,end_date,note,status) VALUES(?,?,?,?,'approved')").run('Thora Easton',uto,uto,'Fictional approved UTO example');
 // Fictional new intake: explicit unassigned opportunities, not conflicting baseline assignments.
 store.save({date:addDays(week,1),start:'19:00',end:'20:00',rbt:null,bcba:'Dr. Elena Rivera',client:'Overtime: River F.',location:'North Clinic',status:'coverage'});
 store.save({date:addDays(week,4),start:'18:00',end:'19:00',rbt:null,bcba:'Dr. Sam Patel',client:'Intake: No Coverage',location:'North Clinic',status:'coverage'});
 for(let i=0;i<5;i++)for(const day of [1,3])store.save({date:addDays(week,i*7+day),start:'17:30',end:'18:30',rbt:null,bcba:'Dr. Elena Rivera',client:'Intake: River F.',location:'North Clinic',status:'coverage'});
 // Small, non-overlapping fictional staff activities; approved restrictions remain authoritative.
 for(let i=0;i<5;i++){
  const day=addDays(week,7*i),candidates=[{employee:'Thora Easton',kind:'admin',start:'18:00',end:'19:00',label:'Administrative documentation'},{employee:'Thora Easton',kind:'break',start:'14:00',end:'14:30',label:'Lunch break'},{employee:'Dr. Sam Patel',kind:'supervision',start:'18:00',end:'19:00',label:'Supervision planning'}];
  for(const entry of candidates){const period={employee:entry.employee,date:day,start:entry.start,end:entry.end};if(!store.blackouts.occupied(period)&&!store.blackouts.blocked(period)&&!store.timeOff.onLeave(entry.employee,day))fresh.prepare('INSERT INTO staff_activities(date,start,end,employee,kind,label) VALUES(?,?,?,?,?,?)').run(day,entry.start,entry.end,entry.employee,entry.kind,entry.label)}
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

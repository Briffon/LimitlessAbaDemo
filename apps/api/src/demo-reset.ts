import type {DatabaseSync} from 'node:sqlite';
import {addDays,createScheduleStore,mondayOf} from './schedule.ts';
import {createCoverageService} from './coverage-service.ts';
import {seedRestrictionExamples} from './restriction-demo.ts';
import {seedAvailabilityDistribution} from './availability-demo.ts';

// Only explicitly owned demo tables are reset. Legacy tables are not touched.
const tables=['schedule_sessions','schedule_weeks','master_sessions','demo_seed_migrations','blackouts','availability_restrictions','blackout_exemptions','time_off_requests','coverage_history','demo_seed_receipts'] as const;
export function resetDemo(target:DatabaseSync,fresh:DatabaseSync,date:string){
 const store=createScheduleStore(fresh);createCoverageService(fresh,store);
 seedRestrictionExamples(fresh,date);seedAvailabilityDistribution(fresh,date);
 const week=mondayOf(date);for(let i=0;i<5;i++)store.list(addDays(week,7*i));
 // A fictional pending request is seeded as a request; it is never auto-approved.
 store.timeOff.request({startDate:week,endDate:addDays(week,2),note:'Fictional three-day PTO example'},'Avery Brooks');
 // Fictional new intake: explicit unassigned opportunities, not conflicting baseline assignments.
 for(let i=0;i<5;i++)for(const day of [1,3])store.save({date:addDays(week,i*7+day),start:'17:30',end:'18:30',rbt:null,bcba:'Dr. Elena Rivera',client:'Intake: River F.',location:'North Clinic',status:'coverage'});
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

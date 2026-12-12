import type {DatabaseSync} from 'node:sqlite';
import {demoEmployees,demoClient} from './demo-profiles.ts';
import {duration,mondayOf,type Session,type SessionInput,type createScheduleStore} from './schedule.ts';
import {recommendCoverage,type CoverageClient,type CoverageEmployee} from './coverage.ts';

type Store=ReturnType<typeof createScheduleStore>;
type Change={id:number;before:Session;after:SessionInput};
export function createCoverageService(db:DatabaseSync,store:Store){
 db.exec(`CREATE TABLE IF NOT EXISTS coverage_history(id INTEGER PRIMARY KEY, created_at TEXT NOT NULL, changes_json TEXT NOT NULL, undone INTEGER NOT NULL DEFAULT 0)`);
 function snapshot(date:string){return store.list(date)}
 function profiles(_sessions:Session[]):CoverageEmployee[]{return demoEmployees()}
 function client(name:string):CoverageClient{
  const rows=store.master().filter(x=>x.client===name&&x.rbt),counts=new Map<string,number>();for(const row of rows)counts.set(row.rbt!,1+(counts.get(row.rbt!)||0));
  const ranked=[...counts].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]));return {...demoClient(name),primary:ranked[0]?.[0],secondary:ranked[1]?.[0]};
 }
 function recommendations(id:number){
  const row=db.prepare('SELECT id,date,start,end,rbt,bcba,client,location,status,template_id AS templateId FROM schedule_sessions WHERE id=?').get(id) as unknown as Session|undefined;
  if(!row)throw Error('Session not found.');
  const sessions=snapshot(row.date),request={date:row.date,start:row.start,end:row.end,client:row.client,excludeId:row.id};
  const candidates=recommendCoverage(request,profiles(sessions),client(row.client),sessions,(employee,p)=>[...(store.timeOff.onLeave(employee,p.date)?['Approved time off']:[]),...(store.blackouts.blocked({...p,employee})?['Approved availability restriction']:[])]);
  return {session:row,candidates};
 }
 function summary(changes:Change[]){
  if(!Array.isArray(changes)||!changes.length||changes.length>100)throw Error('Choose 1–100 changes.');
  if(new Set(changes.map(c=>c.id)).size!==changes.length)throw Error('Each session may occur once.');
  const rows: Array<{before:Session;after:SessionInput}>=[];
  for(const change of changes){const current=db.prepare('SELECT id,date,start,end,rbt,bcba,client,location,status,template_id AS templateId FROM schedule_sessions WHERE id=?').get(change.id) as unknown as Session|undefined;if(!current||JSON.stringify(current)!==JSON.stringify(change.before))throw Error('The schedule changed. Refresh the preview.');rows.push({before:current,after:change.after})}
  const hours:Record<string,number>={};for(const {before,after} of rows){if(before.rbt&&before.status!=='canceled')hours[before.rbt]=(hours[before.rbt]||0)-duration(before.start,before.end);if(after.rbt&&after.status!=='canceled')hours[after.rbt]=(hours[after.rbt]||0)+duration(after.start,after.end)}
  const weekly=new Map<string,{employee:string;week:string;before:number;after:number;max:number}>();
  function entry(employee:string,date:string){const week=mondayOf(date),key=employee+'|'+week;let v=weekly.get(key);if(!v){const before=store.list(week).filter(s=>s.rbt===employee&&s.status!=='canceled').reduce((n,s)=>n+duration(s.start,s.end),0);v={employee,week,before,after:before,max:demoEmployees().find(e=>e.name===employee)?.maxHours??0};weekly.set(key,v)}return v}
  for(const {before,after} of rows){if(before.rbt&&before.status!=='canceled')entry(before.rbt,before.date).after-=duration(before.start,before.end);if(after.rbt&&after.status!=='canceled')entry(after.rbt,after.date).after+=duration(after.start,after.end)}
  return {changes:rows,hours,weeklyHours:[...weekly.values()],remainingGaps:rows.filter(x=>x.after.status!=='canceled'&&!x.after.rbt).length,recurrence:'Only the selected dated occurrences change; templates and other weeks are unchanged.'};
 }
 function execute(changes:Change[],commit:boolean){
  const result=summary(changes);for(const c of changes)store.list(c.after.date);
  db.exec('BEGIN IMMEDIATE');try{
   summary(changes);
   for(const c of changes)db.prepare("UPDATE schedule_sessions SET status='canceled' WHERE id=?").run(c.id);
   for(const c of changes){
    if(c.after.rbt && c.after.status!=='canceled'){
     const sessions=store.list(c.after.date),request={date:c.after.date,start:c.after.start,end:c.after.end,client:c.after.client,excludeId:c.id};
     const candidate=recommendCoverage(request,profiles(sessions),client(c.after.client),sessions,(employee,p)=>[...(store.timeOff.onLeave(employee,p.date)?['Approved time off']:[]),...(store.blackouts.blocked({...p,employee})?['Approved availability restriction']:[])]).find(x=>x.employee===c.after.rbt);
     if(!candidate||!candidate.eligible)throw Error('Employee is not eligible: '+(candidate?.reasons.join('; ')||'unknown employee'));
    }
    store.save(c.after,c.id);
   }
   if(!commit){db.exec('ROLLBACK');return result}
   const id=Number(db.prepare('INSERT INTO coverage_history(created_at,changes_json) VALUES(?,?)').run(new Date().toISOString(),JSON.stringify(changes)).lastInsertRowid);
   db.exec('COMMIT');return {...result,id};
  }catch(e){db.exec('ROLLBACK');throw e}
 }
 function preview(changes:Change[]){return execute(changes,false)}
 function apply(changes:Change[]){return execute(changes,true) as ReturnType<typeof summary>&{id:number}}
 function metrics(date:string){
  const visits=store.list(date),employees=demoEmployees().map(employee=>{const scheduled=visits.filter(v=>v.rbt===employee.name&&v.status!=='canceled').reduce((n,v)=>n+duration(v.start,v.end),0);return {name:employee.name,scheduled,target:employee.targetHours,max:employee.maxHours,deficit:Math.max(0,employee.targetHours-scheduled),overtime:Math.max(0,scheduled-40)}});
  const clients=new Map<string,number>();for(const v of visits)if(v.status!=='canceled'&&v.rbt)clients.set(v.client,(clients.get(v.client)||0)+duration(v.start,v.end));
  return {week:mondayOf(date),assignedHours:employees.reduce((n,e)=>n+e.scheduled,0),uncovered:visits.filter(v=>v.status!=='canceled'&&(!v.rbt||v.status==='coverage')).length,canceledHours:visits.filter(v=>v.status==='canceled'&&v.rbt).reduce((n,v)=>n+duration(v.start,v.end),0),employees,clients:[...clients].map(([name,hours])=>({name,hours}))};
 }
 function history(){return db.prepare('SELECT id,created_at AS createdAt,undone FROM coverage_history ORDER BY id DESC LIMIT 50').all()}
 function undo(id:number){
  const record=db.prepare('SELECT changes_json,undone FROM coverage_history WHERE id=?').get(id) as {changes_json:string;undone:number}|undefined;if(!record||record.undone)throw Error('Change not found or already undone.');
  const changes=JSON.parse(record.changes_json) as Change[];
  for(const c of changes){const current=db.prepare('SELECT id,date,start,end,rbt,bcba,client,location,status,template_id AS templateId FROM schedule_sessions WHERE id=?').get(c.id) as unknown as Session|undefined;if(!current||(['date','start','end','rbt','bcba','client','location','status'] as const).some(key=>current[key]!==c.after[key]))throw Error('A changed session has since been edited; cannot undo safely.');store.list(c.before.date)}
  db.exec('BEGIN IMMEDIATE');try{for(const c of changes)db.prepare("UPDATE schedule_sessions SET status='canceled' WHERE id=?").run(c.id);for(const c of changes)store.save(c.before,c.id);db.prepare('UPDATE coverage_history SET undone=1 WHERE id=?').run(id);db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}
 }
 return {recommendations,preview,apply,history,undo,metrics};
}

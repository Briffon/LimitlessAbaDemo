import type {DatabaseSync} from 'node:sqlite';
import {demoEmployees,demoClient} from './demo-profiles.ts';
import {addDays,duration,mondayOf,type Session,type SessionInput,type createScheduleStore} from './schedule.ts';
import {recommendCoverage,defaultCoverageWeights,type CoverageWeights,type CoverageClient,type CoverageEmployee} from './coverage.ts';
import {breaksSatisfied} from './break-policy.ts';

type Store=ReturnType<typeof createScheduleStore>;
type Change={id:number;before:Session;after:SessionInput};
export function createCoverageService(db:DatabaseSync,store:Store){
 db.exec(`CREATE TABLE IF NOT EXISTS coverage_history(id INTEGER PRIMARY KEY, created_at TEXT NOT NULL, changes_json TEXT NOT NULL, undone INTEGER NOT NULL DEFAULT 0); CREATE TABLE IF NOT EXISTS coverage_weights(name TEXT PRIMARY KEY,value REAL NOT NULL)`);
 const keys=Object.keys(defaultCoverageWeights) as (keyof CoverageWeights)[];for(const key of keys)db.prepare('INSERT OR IGNORE INTO coverage_weights(name,value) VALUES(?,?)').run(key,defaultCoverageWeights[key]);
 function weights():CoverageWeights{const result={...defaultCoverageWeights};for(const row of db.prepare('SELECT name,value FROM coverage_weights').all() as {name:keyof CoverageWeights;value:number}[])if(keys.includes(row.name))result[row.name]=row.value;return result}
 function setWeights(input:unknown){if(!input||typeof input!=='object')throw Error('Weights are required.');const values=input as Record<string,unknown>;for(const key of keys)if(typeof values[key]!=='number'||!Number.isFinite(values[key])||Number(values[key])<0||Number(values[key])>20)throw Error('Each weight must be a number from 0 to 20.');db.exec('BEGIN IMMEDIATE');try{for(const key of keys)db.prepare('UPDATE coverage_weights SET value=? WHERE name=?').run(values[key] as number,key);db.exec('COMMIT');return weights()}catch(e){db.exec('ROLLBACK');throw e}}
 type Activity={id:number;date:string;start:string;end:string;employee:string;kind:string;label:string};
 function activities(date:string):Activity[]{const week=mondayOf(date);return db.prepare('SELECT id,date,start,end,employee,kind,label FROM staff_activities WHERE date>=? AND date<? ORDER BY date,start,id').all(week,addDays(week,7)) as unknown as Activity[]}
 function snapshot(date:string,staff=activities(date)){return [...store.list(date),...staff.filter(a=>a.kind!=='break').map(a=>({id:-a.id,date:a.date,start:a.start,end:a.end,rbt:a.employee,bcba:'',client:'',location:'',status:'scheduled' as const,templateId:null}))]}
 function blocks(employee:string,p:{date:string;start:string;end:string},staff=activities(p.date)){const activity=staff.find(a=>a.employee===employee&&a.date===p.date&&a.start<p.end&&a.end>p.start);return [...(store.timeOff.onLeave(employee,p.date)?['Approved time off']:[]),...(store.blackouts.blocked({...p,employee})?['Approved availability restriction']:[]),...(activity?['Overlapping '+activity.kind+' activity']:[])]}

 function profiles(_sessions:Session[]):CoverageEmployee[]{return demoEmployees()}
 function client(name:string,master=store.master()):CoverageClient{
  const templates=master.filter(x=>x.client===name),rows=templates.filter(x=>x.rbt),counts=new Map<string,number>();for(const row of rows)counts.set(row.rbt!,1+(counts.get(row.rbt!)||0));
  const ranked=[...counts].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]));const requested=templates.reduce((sum,row)=>sum+duration(row.start,row.end)*(row.recurrence==='weekly'?1:0.5),0)||(name==='Intake: River F.'?2:1);return {...demoClient(name),primary:ranked[0]?.[0],secondary:ranked[1]?.[0],desiredWeeklyHours:requested,authorizedWeeklyHours:Math.ceil(requested/5)*5};
 }
 function recommendPeriod(request:{date:string;start:string;end:string;client:string;excludeId?:number}){const staff=activities(request.date),sessions=snapshot(request.date,staff);return recommendCoverage(request,profiles(sessions),client(request.client),sessions,(employee,p)=>blocks(employee,p,staff),weights())}
 function recommendations(id:number){
  const row=db.prepare('SELECT id,date,start,end,rbt,bcba,client,location,status,template_id AS templateId FROM schedule_sessions WHERE id=?').get(id) as unknown as Session|undefined;
  if(!row)throw Error('Session not found.');
  const request={date:row.date,start:row.start,end:row.end,client:row.client,excludeId:row.id};
  const candidates=recommendPeriod(request);
  return {session:row,candidates};
 }
 function summary(changes:Change[]){
  if(!Array.isArray(changes)||!changes.length||changes.length>100)throw Error('Choose 1–100 changes.');
  if(new Set(changes.map(c=>c.id)).size!==changes.length)throw Error('Each session may occur once.');
  const rows: Array<{before:Session;after:SessionInput}>=[];
  for(const change of changes){const current=db.prepare('SELECT id,date,start,end,rbt,bcba,client,location,status,template_id AS templateId FROM schedule_sessions WHERE id=?').get(change.id) as unknown as Session|undefined;if(!current||JSON.stringify(current)!==JSON.stringify(change.before))throw Error('The schedule changed. Refresh the preview.');rows.push({before:current,after:change.after})}
  const hours:Record<string,number>={};for(const {before,after} of rows){if(before.rbt&&before.status!=='canceled')hours[before.rbt]=(hours[before.rbt]||0)-duration(before.start,before.end);if(after.rbt&&after.status!=='canceled')hours[after.rbt]=(hours[after.rbt]||0)+duration(after.start,after.end)}
  const weekly=new Map<string,{employee:string;week:string;before:number;after:number;max:number}>();
  function entry(employee:string,date:string){const week=mondayOf(date),key=employee+'|'+week;let v=weekly.get(key);if(!v){const before=snapshot(week).filter(s=>s.rbt===employee&&s.status!=='canceled').reduce((n,s)=>n+duration(s.start,s.end),0);v={employee,week,before,after:before,max:demoEmployees().find(e=>e.name===employee)?.maxHours??0};weekly.set(key,v)}return v}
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
     const staff=activities(c.after.date),sessions=snapshot(c.after.date,staff),request={date:c.after.date,start:c.after.start,end:c.after.end,client:c.after.client,excludeId:c.id};
     const candidate=recommendCoverage(request,profiles(sessions),client(c.after.client),sessions,(employee,p)=>blocks(employee,p,staff),weights()).find(x=>x.employee===c.after.rbt);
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
  const visits=store.list(date),staff=activities(date),employees=demoEmployees().map(employee=>{const scheduled=visits.filter(v=>v.rbt===employee.name&&v.status!=='canceled').reduce((n,v)=>n+duration(v.start,v.end),0)+staff.filter(a=>a.employee===employee.name&&a.kind!=='break').reduce((n,a)=>n+duration(a.start,a.end),0);return {name:employee.name,role:employee.role,employment:employee.employment,contracted:employee.contractedHours,scheduled,target:employee.targetHours,max:employee.maxHours,deficit:Math.max(0,employee.targetHours-scheduled),overtime:Math.max(0,scheduled-40)}});
  const master=store.master(),clients=new Map<string,number>();for(const v of visits)if(v.status!=='canceled'&&v.rbt)clients.set(v.client,(clients.get(v.client)||0)+duration(v.start,v.end));
  const directHours=visits.filter(v=>v.status!=='canceled'&&v.rbt).reduce((n,v)=>n+duration(v.start,v.end),0),totalHours=directHours+staff.filter(a=>a.kind!=='break').reduce((n,a)=>n+duration(a.start,a.end),0);
  return {week:mondayOf(date),activities:staff,directHours,totalHours,adminHours:staff.filter(a=>a.kind==='admin').reduce((n,a)=>n+duration(a.start,a.end),0),supervisionHours:staff.filter(a=>a.kind==='supervision').reduce((n,a)=>n+duration(a.start,a.end),0),breakHours:staff.filter(a=>a.kind==='break').reduce((n,a)=>n+duration(a.start,a.end),0),assignedHours:employees.reduce((n,e)=>n+e.scheduled,0),uncovered:visits.filter(v=>v.status!=='canceled'&&(!v.rbt||v.status==='coverage')).length,canceledHours:visits.filter(v=>v.status==='canceled'&&v.rbt).reduce((n,v)=>n+duration(v.start,v.end),0),employees,clients:[...clients].map(([name,hours])=>{const profile=client(name,master);return {name,hours,authorized:profile.authorizedWeeklyHours,requested:profile.desiredWeeklyHours,primary:profile.primary,secondary:profile.secondary}})};
 }
 function removeActivity(before:Activity,commit:boolean){
  if(!before||!Number.isSafeInteger(before.id)||before.kind!=='admin')throw Error('Choose an administrative activity.');
  const current=db.prepare('SELECT id,date,start,end,employee,kind,label FROM staff_activities WHERE id=?').get(before.id) as unknown as Activity|undefined;
  if(!current||JSON.stringify(current)!==JSON.stringify(before))throw Error('The activity changed. Refresh the preview.');
  const original=metrics(before.date);db.exec('BEGIN IMMEDIATE');try{
   db.prepare('DELETE FROM staff_activities WHERE id=?').run(before.id);const updated=metrics(before.date),weeklyHours=updated.employees.filter(e=>e.name===before.employee).map(e=>({employee:e.name,week:updated.week,before:original.employees.find(x=>x.name===e.name)?.scheduled||0,after:e.scheduled,max:e.max}));
   const details={before,weeklyHours,hours:{},remainingGaps:0,recurrence:'Only this dated administrative activity is removed; other activities are unchanged.'};
   if(!commit){db.exec('ROLLBACK');return details}const id=Number(db.prepare('INSERT INTO coverage_history(created_at,changes_json) VALUES(?,?)').run(new Date().toISOString(),JSON.stringify({kind:'remove_activity',before})).lastInsertRowid);db.exec('COMMIT');return {...details,id};
  }catch(e){db.exec('ROLLBACK');throw e}
 }
 function deleteAppointment(before:Session,commit:boolean){
  if(!before||!Number.isSafeInteger(before.id))throw Error('Choose an appointment.');const current=db.prepare('SELECT id,date,start,end,rbt,bcba,client,location,status,template_id AS templateId FROM schedule_sessions WHERE id=?').get(before.id) as unknown as Session|undefined;
  if(!current||JSON.stringify(current)!==JSON.stringify(before))throw Error('The schedule changed. Refresh the preview.');const original=metrics(before.date);db.exec('BEGIN IMMEDIATE');try{
   store.remove(before.id);const updated=metrics(before.date),weeklyHours=updated.employees.filter(e=>e.name===before.rbt).map(e=>({employee:e.name,week:updated.week,before:original.employees.find(x=>x.name===e.name)?.scheduled||0,after:e.scheduled,max:e.max}));
   const details={before,weeklyHours,hours:{},remainingGaps:0,recurrence:'Only this dated occurrence is removed; the template and other weeks are unchanged.'};if(!commit){db.exec('ROLLBACK');return details}
   const id=Number(db.prepare('INSERT INTO coverage_history(created_at,changes_json) VALUES(?,?)').run(new Date().toISOString(),JSON.stringify({kind:'delete',before})).lastInsertRowid);db.exec('COMMIT');return {...details,id};
  }catch(e){db.exec('ROLLBACK');throw e}
 }
 function createAppointment(input:SessionInput,commit:boolean){
  store.list(input.date);const original=metrics(input.date);db.exec('BEGIN IMMEDIATE');try{
   const saved=store.save(input),updated=metrics(input.date),weeklyHours=updated.employees.filter(e=>e.name===input.rbt).map(e=>({employee:e.name,week:updated.week,before:original.employees.find(x=>x.name===e.name)?.scheduled||0,after:e.scheduled,max:e.max}));
   const details={created:saved,weeklyHours,hours:{},remainingGaps:saved.rbt?0:1,recurrence:'This creates one dated occurrence; no recurring template changes.'};
   if(!commit){db.exec('ROLLBACK');return details}
   const id=Number(db.prepare('INSERT INTO coverage_history(created_at,changes_json) VALUES(?,?)').run(new Date().toISOString(),JSON.stringify({kind:'create',after:saved})).lastInsertRowid);db.exec('COMMIT');return {...details,id};
  }catch(e){db.exec('ROLLBACK');throw e}
 }
 function split(input:{before:Session;splitTime:string;first:string;second:string},commit:boolean){
  const before=input?.before;if(!before||!input.first||!input.second||input.first===input.second||!/^([01]\d|2[0-3]):[0-5]\d$/.test(input.splitTime)||input.splitTime<=before.start||input.splitTime>=before.end||before.status==='canceled')throw Error('Choose two different employees and a split time within the appointment.');
  const current=db.prepare('SELECT id,date,start,end,rbt,bcba,client,location,status,template_id AS templateId FROM schedule_sessions WHERE id=?').get(before.id) as unknown as Session|undefined;
  if(!current||JSON.stringify(current)!==JSON.stringify(before))throw Error('The schedule changed. Refresh the preview.');
  const first:SessionInput={...before,end:input.splitTime,rbt:input.first,status:'scheduled'},second:SessionInput={...before,start:input.splitTime,rbt:input.second,status:'scheduled'};
  const original=metrics(before.date);
  db.exec('BEGIN IMMEDIATE');try{
   db.prepare("UPDATE schedule_sessions SET status='canceled' WHERE id=?").run(before.id);
   const savedFirst=store.save(first,before.id),savedSecond=store.save(second);
   const updated=metrics(before.date),names=new Set([before.rbt,input.first,input.second].filter((n):n is string=>!!n));const weeklyHours=updated.employees.filter(e=>names.has(e.name)).map(e=>({employee:e.name,week:updated.week,before:original.employees.find(x=>x.name===e.name)?.scheduled||0,after:e.scheduled,max:e.max}));const details={before,first,second,weeklyHours,hours:{},remainingGaps:0,recurrence:'Only this dated occurrence is split; other weeks are unchanged.'};
   if(!commit){db.exec('ROLLBACK');return details}
   const id=Number(db.prepare('INSERT INTO coverage_history(created_at,changes_json) VALUES(?,?)').run(new Date().toISOString(),JSON.stringify({kind:'split',before,first:savedFirst,second:savedSecond})).lastInsertRowid);db.exec('COMMIT');return {...details,id};
  }catch(e){db.exec('ROLLBACK');throw e}
 }
 function history(){return db.prepare('SELECT id,created_at AS createdAt,undone FROM coverage_history ORDER BY id DESC LIMIT 50').all()}
 function undo(id:number){
  const record=db.prepare('SELECT changes_json,undone FROM coverage_history WHERE id=?').get(id) as {changes_json:string;undone:number}|undefined;if(!record||record.undone)throw Error('Change not found or already undone.');
  const parsed=JSON.parse(record.changes_json) as Change[]|{kind:'split';before:Session;first:Session;second:Session}|{kind:'create';after:Session}|{kind:'delete';before:Session}|{kind:'remove_activity';before:Activity};
  if(!Array.isArray(parsed)){
   if(parsed.kind==='remove_activity'){
    const a=parsed.before;if(db.prepare('SELECT id FROM staff_activities WHERE id=?').get(a.id))throw Error('The activity ID is in use; cannot undo safely.');
    if(store.blackouts.occupied(a)||store.blackouts.blocked(a)||store.timeOff.onLeave(a.employee,a.date))throw Error('Availability changed; cannot restore the activity safely.');
    const employee=demoEmployees().find(e=>e.name===a.employee),week=mondayOf(a.date),paid=snapshot(week).filter(s=>s.rbt===a.employee&&s.status!=='canceled');
    if(employee&&paid.reduce((n,s)=>n+duration(s.start,s.end),duration(a.start,a.end))>employee.maxHours)throw Error('Restoring this activity would exceed maximum weekly hours.');
    if(!breaksSatisfied([...paid.filter(s=>s.date===a.date),a]))throw Error('Restoring this activity would violate the configured break policy.');
    db.exec('BEGIN IMMEDIATE');try{db.prepare('INSERT INTO staff_activities(id,date,start,end,employee,kind,label) VALUES(?,?,?,?,?,?,?)').run(a.id,a.date,a.start,a.end,a.employee,a.kind,a.label);db.prepare('UPDATE coverage_history SET undone=1 WHERE id=?').run(id);db.exec('COMMIT');return}catch(e){db.exec('ROLLBACK');throw e}
   }
   if(parsed.kind==='delete'){
    if(db.prepare('SELECT id FROM schedule_sessions WHERE id=?').get(parsed.before.id))throw Error('The deleted session ID is in use; cannot undo safely.');
    db.exec('BEGIN IMMEDIATE');try{const restored=store.save(parsed.before);db.prepare('UPDATE schedule_sessions SET id=?,template_id=? WHERE id=?').run(parsed.before.id,parsed.before.templateId,restored.id);db.prepare('UPDATE coverage_history SET undone=1 WHERE id=?').run(id);db.exec('COMMIT');return}catch(e){db.exec('ROLLBACK');throw e}
   }
   if(parsed.kind==='create'){
    const current=db.prepare('SELECT id,date,start,end,rbt,bcba,client,location,status,template_id AS templateId FROM schedule_sessions WHERE id=?').get(parsed.after.id) as unknown as Session|undefined;if(!current||JSON.stringify(current)!==JSON.stringify(parsed.after))throw Error('The created session has since been edited; cannot undo safely.');
    db.exec('BEGIN IMMEDIATE');try{store.remove(parsed.after.id);db.prepare('UPDATE coverage_history SET undone=1 WHERE id=?').run(id);db.exec('COMMIT');return}catch(e){db.exec('ROLLBACK');throw e}
   }
   if(parsed.kind!=='split')throw Error('Unknown history record.');
   for(const expected of [parsed.first,parsed.second]){const current=db.prepare('SELECT id,date,start,end,rbt,bcba,client,location,status,template_id AS templateId FROM schedule_sessions WHERE id=?').get(expected.id) as unknown as Session|undefined;if(!current||JSON.stringify(current)!==JSON.stringify(expected))throw Error('A changed session has since been edited; cannot undo safely.')}
   db.exec('BEGIN IMMEDIATE');try{store.remove(parsed.second.id);store.save(parsed.before,parsed.before.id);db.prepare('UPDATE coverage_history SET undone=1 WHERE id=?').run(id);db.exec('COMMIT');return}catch(e){db.exec('ROLLBACK');throw e}
  }
  const changes=parsed;
  for(const c of changes){const current=db.prepare('SELECT id,date,start,end,rbt,bcba,client,location,status,template_id AS templateId FROM schedule_sessions WHERE id=?').get(c.id) as unknown as Session|undefined;if(!current||(['date','start','end','rbt','bcba','client','location','status'] as const).some(key=>current[key]!==c.after[key]))throw Error('A changed session has since been edited; cannot undo safely.');store.list(c.before.date)}
  db.exec('BEGIN IMMEDIATE');try{for(const c of changes)db.prepare("UPDATE schedule_sessions SET status='canceled' WHERE id=?").run(c.id);for(const c of changes)store.save(c.before,c.id);db.prepare('UPDATE coverage_history SET undone=1 WHERE id=?').run(id);db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}
 }
 return {recommendations,preview,apply,history,undo,metrics,split,createAppointment,deleteAppointment,activities,removeActivity,recommendPeriod,weights,setWeights};
}

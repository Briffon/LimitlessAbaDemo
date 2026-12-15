import type {DatabaseSync} from 'node:sqlite';
import {demoEmployees,demoStaff,demoClient} from './demo-profiles.ts';
import {addDays,duration,mondayOf,type Session,type SessionInput,type createScheduleStore} from './schedule.ts';
import {recommendCoverage,defaultCoverageWeights,type CoverageWeights,type CoverageClient,type CoverageEmployee} from './coverage.ts';
import {isAvailable} from './availability-policy.ts';
import {demoOvertimePolicy} from './overtime-policy.ts';
import {breaksSatisfied,demoBreakPolicy} from './break-policy.ts';

type Store=ReturnType<typeof createScheduleStore>;
type Change={id:number;before:Session;after:SessionInput};
export function createCoverageService(db:DatabaseSync,store:Store){
 db.exec(`CREATE TABLE IF NOT EXISTS coverage_history(id INTEGER PRIMARY KEY, created_at TEXT NOT NULL, changes_json TEXT NOT NULL, undone INTEGER NOT NULL DEFAULT 0); CREATE TABLE IF NOT EXISTS coverage_weights(name TEXT PRIMARY KEY,value REAL NOT NULL)`);
 const keys=Object.keys(defaultCoverageWeights) as (keyof CoverageWeights)[];for(const key of keys)db.prepare('INSERT OR IGNORE INTO coverage_weights(name,value) VALUES(?,?)').run(key,defaultCoverageWeights[key]);
 function weights():CoverageWeights{const result={...defaultCoverageWeights};for(const row of db.prepare('SELECT name,value FROM coverage_weights').all() as {name:keyof CoverageWeights;value:number}[])if(keys.includes(row.name))result[row.name]=row.value;return result}
 function setWeights(input:unknown){if(!input||typeof input!=='object')throw Error('Weights are required.');const values=input as Record<string,unknown>;for(const key of keys)if(typeof values[key]!=='number'||!Number.isFinite(values[key])||Number(values[key])<0||Number(values[key])>20)throw Error('Each weight must be a number from 0 to 20.');db.exec('BEGIN IMMEDIATE');try{for(const key of keys)db.prepare('UPDATE coverage_weights SET value=? WHERE name=?').run(values[key] as number,key);db.exec('COMMIT');return weights()}catch(e){db.exec('ROLLBACK');throw e}}
 type Activity={id:number;date:string;start:string;end:string;employee:string;kind:string;label:string;client:string|null;sessionId:number|null};
 function activities(date:string):Activity[]{const week=mondayOf(date);return db.prepare('SELECT id,date,start,end,employee,kind,label,client,session_id AS sessionId FROM staff_activities WHERE date>=? AND date<? ORDER BY date,start,id').all(week,addDays(week,7)) as unknown as Activity[]}
 function snapshot(date:string,staff=activities(date)){return [...store.list(date),...staff.filter(a=>a.kind!=='break').map(a=>({id:-a.id,date:a.date,start:a.start,end:a.end,rbt:a.employee,bcba:'',client:'',location:'',status:'scheduled' as const,templateId:null}))]}
 function context(date:string,staff=activities(date)){
  const week=mondayOf(date),current=snapshot(date,staff),other=db.prepare('SELECT id,date,start,end,rbt,bcba,client,location,status,template_id AS templateId FROM schedule_sessions WHERE date>=? AND date<? AND (date<? OR date>=?)').all(addDays(week,-28),addDays(week,35),week,addDays(week,7)) as unknown as Session[];
  return [...current,...other];
 }
 function blocks(employee:string,p:{date:string;start:string;end:string;client:string;bcba?:string},staff=activities(p.date)){const activity=staff.find(a=>a.employee===employee&&a.date===p.date&&a.start<p.end&&a.end>p.start);const supervisor=p.bcba===undefined?[]:!demoStaff().some(x=>x.name===p.bcba&&x.qualifications.includes('BCBA'))?['No qualified supervising BCBA assigned']:store.timeOff.onLeave(p.bcba,p.date)?['Supervising BCBA has approved time off']:store.blackouts.blocked({...p,employee:p.bcba})?['Supervising BCBA has an approved availability restriction']:[];return [...supervisor,...(db.prepare('SELECT 1 FROM client_absences WHERE client=? AND start_date<=? AND end_date>=?').get(p.client,p.date,p.date)?['Client has a planned absence']:[]),...(store.timeOff.onLeave(employee,p.date)?['Approved time off']:[]),...(store.blackouts.blocked({...p,employee})?['Approved availability restriction']:[]),...(activity?['Overlapping '+activity.kind+' activity']:[])]}

 function profiles(_sessions:Session[]):CoverageEmployee[]{return demoEmployees()}
 function client(name:string,master=store.master()):CoverageClient{
  const templates=master.filter(x=>x.client===name),rows=templates.filter(x=>x.rbt),counts=new Map<string,number>();for(const row of rows)counts.set(row.rbt!,1+(counts.get(row.rbt!)||0));
  const ranked=[...counts].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]));const requested=templates.reduce((sum,row)=>sum+duration(row.start,row.end)*(row.recurrence==='weekly'?1:0.5),0)||(name==='Intake: River F.'?2:1),frequency=(values:string[])=>[...new Set(values)].sort((a,b)=>values.filter(v=>v===b).length-values.filter(v=>v===a).length||a.localeCompare(b))[0];return {...demoClient(name),primary:ranked[0]?.[0],secondary:ranked[1]?.[0],desiredWeeklyHours:requested,authorizedWeeklyHours:Math.ceil(requested/5)*5,supervisingBcba:frequency(templates.map(t=>t.bcba)),preferredDays:[...new Set(templates.map(t=>t.weekday))].sort(),preferredLocation:frequency(templates.map(t=>t.location))};
 }
 function recommendPeriod(request:{date:string;start:string;end:string;client:string;excludeId?:number;bcba?:string}){const original=request.excludeId?db.prepare('SELECT rbt,template_id AS templateId FROM schedule_sessions WHERE id=?').get(request.excludeId) as {rbt:string|null;templateId:number|null}|undefined:undefined,staff=activities(request.date),sessions=context(request.date,staff);return recommendCoverage({...request,templateId:original?.templateId,currentEmployee:original?.rbt},profiles(sessions),client(request.client),sessions,(employee,p)=>blocks(employee,p,staff),weights())}
 function recommendations(id:number){
  const row=db.prepare('SELECT id,date,start,end,rbt,bcba,client,location,status,template_id AS templateId FROM schedule_sessions WHERE id=?').get(id) as unknown as Session|undefined;
  if(!row)throw Error('Session not found.');
  const request={date:row.date,start:row.start,end:row.end,client:row.client,excludeId:row.id,bcba:row.bcba};
  const candidates=recommendPeriod(request);
  return {session:row,candidates};
 }
 // Revision binds approval to both the proposed change and the relevant schedule/policy state.
 function revision(kind:string,payload:unknown,dates:string[]){
  const weeks=[...new Set(dates.map(mondayOf))].sort();const data=weeks.map(week=>({week,sessions:db.prepare('SELECT * FROM schedule_sessions WHERE date>=? AND date<? ORDER BY id').all(week,addDays(week,7)),activities:db.prepare('SELECT * FROM staff_activities WHERE date>=? AND date<? ORDER BY id').all(week,addDays(week,7))}));
  const policies=['time_off_requests','blackouts','availability_restrictions','blackout_exemptions','client_absences','coverage_weights','recurring_assignments','recurring_patterns'].map(table=>db.prepare(`SELECT * FROM ${table} ORDER BY 1`).all());const names=(db.prepare('SELECT client FROM master_sessions UNION SELECT client FROM schedule_sessions ORDER BY client').all() as {client:string}[]).map(row=>row.client),clientPolicies=[...new Set([...names,'Intake: River F.','Intake: No Coverage'])].map(demoClient);const value=JSON.stringify({kind,payload,data,policies,breakPolicy:demoBreakPolicy,overtimePolicy:demoOvertimePolicy,profiles:demoStaff(),clientPolicies,master:db.prepare('SELECT * FROM master_sessions ORDER BY id').all()});let hash=14695981039346656037n;for(let i=0;i<value.length;i++)hash=BigInt.asUintN(64,(hash^BigInt(value.charCodeAt(i)))*1099511628211n);return hash.toString(16).padStart(16,'0');
 }
 function verifyRevision(expected:string|undefined,actual:string){if(expected!==undefined&&expected!==actual)throw Error('The schedule or policies changed. Refresh the preview.');}
 function summary(changes:Change[]){
  if(!Array.isArray(changes)||!changes.length||changes.length>500)throw Error('Choose 1–500 changes.');
  if(new Set(changes.map(c=>c.id)).size!==changes.length)throw Error('Each session may occur once.');
  const rows: Array<{before:Session;after:SessionInput}>=[];
  for(const change of changes){const current=db.prepare('SELECT id,date,start,end,rbt,bcba,client,location,status,template_id AS templateId FROM schedule_sessions WHERE id=?').get(change.id) as unknown as Session|undefined;if(!current||JSON.stringify(current)!==JSON.stringify(change.before))throw Error('The schedule changed. Refresh the preview.');rows.push({before:current,after:change.after})}
  const hours:Record<string,number>={};for(const {before,after} of rows){if(before.rbt&&before.status!=='canceled')hours[before.rbt]=(hours[before.rbt]||0)-duration(before.start,before.end);if(after.rbt&&after.status!=='canceled')hours[after.rbt]=(hours[after.rbt]||0)+duration(after.start,after.end)}
  const weekly=new Map<string,{employee:string;week:string;before:number;after:number;max:number}>();
  function entry(employee:string,date:string){const week=mondayOf(date),key=employee+'|'+week;let v=weekly.get(key);if(!v){const before=snapshot(week).filter(s=>s.rbt===employee&&s.status!=='canceled').reduce((n,s)=>n+duration(s.start,s.end),0);v={employee,week,before,after:before,max:demoEmployees().find(e=>e.name===employee)?.maxHours??0};weekly.set(key,v)}return v}
  for(const {before,after} of rows){if(before.rbt&&before.status!=='canceled')entry(before.rbt,before.date).after-=duration(before.start,before.end);if(after.rbt&&after.status!=='canceled')entry(after.rbt,after.date).after+=duration(after.start,after.end)}
  const linkedSupervision=rows.flatMap(({before})=>activities(before.date).filter(a=>a.kind==='supervision'&&a.sessionId===before.id));
  return {changes:rows,hours,weeklyHours:[...weekly.values()],linkedSupervision,remainingGaps:rows.filter(x=>x.after.status!=='canceled'&&!x.after.rbt).length,recurrence:'Only the selected dated occurrences change; templates and other weeks are unchanged.'};
 }
 type Series={templateId:number;fromDate:string;employee:string};
 type SeriesMove={templateId:number;effectiveWeek:string;weekday:number;start:string;end:string};
 function execute(changes:Change[],commit:boolean,expected?:string,series?:Series,move?:SeriesMove,observed?:Session[]){
  summary(changes);for(const c of changes)store.list(c.after.date);
  db.exec('BEGIN IMMEDIATE');try{
   const result=summary(changes),token=revision(move?'series_move':series?'series':'changes',move?{changes,move,observed}:series?{changes,series}:changes,changes.flatMap(c=>[c.before.date,c.after.date]));verifyRevision(expected,token);
   for(const c of changes)db.prepare("UPDATE schedule_sessions SET status='canceled' WHERE id=?").run(c.id);
   for(const c of changes){
    if(c.after.rbt && c.after.status!=='canceled'){
     const staff=activities(c.after.date),sessions=context(c.after.date,staff),request={date:c.after.date,start:c.after.start,end:c.after.end,client:c.after.client,excludeId:c.id,bcba:c.after.bcba,templateId:c.before.templateId,currentEmployee:c.before.rbt};
     const candidate=recommendCoverage(request,profiles(sessions),client(c.after.client),sessions,(employee,p)=>blocks(employee,p,staff),weights()).find(x=>x.employee===c.after.rbt);
     if(!candidate||!candidate.eligible)throw Error('Employee is not eligible: '+(candidate?.reasons.join('; ')||'unknown employee'));
    }
    store.save(c.after,c.id);
   }
   const weeks=[...new Set(changes.flatMap(c=>[mondayOf(c.before.date),mondayOf(c.after.date)]))],remainingGapsTotal=weeks.flatMap(week=>store.list(week)).filter(v=>v.status!=='canceled'&&(!v.rbt||v.status==='coverage')).length;
   if(!commit){db.exec('ROLLBACK');return {...result,remainingGapsTotal,token,recurrence:move?'The listed generated occurrences move, and future generated occurrences follow the new weekly pattern. Canceled occurrences and those with a different day or time are preserved. Future conflicts and absences can leave visits uncovered or canceled.':series?'The listed generated occurrences change, and this therapist is preferred on future generated occurrences from the effective date. Future conflicts, leave and other constraints leave visits open.':result.recurrence}}
   let record:unknown=changes;if(series){const inserted=db.prepare('INSERT INTO recurring_assignments(template_id,effective_date,employee) VALUES(?,?,?)').run(series.templateId,series.fromDate,series.employee);const occurrenceIds=(db.prepare('SELECT id FROM schedule_sessions WHERE template_id=? AND date>=? ORDER BY id').all(series.templateId,series.fromDate) as {id:number}[]).map(x=>x.id);record={kind:'series',series,assignmentId:Number(inserted.lastInsertRowid),occurrenceIds,changes};}if(move){const inserted=db.prepare('INSERT INTO recurring_patterns(template_id,effective_week,weekday,start,end) VALUES(?,?,?,?,?)').run(move.templateId,move.effectiveWeek,move.weekday,move.start,move.end);const occurrenceIds=(db.prepare('SELECT id FROM schedule_sessions WHERE template_id=? AND date>=? ORDER BY id').all(move.templateId,move.effectiveWeek) as {id:number}[]).map(x=>x.id);record={kind:'series_move',move,patternId:Number(inserted.lastInsertRowid),occurrenceIds,changes};}
   const id=Number(db.prepare('INSERT INTO coverage_history(created_at,changes_json) VALUES(?,?)').run(new Date().toISOString(),JSON.stringify(record)).lastInsertRowid);
   db.exec('COMMIT');return {...result,remainingGapsTotal,token,id};
  }catch(e){db.exec('ROLLBACK');throw e}
 }
 function assignSeries(before:Session,employee:string,commit:boolean,expected?:string){
  if(!before?.templateId||!employee)throw Error('Choose a recurring appointment and therapist.');
  const current=db.prepare('SELECT id,date,start,end,rbt,bcba,client,location,status,template_id AS templateId FROM schedule_sessions WHERE id=?').get(before.id) as unknown as Session|undefined;
  if(!current||JSON.stringify(current)!==JSON.stringify(before))throw Error('The appointment changed. Refresh the preview.');
  if(db.prepare('SELECT 1 FROM recurring_assignments WHERE template_id=? AND effective_date>=?').get(before.templateId,before.date))throw Error('An existing series assignment begins on or after this date.');
  const rows=db.prepare("SELECT id,date,start,end,rbt,bcba,client,location,status,template_id AS templateId FROM schedule_sessions WHERE template_id=? AND date>=? AND status!='canceled' ORDER BY date,id").all(before.templateId,before.date) as unknown as Session[];
  const changes=rows.map(row=>({id:row.id,before:row,after:{date:row.date,start:row.start,end:row.end,rbt:employee,bcba:row.bcba,client:row.client,location:row.location,status:'scheduled' as const}}));
  return execute(changes,commit,expected,{templateId:before.templateId,fromDate:before.date,employee});
 }
 function moveSeries(before:Session,date:string,start:string,end:string,commit:boolean,expected?:string){
  if(!before?.templateId)throw Error('Choose a recurring appointment.');
  const current=db.prepare('SELECT id,date,start,end,rbt,bcba,client,location,status,template_id AS templateId FROM schedule_sessions WHERE id=?').get(before.id) as unknown as Session|undefined;
  if(!current||JSON.stringify(current)!==JSON.stringify(before))throw Error('The appointment changed. Refresh the preview.');
  const effectiveWeek=mondayOf(before.date);if(mondayOf(date)!==effectiveWeek)throw Error('Choose a new day in the same week as the selected occurrence.');
  const weekday=Math.round((new Date(date+'T00:00:00Z').getTime()-new Date(effectiveWeek+'T00:00:00Z').getTime())/86400000);if(weekday<0||weekday>5)throw Error('Choose Monday through Saturday.');
  if(db.prepare('SELECT 1 FROM recurring_patterns WHERE template_id=? AND effective_week>=?').get(before.templateId,effectiveWeek))throw Error('An existing series move begins on or after this week.');
  const oldWeekday=Math.round((new Date(before.date+'T00:00:00Z').getTime()-new Date(effectiveWeek+'T00:00:00Z').getTime())/86400000);
  const rows=db.prepare("SELECT id,date,start,end,rbt,bcba,client,location,status,template_id AS templateId FROM schedule_sessions WHERE template_id=? AND date>=? ORDER BY date,id").all(before.templateId,effectiveWeek) as unknown as Session[];
  const matching=rows.filter(row=>row.status!=='canceled'&&row.start===before.start&&row.end===before.end&&row.date===addDays(mondayOf(row.date),oldWeekday));
  const changes=matching.map(row=>({id:row.id,before:row,after:{date:addDays(mondayOf(row.date),weekday),start,end,rbt:row.rbt,bcba:row.bcba,client:row.client,location:row.location,status:row.status}}));
  const result=execute(changes,commit,expected,undefined,{templateId:before.templateId,effectiveWeek,weekday,start,end},rows);return {...result,preservedExceptions:rows.length-matching.length};
 }
 function preview(changes:Change[]){return execute(changes,false)}
 function apply(changes:Change[],expected?:string){return execute(changes,true,expected) as ReturnType<typeof summary>&{id:number}}
 function metrics(date:string){
  const visits=store.list(date),staff=activities(date),employees=demoStaff().map(employee=>{const scheduled=visits.filter(v=>v.rbt===employee.name&&v.status!=='canceled').reduce((n,v)=>n+duration(v.start,v.end),0)+staff.filter(a=>a.employee===employee.name&&a.kind!=='break').reduce((n,a)=>n+duration(a.start,a.end),0);return {name:employee.name,role:employee.role,employment:employee.employment,qualifications:employee.qualifications,availableDays:employee.availableDays,availabilityStart:employee.start,availabilityEnd:employee.end,saturdayParity:employee.saturdayParity||null,preferredClients:employee.preferredClients||[],preferredDays:employee.preferredDays||[],emergencyCoverage:employee.emergencyCoverage||false,contracted:employee.contractedHours,scheduled,target:employee.targetHours,max:employee.maxHours,deficit:Math.max(0,employee.targetHours-scheduled),overtime:Math.max(0,scheduled-demoOvertimePolicy.thresholdHours),overtimeRisk:employee.maxHours>demoOvertimePolicy.thresholdHours&&scheduled>=demoOvertimePolicy.thresholdHours-demoOvertimePolicy.riskWithinHours,nearMaximum:scheduled>=employee.maxHours-demoOvertimePolicy.nearMaximumHours}});
  const master=store.master(),clients=new Map<string,number>();for(const v of visits)if(v.status!=='canceled')clients.set(v.client,(clients.get(v.client)||0)+(v.rbt?duration(v.start,v.end):0));
  const directHours=visits.filter(v=>v.status!=='canceled'&&v.rbt).reduce((n,v)=>n+duration(v.start,v.end),0),totalHours=directHours+staff.filter(a=>a.kind!=='break').reduce((n,a)=>n+duration(a.start,a.end),0);
  const clientAbsences=db.prepare('SELECT id,client,start_date AS startDate,end_date AS endDate,reason FROM client_absences WHERE start_date<? AND end_date>=? ORDER BY start_date,client').all(addDays(mondayOf(date),7),mondayOf(date));
  const pendingTimeOff=Number((db.prepare("SELECT COUNT(*) AS n FROM time_off_requests WHERE status='pending' AND start_date<? AND end_date>=?").get(addDays(mondayOf(date),7),mondayOf(date)) as {n:number}).n);
  return {week:mondayOf(date),activities:staff,clientAbsences,pendingTimeOff,directHours,totalHours,adminHours:staff.filter(a=>a.kind==='admin').reduce((n,a)=>n+duration(a.start,a.end),0),supervisionHours:staff.filter(a=>a.kind==='supervision').reduce((n,a)=>n+duration(a.start,a.end),0),breakHours:staff.filter(a=>a.kind==='break').reduce((n,a)=>n+duration(a.start,a.end),0),assignedHours:employees.reduce((n,e)=>n+e.scheduled,0),uncovered:visits.filter(v=>v.status!=='canceled'&&(!v.rbt||v.status==='coverage')).length,canceledHours:visits.filter(v=>v.status==='canceled'&&v.rbt).reduce((n,v)=>n+duration(v.start,v.end),0),employees,clients:[...clients].map(([name,hours])=>{const profile=client(name,master);return {name,hours,authorized:profile.authorizedWeeklyHours,requested:profile.desiredWeeklyHours,requiredQualifications:profile.requiredQualifications,excludedEmployees:profile.excludedEmployees,primary:profile.primary,secondary:profile.secondary,supervisingBcba:profile.supervisingBcba,preferredDays:profile.preferredDays,preferredLocation:profile.preferredLocation}})};
 }
 function metricsRange(date:string,weeks:number){
  if(!Number.isInteger(weeks)||weeks<1||weeks>5)throw Error('Choose between one and five weeks.');const periods=Array.from({length:weeks},(_,i)=>metrics(addDays(mondayOf(date),i*7))),base=periods[0];if(weeks===1)return {...base,weeks};
  const employees=base.employees.map(e=>{const values=periods.map(p=>p.employees.find(x=>x.name===e.name)!);return {...e,scheduled:values.reduce((n,v)=>n+v.scheduled,0),contracted:values.reduce((n,v)=>n+(v.contracted||0),0),target:values.reduce((n,v)=>n+v.target,0),max:values.reduce((n,v)=>n+v.max,0),deficit:values.reduce((n,v)=>n+v.deficit,0),overtime:values.reduce((n,v)=>n+v.overtime,0),overtimeRisk:values.some(v=>v.overtimeRisk),nearMaximum:values.some(v=>v.nearMaximum)}});
  const clients=new Map<string,(typeof base.clients)[number]>();for(const period of periods)for(const c of period.clients){const old=clients.get(c.name);if(old){old.hours+=c.hours;old.authorized=(old.authorized||0)+(c.authorized||0);old.requested=(old.requested||0)+(c.requested||0)}else clients.set(c.name,{...c})}
  const sum=(key:'directHours'|'totalHours'|'adminHours'|'supervisionHours'|'breakHours'|'assignedHours'|'uncovered'|'canceledHours')=>periods.reduce((n,p)=>n+p[key],0);
  const pendingTimeOff=Number((db.prepare("SELECT COUNT(*) AS n FROM time_off_requests WHERE status='pending' AND start_date<? AND end_date>=?").get(addDays(mondayOf(date),7*weeks),mondayOf(date)) as {n:number}).n);
  return {...base,weeks,pendingTimeOff,activities:periods.flatMap(p=>p.activities),clientAbsences:[...new Map(periods.flatMap(p=>p.clientAbsences).map(a=>[a.id,a])).values()],employees,clients:[...clients.values()],directHours:sum('directHours'),totalHours:sum('totalHours'),adminHours:sum('adminHours'),supervisionHours:sum('supervisionHours'),breakHours:sum('breakHours'),assignedHours:sum('assignedHours'),uncovered:sum('uncovered'),canceledHours:sum('canceledHours')};
 }
 function supervisionCandidates(id:number){
  const a=db.prepare('SELECT id,date,start,end,employee,kind,label,client,session_id AS sessionId FROM staff_activities WHERE id=?').get(id) as unknown as Activity|undefined;
  if(!a||a.kind!=='supervision'||!a.sessionId)throw Error('Choose a client-linked supervision appointment.');
  const visit=db.prepare('SELECT id,date,start,end,rbt,bcba,client,location,status,template_id AS templateId FROM schedule_sessions WHERE id=?').get(a.sessionId) as unknown as Session|undefined;
  if(!visit||visit.status==='canceled'||!visit.rbt||visit.date!==a.date||visit.client!==a.client||visit.bcba!==a.employee||visit.start>a.start||visit.end<a.end)throw Error('The linked visit is no longer compatible.');
  const staff=activities(a.date),paid=snapshot(a.date,staff),policy=weights();
  const candidates=demoStaff().filter(e=>e.qualifications.includes('BCBA')).map(employee=>{
   const assigned=paid.filter(v=>v.rbt===employee.name&&v.id!==-a.id),weeklyHours=assigned.reduce((n,v)=>n+duration(v.start,v.end),0),projectedHours=weeklyHours+duration(a.start,a.end),reasons:string[]=[];
   if(employee.name===a.employee)reasons.push('Already assigned to this supervision');
   if(!isAvailable(employee,a.date,a.start,a.end))reasons.push('Outside configured availability');
   if(store.timeOff.onLeave(employee.name,a.date))reasons.push('Approved time off');
   if(store.blackouts.blocked({employee:employee.name,date:a.date,start:visit.start,end:visit.end}))reasons.push('Approved availability restriction during the client visit');
   if(staff.some(v=>v.id!==a.id&&v.employee===employee.name&&v.date===a.date&&v.start<a.end&&v.end>a.start))reasons.push('Overlapping staff activity');
   if(projectedHours>employee.maxHours)reasons.push('Exceeds maximum weekly hours');
   if(!breaksSatisfied([...assigned.filter(v=>v.date===a.date),a]))reasons.push('Configured break requirement');
   const familiar=Number((db.prepare("SELECT COUNT(*) AS n FROM schedule_sessions WHERE bcba=? AND client=? AND status!='canceled' AND id!=? AND date>=? AND date<?").get(employee.name,visit.client,visit.id,addDays(mondayOf(a.date),-28),addDays(mondayOf(a.date),35)) as {n:number}).n),series=visit.templateId?Number((db.prepare("SELECT COUNT(*) AS n FROM schedule_sessions WHERE bcba=? AND template_id=? AND status!='canceled' AND id!=? AND date>=? AND date<?").get(employee.name,visit.templateId,visit.id,addDays(mondayOf(a.date),-28),addDays(mondayOf(a.date),35)) as {n:number}).n):0,adjacent=assigned.some(v=>v.date===a.date&&(v.end===a.start||v.start===a.end));
   const components=reasons.length?{}:{deficit:Math.min(Math.max(employee.targetHours-weeklyHours,0),10)*policy.deficit,overtime:-Math.max(0,projectedHours-demoOvertimePolicy.thresholdHours)*policy.overtime,familiarity:Math.min(familiar,5)*policy.familiarity,consistency:Math.min(series,5)*policy.consistency,gap:(adjacent?1:0)*policy.gap},score=reasons.length?null:Object.values(components).reduce((n,v)=>n+v,0);
   return {employee:employee.name,eligible:!reasons.length,reasons:reasons.length?reasons:[`Qualified BCBA; available; ${Math.max(0,employee.targetHours-weeklyHours).toFixed(1)} hours below target`,...(familiar?[`Familiar with client (${familiar} recorded visits)`]:[]),...(series?[`Assigned to ${series} other occurrences of this series`]:[])],weeklyHours,projectedHours,components,score};
  }).sort((x,y)=>Number(y.eligible)-Number(x.eligible)||(y.score??0)-(x.score??0)||x.employee.localeCompare(y.employee));
  return {activity:a,visit,candidates};
 }
 function reassignSupervision(input:{before:Activity;replacement:string},commit:boolean,expected?:string){
  const before=input?.before;if(!before||!input.replacement)throw Error('Choose a supervision appointment and replacement BCBA.');
  const initial=supervisionCandidates(before.id);if(JSON.stringify(initial.activity)!==JSON.stringify(before))throw Error('The supervision appointment changed. Refresh the preview.');store.list(before.date);
  db.exec('BEGIN IMMEDIATE');try{
   const current=supervisionCandidates(before.id);if(JSON.stringify(current.activity)!==JSON.stringify(before))throw Error('The supervision appointment changed. Refresh the preview.');
   const token=revision('supervision',input,[before.date]);verifyRevision(expected,token);const candidate=current.candidates.find(c=>c.employee===input.replacement);if(!candidate?.eligible)throw Error('BCBA is not eligible: '+(candidate?.reasons.join('; ')||'unknown employee'));
   const original=metrics(before.date),beforeVisit=current.visit;db.prepare('DELETE FROM staff_activities WHERE id=?').run(before.id);const afterVisit=store.save({...beforeVisit,bcba:input.replacement},beforeVisit.id);
   const afterActivity={...before,employee:input.replacement};db.prepare('INSERT INTO staff_activities(id,date,start,end,employee,kind,label,client,session_id) VALUES(?,?,?,?,?,?,?,?,?)').run(afterActivity.id,afterActivity.date,afterActivity.start,afterActivity.end,afterActivity.employee,afterActivity.kind,afterActivity.label,afterActivity.client,afterActivity.sessionId);
   const updated=metrics(before.date),names=new Set([before.employee,input.replacement]),weeklyHours=updated.employees.filter(e=>names.has(e.name)).map(e=>({employee:e.name,week:updated.week,before:original.employees.find(x=>x.name===e.name)?.scheduled||0,after:e.scheduled,max:e.max}));
   const remainingGapsTotal=store.list(before.date).filter(v=>v.status!=='canceled'&&(!v.rbt||v.status==='coverage')).length,details={before:beforeVisit,after:afterVisit,beforeActivity:before,afterActivity,weeklyHours,hours:{},remainingGaps:0,remainingGapsTotal,token,recurrence:'The linked visit and this supervision occurrence change together; other weeks are unchanged.'};
   if(!commit){db.exec('ROLLBACK');return details}const id=Number(db.prepare('INSERT INTO coverage_history(created_at,changes_json) VALUES(?,?)').run(new Date().toISOString(),JSON.stringify({kind:'reassign_supervision',beforeActivity:before,afterActivity,beforeVisit,afterVisit})).lastInsertRowid);db.exec('COMMIT');return {...details,id};
  }catch(e){db.exec('ROLLBACK');throw e}
 }
 function removeActivity(before:Activity,commit:boolean,expected?:string){
  if(!before||!Number.isSafeInteger(before.id)||!['admin','supervision'].includes(before.kind))throw Error('Choose an administrative or supervision activity.');
  const current=db.prepare('SELECT id,date,start,end,employee,kind,label,client,session_id AS sessionId FROM staff_activities WHERE id=?').get(before.id) as unknown as Activity|undefined;
  if(!current||JSON.stringify(current)!==JSON.stringify(before))throw Error('The activity changed. Refresh the preview.');
  store.list(before.date);db.exec('BEGIN IMMEDIATE');try{
   const original=metrics(before.date),token=revision('activity',before,[before.date]);verifyRevision(expected,token);
   db.prepare('DELETE FROM staff_activities WHERE id=?').run(before.id);const updated=metrics(before.date),weeklyHours=updated.employees.filter(e=>e.name===before.employee).map(e=>({employee:e.name,week:updated.week,before:original.employees.find(x=>x.name===e.name)?.scheduled||0,after:e.scheduled,max:e.max}));
   const remainingGapsTotal=store.list(before.date).filter(v=>v.status!=='canceled'&&(!v.rbt||v.status==='coverage')).length;const details={before,weeklyHours,hours:{},remainingGaps:0,remainingGapsTotal,token,recurrence:'Only this dated staff activity is removed; other activities are unchanged.'};
   if(!commit){db.exec('ROLLBACK');return details}const id=Number(db.prepare('INSERT INTO coverage_history(created_at,changes_json) VALUES(?,?)').run(new Date().toISOString(),JSON.stringify({kind:'remove_activity',before})).lastInsertRowid);db.exec('COMMIT');return {...details,id};
  }catch(e){db.exec('ROLLBACK');throw e}
 }
 function deleteAppointment(before:Session,commit:boolean,expected?:string){
  if(!before||!Number.isSafeInteger(before.id))throw Error('Choose an appointment.');const current=db.prepare('SELECT id,date,start,end,rbt,bcba,client,location,status,template_id AS templateId FROM schedule_sessions WHERE id=?').get(before.id) as unknown as Session|undefined;
  if(!current||JSON.stringify(current)!==JSON.stringify(before))throw Error('The schedule changed. Refresh the preview.');store.list(before.date);db.exec('BEGIN IMMEDIATE');try{
   const original=metrics(before.date),token=revision('delete',before,[before.date]);verifyRevision(expected,token);store.remove(before.id);const updated=metrics(before.date),weeklyHours=updated.employees.filter(e=>e.name===before.rbt).map(e=>({employee:e.name,week:updated.week,before:original.employees.find(x=>x.name===e.name)?.scheduled||0,after:e.scheduled,max:e.max}));
   const remainingGapsTotal=store.list(before.date).filter(v=>v.status!=='canceled'&&(!v.rbt||v.status==='coverage')).length;const details={before,weeklyHours,hours:{},remainingGaps:0,remainingGapsTotal,token,recurrence:'Only this dated occurrence is removed; the template and other weeks are unchanged.'};if(!commit){db.exec('ROLLBACK');return details}
   const id=Number(db.prepare('INSERT INTO coverage_history(created_at,changes_json) VALUES(?,?)').run(new Date().toISOString(),JSON.stringify({kind:'delete',before})).lastInsertRowid);db.exec('COMMIT');return {...details,id};
  }catch(e){db.exec('ROLLBACK');throw e}
 }
 function createAppointment(input:SessionInput,commit:boolean,expected?:string){
  store.list(input.date);db.exec('BEGIN IMMEDIATE');try{
   const original=metrics(input.date),token=revision('create',input,[input.date]);verifyRevision(expected,token);const saved=store.save(input),updated=metrics(input.date),weeklyHours=updated.employees.filter(e=>e.name===input.rbt).map(e=>({employee:e.name,week:updated.week,before:original.employees.find(x=>x.name===e.name)?.scheduled||0,after:e.scheduled,max:e.max}));
   const remainingGapsTotal=store.list(saved.date).filter(v=>v.status!=='canceled'&&(!v.rbt||v.status==='coverage')).length;const details={created:saved,weeklyHours,hours:{},remainingGaps:saved.rbt?0:1,remainingGapsTotal,token,recurrence:'This creates one dated occurrence; no recurring template changes.'};
   if(!commit){db.exec('ROLLBACK');return details}
   const id=Number(db.prepare('INSERT INTO coverage_history(created_at,changes_json) VALUES(?,?)').run(new Date().toISOString(),JSON.stringify({kind:'create',after:saved})).lastInsertRowid);db.exec('COMMIT');return {...details,id};
  }catch(e){db.exec('ROLLBACK');throw e}
 }
 function split(input:{before:Session;splitTime:string;first:string;second:string},commit:boolean,expected?:string){
  const before=input?.before;if(!before||!input.first||!input.second||input.first===input.second||!/^([01]\d|2[0-3]):[0-5]\d$/.test(input.splitTime)||input.splitTime<=before.start||input.splitTime>=before.end||before.status==='canceled')throw Error('Choose two different employees and a split time within the appointment.');
  const current=db.prepare('SELECT id,date,start,end,rbt,bcba,client,location,status,template_id AS templateId FROM schedule_sessions WHERE id=?').get(before.id) as unknown as Session|undefined;
  if(!current||JSON.stringify(current)!==JSON.stringify(before))throw Error('The schedule changed. Refresh the preview.');
  const first:SessionInput={...before,end:input.splitTime,rbt:input.first,status:'scheduled'},second:SessionInput={...before,start:input.splitTime,rbt:input.second,status:'scheduled'};
  store.list(before.date);
  db.exec('BEGIN IMMEDIATE');try{
   const original=metrics(before.date),token=revision('split',input,[before.date]);verifyRevision(expected,token);
   db.prepare("UPDATE schedule_sessions SET status='canceled' WHERE id=?").run(before.id);
   const savedFirst=store.save(first,before.id),savedSecond=store.save(second);
   const updated=metrics(before.date),names=new Set([before.rbt,input.first,input.second].filter((n):n is string=>!!n));const weeklyHours=updated.employees.filter(e=>names.has(e.name)).map(e=>({employee:e.name,week:updated.week,before:original.employees.find(x=>x.name===e.name)?.scheduled||0,after:e.scheduled,max:e.max}));const remainingGapsTotal=store.list(before.date).filter(v=>v.status!=='canceled'&&(!v.rbt||v.status==='coverage')).length;const details={before,first,second,weeklyHours,hours:{},remainingGaps:0,remainingGapsTotal,token,recurrence:'Only this dated occurrence is split; other weeks are unchanged.'};
   if(!commit){db.exec('ROLLBACK');return details}
   const id=Number(db.prepare('INSERT INTO coverage_history(created_at,changes_json) VALUES(?,?)').run(new Date().toISOString(),JSON.stringify({kind:'split',before,first:savedFirst,second:savedSecond})).lastInsertRowid);db.exec('COMMIT');return {...details,id};
  }catch(e){db.exec('ROLLBACK');throw e}
 }
 function history(){return db.prepare('SELECT id,created_at AS createdAt,undone FROM coverage_history ORDER BY id DESC LIMIT 50').all()}
 function undo(id:number){
  const record=db.prepare('SELECT changes_json,undone FROM coverage_history WHERE id=?').get(id) as {changes_json:string;undone:number}|undefined;if(!record||record.undone)throw Error('Change not found or already undone.');
  const parsed=JSON.parse(record.changes_json) as Change[]|{kind:'split';before:Session;first:Session;second:Session}|{kind:'create';after:Session}|{kind:'delete';before:Session}|{kind:'remove_activity';before:Activity}|{kind:'reassign_supervision';beforeActivity:Activity;afterActivity:Activity;beforeVisit:Session;afterVisit:Session}|{kind:'series';series:Series;assignmentId:number;occurrenceIds:number[];changes:Change[]}|{kind:'series_move';move:SeriesMove;patternId:number;occurrenceIds:number[];changes:Change[]};
  if(!Array.isArray(parsed)){
   if(parsed.kind==='series_move'){
    const pattern=db.prepare('SELECT template_id AS templateId,effective_week AS effectiveWeek,weekday,start,end FROM recurring_patterns WHERE id=?').get(parsed.patternId);const ids=(db.prepare('SELECT id FROM schedule_sessions WHERE template_id=? AND date>=? ORDER BY id').all(parsed.move.templateId,parsed.move.effectiveWeek) as {id:number}[]).map(x=>x.id);
    if(JSON.stringify(pattern)!==JSON.stringify(parsed.move)||JSON.stringify(ids)!==JSON.stringify(parsed.occurrenceIds))throw Error('Series pattern or generated occurrences changed; cannot undo safely.');
    for(const c of parsed.changes){const current=db.prepare('SELECT id,date,start,end,rbt,bcba,client,location,status,template_id AS templateId FROM schedule_sessions WHERE id=?').get(c.id) as unknown as Session|undefined;if(!current||(['date','start','end','rbt','bcba','client','location','status'] as const).some(key=>current[key]!==c.after[key]))throw Error('A series occurrence changed; cannot undo safely.')}
    db.exec('BEGIN IMMEDIATE');try{db.prepare('DELETE FROM recurring_patterns WHERE id=?').run(parsed.patternId);for(const c of parsed.changes)db.prepare("UPDATE schedule_sessions SET status='canceled' WHERE id=?").run(c.id);for(const c of parsed.changes)store.save(c.before,c.id);db.prepare('UPDATE coverage_history SET undone=1 WHERE id=?').run(id);db.exec('COMMIT');return}catch(e){db.exec('ROLLBACK');throw e}
   }
   if(parsed.kind==='series'){
    const assignment=db.prepare('SELECT template_id AS templateId,effective_date AS fromDate,employee FROM recurring_assignments WHERE id=?').get(parsed.assignmentId);
    const ids=(db.prepare('SELECT id FROM schedule_sessions WHERE template_id=? AND date>=? ORDER BY id').all(parsed.series.templateId,parsed.series.fromDate) as {id:number}[]).map(x=>x.id);
    if(JSON.stringify(assignment)!==JSON.stringify(parsed.series)||JSON.stringify(ids)!==JSON.stringify(parsed.occurrenceIds))throw Error('Series assignments or generated occurrences changed; cannot undo safely.');
    for(const c of parsed.changes){const current=db.prepare('SELECT id,date,start,end,rbt,bcba,client,location,status,template_id AS templateId FROM schedule_sessions WHERE id=?').get(c.id) as unknown as Session|undefined;if(!current||(['date','start','end','rbt','bcba','client','location','status'] as const).some(key=>current[key]!==c.after[key]))throw Error('A series occurrence changed; cannot undo safely.')}
    db.exec('BEGIN IMMEDIATE');try{db.prepare('DELETE FROM recurring_assignments WHERE id=?').run(parsed.assignmentId);for(const c of parsed.changes)db.prepare("UPDATE schedule_sessions SET status='canceled' WHERE id=?").run(c.id);for(const c of parsed.changes)store.save(c.before,c.id);db.prepare('UPDATE coverage_history SET undone=1 WHERE id=?').run(id);db.exec('COMMIT');return}catch(e){db.exec('ROLLBACK');throw e}
   }
   if(parsed.kind==='reassign_supervision'){
    db.exec('BEGIN IMMEDIATE');try{
     const current=supervisionCandidates(parsed.afterActivity.id);if(JSON.stringify(current.activity)!==JSON.stringify(parsed.afterActivity)||JSON.stringify(current.visit)!==JSON.stringify(parsed.afterVisit))throw Error('The linked records changed; cannot undo safely.');
     const candidate=current.candidates.find(c=>c.employee===parsed.beforeActivity.employee);if(!candidate?.eligible)throw Error('The original BCBA is no longer eligible; cannot undo safely.');
     db.prepare('DELETE FROM staff_activities WHERE id=?').run(parsed.afterActivity.id);store.save(parsed.beforeVisit,parsed.beforeVisit.id);const a=parsed.beforeActivity;db.prepare('INSERT INTO staff_activities(id,date,start,end,employee,kind,label,client,session_id) VALUES(?,?,?,?,?,?,?,?,?)').run(a.id,a.date,a.start,a.end,a.employee,a.kind,a.label,a.client,a.sessionId);db.prepare('UPDATE coverage_history SET undone=1 WHERE id=?').run(id);db.exec('COMMIT');return;
    }catch(e){db.exec('ROLLBACK');throw e}
   }
   if(parsed.kind==='remove_activity'){
    const a=parsed.before;if(db.prepare('SELECT id FROM staff_activities WHERE id=?').get(a.id))throw Error('The activity ID is in use; cannot undo safely.');
    if(store.blackouts.blocked(a)||store.timeOff.onLeave(a.employee,a.date))throw Error('Availability changed; cannot restore the activity safely.');
    if(a.kind==='supervision'){const visit=db.prepare('SELECT date,start,end,rbt,bcba,client,status FROM schedule_sessions WHERE id=?').get(a.sessionId) as {date:string;start:string;end:string;rbt:string|null;bcba:string;client:string;status:string}|undefined;if(!visit||visit.status==='canceled'||!visit.rbt||visit.date!==a.date||visit.client!==a.client||visit.bcba!==a.employee||visit.start>a.start||visit.end<a.end)throw Error('The linked appointment changed; cannot restore supervision safely.');if(db.prepare('SELECT 1 FROM staff_activities WHERE employee=? AND date=? AND start<? AND end>?').get(a.employee,a.date,a.end,a.start))throw Error('Availability changed; cannot restore the activity safely.')}
    else if(store.blackouts.occupied(a))throw Error('Availability changed; cannot restore the activity safely.');
    const employee=demoStaff().find(e=>e.name===a.employee),week=mondayOf(a.date),paid=snapshot(week).filter(s=>s.rbt===a.employee&&s.status!=='canceled');
    if(employee&&paid.reduce((n,s)=>n+duration(s.start,s.end),duration(a.start,a.end))>employee.maxHours)throw Error('Restoring this activity would exceed maximum weekly hours.');
    if(!breaksSatisfied([...paid.filter(s=>s.date===a.date),a]))throw Error('Restoring this activity would violate the configured break policy.');
    db.exec('BEGIN IMMEDIATE');try{db.prepare('INSERT INTO staff_activities(id,date,start,end,employee,kind,label,client,session_id) VALUES(?,?,?,?,?,?,?,?,?)').run(a.id,a.date,a.start,a.end,a.employee,a.kind,a.label,a.client,a.sessionId);db.prepare('UPDATE coverage_history SET undone=1 WHERE id=?').run(id);db.exec('COMMIT');return}catch(e){db.exec('ROLLBACK');throw e}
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
 return {recommendations,preview,apply,assignSeries,moveSeries,history,undo,metrics,metricsRange,split,createAppointment,deleteAppointment,activities,removeActivity,recommendPeriod,weights,setWeights,supervisionCandidates,reassignSupervision};
}

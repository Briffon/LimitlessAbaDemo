import type { DatabaseSync } from 'node:sqlite';
import {addFictionalSchedule} from './demo-data.ts';
import {createBlackoutStore} from './blackouts.ts';
import {createTimeOffStore} from './time-off.ts';
import {demoEmployees,demoStaff,eligibilityReasons} from './demo-profiles.ts';
import {isAvailable} from './availability-policy.ts';
import {breaksSatisfied} from './break-policy.ts';

export type SessionInput = { date:string; start:string; end:string; rbt:string|null; bcba:string; client:string; location:string; status:'scheduled'|'coverage'|'canceled' };
export type Session = SessionInput & { id:number; templateId:number|null };
const DAY=86400000;
export function dateOf(value:string): Date {
 if(!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('Use a valid date in YYYY-MM-DD format.');
 const d=new Date(value+'T00:00:00Z');
 if(Number.isNaN(d.getTime()) || d.toISOString().slice(0,10)!==value) throw new Error('Invalid date.');
 return d;
}
export function mondayOf(value:string): string { const d=dateOf(value); d.setUTCDate(d.getUTCDate()-((d.getUTCDay()+6)%7)); return d.toISOString().slice(0,10); }
export function addDays(value:string,days:number):string {return new Date(dateOf(value).getTime()+days*DAY).toISOString().slice(0,10);}
export function duration(start:string,end:string):number {const m=(s:string)=>Number(s.slice(0,2))*60+Number(s.slice(3));return (m(end)-m(start))/60;}
const validTime=(s:unknown)=>typeof s==='string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
export function validate(input:unknown):SessionInput {
 if(!input || typeof input!=='object') throw new Error('Session details are required.');
 const x=input as Record<string,unknown>;
 if(typeof x.date!=='string') throw new Error('Date is required.'); dateOf(x.date); if(dateOf(x.date).getUTCDay()===0) throw new Error('Sessions must be scheduled Monday through Saturday.');
 if(!validTime(x.start)||!validTime(x.end)||String(x.start)>=String(x.end)) throw new Error('End time must be after start time.');
 for(const key of ['bcba','client','location']) if(typeof x[key]!=='string'||!(x[key] as string).trim()||(x[key] as string).length>100) throw new Error(key+' is required.');
 if(x.rbt!==null && (typeof x.rbt!=='string'||!x.rbt.trim()||x.rbt.length>100)) throw new Error('Choose an RBT or leave unassigned.');
 if(!['scheduled','coverage','canceled'].includes(String(x.status))) throw new Error('Invalid status.');
 if(x.status==='scheduled'&&!x.rbt)throw new Error('Assign an RBT or mark the appointment as needing coverage.');
 return {date:x.date,start:x.start as string,end:x.end as string,rbt:x.rbt as string|null,bcba:(x.bcba as string).trim(),client:(x.client as string).trim(),location:(x.location as string).trim(),status:x.status as SessionInput['status']};
}
const seed=[
 [0,'09:00','11:00','Maya Chen','Dr. Elena Rivera','Oliver W.','North Clinic','weekly'],
 [0,'11:30','13:30','Jordan Ellis','Dr. Elena Rivera','Oliver W.','North Clinic','weekly'],
 [0,'09:00','12:00','Avery Brooks','Dr. Sam Patel','Lily M.','South Clinic','weekly'],
 [1,'09:00','12:00','Maya Chen','Dr. Sam Patel','Noah K.','North Clinic','weekly'],
 [1,'13:00','16:00','Jordan Ellis','Dr. Elena Rivera','Sofia R.','North Clinic','weekly'],
 [2,'09:00','12:00',null,'Dr. Elena Rivera','Oliver W.','North Clinic','weekly'],
 [2,'13:00','16:00','Avery Brooks','Dr. Sam Patel','Lily M.','South Clinic','weekly'],
 [3,'09:00','12:00','Jordan Ellis','Dr. Sam Patel','Noah K.','North Clinic','weekly'],
 [3,'13:00','15:00','Maya Chen','Dr. Elena Rivera','Sofia R.','North Clinic','weekly'],
 [4,'09:00','12:00','Avery Brooks','Dr. Elena Rivera','Oliver W.','North Clinic','weekly'],
 [4,'13:00','16:00','Maya Chen','Dr. Sam Patel','Lily M.','South Clinic','weekly'],
 [5,'09:00','12:00','Jordan Ellis','Dr. Sam Patel','Noah K.','North Clinic','alternate_a'],
 [5,'09:00','12:00','Avery Brooks','Dr. Elena Rivera','Sofia R.','North Clinic','alternate_b']
] as const;

export function createScheduleStore(db:DatabaseSync) {
 db.exec(`CREATE TABLE IF NOT EXISTS master_sessions(id INTEGER PRIMARY KEY, weekday INTEGER NOT NULL, start TEXT NOT NULL, end TEXT NOT NULL, rbt TEXT, bcba TEXT NOT NULL, client TEXT NOT NULL, location TEXT NOT NULL, recurrence TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS recurring_patterns(id INTEGER PRIMARY KEY, template_id INTEGER NOT NULL, effective_week TEXT NOT NULL, weekday INTEGER NOT NULL, start TEXT NOT NULL, end TEXT NOT NULL, UNIQUE(template_id,effective_week));
 CREATE TABLE IF NOT EXISTS recurring_assignments(id INTEGER PRIMARY KEY, template_id INTEGER NOT NULL, effective_date TEXT NOT NULL, employee TEXT NOT NULL, UNIQUE(template_id,effective_date));
 CREATE TABLE IF NOT EXISTS schedule_weeks(week TEXT PRIMARY KEY);
 CREATE TABLE IF NOT EXISTS schedule_sessions(id INTEGER PRIMARY KEY, date TEXT NOT NULL, start TEXT NOT NULL, end TEXT NOT NULL, rbt TEXT, bcba TEXT NOT NULL, client TEXT NOT NULL, location TEXT NOT NULL, status TEXT NOT NULL, template_id INTEGER);
 CREATE INDEX IF NOT EXISTS schedule_date_idx ON schedule_sessions(date);
 CREATE TABLE IF NOT EXISTS staff_activities(id INTEGER PRIMARY KEY,date TEXT NOT NULL,start TEXT NOT NULL,end TEXT NOT NULL,employee TEXT NOT NULL,kind TEXT NOT NULL,label TEXT NOT NULL);
 CREATE INDEX IF NOT EXISTS staff_activity_date_idx ON staff_activities(date,employee);
 CREATE TABLE IF NOT EXISTS client_absences(id INTEGER PRIMARY KEY,client TEXT NOT NULL,start_date TEXT NOT NULL,end_date TEXT NOT NULL,reason TEXT NOT NULL);`);
 const activityColumns=db.prepare('PRAGMA table_info(staff_activities)').all() as {name:string}[];if(!activityColumns.some(c=>c.name==='client'))db.exec('ALTER TABLE staff_activities ADD COLUMN client TEXT');if(!activityColumns.some(c=>c.name==='session_id'))db.exec('ALTER TABLE staff_activities ADD COLUMN session_id INTEGER');
 const blackouts=createBlackoutStore(db),timeOff=createTimeOffStore(db);
 if(!(db.prepare('SELECT COUNT(*) n FROM master_sessions').get() as {n:number}).n) {
  const stmt=db.prepare('INSERT INTO master_sessions(weekday,start,end,rbt,bcba,client,location,recurrence) VALUES(?,?,?,?,?,?,?,?)');
  for(const row of seed) stmt.run(...row);
 }
 addFictionalSchedule(db);
 function master(){return db.prepare('SELECT id,weekday,start,end,rbt,bcba,client,location,recurrence FROM master_sessions ORDER BY weekday,start,id').all() as unknown as Array<{id:number;weekday:number;start:string;end:string;rbt:string|null;bcba:string;client:string;location:string;recurrence:string}>}
 function ensureWeek(input:string) {
  const week=mondayOf(input);
  if(db.prepare('SELECT week FROM schedule_weeks WHERE week=?').get(week)) return week;
  const parity=Math.round((dateOf(week).getTime()-dateOf('2026-01-05').getTime())/(7*DAY));
  const insert=db.prepare('INSERT INTO schedule_sessions(date,start,end,rbt,bcba,client,location,status,template_id) VALUES(?,?,?,?,?,?,?,?,?)');
  db.exec('BEGIN IMMEDIATE');
  try {
   if(!db.prepare('SELECT week FROM schedule_weeks WHERE week=?').get(week)){
    for(const template of master()){
     const pattern=db.prepare('SELECT weekday,start,end FROM recurring_patterns WHERE template_id=? AND effective_week<=? ORDER BY effective_week DESC LIMIT 1').get(template.id,week) as {weekday:number;start:string;end:string}|undefined;
     const row=pattern?{...template,...pattern}:template;
     const even=((parity%2)+2)%2===0;
     if(row.recurrence==='alternate_a'&&!even || row.recurrence==='alternate_b'&&even) continue;
     const date=addDays(week,row.weekday);
     const absent=!!db.prepare('SELECT 1 FROM client_absences WHERE client=? AND start_date<=? AND end_date>=?').get(row.client,date,date);
     const series=db.prepare('SELECT employee FROM recurring_assignments WHERE template_id=? AND effective_date<=? ORDER BY effective_date DESC LIMIT 1').get(row.id,addDays(week,6)) as {employee:string}|undefined;
     let rbt=series?.employee??row.rbt;
     if(rbt&&!absent){
      const employee=demoEmployees().find(e=>e.name===rbt),period={employee:rbt,date,start:row.start,end:row.end},day=db.prepare("SELECT start,end FROM schedule_sessions WHERE rbt=? AND date=? AND status!='canceled'").all(rbt,date) as {start:string;end:string}[],weekVisits=db.prepare("SELECT start,end FROM schedule_sessions WHERE rbt=? AND date>=? AND date<? AND status!='canceled'").all(rbt,week,addDays(week,7)) as {start:string;end:string}[],staff=db.prepare("SELECT date,start,end,kind FROM staff_activities WHERE employee=? AND date>=? AND date<?").all(rbt,week,addDays(week,7)) as {date:string;start:string;end:string;kind:string}[],paid=staff.filter(a=>a.kind!=='break');
      if(!employee||!isAvailable(employee,date,row.start,row.end)||eligibilityReasons(rbt,row.client).length>0||timeOff.onLeave(rbt,date)||blackouts.blocked(period)||day.some(v=>v.start<row.end&&v.end>row.start)||staff.some(a=>a.date===date&&a.start<row.end&&a.end>row.start)||weekVisits.reduce((n,v)=>n+duration(v.start,v.end),duration(row.start,row.end))+paid.reduce((n,v)=>n+duration(v.start,v.end),0)>employee.maxHours||!breaksSatisfied([...day,...paid.filter(a=>a.date===date),row]))rbt=null;
     }
     const bcba=timeOff.onLeave(row.bcba,date)||blackouts.blocked({employee:row.bcba,date,start:row.start,end:row.end})?'':row.bcba;
     const clientConflict=!!db.prepare("SELECT 1 FROM schedule_sessions WHERE client=? AND date=? AND status!='canceled' AND start<? AND end>?").get(row.client,date,row.end,row.start);
     insert.run(date,row.start,row.end,rbt,bcba,row.client,row.location,absent||clientConflict?'canceled':rbt&&bcba?'scheduled':'coverage',row.id);
    }
    db.prepare('INSERT INTO schedule_weeks(week) VALUES(?)').run(week);
   }
   db.exec('COMMIT');
  } catch(e){db.exec('ROLLBACK');throw e}
  return week;
 }
 function list(input:string):Session[] {
  const week=ensureWeek(input);
  return db.prepare('SELECT id,date,start,end,rbt,bcba,client,location,status,template_id AS templateId FROM schedule_sessions WHERE date>=? AND date<? ORDER BY date,start,id').all(week,addDays(week,7)) as unknown as Session[];
 }
 function conflict(x:SessionInput,id?:number) {
  if(!x.rbt||x.status==='canceled') return false;
  ensureWeek(x.date);
  return !!db.prepare("SELECT id FROM schedule_sessions WHERE date=? AND rbt=? AND status!='canceled' AND start<? AND end>? AND id!=? LIMIT 1").get(x.date,x.rbt,x.end,x.start,id??-1);
 }
 function save(input:unknown,id?:number):Session {
  const x=validate(input);
  if(id!==undefined && !db.prepare('SELECT id FROM schedule_sessions WHERE id=?').get(id)) throw new Error('Session not found.');
  if(id!==undefined){const linked=db.prepare("SELECT date,start,end,employee,client FROM staff_activities WHERE kind='supervision' AND session_id=?").all(id) as {date:string;start:string;end:string;employee:string;client:string}[];if(linked.some(a=>x.status==='canceled'||!x.rbt||a.date!==x.date||a.client!==x.client||a.employee!==x.bcba||a.start<x.start||a.end>x.end))throw Error('Remove or reschedule linked supervision before changing this appointment.');}
  ensureWeek(x.date);
  if(x.status!=='canceled'&&!demoStaff().some(p=>p.name===x.bcba&&p.qualifications.includes('BCBA')))throw Error('Choose a qualified demo BCBA.');
  if(x.status!=='canceled'&&db.prepare('SELECT 1 FROM client_absences WHERE client=? AND start_date<=? AND end_date>=?').get(x.client,x.date,x.date))throw Error('This client has a planned absence on this date.');
  if(x.status!=='canceled'&&(timeOff.onLeave(x.bcba,x.date)||(x.rbt&&timeOff.onLeave(x.rbt,x.date))))throw new Error('This employee has approved time off on this date. Choose another employee.');
  if(x.status!=='canceled'&&blackouts.blocked({employee:x.bcba,date:x.date,start:x.start,end:x.end})) throw new Error('This BCBA has an approved availability restriction during this session. An employee-approved exemption is required.');
  if(x.rbt&&x.status!=='canceled'&&blackouts.blocked({employee:x.rbt,date:x.date,start:x.start,end:x.end})) throw new Error('This employee has an approved availability restriction during this session. An employee-approved exemption is required.');
  if(x.rbt&&x.status!=='canceled'){const reasons=eligibilityReasons(x.rbt,x.client);if(reasons.length)throw Error('Employee is not eligible: '+reasons.join('; '))}
  if(x.rbt&&x.status!=='canceled'){
   const employee=demoEmployees().find(e=>e.name===x.rbt)!;if(!isAvailable(employee,x.date,x.start,x.end))throw Error('This employee is outside configured availability.');
   const week=mondayOf(x.date),visits=db.prepare("SELECT start,end FROM schedule_sessions WHERE rbt=? AND date>=? AND date<? AND status!='canceled' AND id!=?").all(x.rbt,week,addDays(week,7),id??-1) as {start:string;end:string}[];
   const activities=db.prepare("SELECT start,end,kind FROM staff_activities WHERE employee=? AND date>=? AND date<?").all(x.rbt,week,addDays(week,7)) as {start:string;end:string;kind:string}[];
   if(visits.reduce((sum,v)=>sum+duration(v.start,v.end),duration(x.start,x.end))+activities.filter(a=>a.kind!=='break').reduce((sum,a)=>sum+duration(a.start,a.end),0)>employee.maxHours)throw Error('This employee would exceed their maximum weekly hours.');
   if(db.prepare("SELECT 1 FROM staff_activities WHERE employee=? AND date=? AND start<? AND end>?").get(x.rbt,x.date,x.end,x.start))throw Error('This employee has an overlapping staff activity.');
   const day=db.prepare("SELECT start,end FROM schedule_sessions WHERE rbt=? AND date=? AND status!='canceled' AND id!=?").all(x.rbt,x.date,id??-1) as {start:string;end:string}[];const paid=db.prepare("SELECT start,end FROM staff_activities WHERE employee=? AND date=? AND kind!='break'").all(x.rbt,x.date) as {start:string;end:string}[];if(!breaksSatisfied([...day,...paid,x]))throw Error('This employee needs a configured break before this appointment.');
  }
  if(conflict(x,id)) throw new Error('This RBT already has an overlapping session on that date.');
  if(x.status!=='canceled' && db.prepare("SELECT id FROM schedule_sessions WHERE date=? AND client=? AND status!='canceled' AND start<? AND end>? AND id!=? LIMIT 1").get(x.date,x.client,x.end,x.start,id??-1)) throw new Error('This client already has an overlapping session on that date.');
  let savedId=id;
  if(id===undefined){ensureWeek(x.date);const result=db.prepare('INSERT INTO schedule_sessions(date,start,end,rbt,bcba,client,location,status) VALUES(?,?,?,?,?,?,?,?)').run(x.date,x.start,x.end,x.rbt,x.bcba,x.client,x.location,x.status);savedId=Number(result.lastInsertRowid);}
  else db.prepare('UPDATE schedule_sessions SET date=?,start=?,end=?,rbt=?,bcba=?,client=?,location=?,status=? WHERE id=?').run(x.date,x.start,x.end,x.rbt,x.bcba,x.client,x.location,x.status,id);
  return db.prepare('SELECT id,date,start,end,rbt,bcba,client,location,status,template_id AS templateId FROM schedule_sessions WHERE id=?').get(savedId!) as unknown as Session;
 }
 function remove(id:number){if(db.prepare("SELECT 1 FROM staff_activities WHERE kind='supervision' AND session_id=?").get(id))throw Error('Remove linked supervision before removing this appointment.');return Number(db.prepare('DELETE FROM schedule_sessions WHERE id=?').run(id).changes)>0}
 return {master,list,save,remove,blackouts,timeOff};
}

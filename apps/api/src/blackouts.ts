import type {DatabaseSync} from 'node:sqlite';
import {dateOf} from './schedule.ts';

type Period={employee:string;date:string;start:string;end:string};
const time=(v:unknown)=>typeof v==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(v);
function period(input:unknown,employee:string):Period {
 if(!input||typeof input!=='object')throw Error('Period is required.');
 const x=input as Record<string,unknown>;
 if(typeof x.date!=='string')throw Error('Date is required.');
 dateOf(x.date);
 if(!time(x.start)||!time(x.end)||String(x.start)>=String(x.end))throw Error('End time must be after start time.');
 return {employee,date:x.date,start:x.start as string,end:x.end as string};
}
export function createBlackoutStore(db:DatabaseSync){
 db.exec(`CREATE TABLE IF NOT EXISTS blackouts(id INTEGER PRIMARY KEY, employee TEXT NOT NULL, date TEXT NOT NULL, start TEXT NOT NULL, end TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending');
 CREATE TABLE IF NOT EXISTS availability_restrictions(id INTEGER PRIMARY KEY, employee TEXT NOT NULL, weekdays TEXT NOT NULL, start_date TEXT NOT NULL, end_date TEXT, start TEXT NOT NULL, end TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending');
 CREATE TABLE IF NOT EXISTS blackout_exemptions(id INTEGER PRIMARY KEY, employee TEXT NOT NULL, date TEXT NOT NULL, start TEXT NOT NULL, end TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', requested_by TEXT NOT NULL);`);
 const hasException=(p:Period,start:string,end:string)=>!!db.prepare("SELECT 1 FROM blackout_exemptions WHERE employee=? AND date=? AND status='approved' AND start<=? AND end>=?").get(p.employee,p.date,start,end);
 const blocked=(p:Period)=>{
  const oneOff=db.prepare("SELECT start,end FROM blackouts WHERE employee=? AND date=? AND status='approved' AND start<? AND end>?").all(p.employee,p.date,p.end,p.start) as {start:string;end:string}[];
  if(oneOff.some(b=>!hasException(p,b.start>p.start?b.start:p.start,b.end<p.end?b.end:p.end)))return true;
  const day=dateOf(p.date).getUTCDay();
  const rules=db.prepare("SELECT weekdays,start,end FROM availability_restrictions WHERE employee=? AND status='approved' AND start_date<=? AND (end_date IS NULL OR end_date>=?) AND start<? AND end>?").all(p.employee,p.date,p.date,p.end,p.start) as {weekdays:string;start:string;end:string}[];
  return rules.some(b=>(JSON.parse(b.weekdays) as number[]).includes(day)&&!hasException(p,b.start>p.start?b.start:p.start,b.end<p.end?b.end:p.end));
 };
 const occupied=(p:Period,id?:number)=>!!db.prepare("SELECT 1 FROM schedule_sessions WHERE date=? AND (rbt=? OR bcba=?) AND status!='canceled' AND start<? AND end>? AND id!=? LIMIT 1").get(p.date,p.employee,p.employee,p.end,p.start,id??-1)||!!db.prepare("SELECT 1 FROM staff_activities WHERE date=? AND employee=? AND start<? AND end>? LIMIT 1").get(p.date,p.employee,p.end,p.start);
 function request(input:unknown,employee:string){const p=period(input,employee);const result=db.prepare('INSERT INTO blackouts(employee,date,start,end) VALUES(?,?,?,?)').run(p.employee,p.date,p.start,p.end);return Number(result.lastInsertRowid)}
 function pending(id:number){return db.prepare("SELECT * FROM blackouts WHERE id=? AND status='pending'").get(id) as Period|undefined}
 function review(id:number,status:string){if(!['approved','denied'].includes(status))throw Error('Invalid decision.');const row=db.prepare("SELECT * FROM blackouts WHERE id=? AND status='pending'").get(id) as Period|undefined;if(!row)throw Error('Pending request not found.');if(status==='approved'&&occupied(row))throw Error('This employee already has a conflicting session. Reassign or cancel it before approving.');db.prepare('UPDATE blackouts SET status=? WHERE id=?').run(status,id)}
 function requestExemption(input:unknown,employee:string,requestedBy:string){const p=period(input,employee);if(!blocked(p))throw Error('There is no approved restriction requiring an exemption for this period.');if(db.prepare("SELECT 1 FROM blackout_exemptions WHERE employee=? AND date=? AND start=? AND end=? AND status='pending'").get(p.employee,p.date,p.start,p.end))throw Error('An exemption request for this period is already pending.');const result=db.prepare('INSERT INTO blackout_exemptions(employee,date,start,end,requested_by) VALUES(?,?,?,?,?)').run(p.employee,p.date,p.start,p.end,requestedBy);return Number(result.lastInsertRowid)}
 function reviewExemption(id:number,employee:string,status:string){if(!['approved','denied'].includes(status))throw Error('Invalid decision.');const result=db.prepare("UPDATE blackout_exemptions SET status=? WHERE id=? AND employee=? AND status='pending'").run(status,id,employee);if(!result.changes)throw Error('Pending exemption request not found.')}
 function restrictionInput(input:unknown,employee:string){
  if(!input||typeof input!=='object')throw Error('Restriction details required.');
  const x=input as Record<string,unknown>,p=period({date:x.startDate,start:x.start,end:x.end},employee);
  if(!Array.isArray(x.weekdays)||!x.weekdays.length||x.weekdays.some(d=>!Number.isInteger(d)||d<1||d>6))throw Error('Choose at least one day Monday through Saturday.');
  const weekdays=[...new Set(x.weekdays as number[])].sort();
  let endDate:string|null=null;
  if(x.endDate){if(typeof x.endDate!=='string')throw Error('Invalid end date.');dateOf(x.endDate);if(x.endDate<p.date)throw Error('End date must not be before the start date.');endDate=x.endDate}
  return {...p,weekdays,endDate};
 }
 function requestRestriction(input:unknown,employee:string){const x=restrictionInput(input,employee);return Number(db.prepare('INSERT INTO availability_restrictions(employee,weekdays,start_date,end_date,start,end) VALUES(?,?,?,?,?,?)').run(employee,JSON.stringify(x.weekdays),x.date,x.endDate,x.start,x.end).lastInsertRowid)}
 function reviewRestriction(id:number,status:string){
  if(!['approved','denied'].includes(status))throw Error('Invalid decision.');
  const row=db.prepare("SELECT * FROM availability_restrictions WHERE id=? AND status='pending'").get(id) as {employee:string;weekdays:string;start_date:string;end_date:string|null;start:string;end:string}|undefined;
  if(!row)throw Error('Pending restriction not found.');
  if(status==='approved'){
   const visits=db.prepare("SELECT date,start,end FROM schedule_sessions WHERE (rbt=? OR bcba=?) AND status!='canceled' AND date>=? AND (? IS NULL OR date<=?) AND start<? AND end>?").all(row.employee,row.employee,row.start_date,row.end_date,row.end_date,row.end,row.start) as {date:string;start:string;end:string}[];
   const clash=visits.find(v=>(JSON.parse(row.weekdays) as number[]).includes(dateOf(v.date).getUTCDay())&&!hasException({employee:row.employee,...v},row.start>v.start?row.start:v.start,row.end<v.end?row.end:v.end));
   if(clash)throw Error('Existing scheduled sessions conflict with this restriction, including '+clash.date+' '+clash.start+'–'+clash.end+'. Reassign or cancel those sessions before approving.');
   const activities=db.prepare("SELECT date,start,end FROM staff_activities WHERE employee=? AND date>=? AND (? IS NULL OR date<=?) AND start<? AND end>?").all(row.employee,row.start_date,row.end_date,row.end_date,row.end,row.start) as {date:string;start:string;end:string}[];
   const activity=activities.find(v=>(JSON.parse(row.weekdays) as number[]).includes(dateOf(v.date).getUTCDay())&&!hasException({employee:row.employee,...v},row.start>v.start?row.start:v.start,row.end<v.end?row.end:v.end));if(activity)throw Error('Existing staff activities conflict with this restriction, including '+activity.date+'.');
  }
  db.prepare('UPDATE availability_restrictions SET status=? WHERE id=?').run(status,id);
 }
 function list(employee?:string){return {restrictions:(employee?db.prepare('SELECT * FROM availability_restrictions WHERE employee=? ORDER BY id DESC').all(employee):db.prepare('SELECT * FROM availability_restrictions ORDER BY id DESC').all()).map(row=>({...row,weekdays:JSON.parse(String(row.weekdays))})),blackouts:employee?db.prepare('SELECT * FROM blackouts WHERE employee=? ORDER BY date DESC,id DESC').all(employee):db.prepare('SELECT * FROM blackouts ORDER BY date DESC,id DESC').all(),exemptions:employee?db.prepare('SELECT * FROM blackout_exemptions WHERE employee=? ORDER BY date DESC,id DESC').all(employee):db.prepare('SELECT * FROM blackout_exemptions ORDER BY date DESC,id DESC').all()}}
 return {blocked,occupied,request,review,requestExemption,reviewExemption,list,period,pending,requestRestriction,reviewRestriction,restrictionInput};
}

import type {DatabaseSync} from 'node:sqlite';
import {dateOf} from './schedule.ts';

type TimeOff={id:number;employee:string;start_date:string;end_date:string;note:string;status:string;kind:'PTO'|'UTO'};
export function createTimeOffStore(db:DatabaseSync){
 db.exec("CREATE TABLE IF NOT EXISTS time_off_requests (id INTEGER PRIMARY KEY, employee TEXT NOT NULL, start_date TEXT NOT NULL, end_date TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'pending', kind TEXT NOT NULL DEFAULT 'PTO')");
 const columns=db.prepare('PRAGMA table_info(time_off_requests)').all() as {name:string}[];if(!columns.some(c=>c.name==='kind'))db.exec("ALTER TABLE time_off_requests ADD COLUMN kind TEXT NOT NULL DEFAULT 'PTO'");
 function request(input:unknown,employee:string){
  if(!input||typeof input!=='object')throw Error('Enter the requested dates.');
  const x=input as Record<string,unknown>;
  if(typeof x.startDate!=='string'||typeof x.endDate!=='string')throw Error('Enter the first and last day off.');
  const start=dateOf(x.startDate),end=dateOf(x.endDate);
  if(end<start)throw Error('The last day cannot be before the first day.');
  if(end.getTime()-start.getTime()>365*86400000)throw Error('Choose a period of one year or less.');
  if(x.kind!==undefined&&x.kind!=='PTO'&&x.kind!=='UTO')throw Error('Choose PTO or UTO.');
  if(x.note!==undefined&&(typeof x.note!=='string'||x.note.length>500))throw Error('Note must be 500 characters or less.');
  const r=db.prepare('INSERT INTO time_off_requests(employee,start_date,end_date,note,kind) VALUES(?,?,?,?,?)').run(employee,x.startDate,x.endDate,String(x.note||'').trim(),String(x.kind||'PTO'));return Number(r.lastInsertRowid);
 }
 function list(employee?:string){return (employee?db.prepare('SELECT * FROM time_off_requests WHERE employee=? ORDER BY id DESC').all(employee):db.prepare('SELECT * FROM time_off_requests ORDER BY id DESC').all()) as unknown as TimeOff[]}
 function onLeave(employee:string,date:string){return !!db.prepare("SELECT 1 FROM time_off_requests WHERE employee=? AND status='approved' AND start_date<=? AND end_date>=? LIMIT 1").get(employee,date,date)}
 function review(id:number,status:string){
  if(!['approved','denied'].includes(status))throw Error('Invalid decision.');
  const row=db.prepare("SELECT * FROM time_off_requests WHERE id=? AND status='pending'").get(id) as unknown as TimeOff|undefined;
  if(!row)throw Error('Pending time-off request not found.');
  if(status==='approved'){
   const conflict=db.prepare("SELECT date,start,end FROM schedule_sessions WHERE (rbt=? OR bcba=?) AND status!='canceled' AND date>=? AND date<=? ORDER BY date,start LIMIT 1").get(row.employee,row.employee,row.start_date,row.end_date) as {date:string;start:string;end:string}|undefined;
   if(conflict)throw Error('Resolve existing sessions before approving time off. First conflict: '+conflict.date+' '+conflict.start+'–'+conflict.end+'.');
   const activity=db.prepare("SELECT date,start,end FROM staff_activities WHERE employee=? AND date>=? AND date<=? ORDER BY date,start LIMIT 1").get(row.employee,row.start_date,row.end_date) as {date:string;start:string;end:string}|undefined;if(activity)throw Error('Resolve existing staff activities before approving time off. First conflict: '+activity.date+' '+activity.start+'–'+activity.end+'.');
  }
  db.prepare('UPDATE time_off_requests SET status=? WHERE id=?').run(status,id);
 }
 return {request,list,onLeave,review};
}

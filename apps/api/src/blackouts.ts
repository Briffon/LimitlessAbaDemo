import {DatabaseSync} from 'node:sqlite';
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
 CREATE TABLE IF NOT EXISTS blackout_exemptions(id INTEGER PRIMARY KEY, employee TEXT NOT NULL, date TEXT NOT NULL, start TEXT NOT NULL, end TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', requested_by TEXT NOT NULL);`);
 const blocked=(p:Period)=>!!db.prepare(`SELECT 1 FROM blackouts b WHERE b.employee=? AND b.date=? AND b.status='approved' AND b.start<? AND b.end>?
 AND NOT EXISTS (SELECT 1 FROM blackout_exemptions e WHERE e.employee=b.employee AND e.date=b.date AND e.status='approved' AND e.start<=max(b.start,?) AND e.end>=min(b.end,?)) LIMIT 1`).get(p.employee,p.date,p.end,p.start,p.start,p.end);
 const occupied=(p:Period,id?:number)=>!!db.prepare("SELECT 1 FROM schedule_sessions WHERE date=? AND (rbt=? OR bcba=?) AND status!='canceled' AND start<? AND end>? AND id!=? LIMIT 1").get(p.date,p.employee,p.employee,p.end,p.start,id??-1);
 function request(input:unknown,employee:string){const p=period(input,employee);const result=db.prepare('INSERT INTO blackouts(employee,date,start,end) VALUES(?,?,?,?)').run(p.employee,p.date,p.start,p.end);return Number(result.lastInsertRowid)}
 function pending(id:number){return db.prepare("SELECT * FROM blackouts WHERE id=? AND status='pending'").get(id) as Period|undefined}
 function review(id:number,status:string){if(!['approved','denied'].includes(status))throw Error('Invalid decision.');const row=db.prepare("SELECT * FROM blackouts WHERE id=? AND status='pending'").get(id) as Period|undefined;if(!row)throw Error('Pending request not found.');if(status==='approved'&&occupied(row))throw Error('This employee already has a conflicting session. Reassign or cancel it before approving.');db.prepare('UPDATE blackouts SET status=? WHERE id=?').run(status,id)}
 function requestExemption(input:unknown,employee:string,requestedBy:string){const p=period(input,employee);if(!blocked(p))throw Error('There is no approved blackout requiring an exemption for this period.');if(db.prepare("SELECT 1 FROM blackout_exemptions WHERE employee=? AND date=? AND start=? AND end=? AND status='pending'").get(p.employee,p.date,p.start,p.end))throw Error('An exemption request for this period is already pending.');const result=db.prepare('INSERT INTO blackout_exemptions(employee,date,start,end,requested_by) VALUES(?,?,?,?,?)').run(p.employee,p.date,p.start,p.end,requestedBy);return Number(result.lastInsertRowid)}
 function reviewExemption(id:number,employee:string,status:string){if(!['approved','denied'].includes(status))throw Error('Invalid decision.');const result=db.prepare("UPDATE blackout_exemptions SET status=? WHERE id=? AND employee=? AND status='pending'").run(status,id,employee);if(!result.changes)throw Error('Pending exemption request not found.')}
 function list(employee?:string){return {blackouts:employee?db.prepare('SELECT * FROM blackouts WHERE employee=? ORDER BY date DESC,id DESC').all(employee):db.prepare('SELECT * FROM blackouts ORDER BY date DESC,id DESC').all(),exemptions:employee?db.prepare('SELECT * FROM blackout_exemptions WHERE employee=? ORDER BY date DESC,id DESC').all(employee):db.prepare('SELECT * FROM blackout_exemptions ORDER BY date DESC,id DESC').all()}}
 return {blocked,occupied,request,review,requestExemption,reviewExemption,list,period,pending};
}

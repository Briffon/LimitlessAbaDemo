import {DatabaseSync} from 'node:sqlite';
import {addDays,createScheduleStore,dateOf,mondayOf} from './schedule.ts';

// Explicit sample data, not approval of employee-submitted requests.
export function seedDemoBlackouts(db:DatabaseSync,today:string){
 const store=createScheduleStore(db);
 db.exec('CREATE TABLE IF NOT EXISTS demo_seed_receipts (name TEXT PRIMARY KEY)');
 if(db.prepare('SELECT name FROM demo_seed_receipts WHERE name=?').get('blackouts-v1'))return [];
 const week=mondayOf(today), next=addDays(week,7);
 const dates=[today, next, addDays(next,1),addDays(next,2)].map(d=>dateOf(d).getUTCDay()===0?addDays(d,1):d);
 const candidates=[['Maya Chen',dates[0]],['Jordan Ellis',dates[1]],['Avery Brooks',dates[2]],['Maya Chen',dates[3]]] as const;
 const slots=[['09:00','12:00'],['12:00','15:00'],['15:00','18:00'],['18:00','20:00']] as const;
 const created:{employee:string;date:string;start:string;end:string}[]=[];
 for(const [,date] of candidates)store.list(date);
 db.exec('BEGIN IMMEDIATE');
 try{
 for(const [employee,date] of candidates){
  const slot=slots.find(([start,end])=>!store.blackouts.occupied({employee,date,start,end})&&!store.blackouts.blocked({employee,date,start,end})&&!db.prepare("SELECT 1 FROM blackouts WHERE employee=? AND date=? AND start<? AND end>?").get(employee,date,end,start));
  if(!slot)continue;
  const [start,end]=slot;
  db.prepare("INSERT INTO blackouts(employee,date,start,end,status) VALUES(?,?,?,?, 'approved')").run(employee,date,start,end);
  created.push({employee,date,start,end});
 }
 db.prepare('INSERT INTO demo_seed_receipts(name) VALUES(?)').run('blackouts-v1');
 db.exec('COMMIT');
 return created;
 }catch(e){db.exec('ROLLBACK');throw e}
}

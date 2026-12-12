import type {DatabaseSync} from 'node:sqlite';
import {addDays,createScheduleStore,mondayOf} from './schedule.ts';
import {fictionalRbtNames} from './demo-data.ts';

// Pre-existing fictional examples; submitted requests are never approved here.
export function seedRestrictionExamples(db:DatabaseSync,today:string){
 const store=createScheduleStore(db);
 db.exec('CREATE TABLE IF NOT EXISTS demo_seed_receipts (name TEXT PRIMARY KEY)');
 if(db.prepare('SELECT name FROM demo_seed_receipts WHERE name=?').get('restrictions-v1'))return [];
 store.list(today);
 const week=mondayOf(today);
 const startNext=addDays(week,7);store.list(startNext);
 const max=db.prepare('SELECT max(week) as week FROM schedule_weeks').get() as {week:string|null};
 const future=max.week?addDays(max.week,7):startNext;
 const names=['Maya Chen','Jordan Ellis','Avery Brooks',...fictionalRbtNames];
 const free=(employee:string,weekdays:number[],startDate:string,start:string,end:string)=>{
  const rows=db.prepare("SELECT date,start,end FROM schedule_sessions WHERE rbt=? AND date>=? AND status!='canceled' AND start<? AND end>?").all(employee,startDate,end,start) as {date:string}[];
  return !rows.some(r=>weekdays.includes(new Date(r.date+'T00:00:00Z').getUTCDay())) &&
   !db.prepare('SELECT 1 FROM availability_restrictions WHERE employee=?').get(employee);
 };
 const name=names.find(n=>free(n,[1,2,3,4,5],today,'15:00','23:59'));
 const second=names.find(n=>n!==name&&free(n,[2,4],future,'00:00','23:59'));
 const entries=[...(name?[{employee:name,weekdays:[1,2,3,4,5],startDate:today,start:'15:00',end:'23:59'}]:[]),...(second?[{employee:second,weekdays:[2,4],startDate:future,start:'00:00',end:'23:59'}]:[])];
 db.exec('BEGIN IMMEDIATE');
 try{
  for(const e of entries)db.prepare("INSERT INTO availability_restrictions(employee,weekdays,start_date,end_date,start,end,status) VALUES(?,?,?,NULL,?,?,'approved')").run(e.employee,JSON.stringify(e.weekdays),e.startDate,e.start,e.end);
  db.prepare('INSERT INTO demo_seed_receipts(name) VALUES(?)').run('restrictions-v1');
  db.exec('COMMIT');return entries;
 }catch(e){db.exec('ROLLBACK');throw e}
}

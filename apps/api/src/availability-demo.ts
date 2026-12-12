import type {DatabaseSync} from 'node:sqlite';
import {addDays,createScheduleStore,mondayOf} from './schedule.ts';
import {fictionalRbtNames,fictionalBcbaNames} from './demo-data.ts';

// These are pre-existing fictional demo records; no submitted request is approved.
export function seedAvailabilityDistribution(db:DatabaseSync,today:string){
 const store=createScheduleStore(db);
 db.exec('CREATE TABLE IF NOT EXISTS demo_seed_receipts (name TEXT PRIMARY KEY)');
 if(db.prepare('SELECT name FROM demo_seed_receipts WHERE name=?').get('availability-distribution-v1'))return [];
 const names=[...new Set([...fictionalRbtNames,...fictionalBcbaNames])];
 const target=Math.round(names.length/4);
 const already=db.prepare("SELECT DISTINCT employee FROM availability_restrictions WHERE status='approved' AND (end_date IS NULL OR end_date>=?)").all(today) as {employee:string}[];
 const occupied=new Set(already.map(r=>r.employee));
 for(const r of db.prepare('SELECT DISTINCT employee FROM availability_restrictions').all() as {employee:string}[])occupied.add(r.employee);
 store.list(today);store.list(addDays(mondayOf(today),7));
 const max=db.prepare('SELECT max(week) AS week FROM schedule_weeks').get() as {week:string|null};
 const nextOpen=max.week?addDays(max.week,7):addDays(mondayOf(today),7);
 const patterns=[
  {weekdays:[1,2,3,4,5],start:'15:00',end:'23:59'},
  {weekdays:[2,4],start:'00:00',end:'23:59'},
  {weekdays:[1,3,5],start:'00:00',end:'09:00'},
  {weekdays:[1,3],start:'16:00',end:'23:59'},
  {weekdays:[5],start:'12:00',end:'23:59'},
  {weekdays:[6],start:'00:00',end:'23:59'},
  {weekdays:[2,4],start:'00:00',end:'10:00'},
  {weekdays:[3],start:'13:00',end:'23:59'},
  {weekdays:[1,2,3,4,5],start:'17:00',end:'23:59'},
  {weekdays:[1,4],start:'00:00',end:'09:30'},
  {weekdays:[2],start:'13:00',end:'23:59'}
 ];
 const conflicts=(employee:string,startDate:string,p:typeof patterns[number])=>{
  const rows=db.prepare("SELECT date FROM schedule_sessions WHERE (rbt=? OR bcba=?) AND date>=? AND status!='canceled' AND start<? AND end>?").all(employee,employee,startDate,p.end,p.start) as {date:string}[];
  return rows.some(r=>p.weekdays.includes(new Date(r.date+'T00:00:00Z').getUTCDay()));
 };
 const created:{employee:string;weekdays:number[];startDate:string;start:string;end:string}[]=[];
 let need=Math.max(0,target-already.filter(r=>names.includes(r.employee)).length);
 db.exec('BEGIN IMMEDIATE');
 try{
  for(let i=0;need>0&&i<patterns.length;i++){
   const p=patterns[i];
   let employee=names.find(n=>!occupied.has(n)&&!conflicts(n,today,p));
   const startDate=employee?today:nextOpen;
   if(!employee)employee=names.find(n=>!occupied.has(n)&&!conflicts(n,startDate,p));
   if(!employee)continue;
   db.prepare("INSERT INTO availability_restrictions(employee,weekdays,start_date,end_date,start,end,status) VALUES(?,?,?,NULL,?,?,'approved')").run(employee,JSON.stringify(p.weekdays),startDate,p.start,p.end);
   occupied.add(employee);created.push({employee,weekdays:p.weekdays,startDate,start:p.start,end:p.end});need--;
  }
  if(need)throw Error('Not enough conflict-free demo employees to seed availability examples.');
  db.prepare('INSERT INTO demo_seed_receipts(name) VALUES(?)').run('availability-distribution-v1');
  db.exec('COMMIT');return created;
 }catch(e){db.exec('ROLLBACK');throw e}
}

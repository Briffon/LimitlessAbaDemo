import type {DatabaseSync} from 'node:sqlite';

// Invented names only. The workbook is never read by the application.
const staffFirst='Arden Briar Kellan Soren Tamsin Ansel Wren Leora Hollis Elio Marlowe Orson Zadie Calla Tova Dashiell Faye Finlo Carys Oren Zora Rhea Calix Eira Amias Elowen Keir Linnea Riven'.split(' ');
const staffLast='Vale Bellwood Ames Hartley Locke Weller Rhodes Northwood Voss Linden Mercer Bramwell Sterling Ives Penn Merritt Blair Fenwick Vail Moss Gale Reese Arden Norwood Holt Lorne Sable Brookwell Calder'.split(' ');
const clientFirst='Alba Azura Bay Belen Casper Cleo Cora Cosmo Della Eden Etta Fia Fionn Flora Indigo Iris Juno Koa Lark Lennox Lumi Mabel Margo Mira Nola Nova Oakley Opal Otto Pippa Remy Rohan Rue Sage Sol Sylvie Talulah Teo Uma Willa Xavi Yuna Zuri Aila Ari Bowie Celia Dove'.split(' ');
const clinicians=['Dr. Elena Rivera','Dr. Sam Patel','Dr. Vesper Stone','Dr. Greer Vale','Dr. Xanthe Hall'];
const staff=staffFirst.map((first,i)=>first+' '+staffLast[i]);
const shiftStaff=[...staff,'Thora Easton','Vesper Reed','Whitaker Moss','Xanthe Wilder','Yarrow Frost','Zephyr Wells'];
export const fictionalRbtNames=[...shiftStaff,'Maya Chen','Jordan Ellis','Avery Brooks'];
export const fictionalBcbaNames=clinicians;
type Template={weekday:number;start:string;end:string;rbt:string|null;bcba:string;client:string;location:string;recurrence:'weekly'|'alternate_a'|'alternate_b';dependsOn?:{start:string;end:string}};
const addDays=(value:string,days:number)=>{const d=new Date(value+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10)};
function makeTemplates():Template[]{
 const templates:Template[]=[];
 for(let i=0;i<clientFirst.length;i++){
  const client=clientFirst[i]+' '+String.fromCharCode(65+(i*7)%26)+'.';
  for(let weekday=0;weekday<5;weekday++){
   if((i+weekday)%5===0)continue;
   const late=i>=staff.length, shift=weekday%2===1;
   templates.push({weekday,start:late?(shift?'12:00':'11:30'):(shift?'09:00':'08:30'),end:late?(shift?'14:30':'14:00'):(shift?'11:30':'11:00'),rbt:(i+weekday)%37===0?null:staff[i%staff.length],bcba:clinicians[i%clinicians.length],client,location:i%4===0?'South Clinic':i%4===1?'Home':'North Clinic',recurrence:'weekly'});
  }
  if(i<24&&i%2===0)templates.push({weekday:5,start:'09:00',end:'11:00',rbt:staff[i%staff.length],bcba:clinicians[i%clinicians.length],client,location:'North Clinic',recurrence:i%4===0?'alternate_a':'alternate_b'});
 }
 return templates;
}

// Give typical weekday clients a second, different RBT and some a third shift.
function makeFollowUps(base:Template[]):Template[]{
 const result:Template[]=[];
 for(let day=0;day<5;day++){
  const first=base.filter(x=>x.weekday===day).sort((a,b)=>b.start.localeCompare(a.start)||a.client.localeCompare(b.client));
  const occupied=new Map<string,Array<{start:string;end:string}>>();
  for(const row of first)if(row.rbt){const slots=occupied.get(row.rbt)||[];slots.push({start:row.start,end:row.end});occupied.set(row.rbt,slots)}
  function reserve(start:string,end:string,excluded:(string|null)[],offset:number):string|null{
   for(let j=0;j<shiftStaff.length;j++){
    const worker=shiftStaff[(j+offset)%shiftStaff.length];
    if(excluded.includes(worker))continue;
    const slots=occupied.get(worker)||[];
    if(slots.some(x=>x.start<end&&x.end>start))continue;
    slots.push({start,end});occupied.set(worker,slots);return worker;
   }
   return null;
  }
  const secondShifts:Array<{first:Template;second:Template;index:number}>=[];
  for(let i=0;i<first.length;i++){
   const row=first[i],shift=day%2===1;
   // Some afternoon-only clients have a single visit rather than a full-day sequence.
   if(row.start>='11:30'&&clientFirst.indexOf(row.client.split(' ')[0])%3===0)continue;
   const slots=shift?[['11:30','14:30'],['14:30','17:30']]:[['11:00','14:00'],['14:00','17:00']];
   let assigned:Template|undefined;
   for(const [start,end] of slots){
    if(start<row.end)continue;
    const rbt=reserve(start,end,[row.rbt],i);
    if(rbt){assigned={...row,start,end,rbt,dependsOn:{start:row.start,end:row.end}};break}
   }
   if(!assigned){const [start,end]=slots[slots.length-1];assigned={...row,start,end,rbt:null,dependsOn:{start:row.start,end:row.end}}}
   result.push(assigned);secondShifts.push({first:row,second:assigned,index:i});
  }
  for(const {first:row,second,index} of secondShifts){
   if(index%4!==0)continue;
   const [start,end]=day%2===1?['14:30','17:30']:['14:00','17:00'];
   if(second.end>start)continue;
   const rbt=reserve(start,end,[row.rbt,second.rbt],index+7);
   if(rbt)result.push({...row,start,end,rbt,dependsOn:{start:second.start,end:second.end}});
  }
 }
 return result;
}

// Give the original selectable demo employees shifts with the expanded fictional clients.
function makeLegacyTeamShifts(db:DatabaseSync,base:Template[]):Template[]{
 const result:Template[]=[],legacy=['Maya Chen','Jordan Ellis','Avery Brooks'];
 const existing=db.prepare("SELECT start,end FROM master_sessions WHERE weekday=? AND rbt=? AND recurrence='weekly'");
 for(let day=0;day<5;day++){
  const free=legacy.filter(name=>!(existing.all(day,name) as {start:string;end:string}[]).some(x=>x.start<(day%2?'12:00':'11:30')&&x.end>(day%2?'09:00':'08:30')));
  const afternoon=base.filter(row=>row.weekday===day&&row.start>='11:30'&&clientFirst.indexOf(row.client.split(' ')[0])%3===0);
  for(let i=0;i<Math.min(free.length,afternoon.length);i++){
   const row=afternoon[i];result.push({...row,start:day%2?'09:00':'08:30',end:row.start,rbt:free[i],dependsOn:{start:row.start,end:row.end}});
  }
 }
 return result;
}

// Each migration is append-only and transactional; existing edits and deletions remain intact.
export function addFictionalSchedule(db:DatabaseSync){
 db.exec('CREATE TABLE IF NOT EXISTS demo_seed_migrations(version TEXT PRIMARY KEY)');
 const addTemplate=db.prepare('INSERT INTO master_sessions(weekday,start,end,rbt,bcba,client,location,recurrence) VALUES(?,?,?,?,?,?,?,?)');
 const addSession=db.prepare('INSERT INTO schedule_sessions(date,start,end,rbt,bcba,client,location,status,template_id) VALUES(?,?,?,?,?,?,?,?,?)');
 const exists=db.prepare("SELECT id FROM schedule_sessions WHERE date=? AND client=? AND start<? AND end>? LIMIT 1");
 const baseExists=db.prepare("SELECT id FROM schedule_sessions WHERE date=? AND client=? AND start=? AND end=? AND status!='canceled' LIMIT 1");
 const conflict=db.prepare("SELECT id FROM schedule_sessions WHERE date=? AND rbt=? AND status!='canceled' AND start<? AND end>? LIMIT 1");
 function apply(version:string,templates:Template[]){
  if(db.prepare('SELECT version FROM demo_seed_migrations WHERE version=?').get(version))return;
  db.exec('BEGIN IMMEDIATE');
  try{
   if(db.prepare('SELECT version FROM demo_seed_migrations WHERE version=?').get(version)){db.exec('COMMIT');return}
   const weeks=db.prepare('SELECT week FROM schedule_weeks').all() as {week:string}[];
   for(const row of templates){
    const id=Number(addTemplate.run(row.weekday,row.start,row.end,row.rbt,row.bcba,row.client,row.location,row.recurrence).lastInsertRowid);
    for(const {week} of weeks){
     const n=Math.round((new Date(week+'T00:00:00Z').getTime()-new Date('2026-01-05T00:00:00Z').getTime())/(7*86400000));
     const even=((n%2)+2)%2===0;
     if(row.recurrence==='alternate_a'&&!even||row.recurrence==='alternate_b'&&even)continue;
     const date=addDays(week,row.weekday);
     if(row.dependsOn&&!baseExists.get(date,row.client,row.dependsOn.start,row.dependsOn.end))continue;
     if(exists.get(date,row.client,row.end,row.start))continue;
     const rbt=row.rbt&&conflict.get(date,row.rbt,row.end,row.start)?null:row.rbt;
     addSession.run(date,row.start,row.end,rbt,row.bcba,row.client,row.location,rbt?'scheduled':'coverage',id);
    }
   }
   db.prepare('INSERT INTO demo_seed_migrations(version) VALUES(?)').run(version);
   db.exec('COMMIT');
  }catch(e){db.exec('ROLLBACK');throw e}
 }
 const base=makeTemplates();
 apply('fictional-volume-v1',base);
 apply('fictional-shifts-v2',makeFollowUps(base));
 apply('fictional-legacy-team-v3',makeLegacyTeamShifts(db,base));
}

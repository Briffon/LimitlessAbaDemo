import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createScheduleStore,mondayOf,duration} from './schedule.ts';
import {createApp} from './app.ts';

test('date navigation, recurring master, and alternating Saturdays',()=>{
 const db=new DatabaseSync(':memory:');const store=createScheduleStore(db);
 assert.equal(mondayOf('2026-01-11'),'2026-01-05');
 assert.equal(mondayOf('2026-01-12'),'2026-01-12');
 assert.throws(()=>mondayOf('2026-02-30'));
 const a=store.list('2026-01-05'), b=store.list('2026-01-12');
 assert.ok(a.some(x=>x.date==='2026-01-10'&&x.client==='Noah K.'));
 assert.ok(b.some(x=>x.date==='2026-01-17'&&x.client==='Sofia R.'));
 assert.ok(a.filter(x=>x.date==='2026-01-10').length>1);
 assert.equal(a.filter(x=>x.date==='2026-01-05'&&x.client==='Oliver W.').length,2);
 assert.equal(duration('09:15','12:45'),3.5);
 db.close();
});

test('edits persist, reject overlaps, and do not reappear after deletion',()=>{
 const dir=mkdtempSync(join(tmpdir(),'limitless-test-')), path=join(dir,'test.sqlite');
 let db=new DatabaseSync(path),store=createScheduleStore(db);
 const monday=store.list('2026-01-05'),existing=monday.find(x=>x.rbt==='Maya Chen')!;
 const originalHours=monday.filter(x=>x.rbt==='Maya Chen'&&x.status!=='canceled').reduce((sum,x)=>sum+duration(x.start,x.end),0);
 const session={date:existing.date,start:'09:30',end:'10:30',rbt:existing.rbt,bcba:'Dr. Sam Patel',client:'Test Client',location:'Test Clinic',status:'scheduled' as const};
 assert.throws(()=>store.save(session),/overlapping/);
 const saved=store.save({...session,start:'16:00',end:'17:30'});
 assert.throws(()=>store.save({...session,start:'17:00',end:'18:00'}),/overlapping/);
 store.save({...session,start:'17:00',end:'18:00',status:'canceled'});
 store.save({...session,start:'15:00',end:'16:00',status:'coverage'},saved.id);
 store.remove(existing.id);db.close();
 db=new DatabaseSync(path);store=createScheduleStore(db);
 const after=store.list('2026-01-05');
 assert.equal(after.find(x=>x.id===saved.id)?.status,'coverage');
 assert.equal(after.find(x=>x.id===existing.id),undefined);
 assert.equal(after.filter(x=>x.rbt==='Maya Chen'&&x.status!=='canceled').reduce((sum,x)=>sum+duration(x.start,x.end),0),originalHours-duration(existing.start,existing.end)+1);
 db.close();rmSync(dir,{recursive:true,force:true});
});

test('HTTP API supports creation, update, listing and removal',async()=>{
 const db=new DatabaseSync(':memory:'),app=createApp(db);
 const server=app.listen(0,'127.0.0.1');
 await new Promise<void>(resolve=>server.once('listening',resolve));
 const address=server.address();if(!address||typeof address==='string')throw Error('missing port');
 const base='http://127.0.0.1:'+address.port;
 try{
  let login=await fetch(base+'/api/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({username:'maya',password:'demo123'})});
  const employeeCookie=login.headers.get('set-cookie')!.split(';')[0];
  let restricted=await fetch(base+'/api/sessions?week=2026-01-05',{headers:{cookie:employeeCookie}});
  const personal=await restricted.json() as {sessions:{rbt:string}[]};
  assert.ok(personal.sessions.length>0);assert.ok(personal.sessions.every(x=>x.rbt==='Maya Chen'));
  restricted=await fetch(base+'/api/sessions',{method:'POST',headers:{'content-type':'application/json',cookie:employeeCookie},body:'{}'});assert.equal(restricted.status,403);
  assert.equal((await fetch(base+'/api/master',{headers:{cookie:employeeCookie}})).status,403);
  assert.equal((await fetch(base+'/api/sessions')).status,401);
  login=await fetch(base+'/api/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({username:'admin',password:'demo123'})});
  const cookie=login.headers.get('set-cookie')!.split(';')[0];
  const body={date:'2026-01-06',start:'16:00',end:'17:00',rbt:null,bcba:'Dr. Elena Rivera',client:'Demo Client',location:'North Clinic',status:'coverage'};
  let res=await fetch(base+'/api/sessions',{method:'POST',headers:{'content-type':'application/json',cookie},body:JSON.stringify(body)});assert.equal(res.status,201);
  const created=await res.json() as {id:number};
  res=await fetch(base+'/api/sessions/'+created.id,{method:'PUT',headers:{'content-type':'application/json',cookie},body:JSON.stringify({...body,status:'canceled'})});assert.equal(res.status,200);
  res=await fetch(base+'/api/sessions?week=2026-01-06',{headers:{cookie}});const result=await res.json() as {week:string;sessions:{id:number;status:string}[]};
  assert.equal(result.week,'2026-01-05');assert.equal(result.sessions.find(s=>s.id===created.id)?.status,'canceled');
  res=await fetch(base+'/api/sessions/'+created.id,{method:'DELETE',headers:{cookie}});assert.equal(res.status,204);
  res=await fetch(base+'/api/sessions/'+created.id,{method:'DELETE',headers:{cookie}});assert.equal(res.status,404);
 }finally{await new Promise<void>(resolve=>server.close(()=>resolve()));db.close()}
});

test('fictional volume seed is idempotent and preserves edited or deleted occurrences',()=>{
 const db=new DatabaseSync(':memory:');
 let store=createScheduleStore(db),week=store.list('2026-01-05');
 assert.equal(new Set(week.map(x=>x.client)).size,52);
 assert.equal(new Set(week.map(x=>x.rbt).filter(Boolean)).size,38);
 const added=week.find(x=>x.client==='Alba A.')!;
 assert.ok(added);assert.ok(store.remove(added.id));
 const existing=week.find(x=>x.client==='Oliver W.'&&x.date==='2026-01-05')!;
 store.save({...existing,status:'canceled'},existing.id);
 store=createScheduleStore(db);week=store.list('2026-01-05');
 assert.equal(week.find(x=>x.id===added.id),undefined);
 assert.equal(week.find(x=>x.id===existing.id)?.status,'canceled');
 assert.equal(new Set(store.list('2026-01-12').map(x=>x.client)).size,52);
 db.close();
});

test('fictional weekday clients have multiple shifts without employee overlaps',()=>{
 const db=new DatabaseSync(':memory:'),store=createScheduleStore(db),week=store.list('2026-01-05');
 const groups=new Map<string,typeof week>();
 for(const session of week.filter(s=>s.date<'2026-01-10'&&!['Oliver W.','Lily M.','Noah K.','Sofia R.'].includes(s.client))){
  const key=session.date+'|'+session.client;groups.set(key,[...(groups.get(key)||[]),session]);
 }
 assert.ok(groups.size>180);
 let triples=0,singles=0,multiples=0,consecutive=0;
 for(const group of groups.values()){
  assert.ok(group.length>=1&&group.length<=3);
  if(group.length===1){singles++;assert.ok(group[0].start>='11:30')}else multiples++;
  if(group.length===3)triples++;
  const assigned=group.map(s=>s.rbt).filter(Boolean);
  assert.equal(new Set(assigned).size,assigned.length);
  group.sort((a,b)=>a.start.localeCompare(b.start));
  for(let i=1;i<group.length;i++){assert.ok(group[i-1].end<=group[i].start);if(group[i-1].end===group[i].start)consecutive++}
 }
 assert.ok(triples>0);assert.ok(singles>0);assert.ok(multiples>singles*2);assert.ok(consecutive>multiples/2);
 const assigned=week.filter(s=>s.rbt&&s.status!=='canceled');
 for(let i=0;i<assigned.length;i++)for(let j=i+1;j<assigned.length;j++){
  const a=assigned[i],b=assigned[j];
  if(a.date===b.date&&a.rbt===b.rbt)assert.ok(a.end<=b.start||b.end<=a.start);
 }
 db.close();
});

test('all admin session fields survive database reopen and deletion stays deleted',()=>{
 const dir=mkdtempSync(join(tmpdir(),'limitless-fields-')),path=join(dir,'test.sqlite');
 let db=new DatabaseSync(path),store=createScheduleStore(db);
 try{
  const initial={date:'2026-01-05',start:'19:00',end:'20:00',rbt:'Maya Chen',bcba:'Dr. Elena Rivera',client:'Fictional Case',location:'North Clinic',status:'scheduled' as const};
  const created=store.save(initial);
  const edited={date:'2026-01-13',start:'19:30',end:'20:30',rbt:'Arden Vale',bcba:'Dr. Sam Patel',client:'Fictional Revised',location:'South Clinic',status:'coverage' as const};
  store.save(edited,created.id);
  assert.equal(store.list(initial.date).some(s=>s.id===created.id),false);
  db.close();db=new DatabaseSync(path);store=createScheduleStore(db);
  const restored=store.list(edited.date).find(s=>s.id===created.id);
  assert.ok(restored);
  for(const [key,value] of Object.entries(edited))assert.equal(restored[key as keyof typeof edited],value);
  assert.equal(store.remove(created.id),true);
  db.close();db=new DatabaseSync(path);store=createScheduleStore(db);
  assert.equal(store.list(edited.date).some(s=>s.id===created.id),false);
 }finally{db.close();rmSync(dir,{recursive:true,force:true})}
});

test('recurring generation leaves invalid assignments open and cancels incompatible client overlaps',()=>{
 const db=new DatabaseSync(':memory:'),store=createScheduleStore(db);db.exec('DELETE FROM master_sessions');const insert=db.prepare('INSERT INTO master_sessions(weekday,start,end,rbt,bcba,client,location,recurrence) VALUES(?,?,?,?,?,?,?,?)');
 insert.run(0,'08:00','12:00','Maya Chen','Dr. Elena Rivera','Fictional Client A','North Clinic','weekly');insert.run(0,'12:00','15:00','Maya Chen','Dr. Elena Rivera','Fictional Client B','North Clinic','weekly');insert.run(0,'10:00','11:00','Jordan Ellis','Dr. Elena Rivera','Fictional Client A','North Clinic','weekly');insert.run(1,'02:00','03:00','Maya Chen','Dr. Elena Rivera','Fictional Client C','North Clinic','weekly');
 const rows=store.list('2026-12-07');assert.equal(rows.find(v=>v.client==='Fictional Client A'&&v.start==='08:00')?.status,'scheduled');assert.equal(rows.find(v=>v.client==='Fictional Client A'&&v.start==='10:00')?.status,'canceled');assert.equal(rows.find(v=>v.client==='Fictional Client B')?.rbt,null);assert.equal(rows.find(v=>v.client==='Fictional Client B')?.status,'coverage');assert.equal(rows.find(v=>v.client==='Fictional Client C')?.rbt,null);db.close();
});


test('effective recurring assignments apply only from their date and respect later leave',()=>{
 const db=new DatabaseSync(':memory:'),store=createScheduleStore(db);db.exec('DELETE FROM master_sessions');
 const result=db.prepare("INSERT INTO master_sessions(weekday,start,end,rbt,bcba,client,location,recurrence) VALUES(0,'19:00','20:00',NULL,'Dr. Elena Rivera','Fictional recurring intake','North Clinic','weekly')").run();
 const templateId=Number(result.lastInsertRowid);db.prepare('INSERT INTO recurring_assignments(template_id,effective_date,employee) VALUES(?,?,?)').run(templateId,'2026-12-14','Maya Chen');
 assert.equal(store.list('2026-12-07')[0].rbt,null);assert.equal(store.list('2026-12-14')[0].rbt,'Maya Chen');
 const request=store.timeOff.request({startDate:'2026-12-21',endDate:'2026-12-21'},'Maya Chen');store.timeOff.review(request,'approved');
 const unavailable=store.list('2026-12-21')[0];assert.equal(unavailable.rbt,null);assert.equal(unavailable.status,'coverage');
 assert.equal(store.list('2026-12-28')[0].rbt,'Maya Chen');db.close();
});

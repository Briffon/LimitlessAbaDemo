import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {DatabaseSync} from 'node:sqlite';
import {createApp} from './app.ts';
import {createScheduleStore} from './schedule.ts';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

test('time off requires manager review, blocks scheduling and keeps employee data private',async()=>{
 const db=new DatabaseSync(':memory:'),server=createApp(db).listen(0,'127.0.0.1');await new Promise<void>(r=>server.once('listening',r));
 const addr=server.address();if(!addr||typeof addr==='string')throw Error('missing port');const base='http://127.0.0.1:'+addr.port;
 const post=(url:string,cookie:string,body:object,method='POST')=>fetch(base+url,{method,headers:{cookie,'content-type':'application/json'},body:JSON.stringify(body)});
 async function login(username:string){const r=await post('/api/login','',{username,password:'demo123'});return r.headers.get('set-cookie')!.split(';')[0]}
 try{
  const admin=await login('admin'),maya=await login('maya'),jordan=await login('jordan');
  const date='2028-01-03',visit={date,start:'19:00',end:'20:00',rbt:'Maya Chen',bcba:'Dr. Elena Rivera',client:'Fictional client',location:'North Clinic',status:'scheduled'};
  await fetch(base+'/api/sessions?week='+date,{headers:{cookie:admin}});
  db.prepare("UPDATE schedule_sessions SET rbt=NULL,status='coverage' WHERE rbt='Maya Chen' AND date>=? AND date<=?").run(date,'2028-01-04');
  const session=await (await post('/api/sessions',admin,visit)).json() as {id:number};
  const request=await (await post('/api/time-off',maya,{startDate:date,endDate:'2028-01-04',note:'Fictional request'})).json() as {id:number};
  assert.equal((await post('/api/time-off/'+request.id+'/review',maya,{status:'approved'})).status,403);
  const before=await post('/api/time-off/'+request.id+'/review',admin,{status:'approved'});assert.equal(before.status,400);assert.match((await before.json() as {error:string}).error,/First conflict/);
  assert.equal((await (await fetch(base+'/api/time-off',{headers:{cookie:jordan}})).json() as unknown[]).length,0);
  assert.equal((await fetch(base+'/api/sessions/'+session.id,{method:'DELETE',headers:{cookie:admin}})).status,204);
  assert.equal((await post('/api/time-off/'+request.id+'/review',admin,{status:'approved'})).status,200);
  const blocked=await post('/api/sessions',admin,visit);assert.equal(blocked.status,400);assert.match((await blocked.json() as {error:string}).error,/approved time off/);
  assert.equal((await post('/api/exemptions',admin,{employee:'Maya Chen',date,start:'19:00',end:'20:00'})).status,400);
  const avail=await (await fetch(base+'/api/availability?date='+date+'&start=19:00&end=20:00&employee=Maya%20Chen',{headers:{cookie:admin}})).json() as {available:string[];timeOff:boolean};
  assert.equal(avail.timeOff,true);assert.ok(!avail.available.includes('Maya Chen'));
  const rows=await (await fetch(base+'/api/sessions?week=2028-01-03',{headers:{cookie:admin}})).json() as {sessions:{date:string;rbt:string|null}[]};
  assert.ok(rows.sessions.filter(x=>x.date===date||x.date==='2028-01-04').every(x=>x.rbt!=='Maya Chen'));
  assert.equal((await post('/api/time-off',admin,{startDate:date,endDate:date})).status,403);
  assert.equal((await post('/api/time-off',maya,{startDate:'2028-01-05',endDate:date})).status,400);
 }finally{await new Promise<void>(r=>server.close(()=>r()));db.close()}
});

test('approved time off keeps future recurring assignments unassigned',()=>{
 const db=new DatabaseSync(':memory:');
 try{
  const s=createScheduleStore(db);
  const id=s.timeOff.request({startDate:'2028-01-03',endDate:'2028-01-03'},'Maya Chen');
  s.timeOff.review(id,'approved');
  const visits=s.list('2028-01-03');
  const sample=visits.find(v=>v.client==='Oliver W.'&&v.date==='2028-01-03'&&v.start==='09:00');
  assert.equal(sample?.rbt,null);assert.equal(sample?.status,'coverage');
  const bcba=s.timeOff.request({startDate:'2028-01-10',endDate:'2028-01-10'},'Dr. Elena Rivera');
  s.timeOff.review(bcba,'approved');
  const next=s.list('2028-01-10').find(v=>v.client==='Oliver W.'&&v.date==='2028-01-10'&&v.start==='09:00');
  assert.equal(next?.bcba,'');assert.equal(next?.status,'coverage');
 }finally{db.close()}
});

test('time-off requests and decisions survive a database reopen',()=>{
 const dir=mkdtempSync(join(tmpdir(),'time-off-test-')),file=join(dir,'demo.sqlite');
 try{
  let db=new DatabaseSync(file),s=createScheduleStore(db);
  const id=s.timeOff.request({startDate:'2028-01-03',endDate:'2028-01-04'},'Maya Chen');db.close();
  db=new DatabaseSync(file);s=createScheduleStore(db);assert.equal(s.timeOff.list('Maya Chen')[0].status,'pending');s.timeOff.review(id,'approved');db.close();
  db=new DatabaseSync(file);s=createScheduleStore(db);assert.equal(s.timeOff.onLeave('Maya Chen','2028-01-04'),true);db.close();
 }finally{rmSync(dir,{recursive:true,force:true})}
});

test('PTO and UTO are distinct, validated and migrated from earlier databases',()=>{
 const db=new DatabaseSync(':memory:');db.exec("CREATE TABLE time_off_requests(id INTEGER PRIMARY KEY,employee TEXT NOT NULL,start_date TEXT NOT NULL,end_date TEXT NOT NULL,note TEXT NOT NULL DEFAULT '',status TEXT NOT NULL DEFAULT 'pending'); INSERT INTO time_off_requests(employee,start_date,end_date) VALUES('Maya Chen','2028-01-03','2028-01-03')");const store=createScheduleStore(db);assert.equal(store.timeOff.list('Maya Chen')[0].kind,'PTO');const id=store.timeOff.request({startDate:'2028-01-04',endDate:'2028-01-04',kind:'UTO'},'Maya Chen');assert.equal(store.timeOff.list('Maya Chen').find(r=>r.id===id)?.kind,'UTO');assert.throws(()=>store.timeOff.request({startDate:'2028-01-04',endDate:'2028-01-04',kind:'unknown'},'Maya Chen'),/PTO or UTO/);db.close();
});

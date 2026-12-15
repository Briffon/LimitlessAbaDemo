import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {DatabaseSync} from 'node:sqlite';
import {createApp} from './app.ts';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createScheduleStore} from './schedule.ts';

test('blackout approvals, employee exemptions and suggestions enforce scheduling',async()=>{
 const db=new DatabaseSync(':memory:'),server=createApp(db).listen(0,'127.0.0.1');
 await new Promise<void>(r=>server.once('listening',r));
 const addr=server.address();if(!addr||typeof addr==='string')throw Error('missing port');
 const base='http://127.0.0.1:'+addr.port;
 const call=(path:string,cookie:string,body?:object)=>fetch(base+path,{method:body?'POST':'GET',headers:{cookie,'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
 async function login(username:string){const res=await fetch(base+'/api/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({username,password:'demo123'})});return res.headers.get('set-cookie')!.split(';')[0]}
 try{
  const admin=await login('admin'),maya=await login('maya'),jordan=await login('jordan');
  await call('/api/sessions?week=2026-01-05',admin);
  const period={date:'2026-01-05',start:'09:00',end:'11:00'};
  let res=await call('/api/blackouts',maya,period);assert.equal(res.status,201);const first=await res.json() as {id:number};
  assert.equal((await call('/api/blackouts/'+first.id+'/review',maya,{status:'approved'})).status,403);
  res=await call('/api/blackouts/'+first.id+'/review',admin,{status:'approved'});assert.equal(res.status,400);
  assert.match((await res.json() as {error:string}).error,/conflicting session/);
  const next={date:'2026-01-12',start:'19:00',end:'20:00'};
  res=await call('/api/blackouts',maya,next);const second=await res.json() as {id:number};
  assert.equal((await call('/api/blackouts/'+second.id+'/review',admin,{status:'approved'})).status,200);
  const week=await (await call('/api/sessions?week=2026-01-12',admin)).json() as {sessions:{date:string;client:string;rbt:string|null;status:string}[]};
  const original=week.sessions.find(s=>s.date===next.date&&s.client==='Oliver W.');
  assert.equal(original?.rbt,'Maya Chen');assert.equal(original?.status,'scheduled');
  const visit={...next,rbt:'Maya Chen',bcba:'Dr. Elena Rivera',client:'Fictional client',location:'North Clinic',status:'scheduled'};
  res=await call('/api/sessions',admin,visit);assert.equal(res.status,400);assert.match((await res.json() as {error:string}).error,/restriction/);
  let availability=await (await call('/api/availability?date=2026-01-12&start=19:00&end=20:00&employee=Maya%20Chen',admin)).json() as {available:string[];blocked:boolean};
  assert.equal(availability.blocked,true);assert.ok(!availability.available.includes('Maya Chen'));assert.ok(availability.available.length>0);
  res=await call('/api/exemptions',admin,{...next,employee:'Maya Chen'});assert.equal(res.status,201);const ex=await res.json() as {id:number};
  assert.equal((await call('/api/exemptions/'+ex.id+'/review',jordan,{status:'approved'})).status,400);
  assert.equal((await call('/api/exemptions/'+ex.id+'/review',admin,{status:'approved'})).status,403);
  assert.equal((await call('/api/sessions',admin,visit)).status,400);
  assert.equal((await call('/api/exemptions/'+ex.id+'/review',maya,{status:'approved'})).status,200);
  assert.equal((await call('/api/sessions',admin,visit)).status,201);
  availability=await (await call('/api/availability?date=2026-01-12&start=19:00&end=20:00&employee=Maya%20Chen',admin)).json() as {available:string[];blocked:boolean};
  assert.equal(availability.blocked,false);assert.ok(!availability.available.includes('Maya Chen'),'already scheduled employee is not available');
  const elena=await login('elena');
  const bcbaPeriod={date:'2026-01-13',start:'19:00',end:'20:00'};
  res=await call('/api/blackouts',elena,bcbaPeriod);const bcbaRequest=await res.json() as {id:number};
  assert.equal((await call('/api/blackouts/'+bcbaRequest.id+'/review',admin,{status:'approved'})).status,200);
  res=await call('/api/sessions',admin,{...visit,...bcbaPeriod,rbt:null,status:'coverage'});assert.equal(res.status,400);assert.match((await res.json() as {error:string}).error,/BCBA.*restriction/);
  assert.equal((await call('/api/exemptions/volunteer',admin,bcbaPeriod)).status,403);
  assert.equal((await call('/api/exemptions/volunteer',elena,bcbaPeriod)).status,201);
  assert.equal((await call('/api/sessions',admin,{...visit,...bcbaPeriod,rbt:null,status:'coverage'})).status,201);
  const other=await (await call('/api/blackouts',jordan)).json() as {blackouts:unknown[];exemptions:unknown[]};assert.equal(other.blackouts.length,0);assert.equal(other.exemptions.length,0);
 }finally{await new Promise<void>(r=>server.close(()=>r()));db.close()}
});

test('approved blackout and exemption survive a database reopen',()=>{
 const dir=mkdtempSync(join(tmpdir(),'blackout-test-')),file=join(dir,'demo.sqlite');
 try{
  let db=new DatabaseSync(file),store=createScheduleStore(db);
  const period={date:'2028-01-03',start:'19:00',end:'20:00'},employee='Maya Chen';
  const id=store.blackouts.request(period,employee);store.blackouts.review(id,'approved');
  db.close();
  db=new DatabaseSync(file);store=createScheduleStore(db);
  assert.equal(store.blackouts.blocked({...period,employee}),true);
  const ex=store.blackouts.requestExemption(period,employee,'admin');
  store.blackouts.reviewExemption(ex,employee,'approved');db.close();
  db=new DatabaseSync(file);store=createScheduleStore(db);
  assert.equal(store.blackouts.blocked({...period,employee}),false);db.close();
 }finally{rmSync(dir,{recursive:true,force:true})}
});

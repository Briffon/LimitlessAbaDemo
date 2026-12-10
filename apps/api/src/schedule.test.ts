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
 assert.equal(a.filter(x=>x.date==='2026-01-10').length,1);
 assert.equal(b.filter(x=>x.date==='2026-01-17').length,1);
 assert.notEqual(a.find(x=>x.date==='2026-01-10')?.client,b.find(x=>x.date==='2026-01-17')?.client);
 assert.equal(a.filter(x=>x.date==='2026-01-05'&&x.client==='Oliver W.').length,2);
 assert.equal(duration('09:15','12:45'),3.5);
 db.close();
});

test('edits persist, reject overlaps, and do not reappear after deletion',()=>{
 const dir=mkdtempSync(join(tmpdir(),'limitless-test-')), path=join(dir,'test.sqlite');
 let db=new DatabaseSync(path),store=createScheduleStore(db);
 const monday=store.list('2026-01-05'),existing=monday.find(x=>x.rbt==='Maya Chen')!;
 const session={date:existing.date,start:'09:30',end:'10:30',rbt:existing.rbt,bcba:'Dr. Test',client:'Test Client',location:'Test Clinic',status:'scheduled' as const};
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
 assert.equal(after.filter(x=>x.rbt==='Maya Chen'&&x.status!=='canceled').reduce((sum,x)=>sum+duration(x.start,x.end),0),9);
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
  const body={date:'2026-01-06',start:'16:00',end:'17:00',rbt:null,bcba:'Dr. Demo',client:'Demo Client',location:'North Clinic',status:'coverage'};
  let res=await fetch(base+'/api/sessions',{method:'POST',headers:{'content-type':'application/json',cookie},body:JSON.stringify(body)});assert.equal(res.status,201);
  const created=await res.json() as {id:number};
  res=await fetch(base+'/api/sessions/'+created.id,{method:'PUT',headers:{'content-type':'application/json',cookie},body:JSON.stringify({...body,status:'canceled'})});assert.equal(res.status,200);
  res=await fetch(base+'/api/sessions?week=2026-01-06',{headers:{cookie}});const result=await res.json() as {week:string;sessions:{id:number;status:string}[]};
  assert.equal(result.week,'2026-01-05');assert.equal(result.sessions.find(s=>s.id===created.id)?.status,'canceled');
  res=await fetch(base+'/api/sessions/'+created.id,{method:'DELETE',headers:{cookie}});assert.equal(res.status,204);
  res=await fetch(base+'/api/sessions/'+created.id,{method:'DELETE',headers:{cookie}});assert.equal(res.status,404);
 }finally{await new Promise<void>(resolve=>server.close(()=>resolve()));db.close()}
});

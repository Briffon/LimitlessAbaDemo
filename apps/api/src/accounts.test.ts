import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {DatabaseSync} from 'node:sqlite';
import {createApp} from './app.ts';

type Account={username:string;name:string;role:'admin'|'employee';discipline?:'RBT'|'BCBA'};
type Visit={id:number;rbt:string|null;bcba:string;client:string;status:string};

test('every scheduled fictional employee can log in and sees only their own visits',async()=>{
 const db=new DatabaseSync(':memory:'),server=createApp(db).listen(0,'127.0.0.1');
 await new Promise<void>(r=>server.once('listening',r));
 const address=server.address();if(!address||typeof address==='string')throw Error('missing port');
 const base='http://127.0.0.1:'+address.port;
 const login=async(username:string)=>{
  const res=await fetch(base+'/api/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({username,password:'demo123'})});
  assert.equal(res.status,200);
  return res.headers.get('set-cookie')!.split(';')[0];
 };
 try{
  const accounts=await (await fetch(base+'/api/demo-accounts')).json() as Account[];
  assert.equal(new Set(accounts.map(a=>a.username)).size,accounts.length);
  assert.equal(accounts.filter(a=>a.discipline==='RBT').length,38);
  assert.equal(accounts.filter(a=>a.discipline==='BCBA').length,5);
  const admin=await login('admin');
  const all=(await (await fetch(base+'/api/sessions?week=2026-01-05',{headers:{cookie:admin}})).json() as {sessions:Visit[]}).sessions;
  const scheduledNames=new Set(all.flatMap(s=>[s.rbt,s.bcba]).filter((x):x is string=>!!x));
  for(const name of scheduledNames)assert.ok(accounts.some(a=>a.role==='employee'&&a.name===name),'scheduled fictional staff member has no login');
  for(const account of accounts.filter(a=>a.role==='employee')){
   const cookie=await login(account.username);
   const data=(await (await fetch(base+'/api/sessions?week=2026-01-05',{headers:{cookie}})).json() as {sessions:Visit[]}).sessions;
   const expected=all.filter(s=>s.rbt===account.name||s.bcba===account.name);
   assert.ok(expected.length>0,'fictional employee should have visits in the sample week');
   assert.deepEqual(data.map(s=>s.id).sort((a,b)=>a-b),expected.map(s=>s.id).sort((a,b)=>a-b));
   const denied=await fetch(base+'/api/sessions',{method:'POST',headers:{cookie,'content-type':'application/json'},body:'{}'});
   assert.equal(denied.status,403);
  }
  const expectedExamples=(visits:Visit[])=>{
   const counts=new Map<string,number>();
   for(const visit of visits)if(visit.rbt&&visit.status!=='canceled')counts.set(visit.rbt,(counts.get(visit.rbt)||0)+1);
   return accounts.filter(a=>a.discipline==='RBT'&&(counts.get(a.name)||0)>0)
    .map(a=>({name:a.name,username:a.username,slots:counts.get(a.name)!}))
    .sort((a,b)=>b.slots-a.slots||a.name.localeCompare(b.name)).slice(0,3);
  };
  const examples=async()=>await (await fetch(base+'/api/demo-examples?week=2026-01-05')).json() as {week:string;examples:{name:string;username:string;slots:number}[]};
  assert.deepEqual((await examples()).examples,expectedExamples(all));
  const target=all.find(s=>s.rbt===(expectedExamples(all)[0].name)&&s.status!=='canceled')!;
  const canceled=await fetch(base+'/api/sessions/'+target.id,{method:'PUT',headers:{cookie:admin,'content-type':'application/json'},body:JSON.stringify({...target,status:'canceled'})});
  assert.equal(canceled.status,200);
  const updated=(await (await fetch(base+'/api/sessions?week=2026-01-05',{headers:{cookie:admin}})).json() as {sessions:Visit[]}).sessions;
  assert.deepEqual((await examples()).examples,expectedExamples(updated));
  assert.equal((await fetch(base+'/api/demo-examples?week=not-a-date')).status,400);
  const maya=all.filter(s=>s.rbt==='Maya Chen');
  assert.ok(maya.some(s=>!['Oliver W.','Lily M.','Noah K.','Sofia R.'].includes(s.client)),'original demo employee should have expanded-schedule assignments');
 }finally{await new Promise<void>(r=>server.close(()=>r()));db.close()}
});

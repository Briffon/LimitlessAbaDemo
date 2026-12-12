import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createApp} from './app.ts';
import {createScheduleStore} from './schedule.ts';

test('staff activities respect time off and employee visibility',async()=>{
 const db=new DatabaseSync(':memory:'),store=createScheduleStore(db);store.list('2026-12-07');
 db.prepare('INSERT INTO staff_activities(date,start,end,employee,kind,label) VALUES(?,?,?,?,?,?)').run('2026-12-12','18:00','19:00','Maya Chen','admin','Documentation');
 db.prepare('INSERT INTO staff_activities(date,start,end,employee,kind,label) VALUES(?,?,?,?,?,?)').run('2026-12-12','18:00','19:00','Jordan Ellis','admin','Documentation');
 const request=store.timeOff.request({startDate:'2026-12-12',endDate:'2026-12-12'},'Maya Chen');
 assert.throws(()=>store.timeOff.review(request,'approved'),/Resolve existing staff activities/);
 const server=createApp(db).listen(0,'127.0.0.1');await new Promise<void>(r=>server.once('listening',r));const address=server.address();if(!address||typeof address==='string')throw Error('Missing address');const base='http://127.0.0.1:'+address.port;
 try{const login=await fetch(base+'/api/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({username:'maya',password:'demo123'})}),cookie=login.headers.get('set-cookie')!.split(';')[0];const response=await fetch(base+'/api/activities?week=2026-12-07',{headers:{cookie}});assert.equal(response.status,200);const rows=await response.json() as {employee:string}[];assert.equal(rows.length,1);assert.equal(rows[0].employee,'Maya Chen');assert.equal((await fetch(base+'/api/coverage/weights',{method:'PUT',headers:{cookie,'content-type':'application/json'},body:'{}'})).status,403);assert.equal((await fetch(base+'/api/coverage/activity/apply',{method:'POST',headers:{cookie,'content-type':'application/json'},body:'{}'})).status,403)}
 finally{await new Promise<void>(r=>server.close(()=>r()));db.close()}
});

test('supervision coverage endpoints are manager-only and require an approved preview',async()=>{
 const db=new DatabaseSync(':memory:'),server=createApp(db).listen(0,'127.0.0.1');await new Promise<void>(r=>server.once('listening',r));const address=server.address();if(!address||typeof address==='string')throw Error('Missing address');const base='http://127.0.0.1:'+address.port,id=Number((db.prepare('SELECT id FROM staff_activities WHERE session_id IS NOT NULL LIMIT 1').get() as {id:number}).id);
 const login=async(username:string)=>{const r=await fetch(base+'/api/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({username,password:'demo123'})});return r.headers.get('set-cookie')!.split(';')[0]};
 try{const employee=await login('maya'),admin=await login('admin'),route='/api/coverage/supervision/'+id+'/recommendations';assert.equal((await fetch(base+route,{headers:{cookie:employee}})).status,403);const response=await fetch(base+route,{headers:{cookie:admin}});assert.equal(response.status,200);const data=await response.json() as {activity:unknown;candidates:{employee:string;eligible:boolean}[]},replacement=data.candidates.find(c=>c.eligible)!.employee,input={before:data.activity,replacement},opts={method:'POST',headers:{cookie:admin,'content-type':'application/json'},body:JSON.stringify(input)};assert.equal((await fetch(base+'/api/coverage/supervision/apply',opts)).status,400);const preview=await fetch(base+'/api/coverage/supervision/preview',opts);assert.equal(preview.status,200);const {token}=await preview.json() as {token:string};assert.equal((await fetch(base+'/api/coverage/supervision/apply',{...opts,body:JSON.stringify({...input,previewToken:token})})).status,200)}finally{await new Promise<void>(r=>server.close(()=>r()));db.close()}
});

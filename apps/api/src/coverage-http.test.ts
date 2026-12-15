import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createApp} from './app.ts';
import type {Session} from './schedule.ts';
test('coverage routes require management and validate a preview before applying',async()=>{
 const db=new DatabaseSync(':memory:'),server=createApp(db).listen(0,'127.0.0.1');await new Promise<void>(r=>server.once('listening',r));const address=server.address();if(!address||typeof address==='string')throw Error('Missing address');const base='http://127.0.0.1:'+address.port;
 const login=async(username:string)=>{const r=await fetch(base+'/api/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({username,password:'demo123'})});return r.headers.get('set-cookie')!.split(';')[0]};
 try{const admin=await login('admin'),employee=await login('maya');const rows=((await (await fetch(base+'/api/sessions?week=2026-12-07',{headers:{cookie:admin}})).json()) as {sessions:Session[]}).sessions;const row=rows.find(s=>s.rbt&&!db.prepare("SELECT 1 FROM staff_activities WHERE session_id=?").get(s.id))!;
  for(const route of ['/api/coverage/recommendations/'+row.id,'/api/coverage/history'])assert.equal((await fetch(base+route,{headers:{cookie:employee}})).status,403);
  assert.equal((await fetch(base+'/api/coverage/split/apply',{method:'POST',headers:{cookie:employee,'content-type':'application/json'},body:'{}'})).status,403);
  for(const route of ['/api/coverage/series/preview','/api/coverage/series/apply','/api/coverage/series-move/preview','/api/coverage/series-move/apply'])assert.equal((await fetch(base+route,{method:'POST',headers:{cookie:employee,'content-type':'application/json'},body:'{}'})).status,403);
  assert.equal((await fetch(base+'/api/coverage/series/apply',{method:'POST',headers:{cookie:admin,'content-type':'application/json'},body:'{}'})).status,400);
  assert.equal((await fetch(base+'/api/demo/reset',{method:'POST',headers:{cookie:employee}})).status,403);
  const changes=[{id:row.id,before:row,after:{...row,rbt:null,status:'coverage'}}],opts={method:'POST',headers:{cookie:admin,'content-type':'application/json'},body:JSON.stringify({changes})};
  const reviewed=await fetch(base+'/api/coverage/preview',opts);assert.equal(reviewed.status,200);const {token}=await reviewed.json() as {token:string};assert.equal((await fetch(base+'/api/coverage/apply',{...opts,headers:{...opts.headers,cookie:employee}})).status,403);assert.equal((await fetch(base+'/api/coverage/apply',opts)).status,400);const approved={...opts,body:JSON.stringify({changes,previewToken:token})};
  assert.equal((await fetch(base+'/api/coverage/apply',approved)).status,200);assert.equal((await fetch(base+'/api/coverage/apply',approved)).status,400);
 }finally{await new Promise<void>(r=>server.close(()=>r()));db.close()}
});

import express from 'express';
import {randomBytes} from 'node:crypto';
import {createScheduleStore, mondayOf} from './schedule.ts';
import {DatabaseSync} from 'node:sqlite';
import {users,type User} from './accounts.ts';
import {createCoverageService} from './coverage-service.ts';
import {resetDemo} from './demo-reset.ts';

export function createApp(db:DatabaseSync) {
 const isNew=!db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='master_sessions'").get();
 const store=createScheduleStore(db), coverage=createCoverageService(db,store), app=express(), sessions=new Map<string,User>();
 if(isNew){const fresh=new DatabaseSync(':memory:');try{resetDemo(db,fresh,new Date().toISOString().slice(0,10))}finally{fresh.close()}}
 app.use(express.json({limit:'512kb'}));
 const current=(cookie:string|undefined)=>{const token=cookie?.split(';').map(x=>x.trim()).find(x=>x.startsWith('demo_session='))?.slice(13);return token?sessions.get(token):undefined};
 app.get('/api/health',(_req,res)=>res.json({ok:true,mode:'local-demo'}));
 app.get('/api/demo-accounts',(_req,res)=>res.json(users));
 app.get('/api/demo-examples',(req,res)=>{
  try{
   const week=mondayOf(String(req.query.week||new Date().toISOString().slice(0,10)));
   const counts=new Map<string,number>();
   for(const visit of store.list(week))if(visit.rbt&&visit.status!=='canceled')counts.set(visit.rbt,(counts.get(visit.rbt)||0)+1);
   const examples=users.filter(u=>u.discipline==='RBT'&&(counts.get(u.name)||0)>0)
    .map(u=>({username:u.username,name:u.name,slots:counts.get(u.name)!}))
    .sort((a,b)=>b.slots-a.slots||a.name.localeCompare(b.name)).slice(0,3);
   return res.json({week,examples});
  }catch(e){return res.status(400).json({error:(e as Error).message})}
 });

 app.post('/api/login',(req,res)=>{
  const user=users.find(x=>x.username===String(req.body?.username||'').toLowerCase().trim());
  if(!user||req.body?.password!=='demo123')return res.status(401).json({error:'Incorrect demo username or password.'});
  const token=randomBytes(32).toString('hex');sessions.set(token,user);
  res.setHeader('Set-Cookie','demo_session='+token+'; HttpOnly; SameSite=Strict; Path=/');
  return res.json(user);
 });
 app.post('/api/logout',(req,res)=>{const token=req.headers.cookie?.split(';').map(x=>x.trim()).find(x=>x.startsWith('demo_session='))?.slice(13);if(token)sessions.delete(token);res.setHeader('Set-Cookie','demo_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');res.status(204).end()});
 app.get('/api/me',(req,res)=>{const user=current(req.headers.cookie);return user?res.json(user):res.status(401).json({error:'Sign in required.'})});
 app.use('/api',(req,res,next)=>current(req.headers.cookie)?next():res.status(401).json({error:'Sign in required.'}));
 const previewToken=(body:any)=>{if(typeof body?.previewToken!=='string'||! /^[0-9a-f]{16}$/.test(body.previewToken))throw Error('Preview this change before approval.');return body.previewToken as string};
 const admin:express.RequestHandler=(req,res,next)=>current(req.headers.cookie)?.role==='admin'?next():void res.status(403).json({error:'Admin access required.'});
 app.get('/api/time-off',(req,res)=>{const user=current(req.headers.cookie)!;res.json(store.timeOff.list(user.role==='admin'?undefined:user.name))});
 app.post('/api/time-off',(req,res)=>{try{const user=current(req.headers.cookie)!;if(user.role!=='employee')return res.status(403).json({error:'Employees submit their own time-off requests.'});res.status(201).json({id:store.timeOff.request(req.body,user.name)})}catch(e){res.status(400).json({error:(e as Error).message})}});
 app.post('/api/time-off/:id/review',admin,(req,res)=>{try{store.timeOff.review(Number(req.params.id),req.body?.status);res.json({ok:true})}catch(e){res.status(400).json({error:(e as Error).message})}});
 app.get('/api/blackouts',(req,res)=>{const user=current(req.headers.cookie)!;res.json(store.blackouts.list(user.role==='admin'?undefined:user.name))});
 app.post('/api/restrictions',(req,res)=>{try{const user=current(req.headers.cookie)!;if(user.role!=='employee')return res.status(403).json({error:'Employees submit their own restrictions.'});res.status(201).json({id:store.blackouts.requestRestriction(req.body,user.name)})}catch(e){res.status(400).json({error:(e as Error).message})}});
 app.post('/api/restrictions/:id/review',admin,(req,res)=>{try{store.blackouts.reviewRestriction(Number(req.params.id),req.body?.status);res.json({ok:true})}catch(e){res.status(400).json({error:(e as Error).message})}});
 app.post('/api/blackouts',(req,res)=>{try{const user=current(req.headers.cookie)!;if(user.role!=='employee')return res.status(403).json({error:'Employees submit their own requests.'});res.status(201).json({id:store.blackouts.request(req.body,user.name)})}catch(e){res.status(400).json({error:(e as Error).message})}});
 app.post('/api/blackouts/:id/review',admin,(req,res)=>{try{const id=Number(req.params.id);const pending=store.blackouts.pending(id);if(req.body?.status==='approved'&&pending)store.list(pending.date);store.blackouts.review(id,req.body?.status);res.json({ok:true})}catch(e){res.status(400).json({error:(e as Error).message})}});
 app.post('/api/exemptions/volunteer',(req,res)=>{try{const user=current(req.headers.cookie)!;if(user.role!=='employee')return res.status(403).json({error:'Only employees can grant their own exemption.'});const id=store.blackouts.requestExemption(req.body,user.name,'employee');store.blackouts.reviewExemption(id,user.name,'approved');res.status(201).json({id})}catch(e){res.status(400).json({error:(e as Error).message})}});
 app.post('/api/exemptions',admin,(req,res)=>{try{const employee=String(req.body?.employee||'');if(!users.some(u=>u.name===employee&&u.role==='employee'))throw Error('Choose a demo employee.');res.status(201).json({id:store.blackouts.requestExemption(req.body,employee,'admin')})}catch(e){res.status(400).json({error:(e as Error).message})}});
 app.post('/api/exemptions/:id/review',(req,res)=>{try{const user=current(req.headers.cookie)!;if(user.role!=='employee')return res.status(403).json({error:'Only the employee can respond.'});store.blackouts.reviewExemption(Number(req.params.id),user.name,req.body?.status);res.json({ok:true})}catch(e){res.status(400).json({error:(e as Error).message})}});
 app.get('/api/availability',admin,(req,res)=>{try{const p=store.blackouts.period(req.query,'');store.list(p.date);const id=Number(req.query.excludeId)||undefined;const available=coverage.recommendPeriod({date:p.date,start:p.start,end:p.end,client:String(req.query.client||'Unspecified fictional client'),bcba:typeof req.query.bcba==='string'?req.query.bcba:undefined,excludeId:id}).filter(c=>c.eligible).map(c=>c.employee);const employee=String(req.query.employee||''),bcba=String(req.query.bcba||'');const availableBcbas=users.filter(u=>u.discipline==='BCBA').map(u=>u.name).filter(employee=>!store.timeOff.onLeave(employee,p.date)&&!store.blackouts.blocked({...p,employee})&&!store.blackouts.occupied({...p,employee},id));res.json({available,availableBcbas,timeOff:employee?store.timeOff.onLeave(employee,p.date):false,bcbaTimeOff:bcba?store.timeOff.onLeave(bcba,p.date):false,blocked:employee?store.blackouts.blocked({...p,employee}):false,bcbaBlocked:bcba?store.blackouts.blocked({...p,employee:bcba}):false})}catch(e){res.status(400).json({error:(e as Error).message})}});
 app.post('/api/demo/reset',admin,(req,res)=>{const fresh=new DatabaseSync(':memory:');try{resetDemo(db,fresh,new Date().toISOString().slice(0,10),req.body?.scenario==='saturday'?'saturday':req.body?.scenario==='exception'?'exception':undefined);res.json({ok:true})}catch(e){res.status(400).json({error:(e as Error).message})}finally{fresh.close()}});
 app.get('/api/coverage/recommendations/:id',admin,(req,res)=>{try{res.json(coverage.recommendations(Number(req.params.id)))}catch(e){res.status(400).json({error:(e as Error).message})}});
 app.get('/api/coverage/supervision/:id/recommendations',admin,(req,res)=>{try{res.json(coverage.supervisionCandidates(Number(req.params.id)))}catch(e){res.status(400).json({error:(e as Error).message})}});
 app.post('/api/coverage/supervision/preview',admin,(req,res)=>{try{res.json(coverage.reassignSupervision(req.body,false))}catch(e){res.status(400).json({error:(e as Error).message})}});
 app.post('/api/coverage/supervision/apply',admin,(req,res)=>{try{const {previewToken:_token,...input}=req.body;res.json(coverage.reassignSupervision(input,true,previewToken(req.body)))}catch(e){res.status(400).json({error:(e as Error).message})}});
 app.post('/api/coverage/activity/preview',admin,(req,res)=>{try{res.json(coverage.removeActivity(req.body.before,false))}catch(e){res.status(400).json({error:(e as Error).message})}});
 app.post('/api/coverage/activity/apply',admin,(req,res)=>{try{res.json(coverage.removeActivity(req.body.before,true,previewToken(req.body)))}catch(e){res.status(400).json({error:(e as Error).message})}});
 app.post('/api/coverage/delete/preview',admin,(req,res)=>{try{res.json(coverage.deleteAppointment(req.body.before,false))}catch(e){res.status(400).json({error:(e as Error).message})}});
 app.post('/api/coverage/delete/apply',admin,(req,res)=>{try{res.json(coverage.deleteAppointment(req.body.before,true,previewToken(req.body)))}catch(e){res.status(400).json({error:(e as Error).message})}});
 app.post('/api/coverage/create/preview',admin,(req,res)=>{try{res.json(coverage.createAppointment(req.body,false))}catch(e){res.status(400).json({error:(e as Error).message})}});
 app.post('/api/coverage/create/apply',admin,(req,res)=>{try{const {previewToken:_token,...input}=req.body;res.json(coverage.createAppointment(input,true,previewToken(req.body)))}catch(e){res.status(400).json({error:(e as Error).message})}});
 app.post('/api/coverage/split/preview',admin,(req,res)=>{try{res.json(coverage.split(req.body,false))}catch(e){res.status(400).json({error:(e as Error).message})}});
 app.post('/api/coverage/split/apply',admin,(req,res)=>{try{const {previewToken:_token,...input}=req.body;res.json(coverage.split(input,true,previewToken(req.body)))}catch(e){res.status(400).json({error:(e as Error).message})}});
 app.post('/api/coverage/series-move/preview',admin,(req,res)=>{try{res.json(coverage.moveSeries(req.body?.before,req.body?.date,req.body?.start,req.body?.end,false))}catch(e){res.status(400).json({error:(e as Error).message})}});
 app.post('/api/coverage/series-move/apply',admin,(req,res)=>{try{res.json(coverage.moveSeries(req.body?.before,req.body?.date,req.body?.start,req.body?.end,true,previewToken(req.body)))}catch(e){res.status(400).json({error:(e as Error).message})}});
 app.post('/api/coverage/series/preview',admin,(req,res)=>{try{res.json(coverage.assignSeries(req.body?.before,req.body?.employee,false))}catch(e){res.status(400).json({error:(e as Error).message})}});
 app.post('/api/coverage/series/apply',admin,(req,res)=>{try{res.json(coverage.assignSeries(req.body?.before,req.body?.employee,true,previewToken(req.body)))}catch(e){res.status(400).json({error:(e as Error).message})}});
 app.post('/api/coverage/preview',admin,(req,res)=>{try{res.json(coverage.preview(req.body?.changes))}catch(e){res.status(400).json({error:(e as Error).message})}});
 app.post('/api/coverage/apply',admin,(req,res)=>{try{res.json(coverage.apply(req.body?.changes,previewToken(req.body)))}catch(e){res.status(400).json({error:(e as Error).message})}});
 app.get('/api/activities',(req,res)=>{try{const user=current(req.headers.cookie)!,rows=coverage.activities(String(req.query.week||new Date().toISOString().slice(0,10)));res.json(user.role==='admin'?rows:rows.filter(a=>a.employee===user.name))}catch(e){res.status(400).json({error:(e as Error).message})}});
 app.get('/api/coverage/weights',admin,(_req,res)=>res.json(coverage.weights()));
 app.put('/api/coverage/weights',admin,(req,res)=>{try{res.json(coverage.setWeights(req.body))}catch(e){res.status(400).json({error:(e as Error).message})}});
 app.get('/api/coverage/metrics',admin,(req,res)=>{try{res.json(coverage.metricsRange(String(req.query.week||new Date().toISOString().slice(0,10)),Number(req.query.weeks||1)))}catch(e){res.status(400).json({error:(e as Error).message})}});
 app.get('/api/coverage/history',admin,(_req,res)=>res.json(coverage.history()));
 app.post('/api/coverage/history/:id/undo',admin,(req,res)=>{try{coverage.undo(Number(req.params.id));res.json({ok:true})}catch(e){res.status(400).json({error:(e as Error).message})}});
 app.get('/api/master',admin,(_req,res)=>res.json(store.master()));
 app.get('/api/sessions',(req,res)=>{try{const date=String(req.query.week||new Date().toISOString().slice(0,10));const user=current(req.headers.cookie)!;const list=store.list(date);res.json({week:mondayOf(date),sessions:user.role==='admin'?list:list.filter(x=>x.rbt===user.name||x.bcba===user.name)});}catch(e){res.status(400).json({error:(e as Error).message})}});
 app.post('/api/sessions',admin,(req,res)=>{try{res.status(201).json(store.save(req.body));}catch(e){res.status(400).json({error:(e as Error).message})}});
 app.put('/api/sessions/:id',admin,(req,res)=>{try{const id=Number(req.params.id);if(!Number.isSafeInteger(id)||id<1)throw Error('Invalid session ID.');res.json(store.save(req.body,id));}catch(e){res.status(400).json({error:(e as Error).message})}});
 app.delete('/api/sessions/:id',admin,(req,res)=>{const id=Number(req.params.id);if(!Number.isSafeInteger(id)||id<1)return res.status(400).json({error:'Invalid session ID.'});try{if(!store.remove(id))return res.status(404).json({error:'Session not found.'});return res.status(204).end()}catch(e){return res.status(400).json({error:(e as Error).message})}});
 return app;
}

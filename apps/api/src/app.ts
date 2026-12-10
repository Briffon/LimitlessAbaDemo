import express from 'express';
import {randomBytes} from 'node:crypto';
import {createScheduleStore, mondayOf} from './schedule.ts';
import {DatabaseSync} from 'node:sqlite';
import {fictionalRbtNames,fictionalBcbaNames} from './demo-data.ts';

type User={username:string;name:string;role:'admin'|'employee';discipline?:'RBT'|'BCBA'};
const users:User[]=[
 {username:'admin',name:'Demo Manager',role:'admin'},
 {username:'maya',name:'Maya Chen',role:'employee',discipline:'RBT'},
 {username:'jordan',name:'Jordan Ellis',role:'employee',discipline:'RBT'},
 {username:'avery',name:'Avery Brooks',role:'employee',discipline:'RBT'},
 {username:'elena',name:'Dr. Elena Rivera',role:'employee',discipline:'BCBA'},
 {username:'sam',name:'Dr. Sam Patel',role:'employee',discipline:'BCBA'}

];
for(const [names,discipline] of [[fictionalRbtNames,'RBT'],[fictionalBcbaNames,'BCBA']] as const){
 for(const name of names){
  if(users.some(user=>user.name===name))continue;
  const username=name.replace(/^Dr\.\s*/,'').toLowerCase().trim().replace(/\s+/g,'.');
  if(users.some(user=>user.username===username))throw Error('Duplicate fictional demo username');
  users.push({username,name,role:'employee',discipline});
 }
}
export function createApp(db:DatabaseSync) {
 const store=createScheduleStore(db), app=express(), sessions=new Map<string,User>();
 app.use(express.json({limit:'32kb'}));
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
 const admin:express.RequestHandler=(req,res,next)=>current(req.headers.cookie)?.role==='admin'?next():void res.status(403).json({error:'Admin access required.'});
 app.get('/api/master',admin,(_req,res)=>res.json(store.master()));
 app.get('/api/sessions',(req,res)=>{try{const date=String(req.query.week||new Date().toISOString().slice(0,10));const user=current(req.headers.cookie)!;const list=store.list(date);res.json({week:mondayOf(date),sessions:user.role==='admin'?list:list.filter(x=>x.rbt===user.name||x.bcba===user.name)});}catch(e){res.status(400).json({error:(e as Error).message})}});
 app.post('/api/sessions',admin,(req,res)=>{try{res.status(201).json(store.save(req.body));}catch(e){res.status(400).json({error:(e as Error).message})}});
 app.put('/api/sessions/:id',admin,(req,res)=>{try{const id=Number(req.params.id);if(!Number.isSafeInteger(id)||id<1)throw Error('Invalid session ID.');res.json(store.save(req.body,id));}catch(e){res.status(400).json({error:(e as Error).message})}});
 app.delete('/api/sessions/:id',admin,(req,res)=>{const id=Number(req.params.id);if(!Number.isSafeInteger(id)||id<1)return res.status(400).json({error:'Invalid session ID.'});if(!store.remove(id))return res.status(404).json({error:'Session not found.'});return res.status(204).end()});
 return app;
}

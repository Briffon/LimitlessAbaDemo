import express from 'express';
import {createScheduleStore, mondayOf} from './schedule.ts';
import {DatabaseSync} from 'node:sqlite';
export function createApp(db:DatabaseSync) {
 const store=createScheduleStore(db), app=express();
 app.use(express.json({limit:'32kb'}));
 app.get('/api/health',(_req,res)=>res.json({ok:true,mode:'local-demo'}));
 app.get('/api/master',(_req,res)=>res.json(store.master()));
 app.get('/api/sessions',(req,res)=>{try{const date=String(req.query.week||new Date().toISOString().slice(0,10));res.json({week:mondayOf(date),sessions:store.list(date)});}catch(e){res.status(400).json({error:(e as Error).message})}});
 app.post('/api/sessions',(req,res)=>{try{res.status(201).json(store.save(req.body));}catch(e){res.status(400).json({error:(e as Error).message})}});
 app.put('/api/sessions/:id',(req,res)=>{try{const id=Number(req.params.id);if(!Number.isSafeInteger(id)||id<1)throw Error('Invalid session ID.');res.json(store.save(req.body,id));}catch(e){res.status(400).json({error:(e as Error).message})}});
 app.delete('/api/sessions/:id',(req,res)=>{const id=Number(req.params.id);if(!Number.isSafeInteger(id)||id<1)return res.status(400).json({error:'Invalid session ID.'});if(!store.remove(id))return res.status(404).json({error:'Session not found.'});return res.status(204).end()});
 return app;
}

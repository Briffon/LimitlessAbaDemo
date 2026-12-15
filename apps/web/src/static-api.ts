import initSqlJs,{type Database,type SqlValue} from 'sql.js';
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url';
import type {DatabaseSync} from 'node:sqlite';
import {createScheduleStore,mondayOf} from '../../api/src/schedule.ts';
import {createCoverageService} from '../../api/src/coverage-service.ts';
import {resetDemo} from '../../api/src/demo-reset.ts';
import {users,type User} from '../../api/src/accounts.ts';

const DB_KEY='limitless-static-demo-v1', USER_KEY='limitless-static-user';
function adapt(db:Database):DatabaseSync{
 const bind=(x:unknown[])=>x as SqlValue[];
 return {
  exec:(sql:string)=>{db.run(sql)},
  prepare:(sql:string)=>({
   run:(...args:unknown[])=>{db.run(sql,bind(args));const n=db.exec('SELECT last_insert_rowid() AS id');return {changes:db.getRowsModified(),lastInsertRowid:Number(n[0]?.values[0]?.[0]||0)}},
   get:(...args:unknown[])=>{const st=db.prepare(sql);try{st.bind(bind(args));return st.step()?st.getAsObject():undefined}finally{st.free()}},
   all:(...args:unknown[])=>{const st=db.prepare(sql),rows:Record<string,SqlValue>[]=[];try{st.bind(bind(args));while(st.step())rows.push(st.getAsObject());return rows}finally{st.free()}}
  })
 } as unknown as DatabaseSync;
}
const previewToken=(body:any)=>{if(typeof body?.previewToken!=='string'||! /^[0-9a-f]{16}$/.test(body.previewToken))throw Error('Preview this change before approval.');return body.previewToken as string};
const localDate=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')};
const ready=(async()=>{
 const SQL=await initSqlJs({locateFile:()=>wasmUrl});
 const saved=localStorage.getItem(DB_KEY);
 const db=saved?new SQL.Database(Uint8Array.from(atob(saved),c=>c.charCodeAt(0))):new SQL.Database();
 const database=adapt(db),store=createScheduleStore(database),coverage=createCoverageService(database,store);
 if(!saved){const fresh=new SQL.Database();try{resetDemo(database,adapt(fresh),localDate())}finally{fresh.close()}}
 function persist(){const bytes=db.export();let binary='';for(let i=0;i<bytes.length;i+=0x8000)binary+=String.fromCharCode(...bytes.subarray(i,i+0x8000));localStorage.setItem(DB_KEY,btoa(binary))}
 persist();
 return {store,coverage,persist,reset:(scenario?:'saturday'|'exception')=>{const fresh=new SQL.Database();try{resetDemo(database,adapt(fresh),localDate(),scenario)}finally{fresh.close()}}};
})();
function current(){return users.find(u=>u.username===sessionStorage.getItem(USER_KEY))}
function requireUser(){const u=current();if(!u)throw Error('Sign in required.');return u}
function admin(){const u=requireUser();if(u.role!=='admin')throw Error('Admin access required.');return u}
function employee(){const u=requireUser();if(u.role!=='employee')throw Error('Employees submit their own requests.');return u}
export async function staticApi(url:string,options?:RequestInit):Promise<any>{
 const {store,coverage,persist,reset}=await ready;
 const parsed=new URL(url,location.origin),path=parsed.pathname,method=options?.method||'GET',query=parsed.searchParams;
 const body=options?.body?JSON.parse(String(options.body)):{};
 const review=path.match(/^\/api\/(time-off|restrictions|blackouts|exemptions)\/(\d+)\/review$/);
 const session=path.match(/^\/api\/sessions\/(\d+)$/);
 try{
  if(path==='/api/demo-accounts')return users;
  if(path==='/api/demo-examples'){const week=mondayOf(query.get('week')||localDate()),counts=new Map<string,number>();for(const v of store.list(week))if(v.rbt&&v.status!=='canceled')counts.set(v.rbt,(counts.get(v.rbt)||0)+1);return {week,examples:users.filter(u=>u.discipline==='RBT'&&(counts.get(u.name)||0)>0).map(u=>({username:u.username,name:u.name,slots:counts.get(u.name)!})).sort((a,b)=>b.slots-a.slots||a.name.localeCompare(b.name)).slice(0,3)}}
  if(path==='/api/login'&&method==='POST'){const u=users.find(u=>u.username===String(body.username||'').toLowerCase().trim());if(!u||body.password!=='demo123')throw Error('Incorrect demo username or password.');sessionStorage.setItem(USER_KEY,u.username);return u}
  if(path==='/api/logout'&&method==='POST'){sessionStorage.removeItem(USER_KEY);return null}
  if(path==='/api/me')return requireUser();
  const user=requireUser();
  if(path==='/api/demo/reset'&&method==='POST'){admin();reset(body.scenario==='saturday'?'saturday':body.scenario==='exception'?'exception':undefined);return {ok:true}}
  const recommendation=path.match(/^\/api\/coverage\/recommendations\/(\d+)$/), undo=path.match(/^\/api\/coverage\/history\/(\d+)\/undo$/);
  if(recommendation){admin();return coverage.recommendations(Number(recommendation[1]))}
  const supervision=path.match(/^\/api\/coverage\/supervision\/(\d+)\/recommendations$/);
  if(supervision){admin();return coverage.supervisionCandidates(Number(supervision[1]))}
  if(path==='/api/coverage/supervision/preview'&&method==='POST'){admin();return coverage.reassignSupervision(body,false)}
  if(path==='/api/coverage/supervision/apply'&&method==='POST'){admin();const {previewToken:_token,...input}=body;return coverage.reassignSupervision(input,true,previewToken(body))}
  if(path==='/api/coverage/activity/preview'&&method==='POST'){admin();return coverage.removeActivity(body.before,false)}
  if(path==='/api/coverage/activity/apply'&&method==='POST'){admin();return coverage.removeActivity(body.before,true,previewToken(body))}
  if(path==='/api/coverage/delete/preview'&&method==='POST'){admin();return coverage.deleteAppointment(body.before,false)}
  if(path==='/api/coverage/delete/apply'&&method==='POST'){admin();return coverage.deleteAppointment(body.before,true,previewToken(body))}
  if(path==='/api/coverage/create/preview'&&method==='POST'){admin();return coverage.createAppointment(body,false)}
  if(path==='/api/coverage/create/apply'&&method==='POST'){admin();const {previewToken:_token,...input}=body;return coverage.createAppointment(input,true,previewToken(body))}
  if(path==='/api/coverage/split/preview'&&method==='POST'){admin();return coverage.split(body,false)}
  if(path==='/api/coverage/split/apply'&&method==='POST'){admin();const {previewToken:_token,...input}=body;return coverage.split(input,true,previewToken(body))}
  if(path==='/api/coverage/series-move/preview'&&method==='POST'){admin();return coverage.moveSeries(body.before,body.date,body.start,body.end,false)}
  if(path==='/api/coverage/series-move/apply'&&method==='POST'){admin();return coverage.moveSeries(body.before,body.date,body.start,body.end,true,previewToken(body))}
  if(path==='/api/coverage/series/preview'&&method==='POST'){admin();return coverage.assignSeries(body.before,body.employee,false)}
  if(path==='/api/coverage/series/apply'&&method==='POST'){admin();return coverage.assignSeries(body.before,body.employee,true,previewToken(body))}
  if(path==='/api/coverage/preview'&&method==='POST'){admin();return coverage.preview(body.changes)}
  if(path==='/api/coverage/apply'&&method==='POST'){admin();return coverage.apply(body.changes,previewToken(body))}
  if(path==='/api/activities'){const items=coverage.activities(query.get('week')||localDate());return user.role==='admin'?items:items.filter(a=>a.employee===user.name)}
  if(path==='/api/coverage/weights'){admin();return method==='PUT'?coverage.setWeights(body):coverage.weights()}
  if(path==='/api/coverage/metrics'){admin();return coverage.metricsRange(query.get('week')||localDate(),Number(query.get('weeks')||1))}
  if(path==='/api/coverage/history'){admin();return coverage.history()}
  if(undo&&method==='POST'){admin();coverage.undo(Number(undo[1]));return {ok:true}}
  if(path==='/api/master'){admin();return store.master()}
  if(path==='/api/sessions'&&method==='GET'){const date=query.get('week')||localDate(),sessions=store.list(date);return {week:mondayOf(date),sessions:user.role==='admin'?sessions:sessions.filter(v=>v.rbt===user.name||v.bcba===user.name)}}
  if(path==='/api/sessions'&&method==='POST'){admin();return store.save(body)}
  if(session&&method==='PUT'){admin();return store.save(body,Number(session[1]))}
  if(session&&method==='DELETE'){admin();if(!store.remove(Number(session[1])))throw Error('Session not found.');return null}
  if(path==='/api/blackouts'&&method==='GET')return store.blackouts.list(user.role==='admin'?undefined:user.name);
  if(path==='/api/time-off'&&method==='GET')return store.timeOff.list(user.role==='admin'?undefined:user.name);
  if(path==='/api/time-off'&&method==='POST')return {id:store.timeOff.request(body,employee().name)};
  if(path==='/api/restrictions'&&method==='POST')return {id:store.blackouts.requestRestriction(body,employee().name)};
  if(path==='/api/blackouts'&&method==='POST')return {id:store.blackouts.request(body,employee().name)};
  if(path==='/api/exemptions'&&method==='POST'){admin();const name=String(body.employee||'');if(!users.some(u=>u.name===name&&u.role==='employee'))throw Error('Choose a demo employee.');return {id:store.blackouts.requestExemption(body,name,'admin')}}
  if(path==='/api/exemptions/volunteer'&&method==='POST'){const u=employee(),id=store.blackouts.requestExemption(body,u.name,'employee');store.blackouts.reviewExemption(id,u.name,'approved');return {id}}
  if(review&&method==='POST'){const [,kind,raw]=review,id=Number(raw);if(kind==='exemptions')store.blackouts.reviewExemption(id,employee().name,body.status);else{admin();if(kind==='time-off')store.timeOff.review(id,body.status);else if(kind==='restrictions')store.blackouts.reviewRestriction(id,body.status);else{const pending=store.blackouts.pending(id);if(body.status==='approved'&&pending)store.list(pending.date);store.blackouts.review(id,body.status)}}return {ok:true}}
  if(path==='/api/availability'){admin();const p=store.blackouts.period(Object.fromEntries(query),''),id=Number(query.get('excludeId'))||undefined;store.list(p.date);const free=(discipline:'RBT'|'BCBA')=>discipline==='RBT'?coverage.recommendPeriod({date:p.date,start:p.start,end:p.end,client:query.get('client')||'Unspecified fictional client',bcba:query.has('bcba')?query.get('bcba')||'':undefined,excludeId:id}).filter(c=>c.eligible).map(c=>c.employee):users.filter(u=>u.discipline===discipline).map(u=>u.name).filter(employee=>!store.timeOff.onLeave(employee,p.date)&&!store.blackouts.blocked({...p,employee})&&!store.blackouts.occupied({...p,employee},id));const employee=query.get('employee')||'',bcba=query.get('bcba')||'';return {available:free('RBT'),availableBcbas:free('BCBA'),timeOff:employee?store.timeOff.onLeave(employee,p.date):false,bcbaTimeOff:bcba?store.timeOff.onLeave(bcba,p.date):false,blocked:employee?store.blackouts.blocked({...p,employee}):false,bcbaBlocked:bcba?store.blackouts.blocked({...p,employee:bcba}):false}}
  throw Error('Demo endpoint not found.');
 }finally{persist()}
}
